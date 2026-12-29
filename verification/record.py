"""Film a deterministic warm-index walkthrough of the real Web A component.

The isolated recording clock samples browser animations and seeks the original
media at 60 Hz. No search results or transcripts are injected. See test_ui.py
for a second, independent run with real-time audio and no recording clock.
"""
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

from playwright.sync_api import sync_playwright
from serve import ORIGIN, start_server

ROOT = Path(__file__).resolve().parent
MEDIA = ROOT.parent / 'media'
FPS = 60
LENGTH = 900
NORA = 270
JUMP = 550
PAUSE = 832

# Expose an output frame clock for animations. Still states need only one
# screenshot. Ogg decoding, playback controls and seeking use the browser.
CLOCK = """
() => {
  const starts = new WeakMap();
  let tick = 0;
  let playing;
  const proto = HTMLMediaElement.prototype;
  // The main chat player reapplies its saved playback speed on load.
  // Keep the native media element stationary between seeks in this test page.
  const rate = Object.getOwnPropertyDescriptor(proto, 'playbackRate');
  Object.defineProperty(proto, 'playbackRate', {
    ...rate, set() { rate.set.call(this, 0); }
  });
  // The host's system media controls require a non-zero rate. Each
  // second of sound below corresponds to one second in the finished clip.
  const session = navigator.mediaSession;
  if (session?.setPositionState) {
    const report = session.setPositionState.bind(session);
    session.setPositionState = state => report(state?.playbackRate === 0
      ? {...state, playbackRate: 1} : state);
  }
  const play = proto.play;
  proto.play = function() {
    this.playbackRate = 0;
    playing = this;
    return play.apply(this, arguments);
  };
  window.mediaInfo = () => playing && [playing.currentTime, playing.duration, playing.paused, playing.playbackRate];
  window.seekFrame = async s => {
    if (!playing || playing.paused || !playing.src) return;
    if (playing.playbackRate !== 0) playing.playbackRate = 0;
    if (Math.abs(playing.currentTime-s) < .00001) return;
    playing.currentTime = s;
    if (playing.seeking) await Promise.race([
      new Promise(resolve => playing.addEventListener('seeked',resolve,{once:true})),
      new Promise(resolve => setTimeout(resolve,130))
    ]);
  };
  function sample() {
    for (const a of document.getAnimations()) {
      if (!a.effect || a.playState === 'finished' || a.playState === 'idle') continue;
      const end = a.effect.getComputedTiming().endTime;
      if (!Number.isFinite(end)) continue;
      if (!starts.has(a)) {
        starts.set(a,tick);
        a.pause();
      }
      const elapsed = (tick-starts.get(a))*1000/60;
      if (elapsed < end) a.currentTime = elapsed;
      else a.finish();
    }
  }
  function collect() {
    sample();
    requestAnimationFrame(collect);
  }
  collect();
  window.advance = n => { tick = n; sample(); };
  window.settle = () => new Promise(resolve => requestAnimationFrame(() => {
    sample();
    requestAnimationFrame(() => { sample(); resolve(); });
  }));
}
"""


