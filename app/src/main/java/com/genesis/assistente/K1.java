package com.genesis.assistente;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.Iterator;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * v21: impressora Creality K1 / K1 Max na rede local (firmware original, sem root).
 * - Andamento: WebSocket do próprio painel da impressora em ws://IP:9999 (mensagens JSON parciais;
 *   a impressora manda {"ModeCode":"heart_beat"} e espera "ok"; {"method":"get","params":{"ReqPrinterPara":1}} pede tudo).
 * - Câmera: MJPEG em http://IP:8080/?action=stream.
 * - Avisa quando a impressão termina ou dá erro, mesmo com o Gênesis em segundo plano.
 * Protocolo conferido no projeto aberto ha_creality_ws (integração da Creality K-series para o Home Assistant).
 */
final class K1 {
    private K1() { }

    static final int WS_PORT = 9999, CAM_PORT = 8080;
    private static final String CH = "k1";
    private static volatile Thread wsThread, camThread;
    private static volatile Socket sock;
    private static volatile String host;
    private static volatile boolean wantWs, wantCam;
    private static final JSONObject state = new JSONObject();
    private static volatile long lastRx = 0, lastEmit = 0;
    private static volatile int lastSt = -1;
    private static volatile double lastProg = -1;
    private static volatile boolean announcedDone = false;
    private static Context app;

    static String hostNow() { return host == null ? "" : host; }
    static boolean live() { return sock != null && System.currentTimeMillis() - lastRx < 20000; }

    /* ---------- procurar a impressora na rede (porta 9999 aberta) ---------- */
    static void find(final Context c) {
        app = c.getApplicationContext();
        new Thread(() -> {
            JSONArray out = new JSONArray();
            try {
                List<String> bases = new ArrayList<>();
                for (Enumeration<NetworkInterface> e = NetworkInterface.getNetworkInterfaces(); e.hasMoreElements(); ) {
                    NetworkInterface ni = e.nextElement();
                    if (!ni.isUp() || ni.isLoopback()) continue;
                    for (Enumeration<InetAddress> a = ni.getInetAddresses(); a.hasMoreElements(); ) {
                        InetAddress ia = a.nextElement();
                        if (!(ia instanceof Inet4Address) || !ia.isSiteLocalAddress()) continue;
                        String ip = ia.getHostAddress();
                        String b = ip.substring(0, ip.lastIndexOf('.') + 1);
                        if (!bases.contains(b)) bases.add(b);
                    }
                }
                final List<String> found = Collections.synchronizedList(new ArrayList<>());
                ExecutorService ex = Executors.newFixedThreadPool(48);
                for (String b : bases) for (int i = 1; i < 255; i++) {
                    final String ip = b + i;
                    ex.execute(() -> {
                        try (Socket s = new Socket()) { s.connect(new InetSocketAddress(ip, WS_PORT), 450); found.add(ip); } catch (Throwable ignored) { }
                    });
                }
                ex.shutdown();
                ex.awaitTermination(12, TimeUnit.SECONDS);
                for (String ip : found) out.put(ip);
            } catch (Throwable ignored) { }
            MainActivity.jsStatic("window.__k1Found&&__k1Found(" + JSONObject.quote(out.toString()) + ")");
        }, "k1-find").start();
    }

    /* ---------- andamento (WebSocket) ---------- */
    static synchronized void connect(Context c, String h) {
        app = c.getApplicationContext();
        if (h == null || h.trim().isEmpty()) return;
        h = h.trim();
        if (h.equals(host) && wsThread != null && wsThread.isAlive()) { emit(true); return; }
        disconnect();
        host = h; wantWs = true; announcedDone = false; lastSt = -1; lastProg = -1;
        synchronized (state) { Iterator<String> it = state.keys(); List<String> k = new ArrayList<>(); while (it.hasNext()) k.add(it.next()); for (String s : k) state.remove(s); }
        final String hh = h;
        wsThread = new Thread(() -> loop(hh), "k1-ws");
        wsThread.start();
    }

