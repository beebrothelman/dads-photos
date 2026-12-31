package media.cj.photos;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.util.Base64;
import android.util.Log;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.PublicKey;
import java.security.cert.CertificateFactory;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Most changes are only to the screens, so those come on their own: a small file, there the next time the app opens, with nothing
 * for Android to install (Jason, Dec 31 2026: "very confusing", next to C&J Media, which works like that).
 *
 * The screens can ask for photos to be deleted, so they're trusted only when signed with this app's own key, the one Android checks
 * the app itself with. New ones are on trial until they have started once. If they don't, the last good ones come back by themselves.
 */
final class Screens {
    static final List<String> FILES = List.of("index.html", "app.js", "remix.js", "erase.js");      // everything else stays in the app
    private static final String TAG = "DadsPhotos";
    private static final int MOST = 5_000_000;

    private Screens() { }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("screens", Context.MODE_PRIVATE); }
    private static File dir(Context c, int code) { return new File(new File(c.getFilesDir(), "screens"), String.valueOf(code)); }
    private static boolean whole(Context c, int code) { return code > BuildConfig.VERSION_CODE && new File(dir(c, code), "whole").exists(); }

    /** The set in use: 0 for the ones that came inside the app. Chosen when the page loads, so one page never gets files from two sets. */
    private static volatile int now;
    static int code() { return Math.max(now, BuildConfig.VERSION_CODE); }
    static String version(Context c) { return now > 0 ? prefs(c).getString("v" + now, BuildConfig.VERSION_NAME) : BuildConfig.VERSION_NAME; }
    /** A newer set is here and waits for the page to load again. */
    static int waiting(Context c) { int n = prefs(c).getInt("next", 0); return n > code() && whole(c, n) ? n : 0; }
    static String waitingName(Context c) { return prefs(c).getString("v" + waiting(c), ""); }
    static boolean refused(Context c, int code) { return prefs(c).getInt("bad", 0) == code; }

    /** Just before the page loads: which set to use. */
    static synchronized void choose(Context c) {
        SharedPreferences p = prefs(c);
        int next = p.getInt("next", 0), good = p.getInt("good", 0);
        if (whole(c, next) && next != good) {
            int tries = p.getInt("tries", 0);
            if (tries < 2) { p.edit().putInt("tries", tries + 1).commit(); now = next; Log.i(TAG, "screens " + next + " on trial"); return; }
            back(c);
            return;
        }
        now = whole(c, good) ? good : 0;
        tidy(c);
    }
    static boolean trial(Context c) { return now > 0 && now != prefs(c).getInt("good", 0); }

    /** The page says it has started. */
    static synchronized void started(Context c) {
        if (trial(c)) { prefs(c).edit().putInt("good", now).remove("tries").commit(); Log.i(TAG, "screens " + now + " are good"); tidy(c); }
        else Log.i(TAG, "screens " + code() + " started");
    }

    /** They didn't start: the last good ones again, and never these. */
    static synchronized void back(Context c) {
        SharedPreferences p = prefs(c);
        int bad = p.getInt("next", 0), good = p.getInt("good", 0);
        p.edit().putInt("bad", bad).putInt("next", good).remove("tries").commit();
        now = whole(c, good) ? good : 0;
        Log.w(TAG, "screens " + bad + " didn't start, so " + code() + " again");
        tidy(c);
    }

    static InputStream open(Context c, String file) throws IOException {
        return now > 0 && FILES.contains(file) ? new FileInputStream(new File(dir(c, now), file)) : c.getAssets().open("ui/" + file);
    }

    /** Checks the signature, then puts them by for the next time the page loads. */
    static synchronized void keep(Context c, int code, String version, byte[] zip, String signature) throws Exception {
        if (!ours(c, zip, Base64.decode(signature, Base64.DEFAULT))) throw new SecurityException("screens " + code + " aren't signed with this app's key");
        File d = dir(c, code);
        wipe(d);
        if (!d.mkdirs()) throw new IOException("no room for the screens");
        Set<String> got = new HashSet<>();
        try (ZipInputStream z = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (ZipEntry e; (e = z.getNextEntry()) != null; ) {
                if (!FILES.contains(e.getName())) throw new IOException("didn't expect " + e.getName());
                ByteArrayOutputStream o = new ByteArrayOutputStream();
                byte[] b = new byte[16384];
                for (int n; (n = z.read(b)) > 0; ) { o.write(b, 0, n); if (o.size() > MOST) throw new IOException("too big"); }
                write(new File(d, e.getName()), o.toByteArray());
                got.add(e.getName());
            }
        }
        if (got.size() != FILES.size()) throw new IOException("only " + got);
        write(new File(d, "whole"), new byte[0]);
        prefs(c).edit().putInt("next", code).putString("v" + code, version).remove("tries").commit();
        Log.i(TAG, "screens " + code + " are here");
    }

    private static boolean ours(Context c, byte[] what, byte[] signature) throws Exception {
        Signature[] all = c.getPackageManager().getPackageInfo(c.getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES).signingInfo.getApkContentsSigners();
        if (all.length != 1) return false;
        PublicKey k = CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(all[0].toByteArray())).getPublicKey();
        java.security.Signature s = java.security.Signature.getInstance("SHA256with" + (k.getAlgorithm().equals("RSA") ? "RSA" : "ECDSA"));
        s.initVerify(k);
        s.update(what);
        try { return s.verify(signature); } catch (java.security.SignatureException e) { return false; }
    }

    private static void write(File f, byte[] b) throws IOException { try (FileOutputStream o = new FileOutputStream(f)) { o.write(b); o.getFD().sync(); } }
    private static void wipe(File d) { File[] l = d.listFiles(); if (l != null) for (File f : l) f.delete(); d.delete(); }
    private static void tidy(Context c) {
        SharedPreferences p = prefs(c);
        File[] l = new File(c.getFilesDir(), "screens").listFiles();
        if (l != null) for (File d : l) if (!d.getName().equals(String.valueOf(p.getInt("good", 0))) && !d.getName().equals(String.valueOf(p.getInt("next", 0))) && !d.getName().equals(String.valueOf(now))) wipe(d);
    }
}
