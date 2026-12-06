package com.genesis.assistente;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/** v22: procura na rede de casa (Wi-Fi) os aparelhos com uma porta aberta (ex.: o Gênesis PC na 8765). */
final class LanScan {
    private LanScan() { }

    static void scan(final int port, final String cb) {
        if (cb == null || !cb.matches("__[A-Za-z]+")) return;
        new Thread(() -> {
            JSONArray out = new JSONArray();
            try {
                List<String> bases = new ArrayList<>();
                for (Enumeration<NetworkInterface> e = NetworkInterface.getNetworkInterfaces(); e.hasMoreElements(); ) {
                    NetworkInterface ni = e.nextElement();
                    if (!ni.isUp() || ni.isLoopback()) continue;
                    for (Enumeration<InetAddress> a = ni.getInetAddresses(); a.hasMoreElements(); ) {
                        InetAddress ia = a.nextElement();
                        if (!(ia instanceof Inet4Address) || !ia.isSiteLocalAddress()) continue;
                        String ip = ia.getHostAddress();
                        String b = ip.substring(0, ip.lastIndexOf('.') + 1);
                        if (!bases.contains(b)) bases.add(b);
                    }
                }
                final List<String> found = Collections.synchronizedList(new ArrayList<>());
                ExecutorService ex = Executors.newFixedThreadPool(48);
                for (String b : bases) for (int i = 1; i < 255; i++) {
                    final String ip = b + i;
                    ex.execute(() -> {
                        try (Socket s = new Socket()) { s.connect(new InetSocketAddress(ip, port), 450); found.add(ip); } catch (Throwable ignored) { }
                    });
                }
                ex.shutdown();
                ex.awaitTermination(12, TimeUnit.SECONDS);
                for (String ip : found) out.put(ip);
            } catch (Throwable ignored) { }
            MainActivity.jsStatic("window." + cb + "&&" + cb + "(" + JSONObject.quote(out.toString()) + ")");
        }, "lan-scan").start();
    }
}
