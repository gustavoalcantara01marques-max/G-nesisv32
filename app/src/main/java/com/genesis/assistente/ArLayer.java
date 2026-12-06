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
import android.opengl.GLES11Ext;
import android.opengl.GLES20;
import android.opengl.GLSurfaceView;
import android.opengl.Matrix;
import android.util.Base64;
import android.view.Surface;
import android.view.WindowManager;

import com.google.ar.core.Anchor;
import com.google.ar.core.ArCoreApk;
import com.google.ar.core.Camera;
import com.google.ar.core.Config;
import com.google.ar.core.Coordinates2d;
import com.google.ar.core.DepthPoint;
import com.google.ar.core.Frame;
import com.google.ar.core.HitResult;
import com.google.ar.core.LightEstimate;
import com.google.ar.core.Plane;
import com.google.ar.core.Point;
import com.google.ar.core.Pose;
import com.google.ar.core.Session;
import com.google.ar.core.Trackable;
import com.google.ar.core.TrackingFailureReason;
import com.google.ar.core.TrackingState;
import com.google.ar.core.exceptions.NotYetAvailableException;
import com.google.ar.core.exceptions.UnavailableApkTooOldException;
import com.google.ar.core.exceptions.UnavailableArcoreNotInstalledException;
import com.google.ar.core.exceptions.UnavailableDeviceNotCompatibleException;
import com.google.ar.core.exceptions.UnavailableSdkTooOldException;
import com.google.ar.core.exceptions.UnavailableUserDeclinedInstallationException;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.Collection;
import java.util.List;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.microedition.khronos.egl.EGLConfig;
import javax.microedition.khronos.opengles.GL10;

/**
 * v31: a realidade aumentada deixou de ser uma tela separada. Esta camada fica ATRÁS da página do HUD (que fica
 * transparente): a câmera do ARCore vira o fundo do HUD e o modelo do Gênesis fica preso na mesa, sem botões.
 * Tudo é por voz (e pelos gestos da mão, que recebem as imagens da câmera do ARCore, já que a câmera é uma só).
 * O relógio, a bateria, o G e a escuta continuam sendo os do HUD de sempre.
 */
final class ArLayer extends GLSurfaceView implements GLSurfaceView.Renderer {
    static volatile ArLayer inst;

    private final Activity act;
    private final ExecutorService bg = Executors.newSingleThreadExecutor();
    private Session session;
    private volatile boolean running = false;
    private boolean installRequested = false;
    private volatile boolean displayChanged = true;
    private int vw = 1, vh = 1;

    /* OpenGL */
    private int bgProg, bgTex, colProg, occProg;
    private final FloatBuffer quad = fb(new float[]{-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f});
    private final FloatBuffer quadUv = fb(new float[8]);
    private final FloatBuffer ring = makeRing(48);
    private final float[] proj = new float[16], view = new float[16], vp = new float[16], mvp = new float[16], tmp = new float[16], tmp2 = new float[16];
    private final float[] world = new float[16], ident = new float[16];

    /* profundidade (oclusão) */
    private volatile boolean depthOk = false;
    private int depthTex = 0, depthW = 0;
    private ByteBuffer depthBuf;
    private final float[] uvT = new float[6];
    private final FloatBuffer uvIn = fb(new float[]{0f, 0f, 1f, 0f, 0f, 1f}), uvOut = fb(new float[6]);

    /* mesa */
    private Anchor anchor;
    private float yawDeg = 0f, userScale = 1f;
    private long waitSince = 0;
    private String lastStatus = "";
    private final ArrayBlockingQueue<float[]> taps = new ArrayBlockingQueue<>(8);

    /* v32: escanear o cômodo (chão, paredes, teto e móveis) */
    static volatile boolean scanMode = false;
    private final java.util.Map<Plane, com.genesis.motor.RoomCalc.Plane> scanned = new java.util.IdentityHashMap<>();
    private long scanLast = 0, scanTalk = 0;
    static volatile com.genesis.motor.RoomCalc.Room lastRoom = null;

    /* gravação */
    private com.genesis.motor.ArRecorder rec = null;
    private long recUntil = 0;

    /* imagens da câmera para os gestos da mão (a página não pode abrir a câmera enquanto o ARCore usa) */
    static volatile boolean feed = true;
    private volatile boolean feedBusy = false;
    private long feedLast = 0;
    private int camRot = 90;

