"""Loopback-only Playwright test. Exercises the actual worker and rendered controls."""
from pathlib import Path
import os
import time
from playwright.sync_api import sync_playwright
from serve import ORIGIN, start_server

def run():
    with start_server() as httpd, sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True)
        page = browser.new_page(viewport={'width':430,'height':830}, color_scheme='dark', has_touch=True, service_workers='block')
        errors = []
        blocked = []
        def guard(r):
            if r.request.url.startswith((ORIGIN+'/', 'blob:', 'data:')): r.continue_()
            else:
                blocked.append(r.request.url)
                r.abort()
        page.context.route('**/*', guard)
        page.context.route_web_socket('**/*', lambda ws: ws.close())
        page.on('console',lambda msg: (errors.append(msg.text), print(msg.text[:600],flush=True)) if msg.type == 'error' else None)
        page.on('pageerror',lambda e: (errors.append(e), print(e.stack[:1800],flush=True)))
        page.set_default_timeout(12000)
        page.goto(ORIGIN + '/demo.html')
        try:
            page.locator('.vs-trigger').wait_for()
            page.wait_for_timeout(650)
            page.screenshot(path='/tmp/first.png')
            start = time.time()
            page.locator('.vs-trigger').click()
            page.get_by_text('Index 2 voice messages').click()
            page.locator('.vs-query input').fill('Friday')
            page.locator(".vs-row:nth-child(2), .vs-error").first.wait_for(timeout=60000)
            print('Seconds',time.time()-start)
            print(page.locator('.VoiceSearch').inner_text())
            page.screenshot(path='/tmp/hits.png')
            assert page.locator('.VoiceSearch mark').all_text_contents() == ['Friday', 'Friday']
            page.locator('.vs-query input').fill('photo shoot')
            page.get_by_text('1 match', exact=True).wait_for()
            assert page.locator('.vs-row[data-message="2"] mark').all_text_contents() == ['photo', 'shoot']
            page.locator('.vs-query input').fill('Friday')
            page.get_by_text('2 matches', exact=True).wait_for()
            page.keyboard.press('Escape')
            page.locator('.VoiceSearch').wait_for(state='detached')
            page.locator('.vs-trigger').click()
            page.locator('.vs-row[data-message="2"] .vs-play').click()
            page.wait_for_timeout(650)
            print(page.locator('.VoiceSearch').inner_text())
            page.screenshot(path='/tmp/play.png')
            assert page.locator('.vs-current .vs-play[aria-label^="Pause"]').count() == 1
            head = page.locator('.vs-current .vs-playhead')
            before = head.bounding_box()['x']
            page.wait_for_timeout(130)
            assert head.bounding_box()['x'] > before
            page.locator('.vs-row[data-message="2"] .vs-bookmark').click()
            page.locator('[aria-label="Saved moments"]').click()
            page.get_by_text('Make task').click()
            page.get_by_text('Mark done').click()
            page.get_by_text('Completed').wait_for()
            page.locator('[aria-label="All voices"]').click()
            page.get_by_text('Chapters').last.click()
            page.get_by_text('Voice chapters').wait_for()
            assert page.locator('.vs-row').filter(has_text='photo shoot').locator('mark').inner_text() == 'Friday'
            page.wait_for_timeout(360)
            page.screenshot(path='/tmp/chapters.png')
            page.get_by_label('Back',exact=True).last.click()
            page.get_by_text('Show in chat').last.click()
            page.wait_for_timeout(700)
            page.screenshot(path='/tmp/end.png')
            print(page.locator('body').inner_text()[:460])
            assert not page.locator('.VoiceSearch').count()
            assert '0:09' in page.locator('body').inner_text() or '0:10' in page.locator('body').inner_text()
            print('blocked',blocked,'errors',len(errors))
            assert not errors and not blocked
        except BaseException:
            page.screenshot(path='/tmp/error.png')
            print(page.locator('body').inner_text()[-660:])
            raise
        finally:
            browser.close()
            httpd.shutdown()

if __name__ == '__main__': run()
