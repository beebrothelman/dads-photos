#!/usr/bin/env python3
"""A bad connection for update.sh: like GitHub it sends a download on to another address and lets it carry on part-way (Range), but
it's slow and every connection ends after 12 MB. /count says how many bytes went out and how many downloads started part-way."""
import http.server, os, sys, time
N = {'sent': 0, 'on': 0, 'fresh': 0}
class H(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.0'
    def do_GET(s):
        if s.path == '/count':
            b = ' '.join(f'{k}={v}' for k, v in N.items()).encode(); s.send_response(200); s.end_headers(); s.wfile.write(b); N.update(sent=0, on=0, fresh=0); return
        if s.path == '/dads-photos.apk': s.send_response(302); s.send_header('Location', '/files/app'); s.end_headers(); return
        if s.path != '/files/app': return super().do_GET()
        size, r = os.path.getsize('dads-photos.apk'), s.headers.get('Range', ''); a = int(r[6:-1]) if r else 0
        if a >= size: s.send_response(416); s.end_headers(); return
        N['on' if a else 'fresh'] += 1
        s.send_response(206 if r else 200); s.send_header('Content-Length', str(size - a))
        if r: s.send_header('Content-Range', f'bytes {a}-{size - 1}/{size}')
        s.end_headers()
        with open('dads-photos.apk', 'rb') as f:
            f.seek(a); left = 12_000_000
            while left > 0 and (b := f.read(min(left, 250_000))):
                try: s.wfile.write(b)
                except OSError: return
                left -= len(b); N['sent'] += len(b); time.sleep(.05)
http.server.ThreadingHTTPServer(('', 8099), H).serve_forever()
