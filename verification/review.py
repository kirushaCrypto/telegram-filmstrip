"""Open an isolated, network-restricted browser for interactive review."""
import os
import sys

from playwright.sync_api import sync_playwright
from serve import ORIGIN, start_server


def main():
    with start_server() as httpd, sync_playwright() as playwright:
        try:
            browser = playwright.chromium.launch(
                headless=False,
                executable_path=os.environ.get('CHROMIUM_PATH'),
            )
            context = browser.new_context(
                has_touch=True, viewport={'width': 430, 'height': 830},
                color_scheme='light' if '--light' in sys.argv else 'dark',
                service_workers='block',
            )
            context.route('**/*', lambda route: (
                route.continue_() if route.request.url.startswith((ORIGIN + '/', 'blob:', 'data:'))
                else route.abort()
            ))
            context.route_web_socket('**/*', lambda ws: ws.close())
            page = context.new_page()
            page.on('pageerror', lambda e: print(e.stack, flush=True))
            page.goto(ORIGIN + '/demo.html')
            page.wait_for_selector('.voice-duration', timeout=20000)
            print('Studio Crew · Offline Web A · Synthetic messages · Sending disabled')
            input('Press Enter to close the browser. ')
            browser.close()
        finally:
            httpd.shutdown()


if __name__ == '__main__':
    main()
