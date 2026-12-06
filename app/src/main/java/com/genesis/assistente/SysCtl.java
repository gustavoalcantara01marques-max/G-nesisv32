package com.genesis.assistente;

import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.nfc.NfcAdapter;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import org.json.JSONObject;

import java.lang.reflect.Method;

import rikka.shizuku.Shizuku;

/**
 * v25: Voice Authorization — liga e desliga Wi-Fi, Bluetooth, dados móveis, modo avião, localização e NFC,
 * SEM você tocar na tela, depois do "sim" por voz. Tenta, nesta ordem:
 * 1. Shizuku (se instalado e autorizado): comando do sistema, direto;
 * 2. Acessibilidade do Gênesis: abre o painel oficial e toca no botão certo;
 * 3. o jeito oficial do Android (painel ou janela "Permitir"), avisando que falta um toque seu.
 * Depois CONFERE o estado de verdade e responde em window.__sysRes(id, json). Nunca diz que fez sem conferir.
 */
final class SysCtl {
    private SysCtl() { }
    static final int REQ_SHIZUKU = 25;
    /** v31: tudo o que o Gênesis liga e desliga por voz (e confere de verdade) */
    static final String[] KINDS = {"wifi", "bluetooth", "aviao", "dados", "localizacao", "nfc", "naoperturbe", "rotacao", "brilhoauto", "economia", "escuro", "hotspot", "sincronizacao"};
    /** v31: estes não têm um interruptor numa tela própria: a Acessibilidade toca no bloco das Configurações rápidas */
    static boolean viaQuick(String kind) { return kind.startsWith("qs:") || kind.equals("naoperturbe") || kind.equals("economia") || kind.equals("escuro") || kind.equals("hotspot") || kind.equals("rotacao"); }

