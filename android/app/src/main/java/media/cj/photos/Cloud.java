package media.cj.photos;

import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.util.Base64;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The person's own OneDrive, if they connect it. Everything here goes straight between this phone and Microsoft; there is no
 * server of ours. They sign in on Microsoft's page in the browser, so the app never sees the password.
 *
 * Photos are read as Microsoft's smaller pictures of them. Nothing is uploaded or changed. Clearing one moves it to OneDrive's
 * recycle bin (a plain DELETE), from where restore() puts it back. Never use permanentDelete.
 *
 * A OneDrive photo's id is a negative number made from its OneDrive id, so it is the same after a reinstall and can't be mixed
 * up with a photo on the phone.
 */
class Cloud extends SQLiteOpenHelper {
    /** No connection, or signed out: worth trying again later, and says nothing about the photo itself. */
    static class Away extends IOException { Away(String s) { super(s); } }
    static class Refused extends IOException { final int code; Refused(int c, String s) { super(c + " " + s); code = c; } }
    interface Told { void one(JSONObject what); }

    static final String CLIENT = "c456c19c-5777-417f-8826-1d639e43563c", BACK = "media.cj.photos://signin";      // public by design: it names the app and opens nothing
    private static final String SCOPE = "Files.ReadWrite.All offline_access";        // .All because putting back from the recycle bin needs it
    private static final String TAG = "DadsPhotos";
    private static final int SMALLEST = 40_000;                                      // icons and web graphics aren't photos
    private static final long CACHE = 500_000_000L;

    private final Context ctx;
    private final SharedPreferences state;
    private final ExecutorService one = Executors.newSingleThreadExecutor();
    final ExecutorService ahead = Executors.newFixedThreadPool(4), show = Executors.newFixedThreadPool(6);
    private volatile boolean syncing;
    private volatile String access = "";
    private volatile long until;

    Cloud(Context c) { super(c, "cloud.db", null, 1); ctx = c.getApplicationContext(); state = c.getSharedPreferences("cloud", Context.MODE_PRIVATE); setWriteAheadLoggingEnabled(true); }

    @Override public void onCreate(SQLiteDatabase d) {
        d.execSQL("create table item(oid text primary key, id integer, parent text, name text, folder integer, size integer, w integer, h integer, taken integer, modified integer, hash text, gone integer default 0, pass integer)");
        d.execSQL("create index item_id on item(id)");
    }
    @Override public void onUpgrade(SQLiteDatabase d, int a, int b) { d.execSQL("drop table if exists item"); state.edit().remove("delta").apply(); onCreate(d); }

    /* ---------- Signing in ---------- */

    /** The way back in, kept out of the phone's own backups. */
    private File key() { return new File(ctx.getNoBackupFilesDir(), "onedrive"); }
    private String refresh() { try { return new String(Files.readAllBytes(key().toPath()), StandardCharsets.UTF_8); } catch (IOException e) { return ""; } }
    boolean on() { return key().exists(); }
    boolean freeNetwork() { ConnectivityManager c = ctx.getSystemService(ConnectivityManager.class); return c.getActiveNetwork() != null && !c.isActiveNetworkMetered(); }

