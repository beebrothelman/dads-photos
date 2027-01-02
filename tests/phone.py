"""Drives the installed app on a virtual phone through its own pages and saves a picture of each step.  phone.py <shots dir>"""
import base64, json, os, subprocess, sys, time, urllib.error, urllib.request
import websocket
out = sys.argv[1]; os.makedirs(out, exist_ok=True); P = 'media.cj.photos'; log = []; fails = []
def sh(c, **k): return subprocess.run('adb ' + c, shell=True, capture_output=True, timeout=120, **k).stdout
def say(*a): t = ' '.join(str(x) for x in a); print(t, flush=True); log.append(t)
def check(name, ok, more=''): say('PASS' if ok else 'FAIL', name, more); ok or fails.append(name)
n = 0
def shot(name):
    global n; time.sleep(1.2); open(f'{out}/{n:02d}-{name}.png', 'wb').write(sh('exec-out screencap -p')); n += 1
def connect():
    global ws
    for _ in range(40):
        try:
            pid = sh(f'shell pidof {P}').decode().strip()
            if not pid: say('reopening the app'); sh(f'shell am start -W -n {P}/.MainActivity'); time.sleep(5); pid = sh(f'shell pidof {P}').decode().strip()
            subprocess.run(f'adb forward tcp:9333 localabstract:webview_devtools_remote_{pid}', shell=True, capture_output=True)
            t = [x for x in json.load(urllib.request.urlopen('http://127.0.0.1:9333/json', timeout=5)) if 'photos.cj.local' in x['url']][0]
            ws = websocket.create_connection(t['webSocketDebuggerUrl'], suppress_origin=True, timeout=240); send('Runtime.enable'); return
        except Exception as e: last = e; time.sleep(2)
    raise last
i = 0
def send(m, **p):
    global i; i += 1; ws.send(json.dumps({'id': i, 'method': m, 'params': p}))
    while True:
        r = json.loads(ws.recv())
        if r.get('method') == 'Runtime.exceptionThrown': d = r['params']['exceptionDetails']; say('PAGE ERROR', d.get('text'), d.get('exception', {}).get('description', '')[:400]); fails.append('page error')
        if r.get('method') == 'Runtime.consoleAPICalled' and r['params']['type'] == 'error': say('console', json.dumps(r['params']['args'])[:400])
        if r.get('id') == i: return r
def ev(js):
    try: r = send('Runtime.evaluate', expression=js, returnByValue=True, awaitPromise=True)['result']
    except websocket.WebSocketConnectionClosedException: say('reconnecting'); time.sleep(6); connect(); r = send('Runtime.evaluate', expression=js, returnByValue=True, awaitPromise=True)['result']
    if 'exceptionDetails' in r: say('JS', js[:80], r['exceptionDetails'].get('exception', {}).get('description', '')[:300]); return None
    return r['result'].get('value')
def tap(sel): ev(f'document.querySelector({json.dumps(sel)}).click()'); time.sleep(.6)
def until(js, secs):
    t = time.time()
    while time.time() - t < secs:
        if ev(js): return round(time.time() - t, 1) or 0.1
        time.sleep(.5)
    return None
def allow():      # press the yes button on Android's own box
    for _ in range(15):
        sh('shell uiautomator dump /sdcard/u.xml'); x = sh('shell cat /sdcard/u.xml').decode(errors='ignore')
        import re
        for m in re.finditer(r'<node[^>]*?text="(Allow|Move|Allow all|Move to trash|MOVE TO TRASH|ALLOW)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', x):
            shot('android-asks'); a, b, c, d = map(int, m.groups()[1:]); sh(f'shell input tap {(a + c) // 2} {(b + d) // 2}'); return m.group(1)
        time.sleep(1)
    return None
