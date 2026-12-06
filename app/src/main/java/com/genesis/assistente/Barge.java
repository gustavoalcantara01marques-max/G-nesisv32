package com.genesis.assistente;

import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.NoiseSuppressor;

/**
 * v28: a sua fala interrompe a fala do Gênesis. Enquanto ele fala, o microfone (o mesmo da escuta "Gênesis") compara o
 * nível do que ouve com o nível da voz que está tocando. O eco da própria voz fica numa proporção quase constante; quando
 * você fala por cima, essa proporção sobe de repente. Se continuar alta por ~0,3 s, a página corta a fala
 * (window.__bargeIn) e já abre a escuta. Onde o Android oferece, liga também o cancelamento de eco e de ruído.
 * Modos: normal, sensivel, combate (bem mais exigente, para o barulho do treino não cortar).
 */
final class Barge {
    private Barge() { }

    static volatile boolean armed = false;
    static volatile int mode = 1;
    static volatile long lastTalk = 0;
    private static volatile boolean fired = false;
    private static double floor = -1, beta = -1;
    private static int hits = 0;
    private static AcousticEchoCanceler aec;
    private static NoiseSuppressor ns;
    private static Thread own;

    static void arm(boolean on, String m) {
        mode = "sensivel".equals(m) ? 2 : "combate".equals(m) ? 3 : 1;
        if (on && !armed) { hits = 0; beta = -1; fired = false; }
        armed = on;
        try { if (aec != null) aec.setEnabled(on); } catch (Throwable ignored) { }
        try { if (ns != null) ns.setEnabled(on); } catch (Throwable ignored) { }
        if (on) {
            /* com a escuta "Gênesis" ligada, o microfone dela serve; sem ela, um microfone só enquanto ele fala */
            if (WakeService.running) { if (WakeService.paused) WakeService.setPaused(false); }
            else startOwn();
        }
    }

    /** Liga os efeitos de eco/ruído do Android na gravação da escuta (ficam desligados fora da fala do Gênesis). */
    static void attach(int session) {
        detach();
        try { if (AcousticEchoCanceler.isAvailable()) { aec = AcousticEchoCanceler.create(session); if (aec != null) aec.setEnabled(armed); } } catch (Throwable ignored) { aec = null; }
        try { if (NoiseSuppressor.isAvailable()) { ns = NoiseSuppressor.create(session); if (ns != null) ns.setEnabled(armed); } } catch (Throwable ignored) { ns = null; }
    }

    static void detach() {
        try { if (aec != null) aec.release(); } catch (Throwable ignored) { }
        try { if (ns != null) ns.release(); } catch (Throwable ignored) { }
        aec = null;
        ns = null;
    }

    static long recentMs() { return lastTalk == 0 ? 999999 : System.currentTimeMillis() - lastTalk; }

    /** Um bloco de áudio (16 kHz, 16 bits). */
    static void feed(short[] buf, int n) {
        if (!armed || fired || n <= 0 || !MainActivity.visible) return;
        double s = 0;
        int zc = 0;
        for (int i = 0; i < n; i++) { s += (double) buf[i] * buf[i]; if (i > 0 && ((buf[i] >= 0) != (buf[i - 1] >= 0))) zc++; }
        double rms = Math.sqrt(s / n), zcr = (double) zc / n;
        double out = NativeTts.outLevel() * 32767.0;
        if (floor < 0) floor = rms;
        if (out < 300 && rms < floor * 2) floor = floor * 0.97 + rms * 0.03;
        double ratio = out > 300 ? rms / out : -1;
        if (ratio > 0) { if (beta < 0) beta = ratio; else if (ratio < beta * 1.8) beta = beta * 0.92 + ratio * 0.08; }
        double k = mode == 2 ? 2.2 : mode == 3 ? 5.0 : 3.2;
        int need = mode == 2 ? 3 : mode == 3 ? 6 : 4;
        double minAbs = mode == 3 ? 2200 : mode == 2 ? 700 : 1000;
        /* voz: energia acima do ruído, proporção acima do eco e cruzamentos por zero de fala (não estalo nem chiado) */
        boolean voice = zcr > 0.02 && zcr < 0.3;
        boolean talk = voice && rms > Math.max(minAbs, floor * 4) && (ratio < 0 || ratio > Math.max(beta, 0.02) * k);
        if (talk) { lastTalk = System.currentTimeMillis(); hits++; } else hits = Math.max(0, hits - 1);
        if (hits >= need) {
            fired = true;
            armed = false;
            MainActivity.jsIfVisible("window.__bargeIn&&__bargeIn()");
        }
    }

    /** Microfone próprio (só quando a escuta "Gênesis" está desligada), enquanto o Gênesis fala. */
    private static synchronized void startOwn() {
        if (own != null && own.isAlive()) return;
        own = new Thread(() -> {
            AudioRecord ar = null;
            try {
                int min = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
                ar = new AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, 16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, 16000));
                if (ar.getState() != AudioRecord.STATE_INITIALIZED) return;
                attach(ar.getAudioSessionId());
                ar.startRecording();
                short[] b = new short[1280];
                long idle = 0;
                while (true) {
                    if (!armed) { if (idle == 0) idle = System.currentTimeMillis(); if (System.currentTimeMillis() - idle > 1500) break; } else idle = 0;
                    int got = ar.read(b, 0, b.length);
                    if (got <= 0) break;
                    feed(b, got);
                }
            } catch (Throwable ignored) {
            } finally {
                detach();
                if (ar != null) { try { ar.stop(); } catch (Throwable ignored) { } ar.release(); }
            }
        }, "auren-barge");
        own.start();
    }
}
