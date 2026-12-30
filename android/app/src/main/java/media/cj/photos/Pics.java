package media.cj.photos;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.provider.MediaStore;
import android.util.LruCache;
import android.util.Size;

import org.json.JSONArray;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.file.Files;

/** Reads photos from the phone's own library, and from OneDrive (Cloud) for ids below zero. */
class Pics {
    private final Context ctx;
    private final ContentResolver cr;
    private final LruCache<Long, Bitmap> recent = new LruCache<>(2);

    private final Cloud cloud;

    Pics(Context c, Cloud o) { ctx = c; cr = c.getContentResolver(); cloud = o; }

    static Uri uri(long id) { return ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id); }

    /** Every photo, newest first: [id, time taken (0 if the file has none), folder, path, size, w, h, name, modified]. */
    String list() {
        JSONArray all = new JSONArray();
        String[] cols = {MediaStore.Images.Media._ID, MediaStore.Images.Media.DATE_TAKEN, MediaStore.Images.Media.BUCKET_DISPLAY_NAME,
                MediaStore.Images.Media.RELATIVE_PATH, MediaStore.Images.Media.SIZE, MediaStore.Images.Media.WIDTH,
                MediaStore.Images.Media.HEIGHT, MediaStore.Images.Media.DISPLAY_NAME, MediaStore.Images.Media.DATE_MODIFIED};
        try (Cursor c = cr.query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cols, null, null, MediaStore.Images.Media.DATE_MODIFIED + " DESC")) {
            while (c != null && c.moveToNext()) {
                JSONArray r = new JSONArray();
                r.put(c.getLong(0)).put(c.isNull(1) ? 0 : c.getLong(1)).put(c.isNull(2) ? "Photos" : c.getString(2))
                        .put(c.isNull(3) ? "" : c.getString(3)).put(c.getLong(4)).put(c.getInt(5)).put(c.getInt(6))
                        .put(c.isNull(7) ? "" : c.getString(7)).put(c.getLong(8) * 1000);
                all.put(r);
            }
        }
        return all.toString();
    }

    /** The photo turned the right way up, no side longer than max. */
    Bitmap load(long id, int max) throws IOException {
        if (max == 1600) { Bitmap hit = recent.get(id); if (hit != null) return hit; }
        ImageDecoder.Source from = id < 0 ? ImageDecoder.createSource(java.nio.ByteBuffer.wrap(cloud.bytes(id, max <= 800 ? 800 : max <= 1600 ? 1600 : 0))) : ImageDecoder.createSource(cr, uri(id));
        Bitmap b = ImageDecoder.decodeBitmap(from, (d, info, s) -> {
            int w = info.getSize().getWidth(), h = info.getSize().getHeight(), big = Math.max(w, h);
            if (big > max) d.setTargetSize(Math.max(1, w * max / big), Math.max(1, h * max / big));
            d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
        });
        if (b.getConfig() != Bitmap.Config.ARGB_8888) b = b.copy(Bitmap.Config.ARGB_8888, false);
        if (max == 1600) recent.put(id, b);
        return b;
    }

    /** When the photo says it was taken, by the clock on the wall there. Android itself loses this for older photos that were
     *  copied to the phone, and shifts it for recent ones. 0 if the photo doesn't say. */
    long taken(long id) {
        if (id < 0) return cloud.taken(id);
        try (android.os.ParcelFileDescriptor f = cr.openFileDescriptor(uri(id), "r")) {
            android.media.ExifInterface e = new android.media.ExifInterface(f.getFileDescriptor());
            String s = e.getAttribute(android.media.ExifInterface.TAG_DATETIME_ORIGINAL);
            if (s == null) s = e.getAttribute(android.media.ExifInterface.TAG_DATETIME_DIGITIZED);
            if (s == null || s.startsWith("0000")) return 0;
            java.util.Date d = new java.text.SimpleDateFormat("yyyy:MM:dd HH:mm:ss", java.util.Locale.US).parse(s);
            return d == null ? 0 : d.getTime();
        } catch (Exception | StackOverflowError e) { return 0; }
    }

    /** How big a picture the phone looks at. OneDrive's are smaller, to spare the connection. */
    static int side(long id) { return id < 0 ? 800 : 1600; }

    static byte[] jpeg(Bitmap b, int q) {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.JPEG, q, o);
        return o.toByteArray();
    }

    private File kept(long id) { return new File(new File(ctx.getFilesDir(), "cleared"), id + ".jpg"); }

    byte[] thumb(long id) throws IOException {
        if (id < 0) { if (kept(id).exists()) return Files.readAllBytes(kept(id).toPath()); return jpeg(load(id, 420), 84); }
        try {
            return jpeg(cr.loadThumbnail(uri(id), new Size(420, 420), null), 84);
        } catch (IOException | SecurityException e) {      // a cleared photo: use the small picture we kept of it
            if (kept(id).exists()) return Files.readAllBytes(kept(id).toPath());
            return jpeg(load(id, 420), 84);
        }
    }

    /** Keeps a small picture, so "Recently deleted" can still show what was cleared. */
    void keepThumb(long id) {
        try {
            kept(id).getParentFile().mkdirs();
            byte[] t = thumb(id);
            try (FileOutputStream o = new FileOutputStream(kept(id))) { o.write(t); }
        } catch (Exception ignored) { }
    }

    /** One face as a square picture, a little wider than the face itself. */
    byte[] face(long id, float x, float y, float w, float h) throws IOException {
        Bitmap b = load(id, side(id));
        float cx = (x + w / 2) * b.getWidth(), cy = (y + h / 2) * b.getHeight(), side = Math.max(w * b.getWidth(), h * b.getHeight()) * 1.25f;
        int s = Math.max(8, Math.min((int) side, Math.min(b.getWidth(), b.getHeight())));
        int l = Math.max(0, Math.min((int) (cx - s / 2f), b.getWidth() - s)), t = Math.max(0, Math.min((int) (cy - s / 2f), b.getHeight() - s));
        return jpeg(Bitmap.createScaledBitmap(Bitmap.createBitmap(b, l, t, s, s), 200, 200, true), 92);
    }
}
