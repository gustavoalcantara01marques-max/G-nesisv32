package com.genesis.assistente;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;

import com.genesis.motor.Fbank;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;

/**
 * v32: reconhecer a VOZ DO DONO nos comandos sensíveis (ligar, mandar mensagem, pagar, modo avião).
 * Tudo no celular: grava a fala, tira as características (Fbank) e o modelo WeSpeaker ResNet34 (ONNX, ~27 MB, baixado
 * uma vez do Hugging Face) transforma em uma "impressão da voz". O cadastro guarda até 6 amostras; a conferência compara
 * por cosseno com a média. Não é segurança de banco: uma gravação boa da sua voz pode enganar.
 * Na conferência, a mesma gravação vai para o Whisper do Groq para saber O QUE foi dito ("confirmo").
 */
final class VoiceId {
    static final String MODEL_URL = "https://huggingface.co/openspeech/wespeaker-models/resolve/main/voxceleb_resnet34_LM.onnx";
    static final String MODEL_FILE = "voxceleb_resnet34_LM.onnx";
    static final float THRESHOLD = 0.55f;
    private static final int MAX_SAMPLES = 6;
    private static final ExecutorService EX = Executors.newSingleThreadExecutor();
    private static OrtSession session;
    private static OrtEnvironment env;

    private VoiceId() { }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("genesis_voz", Context.MODE_PRIVATE); }

    private static void reply(Whisper.Out out, String id, JSONObject o) {
        out.js("window.__voiceId&&__voiceId(" + JSONObject.quote(id) + "," + o + ")");
    }

    private static JSONObject err(String e) {
        try { return new JSONObject().put("ok", false).put("err", e); } catch (Throwable t) { return new JSONObject(); }
    }

    static String info(Context c) {
        try {
            List<float[]> L = load(c);
            File f = new File(new File(c.getFilesDir(), "voz"), MODEL_FILE);
            return new JSONObject().put("amostras", L.size()).put("modelo", f.isFile() && f.length() > 1_000_000).put("limiar", THRESHOLD).toString();
        } catch (Throwable t) { return "{}"; }
    }

    static void reset(Context c) { prefs(c).edit().remove("amostras").apply(); }

    /** Grava ms e guarda mais uma amostra da voz do dono. */
    static void enroll(final Context c, final String id, final int ms, final Whisper.Out out) {
        EX.execute(() -> {
            try {
                ensureModel(c, id, out);
                short[] pcm = Fbank.voiced(record(Math.max(3000, Math.min(10000, ms))));
                if (pcm.length < Fbank.RATE) { reply(out, id, err("pouca-voz")); return; }
                float[] e = embed(Fbank.compute(pcm));
                List<float[]> L = load(c);
                L.add(e);
                while (L.size() > MAX_SAMPLES) L.remove(0);
                save(c, L);
                float self = L.size() > 1 ? Fbank.cosine(e, Fbank.meanOf(L.subList(0, L.size() - 1))) : 1f;
                reply(out, id, new JSONObject().put("ok", true).put("amostras", L.size()).put("parecida", self).put("segundos", pcm.length / (float) Fbank.RATE));
            } catch (SecurityException e) {
                reply(out, id, err("mic"));
            } catch (Throwable t) {
                reply(out, id, err(String.valueOf(t.getMessage())));
            }
        });
    }

    /** Grava ms, confere a voz e transcreve no Whisper (url vazio = só confere). */
    static void verify(final Context c, final String id, final int ms, final String url, final String headersJson, final String fieldsJson, final Whisper.Out out) {
        EX.execute(() -> {
            try {
                List<float[]> L = load(c);
                short[] raw = record(Math.max(2000, Math.min(8000, ms)));
                JSONObject o = new JSONObject().put("ok", true);
                if (url != null && !url.isEmpty()) {
                    try {
                        ByteBuffer bb = ByteBuffer.allocate(raw.length * 2).order(ByteOrder.LITTLE_ENDIAN);
                        for (short s : raw) bb.putShort(s);
                        o.put("texto", Whisper.upload(url, headersJson, fieldsJson, Whisper.wav(bb.array())));
                    } catch (Throwable t) {
                        o.put("texto", JSONObject.NULL).put("errTexto", String.valueOf(t.getMessage()));
                    }
                }
                if (L.isEmpty()) { o.put("dono", JSONObject.NULL).put("semCadastro", true); reply(out, id, o); return; }
                ensureModel(c, id, out);
                short[] pcm = Fbank.voiced(raw);
                if (pcm.length < Fbank.RATE / 2) { o.put("dono", false).put("score", 0).put("pouca", true); reply(out, id, o); return; }
                float score = Fbank.cosine(embed(Fbank.compute(pcm)), Fbank.meanOf(L));
                o.put("score", score).put("dono", score >= THRESHOLD);
                reply(out, id, o);
            } catch (SecurityException e) {
                reply(out, id, err("mic"));
            } catch (Throwable t) {
                reply(out, id, err(String.valueOf(t.getMessage())));
            }
        });
    }

    private static short[] record(int ms) {
        int min = AudioRecord.getMinBufferSize(Fbank.RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioRecord rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, Fbank.RATE, AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT, Math.max(min, Fbank.RATE));
        if (rec.getState() != AudioRecord.STATE_INITIALIZED) { rec.release(); throw new IllegalStateException("o microfone não abriu"); }
        short[] out = new short[Fbank.RATE * ms / 1000];
        try {
            rec.startRecording();
            int got = 0;
            while (got < out.length) {
                int n = rec.read(out, got, Math.min(1600, out.length - got));
                if (n <= 0) break;
                got += n;
            }
        } finally {
            try { rec.stop(); } catch (Throwable ignored) { }
            rec.release();
        }
        return out;
    }

    private static synchronized float[] embed(float[][] feats) throws Exception {
        if (feats.length < 50) throw new IllegalStateException("fala curta demais");
        if (env == null) env = OrtEnvironment.getEnvironment();
        int T = feats.length;
        FloatBuffer fb = FloatBuffer.allocate(T * Fbank.BINS);
        for (float[] r : feats) fb.put(r);
        fb.rewind();
        String in = session.getInputNames().iterator().next();
        try (OnnxTensor x = OnnxTensor.createTensor(env, fb, new long[]{1, T, Fbank.BINS});
             OrtSession.Result r = session.run(Collections.singletonMap(in, x))) {
            Object v = r.get(0).getValue();
            if (v instanceof float[][]) return ((float[][]) v)[0];
            throw new IllegalStateException("saída inesperada do modelo de voz");
        }
    }

    /** Baixa o modelo (uma vez) e abre. */
    private static synchronized void ensureModel(Context c, String id, Whisper.Out out) throws Exception {
        if (session != null) return;
        File dir = new File(c.getFilesDir(), "voz");
        File f = new File(dir, MODEL_FILE);
        if (!f.isFile() || f.length() < 1_000_000) {
            if (!dir.isDirectory() && !dir.mkdirs()) throw new IllegalStateException("sem espaço para o modelo de voz");
            File tmp = new File(dir, MODEL_FILE + ".tmp");
            HttpURLConnection h = (HttpURLConnection) new URL(MODEL_URL).openConnection();
            h.setConnectTimeout(20000);
            h.setReadTimeout(60000);
            h.setInstanceFollowRedirects(true);
            try {
                int code = h.getResponseCode();
                if (code != 200) throw new IllegalStateException("não consegui baixar o modelo de voz (HTTP " + code + ")");
                long total = h.getContentLengthLong(), got = 0, last = 0;
                try (InputStream is = h.getInputStream(); FileOutputStream os = new FileOutputStream(tmp)) {
                    byte[] b = new byte[65536];
                    int n;
                    while ((n = is.read(b)) > 0) {
                        os.write(b, 0, n);
                        got += n;
                        if (total > 0 && got - last > 2_000_000) {
                            last = got;
                            reply(out, id, new JSONObject().put("t", "baixando").put("pct", Math.round(100.0 * got / total)));
                        }
                    }
                }
            } catch (java.net.UnknownHostException e) {
                throw new IllegalStateException("sem internet para baixar o modelo de voz (só na primeira vez)");
            } finally { h.disconnect(); }
            if (!tmp.renameTo(f)) throw new IllegalStateException("não consegui salvar o modelo de voz");
        }
        if (env == null) env = OrtEnvironment.getEnvironment();
        session = env.createSession(f.getAbsolutePath(), new OrtSession.SessionOptions());
    }

    private static List<float[]> load(Context c) {
        List<float[]> L = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(prefs(c).getString("amostras", "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONArray v = a.getJSONArray(i);
                float[] e = new float[v.length()];
                for (int k = 0; k < e.length; k++) e[k] = (float) v.getDouble(k);
                L.add(e);
            }
        } catch (Throwable ignored) { }
        return L;
    }

    private static void save(Context c, List<float[]> L) throws Exception {
        JSONArray a = new JSONArray();
        for (float[] e : L) {
            JSONArray v = new JSONArray();
            for (float x : e) v.put(Double.parseDouble(String.format(Locale.US, "%.5f", x)));
            a.put(v);
        }
        prefs(c).edit().putString("amostras", a.toString()).apply();
    }
}