    static synchronized void disconnect() {
        wantWs = false;
        try { if (sock != null) sock.close(); } catch (Throwable ignored) { }
        sock = null;
        if (wsThread != null) wsThread.interrupt();
        wsThread = null;
    }

    private static void loop(String h) {
        int backoff = 1500;
        while (wantWs && h.equals(host)) {
            try {
                run(h);
                backoff = 1500;
            } catch (Throwable t) {
                MainActivity.jsStatic("window.__k1Link&&__k1Link(false," + JSONObject.quote(String.valueOf(t.getMessage())) + ")");
            }
            sock = null;
            if (!wantWs) break;
            try { Thread.sleep(backoff); } catch (InterruptedException e) { break; }
            backoff = Math.min(30000, backoff * 2);
        }
    }

    private static void run(String h) throws Exception {
        Socket s = new Socket();
        s.connect(new InetSocketAddress(h, WS_PORT), 4000);
        s.setSoTimeout(30000);
        sock = s;
        InputStream in = new BufferedInputStream(s.getInputStream());
        OutputStream out = s.getOutputStream();
        byte[] key = new byte[16];
        new SecureRandom().nextBytes(key);
        String req = "GET / HTTP/1.1\r\nHost: " + h + ":" + WS_PORT + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                + "Sec-WebSocket-Key: " + Base64.encodeToString(key, Base64.NO_WRAP) + "\r\nSec-WebSocket-Version: 13\r\n"
                + "Sec-WebSocket-Protocol: wsslicer\r\nOrigin: http://" + h + "\r\n\r\n";
        out.write(req.getBytes(StandardCharsets.US_ASCII));
        out.flush();
        String status = readLine(in);
        if (status == null || !status.contains("101")) throw new Exception("a impressora não aceitou a conexão (" + status + ")");
        while (true) { String l = readLine(in); if (l == null || l.isEmpty()) break; }
        lastRx = System.currentTimeMillis();
        MainActivity.jsStatic("window.__k1Link&&__k1Link(true,'')");
        send(out, "{\"method\":\"get\",\"params\":{\"ReqPrinterPara\":1}}");
        long lastAsk = System.currentTimeMillis();
        while (wantWs && h.equals(host)) {
            String msg;
            try { msg = readFrame(in, out); }
            catch (java.net.SocketTimeoutException te) {
                send(out, "{\"method\":\"get\",\"params\":{\"ReqPrinterPara\":1}}");
                if (System.currentTimeMillis() - lastRx > 75000) throw new Exception("sem resposta da impressora");
                continue;
            }
            if (msg == null) throw new Exception("a impressora fechou a conexão");
            lastRx = System.currentTimeMillis();
            if (msg.equals("ok")) continue;
            if (msg.contains("\"heart_beat\"")) { send(out, "ok"); continue; }
            try {
                JSONObject j = new JSONObject(msg);
                synchronized (state) { for (Iterator<String> it = j.keys(); it.hasNext(); ) { String k = it.next(); state.put(k, j.get(k)); } }
                check();
                emit(false);
            } catch (Throwable ignored) { }
            if (System.currentTimeMillis() - lastAsk > 20000) { lastAsk = System.currentTimeMillis(); send(out, "{\"method\":\"get\",\"params\":{\"ReqPrinterPara\":1}}"); }
        }
    }

    /** comando para a impressora: {"pause":1}, {"pause":0}, {"stop":1}, {"lightSw":1}... */
    static boolean set(String paramsJson) {
        Socket s = sock;
        if (s == null) return false;
        try {
            JSONObject p = new JSONObject(paramsJson);
            JSONObject o = new JSONObject().put("method", "set").put("params", p);
            synchronized (K1.class) { send(s.getOutputStream(), o.toString()); }
            return true;
        } catch (Throwable t) { return false; }
    }

