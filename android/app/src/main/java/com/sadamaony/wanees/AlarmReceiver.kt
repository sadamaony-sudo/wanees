package com.sadamaony.wanees

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** المنبّه نفسه: بيصحّى في ميعاد الموعد، بيرنّ مرة واحدة، وبعدها بيتشال. */
class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val a = intent?.action ?: return

        if (a == AlarmScheduler.ACTION_SYNC) {
            AlarmScheduler.sync(context)
            return
        }
        if (a != AlarmScheduler.ACTION_DUE) return

        val key = intent.getStringExtra("key") ?: intent.getStringExtra("id") ?: return
        if (Prefs.fired(context).contains(key)) return
        Prefs.markFired(context, listOf(key))
        Prefs.removeScheduled(context, key)
        val text = intent.getStringExtra("text") ?: "موعدك الآن"
        AlarmScheduler.fire(context, text)
    }
}
