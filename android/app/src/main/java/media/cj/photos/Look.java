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

    private final Pics pics;
    private final Cloud cloud;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ExecutorService worker2 = Executors.newSingleThreadExecutor();
    private volatile int run = 0;
    private FaceDetector faces;
    private com.google.mlkit.vision.label.ImageLabeler topics;

    Look(Context c, Pics p, Cloud o) { super(c, "look.db", null, 3); pics = p; cloud = o; }

    @Override public void onCreate(SQLiteDatabase d) { d.execSQL("create table look(id integer primary key, v text, d text)"); onUpgrade(d, 1, 3); }
    @Override public void onUpgrade(SQLiteDatabase d, int a, int b) { d.execSQL("create table if not exists taken(id integer primary key, t integer)"); if (a < 3) d.execSQL("delete from look"); }   // 3: photos also get topics, so look again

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
