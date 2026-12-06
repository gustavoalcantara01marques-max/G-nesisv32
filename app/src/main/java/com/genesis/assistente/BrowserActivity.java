package com.genesis.assistente;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * v21: navegador do Gênesis para os sites de modelos 3D (Thingiverse, MakerWorld, Creality Cloud).
 * Você escolhe o modelo e toca em baixar: o Gênesis pega o arquivo (com o seu login do site, que fica
 * guardado só aqui no celular), volta para a interface e abre o modelo já no modo de edição.
 */
public class BrowserActivity extends Activity {
    static final String EXTRA_URL = "url", EXTRA_TITLE = "title";
    private WebView web;
    private TextView status;
    private volatile boolean busy = false;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        float d = getResources().getDisplayMetrics().density;
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(0xFF061428);
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding((int) (12 * d), (int) (10 * d), (int) (12 * d), (int) (10 * d));
        bar.setBackgroundColor(0xFF0A2440);
        TextView close = new TextView(this);
        close.setText("✕  Voltar ao Gênesis");
        close.setTextColor(0xFF7FF3FF);
        close.setTextSize(15f);
        close.setOnClickListener(v -> finish());
        status = new TextView(this);
        status.setTextColor(0xFFE9FDFF);
        status.setTextSize(13f);
        status.setPadding((int) (14 * d), 0, 0, 0);
        String title = getIntent().getStringExtra(EXTRA_TITLE);
        status.setText(title == null ? "Escolha o modelo e toque em baixar" : title + " · escolha o modelo e toque em baixar");
        bar.addView(close);
        bar.addView(status, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        root.addView(bar, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportMultipleWindows(false);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                String u = req.getUrl().toString();
                if (looksLikeModel(u)) { grab(u, null, null); return true; }
                String sc = req.getUrl().getScheme();
                if (sc != null && !sc.startsWith("http")) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, req.getUrl()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Throwable ignored) { }
                    return true;
                }
                return false;
            }
        });
        web.setDownloadListener((url, ua, cd, mime, len) -> grab(url, cd, mime));
        root.addView(web, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);
        String url = getIntent().getStringExtra(EXTRA_URL);
        web.loadUrl(url == null ? "https://www.thingiverse.com" : url);
    }

    static boolean looksLikeModel(String u) {
        String p = Uri.parse(u).getPath();
        if (p == null) return false;
        p = p.toLowerCase(Locale.ROOT);
        return p.endsWith(".stl") || p.endsWith(".3mf") || p.endsWith(".obj") || p.endsWith(".glb");
    }

    private void say(final String t) { runOnUiThread(() -> status.setText(t)); }

    private void grab(final String url, final String cd, final String mime) {
        if (busy) return;
        busy = true;
        say("Baixando o modelo…");
        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                if (url.startsWith("blob:") || url.startsWith("data:")) throw new Exception("este site entregou o arquivo de um jeito que não consigo pegar; baixe pelo Chrome e diga “abra o modelo baixado”");
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setInstanceFollowRedirects(true);
                c.setConnectTimeout(15000);
                c.setReadTimeout(60000);
                String ck = CookieManager.getInstance().getCookie(url);
                if (ck != null) c.setRequestProperty("Cookie", ck);
                c.setRequestProperty("User-Agent", web.getSettings().getUserAgentString());
                int code = c.getResponseCode();
                if (code >= 400) throw new Exception("o site respondeu " + code + (code == 401 || code == 403 ? " (entre na sua conta do site e tente de novo)" : ""));
                String name = URLUtil.guessFileName(url, cd != null ? cd : c.getHeaderField("Content-Disposition"), mime != null ? mime : c.getContentType());
                name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
                File dir = new File(getCacheDir(), "dl");
                dir.mkdirs();
                File[] old = dir.listFiles();
                if (old != null) for (File f : old) f.delete();
                File out = new File(dir, name);
                long total = 0;
                try (InputStream in = c.getInputStream(); FileOutputStream fo = new FileOutputStream(out)) {
                    byte[] buf = new byte[65536];
                    int r;
                    while ((r = in.read(buf)) > 0) {
                        fo.write(buf, 0, r);
                        total += r;
                        if (total > 200L * 1024 * 1024) throw new Exception("arquivo grande demais (mais de 200 MB)");
                    }
                }
                /* zip com vários arquivos (Thingiverse "baixar tudo"): fica o modelo maior */
                if (name.toLowerCase(Locale.ROOT).endsWith(".zip")) out = pickFromZip(out, dir);
                final String fname = out.getName();
                MainActivity.jsStatic("window.__libDownloaded&&__libDownloaded(" + org.json.JSONObject.quote(fname) + "," + org.json.JSONObject.quote(url) + ")");
                runOnUiThread(this::finish);
            } catch (final Throwable t) {
                busy = false;
                say("Não consegui baixar: " + t.getMessage());
                MainActivity.jsStatic("window.__libFail&&__libFail(" + org.json.JSONObject.quote(String.valueOf(t.getMessage())) + ")");
            } finally {
                try { if (c != null) c.disconnect(); } catch (Throwable ignored) { }
            }
        }, "auren-dl").start();
    }

    private static File pickFromZip(File zip, File dir) throws Exception {
        File best = null;
        long bestSize = -1;
        int bestRank = 9;
        try (ZipInputStream z = new ZipInputStream(new java.io.FileInputStream(zip))) {
            ZipEntry e;
            while ((e = z.getNextEntry()) != null) {
                String n = e.getName().toLowerCase(Locale.ROOT);
                if (e.isDirectory() || n.contains("__macosx")) continue;
                int rank = n.endsWith(".3mf") ? 0 : n.endsWith(".stl") ? 1 : n.endsWith(".obj") ? 2 : n.endsWith(".glb") ? 3 : 9;
                if (rank == 9) continue;
                String base = new File(e.getName()).getName().replaceAll("[\\\\/:*?\"<>|]", "_");
                File f = new File(dir, base);
                long size = 0;
                try (FileOutputStream fo = new FileOutputStream(f)) {
                    byte[] buf = new byte[65536];
                    int r;
                    while ((r = z.read(buf)) > 0) { fo.write(buf, 0, r); size += r; if (size > 200L * 1024 * 1024) break; }
                }
                if (rank < bestRank || (rank == bestRank && size > bestSize)) { if (best != null && !best.equals(f)) best.delete(); best = f; bestSize = size; bestRank = rank; }
                else f.delete();
            }
        }
        if (best == null) throw new Exception("não achei STL, 3MF ou OBJ dentro do zip");
        zip.delete();
        return best;
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else finish();
    }

    @Override
    protected void onDestroy() {
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}
