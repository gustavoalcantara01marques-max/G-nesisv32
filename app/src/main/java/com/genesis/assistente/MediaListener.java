package com.genesis.assistente;

import android.content.ComponentName;
import android.content.Context;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.app.Notification;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.Parcelable;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;

/**
 * "Acesso a notificações" do Gênesis.
 * 1) Deixa o Gênesis falar com o player de música aberto (Spotify, YouTube Music...).
 * 2) v21: guarda no próprio celular, por 2 dias, as mensagens que chegam do WhatsApp, Telegram, SMS e afins,
 *    para responder "o que chegou no WhatsApp?". Nada sai do aparelho além do resumo pedido.
 *    Desliga em ⚙ (então nada é guardado e o que estava guardado é apagado).
 */
public class MediaListener extends NotificationListenerService {

    static boolean enabled(Context c) {
        try {
            String s = Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners");
            return s != null && s.contains(c.getPackageName() + "/");
        } catch (Throwable t) {
            return false;
        }
    }

    /** Sessão de mídia ativa do app (pkg) ou, se pkg for null, a primeira ativa. */
    static MediaController controller(Context c, String pkg) {
        if (!enabled(c)) return null;
        try {
            MediaSessionManager m = (MediaSessionManager) c.getSystemService(Context.MEDIA_SESSION_SERVICE);
            if (m == null) return null;
            List<MediaController> l = m.getActiveSessions(new ComponentName(c, MediaListener.class));
            if (l == null) return null;
            for (MediaController mc : l) {
                if (pkg == null || pkg.equals(mc.getPackageName())) return mc;
            }
        } catch (Throwable ignored) { }
        return null;
    }

    static boolean playing(MediaController mc) {
        try {
            PlaybackState st = mc.getPlaybackState();
            return st != null && st.getState() == PlaybackState.STATE_PLAYING;
        } catch (Throwable t) {
            return false;
        }
    }

    /* ---------- v21: mensagens recebidas ---------- */
    static final String[] MSG_APPS = {"com.whatsapp", "com.whatsapp.w4b", "org.telegram.messenger", "org.thunderdog.challegram",
            "com.instagram.android", "com.facebook.orca", "com.google.android.apps.messaging", "com.android.mms",
            "com.samsung.android.messaging", "com.google.android.gm", "com.discord", "com.microsoft.teams", "com.slack"};
    private static final String PREF = "auren_msgs";
    private static final long KEEP_MS = 48L * 3600 * 1000;

    static boolean isMsgApp(String pkg) { for (String p : MSG_APPS) if (p.equals(pkg)) return true; return false; }
    static boolean storeOn(Context c) { return c.getSharedPreferences(PREF, MODE_PRIVATE).getBoolean("on", true); }
    static void setStore(Context c, boolean on) {
        SharedPreferences.Editor e = c.getSharedPreferences(PREF, MODE_PRIVATE).edit().putBoolean("on", on);
        if (!on) e.remove("list");
        e.apply();
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (sbn == null || !isMsgApp(sbn.getPackageName()) || !storeOn(this)) return;
            Notification n = sbn.getNotification();
            if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            Bundle x = n.extras;
            if (x == null) return;
            String title = str(x.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE));
            if (title.isEmpty()) title = str(x.getCharSequence(Notification.EXTRA_TITLE));
            JSONArray add = new JSONArray();
            Parcelable[] ms = x.getParcelableArray(Notification.EXTRA_MESSAGES);
            if (ms != null && ms.length > 0) {
                for (Parcelable p : ms) {
                    if (!(p instanceof Bundle)) continue;
                    Bundle b = (Bundle) p;
                    String text = str(b.getCharSequence("text"));
                    if (text.isEmpty()) continue;
                    String from = str(b.getCharSequence("sender"));
                    Object person = b.get("sender_person");
                    if (from.isEmpty() && android.os.Build.VERSION.SDK_INT >= 28 && person instanceof android.app.Person) from = str(((android.app.Person) person).getName());
                    long t = b.getLong("time", sbn.getPostTime());
                    add.put(item(sbn.getPackageName(), title, from.isEmpty() ? title : from, text, t));
                }
            } else {
                String text = str(x.getCharSequence(Notification.EXTRA_BIG_TEXT));
                if (text.isEmpty()) text = str(x.getCharSequence(Notification.EXTRA_TEXT));
                if (text.isEmpty()) return;
                add.put(item(sbn.getPackageName(), title, title, text, sbn.getPostTime()));
            }
            merge(this, add);
        } catch (Throwable ignored) { }
    }

    private static String str(CharSequence c) { return c == null ? "" : c.toString().trim(); }

    private static JSONObject item(String pkg, String chat, String from, String text, long t) throws Exception {
        return new JSONObject().put("app", pkg).put("chat", chat).put("from", from).put("text", text.length() > 1200 ? text.substring(0, 1200) : text).put("t", t);
    }

    private static synchronized void merge(Context c, JSONArray add) throws Exception {
        SharedPreferences sp = c.getSharedPreferences(PREF, MODE_PRIVATE);
        JSONArray cur = new JSONArray(sp.getString("list", "[]"));
        long now = System.currentTimeMillis();
        JSONArray out = new JSONArray();
        java.util.HashSet<String> seen = new java.util.HashSet<>();
        for (int i = 0; i < cur.length(); i++) {
            JSONObject o = cur.getJSONObject(i);
            if (now - o.optLong("t") > KEEP_MS) continue;
            String k = o.optString("app") + "|" + o.optString("from") + "|" + o.optString("text") + "|" + (o.optLong("t") / 60000);
            if (seen.add(k)) out.put(o);
        }
        for (int i = 0; i < add.length(); i++) {
            JSONObject o = add.getJSONObject(i);
            String k = o.optString("app") + "|" + o.optString("from") + "|" + o.optString("text") + "|" + (o.optLong("t") / 60000);
            if (seen.add(k)) out.put(o);
        }
        JSONArray trimmed = new JSONArray();
        for (int i = Math.max(0, out.length() - 400); i < out.length(); i++) trimmed.put(out.get(i));
        sp.edit().putString("list", trimmed.toString()).apply();
    }

    /** mensagens guardadas, filtradas por apps (lista separada por vírgula, vazio = todos) e desde (ms) */
    static String list(Context c, String pkgs, long since) {
        try {
            JSONArray cur = new JSONArray(c.getSharedPreferences(PREF, MODE_PRIVATE).getString("list", "[]"));
            JSONArray out = new JSONArray();
            String f = pkgs == null ? "" : "," + pkgs + ",";
            for (int i = 0; i < cur.length(); i++) {
                JSONObject o = cur.getJSONObject(i);
                if (o.optLong("t") < since) continue;
                if (f.length() > 2 && !f.contains("," + o.optString("app") + ",")) continue;
                out.put(o);
            }
            return out.toString();
        } catch (Throwable t) { return "[]"; }
    }
}
