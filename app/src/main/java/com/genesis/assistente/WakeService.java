package com.genesis.assistente;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.provider.Settings;

import org.json.JSONObject;

import java.util.Locale;

/**
 * Escuta a palavra "Gênesis" em segundo plano (com a tela ligada), offline.
 * Motor: openWakeWord (modelo treinado para "Gênesis", reconhece o som da palavra).
 * - App aberto: avisa a interface para começar a ouvir o comando.
 * - App minimizado: abre o Gênesis (veja launch); se o Android não deixar, mostra um botão e uma notificação.
 */
public class WakeService extends Service {
    static final String CH = "auren_escuta";
    static final String CH_HIT = "auren_chamado";
    static volatile boolean paused = false;
    static volatile long pausedAt = 0;
    static volatile boolean running = false;
    static volatile String lastHeard = "";
    static volatile String lastError = "";
    static volatile String engineUsed = "";
    static volatile float lastScore = 0f;
    /** nota mínima para o openWakeWord disparar (0,25 = muito sensível; 0,75 = exigente) */
    static volatile float thr = 0.6f;
    /** quantas notas seguidas acima do limite são exigidas (menos sensível = mais notas seguidas) */
    static volatile int patience = 2;
    static volatile boolean reload = false;

    static final String PREF = "auren_escuta";

    /* ---------- disponibilidade dos motores ---------- */
    static boolean owwAvailable(Context c) {
        return OrtNet.available() && assetExists(c, "oww/genesis.onnx")
                && assetExists(c, "oww/melspectrogram.onnx") && assetExists(c, "oww/embedding_model.onnx");
    }

    /** Explica, em uma frase, por que a escuta não está disponível (ou "" se estiver tudo certo). */
    static String diag(Context c) {
        boolean a1 = assetExists(c, "oww/genesis.onnx");
        boolean a2 = assetExists(c, "oww/melspectrogram.onnx");
        boolean a3 = assetExists(c, "oww/embedding_model.onnx");
        if (!a1 || !a2 || !a3) {
            return "faltam arquivos do modelo da palavra no APK (genesis.onnx" + (a1 ? "" : " ausente")
                    + (a2 ? "" : ", melspectrogram.onnx ausente") + (a3 ? "" : ", embedding_model.onnx ausente")
                    + "). Rode o workflow \"Treinar palavra Gênesis\" e gere o APK de novo, com a Release \"palavra-genesis\" publicada.";
        }
        if (!OrtNet.available()) {
            return "a biblioteca ONNX Runtime não carregou neste aparelho: " + OrtNet.lastErr;
        }
        return "";
    }

