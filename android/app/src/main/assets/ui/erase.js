'use strict';
// Fills a painted-over part of a photo with texture from the rest of it (PatchMatch, coarse to fine).
// Runs in a worker. In: {w, h, rgba, mask (1 = fill)}. Out: the same picture with that part filled.
// It copies what's nearby, so sand, sky, grass and walls come out well; faces, signs and busy streets don't.
const R = 3;                                   // half a patch: 7 x 7
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

function half(p) {
  const w = p.w >> 1, h = p.h >> 1, px = new Float32Array(w * h * 3), m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = 0, hole = 0; const s = [0, 0, 0], all = [0, 0, 0];
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const k = (y * 2 + j) * p.w + x * 2 + i;
      for (let c = 0; c < 3; c++) all[c] += p.px[k * 3 + c];
      if (p.m[k]) hole++; else { n++; for (let c = 0; c < 3; c++) s[c] += p.px[k * 3 + c]; }
    }
    const o = y * w + x;
    m[o] = hole ? 1 : 0;
    for (let c = 0; c < 3; c++) px[o * 3 + c] = n ? s[c] / n : all[c] / 4;
  }
  return { w, h, px, m };
}

// A smooth first guess: keep averaging known neighbours inwards until the hole is full.
function guess(p) {
  const known = Uint8Array.from(p.m, (v) => v ? 0 : 1);
  for (let left = 1; left;) {
    left = 0; const now = [];
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const k = y * p.w + x; if (known[k]) continue;
      let n = 0, a = 0, b = 0, c = 0;
      for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= p.w || Y >= p.h) continue;
        const q = Y * p.w + X; if (!known[q]) continue;
        n++; a += p.px[q * 3]; b += p.px[q * 3 + 1]; c += p.px[q * 3 + 2];
      }
      if (n) { p.px[k * 3] = a / n; p.px[k * 3 + 1] = b / n; p.px[k * 3 + 2] = c / n; now.push(k); } else left = 1;
    }
    if (!now.length) break;
    now.forEach((k) => { known[k] = 1; });
  }
}

