package com.morihays.kigumi;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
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
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/** Network access and the WaniKani token, which never leaves this class except to api.wanikani.com. */
final class Net {
  private static final String API = "https://api.wanikani.com/v2/", KEY = "kigumi-token";
  private final Context ctx;
  private final SharedPreferences sp;
  private volatile String token;
  Net(Context c) { ctx = c; sp = c.getSharedPreferences("secure", Context.MODE_PRIVATE); token = readToken(); }

  // ---- Token, encrypted with a key held by the phone's secure hardware
  private static SecretKey key() throws Exception {
    KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
    if (ks.containsAlias(KEY)) return (SecretKey) ks.getKey(KEY, null);
    KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
    g.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
    return g.generateKey();
  }
  private String readToken() {
    String v = sp.getString("t", "");
    if (v.isEmpty()) return "";
    try {
      String[] p = v.split(":");
      Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
      c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(p[0], Base64.NO_WRAP)));
      return new String(c.doFinal(Base64.decode(p[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
    } catch (Exception e) { return ""; }
  }
  boolean hasToken() { return !token.isEmpty(); }
  void setToken(String t) {
    token = t == null ? "" : t.trim();
    if (token.isEmpty()) { sp.edit().remove("t").commit(); return; }
    try {
      Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
      c.init(Cipher.ENCRYPT_MODE, key());
      sp.edit().putString("t", Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(c.doFinal(token.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP)).commit();
    } catch (Exception e) { android.util.Log.e("Kigumi", "token not stored: " + e.getClass().getSimpleName()); }
  }

  static final class Res { int status; String headers = "{}", body = ""; }

  Res wk(String method, String url, String body) {
    Res r = new Res();
    HttpURLConnection c = null;
    try {
      String full = url.startsWith("/v2/") ? "https://api.wanikani.com" + url : url;
      if (!full.startsWith(API) || !new URL(full).getHost().equals("api.wanikani.com")) return r;
      c = open(full);
      c.setRequestMethod(method);
      c.setRequestProperty("Authorization", "Bearer " + token);
      c.setRequestProperty("Wanikani-Revision", "20170710");
      if (!body.isEmpty()) {
        byte[] b = body.getBytes(StandardCharsets.UTF_8);
        c.setDoOutput(true);
        c.setFixedLengthStreamingMode(b.length); // stops the system from quietly resending
        c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        try (OutputStream o = c.getOutputStream()) { o.write(b); }
      }
      int st = c.getResponseCode();
      JSONObject h = new JSONObject();
      for (Map.Entry<String, List<String>> e : c.getHeaderFields().entrySet())
        if (e.getKey() != null && e.getKey().toLowerCase(Locale.ROOT).startsWith("ratelimit")) h.put(e.getKey().toLowerCase(Locale.ROOT), e.getValue().get(0));
      InputStream in = st >= 400 ? c.getErrorStream() : c.getInputStream();
      r.body = in == null ? "" : new String(all(in, 64 << 20), StandardCharsets.UTF_8);
      r.headers = h.toString();
      r.status = st;
    } catch (Exception e) { r.status = 0; r.body = ""; }
    finally { if (c != null) c.disconnect(); }
    return r;
  }
  private static HttpURLConnection open(String u) throws IOException {
    HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
    c.setConnectTimeout(20000); c.setReadTimeout(40000); c.setInstanceFollowRedirects(false); c.setUseCaches(false);
    return c;
  }
  static byte[] all(InputStream in, int max) throws IOException {
    try (InputStream i = in) {
      ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384];
      for (int n; (n = i.read(b)) > 0; ) { o.write(b, 0, n); if (o.size() > max) throw new IOException("too large"); }
      return o.toByteArray();
    }
  }
  static byte[] get(String u, int max) throws IOException {
    HttpURLConnection c = open(u);
    try { int s = c.getResponseCode(); if (s != 200) throw new IOException("answer " + s); return all(c.getInputStream(), max); } finally { c.disconnect(); }
  }
  static String sha(byte[] b) {
    try { StringBuilder s = new StringBuilder(); for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) s.append(String.format("%02x", x)); return s.toString(); } catch (Exception e) { return ""; }
  }
  /** Sounds and radical drawings, kept in the phone's cache so they work offline. */
  byte[] media(String u) {
    try {
      URL url = new URL(u);
      if (!url.getProtocol().equals("https") || !url.getHost().endsWith(".wanikani.com") || url.getHost().equals("api.wanikani.com")) return null;
      File dir = new File(ctx.getCacheDir(), "media"), f = new File(dir, sha(u.getBytes(StandardCharsets.UTF_8)));
      if (f.length() > 0) return all(new FileInputStream(f), 8 << 20);
      byte[] b = get(u, 8 << 20);
      dir.mkdirs();
      File t = File.createTempFile("media", null, dir);
      try (FileOutputStream o = new FileOutputStream(t)) { o.write(b); }
      t.renameTo(f);
      return b;
    } catch (Exception e) { return null; }
  }
}
