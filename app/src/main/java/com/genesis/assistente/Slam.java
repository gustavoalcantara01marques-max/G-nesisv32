package com.genesis.assistente;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.util.Base64;

import com.google.ar.core.AugmentedImage;
import com.google.ar.core.AugmentedImageDatabase;
import com.google.ar.core.Camera;
import com.google.ar.core.Config;
import com.google.ar.core.Frame;
import com.google.ar.core.Plane;
import com.google.ar.core.PointCloud;
import com.google.ar.core.Pose;
import com.google.ar.core.Session;
import com.google.ar.core.TrackingState;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

/**
 * v25: Gênesis SLAM — mapa 3D do ambiente com o ARCore (que já é um SLAM: rastreia a posição do celular no espaço).
 * • Junta os pontos que o ARCore enxerga numa grade de cubinhos de 5 cm (até 200 mil), mais o caminho do celular
 *   e as superfícies (chão, mesas, paredes).
 * • Marcador impresso: o ARCore só guarda a posição entre sessões pela nuvem do Google. Para continuar sem nuvem,
 *   o mapa é salvo em relação a um marcador que você imprime e cola na parede; quando o Gênesis vê o marcador de
 *   novo, o mapa salvo volta para o lugar certo.
 */
final class Slam {
    private Slam() { }
    static final float VOX = 0.05f;
    static final int MAXV = 200000;
    static final float MARKER_M = 0.15f; /* lado do marcador impresso: 15 cm */
    private static final Map<Long, float[]> vox = new HashMap<>(); /* soma x,y,z e contagem */
    private static final List<float[]> path = new ArrayList<>();
    static volatile float[] marker = null; /* pose do marcador no mundo do ARCore: tx,ty,tz,qx,qy,qz,qw */
    static volatile float[] cam = null;
    private static long lastPath = 0;
    private static volatile JSONArray planes = new JSONArray();
    private static int frameN = 0;

    static synchronized void reset() { vox.clear(); path.clear(); marker = null; planes = new JSONArray(); }