    /** v31: o jeito oficial, sem toque nenhum, quando o Android já deu a permissão ao Gênesis. */
    static boolean direct(Context c, String kind, boolean on) {
        try {
            switch (kind) {
                case "naoperturbe": {
                    android.app.NotificationManager nm = (android.app.NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
                    if (nm == null || !nm.isNotificationPolicyAccessGranted()) return false;
                    nm.setInterruptionFilter(on ? android.app.NotificationManager.INTERRUPTION_FILTER_PRIORITY : android.app.NotificationManager.INTERRUPTION_FILTER_ALL);
                    return true;
                }
                case "rotacao":
                    if (!Settings.System.canWrite(c)) return false;
                    return Settings.System.putInt(c.getContentResolver(), Settings.System.ACCELEROMETER_ROTATION, on ? 1 : 0);
                case "brilhoauto":
                    if (!Settings.System.canWrite(c)) return false;
                    return Settings.System.putInt(c.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS_MODE, on ? Settings.System.SCREEN_BRIGHTNESS_MODE_AUTOMATIC : Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL);
                case "sincronizacao":
                    android.content.ContentResolver.setMasterSyncAutomatically(on);
                    return true;
                default: return false;
            }
        } catch (Throwable t) { return false; }
    }

    /* ---------- estado atual ---------- */
    static Boolean get(Context c, String kind) {
        try {
            switch (kind) {
                case "wifi": { WifiManager w = (WifiManager) c.getApplicationContext().getSystemService(Context.WIFI_SERVICE); return w != null && w.isWifiEnabled(); }
                case "bluetooth": { BluetoothManager bm = (BluetoothManager) c.getSystemService(Context.BLUETOOTH_SERVICE); BluetoothAdapter a = bm == null ? null : bm.getAdapter(); return a == null ? null : a.isEnabled(); }
                case "aviao": return Settings.Global.getInt(c.getContentResolver(), Settings.Global.AIRPLANE_MODE_ON, 0) != 0;
                case "dados": return Settings.Global.getInt(c.getContentResolver(), "mobile_data", 1) != 0;
                case "localizacao": { LocationManager lm = (LocationManager) c.getSystemService(Context.LOCATION_SERVICE); return lm != null && (Build.VERSION.SDK_INT >= 28 ? lm.isLocationEnabled() : lm.isProviderEnabled(LocationManager.GPS_PROVIDER)); }
                case "nfc": { NfcAdapter n = NfcAdapter.getDefaultAdapter(c); return n == null ? null : n.isEnabled(); }
                /* v31: mais configurações por voz */
                case "naoperturbe": { android.app.NotificationManager nm = (android.app.NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); return nm == null ? null : nm.getCurrentInterruptionFilter() > android.app.NotificationManager.INTERRUPTION_FILTER_ALL; }
                case "rotacao": return Settings.System.getInt(c.getContentResolver(), Settings.System.ACCELEROMETER_ROTATION, 0) == 1;
                case "brilhoauto": return Settings.System.getInt(c.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS_MODE, 0) == Settings.System.SCREEN_BRIGHTNESS_MODE_AUTOMATIC;
                case "economia": { PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE); return pm == null ? null : pm.isPowerSaveMode(); }
                case "escuro": {
                    android.app.UiModeManager um = (android.app.UiModeManager) c.getSystemService(Context.UI_MODE_SERVICE);
                    int m = um == null ? -1 : um.getNightMode();
                    if (m == android.app.UiModeManager.MODE_NIGHT_YES) return true;
                    if (m == android.app.UiModeManager.MODE_NIGHT_NO) return false;
                    return (android.content.res.Resources.getSystem().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES;
                }
                case "hotspot": {
                    WifiManager w = (WifiManager) c.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                    if (w == null) return null;
                    Method m = w.getClass().getDeclaredMethod("isWifiApEnabled");
                    m.setAccessible(true);
                    return (Boolean) m.invoke(w);
                }
                case "sincronizacao": return android.content.ContentResolver.getMasterSyncAutomatically();
                default: return null;
            }
        } catch (Throwable t) { return null; }
    }
    static String state(Context c) {
        JSONObject o = new JSONObject();
        try {
            for (String k : KINDS) { Boolean b = get(c, k); o.put(k, b == null ? JSONObject.NULL : b); }
            o.put("acess", accessOn(c));
            o.put("shizuku", shizuku());
            o.put("temp", thermalTemp(c));
        } catch (Throwable ignored) { }
        return o.toString();
    }
    static boolean accessOn(Context c) { return AurenAccess.on(); }
    /** "off" (não instalado ou parado), "noperm" (precisa autorizar), "ok" */
    static String shizuku() {
        try {
            if (!Shizuku.pingBinder()) return "off";
            if (Shizuku.isPreV11()) return "off";
            return Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED ? "ok" : "noperm";
        } catch (Throwable t) { return "off"; }
    }
    static String shizukuAsk(Activity a) {
        String s = shizuku();
        if ("ok".equals(s)) return "ok";
        if ("noperm".equals(s)) { try { Shizuku.requestPermission(REQ_SHIZUKU); return "pedido"; } catch (Throwable t) { return "erro"; } }
        /* não está rodando: abre o app Shizuku (ou a página dele) */
        try {
            Intent i = a.getPackageManager().getLaunchIntentForPackage("moe.shizuku.privileged.api");
            if (i != null) { a.startActivity(i); return "abrir"; }
            a.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://shizuku.rikka.app/")));
            return "instalar";
        } catch (Throwable t) { return "erro"; }
    }
    /** roda um comando de sistema pelo Shizuku (como o "adb shell") */
    static int sh(String cmd) {
        try {
            Method m = Shizuku.class.getDeclaredMethod("newProcess", String[].class, String[].class, String.class);
            m.setAccessible(true);
            Process p = (Process) m.invoke(null, new String[]{"sh", "-c", cmd}, null, null);
            return p.waitFor();
        } catch (Throwable t) { return -1; }
    }
    static String[] cmds(String kind, boolean on) {
        String e = on ? "enable" : "disable";
        switch (kind) {
            case "wifi": return new String[]{"cmd wifi set-wifi-enabled " + (on ? "enabled" : "disabled"), "svc wifi " + e};
            case "bluetooth": return new String[]{"cmd bluetooth_manager " + e, "svc bluetooth " + e};
            case "dados": return new String[]{"svc data " + e, "cmd phone data " + e};
            case "aviao": return new String[]{"cmd connectivity airplane-mode " + e};
            case "localizacao": return new String[]{"cmd location set-location-enabled " + on, "settings put secure location_mode " + (on ? "3" : "0")};
            case "nfc": return new String[]{"svc nfc " + e};
            case "naoperturbe": return new String[]{"cmd notification set_dnd " + (on ? "priority" : "off")};
            case "rotacao": return new String[]{"settings put system accelerometer_rotation " + (on ? 1 : 0)};
            case "brilhoauto": return new String[]{"settings put system screen_brightness_mode " + (on ? 1 : 0)};
            case "economia": return new String[]{"cmd power set-mode " + (on ? 1 : 0), "settings put global low_power " + (on ? 1 : 0)};
            case "escuro": return new String[]{"cmd uimode night " + (on ? "yes" : "no")};
            case "sincronizacao": return new String[0];
            default: return new String[0];
        }
    }
    /* ---------- tela oficial de cada coisa ---------- */
    static Intent panel(Context c, String kind, boolean on) {
        switch (kind) {
            case "wifi": return new Intent(Build.VERSION.SDK_INT >= 29 ? Settings.Panel.ACTION_WIFI : Settings.ACTION_WIFI_SETTINGS);
            case "dados": return new Intent(Build.VERSION.SDK_INT >= 29 ? Settings.Panel.ACTION_INTERNET_CONNECTIVITY : Settings.ACTION_DATA_ROAMING_SETTINGS);
            case "aviao": return new Intent(Settings.ACTION_AIRPLANE_MODE_SETTINGS);
            case "bluetooth":
                if (on && (Build.VERSION.SDK_INT < 31 || c.checkSelfPermission("android.permission.BLUETOOTH_CONNECT") == PackageManager.PERMISSION_GRANTED))
                    return new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
                return new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);
            case "localizacao": return new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
            case "nfc": return new Intent(Settings.ACTION_NFC_SETTINGS);
            /* v31: rotação e brilho automático: a tela "Alterar configurações do sistema" (um toque libera para sempre) */
            case "rotacao": case "brilhoauto":
                return new Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:" + c.getPackageName()));
            case "naoperturbe": return new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS);
            case "economia": return new Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS);
            case "escuro": return new Intent(Settings.ACTION_DISPLAY_SETTINGS);
            case "hotspot": return new Intent(Settings.ACTION_WIRELESS_SETTINGS);
            case "sincronizacao": return new Intent(Settings.ACTION_SYNC_SETTINGS);
            default: return new Intent(Settings.ACTION_SETTINGS);
        }
    }
    private static void out(String id, JSONObject o) {
        MainActivity.jsStatic("window.__sysRes&&__sysRes(" + JSONObject.quote(id) + "," + JSONObject.quote(o.toString()) + ")");
    }
    private static boolean waitFor(Context c, String kind, boolean on, long ms) {
        long end = System.currentTimeMillis() + ms;
        while (System.currentTimeMillis() < end) {
            Boolean b = get(c, kind);
            if (b != null && b == on) return true;
            try { Thread.sleep(350); } catch (InterruptedException e) { return false; }
        }
        Boolean b = get(c, kind);
        return b != null && b == on;
    }
    /** pede a mudança (já confirmada por voz no Gênesis) e responde depois de conferir */
    static void set(final Activity a, final String kind, final boolean on, final String id) {
        new Thread(() -> {
            JSONObject o = new JSONObject();
            try {
                o.put("kind", kind); o.put("on", on);
                boolean custom = kind.startsWith("qs:");
                Boolean now = custom ? null : get(a, kind);
                if (now != null && now == on) { o.put("ok", true); o.put("how", "ja"); out(id, o); return; }
                /* 0. v31: jeito oficial direto (permissão já dada) */
                if (!custom && direct(a, kind, on) && waitFor(a, kind, on, 3000)) { o.put("ok", true); o.put("how", "direto"); out(id, o); return; }
                /* v31: bloco qualquer das Configurações rápidas ("ative o bloco X"): só a Acessibilidade consegue */
                if (custom) {
                    if (!AurenAccess.on()) { o.put("ok", false); o.put("how", "acess"); o.put("need", "acess"); out(id, o); return; }
                    AurenAccess.Task t = AurenAccess.startQuick(kind, on, 9000);
                    long end = System.currentTimeMillis() + 9500;
                    while (System.currentTimeMillis() < end && !t.done) Thread.sleep(250);
                    o.put("ok", t.done && t.clicks > 0); o.put("how", "rapidas"); o.put("estado", t.after == null ? JSONObject.NULL : t.after);
                    if (!t.done) o.put("need", "achar");
                    out(id, o); return;
                }
                /* 1. Shizuku */
                if ("ok".equals(shizuku())) {
                    for (String cmd : cmds(kind, on)) { sh(cmd); if (waitFor(a, kind, on, 4000)) { o.put("ok", true); o.put("how", "shizuku"); out(id, o); return; } }
                }
                /* 2. Acessibilidade: abre a tela oficial e o serviço toca no botão */
                boolean acc = AurenAccess.on();
                /* v31: Não perturbe, economia, tema escuro, ponto de acesso e rotação: pelo bloco das Configurações rápidas */
                if (acc && viaQuick(kind)) {
                    AurenAccess.startQuick(kind, on, 9000);
                    if (waitFor(a, kind, on, 9500)) { o.put("ok", true); o.put("how", "rapidas"); out(id, o); return; }
                    AurenAccess.task = null;
                }
                Intent it = panel(a, kind, on);
                it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (acc) {
                    boolean req = BluetoothAdapter.ACTION_REQUEST_ENABLE.equals(it.getAction());
                    AurenAccess.start(kind, on, !req, 9000);
                    a.runOnUiThread(() -> { try { a.startActivity(it); } catch (Throwable ignored) { } });
                    if (waitFor(a, kind, on, 9000)) { o.put("ok", true); o.put("how", "acess"); out(id, o); return; }
                    AurenAccess.task = null;
                    o.put("ok", false); o.put("how", "acess"); o.put("need", "toque"); out(id, o); return;
                }
                /* 3. jeito oficial: falta um toque */
                a.runOnUiThread(() -> { try { a.startActivity(it); } catch (Throwable ignored) { } });
                boolean ok = waitFor(a, kind, on, 12000);
                o.put("ok", ok); o.put("how", "painel"); if (!ok) o.put("need", "toque");
            } catch (Throwable t) {
                try { o.put("ok", false); o.put("err", String.valueOf(t.getMessage())); } catch (Throwable ignored) { }
            }
            out(id, o);
        }).start();
    }
    static void openAccessSettings(Activity a) {
        try { a.startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Throwable ignored) { }
    }
    /* ---------- temperatura (modelagem longa e modo de combate) ---------- */
    static double thermalTemp(Context c) {
        try { Intent b = c.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED)); return b == null ? -1 : b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, -10) / 10.0; } catch (Throwable t) { return -1; }
    }
    static String thermal(Context c) {
        JSONObject o = new JSONObject();
        try {
            o.put("temp", thermalTemp(c));
            int st = -1;
            if (Build.VERSION.SDK_INT >= 29) { PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE); if (pm != null) st = pm.getCurrentThermalStatus(); }
            o.put("status", st);
        } catch (Throwable ignored) { }
        return o.toString();
    }
}
