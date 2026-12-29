# Local speech recognition

The Web A patch runs its native TinyASR speech worker. The optional CLI and independent browser adapter in this directory use a newer TinyASR build to check the recordings outside Telegram. It accepts English, Russian and Ukrainian audio, with a single language hint per recording. Word times are estimates in seconds.

## Install for the offline Web A fixture

From the repository root, use Node.js 22+ to prefetch 36.2 MB of static resources. Skip this step if the verified runtime files are already bundled.

```sh
node asr/setup.mjs
```

Build and serve the fixture following the project README. Use localhost or HTTPS with a current desktop browser. Double-clicking an HTML file does not grant access to the worker. The server must serve .mjs as JavaScript and .gz as ordinary binary files without automatic decompression.

In these standalone tools only the installer connects to the pinned GitHub URLs. The worker requests assets from the same origin under `asr/runtime/` and refuses redirects. Those requests contain no audio, query or transcript. SHA-256 integrity checks run before decompression and execution. If updating the engine, check the licenses and re-pin all three hashes in `core.mjs`.

The browser API is `await VoiceASR.transcribe(blob, 'en', progressMessage => console.log(progressMessage))`. The output is an array of objects with text, start and end. Silence may yield an empty array. Local recognition requires WebAssembly SIMD, Web Crypto, DecompressionStream and Web Audio. Choose a browser-supported format such as WAV or MP3. The app decodes the whole clip and limits imports to 64 MiB and 15 minutes. Short clips are best on phones. The recognizer serializes imports and releases its worker after 90 idle seconds.

## Reproduce the word times

With Node.js 22+ and FFmpeg on PATH, run the setup command above and then

```sh
node asr/transcribe.mjs en verification/nora.ogg
node asr/transcribe.mjs ru /path/to/recording.wav
```

These two optional adapters use 16 kHz mono float samples and a beam width of 4. Web A uses its own bundled WebAssembly and beam width 2. Audio decoders and resamplers differ across platforms, so exact times and text may vary.

## Third-party components

* [TinyASR by Dmytro Karaush](https://github.com/dkaraush/tinyasr/tree/c2e03f26442ab2e4b9e14c3919a85eede2f86d84) provides the unmodified single-thread WebAssembly module and EN/RU/UK weights. This specific [upstream release](https://github.com/dkaraush/tinyasr/blob/c2e03f26442ab2e4b9e14c3919a85eede2f86d84/README.md#license) includes the models under Apache 2.0. See [TinyASR-LICENSE.txt](TinyASR-LICENSE.txt).
* [Silero VAD](https://github.com/snakers4/silero-vad), copyright 2020-present Silero Team, is used unmodified as packaged in the same commit. See [Silero-LICENSE.txt](Silero-LICENSE.txt) for the MIT license.
* Upstream credits [YODAS v3](https://huggingface.co/datasets/espnet/yodas3) by ESPnet as a primary training dataset under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Its dataset card provides additional attribution.
