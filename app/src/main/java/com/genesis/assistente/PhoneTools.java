package com.genesis.assistente;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;
import android.provider.AlarmClock;
import android.provider.ContactsContract;
import android.util.Base64;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.text.Normalizer;
import java.util.List;
import java.util.Locale;

/** Ações do celular pedidas por voz (abrir app, ligar, alarme, timer, mapa) e tratamento de foto. */
final class PhoneTools {
    static final int REQ_CONTACTS = 4;

    private PhoneTools() { }

    static String res(boolean ok, String msg) {
        return "{\"ok\":" + ok + ",\"msg\":" + JSONObject.quote(msg == null ? "" : msg) + "}";
    }

    static String norm(String s) {
        if (s == null) return "";
        String n = Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        return n.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9 ]", " ").replaceAll("\\s+", " ").trim();
    }

    static String dispatch(Activity a, String action, String arg) {
        try {
            switch (action) {
                case "app": return openApp(a, arg);
                case "call": return dial(a, arg);
                /* v32: ligações por voz, sem tocar na tela */
                case "find": return find(a, arg);
                case "callnow": return callNow(a, arg);
                case "wacall": return waCall(a, arg, false);
                case "wavideo": return waCall(a, arg, true);
                case "alarm": return alarm(a, arg);
                case "timer": return timer(a, arg);
                case "route": return route(a, arg, true);
                case "map": return route(a, arg, false);
                default: return res(false, "acao");
            }
        } catch (Throwable t) {
            return res(false, "erro");
        }
    }

    private static void start(final Activity a, final Intent it) {
        a.runOnUiThread(() -> {
            try {
                a.startActivity(it);
            } catch (Throwable ignored) { }
        });
    }

    /* ---------- abrir aplicativo (aceita vários nomes separados por | ) ---------- */
    static String openApp(Activity a, String names) {
        PackageManager pm = a.getPackageManager();
        Intent main = new Intent(Intent.ACTION_MAIN);
        main.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> list = pm.queryIntentActivities(main, 0);
        for (String cand : names.split("\\|")) {
            String c = norm(cand);
            if (c.isEmpty()) continue;
            ResolveInfo best = null;
            int bestScore = 0;
            for (ResolveInfo ri : list) {
                String label = norm(String.valueOf(ri.loadLabel(pm)));
                int s = 0;
                if (label.equals(c)) s = 100;
                else if (label.startsWith(c)) s = 80;
                else if (label.contains(c)) s = 60;
                else if (label.length() >= 4 && c.contains(label)) s = 40;
                if (s > bestScore) { bestScore = s; best = ri; }
            }
            if (best != null) {
                Intent it = pm.getLaunchIntentForPackage(best.activityInfo.packageName);
                if (it != null) {
                    it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    start(a, it);
                    return res(true, String.valueOf(best.loadLabel(pm)));
                }
            }
        }
        return res(false, "notfound");
    }

    /* ---------- ligar (abre o discador; você toca em ligar) ---------- */
    static final int REQ_CALL = 32;

    /** v32: acha o contato (nome → número) sem abrir nada. {"ok","name","number","n"} (n = quantos números esse contato tem) */
    static String find(final Activity a, String who) {
        String[] r = lookup(a, who);
        if (r == null) return res(false, "perm");
        if (r[1] == null) return res(false, "nocontact");
        try {
            return new org.json.JSONObject().put("ok", true).put("name", r[0]).put("number", r[1]).put("n", Integer.parseInt(r[2])).toString();
        } catch (Throwable t) { return res(false, "erro"); }
    }

    /** {nome, número, quantos números} ou null sem permissão. Número digitado também vale. */
    static String[] lookup(final Activity a, String who) {
        if (who.matches("[0-9+()\\-\\s.]+") && who.replaceAll("\\D", "").length() >= 8) return new String[]{who, who.replaceAll("[^0-9+]", ""), "1"};
        if (a.checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
            a.runOnUiThread(() -> a.requestPermissions(new String[]{Manifest.permission.READ_CONTACTS}, REQ_CONTACTS));
            return null;
        }
        String q = norm(who);
        int bestScore = 0, count = 0;
        String number = null, name = who;
        Cursor c = a.getContentResolver().query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
            new String[]{ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER}, null, null, null);
        if (c != null) {
            try {
                while (c.moveToNext()) {
                    String n = norm(c.getString(0));
                    int s = 0;
                    if (n.equals(q)) s = 100;
                    else if (n.startsWith(q)) s = 80;
                    else if ((" " + n + " ").contains(" " + q + " ")) s = 70;
                    else if (n.contains(q)) s = 60;
                    if (s > bestScore) { bestScore = s; number = c.getString(1); name = c.getString(0); count = 1; }
                    else if (s > 0 && s == bestScore && c.getString(0).equals(name)) count++;
                }
            } finally { c.close(); }
        }
        return new String[]{name, number, String.valueOf(Math.max(1, count))};
    }

    /** v32: liga DIRETO (crédito do chip), depois da confirmação por voz na página. */
    static String callNow(final Activity a, String number) {
        String num = number.replaceAll("[^0-9+*#]", "");
        if (num.length() < 3) return res(false, "numero");
        if (a.checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
            a.runOnUiThread(() -> a.requestPermissions(new String[]{Manifest.permission.CALL_PHONE}, REQ_CALL));
            return res(false, "perm-ligar");
        }
        Intent it = new Intent(Intent.ACTION_CALL, Uri.parse("tel:" + Uri.encode(num)));
        it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        start(a, it);
        return res(true, num);
    }

    /** Número no formato do WhatsApp (DDI 55 quando falta). */
    static String intl(String number) {
        String d = number.replaceAll("\\D", "");
        if (number.trim().startsWith("+")) return d;
        if (d.startsWith("00")) return d.substring(2);
        if (d.startsWith("0")) d = d.replaceFirst("^0+", "");
        if (d.length() == 10 || d.length() == 11) return "55" + d;
        return d;
    }

    /** v32: ligação no WhatsApp: abre a conversa e a Acessibilidade toca no botão de ligar (voz ou vídeo). */
    static String waCall(final Activity a, String number, boolean video) {
        String pkg = null;
        for (String p : new String[]{"com.whatsapp", "com.whatsapp.w4b"}) {
            try { a.getPackageManager().getPackageInfo(p, 0); pkg = p; break; } catch (Throwable ignored) { }
        }
        if (pkg == null) return res(false, "sem-whatsapp");
        if (!AurenAccess.on()) return res(false, "acess");
        String n = intl(number);
        if (n.length() < 8) return res(false, "numero");
        Intent it = new Intent(Intent.ACTION_VIEW, Uri.parse("https://api.whatsapp.com/send?phone=" + n));
        it.setPackage(pkg);
        it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        start(a, it);
        AurenAccess.startWaCall(video, 15000);
        return res(true, n);
    }

    static String dial(final Activity a, String who) {
        String number = null;
        String name = who;
        if (who.matches("[0-9+()\\-\\s.]+") && who.replaceAll("\\D", "").length() >= 8) {
            number = who.replaceAll("[^0-9+]", "");
        } else {
            if (a.checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
                a.runOnUiThread(() -> a.requestPermissions(new String[]{Manifest.permission.READ_CONTACTS}, REQ_CONTACTS));
                return res(false, "perm");
            }
            String q = norm(who);
            int bestScore = 0;
            Cursor c = a.getContentResolver().query(
                    ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                    new String[]{ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER},
                    null, null, null);
            if (c != null) {
                try {
                    while (c.moveToNext()) {
                        String n = norm(c.getString(0));
                        int s = 0;
                        if (n.equals(q)) s = 100;
                        else if (n.startsWith(q)) s = 80;
                        else if ((" " + n + " ").contains(" " + q + " ")) s = 70;
                        else if (n.contains(q)) s = 60;
                        if (s > bestScore) {
                            bestScore = s;
                            number = c.getString(1);
                            name = c.getString(0);
                        }
                    }
                } finally {
                    c.close();
                }
            }
        }
        if (number == null) return res(false, "nocontact");
        start(a, new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(number))));
        return res(true, name);
    }

    /* ---------- alarme e temporizador do relógio do Android ---------- */
    static String alarm(Activity a, String hm) {
        String[] p = hm.split(":");
        int h = Integer.parseInt(p[0].trim());
        int m = Integer.parseInt(p[1].trim());
        Intent it = new Intent(AlarmClock.ACTION_SET_ALARM);
        it.putExtra(AlarmClock.EXTRA_HOUR, h);
        it.putExtra(AlarmClock.EXTRA_MINUTES, m);
        it.putExtra(AlarmClock.EXTRA_MESSAGE, "Gênesis");
        it.putExtra(AlarmClock.EXTRA_SKIP_UI, true);
        if (it.resolveActivity(a.getPackageManager()) == null) return res(false, "noapp");
        start(a, it);
        return res(true, "");
    }

    static String timer(Activity a, String seconds) {
        int sec = Math.max(1, Math.min(86400, Integer.parseInt(seconds.trim())));
        Intent it = new Intent(AlarmClock.ACTION_SET_TIMER);
        it.putExtra(AlarmClock.EXTRA_LENGTH, sec);
        it.putExtra(AlarmClock.EXTRA_MESSAGE, "Gênesis");
        it.putExtra(AlarmClock.EXTRA_SKIP_UI, true);
        if (it.resolveActivity(a.getPackageManager()) == null) return res(false, "noapp");
        start(a, it);
        return res(true, "");
    }

    /* ---------- mapa e rota ---------- */
    static String route(Activity a, String dest, boolean navigate) {
        String enc = Uri.encode(dest);
        Intent it;
        if (navigate) {
            it = new Intent(Intent.ACTION_VIEW, Uri.parse("google.navigation:q=" + enc));
            it.setPackage("com.google.android.apps.maps");
        } else {
            it = new Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + enc));
        }
        it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (it.resolveActivity(a.getPackageManager()) == null) {
            it = new Intent(Intent.ACTION_VIEW, Uri.parse(navigate
                    ? "https://www.google.com/maps/dir/?api=1&destination=" + enc
                    : "https://www.google.com/maps/search/?api=1&query=" + enc));
            it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        }
        start(a, it);
        return res(true, dest);
    }

    /* ---------- foto: lê, endireita, reduz e devolve em base64 (JPEG) ---------- */
    static String encodePhoto(Activity a, Uri uri) throws Exception { return encodePhoto(a, uri, 1024, 80); }

    /** v17: tamanho máximo e qualidade escolhidos por quem chama (o PDF usa fotos maiores). */
    static String encodePhoto(Activity a, Uri uri, int maxSide, int quality) throws Exception {
        int rot = 0;
        try (InputStream in = a.getContentResolver().openInputStream(uri)) {
            ExifInterface ex = new ExifInterface(in);
            int o = ex.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
            if (o == ExifInterface.ORIENTATION_ROTATE_90) rot = 90;
            else if (o == ExifInterface.ORIENTATION_ROTATE_180) rot = 180;
            else if (o == ExifInterface.ORIENTATION_ROTATE_270) rot = 270;
        } catch (Exception ignored) { }

        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        try (InputStream in = a.getContentResolver().openInputStream(uri)) {
            BitmapFactory.decodeStream(in, null, bounds);
        }
        int big = Math.max(bounds.outWidth, bounds.outHeight);
        int sample = 1;
        while (big / sample > Math.max(2048, maxSide * 2)) sample *= 2;

        BitmapFactory.Options opt = new BitmapFactory.Options();
        opt.inSampleSize = sample;
        Bitmap bmp;
        try (InputStream in = a.getContentResolver().openInputStream(uri)) {
            bmp = BitmapFactory.decodeStream(in, null, opt);
        }
        if (bmp == null) throw new Exception("imagem inválida");
        if (rot != 0) {
            Matrix mx = new Matrix();
            mx.postRotate(rot);
            Bitmap r = Bitmap.createBitmap(bmp, 0, 0, bmp.getWidth(), bmp.getHeight(), mx, true);
            bmp.recycle();
            bmp = r;
        }
        int w = bmp.getWidth(), h = bmp.getHeight();
        float sc = (float) maxSide / Math.max(w, h);
        if (sc < 1f) {
            Bitmap s2 = Bitmap.createScaledBitmap(bmp, Math.round(w * sc), Math.round(h * sc), true);
            bmp.recycle();
            bmp = s2;
        }
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        bmp.compress(Bitmap.CompressFormat.JPEG, quality, bo);
        bmp.recycle();
        return Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
    }
}
