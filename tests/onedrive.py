"""A pretend OneDrive for the virtual phone: Microsoft's sign-in, list, small pictures and recycle bin, with their awkward habits
(pages, slow-downs, expiring sign-ins, pictures at another address). Never a real account.  onedrive.py <photos dir> [port]"""
import base64, datetime, hashlib, http.server, io, json, os, sys, threading, time, urllib.parse
from PIL import Image, ImageFilter
D = sys.argv[1]; PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8098; HOST = f'http://10.0.2.2:{PORT}'
CLIENT = 'c456c19c-5777-417f-8826-1d639e43563c'
items, data, bin_, codes, log = {}, {}, {}, {}, []; keys = {'access': '', 'refresh': '', 'n': 0}; busy = {'thumb': 3, 'batch': 1}; off = {'down': False, 'revoked': False}
desk = {'key': '', 'items': []}
changes = []                      # item ids in the order they changed
def folder(i, name, up): items[i] = {'id': i, 'name': name, 'size': 0, 'folder': {'childCount': 1}, 'parentReference': {'id': up}}; changes.append(i)
def photo(i, name, up, b, taken=None, mime='image/jpeg'):
    w, h = Image.open(io.BytesIO(b)).size if mime == 'image/jpeg' else (0, 0)
    items[i] = {'id': i, 'name': name, 'size': len(b), 'file': {'mimeType': mime, 'hashes': {'quickXorHash': base64.b64encode(hashlib.sha1(b).digest()).decode()}}, 'parentReference': {'id': up}, 'fileSystemInfo': {'lastModifiedDateTime': '2010-01-02T03:04:05Z'}}
    if w: items[i]['image'] = {'width': w, 'height': h}
    if taken: items[i]['photo'] = {'takenDateTime': taken}
    data[i] = b; changes.append(i)
