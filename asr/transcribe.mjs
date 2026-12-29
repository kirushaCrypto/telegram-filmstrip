// Local command-line companion. Node 22+ and FFmpeg on PATH.
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createRecognizer} from './core.mjs';
const [language, path] = process.argv.slice(2);
if (!path || !['en','ru','uk'].includes(language)) {
  console.error('Usage: node asr/transcribe.mjs en|ru|uk recording.mp3');
  process.exit(1);
}
const {stdout, stderr, status, error} = spawnSync('ffmpeg', [
  '-nostdin', '-loglevel', 'error', '-i', resolve(path), '-vn',
  '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'
], {maxBuffer: 128 * 1024 * 1024});
if (error || status) throw error || new Error(stderr.toString());
const recognize = await createRecognizer(f => readFile(new URL('runtime/' + f.name, import.meta.url)));
const pcm = new Float32Array(stdout.buffer, stdout.byteOffset, stdout.byteLength / 4);
console.log(JSON.stringify(recognize(pcm, language)));
