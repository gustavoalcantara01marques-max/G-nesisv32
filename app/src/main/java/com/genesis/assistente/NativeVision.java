package com.genesis.assistente;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.ImageFormat;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.YuvImage;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.PowerManager;
import android.util.Range;
import android.util.Size;
import android.util.SizeF;
import android.view.Surface;
import android.webkit.WebResourceResponse;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.MappedByteBuffer;
import java.nio.channels.FileChannel;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * v28: visão nativa para o modo de combate. A câmera traseira abre pelo Camera2 (até 60 quadros por segundo, com
 * exposição curta quando o aparelho permite), e os 33 pontos do corpo e os objetos são calculados aqui com o MediaPipe
 * (placa gráfica; o processador fica de reserva). A página recebe os pontos prontos (window.__nvPose) com o tempo do
 * sensor da câmera, e a imagem em JPEG por https://appassets.androidplatform.net/nv/frame (como no ARCore, v24).
 *
 * O MediaPipe é chamado por reflexão: se a biblioteca não vier no APK, o app continua funcionando e a página volta
 * para a câmera normal. Os modelos são os mesmos da página (baixados uma vez e guardados no celular).
 */
final class NativeVision {
    private NativeVision() { }

    static volatile boolean running = false;
    private static volatile boolean stopReq = false;
    private static Thread th;
    private static final Object lock = new Object();
    private static volatile byte[] jpeg;
    private static volatile String meta = "{}";
    private static volatile long seq = 0;
    static volatile String lastErr = "";

    private static void state(String st, String why, JSONObject extra) {
        try {
            JSONObject o = extra != null ? extra : new JSONObject();
            o.put("state", st);
            if (why != null) o.put("why", why);
            MainActivity.jsStatic("window.__nvState&&__nvState(" + JSONObject.quote(o.toString()) + ")");
        } catch (Throwable ignored) { }
    }

    /* ================================================================ modelos */
    private static final String MP_HOST = "https://storage.googleapis.com/mediapipe-models/";

    /** Modelo no celular: já guardado, nos assets do APK (models/) ou baixado agora. */
    static File model(Context c, String name, String url) throws Exception {
        File dir = new File(c.getFilesDir(), "nv");
        if (!dir.exists() && !dir.mkdirs()) throw new Exception("pasta");
        File f = new File(dir, name);
        if (f.exists() && f.length() > 50_000) return f;
        File tmp = new File(dir, name + ".tmp");
        try (InputStream in = c.getAssets().open("models/" + name); OutputStream o = new FileOutputStream(tmp)) {
            copy(in, o);
        } catch (Throwable notInApk) {
            if (url == null || !url.startsWith(MP_HOST)) throw new Exception("model");
            HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
            try {
                h.setConnectTimeout(20000);
                h.setReadTimeout(60000);
                if (h.getResponseCode() != 200) throw new Exception("model");
                try (InputStream in = h.getInputStream(); OutputStream o = new FileOutputStream(tmp)) { copy(in, o); }
            } finally { h.disconnect(); }
        }
        if (tmp.length() < 50_000 || !tmp.renameTo(f)) { tmp.delete(); throw new Exception("model"); }
        return f;
    }

    private static void copy(InputStream in, OutputStream o) throws Exception {
        byte[] b = new byte[65536];
        int n;
        while ((n = in.read(b)) > 0) o.write(b, 0, n);
    }

    private static MappedByteBuffer map(File f) throws Exception {
        try (FileInputStream in = new FileInputStream(f); FileChannel ch = in.getChannel()) {
            return ch.map(FileChannel.MapMode.READ_ONLY, 0, ch.size());
        }
    }

    /* ================================================================ MediaPipe por reflexão */
    private static final Map<String, Method> MCACHE = new HashMap<>();

