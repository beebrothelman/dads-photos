'use strict';
// Remixes: little films that make themselves out of the photos. Shared by the app and the demo page.
// Remix.make(photos, opt) finds them; Remix.play(list, at, opt) plays one, moving, straight away.
// photo: {id, t (ms), year, folder, names[], labels[], story, q (how good, higher is better), like(other) => same shot?}
const Remix = (() => {
  const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const DAY = 86400000;
  const THEMES = [
    ['Salt and sand', /beach|sea|ocean|coast|swim|surf|wave|snorkel|palm|sand/i], ['High places', /mountain|hill|cliff|volcano|summit|trail|himalaya|\bski(ing)?\b|snow/i],
    ['Good food, good people', /food|cuisine|meal|dish|cake|bread|wine|dinner|restaurant|pizza|fruit/i], ['Out on the water', /boat|\bsail|\bships?\b|kayak|canoe|\braft|harbou?r|\blake\b/i],
    ['Golden hour', /sunset|sunrise|dusk/i], ['In the garden', /garden|flower|petal|plant/i], ['Furry friends', /\bdog|\bcat\b|puppy|kitten|pet\b/i],
    ['Around town', /\bstreet|\bcity|\btown|building|bridge|castle|cathedral|market/i], ['Party time', /party|birthday|wedding|dance|balloon|concert|firework/i], ['Christmas magic', /christmas|santa/i]
  ];
  // The time of year, going by the photos' own dates. Nothing to type in.
  const SEASONS = [['Christmases past', 12, 18, 12, 27], ['New Year’s, over the years', 12, 30, 1, 2], ['Valentine’s days', 2, 12, 2, 16], ['Halloween nights', 10, 28, 11, 2]];
  const inside = (d, s) => { const v = (d.getMonth() + 1) * 100 + d.getDate(), a = s[1] * 100 + s[2], b = s[3] * 100 + s[4]; return a <= b ? v >= a && v <= b : v >= a || v <= b; };
  const daysTo = (now, m, d) => { let t = new Date(now.getFullYear(), m - 1, d); if (t < now) t = new Date(now.getFullYear() + 1, m - 1, d); return (t - now) / DAY; };

  // A good dozen or so: spread over the years, best shots first, never two of the same shot.
  function pick(pool, n, r) {
    const groups = new Map(); pool.forEach((p) => { const k = p.year || 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push([p, (p.q || 0) + r() * 3]); });
    const gs = [...groups.values()].map((g) => g.sort((a, b) => b[1] - a[1])), out = [];
    while (out.length < n && gs.some((g) => g.length)) for (const g of gs.sort(() => r() - .5)) { let x; while ((x = g.shift())) if (!out.some((o) => o.id === x[0].id || (x[0].like && x[0].like(o)))) { out.push(x[0]); break; } if (out.length >= n) break; }
    return out.sort((a, b) => (a.t || Date.UTC(a.year || 0, 0)) - (b.t || Date.UTC(b.year || 0, 0)));
  }

  function make(photos, opt) {
    const o = Object.assign({ min: 5, now: new Date(), seed: 0 }, opt), r = rng(o.seed || Math.floor(o.now / DAY)), ps = photos.filter((p) => (p.q || 0) > -4), all = [];
    const add = (key, title, sub, pool, weight, order) => { if (pool.length >= o.min) all.push({ key, title, sub, pool, weight: weight + r() * 2, order }); };
    const span = (l) => { const y = l.map((p) => p.year).filter(Boolean), a = Math.min(...y), b = Math.max(...y); return !y.length ? '' : a === b ? String(a) : a + ' to ' + b; };
    const doy = (d) => Math.round((Date.UTC(2001, d.getMonth(), d.getDate()) - Date.UTC(2001, 0, 1)) / DAY), today = doy(o.now);
    const week = ps.filter((p) => { if (!p.t) return false; const d = new Date(p.t), g = Math.abs(doy(d) - today); return d.getFullYear() < o.now.getFullYear() && Math.min(g, 365 - g) <= 5; });
    add('week', 'This week, back then', span(week), week, 6);
    SEASONS.forEach((s) => { const l = ps.filter((p) => p.t && inside(new Date(p.t), s) && new Date(p.t).getFullYear() < o.now.getFullYear() + 1), soon = inside(o.now, s) || daysTo(o.now, s[1], s[2]) < 28; if (soon) add('s:' + s[0], s[0], span(l), l, 7); });
    const by = new Map(), pairs = new Map(); ps.forEach((p) => { p.names.forEach((n) => { by.set(n, (by.get(n) || []).concat(p)); }); const s = p.names.slice().sort(); s.forEach((a, i) => s.slice(i + 1).forEach((b) => { const k = a + '|' + b; pairs.set(k, (pairs.get(k) || []).concat(p)); })); });
    by.forEach((l, n) => { const y = new Set(l.map((p) => p.year).filter(Boolean)); add('p:' + n, y.size > 3 ? n + ', through the years' : 'The best of ' + n, span(l), l, 4); });
    pairs.forEach((l, k) => { const [a, b] = k.split('|'); add('d:' + k, a + ' and ' + b, span(l), l, 3.5); });
    THEMES.forEach(([t, x]) => { const l = ps.filter((p) => p.labels.some((z) => x.test(z))); add('t:' + t, t, span(l), l, 4); });
    // Busy runs of days are usually a trip or a big occasion.
    const d = ps.filter((p) => p.t).sort((a, b) => a.t - b.t); let run = []; const flush = () => { const days = new Set(run.map((p) => new Date(p.t).toDateString())).size; if (days >= 2 && run.length >= Math.max(12, o.min)) { const m = new Date(run[0].t); add('r:' + run[0].id, days > 4 ? 'Remember ' + m.toLocaleDateString(undefined, { month: 'long' }) + ' ' + m.getFullYear() + '?' : 'A few days in ' + m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), days + ' days', run, 2); } run = []; };
    d.forEach((p) => { if (run.length && p.t - run[run.length - 1].t > 2 * DAY) flush(); run.push(p); }); flush();
    const f = new Map(); ps.forEach((p) => { if (!/camera|download|screenshot|whatsapp|photos$/i.test(p.folder)) f.set(p.folder, (f.get(p.folder) || []).concat(p)); }); f.forEach((l, n) => add('f:' + n, n, span(l), l, 1.5));
    const old = ps.filter((p) => p.year && p.year <= o.now.getFullYear() - 8); add('old', 'Way back when', span(old), old, 3);
    // Two names for nearly the same photos: keep the better one.
    const top = []; all.sort((a, b) => b.weight - a.weight).forEach((m) => { m.ids = new Set(m.pool.map((p) => p.id)); if (top.length < 9 && !top.some((x) => { let c = 0; m.ids.forEach((i) => { if (x.ids.has(i)) c++; }); return c / (m.ids.size + x.ids.size - c) > .75; })) top.push(m); });
 if (ps.length >= o.min) top.push({ key: 'dip', title: 'Lucky dip', sub: 'Anything could happen', pool: ps, weight: 0, order: 'any' });
    top.forEach((m) => { m.shots = pick(m.pool, o.length || 14, r); m.cover = m.shots.slice().sort((a, b) => (b.q || 0) - (a.q || 0))[0]; });
    return top;
  }
  const again = (m) => { const r = rng((Math.random() * 1e9) | 0); m.shots = pick(m.pool, m.shots.length > 6 ? m.shots.length : 14, r); if (m.order === 'any') m.shots.sort(() => r() - .5); return m; };

  /* ---------- Playing ---------- */
  const CSS = `#remix{position:fixed;inset:0;z-index:8;background:#050912;overflow:hidden;color:#F3EBDC;touch-action:manipulation;user-select:none;-webkit-user-select:none}
#remix *{box-sizing:border-box}#remix img{max-width:none}#remix .bk{position:absolute;inset:-8%;width:116%;height:116%;object-fit:cover;opacity:.38}
#remix .st{position:absolute;inset:0;will-change:transform,opacity}#remix .pc{position:absolute;overflow:hidden;will-change:transform}
#remix .pc img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;will-change:transform}#remix .cd{border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.55);border:5px solid #F3EBDC}
#remix .sh{position:absolute;inset:0;pointer-events:none;background:linear-gradient(180deg,rgba(5,9,18,.65),rgba(5,9,18,0) 20%,rgba(5,9,18,0) 62%,rgba(5,9,18,.9))}
#remix .bars{position:absolute;left:14px;right:14px;top:calc(10px + env(safe-area-inset-top));display:flex;gap:4px}#remix .bars i{flex:1;height:4px;border-radius:2px;background:rgba(243,235,220,.28);overflow:hidden}#remix .bars b{display:block;height:100%;background:#D6A84E;transform-origin:0 50%;transform:scaleX(0)}
#remix .cap{position:absolute;left:20px;right:20px;bottom:calc(88px + env(safe-area-inset-bottom));pointer-events:none}#remix .yr{font:700 64px/1 var(--display);color:#F0CC84}#remix .cap p{margin:4px 0 0;font-size:18px;line-height:1.4;color:#F3EBDC;text-shadow:0 1px 8px #050912}
#remix .ttl{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;gap:14px}#remix .ttl h1{font:700 clamp(50px,15vw,110px)/1 var(--display);margin:0;letter-spacing:.02em;color:#F0CC84;text-wrap:balance}#remix .ttl h1 span{display:inline-block;margin:0 .12em}#remix .ttl p{font-size:20px;margin:0}
#remix .bt{position:absolute;left:14px;right:14px;bottom:calc(18px + env(safe-area-inset-bottom));display:flex;gap:8px;justify-content:center}#remix .bt button{white-space:nowrap;flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}#remix button{font:600 17px var(--sans);min-height:50px;padding:0 16px;border-radius:26px;border:1px solid rgba(243,235,220,.3);background:rgba(5,9,18,.72);color:#F3EBDC}#remix button.go{background:#D6A84E;color:#1B1206;border-color:#D6A84E}
#remix .x{position:absolute;top:calc(26px + env(safe-area-inset-top));right:14px}#remix button:focus-visible{outline:3px solid #F0CC84;outline-offset:2px}`;
  let N = null;                                                        // what's playing
  const calm = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const img = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  const el = (c, h) => { const d = document.createElement('div'); d.className = c; if (h) d.innerHTML = h; return d; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const SPRING = 'cubic-bezier(.2,1.25,.35,1)', GLIDE = 'cubic-bezier(.2,.75,.2,1)';

  function play(list, at, opt) { stop(true); if (!document.getElementById('remix-css')) { const s = document.createElement('style'); s.id = 'remix-css'; s.textContent = CSS; document.head.append(s); } const root = el(''); root.id = 'remix'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); document.body.append(root); N = { list, at, opt, root, on: true, run: 0, anims: [] }; root.addEventListener('click', tap); start(); }
  function stop(quiet) { if (!N) return; const n = N; N = null; n.run = -1; clearTimeout(n.wait); n.root.remove(); if (!quiet && n.opt.closed) n.opt.closed(); }

  function start() {
    const n = N, m = n.list[n.at]; n.run++; clearTimeout(n.wait); n.i = -1; n.year = null; n.r = rng((Math.random() * 1e9) | 0); n.style = ['pop', 'slide', 'zoom', 'drop'][(n.r() * 4) | 0]; n.last = '';
    n.root.setAttribute('aria-label', m.title); n.root.innerHTML = `<div class="ly"></div><div class="sh"></div><div class="cap" aria-live="off"></div><div class="bars"></div><button class="x" data-x="shut">Close</button><div class="bt"><button data-x="mix">Shuffle</button><button data-x="song">${esc(n.opt.song ? n.opt.song() : 'Add music')}</button><button data-x="save">Save</button></div>`;
    n.ly = n.root.querySelector('.ly'); n.cap = n.root.querySelector('.cap'); n.bars = n.root.querySelector('.bars'); n.cur = null; n.on = true;
    const steps = []; let i = 0; const s = m.shots; while (i < s.length) { const k = s.length - i > 4 && i > 1 && !s[i].story && !s[i + 1].story ? (n.r() < .18 ? 3 : n.r() < .3 ? 2 : 1) : 1; steps.push(s.slice(i, i + k)); i += k; }
    n.steps = steps; n.bars.innerHTML = steps.map(() => '<i><b></b></i>').join('');
    const t = el('ttl', `<h1>${m.title.split(' ').map((w) => `<span>${esc(w)}</span>`).join(' ')}</h1><p>${esc(m.sub || '')}</p>`), st = el('st'); st.append(t); swap(st, 'fade');
    if (m.cover) { const b = new Image(); b.className = 'bk'; b.alt = ''; b.src = n.opt.src(m.cover, 'big'); st.prepend(b); go(b, [{ transform: 'scale(1.15)' }, { transform: 'scale(1)' }], 3200, 'linear'); }
    if (!calm()) t.querySelectorAll('span').forEach((w, k) => go(w, [{ transform: `translateY(60px) rotate(${k % 2 ? 7 : -7}deg) scale(.6)`, opacity: 0 }, { transform: 'none', opacity: 1 }], 620, SPRING, 160 + k * 130));
    if (n.opt.started) n.opt.started(m); if (steps[0]) steps[0].forEach((p) => img(n.opt.src(p, 'big')));
    hold(2100 + m.title.split(' ').length * 110);
  }
  const go = (e, f, ms, ease, delay) => { const a = e.animate(f, { duration: ms, easing: ease || GLIDE, delay: delay || 0, fill: 'both' }); N.anims.push(a); return a; };
  function hold(ms) { const n = N, run = n.run; n.left = ms; n.from = performance.now(); clearTimeout(n.wait); if (n.on) n.wait = setTimeout(() => { if (N === n && n.run === run) step(1); }, ms); }

  function swap(st, how) {
    const n = N, old = n.cur; n.ly.append(st); n.cur = st; n.anims = n.anims.filter((a) => a.playState !== 'finished');
    const W = { fade: [{ opacity: 0 }, { opacity: 1 }], left: [{ transform: 'translateX(100%)' }, { transform: 'none' }], right: [{ transform: 'translateX(-100%)' }, { transform: 'none' }], up: [{ transform: 'translateY(100%)' }, { transform: 'none' }], zoom: [{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], pop: [{ transform: 'scale(.72) rotate(-3deg)', opacity: 0 }, { transform: 'none', opacity: 1 }] };
    const O = { left: [{ transform: 'none' }, { transform: 'translateX(-45%)' }], right: [{ transform: 'none' }, { transform: 'translateX(45%)' }], up: [{ transform: 'none' }, { transform: 'translateY(-45%) scale(.94)' }], zoom: [{ transform: 'none', opacity: 1 }, { transform: 'scale(.8)', opacity: 0 }] };
    const k = calm() ? 'fade' : how; go(st, W[k], k === 'fade' ? 600 : 560, k === 'pop' ? SPRING : GLIDE);
    if (old) { if (O[k]) go(old, O[k], 560); setTimeout(() => old.remove(), 640); }
  }

  async function step(d) {
    const n = N, m = n.list[n.at], run = ++n.run; clearTimeout(n.wait); const i = Math.max(0, n.i + d); if (i >= n.steps.length) return finish();
    const ps = n.steps[i], ims = await Promise.all(ps.map((p) => img(n.opt.src(p, 'big')))); if (N !== n || n.run !== run) return; n.i = i; if (n.steps[i + 1]) n.steps[i + 1].forEach((p) => img(n.opt.src(p, 'big')));
    const got = ps.map((p, k) => [p, ims[k]]).filter((x) => x[1]); if (!got.length) { n.i = i; hold(0); return; }
    const st = el('st'), W = n.root.clientWidth, H = n.root.clientHeight, bk = new Image(); bk.className = 'bk'; bk.alt = ''; bk.src = n.opt.src(got[0][0], 'tiny'); if (n.opt.tint) bk.style.filter = n.opt.tint(got[0][0]); st.append(bk);
    const ms = got.length > 1 ? 3400 : 2700 + (got[0][0].story ? 2200 : 0), room = H * .7, top0 = H * .1; let cards = [];
    got.forEach(([p, im], k) => {
      const c = el('pc'), g = new Image(), a = im.naturalWidth / im.naturalHeight || 1.4; g.src = im.src; g.alt = ''; if (n.opt.tint) g.style.filter = n.opt.tint(p); c.append(g); st.append(c);
      let w, h, x, y, z = 0; const full = got.length === 1 && a / (W / H) < 1.35 && a / (W / H) > .74;
      if (full) { w = W; h = H; x = y = 0; } else { const slot = room / got.length; w = Math.min(W * (got.length > 1 ? .8 : .93), (slot - 12) * a); h = w / a; if (got.length === 1 && h < room * .5 && a > 1) { w = Math.min(W * .93, room * .62 * a); h = Math.min(room * .62, w / Math.min(a, 1.15)); } x = (W - w) / 2 + (got.length > 1 ? (k % 2 ? 1 : -1) * Math.min(18, (W - w) / 2 - 6) : 0); y = top0 + slot * k + (slot - h) / 2; z = calm() ? 0 : (n.r() - .5) * (got.length > 1 ? 7 : 4); c.classList.add('cd'); }
      Object.assign(c.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', transform: `rotate(${z}deg)` });
      const f = n.opt.focus ? n.opt.focus(p) : [.5, .4]; g.style.objectPosition = g.style.transformOrigin = f[0] * 100 + '% ' + f[1] * 100 + '%';
      if (!calm()) { const big = n.r() < .5; go(g, [{ transform: `scale(${big ? 1.02 : 1.16})` }, { transform: `scale(${big ? 1.16 : 1.02})` }], ms + 900, 'linear'); }
      cards.push([c, z]);
    });
    let how = { pop: ['pop', 'zoom', 'up'], slide: ['left', 'up', 'right'], zoom: ['zoom', 'fade', 'pop'], drop: ['up', 'pop', 'left'] }[n.style].filter((x) => x !== n.last); how = how[(n.r() * how.length) | 0]; n.last = how; swap(st, how);
    if (cards.length > 1 && !calm()) cards.forEach(([c, z], k) => go(c, [{ transform: `translate(${k % 2 ? 120 : -120}%,40px) rotate(${z * 5}deg)` }, { transform: `rotate(${z}deg)` }], 720, SPRING, 180 + k * 260));
    const p = got[0][0], one = got.every((x) => x[0].year === p.year), y = one && p.year && p.year !== n.year ? p.year : ''; n.year = one ? p.year || n.year : null; n.cap.innerHTML = `${y ? `<div class="yr">${y}</div>` : ''}${p.story ? `<p>${esc(p.story)}</p>` : ''}`; if (n.cap.firstChild) go(n.cap, [{ transform: 'translateY(26px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 520, SPRING, 200);
    n.bars.querySelectorAll('b').forEach((b, k) => { b.getAnimations().forEach((q) => q.cancel()); b.style.transform = k < i ? 'scaleX(1)' : 'scaleX(0)'; if (k === i) go(b, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], ms, 'linear'); });
    if (!n.on) n.anims.forEach((q) => { if (q.effect.getTiming().duration > 1000) q.pause(); }); hold(ms);
  }

  // At the end the next one is already coming.
  function finish() {
    const n = N, nx = n.list[(n.at + 1) % n.list.length]; n.run++; n.i = n.steps.length; n.done = true; n.cap.innerHTML = ''; n.bars.querySelectorAll('b').forEach((b) => { b.getAnimations().forEach((q) => q.cancel()); b.style.transform = 'scaleX(1)'; });
    const st = el('st', `${nx.cover ? `<img class="bk" alt="" src="${esc(n.opt.src(nx.cover, 'big'))}">` : ''}<div class="ttl"><p>Up next</p><h1>${esc(nx.title)}</h1><div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center"><button class="go" data-x="next">Play it</button><button data-x="mix">Shuffle this one again</button></div></div>`); swap(st, 'up');
    const run = n.run; if (n.on) n.wait = setTimeout(() => { if (N === n && n.run === run) next(); }, 6000);
  }
  function next() { N.at = (N.at + 1) % N.list.length; N.done = false; start(); }
  function pause(on) { const n = N; n.on = !on; if (on) { clearTimeout(n.wait); n.left = Math.max(300, n.left - (performance.now() - n.from)); n.anims.forEach((a) => { if (a.playState === 'running') a.pause(); }); } else { n.anims.forEach((a) => { if (a.playState === 'paused') a.play(); }); n.done ? next() : hold(n.left); } if (n.opt.paused) n.opt.paused(on); }
  function tap(e) {
    const b = e.target.closest('[data-x]'), n = N; if (!n) return; e.stopPropagation();
    if (b) { const x = b.dataset.x; if (x === 'shut') stop(); else if (x === 'mix') { again(n.list[n.at]); n.done = false; start(); } else if (x === 'next') next(); else if (x === 'song') n.opt.pickSong && n.opt.pickSong(); else if (x === 'save') { const m = n.list[n.at]; stop(); n.opt.save(m); } return; }
    if (n.done) return; const w = e.clientX / n.root.clientWidth; if (w < .28) { if (!n.on) pause(false); step(-1); } else if (w > .72) { if (!n.on) pause(false); step(1); } else pause(n.on);
  }
  return { make, again, play, stop, skip(d) { if (N && !N.done) { if (!N.on) pause(false); step(d); } }, rest() { if (N && N.on) pause(true); }, wake() { if (N && !N.on) pause(false); }, get on() { return !!N; }, song(t) { const b = N && N.root.querySelector('[data-x=song]'); if (b) b.textContent = t; }, state: () => N && { i: N.i, steps: N.steps.length, title: N.list[N.at].title, on: N.on, done: !!N.done, style: N.style } };
})();
if (typeof window !== 'undefined') {
  window.Remix = Remix;
  document.addEventListener('keydown', (e) => { if (!Remix.on || !['Escape', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return; e.stopImmediatePropagation(); if (e.key === 'Escape') Remix.stop(); else Remix.skip(e.key === 'ArrowRight' ? 1 : -1); }, true);
}
