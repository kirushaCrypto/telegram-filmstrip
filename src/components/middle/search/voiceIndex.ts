import type { ApiMessage } from '../../../api/types';
import type { SpeechWord } from '../../../util/speech/types';

export type TimedWord = SpeechWord & { start: number; end: number };
export type Chapter = { from: number; to: number };
export type Match = Chapter & { first: number; last: number };

// Punctuation and case are immaterial. Keep original strings to render and seek.
function fold(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
}

export function eligible(message: ApiMessage | undefined, chatId: string) {
  const voice = message?.content.voice;
  return Boolean(message && voice && message.chatId === chatId && message.id > 0
    && Number.isInteger(message.id) && !message.isProtected && message.isForwardingAllowed !== false
    && !message.isDeleting && !message.isEphemeral && !message.isScheduled && !message.sendingState
    && !message.ttlPeriod && message.content.ttlSeconds === undefined && !message.isMediaUnread
    && voice.duration > 0 && voice.duration <= 600 && voice.size > 0 && voice.size <= 4 * 1024 * 1024);
}

export function timedWords(words: SpeechWord[]) {
  return words.filter((w): w is TimedWord => Boolean(w.text.trim()) && w.start !== undefined
    && w.end !== undefined && Number.isFinite(w.start) && Number.isFinite(w.end)
    && w.start >= 0 && w.end >= w.start);
}

export function chapters(words: TimedWord[]) {
  const result: Chapter[] = [];
  let from = 0;
  words.forEach((word, i) => {
    const next = words[i + 1];
    if (!next || next.start - word.end > 0.85 || /[.!?…]["»”']?$/u.test(word.text) || i - from >= 20) {
      result.push({ from, to: i });
      from = i + 1;
    }
  });
  return result;
}

export function findMatches(words: TimedWord[], query: string): Match[] {
  const parts = query.trim().split(/\s+/).map(fold).filter(Boolean);
  if (!parts.length) return [];
  const tokens = words.map((w, index) => ({ index, term: fold(w.text) })).filter((t) => t.term);
  const groups = chapters(words);
  const hits: Match[] = [];
  let group = 0;
  for (let i = 0; i + parts.length <= tokens.length; i++) {
    if (!parts.every((p, k) => k === parts.length - 1
      ? tokens[i + k].term.startsWith(p) : tokens[i + k].term === p)) continue;
    const first = tokens[i].index;
    const last = tokens[i + parts.length - 1].index;
    while (groups[group].to < first) group++;
    const { from, to } = groups[group];
    hits.push({ from: Math.max(from, first - 10), to: Math.max(last, Math.min(to, last + 8)), first, last });
  }
  return hits;
}

export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

// Telegram packs 100 five-bit samples little-endian. Take adjacent peaks to fit small screens.
export function peaks(bytes?: number[]) {
  if (!bytes?.length) return [];
  const count = Math.min(100, Math.floor(bytes.length * 8 / 5));
  const result: number[] = [];
  for (let i = 0; i < count; i++) {
    const offset = (i * 5) >> 3;
    const sample = ((bytes[offset] | ((bytes[offset + 1] || 0) << 8)) >> ((i * 5) % 8)) & 31;
    const j = Math.floor(i / 2);
    result[j] = Math.max(result[j] || 0, sample);
  }
  return result;
}
