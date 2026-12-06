package com.genesis.assistente;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * v24: relógio inteligente / pulseira / cinta pelo Bluetooth (padrão "Heart Rate", 0x180D).
 * Procura aparelhos que transmitem a frequência cardíaca, conecta, assina as medições (com os intervalos RR,
 * para a variabilidade) e lê a bateria (0x180F). Reconecta sozinho se o sinal cair.
 */
@SuppressLint("MissingPermission")
final class Watch {
    private Watch() { }

    static final UUID HR_SVC = UUID.fromString("0000180d-0000-1000-8000-00805f9b34fb");
    static final UUID HR_MEAS = UUID.fromString("00002a37-0000-1000-8000-00805f9b34fb");
    static final UUID BAT_SVC = UUID.fromString("0000180f-0000-1000-8000-00805f9b34fb");
    static final UUID BAT_LVL = UUID.fromString("00002a19-0000-1000-8000-00805f9b34fb");
    static final UUID CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");

    private static final Handler ui = new Handler(Looper.getMainLooper());
    private static BluetoothGatt gatt;
    private static String addr = null;
    private static volatile boolean want = false;
    private static ScanCallback scanCb;

    private static BluetoothAdapter adapter(Context c) {
        try {
            BluetoothManager m = (BluetoothManager) c.getSystemService(Context.BLUETOOTH_SERVICE);
            return m == null ? null : m.getAdapter();
        } catch (Throwable t) {
            return null;
        }
    }

    private static void state(String st, String err, String name) {
        try {
            JSONObject o = new JSONObject();
            o.put("state", st);
            if (err != null) o.put("err", err);
            if (name != null) o.put("name", name);
            MainActivity.jsStatic("window.__watchState&&__watchState(" + JSONObject.quote(o.toString()) + ")");
        } catch (Throwable ignored) { }
    }

