'use strict';
// Dad's Photos: the screens. The phone does the heavy work (MainActivity.java); Phone.* is how we ask it.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const count = (n, w) => n.toLocaleString() + ' ' + (n === 1 ? w : w.endsWith('y') ? w.slice(0, -1) + 'ies' : w + 's');
const and = (a) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const svg = (d, fill) => `<svg viewBox="0 0 24 24" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'} width="22" height="22" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  search: svg('M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4'), play: svg('M7 4l13 8-13 8z', 1), pause: svg('M6 4h4v16H6zM14 4h4v16h-4z', 1),
  prev: svg('M19 5L9 12l10 7zM5 5h3v14H5z', 1), next: svg('M5 5l10 7-10 7zM16 5h3v14h-3z', 1), back: svg('M15 5l-7 7 7 7'), bin: svg('M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5'), check: svg('M5 13l5 5 9-11'),
  mic: svg('M12 3a3 3 0 00-3 3v5a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a7 7 0 0014 0M12 18v3'), note: svg('M9 18V6l11-2v12M9 18a2.500 2.500 0 11-5 0 2.500 2.500 0 015 0zM20 16a2.500 2.500 0 11-5 0 2.500 2.500 0 015 0z')
};
const CARES = [['eyes', 'Eyes open'], ['look', 'Looking at the camera'], ['smile', 'Smiling'], ['behind', 'No one behind']];
const MAX_FILM = 60, PAGE = 120, DAY = 86400000;

/* ---------- What we know ---------- */
let WHEN = {};                                        // dates read from the photos themselves
// RAW is every photo on the phone; ALL is what may be shown (RAW without hidden people and photos). Screens use ALL.
let RAW = [], ALL = [], BY = new Map(), A = {}, M = null;       // photos, by id, what the phone saw in them, what the person added
const AUTO = {};                                      // faces we matched ourselves: "id:n" -> name
const fresh = () => ({ v: 1, year: {}, story: {}, who: {}, not: {}, face: {}, names: [], gone: {}, films: [], clean: {}, care: { eyes: true, look: true, smile: true, behind: true }, song: null, skip: {}, hide: {}, hid: {}, ok: {}, tag: {}, untag: {}, tags: [], big: {}, freed: 0, cleared: 0, both: true, noOD: false, saw: {}, notes: [], picks: {}, told: [] });   // hide: people never shown ('~1' = no name given); hid: photos never shown; ok: shown anyway
const U = { route: 'home', q: '', decade: '', more: PAGE, open: null, list: [], moving: false, naming: false, person: '', tab: 'all', sel: [], picking: false, pick: [], year: 1985, day: '', moment: null, look: null, keep: {}, scan: null, faces: null, film: null, vid: { kind: '', choice: '', off: {}, title: '', ids: null }, play: null, erase: null, note: null, undo: null, busy: false, otag: '', tagging: false, big: 'alike', bsel: {}, rm: {}, yes: {}, say: {}, at: 0, stop: false, pace: null, away: false, od: null };
let looked = 0, saves = 0;
const save = () => { saves++; if (!Phone.mineSave(JSON.stringify(M))) toast('Your phone is full, so that wasn’t saved.'); };

const fromName = (n) => { const m = /(?:^|[^0-9])((?:19|20)\d\d)[-_]?([01]\d)[-_]?([0-3]\d)(?:[-_ T]*([0-2]\d)[-_.]?([0-5]\d))?/.exec(n); if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return 0; return new Date(+m[1], m[2] - 1, +m[3], +(m[4] || 12), +(m[5] || 0)).getTime(); };
const dayOf = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const dayName = (k) => { const today = dayOf(Date.now()), y = dayOf(Date.now() - DAY); if (k === today) return 'today'; if (k === y) return 'yesterday'; const [a, b, c] = k.split('-').map(Number); return new Date(a, b - 1, c).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', ...(a === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
const yearOf = (p) => M.year[p.id] || (p.t ? new Date(p.t).getFullYear() : null);
const when = (p) => M.year[p.id] ? new Date(M.year[p.id], 0, 1).getTime() : p.t;
const older = (a, b) => when(a) - when(b);
const decOf = (p) => { const y = yearOf(p); return y ? Math.floor(y / 10) * 10 + 's' : ''; };
const line = (p) => (yearOf(p) || 'No date') + ' · ' + p.folder;
const live = () => ALL;
// OneDrive photos have ids below zero. A phone photo that's also in OneDrive shows once, and p.two is the OneDrive one's id.
const inOD = (p) => p.id < 0, cloud = () => { try { return JSON.parse(Phone.cloud()); } catch (e) { return { on: false }; } };
const twoOf = (ps) => M.both ? ps.filter((p) => p && p.id > 0 && p.two).length : 0;
const alsoOD = (ps) => { const n = twoOf(ps); return n ? `<small style="display:block;font-weight:400;color:var(--fg2)">${n === ps.length ? '' : n.toLocaleString() + ' '}${n === 1 && ps.length === 1 ? 'The copy' : n === ps.length ? 'Their copies' : n === 1 ? 'copy' : 'copies'} in OneDrive ${n === 1 ? 'goes' : 'go'} too</small>` : ''; };
const facesOf = (p) => (A[p.id] && A[p.id].f) || [];
const hidden = (n) => n[0] === '~' || !!M.hide[n];
const named = () => M.names.filter((n) => !hidden(n));
const who = (p) => inIt(p).filter((n) => !hidden(n));
const isHid = (p) => !M.ok[p.id] && (!!M.hid[p.id] || inIt(p).some(hidden));
const rebuild = () => { ALL = RAW.filter((p) => !isHid(p)); };
const hiding = () => Object.keys(M.hide).length > 0;
// With someone hidden, a photo stays out of slideshows and videos until its faces have been checked.
const checked = (p) => !hiding() || !!M.ok[p.id] || !!(A[p.id] && (A[p.id].d || !facesOf(p).some((f) => usable(p, f))));
function inIt(p) {
  const s = new Set(M.who[p.id] || []), no = M.not[p.id] || [];
  facesOf(p).forEach((f, i) => { const n = M.face[p.id + ':' + i] || AUTO[p.id + ':' + i]; if (n && n !== '-') s.add(n); });
  no.forEach((n) => s.delete(n));
  return [...s];
}

function load() {
  const row = (r) => ({ id: r[0], t: (A[r[0]] && A[r[0]].t) || WHEN[r[0]] || r[1] || fromName(r[7]), folder: r[2], path: r[3], size: r[4], w: r[5], h: r[6], name: r[7], m: r[8], hx: r[9] || '' });
  RAW = JSON.parse(Phone.photos()).map(row); let od = []; try { od = JSON.parse(Phone.cloudPhotos()).map(row); } catch (e) { }
  if (od.length) {
    const mine = new Map(), dim = (p) => Math.min(p.w, p.h) + 'x' + Math.max(p.w, p.h), two = {};
    RAW.forEach((p) => { if (!mine.has(p.size)) mine.set(p.size, []); mine.get(p.size).push(p); });
    od.forEach((c) => {
      const p = (mine.get(c.size) || []).find((x) => !x.two && (x.name === c.name || (c.w && dim(x) === dim(c)))); if (!p) { RAW.push(c); return; }
      p.two = c.id; p.hx = c.hx; two[c.id] = 1; if (!p.t) p.t = c.t;
      ['year', 'story', 'who', 'tag', 'untag', 'hid'].forEach((k) => { if (M[k][p.id] !== undefined) M[k][c.id] = M[k][p.id]; });    // still there if the phone's copy goes one day
    });
  }
  RAW.sort((a, b) => (b.t || b.m) - (a.t || a.m));
  const undated = RAW.filter((p) => p.id > 0 && !p.t && WHEN[p.id] === undefined && !(A[p.id] && A[p.id].t !== undefined)).map((p) => p.id);
  if (undated.length) { undated.forEach((i) => { WHEN[i] = 0; }); Phone.readDates(JSON.stringify(undated)); }
  BY = new Map(RAW.map((p) => [p.id, p]));
  rebuild();
  Object.keys(M.gone).forEach((id) => { if (BY.has(+id) || Date.now() - M.gone[id].at > 30 * DAY) delete M.gone[id]; });
}

/* ---------- Asking the phone ---------- */
const waits = {}; let tokens = 0;
const ask = (fn) => new Promise((r) => { const t = 't' + (++tokens); waits[t] = r; fn(t); });
async function trash(ids, on) {
  if (!ids.length) return true;
  const was = new Map(ids.map((id) => [id, on ? BY.get(id) : M.gone[id]]).filter((x) => x[1])), phone = ids.filter((id) => id > 0), od = ids.filter((id) => id < 0);
  if (phone.length) { const r = await ask((t) => Phone.trash(JSON.stringify(phone), on, t)); if (!r.ok) return false; }
  // The OneDrive copies follow the phone's: into its recycle bin with them, and back out with them.
  const copy = {}; phone.forEach((id) => { const p = was.get(id); if (p && (on ? M.both && p.two : p.binned)) copy[on ? p.two : p.binned] = id; });
  const cl = od.concat(Object.keys(copy).map(Number)); let went = new Set();
  if (cl.length) { const r = await ask((t) => Phone.cloudBin(JSON.stringify(cl), on, t)); went = new Set(r.went || []); }
  const did = ids.filter((id) => id > 0 || went.has(id)), missed = cl.length - went.size;
  if (on) did.forEach((id) => { const p = was.get(id); if (p) M.gone[id] = { ...p, at: Date.now(), binned: p.two && went.has(p.two) ? p.two : undefined }; }); else did.forEach((id) => { delete M.gone[id]; });
  save(); load();
  if (missed) toast(count(missed, 'photo') + ' in OneDrive couldn’t be ' + (on ? 'cleared' : 'put back. Look in OneDrive’s own recycle bin') + (on ? '. Nothing happened to ' + (missed === 1 ? 'it.' : 'them.') : '.'));
  return did.length > 0;
}
let slow = null;
const later = () => { if (!['clean', 'people'].includes(U.route) && !(U.route === 'big' && !(U.shown && U.shown.page.length))) { combTick(); return; } if (!slow) slow = setTimeout(() => { slow = null; refresh(); }, 500); };
window.fromPhone = (what, d) => {
  if (what === 'did') { const w = waits[d.token]; delete waits[d.token]; if (w) w(d); return; }
  if (what === 'look') { A[d.id] = d.v; looked++; delete TAGC[d.id]; if (!U.pace) U.pace = { at: Date.now(), n: 0 }; else U.pace.n++; if (d.done % 25 === 0 && U.route === 'people') embed(); if (d.done % 150 === 0) moreSame(); U.scan = d.done < d.total ? d : null; if (!U.scan) { U.asked = ''; load(); afterLook(); refresh(); } else later(); return; }
  if (what === 'away') { U.away = true; U.scan = null; U.asked = ''; match(); if (!comb()) refresh(); return; }
  if (what === 'cloudin') { if (d.ok) { M.noOD = false; save(); U.away = false; toast('OneDrive is connected. Reading your photos.'); refresh(); } else { if (d.sorry) toast(d.sorry); refresh(); } return; }
  if (what === 'cloud') { U.od = d; if (d.n !== U.odn || d.changed || !d.syncing) { U.odn = d.n; load(); match(); } if (!d.syncing && !d.sorry) { U.away = false; if (!U.scan) afterLook(); } refresh(); return; }
  if (what === 'desk') {
    U.pairing = false; if (d.offer) { if (U.route !== 'report') R().day = [U.route, U.day, U.moment, U.big, U.tab]; U.play = null; U.open = null; go('report'); if ($('main').dataset.on) draw(); return; }
    if (d.done) { R().pic = false; toast('Connected. Your reports go straight there now.'); deskNews(); } else if (d.sorry) toast(d.sorry); if (U.route === 'report') draw(true); return;
  }
  if (what === 'same') { Object.assign(SAME, d.p); Object.assign(RATED, d.q); asking = Math.max(0, asking - Object.keys(d.p).length); looked++; if (!asking) moreSame(); if (U.route === 'clean') later(); return; }
  if (what === 'snapped') { U.snap = d ? Date.now() : 0; go('report'); draw(); return; }
  if (what === 'dates') { WHEN = { ...WHEN, ...JSON.parse(Phone.dates()) }; load(); refresh(); return; }
  if (what === 'update') { if (d && d.pct) { const t = $('updsay'); if (t) t.textContent = updateSay()[0]; return; } if (U.asked4) { const u = upd(); if (u.state === 'none') { U.asked4 = false; if (!u.screens) toast('You have the newest version.'); } else if (u.state !== 'look') U.asked4 = false; } refresh(); return; }
  if (what === 'access') { start(); return; }
  if (what === 'back') { if (Phone.access() !== 'none') { load(); refresh(); deskNews(); sendNotes(); if (cloud().on) Phone.cloudSync(); } else start(); return; }
  if (what === 'stopped') { Remix.rest(); if (U.play) { U.play.on = false; tick(); draw(true); } return; }
  if (what === 'song') { M.song = d; save(); if (Remix.on) { Remix.song(d.name); Phone.play(d.uri); Remix.wake(); return; } draw(true); return; }
  if (what === 'heard') { const t = $('story'); if (t) { t.value = (t.value.trim() ? t.value.trim() + ' ' : '') + d; } return; }
  if (what === 'film') {
    if (d.uri) { M.films.unshift({ uri: d.uri, title: d.title, at: Date.now() }); save(); U.film = { done: d.uri, title: d.title }; } else if (d.sorry) U.film = { sorry: d.sorry }; else U.film = { at: d.at };
    if (U.route === 'video') refresh(true); else if (d.uri) toast('Your video is ready.');
    return;
  }
  if (what === 'sorry') toast(d);
};
function toast(s) { $('toast').innerHTML = `<div class="toast" role="status"><span>${esc(s)}</span></div>`; clearTimeout(toast.t); toast.t = setTimeout(() => { $('toast').innerHTML = ''; }, 4000); }
const reach = (p) => p.id > 0 || !U.away;          // OneDrive photos wait for Wi-Fi
const lookAt = (ps, tag) => { U.asked = tag || ''; const ids = ps.filter((p) => !A[p.id] && reach(p)).map((p) => p.id); if (ids.length) Phone.look(JSON.stringify(ids)); return ids.length; };

/* ---------- Choosing the best shot ---------- */
const isCam = (p) => /^DCIM\//i.test(p.path) && !/screenshot/i.test(p.path);
const ham = (a, b) => { if (!a || !b) return 0; let n = 0; for (let i = 0; i < 16; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } } return n; };
const daysWithPhotos = () => { const d = []; for (const p of ALL) if (p.t && isCam(p)) { const k = dayOf(p.t); if (d[d.length - 1] !== k && !d.includes(k)) d.push(k); if (d.length >= 60) break; } return d; };
const dayShots = (k) => ALL.filter((p) => p.t && isCam(p) && dayOf(p.t) === k).sort((a, b) => a.t - b.t || a.id - b.id);
// SAME, from the phone: [how many spots two photos share (Same.java), how alike their subjects are, 0 to 100 (Judge.java)].
// Spots mean the same view, even from a step away. Subjects still match when he walks around a dish and takes it from every side.
let SAME = {}, RATED = {}, WANT = {}, asking = 0;
const ENOUGH = 30, pairOf = (a, b) => Math.min(a.id, b.id) + ':' + Math.max(a.id, b.id);
// The same background with someone else in front of it is a different picture. On average the faces must be
// the same ones: from a step away they differ by up to 0.37, other people by 0.44 or more. In doubt, both photos stay.
function samePeople(a, b) {
  const F = (p) => split(p).main, x = F(a), y = F(b); if (!x.length && !y.length) return true;
  if (!x.length || !y.length) return Math.max(...x.concat(y).map((f) => f[3])) < 0.12;               // a small face can be missed in one of them
  const V = (p, l) => { const v = vecs(p); return l.map((f) => v[facesOf(p).indexOf(f)]).filter(Boolean); }, u = V(a, x), w = V(b, y);
  if (!u.length || !w.length) return x.length === y.length;
  const [s, l] = u.length <= w.length ? [u, w] : [w, u]; return s.reduce((t, q) => t + Math.min(...l.map((z) => far(q, z))), 0) / s.length < 0.4;
}
function like(a, b) {
  const gap = Math.abs(a.t - b.t), h = (x) => A[x.id] && A[x.id].h, d = h(a) && h(b) ? ham(h(a), h(b)) : 64;
  if (!h(a) || !h(b) || gap > 300000) return false;
  const k = pairOf(a, b), n = SAME[k]; if (n === undefined) WANT[k] = [a, b];
  if ((gap <= 8000 && d <= 24) || (gap <= 180000 && d <= 14)) return true; if (n === undefined) return false;
  if (n[0] >= ENOUGH) return samePeople(a, b);
  // Tested on public photos of dishes from several sides: 70 finds nearly all of them, and pairs up 5 in 100 different ones. People
  // look like other people to it, so photos with faces need more, and the faces must match too.
  return n[1] >= (split(a).main.length || split(b).main.length ? 80 : gap <= 60000 ? 70 : 75) + learned().off && samePeople(a, b);
}
// So a walk through a market can't chain one stall to the next, whatever joins must also be like the photo the group began with.
function kin(first, p) { const k = pairOf(first, p), n = SAME[k]; if (n === undefined) { WANT[k] = [first, p]; return false; } return n[0] >= ENOUGH || n[1] >= 62 + Math.min(0, learned().off / 2); }
// Shots in time order, put with an earlier one they look like. It looks back a few, as he may go back and forth.
function groups(l) {
  const out = [], recent = [];
  for (const p of l) {
    const m = recent.find((g) => { const o = g.slice(-3).filter((q) => like(q, p)); return o.length && (o.includes(g[0]) || o.some((q) => ham(A[q.id].h, A[p.id].h) <= 14) || kin(g[0], p)); });
    if (m) { m.push(p); recent.splice(recent.indexOf(m), 1); recent.unshift(m); } else { const g = [p]; out.push(g); recent.unshift(g); }
    if (recent.length > 4) recent.pop();
  }
  return out;
}
const moments = (k) => groups(dayShots(k));
// Pairs nobody has compared yet. Faces come first, so samePeople() has something to go by.
async function compare() {
  if (asking) return; const l = Object.values(WANT).filter((x) => reach(x[0]) && reach(x[1])).sort((x, y) => y[0].t - x[0].t).slice(0, 400); WANT = {}; if (!l.length) return;
  asking = l.length; await embed([...new Set(l.flat())]); Phone.compare(JSON.stringify(l.flatMap((x) => [Math.min(x[0].id, x[1].id), Math.max(x[0].id, x[1].id)])));
}
// Big faces are the people in the picture. Much smaller ones are people behind them.
function split(p) { const f = facesOf(p), big = Math.max(0, ...f.map((x) => x[3])); return { main: f.filter((x) => x[3] >= big * 0.45), back: f.filter((x) => x[3] < big * 0.45) }; }
const crisp = (p) => { const m = split(p).main; return m.length ? m.reduce((t, f) => t + f[9], 0) / m.length : (A[p.id] ? A[p.id].s : 0); };
const nameAt = (p, f) => { const i = facesOf(p).indexOf(f), n = M.face[p.id + ':' + i] || AUTO[p.id + ':' + i]; return n && n !== '-' && !hidden(n) ? n : ''; };
function faults(p, m) {
  if (!A[p.id]) return [];
  const { main, back } = split(p), out = [], care = M.care, most = Math.max(...m.map((x) => split(x).main.length)), best = Math.max(...m.map(crisp));
  const say = (fs, one, many) => { const n = fs.map((f) => nameAt(p, f)).filter(Boolean); if (n.length === fs.length) return and(n) + ' ' + (n.length > 1 ? many : one); return fs.length === 1 ? (main.length === 1 ? one.replace(/^has /, '').replace(/^is(n’t)? /, (x, y) => y ? 'Not ' : '') : 'Someone ' + one) : fs.length + ' people ' + many; };
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  if ((m.length > 1 && best > 0 && crisp(p) < best * 0.35) || A[p.id].s < 6) out.push(['blur', 6, 'Blurry']);
  if (main.length < most && m.length > 1) out.push(['less', 3 * (most - main.length), 'A face is hidden or turned']);
  const shut = main.filter((f) => f[4] >= 0 && f[5] >= 0 && Math.max(f[4], f[5]) < 0.35), away = main.filter((f) => !shut.includes(f) && (Math.abs(f[7]) > 28 || Math.abs(f[8]) > 24)), flat = main.filter((f) => f[6] >= 0 && f[6] < 0.3 && !away.includes(f));
  if (care.eyes && shut.length) out.push(['eyes', 3 * shut.length, cap(say(shut, 'has eyes shut', 'have eyes shut'))]);
  if (care.look && away.length) out.push(['look', 2 * away.length, cap(say(away, 'is looking away', 'are looking away'))]);
  if (care.smile && flat.length) out.push(['smile', flat.length, cap(say(flat, 'isn’t smiling', 'aren’t smiling'))]);
  if (care.behind && back.length) out.push(['behind', 0.4 * back.length, (back.length === 1 ? 'Someone' : back.length + ' people') + ' behind']);
  return out;
}
const bad = (p, m) => faults(p, m).reduce((t, f) => t + f[1], 0);
// Every shot gets a score out of 100, against the others of the same thing. Sharp and People are measured, Light too; Picture is how
// people would rate it, from a model that learned from 250,000 rated photos (assets/models). The highest score is kept.
function score(p, m) {
  const r = RATED[p.id], top = Math.max(...m.map(crisp)), f = faults(p, m), n = Math.max(...m.map((x) => split(x).main.length)), pen = f.filter((x) => x[0] !== 'blur').reduce((t, x) => t + x[1], 0);
  const o = { Sharp: top > 0 ? Math.sqrt(Math.min(1, crisp(p) / top)) : 1, Light: r ? r[1] : 0.7, Picture: r ? Math.max(0, Math.min(1, (r[0] - 3.2) / 2.8)) : 0.5 }; if (n) o.People = Math.max(0, 1 - pen / (3 + 2 * n));
  const w = n ? { People: 50, Sharp: 20, Picture: 20, Light: 10 } : { Picture: 45, Sharp: 40, Light: 15 }, L = learned().w, sum = Object.keys(w).reduce((x, k) => x + w[k] * L[k], 0); Object.keys(w).forEach((k) => { w[k] = 100 * w[k] * L[k] / sum; }); let t = Object.keys(w).reduce((x, k) => x + w[k] * o[k], 0); if (!n) t -= Math.min(8, pen * 4); if (f.some((x) => x[0] === 'blur')) t *= 0.6;
  return { t: Math.max(1, Math.round(t)), raw: t, o, w };
}
const best = (m, of) => { of = of || m; if (of.length === 1) return of[0]; let w = of[0], s = -99; of.forEach((p) => { const x = score(p, m).raw; if (x > s + 1e-6) { w = p; s = x; } }); return w; };
// Why this one lost to the one that's kept, in two or three words.
function lost(p, m) {
  const w = best(m), had = faults(w, m).map((x) => x[2]), f = faults(p, m).filter((x) => !had.includes(x[2])); if (f.length) return f[0][2]; const a = score(p, m), b = score(w, m), k = Object.keys(a.w).sort((x, y) => a.w[y] * (b.o[y] - a.o[y]) - a.w[x] * (b.o[x] - a.o[x]))[0];
  return b.raw - a.raw < 1.5 ? 'Nearly as good' : { Sharp: 'Less sharp', Light: 'Poorer light', Picture: 'Weaker picture', People: 'People less good' }[k];
}
// What stays: his choice, or the best of what he hasn't removed. Nothing at all, if he removed them all himself.
const keepOf = (m) => { const left = m.filter((p) => U.rm[p.id] === undefined); if (!left.length) return []; const k = U.keep[m[0].id], s = k && k.filter((id) => left.some((p) => p.id === id)); return s && s.length ? s : [best(m, left).id]; };

/* ---------- Learning from what he changes ---------- */
// When he removes a photo the app would keep, or keeps another one, that's noted once he has cleaned up, with his reason if he gave one.
// The notes hold scores and his words, never which photo it was. learned() is worked out from them, so an undo or "Forget" undoes it too.
const WHY = [['other', 'Another one is better'], ['same', 'Same as another photo'], ['blur', 'Blurry'], ['light', 'Too dark or bright'], ['frame', 'Badly framed'], ['face', 'Someone looks bad'], ['dull', 'Don’t need it'], ['slip', 'Taken by accident'], ['else', 'Something else']];
// The same reasons the other way round, for when he keeps one the app would delete. The codes match, so both teach it the same thing.
const WHYYES = [['other', 'I like it more'], ['blur', 'Sharper'], ['light', 'Better light'], ['frame', 'Better framed'], ['face', 'People look better'], ['else', 'Something else']];
const HINT = { blur: 'Sharp', light: 'Light', frame: 'Picture', face: 'People' }; let lessons = null, lessonsOf = '';
function learned() {
  const key = M ? M.notes.length + ':' + (M.notes.length ? M.notes[M.notes.length - 1].at : 0) : ''; if (lessons && key === lessonsOf) return lessons; lessonsOf = key;
  const w = { Sharp: 1, Light: 1, Picture: 1, People: 1 }; let off = 0;
  (M ? M.notes : []).forEach((n) => {
    // He preferred b to a: whatever b was better at counts a little more, and what a was better at a little less.
    if (n.a && n.b && (n.kind === 'swapped' || n.why === 'other')) Object.keys(w).forEach((k) => { if (n.a[k] !== undefined && n.b[k] !== undefined) w[k] *= Math.exp(0.25 * (n.b[k] - n.a[k]) / 100); });
    if (HINT[n.why]) w[HINT[n.why]] *= 1.05;
    if (n.why === 'same' && n.alike >= 55 && n.alike < 80) off -= 1.5; if (n.kind === 'both' && !(n.spots >= ENOUGH)) off += 1;        // put more together, or less
  });
  Object.keys(w).forEach((k) => { w[k] = Math.max(0.5, Math.min(2, w[k])); }); return lessons = { w, off: Math.max(-9, Math.min(9, off)) };
}
const partsOf = (p, m) => { const o = score(p, m).o; return Object.fromEntries(Object.keys(o).map((k) => [k, Math.round(o[k] * 100)])); };
// What his choices on these photos say, as notes. Only looks: nothing is changed.
function choicesOf(ms, kept) {
  const at = Date.now(), out = [], all = ms.flat();
  ms.forEach((m) => {
    const b = best(m), k = m.filter((p) => kept.includes(p.id)), add = (kind, p, to, why = U.rm[p.id], say = U.say[p.id]) => {
      const near = all.filter((q) => q.id !== p.id && kept.includes(q.id) && Math.abs(q.t - p.t) <= 300000).map((q) => SAME[pairOf(p, q)]).filter(Boolean).sort((x, y) => y[1] - x[1])[0];
      out.push({ at, kind, of: m.length, kept: k.length, a: partsOf(p, m), ...(to ? { b: partsOf(to, m) } : {}), ...(near ? { spots: near[0], alike: near[1] } : {}), ...(why ? { why } : {}), ...(why === 'else' && say ? { say: say.slice(0, 200) } : {}) });
    };
    const rm = m.filter((p) => U.rm[p.id] !== undefined && !kept.includes(p.id)); rm.forEach((p) => add('removed', p, k.find((q) => q.id !== p.id)));
    const yes = k.filter((p) => p.id !== b.id && U.yes[p.id] !== undefined).sort((x, y) => !!U.yes[y.id] - !!U.yes[x.id])[0];      // the one he picked himself, with a reason if any has one
    if (m.length > 1 && k.length && !kept.includes(b.id) && !rm.includes(b)) { const to = yes || k[0]; add('swapped', b, to, U.yes[to.id], U.say[to.id]); }
    else if (yes && kept.includes(b.id)) add('both', yes, b, U.yes[yes.id], U.say[yes.id]);
  });
  return out;
}
// He finished: noted for good, and the choices on these photos are done with.
function noteChoices(ms, kept) {
  const out = choicesOf(ms, kept), at = out.length ? out[0].at : Date.now();
  out.forEach((n) => { n.at = at; if (M.told.includes(sign(n))) n.sent = 1; }); M.notes = M.notes.concat(out).slice(-400);
  ms.forEach((m) => { delete U.keep[m[0].id]; m.forEach((p) => { delete U.rm[p.id]; delete U.yes[p.id]; delete U.say[p.id]; }); });
  keepPicks(); setTimeout(() => sendNotes(), 65000); return at;
}
// His choices so far are kept as he makes them, so closing the app or an update loses nothing (Jan 1 2027: Dad had been giving feedback, and
// none of it was left, because it was only noted once he tapped Delete). They're told after a pause too, finished or not.
const sign = (n) => JSON.stringify([n.kind, n.of, n.kept, n.a, n.b, n.why, n.say]);
let picksWas = '', soonTell = null;
function keepPicks() {
  if (!M) return; const now = JSON.stringify({ keep: U.keep, rm: U.rm, yes: U.yes, say: U.say }); if (now === picksWas) return;
  picksWas = now; M.picks = JSON.parse(now); save(); clearTimeout(soonTell); soonTell = setTimeout(() => sendNotes(), 40000);
}
function oldPicks() {
  const k = M.picks || {}, here = (o) => Object.fromEntries(Object.entries(o || {}).filter(([i]) => BY.has(+i)));
  U.keep = Object.fromEntries(Object.entries(k.keep || {}).map(([i, l]) => [i, (l || []).filter((x) => BY.has(x))]).filter(([i, l]) => BY.has(+i) && l.length)); U.rm = here(k.rm); U.yes = here(k.yes); U.say = here(k.say);
  picksWas = JSON.stringify({ keep: U.keep, rm: U.rm, yes: U.yes, say: U.say });
}
// The ones on the page he's on that he hasn't finished, and that haven't been told yet.
function unfinished() {
  const day = U.route === 'clean' && U.cshown && !M.clean[U.cshown.day], big = U.route === 'big' && U.big === 'alike' && U.shown && U.shown.k === 'alike'; if (!day && !big) return [];
  const ms = day ? U.cshown.ms : U.shown.page; return choicesOf(ms, ms.flatMap((m) => keepOf(m))).filter((n) => !M.told.includes(sign(n)));
}
const forget = (at) => { M.notes = M.notes.filter((n) => n.at !== at); };
// What it learned also helps Claude make the app better for him, so it goes where his reports go, once that's connected.
async function sendNotes(leaving) {
  if (!M || !desk().on || U.noting) return; const done = M.notes.filter((n) => !n.sent && Date.now() - n.at > 60000).slice(0, 40), open = U.full && !leaving ? [] : unfinished().slice(0, 20), l = done.concat(open);
  if (U.full && Object.keys(U.rm).length + Object.keys(U.yes).length) { clearTimeout(soonTell); soonTell = setTimeout(() => sendNotes(), 20000); }      // still choosing
  if (!l.length) return; U.noting = true; let version = ''; try { version = JSON.parse(Phone.update()).version; } catch (e) { }
  const r = await ask((t) => Phone.deskAsk('notes', JSON.stringify({ version, notes: l }), t)); U.noting = false; if (!r.ok) return;
  done.forEach((n) => { n.sent = 1; }); M.told = M.told.concat(open.map(sign)).slice(-200); save();
}
function whyBox(p, m, on) {
  const w = (on ? U.yes : U.rm)[p.id]; if (w === undefined || (on && (m.length < 2 || p.id === best(m).id))) return '';
  const l = on ? WHYYES : WHY.filter((x) => x[0] !== 'other' || m.length > 1);
  return `<div class="field"><b>${on ? 'Why this one?' : 'Why?'} <span style="font-weight:400;color:var(--fg2)">You can skip this. It helps me choose better.</span></b><div class="row">${l.filter((x) => x[0] !== 'face' || facesOf(p).length).map((x) => `<button class="pill" data-a="why" data-id="${p.id}" data-d="${x[0]}" data-on="${on ? 1 : ''}" aria-pressed="${w === x[0]}">${x[1]}</button>`).join('')}</div>${w === 'else' ? `<label class="sr" for="wsay">In your words</label><input id="wsay" data-id="${p.id}" autocomplete="off" maxlength="200" placeholder="In your words" value="${esc(U.say[p.id] || '')}">` : ''}</div>`;
}
function learnedLine() {
  const n = M.notes.length; if (!n) return ''; const w = learned().w, up = Object.keys(w).filter((k) => w[k] > 1.12).sort((a, b) => w[b] - w[a])[0], off = learned().off, say = { Sharp: 'Sharp photos', Light: 'Good light', Picture: 'Well-framed photos', People: 'How people look' };
  return `<p>I’ve learned from ${count(n, 'choice')} of yours.${up ? ` ${say[up]} count${up === 'Sharp' || up === 'Picture' ? '' : 's'} for more now.` : ''}${off <= -3 ? ' I put more look-alikes together.' : off >= 3 ? ' I put fewer look-alikes together.' : ''}</p><div class="row"><button class="btn sm" data-a="forget">Forget what you learned</button></div>`;
}

/* ---------- Who's who (runs in the app, on the phone) ---------- */
let net = null, embedding = false;
const pack = (d) => btoa(String.fromCharCode(...d.map((x) => Math.max(-127, Math.min(127, Math.round(x * 200))) + 128)));
const unpack = (s) => { const b = atob(s), o = new Float32Array(b.length); for (let i = 0; i < b.length; i++) o[i] = (b.charCodeAt(i) - 128) / 200; return o; };
const far = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; if ((i & 15) === 15 && s > 0.36) return 9; } return Math.sqrt(s); };      // past 0.6 it's someone else
const usable = (p, f) => f[2] * (p.id < 0 ? 800 : 1600) * Math.min(1, p.w >= p.h ? 1 : p.w / p.h) >= 48 && Math.abs(f[7]) < 45;
const VEC = {};
function vecs(p) { const d = A[p.id] && A[p.id].d; if (!d) return []; if (!VEC[p.id]) VEC[p.id] = d.map((s) => s ? unpack(s) : null); return VEC[p.id]; }
const pic = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
async function embed(these) {
  if (embedding && !these) return; while (embedding) await new Promise((ok) => setTimeout(ok, 300)); embedding = true;
  const todo = (these || RAW).filter((p) => A[p.id] && !A[p.id].d && facesOf(p).some((f) => usable(p, f)));
  try {
    if (todo.length && !net) {
      if (!window.faceapi) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'face-api.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
      await faceapi.nets.faceRecognitionNet.loadFromUri('model'); net = faceapi.nets.faceRecognitionNet;
    }
    for (let i = 0; i < todo.length; i++) {
      const p = todo[i], d = [];
      for (const f of facesOf(p)) {
        if (!usable(p, f)) { d.push(null); continue; }
        let im; try { im = await pic(`/face/${p.id}/${f[0]}/${f[1]}/${f[2]}/${f[3]}`); } catch (e) { if (p.id > 0) throw e; d.off = true; break; } const c = document.createElement('canvas'); c.width = c.height = 150; c.getContext('2d').drawImage(im, 0, 0, 150, 150);
        d.push(pack([...await net.computeFaceDescriptor(c)]));
      }
      if (!A[p.id] || d.off) continue;                    // OneDrive out of reach: next time
      A[p.id].d = d; Phone.saveFaces(String(p.id), JSON.stringify(d));
      U.faces = { done: i + 1, total: todo.length };
      if (i % 12 === 11 && Date.now() - matched > 15 * matchMs) match();
      later();
    }
  } catch (e) { console.error('faces', e); if (todo.length) toast('Matching faces stopped. You can still name people on each photo.'); }
  U.faces = null; embedding = false; match(); refresh();
}
let QUEUE = [], matched = 0, matchMs = 0;
function match() {
  const t0 = performance.now(), many = {};                // enough examples of each person to go by, or a big library takes too long
  const known = [], loose = [], here = {};                  // here: names already used on a photo. Nobody is in one photo twice.
  for (const k in AUTO) delete AUTO[k];
  for (const p of RAW) { const v = vecs(p); v.forEach((x, i) => { if (!x) return; const k = p.id + ':' + i, n = M.face[k]; if (n === '-') return; if (n) { many[n] = (many[n] || 0) + 1; if (many[n] <= (hidden(n) ? 200 : 60)) known.push([n, x]); (here[p.id] = here[p.id] || new Set()).add(n); } else loose.push([k, x, p, i]); }); }
  const groups = []; let fresh1 = 0;
  for (const [k, x, p, i] of loose) {
    let bn = '', bd = 9;
    for (const [n, y] of known) { if (here[p.id] && here[p.id].has(n)) continue; const d = far(x, y); if (d < bd) { bd = d; bn = n; } }
    if (bd < 0.42 && !(M.not[p.id] || []).includes(bn)) { AUTO[k] = bn; (here[p.id] = here[p.id] || new Set()).add(bn); continue; }
    if (++fresh1 > 1500) continue;
    let g = null, gd = 0.42;
    for (const q of groups) { if (q.f.some((z) => z[1] === p)) continue; const d = far(x, q.v); if (d < gd) { gd = d; g = q; } }
    if (g) { g.f.push([k, p, i]); } else groups.push(g = { v: x, f: [[k, p, i]], like: '' });
    if (bd < 0.55 && !g.like) g.like = bn;
  }
  rebuild();
  groups.forEach((g) => { g.f = g.f.filter((x) => !isHid(x[1])); });
  QUEUE = groups.filter((g) => g.f.length).filter((g) => !M.skip[g.f[0][0]]).sort((a, b) => b.f.length - a.f.length || when(b.f[0][1]) - when(a.f[0][1]));
  matchMs = performance.now() - t0; matched = Date.now();
}
// Combing through the whole library: a spread over the years first, so remixes and tags have something early, then newest to
// oldest. It carries on each time the app is open until every photo has been looked at.
function comb() {
  const all = RAW.filter((p) => !A[p.id] && reach(p)); if (!all.length || U.stop) return 0;
  // Then OneDrive photos taken within a few minutes of another: that's where the extra shots are.
  const near = new Set(); let q = null; RAW.filter((p) => p.t && p.id < 0).forEach((p) => { if (q && Math.abs(q.t - p.t) <= 180000) { near.add(p.id); near.add(q.id); } q = p; });
  const l = all.filter((p) => p.id > 0).concat(all.filter((p) => near.has(p.id)), all.filter((p) => p.id < 0 && !near.has(p.id)));
  const n = U.auto ? 0 : Math.min(200, l.length), first = Array.from({ length: n }, (_, i) => l[Math.floor(i * l.length / n)]), seen = new Set(first); U.auto = true;
  return lookAt(first.concat(l.filter((p) => !seen.has(p))));
}
// Once photos have been looked at, compare the ones taken close together, a few hundred pairs at a time.
function moreSame() { WANT = {}; memo = {}; alike(); if (U.route === 'clean' && U.day) moments(U.day); compare(); }
function afterLook() { match(); moreSame(); if (comb()) return; if (hiding() || U.route === 'people' || U.route === 'clean') embed(); }
const combed = () => RAW.reduce((t, p) => t + (A[p.id] ? 1 : 0), 0);
function combText() { if (U.away && !RAW.some((p) => !A[p.id] && p.id > 0)) return `${combed().toLocaleString()} of ${RAW.length.toLocaleString()} looked at. The rest are in OneDrive and wait for Wi-Fi.`; const n = combed(), left = RAW.length - n, s = U.pace && U.pace.n > 10 ? left * (Date.now() - U.pace.at) / U.pace.n / 60000 : 0; return `Going through your photos: ${n.toLocaleString()} of ${RAW.length.toLocaleString()}${s >= 1 ? ', about ' + (s > 90 ? Math.round(s / 60) + ' hours' : Math.ceil(s) + ' min') + ' left' : ''}`; }
const combBar = () => { const n = combed(); return n < RAW.length ? `<div class="sec" id="comb"><p>${combText()}</p><div class="prog"><i style="width:${Math.round(100 * n / RAW.length)}%"></i></div>${U.stop ? '<div class="row"><button class="btn sm" data-a="scanall">Carry on</button></div>' : ''}</div>` : ''; };
let combAt = 0;
function combTick() { const e = $('comb'); if (!e || Date.now() - combAt < 1000) return; combAt = Date.now(); e.querySelector('p').textContent = combText(); e.querySelector('i').style.width = Math.round(100 * combed() / RAW.length) + '%'; }

/* ---------- Tags ---------- */
// The phone's own words for a photo ("Sand", "Vacation", "Event") made into tags a person would use.
const TAGS = [['Beach', /beach|surf|sand\b|coast/i], ['Water', /\blakes?\b|\briver|ocean|\bsea\b|waterfall|swimming|pool|wetsuit|\bwater\b/i], ['Boats', /boat|\bsail|\bships?\b|kayak|canoe|raft|harbou?r|marina/i], ['Mountains', /mountain|hill|cliff|volcano|himalaya|canyon/i], ['Snow', /snow|\bski(ing|er)?\b|\bsled|iceberg|glacier/i], ['Sunset', /sunset|sunrise|dusk/i], ['Garden', /flower|petal|garden|plant|\btree|twig|forest|jungle/i], ['Food', /food|cuisine|meal|dish|cake|bread|dinner|lunch|supper|pizza|fruit|burger|cookie|pie\b|bento|tableware/i], ['Drinks', /wine|beer|cocktail|coffee|drink|\bbar\b/i], ['Pets', /\bdog|\bcat\b|puppy|kitten|\bpet\b/i], ['Animals', /\bbird|horse|animal|\bcow\b|cattle|fish|whale|dolphin|turtle|insect|butterfly|aquarium|duck|chicken/i], ['City', /skyscraper|\bstreet|\bcity|\btown|\broad\b|bridge|tower|building|skyline|market/i], ['Landmarks', /castle|cathedral|church|temple|statue|monument|ruins|museum|palace/i], ['Party', /party|birthday|balloon|concert|firework|\bdanc|\bprom\b|nightclub|carnival/i], ['Wedding', /wedding|bride|groom|bouquet/i], ['Christmas', /christmas|santa/i], ['Sports', /sport|stadium|soccer|football|basketball|tennis|golf|running|\bteam|bicycle|cycling/i], ['Music', /musical|guitar|piano|drum|concert/i], ['Cars', /\bcar\b|vehicle|motorcycle|truck|tractor/i], ['Babies', /baby|infant/i], ['Documents', /\btext\b|paper|receipt|document|handwriting|menu|poster|newspaper/i]];
const TAGC = {};
function autoTags(p) {
  const a = A[p.id]; if (!a) return []; if (TAGC[p.id]) return TAGC[p.id];
  const w = (a.l || []).join('|'), out = TAGS.filter((t) => t[1].test(w)).map((t) => t[0]), n = split(p).main.length;
  if (n >= 4) out.push('Groups'); else if (n === 1 && split(p).main[0][3] > 0.22) out.push('Portraits');
  if (/screenshot/i.test(p.path + p.name)) out.push('Screenshots'); return TAGC[p.id] = out;
}
const tagsOf = (p) => { const no = M.untag[p.id] || []; return [...new Set(autoTags(p).concat(M.tag[p.id] || []))].filter((t) => !no.includes(t)); };
function tagCounts() { const m = new Map(M.tags.map((t) => [t, 0])); ALL.forEach((p) => tagsOf(p).forEach((t) => m.set(t, (m.get(t) || 0) + 1))); return [...m].sort((a, b) => b[1] - a[1]); }
function setTag(ids, t, on) {
  ids.forEach((id) => { const p = BY.get(id), auto = p && autoTags(p).includes(t); M.tag[id] = (M.tag[id] || []).filter((x) => x !== t); M.untag[id] = (M.untag[id] || []).filter((x) => x !== t); if (on && !auto) M.tag[id].push(t); if (!on && auto) M.untag[id].push(t); if (!M.tag[id].length) delete M.tag[id]; if (!M.untag[id].length) delete M.untag[id]; });
  save();
}
const newTag = (v) => { v = v.trim().replace(/\s+/g, ' ').slice(0, 24); const e = TAGS.map((t) => t[0]).concat('Groups', 'Portraits', 'Screenshots', M.tags).find((x) => x.toLowerCase() === v.toLowerCase()); if (e) return e; if (v) M.tags.push(v); return v; };
const addTag = (f, id) => `<form class="row" data-f="${f}"><label class="sr" for="${id}">New tag</label><input id="${id}" autocomplete="off" maxlength="24" placeholder="New tag" style="flex:1 1 140px;min-width:0;height:46px;border-radius:12px;border:1px solid var(--line2);background:var(--well);padding:0 14px"><button class="btn sm" type="submit">Add</button></form>`;

/* ---------- The big clean-up ---------- */
// The whole library, a page at a time. Only what's on the page is ever cleared, and only when he taps the button.
const BIG = { alike: 'Similar shots', copies: 'Duplicates', blur: 'Blurry', shots: 'Screenshots' }, PER = { alike: 6, copies: 18, blur: 18, shots: 18 };
// These lists are asked for several times a page, and a library can hold 50,000 photos.
let memo = {}, memoOf = '';
const once = (k, f) => { const key = [RAW.length, ALL.length, looked, saves].join(); if (memoOf !== key || memo.of !== ALL) { memo = { of: ALL }; memoOf = key; } return memo[k] || (memo[k] = f()); };
const alike = () => once('alike', alike1).slice(), copies = () => once('copies', copies1);
function alike1() {
  const by = new Map();
  ALL.filter((p) => p.t && !M.year[p.id] && A[p.id] && !A[p.id].bad && !/screenshot/i.test(p.path + p.name)).sort((a, b) => a.t - b.t || a.id - b.id).forEach((p) => { if (!by.has(p.path)) by.set(p.path, []); by.get(p.path).push(p); });
  return [...by.values()].flatMap(groups).filter((m) => m.length > 1 && m.some((p) => !M.big[p.id])).sort((a, b) => b[0].t - a[0].t);
}
function bigList(k) {
  if (k === 'alike') return alike(); const c = k === 'copies' ? copies().extra : [], two = k === 'copies' ? null : new Set(copies().extra.map((p) => p.id));
  if (k === 'copies') return c.filter((p) => !M.big[p.id]);
  const shot = (p) => /screenshot/i.test(p.path + p.name);
  if (k === 'shots') return ALL.filter((p) => shot(p) && !M.big[p.id] && !two.has(p.id));
  const inM = new Set(alike().flat().map((p) => p.id)); return ALL.filter((p) => A[p.id] && !A[p.id].bad && A[p.id].s < 6 && !shot(p) && !M.big[p.id] && !two.has(p.id) && !inM.has(p.id));
}
const mb = (n) => n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n < 1e6 ? 'under 1 MB' : Math.round(n / 1e6) + ' MB';
const goes = (k, p) => U.bsel[p.id] === undefined ? k === 'copies' : U.bsel[p.id];
function bigPage() { const k = U.big, l = bigList(k), page = l.slice(0, PER[k]), all = page.flat(), out = k === 'alike' ? page.flatMap((m) => { const kk = keepOf(m); return m.filter((p) => !kk.includes(p.id)); }) : page.filter((p) => goes(k, p)); return { k, l, page, all, out }; }
function big() {
  const n = { alike: 0, copies: 0, blur: 0, shots: 0 }; Object.keys(n).forEach((k) => { n[k] = k === 'alike' ? bigList(k).reduce((t, m) => t + m.length - 1, 0) : bigList(k).length; });
  if (!n[U.big]) { const f = Object.keys(n).find((k) => n[k]); if (f) U.big = f; }
  const { k, l, page, out, all } = U.shown = bigPage(), keep = all.filter((p) => !out.includes(p)), some = Object.keys(BIG).filter((x) => n[x]), more = l.length > page.length || some.length > 1, single = k === 'blur' || k === 'shots';
  const say = { alike: '', copies: 'These are exact copies. One of each stays.', blur: 'These look blurry.', shots: 'These are pictures of your screen.' }[k];
  const body = !page.length ? `<div class="empty">${combed() < RAW.length ? 'Nothing to delete yet. More will show up as I go.' : 'All done. Your photos are tidy.'}</div>` : `<p>${say ? say + ' ' : ''}${guide(out, single)}</p>${single ? `<div class="row"><button class="btn sm" data-a="bpage" data-d="${keep.length ? 1 : 0}">${keep.length ? `Mark all ${page.length} to delete` : 'Keep them all'}</button></div>` : ''}${walls(k === 'alike' ? page : page.map((p) => [p]), out, keep)}`;
  return `${head('Clean up everything', ['go', 'home', 'Home'])}${M.cleared ? `<p>${count(M.cleared, 'photo')} deleted so far, ${mb(M.freed)} freed.</p>` : ''}${combBar()}${some.length > 1 ? pills(some.map((x) => [x, BIG[x] + ' · ' + n[x].toLocaleString()]), k, 'btab') : ''}${body}${quick()}${page.length ? goBar(out, keep, 'bdone', more ? 'Keep these, show the next' : 'Keep these') : `<div class="dock">${note()}</div>`}`;
}
function bigCard() {
  if (ALL.length < 20 && !U.bigTest) return ''; const m = alike(), n = m.reduce((t, x) => t + x.length - 1, 0) + bigList('copies').length; if (!n && !M.cleared && combed() < RAW.length) return ''; if (!n) return '';
  return `<section class="today"><div class="fan">${m.slice(0, 3).map((x) => `<img src="/t/${x[0].id}" alt="">`).join('')}</div><div><h2>Clean up everything</h2><p>${count(n, 'photo')} across your phone${cloud().on ? ' and OneDrive' : ''} ${n === 1 ? 'looks like an extra' : 'look like extras'}. You go through them a few at a time.</p></div><button class="btn pri" data-a="go" data-r="big">${M.cleared ? 'Carry on' : 'Start'}</button></section>`;
}

/* ---------- Pieces ---------- */
function tile(p, o) {
  o = o || {}; const pick = o.sel !== undefined;
  return `<button class="tile${o.sel ? ' on' : ''}" data-a="${o.a || 'open'}" data-id="${p.id}"${pick ? ` aria-pressed="${!!o.sel}"` : ''} aria-label="Photo, ${esc(line(p))}"><span class="ph"><img src="/t/${p.id}" alt="" loading="lazy">${pick ? `<i class="dot">${o.sel ? I.check : ''}</i>` : ''}${M.story[p.id] ? '<i class="tag">Story</i>' : ''}</span>${o.cap === '' ? '' : `<span class="cap">${esc(o.cap || line(p))}</span>`}</button>`;
}
function grid(list, o) {
  const f = typeof o === 'function' ? o : () => o;
  return `<div class="grid">${list.slice(0, U.more).map((p) => tile(p, f(p))).join('')}</div>${list.length > U.more ? `<button class="btn" data-a="more">Show more (${(list.length - U.more).toLocaleString()} left)</button>` : ''}`;
}
const FLAG = svg('M5 21V4M5 4.5h12.5l-2.5 4 2.5 4H5');
const head = (t, back) => `<header class="top" style="position:relative${back ? '' : ';padding-right:58px'}">${U.route === 'report' ? '' : `<button class="back" data-a="report" aria-label="Report a problem" style="position:absolute;right:0;top:0;padding:0 12px">${FLAG}</button>`}${back ? `<button class="back" data-a="${back[0]}" data-r="${back[1] || ''}">${I.back}${back[2]}</button>` : ''}<h1>${t}</h1></header>`;
const note = () => U.note ? `<div class="note" role="status"><span>${esc(U.note)}</span>${U.undo ? '<button class="btn sm" data-a="undo">Undo</button>' : ''}</div>` : '';
const bar = (d, t, what) => `<div class="sec"><p>${what} ${d.toLocaleString()} of ${t.toLocaleString()}</p><div class="prog"><i style="width:${Math.round(100 * d / t)}%"></i></div></div>`;
const pills = (list, cur, act) => `<div class="pills">${list.map((x) => `<button class="pill" data-a="${act}" data-d="${esc(x[0])}" aria-pressed="${x[0] === cur}">${esc(x[1])}</button>`).join('')}</div>`;
const folders = () => { const m = new Map(); ALL.forEach((p) => { if (!m.has(p.path)) m.set(p.path, { name: p.folder, path: p.path, n: 0, p }); m.get(p.path).n++; }); return [...m.values()].sort((a, b) => b.n - a.n); };
const songRow = () => `<div class="row"><button class="btn" data-a="song">${I.note}${M.song ? 'Change song' : 'Pick a song'}</button>${M.song ? `<span style="flex:1 1 140px">${esc(M.song.name)}</span><button class="btn sm" data-a="nosong">No music</button>` : ''}</div>`;
const quick = () => Phone.canQuick() && !Phone.quick() ? `<div class="panel"><p><b>Skip Android’s question every time.</b> Turn on “media management” for this app, and deleting and moving take one tap. You can always undo.</p><div class="row"><button class="btn sm" data-a="quick">Turn it on</button></div></div>` : '';

/* ---------- Remixes ---------- */
// How good a photo is, from what the phone saw in it.
function good(p) {
  const a = A[p.id]; if (/screenshot/i.test(p.path + p.name)) return -9; if (!a) return 0; if (a.bad) return -9;
  const f = split(p).main, n = f.length || 1; let q = M.story[p.id] ? 3 : 0; if (a.s < 6) q -= 5;
  if (f.length) q += Math.min(1.5, f.length * 0.5) + 2.5 * f.reduce((t, x) => t + Math.max(0, x[6]), 0) / n - 3 * f.filter((x) => x[4] >= 0 && Math.max(x[4], x[5]) < 0.35).length / n;
  return q;
}
function mixes() {
  const key = [ALL.length, Math.floor(Object.keys(A).length / 25), M.names.join(), Object.keys(M.face).length, Object.keys(M.hide).length, Object.keys(M.year).length, dayOf(Date.now())].join('|');
  if (U.mixKey === key) return U.mix; U.mixKey = key;
  U.mix = Remix.make(ALL.filter(checked).map((p) => ({ id: p.id, t: M.year[p.id] ? 0 : p.t, year: yearOf(p), folder: p.folder, names: who(p), labels: ((A[p.id] && A[p.id].l) || []).concat(p.folder, tagsOf(p)), story: M.story[p.id] || '', q: good(p),
    like: (o) => { const x = A[p.id], y = A[o.id], z = BY.get(o.id); return !!(z && p.t && z.t && Math.abs(p.t - z.t) < 8000) || !!(x && y && x.h && y.h && ham(x.h, y.h) <= 12); } })));
  return U.mix;
}
const mixRow = () => { const m = mixes(); return m.length ? `<section class="sec"><div class="row"><h2 style="flex:1">Remixes</h2><button class="btn pri sm" data-a="surprise">${I.play}Surprise me</button></div><div class="mix">${m.map((x, i) => `<button data-a="mix" data-d="${i}"><img src="/p/${x.cover.id}" alt=""><span><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></span></button>`).join('')}</div></section>` : ''; };
function playMix(i) {
  if (M.song) Phone.play(M.song.uri); Phone.awake(true);
  Remix.play(U.mix.slice(), i, {
    src: (p, how) => (how === 'tiny' ? '/s/' : '/p/') + p.id, song: () => M.song ? M.song.name : 'Add music', pickSong: () => Phone.pickSong(), paused: (on) => { Phone.pause(on); Phone.awake(!on); },
    focus: (p) => { const f = split(BY.get(p.id) || p).main; if (!f.length) return [0.5, 0.45]; const a = (k, d) => f.reduce((t, x) => t + x[k] + x[d] / 2, 0) / f.length; return [a(0, 2), a(1, 3)]; },
    closed: () => { Phone.play(''); Phone.awake(false); draw(true); },
    save: (m) => { Phone.play(''); go('video'); U.vid = { kind: 'remix', choice: m.key, off: {}, title: m.title, ids: m.shots.map((p) => p.id) }; if (!(U.film && U.film.at !== undefined)) ACT.film(); draw(); }
  });
}

// Keeping itself up to date. Once it's allowed, there's nothing to do and nothing shows.
const upd = () => { try { return JSON.parse(Phone.update()); } catch (e) { return {}; } };
function updateCard() {
  const u = upd(), card = (h, a, b) => `<section class="panel"><p>${h}</p><div class="row"><button class="btn pri sm" data-a="${a}">${b}</button></div></section>`;
  if (u.allowed === false) return card('<b>Let the app update itself.</b> Turn this on once, and you’ll never have to install it again.', 'letupdate', 'Turn it on');
  if (u.going) return '<section class="panel" role="status"><p><b>Getting the update ready.</b> Android will ask you in a moment. Tap Update there.</p></section>';
  if (u.ready && u.full) return card('<b>The new version doesn’t fit on your phone.</b> Delete some photos or videos, then try again.', 'updatenow', 'Try again');
  if (u.ready && u.ask) return card('<b>A new version is ready.</b> Your names, tags and stories stay. The app closes while it goes in.' + (u.trouble ? ` <span style="color:var(--fg2)">Last time it didn’t go in. Android said: ${esc(u.trouble.slice(0, 160))}</span>` : ''), 'updatenow', 'Update');
  if (u.stuck && !u.ready && u.state !== 'get' && u.state !== 'look') { const [t, b, a] = updateSay(u); return card(`<b>There’s a new version.</b> ${t}`, a, b); }
  return '';
}
/** What the bottom of Home says about updates: [words, button, what it does]. */
function updateSay(u = upd()) {
  const n = u.next ? `Version ${u.next}` : 'The new version', size = u.mb ? ` (${u.mb} MB)` : '';
  if (u.screens) return [`Version ${u.screens} is here. You’ll have it next time you open the app.`, 'Use it now', 'newscreens'];
  if (u.going) return ['Getting the update ready. Android will ask you in a moment.'];
  if (u.ready) return [`${n} is ready. It goes in when you close the app.`, 'Update now', 'updatenow'];
  if (u.state === 'get') return [`Getting ${n.toLowerCase()}${u.pct ? `, ${u.pct}%` : ''}. You can close the app.`];
  if (u.state === 'look') return ['Checking for a new version'];
  if (u.next && u.state === 'wifi') return [`${n} is waiting for Wi-Fi.`, `Get it now${size}`, 'updateany'];
  if (u.next && u.state === 'full') return [`${n} needs more room on your phone.`, 'Try again', 'updateget'];
  if (u.next && u.state) return [`${n} isn’t all here yet. It carries on by itself when there’s Wi-Fi.`, 'Carry on now', 'updateget'];
  if (u.state === 'retry') return ['Couldn’t check for a new version. Is the phone online?', 'Try again', 'updateget'];
  return [u.state === 'none' ? 'This is the newest version.' : '', 'Check for updates', 'updateget'];
}
const updateRow = () => { const u = upd(), [t, b, a] = updateSay(u); return `<section class="sec" id="upd"><div class="row"><button data-a="ver" style="color:var(--mute);font-size:15px;min-height:44px">Version ${esc(u.version || '')}</button>${b ? `<button class="btn sm" data-a="${a}">${b}</button>` : ''}</div><p id="updsay" role="status" style="font-size:15px">${esc(t)}</p></section>`; };

// OneDrive: one card to connect it, then a line at the bottom of Home.
function cloudCard() {
  const c = cloud(), d = U.od || {};
  if (c.on && (c.syncing || d.syncing)) return `<div class="sec" role="status"><p>Reading your OneDrive: ${count(c.n || 0, 'photo')} so far</p></div>`;
  if (c.on || (M.noOD && !c.was) || (!M.odtry && !c.was)) return '';       // odtry: not offered to him until it's been tried on a real OneDrive. Five taps on the version turn it on.
  if (c.was) return '<section class="panel"><p><b>OneDrive needs you to sign in again.</b> Your names, tags and stories are still here.</p><div class="row"><button class="btn pri sm" data-a="odin">Sign in</button><button class="btn sm" data-a="odout">Disconnect</button></div></section>';
  return '<section class="panel"><p><b>Are your photos in OneDrive too?</b> Connect it to see them here and include them in the big clean-up. You sign in on Microsoft’s own page. Photos go only between this phone and your OneDrive.</p><div class="row"><button class="btn pri sm" data-a="odin">Connect OneDrive</button><button class="btn sm" data-a="odno">Not now</button></div></section>';
}
function cloudRow() {
  const c = cloud(), d = U.od || {}; if (!c.on) return M.noOD && M.odtry ? '<div class="row"><button class="btn sm" data-a="odin">Connect OneDrive</button></div>' : '';
  return `<section class="sec"><h2>OneDrive</h2><p>${count(c.n || 0, 'photo')}${d.sorry === 'away' ? '. Couldn’t reach it just now.' : d.sorry ? '. OneDrive had a problem. I’ll try again next time.' : ''}</p><div class="row"><button class="pill" data-a="odboth" aria-pressed="${!!M.both}">${M.both ? "On" : "Off"}</button><span style="flex:1 1 200px">Deleting a photo on this phone deletes its OneDrive copy too</span></div><div class="row"><button class="btn sm" data-a="odsync"${c.syncing ? ' disabled' : ''}>Check for new photos</button><button class="btn sm" data-a="odout">Disconnect</button></div></section>`;
}

/* ---------- Home ---------- */
function onThisDay() {
  const n = new Date(), y = n.getFullYear(), doy = (d) => Math.round((Date.UTC(2001, d.getMonth(), d.getDate()) - Date.UTC(2001, 0, 1)) / DAY), t = doy(n);
  return ALL.filter((p) => { if (!p.t || M.year[p.id] || !checked(p)) return false; const d = new Date(p.t), g = Math.abs(doy(d) - t); return d.getFullYear() < y && Math.min(g, 365 - g) <= 3; }).sort(older);
}
function todayCard() {
  const k = daysWithPhotos().find((d) => !M.clean[d]); if (!k) return '';
  const s = dayShots(k); if (s.length < 2) return '';
  return `<section class="today"><div class="fan">${s.slice(-3).map((p) => `<img src="/t/${p.id}" alt="">`).join('')}</div><div><h2>${count(s.length, 'photo')} from ${esc(dayName(k))}</h2><p>I’ll suggest which ones to delete. You decide.</p></div><button class="btn pri" data-a="clean" data-d="${k}">Clean up</button></section>`;
}
const MON = Array.from({ length: 12 }, (_, i) => new Date(2001, i, 1).toLocaleDateString(undefined, { month: 'long' })), WDAY = Array.from({ length: 7 }, (_, i) => new Date(2001, 6, 1 + i).toLocaleDateString(undefined, { weekday: 'long' }));
function find(q) {
  q = q.trim().toLowerCase(); const w = q.split(/\s+/);
  return ALL.filter((p) => { const s = (p.folder + ' ' + who(p).join(' ') + ' ' + tagsOf(p).join(' ') + ' ' + (yearOf(p) || 'no date') + ' ' + (p.t && !M.year[p.id] ? ((d) => MON[d.getMonth()] + ' ' + WDAY[d.getDay()])(new Date(p.t)) : '') + ' ' + (M.story[p.id] || '') + ' ' + p.name).toLowerCase(); return w.every((x) => s.includes(x)); });
}
function homeBody() {
  if (U.q.trim()) { const r = U.list = find(U.q); return `<section class="sec"><div class="row"><h2 style="flex:1">${count(r.length, 'photo')}</h2>${r.length ? `<button class="btn pri sm" data-a="play" data-set="list">${I.play}Play</button>` : ''}<button class="btn sm" data-a="clear">Clear</button></div>${r.length ? grid(r) : '<p>Nothing matches. Try a year, a month, a folder, a name or a word from a story.</p>'}</section>`; }
  const un = ALL.filter((p) => !yearOf(p)).length, told = Object.keys(M.story).filter((i) => BY.has(+i)).length, old = ALL.filter((p) => !M.story[p.id] && yearOf(p)), ask1 = old[old.length - 1] || ALL[0];
  return `${updateCard()}${deskCard()}${cloudCard()}${tagRow()}${note()}${todayCard()}${mixRow()}${bigCard()}${combBar()}
