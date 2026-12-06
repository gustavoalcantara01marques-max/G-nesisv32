package com.genesis.assistente;

import android.accessibilityservice.AccessibilityService;
import android.graphics.Rect;
import android.os.Handler;
import android.os.Looper;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * v25: serviço de Acessibilidade do Gênesis (Voice Authorization).
 * v31: também toca nos blocos das Configurações rápidas (Não perturbe, economia de bateria, tema escuro, ponto de
 * acesso, rotação ou qualquer bloco pedido pelo nome) e fecha a cortina depois.
 * Só age quando existe uma tarefa pedida por voz e confirmada com "sim": ligar ou desligar Wi-Fi, Bluetooth, dados
 * móveis, modo avião, localização ou NFC. Ele procura o botão certo na tela de configurações que o próprio Gênesis
 * abriu (ou o "Permitir" do Android) e toca nele. Não lê nem guarda nada da tela fora dessas tarefas.
 */
public class AurenAccess extends AccessibilityService {
    static volatile AurenAccess inst;
    /** tarefa atual: tipo, ligar/desligar, prazo, se precisa voltar (fechar o painel) */
    static final class Task { String kind; boolean on; long until; boolean back; int clicks; volatile boolean done; boolean quick; int scrolls; volatile Boolean after; boolean wa; boolean video; int stage; }
    static volatile Task task;
    private final Handler h = new Handler(Looper.getMainLooper());
    private final Runnable tickR = this::tick;

    @Override protected void onServiceConnected() { inst = this; }
    @Override public boolean onUnbind(android.content.Intent i) { inst = null; return super.onUnbind(i); }
    @Override public void onDestroy() { inst = null; super.onDestroy(); }
    @Override public void onInterrupt() { }

    static boolean on() { return inst != null; }

    static void start(String kind, boolean on, boolean back, long ms) {
        Task t = new Task(); t.kind = kind; t.on = on; t.back = back; t.until = System.currentTimeMillis() + ms; task = t;
        AurenAccess s = inst;
        if (s != null) s.h.postDelayed(s.tickR, 600);
    }

    /* ───────────────────────── v32: ligação no WhatsApp ───────────────────────── */

    /** Espera a conversa do WhatsApp abrir e toca em “ligar” (ou “chamada de vídeo”); confirma o aviso se aparecer. */
    static volatile String waState = "";

    static Task startWaCall(boolean video, long ms) {
        waState = "abrindo";
        Task t = new Task(); t.kind = video ? "wavideo" : "wacall"; t.wa = true; t.video = video; t.until = System.currentTimeMillis() + ms; task = t;
        AurenAccess s = inst;
        if (s != null) s.h.postDelayed(s.tickR, 1500);
        return t;
    }

    private static final String[] WA_VOICE = {"chamada de voz", "ligacao de voz", "voice call", "ligar", "audio call", "call"};
    private static final String[] WA_VIDEO = {"chamada de video", "videochamada", "video call", "ligacao de video"};
    private static final String[] WA_OK = {"ligar", "call", "iniciar chamada", "start call", "chamar"};

    private void tickWa(Task t) {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        String pkg = root == null || root.getPackageName() == null ? "" : root.getPackageName().toString();
        if (root == null || !pkg.startsWith("com.whatsapp")) { h.postDelayed(tickR, 500); return; }
        List<N> all = new ArrayList<>();
        collect(root, null, all, 0);
        if (t.stage == 0) {
            String[] L = t.video ? WA_VIDEO : WA_VOICE;
            N best = null;
            for (N n : all) {
                String own = norm(n.desc + " " + n.text);
                if (own.isEmpty() || own.length() > 40 || !has(own, L)) continue;
                if (!t.video && has(own, WA_VIDEO)) continue;
                N c = n; while (c != null && !c.clickable) c = c.parent;
                if (c != null && (best == null || c.box.top < best.box.top)) best = c;
            }
            if (best == null || best.ref == null) { h.postDelayed(tickR, 600); return; }
            if (best.ref.performAction(AccessibilityNodeInfo.ACTION_CLICK)) { t.clicks++; t.stage = 1; }
            h.postDelayed(tickR, 1200);
            return;
        }
        /* algumas versões perguntam “Ligar para X?”: toca em Ligar */
        for (N n : all) {
            String own = norm(n.text + " " + n.desc);
            if (n.clickable && own.length() <= 20 && has(own, WA_OK) && !has(own, WA_VIDEO) && n.box.top > 0 && n.ref != null) {
                n.ref.performAction(AccessibilityNodeInfo.ACTION_CLICK);
                break;
            }
        }
        t.done = true;
        waState = "ligou";
        if (task == t) task = null;
    }

