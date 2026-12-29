/** @jsxImportSource ./src/lib/teact */
// Offline harness adapted from kirushaCrypto/telegram-filmstrip/verification.
// Only the messages and Telegram network boundary are fixtures.
import { updatePeerColors } from './src/util/theme';
import switchTheme from './src/util/switchTheme';
import './src/global/init';
import TeactDOM from './src/lib/teact/teact-dom';
import { addActionHandler, getActions, getGlobal, setGlobal } from './src/global';
import { selectTabState } from './src/global/selectors';
import { initGlobal } from './src/util/init';
import { initLocalization, loadFallbackPack } from './src/util/localization';
import { requestMutation } from './src/lib/fasterdom/fasterdom';
import { MEDIA_CACHE_NAME } from './src/config';
import { ApiMediaFormat, type ApiVoice } from './src/api/types';
import { getMediaHash } from './src/global/helpers';
import * as cacheApi from './src/util/cacheApi';
import * as mediaLoader from './src/util/mediaLoader';
import WaveformAnalyser from './src/util/voiceRecording/waveformAnalyser';
import './src/assets/fonts/roboto.css';
import './src/components/main/Main.scss';
import './src/global/actions/ui/messages';
import './src/global/actions/ui/chats';
import './src/global/actions/ui/mediaViewer';
import './src/global/actions/ui/middleSearch';
import './src/global/actions/ui/audioPlayer';
import MiddleColumn from './src/components/middle/MiddleColumn';
import AudioPlayer from './src/components/middle/panes/AudioPlayer';
import ModalContainer from './src/components/modals/ModalContainer';
import Wallpaper from './src/components/common/Wallpaper';
import './src/styles/index.scss';

import { getModelFileName, getSpeechLibraryVersion, getSpeechModelsState } from './src/util/speech/speechModels';
import { runOnLidWorker } from './src/util/speech/speechWorkers';

// Stand in for the authenticated download of model documents only. No transcript is supplied.
async function installModels() {
  const models = await Promise.all([
    { file: 'en-ru-uk.tzf.gz', languages: ['en', 'ru', 'uk'], documentId: '981' },
    { file: 'silero_vad.onnx.gz', languages: ['silero-vad'], documentId: '982' },
  ].map(async ({ file, languages, documentId }) => {
    const response = await fetch('./asr/runtime/' + file);
    if (!response.ok) throw new Error('Missing local model ' + file);
    const blob = await response.blob();
    const model = { languages, documentId, size: blob.size };
    await runOnLidWorker((connector) => connector.request({
      name: 'saveModelFile', args: [getModelFileName(model), blob],
    }));
    return model;
  }));
  const version = await getSpeechLibraryVersion();
  localStorage.setItem('tt-speech-models', JSON.stringify({ models, version, fetchedAt: Date.now() }));
  getSpeechModelsState().models = models;
}

async function loadNote(id: string): Promise<ApiVoice> {
  const response = await fetch('./progressive/document' + id);
  if (!response.ok) throw new Error('Missing fixture audio ' + id);
  const blob = new Blob([await response.arrayBuffer()], { type: 'audio/ogg' });
  const context = new OfflineAudioContext(1, 1, 16000);
  const buffer = await context.decodeAudioData(await blob.arrayBuffer());
  const analyser = new WaveformAnalyser();
  analyser.pushSamples(buffer.getChannelData(0));
  const voice: ApiVoice = {
    mediaType: 'voice',
    id,
    size: blob.size,
    duration: Math.round(buffer.duration),
    waveform: Array.from(analyser.finish()),
  };
  const key = getMediaHash(voice, 'inline')!;
  if (!await cacheApi.save(MEDIA_CACHE_NAME, key, blob)) {
    throw new Error('Local Cache Storage is required for offline media');
  }
  await mediaLoader.fetch(key, ApiMediaFormat.BlobUrl);
  return voice;
}

