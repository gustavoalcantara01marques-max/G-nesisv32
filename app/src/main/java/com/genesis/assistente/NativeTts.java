package com.genesis.assistente;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;

import org.json.JSONObject;

import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Voz Piper nativa (biblioteca sherpa-onnx), muito mais rápida que a versão no navegador.
 * Um processo gera o áudio do próximo trecho enquanto o outro toca o atual.
 * Os arquivos ficam em assets/piper-native (modelo, tokens e dados de pronúncia).
 */
final class NativeTts {
    /* v28: nível (0..1, RMS) do que está tocando agora, com queda suave; a interrupção por voz compara com o microfone */
    private static volatile float outRms = 0f;
    private static volatile long outT = 0;

    static float outLevel() {
        long dt = System.currentTimeMillis() - outT;
        if (dt > 700) return 0f;
        return (float) (outRms * Math.pow(0.8, dt / 100.0));
    }

    interface Out { void js(String code); }

    private static final String TTS = "com.k2fsa.sherpa.onnx.OfflineTts";
    private final Context ctx;
    private final Out out;
    private final ExecutorService gen = Executors.newSingleThreadExecutor();
    private final ExecutorService play = Executors.newSingleThreadExecutor();
    private final AtomicInteger token = new AtomicInteger();
    private volatile Object tts;
    private volatile AudioTrack track;
    private volatile boolean loading = false;
    private int sampleRate = 22050;
    float speed = 1.0f;

    NativeTts(Context ctx, Out out) {
        this.ctx = ctx;
        this.out = out;
    }

    static boolean available(Context c) {
        return Refl.has(TTS) && Refl.assetDirExists(c, "piper-native");
    }

    boolean ready() { return tts != null; }

    /** Último problema da voz (aparece em ⚙ para diagnóstico). */
    volatile String lastErr = "";
    private volatile String lib = "";

    /** Versão da biblioteca sherpa-onnx (vazio se não der para ler). */
    private static String libVersion() {
        try {
            Class<?> v = Class.forName("com.k2fsa.sherpa.onnx.VersionInfo");
            Object comp = v.getField("Companion").get(null);
            return String.valueOf(comp.getClass().getMethod("getVersion").invoke(comp));
        } catch (Throwable t) {
            return "";
        }
    }

    String info() {
        return "{\"ready\":" + (tts != null) + ",\"err\":" + q(lastErr) + ",\"lib\":" + q(lib) + ",\"rate\":" + sampleRate + "}";
    }

    private static String why(Throwable e) {
        Throwable c = e;
        while (c.getCause() != null && c.getCause() != c) c = c.getCause();
        String m = c.getMessage();
        return c.getClass().getSimpleName() + (m != null ? ": " + m : "");
    }

    private static String q(String s) { return JSONObject.quote(s == null ? "" : s); }

    void init() {
        if (tts != null) { out.js("window.__nttsState&&__nttsState(true,'')"); return; }
        if (loading) return;
        loading = true;
        gen.execute(() -> {
            try {
                File data = new File(ctx.getFilesDir(), "espeak-ng-data");
                Refl.copyAssetDirOnce(ctx, "piper-native/espeak-ng-data", data, "v1");

                Object vits = Refl.make("com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig");
                if (!Refl.set(vits, "model", "piper-native/model.onnx")) throw new Exception("config da voz: model");
                Refl.set(vits, "tokens", "piper-native/tokens.txt");
                Refl.set(vits, "dataDir", data.getAbsolutePath());

                Object model = Refl.make("com.k2fsa.sherpa.onnx.OfflineTtsModelConfig");
                if (!Refl.set(model, "vits", vits)) throw new Exception("config da voz: vits");
                int threads = Math.max(2, Math.min(3, Runtime.getRuntime().availableProcessors() - 4));
                Refl.set(model, "numThreads", threads);
                Refl.set(model, "debug", false);
                Refl.set(model, "provider", "cpu");

                Object cfg = Refl.make("com.k2fsa.sherpa.onnx.OfflineTtsConfig");
                if (!Refl.set(cfg, "model", model)) throw new Exception("config da voz: model config");
                Refl.set(cfg, "maxNumSentences", 1);

                Object t = Refl.make(TTS, ctx.getAssets(), cfg);
                try {
                    sampleRate = ((Number) Refl.call(t, "sampleRate")).intValue();
                } catch (Throwable e) {
                    try { sampleRate = ((Number) Refl.call(t, "getSampleRate")).intValue(); } catch (Throwable ignored) { }
                }
                lib = libVersion();
                tts = t;
                /* aquece o motor e confere se ele gera som de verdade */
                float[] test = synth("Olá.");
                if (test == null || test.length < 200) {
                    tts = null;
                    try { Refl.call(t, "release"); } catch (Throwable ignored) { }
                    throw new Exception("a voz não gerou som (biblioteca " + (lib.isEmpty() ? "?" : lib) + " sem suporte à voz Piper)");
                }
                lastErr = "";
                out.js("window.__nttsState&&__nttsState(true,'')");
            } catch (Throwable e) {
                tts = null;
                lastErr = why(e);
                out.js("window.__nttsState&&__nttsState(false," + q(lastErr) + ")");
            } finally {
                loading = false;
            }
        });
    }

