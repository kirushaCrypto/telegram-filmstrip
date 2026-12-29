import { memo, useEffect, useMemo, useRef, useState } from '../../../lib/teact/teact';
import { getActions, getGlobal } from '../../../global';

import type { ApiMessage } from '../../../api/types';
import type { ThreadId } from '../../../types';
import type { Match, TimedWord } from './voiceIndex';
import { ApiMediaFormat } from '../../../api/types';

import { getMediaHash } from '../../../global/helpers';
import { getPeerTitle } from '../../../global/helpers/peers';
import {
  selectChat, selectChatMessages, selectIsChatProtected, selectIsSpeechToTextAvailable, selectListedIds, selectSender,
} from '../../../global/selectors';
import { pause } from '../../../util/audioPlayback/playbackController';
import { IS_LOCAL_SPEECH_SUPPORTED } from '../../../util/browser/windowEnvironment';
import * as mediaLoader from '../../../util/mediaLoader';
import { decodeSpeechAudio } from '../../../util/speech/speechAudio';
import { transcribeAudio } from '../../../util/speech/speechRecognition';
import { chapters, clock, eligible, findMatches, peaks, timedWords } from './voiceIndex';

import useSelector from '../../../hooks/data/useSelector';
import useLang from '../../../hooks/useLang';

import Avatar from '../../common/Avatar';
import Icon from '../../common/icons/Icon';
import Button from '../../ui/Button';
import Portal from '../../ui/Portal';

import './VoiceSearch.scss';

type Props = { chatId: string; threadId: ThreadId };
type Note = { key: string; words: TimedWord[]; url: string };
type Row = Match & { note: Note; message: ApiMessage };
type Clip = { row: Row; task: boolean; done: boolean };

function keyOf(m: ApiMessage) {
  return m.id + '/' + m.content.voice!.id;
}

function rowKey(row: Row) {
  return row.note.key + '/' + row.first;
}

function VoiceSearch({ chatId, threadId }: Props) {
  const account = useSelector((g) => g.currentUserId);
  const allowed = useSelector((g) => selectIsSpeechToTextAvailable(g) && Boolean(selectChat(g, chatId))
    && !selectIsChatProtected(g, chatId) && !g.passcode.isScreenLocked && !g.auth.isLoggingOut);
  const ids = useSelector((g) => selectListedIds(g, chatId, threadId));
  const byId = useSelector((g) => selectChatMessages(g, chatId));
  const messages = useMemo(() => {
    const found: ApiMessage[] = [];
    if (!ids || !byId || !allowed) return found;
    for (let i = ids.length - 1; i >= 0 && found.length < 20; i--) {
      const m = byId[ids[i]];
      if (eligible(m, chatId)) found.push(m);
    }
    return found;
  }, [ids, byId, allowed, chatId]);
  if (!messages.length || !IS_LOCAL_SPEECH_SUPPORTED) return undefined;
  return <VoiceLibrary key={account + ':' + chatId + ':' + threadId} messages={messages} threadId={threadId} />;
}