<section class="sec"><h2>Make it yours</h2><div class="todo"><button data-a="go" data-r="people"><b>${named().length}</b><span>${named().length === 1 ? 'person' : 'people'} named. Name more</span></button>${un ? `<button data-a="dec" data-d="none"><b>${un.toLocaleString()}</b><span>need a year</span></button>` : ''}<button data-a="open" data-id="${ask1 ? ask1.id : ''}"><b>${told}</b><span>${told === 1 ? 'story' : 'stories'} told. Tell one</span></button></div></section>
${M.films.length ? `<section class="sec"><h2>Your videos</h2><div class="row">${M.films.slice(0, 6).map((f, i) => `<button class="btn" data-a="watch" data-d="${i}">${I.play}${esc(f.title)}</button>`).join('')}</div></section>` : ''}
<section class="sec"><h2>Folders</h2><div class="grid">${folders().slice(0, 12).map((f) => tile(f.p, { a: 'folder', cap: f.name + ' · ' + f.n.toLocaleString() })).join('')}</div></section>
${cloudRow()}<div class="row"><button class="btn sm" data-a="report">Report a problem</button><button class="btn sm" data-a="media">Open C&amp;J Media</button><button class="btn sm" data-a="tv">Show my phone on the TV</button></div>${updateRow()}`;
}
const tagRow = () => { const t = tagCounts().filter((x) => x[1] > 0).slice(0, 14); return t.length ? pills(t.map((x) => [x[0], x[0] + ' · ' + x[1].toLocaleString()]), '', 'tagq') : ''; };
const home = () => `${head('Photos')}<label class="search"><span class="sr">Search your photos</span>${I.search}<input id="q" type="search" autocomplete="off" placeholder="Try beach, 2019 or a name" value="${esc(U.q)}"></label><div id="res" style="display:flex;flex-direction:column;gap:20px">${homeBody()}</div>`;

/* ---------- Timeline ---------- */
function timeline() {
  const ds = [...new Set(ALL.map(decOf).filter(Boolean))].sort(), un = ALL.filter((p) => !yearOf(p));
  if (!U.decade || (U.decade !== 'none' && !ds.includes(U.decade)) || (U.decade === 'none' && !un.length)) U.decade = ds[ds.length - 1] || 'none';
  let body;
  if (U.decade === 'none') body = !un.length ? '<div class="empty">Every photo has a year</div>' : `<p>Scans and some saved photos don’t say when they were taken. Tap the ones from the same year, then set it.</p>${grid(un, (p) => ({ a: 'tsel', sel: U.pick.includes(p.id), cap: p.folder }))}<div class="dock"><div class="bar"><b>${count(U.pick.length, 'photo')} picked</b><div class="step"><button data-a="tyr" data-d="-1" aria-label="Earlier year">−</button><output>${U.year}</output><button data-a="tyr" data-d="1" aria-label="Later year">+</button></div><button class="btn pri" data-a="tset"${U.pick.length ? '' : ' disabled'}>Put in ${U.year}</button></div></div>`;
  else {
    const L = U.list = ALL.filter((p) => decOf(p) === U.decade).sort((a, b) => older(b, a)), shown = L.slice(0, U.more), ys = [...new Set(shown.map(yearOf))], more = L.length - shown.length;
    body = `<div class="row"><button class="btn pri sm" data-a="play" data-set="old">${I.play}Play the ${U.decade}</button><span>${count(L.length, 'photo')}</span></div>${ys.map((y) => `<section class="sec"><h2>${y}</h2><div class="grid">${shown.filter((p) => yearOf(p) === y).map((p) => tile(p, { cap: p.folder })).join('')}</div></section>`).join('')}${more > 0 ? `<button class="btn" data-a="more">Show more (${more.toLocaleString()} left)</button>` : ''}`;
  }
  return `${head('Timeline')}${pills(ds.map((d) => [d, d]).concat(un.length ? [['none', 'No date · ' + un.length.toLocaleString()]] : []), U.decade, 'dec')}${note()}${body}`;
}

/* ---------- People ---------- */
const faceImg = (p, i, c) => { const f = facesOf(p)[i]; return f ? `<img class="${c || ''}" src="/face/${p.id}/${f[0]}/${f[1]}/${f[2]}/${f[3]}" alt="">` : ''; };
function avatar(n) { for (const src of [M.face, AUTO]) for (const k in src) if (src[k] === n) { const [id, i] = k.split(':'), p = BY.get(+id); if (p && facesOf(p)[i]) return faceImg(p, +i); } return esc(n[0]); }
const addName = (act) => `<form class="row" data-f="${act}"><label class="sr" for="nm">New name</label><input id="nm" autocomplete="off" maxlength="30" placeholder="Someone new" style="flex:1 1 140px;min-width:0;height:46px;border-radius:12px;border:1px solid var(--line2);background:var(--well);padding:0 14px"><button class="btn sm" type="submit">Add</button></form>`;
function people() {
  const names = named(), nh = Object.keys(M.hide).length;
  if (U.person) {
    const L = U.list = ALL.filter((p) => who(p).includes(U.person)).sort(older), ys = L.map(yearOf).filter(Boolean);
    return `${head(esc(U.person), ['person', '', 'People'])}<div class="row" style="flex-wrap:nowrap"><span class="ava" style="flex:none">${avatar(U.person)}</span><div class="sec"><p>${count(L.length, 'photo')}${ys.length ? ', ' + ys[0] + ' to ' + ys[ys.length - 1] : ''}</p><div class="row"><button class="btn pri sm" data-a="play" data-set="list"${L.length ? '' : ' disabled'}>${I.play}Play</button><button class="btn sm" data-a="vidfor"${L.length ? '' : ' disabled'}>Make a video</button><button class="btn sm" data-a="hideperson">Never show ${esc(U.person)}</button></div></div></div>${grid(L)}`;
  }
  const todo = RAW.filter((p) => !A[p.id]).length, g = QUEUE[0];
  const work = U.scan ? bar(U.scan.done, U.scan.total, 'Looking for faces:') + '<div class="row"><button class="btn sm" data-a="stopscan">Stop for now</button></div>' : U.faces ? bar(U.faces.done, U.faces.total, 'Matching faces:') : todo ? `<div class="panel"><p><b>${count(todo, 'photo')} to look through.</b> It happens on this phone while the app is open. Nothing is sent anywhere.</p><div class="row"><button class="btn pri sm" data-a="scanall">Find the faces</button></div></div>` : '';
  const ask1 = g ? `<section class="who"><div>${faceImg(g.f[0][1], g.f[0][2], 'facebig')}</div><div class="sec"><h2>${g.like && hidden(g.like) ? 'Is this someone you hid?' : g.like ? 'Is this ' + esc(g.like) + '?' : 'Who is this?'}</h2><p>${esc(line(g.f[0][1]))}. In ${count(g.f.length, 'photo')}.</p><div class="row">${(g.like ? [g.like] : []).concat(names.filter((n) => n !== g.like)).map((n) => `<button class="btn sm" data-a="name" data-n="${esc(n)}">${hidden(n) ? 'Yes, keep hidden' : esc(n)}</button>`).join('')}</div>${addName('name')}<div class="row"><button class="link" data-a="skip">Not sure, skip</button><button class="link" data-a="nobody">Nobody I know</button><button class="link" data-a="hideface">Never show this person</button></div></div></section>` : '';
  return `${head('People')}${note()}${work}${ask1}${names.length ? `<section class="sec"><h2>Everyone</h2><div class="folk">${names.map((n) => `<button data-a="person" data-n="${esc(n)}"><span class="ava">${avatar(n)}</span>${esc(n)}<small>${count(ALL.filter((p) => who(p).includes(n)).length, 'photo')}</small></button>`).join('')}</div></section>` : !g && !work ? '<p>No clear faces found yet.</p>' : ''}${nh ? `<div class="row"><button class="link" data-a="hidtab">${count(nh, 'person').replace('persons', 'people')} hidden. See or undo</button></div>` : ''}`;
}

/* ---------- Organize ---------- */
// OneDrive says which of its files are exactly the same (hx); on the phone it's the same size and the same look.
function copies1() {
  const by = new Map(), need = [];
  ALL.forEach((p) => { if (!p.size) return; const k = p.size + ':' + p.w + ':' + p.h; if (!by.has(k)) by.set(k, []); by.get(k).push(p); });
  const extra = [], keep = {};
  by.forEach((g) => {
    if (g.length < 2) return;
    g.forEach((p) => { if (!A[p.id] && !p.hx && reach(p)) need.push(p); });
    const hs = new Map(); g.filter((p) => p.hx || (A[p.id] && A[p.id].h)).forEach((p) => { const h = p.hx || A[p.id].h; if (!hs.has(h)) hs.set(h, []); hs.get(h).push(p); });
    hs.forEach((s) => { if (s.length < 2) return; s.sort((a, b) => (a.id < 0) - (b.id < 0) || (M.story[b.id] ? 1 : 0) - (M.story[a.id] ? 1 : 0) || /download|whatsapp|sent/i.test(a.path) - /download|whatsapp|sent/i.test(b.path) || a.m - b.m); s.slice(1).forEach((p) => { extra.push(p); keep[p.id] = s[0]; }); });
  });
  return { extra, need, keep };
}
function organize() {
  const gone = Object.values(M.gone).sort((a, b) => b.at - a.at), n = U.sel.length; let list = ALL, hint = 'Tap the photos you want to tag, move, send or delete.', cap = null;
  const tc = U.tab === 'all' ? tagCounts().filter((x) => x[1] > 0) : []; if (U.otag && !tc.some((x) => x[0] === U.otag)) U.otag = ''; if (U.tab === 'all' && U.otag) list = ALL.filter((p) => tagsOf(p).includes(U.otag));
  if (U.tab === 'gone') { list = gone; hint = (gone.some((p) => p.id < 0 || p.binned) ? 'Your phone and OneDrive keep' : 'Your phone keeps') + ' deleted photos for 30 days. Tap the ones to put back.'; }
  if (U.tab === 'hid') { list = RAW.filter(isHid); hint = list.length ? 'These never show anywhere else in the app. Nothing was deleted. Tap any you want back.' : 'To hide someone, open People and choose “Never show this person”.'; }
  if (U.tab === 'copies') { const c = copies(); list = c.extra; cap = (p) => 'Copy of one in ' + c.keep[p.id].folder; hint = c.need.length ? '' : list.length ? 'These match another photo exactly. One of each stays.' : ''; if (c.need.length && !U.scan) lookAt(c.need); if (c.need.length) hint = 'Checking ' + count(c.need.length, 'photo') + ' for copies…'; }
  return `${head('Organize')}${pills([['all', 'All photos'], ['copies', 'Duplicates'], ['gone', 'Recently deleted'], ['hid', 'Hidden']], U.tab, 'otab')}${U.tab === 'all' ? `<div class="row"><button class="btn sm" data-a="go" data-r="clean">Clean up a day</button><button class="btn sm" data-a="go" data-r="big">Clean up everything</button></div>${tc.length ? pills([['', 'Every tag']].concat(tc.map((x) => [x[0], x[0] + ' · ' + x[1].toLocaleString()])), U.otag, 'otagf') : ''}` : ''}${hint ? `<p>${hint}</p>` : ''}${U.tab === 'copies' && list.length && !n ? '<div class="row"><button class="btn sm" data-a="selall">Select them all</button></div>' : ''}${U.tab === 'hid' && hiding() ? `<div class="folk">${Object.keys(M.hide).map((n) => `<button data-a="unhide" data-n="${esc(n)}"><span class="ava">${avatar(n)}</span>${n[0] === '~' ? 'No name' : esc(n)}<small>Show again</small></button>`).join('')}</div>` : ''}