def capture(path):
    path.mkdir(exist_ok=True, parents=True)
    MEDIA.mkdir(exist_ok=True)
    with start_server() as httpd, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'), headless=True)
        page = browser.new_page(viewport={'width': 430, 'height': 830}, device_scale_factor=2.5,
                                has_touch=True, color_scheme='dark', locale='en-GB', service_workers='block')
        errors = []

        def guard(r):
            if r.request.url.startswith((ORIGIN + '/', 'blob:', 'data:')):
                r.continue_()
            else:
                errors.append('Off-site request ' + r.request.url)
                r.abort()

        page.context.route('**/*', guard)
        page.context.route_web_socket('**/*', lambda ws: ws.close())
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.set_default_timeout(12000)
        # Repeatable message timestamps even when the render runs near midnight.
        page.clock.set_fixed_time("2026-12-29T21:05:45")
        page.goto(ORIGIN + '/demo.html')
        find = page.locator
        find('.vs-trigger').click()
        page.get_by_text('Index 2 voice messages').click()
        find('.vs-row').nth(1).wait_for(timeout=100000)
        page.keyboard.press('Escape')
        find('.VoiceSearch').wait_for(state='detached')
        page.wait_for_timeout(600)
        page.evaluate('document.fonts.ready')
        # Hide the hardware keyboard caret, whose blink follows wall time.
        page.add_style_tag(content='.vs-query input {caret-color: transparent!important}')
        page.evaluate(CLOCK)
        data = dict(fps=FPS, frames=[], taps=[], swipe=[], audio=[])
        keys = dict(zip([151, 160, 167, 177, 186, 196], 'Friday'))
        frames = data['frames']

        def tap(target):
            if isinstance(target, tuple):
                x, y = target
            else:
                box = target.bounding_box()
                x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
                assert 0 < x < 430 and 0 < y < 830
                assert target.evaluate('(e,[x,y])=>e.contains(document.elementFromPoint(x,y))', [x, y])
            data['taps'].append(dict(f=f, x=x, y=y))
            page.touchscreen.tap(x, y)
            page.evaluate('window.settle()')
            page.evaluate("if (document.activeElement?.matches('button')) document.activeElement.blur()")
            print('tap', f, round(x), round(y), flush=True)

        def audio_start(filename, expected):
            page.wait_for_function('''s => {
              const m = window.mediaInfo();
              return m && !m[2] && m[1]>0 && Math.abs(m[0]-s) < .26;
            }''', arg=expected, timeout=4500)
            info = page.evaluate('window.mediaInfo()')
            print(filename, f, info, flush=True)
            assert abs(info[0]-expected) < .26 and info[3] == 0
            data['audio'].append(dict(file=filename, f=f, start=info[0]))
            return info[0]

        def checkpoint():
            (path / 'timeline.json').write_text(json.dumps(data))

        try:
            for f in range(LENGTH):
                # Full-rate samples during motion. The camera and taps are
                # composited at 60 fps even when the underlying UI is still.
                if not (f == 0 or 75 <= f <= 105 or 151 <= f <= 200 or
                        NORA <= f <= 362 or 393 <= f <= 420 or 445 <= f <= 487 or
                        JUMP <= f <= PAUSE+24):
                    frames.append(frames[-1])
                    continue
                page.evaluate('n => window.advance(n)', f)
                if f == 75:
                    tap(find('.vs-trigger'))
                    find('.vs-query input').wait_for()
                if f in keys:
                    page.keyboard.insert_text(keys[f])
                    page.evaluate('window.settle()')
                if f == 200:
                    assert find('.VoiceSearch mark').all_text_contents() == ['Friday', 'Friday']
                    assert find('.vs-query input').input_value() == 'Friday'
                    print(find('.VoiceSearch').inner_text(), flush=True)
                if f == NORA:
                    tap(find('[data-message="5"] .vs-play'))
                    nora = audio_start('nora.ogg', 4.42)
                if NORA < f <= 350:
                    page.evaluate('s=>window.seekFrame(s)', nora + (f-NORA)/FPS)
                    if 'duration' not in data['audio'][0] and not find('.vs-current').count():
                        data['audio'][0]['duration'] = (f-NORA)/FPS
                if f == 362:
                    assert not find('.vs-current').count() and 1 < data['audio'][0]['duration'] < 1.4
                if f == 393:
                    tap(find('[data-message="2"] .vs-actions button').first)
                    page.get_by_text('Voice chapters').wait_for()
                if f == 420:
                    assert find('.vs-row mark').all_text_contents() == ['Friday']
                    print(find('.VoiceSearch').inner_text(), flush=True)
                    total_scroll = find('.vs-results').evaluate('e=>e.scrollHeight-e.clientHeight')
                if 445 <= f <= 487:
                    t = (f-445)/42
                    p = t*t*t*(10 + t*(-15 + 6*t))
                    dist = min(125, total_scroll) * p
                    find('.vs-results').evaluate('(e,y)=>{e.scrollTop=y}', dist)
                    data['swipe'].append(dict(f=f, x=246+5*math.sin(math.pi*p), y=660-dist))
                if f == JUMP:
                    chapter = find('.vs-row').filter(has_text='photo shoot')
                    assert chapter.locator('mark').inner_text() == 'Friday'
                    tap(chapter.locator('.vs-actions button').last)
                if f == JUMP + 20:
                    find('.VoiceSearch').wait_for(state='detached', timeout=2000)
                    mia = audio_start('mia.ogg', 5.94)
                if JUMP+20 < f <= PAUSE:
                    page.evaluate('s=>window.seekFrame(s)', mia + (f-JUMP-20)/FPS)
                if f == PAUSE:
                    print('end', page.evaluate('window.mediaInfo()'), flush=True)
                    tap((87, 377))
                    page.wait_for_function('window.mediaInfo()[2]', timeout=3000)
                    data['audio'][-1]['duration'] = (f-JUMP-20)/FPS
                page.evaluate('window.settle()')
                fn = '%04d.png' % f
                page.screenshot(path=str(path / fn))
                frames.append(fn)
                if f in (75, 86, 100, 200, 300, 362, 420, 487, 559, 571, 600, 700, 800):
                    print(f, page.evaluate('window.mediaInfo()'), flush=True)
                    checkpoint()
                assert not errors, errors[:2]
            assert len(frames) == LENGTH
            checkpoint()
            print(data['audio'], flush=True)
            shutil.copyfile(path / frames[200], MEDIA / 'preview.png')
        except BaseException:
            print('Frame', f, 'Errors', errors[:2], 'media', page.evaluate('window.mediaInfo()'), flush=True)
            print(page.locator('body').inner_text()[-720:], flush=True)
            page.screenshot(path=str(path / 'error.png'))
            checkpoint()
            raise
        finally:
            browser.close()
            httpd.shutdown()


def mux(path, picture):
    data = json.loads((path / 'timeline.json').read_text())
    assert len(data['frames']) == LENGTH
    args = ['ffmpeg', '-loglevel', 'error', '-y']
    filters = []
    for i, clip in enumerate(data['audio']):
        args += ['-i', str(ROOT / clip['file'])]
        length = clip['duration']
        delay = round(clip['f']*48000/FPS)
        filters.append(f"[{i}:a]aresample=48000,atrim=start={clip['start']}:duration={length},"
                       f"asetpts=N/SR/TB,afade=in:d=0.023,afade=out:st={length-.067}:d=0.067,"
                       f"adelay={delay}S:all=1[a{i}]")
    filters.append('[a0][a1]amix=inputs=2:normalize=0,apad,asetpts=N/SR/TB[mix]')
    wav = path / 'mix.wav'
    subprocess.run(args + ['-filter_complex', ';'.join(filters), '-map', '[mix]', '-t', str(LENGTH/FPS),
                           '-ac', '1', '-ar', '48000', str(wav)], check=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(picture), '-i', str(wav),
                    '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
                    '-movflags', '+faststart', '-t', str(LENGTH/FPS), str(MEDIA / 'demo.mp4')], check=True)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as folder:
        take = Path(folder)
        capture(take)
        picture = take / 'picture.mp4'
        subprocess.run(['node', str(ROOT / 'compose.cjs'), str(take), str(picture)], check=True)
        mux(take, picture)
