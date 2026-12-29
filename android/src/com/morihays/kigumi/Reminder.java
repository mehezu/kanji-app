package com.morihays.kigumi;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import org.json.JSONObject;

/** One gentle notification a day, only when something is due. */
public final class Reminder extends BroadcastReceiver {
  private static SharedPreferences sp(Context c) { return c.getSharedPreferences("remind", Context.MODE_PRIVATE); }
  private static PendingIntent pi(Context c) { return PendingIntent.getBroadcast(c, 1, new Intent(c, Reminder.class).setAction("remind"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }
  static void set(Context c, boolean on, int h, int m, String counts) {
    sp(c).edit().putBoolean("on", on).putInt("h", h).putInt("m", m).putString("n", counts).apply();
    arm(c, on, h, m);
  }
  private static void arm(Context c, boolean on, int h, int m) {
    AlarmManager am = c.getSystemService(AlarmManager.class);
    am.cancel(pi(c));
    if (!on) return;
    Calendar t = Calendar.getInstance();
    t.set(Calendar.HOUR_OF_DAY, h); t.set(Calendar.MINUTE, m); t.set(Calendar.SECOND, 0);
    if (t.getTimeInMillis() <= System.currentTimeMillis() + 1000) t.add(Calendar.DATE, 1);
    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t.getTimeInMillis(), pi(c));
  }
  @Override public void onReceive(Context c, Intent i) {
    SharedPreferences s = sp(c);
    boolean on = s.getBoolean("on", false);
    arm(c, on, s.getInt("h", 8), s.getInt("m", 0));
    if (!on || !"remind".equals(i.getAction())) return;
    int n = -1;
    try { n = new JSONObject(s.getString("n", "{}")).optInt(new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date()), -1); } catch (Exception e) { }
    if (n == 0) return;
    NotificationManager nm = c.getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel("daily", "Daily reminder", NotificationManager.IMPORTANCE_DEFAULT));
    PendingIntent open = PendingIntent.getActivity(c, 2, new Intent(c, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    nm.notify(1, new Notification.Builder(c, "daily").setSmallIcon(R.drawable.ic_mono).setContentTitle(n > 0 ? n + (n == 1 ? " review today" : " reviews today") : "Time for a few reviews").setContentIntent(open).setAutoCancel(true).build());
  }
}
