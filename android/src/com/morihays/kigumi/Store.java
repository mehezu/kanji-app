package com.morihays.kigumi;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import org.json.JSONArray;

/** One simple table: store name, key, JSON value. The web side owns the meaning. */
final class Store extends SQLiteOpenHelper {
  Store(Context c) { super(c, "kigumi.db", null, 1); }
  @Override public void onCreate(SQLiteDatabase d) { d.execSQL("CREATE TABLE kv(s TEXT NOT NULL,k TEXT NOT NULL,v TEXT NOT NULL,PRIMARY KEY(s,k)) WITHOUT ROWID"); }
  @Override public void onUpgrade(SQLiteDatabase d, int a, int b) { }
  @Override public void onDowngrade(SQLiteDatabase d, int a, int b) { }
  @Override public void onConfigure(SQLiteDatabase d) { d.enableWriteAheadLogging(); }

  synchronized String load(String s) {
    StringBuilder b = new StringBuilder("[");
    try (Cursor c = getReadableDatabase().rawQuery("SELECT v FROM kv WHERE s=?", new String[]{s})) {
      while (c.moveToNext()) { if (b.length() > 1) b.append(','); b.append(c.getString(0)); }
    }
    return b.append(']').toString();
  }
  synchronized String get(String s, String k) {
    try (Cursor c = getReadableDatabase().rawQuery("SELECT v FROM kv WHERE s=? AND k=?", new String[]{s, k})) { return c.moveToFirst() ? c.getString(0) : ""; }
  }
  /** All or nothing. */
  synchronized boolean batch(String json) {
    SQLiteDatabase d = getWritableDatabase();
    d.beginTransaction();
    try {
      JSONArray a = new JSONArray(json);
      for (int i = 0; i < a.length(); i++) {
        JSONArray o = a.getJSONArray(i);
        String op = o.getString(0), s = o.getString(1);
        if (op.equals("put")) {
          ContentValues v = new ContentValues();
          v.put("s", s); v.put("k", o.getString(2)); v.put("v", o.getString(3));
          d.insertWithOnConflict("kv", null, v, SQLiteDatabase.CONFLICT_REPLACE);
        } else if (op.equals("del")) d.delete("kv", "s=? AND k=?", new String[]{s, o.getString(2)});
        else d.delete("kv", "s=?", new String[]{s});
      }
      d.setTransactionSuccessful();
      return true;
    } catch (Exception e) { android.util.Log.e("Kigumi", "save failed: " + e.getClass().getSimpleName()); return false; }
    finally { d.endTransaction(); }
  }
}