    private static boolean assetExists(Context c, String p) {
        try (java.io.InputStream in = c.getAssets().open(p)) {
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    /* ---------- preferências ---------- */
    static void loadPrefs(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREF, Context.MODE_PRIVATE);
        thr = Math.max(0.1f, Math.min(0.95f, p.getFloat("thr", 0.6f)));
        patience = thr >= 0.7f ? 3 : thr >= 0.5f ? 2 : 1;
    }

    /** Nota mínima do openWakeWord (o motor é sempre o openWakeWord desde a v12). */
    static void setConfig(Context c, String engine, float t) {
        c.getSharedPreferences(PREF, Context.MODE_PRIVATE).edit().putFloat("thr", t).apply();
        loadPrefs(c);
    }

    /* ---------- motores ---------- */
    private interface Det {
        /** recebe n amostras; devolve true se ouviu "Gênesis" */
        boolean feed(short[] b, int n) throws Exception;
        /** texto para o campo "Ouvido" (ou null se nada novo) */
        String heard();
        void reset();
        void close();
    }

    private final class OwwDet implements Det {
        private final Oww oww;
        private float peak = 0f;
        private long peakAt = 0;
        private int over = 0;

        OwwDet() throws Exception {
            OrtNet mel = new OrtNet(OrtNet.asset(WakeService.this, "oww/melspectrogram.onnx"));
            OrtNet emb = new OrtNet(OrtNet.asset(WakeService.this, "oww/embedding_model.onnx"));
            OrtNet cls = new OrtNet(OrtNet.asset(WakeService.this, "oww/genesis.onnx"));
            long[] sh = cls.inputShape();
            int frames = (sh != null && sh.length >= 2 && sh[1] > 0) ? (int) sh[1] : 16;
            oww = new Oww(mel, emb, cls, frames);
        }

        @Override public boolean feed(short[] b, int n) throws Exception {
            if (n != Oww.CHUNK) return false;
            float s = oww.process(b);
            if (s < 0) return false;
            long now = System.currentTimeMillis();
            if (s > peak || now - peakAt > 1500) { peak = s; peakAt = now; }
            lastScore = s;
            /* só dispara com várias notas seguidas acima do limite: ruído e TV não disparam sozinhos */
            over = s >= thr ? over + 1 : 0;
            return over >= patience;
        }

        @Override public String heard() {
            return String.format(Locale.ROOT, "nível %.2f (dispara em %.2f, %d seguidas)", peak, thr, patience);
        }

        @Override public void reset() { oww.reset(); peak = 0f; over = 0; }

        @Override public void close() { oww.close(); }
    }

    /** Cria o motor openWakeWord. */
    private Det makeDet() {
        if (!owwAvailable(this)) {
            engineUsed = "";
            lastError = "o modelo da palavra Gênesis não veio neste APK.";
            return null;
        }
        try {
            Det d = new OwwDet();
            engineUsed = "openWakeWord";
            lastError = "";
            return d;
        } catch (Throwable t) {
            Throwable c = t.getCause() != null ? t.getCause() : t;
            engineUsed = "";
            lastError = "openWakeWord falhou (" + c + ").";
            return null;
        }
    }

    private volatile boolean stop = false;
    private Thread worker;

    static void send(Context c, String action) {
        Intent i = new Intent(c, WakeService.class).setAction(action);
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
        else c.startService(i);
    }

    static void setPaused(boolean p) {
        paused = p;
        if (p) pausedAt = System.currentTimeMillis();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CH, "Escuta do Gênesis", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Mostra que o Gênesis está ouvindo a palavra de ativação");
            nm.createNotificationChannel(ch);
            NotificationChannel hit = new NotificationChannel(CH_HIT, "Chamado do Gênesis", NotificationManager.IMPORTANCE_HIGH);
            nm.createNotificationChannel(hit);
        }
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pi = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(this, CH)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("Gênesis")
                .setContentText("Ouvindo a palavra “Gênesis” (tela ligada)")
                .setContentIntent(pi)
                .setOngoing(true)
                .build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(11, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(11, n);
        } catch (Throwable t) {
            lastError = "sem permissão para escutar em segundo plano: " + t.getMessage();
            running = false;
            stopSelf();
            return;
        }
        loadPrefs(this);
        worker = new Thread(this::loop, "auren-escuta");
        worker.start();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent == null ? null : intent.getAction();
        if ("stop".equals(a)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if ("pause".equals(a)) setPaused(true);
        if ("resume".equals(a)) setPaused(false);
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        stop = true;
        running = false;
        removeBubble();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    private static void sleep(long ms) {
        try { Thread.sleep(ms); } catch (InterruptedException ignored) { }
    }

    private static String field(String json, String key) {
        try { return new JSONObject(json).optString(key, ""); } catch (Throwable t) { return ""; }
    }

    private static void closeRec(AudioRecord ar) {
        if (ar == null) return;
        try { ar.stop(); } catch (Throwable ignored) { }
        try { ar.release(); } catch (Throwable ignored) { }
    }

    private void loop() {
        Det det = makeDet();
        if (det == null) {
            MainActivity.jsIfVisible("window.__wakeErr&&__wakeErr(" + JSONObject.quote(lastError) + ")");
            running = false;
            stopSelf();
            return;
        }
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        AudioRecord ar = null;
        short[] buf = new short[Oww.CHUNK];
        long lastHit = 0, lastSent = 0;
        int errors = 0;
        while (!stop) {
            if (reload) {
                reload = false;
                closeRec(ar);
                ar = null;
                det.close();
                det = makeDet();
                if (det == null) break;
            }
            /* se ficou pausado e o app não está aberto (ex.: não conseguiu abrir), volta a ouvir */
            if (paused && !MainActivity.visible && System.currentTimeMillis() - pausedAt > 20000) paused = false;
            /* v18: com a tela de AR aberta, o microfone fica livre para as perguntas */
            /* Gênesis: na RA do Gênesis a palavra continua valendo (o microfone só é solto enquanto a RA ouve o pedido) */
            boolean active = !paused && pm.isInteractive();
            if (!active) {
                if (ar != null) { closeRec(ar); ar = null; }
                sleep(300);
                continue;
            }
            try {
                if (ar == null) {
                    int min = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
                    ar = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, 16000,
                            AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, 32000));
                    if (ar.getState() != AudioRecord.STATE_INITIALIZED) {
                        closeRec(ar);
                        ar = null;
                        sleep(1500);
                        continue;
                    }
                    ar.startRecording();
                    det.reset();
                    Barge.attach(ar.getAudioSessionId());
                }
                /* lê exatamente um bloco de 80 ms */
                int got = 0;
                while (got < buf.length && !stop) {
                    int n = ar.read(buf, got, buf.length - got);
                    if (n <= 0) break;
                    got += n;
                }
                if (got < buf.length) { sleep(40); continue; }
                Barge.feed(buf, got);
                boolean wake = det.feed(buf, got);
                errors = 0;
                long now = System.currentTimeMillis();
                if (MainActivity.visible && now - lastSent > 700) {
                    String h = det.heard();
                    if (h != null) {
                        lastSent = now;
                        lastHeard = h;
                        MainActivity.jsIfVisible("window.__wakeHeard&&__wakeHeard(" + JSONObject.quote(h) + ")");
                    }
                }
                if (wake && now - lastHit > 3000) {
                    lastHit = now;
                    det.reset();
                    setPaused(true);
                    closeRec(ar);
                    ar = null;
                    hit();
                }
            } catch (Throwable t) {
                closeRec(ar);
                ar = null;
                if (++errors >= 20) {
                    Throwable c = t.getCause() != null ? t.getCause() : t;
                    lastError = "a escuta parou: " + c;
                    break;
                }
                sleep(1000);
            }
        }
        closeRec(ar);
        if (det != null) det.close();
        if (!stop) {
            running = false;
            MainActivity.jsIfVisible("window.__wakeErr&&__wakeErr(" + JSONObject.quote(lastError) + ")");
            stopSelf();
        }
    }