${list.length ? grid(list, (p) => ({ a: 'osel', sel: U.sel.includes(p.id), cap: cap ? cap(p) : null })) : '<div class="empty">All tidy here</div>'}
<div class="dock">${U.tagging && n ? `<div class="panel"><b>Tag these</b><div class="row" style="max-height:32vh;overflow-y:auto">${[...new Set(tagCounts().map((x) => x[0]).concat(TAGS.map((x) => x[0])))].map((t) => { const on = U.sel.every((i) => BY.has(i) && tagsOf(BY.get(i)).includes(t)); return `<button class="pill" data-a="otagset" data-d="${esc(t)}" aria-pressed="${on}">${esc(t)}</button>`; }).join('')}</div>${addTag('newtags', 'nt')}</div>` : ''}${U.picking && n ? `<div class="panel"><b>Move to</b><div class="row" style="max-height:32vh;overflow-y:auto">${folders().filter((f) => !/^OneDrive\//.test(f.path)).map((f) => `<button class="btn sm" data-a="omove" data-d="${esc(f.path)}">${esc(f.name)}</button>`).join('')}</div><form class="row" data-f="newfolder"><label class="sr" for="nf">New folder</label><input id="nf" autocomplete="off" maxlength="60" placeholder="New folder" style="flex:1 1 140px;min-width:0;height:46px;border-radius:12px;border:1px solid var(--line2);background:var(--well);padding:0 14px"><button class="btn sm" type="submit">Create</button></form></div>` : ''}
${n ? `<div class="bar"><b>${count(n, 'photo')}${U.tab === 'gone' || U.tab === 'hid' ? '' : alsoOD(U.sel.map((i) => BY.get(i)))}</b><button class="btn sm" data-a="oclear">Cancel</button>${U.tab === 'hid' ? '<button class="btn pri sm" data-a="oshow">Show again</button>' : U.tab === 'gone' ? '<button class="btn pri sm" data-a="oback">Put back</button>' : `<button class="btn sm" data-a="otagp" aria-expanded="${U.tagging}">Tag</button><button class="btn sm" data-a="osend">Send</button><button class="btn pri sm" data-a="opick" aria-expanded="${U.picking}">Move</button><button class="btn warn sm" data-a="odel">Delete</button>`}</div>` : ''}${note()}</div>${n ? '' : quick()}`;
}

/* ---------- Clean up a day ---------- */
// One page to review: everything that goes first, then everything that stays. Both show every photo, so nothing is deleted unseen.
// One rule everywhere (Jason, Dec 31 2026: "a little confusing"): a red bin goes, a tick stays, and a tap opens the photo to switch it.
const stays = (p, m) => U.route === 'clean' || U.big === 'alike' ? keepOf(m).includes(p.id) : !goes(U.big, p);
const mark = (on) => `<i class="mk ${on ? 'k' : 'c'}">${on ? I.check : I.bin}</i>`;
const guide = (out, single) => out.length ? `A red bin means it will be deleted. Tap a photo to see it big and change that.` : single ? 'Tap a photo to see it big and choose.' : 'They all look worth keeping. Tap a photo to see it big, or to delete it.';
function walls(ms, out, keep) {
  const of = new Map(); ms.forEach((m) => m.forEach((p) => of.set(p.id, m)));
  const wall = (l, on, cap) => `<div class="wall">${l.map((p) => { const m = of.get(p.id), c = cap(p, m); return `<button class="tile" data-a="fopen" data-p="${p.id}" aria-label="${on ? 'Stays' : 'Will be deleted'}. ${esc((c ? c + '. ' : '') + line(p))}"><span class="ph"><img src="/t/${p.id}" alt="" loading="lazy">${mark(on)}</span>${c ? `<span class="cap">${esc(c)}</span>` : ''}</button>`; }).join('')}</div>`;
  return `${out.length ? `<section class="sec clearing"><h2>Delete ${out.length === 1 ? 'this one' : 'these ' + out.length.toLocaleString()}</h2>${wall(out, false, (p, m) => U.rm[p.id] !== undefined ? 'Your choice' : m.length > 1 ? (p.id === best(m).id ? 'Your choice' : lost(p, m)) : '')}</section>` : ''}${keep.length ? `<section class="sec keeping"><h2>Keep ${keep.length === 1 ? 'this one' : 'these ' + keep.length.toLocaleString()}</h2>${wall(keep, true, (p, m) => m.length < 2 || keepOf(m).length > 1 ? '' : p.id === best(m).id ? 'Best of ' + m.length : 'Your choice')}</section>` : ''}`;
}
// The one button that does it, and what it means in words.
const goBar = (out, keep, a, none) => `<div class="dock solid">${note()}<button class="btn wide ${out.length ? 'del' : 'pri'}" data-a="${a}"${U.busy ? ' disabled' : ''}>${out.length ? `${I.bin}Delete ${count(out.length, 'photo')}` : none}</button>${out.length ? `<p>${keep.length ? keep.length.toLocaleString() + (keep.length === 1 ? ' stays. ' : ' stay. ') : ''}You can put deleted photos back for 30 days.${alsoOD(out)}</p>` : ''}</div>`;
// A photo over the whole screen, to decide by: Delete or Keep, with the ones like it in a strip. Pinch or double-tap to zoom, swipe
// to the next. It goes through what's going first and then what stays, in the order of the page. The list is fixed when it opens.
function full() {
  const F = U.full, p = BY.get(F.ids[F.i]), m = p && F.ms.find((x) => x.some((y) => y.id === p.id)); if (!m) { U.full = null; return ''; }
  const on = stays(p, m), many = m.length > 1, kept = many ? keepOf(m) : [], f = faults(p, m), top = p.id === best(m).id, copy = U.route === 'big' && U.big === 'copies' && copies().keep[p.id], s = many ? score(p, m).t : 0;
  const said = copy ? 'Exact copy of one in ' + copy.folder : many ? (top ? `Best of ${m.length}, ${s} points out of 100` : `${lost(p, m)}, ${s} points. The best has ${score(best(m), m).t}.`) : f.length ? f[0][2] : line(p);
  return `<div class="full" role="dialog" aria-modal="true" aria-label="Photo, ${esc(line(p))}"><div class="fbar"><button class="btn sm" data-a="fshut">${I.back}Back</button><span>${(F.i + 1).toLocaleString()} of ${F.ids.length.toLocaleString()}</span></div>
