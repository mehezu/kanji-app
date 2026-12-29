package com.morihays.kigumi;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.json.JSONObject;

/**
 * Keeps the app current. Almost everything lives in a small web bundle that is
 * swapped in on the next start, and swapped back out if it fails to start.
 */
final class Updater {
  static final String BASE = "https://raw.githubusercontent.com/mehezu/kanji-app/main/release/";
  private final Context ctx;
  private final SharedPreferences sp;
  final int shell, builtin;
  Updater(Context c) {
    ctx = c; sp = c.getSharedPreferences("web", Context.MODE_PRIVATE);
    int s = 0, b = 0;
    try { s = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionCode; } catch (Exception e) { }
    try (InputStream i = c.getAssets().open("web/version.json")) { b = new JSONObject(new String(Net.all(i, 9999), StandardCharsets.UTF_8)).getInt("version"); } catch (Exception e) { }
    shell = s; builtin = b;
  }
  private File dir(int v) { return new File(new File(ctx.getFilesDir(), "web"), String.valueOf(v)); }
  int current() { int c = sp.getInt("cur", 0); return c > builtin && new File(dir(c), "index.html").exists() ? c : builtin; }
  boolean onTrial() { return sp.getInt("trial", 0) > 0; }
  int pending() { int p = sp.getInt("pending", 0); return p > current() && new File(dir(p), "index.html").exists() ? p : 0; }

  /** Call before loading the page. */
  void choose() {
    int trial = sp.getInt("trial", 0), p = pending();
    if (trial >= 2) { rollback(); trial = 0; p = pending(); }
    if (p > 0 && trial == 0) sp.edit().putInt("prev", current()).putInt("cur", p).remove("pending").putInt("trial", 1).commit();
    else if (trial > 0) sp.edit().putInt("trial", trial + 1).commit();
    File[] all = new File(ctx.getFilesDir(), "web").listFiles();
    if (all != null) for (File f : all) { String n = f.getName(); if (!n.equals("" + current()) && !n.equals("" + sp.getInt("prev", 0)) && !n.equals("" + sp.getInt("pending", 0))) wipe(f); }
  }
  void rollback() { sp.edit().putInt("bad", sp.getInt("cur", 0)).putInt("cur", sp.getInt("prev", 0)).putInt("trial", 0).commit(); }
  void ready() { if (onTrial()) sp.edit().putInt("trial", 0).commit(); }

  InputStream open(String path) {
    try {
      if (path.contains("..")) return null;
      int c = current();
      return c == builtin ? ctx.getAssets().open("web/" + path) : new FileInputStream(new File(dir(c), path));
    } catch (Exception e) { return null; }
  }

  /** Runs off the main thread. Returns what the page should be told. */
  synchronized JSONObject check() {
    JSONObject out = new JSONObject();
    try {
      JSONObject m = new JSONObject(new String(Net.get(BASE + "latest.json?t=" + System.currentTimeMillis() / 60000, 100000), StandardCharsets.UTF_8));
      out.put("notes", m.optString("notes"));
      JSONObject w = m.getJSONObject("web"), s = m.getJSONObject("shell");
      sp.edit().putString("shell", s.toString()).apply();
      int v = w.getInt("version");
      if (v > current() && v != pending() && v != sp.getInt("bad", 0) && w.optInt("minShell", 1) <= shell) {
        byte[] z = Net.get(url(w), 20 << 20);
        if (!Net.sha(z).equals(w.getString("sha256"))) throw new Exception("the download was damaged");
        unzip(z, v);
        sp.edit().putInt("pending", v).commit();
      }
      if (s.getInt("version") > shell) return out.put("state", "shell");
      return out.put("state", pending() > 0 ? "web" : "none");
    } catch (Exception e) {
      try { return out.put("state", pending() > 0 ? "web" : "error").put("error", e instanceof java.io.IOException ? "no connection" : e.getMessage()); } catch (Exception x) { return out; }
    }
  }
  private static String url(JSONObject o) throws Exception { String f = o.getString("file"); if (!f.matches("[A-Za-z0-9._-]+")) throw new Exception("bad file name"); return BASE + f; }
  private void unzip(byte[] z, int v) throws Exception {
    File tmp = new File(ctx.getFilesDir(), "web/tmp"), to = dir(v);
    wipe(tmp); wipe(to); tmp.mkdirs();
    String root = tmp.getCanonicalPath() + File.separator;
    try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(z))) {
      for (ZipEntry e; (e = in.getNextEntry()) != null; ) {
        File f = new File(tmp, e.getName());
        if (!f.getCanonicalPath().startsWith(root)) throw new Exception("bad archive");
        if (e.isDirectory()) { f.mkdirs(); continue; }
        f.getParentFile().mkdirs();
        try (FileOutputStream o = new FileOutputStream(f)) { byte[] b = new byte[16384]; for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n); }
      }
    }
    if (!new File(tmp, "index.html").exists() || !new File(tmp, "app.js").exists() || !tmp.renameTo(to)) throw new Exception("the update is incomplete");
  }
  private static void wipe(File f) { File[] l = f.listFiles(); if (l != null) for (File x : l) wipe(x); f.delete(); }

  /** Downloads a new version of the whole app and hands it to Android's installer. Returns an error or null. */
  String installShell(Activity a) {
    try {
      if (!ctx.getPackageManager().canRequestPackageInstalls()) {
        a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName())));
        return "Allow Kigumi to install updates, then come back and tap Install again";
      }
      JSONObject s = new JSONObject(sp.getString("shell", "{}"));
      byte[] apk = Net.get(url(s), 120 << 20);
      if (!Net.sha(apk).equals(s.getString("sha256"))) return "The download was damaged. Try again";
      PackageInstaller pi = ctx.getPackageManager().getPackageInstaller();
      PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
      p.setAppPackageName(ctx.getPackageName());
      if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
      int id = pi.createSession(p);
      try (PackageInstaller.Session ses = pi.openSession(id)) {
        try (OutputStream o = ses.openWrite("app", 0, apk.length)) { o.write(apk); ses.fsync(o); }
        ses.commit(PendingIntent.getBroadcast(ctx, id, new Intent(ctx, Installed.class), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
      }
      return null;
    } catch (Exception e) { return "The update couldn’t be downloaded. Check your connection"; }
  }
}
