package media.cj.photos;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.graphics.Bitmap;
import android.graphics.Rect;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.face.Face;
import com.google.mlkit.vision.face.FaceDetection;
import com.google.mlkit.vision.face.FaceDetector;
import com.google.mlkit.vision.face.FaceDetectorOptions;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Looks at photos on the phone itself: faces, eyes, smiles, sharpness and how alike two shots are. Remembers the answers. */
class Look extends SQLiteOpenHelper {
    interface Seen { void one(long id, JSONObject what, int done, int total); void away(); }

    private final Context ctx;
    private final Pics pics;
    private final Cloud cloud;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ExecutorService worker2 = Executors.newSingleThreadExecutor();
    private volatile int run = 0;
    private FaceDetector faces;
    private com.google.mlkit.vision.label.ImageLabeler topics;

    Look(Context c, Pics p, Cloud o) { super(c, "look.db", null, 5); ctx = c.getApplicationContext(); pics = p; cloud = o; }

    @Override public void onCreate(SQLiteDatabase d) { d.execSQL("create table look(id integer primary key, v text, d text)"); onUpgrade(d, 1, 5); }
    @Override public void onUpgrade(SQLiteDatabase d, int a, int b) { d.execSQL("create table if not exists taken(id integer primary key, t integer)"); if (a < 3) d.execSQL("delete from look"); d.execSQL("drop table if exists same"); d.execSQL("create table if not exists pair(a integer, b integer, n integer, c integer, primary key(a, b))"); d.execSQL("create table if not exists judged(id integer primary key, what blob, q real, l real)"); }   // 3: photos also get topics, so look again

    String all() {
        JSONObject o = new JSONObject();
        try (Cursor c = getReadableDatabase().rawQuery("select id, v, d from look", null)) {
            while (c.moveToNext()) {
                try {
                    JSONObject v = new JSONObject(c.getString(1));
                    if (!c.isNull(2)) v.put("d", new JSONArray(c.getString(2)));
                    o.put(c.getString(0), v);
                } catch (JSONException ignored) { }
            }
        }
        return o.toString();
    }

    /** Dates read from the photos themselves, for the ones Android has no date for. 0 = the photo has none either. */
    String dates() {
        JSONObject o = new JSONObject();
        try (Cursor c = getReadableDatabase().rawQuery("select id, t from taken", null)) {
            while (c.moveToNext()) try { o.put(c.getString(0), c.getLong(1)); } catch (JSONException ignored) { }
        }
        return o.toString();
    }

    void readDates(long[] ids, Runnable some) {
        worker2.execute(() -> {
            for (int i = 0; i < ids.length; i++) {
                ContentValues v = new ContentValues();
                v.put("id", ids[i]);
                v.put("t", pics.taken(ids[i]));
                getWritableDatabase().insertWithOnConflict("taken", null, v, SQLiteDatabase.CONFLICT_REPLACE);
                if (i % 300 == 299 || i == ids.length - 1) some.run();
            }
        });
    }