function VoiceLibrary({ messages, threadId }: { messages: ApiMessage[]; threadId: ThreadId }) {
  const lang = useLang();
  const [open, setOpen] = useState(false);
  const [consent, setConsent] = useState('');
  const [query, setQuery] = useState('');
  const [saved, setSaved] = useState(false);
  const [clips, setClips] = useState<Clip[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [issues, setIssues] = useState(0);
  const [retry, setRetry] = useState(0);
  const [detail, setDetail] = useState('');
  const [active, setActive] = useState('');
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [failedPlay, setFailedPlay] = useState(false);
  const dialog = useRef<HTMLDialogElement>();
  const input = useRef<HTMLInputElement>();
  const player = useRef<HTMLAudioElement>();
  const playhead = useRef<HTMLSpanElement>();
  const signature = messages.map(keyOf).join(',');
  const index = new Map(messages.map((m) => [keyOf(m), m]));
  const available = notes.filter((n) => index.has(n.key));
  const selected = available.find((n) => n.key === detail);
  const pending = Math.max(0, messages.length - available.length - issues);

  const ready = consent === signature;

  // Only the active playhead needs display-rate updates. Keep the results list
  // on the much slower native timeupdate cadence.
  useEffect(() => {
    const audio = player.current;
    const marker = playhead.current;
    if (!playing || !audio || !marker) return undefined;
    let frame: number;
    const tick = () => {
      if (audio !== player.current || !marker.isConnected) return;
      marker.style.left = Math.min(100, audio.currentTime / Number(marker.dataset.duration) * 100) + '%';
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [active, playing]);

  function stop() {
    const audio = player.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      player.current = undefined;
    }
  }

  useEffect(() => {
    // Drop deleted, protected and evicted messages, even while the sheet is closed.
    setClips((old) => old.filter((c) => index.has(c.row.note.key)));
    setNotes((old) => old.filter((n) => index.has(n.key)));
    if (!open) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    setIssues(0);
    setPlaying(false);
    setActive('');
    const sheet = dialog.current;
    if (sheet && !sheet.open) sheet.showModal();
    sheet?.addEventListener('cancel', dismiss);
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !sheet?.open || event.isComposing) return;
      event.stopPropagation();
      event.preventDefault();
      dismiss();
    }
    window.addEventListener('keydown', escape, true);
    if (ready && !selected && !saved) input.current?.focus();

    async function scan() {
      for (const m of messages) {
        const key = keyOf(m);
        if (notes.some((n) => n.key === key)) continue;
        if (signal.aborted) return;
        try {
          const hash = getMediaHash(m.content.voice!, 'inline')!;
          const url = await mediaLoader.fetch(hash, ApiMediaFormat.BlobUrl);
          if (!url || !url.startsWith('blob:')) throw new Error('Missing local audio');
          if (signal.aborted) return;
          const blob = await (await fetch(url, { signal })).blob();
          if (blob.size > 4 * 1024 * 1024) throw new Error('Audio too large');
          const pcm = await decodeSpeechAudio(blob);
          if (signal.aborted) return;
          const result = await transcribeAudio(pcm, { canDownload: true, signal });
          if ('error' in result) throw new Error(result.error);
          const words = timedWords(result.words);
          if (!words.length) throw new Error('No speech');
          if (!signal.aborted) setNotes((old) => [...old, { key, url, words }]);
        } catch {
          if (!signal.aborted) setIssues((n) => n + 1);
        }
      }
    }
    if (ready) void scan();
    return () => {
      window.removeEventListener('keydown', escape, true);
      sheet?.removeEventListener('cancel', dismiss);
      controller.abort();
      stop();
    };
  }, [open, signature, retry, ready]);

  function play(row: Row, at = row.first) {
    const { note } = row;
    const id = rowKey(row);
    let audio = player.current;
    if (audio && active === id && playing) {
      audio.pause();
      setPlaying(false);
      return;
    }
    pause();
    setFailedPlay(false);
    if (!audio || audio.src !== note.url || active !== id || audio.ended) {
      stop();
      audio = new Audio(note.url);
      player.current = audio;
      const start = Math.max(0, note.words[at].start - 0.18);
      audio.currentTime = start;
      setPosition(start);
      setActive(id);
      const current = audio;
      audio.ontimeupdate = () => {
        if (player.current !== current) return;
        setPosition(current.currentTime);
        if (current.currentTime >= note.words[row.to].end + 0.1) {
          stop();
          setPlaying(false);
          setActive('');
        }
      };
      audio.onended = () => {
        if (player.current === current) setPlaying(false);
      };
    }
    const current = audio;
    setPlaying(true);
    audio.play().catch(() => {
      if (player.current === current) {
        setPlaying(false);
        setFailedPlay(true);
      }
    });
  }

  function leavePreview() {
    stop();
    setPlaying(false);
    setActive('');
    setFailedPlay(false);
  }

  function dismiss() {
    stop();
    setOpen(false);
    setDetail('');
    setSaved(false);
  }

  function jump(row: Row) {
    const { message, note, first } = row;
    const sheet = dialog.current;
    if (!sheet || sheet.classList.contains('vs-closing')) return;
    leavePreview();
    function reveal() {
      if (!sheet?.isConnected) return;
      dismiss();
      getActions().focusMessage({
        chatId: message.chatId, threadId, messageId: message.id,
        timestamp: Math.max(0.01, note.words[first].start - 0.18),
      });
    }
    sheet.classList.add('vs-closing');
    const exit = sheet.getAnimations?.().find((a) => 'animationName' in a && a.animationName === 'vs-out');
    if (exit) void exit.finished.then(reveal, reveal);
    else reveal();
  }

  function bookmark(row: Row) {
    if (saved && rowKey(row) === active) leavePreview();
    const id = rowKey(row);
    setClips((old) => old.some((c) => rowKey(c.row) === id)
      ? old.filter((c) => rowKey(c.row) !== id) : [{ row, task: false, done: false }, ...old]);
  }

  function setTask(id: string) {
    setClips((old) => old.map((c) => rowKey(c.row) !== id ? c
      : { ...c, task: true, done: c.task && !c.done }));
  }

  const rows: Row[] = [];
  if (open && selected) {
    chapters(selected.words).forEach(({ from, to }) => rows.push({
      note: selected, message: index.get(selected.key)!, from, to, first: from, last: from,
    }));
  } else if (open && saved) {
    clips.forEach((c) => {
      if (index.has(c.row.note.key)) rows.push(c.row);
    });
  } else if (open) {
    available.forEach((note) => {
      const matches = query.trim() ? findMatches(note.words, query)
        : [{ first: 0, last: 0, from: 0, to: Math.min(11, note.words.length - 1) }];
      matches.forEach((match) => rows.push({ note, message: index.get(note.key)!, ...match }));
    });
  }

  const chapterMatches = new Set<number>();
  if (selected && query.trim()) {
    for (const match of findMatches(selected.words, query)) {
      for (let i = match.first; i <= match.last; i++) chapterMatches.add(i);
    }
  }
  const limit = 30;
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [query, detail, saved, open]);
  const shown = rows.slice(0, page * limit);

  function renderRow(row: Row) {
    const { message: m, note, first, last, from, to } = row;
    const peer = selectSender(getGlobal(), m);
    const name = peer ? getPeerTitle(lang, peer) : 'Voice message';
    const id = rowKey(row);
    const hit = note.words[first];
    const isActive = active === id && Boolean(player.current);
    const isPlaying = isActive && playing;
    const duration = Math.max(m.content.voice!.duration, note.words[note.words.length - 1].end);
    const bars = peaks(m.content.voice!.waveform);
    const clip = clips.find((c) => rowKey(c.row) === id);
    const time = new Date(m.date * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const pos = isActive ? position : hit.start;
    const showMatch = !selected && (saved || query.trim());
    return (
      <div key={id} className={'vs-row' + (isActive ? ' vs-current' : '')} data-message={m.id}>
        {!selected && (
          <div className="vs-meta">
            <Avatar peer={peer} size="mini" />
            <strong>{name}</strong><span>{time}</span>
            <button type="button" className="vs-bookmark" aria-label={clip ? 'Unsave' : 'Save moment'}
              onClick={() => bookmark(row)}>
              <Icon name={clip ? 'saved-messages-filled' : 'saved-messages'} />
            </button>
          </div>
        )}
        <div className="vs-player">
          <button type="button" className="vs-play" onClick={() => play(row)}
            aria-label={(isPlaying ? 'Pause ' : 'Play ') + name + ' at ' + clock(hit.start)}>
            <Icon name={isPlaying ? 'pause' : 'play'} />
          </button>
          <button type="button" className="vs-body" onClick={() => play(row)}>
            <span className="vs-text">
              {from > 0 && note.words[from - 1].text.match(/[^.!?]$/u) && '… '}
              {note.words.slice(from, to + 1).map((w, j) => (
                <span key={j}>{j && !w.join ? ' ' : ''}
                  {(selected ? chapterMatches.has(j + from) : showMatch && j + from >= first && j + from <= last)
                    ? <mark>{w.text}</mark> : w.text}
                </span>
              ))}
              {to < note.words.length - 1 && !/[.!?]$/u.test(note.words[to].text) && '…'}
            </span>
            <span className="vs-wave">
              <b>{clock(pos)}</b>
              <span className="vs-bars">
                {bars.map((v, j) => <i key={j} className={j / bars.length <= pos / duration ? 'filled' : ''}
                  style={'height:' + Math.round(3 + 16 * v / 31) + 'px'} />)}
                <i className="vs-marker" style={'left:' + Math.min(99, 100 * hit.start / duration) + '%'} />
                {isActive && <span className="vs-playhead" ref={playhead} data-duration={duration}
                  style={'left:' + Math.min(100, 100 * pos / duration) + '%'} />}
              </span>
              <span>{clock(duration)}</span>
            </span>
          </button>
        </div>
        <div className="vs-actions">
          {selected ? (
            <button type="button" onClick={() => bookmark(row)}>
              <Icon name={clip ? 'saved-messages-filled' : 'saved-messages'} />{clip ? 'Saved' : 'Save moment'}
            </button>
          ) : saved ? (
            <button type="button" onClick={() => setTask(id)}>
              <Icon name={clip?.done ? 'check-filled' : 'task-list'} />
              {clip?.task ? clip.done ? 'Completed' : 'Mark done' : 'Make task'}
            </button>
          ) : (
            <button type="button" onClick={() => { leavePreview(); setDetail(note.key); }}>
              <Icon name="transcribe" />Chapters
            </button>
          )}
          <button type="button" onClick={() => jump(row)}>Show in chat<Icon name="arrow-right" /></button>
        </div>
      </div>
    );
  }

  return (
    <>
      <Button round color="translucent" size="smaller" onClick={() => setOpen(true)}
        ariaLabel="Search voice messages" className="vs-trigger">
        <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor"
          stroke-width="2.1" stroke-linecap="round" aria-hidden="true">
          <path d="M3 11v4m4-8v12m4-15v11m4-8v4m4-2v2" />
          <circle cx="17.5" cy="17.5" r="4.3" /><path d="M21 21l3 3" />
        </svg>
      </Button>
      {open && (
        <Portal containerElement={document.body}>
          <dialog className="VoiceSearch" ref={dialog} aria-label="Voice search">
            <div className="vs-head">
              <button type="button" aria-label={selected ? 'Back' : 'Close'} onClick={() => { leavePreview(); if (selected) setDetail(''); else dismiss(); }}>
                <Icon name={selected ? 'arrow-left' : 'close'} />
              </button>
              <strong>{selected ? 'Voice chapters' : 'Voice search'}</strong>
              {ready && !selected && <button type="button" aria-label={saved ? 'All voices' : 'Saved moments'}
                className={saved || clips.length ? 'accent' : ''} onClick={() => { leavePreview(); setSaved(!saved); }}>
                <Icon name={saved || clips.length ? 'saved-messages-filled' : 'saved-messages'} />
              </button>}
            </div>
            {!ready ? (
              <div className="vs-intro">
                <Icon name="voice-chat" />
                <strong>Find a word in a voice message</strong>
                <p>Search up to 20 recent, played voice messages in this chat. Telegram may download the audio and language models.</p>
                <p>Audio is processed on this device. The index and bookmarks clear when you leave this chat.</p>
                <button type="button" onClick={() => setConsent(signature)}>Index {messages.length} voice {messages.length === 1 ? 'message' : 'messages'}</button>
              </div>
            ) : (
              <>
                {!saved && !selected && (
                  <div className="vs-query">
                    <Icon name="search" />
                    <input ref={input} value={query} placeholder="Search spoken words" autoComplete="off"
                      aria-label="Search spoken words" maxLength={96}
                      onInput={(e) => {
                        leavePreview();
                        dialog.current?.querySelector('.vs-results')?.scrollTo(0, 0);
                        setQuery(e.currentTarget.value);
                      }} />
                    {query && <button type="button" aria-label="Clear" onClick={() => { leavePreview(); setQuery(''); input.current?.focus(); }}>
                      <Icon name="close-circle" />
                    </button>}
                  </div>
                )}
                <div className="vs-status" aria-live="polite">
                  <strong>{selected ? rows.length + ' chapters' : saved ? 'Saved moments'
                    : query.trim() ? rows.length + (rows.length === 1 ? ' match' : ' matches')
                      : available.length + ' of ' + messages.length + ' voices'}</strong>
                  <span><Icon name="lock" />{pending ? 'Indexing on device' : 'On this device'}</span>
                </div>
                {pending > 0 && <div className="vs-progress" />}
                <div className="vs-results" key={detail + saved + Boolean(query.trim())}>
                  {shown.map(renderRow)}
                  {shown.length < rows.length && (
                    <button type="button" className="vs-error" onClick={() => setPage(page + 1)}>Show more</button>
                  )}
                  {!rows.length && !issues && (
                    <div className="vs-empty"><Icon name={saved ? 'saved-messages' : 'voice-chat'} />
                      {saved ? 'Bookmark a moment to find it here.' : pending ? 'Listening for words…' : 'No matching words'}
                    </div>
                  )}
                  {issues > 0 && <button type="button" className="vs-error" onClick={() => setRetry(retry + 1)}>
                    Could not index {issues}. Try again
                  </button>}
                  {failedPlay && <span role="alert">Playback unavailable. Open the message in chat.</span>}
                </div>
                <div className="vs-foot">{saved ? 'Moments stay here until you leave this chat.'
                  : selected ? 'Tap a chapter to play it.' : 'TinyASR · Up to 20 recent, played voice messages'}</div>
              </>
            )}
          </dialog>
        </Portal>
      )}
    </>
  );
}

export default memo(VoiceSearch);
