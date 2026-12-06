package com.genesis.assistente;

import android.app.Activity;
import android.app.SearchManager;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.hardware.ConsumerIrManager;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.AudioManager;
import android.media.session.MediaController;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.KeyEvent;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;
import java.util.Set;

/**
 * Controles do celular pedidos por voz (v14): música tocando sozinha, mídia, volume, lanterna,
 * brilho, Wi-Fi, modo avião, Bluetooth, telas de configuração, lista de apps e infravermelho.
 * Todas devolvem {"ok":bool,"msg":texto}.
 */
final class DeviceTools {
    static final int REQ_BT = 8;
    static volatile String pendingBt = null;
    private static final Handler H = new Handler(Looper.getMainLooper());

    private DeviceTools() { }

    private static String res(boolean ok, String msg) { return PhoneTools.res(ok, msg); }

    static String dispatch(Activity a, String action, String arg) {
        try {
            switch (action) {
                case "play": return play(a, arg);
                case "playurl": return playUrl(a, arg);
                case "media": return media(a, arg);
                case "volume": return volume(a, arg);
                case "torch": return torch(a, arg);
                case "brightness": return brightness(a, arg);
                case "ringer": return ringer(a, arg);
                case "panel": return panel(a, arg);
                case "bluetooth": return bluetooth(a, arg);
                case "settings": return settings(a, arg);
                case "openpkg": return openPkg(a, arg);
                case "mediaAccess": return res(MediaListener.enabled(a), "");
                case "mediaAccessOpen":
                    start(a, new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"));
                    return res(true, "");
                default: return res(false, "acao");
            }
        } catch (Throwable t) {
            return res(false, "erro: " + t);
        }
    }

    private static void start(final Activity a, final Intent it) {
        it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        a.runOnUiThread(() -> {
            try { a.startActivity(it); } catch (Throwable ignored) { }
        });
    }

    private static boolean installed(PackageManager pm, String pkg) {
        try {
            pm.getPackageInfo(pkg, 0);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    /* ---------- lista de apps instalados (para abrir pelo nome) ---------- */
    static String apps(Context c) {
        JSONArray out = new JSONArray();
        try {
            PackageManager pm = c.getPackageManager();
            Intent main = new Intent(Intent.ACTION_MAIN);
            main.addCategory(Intent.CATEGORY_LAUNCHER);
            List<ResolveInfo> l = pm.queryIntentActivities(main, 0);
            for (ResolveInfo ri : l) {
                if (ri.activityInfo == null) continue;
                JSONObject o = new JSONObject();
                o.put("l", String.valueOf(ri.loadLabel(pm)));
                o.put("p", ri.activityInfo.packageName);
                out.put(o);
            }
        } catch (Throwable ignored) { }
        return out.toString();
    }

    static String openPkg(Activity a, String pkg) {
        PackageManager pm = a.getPackageManager();
        Intent it = pm.getLaunchIntentForPackage(pkg);
        if (it == null) return res(false, "notfound");
        start(a, it);
        return res(true, pkg);
    }

    /* ---------- música: tocar sozinho ---------- */
    private static final String[][] MUSIC = {
            {"spotify", "com.spotify.music", "Spotify"},
            {"youtube music", "com.google.android.apps.youtube.music", "YouTube Music"},
            {"deezer", "deezer.android.app", "Deezer"},
            {"amazon music", "com.amazon.mp3", "Amazon Music"},
            {"apple music", "com.apple.android.music", "Apple Music"},
            {"soundcloud", "com.soundcloud.android", "SoundCloud"},
            {"tidal", "com.aspiro.tidal", "Tidal"},
            {"palco mp3", "com.studiosol.palcomp3", "Palco MP3"},
    };
    private static final String YT = "com.google.android.youtube";

    static String play(final Activity a, String json) throws Exception {
        JSONObject o = new JSONObject(json);
        final String q = o.optString("q", "").trim();
        String app = PhoneTools.norm(o.optString("app", ""));
        PackageManager pm = a.getPackageManager();
        if (q.isEmpty()) return res(false, "vazio");

        if (app.equals("youtube")) return youtube(a, pm, q);
        String pkg = null, label = null;
        for (String[] m : MUSIC) {
            if (!app.isEmpty() && (app.contains(m[0]) || m[0].contains(app))) {
                if (!installed(pm, m[1])) return res(false, "notinstalled:" + m[2]);
                pkg = m[1];
                label = m[2];
                break;
            }
        }
        if (pkg == null) {
            for (String[] m : MUSIC) {
                if (installed(pm, m[1])) { pkg = m[1]; label = m[2]; break; }
            }
        }
        if (pkg == null) return youtube(a, pm, q);

        final Bundle ex = new Bundle();
        ex.putString(MediaStore.EXTRA_MEDIA_FOCUS, "vnd.android.cursor.item/*");
        ex.putString(SearchManager.QUERY, q);

        /* 1) o player já está aberto e o Gênesis tem acesso às notificações: manda tocar direto */
        MediaController mc = MediaListener.controller(a, pkg);
        if (mc != null) {
            mc.getTransportControls().playFromSearch(q, ex);
            return res(true, "session:" + label);
        }
        /* 2) abre o player pedindo "toque esta busca" */
        Intent it = new Intent(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH);
        it.putExtra(MediaStore.EXTRA_MEDIA_FOCUS, "vnd.android.cursor.item/*");
        it.putExtra(SearchManager.QUERY, q);
        it.setPackage(pkg);
        if (it.resolveActivity(pm) != null) start(a, it);
        else {
            Intent v = new Intent(Intent.ACTION_VIEW, Uri.parse(pkg.equals("com.spotify.music")
                    ? "spotify:search:" + Uri.encode(q) : "https://www.google.com/search?q=" + Uri.encode(q)));
            if (pkg.equals("com.spotify.music")) v.setPackage(pkg);
            start(a, v);
        }
        /* 3) com o player aberto, se ainda não tocou, manda tocar pela sessão dele */
        final String p = pkg;
        final boolean access = MediaListener.enabled(a);
        if (access) {
            for (long d : new long[]{3500, 7000}) {
                H.postDelayed(() -> {
                    try {
                        MediaController c = MediaListener.controller(a, p);
                        if (c != null && !MediaListener.playing(c)) c.getTransportControls().playFromSearch(q, ex);
                    } catch (Throwable ignored) { }
                }, d);
            }
        }
        return res(true, (access ? "intent+session:" : "intent:") + label);
    }

    /**
     * v14.1: abre a música exata (link da faixa ou do vídeo) no app e, se ele não começar sozinho,
     * aperta o play. Players como Spotify e YouTube Music abrem a busca sem tocar, mas tocam um link exato.
     */
    static String playUrl(final Activity a, String json) throws Exception {
        JSONObject o = new JSONObject(json);
        String url = o.optString("url", "");
        final String pkg = o.optString("pkg", "");
        PackageManager pm = a.getPackageManager();
        if (url.isEmpty()) return res(false, "vazio");
        if (!pkg.isEmpty() && !installed(pm, pkg)) return res(false, "notinstalled");
        final boolean spot = pkg.equals("com.spotify.music");
        /* v17: no Spotify, a faixa exata vai pela sessão de mídia ("tocar este URI"), que começa a tocar na hora */
        final String spUri = spot ? spotifyUri(url, o.optString("web", "")) : null;
        final boolean access = MediaListener.enabled(a);
        if (spot && spUri != null && access) {
            MediaController mc = MediaListener.controller(a, pkg);
            if (mc != null) {
                try {
                    mc.getTransportControls().playFromUri(Uri.parse(spUri), new Bundle());
                    watchPlay(a, pkg, spUri, System.currentTimeMillis(), true);
                    return res(true, "session");
                } catch (Throwable ignored) { }
            }
        }
        Intent it = new Intent(Intent.ACTION_VIEW, Uri.parse(spUri != null ? spUri : url));
        if (!pkg.isEmpty()) it.setPackage(pkg);
        if (it.resolveActivity(pm) == null) {
            it = new Intent(Intent.ACTION_VIEW, Uri.parse(o.optString("web", url)));
            if (!pkg.isEmpty()) it.setPackage(pkg);
            if (it.resolveActivity(pm) == null) it.setPackage(null);
        }
        start(a, it);
        watchPlay(a, pkg, spUri, System.currentTimeMillis(), false);
        return res(true, spot && !access ? "url:noaccess" : "url");
    }

    /** spotify:track:ID a partir do link do Spotify (open.spotify.com/track/ID) ou do próprio URI. */
    static String spotifyUri(String url, String web) {
        for (String s : new String[]{url, web}) {
            if (s == null) continue;
            if (s.startsWith("spotify:")) return s;
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("open\\.spotify\\.com/(?:intl-[a-z]+/)?(track|album|playlist|artist|episode)/([A-Za-z0-9]+)").matcher(s);
            if (m.find()) return "spotify:" + m.group(1) + ":" + m.group(2);
        }
        return null;
    }

    /**
     * Depois de abrir o player: espera a sessão de mídia dele aparecer (até ~15 s) e garante que a música
     * certa comece. No Spotify manda "tocar este URI"; nos outros, "play". Sem acesso às notificações, aperta
     * a tecla de play do sistema.
     */
    private static void watchPlay(final Activity a, final String pkg, final String spUri, final long t0, final boolean sentUri) {
        final AudioManager am = (AudioManager) a.getSystemService(Context.AUDIO_SERVICE);
        final int[] step = {0};
        final boolean[] uriSent = {sentUri};
        final long[] lastAct = {sentUri ? t0 : 0};
        final Runnable[] tick = new Runnable[1];
        tick[0] = () -> {
            try {
                long el = System.currentTimeMillis() - t0;
                if (el > 16000) return;
                MediaController c = pkg.isEmpty() ? null : MediaListener.controller(a, pkg);
                boolean playing = c != null ? MediaListener.playing(c) : (am != null && am.isMusicActive());
                if (c != null) {
                    long since = System.currentTimeMillis() - lastAct[0];
                    if (spUri != null && !uriSent[0] && el > 1500) {
                        /* mesmo que o Spotify esteja tocando outra coisa, troca para a faixa pedida */
                        c.getTransportControls().playFromUri(Uri.parse(spUri), new Bundle());
                        uriSent[0] = true;
                        lastAct[0] = System.currentTimeMillis();
                    } else if (!playing && since > 2500 && el > 2500) {
                        if (step[0] == 0) c.getTransportControls().play();
                        else if (step[0] == 1 && spUri != null) c.getTransportControls().playFromUri(Uri.parse(spUri), new Bundle());
                        else if (step[0] == 2) mediaKey(am, KeyEvent.KEYCODE_MEDIA_PLAY);
                        else return;
                        step[0]++;
                        lastAct[0] = System.currentTimeMillis();
                    } else if (playing && (spUri == null || uriSent[0]) && since > 2500) {
                        return;
                    }
                } else if (!playing && el > 4000 && step[0] < 2 && System.currentTimeMillis() - lastAct[0] > 3000) {
                    mediaKey(am, KeyEvent.KEYCODE_MEDIA_PLAY);
                    step[0]++;
                    lastAct[0] = System.currentTimeMillis();
                } else if (playing && c == null && el > 4000) {
                    return;
                }
            } catch (Throwable ignored) { }
            H.postDelayed(tick[0], 700);
        };
        H.postDelayed(tick[0], 700);
    }

    private static void mediaKey(AudioManager am, int code) {
        if (am == null) return;
        am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, code));
        am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, code));
    }

    private static String youtube(Activity a, PackageManager pm, String q) {
        Intent it = new Intent(Intent.ACTION_SEARCH);
        it.setPackage(YT);
        it.putExtra("query", q);
        if (it.resolveActivity(pm) == null) {
            it = new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.youtube.com/results?search_query=" + Uri.encode(q)));
        }
        start(a, it);
        return res(true, "youtube:YouTube");
    }

    /* ---------- controle do que está tocando ---------- */
    static String media(Activity a, String what) {
        int code;
        switch (what) {
            case "pause": code = KeyEvent.KEYCODE_MEDIA_PAUSE; break;
            case "play": code = KeyEvent.KEYCODE_MEDIA_PLAY; break;
            case "next": code = KeyEvent.KEYCODE_MEDIA_NEXT; break;
            case "prev": code = KeyEvent.KEYCODE_MEDIA_PREVIOUS; break;
            case "stop": code = KeyEvent.KEYCODE_MEDIA_STOP; break;
            default: code = KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE;
        }
        AudioManager am = (AudioManager) a.getSystemService(Context.AUDIO_SERVICE);
        if (am == null) return res(false, "noaudio");
        am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, code));
        am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, code));
        return res(true, what);
    }

    /* ---------- volume da mídia ---------- */
    static String volume(Activity a, String what) {
        AudioManager am = (AudioManager) a.getSystemService(Context.AUDIO_SERVICE);
        if (am == null) return res(false, "noaudio");
        int s = AudioManager.STREAM_MUSIC, f = AudioManager.FLAG_SHOW_UI;
        int max = am.getStreamMaxVolume(s);
        switch (what) {
            case "up": am.adjustStreamVolume(s, AudioManager.ADJUST_RAISE, f); am.adjustStreamVolume(s, AudioManager.ADJUST_RAISE, 0); break;
            case "down": am.adjustStreamVolume(s, AudioManager.ADJUST_LOWER, f); am.adjustStreamVolume(s, AudioManager.ADJUST_LOWER, 0); break;
            case "mute": am.adjustStreamVolume(s, AudioManager.ADJUST_MUTE, f); break;
            case "unmute": am.adjustStreamVolume(s, AudioManager.ADJUST_UNMUTE, f); break;
            case "max": am.setStreamVolume(s, max, f); break;
            default:
                int pct = Math.max(0, Math.min(100, Integer.parseInt(what.trim())));
                am.setStreamVolume(s, Math.round(max * pct / 100f), f);
        }
        int now = am.getStreamVolume(s);
        return res(true, String.valueOf(max > 0 ? Math.round(now * 100f / max) : 0));
    }

    /* ---------- lanterna ---------- */
    private static volatile boolean torchOn = false;
    private static volatile boolean torchCb = false;

    static String torch(Activity a, String what) throws Exception {
        CameraManager cm = (CameraManager) a.getSystemService(Context.CAMERA_SERVICE);
        if (cm == null) return res(false, "nocam");
        String id = null;
        for (String c : cm.getCameraIdList()) {
            Boolean fl = cm.getCameraCharacteristics(c).get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
            if (fl != null && fl) { id = c; break; }
        }
        if (id == null) return res(false, "noflash");
        if (!torchCb) {
            torchCb = true;
            final String fid = id;
            cm.registerTorchCallback(new CameraManager.TorchCallback() {
                @Override public void onTorchModeChanged(String cameraId, boolean enabled) {
                    if (fid.equals(cameraId)) torchOn = enabled;
                }
            }, H);
        }
        boolean on = what.equals("on") || (what.equals("toggle") && !torchOn);
        try {
            cm.setTorchMode(id, on);
        } catch (android.hardware.camera2.CameraAccessException e) {
            /* a câmera está aberta (ex.: o fundo do HUD): o app libera a câmera e tenta de novo */
            return res(false, "busy: " + e.getReason());
        }
        torchOn = on;
        return res(true, on ? "on" : "off");
    }

    /* ---------- brilho da tela (precisa da permissão "alterar configurações do sistema") ---------- */
    static String brightness(Activity a, String what) {
        if (!Settings.System.canWrite(a)) {
            Intent it = new Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:" + a.getPackageName()));
            start(a, it);
            return res(false, "perm");
        }
        android.content.ContentResolver cr = a.getContentResolver();
        if (what.equals("auto")) {
            Settings.System.putInt(cr, Settings.System.SCREEN_BRIGHTNESS_MODE, Settings.System.SCREEN_BRIGHTNESS_MODE_AUTOMATIC);
            return res(true, "auto");
        }
        Settings.System.putInt(cr, Settings.System.SCREEN_BRIGHTNESS_MODE, Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL);
        int cur = Settings.System.getInt(cr, Settings.System.SCREEN_BRIGHTNESS, 128);
        int v;
        switch (what) {
            case "up": v = Math.min(255, cur + 51); break;
            case "down": v = Math.max(5, cur - 51); break;
            case "max": v = 255; break;
            case "min": v = 5; break;
            default: v = Math.max(5, Math.min(255, Math.round(Integer.parseInt(what.trim()) * 2.55f)));
        }
        Settings.System.putInt(cr, Settings.System.SCREEN_BRIGHTNESS, v);
        final float wv = v / 255f;
        a.runOnUiThread(() -> {
            try {
                android.view.WindowManager.LayoutParams lp = a.getWindow().getAttributes();
                lp.screenBrightness = wv;
                a.getWindow().setAttributes(lp);
            } catch (Throwable ignored) { }
        });
        return res(true, String.valueOf(Math.round(v / 2.55f)));
    }

    /* ---------- modo silencioso / vibrar / som ---------- */
    static String ringer(Activity a, String what) {
        AudioManager am = (AudioManager) a.getSystemService(Context.AUDIO_SERVICE);
        if (am == null) return res(false, "noaudio");
        int m = what.equals("silent") ? AudioManager.RINGER_MODE_SILENT
                : what.equals("vibrate") ? AudioManager.RINGER_MODE_VIBRATE : AudioManager.RINGER_MODE_NORMAL;
        try {
            am.setRingerMode(m);
            return res(true, what);
        } catch (SecurityException e) {
            start(a, new Intent("android.settings.NOTIFICATION_POLICY_ACCESS_SETTINGS"));
            return res(false, "perm");
        }
    }

    /* ---------- painéis rápidos do Android (Wi-Fi, internet e modo avião, NFC, volume) ---------- */
    static String panel(Activity a, String which) {
        PackageManager pm = a.getPackageManager();
        String act, fb;
        switch (which) {
            case "wifi": act = "android.settings.panel.action.WIFI"; fb = Settings.ACTION_WIFI_SETTINGS; break;
            case "nfc": act = "android.settings.panel.action.NFC"; fb = Settings.ACTION_NFC_SETTINGS; break;
            case "volume": act = "android.settings.panel.action.VOLUME"; fb = Settings.ACTION_SOUND_SETTINGS; break;
            case "airplane": act = "android.settings.panel.action.INTERNET_CONNECTIVITY"; fb = Settings.ACTION_AIRPLANE_MODE_SETTINGS; break;
            default: act = "android.settings.panel.action.INTERNET_CONNECTIVITY"; fb = Settings.ACTION_WIRELESS_SETTINGS;
        }
        Intent it = new Intent(act);
        if (Build.VERSION.SDK_INT < 29 || it.resolveActivity(pm) == null) {
            it = new Intent(fb);
            if (it.resolveActivity(pm) == null) it = new Intent(Settings.ACTION_SETTINGS);
            start(a, it);
            return res(true, "settings");
        }
        start(a, it);
        return res(true, "panel");
    }

    /* ---------- Bluetooth ---------- */
    static String bluetooth(Activity a, String arg) {
        BluetoothManager bm = (BluetoothManager) a.getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter ad = bm != null ? bm.getAdapter() : null;
        if (ad == null) return res(false, "nobt");
        if (Build.VERSION.SDK_INT >= 31 && a.checkSelfPermission("android.permission.BLUETOOTH_CONNECT") != PackageManager.PERMISSION_GRANTED) {
            pendingBt = arg;
            a.runOnUiThread(() -> a.requestPermissions(new String[]{"android.permission.BLUETOOTH_CONNECT"}, REQ_BT));
            return res(false, "perm");
        }
        if (arg.equals("on")) {
            if (ad.isEnabled()) return res(true, "already");
            start(a, new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE));
            return res(true, "asked");
        }
        if (arg.equals("off")) {
            if (!ad.isEnabled()) return res(true, "already");
            boolean done = false;
            try { done = Build.VERSION.SDK_INT < 33 && ad.disable(); } catch (Throwable ignored) { }
            if (done) return res(true, "off");
            start(a, new Intent(Settings.ACTION_BLUETOOTH_SETTINGS));
            return res(true, "settings");
        }
        if (arg.startsWith("connect:")) {
            String want = PhoneTools.norm(arg.substring(8));
            if (!ad.isEnabled()) start(a, new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE));
            BluetoothDevice best = null;
            int bestScore = 0;
            Set<BluetoothDevice> bonded = ad.getBondedDevices();
            if (bonded != null) {
                for (BluetoothDevice d : bonded) {
                    String n = PhoneTools.norm(d.getName());
                    if (n.isEmpty()) continue;
                    int sc = n.equals(want) ? 100 : n.startsWith(want) ? 80 : n.contains(want) ? 60
                            : (want.length() >= 3 && want.contains(n)) ? 40 : 0;
                    if (sc > bestScore) { bestScore = sc; best = d; }
                }
            }
            if (best == null) {
                start(a, new Intent(Settings.ACTION_BLUETOOTH_SETTINGS));
                return res(false, "notpaired");
            }
            String name = best.getName();
            boolean conn = false;
            try { conn = (Boolean) best.getClass().getMethod("isConnected").invoke(best); } catch (Throwable ignored) { }
            if (conn) return res(true, "already:" + name);
            /* o Android não deixa apps comuns conectarem fones/caixas sozinhos: abre a tela com o aparelho na lista */
            start(a, new Intent(Settings.ACTION_BLUETOOTH_SETTINGS));
            return res(true, (ad.isEnabled() ? "settings:" : "enable:") + name);
        }
        start(a, new Intent(Settings.ACTION_BLUETOOTH_SETTINGS));
        return res(true, "settings");
    }

    /* ---------- telas de configuração ---------- */
    static String settings(Activity a, String which) {
        String act;
        switch (which) {
            case "location": act = Settings.ACTION_LOCATION_SOURCE_SETTINGS; break;
            case "display": act = Settings.ACTION_DISPLAY_SETTINGS; break;
            case "sound": act = Settings.ACTION_SOUND_SETTINGS; break;
            case "battery": act = Intent.ACTION_POWER_USAGE_SUMMARY; break;
            case "bluetooth": act = Settings.ACTION_BLUETOOTH_SETTINGS; break;
            case "wifi": act = Settings.ACTION_WIFI_SETTINGS; break;
            case "apps": act = Settings.ACTION_APPLICATION_SETTINGS; break;
            case "storage": act = Settings.ACTION_INTERNAL_STORAGE_SETTINGS; break;
            case "date": act = Settings.ACTION_DATE_SETTINGS; break;
            case "hotspot": act = Settings.ACTION_WIRELESS_SETTINGS; break;
            case "data": act = Settings.ACTION_DATA_ROAMING_SETTINGS; break;
            case "airplane": act = Settings.ACTION_AIRPLANE_MODE_SETTINGS; break;
            case "auren":
                start(a, new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.getPackageName())));
                return res(true, which);
            default: act = Settings.ACTION_SETTINGS;
        }
        Intent it = new Intent(act);
        if (it.resolveActivity(a.getPackageManager()) == null) it = new Intent(Settings.ACTION_SETTINGS);
        start(a, it);
        return res(true, which);
    }

    /* ---------- infravermelho ---------- */
    static String irInfo(Context c) {
        try {
            ConsumerIrManager ir = (ConsumerIrManager) c.getSystemService(Context.CONSUMER_IR_SERVICE);
            if (ir == null || !ir.hasIrEmitter()) return "{\"has\":false}";
            JSONArray fr = new JSONArray();
            ConsumerIrManager.CarrierFrequencyRange[] rs = ir.getCarrierFrequencies();
            if (rs != null) {
                for (ConsumerIrManager.CarrierFrequencyRange r : rs) {
                    fr.put(new JSONArray().put(r.getMinFrequency()).put(r.getMaxFrequency()));
                }
            }
            return new JSONObject().put("has", true).put("freqs", fr).toString();
        } catch (Throwable t) {
            return "{\"has\":false,\"err\":" + JSONObject.quote(String.valueOf(t)) + "}";
        }
    }

    /** Envia um sinal: frequência da portadora (Hz) e tempos liga/desliga em microssegundos. "" = ok. */
    static String irSend(Context c, int freq, String csv) {
        try {
            ConsumerIrManager ir = (ConsumerIrManager) c.getSystemService(Context.CONSUMER_IR_SERVICE);
            if (ir == null || !ir.hasIrEmitter()) return "este celular não tem emissor infravermelho";
            String[] p = csv.split(",");
            int[] pat = new int[p.length];
            long total = 0;
            for (int i = 0; i < p.length; i++) {
                pat[i] = Math.max(1, Integer.parseInt(p[i].trim()));
                total += pat[i];
            }
            if (pat.length == 0) return "sinal vazio";
            if (total > 1900000) return "sinal longo demais";
            ir.transmit(freq, pat);
            return "";
        } catch (Throwable t) {
            return String.valueOf(t);
        }
    }
}