function level(p, prev, rounds) {
  const { w, h, px, m } = p, clean = [], isClean = new Uint8Array(w * h), todo = [];
  const sum = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sum[(y + 1) * (w + 1) + x + 1] = m[y * w + x] + sum[y * (w + 1) + x + 1] + sum[(y + 1) * (w + 1) + x] - sum[y * (w + 1) + x];
  const holes = (x, y) => { const a = Math.max(0, x - R), b = Math.max(0, y - R), c = Math.min(w, x + R + 1), d = Math.min(h, y + R + 1); return sum[d * (w + 1) + c] - sum[b * (w + 1) + c] - sum[d * (w + 1) + a] + sum[b * (w + 1) + a]; };
  for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) if (!holes(x, y)) { clean.push(y * w + x); isClean[y * w + x] = 1; }
  if (clean.length < 20) return false;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (holes(x, y)) todo.push(y * w + x);
  const from = new Int32Array(w * h).fill(-1), cost = new Float32Array(w * h);
  const dist = (k, s, best) => {
    const kx = k % w, ky = (k / w) | 0, sx = s % w, sy = (s / w) | 0; let d = 0, n = 0;
    for (let j = -R; j <= R; j++) {
      const Y = ky + j; if (Y < 0 || Y >= h) continue;
      for (let i = -R; i <= R; i++) {
        const X = kx + i; if (X < 0 || X >= w) continue;
        const a = (Y * w + X) * 3, b = ((sy + j) * w + sx + i) * 3, wt = m[Y * w + X] ? 1 : 2.5;
        const r = px[a] - px[b], g = px[a + 1] - px[b + 1], u = px[a + 2] - px[b + 2];
        d += wt * (r * r + g * g + u * u); n += wt;
      }
      if (d > best * 122.5) return 1e9;
    }
    return d / n;
  };
  const put = (k, s) => { if (s < 0 || s >= w * h || !isClean[s]) return; const c = dist(k, s, cost[k]); if (c < cost[k]) { cost[k] = c; from[k] = s; } };
  for (const k of todo) {
    let s = -1;
    if (prev) { const q = Math.min(prev.h - 1, ((k / w) | 0) >> 1) * prev.w + Math.min(prev.w - 1, (k % w) >> 1), f = prev.from[q]; if (f >= 0) s = (((f / prev.w) | 0) * 2 + (((k / w) | 0) & 1)) * w + (f % prev.w) * 2 + ((k % w) & 1); }
    if (s < 0 || s >= w * h || !isClean[s]) s = clean[(rnd() * clean.length) | 0];
    from[k] = s;
  }
  for (let r = 0; r < rounds; r++) {
    for (const k of todo) cost[k] = dist(k, from[k], 1e9);
    for (let pass = 0; pass < 2; pass++) {
      const back = pass & 1, dx = back ? 1 : -1;
      for (let t = 0; t < todo.length; t++) {
        const k = todo[back ? todo.length - 1 - t : t], x = k % w, y = (k / w) | 0;
        if (x + dx >= 0 && x + dx < w && from[k + dx] >= 0) put(k, from[k + dx] - dx);
        if (y + dx >= 0 && y + dx < h && from[k + dx * w] >= 0) put(k, from[k + dx * w] - dx * w);
        for (let rad = Math.max(w, h) >> 1; rad > 1; rad >>= 1) {
          const s = from[k], X = Math.max(R, Math.min(w - R - 1, (s % w) + ((rnd() * 2 - 1) * rad | 0))), Y = Math.max(R, Math.min(h - R - 1, ((s / w) | 0) + ((rnd() * 2 - 1) * rad | 0)));
          put(k, Y * w + X);
        }
      }
    }
    // Every patch that covers a missing dot votes for its colour; the better the match, the louder the vote.
    const acc = new Float32Array(w * h * 3), wt = new Float32Array(w * h);
    for (const k of todo) {
      const v = 1 / (20 + cost[k]) ** 1.5, s = from[k], x = k % w, y = (k / w) | 0;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const a = Y * w + X; if (!m[a]) continue;
        const b = (s + j * w + i) * 3, g = v / (1 + i * i + j * j);
        acc[a * 3] += px[b] * g; acc[a * 3 + 1] += px[b + 1] * g; acc[a * 3 + 2] += px[b + 2] * g; wt[a] += g;
      }
    }
    for (let a = 0; a < w * h; a++) if (m[a] && wt[a]) for (let c = 0; c < 3; c++) px[a * 3 + c] = acc[a * 3 + c] / wt[a];
  }
  p.from = from;
  return true;
}

function fill(w, h, rgba, mask) {
  const px = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) { px[i * 3] = rgba[i * 4]; px[i * 3 + 1] = rgba[i * 4 + 1]; px[i * 3 + 2] = rgba[i * 4 + 2]; }
  const py = [{ w, h, px, m: Uint8Array.from(mask) }];
  while (Math.min(py[py.length - 1].w, py[py.length - 1].h) > 48) py.push(half(py[py.length - 1]));
  let prev = null;
  guess(py[py.length - 1]);
  for (let l = py.length - 1; l >= 0; l--) {
    const p = py[l];
    if (prev) for (let k = 0; k < p.w * p.h; k++) if (p.m[k]) { const q = Math.min(prev.h - 1, ((k / p.w) | 0) >> 1) * prev.w + Math.min(prev.w - 1, (k % p.w) >> 1); for (let c = 0; c < 3; c++) p.px[k * 3 + c] = prev.px[q * 3 + c]; }
    if (level(p, prev, l === 0 ? 3 : l === 1 ? 4 : 8)) prev = p; else if (!prev) prev = null;
  }
  const out = new Uint8ClampedArray(rgba);
  for (let i = 0; i < w * h; i++) if (mask[i]) for (let c = 0; c < 3; c++) out[i * 4 + c] = py[0].px[i * 3 + c];
  return out;
}

if (typeof self !== 'undefined' && typeof window === 'undefined') self.onmessage = (e) => { const d = e.data, out = fill(d.w, d.h, d.rgba, d.mask); self.postMessage({ out, n: d.n }, [out.buffer]); };
if (typeof module !== 'undefined') module.exports = { fill };
