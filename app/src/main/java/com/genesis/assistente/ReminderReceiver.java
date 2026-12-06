package com.genesis.assistente;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Toca o lembrete na hora marcada. Se o Gênesis estiver aberto, ele mesmo fala o lembrete. */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String id = i.getStringExtra("id");
        String label = i.getStringExtra("label");
        if (id == null) return;
        if (MainActivity.visible) return;
        Reminders.markFired(c, id);
        Reminders.notify(c, id, label);
    }
}