try:
    sh(f'shell am start -W -n {P}/.MainActivity'); time.sleep(12); connect(); shot('first'); check('asks for photos first', ev("!!document.querySelector('.setup')"))
    for p in ('READ_MEDIA_IMAGES', 'READ_EXTERNAL_STORAGE', 'ACCESS_MEDIA_LOCATION'): sh(f'shell pm grant {P} android.permission.{p}')
    time.sleep(1); sh(f'shell am start -W -n {P}/.MainActivity'); connect(); ev('start()'); shot('home')
    check('finds all the photos', ev('ALL.length') == 20, ev('JSON.stringify(ALL.map(p=>[p.name,yearOf(p),p.path]))'))
    check('pages cannot reach the internet', ev("new Promise(r=>{const i=new Image();i.onload=()=>r(false);i.onerror=()=>r(true);i.src='https://www.google.com/images/branding/googlelogo/1x/googlelogo_color_272x92dp.png'})")); check('offers to update itself', ev("!!document.querySelector('[data-a=letupdate]')"))
    check('reads dates Android lost', until("yearOf(ALL.find(p=>p.name==='k.jpg'))<2020&&yearOf(ALL.find(p=>p.name==='l.jpg'))<2025", 30)); tap('[data-a=clean]'); check('looks through the day', until("!!document.querySelector('.wall')", 240) is not None); shot('clean')
    say('moments', ev("JSON.stringify(moments(U.day).map(m=>m.map(p=>[p.name,p.id===keepOf(m)[0]?'KEEP':'',split(p).main.length+'+'+split(p).back.length,Math.round(A[p.id].s),faults(p,m).map(f=>f[2]).join('; ')])))"))
    say('faces', ev("JSON.stringify(dayShots(U.day).map(p=>[p.name,facesOf(p).map(f=>f.slice(3))]))"))
    time.sleep(2); m = ev("moments(U.day).map(m=>[m.map(p=>p.name),keepOf(m).map(i=>BY.get(i).name)])"); check('groups the burst and drops the blurry one', m[0][0] == ['a1.jpg', 'a2.jpg', 'a3.jpg'] and m[0][1] != ['a1.jpg'], m); check('leaves different scenes alone', all(len({n[0] for n in x[0]}) == 1 for x in m) and len(m) >= 5, len(m))
    check('puts two shots of one thing together, from a step away', any(sorted(x[0]) == ['e1.jpg', 'e2.jpg'] and len(x[1]) == 1 for x in m), ev('JSON.stringify(SAME)'))
    check('puts one dish from five sides together, and not the next stall', any(sorted(x[0]) == ['g1.jpg', 'g2.jpg', 'g3.jpg', 'g4.jpg', 'g5.jpg'] and len(x[1]) == 1 and x[1] != ['g2.jpg'] for x in m) and any(x[0] == ['l1.jpg'] for x in m), [x for x in m if x[0][0][0] in 'gl']); g = "moments(U.day).find(m=>m.length===5)"
    say('judge', b' '.join(l for l in sh('logcat -d -s DadsPhotos').splitlines() if b'judge' in l or b'compare' in l)[:600]); say('scores', ev(f"JSON.stringify({g}.map(p=>[p.name,score(p,{g}).t,score(p,{g}).o,lost(p,{g})]))")); check('the blurry one scores lowest', ev(f"(m=>m.slice().sort((a,b)=>score(a,m).raw-score(b,m).raw)[0].name)({g})") == 'g2.jpg'); check('every shot is rated', ev("moments(U.day).filter(m=>m.length>1).flat().every(p=>RATED[p.id]&&RATED[p.id][0]>1&&RATED[p.id][0]<10)"))
    check('every photo that goes is on the page, and the button says how many', ev("document.querySelectorAll('.clearing .tile').length===U.cshown.out.length&&document.querySelector('[data-a=cdone]').innerText.includes('Delete '+U.cshown.out.length+' photo')"), ev("document.querySelector('[data-a=cdone]').innerText"))
    k1 = ev(f"keepOf({g})[0]"); ot = ev(f"{g}.find(p=>p.id!=={k1}).id"); tap(f'.clearing [data-p="{ot}"]'); time.sleep(1); shot('dish'); check('shows why, with the ones like it', ev("/points/.test(document.querySelector('.fbot p').innerText)&&document.querySelectorAll('.strip button').length===5"), ev("document.querySelector('.fbot p').innerText"))
    tap('[data-a=fyes]'); check('Keep keeps it too', ev(f"keepOf({g}).length") == 2); check('and asks why he likes it', ev("document.querySelectorAll('[data-a=why][data-on=\"1\"]').length>=4")); tap('[data-a=fonly]'); check('or only it', ev(f"keepOf({g})") == [ot]); tap('[data-a=why][data-d=frame]'); shot('why-keep'); nt = ev(f"choicesOf([{g}],keepOf({g})).pop()"); check('his reason is noted', nt.get('kind') == 'swapped' and nt.get('why') == 'frame' and nt.get('of') == 5, nt)
    check('his choices are kept before he finishes', ev(f"(()=>{{const k=JSON.parse(Phone.mineRead()).picks,was=[U.keep,U.yes];U.keep={{}};U.yes={{}};oldPicks();const ok=Object.values(k.yes).includes('frame')&&JSON.stringify(keepOf({g}))==='[{ot}]'&&U.yes[{ot}]==='frame';[U.keep,U.yes]=was;return ok}})()"))
    check('and told even if he never finishes', ev("unfinished().some(n=>n.kind==='swapped'&&n.why==='frame')")); tap('[data-a=fno]'); check('Delete puts another in its place', ev(f"keepOf({g}).length===1&&!keepOf({g}).includes({ot})")); shot('dish-why'); tap('[data-a=fshut]'); ev("U.keep={};U.rm={};U.yes={};U.say={};draw()"); time.sleep(1)
    check('old way would have missed it', ev("(g=>ham(A[g[0].id].h,A[g[1].id].h))(ALL.filter(p=>/^e[12]/.test(p.name)))") > 14)
    ev("draw()"); tap('[data-a=report]'); check('Report a problem opens with a picture of the screen', until("U.route==='report'&&!!U.snap&&document.querySelector('img[src^=\"/report/\"]').naturalWidth>100", 15)); tap('[data-d=similar]'); ev("$('rtext').value='Why two signs?';R().text='Why two signs?'"); shot('report'); w = ev('reportWords()'); say('report', w); check('a report says what helps and nothing private', 'Version' in w and 'Pairs:' in w and 'Why two signs?' in w)
    tap('[data-a=rsend]'); time.sleep(4); check('it opens the phone\'s share list', b'hooser' in sh('shell dumpsys activity activities') or b'esolver' in sh('shell dumpsys activity activities')); shot('report-send'); sh('shell input keyevent 4'); time.sleep(2); connect(); ev("U.route==='report'&&act('rback',{})"); time.sleep(1); check('and comes back to where he was', ev("U.route==='clean'&&!!document.querySelector('.wall')"))
    tap('.keeping .tile'); check('a tap opens the photo full screen', until("!!U.full&&$('fim').naturalWidth>300&&$('fim').getBoundingClientRect().width>=innerWidth-1", 20)); shot('full')
    w, h = [int(x) for x in sh('shell wm size').decode().split()[-1].split('x')]; twice = "(()=>{const b=$('fpic'),r=b.getBoundingClientRect(),o={pointerId:9,clientX:r.left+r.width/2,clientY:r.top+r.height/2,bubbles:true};for(const t of ['pointerdown','pointerup','pointerdown','pointerup'])b.dispatchEvent(new PointerEvent(t,o))})()"; ev(twice); check('two taps zoom in, to the full picture', until("/scale\\((?!1\\))/.test($('fim').style.transform)&&/full/.test($('fim').src)", 15), ev("[$('fim').style.transform,$('fim').src]")); shot('zoomed'); ev(twice); time.sleep(1)
    i0 = ev('U.full.i'); sh(f'shell input swipe {w*3//4} {h*2//5} {w//5} {h*2//5} 150'); check('a swipe goes to the next', until(f'U.full.i==={i0 + 1}', 10), ev('U.full.i')); sh('shell input keyevent 4'); check('back closes it, and stays on the page', until("!U.full&&U.route==='clean'", 10))
    b = ev("(ALL.find(p=>p.name==='beach.jpg')||{}).id"); ev(f'openEraser({b})'); until('E&&E.full', 20); shot('erase'); painted = ev("(()=>{const m=$('em');return m.getContext('2d').getImageData(0,0,m.width,m.height).data.some(x=>x)})()"); check('marks who is behind', painted)
    if not painted: ev("(()=>{const m=$('em'),g=m.getContext('2d');g.fillStyle='rgb(242,137,140)';g.fillRect(m.width*.13,m.height*.42,m.width*.075,m.height*.22)})()")
    tap('[data-a=ego]'); check('removes them', until('E.done', 60)); shot('erased'); tap('[data-a=esave]'); check('saves a copy', until("!U.erase&&ALL.some(p=>/beach_clean/.test(p.name))", 120)); say('copy', ev("JSON.stringify(ALL.filter(p=>/beach/.test(p.name)))"))
    # Everything to clear is on the page, first. He can clear even the only photo of something, and say why.
    check('clears first, keeps below, and shows every photo', until("!!document.querySelector('.clearing')", 60) and ev("(()=>{const n=(q)=>[...document.querySelectorAll(q+' .tile')].map(x=>+x.dataset.p),c=n('.clearing'),k=n('.keeping');return c.length===U.cshown.out.length&&c.length+k.length===dayShots(U.day).length&&c.every(i=>U.cshown.out.includes(i))&&document.querySelector('.clearing').compareDocumentPosition(document.querySelector('.keeping'))===4})()"))
    lime = ev("ALL.find(p=>p.name==='l1.jpg').id"); tap(f'.keeping [data-p="{lime}"]'); tap('[data-a=fno]'); time.sleep(1); tap('[data-d=else]'); ev("(e=>{e.value='Only wanted the bugs';e.dispatchEvent(new Event('input',{bubbles:true}))})($('wsay'))"); shot('why'); tap('[data-a=fshut]'); time.sleep(1); check('he can clear the only one of something', ev(f"U.cshown.out.includes({lime})&&!!document.querySelector('.clearing [data-p=\"{lime}\"]')")); shot('review')
    check('looks at the new photo and carries on', until("!!document.querySelector('[data-a=cdone]')", 60)); before = ev('ALL.length'); tap('[data-a=cdone]'); api = int(sh('shell getprop ro.build.version.sdk')); say('box said', allow()); check('clears the rest', until("!!document.querySelector('.note')", 30), f"{before} -> {ev('ALL.length')}"); shot('cleaned')
    check('notes what he changed, with his reason', ev("M.notes.some(n=>n.kind==='removed'&&n.of===1&&n.why==='else'&&n.say==='Only wanted the bugs')&&!/jpg/.test(JSON.stringify(M.notes))"), ev('JSON.stringify(M.notes)'))
    if api >= 31: sh(f'shell appops set {P} MANAGE_MEDIA allow'); check('one-tap permission seen', ev('Phone.quick()'))
    tap('[data-a=undo]'); api < 31 and allow(); check('undo brings them back', until(f'ALL.length==={before}', 120), ev('ALL.length')); check('and forgets what it noted', until('M.notes.length===0', 15))
    tap('.nav [data-r=people]'); ev('U.scan||ACT.scanall()'); check('finds and matches faces', until('!U.scan&&!U.faces&&!embedding&&QUEUE.length>0', 400)); shot('people'); say('groups', ev("JSON.stringify(QUEUE.map(q=>q.f.map(x=>x[1].name+':'+x[2])))"))
    ev("nameFace(addPerson('Anna'));save();draw(true)"); shot('named'); tap('[data-a=person]'); shot('person'); check('a name finds photos', ev("ALL.filter(p=>who(p).includes('Anna')).length") >= 2)
    ev("M.story[ALL.find(p=>p.name==='a2.jpg').id]='The night we all met again, and nobody wanted to go home.';save()")
    tap('.nav [data-r=timeline]'); shot('timeline'); ev("ACT.dec({d:'none'});draw()"); shot('nodate'); check('undated scans wait for a year', ev("ALL.filter(p=>!yearOf(p)).length") == 2)
    ev("ACT.tsel({id:ALL.find(p=>!yearOf(p)).id});ACT.tset();draw(true)"); shot('dated'); tap('.nav [data-r=organize]'); tap('[data-d=copies]'); time.sleep(3); shot('copies'); check('finds the duplicate', ev('copies().extra.length') == 1, ev('copies().extra.map(p=>p.path+p.name)'))
    ev("U.tab='all';U.sel=[ALL.find(p=>p.name==='b1.jpg').id];U.picking=true;draw(true)"); shot('move'); ev("void moveTo(U.sel,'Beach days').then(()=>{U.sel=[];draw(true)})"); api < 31 and allow(); check('moves to a new folder', until("ALL.some(p=>p.name==='b1.jpg'&&p.path==='Pictures/Beach days/')", 60)); shot('moved'); check('really on disk', b'b1.jpg' in sh('shell ls "/sdcard/Pictures/Beach\\ days"'))
    ev("void clear([ALL.find(p=>/copy/.test(p.name)).id]).then(()=>{U.tab='gone';draw(true)})"); api < 31 and allow(); check('recently deleted shows it', until("U.tab==='gone'&&Object.keys(M.gone).length===1", 60)); shot('gone')
    ev("U.list=ALL;ACT.open({id:ALL.find(p=>p.name==='a2.jpg').id});draw()"); shot('photo'); sh('shell input keyevent 4'); time.sleep(1); check('back button closes the photo', ev('U.open===null'))
    ev("U.vid.kind='person'"); tap('.nav [data-r=people]'); tap('[data-a=person]')
    ev("U.person='';draw()"); total = ev('RAW.length'); them = ev("QUEUE[0].f.map(x=>x[1].id)"); ev("go('people');draw()"); tap('[data-a=hideface]'); shot('hidden-person'); until('!U.scan&&!U.faces&&!embedding', 120)
    check('a hidden person is gone everywhere', ev(f"{json.dumps(them)}.every(i=>!ALL.some(p=>p.id===i))&&ALL.every(p=>!inIt(p).some(hidden))&&!onThisDay().some(isHid)"), [ev('ALL.length'), 'of', total]); check('hiding deletes nothing', ev('RAW.length') == total)
    tap('[data-a=hidtab]'); shot('hidden-list'); check('hidden list shows them', ev("document.querySelectorAll('.grid .tile').length") >= len(them)); tap('[data-a=unhide]'); check('show again works', until(f'ALL.length==={total}', 20)); ev("go('people');draw()"); tap('[data-a=person]')
    sh(f'push {os.path.dirname(os.path.abspath(__file__))}/song.m4a /data/local/tmp/song.m4a'); sh(f'shell "run-as {P} cp /data/local/tmp/song.m4a files/song.m4a"'); ev(f"M.song={{uri:'file:///data/data/{P}/files/song.m4a',name:'Test song'}};save()")
    tap('[data-a=vidfor]'); shot('video'); tap('[data-a=play]'); shot('slideshow'); check('music plays', b'state:started' in sh('shell dumpsys audio') ); tap('[data-a=pshut]'); tap('[data-a=film]'); shot('filming'); t = until('U.film&&(U.film.done||U.film.sorry)', 420); check('makes a video', ev('!!(U.film&&U.film.done)'), [t, ev('JSON.stringify(U.film)')]); shot('filmed')
    sh(f'pull "/sdcard/Movies/Dads Photos" {out}/films')
    say('topics', ev("JSON.stringify(RAW.map(p=>[p.name,(A[p.id]||{}).l]))")); check('knows what photos are of', ev("RAW.filter(p=>A[p.id]&&A[p.id].l&&A[p.id].l.length).length") >= 5)
    ev("go('home');draw()"); mx = ev("mixes().map(m=>[m.title,m.sub,m.pool.length])"); check('remixes appear by themselves', bool(mx), mx); ev("document.querySelector('.mix').scrollIntoView({block:'center'})"); shot('remixes'); ev("playMix(mixes().length-1)"); time.sleep(4); shot('remix-a'); time.sleep(3); shot('remix-b'); check('a remix plays', until("Remix.on&&Remix.state().i>=1", 60), ev('Remix.state()'))
    sh('shell input keyevent 4'); check('back closes the remix', until('!Remix.on', 15)); check('nothing hidden or repeated in it', ev("mixes().every(m=>m.shots.every(p=>!isHid(BY.get(p.id)))&&new Set(m.shots.map(p=>p.id)).size===m.shots.length)"))
    say('tags', ev('JSON.stringify(tagCounts())')); check('photos get tags by themselves', ev("tagsOf(ALL.find(p=>p.name==='beach.jpg')).includes('Beach')")); check('no snow on the beach', not ev("ALL.some(p=>tagsOf(p).includes('Snow'))")); check('a tag can be searched', ev("find('beach').some(p=>p.name==='beach.jpg')"))
    ev("U.film=null;go('home');draw()"); shot('home-tags'); ev("setTag([ALL[0].id,ALL[1].id],newTag('Oaxaca trip'),true)"); check('own tags stick', ev("ALL.filter(p=>tagsOf(p).includes('Oaxaca trip')).length") == 2 and ev("JSON.parse(Phone.mineRead()).tags.includes('Oaxaca trip')"))
    ev("M.big={};U.keep={};save();go('big');draw()"); shot('big'); bg = ev("bigPage().out.map(p=>p.name)"); check('the big clean-up finds the extra shots', 'a1.jpg' in bg and not {'b1.jpg', 'c1.jpg', 'c2.jpg'} & set(bg), bg); nb = ev('RAW.length'); tap('[data-a=bdone]'); api < 31 and allow()
    check('it clears only that page', until(f'RAW.length==={nb - len(bg)}', 90), ev('RAW.length')); shot('big-done'); tap('[data-a=undo]'); api < 31 and allow(); check('and puts it back', until(f'RAW.length==={nb}', 120)); check('every photo was looked at', until('combed()===RAW.length', 120))
    # OneDrive, with onedrive.py standing in for Microsoft. The test plays the browser: it opens the sign-in page and follows it back.
    OD = 'http://127.0.0.1:8098'; get = lambda p: json.load(urllib.request.urlopen(OD + p, timeout=20)); went = lambda i: i in get('/test')['bin']
    class Stay(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a): return None
    def signin():
        sh('logcat -c'); ev('Phone.cloudIn()'); time.sleep(4); u = [l.split('signin ', 1)[1].strip() for l in sh('logcat -d -s DadsPhotos').decode(errors='ignore').splitlines() if 'signin http' in l][-1]
        try: urllib.request.build_opener(Stay).open(u.replace('http://10.0.2.2:8098', OD), timeout=20)
        except urllib.error.HTTPError as e: back = e.headers['Location']
        sh(f"shell \"am start -W -a android.intent.action.VIEW -d '{back}'\""); time.sleep(3); connect(); return back
    sh('shell svc data disable'); sh('shell svc wifi enable'); time.sleep(6)
    # Report a problem, straight to a pretend C&J Media once a one-time link has been opened.
    link = lambda q: (sh(f"shell \"am start -W -a android.intent.action.VIEW -d 'media.cj.photos://report?{q}'\""), time.sleep(3), connect())
    link('to=javascript%3Aalert(1)&code=abcdefghjk'); check('a bad link is ignored', ev("!desk().offer&&!desk().on"))
    link('to=http%3A%2F%2F10.0.2.2%3A8098&code=abcdefghjk'); check('a link asks him first', until("U.route==='report'&&desk().offer==='10.0.2.2'&&!desk().on&&!!document.querySelector('[data-a=deskyes]')", 15) and not [x for x in get('/test')['log'] if x.startswith('PAIR')]); shot('desk-ask')
    tap('[data-a=deskyes]'); check('and connects when he says yes', until('desk().on&&!desk().offer', 20)); link('to=http%3A%2F%2F10.0.2.2%3A8098&code=abcdefghjk'); tap('[data-a=deskyes]'); time.sleep(3); check('a used link changes nothing', ev('desk().on')); ev("Phone.deskNo();act('rback',{})"); time.sleep(1)
    ev("go('clean');draw()"); time.sleep(1); tap('[data-a=report]'); until("U.route==='report'&&!!U.snap", 15); tap('[data-d=similar]'); ev("R().text=$('rtext').value='Why two signs?'"); tap('[data-a=rsend]'); check('a report goes straight there', until("(U.said||[]).length===1&&!U.sending", 20)); shot('desk-sent')
    d = [x for x in get('/test')['log'] if x.startswith('REPORT')]; say('sent', d[-1]); check('only words are sent', len(d) == 1 and 'Why two signs?' in d[0] and '"pairs"' in d[0] and 'Anna' not in d[0] and '.jpg' not in d[0] and 'Oaxaca' not in d[0] and len(d[0]) < 3000)
    ev("go('home');draw()"); check('a question shows on Home', until("!!document.querySelector('#main form[data-f=deskanswer]')", 15)); shot('desk-question'); ev("(f=>{f.querySelector('input').value='Yesterday';f.requestSubmit()})(document.querySelector('form[data-f=deskanswer]'))"); check('and so does the answer', until("document.getElementById('main').innerText.includes('Both signs are grouped now.')", 20)); shot('desk-fixed')
    tap('[data-a=desksaw]'); check('until he has seen it', not ev("!!document.querySelector('[data-a=desksaw]')")); get('/test/set?down=1'); tap('[data-a=report]'); until("U.route==='report'", 15); tap('[data-d=slow]'); tap('[data-a=rsend]'); time.sleep(5); check('with no connection it becomes a message', b'hooser' in sh('shell dumpsys activity activities') or b'esolver' in sh('shell dumpsys activity activities')); sh('shell input keyevent 4'); time.sleep(2); connect(); get('/test/set?down=0'); check('and stays connected', ev('desk().on'))
    ev("M.notes=[{at:Date.now()-9e5,kind:'swapped',of:2,kept:1,a:{Sharp:90,Picture:20},b:{Sharp:60,Picture:60}},{at:Date.now()-9e5,kind:'removed',of:1,kept:0,a:{Sharp:90},why:'dull'}];save();void sendNotes()"); check('what he changed reaches the fixer once', until('M.notes.every(n=>n.sent)', 20)); ev('void sendNotes()'); time.sleep(2); nn = [x for x in get('/test')['log'] if x.startswith('NOTES')]; check('and only once', len(nn) == 1 and '"why": "dull"' in nn[0], nn); check('it learns from them', ev('learned().w.Picture>1&&learned().w.Sharp<1')); ev('M.notes=[];save()')
    get('/test/unlink'); ev('deskNews()'); check('Jason can end it', until('!desk().on', 15)); ev("go('home');U.said=null;draw()")
    ev("M.big={};U.keep={};U.bsel={};save();go('home');draw()"); n0 = ev('RAW.length'); check('OneDrive waits until it is turned on', not ev("!!document.querySelector('[data-a=odin]')")); [tap('[data-a=ver]') for _ in range(5)]; ev('draw()'); check('offers OneDrive', ev("!!document.querySelector('[data-a=odin]')")); shot('od-offer')
    sh("shell \"am start -W -a android.intent.action.VIEW -d 'media.cj.photos://signin?code=stolen&state=made-up'\""); time.sleep(3); connect(); check('ignores a sign-in nobody asked for', not ev('cloud().on'))
    signin(); check('signs in to OneDrive', until('cloud().on', 30)); check('finds its photos', until(f'RAW.length==={n0 + 5}', 60), [n0, ev('RAW.length'), ev('JSON.stringify(RAW.filter(inOD).map(p=>[p.name,p.path,yearOf(p)]))')])
    check('folders and dates are right', ev("(p=>p&&p.path==='OneDrive/Pictures/Mexico 2004/'&&yearOf(p)===2004&&new Date(p.t).getHours()===10)(RAW.find(p=>p.name==='m2.jpg'))")); check('a photo in both places shows once', ev("RAW.filter(p=>p.name==='c1.jpg').length===1&&!!RAW.find(p=>p.name==='c1.jpg').two"))
    check('looks at OneDrive photos too', until('combed()===RAW.length&&!U.scan', 240), ev('JSON.stringify(RAW.filter(inOD).map(p=>[p.name,A[p.id]&&[A[p.id].s,A[p.id].bad,facesOf(p).length]]))')); check('none came out bad', ev('RAW.filter(inOD).every(p=>!A[p.id].bad)')); ev("go('home');draw()"); shot('od-home')
    check('its pictures show', ev("(async()=>{const l=RAW.filter(inOD);for(const p of l)for(const w of ['t','p','s','full'])await pic('/'+w+'/'+p.id);return l.length})()") == 5)
    ev("go('big');U.big='alike';draw()"); shot('od-big'); g = ev("alike().map(m=>[m.map(p=>p.name),keepOf(m).map(i=>BY.get(i).name)])"); check('finds the extra shots in OneDrive', any(x[0] == ['m1.jpg', 'm2.jpg', 'm3.jpg'] and x[1] != ['m1.jpg'] for x in g), g)
    check('finds exact copies in OneDrive', ev("copies().extra.filter(inOD).map(p=>p.name).join()") in ('garden.jpg', 'garden (1).jpg')); check('nothing cleared yet', get('/test')['bin'] == [])
    gone = ev("bigPage().out.map(p=>p.name)"); n1 = ev('RAW.length'); tap('[data-a=bdone]'); api < 31 and allow(); check('clears into its recycle bin', until(f'RAW.length==={n1 - len(gone)}', 90) and went('P!11') and not went('P!12'), [gone, get('/test')['bin']]); shot('od-cleared')
    tap('[data-a=undo]'); api < 31 and allow(); check('and puts them back', until(f'RAW.length==={n1}', 90) and get('/test')['bin'] == [], get('/test')['bin'])
    ev("void clear([RAW.find(p=>p.name==='c1.jpg').id]).then(()=>draw(true))"); api < 31 and allow(); check('clears the copy in both places', until("!RAW.some(p=>p.name==='c1.jpg')", 60) and went('P!14')); ev("go('organize');U.tab='gone';draw()"); shot('od-gone')
    ev("void trash(Object.keys(M.gone).filter(i=>M.gone[i].name==='c1.jpg').map(Number),false).then(()=>draw(true))"); api < 31 and allow(); check('and back in both', until("RAW.some(p=>p.name==='c1.jpg'&&p.two)", 90) and not went('P!14'))
    get('/test/set?expire=1'); r0 = get('/test')['refreshed']; ev('Phone.cloudSync()'); time.sleep(6); check('signs in again quietly', get('/test')['refreshed'] > r0 and ev('cloud().on'))
    get('/test/set?down=1'); m2 = "RAW.find(p=>p.name==='m2.jpg')"; ev(f"void clear([{m2}.id])"); time.sleep(15); check('no connection: nothing is lost', ev(f"!!{m2}")); get('/test/set?down=0'); check('nothing was cleared by mistake', get('/test')['bin'] == [], get('/test')['bin'])
    l = get('/test')['log']; check('the sign-in goes only to Microsoft', 'LEAK' not in l and not [x for x in l if x.startswith('UNKNOWN')]); check('never deletes for good', not [x for x in l if 'permanent' in x.lower()])
    sh(f'shell am force-stop {P}'); sh(f'shell am start -W -n {P}/.MainActivity'); connect(); time.sleep(2); check('remembers after a restart', ev("M.names.includes('Anna')&&Object.keys(M.story).length>=1&&Object.keys(A).length>=11")); shot('restart')
    get('/test/set?revoked=1'); get('/test/set?expire=1'); ev('Phone.cloudSync()'); check('asks to sign in again when OneDrive says so', until('!cloud().on&&cloud().was', 40)); ev("go('home');load();draw()"); shot('od-again'); check('keeps phone photos then', ev('RAW.length') == n0)
    get('/test/set?revoked=0'); signin(); check('comes back the same', until(f'RAW.length==={n0 + 5}', 60)); ev("go('home');draw()"); tap('[data-a=odout]'); check('disconnects', until(f'RAW.length==={n0}&&!cloud().on', 20)); check('and changed nothing there', get('/test')['bin'] == [])
except Exception as e:
    import traceback; say('STOPPED', traceback.format_exc()); fails.append('stopped'); shot('stopped')
say('FAILED: ' + ', '.join(fails) if fails else 'ALL PASSED'); open(f'{out}/result.txt', 'w').write('\n'.join(log))
