# Voice Search for Telegram Web A

Was the shoot on Friday morning or in the afternoon? Type **Friday** once to find the spoken word across voice messages in a chat. Tap a result to hear it, or jump straight to that moment in the original message.

[Watch the 22-second recording](media/demo.mp4) · [Web A patch](changes.patch) · [UI](src/components/middle/search/VoiceSearch.tsx) · [Search and chapter logic](src/components/middle/search/voiceIndex.ts) · [Android experiment](android/README.md)

<a href="media/demo.mp4"><img src="media/preview.png" width="310" alt="Friday highlighted in two voice messages at 0:04 and 0:09"></a>

## What happens on screen

The screen recording shows the modified Web A client with a fictional Studio Crew group. After the first indexing pass, Nora’s and Mia’s voice messages match at approximately 0:04 and 0:09. The chapter view lets you save the request for a price list and turn that clip into a local checklist item. **Show in chat** focuses the original message and starts the Telegram player just before the word.

The recording begins with both voice messages already indexed. The review fixture provides synthetic audio and local model files. Web A decodes the Opus recordings and runs its own TinyASR WebAssembly worker from scratch. No transcript, search hits or word offsets are supplied to the client. The recording uses touch indicators and synchronized sound from the two original clips. It contains no live account data.

## How to try it

1. Open a chat with played voice notes. Select the waveform with the magnifier next to the chat menu.
2. Choose **Index** to allow downloads of any required audio and language models. Wait for the local pass to finish. In the review build type **Friday** or **Friday morning**.
3. Preview either match. Open Mia’s **Chapters**, scroll to the price list request and select **Save moment**.
4. Go back, open the bookmark icon and choose **Make task**, then **Mark done**. Return to the results and select **Show in chat**.

## Build the patch

Use a clean checkout of [Telegram Web A 13.0.9](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da8192c3013ef64609d4624dc94b33a3c6a). Run these commands in Bash from the root of this contribution. The upstream project specifies Node ^24.15 or ^26 and npm ^12. The tested host used Node 24.24.0 on Linux. Only changes.patch belongs in the client. The src directory mirrors the full modified files for review.

```bash
set -e
git init web-a
cd web-a
git remote add origin https://github.com/Ajaxy/telegram-tt.git
git fetch --depth 1 origin "$(cat ../WEB_A_REVISION)"
git checkout --detach FETCH_HEAD
git apply --check ../changes.patch
git apply ../changes.patch
npm ci --no-audit --no-fund
mkdir -p tests
test -f tests/init.ts || cp ../verification/init.ts tests/init.ts
npm test
node_modules/.bin/tsc -p tsconfig.app.json --noEmit
APP_ENV=test npm run build:dev -- --outDir ../client-build
```

The pinned client references an ignored test initializer. The included one-line shim imports jest-dom matchers. No changes to the upstream dependency manifest are needed.

## Reproduce the offline recording

Continue in the same web-a checkout. Use a disposable profile and a clean checkout without credentials. The review tools serve files only on 127.0.0.1 port 1235. The first setup downloads the pinned assets. Each browser review starts with fresh state.

```bash
node ../asr/setup.mjs
python3 -m venv ../review-env
source ../review-env/bin/activate
python -m pip install playwright==1.62.0
python -m playwright install chromium
python ../verification/builder.py
python ../verification/test_ui.py
python ../verification/review.py
```

Run one review process at a time. The interactive preview needs a display. For an existing compatible Chromium, set CHROMIUM_PATH to its executable. The headless run used @sparticuz/chromium 158.0.1. With FFmpeg on PATH, running `python ../verification/record.py` replaces the walkthrough and preview. The soundtrack cues are specific to these two recordings.

The review build stages a test entry point, seeds model files in browser storage, mounts the real MiddleColumn, and uses Web A’s media loader and playback actions. A build-only plugin enables the client’s normal animated icon worker under APP_ENV=test. No authentication or Telegram backend connection is needed. Never deploy the review build. [ASR utilities](asr/README.md) include a separate command-line recognizer for audio checks.

## Scope and verification

- The opt-in index covers up to 20 recent eligible voice messages in the loaded thread. It skips unplayed, protected, ephemeral, timed, scheduled and pending messages. Each note is limited to 10 minutes and 4 MiB. Search uses normalized words and a final prefix, with repeated matches at distinct offsets.
- Chapter boundaries follow pauses, punctuation and a word limit. They are approximate. Bookmarks and tasks stay in the mounted chat only. They are not sent to Saved Messages or synced as Telegram tasks. The client can retain its usual media and model caches.
- In the normal client audio and language models may be downloaded. This feature adds no external transcription service. Search text, recognized words and PCM are processed locally. The standard player and chat actions retain their normal network behavior.
- Verified patch application, TypeScript, the Web A development build and 173 tests including six new search tests. The loopback UI test exercised actual recognition, both matches, Escape and reopening, preview playback, bookmarking, task completion, chapters and seeking in chat. No live-account, physical-device or Safari test was performed.
- The [separate native Android patch](android/README.md) searches existing local transcripts. It has 22 matcher checks and patch application checks. A full Android build remains unverified.

Independent contribution by Kirill, built with AI assistance, 29 December 2026. Unaffiliated with Telegram. Derived from Telegram Web A by Alexander Zinchuk and contributors. The Web A changes and review code are provided under [GPL-3.0-or-later](LICENSE). The Android patch and third-party components have their own notices. The two fictional voice notes are synthetic test material.
