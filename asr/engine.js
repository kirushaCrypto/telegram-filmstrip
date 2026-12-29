// Public browser API. Processing is sequential so several imports reuse one model.
(() => {
  'use strict';
  const workerURL = new URL('worker.mjs', document.currentScript.src);
  let worker, idle;
  let queue = Promise.resolve();

  function release() {
    clearTimeout(idle);
    worker?.terminate();
    worker = undefined;
  }

  async function run(blob, language, progress) {
    if (!window.isSecureContext || location.protocol === 'file:') {
      throw new Error('Voice import needs HTTPS or localhost. See the README.');
    }
    if (!window.DecompressionStream || !window.OfflineAudioContext || !window.Worker) {
      throw new Error('Use an up-to-date browser for local transcription.');
    }
    if (!blob?.size || blob.size > 64 * 1024 * 1024) {
      throw new Error('Please select a non-empty recording up to 64 MB.');
    }
    progress('Decoding audio');
    // decodeAudioData resamples to the OfflineAudioContext sample rate.
    const context = new OfflineAudioContext(1, 1, 16000);
    let decoded;
    try {
      decoded = await context.decodeAudioData(await blob.arrayBuffer());
    } catch {
      throw new Error('Cannot decode this file. Try a WAV or MP3 recording.');
    }
    if (decoded.duration > 15 * 60) throw new Error('Choose a clip up to 15 minutes long.');
    const pcm = new Float32Array(decoded.length);
    for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
      const samples = decoded.getChannelData(ch);
      for (let i = 0; i < samples.length; i++) pcm[i] += samples[i] / decoded.numberOfChannels;
    }
    decoded = null;
    clearTimeout(idle);
    try {
      worker ??= new Worker(workerURL, {type: 'module'});
      return await new Promise((resolve, reject) => {
        worker.onmessage = ({data}) => {
          if (data.error) reject(new Error(data.error));
          else if (data.progress) progress(data.progress);
          else resolve(data.words);
        };
        worker.onerror = () => reject(new Error('Could not start TinyASR. Check the browser and server.'));
        worker.postMessage({pcm, language}, [pcm.buffer]);
      });
    } catch (error) {
      release();
      throw error;
    } finally {
      if (worker) {
        worker.onmessage = worker.onerror = null;
        idle = setTimeout(release, 90_000);
      }
    }
  }

  window.VoiceASR = {
    transcribe(blob, lang = 'en', progress = () => {}) {
      const job = queue.then(() => run(blob, lang, progress));
      queue = job.catch(() => {});
      return job;
    }
  };
})();
