package com.morihays.kigumi;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** A thin shell: the screens are web pages kept inside the app; storage, network and updates are here. */
public final class MainActivity extends Activity {
  private static final String HOST = "kigumi.local", HOME = "https://" + HOST + "/index.html";
  private static MainActivity live;
  private final Handler ui = new Handler(Looper.getMainLooper());
  private final ExecutorService wkQ = Executors.newSingleThreadExecutor(), bg = Executors.newSingleThreadExecutor();
  private final ConcurrentHashMap<Integer, String> bodies = new ConcurrentHashMap<>();
  private FrameLayout root;
  private WebView web;
  private Store store;
  private Net net;
  private Updater up;
  private TextToSpeech tts;
  private boolean isReady, ttsOk;
  private volatile long lastCheck;
  private long leftAt;
  private volatile String fileOut = "", fileIn = "";
  private final Runnable watchdog = () -> { if (!isReady && up.onTrial()) { up.rollback(); load(); } };

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    live = this;
    store = new Store(getApplicationContext()); net = new Net(getApplicationContext()); up = new Updater(getApplicationContext());
    root = new FrameLayout(this);
    root.setBackgroundColor(getColor(R.color.bg));
    if (Build.VERSION.SDK_INT >= 30) {
      getWindow().setDecorFitsSystemWindows(false);
      root.setOnApplyWindowInsetsListener((v, in) -> {
        Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
        v.setPadding(i.left, i.top, i.right, i.bottom);
        return WindowInsets.CONSUMED;
      });
    }
    setContentView(root);
    makeWeb();
    load();
  }

  @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
  private void makeWeb() {
    web = new WebView(this);
    web.setBackgroundColor(Color.TRANSPARENT);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setGeolocationEnabled(false);
    if (Build.VERSION.SDK_INT >= 29 && Build.VERSION.SDK_INT < 33) s.setForceDark(WebSettings.FORCE_DARK_OFF); // the page has its own dark theme
    web.setDefaultFocusHighlightEnabled(false); web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    web.addJavascriptInterface(new Bridge(), "Native");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return serve(r.getUrl()); }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { root.removeView(web); web.destroy(); makeWeb(); load(); return true; }
    });
    root.addView(web, new FrameLayout.LayoutParams(-1, -1));
  }
  private void load() {
    isReady = false;
    up.choose();
    web.loadUrl(HOME);
    ui.removeCallbacks(watchdog);
    ui.postDelayed(watchdog, 25000);
  }

  private WebResourceResponse serve(Uri u) {
    if (!HOST.equals(u.getHost())) return answer(403, "text/plain", new ByteArrayInputStream(new byte[0]));
    String p = u.getPath() == null || u.getPath().equals("/") ? "index.html" : u.getPath().substring(1);
    try {
      if (p.equals("media")) {
        byte[] b = net.media(u.getQueryParameter("u"));
        return b == null ? answer(404, "text/plain", new ByteArrayInputStream(new byte[0])) : answer(200, b.length > 0 && b[0] == '<' ? "image/svg+xml" : "audio/mpeg", new ByteArrayInputStream(b));
      }
      InputStream in = p.startsWith("fonts/") && !p.contains("..") ? getAssets().open(p) : up.open(p);
      if (in != null) return answer(200, type(p), in);
    } catch (Exception e) { }
    return answer(404, "text/plain", new ByteArrayInputStream(new byte[0]));
  }
  private static WebResourceResponse answer(int code, String type, InputStream in) {
    WebResourceResponse r = new WebResourceResponse(type, type.startsWith("text") || type.contains("json") ? "utf-8" : null, in);
    r.setStatusCodeAndReasonPhrase(code, code == 200 ? "OK" : "No");
    r.setResponseHeaders(Collections.singletonMap("Cache-Control", "no-store"));
    return r;
  }
  private static String type(String p) {
    return p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".woff2") ? "font/woff2" : p.endsWith(".svg") ? "image/svg+xml" : "application/octet-stream";
  }

  private void js(String fn, String... args) {
    StringBuilder b = new StringBuilder("window.__kg&&__kg." + fn + "&&__kg." + fn + "(");
    for (int i = 0; i < args.length; i++) b.append(i > 0 ? "," : "").append(args[i]);
    String code = b.append(")").toString();
    ui.post(() -> { if (web != null) web.evaluateJavascript(code, null); });
  }
  static void tell(String msg) { if (live != null) live.js("toast", JSONObject.quote(msg)); }

  @SuppressWarnings("deprecation")
  @Override public void onBackPressed() {
    if (!isReady) { moveTaskToBack(true); return; }
    web.evaluateJavascript("!!(window.__kg&&__kg.back&&__kg.back())", v -> { if (!"true".equals(v)) moveTaskToBack(true); });
  }
  @Override protected void onResume() {
    super.onResume(); web.onResume();
    // A waiting update slips in when you come back after a break.
    if (leftAt > 0 && System.currentTimeMillis() - leftAt > 600000 && up.pending() > 0) load();
    else if (isReady && leftAt > 0) js("resume");
  }
  @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); js("dark"); }
  @Override protected void onPause() { super.onPause(); leftAt = System.currentTimeMillis(); js("pause"); }
  @Override protected void onDestroy() {
    if (live == this) live = null;
    ui.removeCallbacksAndMessages(null);
    if (tts != null) tts.shutdown();
    root.removeAllViews(); web.destroy(); web = null; wkQ.shutdown(); bg.shutdown(); store.close();
    super.onDestroy();
  }

  @Override protected void onActivityResult(int req, int res, Intent d) {
    super.onActivityResult(req, res, d);
    if (res != RESULT_OK || d == null || d.getData() == null) return;
    Uri u = d.getData();
    bg.execute(() -> {
      try {
        if (req == 1) {
          try (OutputStream o = getContentResolver().openOutputStream(u, "wt")) { o.write(fileOut.getBytes(StandardCharsets.UTF_8)); }
          fileOut = ""; tell("Backup saved");
        } else {
          fileIn = new String(Net.all(getContentResolver().openInputStream(u), 64 << 20), StandardCharsets.UTF_8);
          js("file");
        }
      } catch (Exception e) { tell("That file couldn’t be used"); }
    });
  }
  private File backupFile() { return new File(getFilesDir(), "backup/auto.json"); }

  /** What the page can ask the phone to do. */
  private final class Bridge {
    @JavascriptInterface public String dbLoad(String s) { return store.load(s); }
    @JavascriptInterface public String dbGet(String s, String k) { return store.get(s, k); }
    @JavascriptInterface public boolean dbBatch(String j) { return store.batch(j); }
    @JavascriptInterface public void setToken(String t) { net.setToken(t); }
    @JavascriptInterface public boolean hasToken() { return net.hasToken(); }
    @JavascriptInterface public void wk(int id, String method, String url, String body) {
      wkQ.execute(() -> {
        Net.Res r = net.wk(method, url, body);
        bodies.put(id, r.body);
        js("http", "" + id, "" + r.status, JSONObject.quote(r.headers));
      });
    }
    @JavascriptInterface public String takeBody(int id) { String b = bodies.remove(id); return b == null ? "" : b; }
    @JavascriptInterface public void ready() { ui.post(() -> { isReady = true; ui.removeCallbacks(watchdog); up.ready(); checkUpdate(false); }); }
    @JavascriptInterface public String info() {
      try { return new JSONObject().put("web", up.current()).put("shell", up.shell).put("android", Build.VERSION.SDK_INT).put("phone", Build.MANUFACTURER + " " + Build.MODEL).toString(); } catch (Exception e) { return "{}"; }
    }
    @JavascriptInterface public void checkUpdate(boolean force) {
      long now = System.currentTimeMillis();
      if (!force && now - lastCheck < 1800000) return;
      lastCheck = now;
      bg.execute(() -> { JSONObject r = up.check(); if (force || !"error".equals(r.optString("state"))) js("update", JSONObject.quote(r.toString())); });
    }
    @JavascriptInterface public void applyWeb() { ui.post(MainActivity.this::load); }
    @JavascriptInterface public void installShell() { bg.execute(() -> { String e = up.installShell(MainActivity.this); if (e != null) tell(e); }); }
    @JavascriptInterface public void saveFile(String name, String text) {
      fileOut = text;
      ui.post(() -> { try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name), 1); } catch (Exception e) { tell("This phone has no file picker"); } });
    }
    @JavascriptInterface public void pickFile() { ui.post(() -> { try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), 2); } catch (Exception e) { tell("This phone has no file picker"); } }); }
    @JavascriptInterface public String takeFile() { String s = fileIn; fileIn = ""; return s; }
    @JavascriptInterface public void autoBackup(String text) {
      bg.execute(() -> {
        File f = backupFile(), t = new File(f.getPath() + ".tmp"); f.getParentFile().mkdirs();
        try (FileOutputStream o = new FileOutputStream(t)) { o.write(text.getBytes(StandardCharsets.UTF_8)); } catch (Exception e) { return; }
        t.renameTo(f);
      });
    }
    @JavascriptInterface public String readAutoBackup() { try { return new String(Net.all(new FileInputStream(backupFile()), 64 << 20), StandardCharsets.UTF_8); } catch (Exception e) { return ""; } }
    @JavascriptInterface public void setReminder(boolean on, int h, int m, String counts) {
      Reminder.set(getApplicationContext(), on, h, m, counts);
      if (on && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) ui.post(() -> requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 3));
    }
    @JavascriptInterface public void speak(String t) {
      ui.post(() -> {
        if (tts == null) tts = new TextToSpeech(MainActivity.this, st -> { ttsOk = st == TextToSpeech.SUCCESS && tts.setLanguage(Locale.JAPAN) >= 0; say(t); }); else say(t);
      });
    }
    private void say(String t) { if (ttsOk) tts.speak(t, TextToSpeech.QUEUE_FLUSH, null, "s"); else tell("Add a Japanese voice in your phone’s text-to-speech settings"); }
    @JavascriptInterface public boolean isDark() { return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES; }
    @JavascriptInterface public void setBars(boolean dark) {
      ui.post(() -> {
        int bg = Color.parseColor(dark ? "#17212b" : "#eef1ee");
        root.setBackgroundColor(bg);
        if (Build.VERSION.SDK_INT < 35) { getWindow().setStatusBarColor(bg); getWindow().setNavigationBarColor(bg); }
        if (Build.VERSION.SDK_INT >= 30) {
          int m = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
          getWindow().getInsetsController().setSystemBarsAppearance(dark ? 0 : m, m);
        } else getWindow().getDecorView().setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
      });
    }
    @JavascriptInterface public void copy(String t) { ui.post(() -> getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Kigumi", t))); }
    @JavascriptInterface public void buzz() { ui.post(() -> web.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)); }
  }
}