def jpg(im, q=90): o = io.BytesIO(); im.save(o, 'JPEG', quality=q); return o.getvalue()
raw = lambda n: open(f'{D}/DCIM/Camera/{n}.jpg', 'rb').read(); im = lambda n: Image.open(io.BytesIO(raw(n))).convert('RGB')
items['ROOT!0'] = {'id': 'ROOT!0', 'name': 'root', 'root': {}, 'folder': {}, 'size': 0}; changes.append('ROOT!0')
folder('F!1', 'Pictures', 'ROOT!0'); folder('F!2', 'Mexico 2004', 'F!1'); folder('F!3', 'Camera Roll', 'F!1'); folder('F!4', 'Old PC', 'ROOT!0')
a = im('a2'); photo('P!11', 'm1.jpg', 'F!2', jpg(a.filter(ImageFilter.GaussianBlur(11))), '2004-06-12T10:00:00Z'); photo('P!12', 'm2.jpg', 'F!2', jpg(a), '2004-06-12T10:00:03Z'); photo('P!13', 'm3.jpg', 'F!2', jpg(a.crop((25, 15, 1580, 1240))), '2004-06-12T10:00:06Z')
photo('P!14', 'c1.jpg', 'F!3', raw('c1'), '2026-01-01T10:00:00Z')                                    # the same photo as on the phone
s = jpg(im('b1').crop((100, 50, 1300, 900))); photo('P!15', 'garden.jpg', 'F!2', s, '2006-07-01T09:00:00Z'); photo('P!16', 'garden (1).jpg', 'F!4', s, '2006-07-01T09:00:00Z')
photo('D!1', 'taxes.pdf', 'F!4', b'%PDF' + b'x' * 90000, mime='application/pdf'); photo('D!2', 'icon.png', 'F!4', jpg(Image.new('RGB', (40, 40))))
class H(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(s, *a): pass
    def out(s, code, body=b'', kind='application/json', **h):
        if isinstance(body, (dict, list)): body = json.dumps(body).encode()
        s.send_response(code); s.send_header('Content-Type', kind); s.send_header('Content-Length', str(len(body)))
        for k, v in h.items(): s.send_header(k.replace('_', '-'), v)
        s.end_headers(); s.wfile.write(body)
    def do_POST(s): s.go(s.rfile.read(int(s.headers.get('Content-Length') or 0)))
    def do_DELETE(s): s.go(b'')
    def do_GET(s): s.go(b'')
    def go(s, body):
        u = urllib.parse.urlsplit(s.path); p, q = urllib.parse.unquote(u.path), dict(urllib.parse.parse_qsl(u.query)); log.append(f'{s.command} {p}')
        if p == '/test': return s.out(200, {'bin': sorted(bin_), 'log': log[-400:], 'refreshed': keys['n']})
        if p == '/test/set': off.update({k: v == '1' for k, v in q.items() if k in off}); keys['access'] = keys['access'] if q.get('expire') != '1' else 'gone'; return s.out(200, {})
        # And a pretend C&J Media, for Report a problem.
        if p == '/api/photos/pair': f = json.loads(body); log.append('PAIR ' + json.dumps(f)); return s.out(200, {'key': 'desk-key'}) if f['code'] == 'abcdefghjk' and not desk['key'] and not desk.update(key='desk-key') else s.out(404, {'detail': 'That link has been used or is too old. Ask Jason for a new one.'})
        if p == '/api/photos/notes': log.append('NOTES ' + json.dumps(json.loads(body))); return s.out(200, {'ok': True}) if s.headers.get('x-photos-key') == desk['key'] else s.out(404, {'detail': 'Not Found'})
        if p.startswith('/api/photos/bugs'):
            if off['down']: s.close_connection = True; s.connection.close(); return
            if s.headers.get('x-photos-key') != desk['key'] or not desk['key']: return s.out(404, {'detail': 'Not Found'})
            if s.command == 'GET': return s.out(200, {'items': desk['items'][::-1]})
            f = json.loads(body); log.append('REPORT ' + p + ' ' + json.dumps(f))
            if p.endswith('/answer'): desk['items'][-1].update(status='fixed', question='', reply='Both signs are grouped now.'); return s.out(200, {'ok': True})
            desk['items'].append({'id': 'b%d' % (len(desk['items']) + 1), 'at': int(time.time()), 'kind': f['kind'], 'title': '', 'text': f['text'], 'status': 'asking', 'question': 'Which day was it?', 'reply': ''}); return s.out(200, {'ok': True, 'id': 'b1'})
        if p == '/test/unlink': desk.update(key=''); return s.out(200, {})
        if off['down']: s.close_connection = True; s.connection.close(); return
        if p == '/login/authorize':
            assert q['client_id'] == CLIENT and q['redirect_uri'] == 'media.cj.photos://signin' and q['code_challenge_method'] == 'S256' and q['response_type'] == 'code' and 'offline_access' in q['scope']
            c = 'code%d' % len(codes); codes[c] = q['code_challenge']; return s.out(302, Location=f"media.cj.photos://signin?code={c}&state={q['state']}")
        if p == '/login/token':
            f = dict(urllib.parse.parse_qsl(body.decode()))
            if f['grant_type'] == 'authorization_code': ok = codes.pop(f['code'], None) == base64.urlsafe_b64encode(hashlib.sha256(f['code_verifier'].encode()).digest()).decode().rstrip('=')
            else: ok = f['refresh_token'] == keys['refresh'] and not off['revoked']
            if not ok or f['client_id'] != CLIENT or 'client_secret' in f: return s.out(400, {'error': 'invalid_grant'})
            keys['n'] += 1; keys['access'] = f"at{keys['n']}"; keys['refresh'] = f"rt{keys['n']}"; return s.out(200, {'access_token': keys['access'], 'refresh_token': keys['refresh'], 'expires_in': 3600})
        if p.startswith('/pic/'):
            if s.headers.get('Authorization'): log.append('LEAK'); return s.out(500)
            _, _, i, size = p.split('/'); m = Image.open(io.BytesIO(data[i])).convert('RGB'); m.thumbnail((int(size), int(size))); return s.out(200, jpg(m, 85), 'image/jpeg')
        if s.headers.get('Authorization') != 'Bearer ' + keys['access']: return s.out(401, {'error': {'code': 'InvalidAuthenticationToken'}})
        if p == '/v1.0/me/drive/root/delta':
            if q.get('token') == 'old': return s.out(410, {})
            at = int(q.get('token', 0)); some = changes[at:at + 6]; end = at + len(some)
            link = {'@odata.nextLink' if end < len(changes) else '@odata.deltaLink': f'{HOST}/v1.0/me/drive/root/delta?token={end}'}
            return s.out(200, {'value': [items[i] if i in items else {'id': i, 'deleted': {}, 'parentReference': {'id': 'x'}} for i in some], **link})
        if p == '/v1.0/$batch':
            r = json.loads(body)['requests']; assert len(r) <= 20; ans = []
            for x in reversed(r):          # Microsoft answers in any order
                i = urllib.parse.unquote(x['url'].split('/items/')[1].split('/')[0])
                if busy['batch']: busy['batch'] -= 1; ans.append({'id': x['id'], 'status': 429, 'headers': {'Retry-After': '1'}}); continue
                log.append(f"{x['method']} {i} {x['url'].split('/')[-1] if x['method'] == 'POST' else ''}")
                if x['method'] == 'DELETE' and i in items: bin_[i] = items.pop(i); changes.append(i); ans.append({'id': x['id'], 'status': 204})
                elif x['method'] == 'POST' and x['url'].endswith('/restore') and i in bin_: items[i] = bin_.pop(i); changes.append(i); ans.append({'id': x['id'], 'status': 200, 'body': items[i]})
                else: ans.append({'id': x['id'], 'status': 404})
            return s.out(200, {'responses': ans})
        if '/thumbnails/0/' in p:
            if busy['thumb']: busy['thumb'] -= 1; return s.out(429, Retry_After='1')
            i = p.split('/items/')[1].split('/')[0]; z = p.split('/')[-2]; return s.out(302, Location=f"{HOST}/pic/{i}/{800 if z == 'large' else z[1:].split('x')[0]}")
        if p.endswith('/content'): return s.out(302, Location=f"{HOST}/pic/{p.split('/items/')[1].split('/')[0]}/9999")
        log.append('UNKNOWN ' + p); s.out(404, {})
if __name__ == '__main__': http.server.ThreadingHTTPServer(('0.0.0.0', PORT), H).serve_forever()
