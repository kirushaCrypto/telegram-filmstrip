# Voice Search for Telegram Web A

Was the shoot on Friday morning or in the afternoon? Type **Friday** once to find the spoken word across voice messages in a chat. Tap a result to hear it, or jump straight to that moment in the original message.

[Watch the 15-second demo · 1080p square at 60 fps](https://raw.githubusercontent.com/kirushaCrypto/telegram-filmstrip/voice-search/media/demo.mp4) · [Web A patch](changes.patch) · [UI](src/components/middle/search/VoiceSearch.tsx) · [Search and chapter logic](src/components/middle/search/voiceIndex.ts) · [Android experiment](android/README.md)

<a href="https://raw.githubusercontent.com/kirushaCrypto/telegram-filmstrip/voice-search/media/demo.mp4"><img src="media/preview.png" width="310" alt="Friday highlighted in two voice messages at 0:04 and 0:09"></a>

## What happens on screen

In the Studio Crew test chat, Nora says “Friday” at 0:04 and Mia at 0:09. One query finds both. The demo plays Nora’s match, opens Mia’s **Chapters** with the word still highlighted, then uses **Show in chat** to play the whole sentence in its original voice message.

The demo begins after the first indexing pass. Web A decodes two synthetic Opus recordings and runs its TinyASR WebAssembly worker locally. The fixture supplies model files and a fictional chat. The client computes the transcript, search results and word offsets. No live account data appears in the demo.

The recorder samples the working client’s UI animations and audio positions on a 60 Hz timeline. A separate compositor frames the screen, zooms in and marks taps. The soundtrack uses the two original clips at their measured offsets. The separate real-time browser test runs without the recording clock. The video illustrates interaction design and does not measure device performance.

## How to try it

1. Open a chat with played voice notes. Select the waveform with the magnifier next to the chat menu.
2. Choose **Index** to allow downloads of any required audio and language models. Wait for the local pass to finish. In the review build type **Friday** or **Friday morning**.
3. Preview Nora’s match. Open Mia’s **Chapters** and tap **Show in chat** on the sentence about the photo shoot. You can also jump directly from a match to the spoken word.
4. To try the optional checklist, reopen Mia’s **Chapters** and choose **Save moment** on the price list request. Go back, open the bookmark icon and choose **Make task**, then **Mark done**.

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

Run one review process at a time. The interactive preview needs a display. For an existing compatible Chromium, set CHROMIUM_PATH to its executable. The headless run used @sparticuz/chromium 158.0.1.

To re-render the walkthrough and preview, close the interactive preview first. Install FFmpeg with libx264 and AAC on PATH. The following commands install the video compositor dependency separately from the Telegram checkout. Run them in the same shell and checkout as above.

```bash
npm install --no-fund --no-audit --prefix ../render-tools @napi-rs/canvas@0.1.80
NODE_PATH="$(cd ../render-tools/node_modules && pwd)" python ../verification/record.py
```

The [capture script](verification/record.py) and [compositor](verification/compose.cjs) use a 430 × 830 CSS pixel viewport and the two included voice notes. The output is [media/demo.mp4](media/demo.mp4), a 15-second H.264 video with 900 frames and mono AAC audio.

The review build stages a test entry point, seeds model files in browser storage, mounts the real MiddleColumn, and uses Web A’s media loader and playback actions. A build-only plugin enables the client’s normal animated icon worker under APP_ENV=test. No authentication or Telegram backend connection is needed. Never deploy the review build. [ASR utilities](asr/README.md) include a separate command-line recognizer for audio checks.

## Scope and verification

- The opt-in index covers up to 20 recent eligible voice messages in the loaded thread. It skips unplayed, protected, ephemeral, timed, scheduled and pending messages. Each note is limited to 10 minutes and 4 MiB. Search uses normalized words and a final prefix, with repeated matches at distinct offsets.
- Chapter boundaries follow pauses, punctuation and a word limit. They are approximate. Bookmarks and tasks stay in the mounted chat only. They are not sent to Saved Messages or synced as Telegram tasks. The client can retain its usual media and model caches.
- In the normal client audio and language models may be downloaded. This feature adds no external transcription service. Search text, recognized words and PCM are processed locally. The standard player and chat actions retain their normal network behavior.
- Verified patch application, TypeScript, the Web A development build and 173 tests including six new search tests. The loopback UI test exercised actual recognition, both matches, Escape and reopening, preview playback, bookmarking, task completion, chapters and seeking in chat. No live-account, physical-device or Safari test was performed.
- The [separate native Android patch](android/README.md) searches existing local transcripts. It has 22 matcher checks and patch application checks. A full Android build remains unverified.

Independent contribution by Kirill, built with AI assistance, 29 December 2026. Unaffiliated with Telegram. Derived from Telegram Web A by Alexander Zinchuk and contributors. The Web A changes and review code are provided under [GPL-3.0-or-later](LICENSE). The Android patch and third-party components have their own notices. The two fictional voice notes are synthetic test material.
