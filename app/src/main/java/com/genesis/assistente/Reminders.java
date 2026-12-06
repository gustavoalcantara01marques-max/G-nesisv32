package com.genesis.assistente;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Lembretes nativos: o Android agenda e toca mesmo com o Gênesis fechado.
 * A interface manda a lista inteira sempre que ela muda (sync).
 */
final class Reminders {
    static final String PREF = "auren_lembretes";
    static final String CH = "auren_lembretes";

    private Reminders() { }

    private static SharedPreferences sp(Context c) { return c.getSharedPreferences(PREF, Context.MODE_PRIVATE); }

    static PendingIntent pending(Context c, String id, String label) {
        Intent i = new Intent(c, ReminderReceiver.class)
                .setAction("com.genesis.assistente.LEMBRETE." + id)
                .putExtra("id", id)
                .putExtra("label", label == null ? "" : label);
        return PendingIntent.getBroadcast(c, id.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Substitui todos os lembretes agendados pela lista recebida: [{id, at, label}]. */
    static synchronized void sync(Context c, String json) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        try {
            JSONArray old = new JSONArray(sp(c).getString("lista", "[]"));
            for (int i = 0; i < old.length(); i++) {
                JSONObject o = old.getJSONObject(i);
                am.cancel(pending(c, o.optString("id"), o.optString("label")));
            }
        } catch (Throwable ignored) { }
        sp(c).edit().putString("lista", json == null ? "[]" : json).apply();
        scheduleAll(c);
    }

    static synchronized void scheduleAll(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        long now = System.currentTimeMillis();
        try {
            JSONArray a = new JSONArray(sp(c).getString("lista", "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                long at = o.optLong("at", 0);
                if (at <= now) continue;
                PendingIntent pi = pending(c, o.optString("id"), o.optString("label"));
                if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                } else {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                }
            }
        } catch (Throwable ignored) { }
    }

    static synchronized void markFired(Context c, String id) {
        try {
            JSONArray f = new JSONArray(sp(c).getString("disparados", "[]"));
            f.put(id);
            sp(c).edit().putString("disparados", f.toString()).apply();
        } catch (Throwable ignored) { }
    }

    /** Devolve (e limpa) os lembretes que já tocaram com o app fechado. */
    static synchronized String takeFired(Context c) {
        String f = sp(c).getString("disparados", "[]");
        sp(c).edit().putString("disparados", "[]").apply();
        return f;
    }

    static void notify(Context c, String id, String label) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CH, "Lembretes do Gênesis", NotificationManager.IMPORTANCE_HIGH);
            ch.enableVibration(true);
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, id.hashCode(), open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String text = (label == null || label.isEmpty()) ? "Seu temporizador terminou." : label;
        Notification n = new Notification.Builder(c, CH)
                .setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle("Gênesis — lembrete")
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setCategory(Notification.CATEGORY_REMINDER)
                .setContentIntent(pi)
                .setAutoCancel(true)
                .build();
        nm.notify(id.hashCode(), n);
    }
}
