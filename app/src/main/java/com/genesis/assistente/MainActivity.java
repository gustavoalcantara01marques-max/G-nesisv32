package com.genesis.assistente;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.provider.MediaStore;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Base64;
import android.util.Size;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.concurrent.ConcurrentHashMap;
import java.util.HashMap;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.util.Map;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanner;
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning;

/**
 * Gênesis para Android.
 * A interface (HTML) roda num WebView servido a partir de /assets/www,
 * - Escuta: SpeechRecognizer do Android.
 * - Voz: somente a Piper (roda no WebView, com os arquivos embutidos no APK).
 * - Conversa, programação e modelos 3D: IA online (Groq), chamada direto pela interface.
 * Tudo exposto ao JavaScript pela ponte "AurenNative".
 */
public class MainActivity extends Activity {

    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/www/index.html";
    private static final int REQ_MIC = 1, REQ_GEO = 2, REQ_FILE = 3, REQ_CAM = 5, REQ_PICK = 6, REQ_NOTIF = 7, REQ_PICKN = 11, REQ_CAMPERM = 12, REQ_BLE = 24;
    /* v24: o que fazer com o relógio depois que o Android liberar o Bluetooth */
    private volatile Runnable blePending = null;
    private int pickMax = 10;

    static volatile boolean visible = false;
    private volatile int srSens = 5;
    static volatile MainActivity instance;
    /** v20: perguntas em segundo plano (responde sem abrir o app); ligado nas configurações */
    static volatile boolean bgAsk = true;
    private NativeTts ntts;
    private volatile boolean wakeLaunch = false;
    private boolean notifAsked = false;

    private WebView web;
    /* v31: camada da realidade aumentada dentro do HUD */
    private ArLayer arLayer;
    static volatile boolean pendingAr = false;

    /** v31: pede para pôr o modelo na mesa dentro do HUD (a página solta a câmera dela antes). */
    public static void arOpen() {
        MainActivity m = instance;
        if (m == null) { pendingAr = true; return; }
        m.js("window.__ar31want?__ar31want():GenesisNative.arStart()");
    }

    /** v31: de outra tela (Estúdio): volta para o HUD e põe o modelo na mesa. */
    public static void arOpenFrom(android.app.Activity from) {
        pendingAr = true;
        try {
            android.content.Intent i = new android.content.Intent(from, MainActivity.class);
            i.addFlags(android.content.Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
            from.startActivity(i);
        } catch (Throwable ignored) { }
    }

    /** v31: liga a camada (a página já soltou a câmera). Devolve "" ou o motivo. */
    public static String arStart() {
        final MainActivity m = instance;
        if (m == null || m.arLayer == null) return "sem-tela";
        final String[] out = {""};
        final java.util.concurrent.CountDownLatch l = new java.util.concurrent.CountDownLatch(1);
        m.ui.post(() -> {
            try {
                out[0] = m.arLayer.start();
                if (out[0].isEmpty()) m.web.setBackgroundColor(Color.TRANSPARENT);
            } catch (Throwable t) { out[0] = "erro: " + t.getMessage(); }
            l.countDown();
        });
        try { l.await(8, java.util.concurrent.TimeUnit.SECONDS); } catch (InterruptedException ignored) { }
        return out[0];
    }

    public static void arStop(final String why) {
        final MainActivity m = instance;
        if (m == null || m.arLayer == null) return;
        m.ui.post(() -> {
            m.arLayer.stop(why);
            m.web.setBackgroundColor(Color.parseColor("#06020f"));
        });
    }

    /** v32: escanear o cômodo (liga a camada da RA se precisar). */
    public static String roomScan(boolean on) {
        MainActivity m = instance;
        if (m == null || m.arLayer == null) return "sem-tela";
        if (on) {
            ArLayer.scanMode = true;
            if (m.arLayer.isRunning()) m.ui.post(() -> m.arLayer.setScan(true)); else arOpen();
            return "ok";
        }
        ArLayer.scanMode = false;
        if (m.arLayer.isRunning()) m.ui.post(() -> m.arLayer.setScan(false));
        return "ok";
    }

    /** v32: a sala calculada com o que foi visto até agora. */
    public static String roomResult() {
        MainActivity m = instance;
        if (m == null || m.arLayer == null) return "{\"ok\":false,\"err\":\"sem-tela\"}";
        return m.arLayer.roomJson();
    }

    /** v32: “cabe X de L metros aqui?” com a última sala medida. */
    public static String roomFits(float len, float depth) {
        com.genesis.motor.RoomCalc.Room r = ArLayer.lastRoom;
        if (r == null) return "{\"ok\":false,\"err\":\"sem-sala\"}";
        kotlin.Pair<Boolean, String> f = com.genesis.motor.RoomCalc.INSTANCE.fits(r, len, depth);
        try { return new org.json.JSONObject().put("ok", true).put("cabe", f.getFirst()).put("porque", f.getSecond()).toString(); }
        catch (Throwable t) { return "{\"ok\":false}"; }
    }

    public static boolean arOn() { MainActivity m = instance; return m != null && m.arLayer != null && m.arLayer.isRunning(); }
    public static void arTap(float x, float y) { MainActivity m = instance; if (m != null && m.arLayer != null) m.arLayer.tap(x, y); }
    public static void arFrameDone() { MainActivity m = instance; if (m != null && m.arLayer != null) m.arLayer.frameDone(); }
    public static void arFeed(boolean on) { ArLayer.feed = on; }
    private Uri camUri;
    private final ExecutorService photoEx = Executors.newSingleThreadExecutor();
    private final ExecutorService httpEx = Executors.newCachedThreadPool();
    private final ConcurrentHashMap<String, HttpURLConnection> httpConns = new ConcurrentHashMap<>();
    private SpeechRecognizer sr;
    private final Handler ui = new Handler(Looper.getMainLooper());

    private ValueCallback<Uri[]> fileCb;
    private PermissionRequest pendingWebPerm;
    private GeolocationPermissions.Callback geoCb;
    private String geoOrigin;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        instance = this;
        ntts = new NativeTts(this, this::js);
        /* v25: resposta do Shizuku (autorizar o Gênesis a ligar Wi-Fi, Bluetooth... direto) */
        try { rikka.shizuku.Shizuku.addRequestPermissionResultListener((code, res) -> jsStatic("window.__shizuku&&__shizuku('" + (res == PackageManager.PERMISSION_GRANTED ? "ok" : "no") + "')")); } catch (Throwable ignored) { }
        wakeLaunch = getIntent() != null && getIntent().getBooleanExtra("wake", false);
        if (wakeLaunch) WakeService.wakePending = false;
        int bg = Color.parseColor("#06020f");
        getWindow().setStatusBarColor(bg);
        getWindow().setNavigationBarColor(bg);

        web = new WebView(this);
        web.setBackgroundColor(bg);
        /* v31: a realidade aumentada fica ATRÁS do HUD (camada do ARCore), não numa tela separada */
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        arLayer = new ArLayer(this);
        arLayer.setVisibility(android.view.View.GONE);
        root.addView(arLayer, new android.widget.FrameLayout.LayoutParams(-1, -1));
        root.addView(web, new android.widget.FrameLayout.LayoutParams(-1, -1));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setGeolocationEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " AURENApp/28 GenesisApp/29");