    private static String b64(byte[] b) { return Base64.encodeToString(b, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP); }
    private static byte[] sha(String s) { try { return MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)); } catch (Exception e) { throw new IllegalStateException(e); } }
    private static String random() { byte[] b = new byte[48]; new SecureRandom().nextBytes(b); return b64(b); }

    /** Microsoft's sign-in page. The verifier stays here, so a code caught by another app would be useless to it. */
    Uri page() {
        String secret = random(), mark = random();
        state.edit().putString("secret", secret).putString("mark", mark).apply();
        Uri u = Uri.parse(BuildConfig.LOGIN + "authorize").buildUpon().appendQueryParameter("client_id", CLIENT).appendQueryParameter("response_type", "code")
                .appendQueryParameter("redirect_uri", BACK).appendQueryParameter("scope", SCOPE).appendQueryParameter("state", mark)
                .appendQueryParameter("code_challenge", b64(sha(secret))).appendQueryParameter("code_challenge_method", "S256").appendQueryParameter("prompt", "select_account").build();
        if (BuildConfig.DEBUG) Log.i(TAG, "signin " + u);
        return u;
    }

    /** Microsoft sent them back. Only an answer to the question we just asked counts. "" if it worked, "no" if they changed their mind. */
    String cameBack(Uri u) {
        String mark = state.getString("mark", ""), secret = state.getString("secret", ""), code = u.getQueryParameter("code");
        if (mark.isEmpty() || !mark.equals(u.getQueryParameter("state"))) return "old";
        state.edit().remove("mark").remove("secret").apply();
        if (code == null) { Log.w(TAG, "onedrive sign-in: " + u.getQueryParameter("error")); return "access_denied".equals(u.getQueryParameter("error")) ? "no" : "Microsoft didn’t let the app in."; }
        try { token("grant_type=authorization_code&code=" + Uri.encode(code) + "&redirect_uri=" + Uri.encode(BACK) + "&code_verifier=" + secret); return ""; }
        catch (IOException e) { Log.w(TAG, "onedrive sign-in", e); return e instanceof Away ? "No connection. Try again in a moment." : "Microsoft didn’t let the app in."; }
    }

    private synchronized void token(String how) throws IOException {
        HttpURLConnection h = open("POST", BuildConfig.LOGIN + "token");
        try {
            h.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
            int code = send(h, "client_id=" + CLIENT + "&scope=" + Uri.encode(SCOPE) + "&" + how);
            String said = new String(read(h, code), StandardCharsets.UTF_8);
            JSONObject o = new JSONObject(said);
            if (code != 200) {
                if ("invalid_grant".equals(o.optString("error")) && how.startsWith("grant_type=refresh")) { key().delete(); access = ""; throw new Away("signed out"); }
                if (code == 429 || code >= 500) throw new Away("sign-in " + code);
                throw new Refused(code, o.optString("error"));
            }
            String next = o.optString("refresh_token");
            if (!next.isEmpty()) {
                File t = new File(ctx.getNoBackupFilesDir(), "onedrive.new");
                try (FileOutputStream f = new FileOutputStream(t)) { f.write(next.getBytes(StandardCharsets.UTF_8)); f.getFD().sync(); }
                if (!t.renameTo(key())) throw new IOException("couldn't keep the sign-in");
            }
            access = o.getString("access_token");
            until = System.currentTimeMillis() + (o.optLong("expires_in", 3600) - 120) * 1000;
        } catch (JSONException e) { throw new Away("sign-in answered oddly"); } finally { h.disconnect(); }
    }

    private String pass(String old) throws IOException {
        synchronized (this) {
            if (!access.isEmpty() && !access.equals(old) && System.currentTimeMillis() < until) return access;
            String r = refresh();
            if (r.isEmpty()) throw new Away("signed out");
            token("grant_type=refresh_token&refresh_token=" + Uri.encode(r));
            return access;
        }
    }

    /** Forgets the sign-in, the list and the small pictures. OneDrive itself isn't touched. */
    void leave() {
        key().delete();
        access = "";
        state.edit().clear().apply();
        one.execute(() -> { getWritableDatabase().delete("item", null, null); File[] f = cache().listFiles(); if (f != null) for (File x : f) x.delete(); });
    }

    /* ---------- Talking to OneDrive ---------- */

    private static HttpURLConnection open(String how, String url) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setRequestMethod(how);
        h.setConnectTimeout(20000);
        h.setReadTimeout(60000);
        h.setUseCaches(false);
        h.setInstanceFollowRedirects(false);
        return h;
    }
    private static int send(HttpURLConnection h, String body) throws IOException {
        try {
            if (body != null) { byte[] b = body.getBytes(StandardCharsets.UTF_8); h.setDoOutput(true); h.setFixedLengthStreamingMode(b.length); h.getOutputStream().write(b); }
            return h.getResponseCode();
        } catch (IOException e) { throw new Away(e.toString()); }
    }
    private static byte[] read(HttpURLConnection h, int code) throws IOException {
        try (InputStream i = code < 400 ? h.getInputStream() : h.getErrorStream(); ByteArrayOutputStream o = new ByteArrayOutputStream()) {
            if (i != null) i.transferTo(o);
            return o.toByteArray();
        } catch (IOException e) { throw new Away(e.toString()); }
    }

    /** Asks, waits when Microsoft says to slow down, and signs in again quietly when the hour is up. */
    private byte[] call(String how, String url, String body) throws IOException {
        if (!url.startsWith(BuildConfig.GRAPH)) throw new Refused(0, "not OneDrive's address");
        String key = pass(null);
        for (int go = 0; ; go++) {
            HttpURLConnection h = open(how, url);
            try {
                h.setRequestProperty("Authorization", "Bearer " + key);
                if (body != null) h.setRequestProperty("Content-Type", "application/json");
                int code = send(h, body);
                if (code == 301 || code == 302 || code == 307 || code == 308) return plain(h.getHeaderField("Location"));
                if (code < 300) return read(h, code);
                if (code == 401 && go < 2) { key = pass(key); continue; }
                if (code == 429 || code == 503 || code == 504 || code == 500 || code == 502) {
                    if (go >= 5) throw new Away("busy " + code);
                    nap(h.getHeaderField("Retry-After"), go);
                    continue;
                }
                if (code == 401) throw new Away("not let in");
                throw new Refused(code, h.getResponseMessage());
            } finally { h.disconnect(); }
        }
    }
    private static void nap(String asked, int go) throws Away {
        long s = 1L << Math.min(go, 5);
        try { if (asked != null) s = Math.max(1, Math.min(120, Long.parseLong(asked.trim()))); } catch (NumberFormatException ignored) { }
        try { Thread.sleep(s * 1000); } catch (InterruptedException e) { throw new Away("stopped"); }
    }
    /** Pictures come from another address, which must not be given the sign-in. */
    private static byte[] plain(String url) throws IOException {
        if (url == null || !(url.startsWith("https://") || BuildConfig.DEBUG)) throw new Refused(0, "bad address");
        HttpURLConnection h = open("GET", url);
        h.setInstanceFollowRedirects(true);
        try { int c = send(h, null); if (c == 200) return read(h, c); if (c == 404 || c == 410 || c == 415 || c == 406) throw new Refused(c, "no picture"); throw new Away("picture " + c); } finally { h.disconnect(); }
    }

    /* ---------- The list ---------- */

    /** 52 bits, which a page's numbers hold exactly. */
    static long idOf(String oid) { byte[] b = sha(oid); long v = 0; for (int i = 0; i < 7; i++) v = (v << 8) | (b[i] & 255); return -(Math.max(1, v & 0xFFFFFFFFFFFFFL)); }

    /** OneDrive gives the camera's own clock with a Z on the end, so it's read as the time on the wall there. */
    private static long wall(String s) {
        if (s == null || s.length() < 19 || s.startsWith("0")) return 0;
        try { java.util.Date d = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US).parse(s.substring(0, 19)); return d == null ? 0 : d.getTime(); } catch (java.text.ParseException e) { return 0; }
    }

    boolean busy() { return syncing; }

    /** Reads what changed since last time; the first time that's everything. Can stop at any point and carry on from there. */
    void sync(Told told) {
        if (!on() || syncing) return;
        syncing = true;
        one.execute(() -> {
            String sorry = "";
            int seen = 0;
            try {
                trim();
                String start = BuildConfig.GRAPH + "me/drive/root/delta?$select=id,name,size,file,folder,image,photo,parentReference,fileSystemInfo,deleted,root,remoteItem&$top=200";
                String url = state.getString("delta", start);
                boolean redone = false;
                if (url.equals(start)) state.edit().putInt("pass", state.getInt("pass", 0) + 1).putBoolean("whole", true).apply();
                for (int page = 0; url != null; page++) {
                    JSONObject o;
                    try { o = new JSONObject(new String(call("GET", url, null), StandardCharsets.UTF_8)); }
                    catch (Refused e) {
                        if ((e.code == 410 || e.code == 400 || e.code == 404) && !redone && !url.equals(start)) {            // too long ago: read it all again
                            redone = true; url = start;
                            state.edit().remove("delta").putInt("pass", state.getInt("pass", 0) + 1).putBoolean("whole", true).apply();
                            continue;
                        }
                        throw e;
                    }
                    JSONArray v = o.getJSONArray("value");
                    keep(v, state.getInt("pass", 0));
                    seen += v.length();
                    String next = o.optString("@odata.nextLink"), end = o.optString("@odata.deltaLink");
                    if (next.isEmpty() && end.isEmpty()) throw new Away("the list stopped early");
                    if (next.isEmpty() && state.getBoolean("whole", false)) {         // anything a whole reading didn't mention isn't there any more
                        getWritableDatabase().execSQL("update item set gone=1 where pass<>? and gone=0", new Object[]{state.getInt("pass", 0)});
                        state.edit().putBoolean("whole", false).apply();
                    }
                    state.edit().putString("delta", next.isEmpty() ? end : next).apply();
                    url = next.isEmpty() ? null : next;
                    if (page % 5 == 4 && url != null) told.one(new JSONObject().put("syncing", true).put("n", number()).put("page", page));
                }
                state.edit().putLong("at", System.currentTimeMillis()).apply();
            } catch (Exception e) { Log.w(TAG, "onedrive list: " + e); sorry = !on() ? "out" : e instanceof Away ? "away" : "failed"; }
            syncing = false;
            try { told.one(new JSONObject().put("syncing", false).put("n", number()).put("changed", seen).put("sorry", sorry)); } catch (JSONException ignored) { }
        });
    }

    private void keep(JSONArray v, int pass) throws JSONException {
        SQLiteDatabase d = getWritableDatabase();
        d.beginTransaction();
        try {
            for (int i = 0; i < v.length(); i++) {
                JSONObject o = v.getJSONObject(i);
                String oid = o.optString("id");
                if (oid.isEmpty()) continue;
                ContentValues c = new ContentValues();
                if (o.has("deleted")) { c.put("gone", 1); d.update("item", c, "oid=?", new String[]{oid}); continue; }     // kept, so it can still be put back
                JSONObject file = o.optJSONObject("file"), im = o.optJSONObject("image"), ph = o.optJSONObject("photo"), up = o.optJSONObject("parentReference"), fs = o.optJSONObject("fileSystemInfo");
                boolean folder = o.has("folder") || o.has("root");
                String mime = file == null ? "" : file.optString("mimeType"), name = o.optString("name");
                boolean photo = !o.has("remoteItem") && (mime.startsWith("image/") || name.matches("(?i).*\\.(jpe?g|heic|heif|png|webp|tiff?|bmp)")) && !mime.contains("svg") && !mime.contains("gif") && !mime.contains("icon") && !mime.contains("photoshop") && o.optLong("size") >= SMALLEST;
                if (!folder && !photo) { d.delete("item", "oid=?", new String[]{oid}); continue; }
                c.put("oid", oid);
                c.put("id", idOf(oid));
                c.put("parent", o.has("root") || up == null ? "" : up.optString("id"));
                c.put("name", o.has("root") ? "" : name);
                c.put("folder", folder ? 1 : 0);
                c.put("size", o.optLong("size"));
                c.put("w", im == null ? 0 : im.optInt("width"));
                c.put("h", im == null ? 0 : im.optInt("height"));
                c.put("taken", ph == null ? 0 : wall(ph.optString("takenDateTime")));
                c.put("modified", fs == null ? 0 : wall(fs.optString("lastModifiedDateTime")));
                JSONObject hs = file == null ? null : file.optJSONObject("hashes");
                c.put("hash", hs == null ? "" : hs.optString("quickXorHash", hs.optString("sha256Hash", hs.optString("sha1Hash"))));
                c.put("gone", 0);
                c.put("pass", pass);
                d.insertWithOnConflict("item", null, c, SQLiteDatabase.CONFLICT_REPLACE);
            }
            d.setTransactionSuccessful();
        } finally { d.endTransaction(); }
    }

    private int number() { try (Cursor c = getReadableDatabase().rawQuery("select count(*) from item where folder=0 and gone=0", null)) { return c.moveToFirst() ? c.getInt(0) : 0; } }

    /** Like Pics.list(), with the file's fingerprint from Microsoft at the end: the same fingerprint is the same file. */
    String list() {
        if (!on()) return "[]";
        JSONArray all = new JSONArray();
        Map<String, String[]> up = new HashMap<>();
        Map<String, String> path = new HashMap<>();
        try (Cursor c = getReadableDatabase().rawQuery("select oid, parent, name, gone from item where folder=1", null)) {
            while (c.moveToNext()) up.put(c.getString(0), new String[]{c.getString(1), c.getInt(3) == 1 ? null : c.getString(2)});
        }
        try (Cursor c = getReadableDatabase().rawQuery("select id, taken, parent, size, w, h, name, modified, hash from item where folder=0 and gone=0", null)) {
            while (c.moveToNext()) {
                String p = path(c.getString(2), up, path, 0);
                if (p == null) continue;                           // its folder was deleted
                String[] f = p.split("/");
                all.put(new JSONArray().put(c.getLong(0)).put(c.getLong(1)).put(f.length > 1 ? f[f.length - 1] : "OneDrive").put(p).put(c.getLong(3)).put(c.getInt(4)).put(c.getInt(5)).put(c.getString(6)).put(c.getLong(7)).put(c.getString(8)));
            }
        }
        return all.toString();
    }
    private static String path(String oid, Map<String, String[]> up, Map<String, String> known, int deep) {
        if (oid == null || oid.isEmpty()) return "OneDrive/";
        if (known.containsKey(oid)) return known.get(oid);
        String[] f = up.get(oid);
        String p;
        if (f == null) p = "OneDrive/";                            // its folder hasn't been read yet
        else if (f[1] == null || deep > 60) p = null;
        else if (f[1].isEmpty()) p = "OneDrive/";
        else { String a = path(f[0], up, known, deep + 1); p = a == null ? null : a + f[1] + "/"; }
        if (f != null) known.put(oid, p);
        return p;
    }

    private String[] row(long id) throws Refused {
        try (Cursor c = getReadableDatabase().rawQuery("select oid, taken from item where id=?", new String[]{String.valueOf(id)})) {
            if (!c.moveToFirst()) throw new Refused(404, "unknown photo");
            return new String[]{c.getString(0), c.getString(1)};
        }
    }
    long taken(long id) { try { return Long.parseLong(row(id)[1]); } catch (Exception e) { return 0; } }

    String status() {
        try {
            return new JSONObject().put("on", on()).put("was", state.contains("delta") && !on()).put("syncing", syncing).put("free", freeNetwork()).put("n", on() ? number() : 0).put("at", state.getLong("at", 0)).toString();
        } catch (JSONException e) { return "{}"; }
    }

    /* ---------- Pictures ---------- */

    private File cache() { File f = new File(ctx.getCacheDir(), "onedrive"); f.mkdirs(); return f; }

    /** The picture, no side longer than size (800 or 1600), or the original file for 0. */
    byte[] bytes(long id, int size) throws IOException {
        File f = new File(cache(), id + "-" + size + ".jpg");
        if (size > 0 && f.exists()) { f.setLastModified(System.currentTimeMillis()); return Files.readAllBytes(f.toPath()); }
        String at = BuildConfig.GRAPH + "me/drive/items/" + Uri.encode(row(id)[0], "!");
        if (size == 0) return call("GET", at + "/content", null);
        byte[] b;
        String way = size <= 800 ? "large" : "c" + size + "x" + size;
        b = call("GET", at + "/thumbnails/0/" + way + "/content", null);
        File t = File.createTempFile("new", ".part", cache());
        try (FileOutputStream o = new FileOutputStream(t)) { o.write(b); }
        if (!t.renameTo(f)) t.delete();
        return b;
    }
    void soon(long id) { ahead.execute(() -> { try { bytes(id, 800); } catch (IOException | RuntimeException ignored) { } }); }

    private void trim() {
        File[] f = cache().listFiles();
        if (f == null) return;
        Arrays.sort(f, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        long sum = 0;
        for (File x : f) { sum += x.length(); if (sum > CACHE || x.getName().endsWith(".part")) x.delete(); }
    }

    /* ---------- The recycle bin ---------- */

    /** Moves photos to OneDrive's recycle bin, or puts them back. Answers with the ones that really went. */
    Set<Long> bin(long[] ids, boolean in) {
        Set<Long> did = new HashSet<>();
        List<Long> left = new ArrayList<>();
        for (long i : ids) left.add(i);
        for (int go = 0; go < 6 && !left.isEmpty(); go++) {
            List<Long> again = new ArrayList<>();
            long wait = 0;
            for (int at = 0; at < left.size(); at += 20) {
                List<Long> some = left.subList(at, Math.min(left.size(), at + 20));
                try {
                    JSONArray ask = new JSONArray();
                    for (long id : some) {
                        String url = "/me/drive/items/" + Uri.encode(row(id)[0], "!");
                        JSONObject r = new JSONObject().put("id", String.valueOf(id)).put("method", in ? "DELETE" : "POST").put("url", in ? url : url + "/restore");
                        if (!in) r.put("headers", new JSONObject().put("Content-Type", "application/json")).put("body", new JSONObject());
                        ask.put(r);
                    }
                    JSONArray said = new JSONObject(new String(call("POST", BuildConfig.GRAPH + "$batch", new JSONObject().put("requests", ask).toString()), StandardCharsets.UTF_8)).getJSONArray("responses");
                    for (int i = 0; i < said.length(); i++) {
                        JSONObject r = said.getJSONObject(i);
                        long id = Long.parseLong(r.getString("id"));
                        int code = r.getInt("status");
                        if (code < 300 || (in && code == 404)) {
                            ContentValues c = new ContentValues();
                            c.put("gone", in ? 1 : 0);
                            getWritableDatabase().update("item", c, "id=?", new String[]{String.valueOf(id)});
                            did.add(id);
                        } else if (code == 429 || code >= 500) {
                            again.add(id);
                            JSONObject h = r.optJSONObject("headers");
                            if (h != null) wait = Math.max(wait, h.optLong("Retry-After", 0));
                        } else Log.w(TAG, "onedrive " + (in ? "clear" : "put back") + " answered " + code);
                    }
                } catch (Exception e) { Log.w(TAG, "onedrive bin: " + e); return did; }
            }
            left = again;
            if (!left.isEmpty()) try { nap(String.valueOf(Math.max(2, wait)), go); } catch (Away e) { break; }
        }
        return did;
    }
}