    /** padrão do marcador: blocos aleatórios com semente fixa (muitos cantos: o ARCore reconhece bem) */
    static Bitmap markerBitmap() {
        int S = 512, B = 16, n = S / B;
        Bitmap bm = Bitmap.createBitmap(S, S, Bitmap.Config.ARGB_8888);
        Random r = new Random(2025);
        for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) {
            boolean edge = x == 0 || y == 0 || x == n - 1 || y == n - 1;
            int c = edge ? Color.BLACK : (r.nextInt(100) < 48 ? Color.BLACK : Color.WHITE);
            for (int yy = 0; yy < B; yy++) for (int xx = 0; xx < B; xx++) bm.setPixel(x * B + xx, y * B + yy, c);
        }
        return bm;
    }
    static String markerPng() {
        try { ByteArrayOutputStream o = new ByteArrayOutputStream(); markerBitmap().compress(Bitmap.CompressFormat.PNG, 100, o); return Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP); } catch (Throwable t) { return ""; }
    }
    static void configure(Session s, Config c) {
        try { c.setPlaneFindingMode(Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL); } catch (Throwable ignored) { }
        try { AugmentedImageDatabase db = new AugmentedImageDatabase(s); db.addImage("auren", markerBitmap(), MARKER_M); c.setAugmentedImageDatabase(db); } catch (Throwable ignored) { }
    }
    static void frame(Session s, Frame f, Camera c) {
        if (c.getTrackingState() != TrackingState.TRACKING) return;
        Pose cp = c.getPose();
        cam = new float[]{cp.tx(), cp.ty(), cp.tz(), cp.qx(), cp.qy(), cp.qz(), cp.qw()};
        long now = System.currentTimeMillis();
        synchronized (Slam.class) { if (now - lastPath > 250) { lastPath = now; path.add(new float[]{cp.tx(), cp.ty(), cp.tz()}); if (path.size() > 4000) path.remove(0); } }
        frameN++;
        if (frameN % 3 == 0) {
            try (PointCloud pc = f.acquirePointCloud()) {
                FloatBuffer b = pc.getPoints();
                synchronized (Slam.class) {
                    while (b.remaining() >= 4) {
                        float x = b.get(), y = b.get(), z = b.get(), conf = b.get();
                        if (conf < 0.3f) continue;
                        long k = key(x, y, z);
                        float[] v = vox.get(k);
                        if (v == null) { if (vox.size() >= MAXV) continue; v = new float[4]; vox.put(k, v); }
                        v[0] += x; v[1] += y; v[2] += z; v[3] += 1;
                    }
                }
            } catch (Throwable ignored) { }
        }
        if (frameN % 15 == 0) {
            JSONArray P = new JSONArray();
            try {
                for (Plane pl : s.getAllTrackables(Plane.class)) {
                    if (pl.getTrackingState() != TrackingState.TRACKING || pl.getSubsumedBy() != null) continue;
                    Pose pp = pl.getCenterPose();
                    JSONObject o = new JSONObject();
                    o.put("t", pl.getType() == Plane.Type.VERTICAL ? "parede" : pl.getType() == Plane.Type.HORIZONTAL_UPWARD_FACING ? (pp.ty() < cp.ty() - 0.9f ? "chao" : "mesa") : "teto");
                    o.put("c", new JSONArray().put(r3(pp.tx())).put(r3(pp.ty())).put(r3(pp.tz())));
                    o.put("ex", r3(pl.getExtentX())); o.put("ez", r3(pl.getExtentZ()));
                    o.put("q", new JSONArray().put(r3(pp.qx())).put(r3(pp.qy())).put(r3(pp.qz())).put(r3(pp.qw())));
                    /* v26: contorno real da superfície (no mundo), para o mapa holográfico desenhar chão, paredes e mesas */
                    try {
                        FloatBuffer pg = pl.getPolygon();
                        if (pg != null) {
                            int np = pg.remaining() / 2, step = Math.max(1, np / 32);
                            JSONArray poly = new JSONArray();
                            for (int i = 0; i < np; i += step) {
                                float[] w = pp.transformPoint(new float[]{pg.get(i * 2), 0f, pg.get(i * 2 + 1)});
                                poly.put(new JSONArray().put(r3(w[0])).put(r3(w[1])).put(r3(w[2])));
                            }
                            o.put("poly", poly);
                        }
                    } catch (Throwable ignored) { }
                    P.put(o);
                }
            } catch (Throwable ignored) { }
            planes = P;
        }
        try {
            for (AugmentedImage im : f.getUpdatedTrackables(AugmentedImage.class)) {
                if (im.getTrackingState() == TrackingState.TRACKING && im.getTrackingMethod() == AugmentedImage.TrackingMethod.FULL_TRACKING) {
                    Pose mp = im.getCenterPose();
                    marker = new float[]{mp.tx(), mp.ty(), mp.tz(), mp.qx(), mp.qy(), mp.qz(), mp.qw()};
                }
            }
        } catch (Throwable ignored) { }
    }
    private static double r3(float v) { return Math.round(v * 1000) / 1000.0; }
    private static long key(float x, float y, float z) {
        long ix = (long) Math.floor(x / VOX) + 100000, iy = (long) Math.floor(y / VOX) + 100000, iz = (long) Math.floor(z / VOX) + 100000;
        return (ix << 42) | (iy << 21) | iz;
    }
    /** mapa em binário: x,y,z (metros) e quantas vezes foi visto; no sistema do marcador se ele foi visto (inMarker) */
    static synchronized byte[] mapBytes(boolean inMarker) {
        float[] m = inMarker ? marker : null;
        Pose inv = m == null ? null : new Pose(new float[]{m[0], m[1], m[2]}, new float[]{m[3], m[4], m[5], m[6]}).inverse();
        ByteBuffer b = ByteBuffer.allocate(vox.size() * 16).order(ByteOrder.LITTLE_ENDIAN);
        for (float[] v : vox.values()) {
            float x = v[0] / v[3], y = v[1] / v[3], z = v[2] / v[3];
            if (inv != null) { float[] q = inv.transformPoint(new float[]{x, y, z}); x = q[0]; y = q[1]; z = q[2]; }
            b.putFloat(x).putFloat(y).putFloat(z).putFloat(v[3]);
        }
        return b.array();
    }
    static synchronized String info() {
        JSONObject o = new JSONObject();
        try {
            o.put("voxels", vox.size());
            o.put("marker", marker != null);
            if (marker != null) { JSONArray a = new JSONArray(); for (float x : marker) a.put(r3(x)); o.put("mpose", a); }
            if (cam != null) { JSONArray a = new JSONArray(); for (float x : cam) a.put(r3(x)); o.put("cam", a); }
            JSONArray p = new JSONArray(); int step = Math.max(1, path.size() / 400);
            for (int i = 0; i < path.size(); i += step) { float[] q = path.get(i); p.put(new JSONArray().put(r3(q[0])).put(r3(q[1])).put(r3(q[2]))); }
            o.put("path", p);
            o.put("planes", planes);
            float dist = 0; for (int i = 1; i < path.size(); i++) { float[] a = path.get(i - 1), c = path.get(i); dist += (float) Math.sqrt((a[0] - c[0]) * (a[0] - c[0]) + (a[2] - c[2]) * (a[2] - c[2])); }
            o.put("dist", r3(dist));
        } catch (Throwable ignored) { }
        return o.toString();
    }
}