    static String stateJson() { synchronized (state) { return state.toString(); } }

    private static void emit(boolean force) {
        long now = System.currentTimeMillis();
        if (!force && now - lastEmit < 900) return;
        lastEmit = now;
        MainActivity.jsStatic("window.__k1State&&__k1State(" + JSONObject.quote(stateJson()) + ")");
    }

    /* fim da impressão / erro: avisa mesmo com o app em segundo plano */
    private static void check() {
        int st; double prog; String file; int err = 0;
        synchronized (state) {
            st = state.optInt("state", -1);
            prog = state.has("printProgress") ? state.optDouble("printProgress", -1) : state.optDouble("dProgress", -1);
            file = state.optString("printFileName", "");
            Object e = state.opt("err");
            if (e instanceof JSONObject) err = ((JSONObject) e).optInt("errcode", 0);
            else if (e != null) try { err = (int) Double.parseDouble(String.valueOf(e)); } catch (Throwable ignored) { }
        }
        boolean wasPrinting = lastSt == 1 || lastSt == 5 || (lastProg >= 0 && lastProg < 100 && lastSt != 4);
        if (st == 1 && prog < 100) announcedDone = false;
        if (!announcedDone && wasPrinting && !file.isEmpty() && (st == 2 || (prog >= 100 && st != 1 && st != 5))) {
            announcedDone = true;
            notifyUser("Impressão concluída", nice(file) + " terminou na K1 Max.");
            MainActivity.jsStatic("window.__k1Done&&__k1Done('done'," + JSONObject.quote(nice(file)) + ")");
        } else if (!announcedDone && wasPrinting && err != 0) {
            announcedDone = true;
            notifyUser("Problema na impressão", "A K1 Max informou o erro " + err + " em " + nice(file) + ".");
            MainActivity.jsStatic("window.__k1Done&&__k1Done('error'," + JSONObject.quote(nice(file) + " · erro " + err) + ")");
        } else if (!announcedDone && wasPrinting && st == 4 && lastSt != 4) {
            MainActivity.jsStatic("window.__k1Done&&__k1Done('stopped'," + JSONObject.quote(nice(file)) + ")");
        }
        if (st >= 0) lastSt = st;
        if (prog >= 0) lastProg = prog;
    }

    private static String nice(String f) {
        String s = f == null ? "" : f;
        int i = s.lastIndexOf('/');
        if (i >= 0) s = s.substring(i + 1);
        return s.replaceAll("\\.gcode$", "");
    }

