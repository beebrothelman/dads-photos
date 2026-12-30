package media.cj.photos;

import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.net.ConnectivityManager;
import android.os.Build;
import android.util.Log;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * Keeps the app up to date by itself, so it only ever has to be installed once.
 *
 * version.json at HOME says what's newest: {code, version, sha256, notes, home?}. "home" lets a later release move to another
 * address. A newer one is downloaded over Wi-Fi, checked against its SHA-256, and installed while the app isn't on screen.
 * Android itself refuses anything not signed with this app's own key. Nothing about the person or their photos is sent.
 *
 * It runs from a daily job as well as when the app opens, so a release that broke the screens could still be replaced.
 */
final class Update {
    static volatile Intent confirm;            // Android wants a yes for this one: MainActivity shows a card
    static volatile boolean onScreen;
    private static final String TAG = "DadsPhotos";
    private static final Object ONE = new Object();

    private Update() { }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("update", Context.MODE_PRIVATE); }
    private static File file(Context c) { return new File(c.getFilesDir(), "update.apk"); }
    static boolean allowed(Context c) { return c.getPackageManager().canRequestPackageInstalls(); }
    static int ready(Context c) { int n = prefs(c).getInt("ready", 0); return n > BuildConfig.VERSION_CODE && file(c).exists() ? n : 0; }

    static void daily(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js.getPendingJob(1) == null) js.schedule(new JobInfo.Builder(1, new ComponentName(c, Job.class)).setPeriodic(24 * 3600_000L)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_UNMETERED).setPersisted(false).build());
    }

    /** Looks for a newer version and downloads it. True when one is ready to install. */
    static boolean fetch(Context c) {
        synchronized (ONE) {
            if (ready(c) == 0 && file(c).exists()) file(c).delete();
            try {
                String home = prefs(c).getString("home", BuildConfig.HOME);
                JSONObject v = new JSONObject(new String(bytes(home + "version.json"), StandardCharsets.UTF_8));
                String moved = v.optString("home");
                if (moved.startsWith("https://") && moved.endsWith("/")) prefs(c).edit().putString("home", moved).apply();
                int code = v.getInt("code");
                if (code <= BuildConfig.VERSION_CODE) return false;
                if (ready(c) == code) return true;
                ConnectivityManager cm = c.getSystemService(ConnectivityManager.class);
                if (cm.isActiveNetworkMetered()) { Log.i(TAG, "update " + code + " waits for Wi-Fi"); return false; }
                File part = new File(c.getFilesDir(), "update.part");
                MessageDigest d = MessageDigest.getInstance("SHA-256");
                HttpURLConnection h = open(home + v.optString("apk", "dads-photos.apk"));
                try (InputStream i = h.getInputStream(); OutputStream o = new FileOutputStream(part)) {
                    byte[] b = new byte[65536];
                    for (int n; (n = i.read(b)) > 0; ) { d.update(b, 0, n); o.write(b, 0, n); }
                } finally { h.disconnect(); }
                StringBuilder s = new StringBuilder();
                for (byte x : d.digest()) s.append(String.format("%02x", x));
                if (!s.toString().equalsIgnoreCase(v.getString("sha256"))) { part.delete(); Log.w(TAG, "update: the download didn't match"); return false; }
                file(c).delete();
                if (!part.renameTo(file(c))) return false;
                prefs(c).edit().putInt("ready", code).putString("version", v.optString("version")).apply();
                Log.i(TAG, "update " + code + " is ready");
                return true;
            } catch (Exception e) { Log.i(TAG, "update check: " + e); return ready(c) > 0; }
        }
    }

    /** Installs what's ready. On Android 12 and later this normally needs no tap. */
    static void install(Context c) {
        if (ready(c) == 0 || !allowed(c)) return;
        new Thread(() -> {
            synchronized (ONE) {
                PackageInstaller pi = c.getPackageManager().getPackageInstaller();
                try {
                    for (PackageInstaller.SessionInfo s : pi.getMySessions()) try { pi.abandonSession(s.getSessionId()); } catch (Exception ignored) { }
                    PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                    p.setAppPackageName(c.getPackageName());
                    if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                    int id = pi.createSession(p);
                    try (PackageInstaller.Session s = pi.openSession(id)) {
                        try (InputStream i = new FileInputStream(file(c)); OutputStream o = s.openWrite("app", 0, file(c).length())) { i.transferTo(o); s.fsync(o); }
                        s.commit(PendingIntent.getBroadcast(c, id, new Intent(c, Done.class), PendingIntent.FLAG_UPDATE_CURRENT
                                | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
                    }
                } catch (Exception e) { Log.w(TAG, "update install", e); }
            }
        }).start();
    }

    private static HttpURLConnection open(String url) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(15000);
        h.setReadTimeout(60000);
        h.setUseCaches(false);
        if (h.getResponseCode() != 200) throw new Exception("answered " + h.getResponseCode());
        return h;
    }

    private static byte[] bytes(String url) throws Exception {
        HttpURLConnection h = open(url);
        try (InputStream i = h.getInputStream(); ByteArrayOutputStream o = new ByteArrayOutputStream()) { i.transferTo(o); return o.toByteArray(); } finally { h.disconnect(); }
    }

    /** The installer's answer. */
    public static class Done extends BroadcastReceiver {
        @Override public void onReceive(Context c, Intent i) {
            int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -99);
            Log.i(TAG, "update install answered " + s + " " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) confirm = i.getParcelableExtra(Intent.EXTRA_INTENT);
            else if (s != PackageInstaller.STATUS_SUCCESS && s != PackageInstaller.STATUS_FAILURE_ABORTED) { file(c).delete(); prefs(c).edit().remove("ready").apply(); }   // try a fresh copy next time
        }
    }

    /** Once a day on Wi-Fi, whether or not the app has been opened. */
    public static class Job extends JobService {
        @Override public boolean onStartJob(JobParameters p) {
            new Thread(() -> { boolean go = fetch(this); if (go && !onScreen) install(this); jobFinished(p, false); }).start();
            return true;
        }
        @Override public boolean onStopJob(JobParameters p) { return false; }
    }
}
