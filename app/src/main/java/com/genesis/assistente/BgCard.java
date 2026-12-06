package com.genesis.assistente;

import android.content.Context;
import android.content.Intent;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.TextView;

/**
 * v20: cartão do Gênesis sobre os outros apps, para perguntas em segundo plano.
 * Mostra "Pode falar…", a pergunta e a resposta, e some sozinho. Tocar nele abre o Gênesis.
 */
final class BgCard {
    private BgCard() { }

    private static final Handler H = new Handler(Looper.getMainLooper());
    private static TextView view;
    private static Context app;
    private static final Runnable HIDE = BgCard::hideNow;

    static boolean can(Context c) { return Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(c); }

    static void show(final Context c, final String mode, final String text) {
        H.post(() -> {
            if ("hide".equals(mode)) { hideNow(); return; }
            if (!can(c)) return;
            app = c.getApplicationContext();
            String label;
            switch (mode) {
                case "listen": label = "◉  Gênesis  ·  " + (text == null || text.isEmpty() ? "Pode falar…" : text); break;
                case "ask": label = "◉  Gênesis  ·  " + text + "\nPensando…"; break;
                default: label = "◉  Gênesis\n" + text;
            }
            try {
                WindowManager wm = (WindowManager) app.getSystemService(Context.WINDOW_SERVICE);
                float d = app.getResources().getDisplayMetrics().density;
                if (view == null) {
                    TextView v = new TextView(app);
                    v.setTextColor(0xFFE9FDFF);
                    v.setTextSize(15f);
                    v.setLineSpacing(0, 1.12f);
                    v.setMaxLines(9);
                    v.setEllipsize(android.text.TextUtils.TruncateAt.END);
                    int ph = (int) (16 * d), pv = (int) (12 * d);
                    v.setPadding(ph, pv, ph, pv);
                    GradientDrawable bg = new GradientDrawable();
                    bg.setColor(0xF0061428);
                    bg.setCornerRadius(18 * d);
                    bg.setStroke(Math.max(1, (int) (1.5f * d)), 0xFF7FF3FF);
                    v.setBackground(bg);
                    v.setOnClickListener(x -> { hideNow(); MainActivity.openFromBg(app, false); });
                    WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                            WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT,
                            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                            PixelFormat.TRANSLUCENT);
                    lp.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
                    lp.y = (int) (48 * d);
                    lp.horizontalMargin = 0.03f;
                    wm.addView(v, lp);
                    view = v;
                }
                view.setText(label);
                H.removeCallbacks(HIDE);
                long ms = "listen".equals(mode) ? 16000 : "ask".equals(mode) ? 45000 : Math.min(30000, Math.max(6000, 2500 + text.length() * 75L));
                H.postDelayed(HIDE, ms);
            } catch (Throwable t) {
                view = null;
            }
        });
    }

    static void hideNow() {
        H.removeCallbacks(HIDE);
        if (view != null && app != null) {
            try { ((WindowManager) app.getSystemService(Context.WINDOW_SERVICE)).removeView(view); } catch (Throwable ignored) { }
        }
        view = null;
    }

    static boolean showing() { return view != null; }
}