        web.addJavascriptInterface(new Bridge(), "AurenNative");
        /* Gênesis v29: motor de modelos 3D e hologramas (SDXS no celular + SF3D na nuvem + núcleo C++) */
        try {
            com.genesis.motor.Genesis.init(this, this::js);
            web.addJavascriptInterface(new com.genesis.motor.GenesisJs(this), "GenesisNative");
        } catch (Throwable t) {
            android.util.Log.w("Genesis", "motor 3D indisponível", t);
        }

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOST.equals(u.getHost())) {
                    String pth = u.getPath();
                    /* v24: quadros e profundidade do ARCore para a câmera do Gênesis */
                    if (pth != null && pth.startsWith("/ar/")) return ArDepth.serve(pth, u.getQueryParameter("after"));
                    /* v28: quadros da visão nativa (combate) e faixas de bytes do Overture (cidade 3D) */
                    if (pth != null && pth.startsWith("/nv/")) return NativeVision.serve(pth, u.getQueryParameter("after"));
                    if (pth != null && pth.startsWith("/nx/")) return Net28.serve(u);
                    return asset(pth);
                }
                return null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOST.equals(u.getHost())) return false;
                openExternal(u.toString());
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest req) {
                ui.post(() -> {
                    ArrayList<String> need = new ArrayList<>();
                    for (String r : req.getResources()) {
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && !hasMic()) need.add(Manifest.permission.RECORD_AUDIO);
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) need.add(Manifest.permission.CAMERA);
                    }
                    if (need.isEmpty()) {
                        req.grant(req.getResources());
                    } else {
                        pendingWebPerm = req;
                        requestPermissions(need.toArray(new String[0]), REQ_MIC);
                    }
                });
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                if (LocationTools.hasPerm(MainActivity.this)) {
                    cb.invoke(origin, true, false);
                } else {
                    geoCb = cb;
                    geoOrigin = origin;
                    requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_GEO);
                }
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try {
                    startActivityForResult(params.createIntent(), REQ_FILE);
                } catch (Exception e) {
                    fileCb = null;
                    return false;
                }
                return true;
            }
        });

        if (!hasMic()) requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);

        if (state != null) web.restoreState(state);
        else web.loadUrl(START);
    }

    /* ---------- arquivos do app (assets/www) ---------- */
    private WebResourceResponse asset(String path) {
        if (path == null) path = "";
        if (path.startsWith("/")) path = path.substring(1);
        if (path.isEmpty() || path.endsWith("/")) path = path + "index.html";
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        h.put("Cache-Control", "no-cache");
        /* v21: modelo baixado pelo navegador do Gênesis (fica em cache/dl) */
        if (path.startsWith("dl/")) {
            try {
                File f = new File(new File(getCacheDir(), "dl"), Uri.decode(path.substring(3)).replaceAll("[\\\\/]", "_"));
                return new WebResourceResponse("application/octet-stream", null, 200, "OK", h, new java.io.FileInputStream(f));
            } catch (Exception e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
            }
        }
        try {
            InputStream in = getAssets().open(path);
            String mime = mime(path);
            boolean text = mime.startsWith("text") || mime.contains("javascript") || mime.contains("json");
            return new WebResourceResponse(mime, text ? "utf-8" : null, 200, "OK", h, in);
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h,
                    new ByteArrayInputStream(new byte[0]));
        }
    }

    private static String mime(String p) {
        String l = p.toLowerCase(Locale.ROOT);
        if (l.endsWith(".html") || l.endsWith(".htm")) return "text/html";
        if (l.endsWith(".js") || l.endsWith(".mjs")) return "application/javascript";
        if (l.endsWith(".wasm")) return "application/wasm";
        if (l.endsWith(".css")) return "text/css";
        if (l.endsWith(".svg")) return "image/svg+xml";
        if (l.endsWith(".png")) return "image/png";
        if (l.endsWith(".json") || l.endsWith(".webmanifest")) return "application/json";
        return "application/octet-stream";
    }

    /* ---------- utilidades ---------- */
    private boolean hasMic() {
        return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    /** Executa JavaScript na interface, se o app estiver aberto (usado pelo serviço de escuta). */
    static void jsIfVisible(String code) {
        MainActivity a = instance;
        if (a != null) a.js(code);
    }

    void wakeHit() { js("window.__wakeHit&&__wakeHit()"); }

    /** v20: "Gênesis" ouvido com outro app na frente: responde por voz e no cartão, sem abrir o app */
    void bgWake() {
        BgCard.show(this, "listen", "");
        js("window.__bgWake?__bgWake():(window.__wakeHit&&__wakeHit())");
    }

    /** traz o Gênesis para a frente (de um pedido feito em segundo plano); listen=true: já começa a ouvir */
    static void openFromBg(Context c, boolean listen) {
        if (listen) WakeService.wakePending = true;
        Intent i = new Intent(c, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        try { c.startActivity(i); } catch (Throwable ignored) { }
        try {
            android.app.ActivityManager am = (android.app.ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE);
            java.util.List<android.app.ActivityManager.AppTask> ts = am.getAppTasks();
            if (ts != null && !ts.isEmpty()) ts.get(0).moveToFront();
        } catch (Throwable ignored) { }
    }

    /** v20: manda um arquivo direto para um app (ex.: Creality Cloud). {"how":"send"|"view"|"launch"|"noapp"|"error"} */
    private String shareTo(String uri, String mime, String pkg) {
        try {
            PackageManager pm = getPackageManager();
            Intent launch = pm.getLaunchIntentForPackage(pkg);
            if (launch == null) return "{\"how\":\"noapp\"}";
            Uri u = Uri.parse(uri);
            String[] types = {mime == null || mime.isEmpty() ? "application/octet-stream" : mime, "application/octet-stream", "model/stl", "application/sla", "application/vnd.ms-pki.stl", "*/*"};
            for (String t : types) {
                final Intent s = new Intent(Intent.ACTION_SEND).setType(t).putExtra(Intent.EXTRA_STREAM, u).setPackage(pkg)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                s.setClipData(android.content.ClipData.newRawUri("", u));
                if (!pm.queryIntentActivities(s, 0).isEmpty()) { ui.post(() -> { try { startActivity(s); } catch (Throwable ignored) { } }); return "{\"how\":\"send\"}"; }
            }
            for (String t : types) {
                final Intent v = new Intent(Intent.ACTION_VIEW).setDataAndType(u, t).setPackage(pkg)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                if (!pm.queryIntentActivities(v, 0).isEmpty()) { ui.post(() -> { try { startActivity(v); } catch (Throwable ignored) { } }); return "{\"how\":\"view\"}"; }
            }
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            final Intent l = launch;
            ui.post(() -> { try { startActivity(l); } catch (Throwable ignored) { } });
            return "{\"how\":\"launch\"}";
        } catch (Throwable t) {
            return "{\"how\":\"error\"}";
        }
    }

    private void askNotif() {
        if (Build.VERSION.SDK_INT >= 33 && !notifAsked
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            notifAsked = true;
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
        }
    }

    /** v21: chamada ao JavaScript de fora da tela (impressora, navegador de modelos) */
    static void jsStatic(final String code) { MainActivity m = instance; if (m != null) m.js(code); }

    private void js(final String code) {
        ui.post(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }

    /** v18: a tela de AR conversa com o Gênesis (perguntas, respostas, fim). */
    static void runJs(String code) {
        MainActivity a = instance;
        if (a != null) a.js(code);
    }

    /* ---------- chamadas ao Groq feitas pelo app (sem as restrições de CORS do navegador) ---------- */
    private void httpRun(final String id, final String url, final String headersJson, final String body) {
        httpRun(id, url, null, headersJson, body);
    }

    /** v19: endereços da rede de casa (192.168.x.x, 10.x.x.x, 172.16-31.x.x, nome.local) podem usar http. */
    static boolean lanHost(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.ROOT);
        if (h.endsWith(".local") || h.equals("localhost") || h.equals("homeassistant")) return true;
        if (h.startsWith("192.168.") || h.startsWith("10.") || h.startsWith("127.")) return true;
        if (h.startsWith("172.")) {
            try { int b = Integer.parseInt(h.split("\\.")[1]); return b >= 16 && b <= 31; } catch (Exception e) { return false; }
        }
        return false;
    }

    private void httpRun(final String id, final String url, final String method, final String headersJson, final String body) {
        httpEx.execute(() -> {
            HttpURLConnection c = null;
            try {
                /* Groq (IA) e páginas: sempre https. v19: casa inteligente na rede local pode usar http */
                boolean okUrl = url != null && (url.startsWith("https://") || (url.startsWith("http://") && lanHost(Uri.parse(url).getHost())));
                if (!okUrl) throw new Exception("endereço não permitido");
                c = (HttpURLConnection) new URL(url).openConnection();
                httpConns.put(id, c);
                boolean lan = url.startsWith("http://") || lanHost(Uri.parse(url).getHost());
                c.setConnectTimeout(lan ? 6000 : 15000);
                c.setReadTimeout(lan ? 15000 : 60000);
                boolean post = body != null && !body.isEmpty();
                String m = method == null || method.isEmpty() ? (post ? "POST" : "GET") : method.toUpperCase(Locale.ROOT);
                if (!m.matches("GET|POST|PUT|DELETE|PATCH")) m = post ? "POST" : "GET";
                c.setRequestMethod(m.equals("PATCH") ? "POST" : m);
                c.setRequestProperty("Accept-Encoding", "identity");
                JSONObject h = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
                for (Iterator<String> it = h.keys(); it.hasNext(); ) {
                    String k = it.next();
                    c.setRequestProperty(k, h.getString(k));
                }
                if (post) {
                    byte[] b = body.getBytes("UTF-8");
                    c.setDoOutput(true);
                    c.setFixedLengthStreamingMode(b.length);
                    try (OutputStream o = c.getOutputStream()) { o.write(b); }
                }
                int st = c.getResponseCode();
                js("window.__httpHead&&__httpHead(" + q(id) + "," + st + ")");
                InputStream in = st >= 400 ? c.getErrorStream() : c.getInputStream();
                if (in != null) {
                    byte[] buf = new byte[4096];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        js("window.__httpData&&__httpData(" + q(id) + "," + q(Base64.encodeToString(buf, 0, n, Base64.NO_WRAP)) + ")");
                    }
                }
                js("window.__httpEnd&&__httpEnd(" + q(id) + ",'')");
            } catch (Throwable t) {
                String m = t.getMessage() == null ? t.toString() : t.getMessage();
                js("window.__httpEnd&&__httpEnd(" + q(id) + "," + q(m) + ")");
            } finally {
                httpConns.remove(id);
                if (c != null) { try { c.disconnect(); } catch (Throwable ignored) { } }
            }
        });
    }

    private static String q(String s) {
        return JSONObject.quote(s == null ? "" : s);
    }

    /** v24: há internet agora? (a tradução offline avisa quando falta o pacote do idioma) */
    static boolean online() {
        MainActivity m = instance;
        if (m == null) return false;
        try {
            android.net.ConnectivityManager cm = (android.net.ConnectivityManager) m.getSystemService(Context.CONNECTIVITY_SERVICE);
            android.net.NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
            return nc != null && nc.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Throwable t) {
            return false;
        }
    }

    /** v24: permissões do Bluetooth para o relógio (Android 12+: procurar e conectar; antes: localização) */
    private void withBle(Runnable r) {
        String[] need = Build.VERSION.SDK_INT >= 31
                ? new String[]{"android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT"}
                : new String[]{Manifest.permission.ACCESS_FINE_LOCATION};
        boolean ok = true;
        for (String p : need) if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) ok = false;
        if (ok) { ui.post(r); return; }
        blePending = r;
        ui.post(() -> requestPermissions(need, REQ_BLE));
    }

    /** v24: leitor de QR do Google (ML Kit), abre por cima e devolve o texto */
    private void scanQr() {
        try {
            GmsBarcodeScannerOptions o = new GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).enableAutoZoom().build();
            GmsBarcodeScanner sc = GmsBarcodeScanning.getClient(this, o);
            sc.startScan()
                    .addOnSuccessListener(b -> js("window.__qrResult&&__qrResult(" + q(b.getRawValue()) + ")"))
                    .addOnCanceledListener(() -> js("window.__qrResult&&__qrResult(null,'cancel')"))
                    .addOnFailureListener(e -> js("window.__qrResult&&__qrResult(null," + q(String.valueOf(e.getMessage())) + ")"));
        } catch (Throwable t) {
            js("window.__qrResult&&__qrResult(null," + q(t.getClass().getSimpleName()) + ")");
        }
    }

    private void openExternal(String url) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception ignored) { }
    }

    /* ---------- reconhecimento de voz nativo ---------- */
    private void startSR(String lang, boolean partial) {
        if (!hasMic()) {
            js("window.__srError&&__srError('not-allowed')");
            js("window.__srEnd&&__srEnd()");
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            js("window.__srError&&__srError('service-not-allowed')");
            js("window.__srEnd&&__srEnd()");
            return;
        }
        if (sr == null) {
            /* com o Gênesis como assistente padrão, o reconhecedor padrão vira o dele: usa o do Google direto */
            android.content.ComponentName rc = AurenRecognitionService.pick(this);
            sr = rc != null ? SpeechRecognizer.createSpeechRecognizer(this, rc) : SpeechRecognizer.createSpeechRecognizer(this);
            sr.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle params) { js("window.__srStart&&__srStart()"); }
                @Override public void onBeginningOfSpeech() { }
                @Override public void onRmsChanged(float rmsdB) { js("window.__srLevel&&__srLevel(" + rmsdB + ")"); }
                @Override public void onBufferReceived(byte[] buffer) { }
                @Override public void onEndOfSpeech() { }
                @Override public void onError(int error) {
                    String c;
                    switch (error) {
                        case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: c = "not-allowed"; break;
                        case SpeechRecognizer.ERROR_NO_MATCH:
                        case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: c = "no-speech"; break;
                        case SpeechRecognizer.ERROR_NETWORK:
                        case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                        case SpeechRecognizer.ERROR_SERVER: c = "network"; break;
                        case SpeechRecognizer.ERROR_AUDIO: c = "audio-capture"; break;
                        case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: c = "busy"; break;
                        default: c = "aborted";
                    }
                    js("window.__srError&&__srError(" + q(c) + ")");
                    js("window.__srEnd&&__srEnd()");
                }
                @Override public void onResults(Bundle results) {
                    emit(results, true);
                    js("window.__srEnd&&__srEnd()");
                }
                @Override public void onPartialResults(Bundle partialResults) { emit(partialResults, false); }
                @Override public void onEvent(int eventType, Bundle params) { }
            });
        }
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, partial);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
        /* v19: palavras que o reconhecedor deve preferir (comandos do Gênesis), no Android 13 ou mais novo */
        if (Build.VERSION.SDK_INT >= 33 && srBias != null && !srBias.isEmpty()) {
            try { i.putStringArrayListExtra("android.speech.extra.BIASING_STRINGS", srBias); } catch (Throwable ignored) { }
        }
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        /* sensibilidade: 1 = encerra rápido (0,8 s de silêncio) ... 9 = espera bastante (2,8 s) */
        long sil = 550L + srSens * 250L;
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, sil);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, sil);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 300L + srSens * 150L);
        try {
            sr.startListening(i);
        } catch (Exception e) {
            js("window.__srError&&__srError('aborted')");
            js("window.__srEnd&&__srEnd()");
        }
    }

    private volatile ArrayList<String> srBias = new ArrayList<>();

    private void emit(Bundle r, boolean fin) {
        ArrayList<String> l = r == null ? null : r.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        String t = (l != null && !l.isEmpty()) ? l.get(0) : "";
        /* v19: as outras possibilidades do que foi dito; o Gênesis escolhe a que é um comando conhecido */
        if (fin && l != null && l.size() > 1) {
            JSONArray a = new JSONArray();
            for (String x : l) a.put(x);
            js("window.__srAlts&&__srAlts(" + q(a.toString()) + ")");
        }
        js("window.__srResult&&__srResult(" + q(t) + "," + fin + ")");
    }

    /* ---------- ponte JavaScript ---------- */
    private class Bridge {
        /** Chamada de rede ao Groq; o resultado volta em __httpHead / __httpData / __httpEnd. */
        @JavascriptInterface public void httpStart(String id, String url, String headersJson, String body) {
            httpRun(id, url, headersJson, body);
        }

        @JavascriptInterface public void httpCancel(String id) {
            HttpURLConnection c = httpConns.get(id);
            if (c != null) { try { c.disconnect(); } catch (Throwable ignored) { } }
        }

        /** Controles do celular da v14 (música, mídia, volume, lanterna, brilho, Wi-Fi, modo avião, Bluetooth...). */
        @JavascriptInterface public String dev(String action, String arg) {
            return DeviceTools.dispatch(MainActivity.this, action, arg == null ? "" : arg);
        }

        /** Apps instalados: [{"l":nome,"p":pacote}]. */
        @JavascriptInterface public String apps() { return DeviceTools.apps(MainActivity.this); }

        /* ---- v32: ligações, agente em qualquer app, voz do dono ---- */
        /** Estado da ligação no WhatsApp: abrindo, ligou, tocou, nao-achei. */
        @JavascriptInterface public String waState() { return AurenAccess.waState; }

        /** A tela do app aberto (elementos com índice), pela Acessibilidade. */
        @JavascriptInterface public String agentScreen() { return AurenAccess.screen(); }

        /** Age no elemento da última leitura: tocar, digitar, rolar, rolar-volta, segurar; ou voltar / inicio. */
        @JavascriptInterface public String agentAct(int i, String action, String text) { return AurenAccess.act(i, action, text); }

        /** Abre um app pelo pacote. */
        @JavascriptInterface public boolean appLaunch(String pkg) {
            try {
                Intent it = getPackageManager().getLaunchIntentForPackage(pkg);
                if (it == null) return false;
                it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ui.post(() -> { try { startActivity(it); } catch (Throwable ignored) { } });
                return true;
            } catch (Throwable t) { return false; }
        }

        /** Volta para o Gênesis (depois de agir em outro app). */
        @JavascriptInterface public void backToGenesis() {
            ui.post(() -> {
                try {
                    Intent it = new Intent(MainActivity.this, MainActivity.class);
                    it.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(it);
                } catch (Throwable ignored) { }
            });
        }

        /** Voz do dono: cadastra uma amostra (grava ms) → responde em __voiceId(id, json). */
        @JavascriptInterface public void voiceEnroll(String id, int ms) {
            if (!hasMic()) { js("window.__voiceId&&__voiceId(" + q(id) + ",{ok:false,err:'mic'})"); return; }
            VoiceId.enroll(MainActivity.this, id, ms, MainActivity.this::js);
        }

        /** Grava ms, confere se é a voz do dono e transcreve (Whisper do Groq) → __voiceId(id, {ok, score, dono, texto}). */
        @JavascriptInterface public void voiceVerify(String id, int ms, String url, String headersJson, String fieldsJson) {
            if (!hasMic()) { js("window.__voiceId&&__voiceId(" + q(id) + ",{ok:false,err:'mic'})"); return; }
            VoiceId.verify(MainActivity.this, id, ms, url, headersJson, fieldsJson, MainActivity.this::js);
        }

        @JavascriptInterface public String voiceInfo() { return VoiceId.info(MainActivity.this); }

        @JavascriptInterface public void voiceReset() { VoiceId.reset(MainActivity.this); }

        /** Infravermelho: {"has":bool,"freqs":[[min,max],...]}. */
        @JavascriptInterface public String irInfo() { return DeviceTools.irInfo(MainActivity.this); }

        /** Envia um sinal infravermelho; devolve "" se deu certo, ou o motivo do erro. */
        @JavascriptInterface public String irSend(int freq, String csv) { return DeviceTools.irSend(MainActivity.this, freq, csv); }

        /** Ações do celular: app, call, alarm, timer, route, map. Devolve {"ok":bool,"msg":texto}. */
        @JavascriptInterface public String phone(String action, String arg) {
            return PhoneTools.dispatch(MainActivity.this, action, arg == null ? "" : arg);
        }

        /* ---- voz Piper nativa ---- */
        @JavascriptInterface public boolean ttsAvailable() { return NativeTts.available(MainActivity.this); }

        @JavascriptInterface public void ttsInit() { ntts.init(); }

        @JavascriptInterface public void ttsSpeak(String id, String text) { ntts.speak(id, text); }

        /** v19: fala com entonação (velocidade e tom por trecho). */
        @JavascriptInterface public void ttsSpeakP(String id, String text, float rate, float pitch) { ntts.speak(id, text, rate, pitch); }

        /** v19: palavras preferidas do reconhecimento de voz, separadas por "|". */
        @JavascriptInterface public void srBias(String list) {
            ArrayList<String> a = new ArrayList<>();
            if (list != null) for (String x : list.split("\\|")) { String y = x.trim(); if (!y.isEmpty() && a.size() < 100) a.add(y); }
            srBias = a;
        }

        /** v19: rede (Groq/sites por https; casa inteligente por http na rede local), com método. */
        @JavascriptInterface public void httpStart2(String id, String url, String method, String headersJson, String body) {
            httpRun(id, url, method, headersJson, body);
        }

        /** v19: reconhecimento avançado (Whisper do Groq): grava, percebe o fim da fala e transcreve. */
        @JavascriptInterface public void whisperStart(String id, String url, String headersJson, String fieldsJson, int maxMs, int silMs) {
            if (!hasMic()) {
                js("window.__whisperDone&&__whisperDone(" + q(id) + ",false,'mic')");
                ui.post(() -> requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC));
                return;
            }
            Whisper.run(id, url, headersJson, fieldsJson, maxMs, silMs, MainActivity.this::js);
        }

        /* ---- v28 ---- */
        /** Visão nativa do modo de combate (câmera + pontos do corpo + objetos). */
        @JavascriptInterface public void nvStart(String opts) { NativeVision.start(MainActivity.this, opts); }

        @JavascriptInterface public void nvStop() { NativeVision.stop(); }


        /** Olhada rápida com o detector de objetos (câmera desligada): responde em __nvShotDone(id, json). */
        @JavascriptInterface public void nvShot(String id, String opts) { NativeVision.shot(MainActivity.this, id, opts); }

        /** Sensores na hora do pedido: responde em __sensorsDone(id, json). */
        @JavascriptInterface public void sensorsRead(String id, String kinds, int ms) { Sensors28.read(MainActivity.this, id, kinds, ms); }

        @JavascriptInterface public String stepsPerm() { return Sensors28.stepsPerm(MainActivity.this); }

        /** Interrupção por voz enquanto o Gênesis fala (modo: normal, sensivel, combate). */
        @JavascriptInterface public void bargeArm(boolean on, String mode) { Barge.arm(on, mode); }

        @JavascriptInterface public int bargeRecent() { return (int) Math.min(999999, Barge.recentMs()); }

        /** Transcreve um arquivo de áudio (vídeo de 10 s) pelo Whisper do Groq: responde em __wfDone(id, ok, texto). */
        @JavascriptInterface public void whisperFile(String id, String url, String headersJson, String fieldsJson, String b64, String name, String mime) {
            Whisper.runFile(id, url, headersJson, fieldsJson, b64, name, mime, MainActivity.this::js);
        }

        @JavascriptInterface public void whisperStop() { Whisper.finishNow(); }


        /** v19: imagem salva (content://) em tamanho grande para o visualizador; responde em __fileData(id, dataUrl). */
        /** v27: lê um arquivo de texto (o backup .json em Downloads/Gênesis). Até 40 MB. */
        @JavascriptInterface public String fileText(String uri) {
            try (InputStream in = getContentResolver().openInputStream(Uri.parse(uri))) {
                if (in == null) return "";
                java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
                byte[] b = new byte[65536]; int n; long tot = 0;
                while ((n = in.read(b)) > 0) { tot += n; if (tot > 40L * 1024 * 1024) return ""; o.write(b, 0, n); }
                return o.toString("UTF-8");
            } catch (Throwable t) { return ""; }
        }
        @JavascriptInterface public void fileLoad(final String id, final String uri, final int maxSide) {
            photoEx.execute(() -> {
                String d = "";
                try {
                    String b64 = PhoneTools.encodePhoto(MainActivity.this, Uri.parse(uri), Math.max(512, Math.min(4096, maxSide)), 92);
                    if (b64 != null && !b64.isEmpty()) d = "data:image/jpeg;base64," + b64;
                } catch (Throwable ignored) { }
                js("window.__fileData&&__fileData(" + q(id) + "," + q(d) + ")");
            });
        }

        /** v19: salva e devolve {"p": caminho, "u": endereço content://} para poder compartilhar depois. */
        @JavascriptInterface public String saveFile2(String name, String mime, String b64) { return saveMedia(name, mime, b64, false); }

        /** v19: salva a imagem na galeria (Imagens/Gênesis). */
        @JavascriptInterface public String saveGallery(String name, String mime, String b64) { return saveMedia(name, mime, b64, true); }

        /** v19: papel de parede. which: home, lock ou both. */
        @JavascriptInterface public String setWallpaper(String b64, String which) {
            try {
                byte[] data = Base64.decode(b64, Base64.DEFAULT);
                Bitmap b = BitmapFactory.decodeByteArray(data, 0, data.length);
                if (b == null) return "erro";
                android.app.WallpaperManager wm = android.app.WallpaperManager.getInstance(MainActivity.this);
                int f = "home".equals(which) ? android.app.WallpaperManager.FLAG_SYSTEM
                        : "lock".equals(which) ? android.app.WallpaperManager.FLAG_LOCK
                        : (android.app.WallpaperManager.FLAG_SYSTEM | android.app.WallpaperManager.FLAG_LOCK);
                wm.setBitmap(b, null, true, f);
                return "ok";
            } catch (Throwable t) { return "erro"; }
        }

        /** v19: apaga um arquivo que o próprio Gênesis salvou. */
        @JavascriptInterface public boolean fileDelete(String uri) {
            try { return getContentResolver().delete(Uri.parse(uri), null, null) > 0; } catch (Throwable t) { return false; }
        }

        @JavascriptInterface public void ttsStop() { ntts.stop(); }

        @JavascriptInterface public String ttsInfo() { return ntts.info(); }

        /* ---- palavra de ativação em segundo plano ---- */
        @JavascriptInterface public boolean wakeAvailable() {
            return WakeService.owwAvailable(MainActivity.this);
        }

        /** Por que a escuta não está disponível, para a tela de configurações mostrar a causa real. */
        @JavascriptInterface public String wakeDiag() { return WakeService.diag(MainActivity.this); }

        /** Nota mínima do openWakeWord (0,1 a 0,95); o motor é sempre o openWakeWord. */
        @JavascriptInterface public void wakeConfig(String engine, float thr) {
            WakeService.setConfig(MainActivity.this, engine, thr);
        }

        @JavascriptInterface public void wakeStart() {
            ui.post(() -> {
                if (!MainActivity.this.hasMic()) return;
                askNotif();
                if (WakeService.running) { WakeService.setPaused(false); return; }
                try {
                    WakeService.setPaused(false);
                    WakeService.send(MainActivity.this, "resume");
                } catch (Throwable t) {
                    js("window.__wakeErr&&__wakeErr(" + q(String.valueOf(t)) + ")");
                }
            });
        }

        @JavascriptInterface public void wakePause(boolean p) { WakeService.setPaused(p); }

        @JavascriptInterface public void wakeStop() {
            ui.post(() -> {
                try { stopService(new Intent(MainActivity.this, WakeService.class)); } catch (Throwable ignored) { }
            });
        }

        @JavascriptInterface public String wakeStatus() { return WakeService.lastError; }


        /** Diagnóstico da escuta para a tela de configurações. */
        @JavascriptInterface public String wakeInfo() {
            return "{\"avail\":" + wakeAvailable()
                    + ",\"running\":" + WakeService.running
                    + ",\"paused\":" + WakeService.paused
                    + ",\"mic\":" + MainActivity.this.hasMic()
                    + ",\"overlay\":" + Settings.canDrawOverlays(MainActivity.this)
                    + ",\"heard\":" + q(WakeService.lastHeard)
                    + ",\"engine\":" + q(WakeService.engineUsed)
                    + ",\"oww\":" + WakeService.owwAvailable(MainActivity.this)
                    + ",\"thr\":" + WakeService.thr
                    + ",\"xiaomi\":" + isXiaomi()
                    + ",\"popup\":" + bgPopup()
                    + ",\"launchOk\":" + WakeService.lastLaunchOk
                    + ",\"assist\":" + AurenVoiceService.isDefault(MainActivity.this)
                    + ",\"log\":" + WakeService.logJson()
                    + ",\"err\":" + q(WakeService.lastError) + "}";
        }

        /** Abre a tela de permissões da Xiaomi (pop-up em segundo plano, tela de bloqueio). */
        @JavascriptInterface public void openXiaomiPerms() { ui.post(MainActivity.this::xiaomiPerms); }
        /** Abre a tela de "Início automático" da Xiaomi. */
        @JavascriptInterface public void openXiaomiAutostart() {
            ui.post(() -> {
                Intent a = new Intent().setClassName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity");
                if (!tryStart(a)) xiaomiPerms();
            });
        }
        /** Abre a tela do Android onde se escolhe o assistente digital padrão. */
        @JavascriptInterface public void openAssistSettings() {
            ui.post(() -> {
                if (tryStart(new Intent(Settings.ACTION_VOICE_INPUT_SETTINGS))) return;
                if (tryStart(new Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS))) return;
                tryStart(new Intent(Settings.ACTION_SETTINGS));
            });
        }

        @JavascriptInterface public boolean canOverlay() { return Settings.canDrawOverlays(MainActivity.this); }

        @JavascriptInterface public void requestOverlay() {
            ui.post(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName())));
                } catch (Throwable ignored) { }
            });
        }

        @JavascriptInterface public boolean wakeLaunch() {
            boolean w = wakeLaunch;
            wakeLaunch = false;
            return w;
        }

        /* ---- lembretes nativos ---- */
        @JavascriptInterface public void remindersSync(String json) {
            Reminders.sync(MainActivity.this, json);
            if (json != null && json.length() > 2) ui.post(() -> askNotif());
        }

        @JavascriptInterface public void requestNotif() {
            ui.post(() -> { notifAsked = false; askNotif(); });
        }

        @JavascriptInterface public String remindersFired() { return Reminders.takeFired(MainActivity.this); }

        /** v17: localização pelo Android; o resultado volta em __locResult(id, json). */
        @JavascriptInterface public void location(String id) {
            ui.post(() -> LocationTools.get(MainActivity.this, id, MainActivity.this::locOut));
        }


        /** v17: várias fotos da galeria (para o PDF); voltam uma a uma em __photoItem e no fim __photosDone. */
        @JavascriptInterface public void pickPhotos(int max) { ui.post(() -> startPickMany(max)); }

        /* ---- v18: realidade aumentada (ARCore) ---- */
        /** supported, notinstalled, unsupported, checking ou error. */
        @JavascriptInterface public String arCheck() {
            try {
                com.google.ar.core.ArCoreApk.Availability av = com.google.ar.core.ArCoreApk.getInstance().checkAvailability(MainActivity.this);
                if (av == com.google.ar.core.ArCoreApk.Availability.SUPPORTED_INSTALLED) return "supported";
                if (av == com.google.ar.core.ArCoreApk.Availability.SUPPORTED_NOT_INSTALLED || av == com.google.ar.core.ArCoreApk.Availability.SUPPORTED_APK_TOO_OLD) return "notinstalled";
                if (av == com.google.ar.core.ArCoreApk.Availability.UNSUPPORTED_DEVICE_NOT_CAPABLE) return "unsupported";
                if (av.isTransient()) return "checking";
                return "error";
            } catch (Throwable t) {
                return "error";
            }
        }

        @JavascriptInterface public void takePhoto() { ui.post(() -> startCamera()); }

        @JavascriptInterface public void pickPhoto() { ui.post(() -> startPick()); }

        @JavascriptInterface public void ocr(final String id, final String b64) { photoEx.execute(() -> runOcr(id, b64)); }


        /** Sensibilidade do reconhecimento (1..9): quanto tempo de silêncio espera antes de encerrar a fala. */
        @JavascriptInterface public void srConfig(int s) { srSens = Math.max(1, Math.min(9, s)); }
        @JavascriptInterface public void listen(final String lang, final boolean partial) { ui.post(() -> startSR(lang, partial)); }

        @JavascriptInterface public void stopListening() { ui.post(() -> { if (sr != null) sr.stopListening(); }); }

        @JavascriptInterface public void abortListening() {
            ui.post(() -> {
                if (sr != null) sr.cancel();
                js("window.__srEnd&&__srEnd()");
            });
        }

        @JavascriptInterface public void openExternal(final String url) { ui.post(() -> MainActivity.this.openExternal(url)); }

        @JavascriptInterface public boolean hasMic() { return MainActivity.this.hasMic(); }

        /** Salva um arquivo gerado pelo Gênesis em Downloads/Gênesis e devolve o caminho (ou "" se falhar). */
        @JavascriptInterface public String saveFile(String name, String mime, String b64) {
            try {
                byte[] data = Base64.decode(b64, Base64.DEFAULT);
                String safe = (name == null || name.isEmpty() ? "arquivo" : name).replaceAll("[\\\\/:*?\"<>|]", "_");
                String type = (mime == null || mime.isEmpty()) ? "application/octet-stream" : mime.split(";")[0].trim();
                /* o tipo precisa combinar com a extensão, senão o Android acrescenta ".txt" ou ".bin" ao nome */
                int dot = safe.lastIndexOf('.');
                if (dot > 0 && dot < safe.length() - 1) {
                    String known = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(safe.substring(dot + 1).toLowerCase(Locale.ROOT));
                    type = known != null ? known : "application/octet-stream";
                }
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, type);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Genesis");
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) return "";
                    try (OutputStream o = getContentResolver().openOutputStream(uri)) {
                        if (o == null) return "";
                        o.write(data);
                    }
                    return "Downloads/Genesis/" + safe;
                } else {
                    File dir = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Genesis");
                    if (!dir.exists()) dir.mkdirs();
                    File f = new File(dir, safe);
                    try (FileOutputStream o = new FileOutputStream(f)) { o.write(data); }
                    return f.getAbsolutePath();
                }
            } catch (Exception e) {
                return "";
            }
        }

        /** Lista os arquivos que o Gênesis salvou em Downloads/Gênesis: [{n,s,t,u,m}] (nome, tamanho, data, endereço, tipo). */
        @JavascriptInterface public String filesList() { return listFiles(); }

        @JavascriptInterface public void fileOpen(final String uri, final String mime) { ui.post(() -> openFile(uri, mime, false)); }

        @JavascriptInterface public void fileShare(final String uri, final String mime) { ui.post(() -> openFile(uri, mime, true)); }

        /* v20: perguntas em segundo plano e envio direto para um app */
        @JavascriptInterface public void bgCard(String mode, String text) { BgCard.show(MainActivity.this, mode == null ? "hide" : mode, text == null ? "" : text); }
        @JavascriptInterface public void bgOpen(final boolean listen) { ui.post(() -> openFromBg(MainActivity.this, listen)); }
        @JavascriptInterface public void bgConfig(boolean on) { bgAsk = on; }

        /* v21: impressora K1 / K1 Max na rede */
        @JavascriptInterface public void k1Find() { K1.find(MainActivity.this); }
        /** v22: procura o Gênesis PC na rede de casa (porta aberta); responde em __pcFound(lista). */
        @JavascriptInterface public void pcFind(int port) { LanScan.scan(port < 1 || port > 65535 ? 8765 : port, "__pcFound"); }

        /* ---------- v24: ARCore com profundidade como câmera do Gênesis ---------- */
        @JavascriptInterface public void arcStart(String opts) { ArDepth.start(MainActivity.this, opts); }
        @JavascriptInterface public void arcStop() { ArDepth.stop(); }

        /* ---------- v24: relógio inteligente (Bluetooth, frequência cardíaca) ---------- */
        @JavascriptInterface public void watchScan(final int ms) { withBle(() -> Watch.scan(MainActivity.this, ms)); }
        @JavascriptInterface public void watchConnect(final String addr) { withBle(() -> Watch.connect(MainActivity.this, addr)); }
        @JavascriptInterface public void watchDisconnect() { Watch.disconnect(); }

        /* ---------- v24: QR do Gênesis PC (leitor do Google, sem pedir a câmera ao app) ---------- */
        @JavascriptInterface public void qrScan() { ui.post(() -> scanQr()); }

        /* ---------- v24: tradução offline (câmera e texto) ---------- */
        @JavascriptInterface public void trCam(String id, String b64) { Translate24.camera(id, b64); }
        @JavascriptInterface public void trText(String id, String text, String from, String to) { Translate24.text(id, text, from, to); }
        @JavascriptInterface public void trDownload(String csv) { Translate24.download(csv); }

        /* ---------- v24: banco SQLite (memória com vetores e histórico do modo de combate) ---------- */
        @JavascriptInterface public String dbMemPut(String json) { return MemDb.get(MainActivity.this).memPut(json); }
        @JavascriptInterface public void dbMemDel(String id) { MemDb.get(MainActivity.this).memDel(id); }
        @JavascriptInterface public void dbMemWipe() { MemDb.get(MainActivity.this).memWipe(); }
        @JavascriptInterface public String dbMemAll() { return MemDb.get(MainActivity.this).memAll(); }
        @JavascriptInterface public String dbMemSearch(String vec, int k) { return MemDb.get(MainActivity.this).memSearch(vec, k); }
        @JavascriptInterface public void dbFightPut(String id, String json) { MemDb.get(MainActivity.this).fightPut(id, json); }
        @JavascriptInterface public String dbFightList(int n) { return MemDb.get(MainActivity.this).fightList(n); }

        /* ---------- v25: banco chave → valor e eventos de uso (SQLite do celular) ---------- */
        @JavascriptInterface public void dbKvPut(String k, String v) { MemDb.get(MainActivity.this).kvPut(k, v); }
        @JavascriptInterface public String dbKvGet(String k) { return MemDb.get(MainActivity.this).kvGet(k); }
        @JavascriptInterface public String dbKvList(String prefix) { return MemDb.get(MainActivity.this).kvList(prefix == null ? "" : prefix); }
        @JavascriptInterface public void evAdd(String k, String d) { MemDb.get(MainActivity.this).evAdd(k, d); }
        @JavascriptInterface public String evList(String since) { long s = 0; try { s = Long.parseLong(since); } catch (Throwable ignored) { } return MemDb.get(MainActivity.this).evList(s); }
        @JavascriptInterface public void evWipe() { MemDb.get(MainActivity.this).evWipe(); }

        /* ---------- v25: Voice Authorization (Wi-Fi, Bluetooth, dados, modo avião, localização, NFC) ---------- */
        @JavascriptInterface public String sysState() { return SysCtl.state(MainActivity.this); }
        @JavascriptInterface public void sysSet(String kind, boolean on, String id) { SysCtl.set(MainActivity.this, kind, on, id); }
        @JavascriptInterface public void sysAccessOpen() { SysCtl.openAccessSettings(MainActivity.this); }
        @JavascriptInterface public String sysShizukuAsk() { return SysCtl.shizukuAsk(MainActivity.this); }
        @JavascriptInterface public String thermal() { return SysCtl.thermal(MainActivity.this); }

        /* ---------- v25: Gênesis SLAM ---------- */
        @JavascriptInterface public String slamInfo() { return Slam.info(); }
        @JavascriptInterface public String slamMarkerPng() { return Slam.markerPng(); }

        /* ---------- v25: Gênesis Autonomy (organizar arquivos) ---------- */
        @JavascriptInterface public String filesMove(String uri, String sub) {
            try {
                String clean = sub == null ? "" : sub.replaceAll("[^\\p{L}\\p{N} _./-]", "").replace("..", "").replaceAll("^/+|/+$", "");
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Genesis" + (clean.isEmpty() ? "" : "/" + clean));
                int n = getContentResolver().update(Uri.parse(uri), v, null, null);
                return n > 0 ? "ok" : "erro: nada mudou";
            } catch (Throwable t) { return "erro: " + t.getMessage(); }
        }
        @JavascriptInterface public String filesAllStatus() { return Build.VERSION.SDK_INT >= 30 && Environment.isExternalStorageManager() ? "ok" : "no"; }
        @JavascriptInterface public void filesAllAsk() {
            try { startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getPackageName()))); }
            catch (Throwable t) { try { startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)); } catch (Throwable ignored) { } }
        }
        /** lista uma pasta (precisa do "Acesso a todos os arquivos"); caminho relativo ao armazenamento interno */
        @JavascriptInterface public String filesListDir(String rel) {
            org.json.JSONArray a = new org.json.JSONArray();
            try {
                if (!(Build.VERSION.SDK_INT >= 30 && Environment.isExternalStorageManager())) return "[]";
                File root = Environment.getExternalStorageDirectory(), d = new File(root, rel == null ? "" : rel.replace("..", ""));
                File[] L = d.listFiles();
                if (L != null) for (File f : L) { if (f.getName().startsWith(".")) continue; org.json.JSONObject o = new org.json.JSONObject(); o.put("n", f.getName()); o.put("d", f.isDirectory()); o.put("s", f.length()); o.put("t", f.lastModified()); a.put(o); if (a.length() >= 2000) break; }
            } catch (Throwable ignored) { }
            return a.toString();
        }
        @JavascriptInterface public String filesMoveAny(String rel, String toDir) {
            try {
                if (!(Build.VERSION.SDK_INT >= 30 && Environment.isExternalStorageManager())) return "erro: sem acesso";
                File root = Environment.getExternalStorageDirectory(), src = new File(root, rel.replace("..", "")), dd = new File(root, toDir.replace("..", ""));
                if (!src.exists()) return "erro: não existe";
                if (!dd.exists() && !dd.mkdirs()) return "erro: pasta";
                File dst = new File(dd, src.getName());
                for (int i = 2; dst.exists() && i < 100; i++) { String n = src.getName(); int p = n.lastIndexOf('.'); dst = new File(dd, (p > 0 ? n.substring(0, p) : n) + " (" + i + ")" + (p > 0 ? n.substring(p) : "")); }
                return src.renameTo(dst) ? "ok" : "erro: não moveu";
            } catch (Throwable t) { return "erro: " + t.getMessage(); }
        }
        @JavascriptInterface public void k1Connect(String host) { K1.connect(MainActivity.this, host); }
        @JavascriptInterface public void k1Disconnect() { K1.disconnect(); }
        @JavascriptInterface public boolean k1Set(String paramsJson) { return K1.set(paramsJson); }
        @JavascriptInterface public void k1CamStart(String host) { K1.camStart(host); }
        @JavascriptInterface public void k1CamStop() { K1.camStop(); }
        /* v21: mensagens recebidas (WhatsApp, Telegram, SMS...) */
        @JavascriptInterface public String notifList(String pkgs, double since) { return MediaListener.list(MainActivity.this, pkgs, (long) since); }
        @JavascriptInterface public void notifStore(boolean on) { MediaListener.setStore(MainActivity.this, on); }
        @JavascriptInterface public boolean notifAccess() { return MediaListener.enabled(MainActivity.this); }
        @JavascriptInterface public void notifAccessOpen() { ui.post(() -> tryStart(new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"))); }
        /* v21: navegador de modelos 3D, apps instalados, tela deitada (modo óculos) */
        @JavascriptInterface public void browse(final String url, final String title) {
            ui.post(() -> { try { startActivity(new Intent(MainActivity.this, BrowserActivity.class).putExtra(BrowserActivity.EXTRA_URL, url).putExtra(BrowserActivity.EXTRA_TITLE, title)); } catch (Throwable ignored) { } });
        }
        @JavascriptInterface public boolean pkgInstalled(String pkg) { try { return getPackageManager().getLaunchIntentForPackage(pkg) != null; } catch (Throwable t) { return false; } }
        @JavascriptInterface public void orient(final String mode) {
            ui.post(() -> {
                setRequestedOrientation("land".equals(mode) ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                if ("land".equals(mode)) getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        /** Miniatura de uma imagem salva; responde em __thumb(id, dataUrl). */
        @JavascriptInterface public void fileThumb(final String id, final String uri) { photoEx.execute(() -> thumb(id, uri)); }

        @JavascriptInterface public void requestMic() {
            ui.post(() -> requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC));
        }
    }

    /** v19: salva em Downloads/Gênesis (ou na galeria, em Imagens/Gênesis) e devolve {"p":..,"u":..}. */
    private String saveMedia(String name, String mime, String b64, boolean gallery) {
        try {
            byte[] data = Base64.decode(b64, Base64.DEFAULT);
            String safe = (name == null || name.isEmpty() ? "arquivo" : name).replaceAll("[\\\\/:*?\"<>|]", "_");
            String type = (mime == null || mime.isEmpty()) ? "application/octet-stream" : mime.split(";")[0].trim();
            int dot = safe.lastIndexOf('.');
            if (dot > 0 && dot < safe.length() - 1) {
                String known = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(safe.substring(dot + 1).toLowerCase(Locale.ROOT));
                if (known != null) type = known;
            }
            JSONObject r = new JSONObject();
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                v.put(MediaStore.MediaColumns.MIME_TYPE, type);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, (gallery ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS) + "/Genesis");
                Uri uri = getContentResolver().insert(gallery ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) return "";
                try (OutputStream o = getContentResolver().openOutputStream(uri)) {
                    if (o == null) return "";
                    o.write(data);
                }
                r.put("p", (gallery ? "Imagens/Genesis/" : "Downloads/Genesis/") + safe);
                r.put("u", uri.toString());
            } else {
                File dir = new File(getExternalFilesDir(gallery ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS), "Genesis");
                if (!dir.exists()) dir.mkdirs();
                File f = new File(dir, safe);
                try (FileOutputStream o = new FileOutputStream(f)) { o.write(data); }
                r.put("p", f.getAbsolutePath());
                r.put("u", Uri.fromFile(f).toString());
            }
            return r.toString();
        } catch (Exception e) {
            return "";
        }
    }

    /* ---------- arquivos gerados (Downloads/Gênesis) ---------- */
    private String listFiles() {
        JSONArray a = new JSONArray();
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                Uri col = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                String[] proj = {MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.SIZE,
                        MediaStore.MediaColumns.DATE_ADDED, MediaStore.MediaColumns.MIME_TYPE, MediaStore.MediaColumns.RELATIVE_PATH};
                String sel = MediaStore.MediaColumns.RELATIVE_PATH + " LIKE ?";
                String[] args = {Environment.DIRECTORY_DOWNLOADS + "/Genesis%"};
                try (Cursor c = getContentResolver().query(col, proj, sel, args, MediaStore.MediaColumns.DATE_ADDED + " DESC")) {
                    while (c != null && c.moveToNext() && a.length() < 500) {
                        JSONObject o = new JSONObject();
                        long id = c.getLong(0);
                        o.put("n", c.getString(1));
                        o.put("s", c.getLong(2));
                        o.put("t", c.getLong(3) * 1000L);
                        o.put("m", c.getString(4) == null ? "" : c.getString(4));
                        o.put("u", ContentUris.withAppendedId(col, id).toString());
                        o.put("p", c.getString(5) == null ? "" : c.getString(5)); /* v25: subpasta (organizar) */
                        a.put(o);
                    }
                }
            } else {
                File dir = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Genesis");
                File[] fs = dir.listFiles();
                if (fs != null) {
                    java.util.Arrays.sort(fs, (x, y) -> Long.compare(y.lastModified(), x.lastModified()));
                    for (File f : fs) {
                        if (!f.isFile()) continue;
                        JSONObject o = new JSONObject();
                        o.put("n", f.getName());
                        o.put("s", f.length());
                        o.put("t", f.lastModified());
                        o.put("m", "");
                        o.put("u", Uri.fromFile(f).toString());
                        a.put(o);
                    }
                }
            }
        } catch (Throwable t) {
            return "[]";
        }
        return a.toString();
    }

    private void openFile(String uri, String mime, boolean share) {
        try {
            Uri u = Uri.parse(uri);
            if ("file".equals(u.getScheme())) {
                js("window.toast&&toast('Neste Android, abra o arquivo pelo gerenciador de arquivos: ' + " + q(u.getPath()) + ",9000)");
                return;
            }
            String type = (mime == null || mime.isEmpty()) ? getContentResolver().getType(u) : mime;
            if (type == null || type.isEmpty()) type = "*/*";
            Intent i;
            if (share) {
                i = new Intent(Intent.ACTION_SEND);
                i.setType(type);
                i.putExtra(Intent.EXTRA_STREAM, u);
            } else {
                i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(u, type);
            }
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent ch = Intent.createChooser(i, share ? "Compartilhar com" : "Abrir com");
            ch.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(ch);
        } catch (Throwable t) {
            js("window.toast&&toast('Não encontrei um app para abrir este arquivo.')");
        }
    }

    private void thumb(String id, String uri) {
        try {
            Uri u = Uri.parse(uri);
            Bitmap b;
            if (Build.VERSION.SDK_INT >= 29 && !"file".equals(u.getScheme())) {
                b = getContentResolver().loadThumbnail(u, new Size(160, 160), null);
            } else {
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inSampleSize = 8;
                b = BitmapFactory.decodeFile(u.getPath(), o);
            }
            if (b == null) return;
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            b.compress(Bitmap.CompressFormat.JPEG, 70, out);
            String d = "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
            js("window.__thumb&&__thumb(" + q(id) + "," + q(d) + ")");
        } catch (Throwable ignored) { }
    }

    /* ---------- foto (câmera / galeria) e leitura de texto ---------- */
    private void photoEmpty() { js("window.__photoResult&&__photoResult('')"); }

    private void startCamera() {
        if (Build.VERSION.SDK_INT < 29) { startPick(); return; }
        /* v18: com a permissão de câmera no app (para o AR), o Android exige que ela esteja liberada para tirar foto */
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMPERM);
            return;
        }
        try {
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, "auren-" + System.currentTimeMillis() + ".jpg");
            v.put(MediaStore.MediaColumns.MIME_TYPE, "image/jpeg");
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Genesis");
            camUri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            if (camUri == null) { photoEmpty(); return; }
            Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            i.putExtra(MediaStore.EXTRA_OUTPUT, camUri);
            i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(i, REQ_CAM);
        } catch (Exception e) {
            deleteCam();
            photoEmpty();
        }
    }

    private void startPick() {
        try {
            Intent i = new Intent(Intent.ACTION_GET_CONTENT);
            i.setType("image/*");
            i.addCategory(Intent.CATEGORY_OPENABLE);
            startActivityForResult(i, REQ_PICK);
        } catch (Exception e) {
            photoEmpty();
        }
    }

    private void locOut(String id, String json) {
        js("window.__locResult&&__locResult(" + q(id) + "," + json + ")");
    }

    private void startPickMany(int max) {
        pickMax = Math.max(1, Math.min(40, max));
        try {
            Intent i = new Intent(Intent.ACTION_GET_CONTENT);
            i.setType("image/*");
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, pickMax > 1);
            startActivityForResult(Intent.createChooser(i, "Escolha as fotos"), REQ_PICKN);
        } catch (Exception e) {
            js("window.__photosDone&&__photosDone(0)");
        }
    }

    private void sendPhotos(final ArrayList<Uri> uris) {
        photoEx.execute(() -> {
            int n = 0;
            for (Uri u : uris) {
                if (n >= pickMax) break;
                try {
                    String b64 = PhoneTools.encodePhoto(MainActivity.this, u, 1600, 82);
                    js("window.__photoItem&&__photoItem(" + n + "," + q(b64) + ")");
                    n++;
                } catch (Throwable ignored) { }
            }
            js("window.__photosDone&&__photosDone(" + n + ")");
        });
    }

    private void deleteCam() {
        if (camUri != null) {
            try { getContentResolver().delete(camUri, null, null); } catch (Exception ignored) { }
            camUri = null;
        }
    }

    private void sendPhoto(final Uri uri, final boolean temp) {
        photoEx.execute(() -> {
            try {
                String b64 = PhoneTools.encodePhoto(MainActivity.this, uri);
                js("window.__photoResult&&__photoResult(" + q(b64) + ",'image/jpeg')");
            } catch (Throwable t) {
                photoEmpty();
            } finally {
                if (temp) {
                    try { getContentResolver().delete(uri, null, null); } catch (Exception ignored) { }
                }
            }
        });
    }

    private void runOcr(final String id, String b64) {
        try {
            byte[] raw = Base64.decode(b64, Base64.DEFAULT);
            Bitmap bmp = BitmapFactory.decodeByteArray(raw, 0, raw.length);
            if (bmp == null) { js("window.__ocrResult&&__ocrResult(" + q(id) + ",'')"); return; }
            TextRecognizer rec = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
            rec.process(InputImage.fromBitmap(bmp, 0))
                    .addOnSuccessListener(t -> js("window.__ocrResult&&__ocrResult(" + q(id) + "," + q(t.getText()) + ")"))
                    .addOnFailureListener(e -> js("window.__ocrResult&&__ocrResult(" + q(id) + ",'')"));
        } catch (Throwable t) {
            js("window.__ocrResult&&__ocrResult(" + q(id) + ",'')");
        }
    }

    /* ---------- Xiaomi / HyperOS ---------- */
    static boolean isXiaomi() {
        String m = (Build.MANUFACTURER + " " + Build.BRAND).toLowerCase(java.util.Locale.ROOT);
        return m.contains("xiaomi") || m.contains("redmi") || m.contains("poco");
    }

    /** "Exibir janelas pop-up em segundo plano" da Xiaomi: 1 = liberada, 0 = bloqueada, -1 = não deu para saber. */
    private int bgPopup() {
        if (!isXiaomi()) return -1;
        try {
            android.app.AppOpsManager ops = (android.app.AppOpsManager) getSystemService(Context.APP_OPS_SERVICE);
            java.lang.reflect.Method m = android.app.AppOpsManager.class.getMethod("checkOpNoThrow", int.class, int.class, String.class);
            int r = (Integer) m.invoke(ops, 10021, android.os.Process.myUid(), getPackageName());
            return r == android.app.AppOpsManager.MODE_ALLOWED ? 1 : 0;
        } catch (Throwable t) {
            return -1;
        }
    }

    private boolean tryStart(Intent i) {
        try { i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); return true; } catch (Throwable t) { return false; }
    }

    private void xiaomiPerms() {
        Intent a = new Intent("miui.intent.action.APP_PERM_EDITOR")
                .setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity")
                .putExtra("extra_pkgname", getPackageName());
        if (tryStart(a)) return;
        Intent b = new Intent("miui.intent.action.APP_PERM_EDITOR")
                .setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.AppPermissionsEditorActivity")
                .putExtra("extra_pkgname", getPackageName());
        if (tryStart(b)) return;
        tryStart(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
    }

    /* ---------- ciclo de vida ---------- */
    @Override
    protected void onStart() {
        super.onStart();
        visible = true;
        instance = this;
        if (WakeService.launchAt > 0) {
            WakeService.openedAfter = System.currentTimeMillis() - WakeService.launchAt;
            WakeService.launchAt = 0;
        }
        js("window.__appVis&&__appVis(true)");
        BgCard.hideNow();
        try { ((android.app.NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE)).cancel(12); } catch (Throwable ignored) { }
    }

    @Override
    protected void onStop() {
        visible = false;
        /* v24: o ARCore da câmera do Gênesis para quando o app sai da tela */
        ArDepth.stop();
        /* v28: a câmera só funciona com o app aberto (visão nativa); a interrupção por voz também para */
        NativeVision.stop();
        Barge.arm(false, "normal");
        /* tela apagada ou app minimizado: a animação do átomo para */
        js("window.__appVis&&__appVis(false)");
        /* saindo do app: a escuta em segundo plano volta a ouvir */
        if (WakeService.running) WakeService.setPaused(false);
        super.onStop();
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        if (i != null && i.getBooleanExtra("wake", false)) {
            WakeService.wakePending = false;
            wakeHit();
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (arLayer != null) arLayer.pauseApp();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (arLayer != null) {
            arLayer.resumeApp();
            /* a camada parou porque a câmera saiu (outro app): devolve a câmera ao HUD */
            if (!arLayer.isRunning() && web != null) web.setBackgroundColor(Color.parseColor("#06020f"));
        }
        if (pendingAr) { pendingAr = false; ui.postDelayed(MainActivity::arOpen, 600); }
        /* trazido para a frente sem o aviso "wake" (ex.: pela tarefa): mesmo assim começa a ouvir */
        if (WakeService.wakePending) {
            WakeService.wakePending = false;
            ui.postDelayed(this::wakeHit, 300);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        boolean ok = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (code == REQ_MIC) {
            if (pendingWebPerm != null) {
                boolean all = results.length > 0;
                for (int r : results) if (r != PackageManager.PERMISSION_GRANTED) all = false;
                if (all) pendingWebPerm.grant(pendingWebPerm.getResources());
                else pendingWebPerm.deny();
                pendingWebPerm = null;
            }
            js("window.__micPerm&&__micPerm(" + ok + ")");
        } else if (code == PhoneTools.REQ_CALL) {
            js("window.__callPerm&&__callPerm(" + ok + ")");
        } else if (code == PhoneTools.REQ_CONTACTS) {
            js("window.__contactsPerm&&__contactsPerm(" + ok + ")");
        } else if (code == DeviceTools.REQ_BT) {
            String pend = DeviceTools.pendingBt;
            DeviceTools.pendingBt = null;
            js("window.__btPerm&&__btPerm(" + ok + "," + q(pend) + ")");
        } else if (code == 31) {
            js("window.__stepsPerm&&__stepsPerm(" + ok + ")");
        } else if (code == REQ_CAMPERM) {
            if (ok) startCamera();
            else {
                js("window.toast&&toast('Sem a permissão da câmera não consigo tirar a foto. Libere em Configurações › Apps › Gênesis › Permissões.',8000)");
                photoEmpty();
            }
        } else if (code == LocationTools.REQ_LOC) {
            LocationTools.onPerm(this, results, this::locOut);
        } else if (code == REQ_BLE) {
            boolean all = results.length > 0;
            for (int r : results) if (r != PackageManager.PERMISSION_GRANTED) all = false;
            Runnable r = blePending;
            blePending = null;
            if (all && r != null) ui.post(r);
            else {
                js("window.__watchFound&&__watchFound('[]')");
                js("window.toast&&toast('Sem a permissão de Bluetooth não consigo achar o relógio. Libere em Configurações › Apps › Gênesis › Permissões › Dispositivos por perto.',9000)");
            }
        } else if (code == REQ_GEO && geoCb != null) {
            geoCb.invoke(geoOrigin, ok, false);
            geoCb = null;
        }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_FILE) {
            if (fileCb != null) {
                fileCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
                fileCb = null;
            }
            return;
        }
        if (req == REQ_CAM) {
            final Uri u = camUri;
            camUri = null;
            if (res == RESULT_OK && u != null) {
                sendPhoto(u, true);
            } else {
                if (u != null) { try { getContentResolver().delete(u, null, null); } catch (Exception ignored) { } }
                photoEmpty();
            }
            return;
        }
        if (req == REQ_PICKN) {
            ArrayList<Uri> l = new ArrayList<>();
            if (res == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    for (int k = 0; k < data.getClipData().getItemCount(); k++) {
                        Uri u = data.getClipData().getItemAt(k).getUri();
                        if (u != null) l.add(u);
                    }
                } else if (data.getData() != null) l.add(data.getData());
            }
            if (l.isEmpty()) js("window.__photosDone&&__photosDone(0)");
            else sendPhotos(l);
            return;
        }
        if (req == REQ_PICK) {
            Uri u = (res == RESULT_OK && data != null) ? data.getData() : null;
            if (u != null) sendPhoto(u, false); else photoEmpty();
            return;
        }
        super.onActivityResult(req, res, data);
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(window.__back?__back():false)", v -> {
            if ("true".equals(v)) return;
            if (web.canGoBack()) web.goBack();
            /* v20: o "voltar" só minimiza: o modelo 3D, a conversa e a escuta continuam como estavam */
            else moveTaskToBack(true);
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        if (ntts != null) ntts.shutdown();
        if (arLayer != null) { try { arLayer.stop("fim"); } catch (Throwable ignored) { } }
        ArDepth.stop();
        Watch.disconnect();
        if (instance == this) instance = null;
        photoEx.shutdownNow();
        httpEx.shutdownNow();
        if (sr != null) sr.destroy();
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
