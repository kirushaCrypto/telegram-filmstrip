'use strict';

// Run with Node.js, @napi-rs/canvas 0.1.80 and FFmpeg with libx264.
// node compose.cjs <capture directory> <silent output.mp4> [square edge in pixels]
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { pipeline } = require('node:stream/promises');

// Screen, camera anchors and gestures share the capture's CSS coordinates.
const W = 430, H = 830, rim = 12, margin = 124;
const fit = 1080 * 0.93 / (H + 2 * rim);

function ease(f, start, end) {
  const t = Math.max(0, Math.min(1, (f - start) / (end - start)));
  return t * t * t * (10 + t * (6 * t - 15));
}

function camera(f) {
  // Hold both cards through the swipe. Recenter on the actual chat playback
  // as the sheet leaves, then ease back to the same framing as the first shot.
  const enter = ease(f, 99, 153);
  const listen = ease(f, 551, 617);
  const hold = 1 - ease(f, 720, 809);
  return {
    zoom: fit + ((1.94 - fit) * enter + (2.23 - 1.94) * listen) * hold,
    y: H / 2 + ((465 - H / 2) * enter + (404 - 465) * listen) * hold,
  };
}

function backdrop(size) {
  const canvas = createCanvas(size, size);
  const g = canvas.getContext('2d');
  const pixels = g.createImageData(size, size);
  // Very slight fixed dither keeps the pearlescent gradient smooth after encoding.
  let noise = 51;
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const light = Math.exp(-3.2 * ((u - 0.47) ** 2 + (v - 0.36) ** 2));
      const cool = Math.exp(-2.2 * ((u - 0.13) ** 2 + (v - 1.03) ** 2));
      const violet = Math.exp(-3.1 * ((u - 0.97) ** 2 + (v - 0.18) ** 2));
      noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0;
      const grain = 2.2 * (noise / 4294967296 - 0.5);
      pixels.data[i++] = 235 + 14 * light - 28 * cool + grain;
      pixels.data[i++] = 234 + 15 * light - 11 * cool - 13 * violet + grain;
      pixels.data[i++] = 249 + 6 * light - 2 * cool + grain;
      pixels.data[i++] = 255;
    }
  }
  g.putImageData(pixels, 0, 0);
  return canvas;
}

// A continuous curve at the four glass corners, shared by the display mask
// and each concentric layer of the housing.
function outline(g, pad) {
  const r = 51 + pad, k = r * 0.638;
  const x = -pad, y = -pad, w = W + pad, h = H + pad;
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(w - r, y);
  g.bezierCurveTo(w - r + k, y, w, y + r - k, w, y + r);
  g.lineTo(w, h - r);
  g.bezierCurveTo(w, h - r + k, w - r + k, h, w - r, h);
  g.lineTo(x + r, h);
  g.bezierCurveTo(x + r - k, h, x, h - r + k, x, h - r);
  g.lineTo(x, y + r);
  g.bezierCurveTo(x, y + r - k, x + r - k, y, x + r, y);
  g.closePath();
}

function gradient(g, axis, stops) {
  const fill = g.createLinearGradient(...axis);
  for (const [at, color] of stops) fill.addColorStop(at, color);
  return fill;
}

function pill(g, x, y, w, h, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}

function housing() {
  // Rasterize the machined edge, reflections and shadows once at 3x.
  const density = 3;
  const canvas = createCanvas((W + margin * 2) * density, (H + margin * 2) * density);
  const g = canvas.getContext('2d');
  g.scale(density, density);
  g.translate(margin, margin);
  function layer(pad, fill) {
    outline(g, pad);
    g.fillStyle = fill;
    g.fill();
  }
  g.save();
  for (const [blur, dy, opacity] of [[34, 13, 0.35], [15, 7, 0.40], [4, 2, 0.48]]) {
    g.shadowColor = `rgba(18,19,45,${opacity})`;
    g.shadowBlur = blur * density;
    g.shadowOffsetY = dy * density;
    layer(rim - 1, '#17171b');
  }
  g.restore();

  for (const [left, y, length] of [[true, 132, 32], [true, 197, 62], [true, 276, 62], [false, 223, 101]]) {
    const x = left ? -rim - 3 : W + rim - 2;
    const edge = gradient(g, [x, y, x, y + length], [
      [0, '#111018'], [0.024, '#a5a5ae'], [0.08, '#504e54'], [0.58, '#2b2a31'],
      [0.93, '#464650'], [0.962, '#94949a'], [1, '#17151a'],
    ]);
    pill(g, x, y, 5, length, 2, '#0f0f15');
    pill(g, x + 0.57, y + 0.4, 3.8, length - 0.8, 1.5, edge);
    pill(g, left ? x + 2 : x + 1, y + 2, 2, length - 4, 1, '#0a0a11b0');
  }

  layer(rim, '#111116');
  layer(11.45, gradient(g, [0, -12, 0, H + 12], [
    [0, '#777782'], [0.003, '#e1e1e8'], [0.009, '#666673'], [0.026, '#2a2a32'],
    [0.053, '#a7a7b3'], [0.081, '#494850'], [0.21, '#38373f'], [0.48, '#5b5b67'],
    [0.74, '#313139'], [0.923, '#45434c'], [0.957, '#94939c'], [0.976, '#212128'],
    [0.992, '#5d5e66'], [0.998, '#8e8d92'], [1, '#26262a'],
  ]));
  layer(10.3, gradient(g, [-11, 0, W + 11, 0], [
    [0, '#8c8c96'], [0.003, '#27272e'], [0.009, '#161619'], [0.049, '#575760'],
    [0.105, '#16151a'], [0.86, '#16161d'], [0.95, '#505055'], [0.992, '#14131b'],
    [0.997, '#1e1d23'], [1, '#787782'],
  ]));
  g.fillStyle = '#18181dcf';
  for (const x of [-rim, W + rim - 4]) {
    for (const y of [83, H - 86]) g.fillRect(x, y, 4, 3);
  }
  layer(8.7, '#050508');
  layer(7.7, gradient(g, [0, 0, W, H], [
    [0, '#16161a'], [0.24, '#08080b'], [0.68, '#050507'], [1, '#111115'],
  ]));
  pill(g, W / 2 - 30, -8.2, 60, 2.5, 1.25, '#333239');
  pill(g, W / 2 - 29.8, -8.2, 59.6, 2, 1, '#030305');
  return canvas;
}

