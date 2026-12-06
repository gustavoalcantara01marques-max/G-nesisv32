package com.genesis.assistente;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * v24: banco SQLite do celular (auren.db) para a memória com busca por sentido e o histórico do modo de combate.
 * Cada lembrança guarda um vetor (256 números) calculado pelo Gênesis; a busca compara o vetor da pergunta com
 * todos (similaridade de cosseno) aqui mesmo, sem internet.
 */
final class MemDb extends SQLiteOpenHelper {
    private static MemDb inst;

    static synchronized MemDb get(Context c) {
        if (inst == null) inst = new MemDb(c.getApplicationContext());
        return inst;
    }

    private MemDb(Context c) { super(c, "auren.db", null, 2); }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE mem(id TEXT PRIMARY KEY, kind TEXT, text TEXT, c TEXT, t INTEGER, uses INTEGER, vec BLOB)");
        db.execSQL("CREATE TABLE fight(id TEXT PRIMARY KEY, t INTEGER, json TEXT)");
        db.execSQL("CREATE TABLE kv(k TEXT PRIMARY KEY, v TEXT)");
        onUpgrade(db, 1, 2);
    }

    /* v25: eventos de uso (inteligência preditiva, fica só no celular) */
    @Override public void onUpgrade(SQLiteDatabase db, int a, int b) {
        if (a < 2) { db.execSQL("CREATE TABLE IF NOT EXISTS ev(t INTEGER, k TEXT, d TEXT)"); db.execSQL("CREATE INDEX IF NOT EXISTS ev_t ON ev(t)"); }
    }

    /* ---------- v25: chave → valor (projetos do Blueprint, tarefas, preferências) ---------- */
    void kvPut(String k, String v) { try { ContentValues c = new ContentValues(); c.put("k", k); c.put("v", v); getWritableDatabase().insertWithOnConflict("kv", null, c, SQLiteDatabase.CONFLICT_REPLACE); } catch (Throwable ignored) { } }
    String kvGet(String k) { try (Cursor c = getReadableDatabase().rawQuery("SELECT v FROM kv WHERE k=?", new String[]{k})) { return c.moveToNext() ? c.getString(0) : ""; } catch (Throwable t) { return ""; } }
    void kvDel(String k) { try { getWritableDatabase().delete("kv", "k=?", new String[]{k}); } catch (Throwable ignored) { } }
    String kvList(String prefix) {
        JSONArray a = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT k FROM kv WHERE k LIKE ? ORDER BY k", new String[]{prefix.replace("%", "") + "%"})) { while (c.moveToNext()) a.put(c.getString(0)); } catch (Throwable ignored) { }
        return a.toString();
    }
    void evAdd(String k, String d) {
        try {
            ContentValues c = new ContentValues(); c.put("t", System.currentTimeMillis()); c.put("k", k); c.put("d", d);
            SQLiteDatabase db = getWritableDatabase(); db.insert("ev", null, c);
            /* guarda só os últimos 60 dias */
            db.delete("ev", "t<?", new String[]{String.valueOf(System.currentTimeMillis() - 60L * 86400000L)});
        } catch (Throwable ignored) { }
    }
    String evList(long since) {
        JSONArray a = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT t,k,d FROM ev WHERE t>=? ORDER BY t LIMIT 20000", new String[]{String.valueOf(since)})) {
            while (c.moveToNext()) { JSONObject o = new JSONObject(); o.put("t", c.getLong(0)); o.put("k", c.getString(1)); o.put("d", c.getString(2)); a.put(o); }
        } catch (Throwable ignored) { }
        return a.toString();
    }
    void evWipe() { try { getWritableDatabase().delete("ev", null, null); } catch (Throwable ignored) { } }

    /* ---------- memória ---------- */
    String memPut(String json) {
        try {
            JSONObject o = new JSONObject(json);
            ContentValues v = new ContentValues();
            v.put("id", o.getString("id"));
            v.put("kind", o.optString("kind", "nota"));
            v.put("text", o.optString("text", ""));
            v.put("c", o.optString("c", ""));
            v.put("t", o.optLong("t", System.currentTimeMillis()));
            v.put("uses", o.optInt("uses", 0));
            String vb = o.optString("vec", "");
            if (!vb.isEmpty()) v.put("vec", Base64.decode(vb, Base64.DEFAULT));
            getWritableDatabase().insertWithOnConflict("mem", null, v, SQLiteDatabase.CONFLICT_REPLACE);
            return "ok";
        } catch (Throwable t) {
            return "erro: " + t.getMessage();
        }
    }

    void memDel(String id) { try { getWritableDatabase().delete("mem", "id=?", new String[]{id}); } catch (Throwable ignored) { } }

    void memWipe() { try { getWritableDatabase().delete("mem", null, null); } catch (Throwable ignored) { } }

    String memAll() {
        JSONArray a = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id,kind,text,c,t,uses FROM mem ORDER BY t", null)) {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("id", c.getString(0));
                o.put("kind", c.getString(1));
                o.put("text", c.getString(2));
                o.put("c", c.getString(3));
                o.put("t", c.getLong(4));
                o.put("uses", c.getInt(5));
                a.put(o);
            }
        } catch (Throwable ignored) { }
        return a.toString();
    }

    private static float[] floats(byte[] b) {
        if (b == null) return null;
        ByteBuffer bb = ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN);
        float[] f = new float[b.length / 4];
        for (int i = 0; i < f.length; i++) f[i] = bb.getFloat();
        return f;
    }

    /** busca por sentido: cosseno entre o vetor da pergunta e o de cada lembrança (os vetores já vêm normalizados) */
    String memSearch(String qb64, int k) {
        JSONArray out = new JSONArray();
        float[] q = floats(Base64.decode(qb64, Base64.DEFAULT));
        if (q == null) return out.toString();
        List<Object[]> res = new ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id,vec FROM mem", null)) {
            while (c.moveToNext()) {
                float[] v = floats(c.getBlob(1));
                if (v == null || v.length != q.length) continue;
                double s = 0;
                for (int i = 0; i < q.length; i++) s += q[i] * v[i];
                res.add(new Object[]{c.getString(0), s});
            }
        } catch (Throwable ignored) { }
        Collections.sort(res, (x, y) -> Double.compare((Double) y[1], (Double) x[1]));
        try {
            for (int i = 0; i < Math.min(Math.max(1, k), res.size()); i++) {
                JSONObject o = new JSONObject();
                o.put("id", res.get(i)[0]);
                o.put("s", Math.round((Double) res.get(i)[1] * 1000) / 1000.0);
                out.put(o);
            }
        } catch (Throwable ignored) { }
        return out.toString();
    }

    /* ---------- histórico do modo de combate ---------- */
    void fightPut(String id, String json) {
        try {
            ContentValues v = new ContentValues();
            v.put("id", id);
            v.put("t", new JSONObject(json).optLong("t", System.currentTimeMillis()));
            v.put("json", json);
            getWritableDatabase().insertWithOnConflict("fight", null, v, SQLiteDatabase.CONFLICT_REPLACE);
        } catch (Throwable ignored) { }
    }

    String fightList(int n) {
        JSONArray a = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT json FROM fight ORDER BY t DESC LIMIT " + Math.max(1, Math.min(200, n)), null)) {
            while (c.moveToNext()) a.put(new JSONObject(c.getString(0)));
        } catch (Throwable ignored) { }
        return a.toString();
    }

    void fightDel(String id) { try { getWritableDatabase().delete("fight", "id=?", new String[]{id}); } catch (Throwable ignored) { } }
}
