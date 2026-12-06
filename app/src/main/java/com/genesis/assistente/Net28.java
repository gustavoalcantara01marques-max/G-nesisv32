package com.genesis.assistente;

import android.net.Uri;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;

/**
 * v28: leitura por faixa de bytes (HTTP Range) para os prédios do Overture Maps na cidade 3D. A página pede
 * /nx/range?u=URL&s=início&n=tamanho (ou /nx/get?u=URL) no próprio endereço do app, então não depende das regras
 * de CORS do servidor. Só aceita os endereços do Overture (https); não é um proxy aberto.
 */
final class Net28 {
    private Net28() { }

    private static final String[] HOSTS = {"overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com", "overturemaps-extras-us-west-2.s3.amazonaws.com", "stac.overturemaps.org"};
    private static final int MAX = 16 * 1024 * 1024;

    static boolean allowed(String u) {
        try {
            URL x = new URL(u);
            if (!"https".equals(x.getProtocol())) return false;
            for (String h : HOSTS) if (h.equalsIgnoreCase(x.getHost())) return true;
        } catch (Throwable ignored) { }
        return false;
    }

    static WebResourceResponse serve(Uri req) {
        Map<String, String> hd = new HashMap<>();
        hd.put("Cache-Control", "no-store");
        String u = req.getQueryParameter("u");
        if (u == null || !allowed(u)) return err(403, "endereço não permitido", hd);
        boolean range = "/nx/range".equals(req.getPath());
        long s = 0, n = 0;
        try {
            if (range) { s = Long.parseLong(req.getQueryParameter("s")); n = Long.parseLong(req.getQueryParameter("n")); }
        } catch (Throwable e) { return err(400, "faixa inválida", hd); }
        if (range && (s < 0 || n <= 0 || n > MAX)) return err(400, "faixa inválida", hd);
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(u).openConnection();
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            c.setInstanceFollowRedirects(true);
            if (range) c.setRequestProperty("Range", "bytes=" + s + "-" + (s + n - 1));
            int st = c.getResponseCode();
            if (st != 200 && st != 206) return err(st, "HTTP " + st, hd);
            ByteArrayOutputStream bo = new ByteArrayOutputStream((int) Math.min(n > 0 ? n : 65536, MAX));
            byte[] b = new byte[65536];
            int k;
            long tot = 0, cap = range ? n : MAX;
            try (InputStream in = c.getInputStream()) {
                while ((k = in.read(b)) > 0) {
                    /* servidor sem suporte a faixa (200 com o arquivo todo): corta só o pedaço pedido */
                    if (range && st == 200) {
                        long from = Math.max(0, s - tot), to = Math.min(k, s + n - tot);
                        if (to > from) bo.write(b, (int) from, (int) (to - from));
                        tot += k;
                        if (tot >= s + n) break;
                        continue;
                    }
                    bo.write(b, 0, k);
                    tot += k;
                    if (tot > cap) break;
                }
            }
            return new WebResourceResponse(range ? "application/octet-stream" : "application/json", null, range ? 206 : 200, "OK", hd, new ByteArrayInputStream(bo.toByteArray()));
        } catch (Throwable e) {
            return err(502, "sem conexão", hd);
        } finally {
            if (c != null) { try { c.disconnect(); } catch (Throwable ignored) { } }
        }
    }

    private static WebResourceResponse err(int code, String why, Map<String, String> hd) {
        /* o motivo vai no corpo: a "frase" do status só aceita ASCII */
        return new WebResourceResponse("text/plain", "utf-8", code < 100 || code > 599 ? 502 : code, "Error", hd, new ByteArrayInputStream(why.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    }
}