    /* ───────────────────────── v32: agente em qualquer app (ler a tela e agir) ───────────────────────── */

    private static volatile List<N> lastDump = new ArrayList<>();

    /** A tela atual em JSON: app, e os elementos visíveis úteis (com índice para agir). Até 150. */
    static String screen() {
        AurenAccess s = inst;
        if (s == null) return "{\"ok\":false,\"err\":\"acess\"}";
        try {
            AccessibilityNodeInfo root = s.getRootInActiveWindow();
            if (root == null) return "{\"ok\":false,\"err\":\"sem-tela\"}";
            List<N> all = new ArrayList<>();
            collect(root, null, all, 0);
            List<N> keep = new ArrayList<>();
            org.json.JSONArray arr = new org.json.JSONArray();
            for (N n : all) {
                boolean edit = n.ref != null && n.ref.isEditable();
                boolean scroll = n.ref != null && n.ref.isScrollable();
                String txt = (n.text + (n.desc.isEmpty() || n.desc.equals(n.text) ? "" : " | " + n.desc)).trim();
                if (!(n.clickable || edit || scroll || !txt.isEmpty())) continue;
                if (n.ref != null && !n.ref.isVisibleToUser()) continue;
                if (keep.size() >= 150) break;
                org.json.JSONObject o = new org.json.JSONObject();
                o.put("i", keep.size());
                if (!txt.isEmpty()) o.put("t", txt.length() > 80 ? txt.substring(0, 80) : txt);
                String sid = n.id.contains("/") ? n.id.substring(n.id.indexOf('/') + 1) : n.id;
                if (!sid.isEmpty()) o.put("id", sid);
                String c = n.cls.substring(n.cls.lastIndexOf('.') + 1);
                o.put("c", c);
                if (n.clickable) o.put("toque", true);
                if (edit) o.put("digitar", true);
                if (scroll) o.put("rolar", true);
                if (n.checked != null) o.put("marcado", n.checked);
                o.put("y", n.box.centerY());
                arr.put(o);
                keep.add(n);
            }
            lastDump = keep;
            return new org.json.JSONObject().put("ok", true).put("app", root.getPackageName() == null ? "" : root.getPackageName().toString()).put("itens", arr).toString();
        } catch (Throwable t) {
            return "{\"ok\":false,\"err\":\"" + t.getClass().getSimpleName() + "\"}";
        }
    }

