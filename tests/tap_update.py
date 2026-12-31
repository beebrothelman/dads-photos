"""Taps Update in the app three times, the way someone does when nothing seems to happen, then says yes in Android's own box. For update.sh."""
import json, re, subprocess, sys, time, urllib.request
import websocket
P = 'media.cj.photos'
def sh(c): return subprocess.run('adb ' + c, shell=True, capture_output=True, timeout=120).stdout.decode(errors='ignore')
def page():
    sh(f'forward tcp:9333 localabstract:webview_devtools_remote_{sh("shell pidof " + P).strip()}')
    t = [x for x in json.load(urllib.request.urlopen('http://127.0.0.1:9333/json', timeout=10)) if 'photos.cj.local' in x['url']][0]
    return websocket.create_connection(t['webSocketDebuggerUrl'], suppress_origin=True, timeout=60)
ws, n = page(), 0
def ev(js):
    global n; n += 1; ws.send(json.dumps({'id': n, 'method': 'Runtime.evaluate', 'params': {'expression': js, 'returnByValue': True}}))
    while True:
        r = json.loads(ws.recv())
        if r.get('id') == n: return r['result']['result'].get('value')
ev("U.play=U.open=U.full=null;go('home');draw()"); time.sleep(1)
print('before', ev("[Phone.update(),$('upd').innerText].join(' ')"))
said = ev("(()=>{document.querySelector('#upd [data-a=updatenow]').click();const a=JSON.parse(Phone.update()).going;Phone.updateNow();Phone.updateNow();return a})()"); time.sleep(.3)
said = said or ev("JSON.parse(Phone.update()).going"); print('going', said)
for _ in range(30):
    sh('shell uiautomator dump /sdcard/u.xml'); x = sh('shell cat /sdcard/u.xml')
    m = next((m for m in re.finditer(r'<node[^>]*>', x) if re.search(r' text="update"', m.group(0), re.I) and 'media.cj.photos' not in m.group(0)), None)
    if m and 'want to update' in x:
        a, b, c, d = map(int, re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', m.group(0)).groups()); print('Android asks:', re.search(r' text="([^"]*)"', m.group(0)).group(1))
        subprocess.run('adb exec-out screencap -p > out/shots/98-android-asks-update.png', shell=True); sh(f'shell input tap {(a + c) // 2} {(b + d) // 2}'); sys.exit(0 if said else 1)
    time.sleep(1)
print('no box', re.findall(r'text="([^"]+)"', x)[:12]); sys.exit(1)
