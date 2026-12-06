package com.genesis.assistente;

import java.util.ArrayDeque;
import java.util.Arrays;

/**
 * Detector openWakeWord da palavra "Gênesis", em fluxo contínuo.
 * Segue o mesmo caminho da versão oficial em Python:
 *   áudio 16 kHz -> espectrograma mel (32 faixas) -> embedding (96 valores a cada 80 ms)
 *   -> classificador treinado para "Gênesis" (16 embeddings = 1,28 s) -> nota de 0 a 1.
 */
final class Oww {
    /** Uma rede neural ONNX: recebe os valores e o formato, devolve a saída achatada. */
    interface Net {
        float[] run(float[] in, long[] shape) throws Exception;
        void close();
    }

    static final int CHUNK = 1280;          /* 80 ms de áudio a 16 kHz */
    private static final int CTX = 480;     /* 3 passos de 10 ms de contexto, como no original */
    private static final int MEL_BINS = 32;
    private static final int MEL_WIN = 76;  /* janela do embedding */
    private static final int EMB = 96;

    private final Net mel, emb, cls;
    private final int clsFrames;
    private final float[] raw = new float[CHUNK + CTX];
    private int rawLen = 0;
    private final ArrayDeque<float[]> melBuf = new ArrayDeque<>();
    private final ArrayDeque<float[]> feat = new ArrayDeque<>();
    private int preds = 0;

    Oww(Net mel, Net emb, Net cls, int clsFrames) {
        this.mel = mel;
        this.emb = emb;
        this.cls = cls;
        this.clsFrames = clsFrames <= 0 ? 16 : clsFrames;
        reset();
    }

    /** Recomeça do zero (depois de um acerto, para não disparar duas vezes). */
    void reset() {
        rawLen = 0;
        Arrays.fill(raw, 0f);
        melBuf.clear();
        float[] one = new float[MEL_BINS];
        Arrays.fill(one, 1f);
        for (int i = 0; i < MEL_WIN; i++) melBuf.add(one.clone());
        feat.clear();
        preds = 0;
    }

    /**
     * Processa exatamente CHUNK amostras (PCM 16 bits).
     * Devolve a nota da palavra (0 a 1), ou -1 enquanto ainda junta áudio suficiente.
     */
    float process(short[] pcm) throws Exception {
        /* mantém as últimas CHUNK+CTX amostras, como inteiros em float (sem normalizar) */
        int keep = Math.min(rawLen, CTX);
        if (keep > 0) System.arraycopy(raw, rawLen - keep, raw, 0, keep);
        for (int i = 0; i < CHUNK; i++) raw[keep + i] = pcm[i];
        rawLen = keep + CHUNK;

        float[] in = Arrays.copyOf(raw, rawLen);
        float[] m = mel.run(in, new long[]{1, rawLen});
        int frames = m.length / MEL_BINS;
        for (int f = 0; f < frames; f++) {
            float[] row = new float[MEL_BINS];
            for (int b = 0; b < MEL_BINS; b++) row[b] = m[f * MEL_BINS + b] / 10f + 2f;
            melBuf.add(row);
        }
        while (melBuf.size() > MEL_WIN) melBuf.pollFirst();
        if (melBuf.size() < MEL_WIN) return -1;

        float[] win = new float[MEL_WIN * MEL_BINS];
        int k = 0;
        for (float[] row : melBuf) {
            System.arraycopy(row, 0, win, k, MEL_BINS);
            k += MEL_BINS;
        }
        float[] e = emb.run(win, new long[]{1, MEL_WIN, MEL_BINS, 1});
        if (e.length < EMB) return -1;
        feat.add(Arrays.copyOf(e, EMB));
        while (feat.size() > clsFrames) feat.pollFirst();
        if (feat.size() < clsFrames) return -1;

        float[] x = new float[clsFrames * EMB];
        k = 0;
        for (float[] row : feat) {
            System.arraycopy(row, 0, x, k, EMB);
            k += EMB;
        }
        float[] s = cls.run(x, new long[]{1, clsFrames, EMB});
        preds++;
        if (preds <= 5) return 0f; /* as primeiras notas são instáveis (igual ao original) */
        return s.length > 0 ? s[0] : 0f;
    }

    void close() {
        try { mel.close(); } catch (Throwable ignored) { }
        try { emb.close(); } catch (Throwable ignored) { }
        try { cls.close(); } catch (Throwable ignored) { }
    }
}
