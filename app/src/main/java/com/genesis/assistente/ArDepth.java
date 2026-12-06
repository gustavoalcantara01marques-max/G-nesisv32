package com.genesis.assistente;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.ImageFormat;
import android.graphics.Rect;
import android.graphics.YuvImage;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.Image;
import android.opengl.EGL14;
import android.opengl.EGLContext;
import android.opengl.EGLDisplay;
import android.opengl.EGLSurface;
import android.opengl.GLES11Ext;
import android.opengl.GLES20;
import android.view.Surface;
import android.webkit.WebResourceResponse;

import com.google.ar.core.ArCoreApk;
import com.google.ar.core.Camera;
import com.google.ar.core.CameraConfig;
import com.google.ar.core.CameraConfigFilter;
import com.google.ar.core.CameraIntrinsics;
import com.google.ar.core.Config;
import com.google.ar.core.Frame;
import com.google.ar.core.Plane;
import com.google.ar.core.Pose;
import com.google.ar.core.Session;
import com.google.ar.core.TrackingState;
import com.google.ar.core.exceptions.NotYetAvailableException;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * v24: ARCore "sem tela" para a câmera do Gênesis. O ARCore fica com a câmera e, a cada quadro, este código
 * guarda a imagem (JPEG) e o mapa de profundidade (milímetros, 16 bits). A página do Gênesis busca os dois em
 * https://appassets.androidplatform.net/ar/frame e /ar/depth e usa como se fosse a câmera normal.
 * Também informa a lente (foco em pixels) e a altura do celular acima do chão.
 */
final class ArDepth {
    private ArDepth() { }

    static volatile boolean running = false;
    /* v25: mapa 3D do ambiente (Slam.java) */
    static volatile boolean slam = false;
    private static volatile boolean stopReq = false;
    private static Thread th;
    private static final Object lock = new Object();
    private static volatile byte[] jpeg;
    private static volatile String meta = "{}";
    private static volatile long seq = 0;
    private static volatile byte[] depth;
    private static volatile long dseq = -1;

    private static void state(String st, String why, JSONObject extra) {
        try {
            JSONObject o = extra != null ? extra : new JSONObject();
            o.put("state", st);
            if (why != null) o.put("why", why);
            MainActivity.jsStatic("window.__arcState&&__arcState(" + JSONObject.quote(o.toString()) + ")");
        } catch (Throwable ignored) { }
    }

    static void start(final Activity a, String opts) {
        if (running) { state("running", null, null); return; }
        Thread old = th;
        if (old != null && old.isAlive()) { stopReq = true; synchronized (lock) { lock.notifyAll(); } try { old.join(2500); } catch (InterruptedException ignored) { } }
        if (a.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) { state("error", "camera_denied", null); return; }
        boolean hi = false;
        try { JSONObject jo = new JSONObject(opts == null ? "{}" : opts); hi = jo.optBoolean("hi", false); slam = jo.optBoolean("slam", false); } catch (Throwable ignored) { }
        if (slam) Slam.reset();
        final boolean hiRes = hi;
        stopReq = false;
        th = new Thread(() -> loop(a, hiRes), "ar-depth");
        th.start();
    }

    static void stop() {
        stopReq = true;
        synchronized (lock) { lock.notifyAll(); }
    }