    /** procura por alguns segundos aparelhos que anunciam o serviço de frequência cardíaca */
    static void scan(Context c, int ms) {
        BluetoothAdapter a = adapter(c);
        if (a == null || !a.isEnabled()) {
            MainActivity.jsStatic("window.__watchFound&&__watchFound('[]')");
            state("off", a == null ? "sem Bluetooth" : "Bluetooth desligado", null);
            return;
        }
        final BluetoothLeScanner sc = a.getBluetoothLeScanner();
        if (sc == null) { MainActivity.jsStatic("window.__watchFound&&__watchFound('[]')"); return; }
        final Map<String, JSONObject> found = new LinkedHashMap<>();
        stopScan(c);
        scanCb = new ScanCallback() {
            @Override public void onScanResult(int type, ScanResult r) {
                try {
                    BluetoothDevice d = r.getDevice();
                    String name = r.getScanRecord() != null && r.getScanRecord().getDeviceName() != null ? r.getScanRecord().getDeviceName() : d.getName();
                    JSONObject o = new JSONObject();
                    o.put("addr", d.getAddress());
                    o.put("name", name == null ? "" : name);
                    o.put("rssi", r.getRssi());
                    synchronized (found) { found.put(d.getAddress(), o); }
                } catch (Throwable ignored) { }
            }
        };
        List<ScanFilter> f = new ArrayList<>();
        f.add(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(HR_SVC)).build());
        ScanSettings s = new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build();
        try { sc.startScan(f, s, scanCb); } catch (Throwable t) { MainActivity.jsStatic("window.__watchFound&&__watchFound('[]')"); return; }
        ui.postDelayed(() -> {
            stopScan(c);
            JSONArray out = new JSONArray();
            synchronized (found) { for (JSONObject o : found.values()) out.put(o); }
            MainActivity.jsStatic("window.__watchFound&&__watchFound(" + JSONObject.quote(out.toString()) + ")");
        }, Math.max(3000, Math.min(20000, ms)));
    }

    private static void stopScan(Context c) {
        try {
            BluetoothAdapter a = adapter(c);
            if (a != null && scanCb != null && a.getBluetoothLeScanner() != null) a.getBluetoothLeScanner().stopScan(scanCb);
        } catch (Throwable ignored) { }
        scanCb = null;
    }

    static void connect(final Context c, String address) {
        BluetoothAdapter a = adapter(c);
        if (a == null || !a.isEnabled() || address == null || !BluetoothAdapter.checkBluetoothAddress(address)) { state("off", "Bluetooth desligado ou endereço inválido", null); return; }
        disconnect();
        want = true;
        addr = address;
        state("conectando", null, null);
        BluetoothDevice d = a.getRemoteDevice(address);
        try {
            gatt = Build.VERSION.SDK_INT >= 23 ? d.connectGatt(c.getApplicationContext(), false, cb, BluetoothDevice.TRANSPORT_LE) : d.connectGatt(c.getApplicationContext(), false, cb);
        } catch (Throwable t) {
            state("off", t.getClass().getSimpleName(), null);
        }
    }

    static void disconnect() {
        want = false;
        BluetoothGatt g = gatt;
        gatt = null;
        if (g != null) { try { g.disconnect(); g.close(); } catch (Throwable ignored) { } }
    }

    private static void enableNotify(BluetoothGatt g, BluetoothGattCharacteristic ch) {
        g.setCharacteristicNotification(ch, true);
        BluetoothGattDescriptor d = ch.getDescriptor(CCCD);
        if (d == null) return;
        if (Build.VERSION.SDK_INT >= 33) g.writeDescriptor(d, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
        else { d.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE); g.writeDescriptor(d); }
    }

    /** formato do padrão Heart Rate Measurement: flags, FC (8 ou 16 bits), energia (opcional) e intervalos RR (1/1024 s) */
    static void parseHr(byte[] v) {
        if (v == null || v.length < 2) return;
        int flags = v[0] & 0xFF, i = 1, hr;
        if ((flags & 1) != 0) { if (v.length < 3) return; hr = (v[1] & 0xFF) | ((v[2] & 0xFF) << 8); i = 3; } else { hr = v[1] & 0xFF; i = 2; }
        boolean contact = (flags & 0x06) != 0x04;
        if ((flags & 0x08) != 0) i += 2;
        JSONArray rr = new JSONArray();
        if ((flags & 0x10) != 0) {
            for (; i + 1 < v.length; i += 2) {
                int r = (v[i] & 0xFF) | ((v[i + 1] & 0xFF) << 8);
                rr.put(Math.round(r * 1000.0 / 1024.0));
            }
        }
        try {
            JSONObject o = new JSONObject();
            o.put("hr", hr);
            o.put("rr", rr);
            o.put("contact", contact);
            MainActivity.jsStatic("window.__watchHr&&__watchHr(" + JSONObject.quote(o.toString()) + ")");
        } catch (Throwable ignored) { }
    }

    private static final BluetoothGattCallback cb = new BluetoothGattCallback() {
        @Override public void onConnectionStateChange(BluetoothGatt g, int status, int st) {
            if (st == BluetoothProfile.STATE_CONNECTED) {
                String n = null;
                try { n = g.getDevice().getName(); } catch (Throwable ignored) { }
                state("conectado", null, n);
                g.discoverServices();
            } else if (st == BluetoothProfile.STATE_DISCONNECTED) {
                state("off", status == 0 ? null : "sinal perdido", null);
                try { g.close(); } catch (Throwable ignored) { }
                if (g == gatt) gatt = null;
                /* reconecta sozinho quando o relógio voltar (autoConnect) */
                final String a = addr;
                if (want && a != null) ui.postDelayed(() -> {
                    MainActivity m = MainActivity.instance;
                    if (!want || m == null || gatt != null) return;
                    BluetoothAdapter ad = adapter(m);
                    if (ad == null || !ad.isEnabled()) return;
                    try { gatt = ad.getRemoteDevice(a).connectGatt(m.getApplicationContext(), true, this); } catch (Throwable ignored) { }
                }, 3000);
            }
        }

        @Override public void onServicesDiscovered(BluetoothGatt g, int status) {
            BluetoothGattService hs = g.getService(HR_SVC);
            if (hs == null) { state("off", "este aparelho não transmite frequência cardíaca", null); return; }
            BluetoothGattCharacteristic m = hs.getCharacteristic(HR_MEAS);
            if (m == null) { state("off", "sem medição de frequência cardíaca", null); return; }
            enableNotify(g, m);
            state("on", null, null);
        }

        @Override public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int status) {
            /* depois de ligar as medições, lê a bateria (uma operação por vez no Bluetooth) */
            BluetoothGattService bs = g.getService(BAT_SVC);
            BluetoothGattCharacteristic b = bs == null ? null : bs.getCharacteristic(BAT_LVL);
            if (b != null) g.readCharacteristic(b);
        }

        @Override public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic ch, byte[] value, int status) {
            if (BAT_LVL.equals(ch.getUuid()) && value != null && value.length > 0) MainActivity.jsStatic("window.__watchBat&&__watchBat(" + (value[0] & 0xFF) + ")");
        }

        @SuppressWarnings("deprecation")
        @Override public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic ch, int status) {
            if (Build.VERSION.SDK_INT < 33) onCharacteristicRead(g, ch, ch.getValue(), status);
        }

        @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic ch, byte[] value) {
            if (HR_MEAS.equals(ch.getUuid())) parseHr(value);
        }

        @SuppressWarnings("deprecation")
        @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic ch) {
            if (Build.VERSION.SDK_INT < 33 && HR_MEAS.equals(ch.getUuid())) parseHr(ch.getValue());
        }
    };
}
