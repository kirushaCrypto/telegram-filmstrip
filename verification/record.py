"""Re-record the warm-index walkthrough on loopback with two synthetic voice notes.
Requires Chromium, Playwright and FFmpeg. The tap circles are recording overlays.
"""
import os
import subprocess
import tempfile
from pathlib import Path
from time import monotonic
from playwright.sync_api import sync_playwright
from serve import ORIGIN, start_server

ROOT = Path(__file__).resolve().parent
MEDIA = ROOT.parent / 'media'
MEDIA.mkdir(exist_ok=True)
FPS = 30


def film(path):
    with start_server() as httpd, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'), headless=True)
        page = browser.new_page(viewport={'width':430, 'height':830}, device_scale_factor=2,
                                has_touch=True, color_scheme='dark', locale='en-GB', service_workers='block')
        page.context.route('**/*', lambda r: r.continue_()
            if r.request.url.startswith((ORIGIN+'/', 'blob:', 'data:')) else r.abort())
        page.context.route_web_socket('**/*', lambda ws: ws.close())
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.set_default_timeout(10000)
        page.goto(ORIGIN + '/demo.html')
        find = page.locator
        text = lambda s: page.get_by_text(s, exact=True)
        find('.vs-trigger').click()
        text('Index 2 voice messages').click()
        find('.vs-row').nth(1).wait_for(timeout=100000)
        page.keyboard.press('Escape')
        find('.VoiceSearch').wait_for(state='detached')
        page.wait_for_timeout(450)
        frames = []
        start = monotonic()
        def now():
            return monotonic() - start
        def snap():
            before = now()
            fn = path / ('f%05d.jpg' % len(frames))
            page.screenshot(path=str(fn), type='jpeg', quality=95)
            frames.append(((before+now())/2, fn))
        def hold(seconds):
            until = now() + seconds
            while now() < until:
                snap()
        def tap(target, delay=.16):
            target.scroll_into_view_if_needed()
            box = target.bounding_box()
            x = box['x'] + box['width']/2
            y = box['y'] + box['height']/2
            # The overlay is local to the visible surface, with no pointer interception.
            page.evaluate("""([x,y])=>{
              const layer = document.querySelector('dialog[open]') || document.body
              const d = document.createElement('span')
              d.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;width:34px;height:34px;border-radius:50%;border:2px solid white;box-shadow:0 0 0 1px #0004,0 1px 5px #0005;background:#ffffff50;left:' + (x-17)+'px;top:'+(y-17)+'px'
              layer.append(d)
              d.animate([{transform:'scale(.7)',opacity:0},{transform:'scale(1)',opacity:1,offset:.3},{transform:'scale(1.48)',opacity:0}],{duration:480}).onfinish=()=>d.remove()
            }""", [x,y])
            hold(delay)
            t = now()
            page.touchscreen.tap(x, y)
            return t
        hold(1.45)
        tap(find('.vs-trigger'))
        hold(.8)
        for letter in 'Friday':
            page.keyboard.insert_text(letter)
            hold(.13)
        assert find('.VoiceSearch mark').count() == 2, find('.VoiceSearch').inner_text()
        hold(.85)
        page.screenshot(path=str(MEDIA/'preview.png'))
        nora = tap(find('[data-message="5"] .vs-play'))
        hold(1.65)
        tap(text('Chapters').last)
        hold(.9)
        # Read the request, save its original context, then turn the saved clip into a task.
        target = find('.vs-row').filter(has_text='price list')
        find('.vs-results').evaluate("(el)=>el.scrollTo({top:el.scrollHeight,behavior:'smooth'})")
        hold(.8)
        mia = tap(target.locator('.vs-play'))
        hold(3.2)
        tap(target.locator('.vs-actions button').first)
        hold(.52)
        tap(find('.vs-head button').first)
        hold(.57)
        tap(find('[aria-label="Saved moments"]'))
        hold(.9)
        tap(text('Make task'))
        hold(.85)
        tap(text('Mark done'))
        hold(.95)
        assert text('Completed').count() == 1
        tap(find('[aria-label="All voices"]'))
        hold(.83)
        end = tap(text('Show in chat').last)
        hold(1.62)
        assert not find('.VoiceSearch').count()
        assert not errors, errors[:2]
        duration = now()
        print('Duration, shots, taps',duration,len(frames),nora,mia,end, flush=True)
        browser.close()
        httpd.shutdown()
    # The real frame times determine the output cadence.
    listing = path/'sequence.txt'
    with listing.open('w') as f:
        for i,(t,fn) in enumerate(frames):
            nxt = frames[i+1][0] if i+1<len(frames) else duration
            f.write("file '"+fn.name+"'\noption framerate 1000\nduration %.6f\n" % (nxt-t))
        f.write("file '"+frames[-1][1].name+"'\noption framerate 1000\n")
    # Keep just the heard portions of the original test notes. Never capture the desktop microphone.
    filters = []
    for i,(at,offset,length) in enumerate([(nora,4.42,1.34),(mia,10.56,3.04),(end+.08,8.94,1.43)],1):
        filters.append(f'[{i}:a]atrim=start={offset}:duration={length},asetpts=N/SR/TB,afade=in:d=0.025,afade=out:st={length-.07}:d=0.07,adelay={round(at*1000)}:all=1[a{i}]')
    filters.append('[a1][a2][a3]amix=inputs=3:normalize=0,apad,asetpts=N/SR/TB[out]')
    subprocess.run(['ffmpeg','-loglevel','error','-y','-f','concat','-safe','0','-i',str(listing),
        '-i',str(ROOT/'nora.ogg'),'-i',str(ROOT/'mia.ogg'),'-i',str(ROOT/'mia.ogg'),
        '-filter_complex',';'.join(filters),'-map','0:v','-map','[out]','-vf','fps=30,format=yuv420p',
        '-t',str(duration-.04),'-c:v','libx264','-preset','medium','-threads','4','-crf','18',
        '-c:a','aac','-b:a','112k','-movflags','+faststart',str(MEDIA/'demo.mp4')],check=True)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as folder:
        film(Path(folder))
