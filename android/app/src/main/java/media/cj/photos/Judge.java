package media.cj.photos;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.graphics.Bitmap;

import org.tensorflow.lite.Interpreter;

import java.io.FileInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.channels.FileChannel;
import java.util.HashMap;
import java.util.Map;

/**
 * Two questions about a photo, answered on the phone (assets/models/README.md): what is it of, so shots of one thing from different
 * sides can be put together, and how good does it look, by the ratings of thousands of people. Use it from one thread.
 */
final class Judge {
    static final int SIDE = 224;
    private final Context ctx;
    private Interpreter subject, rating;

    static final class Said { byte[] what; float rating, light; }

    Judge(Context c) { ctx = c.getApplicationContext(); }

    private Interpreter open(String name) throws IOException {
        try (AssetFileDescriptor a = ctx.getAssets().openFd("models/" + name); FileInputStream i = new FileInputStream(a.getFileDescriptor())) {
            return new Interpreter(i.getChannel().map(FileChannel.MapMode.READ_ONLY, a.getStartOffset(), a.getDeclaredLength()), new Interpreter.Options().setNumThreads(2));
        }
    }

    Said of(Bitmap b) throws IOException {
        if (subject == null) subject = open("subject.tflite");
        if (rating == null) rating = open("rating.tflite");
        Bitmap s = Bitmap.createScaledBitmap(b, SIDE, SIDE, true);
        int[] px = new int[SIDE * SIDE];
        s.getPixels(px, 0, SIDE, 0, 0, SIDE, SIDE);
        ByteBuffer u = ByteBuffer.allocateDirect(px.length * 3), f = ByteBuffer.allocateDirect(px.length * 12).order(ByteOrder.nativeOrder());
        long sum = 0;
        int dark = 0, burnt = 0;
        for (int p : px) {
            int r = (p >> 16) & 255, g = (p >> 8) & 255, l = p & 255, y = (r * 3 + g * 6 + l) / 10;
            u.put((byte) r).put((byte) g).put((byte) l);
            f.putFloat(r / 127.5f - 1).putFloat(g / 127.5f - 1).putFloat(l / 127.5f - 1);
            sum += y;
            if (y < 14) dark++;
            if (y > 248) burnt++;
        }
        u.rewind(); f.rewind();
        Said o = new Said();
        ByteBuffer w = ByteBuffer.allocateDirect(subject.getOutputTensor(0).numBytes());
        subject.run(u, w);
        o.what = new byte[w.capacity()];
        w.rewind(); w.get(o.what);
        Map<Integer, Object> out = new HashMap<>();
        ByteBuffer one = null;
        for (int i = 0; i < rating.getOutputTensorCount(); i++) {
            ByteBuffer t = ByteBuffer.allocateDirect(rating.getOutputTensor(i).numBytes()).order(ByteOrder.nativeOrder());
            if (t.capacity() == 4) one = t;
            out.put(i, t);
        }
        rating.runForMultipleInputsOutputs(new Object[]{f}, out);
        if (one != null) { one.rewind(); o.rating = one.getFloat(); }
        // Light: neither gloomy nor washed out, with little lost to pure black or white.
        double mean = sum / (double) px.length, lost = (Math.max(0, dark / (double) px.length - 0.12) + 1.5 * Math.max(0, burnt / (double) px.length - 0.04)) * 1.6;
        o.light = (float) Math.max(0, Math.min(1, 1 - Math.max(0, Math.abs(mean - 122) - 38) / 70 - lost));
        return o;
    }

    /** 0 to 100: how alike two photos' subjects are. */
    static int alike(byte[] a, byte[] b) {
        if (a == null || b == null || a.length != b.length) return 0;
        long ab = 0, aa = 0, bb = 0;
        for (int i = 0; i < a.length; i++) { int x = a[i] & 255, y = b[i] & 255; ab += (long) x * y; aa += (long) x * x; bb += (long) y * y; }
        return aa == 0 || bb == 0 ? 0 : (int) Math.round(100 * ab / Math.sqrt((double) aa * bb));
    }
}