<div class="fmid"><div class="fpic" id="fpic"><img id="fim" src="/p/${p.id}" alt="" draggable="false"></div>${F.i ? `<button class="fgo" data-a="fgo" data-d="-1" aria-label="Photo before">${I.back}</button>` : ''}${F.i < F.ids.length - 1 ? `<button class="fgo r" data-a="fgo" data-d="1" aria-label="Next photo">${I.back}</button>` : ''}</div>
<div class="fbot"><p>${esc(said)}</p>${many ? `<div class="strip" id="strip" role="group" aria-label="The ${m.length} like it">${m.map((x) => `<button data-a="fat" data-id="${x.id}"${x.id === p.id ? ' aria-current="true"' : ''} aria-label="${kept.includes(x.id) ? 'Stays' : 'Will be deleted'}, ${m.indexOf(x) + 1} of ${m.length}"><img src="/t/${x.id}" alt="">${mark(kept.includes(x.id))}</button>`).join('')}</div>` : ''}
<div class="pick"><button class="btn${on ? '' : ' del'}" data-a="fno" aria-pressed="${!on}">${I.bin}${on ? 'Delete' : 'Deleting'}</button><button class="btn${on ? ' pri' : ''}" data-a="fyes" aria-pressed="${on}">${I.check}${on ? 'Keeping' : 'Keep'}</button></div>${on && kept.length > 1 ? `<button class="btn sm" data-a="fonly">Keep only this one of the ${m.length}</button>` : ''}${whyBox(p, m, on)}</div></div>`;
}
function zoomer() {
  const box = $('fpic'), im = $('fim'); if (!box) return; let s = 1, x = 0, y = 0, sharp = false, tap = 0, start = null; const at = new Map();
  const put = () => { const w = box.clientWidth * (s - 1) / 2, h = box.clientHeight * (s - 1) / 2; x = Math.max(-w, Math.min(w, x)); y = Math.max(-h, Math.min(h, y)); im.style.transform = `translate(${x}px,${y}px) scale(${s})`; if (s > 1.3 && !sharp) { sharp = true; const big = new Image(), src = im.src.replace('/p/', '/full/'); big.onload = () => { if (im.isConnected) im.src = src; }; big.src = src; } };
  const two = () => { const [a, b] = [...at.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const begin = () => { start = at.size === 2 ? { ...two(), s, px: x, py: y } : at.size === 1 ? { one: [...at.values()][0], s, px: x, py: y, t: Date.now() } : null; };
  box.onpointerdown = (e) => { try { box.setPointerCapture(e.pointerId); } catch (x) { } at.set(e.pointerId, { x: e.clientX, y: e.clientY }); begin(); };
  box.onpointermove = (e) => {
    if (!at.has(e.pointerId) || !start) return; at.set(e.pointerId, { x: e.clientX, y: e.clientY }); const b = box.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    if (at.size === 2 && start.d) { const n = two(); s = Math.max(1, Math.min(6, start.s * n.d / start.d)); const k = s / start.s; x = n.x - cx - (start.x - cx - start.px) * k; y = n.y - cy - (start.y - cy - start.py) * k; put(); }
    else if (start.one && s > 1) { x = start.px + e.clientX - start.one.x; y = start.py + e.clientY - start.one.y; put(); }
  };
  box.onpointerup = box.onpointercancel = (e) => {
    const o = start && start.one, dx = o ? e.clientX - o.x : 0, dy = o ? e.clientY - o.y : 0; at.delete(e.pointerId);
    if (o && e.type === 'pointerup' && s === 1 && Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) { at.clear(); act('fgo', { d: dx < 0 ? 1 : -1 }); return; }
    if (o && e.type === 'pointerup' && Math.hypot(dx, dy) < 12) { const now = Date.now(); if (now - tap < 350) { const b = box.getBoundingClientRect(); if (s > 1) { s = 1; x = y = 0; } else { s = 2.5; x = (b.left + b.width / 2 - e.clientX) * 1.5; y = (b.top + b.height / 2 - e.clientY) * 1.5; } put(); tap = 0; } else tap = now; }
    begin();
  };
}
function clean() {
  const days = daysWithPhotos(); if (!days.length) return `${head('Clean up')}<p>No camera photos on this phone yet.</p>`;
  if (!days.includes(U.day)) U.day = days.find((d) => !M.clean[d]) || days[0];
  const k = U.day, i = days.indexOf(k), shots = dayShots(k), left = shots.filter((p) => !A[p.id]).length, done = M.clean[k];
  const step = (d, n) => `<button class="back" data-a="cday" data-d="${d || ''}" aria-label="${n}"${d ? '' : ' disabled'}>${I.back}</button>`;
  const title = head('Clean up') + `<div class="days">${step(days[i + 1], 'The day before')}<h2>${esc(dayName(k))}</h2>${step(days[i - 1], 'The day after')}</div>`;
  if (left) { if (U.asked !== k) lookAt(shots, k); return `${title}${bar(shots.length - left, shots.length, 'Looking at')}${grid(shots, { cap: '' })}`; }
  if (done) {
    const next = days.find((d) => !M.clean[d] && dayShots(d).length > 1);
    return `${title}${note()}<p style="font-size:19px">This day is done. ${count(shots.length, 'photo')} kept.</p>${next ? `<button class="btn pri wide" data-a="cday" data-d="${next}">Next: ${esc(dayName(next))}</button>` : ''}<div class="row"><button class="btn sm" data-a="play" data-set="cday">${I.play}Play with music</button><button class="btn sm" data-a="cagain">Check them again</button><button class="btn sm" data-a="onedrive">Send these to OneDrive</button></div>${grid(shots, { cap: '' })}`;
  }
  WANT = {}; const ms = moments(k), wait = Object.keys(WANT).length; if (wait) compare();
  if (wait) return `${title}<p role="status">Comparing shots that look alike…</p>${grid(shots, { cap: '' })}`;
  const keep = ms.flatMap(keepOf), out = shots.filter((p) => !keep.includes(p.id)); U.cshown = { day: k, keep, ms, out: out.map((p) => p.id) };
  return `${title}<p>${guide(out)}</p>${walls(ms, out, shots.filter((p) => keep.includes(p.id)))}