async function start() {
  await initGlobal();
  getActions().init();
  await import('./src/global/actions/ui/misc');
  await loadFallbackPack();
  await initLocalization('en', false);
  await installModels();
  const [mia, nora] = await Promise.all(['9001', '9003'].map(loadNote));
  const global = structuredClone(getGlobal());
  const tab = selectTabState(global);
  const chatId = '-3456';
  const theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  global.sharedState.settings.theme = theme;
  global.sharedState.settings.areHolidayEffectsDisabled = true;
  global.currentUserId = '1';
  global.lastSyncTime = Date.now();
  global.users.byId = Object.fromEntries(['You', 'Mia', 'Leo', 'Nora'].map((firstName, i) => {
    const id = String(i + 1);
    return [id, { id, firstName, type: 'userTypeRegular', isSelf: i === 0 }];
  }));
  global.chats.byId[chatId] = {
    id: chatId, type: 'chatTypeBasicGroup', title: 'Studio Crew', membersCount: 4,
  };
  const rows = [
    { senderId: '1', content: { text: { text: 'Any updates from the studio?' } } },
    { senderId: '2', content: { voice: mia } },
    { senderId: '1', content: { text: { text: 'Sure, I’ll send it over.' } } },
    { senderId: '3', content: { text: { text: 'I’ll bring the lights.' } } },
    { senderId: '4', content: { voice: nora } },
    { senderId: '1', content: { text: { text: 'Thanks, everyone!' } } },
    { senderId: '3', content: { text: { text: 'Are we shooting Friday morning or afternoon?' } } },
    { senderId: '1', content: { text: { text: 'It’s in one of the voice messages.' } } },
  ];
  const ids = rows.map((_, i) => i + 1);
  const now = Math.floor(Date.now() / 1000);
  global.messages.byChatId[chatId] = {
    byId: Object.fromEntries(rows.map(({ senderId, content }, i) => [i + 1, {
      id: i + 1, chatId, senderId, content, isForwardingAllowed: true,
      isOutgoing: senderId === '1', date: now - (rows.length - i) * 90,
    }])),
    threadsById: {
      '-1': {
        threadInfo: { chatId, threadId: -1, lastMessageId: ids.length },
        readState: { lastReadInboxMessageId: ids.length, lastReadOutboxMessageId: ids.length },
        localState: { firstMessageId: 1, listedIds: ids, lastViewportIds: ids },
      },
    },
  };
  global.chats.lastMessageIds[chatId] = ids.length;
  tab.messageLists = [{ type: 'thread', chatId, threadId: -1 }];
  tab.tabThreads[chatId] = { '-1': { viewportIds: ids } };
  tab.isLeftColumnShown = false;
  tab.uiReadyState = 2;

  // API action bundles are intentionally absent in this localhost-only fixture.
  for (const name of [
    'animateMessageSending', 'changeBrowserModalState', 'updateBrowserCachedPosition',
    'updateBrowserCachedSize', 'showNotification', 'loadReactors', 'loadMoreProfilePhotos',
    'loadPeerSettings', 'loadFullChat', 'loadMessages', 'loadChat', 'loadCountryList',
    'loadViewportMessages', 'loadScheduledHistory', 'sendMessageAction', 'sendTyping',
    'loadPinnedMessages', 'loadChatSettings', 'loadFullUser', 'loadRecentEmoji',
    'loadChatTopPeers', 'loadUser', 'loadMoreMembers', 'loadChatMembers', 'loadContactList',
    'openThread', 'saveVoiceWaveform', 'loadDrafts', 'searchChatMediaMessages', 'loadShufflePlaylist', 'loadSavedReactionTags',
    'performMiddleSearch', 'loadSavedMusicIds', 'markMessageListRead', 'markMessagesRead',
    'markMessageContentsRead', 'readMessageContents', 'loadMessage', 'transcribeAudio',
  ] as const) {
    if (!getActions()[name]) addActionHandler(name, () => undefined);
  }
  addActionHandler('sendMessage', () => undefined);
  setGlobal(global);
  Object.assign(window, { getGlobal, getActions, selectTabState });
  document.documentElement.classList.remove('initial');
  updatePeerColors({});
  switchTheme(theme, false);
  document.body.classList.add(innerWidth < 600 ? 'is-touch-env' : 'is-pointer-env');
  requestMutation(() => TeactDOM.render(
    <Wallpaper id="Main" className="narrow-message-list" chatId={chatId} containerRef={{ current: undefined }}>
      <MiddleColumn
        leftColumnRef={{ current: undefined }}
        isMobile={innerWidth < 600}
        onPlayerPaneStateChange={() => {}}
      />
      <AudioPlayer noUi />
      <ModalContainer />
    </Wallpaper>,
    document.body,
  ));
}

start().catch((error) => {
  document.body.textContent = String(error);
  console.error(error);
});