    /** Chama o método de 1 argumento com esse nome (aceita Integer/int, Float/float...). */
    private static Object call1(Object o, Class<?> c, String name, Object arg) throws Exception {
        for (Method m : c.getMethods()) {
            if (m.getName().equals(name) && m.getParameterTypes().length == 1) {
                Class<?> p = m.getParameterTypes()[0];
                if (arg == null || p.isInstance(arg) || p.isPrimitive()) return m.invoke(o, arg);
            }
        }
        throw new NoSuchMethodException(c.getName() + "." + name);
    }

    private static Object get(Object o, String name) throws Exception {
        Class<?> c = o.getClass();
        String k = c.getName() + "#" + name;
        Method m = MCACHE.get(k);
        if (m == null) {
            m = c.getMethod(name);
            m.setAccessible(true);
            MCACHE.put(k, m);
        }
        return m.invoke(o);
    }

    private static float num(Object v) {
        if (v == null) return 0f;
        if (v instanceof Number) return ((Number) v).floatValue();
        if (Build.VERSION.SDK_INT >= 24 && v instanceof java.util.Optional) {
            java.util.Optional<?> op = (java.util.Optional<?>) v;
            Object x = op.isPresent() ? op.get() : null;
            return x instanceof Number ? ((Number) x).floatValue() : 0f;
        }
        return 0f;
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private static Object enumOf(String cls, String v) throws Exception {
        Class c = Class.forName(cls);
        return Enum.valueOf(c, v);
    }

    /** Cria a tarefa ("pose" ou "obj") com GPU; se falhar, com o processador. */
    static Object mpCreate(Context ctx, String kind, File modelFile, boolean video, int poses) throws Exception {
        Exception last = null;
        for (String del : new String[]{"GPU", "CPU"}) {
            try {
                Class<?> BO = Class.forName("com.google.mediapipe.tasks.core.BaseOptions");
                Class<?> BOB = Class.forName("com.google.mediapipe.tasks.core.BaseOptions$Builder");
                Object bob = BO.getMethod("builder").invoke(null);
                call1(bob, BOB, "setModelAssetBuffer", map(modelFile));
                call1(bob, BOB, "setDelegate", enumOf("com.google.mediapipe.tasks.core.Delegate", del));
                Object bo = BOB.getMethod("build").invoke(bob);
                Object mode = enumOf("com.google.mediapipe.tasks.vision.core.RunningMode", video ? "VIDEO" : "IMAGE");
                if (kind.equals("pose")) {
                    String P = "com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker";
                    Class<?> PL = Class.forName(P), O = Class.forName(P + "$PoseLandmarkerOptions"), OB = Class.forName(P + "$PoseLandmarkerOptions$Builder");
                    Object ob = O.getMethod("builder").invoke(null);
                    call1(ob, OB, "setBaseOptions", bo);
                    call1(ob, OB, "setRunningMode", mode);
                    call1(ob, OB, "setNumPoses", poses);
                    call1(ob, OB, "setMinPoseDetectionConfidence", 0.5f);
                    call1(ob, OB, "setMinPosePresenceConfidence", 0.5f);
                    call1(ob, OB, "setMinTrackingConfidence", 0.5f);
                    Object opt = OB.getMethod("build").invoke(ob);
                    return PL.getMethod("createFromOptions", Context.class, O).invoke(null, ctx, opt);
                } else {
                    String P = "com.google.mediapipe.tasks.vision.objectdetector.ObjectDetector";
                    Class<?> OD = Class.forName(P), O = Class.forName(P + "$ObjectDetectorOptions"), OB = Class.forName(P + "$ObjectDetectorOptions$Builder");
                    Object ob = O.getMethod("builder").invoke(null);
                    call1(ob, OB, "setBaseOptions", bo);
                    call1(ob, OB, "setRunningMode", mode);
                    call1(ob, OB, "setScoreThreshold", 0.42f);
                    call1(ob, OB, "setMaxResults", 12);
                    Object opt = OB.getMethod("build").invoke(ob);
                    return OD.getMethod("createFromOptions", Context.class, O).invoke(null, ctx, opt);
                }
            } catch (ClassNotFoundException e) {
                throw new Exception("nomp");
            } catch (Exception e) {
                last = e;
            }
        }
        throw last != null ? last : new Exception("gpu");
    }

    private static Object mpImage(Bitmap b) throws Exception {
        Class<?> B = Class.forName("com.google.mediapipe.framework.image.BitmapImageBuilder");
        Object bb = B.getConstructor(Bitmap.class).newInstance(b);
        return B.getMethod("build").invoke(bb);
    }

    private static Method findN(Object task, String name, int n) throws Exception {
        String k = task.getClass().getName() + "#" + name + n;
        Method m = MCACHE.get(k);
        if (m != null) return m;
        for (Method x : task.getClass().getMethods()) if (x.getName().equals(name) && x.getParameterTypes().length == n) { m = x; break; }
        if (m == null) throw new NoSuchMethodException(name);
        MCACHE.put(k, m);
        return m;
    }

    private static void close(Object o) { if (o == null) return; try { o.getClass().getMethod("close").invoke(o); } catch (Throwable ignored) { } }

    /** Resultado da pose → JSON {"lm":[x,y,z,v,...],"wl":[x,y,z,...]} por pessoa. */
    private static void poseJson(Object res, StringBuilder sb) throws Exception {
        List<?> L = (List<?>) get(res, "landmarks");
        List<?> W = null;
        try { W = (List<?>) get(res, "worldLandmarks"); } catch (Throwable ignored) { }
        sb.append("\"poses\":[");
        for (int i = 0; i < L.size(); i++) {
            if (i > 0) sb.append(',');
            List<?> P = (List<?>) L.get(i);
            sb.append("{\"lm\":[");
            for (int k = 0; k < P.size(); k++) {
                Object q = P.get(k);
                if (k > 0) sb.append(',');
                sb.append(r4(num(get(q, "x")))).append(',').append(r4(num(get(q, "y")))).append(',').append(r4(num(get(q, "z")))).append(',').append(r4(num(get(q, "visibility"))));
            }
            sb.append(']');
            if (W != null && i < W.size()) {
                List<?> Q = (List<?>) W.get(i);
                sb.append(",\"wl\":[");
                for (int k = 0; k < Q.size(); k++) {
                    Object q = Q.get(k);
                    if (k > 0) sb.append(',');
                    sb.append(r4(num(get(q, "x")))).append(',').append(r4(num(get(q, "y")))).append(',').append(r4(num(get(q, "z"))));
                }
                sb.append(']');
            }
            sb.append('}');
        }
        sb.append(']');
    }

    /** Objetos → [["person",0.91,x,y,w,h],...] em 0..1. */
    private static void objJson(Object res, int W, int H, StringBuilder sb) throws Exception {
        List<?> D = (List<?>) get(res, "detections");
        sb.append('[');
        int n = 0;
        for (Object d : D) {
            List<?> C = (List<?>) get(d, "categories");
            if (C == null || C.isEmpty()) continue;
            Object c = C.get(0);
            Object nm = get(c, "categoryName");
            float s = num(get(c, "score"));
            RectF b = (RectF) get(d, "boundingBox");
            if (n++ > 0) sb.append(',');
            sb.append('[').append(JSONObject.quote(String.valueOf(nm))).append(',').append(r4(s)).append(',')
                    .append(r4(b.left / W)).append(',').append(r4(b.top / H)).append(',').append(r4((b.right - b.left) / W)).append(',').append(r4((b.bottom - b.top) / H)).append(']');
        }
        sb.append(']');
    }

    private static String r4(float v) {
        if (Float.isNaN(v) || Float.isInfinite(v)) return "0";
        return String.valueOf(Math.round(v * 10000f) / 10000f);
    }

    /* ================================================================ imagem */
    private static int[] px;
    private static Bitmap bmp;

    /** YUV_420_888 → ARGB já em pé (rot = graus no sentido horário). Com 640 px ou mais, usa metade da resolução
     *  (o modelo de pose trabalha em 256 px e o de objetos em 320 px: fica 4 vezes mais rápido sem perder nada). */
    static Bitmap toBitmap(Image img, int rot) {
        int W0 = img.getWidth(), H0 = img.getHeight();
        int st = W0 >= 640 ? 2 : 1;
        int w = W0 / st, h = H0 / st;
        int dw = (rot % 180 == 0) ? w : h, dh = (rot % 180 == 0) ? h : w;
        if (px == null || px.length != w * h) px = new int[w * h];
        if (bmp == null || bmp.getWidth() != dw || bmp.getHeight() != dh) bmp = Bitmap.createBitmap(dw, dh, Bitmap.Config.ARGB_8888);
        Image.Plane[] P = img.getPlanes();
        ByteBuffer Y = P[0].getBuffer(), U = P[1].getBuffer(), V = P[2].getBuffer();
        int yr = P[0].getRowStride(), yp = P[0].getPixelStride(), ur = P[1].getRowStride(), up = P[1].getPixelStride(), vr = P[2].getRowStride(), vp = P[2].getPixelStride();
        for (int y = 0; y < h; y++) {
            int sy = y * st;
            for (int x = 0; x < w; x++) {
                int sx = x * st;
                int yy = (Y.get(sy * yr + sx * yp) & 255) - 16;
                int uu = (U.get((sy >> 1) * ur + (sx >> 1) * up) & 255) - 128;
                int vv = (V.get((sy >> 1) * vr + (sx >> 1) * vp) & 255) - 128;
                if (yy < 0) yy = 0;
                int y1 = 1192 * yy;
                int r = (y1 + 1634 * vv) >> 10, g = (y1 - 833 * vv - 400 * uu) >> 10, b = (y1 + 2066 * uu) >> 10;
                r = r < 0 ? 0 : Math.min(r, 255);
                g = g < 0 ? 0 : Math.min(g, 255);
                b = b < 0 ? 0 : Math.min(b, 255);
                int dx, dy;
                if (rot == 90) { dx = h - 1 - y; dy = x; }
                else if (rot == 180) { dx = w - 1 - x; dy = h - 1 - y; }
                else if (rot == 270) { dx = y; dy = w - 1 - x; }
                else { dx = x; dy = y; }
                px[dy * dw + dx] = 0xff000000 | (r << 16) | (g << 8) | b;
            }
        }
        bmp.setPixels(px, 0, dw, 0, 0, dw, dh);
        return bmp;
    }

    /** YUV_420_888 → NV21 → JPEG (na orientação do sensor; a página gira pelo "rot"). */
    static byte[] toJpeg(Image img, int q) {
        int w = img.getWidth(), h = img.getHeight();
        Image.Plane[] P = img.getPlanes();
        byte[] nv = new byte[w * h * 3 / 2];
        ByteBuffer Y = P[0].getBuffer();
        int yr = P[0].getRowStride();
        for (int r = 0; r < h; r++) { Y.position(r * yr); Y.get(nv, r * w, w); }
        ByteBuffer U = P[1].getBuffer(), V = P[2].getBuffer();
        int ur = P[1].getRowStride(), up = P[1].getPixelStride(), vr = P[2].getRowStride(), vp = P[2].getPixelStride();
        int o = w * h;
        for (int r = 0; r < h / 2; r++) {
            for (int c = 0; c < w / 2; c++) {
                nv[o++] = V.get(r * vr + c * vp);
                nv[o++] = U.get(r * ur + c * up);
            }
        }
        ByteArrayOutputStream bo = new ByteArrayOutputStream(w * h / 4);
        new YuvImage(nv, ImageFormat.NV21, w, h, null).compressToJpeg(new Rect(0, 0, w, h), q, bo);
        return bo.toByteArray();
    }

    /* ================================================================ câmera */
    private static final class Cam {
        CameraDevice dev;
        CameraCaptureSession ses;
        ImageReader rd;
        HandlerThread ct, at;
        Handler ch, ah;
        int sensorOri = 90, rot = 90, w, h, fpsTarget;
        float fx;
        String err;

        void close() {
            try { if (ses != null) ses.close(); } catch (Throwable ignored) { }
            try { if (dev != null) dev.close(); } catch (Throwable ignored) { }
            try { if (rd != null) rd.close(); } catch (Throwable ignored) { }
            try { if (ct != null) ct.quitSafely(); } catch (Throwable ignored) { }
            try { if (at != null) at.quitSafely(); } catch (Throwable ignored) { }
        }
    }

    private static int displayRot(Activity a) {
        try {
            int r = a.getWindowManager().getDefaultDisplay().getRotation();
            return r == Surface.ROTATION_90 ? 90 : r == Surface.ROTATION_180 ? 180 : r == Surface.ROTATION_270 ? 270 : 0;
        } catch (Throwable e) { return 0; }
    }

    /** Abre a câmera traseira numa resolução perto de 640×480, com a maior taxa possível até "fps". */
    @SuppressWarnings("MissingPermission")
    private static Cam openCam(Activity a, int fps, ImageReader.OnImageAvailableListener l) throws Exception {
        final Cam c = new Cam();
        CameraManager cm = (CameraManager) a.getSystemService(Context.CAMERA_SERVICE);
        String id = null;
        for (String cid : cm.getCameraIdList()) {
            Integer f = cm.getCameraCharacteristics(cid).get(CameraCharacteristics.LENS_FACING);
            if (f != null && f == CameraCharacteristics.LENS_FACING_BACK) { id = cid; break; }
        }
        if (id == null) throw new Exception("camera");
        CameraCharacteristics cc = cm.getCameraCharacteristics(id);
        Integer so = cc.get(CameraCharacteristics.SENSOR_ORIENTATION);
        c.sensorOri = so == null ? 90 : so;
        c.rot = (c.sensorOri - displayRot(a) + 360) % 360;
        StreamConfigurationMap map = cc.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
        Size best = null;
        long bestScore = Long.MAX_VALUE;
        for (Size s : map.getOutputSizes(ImageFormat.YUV_420_888)) {
            long score = Math.abs(s.getWidth() * s.getHeight() - 640 * 480) + (Math.abs(s.getWidth() * 3 - s.getHeight() * 4) < 8 ? 0 : 200_000);
            long minDur = 0;
            try { minDur = map.getOutputMinFrameDuration(ImageFormat.YUV_420_888, s); } catch (Throwable ignored) { }
            if (minDur > 0 && minDur > 1_000_000_000L / fps + 1_000_000L) score += 400_000;
            if (score < bestScore) { bestScore = score; best = s; }
        }
        if (best == null) throw new Exception("camera");
        c.w = best.getWidth();
        c.h = best.getHeight();
        Range<Integer> fr = null;
        Range<Integer>[] rs = cc.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
        if (rs != null) {
            for (int target : new int[]{fps, 30}) {
                for (Range<Integer> r : rs) {
                    if (r.getUpper() == target && (fr == null || r.getLower() > fr.getLower())) fr = r;
                }
                if (fr != null) break;
            }
        }
        c.fpsTarget = fr == null ? 30 : fr.getUpper();
        try {
            float[] fl = cc.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS);
            SizeF ss = cc.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE);
            if (fl != null && fl.length > 0 && ss != null && ss.getWidth() > 0) c.fx = fl[0] / ss.getWidth() * c.w;
        } catch (Throwable ignored) { }
        c.ct = new HandlerThread("auren-nv-cam");
        c.ct.start();
        c.ch = new Handler(c.ct.getLooper());
        c.at = new HandlerThread("auren-nv-ana");
        c.at.start();
        c.ah = new Handler(c.at.getLooper());
        c.rd = ImageReader.newInstance(c.w, c.h, ImageFormat.YUV_420_888, 3);
        c.rd.setOnImageAvailableListener(l, c.ah);
        final CountDownLatch ok = new CountDownLatch(1);
        final Range<Integer> range = fr;
        cm.openCamera(id, new CameraDevice.StateCallback() {
            @Override public void onOpened(CameraDevice d) {
                c.dev = d;
                try {
                    List<Surface> out = new ArrayList<>();
                    out.add(c.rd.getSurface());
                    d.createCaptureSession(out, new CameraCaptureSession.StateCallback() {
                        @Override public void onConfigured(CameraCaptureSession s) {
                            c.ses = s;
                            try {
                                CaptureRequest.Builder b = d.createCaptureRequest(CameraDevice.TEMPLATE_RECORD);
                                b.addTarget(c.rd.getSurface());
                                if (range != null) b.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, range);
                                b.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO);
                                s.setRepeatingRequest(b.build(), null, c.ch);
                            } catch (Throwable e) { c.err = "camera"; }
                            ok.countDown();
                        }

                        @Override public void onConfigureFailed(CameraCaptureSession s) { c.err = "camera"; ok.countDown(); }
                    }, c.ch);
                } catch (Throwable e) { c.err = "camera"; ok.countDown(); }
            }

