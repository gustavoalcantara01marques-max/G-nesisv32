package com.genesis.assistente;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.util.Base64;

import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.common.model.DownloadConditions;
import com.google.mlkit.common.model.RemoteModelManager;
import com.google.mlkit.nl.languageid.LanguageIdentification;
import com.google.mlkit.nl.languageid.LanguageIdentifier;
import com.google.mlkit.nl.translate.TranslateLanguage;
import com.google.mlkit.nl.translate.TranslateRemoteModel;
import com.google.mlkit.nl.translate.Translation;
import com.google.mlkit.nl.translate.Translator;
import com.google.mlkit.nl.translate.TranslatorOptions;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;
import com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * v24: "traduza isso" pela câmera, sem internet (ML Kit no próprio celular).
 * Lê o texto com três leitores (latino, chinês e devanágari/híndi), escolhe o que leu mais, descobre o idioma
 * e traduz cada bloco para o português. Os pacotes de idioma (≈30 MB cada) são baixados uma vez.
 */
final class Translate24 {
    private Translate24() { }

    private static final ExecutorService ex = Executors.newSingleThreadExecutor();
    private static TextRecognizer latin, chinese, deva;
    private static LanguageIdentifier langId;

    private static void out(String id, JSONObject o) {
        MainActivity.jsStatic("window.__trResult&&__trResult(" + JSONObject.quote(id) + "," + JSONObject.quote(o.toString()) + ")");
    }

    private static int count(String s, int lo, int hi) {
        int n = 0;
        for (int i = 0; i < s.length(); i++) { char c = s.charAt(i); if (c >= lo && c <= hi) n++; }
        return n;
    }

    private static int score(String s, int kind) {
        if (s == null) return 0;
        if (kind == 1) return count(s, 0x4E00, 0x9FFF) * 2;
        if (kind == 2) return count(s, 0x0900, 0x097F) * 2;
        int n = 0;
        for (int i = 0; i < s.length(); i++) { char c = s.charAt(i); if (Character.isLetter(c) && c < 0x0250) n++; }
        return n;
    }

    private static String langOf(String text) throws Exception {
        if (langId == null) langId = LanguageIdentification.getClient();
        String l = Tasks.await(langId.identifyLanguage(text), 10, TimeUnit.SECONDS);
        return l == null ? "und" : l;
    }

    private static Translator translator(String from, String to) {
        String a = TranslateLanguage.fromLanguageTag(from), b = TranslateLanguage.fromLanguageTag(to);
        if (a == null || b == null || a.equals(b)) return null;
        return Translation.getClient(new TranslatorOptions.Builder().setSourceLanguage(a).setTargetLanguage(b).build());
    }

    /** idioma já baixado? (para avisar em vez de esperar um download longo sem internet) */
    private static boolean have(String lang) {
        try {
            if ("en".equals(lang)) return true;
            String t = TranslateLanguage.fromLanguageTag(lang);
            if (t == null) return false;
            return Tasks.await(RemoteModelManager.getInstance().isModelDownloaded(new TranslateRemoteModel.Builder(t).build()), 10, TimeUnit.SECONDS);
        } catch (Throwable e) {
            return false;
        }
    }

    private static String run(Translator tr, String text) throws Exception {
        Tasks.await(tr.downloadModelIfNeeded(new DownloadConditions.Builder().build()), 180, TimeUnit.SECONDS);
        return Tasks.await(tr.translate(text), 30, TimeUnit.SECONDS);
    }

