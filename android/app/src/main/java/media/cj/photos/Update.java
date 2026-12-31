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
import android.os.SystemClock;
import android.util.Log;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

/**
 * Keeps the app up to date by itself, so it only ever has to be installed once.
 *
 * version.json at HOME says what's newest: {code, version, sha256, notes, home?}. "home" lets a later release move to another
 * address. A newer one is downloaded over Wi-Fi, checked against its SHA-256, and installed while the app isn't on screen.
 * Android itself refuses anything not signed with this app's own key. Nothing about the person or their photos is sent.
 *
 * On his real phone the first updates never arrived (0.2.1, Dec 31 2026), and nothing said so. So now a download carries on from
 * where it stopped, a job finishes it when the app is closed or Android ends it, and Home says how far it is and what's in the way.
 *
 * It runs from a daily job as well as when the app opens, so a release that broke the screens could still be replaced.
 */
final class Update {
    static volatile Intent confirm;            // Android wants a yes for this one: MainActivity shows a card
    static volatile boolean onScreen;
    static volatile BooleanSupplier held = () -> false;    // he's in the middle of something: a video, or picking a photo in another app
    static volatile Consumer<JSONObject> tell = o -> { };  // null: something changed, else {pct}
    private static volatile String state = "";             // look, get, wifi, retry, full, bad, none
    private static volatile long got, total, sent, tapped;   // tapped: when he tapped Update, until Android has answered
    private static final int DAILY = 3, SOON = 2;
    private static final String TAG = "DadsPhotos";
    private static final Object ONE = new Object();

