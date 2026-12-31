package media.cj.photos;

import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.util.Log;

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

/**
 * Where Report a problem goes, once Jason's one-time link has been opened on this phone: his C&J Media, which starts a fix and
 * answers. The address and this phone's key come from that link and stay in the app's private files, out of the phone's backups.
 * Neither is in this repository, which is public. Only the words of a report are sent: never a photo, a name or a story.
 */
final class Desk {
    private final Context ctx;
    private volatile String offered = "", code = "";      // a link that was opened and waits for his yes

    Desk(Context c) { ctx = c.getApplicationContext(); }

    private File file() { return new File(ctx.getNoBackupFilesDir(), "desk"); }
    private JSONObject kept() { try { return new JSONObject(new String(Files.readAllBytes(file().toPath()), StandardCharsets.UTF_8)); } catch (IOException | JSONException e) { return new JSONObject(); } }
    boolean on() { return !kept().optString("key").isEmpty(); }

    /** A link was opened: media.cj.photos://report?to=https://...&code=... Any page could do that, so nothing happens until he says yes. */
    boolean offer(Uri u) {
        String to = u.getQueryParameter("to"), c = u.getQueryParameter("code");
        if (to == null || c == null || !c.matches("[a-z0-9]{10}")) return false;
        Uri a = Uri.parse(to);
        if (a.getHost() == null || !("https".equals(a.getScheme()) || BuildConfig.DEBUG) || a.getUserInfo() != null) return false;
        offered = a.getScheme() + "://" + a.getAuthority();
        code = c;
        return true;
    }
    String host() { return offered.isEmpty() ? "" : Uri.parse(offered).getHost(); }
    void no() { offered = code = ""; }

    /** He said yes. "" when it worked, or what to tell him. */
    String yes() {
        String to = offered, c = code;
        if (to.isEmpty()) return "Open Jason’s link again.";
        try {
            JSONObject r = call("POST", to + "/api/photos/pair", "", new JSONObject().put("code", c).put("phone", Build.MODEL + ", Android " + Build.VERSION.RELEASE));
            JSONObject k = new JSONObject().put("to", to).put("key", r.getString("key"));
            File t = new File(ctx.getNoBackupFilesDir(), "desk.new");
            try (FileOutputStream o = new FileOutputStream(t)) { o.write(k.toString().getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); }
            if (!t.renameTo(file())) return "Your phone is full, so that wasn’t saved.";
            no();
            return "";
        } catch (Said e) { return e.getMessage(); } catch (IOException | JSONException e) { Log.i("DadsPhotos", "desk: " + e); return "No connection. Try again in a moment."; }
    }

    /** Sends to Jason's C&J Media: "" for the list, "add" with a report, "notes" with what he changed in clean-ups, or "b12" with an answer to its question. */
    JSONObject ask(String what, JSONObject body) throws IOException {
        JSONObject k = kept();
        if (k.optString("key").isEmpty()) throw new Said(404, "Not connected");
        String at = k.optString("to") + "/api/photos/bugs";
        try { return call(what.isEmpty() ? "GET" : "POST", what.isEmpty() || what.equals("add") ? at : what.equals("notes") ? k.optString("to") + "/api/photos/notes" : at + "/" + Uri.encode(what) + "/answer", k.optString("key"), body); }
        catch (Said e) { if (e.code == 404 && !what.startsWith("b") && !what.equals("notes")) file().delete(); throw e; }          // Jason ended this phone's link
    }

    static class Said extends IOException { final int code; Said(int c, String s) { super(s); code = c; } }

    private static JSONObject call(String how, String url, String key, JSONObject body) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        try {
            h.setRequestMethod(how);
            h.setConnectTimeout(15000);
            h.setReadTimeout(30000);
            h.setUseCaches(false);
            h.setInstanceFollowRedirects(false);
            h.setRequestProperty("User-Agent", "DadsPhotos/" + BuildConfig.VERSION_NAME);
            if (!key.isEmpty()) h.setRequestProperty("x-photos-key", key);
            if (body != null) {
                byte[] b = body.toString().getBytes(StandardCharsets.UTF_8);
                h.setRequestProperty("Content-Type", "application/json");
                h.setDoOutput(true);
                h.getOutputStream().write(b);
            }
            int c = h.getResponseCode();
            String s;
            try (InputStream i = c < 400 ? h.getInputStream() : h.getErrorStream(); ByteArrayOutputStream o = new ByteArrayOutputStream()) { if (i != null) i.transferTo(o); s = new String(o.toByteArray(), StandardCharsets.UTF_8); }
            JSONObject r;
            try { r = new JSONObject(s); } catch (JSONException e) {
                if (c == 404 && !key.isEmpty() && s.isEmpty()) throw new IOException("nothing there");      // the house is off or restarting, not a no
                throw new IOException("answered " + c);
            }
            if (c != 200) throw new Said(c, r.optString("detail", "That didn’t go through."));
            return r;
        } finally { h.disconnect(); }
    }
}
