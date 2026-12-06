package com.genesis.assistente;

import android.content.Context;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Constructor;
import java.lang.reflect.Method;

/**
 * Chama bibliotecas opcionais (voz nativa, escuta offline) por reflexão.
 * Assim a build nunca quebra por causa delas: se faltarem ou mudarem,
 * o app só volta para o modo anterior.
 */
final class Refl {
    private Refl() { }

    static boolean has(String cls) {
        try {
            Class.forName(cls);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    static Object make(String cls, Object... args) throws Exception {
        Class<?> c = Class.forName(cls);
        for (Constructor<?> k : c.getConstructors()) {
            if (k.getParameterTypes().length == args.length && fits(k.getParameterTypes(), args)) {
                return k.newInstance(args);
            }
        }
        throw new NoSuchMethodException(cls + " (construtor com " + args.length + " parâmetros)");
    }

    static Object call(Object o, String name, Object... args) throws Exception {
        for (Method m : o.getClass().getMethods()) {
            if (m.getName().equals(name) && m.getParameterTypes().length == args.length && fits(m.getParameterTypes(), args)) {
                return m.invoke(o, args);
            }
        }
        throw new NoSuchMethodException(o.getClass().getName() + "." + name);
    }

    static boolean set(Object o, String prop, Object v) {
        String n = "set" + Character.toUpperCase(prop.charAt(0)) + prop.substring(1);
        try {
            call(o, n, v);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private static boolean fits(Class<?>[] p, Object[] a) {
        for (int i = 0; i < p.length; i++) {
            if (a[i] == null) {
                if (p[i].isPrimitive()) return false;
            } else if (!box(p[i]).isInstance(a[i])) {
                return false;
            }
        }
        return true;
    }

    private static Class<?> box(Class<?> c) {
        if (!c.isPrimitive()) return c;
        if (c == int.class) return Integer.class;
        if (c == float.class) return Float.class;
        if (c == boolean.class) return Boolean.class;
        if (c == long.class) return Long.class;
        if (c == double.class) return Double.class;
        if (c == short.class) return Short.class;
        if (c == byte.class) return Byte.class;
        return Character.class;
    }

    /** Copia uma pasta de dentro do APK (assets) para o armazenamento do app, uma única vez por versão. */
    static void copyAssetDirOnce(Context c, String asset, File dest, String version) throws Exception {
        File mark = new File(dest, ".copiado-" + version);
        if (mark.exists()) return;
        copyAsset(c, asset, dest);
        if (!mark.createNewFile() && !mark.exists()) throw new Exception("não consegui marcar a cópia");
    }

    private static void copyAsset(Context c, String asset, File dest) throws Exception {
        String[] list = c.getAssets().list(asset);
        if (list == null || list.length == 0) {
            File parent = dest.getParentFile();
            if (parent != null && !parent.exists()) parent.mkdirs();
            try (InputStream in = c.getAssets().open(asset); OutputStream o = new FileOutputStream(dest)) {
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
            }
            return;
        }
        if (!dest.exists() && !dest.mkdirs()) throw new Exception("não consegui criar " + dest);
        for (String name : list) copyAsset(c, asset + "/" + name, new File(dest, name));
    }

    static boolean assetDirExists(Context c, String asset) {
        try {
            String[] l = c.getAssets().list(asset);
            return l != null && l.length > 0;
        } catch (Throwable t) {
            return false;
        }
    }
}