    private static void loop(Activity a, boolean hiRes) {
        EGLDisplay dpy = null;
        EGLContext ctx = null;
        EGLSurface sf = null;
        Session session = null;
        try {
            ArCoreApk.Availability av = ArCoreApk.getInstance().checkAvailability(a);
            for (int i = 0; i < 20 && av.isTransient(); i++) { Thread.sleep(150); av = ArCoreApk.getInstance().checkAvailability(a); }
            if (av.isUnsupported()) { state("error", "unsupported", null); return; }
            if (av != ArCoreApk.Availability.SUPPORTED_INSTALLED) { state("error", "noinstall", null); return; }

            /* contexto OpenGL invisível: o ARCore precisa de uma textura para a câmera */
            dpy = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY);
            int[] ver = new int[2];
            EGL14.eglInitialize(dpy, ver, 0, ver, 1);
            int[] attr = {EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8,
                    EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, EGL14.EGL_SURFACE_TYPE, EGL14.EGL_PBUFFER_BIT, EGL14.EGL_NONE};
            android.opengl.EGLConfig[] cfgs = new android.opengl.EGLConfig[1];
            int[] n = new int[1];
            EGL14.eglChooseConfig(dpy, attr, 0, cfgs, 0, 1, n, 0);
            ctx = EGL14.eglCreateContext(dpy, cfgs[0], EGL14.EGL_NO_CONTEXT, new int[]{EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE}, 0);
            sf = EGL14.eglCreatePbufferSurface(dpy, cfgs[0], new int[]{EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE}, 0);
            EGL14.eglMakeCurrent(dpy, sf, sf, ctx);
            int[] t = new int[1];
            GLES20.glGenTextures(1, t, 0);
            GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, t[0]);
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR);
            GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR);

            session = new Session(a);
            /* imagem do processador: 640x480 (leve) ou a maior até 1280 de largura (perfil completo) */
            List<CameraConfig> L = session.getSupportedCameraConfigs(new CameraConfigFilter(session));
            CameraConfig best = null;
            for (CameraConfig c : L) {
                int w = c.getImageSize().getWidth();
                if (w > (hiRes ? 1280 : 640)) continue;
                if (best == null || w > best.getImageSize().getWidth()) best = c;
            }
            if (best != null) session.setCameraConfig(best);
            Config c = new Config(session);
            c.setUpdateMode(Config.UpdateMode.BLOCKING);
            c.setFocusMode(Config.FocusMode.AUTO);
            c.setPlaneFindingMode(Config.PlaneFindingMode.HORIZONTAL);
            c.setLightEstimationMode(Config.LightEstimationMode.DISABLED);
            boolean depthOk = session.isDepthModeSupported(Config.DepthMode.AUTOMATIC);
            if (depthOk) c.setDepthMode(Config.DepthMode.AUTOMATIC);
            if (slam) Slam.configure(session, c);
            session.configure(c);
            session.setCameraTextureName(t[0]);
            session.resume();

            int sensor = 90;
            try {
                CameraManager cm = (CameraManager) a.getSystemService(Context.CAMERA_SERVICE);
                Integer so = cm.getCameraCharacteristics(session.getCameraConfig().getCameraId()).get(CameraCharacteristics.SENSOR_ORIENTATION);
                if (so != null) sensor = so;
            } catch (Throwable ignored) { }

            running = true;
            JSONObject ok = new JSONObject();
            ok.put("depth", depthOk);
            if (best != null) { ok.put("w", best.getImageSize().getWidth()); ok.put("h", best.getImageSize().getHeight()); }
            state("running", null, ok);

            long lastTs = 0, frames = 0;
            while (!stopReq) {
                Frame f;
                try { f = session.update(); } catch (Throwable e) { Thread.sleep(30); continue; }
                if (f.getTimestamp() == lastTs) continue;
                lastTs = f.getTimestamp();
                frames++;
                Camera cam = f.getCamera();
                byte[] jp = null;
                int iw = 0, ih = 0;
                try (Image img = f.acquireCameraImage()) {
                    iw = img.getWidth();
                    ih = img.getHeight();
                    jp = toJpeg(img, hiRes ? 78 : 72);
                } catch (NotYetAvailableException e) {
                    continue;
                } catch (Throwable e) {
                    continue;
                }
                int dw = 0, dh = 0;
                if (depthOk && frames % 2 == 0) {
                    try (Image d = f.acquireDepthImage16Bits()) {
                        dw = d.getWidth();
                        dh = d.getHeight();
                        Image.Plane p = d.getPlanes()[0];
                        ByteBuffer b = p.getBuffer();
                        int rs = p.getRowStride();
                        byte[] out = new byte[dw * dh * 2];
                        for (int y = 0; y < dh; y++) { b.position(y * rs); b.get(out, y * dw * 2, dw * 2); }
                        depth = out;
                        dseq++;
                    } catch (Throwable ignored) { dw = 0; }
                }
                JSONObject m = new JSONObject();
                int disp = 0;
                try {
                    int r = a.getWindowManager().getDefaultDisplay().getRotation();
                    disp = r == Surface.ROTATION_90 ? 90 : r == Surface.ROTATION_180 ? 180 : r == Surface.ROTATION_270 ? 270 : 0;
                } catch (Throwable ignored) { }
                m.put("rot", (sensor - disp + 360) % 360);
                m.put("iw", iw);
                m.put("ih", ih);
                try {
                    CameraIntrinsics in = cam.getImageIntrinsics();
                    float[] fl = in.getFocalLength(), pp = in.getPrincipalPoint();
                    int[] dim = in.getImageDimensions();
                    float sx = dim[0] > 0 ? (float) iw / dim[0] : 1f;
                    m.put("fx", fl[0] * sx);
                    m.put("fy", fl[1] * sx);
                    m.put("cx", pp[0] * sx);
                    m.put("cy", pp[1] * sx);
                } catch (Throwable ignored) { }
                m.put("track", cam.getTrackingState() == TrackingState.TRACKING);
                if (slam) {
                    try { Slam.frame(session, f, cam); } catch (Throwable ignored) { }
                    float[] pc = Slam.cam;
                    if (pc != null) { org.json.JSONArray pa = new org.json.JSONArray(); for (float x : pc) pa.put(Math.round(x * 10000) / 10000.0); m.put("pose", pa); }
                    m.put("marker", Slam.marker != null);
                }
                if (cam.getTrackingState() == TrackingState.TRACKING) {
                    Pose cp = cam.getPose();
                    float floor = Float.NaN, area = 0;
                    for (Plane pl : session.getAllTrackables(Plane.class)) {
                        if (pl.getTrackingState() != TrackingState.TRACKING || pl.getSubsumedBy() != null || pl.getType() != Plane.Type.HORIZONTAL_UPWARD_FACING) continue;
                        float ar = pl.getExtentX() * pl.getExtentZ();
                        float y = pl.getCenterPose().ty();
                        if (y < cp.ty() - 0.5f && ar > area) { area = ar; floor = y; }
                    }
                    if (!Float.isNaN(floor)) m.put("alt", Math.round((cp.ty() - floor) * 100) / 100.0);
                }
                if (dseq >= 0 && depth != null) { m.put("dseq", dseq); m.put("dw", dw > 0 ? dw : lastDw); m.put("dh", dh > 0 ? dh : lastDh); }
                if (dw > 0) { lastDw = dw; lastDh = dh; }
                synchronized (lock) {
                    seq++;
                    m.put("seq", seq);
                    jpeg = jp;
                    meta = m.toString();
                    lock.notifyAll();
                }
            }
        } catch (Throwable e) {
            state("error", "error:" + e.getClass().getSimpleName(), null);
        } finally {
            boolean was = running;
            running = false;
            if (session != null) { try { session.pause(); } catch (Throwable ignored) { } try { session.close(); } catch (Throwable ignored) { } }
            if (dpy != null) {
                try {
                    EGL14.eglMakeCurrent(dpy, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT);
                    if (sf != null) EGL14.eglDestroySurface(dpy, sf);
                    if (ctx != null) EGL14.eglDestroyContext(dpy, ctx);
                    EGL14.eglTerminate(dpy);
                } catch (Throwable ignored) { }
            }
            jpeg = null;
            depth = null;
            if (was) state("stopped", null, null);
        }
    }

    private static int lastDw = 0, lastDh = 0;

    /** YUV_420_888 → NV21 → JPEG */
    private static byte[] toJpeg(Image img, int q) {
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

    /** chamado pela WebView (outra linha de execução): /ar/frame?after=N e /ar/depth */
    static WebResourceResponse serve(String path, String after) {
        Map<String, String> hd = new HashMap<>();
        hd.put("Cache-Control", "no-store");
        if ("/ar/map".equals(path)) {
            byte[] mp = Slam.mapBytes("1".equals(after));
            return new WebResourceResponse("application/octet-stream", null, 200, "OK", hd, new ByteArrayInputStream(mp));
        }
        if ("/ar/depth".equals(path)) {
            byte[] d = depth;
            if (d == null) return new WebResourceResponse("application/octet-stream", null, 404, "Sem profundidade", hd, new ByteArrayInputStream(new byte[0]));
            return new WebResourceResponse("application/octet-stream", null, 200, "OK", hd, new ByteArrayInputStream(d));
        }
        long a = 0;
        try { a = Long.parseLong(after == null ? "0" : after); } catch (Throwable ignored) { }
        byte[] j;
        String m;
        synchronized (lock) {
            long end = System.currentTimeMillis() + 150;
            while (running && seq <= a && System.currentTimeMillis() < end) {
                try { lock.wait(Math.max(1, end - System.currentTimeMillis())); } catch (InterruptedException e) { break; }
            }
            if (!running || seq <= a || jpeg == null) return new WebResourceResponse("text/plain", null, running ? 204 : 503, running ? "Sem quadro novo" : "ARCore parado", hd, new ByteArrayInputStream(new byte[0]));
            j = jpeg;
            m = meta;
        }
        hd.put("X-Meta", m);
        return new WebResourceResponse("image/jpeg", null, 200, "OK", hd, new ByteArrayInputStream(j));
    }
}
