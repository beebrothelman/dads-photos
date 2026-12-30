package media.cj.photos;

import java.util.Arrays;
import java.util.Random;

/**
 * Are two photos of the same thing, even if he took a step, zoomed or tilted in between? Finds a few hundred distinct spots in
 * each picture (corners, at several sizes), describes the pattern around each, pairs up spots that look alike, and counts how many
 * pairs agree on one way of moving, turning and scaling one picture onto the other. Different scenes agree on almost none.
 *
 * Plain Java on grey pixels with no Android in it, so tests/SameTest.java can run it on a computer.
 */
final class Same {
    static final int SIDE = 320;                       // the grey picture's longer side
    private static final int LEVELS = 6, MOST = 420, R = 13;
    private static final double STEP = 1.28;
    private static final int[] PAT = new int[256 * 4];
    static {                                            // which points are compared: fixed, so descriptions made on different days still match
        Random r = new Random(7);
        for (int i = 0; i < PAT.length; i++) PAT[i] = (int) Math.max(-R + 2, Math.min(R - 2, Math.round(r.nextGaussian() * R / 2.4)));
    }

    /** The spots of one picture. */
    static final class Spots { int n, w, h; float[] x, y, size, turn; long[] d; }

    private Same() { }

    static Spots of(int[] g, int w, int h) {
        float[][] found = new float[LEVELS][];
        long[][] desc = new long[LEVELS][];
        int n = 0;
        double sum = 0;
        for (int l = 0; l < LEVELS; l++) sum += Math.pow(STEP, -2.0 * l);
        int[] px = g; int W = w, H = h;
        for (int l = 0; l < LEVELS; l++) {
            double s = Math.pow(STEP, l);
            if (l > 0) { W = (int) Math.round(w / s); H = (int) Math.round(h / s); if (Math.min(W, H) < 2 * R + 12) break; px = shrink(g, w, h, W, H); }
            int want = (int) Math.max(30, MOST * Math.pow(STEP, -2.0 * l) / sum);
            level(blur(px, W, H), W, H, want, (float) s, l, found, desc);
            n += found[l].length / 4;
        }
        Spots o = new Spots();
        o.w = w; o.h = h; o.n = n;
        o.x = new float[n]; o.y = new float[n]; o.size = new float[n]; o.turn = new float[n]; o.d = new long[n * 4];
        int k = 0;
        for (int l = 0; l < LEVELS && found[l] != null; l++) for (int i = 0; i < found[l].length / 4; i++, k++) {
            o.x[k] = found[l][i * 4]; o.y[k] = found[l][i * 4 + 1]; o.size[k] = found[l][i * 4 + 2]; o.turn[k] = found[l][i * 4 + 3];
            System.arraycopy(desc[l], i * 4, o.d, k * 4, 4);
        }
        return o;
    }