    private float[] synth(String text) throws Exception { return synth(text, speed); }

    private float[] synth(String text, float spd) throws Exception {
        Object audio = Refl.call(tts, "generate", text, 0, spd);
        Object s;
        try { s = Refl.call(audio, "getSamples"); } catch (Throwable e) { s = audio.getClass().getField("samples").get(audio); }
        try {
            Object sr = Refl.call(audio, "getSampleRate");
            if (sr instanceof Number) sampleRate = ((Number) sr).intValue();
        } catch (Throwable ignored) { }
        return (float[]) s;
    }

    /** Coloca um trecho na fila: gera o áudio e toca na ordem; avisa o JavaScript quando terminar. */
    void speak(final String id, final String text) { speak(id, text, 1f, 1f); }

    /**
     * v19: entonação por trecho. rate = velocidade final (1 = normal), pitch = tom (1 = normal).
     * O tom muda reamostrando o áudio; a velocidade da voz Piper compensa, para o ritmo final ser o pedido.
     */
    void speak(final String id, final String text, float rate, float pitch) {
        final float r = clamp(rate, 0.75f, 1.3f), p = clamp(pitch, 0.85f, 1.15f);
        final int tk = token.get();
        gen.execute(() -> {
            float[] s = null;
            String err = "";
            if (tk == token.get()) {
                if (tts == null) err = "a voz ainda não carregou";
                else {
                    try {
                        s = synth(text, speed * r / p);
                        if (s != null && Math.abs(p - 1f) > 0.005f) s = resample(s, p);
                    } catch (Throwable e) { err = "erro ao gerar a fala: " + why(e); }
                    if (err.isEmpty() && (s == null || s.length == 0)) err = "a voz gerou áudio vazio";
                }
            }
            final float[] fs = s;
            final String ferr = err;
            play.execute(() -> {
                boolean ok = true;
                String e2 = ferr;
                if (tk == token.get()) {
                    ok = e2.isEmpty() && playPcm(fs, tk);
                    if (!ok && e2.isEmpty()) e2 = playErr.isEmpty() ? "o Android não tocou o áudio" : playErr;
                }
                if (!ok) lastErr = e2;
                out.js("window.__nttsDone&&__nttsDone(" + q(id) + "," + ok + "," + q(ok ? "" : e2) + ")");
            });
        });
    }

    static float clamp(float v, float a, float b) { return Float.isNaN(v) ? 1f : Math.max(a, Math.min(b, v)); }

    /** Reamostra por interpolação linear: fator > 1 deixa a voz mais aguda (e mais curta). */
    static float[] resample(float[] in, float f) {
        int n = (int) Math.floor(in.length / f);
        if (n < 2) return in;
        float[] o = new float[n];
        for (int i = 0; i < n; i++) {
            float x = i * f;
            int a = (int) x;
            if (a >= in.length - 1) { o[i] = in[in.length - 1]; continue; }
            float t = x - a;
            o[i] = in[a] * (1 - t) + in[a + 1] * t;
        }
        return o;
    }

    private final Object lock = new Object();
    private long written = 0;          /* quadros já enviados ao player atual */
    private volatile long lastUse = 0;

