# Voice Search for Telegram Android

This experimental patch adds **Search voice messages** to a chat’s overflow menu. Search a word or phrase across the voice notes already loaded in that chat. Each result shows the message date, the matched text and the word’s playback time. Tap a result to hear it in the Android player. The interface supports English and Russian.

## Try it in a development checkout

Use a clean checkout of [Telegram for Android at 4a0740d](https://github.com/TelegramMessenger/Telegram-Android/tree/4a0740dc2a41e53bbb563eee9dafdcf3999bb8d7). Apply this patch independently. Run the following commands at the root of that checkout after setting `PATCH_DIR` to the absolute path of this directory.

```sh
git checkout --detach 4a0740dc2a41e53bbb563eee9dafdcf3999bb8d7
git apply --check "$PATCH_DIR/voice-search.patch"
git apply "$PATCH_DIR/voice-search.patch"
```

Build the app using the upstream instructions and your own development credentials. In a test account, turn on local transcription and transcribe two downloaded voice notes containing the same word. Open the chat’s **⋮** menu, select **Search voice messages**, type that word and try both results. Repeated occurrences have individual timecodes. Up to 30 matches are displayed per query.

## Scope and privacy

- The patch uses Telegram’s completed local TinyASR transcripts and word times. It does not start a batch transcription job, query chat history on the server or add a persistent index.
- Search runs in memory on Telegram’s search queue. The sheet checks the account, chat, active topic and message identity again before playback. Secret chats, protected content, one-time and ephemeral messages, translated text and server transcripts are excluded.
- Tapping a result requires the audio file on the device. Standard Telegram playback behavior still applies, including listening receipts and the player’s usual cache handling.
- The standalone web recording illustrates the interaction. This patch uses native Android controls and has its own layout.

## Verification

The patch applied cleanly and reversed cleanly on the pinned `ChatActivity.java` (original blob `64cc01d7fd3b3c4ad82841bcdfaa45ba416179dd`). The matcher passed 22 checks. The two new classes passed a separate Java syntax and type check against Android API 28 and minimal Telegram interface stubs. A full Telegram build and device test are still outstanding.

To exercise the matcher after applying the patch, run these commands with a JDK.

```sh
classes=$(mktemp -d)
javac -encoding UTF-8 -d "$classes" \
  TMessagesProj/src/main/java/org/telegram/ui/VoiceSearchMatcher.java \
  "$PATCH_DIR/tests/VoiceSearchMatcherTest.java"
java -cp "$classes" org.telegram.ui.VoiceSearchMatcherTest
```

The Android patch and test are licensed under GPL-2.0-or-later. See [LICENSE](LICENSE).
