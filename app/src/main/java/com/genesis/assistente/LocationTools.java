package com.genesis.assistente;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Address;
import android.location.Geocoder;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * v17: localização pelo Android (e não pelo navegador interno, que falhava em vários celulares).
 * Devolve {"ok":true,"lat":..,"lon":..,"acc":metros,"age":segundos,"addr":{...}} ou {"ok":false,"err":motivo}.
 * Motivos: perm (sem permissão), off (localização desligada), timeout, erro.
 */
final class LocationTools {
    static final int REQ_LOC = 9;
    private static volatile String pendingId = null;
    private static final Handler H = new Handler(Looper.getMainLooper());
    private static final ExecutorService EX = Executors.newSingleThreadExecutor();

    interface Out { void send(String id, String json); }

    private LocationTools() { }

    private static boolean granted(Context c, String p) {
        return c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED;
    }

    static boolean hasPerm(Context c) {
        return granted(c, Manifest.permission.ACCESS_FINE_LOCATION) || granted(c, Manifest.permission.ACCESS_COARSE_LOCATION);
    }

    static String err(String why) {
        try { return new JSONObject().put("ok", false).put("err", why).toString(); } catch (Exception e) { return "{\"ok\":false}"; }
    }

    static void get(Activity a, String id, Out out) {
        if (!hasPerm(a)) {
            pendingId = id;
            a.requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_LOC);
            return;
        }
        locate(a, id, out);
    }

    /** Resposta do pedido de permissão. */
    static void onPerm(Activity a, int[] results, Out out) {
        String id = pendingId;
        pendingId = null;
        if (id == null) return;
        boolean ok = false;
        for (int r : results) if (r == PackageManager.PERMISSION_GRANTED) ok = true;
        if (ok || hasPerm(a)) locate(a, id, out);
        else out.send(id, err("perm"));
    }

    private static void locate(final Activity a, final String id, final Out out) {
        final LocationManager lm = (LocationManager) a.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) { out.send(id, err("erro")); return; }
        boolean on = true;
        if (Build.VERSION.SDK_INT >= 28) { try { on = lm.isLocationEnabled(); } catch (Throwable ignored) { } }
        if (!on) { out.send(id, err("off")); return; }

        /* 1) a última posição conhecida, se for recente */
        Location best = null;
        try {
            for (String p : lm.getProviders(true)) {
                try {
                    Location l = lm.getLastKnownLocation(p);
                    if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
                } catch (SecurityException ignored) { }
            }
        } catch (Throwable ignored) { }
        long age = best == null ? Long.MAX_VALUE : System.currentTimeMillis() - best.getTime();
        if (best != null && age < 3 * 60_000L && best.getAccuracy() < 300) { finish(a, id, best, out); return; }

        /* 2) pede uma posição nova a todos os provedores ligados; o primeiro que responder vale */
        final Location fallback = best;
        final AtomicBoolean done = new AtomicBoolean(false);
        final List<String> provs = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 31) addIf(lm, provs, LocationManager.FUSED_PROVIDER);
        addIf(lm, provs, LocationManager.NETWORK_PROVIDER);
        addIf(lm, provs, LocationManager.GPS_PROVIDER);
        final List<CancellationSignal> sigs = new ArrayList<>();
        final List<LocationListener> lis = new ArrayList<>();
        Runnable stopAll = () -> {
            for (CancellationSignal s : sigs) { try { s.cancel(); } catch (Throwable ignored) { } }
            for (LocationListener l : lis) { try { lm.removeUpdates(l); } catch (Throwable ignored) { } }
        };
        for (String p : provs) {
            try {
                if (Build.VERSION.SDK_INT >= 30) {
                    CancellationSignal cs = new CancellationSignal();
                    sigs.add(cs);
                    lm.getCurrentLocation(p, cs, a.getMainExecutor(), loc -> {
                        if (loc != null && done.compareAndSet(false, true)) { stopAll.run(); finish(a, id, loc, out); }
                    });
                } else {
                    LocationListener l = new LocationListener() {
                        @Override public void onLocationChanged(Location loc) {
                            if (loc != null && done.compareAndSet(false, true)) { stopAll.run(); finish(a, id, loc, out); }
                        }
                        @Override public void onStatusChanged(String s, int st, Bundle b) { }
                        @Override public void onProviderEnabled(String s) { }
                        @Override public void onProviderDisabled(String s) { }
                    };
                    lis.add(l);
                    lm.requestSingleUpdate(p, l, Looper.getMainLooper());
                }
            } catch (SecurityException ignored) {
                /* só com localização aproximada, o GPS não é permitido */
            } catch (Throwable ignored) { }
        }
        H.postDelayed(() -> {
            if (done.compareAndSet(false, true)) {
                stopAll.run();
                if (fallback != null) finish(a, id, fallback, out);
                else out.send(id, err("timeout"));
            }
        }, 20000);
    }

    private static void addIf(LocationManager lm, List<String> l, String p) {
        try { if (lm.isProviderEnabled(p)) l.add(p); } catch (Throwable ignored) { }
    }

    /** Monta a resposta e, em segundo plano, tenta o endereço (rua, bairro, cidade) pelo Geocoder do Android. */
    private static void finish(final Activity a, final String id, final Location l, final Out out) {
        EX.execute(() -> {
            try {
                JSONObject o = new JSONObject();
                o.put("ok", true);
                o.put("lat", l.getLatitude());
                o.put("lon", l.getLongitude());
                o.put("acc", Math.round(l.getAccuracy()));
                o.put("age", Math.max(0, (System.currentTimeMillis() - l.getTime()) / 1000));
                o.put("prov", String.valueOf(l.getProvider()));
                try {
                    if (Geocoder.isPresent()) {
                        @SuppressWarnings("deprecation")
                        List<Address> r = new Geocoder(a, new Locale("pt", "BR")).getFromLocation(l.getLatitude(), l.getLongitude(), 1);
                        if (r != null && !r.isEmpty()) {
                            Address ad = r.get(0);
                            JSONObject x = new JSONObject();
                            x.put("linha", ad.getMaxAddressLineIndex() >= 0 ? ad.getAddressLine(0) : "");
                            x.put("rua", nz(ad.getThoroughfare()));
                            x.put("numero", nz(ad.getSubThoroughfare()));
                            x.put("bairro", nz(ad.getSubLocality()));
                            x.put("cidade", nz(ad.getLocality() != null ? ad.getLocality() : ad.getSubAdminArea()));
                            x.put("estado", nz(ad.getAdminArea()));
                            x.put("pais", nz(ad.getCountryName()));
                            x.put("cep", nz(ad.getPostalCode()));
                            o.put("addr", x);
                        }
                    }
                } catch (Throwable ignored) { }
                out.send(id, o.toString());
            } catch (Throwable t) {
                out.send(id, err("erro"));
            }
        });
    }

    private static String nz(String s) { return s == null ? "" : s; }
}