<details class="panel"><summary>How I choose</summary><p>Each shot is scored out of 100 against the others of the same thing: how sharp it is, its light, how good the picture looks, and the people in it. Tap what matters to you.</p><div class="row">${CARES.map((c) => `<button class="pill" data-a="care" data-d="${c[0]}" aria-pressed="${M.care[c[0]]}">${c[1]}</button>`).join('')}</div>${learnedLine()}</details>${quick()}${goBar(out, shots.filter((p) => keep.includes(p.id)), 'cdone', 'Keep them all')}`;
}

/* ---------- Make a video ---------- */
function vidChoices(kind) { if (kind === 'remix') return mixes().map((m) => [m.key, m.title]); return kind === 'person' ? named().filter((n) => ALL.some((p) => who(p).includes(n))).map((n) => [n, n]) : kind === 'year' ? [...new Set(ALL.map(yearOf).filter(Boolean))].sort((a, b) => b - a).map((y) => [String(y), String(y)]) : kind === 'decade' ? [...new Set(ALL.map(decOf).filter(Boolean))].sort().map((d) => [d, d]) : folders().map((f) => [f.path, f.name]); }
function vidPool() { const v = U.vid; if (v.kind === 'remix') { const m = mixes().find((x) => x.key === v.choice); return m ? m.shots.map((p) => BY.get(p.id)).filter((p) => p && !isHid(p)) : []; } return ALL.filter(checked).filter((p) => v.kind === 'person' ? who(p).includes(v.choice) : v.kind === 'year' ? String(yearOf(p)) === v.choice : v.kind === 'decade' ? decOf(p) === v.choice : p.path === v.choice).sort(older); }
// Too many for one film: keep the ones with stories, then an even spread, with the clearer photos first.
function spread(L) {
  if (L.length <= MAX_FILM) return L.map((p) => p.id);
  const told = L.filter((p) => M.story[p.id]).slice(0, MAX_FILM), rest = L.filter((p) => !M.story[p.id]), need = MAX_FILM - told.length, out = [];
  for (let i = 0; i < need; i++) { const a = Math.floor(i * rest.length / need), b = Math.max(a + 1, Math.floor((i + 1) * rest.length / need)); out.push(rest.slice(a, b).reduce((x, y) => facesOf(y).length > facesOf(x).length ? y : x)); }
  return told.concat(out).sort(older).map((p) => p.id);
}
const vidName = () => { const v = U.vid, c = (vidChoices(v.kind).find((x) => x[0] === v.choice) || ['', ''])[1]; return v.kind === 'person' ? c + ' through the years' : v.kind === 'decade' ? 'The ' + c : c; };
function video() {
  const v = U.vid, kinds = [['remix', 'A remix'], ['person', 'A person'], ['year', 'A year'], ['decade', 'A decade'], ['folder', 'A folder']].filter((k) => vidChoices(k[0]).length);
  if (!kinds.length) return `${head('Make a video')}<p>No photos yet.</p>`;
  if (!kinds.some((k) => k[0] === v.kind)) { v.kind = kinds[0][0]; v.choice = ''; }
  const ch = vidChoices(v.kind); if (!ch.some((c) => c[0] === v.choice)) { v.choice = ch[0][0]; v.ids = null; v.off = {}; v.title = ''; }
  if (!v.ids) v.ids = spread(vidPool());
  const ps = v.ids.map((i) => BY.get(i)).filter(Boolean), on = ps.filter((p) => !v.off[p.id]), first = on[0] || ps[0], secs = Math.round((on.length + 1) * 3.4), all = vidPool().length, F = U.film;
  const status = F && F.at !== undefined ? `<p>Making your video. Keep the app open.</p><div class="prog"><i style="width:${F.at}%"></i></div><div class="row"><button class="btn" data-a="stopfilm">Stop</button></div>` : F && F.done ? `<b style="font-size:20px;color:var(--accent2)">Your video is ready</b><div class="row"><button class="btn pri" data-a="watch" data-d="0">${I.play}Watch it</button><button class="btn" data-a="sendfilm" data-d="0">Send it</button><button class="btn" data-a="again">Make another</button></div>` : `${F && F.sorry ? `<p style="color:var(--crit)">${esc(F.sorry)}</p>` : ''}<div class="row"><button class="btn" data-a="play" data-set="vid"${on.length ? '' : ' disabled'}>${I.play}Preview</button><button class="btn pri" data-a="film"${on.length ? '' : ' disabled'}>Make my video</button></div>`;
  return `${head('Make a video')}<div class="cols"><section class="panel" aria-label="Your video">${first ? `<div class="hero" style="min-height:0;aspect-ratio:16/9;padding:16px"><img src="/p/${first.id}" alt=""><div class="veil"></div><div class="txt"><h2 style="font-size:32px">${esc(v.title || vidName())}</h2></div></div>` : ''}<p>${count(on.length, 'photo')}, about ${secs < 60 ? secs + ' seconds' : Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0')}. Years and stories show as captions.</p><label class="field" for="vt">Title<input id="vt" autocomplete="off" maxlength="80" value="${esc(v.title || vidName())}"></label>${songRow()}${status}</section>
<div class="sec" style="gap:20px"><section class="sec"><h2>What’s it about?</h2>${pills(kinds, v.kind, 'vkind')}${pills(ch.slice(0, 40), v.choice, 'vchoice')}</section><section class="sec"><h2>Which photos?</h2><p>${all > ps.length ? `I picked ${ps.length} from ${all.toLocaleString()}, spread over the years. ` : ''}Tap one to leave it out.</p><div class="grid">${ps.map((p) => tile(p, { a: 'vsel', sel: !v.off[p.id], cap: String(yearOf(p) || 'No date') })).join('')}</div></section></div></div>`;
}

/* ---------- One photo ---------- */
function sheet() {
  const p = BY.get(U.open); if (!p) return ''; const L = U.list.map((x) => x.id), i = L.indexOf(p.id), y = yearOf(p), w = who(p);
  return `<div class="over"><div class="sheet" role="dialog" aria-modal="true" aria-label="Photo"><div class="row"><button class="back" id="shut" data-a="shut">${I.back}Close</button><span style="flex:1"></span>${i >= 0 ? `<button class="btn sm" data-a="step" data-d="-1" aria-label="Previous photo"${i > 0 ? '' : ' disabled'}>${I.prev}</button><button class="btn sm" data-a="step" data-d="1" aria-label="Next photo"${i < L.length - 1 ? '' : ' disabled'}>${I.next}</button>` : ''}</div>
<div class="cols"><div class="big view"><img src="/p/${p.id}" alt="${esc(line(p))}"></div><div class="sec" style="gap:18px;min-width:0"><p style="font-size:19px"><b>${esc(p.folder)}</b>${inOD(p) ? ' in OneDrive' : ''}${p.t && !M.year[p.id] ? ', ' + new Date(p.t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : ''}</p>
<label class="field" for="story">The story behind this photo<textarea id="story" placeholder="Who was there? What was happening?">${esc(M.story[p.id] || '')}</textarea></label><div class="row"><button class="btn pri sm" data-a="story">Save the story</button><button class="btn sm" data-a="hear">${I.mic}Say it</button></div>
<div class="field">Who’s in it?<div class="row">${named().map((n) => `<button class="pill" data-a="tag" data-n="${esc(n)}" aria-pressed="${w.includes(n)}">${esc(n)}</button>`).join('')}</div>${addName('tag')}</div>
<div class="field">Tags<div class="row">${tagsOf(p).map((t) => `<button class="pill" data-a="tagx" data-d="${esc(t)}" aria-pressed="true" aria-label="${esc(t)}, tap to remove">${esc(t)} ×</button>`).join('') || (A[p.id] ? 'None yet' : 'Not looked at yet')}</div>${addTag('newtag', 'ng')}</div>
<div class="field">When was it?<div class="row"><div class="step"><button data-a="yr" data-d="-1" aria-label="Earlier year">−</button><output>${y || '?'}</output><button data-a="yr" data-d="1" aria-label="Later year">+</button></div>${M.year[p.id] && p.t ? '<button class="btn sm" data-a="yr0">Use the photo’s own date</button>' : ''}</div></div>
${U.moving && !inOD(p) ? `<div class="field">Move to<div class="row">${folders().filter((f) => f.path !== p.path && !/^OneDrive\//.test(f.path)).slice(0, 24).map((f) => `<button class="btn sm" data-a="mvto" data-d="${esc(f.path)}">${esc(f.name)}</button>`).join('')}</div></div>` : ''}
<div class="row"><button class="btn sm" data-a="play" data-set="from">${I.play}Play from here</button><button class="btn sm" data-a="erase" data-id="${p.id}">Remove something</button>${inOD(p) ? "" : `<button class="btn sm" data-a="mv">Move</button><button class="btn sm" data-a="send1">Send</button>`}<button class="btn sm" data-a="hidephoto">Never show this photo</button><button class="btn warn sm" data-a="del">Delete</button></div>${twoOf([p]) ? "<p>It’s in OneDrive too. Delete removes both.</p>" : ""}${note()}</div></div></div></div>`;
}

/* ---------- Taking people out of the background ---------- */
let E = null;
function eraser() { return `<div class="over"><div class="sheet" role="dialog" aria-modal="true" aria-label="Remove something"><div class="row"><button class="back" data-a="eshut">${I.back}Close</button><b style="flex:1">Remove something</b></div><p id="ehint">Paint over what should go. Your original photo isn’t changed.</p><div class="paint"><canvas id="ec"></canvas><canvas id="em"></canvas><div id="ebusy"></div></div><div class="row"><button class="btn pri" data-a="ego">Remove it</button><button class="btn" data-a="ereset">Start over</button><button class="btn" data-a="esave">Save a copy</button></div><p style="color:var(--fg2);font-size:15px">Works best on sand, sky, grass and plain walls. Busy backgrounds can look smudged.</p></div></div>`; }
async function openEraser(id) {
  const p = BY.get(+id); U.erase = p.id; E = { p, done: false }; draw(true);
  let im; try { im = await pic('/full/' + p.id); } catch (e) { toast('That photo won’t open.'); ACT.eshut(); draw(true); return; }
  if (!E || E.p !== p) return;
  const s = Math.min(1, 1100 / Math.max(im.width, im.height)), c = $('ec'), m = $('em');
  E.im = im; E.full = document.createElement('canvas'); E.full.width = im.width; E.full.height = im.height; E.full.getContext('2d').drawImage(im, 0, 0);
  c.width = m.width = Math.round(im.width * s); c.height = m.height = Math.round(im.height * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  suggest(); let on = false, last = null;
  const at = (e) => { const r = m.getBoundingClientRect(); return [(e.clientX - r.left) * m.width / r.width, (e.clientY - r.top) * m.height / r.height]; };
  const dab = (e) => { const g = m.getContext('2d'), q = at(e); g.strokeStyle = g.fillStyle = 'rgb(242,137,140)'; g.lineWidth = m.width / 22; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(...(last || q)); g.lineTo(q[0] + 0.1, q[1]); g.stroke(); last = q; };
  m.style.opacity = 0.6; m.onpointerdown = (e) => { if (E.busy) return; on = true; last = null; m.setPointerCapture(e.pointerId); dab(e); }; m.onpointermove = (e) => { if (on) dab(e); }; m.onpointerup = m.onpointercancel = () => { on = false; };
}
// People behind: a body-shaped guess below each small face, kept off the people in front.
function suggest() {
  const m = $('em'), g = m.getContext('2d'), { main, back } = split(E.p), W = m.width, H = m.height; g.clearRect(0, 0, W, H); if (!back.length) return;
  g.fillStyle = 'rgb(242,137,140)';
  back.forEach((f) => { const x = (f[0] + f[2] / 2) * W, y = f[1] * H, w = f[2] * W, h = f[3] * H; g.beginPath(); g.ellipse(x, y + h * 0.4, w * 0.95, h * 0.95, 0, 0, 7); g.fill(); g.beginPath(); g.roundRect(x - w * 1.5, y + h * 0.9, w * 3, h * 6.4, w * 0.9); g.fill(); });
  g.globalCompositeOperation = 'destination-out';
  main.forEach((f) => { const x = (f[0] + f[2] / 2) * W, y = f[1] * H, w = f[2] * W, h = f[3] * H; g.beginPath(); g.ellipse(x, y + h * 0.4, w * 0.85, h * 0.95, 0, 0, 7); g.fill(); g.beginPath(); g.roundRect(x - w * 1.35, y + h * 1.1, w * 2.7, H, w * 0.6); g.fill(); });
  g.globalCompositeOperation = 'source-over'; $('ehint').textContent = 'I marked who’s behind. Paint more if needed, then tap Remove it. Your original photo isn’t changed.';
}
function removeIt() {
  const m = $('em'), W = m.width, H = m.height, d = m.getContext('2d').getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 <= x0) { toast('Paint over something first.'); return; }
  E.busy = true; $('ebusy').innerHTML = '<div class="busy">Working on it…</div>';
  const px = Math.max(60, (x1 - x0) * 0.9), py = Math.max(60, (y1 - y0) * 0.6), X = Math.max(0, x0 - px | 0), Y = Math.max(0, y0 - py | 0), w = Math.min(W, x1 + px | 0) - X, h = Math.min(H, y1 + py | 0) - Y, F = E.full, k = F.width / W;
  const s = Math.min(1, 560 / Math.max(w, h)), sw = Math.max(16, w * s | 0), sh = Math.max(16, h * s | 0), src = document.createElement('canvas'), msk = document.createElement('canvas'); src.width = msk.width = sw; src.height = msk.height = sh;
  src.getContext('2d').drawImage(F, X * k, Y * k, w * k, h * k, 0, 0, sw, sh); msk.getContext('2d').drawImage(m, X, Y, w, h, 0, 0, sw, sh);
  const a = src.getContext('2d').getImageData(0, 0, sw, sh), b = msk.getContext('2d').getImageData(0, 0, sw, sh).data, hole = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (b[(y * sw + x) * 4 + 3] > 30) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const q = (y + j) * sw + x + i; if (y + j >= 0 && y + j < sh && x + i >= 0 && x + i < sw) hole[q] = 1; }
  const wk = new Worker('erase.js'), me = E;
  wk.onerror = () => { wk.terminate(); if (E === me) { E.busy = false; $('ebusy').innerHTML = ''; toast('That didn’t work. Try a smaller patch.'); } };
  wk.onmessage = (e) => {
    wk.terminate(); if (E !== me) return;
    const out = document.createElement('canvas'); out.width = sw; out.height = sh; const g = out.getContext('2d'), im = new ImageData(e.data.out, sw, sh);
    for (let i = 0; i < sw * sh; i++) im.data[i * 4 + 3] = hole[i] ? 255 : 0;
    g.putImageData(im, 0, 0);
    const f = F.getContext('2d'); f.save(); f.imageSmoothingQuality = 'high'; f.drawImage(out, X * k, Y * k, w * k, h * k); f.restore();
    const c = $('ec'); c.getContext('2d').drawImage(F, 0, 0, W, H); m.getContext('2d').clearRect(0, 0, W, H); E.busy = false; E.done = true; $('ebusy').innerHTML = ''; $('ehint').textContent = 'Happy with it? Save a copy, or paint again to tidy up.';
  };
  wk.postMessage({ w: sw, h: sh, rgba: a.data, mask: hole });
}
async function saveCopy() {
  if (!E || !E.done) { toast('Remove something first.'); return; } const p = E.p; $('ebusy').innerHTML = '<div class="busy">Saving…</div>';
  const b64 = E.full.toDataURL('image/jpeg', 0.93).split(',')[1], r = await ask((t) => Phone.saveCopy(b64, p.name, p.path, String(p.t || 0), t));
  if (!r.ok) { $('ebusy').innerHTML = ''; toast('Couldn’t save the copy.'); return; }
  if (M.year[p.id]) M.year[r.id] = M.year[p.id]; const w = who(p); if (w.length) M.who[r.id] = w; if (M.story[p.id]) M.story[r.id] = M.story[p.id];
  const ms = U.day && p.t ? moments(U.day).find((m) => m.some((x) => x.id === p.id)) : null; if (ms) U.keep[ms[0].id] = [...new Set(keepOf(ms).concat(r.id))];
  A[r.id] = { ...(A[p.id] || { f: [], h: '', s: 99 }), f: split(p).main, d: undefined }; M.big[p.id] = M.big[r.id] = 1; M.tag[r.id] = tagsOf(p); save(); load(); U.erase = null; E = null; draw(true); toast('Saved as a new photo. Your original is still there.');
}

/* ---------- Slideshow ---------- */
let timer = null;
function player() {
  if (U.full) return full();
  const s = U.play; if (!s) return ''; const p = BY.get(s.ids[s.i]); if (!p) return '';
  return `<div class="player" role="dialog" aria-modal="true" aria-label="Slideshow"><img src="/s/${p.id}" alt="" style="object-fit:cover;opacity:.45;animation:none"><img src="/p/${p.id}" alt="${esc(line(p))}" style="object-fit:contain"><div class="veil" style="background:linear-gradient(180deg,rgba(5,9,18,.5),rgba(5,9,18,0) 20%,rgba(5,9,18,0) 62%,rgba(5,9,18,.92))"></div><div class="row"><button class="back" id="pshut" data-a="pshut">${I.back}Close</button></div>
<div><h2>${yearOf(p) || esc(p.folder)}</h2><p style="font-size:19px">${esc(p.folder)}${who(p).length ? ' · ' + esc(and(who(p))) : ''}</p>${M.story[p.id] ? `<blockquote>${esc(M.story[p.id])}</blockquote>` : ''}<div class="ctl"><button class="rnd" data-a="pstep" data-d="-1" aria-label="Previous photo">${I.prev}</button><button class="rnd big" data-a="ptog" aria-label="${s.on ? 'Pause' : 'Play'}">${s.on ? I.pause : I.play}</button><button class="rnd" data-a="pstep" data-d="1" aria-label="Next photo">${I.next}</button><span>${s.i + 1} of ${s.ids.length}</span><button class="music" data-a="song">${M.song ? esc(M.song.name) : 'Pick a song'}</button></div></div></div>`;
}
function tick() { clearInterval(timer); const s = U.play; Phone.awake(!!(s && s.on)); if (s && s.on && s.ids.length > 1) timer = setInterval(() => { s.i = (s.i + 1) % s.ids.length; pic('/p/' + s.ids[(s.i + 1) % s.ids.length]).catch(() => {}); if (U.play === s) $('player').innerHTML = player(); }, 5000); }
function startPlay(set) {
  let L = U.list, i = 0;
  if (set === 'day') L = onThisDay(); else if (set === 'old') L = U.list.slice().sort(older); else if (set === 'cday') L = dayShots(U.day); else if (set === 'vid') L = U.vid.ids.filter((x) => !U.vid.off[x]).map((x) => BY.get(x)); else if (set === 'from') { if (!L.some((p) => p.id === U.open)) L = [BY.get(U.open)]; i = L.findIndex((p) => p.id === U.open); }
  const ids = L.filter(Boolean).filter((p) => !isHid(p) && checked(p)).map((p) => p.id); if (!ids.length) { toast('Still checking these for people you’ve hidden. Try again in a minute.'); return; }
  if (set === 'from') i = ids.indexOf(U.open);
  U.play = { ids, i: Math.max(0, i), on: true }; if (M.song) Phone.play(M.song.uri);
}

/* ---------- Report a problem ---------- */
// The same as in C&J Media: pick what's wrong, say more if you like, send. Once Jason's one-time link has been opened on this phone
// (Desk.java) the words go straight to C&J Media's list, a fix starts, and the answer shows here. Until then, or with no
// connection, it goes as a message he sends himself. A picture of the screen only ever goes that second way.
const WRONG = [['similar', 'Missed similar photos'], ['pick', 'Picked the wrong one'], ['people', 'People or faces'], ['onedrive', 'OneDrive'], ['slow', 'Slow or stuck'], ['look', 'Something looks wrong'], ['idea', 'An idea'], ['other', 'Something else']], ERRS = [];
addEventListener('error', (e) => { ERRS.push(String(e.message).slice(0, 120)); }); addEventListener('unhandledrejection', (e) => { ERRS.push(String(e.reason && e.reason.message || e.reason).slice(0, 120)); });
const R = () => U.rep || (U.rep = { kind: '', text: '', pic: true, from: '' });
const desk = () => { try { return JSON.parse(Phone.desk()); } catch (e) { return { on: false, offer: '' }; } };
const SAYS = { asking: 'A question for you', queued: 'We’ll look at this tonight', working: 'Being worked on now', fixed: 'Fixed', held: 'Jason is looking at it' };
async function deskNews() {
  if (!desk().on) { U.said = null; return; } const r = await ask((t) => Phone.deskAsk('', '', t)); if (!r.ok) return;
  const now = JSON.stringify(r.r.items); if (now === U.saidWas) return; U.saidWas = now; U.said = r.r.items; refresh();
}
const answerBox = (x) => `<form class="row" data-f="deskanswer" data-id="${esc(x.id)}"><label class="sr" for="da${esc(x.id)}">Your answer</label><input id="da${esc(x.id)}" autocomplete="off" maxlength="900" placeholder="Your answer" style="flex:1 1 140px;min-width:0;height:46px;border-radius:12px;border:1px solid var(--line2);background:var(--well);padding:0 14px"><button class="btn pri sm" type="submit">Send</button></form>`;
// On Home only when there's something for him: a question, or an answer he hasn't seen.
function deskCard() {
  const x = (U.said || []).find((r) => ['asking', 'fixed', 'held'].includes(r.status) && M.saw[r.id] !== r.status); if (!x) return '';
  return `<section class="panel"><p><b>${SAYS[x.status]}.</b> ${esc(x.title || x.text)}</p><p>${esc(x.question || x.reply)}</p>${x.status === 'asking' ? answerBox(x) : ''}<div class="row"><button class="btn sm" data-a="desksaw" data-id="${esc(x.id)}" data-d="${esc(x.status)}">OK</button></div></section>`;
}
function report() {
  const r = R(), k = desk(), on = k.on;
  const offer = k.offer ? `<section class="panel"><p><b>Send your reports straight to Jason’s fixer?</b> Your words, the app’s version and how many photos you have go to ${esc(k.offer)}. Never your photos, names or stories.</p><p>Say yes only if Jason just sent you this link.</p><div class="row"><button class="btn pri" data-a="deskyes"${U.pairing ? ' disabled' : ''}>${U.pairing ? 'Connecting…' : 'Yes, connect'}</button><button class="btn" data-a="deskno">No</button></div></section>` : '';
  const list = on && U.said && U.said.length ? `<section class="sec"><h2>Your reports</h2>${U.said.map((x) => `<div class="panel"><p><b>${esc(x.title || x.text || x.kind)}</b></p><p style="color:var(--accent2)">${SAYS[x.status] || 'Got it'}</p>${x.reply ? `<p>${esc(x.reply)}</p>` : ''}${x.question ? `<p>${esc(x.question)}</p>${answerBox(x)}` : ''}${x.status === 'fixed' ? `<div class="row"><button class="btn sm" data-a="deskagain" data-id="${esc(x.id)}">Still happening</button></div>` : ''}</div>`).join('')}</section>` : '';
  return `${head('Report a problem', ['rback', '', 'Back'])}${offer}<section class="sec"><h2>What’s wrong?</h2>${pills(WRONG, r.kind, 'rkind').replace('class="pills"', 'class="row"')}</section><label class="field" for="rtext">Say more if you like<textarea id="rtext" rows="4" maxlength="1400" placeholder="What did you expect to see?">${esc(r.text)}</textarea></label>
${U.snap ? `<section class="sec"><div class="row"><button class="pill" data-a="rpic" aria-pressed="${r.pic}">${on ? 'Also send Jason this picture' : 'Send this picture of the screen'}</button></div>${r.pic ? `<img src="/report/${U.snap}" alt="The screen you were on" style="max-height:38vh;border-radius:14px;border:1px solid var(--line2);align-self:flex-start">` : ''}</section>` : ''}
<div class="row"><button class="btn pri" data-a="rsend"${U.sending ? ' disabled' : ''}>${U.sending ? 'Sending…' : on ? 'Send it' : 'Send it to Jason'}</button></div><p style="color:var(--fg2);font-size:15px">${on ? 'A fix starts by itself, and the answer shows here. It adds the app’s version and how many photos you have. No photos, names or stories. When you change what I pick in a clean-up, the scores and your reason go there too.' : 'Your phone asks how to send it. Pick WhatsApp, then Jason. It adds the app’s version and how many photos you have. No names or stories.'}</p>${list}`;
}
// Shots that perhaps belonged together: when, seconds apart, how far the two fingerprints differ, how many spots they share.
function pairsOf(k, most) { const s = dayShots(k); return s.slice(1).map((p, i) => { const q = s[i], g = Math.round((p.t - q.t) / 1000); return g > 300 ? '' : `${new Date(p.t).toTimeString().slice(0, 5)} ${g}s ${A[p.id] && A[q.id] ? ham(A[p.id].h, A[q.id].h) : '?'}/${SAME[pairOf(p, q)] ?? '-'}`; }).filter(Boolean).slice(0, most).join(', '); }
function reportCtx() {
  const r = R(), c = cloud(), o = { page: r.from + (r.from === 'big' ? ' ' + U.big : ''), phone: Phone.phone(), photos: String(RAW.length), looked_at: String(combed()), onedrive: c.on ? String(c.n) : 'no' }; try { o.version = JSON.parse(Phone.update()).version; } catch (e) { }
  if (['similar', 'pick'].includes(r.kind) && U.day) o.pairs = pairsOf(U.day, 24); if (ERRS.length) o.errors = [...new Set(ERRS)].slice(-3).join(' | '); return o;
}
function reportWords() {
  const r = R(), c = cloud(); let v = ''; try { v = JSON.parse(Phone.update()).version; } catch (e) { }
  const out = ['Dad’s Photos: ' + (WRONG.find((x) => x[0] === r.kind) || ['', 'Something else'])[1]]; if (r.text.trim()) out.push(r.text.trim());
  out.push('', `Version ${v} on ${Phone.phone()}. Screen: ${r.from}${r.from === 'big' ? ' ' + U.big : ''}. ${RAW.length} photos, ${combed()} looked at${c.on ? ', ' + c.n + ' in OneDrive' : ''}.`);
  if (['similar', 'pick'].includes(r.kind) && U.day) { const l = pairsOf(U.day, 40); if (l) out.push('Pairs: ' + l); }
  if (ERRS.length) out.push('Errors: ' + [...new Set(ERRS)].slice(-3).join(' | ')); return out.join('\n');
}

/* ---------- Drawing ---------- */
const VIEWS = { report, big, home, timeline, people, organize, clean, video };
function draw(keep) {
  const m = $('main'), at = m.scrollTop, side = [...m.querySelectorAll('.pills')].map((x) => x.scrollLeft); m.innerHTML = VIEWS[U.route]();
  if (U.erase) { if (!$('ec')) $('sheet').innerHTML = eraser(); } else $('sheet').innerHTML = sheet();
  $('player').innerHTML = player(); if (U.full) { zoomer(); const c = document.querySelector('.strip [aria-current]'); if (c) c.parentNode.scrollLeft = c.offsetLeft - c.parentNode.clientWidth / 2 + 34; const w = document.querySelector('.fbot .pill[aria-pressed=true]'); if (w) w.parentNode.scrollLeft = w.offsetLeft - w.parentNode.offsetLeft - 40; }
  document.querySelectorAll('.nav [data-r]').forEach((b) => b.setAttribute('aria-current', b.dataset.r === U.route ? 'page' : 'false'));
  if (keep) { m.scrollTop = at; m.querySelectorAll('.pills').forEach((x, i) => { x.scrollLeft = side[i] || 0; }); } else { m.scrollTop = 0; m.querySelectorAll('.pills').forEach((x) => { const c = x.querySelector('[aria-pressed=true]'); if (c) x.scrollLeft = Math.max(0, c.offsetLeft - x.offsetLeft - 60); }); }
}
// Redraws the page behind, unless someone is typing or looking at a photo.
function refresh(force) { const a = document.activeElement; if (!M || !$('main').dataset.on || U.play || U.full || U.erase || U.open || Remix.on || (a && /INPUT|TEXTAREA/.test(a.tagName) && !force)) return; draw(true); }
function go(r) { Object.assign(U, { route: r, note: null, undo: null, sel: [], picking: false, open: null, moment: null, look: null, full: null, more: PAGE, person: '' }); U.tagging = false; U.tab = 'all'; if (r === 'people') { match(); embed(); } Phone.awake(r === 'big' && combed() < RAW.length); if (r === 'video' && U.film && (U.film.done || U.film.sorry)) U.film = null; }
function undoable(msg, back) { U.note = msg; U.undo = back; }
async function clear(ids, msg) {
  if (U.busy) return false; U.busy = true; const ok = await trash(ids, true); U.busy = false;
  if (!ok) { toast('Nothing was deleted.'); return false; }
  undoable(msg || 'Deleted ' + count(ids.length, 'photo') + '. You can put them back for 30 days.', async () => { const b = await trash(ids, false); if (b) { U.note = 'Put back ' + count(ids.length, 'photo') + '.'; U.undo = null; } return b; });
  return true;
}
async function moveTo(ids, path) {
  if (ids.some((i) => i < 0)) { toast('OneDrive photos stay in their own folders for now. Pick only ones on this phone to move.'); return false; }
  const was = {}; ids.forEach((i) => { const p = BY.get(i); (was[p.path] = was[p.path] || []).push(i); });
  const r = await ask((t) => Phone.move(JSON.stringify(ids), path, t)), n = r.moved ? r.moved.length : 0; load();
  if (!n) { toast('Those couldn’t be moved.'); return false; }
  undoable('Moved ' + count(n, 'photo') + (n < ids.length ? '. ' + (ids.length - n) + ' couldn’t be moved.' : '.'), async () => { for (const p in was) await ask((t) => Phone.move(JSON.stringify(was[p]), p, t)); load(); U.note = 'Moved back.'; U.undo = null; });
  return true;
}
const addPerson = (n) => { n = n.trim().replace(/\s+/g, ' '); if (!n) return ''; const e = M.names.find((x) => x.toLowerCase() === n.toLowerCase()); if (e) return e; if (n[0] === '~') return ''; M.names.push(n); return n; };
function hidePerson(n, keys) {
  const was = keys.map((k) => M.face[k]); keys.forEach((k) => { M.face[k] = n; }); M.hide[n] = 1; U.vid.ids = null; U.list = []; save(); match();
  if (!U.scan) afterLook();
  undoable('They won’t show in the app again. Nothing was deleted.', () => { delete M.hide[n]; keys.forEach((k, i) => { if (was[i]) M.face[k] = was[i]; else delete M.face[k]; }); save(); match(); U.note = 'Undone.'; U.undo = null; });
}
function nameFace(n) { const g = QUEUE[0]; if (!g || !n) return; const keys = g.f.map((x) => x[0]); keys.forEach((k) => { M.face[k] = n; }); save(); match(); undoable(count(keys.length, 'photo') + ' of ' + n + ' found so far.', () => { keys.forEach((k) => { delete M.face[k]; }); save(); match(); U.note = 'Undone.'; U.undo = null; }); }
const typedStory = () => { const t = $('story'); if (t && U.open !== null) { const v = t.value.trim(); if (v !== (M.story[U.open] || '')) { if (v) M.story[U.open] = v; else delete M.story[U.open]; save(); return true; } } return false; };

const here = () => { const F = U.full, id = F.ids[F.i]; return [id, F.ms.find((x) => x.some((y) => y.id === id))]; };
const each = (id, go) => { if (U.route !== 'big' || U.big === 'alike') return false; U.bsel[id] = go; const F = U.full; if (F.i < F.ids.length - 1) F.i++; else U.full = null; return true; };
const ACT = {
  fopen: (d) => { const day = U.route === 'clean', o = day ? U.cshown : U.shown, ms = day ? o.ms : U.big === 'alike' ? o.page : o.page.map((p) => [p]), id = +d.p; const ids = day ? o.out.concat(o.keep) : o.out.map((p) => p.id).concat(o.all.filter((p) => !o.out.includes(p)).map((p) => p.id)); if (!ids.includes(id)) return false; U.full = { ids, ms, i: ids.indexOf(id) }; U.note = null; },
  fgo: (d) => { const F = U.full, i = F.i + +d.d; if (i < 0 || i >= F.ids.length) return false; F.i = i; }, fshut: () => { U.full = null; }, fat: (d) => { const i = U.full.ids.indexOf(+d.id); if (i < 0) return false; U.full.i = i; },
  // Blurry ones and screenshots are a run-through: a tap decides and goes on to the next. Look-alikes stay put, to choose between.
  fno: () => { const [id, m] = here(), k = m[0].id, had = U.keep[k]; if (each(id, true)) return; if (!keepOf(m).includes(id)) return false; U.rm[id] = ''; delete U.yes[id]; delete U.say[id]; if (had) U.keep[k] = keepOf(m); },
  fyes: () => { const [id, m] = here(), k = keepOf(m); if (each(id, false)) return; delete U.rm[id]; if (!k.includes(id)) { delete U.say[id]; U.yes[id] = ''; } U.keep[m[0].id] = [...new Set(k.concat(id))]; },
  fonly: () => { const [id, m] = here(); delete U.rm[id]; m.forEach((p) => { if (p.id !== id) delete U.yes[p.id]; }); U.keep[m[0].id] = [id]; },
  ver: () => { U.vers = (U.vers || 0) + 1; if (U.vers < 5 || M.odtry) return false; M.odtry = true; M.noOD = false; save(); toast('OneDrive is ready to try. It’s at the top of Home.'); },
  report: () => { const r = R(); r.from = U.open !== null ? 'photo' : U.route; r.pic = !desk().on; if (U.route !== 'report') r.day = [U.route, U.day, U.moment, U.big, U.tab]; Phone.snap(); deskNews(); return false; },
  rkind: (d) => { R().text = $('rtext').value; R().kind = d.d; }, rpic: () => { R().text = $('rtext').value; R().pic = !R().pic; },
  rback: () => { R().text = $('rtext').value; const d = R().day || ['home']; go(d[0]); U.day = d[1]; U.moment = d[2] ?? null; U.big = d[3] || 'alike'; U.tab = d[4] || 'all'; },
  deskyes: () => { U.pairing = true; Phone.deskYes(); }, deskno: () => { Phone.deskNo(); }, desksaw: (d) => { M.saw[d.id] = d.d; save(); },
  deskagain: async (d) => { const x = (U.said || []).find((y) => y.id === d.id); if (!x) return; const r = await ask((t) => Phone.deskAsk('add', JSON.stringify({ kind: 'Still happening', text: 'Still happening: ' + (x.title || x.text || x.kind), ref: x.id, ctx: reportCtx() }), t)); toast(r.ok ? 'Got it. We’ll look again.' : r.sorry || 'No connection. Try again in a moment.'); if (r.ok) deskNews(); },
  rsend: async () => { const r = R(); r.text = $('rtext').value; if (!r.kind) { toast('Pick what’s wrong first.'); return false; } if (r.kind === 'other' && !r.text.trim()) { toast('Say what happened in a few words.'); return false; }
    if (desk().on) {
      if (U.sending) return false; U.sending = true; draw(true); const l = WRONG.find((x) => x[0] === r.kind)[1], g = await ask((t) => Phone.deskAsk('add', JSON.stringify({ kind: l, text: r.text.trim() || l, ctx: reportCtx() }), t)); U.sending = false;
      if (g.ok) { if (U.snap && r.pic) Phone.report(reportWords(), true); U.rep = { kind: '', text: '', pic: false, from: '', day: r.day }; toast('Got it. You’ll see what happens here.'); deskNews(); return; }
      if (g.code && g.code !== 404) { toast(g.sorry); return; }          // it answered, and said why not. Otherwise send it as a message instead.
      toast(g.code ? 'This phone isn’t connected any more. Send it to Jason instead.' : 'Couldn’t reach it. You can send it to Jason instead.');
    }
    Phone.report(reportWords(), !!U.snap && r.pic); const d = r.day; U.rep = { kind: '', text: '', pic: true, from: '', day: d }; },
  odin: () => { Phone.cloudIn(); return false; }, odno: () => { M.noOD = true; save(); }, odboth: () => { M.both = !M.both; save(); }, odsync: () => { U.away = false; U.od = { syncing: true }; Phone.cloudSync(); },
  odout: () => { Phone.look('[]'); Phone.cloudOut(); U.od = null; U.odn = 0; U.scan = null; M.noOD = true; save(); load(); match(); toast('Disconnected. Nothing in your OneDrive was changed.'); },
  letupdate: () => { Phone.letUpdate(); return false; }, updatenow: () => { Phone.updateNow(); return false; }, newscreens: () => { if (typedStory()) toast('Saved.'); Phone.newScreens(); return false; }, updateget: () => { U.asked4 = true; Phone.getUpdate(false); return false; }, updateany: () => { Phone.getUpdate(true); return false; },
  allow: () => { Phone.askAccess(); return false; }, settings: () => { Phone.appSettings(); return false; },
  go: (d) => go(d.r), more: () => { U.more += PAGE; }, clear: () => { U.q = ''; U.more = PAGE; }, folder: (d) => { const p = BY.get(+d.id); U.q = p.folder; U.more = PAGE; },
  undo: async () => { const f = U.undo; if (f) await f(); },
  quick: () => { Phone.askQuick(); return false; }, media: () => { Phone.media(); return false; }, tv: () => { Phone.tv(); return false; },
  open: (d) => { const id = +d.id; if (!BY.has(id)) return; if (!U.list.some((p) => p.id === id)) U.list = ALL; U.open = id; U.moving = false; U.note = null; U.undo = null; },
  shut: () => { if (typedStory()) toast('Story saved.'); U.open = null; U.note = null; U.undo = null; },
  step: (d) => { typedStory(); const i = U.list.findIndex((p) => p.id === U.open), p = U.list[i + +d.d]; if (p) { U.open = p.id; U.note = null; U.moving = false; } },
  story: () => { typedStory(); undoable('Story saved. It shows when this photo plays and in videos.', null); }, hear: () => { Phone.hear(); return false; },
  yr: (d) => { typedStory(); const p = BY.get(U.open), y = yearOf(p); M.year[p.id] = Math.min(new Date().getFullYear(), Math.max(1850, y ? y + +d.d : U.year)); U.year = M.year[p.id]; save(); }, yr0: () => { typedStory(); delete M.year[U.open]; save(); },
  tag: (d) => { typedStory(); const p = BY.get(U.open), n = d.n; if (who(p).includes(n)) { M.who[p.id] = (M.who[p.id] || []).filter((x) => x !== n); M.not[p.id] = [...new Set((M.not[p.id] || []).concat(n))]; } else { M.who[p.id] = (M.who[p.id] || []).concat(n); M.not[p.id] = (M.not[p.id] || []).filter((x) => x !== n); } save(); rebuild(); },
  mv: () => { typedStory(); U.moving = !U.moving; }, mvto: async (d) => { U.moving = false; await moveTo([U.open], d.d); }, send1: () => { Phone.share(JSON.stringify([U.open]), false); return false; },
  del: async () => { typedStory(); const id = U.open; if (await clear([id])) { U.list = U.list.filter((p) => p.id !== id); U.open = null; } },
  dec: (d) => { if (U.route !== 'timeline') go('timeline'); U.decade = d.d; U.pick = []; U.more = PAGE; U.note = null; }, tsel: (d) => { const i = +d.id; U.pick = U.pick.includes(i) ? U.pick.filter((x) => x !== i) : U.pick.concat(i); },
  tyr: (d) => { U.year = Math.min(new Date().getFullYear(), Math.max(1850, U.year + +d.d)); }, tset: () => { const ids = U.pick, y = U.year; ids.forEach((i) => { M.year[i] = y; }); save(); U.pick = []; undoable('Put ' + count(ids.length, 'photo') + ' in ' + y + '.', () => { ids.forEach((i) => { delete M.year[i]; }); save(); U.note = 'Undone.'; U.undo = null; }); },
  person: (d) => { U.person = d.n || ''; U.more = PAGE; U.note = null; }, vidfor: () => { const n = U.person; go('video'); U.vid = { kind: 'person', choice: n, off: {}, title: '', ids: null }; },
  hideface: () => { const g = QUEUE[0]; if (!g) return; let i = 1; while (M.hide['~' + i]) i++; hidePerson('~' + i, g.f.map((x) => x[0])); }, hideperson: () => { const n = U.person; U.person = ''; hidePerson(n, []); }, hidtab: () => { go('organize'); U.tab = 'hid'; },
  unhide: (d) => { const n = d.n; delete M.hide[n]; if (n[0] === '~') { for (const k in M.face) if (M.face[k] === n) delete M.face[k]; } save(); match(); undoable('They can show up again.', null); },
  oshow: () => { const ids = U.sel; ids.forEach((i) => { const p = BY.get(i); delete M.hid[i]; if (p && isHid(p)) M.ok[i] = 1; }); save(); rebuild(); U.sel = []; undoable(count(ids.length, 'photo') + ' will show again.', null); },
  hidephoto: () => { typedStory(); const id = U.open, was = M.ok[id]; M.hid[id] = 1; delete M.ok[id]; save(); rebuild(); U.list = U.list.filter((p) => p.id !== id); U.open = null; undoable('That photo won’t show again. It’s still on your phone.', () => { delete M.hid[id]; if (was) M.ok[id] = 1; save(); rebuild(); U.note = 'It’s back.'; U.undo = null; }); },
  mix: (d) => { playMix(+d.d); return false; }, surprise: () => { const m = mixes(), i = Math.floor(Math.random() * m.length); Remix.again(m[i]); playMix(i); return false; },
  scanall: () => { U.stop = false; const n = lookAt(RAW); if (n) U.scan = { done: 0, total: n }; else embed(); }, stopscan: () => { U.stop = true; Phone.look('[]'); U.scan = null; afterLook(); },
  tagq: (d) => { U.q = d.d; U.more = PAGE; }, otagf: (d) => { U.otag = d.d; U.sel = []; U.more = PAGE; }, otagp: () => { U.tagging = !U.tagging; U.picking = false; }, otagset: (d) => { const ids = U.sel.slice(), on = !ids.every((i) => tagsOf(BY.get(i)).includes(d.d)); setTag(ids, d.d, on); }, tagx: (d) => { typedStory(); setTag([U.open], d.d, false); },
  btab: (d) => { U.big = d.d; U.note = null; U.undo = null; }, bpage: (d) => { (U.shown || bigPage()).page.forEach((p) => { U.bsel[p.id] = d.d === '1'; }); },
  why: (d) => { const i = +d.id, o = d.on ? U.yes : U.rm; o[i] = o[i] === d.d ? '' : d.d; }, forget: () => { M.notes = []; save(); toast('Forgotten. I’m back to how I started.'); },
  bdone: async () => { const { all, out } = U.shown || bigPage(), ids = out.map((p) => p.id), size = out.reduce((t, p) => t + p.size, 0), kept = all.filter((p) => !ids.includes(p.id)).map((p) => p.id); if (ids.length && !(await clear(ids, 'Deleted ' + count(ids.length, 'photo') + '. You can put them back for 30 days.'))) return; const at = U.big === 'alike' && U.shown && U.shown.k === 'alike' ? noteChoices(U.shown.page, kept) : 0; kept.forEach((i) => { M.big[i] = 1; }); M.cleared += ids.length; M.freed += size; save(); const back = U.undo; if (ids.length) U.undo = async () => { if (await back()) { forget(at); kept.forEach((i) => { delete M.big[i]; }); M.cleared -= ids.length; M.freed -= size; save(); } }; },
  name: (d) => nameFace(d.n), skip: () => { const g = QUEUE[0]; if (g) { M.skip[g.f[0][0]] = 1; save(); match(); } }, nobody: () => { const g = QUEUE[0]; if (g) { g.f.forEach((x) => { M.face[x[0]] = '-'; }); save(); match(); } },
  otab: (d) => { U.tab = d.d; U.sel = []; U.picking = false; U.more = PAGE; U.note = null; U.undo = null; }, osel: (d) => { const i = +d.id; U.sel = U.sel.includes(i) ? U.sel.filter((x) => x !== i) : U.sel.concat(i); U.note = null; }, selall: () => { U.sel = copies().extra.map((p) => p.id); }, oclear: () => { U.sel = []; U.picking = false; }, opick: () => { U.picking = !U.picking; U.tagging = false; }, osend: () => { if (U.sel.some((i) => i < 0)) { toast('Send works for photos on this phone. For the others, use the OneDrive app.'); return false; } Phone.share(JSON.stringify(U.sel), false); return false; },
  omove: async (d) => { if (await moveTo(U.sel, d.d)) { U.sel = []; U.picking = false; } }, odel: async () => { if (await clear(U.sel)) { U.sel = []; U.picking = false; } }, oback: async () => { const n = U.sel.length; if (await trash(U.sel, false)) { undoable('Put back ' + count(n, 'photo') + '.', null); U.sel = []; } else toast('Those couldn’t be put back.'); },
  clean: (d) => { go('clean'); U.day = d.d; }, cday: (d) => { U.day = d.d; U.moment = null; U.note = null; U.undo = null; U.more = PAGE; }, 

  care: (d) => { M.care[d.d] = !M.care[d.d]; save(); }, cagain: () => { delete M.clean[U.day]; U.keep = {}; U.rm = {}; U.yes = {}; save(); },
  cdone: async () => { const { day, keep, out, ms } = U.cshown; if (out.length && !(await clear(out, 'Deleted ' + count(out.length, 'photo') + '. You can put them back for 30 days.'))) return; M.clean[day] = true; const at = noteChoices(ms, keep); save(); const back = U.undo; if (out.length) U.undo = async () => { if (await back()) { delete M.clean[day]; forget(at); save(); } }; U.moment = null; },
  onedrive: () => { Phone.share(JSON.stringify(dayShots(U.day).map((p) => p.id)), true); return false; },
  vkind: (d) => { U.vid = { kind: d.d, choice: '', off: {}, title: '', ids: null }; }, vchoice: (d) => { U.vid = { kind: U.vid.kind, choice: d.d, off: {}, title: '', ids: null }; }, vsel: (d) => { U.vid.off[d.id] = !U.vid.off[d.id]; }, song: () => { Phone.pickSong(); return false; }, nosong: () => { M.song = null; save(); Phone.play(''); },
  film: () => { const v = U.vid, title = v.title || vidName(); U.film = { at: 0 }; Phone.film(JSON.stringify({ title, song: M.song ? M.song.uri : '', shots: v.ids.filter((i) => !v.off[i] && BY.has(i)).map((i) => { const p = BY.get(i); return { id: i, line: line(p), story: M.story[i] || '' }; }) })); Phone.awake(true); }, stopfilm: () => { Phone.stopFilm(); U.film = null; }, again: () => { U.film = null; }, watch: (d) => { Phone.watch(M.films[+d.d].uri); return false; }, sendfilm: (d) => { Phone.shareFilm(M.films[+d.d].uri); return false; },
  play: (d) => { typedStory(); startPlay(d.set); }, pshut: () => { U.play = null; Phone.play(''); }, ptog: () => { U.play.on = !U.play.on; Phone.pause(!U.play.on); }, pstep: (d) => { const n = U.play.ids.length; U.play.i = (U.play.i + +d.d + n) % n; },
  erase: (d) => { typedStory(); openEraser(d.id); return false; }, eshut: () => { U.erase = null; E = null; }, ereset: () => { if (!E || !E.full) return false; E.done = false; E.full.getContext('2d').drawImage(E.im, 0, 0); $('ec').getContext('2d').drawImage(E.im, 0, 0, $('ec').width, $('ec').height); suggest(); return false; }, ego: () => { if (E && E.full && !E.busy) removeIt(); return false; }, esave: () => { saveCopy(); return false; }
};
const TOP = new Set(['go', 'dec', 'person', 'vidfor', 'clean', 'cday', 'cdone', 'bdone', 'btab', 'tagq', 'otagf', 'otab', 'folder', 'clear', 'step', 'open', 'rback']);
async function act(a, d) {
  const typed = $('story') && !['story', 'shut', 'step', 'del'].includes(a) ? $('story').value : null, r = await ACT[a](d); if (r === false) return;
  keepPicks(); draw(!TOP.has(a)); if (typed !== null && $('story')) $('story').value = typed;
  if (['play', 'ptog', 'pstep', 'pshut'].includes(a)) tick();
}
document.addEventListener('click', (e) => { const el = e.target.closest('[data-a]'); if (el && !el.disabled && ACT[el.dataset.a]) act(el.dataset.a, el.dataset); });
document.addEventListener('input', (e) => { if (e.target.id === 'wsay') { clearTimeout(U.typing); U.typing = setTimeout(keepPicks, 500); } if (e.target.id === 'q') { U.q = e.target.value; U.more = PAGE; clearTimeout(U.typing); U.typing = setTimeout(() => { $('res').innerHTML = homeBody(); }, 180); } if (e.target.id === 'vt') U.vid.title = e.target.value; if (e.target.id === 'rtext') R().text = e.target.value; if (e.target.id === 'wsay') U.say[+e.target.dataset.id] = e.target.value; });
document.addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target.dataset.f, i = e.target.querySelector('input'), v = i.value; if (!v.trim()) return; i.blur();
  if (f === 'deskanswer') { const id = e.target.dataset.id, r = await ask((t) => Phone.deskAsk(id, JSON.stringify({ text: v.trim() }), t)); toast(r.ok ? 'Thanks, that helps.' : r.sorry || 'No connection. Try again in a moment.'); if (r.ok) { M.saw[id] = 'asking'; save(); U.saidWas = ''; await deskNews(); draw(true); } return; }
  if (f === 'name') { nameFace(addPerson(v)); save(); draw(true); } if (f === 'tag') { const n = addPerson(v), p = BY.get(U.open); typedStory(); if (!who(p).includes(n)) ACT.tag({ n }); save(); draw(true); }
  if (f === 'newtag') { const t = newTag(v); typedStory(); if (t) setTag([U.open], t, true); draw(true); } if (f === 'newtags') { const t = newTag(v); if (t) setTag(U.sel.slice(), t, true); draw(true); }
  if (f === 'newfolder') { if (await moveTo(U.sel, v.trim())) { U.sel = []; U.picking = false; } draw(true); }
});
window.goBack = () => {
  if (U.route === 'report') act('rback', {}); else if (Remix.on) Remix.stop(); else if (U.play) act('pshut', {}); else if (U.full) act('fshut', {}); else if (U.erase) act('eshut', {}); else if (U.open) act('shut', {}); else if (U.person) act('person', {}); else if (U.q && U.route === 'home') act('clear', {}); else if (U.sel.length) act('oclear', {}); else if (U.route !== 'home') act('go', { r: 'home' }); else return false;
  return true;
};

/* ---------- Starting ---------- */
function start() {
  if (!M) { M = fresh(); try { const s = Phone.mineRead(); if (s) M = Object.assign(fresh(), JSON.parse(s)); } catch (e) { toast('Your names and stories couldn’t be read.'); } }
  const a = Phone.access();
  if (a === 'none') { $('main').innerHTML = `<div class="setup"><h1>Your photos, made easy</h1><p>Clean up the day’s photos, tell their stories, find anyone, and play them with your music.</p><p>Your photos stay yours. The app goes online to update itself, and to your own OneDrive if you connect it. Nothing goes anywhere else unless you send it.</p><button class="btn pri" data-a="allow">Let it see my photos</button><button class="link" data-a="settings">I said no before. Open settings</button></div>`; $('main').dataset.on = ''; document.querySelector('.nav').style.display = 'none'; return; }
  document.querySelector('.nav').style.display = ''; $('main').dataset.on = '1'; try { A = JSON.parse(Phone.looks()); { const s = JSON.parse(Phone.same()); SAME = s.p || {}; RATED = s.q || {}; } WHEN = JSON.parse(Phone.dates()); } catch (e) { A = A || {}; } load(); if (!picksWas) oldPicks(); match(); draw();
  if (a === 'some') toast('You shared only some photos. Allow all in Settings to see the rest.');
  if (cloud().on) Phone.cloudSync(); deskNews(); sendNotes(); if (desk().offer) { R().day = ['home']; go('report'); draw(); }
  const k = daysWithPhotos().find((d) => !M.clean[d]); if (!(k && lookAt(dayShots(k), k))) afterLook();      // get today's ready
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { keepPicks(); sendNotes(true); } });      // he's leaving: what he chose goes now
window.idle = () => U.route === 'home' && U.open === null && !U.full && !U.erase && !U.play && !U.q;      // nothing half done that loading again would lose
start();
if (Phone.started) Phone.started();       // tells the app these screens work. Until then they're on trial: see Screens.java
