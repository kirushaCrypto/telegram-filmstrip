import {createRecognizer} from './core.mjs';

async function readFile(file) {
  const local = new URL('runtime/' + file.name, import.meta.url);
  // Only preinstalled assets are permitted. Never follow a redirect off origin.
  const response = await fetch(local, {
    mode: 'same-origin', credentials: 'omit', redirect: 'error'
  });
  if (!response.ok) throw new Error('Missing ' + file.name + '. Run node asr/setup.mjs.');
  return new Uint8Array(await response.arrayBuffer());
}

let recognizer;
self.onmessage = async ({data}) => {
  try {
    if (!recognizer) {
      self.postMessage({progress: 'Loading TinyASR · 36 MB'});
      recognizer = await createRecognizer(readFile);
    }
    const progress = n => self.postMessage({progress: 'Transcribing on device · ' + n + '%'});
    progress(0);
    const words = recognizer(data.pcm, data.language, progress);
    self.postMessage({words});
  } catch (error) {
    self.postMessage({error: error.message || 'Could not transcribe this recording.'});
  }
};
