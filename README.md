# Filmstrip for Telegram Web A

Pick three moments from a clip, adjust the markers and preview a single photo. All three frames are extracted on the device.

[Watch the 18-second video](media/demo.mp4) · [Integration patch](changes.patch) · [UI source](Sources/src/components/middle/composer/Filmstrip.tsx) · [Tests](Sources/src/components/middle/composer/helpers/filmstrip.test.ts)

<a href="media/demo.mp4"><img src="media/preview.png" width="310" alt="Three local video frames with adjustable markers"></a>

Recorded in the modified Telegram Web A interface with a fictional group and an offline test fixture. The video stops before sending. A separate browser test clicks Send and checks the intercepted client action. No live account or delivery was involved.

## Try it

Pick three moments from one local video and share them as a single photo. Choose Attach → Photo or Video → verification/orbit.mp4. In Send Video, choose More options → Create Filmstrip. Move the three markers, then choose Use as Photo. Review the JPEG in Send Photo. Sending is a separate action.

### Behavior and boundaries

This lives in the attachment preview menu for a single, unedited, supported video sent as media, with photo permission. The timeline enforces ordered positions. A local video element seeks to each point and a canvas produces a JPEG up to 1920 pixels on its longest edge. Landscape frames stack vertically. Portrait frames sit side by side. An abort controller cancels obsolete reads. The component releases video resources and preview URLs. Closing the editor before applying keeps the video. Applying replaces only the draft attachment. Reattach the original to use the video again.

The browser must decode the source. Retry handles failed reads after the editor opens. Very short clips can resolve multiple times to the same frame. The synthetic sample is an original geometric animation, with its C++ generator included. There is no remote processor or new transport. The resulting image is independent of video cover selection.

## Apply to Web A

Apply changes.patch to the pinned upstream below. Sources/ contains the full modified files from the standalone change for inspection. WEB_A_REVISION records the tested standalone Web A commit in the development workspace. Only the patch belongs in the client. The verification directory is for offline review.

### Linux or macOS

From a clean clone of this repository with Git, Node.js and npm installed, run the following in Bash. The public upstream checkout is pinned to the revision used for this contribution.

```bash
set -e
git init web-a
cd web-a
git remote add origin https://github.com/Ajaxy/telegram-tt.git
git fetch --depth 1 origin 5ccf8da8192c3013ef64609d4624dc94b33a3c6a
git checkout --detach FETCH_HEAD
git apply --check ../changes.patch
git apply ../changes.patch
npm ci --no-audit --no-fund
mkdir -p tests
test -f tests/init.ts || cp ../verification/init.ts tests/init.ts
APP_ENV=test npm run build:dev -- --outDir ../client-build
npm test
```

To run the optional offline UI check, continue in the same directory. It requires Python 3.12 and a Chromium build capable of decoding H.264 for video tests.

```bash
python3 -m venv ../review-env
source ../review-env/bin/activate
python -m pip install playwright==1.62.0
python -m playwright install chromium
python ../verification/builder.py
python ../verification/test_ui.py
```

### Windows

Run the following in PowerShell 7 from the directory containing this README. Use a short local path and a new checkout. Git, Node.js and npm are required. The upstream package requests Node ^24.15 or ^26 and npm ^12. This review used Linux, Node 24.24.0 and npm 11.21.3, which emitted an engine warning. The lockfile and production dependencies are unchanged. The first fetch, npm install and Playwright setup need network access.

```powershell
git init web-a
Set-Location web-a
git remote add origin https://github.com/Ajaxy/telegram-tt.git
git fetch --depth 1 origin 5ccf8da8192c3013ef64609d4624dc94b33a3c6a
git checkout --detach FETCH_HEAD
npm ci --no-audit --no-fund
if (!(Test-Path tests/init.ts)) {
  New-Item -ItemType Directory -Force tests | Out-Null
  Copy-Item ../verification/init.ts tests/init.ts
}
npm test
git apply --check ../changes.patch
git apply ../changes.patch
$env:APP_ENV = "test"
npm run build:dev -- --outDir ../client-build
npm test
```

The pinned public checkout references a missing, ignored tests/init.ts. The one-line setup file imports the installed jest-dom matchers for Vitest. It stays outside the change. Expect 167 tests at baseline and 170 after patching. The client build runs in development mode with APP_ENV=test. It does not require a Telegram account. A normal live dev server has separate prerequisites in the upstream README.

### Exercise the UI locally

Use an empty checkout with no Telegram environment variables or account data. Continue from web-a with Python 3.12 and an H.264-capable Chromium build. These optional review tools stay outside the client change.

```powershell
python -m venv ../review-env
$py = "../review-env/Scripts/python.exe"
& $py -m pip install playwright==1.62.0
& $py -m playwright install chromium
$env:PYTHONUTF8 = "1"
& $py ../verification/builder.py
& $py ../verification/test_ui.py
& $py ../verification/review.py film --dark
```

The Vite review build uses the patched MiddleColumn, Composer, dialogs and actual UI events. It mounts a fictional group, injects a fixed clock in Europe/Moscow and replaces the backend with an in-memory action recorder. The test server listens on 127.0.0.1 port 1235. The Playwright context blocks external HTTP, WebSockets and service workers. Run only one review command at a time. Press Enter in the terminal to close an interactive preview. Add --dark for dark mode. Keep verification outside the app and never deploy its output. The builder temporarily stages three files at the checkout root, refusing to overwrite them.

Headless UI checks used Playwright Python 1.62.0 with a separate Chromium binary from @sparticuz/chromium 158.0.1. Set CHROMIUM_PATH to a local compatible executable if your Playwright browser lacks H.264. The PowerShell instructions and headed mode have not been tested on Windows. The recorded work was verified on Chromium in Linux. No live delivery, iOS Safari, physical iPhone or production deployment was tested.

### Attribution

Independent contribution for Telegram Web A 13.0.9. Based on [Ajaxy/telegram-tt](https://github.com/Ajaxy/telegram-tt/tree/5ccf8da8192c3013ef64609d4624dc94b33a3c6a) by Alexander Zinchuk and contributors. Changes dated 2026-12-29. Source, modifications and review code are provided under GPL-3.0-or-later. See LICENSE. Upstream copyright and third-party notices remain applicable. This work is unaffiliated with Telegram.
