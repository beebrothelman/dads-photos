package media.cj.photos;

import android.Manifest;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.Context;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.ExifInterface;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/** The app's one screen. The pages are in assets/ui; everything they ask the phone for goes through Phone, below. */
public class MainActivity extends Activity {
    static final String HOME = "https://photos.cj.local/ui/index.html";
    private static final int ASK_PHOTOS = 1, PICK_SONG = 2, HEAR = 3;
    private WebView web;
    private Pics pics;
    private Cloud cloud;
    private Desk desk;
    private Look look;
    private Film film;
    private MediaPlayer music;
    private final ExecutorService work = Executors.newSingleThreadExecutor();
    private final Map<Integer, Runnable[]> waiting = new HashMap<>();
    private int nextAsk = 100;

    @Override protected void onCreate(Bundle s) {
        super.onCreate(s);
        cloud = new Cloud(this);
        desk = new Desk(this);
        pics = new Pics(this, cloud);
        look = new Look(this, pics, cloud);
        film = new Film(this, pics);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0C1322);
        WebSettings w = web.getSettings();
        w.setJavaScriptEnabled(true);
        w.setDomStorageEnabled(true);
        w.setAllowFileAccess(false);
        w.setAllowContentAccess(false);
        w.setMediaPlaybackRequiresUserGesture(false);
        w.setBlockNetworkLoads(true);            // the pages can't reach the internet at all; only Update.java, Cloud.java and Desk.java go online
        web.setWebViewClient(new Pages());
        web.addJavascriptInterface(new Phone(), "Phone");
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        setContentView(web);
        openScreens();
        if (s == null) signedIn(getIntent());
    }

    /** Back from Microsoft's sign-in page. */
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); signedIn(i); }
    private void signedIn(Intent i) {
        Uri u = i == null ? null : i.getData();
        if (u == null || !"media.cj.photos".equals(u.getScheme())) return;
        i.setData(null);
        if ("report".equals(u.getHost())) { if (desk.offer(u)) tell("desk", obj("offer", desk.host())); return; }
        new Thread(() -> {
            String sorry = cloud.cameBack(u);
            if (sorry.equals("old")) return;
            tell("cloudin", obj("ok", sorry.isEmpty(), "sorry", sorry.equals("no") ? "" : sorry));
            if (sorry.isEmpty()) cloud.sync(o -> tell("cloud", o));
        }).start();
    }

    @Override protected void onDestroy() { Update.tell = o -> { }; Update.held = () -> false; look.stop(); film.stop(); quiet(); web.destroy(); super.onDestroy(); }
    private volatile long left;
    private volatile boolean elsewhere;                   // we opened another app or a phone screen, and he's coming back
    /** Loads the page, with newer screens if some have come. If they haven't started after a while on screen, the last good ones come back. */
    private void openScreens() {
        Screens.choose(this);
        web.clearCache(false);
        web.loadUrl(HOME);
        if (Screens.trial(this)) watch(Screens.code(), 0);
    }
    private void watch(int code, int seconds) {
        web.postDelayed(() -> {
            if (Screens.code() != code || !Screens.trial(this)) return;
            int s = Update.onScreen ? seconds + 5 : seconds;
            if (s < 45) { watch(code, s); return; }
            Screens.back(this);
            openScreens();
        }, 5000);
    }

    @Override protected void onStart() {
        super.onStart();
        // Away for a while, and in the middle of nothing: a good moment for new screens.
        if (left > 0 && SystemClock.elapsedRealtime() - left > 5 * 60_000L && !film.busy() && waiting.isEmpty() && !elsewhere && Screens.waiting(this) > 0) web.evaluateJavascript("window.idle ? idle() : true", v -> { if (!"false".equals(v)) openScreens(); });
        Update.onScreen = true;
        elsewhere = false;
        Update.daily(this);
        Update.tell = o -> tell("update", o);
        Update.held = () -> film.busy() || (elsewhere || !waiting.isEmpty()) && SystemClock.elapsedRealtime() - left < 30 * 60_000L;
        new Thread(() -> Update.fetch(getApplicationContext(), false)).start();
    }

    @Override public void startActivity(Intent i) { elsewhere = true; super.startActivity(i); }
    @Override public void startActivityForResult(Intent i, int code, Bundle b) { elsewhere = true; super.startActivityForResult(i, code, b); }

    @Override protected void onStop() { super.onStop();
        Update.onScreen = false;
        left = SystemClock.elapsedRealtime();
        Update.soon(getApplicationContext());    // if the phone puts the app to sleep first, or the download isn't done
        // An update installs a few seconds after he leaves, never while he's using the app, picking something or making a video.
        if (!isChangingConfigurations()) web.postDelayed(() -> { if (!Update.onScreen && !Update.held.getAsBoolean()) new Thread(() -> Update.quietly(getApplicationContext())).start(); }, 4000);
 if (music != null && music.isPlaying()) { music.pause(); tell("stopped", null); } }
    @Override protected void onRestart() { super.onRestart(); tell("back", null); }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.goBack ? goBack() : false", v -> { if (!"true".equals(v)) moveTaskToBack(true); });
    }

    /** Sends something to the page. */
    private void tell(String what, Object data) {
        String js = "window.fromPhone && fromPhone(" + JSONObject.quote(what) + "," + (data == null ? "null" : data.toString().replace("\u2028", " ").replace("\u2029", " ")) + ")";
        runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(js, null); });
    }

    private static JSONObject obj(Object... kv) {
        JSONObject o = new JSONObject();
        try { for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); } catch (JSONException ignored) { }
        return o;
    }

    /** Serves the app's own pages, the phone's photos and, for ids below zero, OneDrive's. The pages themselves can't reach the internet. */
    private class Pages extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !"photos.cj.local".equals(r.getUrl().getHost()); }

        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            List<String> p = u.getPathSegments();
            if (!"photos.cj.local".equals(u.getHost()) || p.size() < 2) return no();
            if (!"ui".equals(p.get(0)) && p.get(1).startsWith("-")) return later(p);
            try {
                switch (p.get(0)) {
                    case "report": return ok("image/jpeg", new java.io.FileInputStream(Report.file(MainActivity.this)), false);
                    case "ui": {
                        String path = String.join("/", p);
                        return ok(type(path), Screens.open(MainActivity.this, path.substring(3)), false);
                    }
                    default: { byte[] b = picture(p); if (b != null) return photo(b); }
                }
            } catch (Throwable e) { Log.w("DadsPhotos", "can't open " + u.getPath() + ": " + e); }
            return no();
        }

        private byte[] picture(List<String> p) throws IOException {
            long id = Long.parseLong(p.get(1));
            switch (p.get(0)) {
                case "t": return pics.thumb(id);
                case "s": return Pics.jpeg(pics.load(id, 24), 90);      // tiny: stretched, it looks blurred
                case "p": return Pics.jpeg(pics.load(id, 1600), 88);
                case "full": return Pics.jpeg(pics.load(id, 4096), 95);
                case "face": return pics.face(id, f(p, 2), f(p, 3), f(p, 4), f(p, 5));
            }
            return null;
        }
        /** OneDrive pictures take a moment, so several are fetched at once and the page waits for each one by itself. */
        private WebResourceResponse later(List<String> p) {
            Future<byte[]> f = cloud.show.submit(() -> picture(p));
            return ok("image/jpeg", new InputStream() {
                private InputStream in;
                private InputStream in() throws IOException {
                    if (in == null) try { byte[] b = f.get(); if (b == null) throw new IOException("nothing there"); in = new ByteArrayInputStream(b); }
                    catch (ExecutionException | InterruptedException e) { Log.i("DadsPhotos", "onedrive picture: " + e.getCause()); throw new IOException(e); }
                    return in;
                }
                @Override public int read() throws IOException { return in().read(); }
                @Override public int read(byte[] b, int o, int n) throws IOException { return in().read(b, o, n); }
            }, true);
        }

        private float f(List<String> p, int i) { return Float.parseFloat(p.get(i)); }
        private WebResourceResponse photo(byte[] b) { return ok("image/jpeg", new ByteArrayInputStream(b), true); }
        private WebResourceResponse no() { return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<>(), new ByteArrayInputStream(new byte[0])); }
        private WebResourceResponse ok(String type, java.io.InputStream in, boolean cache) {
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", cache ? "max-age=3600" : "no-store");
            boolean text = type.startsWith("text") || type.contains("json");
            return new WebResourceResponse(type, text ? "utf-8" : null, 200, "OK", h, in);
        }
        private String type(String p) {
            return p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".json") ? "application/json"
                    : p.endsWith(".woff2") ? "font/woff2" : p.endsWith(".png") ? "image/png" : "application/octet-stream";
        }
    }

    private boolean has(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    /** all, some (Android 14 lets a person pick only some photos) or none. */
    private String access() {
        if (Build.VERSION.SDK_INT < 33) return has(Manifest.permission.READ_EXTERNAL_STORAGE) ? "all" : "none";
        if (has(Manifest.permission.READ_MEDIA_IMAGES)) return "all";
        return Build.VERSION.SDK_INT >= 34 && has("android.permission.READ_MEDIA_VISUAL_USER_SELECTED") ? "some" : "none";
    }

    @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) { if (code == ASK_PHOTOS) tell("access", JSONObject.quote(access())); }

    @Override protected void onActivityResult(int code, int result, Intent d) {
        super.onActivityResult(code, result, d);
        Runnable[] w = waiting.remove(code);
        if (w != null) { (result == RESULT_OK ? w[0] : w[1]).run(); return; }
        if (code == PICK_SONG && result == RESULT_OK && d != null && d.getData() != null) {
            Uri u = d.getData();
            try { getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (SecurityException ignored) { }
            String name = "Your song";
            try (android.database.Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                if (c != null && c.moveToFirst() && !c.isNull(0)) name = c.getString(0).replaceAll("\\.[A-Za-z0-9]{2,4}$", "");
            } catch (Exception ignored) { }
            tell("song", obj("uri", u.toString(), "name", name));
        }
        if (code == HEAR && result == RESULT_OK && d != null) {
            ArrayList<String> t = d.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (t != null && !t.isEmpty()) tell("heard", JSONObject.quote(t.get(0)));
        }
    }

    /** Android shows its own "allow this?" box for changes to photos, unless the person switched that off for this app. */
    private void ask(PendingIntent p, Runnable yes, Runnable no) {
        runOnUiThread(() -> {
            int code = nextAsk++;
            waiting.put(code, new Runnable[]{yes, no});
            try { startIntentSenderForResult(p.getIntentSender(), code, null, 0, 0, 0); } catch (Exception e) { waiting.remove(code); no.run(); }
        });
    }

    private static List<Uri> uris(long[] ids) { List<Uri> l = new ArrayList<>(); for (long i : ids) l.add(Pics.uri(i)); return l; }
    private static long[] ids(String json) throws JSONException { JSONArray a = new JSONArray(json); long[] r = new long[a.length()]; for (int i = 0; i < r.length; i++) r[i] = a.getLong(i); return r; }
    private void quiet() { if (music != null) { try { music.release(); } catch (Exception ignored) { } music = null; } }
    private void go(Intent i, String sorry) { runOnUiThread(() -> { try { startActivity(i); } catch (Exception e) { tell("sorry", JSONObject.quote(sorry)); } }); }

    /** What the pages can ask the phone to do. */
    public class Phone {
        private File mine() { return new File(getFilesDir(), "mine.json"); }

        @JavascriptInterface public String access() { return MainActivity.this.access(); }
        @JavascriptInterface public void askAccess() {
            String where = Manifest.permission.ACCESS_MEDIA_LOCATION;      // Android wants this before it lets an app move photos without asking
            runOnUiThread(() -> requestPermissions(Build.VERSION.SDK_INT >= 34 ? new String[]{Manifest.permission.READ_MEDIA_IMAGES, "android.permission.READ_MEDIA_VISUAL_USER_SELECTED", where}
                    : Build.VERSION.SDK_INT == 33 ? new String[]{Manifest.permission.READ_MEDIA_IMAGES, where} : new String[]{Manifest.permission.READ_EXTERNAL_STORAGE, where}, ASK_PHOTOS));
        }
        /** {version, allowed: may update itself, ready: a new version waits, ask: Android wants a tap for it} */
        @JavascriptInterface public String update() { return Update.status(getApplicationContext()).toString(); }
        @JavascriptInterface public void started() { Screens.started(getApplicationContext()); }
        /** He tapped the button to use the new screens now. */
        @JavascriptInterface public void newScreens() { runOnUiThread(MainActivity.this::openScreens); }
        /** Look now, or carry on now. any: also over mobile data, because he tapped a button that said so. */
        @JavascriptInterface public void getUpdate(boolean any) { new Thread(() -> Update.check(getApplicationContext(), any)).start(); }
        @JavascriptInterface public void letUpdate() { go(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())), "Couldn't open that setting."); }
        @JavascriptInterface public void updateNow() {
            if (!Update.allowed(getApplicationContext())) { letUpdate(); return; }          // it can't go in without this, so take him to the switch
            new Thread(() -> Update.byHand(getApplicationContext(), q -> go(q, "Couldn't start the update."))).start();
        }
        @JavascriptInterface public void appSettings() { go(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())), "Couldn't open Settings."); }
        @JavascriptInterface public boolean quick() { return Build.VERSION.SDK_INT >= 31 && MediaStore.canManageMedia(MainActivity.this); }
        @JavascriptInterface public boolean canQuick() { return Build.VERSION.SDK_INT >= 31; }
        @JavascriptInterface public void askQuick() { if (Build.VERSION.SDK_INT >= 31) go(new Intent(Settings.ACTION_REQUEST_MANAGE_MEDIA, Uri.parse("package:" + getPackageName())), "Couldn't open that setting."); }

        @JavascriptInterface public String photos() { try { return pics.list(); } catch (SecurityException e) { return "[]"; } }

        /* OneDrive. Its photos have ids below zero. */
        @JavascriptInterface public String cloud() { return cloud.status(); }
        @JavascriptInterface public String cloudPhotos() { return cloud.list(); }
        @JavascriptInterface public void cloudIn() { go(new Intent(Intent.ACTION_VIEW, cloud.page()).addCategory(Intent.CATEGORY_BROWSABLE), "This phone has no web browser to sign in with."); }
        @JavascriptInterface public void cloudSync() { cloud.sync(o -> tell("cloud", o)); }
        @JavascriptInterface public void cloudOut() { cloud.leave(); }
        /** OneDrive's recycle bin, in or out. "went" lists the ones that really moved. */
        @JavascriptInterface public void cloudBin(String json, boolean in, String token) throws JSONException {
            long[] a = ids(json);
            work.execute(() -> {
                if (in) for (long i : a) pics.keepThumb(i);
                JSONArray went = new JSONArray(cloud.bin(a, in));
                tell("did", obj("token", token, "ok", went.length() == a.length, "went", went));
            });
        }

        @JavascriptInterface public String dates() { return look.dates(); }
        @JavascriptInterface public void readDates(String json) throws JSONException { look.readDates(ids(json), () -> tell("dates", null)); }
        @JavascriptInterface public String looks() { return look.all(); }
        @JavascriptInterface public void look(String json) throws JSONException { 
            look.scan(ids(json), new Look.Seen() {
                public void one(long id, JSONObject v, int done, int total) { tell("look", obj("id", id, "v", v, "done", done, "total", total)); }
                public void away() { tell("away", null); }
            });
        }
        @JavascriptInterface public String same() { return look.same(); }
        @JavascriptInterface public void compare(String json) throws JSONException { look.compare(ids(json), o -> tell("same", o)); }

        /** A picture of the screen as it is now, for a report. It stays here unless he sends it. */
        @JavascriptInterface public void snap() {
            runOnUiThread(() -> {
                boolean ok = false;
                try {
                    android.graphics.Bitmap b = android.graphics.Bitmap.createBitmap(web.getWidth(), web.getHeight(), android.graphics.Bitmap.Config.ARGB_8888);
                    android.graphics.Canvas c = new android.graphics.Canvas(b);
                    c.translate(-web.getScrollX(), -web.getScrollY());
                    web.draw(c);
                    try (FileOutputStream o = new FileOutputStream(Report.file(MainActivity.this))) { b.compress(android.graphics.Bitmap.CompressFormat.JPEG, 85, o); ok = true; }
                } catch (Exception e) { Log.w("DadsPhotos", "snap", e); }
                tell("snapped", ok);
            });
        }
        /** Opens the phone's own share list with the report in it. He picks who gets it; nothing is sent by itself. */
        @JavascriptInterface public void report(String words, boolean picture) {
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, words).putExtra(Intent.EXTRA_SUBJECT, "Dad's Photos: a problem");
            if (picture && Report.file(MainActivity.this).exists()) {
                i.setType("image/jpeg").putExtra(Intent.EXTRA_STREAM, Report.uri()).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                i.setClipData(android.content.ClipData.newRawUri("", Report.uri()));
            }
            go(Intent.createChooser(i, "Send to Jason"), "Couldn't open your messages.");
        }
        /** {on: reports go straight to Jason's C&J Media, offer: an opened link that waits for his yes} */
        @JavascriptInterface public String desk() { return obj("on", desk.on(), "offer", desk.host()).toString(); }
        @JavascriptInterface public void deskYes() { new Thread(() -> { String s = desk.yes(); tell("desk", obj("done", s.isEmpty(), "sorry", s)); }).start(); }
        @JavascriptInterface public void deskNo() { desk.no(); }
        @JavascriptInterface public void deskAsk(String what, String json, String token) {
            new Thread(() -> {
                try { tell("did", obj("token", token, "ok", true, "r", desk.ask(what, json.isEmpty() ? null : new JSONObject(json)))); }
                catch (Desk.Said e) { tell("did", obj("token", token, "ok", false, "sorry", e.getMessage(), "code", e.code)); }
                catch (Exception e) { Log.i("DadsPhotos", "desk: " + e); tell("did", obj("token", token, "ok", false, "sorry", "")); }
            }).start();
        }
        @JavascriptInterface public String phone() { return Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE; }
        @JavascriptInterface public void saveFaces(String id, String json) { look.saveFaces(Long.parseLong(id), json); }

        /** Years, stories and names: what the person added. Written to a second file first, so a crash can't lose it. */
        @JavascriptInterface public String mineRead() { try { return new String(Files.readAllBytes(mine().toPath()), StandardCharsets.UTF_8); } catch (Exception e) { return ""; } }
        @JavascriptInterface public boolean mineSave(String json) {
            File t = new File(getFilesDir(), "mine.new");
            try (FileOutputStream o = new FileOutputStream(t)) { o.write(json.getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); } catch (Exception e) { return false; }
            return t.renameTo(mine());
        }

        @JavascriptInterface public void trash(String json, boolean on, String token) throws JSONException {
            long[] a = ids(json);
            work.execute(() -> {
                if (on) for (long i : a) pics.keepThumb(i);
                try {
                    ask(MediaStore.createTrashRequest(getContentResolver(), uris(a), on), () -> tell("did", obj("token", token, "ok", true)), () -> tell("did", obj("token", token, "ok", false)));
                } catch (Exception e) { tell("did", obj("token", token, "ok", false)); }
            });
        }

        @JavascriptInterface public void move(String json, String path, String token) throws JSONException {
            long[] a = ids(json);
            String to = (path.startsWith("DCIM/") || path.startsWith("Pictures/")) ? path : "Pictures/" + path.replaceAll("[\\\\/:*?\"<>|]", "").trim() + "/";
            ask(MediaStore.createWriteRequest(getContentResolver(), uris(a)), () -> work.execute(() -> {
                JSONArray moved = new JSONArray();
                for (long i : a) try {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Images.Media.RELATIVE_PATH, to);
                    if (getContentResolver().update(Pics.uri(i), v, null, null) > 0) moved.put(i);
                } catch (Exception e) { Log.w("DadsPhotos", "move " + e); }
                tell("did", obj("token", token, "ok", moved.length() == a.length, "moved", moved));
            }), () -> tell("did", obj("token", token, "ok", false)));
        }

        /** Saves a cleaned picture beside the original, with the original's date. The original isn't touched. */
        @JavascriptInterface public void saveCopy(String b64, String name, String path, String taken, String token) {
            work.execute(() -> {
                Uri u = null;
                ContentResolver cr = getContentResolver();
                try {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Images.Media.DISPLAY_NAME, name.replaceAll("\\.[A-Za-z0-9]{2,5}$", "") + "_clean.jpg");
                    v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                    v.put(MediaStore.Images.Media.RELATIVE_PATH, path.startsWith("DCIM/") || path.startsWith("Pictures/") ? path : "Pictures/Dads Photos/");
                    v.put(MediaStore.Images.Media.IS_PENDING, 1);
                    u = cr.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                    try (OutputStream o = cr.openOutputStream(u)) { o.write(Base64.decode(b64, Base64.DEFAULT)); }
                    long t = Long.parseLong(taken);
                    if (t > 0) try (ParcelFileDescriptor f = cr.openFileDescriptor(u, "rw")) {
                        ExifInterface e = new ExifInterface(f.getFileDescriptor());
                        String d = new SimpleDateFormat("yyyy:MM:dd HH:mm:ss", Locale.US).format(new Date(t));
                        e.setAttribute(ExifInterface.TAG_DATETIME_ORIGINAL, d);
                        e.setAttribute(ExifInterface.TAG_DATETIME, d);
                        e.saveAttributes();
                    }
                    v.clear();
                    v.put(MediaStore.Images.Media.IS_PENDING, 0);
                    cr.update(u, v, null, null);
                    tell("did", obj("token", token, "ok", true, "id", android.content.ContentUris.parseId(u)));
                } catch (Exception e) {
                    Log.w("DadsPhotos", "copy", e);
                    if (u != null) cr.delete(u, null, null);
                    tell("did", obj("token", token, "ok", false));
                }
            });
        }

        @JavascriptInterface public void pickSong() {
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*");
            runOnUiThread(() -> { try { startActivityForResult(i, PICK_SONG); } catch (Exception e) { tell("sorry", JSONObject.quote("Couldn't open your music files.")); } });
        }
        @JavascriptInterface public void play(String uri) {
            runOnUiThread(() -> {
                quiet();
                if (uri.isEmpty()) return;
                try {
                    music = new MediaPlayer();
                    music.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
                    music.setDataSource(MainActivity.this, Uri.parse(uri));
                    music.setLooping(true);
                    music.setOnPreparedListener(MediaPlayer::start);
                    music.prepareAsync();
                } catch (Exception e) { quiet(); tell("sorry", JSONObject.quote("That song won't open. Pick it again.")); }
            });
        }
        @JavascriptInterface public void pause(boolean on) { runOnUiThread(() -> { try { if (music != null) { if (on) music.pause(); else music.start(); } } catch (IllegalStateException ignored) { } }); }
        @JavascriptInterface public void awake(boolean on) {
            runOnUiThread(() -> { int f = android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON; if (on) getWindow().addFlags(f); else getWindow().clearFlags(f); });
        }

        @JavascriptInterface public void film(String json) throws JSONException {
            JSONObject spec = new JSONObject(json);
            work.execute(() -> film.make(spec, new Film.Told() {
                public void progress(int p) { tell("film", obj("at", p)); }
                public void done(Uri u) { tell("film", obj("uri", u.toString(), "title", spec.optString("title"))); }
                public void failed(String why) { tell("film", obj("sorry", why)); }
            }));
        }
        @JavascriptInterface public void stopFilm() { film.stop(); }
        @JavascriptInterface public void watch(String uri) { go(new Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(uri), "video/mp4").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "No app here can play videos."); }
        @JavascriptInterface public void shareFilm(String uri) {
            go(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("video/mp4").putExtra(Intent.EXTRA_STREAM, Uri.parse(uri)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Send the video"), "Couldn't share it.");
        }
        @JavascriptInterface public void share(String json, boolean oneDrive) throws JSONException {
            Intent i = new Intent(Intent.ACTION_SEND_MULTIPLE).setType("image/*").putParcelableArrayListExtra(Intent.EXTRA_STREAM, new ArrayList<>(uris(ids(json)))).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (oneDrive) go(i.setPackage("com.microsoft.skydrive"), "The OneDrive app isn't on this phone.");
            else go(Intent.createChooser(i, "Send photos"), "Couldn't share them.");
        }
        @JavascriptInterface public void hear() {
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_PROMPT, "Tell the story");
            runOnUiThread(() -> { try { startActivityForResult(i, HEAR); } catch (Exception e) { tell("sorry", JSONObject.quote("This phone has no voice typing. Use the microphone on your keyboard.")); } });
        }
        @JavascriptInterface public void media() {
            Intent i = getPackageManager().getLaunchIntentForPackage("media.cj.phone");
            if (i == null) tell("sorry", JSONObject.quote("C&J Media isn't on this phone yet.")); else go(i, "Couldn't open C&J Media.");
        }
        @JavascriptInterface public void tv() { go(new Intent("android.settings.CAST_SETTINGS"), "This phone can't show its screen on a TV."); }
    }
}
