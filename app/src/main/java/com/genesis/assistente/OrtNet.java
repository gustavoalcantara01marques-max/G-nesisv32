package com.genesis.assistente;

import android.content.Context;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.lang.reflect.Method;
import java.nio.FloatBuffer;
import java.util.Collections;
import java.util.Map;
import java.util.Set;

/**
 * Roda um modelo ONNX com o ONNX Runtime, acessado por reflexão:
 * se a biblioteca não vier no APK, a build não quebra (a escuta só fica desligada).
 */
final class OrtNet implements Oww.Net {
    private static Object env;
    private static Class<?> envC, soC, tensorC;
    private static Method mCreateTensor;

    private final Object sess;
    private final String input;
    private final Method mRun;
    private Method mGet, mFloats;

    /** motivo da última falha (sem classe, ou biblioteca nativa não carregou), para o diagnóstico em ⚙ */
    static volatile String lastErr = "";

    /** Não é só "a classe existe": tenta carregar a biblioteca nativa de verdade, uma vez. */
    static boolean available() {
        /* 1) a classe está no APK? (sem inicializar: só procura) */
        try {
            Class.forName("ai.onnxruntime.OrtEnvironment", false, OrtNet.class.getClassLoader());
        } catch (Throwable t) {
            lastErr = "a biblioteca onnxruntime-android não veio no APK (" + t.getClass().getSimpleName() + ": ai.onnxruntime.OrtEnvironment)";
            return false;
        }
        /* 2) a classe existe: agora carrega de verdade (aqui entra a biblioteca nativa .so) */
        try {
            init();
            lastErr = "";
            return true;
        } catch (Throwable t) {
            Throwable c = t;
            while (c.getCause() != null && c.getCause() != c) c = c.getCause();
            lastErr = "a classe está no APK, mas a parte nativa não carregou: " + c;
            return false;
        }
    }

    private static synchronized void init() throws Exception {
        if (env != null) return;
        envC = Class.forName("ai.onnxruntime.OrtEnvironment");
        soC = Class.forName("ai.onnxruntime.OrtSession$SessionOptions");
        tensorC = Class.forName("ai.onnxruntime.OnnxTensor");
        mCreateTensor = tensorC.getMethod("createTensor", envC, FloatBuffer.class, long[].class);
        env = envC.getMethod("getEnvironment").invoke(null);
    }

    static byte[] asset(Context c, String path) throws Exception {
        try (InputStream in = c.getAssets().open(path); ByteArrayOutputStream o = new ByteArrayOutputStream()) {
            byte[] b = new byte[65536];
            int n;
            while ((n = in.read(b)) > 0) o.write(b, 0, n);
            return o.toByteArray();
        }
    }

    @SuppressWarnings("unchecked")
    OrtNet(byte[] model) throws Exception {
        init();
        Object so = soC.getConstructor().newInstance();
        try { soC.getMethod("setIntraOpNumThreads", int.class).invoke(so, 1); } catch (Throwable ignored) { }
        try { soC.getMethod("setInterOpNumThreads", int.class).invoke(so, 1); } catch (Throwable ignored) { }
        sess = envC.getMethod("createSession", byte[].class, soC).invoke(env, model, so);
        Set<String> names = (Set<String>) sess.getClass().getMethod("getInputNames").invoke(sess);
        input = names.iterator().next();
        mRun = sess.getClass().getMethod("run", Map.class);
    }

    /** Formato da entrada (ex.: [1, 16, 96]); null se não der para ler. */
    long[] inputShape() {
        try {
            Map<?, ?> info = (Map<?, ?>) sess.getClass().getMethod("getInputInfo").invoke(sess);
            Object node = info.get(input);
            Object ti = node.getClass().getMethod("getInfo").invoke(node);
            return (long[]) ti.getClass().getMethod("getShape").invoke(ti);
        } catch (Throwable t) {
            return null;
        }
    }

    @Override
    public float[] run(float[] in, long[] shape) throws Exception {
        Object t = mCreateTensor.invoke(null, env, FloatBuffer.wrap(in), shape);
        Object r = null;
        try {
            r = mRun.invoke(sess, Collections.singletonMap(input, t));
            if (mGet == null) mGet = r.getClass().getMethod("get", int.class);
            Object v = mGet.invoke(r, 0);
            if (mFloats == null) mFloats = v.getClass().getMethod("getFloatBuffer");
            FloatBuffer fb = (FloatBuffer) mFloats.invoke(v);
            float[] out = new float[fb.remaining()];
            fb.get(out);
            return out;
        } finally {
            if (t instanceof AutoCloseable) { try { ((AutoCloseable) t).close(); } catch (Throwable ignored) { } }
            if (r instanceof AutoCloseable) { try { ((AutoCloseable) r).close(); } catch (Throwable ignored) { } }
        }
    }

    @Override
    public void close() {
        if (sess instanceof AutoCloseable) { try { ((AutoCloseable) sess).close(); } catch (Throwable ignored) { } }
    }
}
