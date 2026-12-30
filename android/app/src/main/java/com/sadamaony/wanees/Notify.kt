package com.sadamaony.wanees

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager

/** الإشعارات: قنوات + الحالتين (تذكير عادي / رنة زي مكالمة). */
object Notify {
    private const val CH_DUE = "wanees_due"
    private const val CH_RING = "wanees_ring"
    private const val CH_RING_LOUD = "wanees_ring_loud"
    const val NOTIF_DUE = 2001
    const val NOTIF_RING = 2002
    const val NOTIF_AUTH = 2003

    fun ensure(ctx: Context) {
        val nm = ctx.getSystemService(NotificationManager::class.java)

        nm.createNotificationChannel(
            NotificationChannel(CH_DUE, "تذكيرات ونيس", NotificationManager.IMPORTANCE_DEFAULT).apply {
                enableVibration(false)
                setShowBadge(true)
            }
        )

        /* شاشة الرنة بتشغّل الصوت بنفسها، فقناة الإشعار ساكتة */
        nm.createNotificationChannel(
            NotificationChannel(CH_RING, "رنة المواعيد", NotificationManager.IMPORTANCE_HIGH).apply {
                setSound(null, null)
                enableVibration(false)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
        )

        val attrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        nm.createNotificationChannel(
            NotificationChannel(CH_RING_LOUD, "رنة المواعيد (إشعار)", NotificationManager.IMPORTANCE_HIGH).apply {
                setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), attrs)
                enableVibration(true)
                vibrationPattern = longArrayOf(0, 500, 250, 500, 250, 500)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
        )
    }

    fun appPending(ctx: Context): PendingIntent = PendingIntent.getActivity(
        ctx, 5, Intent(ctx, MainActivity::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    /** التطبيق قدام المستخدم: إشعار عادي بس. */
    fun due(ctx: Context, text: String) {
        ensure(ctx)
        val n = Notification.Builder(ctx, CH_DUE)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(text)
            .setContentText("موعدك الآن")
            .setContentIntent(appPending(ctx))
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .build()
        ctx.getSystemService(NotificationManager::class.java).notify(NOTIF_DUE, n)
    }

    /** التطبيق مش قدامه: شاشة مكالمة + نغمة، وإشعار شاشة كاملة كضمان. */
    fun ring(ctx: Context, text: String) {
        ensure(ctx)
        val nm = ctx.getSystemService(NotificationManager::class.java)
        val pi = RingingActivity.pending(ctx, text)
        val canFsi = if (android.os.Build.VERSION.SDK_INT >= 34) nm.canUseFullScreenIntent() else true
        val n = Notification.Builder(ctx, if (canFsi) CH_RING else CH_RING_LOUD)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle("ونيس يرن عليك")
            .setContentText(text)
            .setCategory(Notification.CATEGORY_CALL)
            .setFullScreenIntent(pi, true)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build()
        nm.notify(NOTIF_RING, n)
        try {
            ctx.startActivity(RingingActivity.intent(ctx, text).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) {
        }
    }

    fun cancelRing(ctx: Context) {
        try {
            ctx.getSystemService(NotificationManager::class.java).cancel(NOTIF_RING)
        } catch (e: Exception) {
        }
    }

    fun warnAuth(ctx: Context) {
        ensure(ctx)
        val n = Notification.Builder(ctx, CH_DUE)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("افتح ونيس مرة")
            .setContentText("انتهت الجلسة، والمنبه مش هيشتغل غير لما تفتح التطبيق وتدخل تاني.")
            .setContentIntent(appPending(ctx))
            .setAutoCancel(true)
            .build()
        ctx.getSystemService(NotificationManager::class.java).notify(NOTIF_AUTH, n)
    }
}
