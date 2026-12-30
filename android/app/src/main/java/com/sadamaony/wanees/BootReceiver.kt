package com.sadamaony.wanees

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** بعد الرست أو التحديث: المنبّهات بتضيع، فبنعيد ضبطها من السيرفر. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val a = intent?.action ?: return
        if (a != Intent.ACTION_BOOT_COMPLETED && a != Intent.ACTION_MY_PACKAGE_REPLACED) return
        Notify.ensure(context)
        AlarmScheduler.sync(context)
    }
}