    /** Age no elemento i da última leitura: tocar, digitar (texto), rolar, segurar; ou voltar/inicio (sem i). */
    static String act(int i, String action, String text) {
        AurenAccess s = inst;
        if (s == null) return "acess";
        try {
            switch (action) {
                case "voltar": return s.performGlobalAction(GLOBAL_ACTION_BACK) ? "ok" : "falhou";
                case "inicio": return s.performGlobalAction(GLOBAL_ACTION_HOME) ? "ok" : "falhou";
                default: break;
            }
            List<N> L = lastDump;
            if (i < 0 || i >= L.size()) return "indice";
            N n = L.get(i);
            AccessibilityNodeInfo r = n.ref;
            if (r == null) return "sumiu";
            switch (action) {
                case "tocar": {
                    N c = n; while (c != null && !c.clickable) c = c.parent;
                    return c != null && c.ref != null && c.ref.performAction(AccessibilityNodeInfo.ACTION_CLICK) ? "ok" : "falhou";
                }
                case "segurar": return r.performAction(AccessibilityNodeInfo.ACTION_LONG_CLICK) ? "ok" : "falhou";
                case "digitar": {
                    android.os.Bundle b = new android.os.Bundle();
                    b.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text == null ? "" : text);
                    r.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
                    return r.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, b) ? "ok" : "falhou";
                }
                case "rolar": return r.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD) ? "ok" : "falhou";
                case "rolar-volta": return r.performAction(AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD) ? "ok" : "falhou";
                default: return "acao";
            }
        } catch (Throwable t) {
            return "erro";
        }
    }

    /** v31: liga/desliga pelo bloco das Configurações rápidas (abre a cortina, toca no bloco e fecha). */
    static Task startQuick(String kind, boolean on, long ms) {
        Task t = new Task(); t.kind = kind; t.on = on; t.back = true; t.quick = true; t.until = System.currentTimeMillis() + ms; task = t;
        AurenAccess s = inst;
        if (s != null) {
            s.h.post(() -> { try { s.performGlobalAction(GLOBAL_ACTION_QUICK_SETTINGS); } catch (Throwable ignored) { } });
            s.h.postDelayed(s.tickR, 900);
        }
        return t;
    }

    @Override public void onAccessibilityEvent(AccessibilityEvent e) {
        if (task == null) return;
        h.removeCallbacks(tickR);
        h.postDelayed(tickR, 250);
    }

    private void tick() {
        Task t = task;
        if (t == null || t.done) return;
        if (System.currentTimeMillis() > t.until) { task = null; if (t.quick) closeShade(); if (t.wa) waState = t.stage > 0 ? "tocou" : "nao-achei"; return; }
        if (t.quick) { tickQuick(t); return; }
        if (t.wa) { tickWa(t); return; }
        AccessibilityNodeInfo root = null;
        try { root = getRootInActiveWindow(); } catch (Throwable ignored) { }
        if (root == null) { h.postDelayed(tickR, 400); return; }
        List<N> all = new ArrayList<>();
        collect(root, null, all, 0);
        /* o Android pergunta "Permitir que Gênesis ative o Bluetooth?" */
        N allow = pickAllow(all, t.on);
        N tog = allow == null ? pickToggle(all, t.kind, t.on) : null;
        N hit = allow != null ? allow : tog;
        if (hit == null) { h.postDelayed(tickR, 500); return; }
        if (tog != null && tog.checked != null && tog.checked == t.on) { finish(t); return; }
        AccessibilityNodeInfo n = hit.ref;
        while (n != null && !n.isClickable()) n = n.getParent();
        boolean ok = n != null && n.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        t.clicks++;
        if (ok && allow != null) { t.done = true; task = null; return; }
        if (ok && tog != null) { h.postDelayed(() -> finish(t), 900); return; }
        if (t.clicks < 6) h.postDelayed(tickR, 600); else task = null;
    }

    /* ---------- v31: Configurações rápidas ---------- */
    private List<N> quickNodes() {
        List<N> all = new ArrayList<>();
        try {
            List<android.view.accessibility.AccessibilityWindowInfo> ws = getWindows();
            if (ws != null) for (android.view.accessibility.AccessibilityWindowInfo w : ws) {
                AccessibilityNodeInfo r = w.getRoot();
                if (r != null) collect(r, null, all, 0);
            }
        } catch (Throwable ignored) { }
        if (all.isEmpty()) { try { collect(getRootInActiveWindow(), null, all, 0); } catch (Throwable ignored) { } }
        return all;
    }

    static String[] quickLabels(String kind) {
        if (kind.startsWith("qs:")) return new String[]{norm(kind.substring(3))};
        return labels(kind);
    }

    /** O bloco certo: o rótulo dele tem o nome pedido; prefere interruptores e o rótulo mais curto. */
    static N pickTile(List<N> all, String kind) {
        String[] L = quickLabels(kind);
        N best = null; int bestScore = 1 << 30;
        for (N n : all) {
            String own = n.label();
            if (own.isEmpty() || !has(own, L)) continue;
            if ("wifi".equals(kind) && (own.contains("ponto de acesso") || own.contains("hotspot"))) continue;
            N c = n;
            while (c != null && !c.clickable) c = c.parent;
            if (c == null) continue;
            int sc = (isToggle(c) || c.checked != null ? 0 : 50) + own.length();
            if (sc < bestScore) { bestScore = sc; best = c; }
        }
        return best;
    }

    /** Ligado/desligado pelo que o Android diz do bloco (marcado ou "Ativado/Desativado"). */
    static Boolean tileState(N n) {
        if (n == null) return null;
        if (n.checked != null) return n.checked;
        String st = n.state + " " + n.desc;
        String s = norm(st);
        if (s.contains("desativad") || s.contains("desligad") || s.matches(".*\\boff\\b.*")) return false;
        if (s.contains("ativad") || s.contains("ligad") || s.matches(".*\\bon\\b.*")) return true;
        return null;
    }

    private void tickQuick(Task t) {
        List<N> all = quickNodes();
        N tile = pickTile(all, t.kind);
        if (tile == null) {
            /* talvez numa outra página do painel: rola */
            if (t.scrolls < 4) {
                for (N n : all) if (n.ref != null && n.ref.isScrollable()) { n.ref.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD); t.scrolls++; break; }
            }
            h.postDelayed(tickR, 600);
            return;
        }
        Boolean st = tileState(tile);
        if (t.clicks > 0) {
            t.after = st;
            t.done = true;
            if (task == t) task = null;
            closeShade();
            return;
        }
        if (st != null && st == t.on) { t.after = st; t.clicks = 1; t.done = true; if (task == t) task = null; closeShade(); return; }
        boolean ok = tile.ref != null && tile.ref.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        if (ok) t.clicks++;
        h.postDelayed(tickR, 900);
    }

    private void closeShade() {
        try {
            if (android.os.Build.VERSION.SDK_INT >= 31) performGlobalAction(15 /* GLOBAL_ACTION_DISMISS_NOTIFICATION_SHADE */);
            else { performGlobalAction(GLOBAL_ACTION_BACK); h.postDelayed(() -> { try { performGlobalAction(GLOBAL_ACTION_BACK); } catch (Throwable ignored) { } }, 250); }
        } catch (Throwable ignored) { }
    }

    private void finish(Task t) {
        t.done = true;
        if (task == t) task = null;
        if (t.back) { try { performGlobalAction(GLOBAL_ACTION_BACK); } catch (Throwable ignored) { } }
    }

    /* ---------- árvore simples (para a escolha poder ser testada sem Android) ---------- */
    static final class N {
        String text = "", desc = "", id = "", cls = "", state = ""; Boolean checked; boolean checkable, clickable; int depth; N parent; Rect box = new Rect();
        AccessibilityNodeInfo ref; final List<N> kids = new ArrayList<>();
        String label() { return norm(text + " " + desc + " " + id); }
    }
    private static void collect(AccessibilityNodeInfo a, N parent, List<N> out, int d) {
        if (a == null || d > 40) return;
        N n = new N();
        n.ref = a; n.parent = parent; n.depth = d;
        CharSequence t = a.getText(), ds = a.getContentDescription();
        n.text = t == null ? "" : t.toString(); n.desc = ds == null ? "" : ds.toString();
        if (android.os.Build.VERSION.SDK_INT >= 30) { try { CharSequence sd = a.getStateDescription(); n.state = sd == null ? "" : sd.toString(); } catch (Throwable ignored) { } }
        n.id = a.getViewIdResourceName() == null ? "" : a.getViewIdResourceName();
        n.cls = a.getClassName() == null ? "" : a.getClassName().toString();
        n.checkable = a.isCheckable(); n.clickable = a.isClickable();
        n.checked = a.isCheckable() ? a.isChecked() : null;
        try { a.getBoundsInScreen(n.box); } catch (Throwable ignored) { }
        out.add(n);
        if (parent != null) parent.kids.add(n);
        for (int i = 0; i < a.getChildCount(); i++) collect(a.getChild(i), n, out, d + 1);
    }
    static String norm(String s) {
        String x = Normalizer.normalize(s == null ? "" : s, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return x.toLowerCase(Locale.ROOT).replace('_', ' ').replace('-', ' ').replaceAll("\\s+", " ").trim();
    }
    static String[] labels(String kind) {
        switch (kind) {
            case "wifi": return new String[]{"wi fi", "wifi", "wlan"};
            case "bluetooth": return new String[]{"bluetooth"};
            case "dados": return new String[]{"dados moveis", "dados movel", "mobile data", "dados do celular", "dados"};
            case "aviao": return new String[]{"modo aviao", "airplane mode", "modo de voo", "aviao", "airplane"};
            case "localizacao": return new String[]{"usar localizacao", "localizacao", "location", "gps"};
            case "nfc": return new String[]{"nfc"};
            case "naoperturbe": return new String[]{"nao perturbe", "do not disturb", "nao incomodar", "modo foco"};
            case "rotacao": return new String[]{"rotacao automatica", "girar automaticamente", "auto rotate", "rotacao", "retrato", "paisagem", "auto rotacao"};
            case "brilhoauto": return new String[]{"brilho adaptavel", "brilho automatico", "brilho adaptativo", "adaptive brightness"};
            case "economia": return new String[]{"economia de bateria", "economia de energia", "battery saver", "poupanca de bateria", "modo de economia", "economizar energia"};
            case "escuro": return new String[]{"tema escuro", "modo escuro", "dark theme", "dark mode", "modo noturno"};
            case "hotspot": return new String[]{"ponto de acesso", "hotspot", "roteador", "ancoragem", "acesso pessoal"};
            case "sincronizacao": return new String[]{"sincronizacao automatica", "auto sync", "sincronizar"};
            default: return new String[]{kind};
        }
    }
    static boolean has(String hay, String[] L) { for (String l : L) if (hay.contains(l)) return true; return false; }
    static boolean isToggle(N n) { String c = n.cls.toLowerCase(Locale.ROOT); return n.checkable || c.contains("switch") || c.contains("toggle") || c.contains("checkbox"); }
    /** texto do "linha" onde o botão está (o próprio botão, os irmãos e o pai) */
    static String rowText(N n) {
        StringBuilder sb = new StringBuilder(n.label());
        N p = n.parent;
        for (int up = 0; up < 3 && p != null; up++, p = p.parent) {
            sb.append(' ').append(p.label());
            if (p.kids.size() <= 8) for (N k : p.kids) { sb.append(' ').append(k.label()); for (N kk : k.kids) sb.append(' ').append(kk.label()); }
            if (has(sb.toString(), new String[]{"wi fi", "bluetooth", "dados", "aviao", "airplane", "localizacao", "location", "nfc", "wifi", "brilho", "rotacao", "sincroniz", "escuro", "economia"})) break;
        }
        return sb.toString();
    }
    /** escolhe o interruptor do tipo pedido; prefere o que tem o rótulo mais curto e mais perto */
    static N pickToggle(List<N> all, String kind, boolean on) {
        String[] L = labels(kind);
        N best = null; int bestScore = 1 << 30;
        for (N n : all) {
            if (!isToggle(n)) continue;
            String own = n.label(), row = rowText(n);
            if (!has(row, L)) continue;
            /* não confundir "dados" com "economia de dados", "dados em roaming", "Wi-Fi" com "Wi-Fi Direct/ponto de acesso" */
            if ("dados".equals(kind) && (row.contains("roaming") || row.contains("economia") || row.contains("saver") || row.contains("limite"))) continue;
            if ("wifi".equals(kind) && (row.contains("direct") || row.contains("ponto de acesso") || row.contains("hotspot") || row.contains("chamada"))) continue;
            int sc = (has(own, L) ? 0 : 100) + row.length() + n.depth;
            if (sc < bestScore) { bestScore = sc; best = n; }
        }
        return best;
    }
    /** botão "Permitir" das janelas do Android (Bluetooth) */
    static N pickAllow(List<N> all, boolean on) {
        boolean dialog = false;
        for (N n : all) { String l = n.label(); if (l.contains("bluetooth") && (l.contains("ativar") || l.contains("ligar") || l.contains("turn on") || l.contains("permitir") || l.contains("deseja") || l.contains("quer") || l.contains("want"))) { dialog = true; break; } }
        if (!dialog || !on) return null;
        for (N n : all) {
            String l = norm(n.text);
            if (l.equals("permitir") || l.equals("allow") || l.equals("ativar") || l.equals("ligar") || l.equals("sim") || l.equals("ok") || l.equals("turn on") || l.equals("yes")) return n;
        }
        return null;
    }
}
