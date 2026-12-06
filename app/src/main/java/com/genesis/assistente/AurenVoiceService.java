package com.genesis.assistente;

import android.content.ComponentName;
import android.content.Context;
import android.os.Bundle;
import android.service.voice.VoiceInteractionService;

/**
 * Deixa o Gênesis ser escolhido como "Assistente digital padrão" do Android (opcional).
 * Com ele escolhido:
 * - segurar o botão liga/desliga (ou o gesto do assistente) abre o Gênesis já ouvindo;
 * - a palavra "Gênesis" abre o app pelo caminho oficial dos assistentes (showSession),
 *   que o Android e o HyperOS liberam mesmo com o app em segundo plano.
 */
public class AurenVoiceService extends VoiceInteractionService {
    static volatile AurenVoiceService ready;

    @Override
    public void onReady() {
        super.onReady();
        ready = this;
    }

    @Override
    public void onShutdown() {
        ready = null;
        super.onShutdown();
    }

    /** true se o Gênesis é o assistente padrão escolhido nas configurações do Android. */
    static boolean isDefault(Context c) {
        try {
            return isActiveService(c, new ComponentName(c, AurenVoiceService.class));
        } catch (Throwable t) {
            return false;
        }
    }

    /** Abre o Gênesis pela sessão do assistente. Devolve false se o Gênesis não for o assistente padrão. */
    static boolean open(Context c) {
        AurenVoiceService s = ready;
        if (s == null || !isDefault(c)) return false;
        try {
            Bundle b = new Bundle();
            b.putBoolean("wake", true);
            s.showSession(b, 0);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }
}
