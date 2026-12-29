// The same TinyASR file recognizer runs in a Web Worker and in the test CLI.
// Use only the GitHub release below. Other model distributions can differ.
export const revision = 'c2e03f26442ab2e4b9e14c3919a85eede2f86d84';
export const files = [
  ['web/tinyasr.wasm', 'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7'],
  ['models/silero_vad.onnx.gz', '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13'],
  ['models/en-ru-uk.tzf.gz', '5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53']
].map(([path, hash]) => ({
  name: path.split('/').pop(),
  url: 'https://raw.githubusercontent.com/dkaraush/tinyasr/' + revision + '/' + path,
  hash
}));

export async function verify(file, bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
  if (hex !== file.hash) throw new Error('Checksum mismatch for ' + file.name);
  return bytes;
}

async function unpack(file, read) {
  const bytes = await verify(file, await read(file));
  if (!file.name.endsWith('.gz')) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function createRecognizer(read) {
  const [wasm, vad, model] = files;
  const {instance} = await WebAssembly.instantiate(await unpack(wasm, read), {
    env: {now: () => performance.now() / 1000}
  });
  const api = instance.exports;
  const decoder = new TextDecoder();
  // WASM memory can grow on every exported call. Never cache typed views.
  function stringAt(ptr) {
    if (!ptr) return '';
    const bytes = new Uint8Array(api.memory.buffer);
    const end = bytes.indexOf(0, ptr);
    if (end < 0) throw new Error('Invalid recognizer response');
    return decoder.decode(bytes.subarray(ptr, end));
  }
  function allocate(bytes) {
    const ptr = api.tinyasr_alloc(bytes.length);
    new Uint8Array(api.memory.buffer, ptr, bytes.length).set(bytes);
    return [ptr, bytes.length];
  }
  function checked(call) {
    const buf = allocate(new Uint8Array(512));
    try {
      const result = call(...buf);
      if (!result) throw new Error(stringAt(buf[0]) || 'TinyASR could not start');
      return result;
    } finally { api.tinyasr_dealloc(...buf); }
  }
  const voice = allocate(await unpack(vad, read));
  const weights = allocate(await unpack(model, read));
  let handle;
  try {
    handle = checked((p, n) => api.tinyasr_load(...weights, ...voice, p, n));
  } finally {
    api.tinyasr_dealloc(...weights);
    api.tinyasr_dealloc(...voice);
  }

  return function recognize(pcm, language, progress = () => {}) {
    if (!['en','ru','uk'].includes(language)) throw new Error('Choose en, ru or uk.');
    if (!pcm.length) throw new Error('Empty recording');
    const lang = allocate(new TextEncoder().encode(language + '\0'));
    let session;
    try {
      session = checked((p, n) => api.tinyasr_file_new(handle, lang[0], 4, p, n));
    } finally { api.tinyasr_dealloc(...lang); }
    const words = [];
    const readWords = () => {
      for (let ptr; (ptr = api.tinyasr_file_next(session));) {
        for (const word of JSON.parse(stringAt(ptr))) {
          if (!word.text.trim()) continue;
          words.push({text:word.text, start:word.start, end:word.end});
        }
      }
    };
    const chunk = 5 * 16000;
    const ptr = api.tinyasr_alloc(chunk * 4);
    try {
      for (let i = 0; i < pcm.length; i += chunk) {
        const part = pcm.subarray(i, i + chunk);
        new Float32Array(api.memory.buffer, ptr, part.length).set(part);
        api.tinyasr_file_push(session, ptr, part.length);
        readWords();
        progress(Math.floor(95 * (i + part.length) / pcm.length));
      }
      api.tinyasr_file_finish(session);
      readWords();
      progress(100);
      return words;
    } finally {
      api.tinyasr_dealloc(ptr, chunk * 4);
      api.tinyasr_file_free(session);
    }
  };
}