    private final android.os.Handler main = new android.os.Handler(android.os.Looper.getMainLooper());

    /* ---------- registro das últimas chamadas (aparece em ⚙ → Ativação por voz) ---------- */
    private static final java.util.ArrayDeque<String> LOG = new java.util.ArrayDeque<>();

    static synchronized void log(String s) {
        String t = new java.text.SimpleDateFormat("HH:mm:ss", Locale.ROOT).format(new java.util.Date());
        LOG.addFirst(t + "  " + s);
        while (LOG.size() > 6) LOG.removeLast();
    }

    static synchronized String logJson() {
        org.json.JSONArray a = new org.json.JSONArray();
        for (String x : LOG) a.put(x);
        return a.toString();
    }

    /** o app foi chamado pela palavra e ainda não apareceu (a tela, ao abrir, começa a ouvir) */
    static volatile boolean wakePending = false;
    static volatile long launchAt = 0;
    /** quanto tempo o app levou para aparecer depois da chamada (ms), ou -1 */
    static volatile long openedAfter = -1;

    private void hit() {
        final String sc = String.format(Locale.ROOT, "%.2f", lastScore);
        if (MainActivity.visible && MainActivity.instance != null) {
            log("ouviu Gênesis (nível " + sc + ") com o app aberto");
            MainActivity.instance.wakeHit();
            return;
        }
        /* v20: outro app (ou a tela de AR) na frente: responde ali mesmo, sem trazer o Gênesis para a frente */
        if (MainActivity.instance != null && MainActivity.bgAsk && BgCard.can(this)) {
            log("ouviu Gênesis (nível " + sc + ") em segundo plano: respondendo sem abrir");
            MainActivity.instance.bgWake();
            return;
        }
        final Intent i = new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra("wake", true);
        main.post(() -> launch(i, sc));
    }

    /**
     * Abre o app vindo do segundo plano, em camadas:
     * 1) se o Gênesis for o assistente padrão, pelo caminho oficial dos assistentes (showSession);
     * 2) com um balão visível do Gênesis na tela (janela sobreposta), abre direto e traz a tarefa para a frente;
     * 3) depois de 0,7 s, tenta de novo por PendingIntent com licença de abrir em segundo plano;
     * 4) se em 1,6 s o app não apareceu, o balão vira um botão "Toque para abrir" e sai a notificação.
     */
    private void launch(final Intent i, final String sc) {
        wakePending = true;
        launchAt = System.currentTimeMillis();
        openedAfter = -1;
        final boolean assist = AurenVoiceService.open(this);
        showBubble(i, false);
        if (!assist) {
            try { startActivity(i); } catch (Throwable ignored) { }
            toFront();
        }
        main.postDelayed(() -> {
            if (MainActivity.visible) return;
            if (assist) {
                try { startActivity(i); } catch (Throwable ignored) { }
                toFront();
            }
            try {
                android.os.Bundle opt = null;
                if (Build.VERSION.SDK_INT >= 34) {
                    android.app.ActivityOptions ao = android.app.ActivityOptions.makeBasic();
                    ao.setPendingIntentBackgroundActivityStartMode(android.app.ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED);
                    opt = ao.toBundle();
                }
                PendingIntent pi = PendingIntent.getActivity(this, 3, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT, opt);
                pi.send(this, 0, null, null, null, null, opt);
            } catch (Throwable ignored) { }
        }, 700);
        main.postDelayed(() -> {
            boolean ok = MainActivity.visible;
            lastLaunchOk = ok;
            String via = assist ? " pelo assistente padrão" : "";
            if (ok) {
                removeBubble();
                long ms = openedAfter;
                log("ouviu Gênesis (nível " + sc + ") → abriu sozinho" + via + (ms >= 0 ? " em " + ms + " ms" : ""));
            } else {
                wakePending = false;
                showBubble(i, true);
                notifyHit(i);
                log("ouviu Gênesis (nível " + sc + ") → o Android não deixou abrir sozinho" + via
                        + (Settings.canDrawOverlays(this) ? "; mostrei o botão e a notificação" : "; sem a permissão de sobrepor, só a notificação"));
            }
        }, 1600);
    }