    /** foto (JPEG em base64) → texto, idioma, blocos com posição e tradução */
    static void camera(final String id, final String b64) {
        ex.execute(() -> {
            JSONObject o = new JSONObject();
            try {
                byte[] raw = Base64.decode(b64, Base64.DEFAULT);
                Bitmap bmp = BitmapFactory.decodeByteArray(raw, 0, raw.length);
                if (bmp == null) { o.put("text", ""); out(id, o); return; }
                o.put("w", bmp.getWidth());
                o.put("h", bmp.getHeight());
                InputImage img = InputImage.fromBitmap(bmp, 0);
                if (latin == null) latin = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                if (chinese == null) chinese = TextRecognition.getClient(new ChineseTextRecognizerOptions.Builder().build());
                if (deva == null) deva = TextRecognition.getClient(new DevanagariTextRecognizerOptions.Builder().build());
                Task<Text> t0 = latin.process(img), t1 = chinese.process(img), t2 = deva.process(img);
                Text best = null;
                int bs = 0;
                Text[] all = new Text[3];
                try { all[0] = Tasks.await(t0, 20, TimeUnit.SECONDS); } catch (Throwable ignored) { }
                try { all[1] = Tasks.await(t1, 20, TimeUnit.SECONDS); } catch (Throwable ignored) { }
                try { all[2] = Tasks.await(t2, 20, TimeUnit.SECONDS); } catch (Throwable ignored) { }
                for (int k = 0; k < 3; k++) {
                    if (all[k] == null) continue;
                    int s = score(all[k].getText(), k);
                    if (s > bs) { bs = s; best = all[k]; }
                }
                String text = best == null ? "" : best.getText().trim();
                o.put("text", text);
                if (text.isEmpty()) { out(id, o); return; }
                String lang = langOf(text);
                if ("und".equals(lang) && best == all[1]) lang = "zh";
                if ("und".equals(lang) && best == all[2]) lang = "hi";
                o.put("lang", lang);
                if (lang.startsWith("pt")) { out(id, o); return; }
                Translator tr = translator(lang, "pt");
                if (tr == null) { out(id, o); return; }
                if ((!have(lang) || !have("pt")) && !MainActivity.online()) { o.put("need", true); out(id, o); return; }
                JSONArray blocks = new JSONArray();
                StringBuilder all2 = new StringBuilder();
                for (Text.TextBlock b : best.getTextBlocks()) {
                    String bt = b.getText().replace('\n', ' ').trim();
                    if (bt.isEmpty()) continue;
                    JSONObject j = new JSONObject();
                    Rect r = b.getBoundingBox();
                    if (r != null) j.put("box", new JSONArray().put(r.left).put(r.top).put(r.right).put(r.bottom));
                    else j.put("box", new JSONArray().put(0).put(0).put(0).put(0));
                    j.put("text", bt);
                    String t = run(tr, bt);
                    j.put("tr", t);
                    blocks.put(j);
                    if (all2.length() > 0) all2.append(' ');
                    all2.append(t);
                }
                tr.close();
                o.put("blocks", blocks);
                o.put("tr", all2.toString());
            } catch (Throwable t) {
                try { o.put("err", String.valueOf(t.getMessage())); } catch (Throwable ignored) { }
            }
            out(id, o);
        });
    }

    /** texto ditado: de (ou "auto") → para */
    static void text(final String id, final String text, final String from, final String to) {
        ex.execute(() -> {
            JSONObject o = new JSONObject();
            try {
                String src = "auto".equals(from) ? langOf(text) : from;
                o.put("lang", src);
                Translator tr = translator(src, to);
                if (tr == null) { out(id, o); return; }
                if ((!have(src) || !have(to)) && !MainActivity.online()) { o.put("need", true); out(id, o); return; }
                o.put("tr", run(tr, text));
                tr.close();
            } catch (Throwable t) {
                try { o.put("err", String.valueOf(t.getMessage())); } catch (Throwable ignored) { }
            }
            out(id, o);
        });
    }

    /** baixa os pacotes (português + os idiomas pedidos) */
    static void download(final String csv) {
        ex.execute(() -> {
            JSONArray ok = new JSONArray(), fail = new JSONArray();
            List<String> L = new ArrayList<>();
            L.add("pt");
            for (String s : String.valueOf(csv).split(",")) { s = s.trim().toLowerCase(Locale.ROOT); if (!s.isEmpty() && !L.contains(s)) L.add(s); }
            RemoteModelManager mm = RemoteModelManager.getInstance();
            for (String l : L) {
                String t = TranslateLanguage.fromLanguageTag(l);
                if (t == null) { fail.put(l); continue; }
                try {
                    Tasks.await(mm.download(new TranslateRemoteModel.Builder(t).build(), new DownloadConditions.Builder().build()), 300, TimeUnit.SECONDS);
                    if (!"pt".equals(l)) ok.put(l);
                } catch (Throwable e) {
                    if (!"pt".equals(l)) fail.put(l);
                }
                try {
                    JSONObject p = new JSONObject();
                    p.put("at", l);
                    MainActivity.jsStatic("window.__trDl&&__trDl(" + JSONObject.quote(p.toString()) + ")");
                } catch (Throwable ignored) { }
            }
            try {
                JSONObject o = new JSONObject();
                o.put("done", true);
                o.put("ok", ok);
                o.put("fail", fail);
                MainActivity.jsStatic("window.__trDl&&__trDl(" + JSONObject.quote(o.toString()) + ")");
            } catch (Throwable ignored) { }
        });
    }
}
