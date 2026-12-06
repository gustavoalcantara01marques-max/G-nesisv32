package com.genesis.assistente;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.PowerManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * v28: sensores do celular para a voz ("como estão os sensores", "para onde estou apontando", "o celular está
 * nivelado", "quanta luz tem aqui", "quantos passos hoje", "estou parado?"). Só liga o sensor na hora do pedido,
 * lê por alguns décimos de segundo e desliga (nada fica lendo em segundo plano). Resposta em window.__sensorsDone.
 */
final class Sensors28 {
    private Sensors28() { }

    private static HandlerThread ht;
    private static Handler h;

    private static synchronized Handler handler() {
        if (h == null) {
            ht = new HandlerThread("auren-sensores");
            ht.start();
            h = new Handler(ht.getLooper());
        }
        return h;
    }

    private static final int[][] LIST = {
            {Sensor.TYPE_ACCELEROMETER}, {Sensor.TYPE_GYROSCOPE}, {Sensor.TYPE_MAGNETIC_FIELD}, {Sensor.TYPE_LIGHT}, {Sensor.TYPE_PROXIMITY},
            {Sensor.TYPE_PRESSURE}, {Sensor.TYPE_STEP_COUNTER}, {Sensor.TYPE_STEP_DETECTOR}, {Sensor.TYPE_GRAVITY}, {Sensor.TYPE_ROTATION_VECTOR},
            {Sensor.TYPE_AMBIENT_TEMPERATURE}, {Sensor.TYPE_RELATIVE_HUMIDITY}};
    private static final String[] NAMES = {"acelerometro", "giroscopio", "magnetometro", "luz", "proximidade", "pressao", "passos", "detector_passos", "gravidade", "rotacao", "temperatura", "umidade"};

    static void read(final Activity a, final String id, final String kinds, final int ms) {
        final SensorManager sm = (SensorManager) a.getSystemService(Context.SENSOR_SERVICE);
        final List<String> K = new ArrayList<>();
        for (String k : (kinds == null ? "" : kinds).split(",")) if (!k.trim().isEmpty()) K.add(k.trim());
        final JSONObject out = new JSONObject();
        final List<SensorEventListener> regs = new ArrayList<>();
        final float[] grav = new float[3], mag = new float[3], rotv = new float[5];
        final boolean[] has = new boolean[4];
        final ArrayList<float[]> acc = new ArrayList<>();
        final float[] light = {Float.NaN}, prox = {Float.NaN}, press = {Float.NaN}, steps = {Float.NaN};
        final int[] magAcc = {-1};
        try {
            JSONArray L = new JSONArray();
            for (int i = 0; i < LIST.length; i++) if (sm != null && sm.getDefaultSensor(LIST[i][0]) != null) L.put(NAMES[i]);
            out.put("list", L);
        } catch (Throwable ignored) { }
        if (sm == null) { reply(id, out); return; }
        SensorEventListener l = new SensorEventListener() {
            @Override public void onSensorChanged(SensorEvent e) {
                int t = e.sensor.getType();
                float[] v = e.values;
                if (t == Sensor.TYPE_ACCELEROMETER) { grav[0] = grav[0] * .8f + v[0] * .2f; grav[1] = grav[1] * .8f + v[1] * .2f; grav[2] = grav[2] * .8f + v[2] * .2f; if (!has[0]) { grav[0] = v[0]; grav[1] = v[1]; grav[2] = v[2]; } has[0] = true; acc.add(new float[]{v[0], v[1], v[2]}); }
                else if (t == Sensor.TYPE_MAGNETIC_FIELD) { System.arraycopy(v, 0, mag, 0, 3); has[1] = true; }
                else if (t == Sensor.TYPE_ROTATION_VECTOR) { System.arraycopy(v, 0, rotv, 0, Math.min(5, v.length)); has[2] = true; }
                else if (t == Sensor.TYPE_LIGHT) light[0] = v[0];
                else if (t == Sensor.TYPE_PROXIMITY) prox[0] = v[0];
                else if (t == Sensor.TYPE_PRESSURE) press[0] = v[0];
                else if (t == Sensor.TYPE_STEP_COUNTER) steps[0] = v[0];
            }

            @Override public void onAccuracyChanged(Sensor s, int acc0) { if (s.getType() == Sensor.TYPE_MAGNETIC_FIELD) magAcc[0] = acc0; }
        };
        java.util.LinkedHashSet<Integer> types = new java.util.LinkedHashSet<>();
        for (String k : K) {
            switch (k) {
                case "luz": types.add(Sensor.TYPE_LIGHT); break;
                case "proximidade": types.add(Sensor.TYPE_PROXIMITY); break;
                case "pressao": types.add(Sensor.TYPE_PRESSURE); break;
                case "bussola": types.add(Sensor.TYPE_ROTATION_VECTOR); types.add(Sensor.TYPE_ACCELEROMETER); types.add(Sensor.TYPE_MAGNETIC_FIELD); break;
                case "nivel": case "movimento": types.add(Sensor.TYPE_ACCELEROMETER); break;
                case "passos":
                    if (Build.VERSION.SDK_INT < 29 || a.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED) types.add(Sensor.TYPE_STEP_COUNTER);
                    break;
                default: break;
            }
        }
        Handler hh = handler();
        for (int t : types) {
            Sensor s = sm.getDefaultSensor(t);
            if (s == null) continue;
            try { if (sm.registerListener(l, s, SensorManager.SENSOR_DELAY_GAME, hh)) regs.add(l); } catch (Throwable ignored) { }
        }
        hh.postDelayed(() -> {
            try { sm.unregisterListener(l); } catch (Throwable ignored) { }
            try {
                if (!Float.isNaN(light[0])) out.put("lux", light[0]);
                if (!Float.isNaN(prox[0])) {
                    Sensor ps = sm.getDefaultSensor(Sensor.TYPE_PROXIMITY);
                    float max = ps != null ? ps.getMaximumRange() : 5f;
                    out.put("prox", prox[0]);
                    out.put("near", prox[0] < max * 0.9f);
                }
                if (!Float.isNaN(press[0])) { out.put("hpa", press[0]); out.put("alt", SensorManager.getAltitude(SensorManager.PRESSURE_STANDARD_ATMOSPHERE, press[0])); }
                if (has[0]) { out.put("gx", grav[0]); out.put("gy", grav[1]); out.put("gz", grav[2]); }
                if (K.contains("bussola")) {
                    float[] R = new float[9];
                    boolean okR = false;
                    if (has[2]) { SensorManager.getRotationMatrixFromVector(R, rotv); okR = true; }
                    else if (has[0] && has[1]) okR = SensorManager.getRotationMatrix(R, null, grav, mag);
                    if (okR) {
                        float g = (float) Math.sqrt(grav[0] * grav[0] + grav[1] * grav[1] + grav[2] * grav[2]);
                        boolean upright = has[0] && g > 1 && Math.abs(grav[2]) / g < 0.7f;
                        float[] Rr = R;
                        if (upright) { Rr = new float[9]; SensorManager.remapCoordinateSystem(R, SensorManager.AXIS_X, SensorManager.AXIS_Z, Rr); }
                        float[] or = new float[3];
                        SensorManager.getOrientation(Rr, or);
                        double az = Math.toDegrees(or[0]);
                        if (az < 0) az += 360;
                        out.put("az", az);
                        out.put("cam", upright);
                        if (magAcc[0] >= 0) out.put("acc", magAcc[0]);
                    }
                }
                if (K.contains("movimento") && acc.size() > 4) {
                    double s = 0, s2 = 0;
                    for (float[] v : acc) { double m = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); s += m; s2 += m * m; }
                    double mu = s / acc.size();
                    out.put("mstd", Math.sqrt(Math.max(0, s2 / acc.size() - mu * mu)));
                }
                if (K.contains("passos") && !Float.isNaN(steps[0])) stepsOut(a, steps[0], out);
                if (K.contains("temp")) {
                    try {
                        Intent bi = a.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                        if (bi != null) out.put("bat", bi.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10.0);
                        if (Build.VERSION.SDK_INT >= 29) out.put("th", ((PowerManager) a.getSystemService(Context.POWER_SERVICE)).getCurrentThermalStatus());
                    } catch (Throwable ignored) { }
                }
            } catch (Throwable ignored) { }
            reply(id, out);
        }, Math.max(250, Math.min(3000, ms)));
    }

    /** Passos de hoje: o contador do Android soma desde que o celular ligou; guardo o valor da 1ª leitura do dia. */
    private static void stepsOut(Context c, float val, JSONObject out) throws Exception {
        SharedPreferences p = c.getSharedPreferences("auren_passos", Context.MODE_PRIVATE);
        String day = new SimpleDateFormat("yyyyMMdd", Locale.US).format(new Date());
        float base = p.getFloat("base", -1);
        String bday = p.getString("day", "");
        long bt = p.getLong("t", 0);
        boolean first = false;
        if (!day.equals(bday) || base < 0 || val < base) {
            base = val;
            bt = System.currentTimeMillis();
            first = true;
            p.edit().putFloat("base", base).putString("day", day).putLong("t", bt).apply();
        }
        out.put("steps", Math.round(val - base));
        out.put("since", new SimpleDateFormat("HH:mm", Locale.US).format(new Date(bt)));
        out.put("first", first);
    }

    private static void reply(String id, JSONObject o) {
        MainActivity.jsStatic("window.__sensorsDone&&__sensorsDone(" + JSONObject.quote(id) + "," + JSONObject.quote(o.toString()) + ")");
    }

    /** Permissão de "atividade física" (contador de passos): ok, ask (pedi agora) ou denied. */
    static String stepsPerm(final Activity a) {
        if (Build.VERSION.SDK_INT < 29) return "ok";
        if (a.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED) return "ok";
        SharedPreferences p = a.getSharedPreferences("auren_passos", Context.MODE_PRIVATE);
        boolean asked = p.getBoolean("asked", false);
        if (asked && !a.shouldShowRequestPermissionRationale(Manifest.permission.ACTIVITY_RECOGNITION) && p.getInt("asks", 0) >= 2) return "denied";
        p.edit().putBoolean("asked", true).putInt("asks", p.getInt("asks", 0) + 1).apply();
        a.runOnUiThread(() -> { try { a.requestPermissions(new String[]{Manifest.permission.ACTIVITY_RECOGNITION}, 31); } catch (Throwable ignored) { } });
        return "ask";
    }
}
