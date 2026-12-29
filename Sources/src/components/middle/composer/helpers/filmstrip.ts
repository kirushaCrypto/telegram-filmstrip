const GAP = 8;
const MAX_EDGE = 1920;

export function getStripLayout(width: number, height: number) {
  if (!width || !height || !Number.isFinite(width + height)) throw new Error('No frame');
  const vertical = width >= height;
  const scale = Math.min(1, (MAX_EDGE - 2 * GAP) / Math.max(width, height, 3 * Math.min(width, height)));
  const w = Math.max(1, Math.floor(width * scale));
  const h = Math.max(1, Math.floor(height * scale));

  return {
    frameWidth: w,
    frameHeight: h,
    width: vertical ? w : w * 3 + GAP * 2,
    height: vertical ? h * 3 + GAP * 2 : h,
    dx: vertical ? 0 : w + GAP,
    dy: vertical ? h + GAP : 0,
  };
}

export function moveMarker(markers: number[], index: number, position: number) {
  const min = index ? markers[index - 1] + 1 : 0;
  const max = index < 2 ? markers[index + 1] - 1 : 999;
  return markers.map((value, i) => (index === i ? Math.max(min, Math.min(max, position)) : value));
}

function waitFor(video: HTMLVideoElement, event: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(fail, 8000);
    function clear() {
      window.clearTimeout(timer);
      video.removeEventListener(event, ready);
      video.removeEventListener('error', fail);
      signal.removeEventListener('abort', fail);
    }
    function fail() {
      clear();
      reject(new Error('Cannot decode video'));
    }
    function ready() {
      clear();
      resolve();
    }
    video.addEventListener(event, ready);
    video.addEventListener('error', fail);
    signal.addEventListener('abort', fail);
  });
}

export async function extractStrip(
  blobUrl: string, markers: number[], signal: AbortSignal,
) {
  if (!blobUrl.startsWith('blob:') || signal.aborted) throw new Error('Local source required');
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    const loaded = waitFor(video, 'loadeddata', signal);
    video.src = blobUrl;
    await loaded;
    const { duration } = video;
    if (!Number.isFinite(duration) || duration <= 0 || signal.aborted) throw new Error('No duration');
    const layout = getStripLayout(video.videoWidth, video.videoHeight);
    const canvas = document.createElement('canvas');
    canvas.width = layout.width;
    canvas.height = layout.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No canvas');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const [index, marker] of markers.entries()) {
      const at = marker * duration / 1000;
      if (video.currentTime !== at) {
        const seek = waitFor(video, 'seeked', signal);
        video.currentTime = at;
        await seek;
      }
      if (signal.aborted) throw new Error('Cancelled');
      ctx.drawImage(video, index * layout.dx, index * layout.dy, layout.frameWidth, layout.frameHeight);
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.94));
    if (!blob || blob.type !== 'image/jpeg' || signal.aborted) throw new Error('Cannot export');
    return { blob, duration };
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}
