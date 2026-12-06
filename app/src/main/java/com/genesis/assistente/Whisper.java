package com.genesis.assistente;

import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * v19: reconhecimento de voz avançado (opcional). Grava a fala pelo microfone, percebe sozinho quando
 * você parou de falar e manda o áudio para o Whisper do Groq, que devolve o texto.
 * Respostas para o JavaScript: __srLevel(nível), __whisperState(id, fase) e __whisperDone(id, ok, texto ou motivo).
 * Motivos de falha: no-speech, mic, network, http:CÓDIGO, abort.
 */
final class Whisper {
    interface Out { void js(String code); }

    private static final int RATE = 16000;
    private static final ExecutorService EX = Executors.newSingleThreadExecutor();
    private static volatile boolean stop = false, abort = false;

    private Whisper() { }

    static void cancel() { abort = true; stop = true; }

    static void finishNow() { stop = true; }

    /**
     * @param fieldsJson campos do formulário (model, language, prompt, response_format, temperature)
     * @param maxMs      tempo máximo de fala
     * @param silMs      silêncio que encerra a fala
     */
    static void run(final String id, final String url, final String headersJson, final String fieldsJson,
                    final int maxMs, final int silMs, final Out out) {
        stop = false;
        abort = false;
        EX.execute(() -> {
            byte[] pcm;
            try {
                pcm = record(id, Math.max(3000, Math.min(60000, maxMs)), Math.max(500, Math.min(4000, silMs)), out);
            } catch (SecurityException e) {
                done(out, id, false, "mic");
                return;
            } catch (Throwable t) {
                done(out, id, false, "mic");
                return;
            }
            if (abort) { done(out, id, false, "abort"); return; }
            if (pcm == null) { done(out, id, false, "no-speech"); return; }
            out.js("window.__whisperState&&__whisperState(" + JSONObject.quote(id) + ",'upload')");
            try {
                String text = upload(url, headersJson, fieldsJson, wav(pcm));
                done(out, id, true, text);
            } catch (HttpErr e) {
                done(out, id, false, "http:" + e.code + (e.body.isEmpty() ? "" : ":" + e.body));
            } catch (Throwable t) {
                done(out, id, false, "network");
            }
        });
    }

    /** v28: transcreve um arquivo (o áudio do vídeo de 10 s), sem gravar nada aqui. Resposta em __wfDone(id, ok, texto). */
    static void runFile(final String id, final String url, final String headersJson, final String fieldsJson, final String b64,
                        final String name, final String mime, final Out out) {
        EX.execute(() -> {
            boolean ok = false;
            String text;
            try {
                byte[] data = android.util.Base64.decode(b64 == null ? "" : b64, android.util.Base64.DEFAULT);
                if (data.length < 200) throw new Exception("sem áudio");
                if (data.length > 24 * 1024 * 1024) throw new Exception("áudio grande demais");
                text = upload(url, headersJson, fieldsJson, data, name == null ? "audio.webm" : name, mime == null ? "audio/webm" : mime);
                ok = true;
            } catch (HttpErr e) {
                text = "http:" + e.code;
            } catch (Throwable t) {
                text = String.valueOf(t.getMessage());
            }
            out.js("window.__wfDone&&__wfDone(" + JSONObject.quote(id) + "," + ok + "," + JSONObject.quote(text == null ? "" : text) + ")");
        });
    }

    private static void done(Out out, String id, boolean ok, String s) {
        out.js("window.__srLevel&&__srLevel(-2)");
        out.js("window.__whisperDone&&__whisperDone(" + JSONObject.quote(id) + "," + ok + "," + JSONObject.quote(s == null ? "" : s) + ")");
    }