    private static int[] shrink(int[] g, int w, int h, int W, int H) {
        int[] o = new int[W * H];
        for (int y = 0; y < H; y++) {
            int y0 = y * h / H, y1 = Math.max(y0 + 1, (y + 1) * h / H);
            for (int x = 0; x < W; x++) {
                int x0 = x * w / W, x1 = Math.max(x0 + 1, (x + 1) * w / W), s = 0;
                for (int j = y0; j < y1; j++) for (int i = x0; i < x1; i++) s += g[j * w + i];
                o[y * W + x] = s / ((y1 - y0) * (x1 - x0));
            }
        }
        return o;
    }
    private static int[] blur(int[] g, int w, int h) {
        int[] a = new int[w * h], b = new int[w * h];
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { int i = y * w + x; a[i] = g[y * w + Math.max(0, x - 1)] + 2 * g[i] + g[y * w + Math.min(w - 1, x + 1)]; }
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) b[y * w + x] = (a[Math.max(0, y - 1) * w + x] + 2 * a[y * w + x] + a[Math.min(h - 1, y + 1) * w + x]) / 16;
        return b;
    }

    /** Corners of one size, spread over the picture so one busy corner can't take them all. */
    private static void level(int[] g, int w, int h, int want, float s, int l, float[][] found, long[][] desc) {
        float[] xx = new float[w * h], yy = new float[w * h], xy = new float[w * h], c = new float[w * h];
        for (int y = 1; y < h - 1; y++) for (int x = 1; x < w - 1; x++) {
            int i = y * w + x;
            float dx = g[i + 1] - g[i - 1], dy = g[i + w] - g[i - w];
            xx[i] = dx * dx; yy[i] = dy * dy; xy[i] = dx * dy;
        }
        for (int y = 3; y < h - 3; y++) for (int x = 3; x < w - 3; x++) {
            float a = 0, b = 0, d = 0;
            for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { int k = (y + j) * w + x + i; a += xx[k]; b += yy[k]; d += xy[k]; }
            c[y * w + x] = (a + b) / 2 - (float) Math.sqrt((a - b) * (a - b) / 4 + d * d);        // the weaker of the two edges
        }
        int B = R + 3, cols = Math.max(1, (w - 2 * B) / 22), rows = Math.max(1, (h - 2 * B) / 22), per = Math.max(2, 2 * want / (cols * rows) + 1);
        long[] pick = new long[cols * rows * per];
        int n = 0;
        for (int r = 0; r < rows; r++) for (int q = 0; q < cols; q++) {
            int x0 = B + q * (w - 2 * B) / cols, x1 = B + (q + 1) * (w - 2 * B) / cols, y0 = B + r * (h - 2 * B) / rows, y1 = B + (r + 1) * (h - 2 * B) / rows, at = n;
            for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) {
                int i = y * w + x;
                float v = c[i];
                if (v < 1500 || v < c[i - 1] || v < c[i + 1] || v <= c[i - w] || v < c[i + w] || v <= c[i - w - 1] || v < c[i - w + 1] || v <= c[i + w - 1] || v < c[i + w + 1]) continue;
                long e = ((long) Math.min(Integer.MAX_VALUE, v / 8) << 32) | i;
                if (n - at < per) pick[n++] = e;
                else { int m = at; for (int k = at + 1; k < n; k++) if (pick[k] < pick[m]) m = k; if (pick[m] < e) pick[m] = e; }
            }
        }
        Arrays.sort(pick, 0, n);
        int take = Math.min(n, want);
        float[] f = new float[take * 4];
        long[] d = new long[take * 4];
        for (int k = 0; k < take; k++) {
            int i = (int) pick[n - 1 - k], x = i % w, y = i / w;
            double mx = 0, my = 0;
            for (int j = -R; j <= R; j++) for (int q = -R; q <= R; q++) if (q * q + j * j <= R * R) { int v = g[(y + j) * w + x + q]; mx += q * v; my += j * v; }
            double t = Math.atan2(my, mx), co = Math.cos(t), si = Math.sin(t);
            for (int b = 0; b < 256; b++) if (at(g, w, x, y, PAT[b * 4], PAT[b * 4 + 1], co, si) < at(g, w, x, y, PAT[b * 4 + 2], PAT[b * 4 + 3], co, si)) d[k * 4 + (b >> 6)] |= 1L << (b & 63);
            f[k * 4] = (x + .5f) * s; f[k * 4 + 1] = (y + .5f) * s; f[k * 4 + 2] = s; f[k * 4 + 3] = (float) t;
        }
        found[l] = f; desc[l] = d;
    }
    private static int at(int[] g, int w, int x, int y, int px, int py, double c, double s) { return g[(y + (int) Math.round(px * s + py * c)) * w + x + (int) Math.round(px * c - py * s)]; }

    private static int off(long[] a, int i, long[] b, int j) { i *= 4; j *= 4; return Long.bitCount(a[i] ^ b[j]) + Long.bitCount(a[i + 1] ^ b[j + 1]) + Long.bitCount(a[i + 2] ^ b[j + 2]) + Long.bitCount(a[i + 3] ^ b[j + 3]); }

    /** How many spots agree, or 0 when they don't cover enough of both pictures to say it's the same view. */
    static int score(Spots a, Spots b) {
        if (a.n < 8 || b.n < 8) return 0;
        int[] ab = new int[a.n], ba = new int[b.n], bd = new int[b.n];
        boolean[] sure = new boolean[a.n];
        Arrays.fill(bd, 999); Arrays.fill(ba, -1);
        for (int i = 0; i < a.n; i++) {
            int d1 = 999, d2 = 999, m = -1;
            for (int j = 0; j < b.n; j++) {
                int d = off(a.d, i, b.d, j);
                if (d < bd[j]) { bd[j] = d; ba[j] = i; }
                if (d < d1) { if (m >= 0 && Math.hypot(b.x[m] - b.x[j], b.y[m] - b.y[j]) > 6) d2 = d1; d1 = d; m = j; }
                else if (d < d2 && Math.hypot(b.x[m] - b.x[j], b.y[m] - b.y[j]) > 6) d2 = d;
            }
            ab[i] = m;
            sure[i] = d1 <= 72 && d1 < 0.86 * d2;
        }
        int n = 0;
        int[] A = new int[a.n];
        for (int i = 0; i < a.n; i++) if (sure[i] && ba[ab[i]] == i) A[n++] = i;
        if (n < 8) return 0;
        Random r = new Random(1);
        int best = 0;
        double[] T = null;
        double tol = 0.022 * Math.max(a.w, a.h);
        for (int go = 0; go < 500; go++) {
            int i = A[r.nextInt(n)], j = A[r.nextInt(n)], p = ab[i], q = ab[j];
            double ux = b.x[q] - b.x[p], uy = b.y[q] - b.y[p], vx = a.x[j] - a.x[i], vy = a.y[j] - a.y[i], u = ux * ux + uy * uy;
            if (u < 400 || vx * vx + vy * vy < 400) continue;
            double c = (ux * vx + uy * vy) / u, s = (ux * vy - uy * vx) / u, z = Math.hypot(c, s);
            if (z < 0.4 || z > 2.5 || Math.abs(Math.atan2(s, c)) > 0.6) continue;               // nobody turns the phone on its side between two shots of the same thing
            double tx = a.x[i] - c * b.x[p] + s * b.y[p], ty = a.y[i] - s * b.x[p] - c * b.y[p];
            int k = 0;
            for (int m = 0; m < n; m++) { int e = A[m], f = ab[e]; if (Math.abs(c * b.x[f] - s * b.y[f] + tx - a.x[e]) < tol && Math.abs(s * b.x[f] + c * b.y[f] + ty - a.y[e]) < tol) k++; }
            if (k > best) { best = k; T = new double[]{c, s, tx, ty}; }
        }
        if (best < 8) return 0;
        // A looser second count allows for perspective; what matches must be spread out, not one object in two different pictures.
        int k = 0;
        boolean[] ca = new boolean[16], cb = new boolean[16];
        for (int m = 0; m < n; m++) {
            int e = A[m], f = ab[e];
            if (Math.hypot(T[0] * b.x[f] - T[1] * b.y[f] + T[2] - a.x[e], T[1] * b.x[f] + T[0] * b.y[f] + T[3] - a.y[e]) > 2.2 * tol) continue;
            k++;
            ca[cell(a, e)] = true; cb[cell(b, f)] = true;
        }
        int sa = 0, sb = 0;
        for (int i = 0; i < 16; i++) { if (ca[i]) sa++; if (cb[i]) sb++; }
        return Math.max(sa, sb) < 5 || Math.min(sa, sb) < 3 ? 0 : k;
    }
    private static int cell(Spots s, int i) { return Math.min(3, (int) (s.x[i] * 4 / s.w)) + 4 * Math.min(3, (int) (s.y[i] * 4 / s.h)); }
}
