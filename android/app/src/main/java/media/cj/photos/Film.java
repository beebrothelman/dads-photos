package media.cj.photos;

import android.content.ContentValues;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.TextUtils;

import androidx.media3.common.Effect;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.effect.MatrixTransformation;
import androidx.media3.effect.RgbMatrix;
import androidx.media3.transformer.Composition;
import androidx.media3.transformer.EditedMediaItem;
import androidx.media3.transformer.EditedMediaItemSequence;
import androidx.media3.transformer.Effects;
import androidx.media3.transformer.ExportException;
import androidx.media3.transformer.ExportResult;
import androidx.media3.transformer.ProgressHolder;
import androidx.media3.transformer.Transformer;

import com.google.common.collect.ImmutableList;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

/** Makes an MP4 from photos, their stories and a song, on the phone. */
@androidx.annotation.OptIn(markerClass = androidx.media3.common.util.UnstableApi.class)
class Film {
    interface Told { void progress(int percent); void done(Uri video); void failed(String why); }

    private static final int W = 1920, H = 1080;
    private static final long EACH_US = 3_400_000;
    private final Context ctx;
    private final Pics pics;
    private final Handler main = new Handler(Looper.getMainLooper());
    private Transformer now;
    private volatile boolean stopped;

    Film(Context c, Pics p) { ctx = c; pics = p; }

    boolean busy() { return now != null; }

    void stop() { stopped = true; main.post(() -> { if (now != null) now.cancel(); now = null; }); }

    /** spec: {title, song (uri or ""), shots:[{id, line, story}]}. Runs off the main thread until the film starts. */
    void make(JSONObject spec, Told told) {
        stopped = false;
        File dir = new File(ctx.getCacheDir(), "film");
        try {
            clear(dir);
            dir.mkdirs();
            JSONArray shots = spec.getJSONArray("shots");
            List<File> frames = new ArrayList<>();
            frames.add(save(titleCard(spec.getString("title")), new File(dir, "title.jpg")));
            for (int i = 0; i < shots.length() && !stopped; i++) {
                JSONObject s = shots.getJSONObject(i);
                try {
                    frames.add(save(frame(pics.load(s.getLong("id"), W), s.optString("line"), s.optString("story")), new File(dir, i + ".jpg")));
                } catch (Exception skip) { }      // one unreadable photo shouldn't stop the film
                int pct = 30 * (i + 1) / shots.length();
                main.post(() -> told.progress(pct));
            }
            if (stopped) return;
            if (frames.size() < 2) throw new Exception("None of those photos could be opened.");
            main.post(() -> film(frames, spec.optString("song"), spec.optString("title"), new File(dir, "film.mp4"), told));
        } catch (Exception e) {
            main.post(() -> told.failed(String.valueOf(e.getMessage())));
        }
    }

    private void film(List<File> frames, String song, String title, File out, Told told) {
        List<EditedMediaItem> items = new ArrayList<>();
        for (int n = 0; n < frames.size(); n++) {
            File f = frames.get(n);
            MediaItem m = new MediaItem.Builder().setUri(Uri.fromFile(f)).setMimeType(MimeTypes.IMAGE_JPEG).setImageDurationMs(EACH_US / 1000).build();
            items.add(new EditedMediaItem.Builder(m).setDurationUs(EACH_US).setFrameRate(30)
                    .setEffects(new Effects(ImmutableList.of(), ImmutableList.<Effect>of(move(n), light(n == 0, n == frames.size() - 1)))).build());
        }
        List<EditedMediaItemSequence> tracks = new ArrayList<>();
        tracks.add(new EditedMediaItemSequence(items));
        if (!TextUtils.isEmpty(song)) {
            EditedMediaItem s = new EditedMediaItem.Builder(MediaItem.fromUri(Uri.parse(song))).setRemoveVideo(true).build();
            tracks.add(new EditedMediaItemSequence(ImmutableList.of(s), true));      // repeats until the pictures end
        }
        try {
            now = new Transformer.Builder(ctx).setEncoderFactory(new androidx.media3.transformer.DefaultEncoderFactory.Builder(ctx)
                    .setRequestedVideoEncoderSettings(new androidx.media3.transformer.VideoEncoderSettings.Builder().setBitrate(4_000_000).build()).build())
                    .setVideoMimeType(MimeTypes.VIDEO_H264).setAudioMimeType(MimeTypes.AUDIO_AAC)
                    .addListener(new Transformer.Listener() {
                        @Override public void onCompleted(Composition c, ExportResult r) {
                            now = null;
                            new Thread(() -> {
                                try {
                                    Uri u = keep(out, title);
                                    clear(out.getParentFile());
                                    main.post(() -> told.done(u));
                                } catch (Exception e) { main.post(() -> told.failed("The video was made but couldn't be saved.")); }
                            }).start();
                        }
                        @Override public void onError(Composition c, ExportResult r, ExportException e) {
                            now = null;
                            android.util.Log.e("DadsPhotos", "film", e);
                            told.failed(TextUtils.isEmpty(song) ? "This phone couldn't make the video (" + e.getErrorCodeName() + ")."
                                    : "This phone couldn't make the video. Try again with another song (" + e.getErrorCodeName() + ").");
                        }
                    }).build();
            now.start(new Composition.Builder(tracks).build(), out.getAbsolutePath());
            watch(told);
        } catch (Exception e) { now = null; told.failed(String.valueOf(e.getMessage())); }
    }