    private Update() { }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("update", Context.MODE_PRIVATE); }
    private static File file(Context c) { return new File(c.getFilesDir(), "update.apk"); }
    static boolean allowed(Context c) { return c.getPackageManager().canRequestPackageInstalls(); }
    static int ready(Context c) { int n = prefs(c).getInt("ready", 0); return n > BuildConfig.VERSION_CODE && file(c).exists() ? n : 0; }
    private static boolean wanted(Context c) { return prefs(c).getInt("want", 0) > BuildConfig.VERSION_CODE; }
    private static boolean ask(Context c) { return ready(c) > 0 && (confirm != null || Build.VERSION.SDK_INT < 31 || prefs(c).getInt("ask", 0) == ready(c)); }
    private static void now(String s) { boolean same = s.equals(state); state = s; if (!same) tell.accept(null); }

    /** For Home. ready: it only has to go in. ask: Android wants a tap for it. stuck: it has been waiting for more than a day. */
    static JSONObject status(Context c) {
        SharedPreferences p = prefs(c);
        try {
            return new JSONObject().put("version", Screens.version(c)).put("screens", Screens.waitingName(c)).put("allowed", allowed(c)).put("ready", ready(c) > 0).put("ask", ask(c))
                    .put("next", wanted(c) ? p.getString("next", "") : "").put("state", state).put("pct", pct()).put("mb", total >> 20)
                    .put("full", p.getBoolean("full", false)).put("going", going()).put("trouble", p.getString("trouble", "")).put("stuck", wanted(c) && System.currentTimeMillis() - p.getLong("since", Long.MAX_VALUE) > 24 * 3600_000L);
        } catch (JSONException e) { return new JSONObject(); }
    }
    private static int pct() { return total > 0 ? (int) (got * 100 / total) : 0; }

    static void daily(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        js.cancel(1);                          // the one before 0.5.1, which a restart of the phone forgot
        if (js.getPendingJob(DAILY) == null) js.schedule(new JobInfo.Builder(DAILY, new ComponentName(c, Job.class)).setPeriodic(12 * 3600_000L)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_UNMETERED).setPersisted(true).build());
    }

    /** A new version is known but not in yet: finish it even if the app is closed. */
    static void soon(Context c) {
        if (!wanted(c)) return;
        int net = ready(c) > 0 ? JobInfo.NETWORK_TYPE_NONE : JobInfo.NETWORK_TYPE_UNMETERED;
        JobScheduler js = c.getSystemService(JobScheduler.class);
        JobInfo is = js.getPendingJob(SOON);
        if (is != null && is.getNetworkType() == net) return;
        js.schedule(new JobInfo.Builder(SOON, new ComponentName(c, Job.class)).setMinimumLatency(10_000).setRequiredNetworkType(net)
                .setBackoffCriteria(60_000, JobInfo.BACKOFF_POLICY_EXPONENTIAL).setPersisted(true).build());
    }

    /** Someone tapped the button. */
    static void check(Context c, boolean anyNetwork) { if (!state.equals("get")) now("look"); fetch(c, anyNetwork); }

    /** Looks for a newer version and downloads it. True when one is ready to install. */
    static boolean fetch(Context c, boolean anyNetwork) {
        synchronized (ONE) {
            if (ready(c) == 0 && file(c).exists()) file(c).delete();
            new File(c.getFilesDir(), "update.part").delete();          // from before 0.5.1
            try {
                String home = prefs(c).getString("home", BuildConfig.HOME);
                JSONObject v = new JSONObject(new String(bytes(home + "version.json"), StandardCharsets.UTF_8));
                String moved = v.optString("home");
                if (moved.startsWith("https://") && moved.endsWith("/")) prefs(c).edit().putString("home", moved).apply();
                int code = v.getInt("code");
                JSONObject sc = v.optJSONObject("screens");
                if (sc != null && code > BuildConfig.VERSION_CODE && sc.getInt("needs") <= BuildConfig.VERSION_CODE) return screens(c, home, code, v.optString("version"), sc);
                File part = new File(c.getFilesDir(), "update-" + code + ".part");
                File[] old = c.getFilesDir().listFiles((d, n) -> n.startsWith("update-") && n.endsWith(".part") && !n.equals(part.getName()));
                if (old != null) for (File f : old) f.delete();
                if (code <= BuildConfig.VERSION_CODE) { part.delete(); now("none"); return false; }
                if (prefs(c).getInt("want", 0) != code) prefs(c).edit().putInt("want", code).putLong("since", System.currentTimeMillis()).putString("next", v.optString("version")).putBoolean("full", false).commit();
                if (ready(c) == code) { now(""); return true; }
                String sha = v.getString("sha256");
                if (sha.equals(prefs(c).getString("bad", "")) && System.currentTimeMillis() - prefs(c).getLong("badat", 0) < 20 * 3600_000L && !state.equals("look")) { now("bad"); return false; }
                soon(c);
                download(c, home + v.optString("apk", "dads-photos.apk"), part, anyNetwork);
                if (!sha(part).equalsIgnoreCase(sha)) { part.delete(); prefs(c).edit().putString("bad", sha).putLong("badat", System.currentTimeMillis()).commit(); Log.w(TAG, "update: the download didn't match"); now("bad"); return false; }
                file(c).delete();
                if (!part.renameTo(file(c))) { now("retry"); return false; }
                confirm = null;
                prefs(c).edit().putInt("ready", code).remove("ask").remove("trouble").apply();
                Log.i(TAG, "update " + code + " is ready");
                now("");
                return true;
            } catch (Wait e) { Log.i(TAG, "update waits: " + e.getMessage()); now(e.getMessage());
            } catch (Exception e) { Log.i(TAG, "update check: " + e); now("retry"); }
            return ready(c) > 0;
        }
    }

    /** Only the screens changed, so the app needn't be installed again. They're small enough for any connection. */
    private static boolean screens(Context c, String home, int code, String version, JSONObject sc) throws Exception {
        if (code > Screens.code() && code != Screens.waiting(c) && !Screens.refused(c, code)) {
            byte[] zip = bytes(home + sc.optString("file", "screens.zip"));
            Screens.keep(c, code, version, zip, sc.getString("signature"));
        }
        file(c).delete();                                              // an older whole app that was waiting isn't needed any more
        prefs(c).edit().remove("ready").remove("ask").remove("want").apply();
        state = "none";
        tell.accept(null);
        return false;
    }

    private static class Wait extends Exception { Wait(String s) { super(s); } }

    /** Into part, carrying on from what's already there. Gives up after three tries in a row that brought nothing. */
    private static void download(Context c, String url, File part, boolean anyNetwork) throws Exception {
        for (int misses = 0; ; ) {
            if (!anyNetwork && c.getSystemService(ConnectivityManager.class).isActiveNetworkMetered()) throw new Wait("wifi");
            long had = part.length();
            HttpURLConnection h = null;
            try {
                h = (HttpURLConnection) new URL(url).openConnection();
                h.setConnectTimeout(15000);
                h.setReadTimeout(30000);
                h.setUseCaches(false);
                h.setRequestProperty("Accept-Encoding", "identity");
                if (had > 0) h.setRequestProperty("Range", "bytes=" + had + "-");
                int a = h.getResponseCode();
                if (a == 416) return;                                   // nothing after what we have: the check that follows decides
                if (a != 200 && a != 206) throw new IOException("answered " + a);
                boolean on = a == 206 && String.valueOf(h.getHeaderField("Content-Range")).startsWith("bytes " + had + "-");
                if (a == 206 && !on) { part.delete(); throw new IOException("sent another part"); }
                got = on ? had : 0;
                long len = h.getContentLengthLong();
                total = len < 0 ? 0 : got + len;
                if (part.getParentFile().getUsableSpace() < len + total + 50_000_000L) throw new Wait("full");     // the rest, and the phone's own copy
                Log.i(TAG, "update from " + got + " of " + total);
                now("get");
                int said = pct();
                try (InputStream i = h.getInputStream(); OutputStream o = new FileOutputStream(part, on)) {
                    byte[] b = new byte[65536];
                    for (int n; (n = i.read(b)) > 0; ) {
                        o.write(b, 0, n);
                        got += n;
                        if (pct() > said) { said = pct(); tell.accept(new JSONObject().put("pct", said)); }
                    }
                }
                if (total > 0 && part.length() < total) throw new IOException("cut short");
                return;
            } catch (IOException e) {
                misses = part.length() > had ? 0 : misses + 1;
                Log.i(TAG, "update stopped at " + part.length() + ": " + e);
                if (misses >= 3) throw e;
                Thread.sleep(3000L * (misses + 1));
            } finally { if (h != null) h.disconnect(); }
        }
    }

    private static String sha(File f) throws Exception {
        MessageDigest d = MessageDigest.getInstance("SHA-256");
        try (InputStream i = new FileInputStream(f)) { byte[] b = new byte[65536]; for (int n; (n = i.read(b)) > 0; ) d.update(b, 0, n); }
        StringBuilder s = new StringBuilder();
        for (byte x : d.digest()) s.append(String.format("%02x", x));
        return s.toString();
    }

    /** Installs what's ready, by itself. If Android wanted a tap for it, that's left to the card on Home, and tried again a day later. */
    static void quietly(Context c) {
        SharedPreferences p = prefs(c);
        if (sent > 0 && SystemClock.elapsedRealtime() - sent < 180_000) return;       // it's going in right now: starting again would undo that
        if (p.getInt("ask", 0) == ready(c) && System.currentTimeMillis() - p.getLong("asked", 0) < 20 * 3600_000L) return;
        install(c, false);
    }

    static boolean going() { return tapped > 0 && SystemClock.elapsedRealtime() - tapped < 90_000; }

    /** He tapped Update. Android then shows its own box and its own progress, the same as installing by hand, which worked on his phone
     *  when a quiet install from a tap did nothing he could see (Dec 31 2026). More taps while it's going change nothing. */
    static void byHand(Context c, Consumer<Intent> show) {
        synchronized (Update.class) { if (going()) return; tapped = SystemClock.elapsedRealtime(); }
        tell.accept(null);
        install(c, true);
        while (going()) {
            Intent q = confirm;
            if (q != null) { confirm = null; tapped = 0; show.accept(q); return; }
            SystemClock.sleep(300);
        }
        if (tapped > 0) { tapped = 0; trouble(c, "Android didn’t answer"); needsTap(c, false); }
    }
    private static void trouble(Context c, String s) { prefs(c).edit().putString("trouble", s).apply(); }

    /** On Android 12 and later this normally needs no tap. asking: have Android ask him instead. */
    private static void install(Context c, boolean asking) {
        if (ready(c) == 0 || !allowed(c)) { tapped = 0; return; }
        synchronized (ONE) {
            PackageInstaller pi = c.getPackageManager().getPackageInstaller();
            try {
                for (PackageInstaller.SessionInfo s : pi.getMySessions()) try { pi.abandonSession(s.getSessionId()); } catch (Exception ignored) { }
                confirm = null;
                PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                p.setAppPackageName(c.getPackageName());
                if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(asking ? PackageInstaller.SessionParams.USER_ACTION_REQUIRED : PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                int id = pi.createSession(p);
                try (PackageInstaller.Session s = pi.openSession(id)) {
                    try (InputStream i = new FileInputStream(file(c)); OutputStream o = s.openWrite("app", 0, file(c).length())) { i.transferTo(o); s.fsync(o); }
                    sent = SystemClock.elapsedRealtime();
                    s.commit(PendingIntent.getBroadcast(c, id, new Intent(c, Done.class), PendingIntent.FLAG_UPDATE_CURRENT
                            | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
                }
            } catch (Exception e) { Log.w(TAG, "update install", e); tapped = 0; trouble(c, String.valueOf(e.getMessage())); needsTap(c, e instanceof IOException); }
        }
    }

    /** It couldn't go in by itself. The file is fine (its SHA-256 matched), so it stays, and Home offers a button. */
    private static void needsTap(Context c, boolean full) {
        sent = 0;
        prefs(c).edit().putInt("ask", ready(c)).putLong("asked", System.currentTimeMillis()).putBoolean("full", full).commit();
        tell.accept(null);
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
            if (s == PackageInstaller.STATUS_SUCCESS) return;
            if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) confirm = i.getParcelableExtra(Intent.EXTRA_INTENT);
            else { tapped = 0; trouble(c, s == PackageInstaller.STATUS_FAILURE_ABORTED ? "" : s + " " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)); }
            needsTap(c, s == PackageInstaller.STATUS_FAILURE_STORAGE);
        }
    }

    /** Twice a day on Wi-Fi, whether or not the app has been opened, and soon after when a new version isn't in yet. */
    public static class Job extends JobService {
        @Override public boolean onStartJob(JobParameters p) {
            new Thread(() -> {
                boolean go = fetch(this, false), busy = onScreen || held.getAsBoolean();
                if (go && !busy) quietly(this);
                else if (go && p.getJobId() == DAILY) soon(this);
                jobFinished(p, p.getJobId() == SOON && wanted(this) && !state.equals("bad") && (go ? busy : true));
            }).start();
            return true;
        }
        @Override public boolean onStopJob(JobParameters p) { return p.getJobId() == SOON; }     // Android ran out of patience: carry on later from here
    }
}
