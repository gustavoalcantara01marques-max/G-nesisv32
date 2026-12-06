package com.genesis.assistente;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.service.voice.VoiceInteractionSession;
import android.service.voice.VoiceInteractionSessionService;

/** Sessão do assistente: quando o Android chama o Gênesis, abre a tela dele já ouvindo. */
public class AurenSessionService extends VoiceInteractionSessionService {
    @Override
    public VoiceInteractionSession onNewSession(Bundle args) {
        return new Session(this);
    }

    static final class Session extends VoiceInteractionSession {
        private final Handler h = new Handler(Looper.getMainLooper());

        Session(Context c) {
            super(c);
        }

        @Override
        public void onShow(Bundle args, int showFlags) {
            super.onShow(args, showFlags);
            Intent i = new Intent(getContext(), MainActivity.class)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                    .putExtra("wake", true);
            WakeService.wakePending = false;
            try {
                getContext().startActivity(i);
            } catch (Throwable t) {
                WakeService.log("o assistente não conseguiu abrir a tela: " + t);
            }
            /* a janela da sessão some logo depois que o Gênesis aparece */
            h.postDelayed(this::hide, 600);
        }
    }
}