    /** Traz a tarefa do Gênesis para a frente (outro caminho que alguns sistemas aceitam). */
    private void toFront() {
        try {
            android.app.ActivityManager am = (android.app.ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
            java.util.List<android.app.ActivityManager.AppTask> ts = am.getAppTasks();
            if (ts != null && !ts.isEmpty()) ts.get(0).moveToFront();
        } catch (Throwable ignored) { }
    }

    /* ---------- balão do Gênesis sobre os outros apps ---------- */
    private android.view.View bubble;
    private final Runnable dropBubble = this::removeBubble;

    private void removeBubble() {
        main.removeCallbacks(dropBubble);
        if (bubble != null) {
            try { ((android.view.WindowManager) getSystemService(Context.WINDOW_SERVICE)).removeView(bubble); } catch (Throwable ignored) { }
            bubble = null;
        }
    }

    private void showBubble(final Intent i, final boolean tap) {
        if (!Settings.canDrawOverlays(this)) return;
        removeBubble();
        try {
            float d = getResources().getDisplayMetrics().density;
            android.widget.TextView v = new android.widget.TextView(this);
            v.setText(tap ? "◉  Toque para abrir o Gênesis" : "◉  Gênesis");
            v.setTextColor(0xFFFFFFFF);
            v.setTextSize(15f);
            int ph = (int) (20 * d), pv = (int) (12 * d);
            v.setPadding(ph, pv, ph, pv);
            android.graphics.drawable.GradientDrawable bg = new android.graphics.drawable.GradientDrawable();
            bg.setColor(0xF02A1260);
            bg.setCornerRadius(28 * d);
            bg.setStroke(Math.max(1, (int) (1.5f * d)), 0xFF1FB6DC);
            v.setBackground(bg);
            int flags = android.view.WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                    | android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                    | android.view.WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS;
            if (!tap) flags |= android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
            android.view.WindowManager.LayoutParams lp = new android.view.WindowManager.LayoutParams(
                    android.view.WindowManager.LayoutParams.WRAP_CONTENT,
                    android.view.WindowManager.LayoutParams.WRAP_CONTENT,
                    android.view.WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                    flags, android.graphics.PixelFormat.TRANSLUCENT);
            lp.gravity = android.view.Gravity.TOP | android.view.Gravity.CENTER_HORIZONTAL;
            lp.y = (int) (56 * d);
            if (tap) {
                v.setOnClickListener(x -> {
                    removeBubble();
                    wakePending = true;
                    launchAt = System.currentTimeMillis();
                    try { startActivity(i); } catch (Throwable ignored) { }
                    toFront();
                    log("toque no botão do Gênesis");
                });
            }
            ((android.view.WindowManager) getSystemService(Context.WINDOW_SERVICE)).addView(v, lp);
            bubble = v;
            main.postDelayed(dropBubble, tap ? 10000 : 4000);
        } catch (Throwable t) {
            bubble = null;
        }
    }

    /** true/false: se a última chamada conseguiu abrir o app sozinha (para o diagnóstico em ⚙). */
    static volatile Boolean lastLaunchOk = null;

    private void notifyHit(Intent i) {
        PendingIntent pi = PendingIntent.getActivity(this, 2, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(this, CH_HIT)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("Gênesis")
                .setContentText("Toque para falar comigo")
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setFullScreenIntent(pi, true)
                .build();
        ((NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE)).notify(12, n);
    }
}