            @Override public void onDisconnected(CameraDevice d) { c.err = "camera"; try { d.close(); } catch (Throwable ignored) { } ok.countDown(); stop(); }

            @Override public void onError(CameraDevice d, int e) { c.err = "camera"; try { d.close(); } catch (Throwable ignored) { } ok.countDown(); stop(); }
        }, c.ch);
        if (!ok.await(8, TimeUnit.SECONDS) || c.err != null) { c.close(); throw new Exception(c.err != null ? c.err : "timeout"); }
        return c;
    }

    /* ================================================================ ligar e desligar */
    static void start(final Activity a, final String opts) {
        if (running) { state("running", null, null); return; }
        Thread old = th;
        if (old != null && old.isAlive()) { stopReq = true; synchronized (lock) { lock.notifyAll(); } try { old.join(3000); } catch (InterruptedException ignored) { } }
        if (a.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            a.runOnUiThread(() -> { try { a.requestPermissions(new String[]{Manifest.permission.CAMERA}, 33); } catch (Throwable ignored) { } });
            state("error", "camera_denied", null);
            return;
        }
        if (ArDepth.running) { state("error", "camera", null); return; }
        stopReq = false;
        th = new Thread(() -> run(a, opts), "auren-nv");
        th.start();
    }

    static void stop() {
        stopReq = true;
        synchronized (lock) { lock.notifyAll(); }
    }

    private static volatile long frames = 0, fpsT = 0;
    private static volatile int fpsNow = 0, thermal = 0;

    private static void run(final Activity a, String opts) {
        Object pose = null, obj = null;
        Cam cam = null;
        boolean was = false;
        try {
            JSONObject o = new JSONObject(opts == null ? "{}" : opts);
            JSONObject u = o.optJSONObject("urls");
            boolean full = "full".equals(o.optString("pose"));
            int fps = Math.max(15, Math.min(60, o.optInt("fps", 60)));
            final int objEvery = Math.max(2, o.optInt("objEvery", 6));
            int poses = Math.max(1, Math.min(2, o.optInt("poses", 2)));
            File pm, om = null;
            try {
                pm = model(a, full ? "pose_landmarker_full.task" : "pose_landmarker_lite.task", u == null ? null : u.optString(full ? "full" : "lite"));
                try { om = model(a, "efficientdet_lite0.tflite", u == null ? null : u.optString("obj")); } catch (Throwable ignored) { }
            } catch (Throwable e) { state("error", "model", null); return; }
            try {
                pose = mpCreate(a, "pose", pm, true, poses);
                if (om != null) { try { obj = mpCreate(a, "obj", om, true, 0); } catch (Throwable ignored) { obj = null; } }
            } catch (Exception e) {
                state("error", "nomp".equals(e.getMessage()) ? "nomp" : "gpu", null);
                return;
            }
            final Object P = pose, O = obj;
            final Method pDet = findN(P, "detectForVideo", 2);
            final Method oDet = O != null ? findN(O, "detectForVideo", 2) : null;
            final PowerManager pwr = (PowerManager) a.getSystemService(Context.POWER_SERVICE);
            final int[] cnt = {0};
            final long[] thT = {0};
            final Cam[] cref = new Cam[1];
            ImageReader.OnImageAvailableListener l = r -> {
                Image img = null;
                try {
                    img = r.acquireLatestImage();
                    if (img == null || stopReq) return;
                    Cam c = cref[0];
                    if (c == null) return;
                    long now = System.currentTimeMillis();
                    frames++;
                    if (now - fpsT >= 1000) { fpsNow = (int) frames; frames = 0; fpsT = now; }
                    if (now - thT[0] > 2000 && Build.VERSION.SDK_INT >= 29) { thT[0] = now; try { thermal = pwr.getCurrentThermalStatus(); } catch (Throwable ignored) { } }
                    int k = cnt[0]++;
                    /* quente: pula quadros (o rebaixamento da página continua como segunda proteção) */
                    if (thermal >= 3 && k % 3 != 0) return;
                    if (thermal == 2 && k % 2 != 0) return;
                    double tsMs = img.getTimestamp() / 1e6;
                    /* imagem para a tela: ~30 por segundo */
                    if (c.fpsTarget <= 30 || k % 2 == 0) {
                        byte[] jp = toJpeg(img, 72);
                        JSONObject m = new JSONObject();
                        m.put("rot", c.rot);
                        m.put("iw", c.w);
                        m.put("ih", c.h);
                        if (c.fx > 0) m.put("fx", c.fx);
                        synchronized (lock) {
                            seq++;
                            m.put("seq", seq);
                            jpeg = jp;
                            meta = m.toString();
                            lock.notifyAll();
                        }
                    }
                    Bitmap b = toBitmap(img, c.rot);
                    img.close();
                    img = null;
                    Object mi = mpImage(b);
                    long tsl = (long) tsMs;
                    Object res = pDet.invoke(P, mi, tsl);
                    StringBuilder sb = new StringBuilder(4096);
                    sb.append("{\"ts\":").append(String.format(java.util.Locale.US, "%.2f", tsMs)).append(",\"fps\":").append(fpsNow).append(",\"th\":").append(thermal)
                            .append(",\"w\":").append(b.getWidth()).append(",\"h\":").append(b.getHeight()).append(',');
                    poseJson(res, sb);
                    if (O != null && k % objEvery == 0) {
                        try {
                            Object or = oDet.invoke(O, mi, tsl);
                            sb.append(",\"objs\":");
                            objJson(or, b.getWidth(), b.getHeight(), sb);
                        } catch (Throwable ignored) { }
                    }
                    sb.append('}');
                    MainActivity.jsIfVisible("window.__nvPose&&__nvPose(" + JSONObject.quote(sb.toString()) + ")");
                } catch (Throwable e) {
                    lastErr = String.valueOf(e);
                } finally {
                    if (img != null) { try { img.close(); } catch (Throwable ignored) { } }
                }
            };
            try {
                cam = openCam(a, fps, l);
            } catch (Exception e) {
                state("error", "timeout".equals(e.getMessage()) ? "timeout" : "camera", null);
                return;
            }
            cref[0] = cam;
            running = true;
            was = true;
            JSONObject ok = new JSONObject();
            ok.put("w", cam.w);
            ok.put("h", cam.h);
            ok.put("fps", cam.fpsTarget);
            ok.put("rot", cam.rot);
            ok.put("obj", O != null);
            state("running", null, ok);
            synchronized (lock) {
                while (!stopReq) { try { lock.wait(500); } catch (InterruptedException e) { break; } }
            }
        } catch (Throwable e) {
            lastErr = String.valueOf(e);
            state("error", "error:" + e.getClass().getSimpleName(), null);
        } finally {
            running = false;
            if (cam != null) cam.close();
            try { Thread.sleep(150); } catch (InterruptedException ignored) { }
            close(pose);
            close(obj);
            jpeg = null;
            if (was) state("stopped", null, null);
        }
    }

    /* ================================================================ uma olhada rápida (contar pessoas com a câmera desligada) */
    static void shot(final Activity a, final String id, final String opts) {
        new Thread(() -> {
            JSONObject out = new JSONObject();
            Object det = null;
            Cam cam = null;
            try {
                if (running || ArDepth.running) throw new Exception("busy");
                if (a.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) throw new Exception("camera_denied");
                JSONObject o = new JSONObject(opts == null ? "{}" : opts);
                File om = model(a, "efficientdet_lite0.tflite", o.optString("obj", MP_HOST + "object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite"));
                det = mpCreate(a, "obj", om, false, 0);
                final Object D = det;
                final Method dm = findN(D, "detect", 1);
                final CountDownLatch done = new CountDownLatch(1);
                final int[] n = {0};
                final Cam[] cref = new Cam[1];
                final StringBuilder sb = new StringBuilder();
                ImageReader.OnImageAvailableListener l = r -> {
                    Image img = null;
                    try {
                        img = r.acquireLatestImage();
                        if (img == null || done.getCount() == 0) return;
                        /* espera ~12 quadros para a exposição acertar */
                        if (++n[0] < 12 || cref[0] == null) return;
                        Bitmap b = toBitmap(img, cref[0].rot);
                        img.close();
                        img = null;
                        Object res = dm.invoke(D, mpImage(b));
                        objJson(res, b.getWidth(), b.getHeight(), sb);
                        done.countDown();
                    } catch (Throwable e) {
                        done.countDown();
                    } finally {
                        if (img != null) { try { img.close(); } catch (Throwable ignored) { } }
                    }
                };
                cam = openCam(a, 30, l);
                cref[0] = cam;
                if (!done.await(6, TimeUnit.SECONDS) || sb.length() == 0) throw new Exception("timeout");
                out.put("ok", true);
                out.put("objs", new org.json.JSONArray(sb.toString()));
            } catch (Throwable e) {
                try { out.put("ok", false); out.put("why", e.getMessage()); } catch (Throwable ignored) { }
            } finally {
                if (cam != null) cam.close();
                close(det);
            }
            MainActivity.jsStatic("window.__nvShotDone&&__nvShotDone(" + JSONObject.quote(id) + "," + JSONObject.quote(out.toString()) + ")");
        }, "auren-nv-shot").start();
    }

    /* ================================================================ quadros para a página */
    static WebResourceResponse serve(String path, String after) {
        Map<String, String> hd = new HashMap<>();
        hd.put("Cache-Control", "no-store");
        long a = 0;
        try { a = Long.parseLong(after == null ? "0" : after); } catch (Throwable ignored) { }
        byte[] j;
        String m;
        synchronized (lock) {
            long end = System.currentTimeMillis() + 150;
            while (running && seq <= a && System.currentTimeMillis() < end) {
                try { lock.wait(Math.max(1, end - System.currentTimeMillis())); } catch (InterruptedException e) { break; }
            }
            if (!running || seq <= a || jpeg == null) return new WebResourceResponse("text/plain", null, running ? 204 : 503, running ? "Sem quadro novo" : "Parado", hd, new ByteArrayInputStream(new byte[0]));
            j = jpeg;
            m = meta;
        }
        hd.put("X-Meta", m);
        return new WebResourceResponse("image/jpeg", null, 200, "OK", hd, new ByteArrayInputStream(j));
    }

    static String info() {
        try {
            JSONObject o = new JSONObject();
            o.put("running", running);
            o.put("fps", fpsNow);
            o.put("th", thermal);
            o.put("err", lastErr);
            return o.toString();
        } catch (Throwable e) { return "{}"; }
    }

    @SuppressWarnings("unused")
    private static List<String> unused() { return Collections.emptyList(); }
}