    private static void notifyUser(String title, String text) {
        Context c = app;
        if (c == null) return;
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(CH, "Impressora 3D", NotificationManager.IMPORTANCE_HIGH));
            Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
            PendingIntent pi = PendingIntent.getActivity(c, 21, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Notification n = new Notification.Builder(c, CH)
                    .setSmallIcon(android.R.drawable.stat_sys_download_done)
                    .setContentTitle(title).setContentText(text).setContentIntent(pi).setAutoCancel(true).build();
            nm.notify(31, n);
        } catch (Throwable ignored) { }
    }

    /* ---------- WebSocket mínimo (texto) ---------- */
    private static String readLine(InputStream in) throws Exception {
        StringBuilder b = new StringBuilder();
        int c;
        while ((c = in.read()) != -1) { if (c == '\n') break; if (c != '\r') b.append((char) c); if (b.length() > 8192) break; }
        if (c == -1 && b.length() == 0) return null;
        return b.toString();
    }

    private static void readFully(InputStream in, byte[] b) throws Exception {
        int o = 0;
        while (o < b.length) { int r = in.read(b, o, b.length - o); if (r < 0) throw new Exception("fim"); o += r; }
    }

    private static String readFrame(InputStream in, OutputStream out) throws Exception {
        ByteArrayOutputStream msg = new ByteArrayOutputStream();
        while (true) {
            int b0 = in.read();
            if (b0 < 0) return null;
            int b1 = in.read();
            if (b1 < 0) return null;
            boolean fin = (b0 & 0x80) != 0;
            int op = b0 & 0x0F;
            long len = b1 & 0x7F;
            if (len == 126) { byte[] l = new byte[2]; readFully(in, l); len = ((l[0] & 0xFF) << 8) | (l[1] & 0xFF); }
            else if (len == 127) { byte[] l = new byte[8]; readFully(in, l); len = 0; for (byte x : l) len = (len << 8) | (x & 0xFF); }
            byte[] mask = null;
            if ((b1 & 0x80) != 0) { mask = new byte[4]; readFully(in, mask); }
            if (len > 8 * 1024 * 1024) throw new Exception("mensagem grande demais");
            byte[] p = new byte[(int) len];
            readFully(in, p);
            if (mask != null) for (int i = 0; i < p.length; i++) p[i] ^= mask[i & 3];
            if (op == 8) return null;
            if (op == 9) { frame(out, 0xA, p); continue; }
            if (op == 0xA) continue;
            msg.write(p);
            if (fin) return new String(msg.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static void send(OutputStream out, String text) throws Exception { frame(out, 1, text.getBytes(StandardCharsets.UTF_8)); }

    private static void frame(OutputStream out, int op, byte[] p) throws Exception {
        synchronized (out) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            b.write(0x80 | op);
            if (p.length < 126) b.write(0x80 | p.length);
            else if (p.length < 65536) { b.write(0x80 | 126); b.write(p.length >> 8); b.write(p.length & 0xFF); }
            else { b.write(0x80 | 127); for (int i = 7; i >= 0; i--) b.write((int) (((long) p.length >> (8 * i)) & 0xFF)); }
            byte[] m = new byte[4];
            new SecureRandom().nextBytes(m);
            b.write(m);
            for (int i = 0; i < p.length; i++) b.write(p[i] ^ m[i & 3]);
            out.write(b.toByteArray());
            out.flush();
        }
    }

    /* ---------- câmera (MJPEG) ---------- */
    static synchronized void camStart(final String h) {
        camStop();
        wantCam = true;
        camThread = new Thread(() -> {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL("http://" + h + ":" + CAM_PORT + "/?action=stream").openConnection();
                c.setConnectTimeout(5000);
                c.setReadTimeout(15000);
                InputStream in = new BufferedInputStream(c.getInputStream(), 65536);
                ByteArrayOutputStream jpg = new ByteArrayOutputStream();
                boolean inImg = false;
                int prev = -1, cur;
                long lastSent = 0;
                while (wantCam && (cur = in.read()) != -1) {
                    if (!inImg) {
                        if (prev == 0xFF && cur == 0xD8) { inImg = true; jpg.reset(); jpg.write(0xFF); jpg.write(0xD8); }
                    } else {
                        jpg.write(cur);
                        if (prev == 0xFF && cur == 0xD9) {
                            inImg = false;
                            long now = System.currentTimeMillis();
                            if (now - lastSent > 220) {
                                lastSent = now;
                                MainActivity.jsStatic("window.__k1Frame&&__k1Frame('data:image/jpeg;base64," + Base64.encodeToString(jpg.toByteArray(), Base64.NO_WRAP) + "')");
                            }
                        }
                        if (jpg.size() > 4 * 1024 * 1024) { inImg = false; jpg.reset(); }
                    }
                    prev = cur;
                }
            } catch (Throwable t) {
                if (wantCam) MainActivity.jsStatic("window.__k1CamErr&&__k1CamErr(" + JSONObject.quote(String.valueOf(t.getMessage())) + ")");
            } finally {
                try { if (c != null) c.disconnect(); } catch (Throwable ignored) { }
            }
        }, "k1-cam");
        camThread.start();
    }

    static synchronized void camStop() {
        wantCam = false;
        if (camThread != null) camThread.interrupt();
        camThread = null;
    }
}
