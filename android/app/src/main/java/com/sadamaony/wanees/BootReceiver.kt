package com.sadamaony.wanees

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** بعد ما الموبايل يرست أو التطبيق يتحدّث: نرجّع الخدمة تشتغل لوحدها. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val a = intent?.action ?: return
        if (a != Intent.ACTION_BOOT_COMPLETED && a != Intent.ACTION_MY_PACKAGE_REPLACED) return
        ReminderService.start(context)
    }
}