    /** Um único player vale para a resposta inteira: sem micro-pausa entre um trecho e outro. */
    private AudioTrack obtain() {
        synchronized (lock) {
            AudioTrack t = track;
            if (t != null && t.getSampleRate() == sampleRate && t.getState() == AudioTrack.STATE_INITIALIZED) return t;
            if (t != null) { try { t.stop(); } catch (Throwable ignored) { } t.release(); track = null; }
            int min = AudioTrack.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
            t = new AudioTrack.Builder()
                    .setAudioAttributes(new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build())
                    .setAudioFormat(new AudioFormat.Builder()
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setSampleRate(sampleRate)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                            .build())
                    .setBufferSizeInBytes(Math.max(min, sampleRate * 2))
                    .setTransferMode(AudioTrack.MODE_STREAM)
                    .build();
            if (t.getState() != AudioTrack.STATE_INITIALIZED) { t.release(); return null; }
            written = 0;
            track = t;
            return t;
        }
    }

    /** Libera o player depois de 2 s sem falar. */
    private void scheduleRelease() {
        final long mark = System.currentTimeMillis();
        lastUse = mark;
        new Thread(() -> {
            try { Thread.sleep(2000); } catch (InterruptedException e) { return; }
            synchronized (lock) {
                if (lastUse == mark && track != null) {
                    try { track.stop(); } catch (Throwable ignored) { }
                    track.release();
                    track = null;
                    written = 0;
                }
            }
        }).start();
    }

    private volatile String playErr = "";

    /** Toca o áudio em PCM 16 bits pela saída de mídia. Devolve false se o Android recusar o áudio. */
    private boolean playPcm(float[] s, int tk) {
        boolean ok = false;
        playErr = "";
        try {
            AudioTrack t = obtain();
            if (t == null) { playErr = "o Android não abriu a saída de áudio"; return false; }
            lastUse = Long.MAX_VALUE; /* em uso: não liberar */
            if (t.getPlayState() != AudioTrack.PLAYSTATE_PLAYING) t.play();
            int block = Math.max(256, sampleRate / 10);
            short[] pcm = new short[block];
            int pos = 0;
            while (pos < s.length && tk == token.get()) {
                int n = Math.min(block, s.length - pos);
                double sum = 0;
                for (int i = 0; i < n; i++) {
                    float v = Math.max(-1f, Math.min(1f, s[pos + i]));
                    sum += v * v;
                    pcm[i] = (short) (v * 32767);
                }
                {
                    float r = (float) Math.sqrt(sum / n);
                    outRms = Math.max(r, outLevel() * 0.85f);
                    outT = System.currentTimeMillis();
                }
                if ((pos / block) % 2 == 0) { /* avisa a tela só a cada 0,2 s: menos trabalho para o app */
                    float lvl = (float) Math.min(1.0, Math.sqrt(sum / n) * 5);
                    out.js("window.__ttsLevel&&__ttsLevel(" + lvl + ")");
                }
                int w = t.write(pcm, 0, n);
                if (w <= 0) { playErr = "o Android recusou o áudio (código " + w + ")"; break; }
                pos += w;
                written += w;
            }
            ok = pos > 0 || tk != token.get();
            /* o próximo trecho já pode entrar no buffer; só espera o som acabar se for o último */
            long until = System.currentTimeMillis() + 4000;
            long target = written - sampleRate / 4; /* devolve o controle 0,25 s antes do fim */
            while (tk == token.get() && t.getPlaybackHeadPosition() < target && System.currentTimeMillis() < until) {
                Thread.sleep(10);
            }
        } catch (Throwable e) {
            playErr = "erro no áudio: " + why(e);
        } finally {
            out.js("window.__ttsLevel&&__ttsLevel(0)");
            scheduleRelease();
        }
        return ok;
    }

    void stop() {
        token.incrementAndGet();
        synchronized (lock) {
            AudioTrack t = track;
            if (t != null) {
                try { t.pause(); t.flush(); } catch (Throwable ignored) { }
                try { t.release(); } catch (Throwable ignored) { }
                track = null;
                written = 0;
            }
        }
    }

    void shutdown() {
        stop();
        gen.shutdownNow();
        play.shutdownNow();
        Object t = tts;
        tts = null;
        if (t != null) { try { Refl.call(t, "release"); } catch (Throwable ignored) { } }
    }
}
