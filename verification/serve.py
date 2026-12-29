"""Serve the isolated Web A fixture on loopback, including byte ranges for audio seeking."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import io
import re
from threading import Event, Thread
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent / 'www'
HOST = '127.0.0.1'
PORT = 1235
ORIGIN = f'http://{HOST}:{PORT}'


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Content-Security-Policy', "connect-src 'self' blob: data:; frame-ancestors 'none'")
        super().end_headers()

    def guess_type(self, path):
        if path.endswith(('.mjs', '.js')):
            return 'text/javascript'
        if path.endswith('.gz'):
            return 'application/gzip'
        return super().guess_type(path)

    def send_head(self):
        path = urlsplit(self.path).path
        if path == '/':
            self.path = '/demo.html'
        if not re.fullmatch(r'/progressive/document900[13]', path):
            return super().send_head()

        data = (ROOT / path[1:]).read_bytes()
        total = len(data)
        start, end = 0, total - 1
        byte_range = self.headers.get('Range')
        if byte_range:
            match = re.fullmatch(r'bytes=(\d*)-(\d*)', byte_range)
            if match:
                first, last = match.groups()
                if first:
                    start = int(first)
                    if last:
                        end = min(int(last), end)
                else:
                    start = max(0, total - int(last or 0))
            if not match or start > end:
                self.send_response(416)
                self.send_header('Content-Range', f'bytes */{total}')
                self.end_headers()
                return None
            self.send_response(206)
            self.send_header('Content-Range', f'bytes {start}-{end}/{total}')
        else:
            self.send_response(200)
        self.send_header('Content-Type', 'audio/ogg')
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Length', str(end - start + 1))
        self.end_headers()
        return io.BytesIO(data[start:end + 1])


def start_server():
    if not (ROOT / 'demo.html').is_file():
        raise SystemExit('Build the fixture with builder.py first.')
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    Thread(target=server.serve_forever, daemon=True).start()
    return server


if __name__ == '__main__':
    with start_server() as httpd:
        print(ORIGIN + '/demo.html', flush=True)
        try:
            Event().wait()
        except KeyboardInterrupt:
            pass
        finally:
            httpd.shutdown()