    /** Grava até a pessoa parar de falar. Devolve null se ninguém falou. */
    private static byte[] record(String id, int maxMs, int silMs, Out out) {
        int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioRecord rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE,
                AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, RATE));
        if (rec.getState() != AudioRecord.STATE_INITIALIZED) { rec.release(); throw new IllegalStateException("mic"); }
        ByteArrayOutputStream buf = new ByteArrayOutputStream(RATE * 2 * 8);
        short[] blk = new short[RATE / 20]; /* 50 ms */
        byte[] bb = new byte[blk.length * 2];
        double floor = -1;
        boolean speech = false;
        long t0 = System.currentTimeMillis(), lastVoice = 0, speechAt = 0;
        int frames = 0, loud = 0;
        rec.startRecording();
        out.js("window.__whisperState&&__whisperState(" + JSONObject.quote(id) + ",'rec')");
        try {
            while (!stop) {
                int n = rec.read(blk, 0, blk.length);
                if (n <= 0) break;
                double sum = 0;
                for (int i = 0; i < n; i++) { sum += (double) blk[i] * blk[i]; bb[i * 2] = (byte) blk[i]; bb[i * 2 + 1] = (byte) (blk[i] >> 8); }
                double rms = Math.sqrt(sum / n);
                frames++;
                /* ruído de fundo: medido nos primeiros 300 ms e corrigido devagar enquanto não há fala */
                if (floor < 0) floor = rms;
                else if (!speech || rms < floor) floor = floor * 0.95 + rms * 0.05;
                double thr = Math.max(350, floor * 2.6);
                long now = System.currentTimeMillis();
                boolean voice = frames > 6 && rms > thr;
                if (voice) { loud++; lastVoice = now; if (!speech && loud >= 3) { speech = true; speechAt = now; } }
                else loud = Math.max(0, loud - 1);
                /* guarda um pouco antes da fala começar (até 1 s), e tudo depois */
                buf.write(bb, 0, n * 2);
                if (!speech && buf.size() > RATE * 2) {
                    byte[] keep = buf.toByteArray();
                    buf.reset();
                    buf.write(keep, keep.length - RATE * 2, RATE * 2);
                }
                double lvl = Math.min(1.0, rms / 6000.0);
                if (frames % 2 == 0) out.js("window.__srLevel&&__srLevel(" + (lvl * 12 - 2) + ")");
                if (speech && now - lastVoice > silMs) break;
                if (!speech && now - t0 > 7000) break;
                if (now - t0 > maxMs) break;
            }
        } finally {
            try { rec.stop(); } catch (Throwable ignored) { }
            rec.release();
        }
        if (!speech || abort) return null;
        if (lastVoice - speechAt < 250) return null;
        return buf.toByteArray();
    }

    static byte[] wav(byte[] pcm) {
        ByteArrayOutputStream o = new ByteArrayOutputStream(pcm.length + 44);
        int len = pcm.length;
        writeStr(o, "RIFF"); writeInt(o, 36 + len); writeStr(o, "WAVE");
        writeStr(o, "fmt "); writeInt(o, 16); writeShort(o, 1); writeShort(o, 1);
        writeInt(o, RATE); writeInt(o, RATE * 2); writeShort(o, 2); writeShort(o, 16);
        writeStr(o, "data"); writeInt(o, len);
        o.write(pcm, 0, len);
        return o.toByteArray();
    }

    private static void writeStr(ByteArrayOutputStream o, String s) { for (int i = 0; i < s.length(); i++) o.write(s.charAt(i)); }
    private static void writeInt(ByteArrayOutputStream o, int v) { o.write(v); o.write(v >> 8); o.write(v >> 16); o.write(v >> 24); }
    private static void writeShort(ByteArrayOutputStream o, int v) { o.write(v); o.write(v >> 8); }

    static final class HttpErr extends Exception {
        final int code; final String body;
        HttpErr(int c, String b) { super("http " + c); code = c; body = b == null ? "" : b; }
    }

    static String upload(String url, String headersJson, String fieldsJson, byte[] wav) throws Exception {
        return upload(url, headersJson, fieldsJson, wav, "fala.wav", "audio/wav");
    }

    private static String upload(String url, String headersJson, String fieldsJson, byte[] wav, String fname, String mime) throws Exception {
        if (url == null || !url.startsWith("https://")) throw new Exception("endereço não permitido");
        String bd = "----auren" + System.nanoTime();
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(15000);
            c.setReadTimeout(45000);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + bd);
            JSONObject h = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
            for (Iterator<String> it = h.keys(); it.hasNext(); ) { String k = it.next(); c.setRequestProperty(k, h.getString(k)); }
            ByteArrayOutputStream body = new ByteArrayOutputStream(wav.length + 2048);
            JSONObject f = new JSONObject(fieldsJson == null || fieldsJson.isEmpty() ? "{}" : fieldsJson);
            for (Iterator<String> it = f.keys(); it.hasNext(); ) {
                String k = it.next();
                body.write(("--" + bd + "\r\nContent-Disposition: form-data; name=\"" + k + "\"\r\n\r\n").getBytes("UTF-8"));
                body.write(f.getString(k).getBytes("UTF-8"));
                body.write("\r\n".getBytes("UTF-8"));
            }
            body.write(("--" + bd + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"" + fname.replaceAll("[^A-Za-z0-9._-]", "_") + "\"\r\nContent-Type: " + mime.replaceAll("[\\r\\n]", "") + "\r\n\r\n").getBytes("UTF-8"));
            body.write(wav);
            body.write(("\r\n--" + bd + "--\r\n").getBytes("UTF-8"));
            byte[] b = body.toByteArray();
            c.setFixedLengthStreamingMode(b.length);
            try (OutputStream o = c.getOutputStream()) { o.write(b); }
            int st = c.getResponseCode();
            InputStream in = st >= 400 ? c.getErrorStream() : c.getInputStream();
            String resp = "";
            if (in != null) {
                ByteArrayOutputStream r = new ByteArrayOutputStream();
                byte[] tmp = new byte[4096];
                int n;
                while ((n = in.read(tmp)) > 0) r.write(tmp, 0, n);
                resp = r.toString("UTF-8");
            }
            if (st >= 400) throw new HttpErr(st, resp.length() > 300 ? resp.substring(0, 300) : resp);
            try { return new JSONObject(resp).optString("text", "").trim(); } catch (Exception e) { return resp.trim(); }
        } finally {
            try { c.disconnect(); } catch (Throwable ignored) { }
        }
    }
}