    /** Each picture lands with a little bounce, then keeps moving: in, out, left, right, up, never the same twice running.
     *  Every picture lasts the same time, so "where in this picture are we" is the same sum for all of them. */
    private static MatrixTransformation move(int n) {
        return t -> {
            float at = (t % EACH_US) / (float) EACH_US, in = Math.min(1f, at / 0.12f), land = (n == 0 ? 0 : 0.22f) * (1 - in) * (1 - in) * (1 - in);
            float z = 1.02f, x = 0, y = 0;
            switch (n % 5) {
                case 0: z = 1.01f + 0.07f * at; break;
                case 1: z = 1.09f; x = 0.07f * (1 - 2 * at); break;
                case 2: z = 1.10f - 0.08f * at; break;
                case 3: z = 1.09f; x = -0.07f * (1 - 2 * at); break;
                default: z = 1.09f; y = 0.07f * (1 - 2 * at);
            }
            Matrix m = new Matrix();
            m.setScale(z + land, z + land);
            m.postRotate((n % 2 == 0 ? 2.2f : -2.2f) * land / 0.22f);
            m.postTranslate(x, y);
            return m;
        };
    }

    private static RgbMatrix light(boolean first, boolean last) {
        return (t, hdr) -> {
            float at = (t % EACH_US) / (float) EACH_US, v = Math.min(1f, (first ? 0 : 0.45f) + at / 0.1f);
            if (last) v = Math.min(v, (1 - at) / 0.15f);
            return new float[]{v, 0, 0, 0, 0, v, 0, 0, 0, 0, v, 0, 0, 0, 0, 1};
        };
    }

    private void watch(Told told) {
        main.postDelayed(() -> {
            if (now == null) return;
            ProgressHolder h = new ProgressHolder();
            if (now.getProgress(h) == Transformer.PROGRESS_STATE_AVAILABLE) told.progress(30 + h.progress * 70 / 100);
            watch(told);
        }, 500);
    }

    private Uri keep(File f, String title) throws Exception {
        ContentValues v = new ContentValues();
        v.put(MediaStore.Video.Media.DISPLAY_NAME, title.replaceAll("[^\\p{L}\\p{N} ._-]", "").trim() + " " + System.currentTimeMillis() / 1000 + ".mp4");
        v.put(MediaStore.Video.Media.MIME_TYPE, "video/mp4");
        v.put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/Dads Photos");
        v.put(MediaStore.Video.Media.IS_PENDING, 1);
        Uri u = ctx.getContentResolver().insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, v);
        try (InputStream i = new FileInputStream(f); OutputStream o = ctx.getContentResolver().openOutputStream(u)) { i.transferTo(o); }
        v.clear();
        v.put(MediaStore.Video.Media.IS_PENDING, 0);
        ctx.getContentResolver().update(u, v, null, null);
        return u;
    }

    private static void clear(File dir) { File[] all = dir.listFiles(); if (all != null) for (File f : all) f.delete(); }

    private static File save(Bitmap b, File f) throws Exception {
        try (FileOutputStream o = new FileOutputStream(f)) { b.compress(Bitmap.CompressFormat.JPEG, 92, o); }
        b.recycle();
        return f;
    }

    private Typeface display() { return Typeface.create("sans-serif-condensed", Typeface.BOLD); }

    private Bitmap titleCard(String title) {
        Bitmap b = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        c.drawColor(0xFF0C1322);
        text(c, title, 120, Color.parseColor("#F0CC84"), display(), 160, W - 320, H / 2f, true, 3);
        return b;
    }

    /** The photo whole, over a soft enlarged copy of itself, with its year, folder and story along the bottom. */
    private Bitmap frame(Bitmap p, String line, String story) {
        Bitmap b = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        Paint soft = new Paint(Paint.FILTER_BITMAP_FLAG);
        Bitmap tiny = Bitmap.createScaledBitmap(p, 24, Math.max(1, 24 * p.getHeight() / p.getWidth()), true);
        float cover = Math.max(W / (float) p.getWidth(), H / (float) p.getHeight());
        c.drawBitmap(tiny, null, centred(p, cover), soft);
        c.drawColor(0x99050912);
        c.drawBitmap(p, null, centred(p, Math.min(W / (float) p.getWidth(), H / (float) p.getHeight())), soft);
        boolean told = !TextUtils.isEmpty(story);
        Paint shade = new Paint();
        shade.setShader(new LinearGradient(0, H - (told ? 420 : 240), 0, H, 0x00050912, 0xE6050912, Shader.TileMode.CLAMP));
        c.drawRect(0, H - (told ? 420 : 240), W, H, shade);
        int up = told ? text(c, story, 46, 0xFFF3EBDC, Typeface.DEFAULT, 210, W - 420, H - 130, false, 3) + 14 : 0;
        text(c, line, 58, 0xFFF0CC84, display(), 210, W - 420, H - 130 - up, false, 1);
        return b;
    }

    private static RectF centred(Bitmap p, float s) {
        float w = p.getWidth() * s, h = p.getHeight() * s;
        return new RectF((W - w) / 2, (H - h) / 2, (W + w) / 2, (H + h) / 2);
    }

    private static int text(Canvas c, String s, float size, int color, Typeface f, int x, int width, float y, boolean middle, int lines) {
        TextPaint t = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        t.setTextSize(size);
        t.setColor(color);
        t.setTypeface(f);
        StaticLayout l = StaticLayout.Builder.obtain(s, 0, s.length(), t, width).setMaxLines(lines).setEllipsize(TextUtils.TruncateAt.END)
                .setAlignment(middle ? Layout.Alignment.ALIGN_CENTER : Layout.Alignment.ALIGN_NORMAL).build();
        c.save();
        c.translate(x, middle ? y - l.getHeight() / 2f : y - l.getHeight());
        l.draw(c);
        c.restore();
        return l.getHeight();
    }
}