    private JSONObject known(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("select v, d from look where id=?", new String[]{String.valueOf(id)})) {
            if (!c.moveToFirst()) return null;
            JSONObject v = new JSONObject(c.getString(0));
            if (!c.isNull(1)) v.put("d", new JSONArray(c.getString(1)));
            return v;
        } catch (JSONException e) { return null; }
    }

    void saveFaces(long id, String json) {
        ContentValues v = new ContentValues();
        v.put("d", json);
        getWritableDatabase().update("look", v, "id=?", new String[]{String.valueOf(id)});
    }

    void stop() { run++; }

    /* ---------- Two shots of the same thing ---------- */
    interface Compared { void some(String json); }
    private final ExecutorService worker3 = Executors.newSingleThreadExecutor();
    private final android.util.LruCache<Long, Same.Spots> spots = new android.util.LruCache<>(60);

    private Same.Spots spots(long id) throws java.io.IOException {
        Same.Spots s = spots.get(id);
        if (s != null) return s;
        Bitmap b = pics.load(id, Same.SIDE);
        int w = b.getWidth(), h = b.getHeight();
        spots.put(id, s = Same.of(grey(b, new Rect(0, 0, w, h), w, h), w, h));
        return s;
    }

    private Judge judge;
    private final android.util.LruCache<Long, byte[]> subjects = new android.util.LruCache<>(400);

    /** What the photo is of, judged once and remembered, with how good it looks. New answers also go in the list for the page. */
    private byte[] subject(long id, JSONObject fresh) throws java.io.IOException, JSONException {
        byte[] v = subjects.get(id);
        if (v != null) return v;
        try (Cursor c = getReadableDatabase().rawQuery("select what, q, l from judged where id=?", new String[]{String.valueOf(id)})) {
            if (c.moveToFirst()) { v = c.getBlob(0); fresh.put(String.valueOf(id), new JSONArray().put(round(c.getDouble(1))).put(round(c.getDouble(2)))); }
        }
        if (v == null) {
            if (judge == null) judge = new Judge(ctx);
            Judge.Said s = judge.of(pics.load(id, Same.SIDE));
            v = s.what;
            ContentValues r = new ContentValues();
            r.put("id", id); r.put("what", v); r.put("q", s.rating); r.put("l", s.light);
            getWritableDatabase().insertWithOnConflict("judged", null, r, SQLiteDatabase.CONFLICT_REPLACE);
            fresh.put(String.valueOf(id), new JSONArray().put(round(s.rating)).put(round(s.light)));
        }
        subjects.put(id, v);
        return v;
    }

    /** What's been compared so far. p: {"a:b": [how many spots agree, how alike the subjects are]}, q: {id: [rating 1-10, light 0-1]} */
    String same() {
        JSONObject p = new JSONObject(), q = new JSONObject();
        try (Cursor c = getReadableDatabase().rawQuery("select a, b, n, c from pair", null)) { while (c.moveToNext()) p.put(c.getLong(0) + ":" + c.getLong(1), new JSONArray().put(c.getInt(2)).put(c.getInt(3))); } catch (JSONException ignored) { }
        try (Cursor c = getReadableDatabase().rawQuery("select id, q, l from judged", null)) { while (c.moveToNext()) q.put(c.getString(0), new JSONArray().put(round(c.getDouble(1))).put(round(c.getDouble(2)))); } catch (JSONException ignored) { }
        try { return new JSONObject().put("p", p).put("q", q).toString(); } catch (JSONException e) { return "{}"; }
    }

    /** Compares pairs of photos, [a, b, a, b, ...], and tells the page every now and then. */
    void compare(long[] p, Compared told) {
        worker3.execute(() -> {
            JSONObject o = new JSONObject(), q = new JSONObject();
            long t = System.currentTimeMillis();
            for (int i = 0; i + 1 < p.length; i += 2) {
                int n = 0, c = 0;
                boolean keep = true;
                try {
                    if ((p[i] < 0 || p[i + 1] < 0) && !cloud.freeNetwork()) keep = false;            // out of reach: ask again another day
                    else {
                        try { c = Judge.alike(subject(p[i], q), subject(p[i + 1], q)); }
                        catch (Cloud.Away e) { throw e; }
                        catch (Throwable e) { android.util.Log.w("DadsPhotos", "judge", e); keep = false; }           // go by the spots for now, and ask again next time
                        n = keep && c < 45 ? 0 : Same.score(spots(p[i]), spots(p[i + 1]));      // nothing in common: no need to look for spots
                    }
                } catch (Throwable e) { android.util.Log.i("DadsPhotos", "compare: " + e); keep = false; }
                if (keep) { ContentValues v = new ContentValues(); v.put("a", p[i]); v.put("b", p[i + 1]); v.put("n", n); v.put("c", c); getWritableDatabase().insertWithOnConflict("pair", null, v, SQLiteDatabase.CONFLICT_REPLACE); }
                try { o.put(p[i] + ":" + p[i + 1], new JSONArray().put(n).put(c)); } catch (JSONException ignored) { }
                if (i + 3 >= p.length || System.currentTimeMillis() - t > 1500) {
                    try { told.some(new JSONObject().put("p", o).put("q", q).toString()); } catch (JSONException ignored) { }
                    o = new JSONObject(); q = new JSONObject(); t = System.currentTimeMillis();
                }
            }
        });
    }

    /** A new call replaces the one that's running, so what's on screen always comes first. */
    void scan(long[] ids, Seen seen) {
        final int me = ++run;
        worker.execute(() -> {
            for (int i = 0; i < ids.length && me == run; i++) {
                JSONObject v = known(ids[i]);
                if (v != null) { seen.one(ids[i], v, i + 1, ids.length); continue; }
                if (ids[i] < 0) {           // OneDrive: only on Wi-Fi, fetching a few ahead
                    if (!cloud.freeNetwork()) { seen.away(); return; }
                    int k = i == 0 ? 1 : i + 8;
                    do if (k < ids.length && ids[k] < 0) cloud.soon(ids[k]); while (i == 0 && ++k <= 8);
                }
                try { v = look(ids[i]); } catch (Cloud.Away e) { android.util.Log.i("DadsPhotos", "onedrive picture: " + e.getMessage()); if (me == run) seen.away(); return; } catch (Throwable e) { v = new JSONObject(); try { v.put("bad", true); v.put("f", new JSONArray()); } catch (JSONException ignored) { } }
                ContentValues row = new ContentValues();
                row.put("id", ids[i]);
                row.put("v", v.toString());
                getWritableDatabase().insertWithOnConflict("look", null, row, SQLiteDatabase.CONFLICT_REPLACE);
                seen.one(ids[i], v, i + 1, ids.length);
            }
        });
    }

    private JSONObject look(long id) throws Exception {
        if (faces == null) {
            faces = FaceDetection.getClient(new FaceDetectorOptions.Builder()
                    .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
                    .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_ALL)
                    .setMinFaceSize(0.03f).build());
        }
        Bitmap b = pics.load(id, Pics.side(id));
        int W = b.getWidth(), H = b.getHeight();
        JSONObject o = new JSONObject();
        o.put("t", pics.taken(id));
        o.put("h", hash(b));
        o.put("s", round(sharp(b, new Rect(0, 0, W, H), 480)));
        JSONArray list = new JSONArray();
        List<Face> found = Tasks.await(faces.process(InputImage.fromBitmap(b, 0)));
        for (Face f : found) {
            Rect r = new Rect(f.getBoundingBox());
            if (!r.intersect(0, 0, W, H) || r.width() < 12 || r.height() < 12) continue;
            JSONArray a = new JSONArray();
            a.put(round(r.left / (double) W)).put(round(r.top / (double) H)).put(round(r.width() / (double) W)).put(round(r.height() / (double) H));
            a.put(p(f.getLeftEyeOpenProbability())).put(p(f.getRightEyeOpenProbability())).put(p(f.getSmilingProbability()));
            a.put(Math.round(f.getHeadEulerAngleY())).put(Math.round(f.getHeadEulerAngleX())).put(round(sharp(b, r, 128)));
            list.put(a);
        }
        o.put("f", list);
        if (topics == null) topics = com.google.mlkit.vision.label.ImageLabeling.getClient(
                new com.google.mlkit.vision.label.defaults.ImageLabelerOptions.Builder().setConfidenceThreshold(0.6f).build());
        JSONArray about = new JSONArray();
        for (com.google.mlkit.vision.label.ImageLabel l : Tasks.await(topics.process(InputImage.fromBitmap(b, 0)))) about.put(l.getText());
        o.put("l", about);
        return o;
    }

    private static double p(Float v) { return v == null ? -1 : round(v); }
    private static double round(double v) { return Math.round(v * 10000) / 10000.0; }

    private static int[] grey(Bitmap b, Rect r, int w, int h) {
        Bitmap s = Bitmap.createScaledBitmap(Bitmap.createBitmap(b, r.left, r.top, r.width(), r.height()), w, h, true);
        int[] px = new int[w * h];
        s.getPixels(px, 0, w, 0, 0, w, h);
        for (int i = 0; i < px.length; i++) px[i] = (((px[i] >> 16) & 255) * 3 + ((px[i] >> 8) & 255) * 6 + (px[i] & 255)) / 10;
        return px;
    }

    /** A 64-bit fingerprint: near-identical shots differ in only a few bits. */
    private static String hash(Bitmap b) {
        int[] g = grey(b, new Rect(0, 0, b.getWidth(), b.getHeight()), 9, 8);
        long v = 0;
        for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) v = (v << 1) | (g[y * 9 + x] < g[y * 9 + x + 1] ? 1 : 0);
        return String.format(Locale.US, "%016x", v);
    }

    /** How crisp a part of the photo is (variance of the Laplacian). Only means something against another shot of the same scene. */
    private static double sharp(Bitmap b, Rect r, int size) {
        int w = Math.min(size, r.width()), h = Math.max(3, w * r.height() / r.width());
        if (w < 3) return 0;
        int[] g = grey(b, r, w, h);
        double sum = 0, sq = 0;
        int n = 0;
        for (int y = 1; y < h - 1; y++) for (int x = 1; x < w - 1; x++) {
            int i = y * w + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
            sum += l; sq += (double) l * l; n++;
        }
        return n == 0 ? 0 : sq / n - (sum / n) * (sum / n);
    }
}