function touch(g, age, release, { x, y }) {
  // Anticipate contact briefly, compress at the event and dissolve on release.
  const appear = ease(age, -11, -2);
  const fade = 1 - ease(release, 0, 21);
  if (!appear || !fade) return;
  const radius = 11 + 8.5 * appear - 4 * ease(age, -4, 1) + 11 * ease(release, 0, 19);
  g.save();
  g.globalAlpha = appear * fade;
  g.beginPath();
  g.arc(x, y, radius, 0, Math.PI * 2);
  g.fillStyle = 'rgba(248,250,255,0.27)';
  g.fill();
  g.strokeStyle = 'rgba(0,0,18,0.18)';
  g.lineWidth = 3.2;
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.86)';
  g.lineWidth = 1.45;
  g.stroke();
  g.restore();
}

function gestures(g, f, taps, swipe) {
  for (const tap of taps) touch(g, f - tap.f, f - tap.f, tap);
  if (swipe.length) {
    const point = swipe.find(p => p.f >= f) || swipe.at(-1);
    touch(g, f - swipe[0].f, f - swipe.at(-1).f, point);
  }
}

async function* render(dir, size, { frames, taps, swipe }) {
  const canvas = createCanvas(size, size);
  const g = canvas.getContext('2d');
  const background = backdrop(size);
  const body = housing();
  let shot;
  for (let f = 0; f < frames.length; f++) {
    if (frames[f] !== frames[f - 1]) shot = await loadImage(readFileSync(join(dir, frames[f])));
    const { zoom, y } = camera(f);
    const scale = size * zoom / 1080;
    g.drawImage(background, 0, 0);
    g.save();
    g.setTransform(scale, 0, 0, scale, size / 2 - W * scale / 2, size / 2 - y * scale);
    g.imageSmoothingQuality = 'high';
    g.drawImage(body, -margin, -margin, W + margin * 2, H + margin * 2);
    outline(g, 0);
    g.clip();
    g.drawImage(shot, 0, 0, W, H);
    gestures(g, f, taps, swipe);
    g.restore();
    // Own the pixel buffer until FFmpeg has consumed the stream chunk.
    yield Buffer.from(canvas.data());
  }
}

async function main(dir, out, resolution = '1080') {
  const size = Number(resolution);
  if (!dir || !out || !Number.isInteger(size) || size <= 0 || size % 2) {
    throw new Error('Usage: node compose.cjs <capture directory> <output.mp4> [even edge size]');
  }
  const timeline = JSON.parse(readFileSync(join(dir, 'timeline.json'), 'utf8'));
  if (timeline.fps !== 60 || !timeline.frames.length) throw new Error('Expected a 60 fps capture');
  // Supersample the moving screen and bezel so the fine chat wallpaper and
  // hairlines stay stable during the push-in and pullback.
  const raster = size * 1.5;
  const ffmpeg = spawn('ffmpeg', [
    '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${raster}x${raster}`,
    '-r', String(timeline.fps), '-i', 'pipe:0', '-an',
    '-vf', `scale=${size}:${size}:out_color_matrix=bt709:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p`,
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'medium', '-crf', '16',
    '-threads', '5', '-movflags', '+faststart', out,
  ], { stdio: ['pipe', 'ignore', 'inherit'] });
  const [[code]] = await Promise.all([
    once(ffmpeg, 'close'),
    pipeline(render(dir, raster, timeline), ffmpeg.stdin),
  ]);
  if (code !== 0) throw new Error(`FFmpeg exited with code ${code}`);
}

main(...process.argv.slice(2)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