    ArLayer(Activity a) {
        super(a);
        act = a;
        Matrix.setIdentityM(ident, 0);
        setPreserveEGLContextOnPause(true);
        setEGLContextClientVersion(3);
        setEGLConfigChooser(8, 8, 8, 8, 16, 0);
        setRenderer(this);
        setRenderMode(RENDERMODE_CONTINUOUSLY);
    }

    boolean isRunning() { return running; }

    private void event(JSONObject o) {
        MainActivity.runJs("window.__ar31&&__ar31(" + o + ")");
    }

    private void event(String t, String k) {
        try { event(new JSONObject().put("t", t).put("k", k)); } catch (Throwable ignored) { }
    }

    /** Liga a câmera do ARCore e o modelo na mesa (linha da tela). Devolve "" ou o motivo de não abrir. */
    String start() {
        if (running) return "";
        if (act.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) return "camera";
        try {
            switch (ArCoreApk.getInstance().requestInstall(act, !installRequested)) {
                case INSTALL_REQUESTED:
                    installRequested = true;
                    return "instalando";
                case INSTALLED:
                    break;
            }
            if (session == null) {
                session = new Session(act);
                Config c = new Config(session);
                c.setPlaneFindingMode(scanMode ? Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL : Config.PlaneFindingMode.HORIZONTAL);
                c.setLightEstimationMode(Config.LightEstimationMode.AMBIENT_INTENSITY);
                c.setUpdateMode(Config.UpdateMode.LATEST_CAMERA_IMAGE);
                c.setFocusMode(Config.FocusMode.AUTO);
                depthOk = session.isDepthModeSupported(Config.DepthMode.AUTOMATIC);
                if (depthOk) c.setDepthMode(Config.DepthMode.AUTOMATIC);
                session.configure(c);
                camRot = sensorRotation();
            }
            com.genesis.motor.GenesisAr.begin(act);
            com.genesis.motor.GenesisAr.setAutoPlace(true);
            com.genesis.motor.GenesisAr.setPickListener((i, name) ->
                MainActivity.runJs("window.__g29sel&&__g29sel(" + i + "," + JSONObject.quote(name) + ")"));
            session.resume();
        } catch (UnavailableDeviceNotCompatibleException e) {
            closeSession();
            return "incompativel";
        } catch (UnavailableUserDeclinedInstallationException e) {
            closeSession();
            return "recusado";
        } catch (UnavailableArcoreNotInstalledException | UnavailableApkTooOldException e) {
            closeSession();
            return "sem-arcore";
        } catch (UnavailableSdkTooOldException e) {
            closeSession();
            return "android-antigo";
        } catch (Throwable t) {
            closeSession();
            return "erro: " + t.getClass().getSimpleName() + (t.getMessage() == null ? "" : " " + t.getMessage());
        }
        running = true;
        scanned.clear();
        anchor = null;
        userScale = 1f;
        waitSince = System.currentTimeMillis();
        lastStatus = "";
        displayChanged = true;
        setVisibility(VISIBLE);
        onResume();
        try { act.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); } catch (Throwable ignored) { }
        try { event(new JSONObject().put("t", "open").put("ok", true).put("depth", depthOk)); } catch (Throwable ignored) { }
        return "";
    }

    /** Desliga a câmera do ARCore e devolve a câmera para o HUD (linha da tela). */
    void stop(String why) {
        if (!running && session == null) return;
        running = false;
        scanMode = false;
        if (rec != null) com.genesis.motor.GenesisAr.setRecordReq(-1);
        onPause();
        closeSession();
        com.genesis.motor.GenesisAr.end();
        setVisibility(GONE);
        try { act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); } catch (Throwable ignored) { }
        event("closed", why);
    }

    private void closeSession() {
        Session s = session;
        session = null;
        anchor = null;
        if (s != null) {
            try { s.pause(); } catch (Throwable ignored) { }
            try { s.close(); } catch (Throwable ignored) { }
        }
    }

    /** v32: liga/desliga o escaneamento do cômodo com a camada já aberta (troca o tipo de superfície procurada). */
    void setScan(boolean on) {
        scanMode = on;
        Session ss = session;
        if (ss == null) return;
        try {
            Config c = ss.getConfig();
            c.setPlaneFindingMode(on ? Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL : Config.PlaneFindingMode.HORIZONTAL);
            ss.configure(c);
        } catch (Throwable ignored) { }
        if (on) { scanned.clear(); scanTalk = System.currentTimeMillis(); }
    }

    /** v32: calcula a sala com o que foi visto e devolve em JSON. */
    String roomJson() {
        java.util.ArrayList<com.genesis.motor.RoomCalc.Plane> L;
        synchronized (scanned) { L = new java.util.ArrayList<>(scanned.values()); }
        com.genesis.motor.RoomCalc.Room r = com.genesis.motor.RoomCalc.INSTANCE.analyze(L);
        lastRoom = r;
        try {
            JSONObject o = new JSONObject().put("ok", r.getOk()).put("superficies", L.size());
            if (!r.getOk()) return o.put("err", r.getErr()).toString();
            o.put("comprimento", r.getLen()).put("largura", r.getWid()).put("area", r.getArea()).put("areaChao", r.getFloorArea());
            if (r.getCeiling() != null) o.put("peDireito", r.getCeiling());
            org.json.JSONArray w = new org.json.JSONArray();
            for (com.genesis.motor.RoomCalc.Wall x : r.getWalls()) w.put(new JSONObject().put("comprimento", x.getLen()).put("altura", x.getHeight()));
            org.json.JSONArray f = new org.json.JSONArray();
            for (com.genesis.motor.RoomCalc.Furniture x : r.getFurniture())
                f.put(new JSONObject().put("altura", x.getHeight()).put("comprimento", x.getLen()).put("largura", x.getWid()).put("tipo", x.getKind()));
            return o.put("paredes", w).put("moveis", f).toString();
        } catch (Throwable t) { return "{\"ok\":false,\"err\":\"json\"}"; }
    }

    /** Guarda as superfícies vistas (a cada meio segundo), no sistema do mundo. */
    private void scanCollect(Session s) {
        long now = System.currentTimeMillis();
        if (now - scanLast < 500) return;
        scanLast = now;
        int walls = 0, floors = 0;
        for (Plane p : s.getAllTrackables(Plane.class)) {
            if (p.getTrackingState() != TrackingState.TRACKING || p.getSubsumedBy() != null) {
                if (p.getSubsumedBy() != null) synchronized (scanned) { scanned.remove(p); }
                continue;
            }
            FloatBuffer poly = p.getPolygon();
            if (poly == null) continue;
            poly.rewind();
            int n = poly.limit() / 2;
            if (n < 3) continue;
            Pose c = p.getCenterPose();
            float[] pts = new float[n * 3];
            float[] lp = new float[3], wp = new float[3];
            for (int i = 0; i < n; i++) {
                lp[0] = poly.get(i * 2); lp[1] = 0f; lp[2] = poly.get(i * 2 + 1);
                c.transformPoint(lp, 0, wp, 0);
                pts[i * 3] = wp[0]; pts[i * 3 + 1] = wp[1]; pts[i * 3 + 2] = wp[2];
            }
            int type = p.getType() == Plane.Type.VERTICAL ? 2 : p.getType() == Plane.Type.HORIZONTAL_DOWNWARD_FACING ? 1 : 0;
            if (type == 2) walls++; else if (type == 0) floors++;
            synchronized (scanned) { scanned.put(p, new com.genesis.motor.RoomCalc.Plane(type, pts, c.ty())); }
        }
        if (now - scanTalk > 12000) {
            scanTalk = now;
            try { event(new JSONObject().put("t", "scan").put("paredes", walls).put("pisos", floors)); } catch (Throwable ignored) { }
        }
    }

    /** O app foi para segundo plano / voltou. */
    void pauseApp() {
        if (!running) return;
        onPause();
        try { if (session != null) session.pause(); } catch (Throwable ignored) { }
    }

    void resumeApp() {
        if (!running || session == null) return;
        try { session.resume(); } catch (Throwable t) { stop("camera"); return; }
        displayChanged = true;
        onResume();
    }

    /** Toque na tela (pixels) vindo da página: escolhe a peça do modelo. */
    void tap(float x, float y) { taps.offer(new float[]{x, y}); }

    private int sensorRotation() {
        try {
            String id = session.getCameraConfig().getCameraId();
            CameraManager cm = (CameraManager) act.getSystemService(Context.CAMERA_SERVICE);
            Integer so = cm.getCameraCharacteristics(id).get(CameraCharacteristics.SENSOR_ORIENTATION);
            int disp = 0;
            switch (act.getWindowManager().getDefaultDisplay().getRotation()) {
                case Surface.ROTATION_90: disp = 90; break;
                case Surface.ROTATION_180: disp = 180; break;
                case Surface.ROTATION_270: disp = 270; break;
            }
            return ((so == null ? 90 : so) - disp + 360) % 360;
        } catch (Throwable t) { return 90; }
    }

    /* ───────────────────────── desenho ───────────────────────── */

    @Override
    public void onSurfaceCreated(GL10 gl, EGLConfig config) {
        GLES20.glClearColor(0f, 0f, 0f, 1f);
        int[] t = new int[1];
        GLES20.glGenTextures(1, t, 0);
        bgTex = t[0];
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, bgTex);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR);
        bgProg = program(
            "attribute vec2 a_P;attribute vec2 a_T;varying vec2 v_T;void main(){gl_Position=vec4(a_P,0.0,1.0);v_T=a_T;}",
            "#extension GL_OES_EGL_image_external : require\nprecision mediump float;varying vec2 v_T;uniform samplerExternalOES u_S;void main(){gl_FragColor=texture2D(u_S,v_T);}");
        colProg = program(
            "uniform mat4 u_MVP;uniform float u_S;attribute vec3 a_P;void main(){gl_Position=u_MVP*vec4(a_P,1.0);gl_PointSize=u_S;}",
            "precision mediump float;uniform vec4 u_C;uniform float u_R;void main(){if(u_R>0.5&&length(gl_PointCoord-vec2(0.5))>0.5)discard;gl_FragColor=u_C;}");
        int[] dt = new int[1];
        GLES20.glGenTextures(1, dt, 0);
        depthTex = dt[0];
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, depthTex);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_NEAREST);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_NEAREST);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE);
        depthW = 0;
        try {
            occProg = program("#version 300 es\nin vec2 a_P;void main(){gl_Position=vec4(a_P,0.0,1.0);}",
                "#version 300 es\nprecision highp float;uniform sampler2D u_D;uniform vec2 u_Vp;uniform vec3 u_T0;uniform vec3 u_T1;uniform float u_P10;uniform float u_P14;out vec4 o;"
                    + "void main(){vec2 s=gl_FragCoord.xy/u_Vp;s.y=1.0-s.y;vec3 q=vec3(s,1.0);vec4 dd=texture(u_D,vec2(dot(u_T0,q),dot(u_T1,q)));"
                    + "float mm=dd.a*65280.0+dd.r*255.0;if(mm<=0.0)discard;float z=-(mm/1000.0+0.02);float ndc=(u_P10*z+u_P14)/(-z);"
                    + "gl_FragDepth=clamp(ndc*0.5+0.5,0.0,1.0);o=vec4(0.0);}");
        } catch (Throwable t2) { occProg = 0; }
        com.genesis.motor.GenesisAr.glInit();
    }

    @Override
    public void onSurfaceChanged(GL10 gl, int w, int h) {
        vw = w;
        vh = h;
        GLES20.glViewport(0, 0, w, h);
        displayChanged = true;
    }

    @Override
    public void onDrawFrame(GL10 gl) {
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT | GLES20.GL_DEPTH_BUFFER_BIT);
        Session s = session;
        if (s == null || !running) return;
        try {
            if (displayChanged) {
                s.setDisplayGeometry(act.getWindowManager().getDefaultDisplay().getRotation(), vw, vh);
                displayChanged = false;
            }
            s.setCameraTextureName(bgTex);
            Frame frame = s.update();
            Camera cam = frame.getCamera();
            if (depthOk) updateDepth(frame);
            drawBackground(frame);
            feedGestures(frame);
            if (com.genesis.motor.GenesisAr.getCloseReq()) {
                com.genesis.motor.GenesisAr.setCloseReq(false);
                MainActivity.arStop("voz");
                return;
            }
            if (com.genesis.motor.GenesisAr.getPyramid()) {
                com.genesis.motor.GenesisAr.draw(vw, vh, ident, ident, ident, userScale);
                return;
            }
            if (cam.getTrackingState() != TrackingState.TRACKING) {
                taps.clear();
                status(trackingHelp(cam.getTrackingFailureReason()));
                return;
            }
            cam.getProjectionMatrix(proj, 0, 0.01f, 60f);
            cam.getViewMatrix(view, 0);
            Matrix.multiplyMM(vp, 0, proj, 0, view, 0);
            Pose camPose = cam.getPose();

            if (com.genesis.motor.GenesisAr.getScaleResetReq()) { com.genesis.motor.GenesisAr.setScaleResetReq(false); userScale = 1f; }
            if (com.genesis.motor.GenesisAr.getReplaceReq()) {
                com.genesis.motor.GenesisAr.setReplaceReq(false);
                if (anchor != null) { anchor.detach(); anchor = null; }
                waitSince = System.currentTimeMillis();
                lastStatus = "";
            }
            float[] tp;
            while ((tp = taps.poll()) != null) if (anchor != null) com.genesis.motor.GenesisAr.requestPick(tp[0], tp[1]);

            if (scanMode) {
                scanCollect(s);
                drawPlanes(s.getAllTrackables(Plane.class));
                recordFrame(frame, null);
                return;
            }
            /* sempre na mesa: o modelo vai sozinho para a primeira mesa que aparecer no centro da imagem */
            if (anchor == null) {
                Collection<Plane> planes = s.getAllTrackables(Plane.class);
                drawPlanes(planes);
                HitResult center = pick(frame.hitTest(vw / 2f, vh / 2f));
                if (center != null) {
                    Pose hp = center.getHitPose();
                    Trackable tr = center.getTrackable();
                    Pose at = Pose.makeTranslation(hp.tx(), hp.ty(), hp.tz());
                    anchor = tr instanceof Plane ? tr.createAnchor(at) : s.createAnchor(at);
                    float dx = camPose.tx() - hp.tx(), dz = camPose.tz() - hp.tz();
                    yawDeg = (float) Math.toDegrees(Math.atan2(-dz, dx)) + 30f;
                    com.genesis.motor.GenesisAr.setAutoPlace(false);
                    status("na-mesa");
                } else {
                    status(System.currentTimeMillis() - waitSince > 5000 ? "procurando-mesa" : "");
                }
            }
            Pose gp = null;
            if (anchor != null && anchor.getTrackingState() == TrackingState.TRACKING) {
                gp = anchor.getPose();
                drawGenesis(gp, vw, vh);
                drawRuler();
            }
            recordFrame(frame, gp);
        } catch (Throwable t) {
            /* um quadro com erro não derruba o HUD */
        }
    }

    private void status(String k) {
        if (k.equals(lastStatus)) return;
        lastStatus = k;
        if (!k.isEmpty()) event("status", k);
    }

    private static String trackingHelp(TrackingFailureReason r) {
        switch (r) {
            case INSUFFICIENT_LIGHT: return "pouca-luz";
            case EXCESSIVE_MOTION: return "devagar";
            case INSUFFICIENT_FEATURES: return "sem-detalhes";
            case CAMERA_UNAVAILABLE: return "camera-ocupada";
            default: return "";
        }
    }

    private HitResult pick(List<HitResult> hits) {
        for (HitResult h : hits) {
            Trackable tr = h.getTrackable();
            if (tr instanceof Plane) {
                Plane p = (Plane) tr;
                if (p.isPoseInPolygon(h.getHitPose()) && p.getType() == Plane.Type.HORIZONTAL_UPWARD_FACING) return h;
                continue;
            }
            if (tr instanceof Point && ((Point) tr).getOrientationMode() == Point.OrientationMode.ESTIMATED_SURFACE_NORMAL) return h;
            if (tr instanceof DepthPoint) return h;
        }
        return null;
    }

    private void drawGenesis(Pose p, int w, int h) {
        p.toMatrix(tmp, 0);
        Matrix.setRotateM(tmp2, 0, yawDeg, 0f, 1f, 0f);
        Matrix.multiplyMM(world, 0, tmp, 0, tmp2, 0);
        occlusionPass(w, h);
        com.genesis.motor.GenesisAr.draw(w, h, view, proj, world, userScale);
    }

    private void drawRuler() {
        if (!com.genesis.motor.GenesisAr.getRulerOk() || com.genesis.motor.GenesisAr.getRealHeightM() <= 0f) return;
        float[] r = com.genesis.motor.GenesisAr.getRuler();
        GLES20.glDisable(GLES20.GL_DEPTH_TEST);
        GLES20.glEnable(GLES20.GL_BLEND);
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA);
        GLES20.glLineWidth(6f);
        colorDraw(fb(r), GLES20.GL_LINES, 0, 2, vp, 1f, 0.85f, 0.2f, 1f, 1f, false);
        GLES20.glLineWidth(1f);
        colorDraw(fb(r), GLES20.GL_POINTS, 0, 2, vp, 1f, 1f, 1f, 1f, 16f, true);
        GLES20.glDisable(GLES20.GL_BLEND);
        GLES20.glEnable(GLES20.GL_DEPTH_TEST);
    }

    private void occlusionPass(int w, int h) {
        if (occProg == 0 || !depthOk || depthW <= 0 || !com.genesis.motor.GenesisAr.getOcclusion()) return;
        GLES20.glUseProgram(occProg);
        GLES20.glColorMask(false, false, false, false);
        GLES20.glEnable(GLES20.GL_DEPTH_TEST);
        GLES20.glDepthFunc(GLES20.GL_ALWAYS);
        GLES20.glDepthMask(true);
        GLES20.glActiveTexture(GLES20.GL_TEXTURE1);
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, depthTex);
        GLES20.glUniform1i(GLES20.glGetUniformLocation(occProg, "u_D"), 1);
        GLES20.glUniform2f(GLES20.glGetUniformLocation(occProg, "u_Vp"), w, h);
        GLES20.glUniform3f(GLES20.glGetUniformLocation(occProg, "u_T0"), uvT[0], uvT[1], uvT[2]);
        GLES20.glUniform3f(GLES20.glGetUniformLocation(occProg, "u_T1"), uvT[3], uvT[4], uvT[5]);
        GLES20.glUniform1f(GLES20.glGetUniformLocation(occProg, "u_P10"), proj[10]);
        GLES20.glUniform1f(GLES20.glGetUniformLocation(occProg, "u_P14"), proj[14]);
        int ap = GLES20.glGetAttribLocation(occProg, "a_P");
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0);
        quad.position(0);
        GLES20.glVertexAttribPointer(ap, 2, GLES20.GL_FLOAT, false, 0, quad);
        GLES20.glEnableVertexAttribArray(ap);
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);
        GLES20.glDisableVertexAttribArray(ap);
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0);
        GLES20.glColorMask(true, true, true, true);
        GLES20.glDepthFunc(GLES20.GL_LESS);
    }

    private void updateDepth(Frame frame) {
        try (Image d = frame.acquireDepthImage16Bits()) {
            int w = d.getWidth(), h = d.getHeight();
            Image.Plane p = d.getPlanes()[0];
            ByteBuffer b = p.getBuffer();
            int rs = p.getRowStride();
            if (depthBuf == null || depthBuf.capacity() < w * h * 2) depthBuf = ByteBuffer.allocateDirect(w * h * 2);
            depthBuf.clear();
            byte[] row = new byte[w * 2];
            for (int y = 0; y < h; y++) { b.position(y * rs); b.get(row, 0, w * 2); depthBuf.put(row); }
            depthBuf.position(0);
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, depthTex);
            GLES20.glPixelStorei(GLES20.GL_UNPACK_ALIGNMENT, 2);
            GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_LUMINANCE_ALPHA, w, h, 0, GLES20.GL_LUMINANCE_ALPHA, GLES20.GL_UNSIGNED_BYTE, depthBuf);
            GLES20.glPixelStorei(GLES20.GL_UNPACK_ALIGNMENT, 4);
            depthW = w;
        } catch (NotYetAvailableException e) {
            /* ainda calculando: usa a anterior */
        } catch (Throwable ignored) { }
        uvIn.position(0);
        uvOut.position(0);
        frame.transformCoordinates2d(Coordinates2d.VIEW_NORMALIZED, uvIn, Coordinates2d.TEXTURE_NORMALIZED, uvOut);
        float x0 = uvOut.get(0), y0 = uvOut.get(1), x1 = uvOut.get(2), y1 = uvOut.get(3), x2 = uvOut.get(4), y2 = uvOut.get(5);
        uvT[0] = x1 - x0; uvT[1] = x2 - x0; uvT[2] = x0;
        uvT[3] = y1 - y0; uvT[4] = y2 - y0; uvT[5] = y0;
    }

    private void drawBackground(Frame frame) {
        if (frame.hasDisplayGeometryChanged()) {
            quad.position(0);
            quadUv.position(0);
            frame.transformCoordinates2d(Coordinates2d.OPENGL_NORMALIZED_DEVICE_COORDINATES, quad, Coordinates2d.TEXTURE_NORMALIZED, quadUv);
        }
        if (frame.getTimestamp() == 0) return;
        GLES20.glDisable(GLES20.GL_DEPTH_TEST);
        GLES20.glDepthMask(false);
        GLES20.glUseProgram(bgProg);
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0);
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, bgTex);
        GLES20.glUniform1i(GLES20.glGetUniformLocation(bgProg, "u_S"), 0);
        int ap = GLES20.glGetAttribLocation(bgProg, "a_P"), at = GLES20.glGetAttribLocation(bgProg, "a_T");
        quad.position(0);
        quadUv.position(0);
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0);
        GLES20.glVertexAttribPointer(ap, 2, GLES20.GL_FLOAT, false, 0, quad);
        GLES20.glVertexAttribPointer(at, 2, GLES20.GL_FLOAT, false, 0, quadUv);
        GLES20.glEnableVertexAttribArray(ap);
        GLES20.glEnableVertexAttribArray(at);
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);
        GLES20.glDisableVertexAttribArray(ap);
        GLES20.glDisableVertexAttribArray(at);
        GLES20.glDepthMask(true);
        GLES20.glEnable(GLES20.GL_DEPTH_TEST);
    }

    /** Superfícies que o ARCore achou, bem discretas, só enquanto o modelo procura a mesa. */
    private void drawPlanes(Collection<Plane> planes) {
        GLES20.glEnable(GLES20.GL_BLEND);
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA);
        GLES20.glDepthMask(false);
        for (Plane p : planes) {
            if (p.getTrackingState() != TrackingState.TRACKING || p.getSubsumedBy() != null) continue;
            FloatBuffer poly = p.getPolygon();
            if (poly == null) continue;
            poly.rewind();
            int n = poly.limit() / 2;
            if (n < 3) continue;
            float[] v = new float[n * 3];
            for (int i = 0; i < n; i++) { v[i * 3] = poly.get(i * 2); v[i * 3 + 1] = 0f; v[i * 3 + 2] = poly.get(i * 2 + 1); }
            p.getCenterPose().toMatrix(tmp, 0);
            Matrix.multiplyMM(mvp, 0, vp, 0, tmp, 0);
            colorDraw(fb(v), GLES20.GL_POINTS, 0, n, mvp, 0.55f, 1f, 1f, 0.6f, 6f, true);
        }
        GLES20.glDepthMask(true);
        GLES20.glDisable(GLES20.GL_BLEND);
    }

    private void colorDraw(FloatBuffer b, int mode, int first, int count, float[] m, float r, float g, float bl, float a, float ps, boolean round) {
        GLES20.glUseProgram(colProg);
        GLES20.glUniformMatrix4fv(GLES20.glGetUniformLocation(colProg, "u_MVP"), 1, false, m, 0);
        GLES20.glUniform4f(GLES20.glGetUniformLocation(colProg, "u_C"), r, g, bl, a);
        GLES20.glUniform1f(GLES20.glGetUniformLocation(colProg, "u_S"), ps);
        GLES20.glUniform1f(GLES20.glGetUniformLocation(colProg, "u_R"), round ? 1f : 0f);
        int ap = GLES20.glGetAttribLocation(colProg, "a_P");
        b.position(0);
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0);
        GLES20.glVertexAttribPointer(ap, 3, GLES20.GL_FLOAT, false, 0, b);
        GLES20.glEnableVertexAttribArray(ap);
        GLES20.glDrawArrays(mode, first, count);
        GLES20.glDisableVertexAttribArray(ap);
    }

    /* ───────────────────────── gravação ───────────────────────── */

    private void recordFrame(Frame frame, Pose gp) {
        int req = com.genesis.motor.GenesisAr.getRecordReq();
        if (req == 1 && rec == null) {
            com.genesis.motor.GenesisAr.setRecordReq(0);
            try {
                rec = new com.genesis.motor.ArRecorder(act, vw, vh, m -> { com.genesis.motor.Engine.INSTANCE.log(m); return kotlin.Unit.INSTANCE; });
                recUntil = System.currentTimeMillis() + com.genesis.motor.GenesisAr.getRecordSecs() * 1000L;
                com.genesis.motor.GenesisAr.setRecording(true);
                com.genesis.motor.Engine.INSTANCE.log("gravando a realidade aumentada (" + rec.getW() + "x" + rec.getH() + ")");
            } catch (Throwable t) {
                rec = null;
                com.genesis.motor.Engine.INSTANCE.log("ERRO: não consegui gravar a RA: " + t.getMessage());
                videoEvent(false, "", t.getMessage());
            }
        }
        if (rec == null) return;
        boolean stop = req == -1 || System.currentTimeMillis() > recUntil || !running;
        if (!stop && rec.makeCurrent()) {
            GLES20.glViewport(0, 0, rec.getW(), rec.getH());
            GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT | GLES20.GL_DEPTH_BUFFER_BIT);
            drawBackground(frame);
            if (gp != null) drawGenesis(gp, rec.getW(), rec.getH());
            rec.swap(frame.getTimestamp());
            GLES20.glViewport(0, 0, vw, vh);
        }
        if (stop) {
            com.genesis.motor.GenesisAr.setRecordReq(0);
            final com.genesis.motor.ArRecorder r = rec;
            rec = null;
            com.genesis.motor.GenesisAr.setRecording(false);
            final java.io.File f = r.finish();
            if (f == null) { videoEvent(false, "", "o vídeo ficou vazio"); return; }
            bg.execute(() -> {
                try {
                    String name = r.save(f);
                    com.genesis.motor.Engine.INSTANCE.log("vídeo da RA salvo em Filmes/Genesis: " + name + " (" + r.getFrames() + " quadros)");
                    videoEvent(true, name, "");
                } catch (Throwable t) {
                    com.genesis.motor.Engine.INSTANCE.log("ERRO ao salvar o vídeo da RA: " + t.getMessage());
                    videoEvent(false, "", t.getMessage());
                }
            });
        }
    }

    private void videoEvent(boolean ok, String name, String err) {
        try {
            JSONObject o = new JSONObject().put("t", "arvideo").put("ok", ok).put("name", name).put("err", err == null ? "" : err);
            MainActivity.runJs("window.__g29ev&&__g29ev(" + o + ")");
        } catch (Throwable ignored) { }
    }

    /* ───────────────────────── gestos: imagem da câmera para a página ───────────────────────── */

    /** ~8 imagens por segundo, pequenas (JPEG), só quando a página já processou a anterior. */
    private void feedGestures(Frame frame) {
        if (!feed || feedBusy) return;
        long now = System.currentTimeMillis();
        if (now - feedLast < 120) return;
        feedLast = now;
        final byte[] nv21;
        final int w, h;
        try (Image img = frame.acquireCameraImage()) {
            if (img.getFormat() != ImageFormat.YUV_420_888) return;
            w = img.getWidth();
            h = img.getHeight();
            nv21 = toNv21(img);
        } catch (NotYetAvailableException e) {
            return;
        } catch (Throwable t) {
            return;
        }
        feedBusy = true;
        final int rot = camRot;
        bg.execute(() -> {
            try {
                YuvImage y = new YuvImage(nv21, ImageFormat.NV21, w, h, null);
                ByteArrayOutputStream bo = new ByteArrayOutputStream(48 * 1024);
                y.compressToJpeg(new Rect(0, 0, w, h), 60, bo);
                String b64 = Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
                MainActivity.runJs("window.__ar31cam?__ar31cam('" + b64 + "'," + rot + "):GenesisNative.arFrameDone()");
            } catch (Throwable t) {
                feedBusy = false;
            }
        });
    }

    /** A página terminou de usar a imagem anterior. */
    void frameDone() { feedBusy = false; }

    private static byte[] toNv21(Image img) {
        int w = img.getWidth(), h = img.getHeight();
        byte[] out = new byte[w * h * 3 / 2];
        Image.Plane[] p = img.getPlanes();
        ByteBuffer yb = p[0].getBuffer();
        int ys = p[0].getRowStride();
        for (int r = 0; r < h; r++) { yb.position(r * ys); yb.get(out, r * w, w); }
        ByteBuffer ub = p[1].getBuffer(), vb = p[2].getBuffer();
        int us = p[1].getRowStride(), ups = p[1].getPixelStride(), vs = p[2].getRowStride(), vps = p[2].getPixelStride();
        int o = w * h;
        for (int r = 0; r < h / 2; r++) {
            for (int c = 0; c < w / 2; c++) {
                out[o++] = vb.get(r * vs + c * vps);
                out[o++] = ub.get(r * us + c * ups);
            }
        }
        return out;
    }

    /* ───────────────────────── utilidades ───────────────────────── */

    private static FloatBuffer fb(float[] a) {
        FloatBuffer f = ByteBuffer.allocateDirect(a.length * 4).order(ByteOrder.nativeOrder()).asFloatBuffer();
        f.put(a);
        f.position(0);
        return f;
    }

    private static FloatBuffer makeRing(int n) {
        float[] v = new float[n * 3];
        for (int i = 0; i < n; i++) {
            double a = 2 * Math.PI * i / n;
            v[i * 3] = (float) Math.cos(a);
            v[i * 3 + 1] = 0.002f;
            v[i * 3 + 2] = (float) Math.sin(a);
        }
        return fb(v);
    }

    private static int shader(int type, String src) {
        int s = GLES20.glCreateShader(type);
        GLES20.glShaderSource(s, src);
        GLES20.glCompileShader(s);
        return s;
    }

    private static int program(String vs, String fs) {
        int p = GLES20.glCreateProgram();
        GLES20.glAttachShader(p, shader(GLES20.GL_VERTEX_SHADER, vs));
        GLES20.glAttachShader(p, shader(GLES20.GL_FRAGMENT_SHADER, fs));
        GLES20.glLinkProgram(p);
        return p;
    }
}
