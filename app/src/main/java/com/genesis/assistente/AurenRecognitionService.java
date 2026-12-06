package com.genesis.assistente;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognitionService;
import android.speech.SpeechRecognizer;

import java.util.List;

/**
 * O Android exige que um assistente padrão tenha um serviço de reconhecimento de voz.
 * Este não reconhece nada sozinho: repassa tudo para o reconhecedor do Google (ou outro
 * instalado), para que o ditado de outros apps continue funcionando com o Gênesis como assistente.
 */
public class AurenRecognitionService extends RecognitionService {
    private SpeechRecognizer inner;
    private Callback cb;

    /** Outro reconhecedor instalado (de preferência o do Google), que não seja o do Gênesis. */
    static ComponentName other(Context c) {
        try {
            List<ResolveInfo> l = c.getPackageManager().queryIntentServices(new Intent(RecognitionService.SERVICE_INTERFACE), 0);
            ComponentName best = null;
            if (l != null) {
                for (ResolveInfo r : l) {
                    if (r.serviceInfo == null || c.getPackageName().equals(r.serviceInfo.packageName)) continue;
                    ComponentName cn = new ComponentName(r.serviceInfo.packageName, r.serviceInfo.name);
                    if (r.serviceInfo.packageName.startsWith("com.google")) return cn;
                    if (best == null) best = cn;
                }
            }
            return best;
        } catch (Throwable t) {
            return null;
        }
    }

    /**
     * Reconhecedor que o próprio Gênesis deve usar: null = o padrão do Android.
     * Só escolhe outro quando o padrão virou o do Gênesis (ao ser escolhido como assistente).
     */
    static ComponentName pick(Context c) {
        try {
            String cur = Settings.Secure.getString(c.getContentResolver(), "voice_recognition_service");
            if (cur != null && !cur.isEmpty() && !cur.startsWith(c.getPackageName() + "/")) return null;
        } catch (Throwable ignored) { }
        return other(c);
    }

    @Override
    protected void onStartListening(Intent intent, Callback listener) {
        cb = listener;
        ComponentName cn = other(this);
        if (cn == null) {
            fail(SpeechRecognizer.ERROR_CLIENT);
            return;
        }
        if (inner != null) {
            try { inner.destroy(); } catch (Throwable ignored) { }
        }
        try {
            inner = SpeechRecognizer.createSpeechRecognizer(this, cn);
            inner.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle p) { try { cb.readyForSpeech(p); } catch (Throwable ignored) { } }
                @Override public void onBeginningOfSpeech() { try { cb.beginningOfSpeech(); } catch (Throwable ignored) { } }
                @Override public void onRmsChanged(float r) { try { cb.rmsChanged(r); } catch (Throwable ignored) { } }
                @Override public void onBufferReceived(byte[] b) { try { cb.bufferReceived(b); } catch (Throwable ignored) { } }
                @Override public void onEndOfSpeech() { try { cb.endOfSpeech(); } catch (Throwable ignored) { } }
                @Override public void onError(int e) { fail(e); }
                @Override public void onResults(Bundle r) { try { cb.results(r); } catch (Throwable ignored) { } }
                @Override public void onPartialResults(Bundle r) { try { cb.partialResults(r); } catch (Throwable ignored) { } }
                @Override public void onEvent(int t, Bundle p) { }
            });
            inner.startListening(intent);
        } catch (Throwable t) {
            fail(SpeechRecognizer.ERROR_CLIENT);
        }
    }

    private void fail(int code) {
        try { if (cb != null) cb.error(code); } catch (Throwable ignored) { }
    }

    @Override
    protected void onStopListening(Callback listener) {
        try { if (inner != null) inner.stopListening(); } catch (Throwable ignored) { }
    }

    @Override
    protected void onCancel(Callback listener) {
        try { if (inner != null) inner.cancel(); } catch (Throwable ignored) { }
    }

    @Override
    public void onDestroy() {
        try { if (inner != null) inner.destroy(); } catch (Throwable ignored) { }
        inner = null;
        super.onDestroy();
    }
}
