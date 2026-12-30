package com.sadamaony.wanees

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * خدمة شغالة في الخلفية: كل دقيقة بتسأل السيرفر عن المواعيد اللي حان وقتها،
 * ولو فيه واحد بترنّ: شاشة مكالمة كاملة + نغمة + اهتزاز + ونيس بيتكلم.
 */
class ReminderService : Service() {

    private val ui = Handler(Looper.getMainLooper())
    @Volatile private var alive = false
    @Volatile private var warned = false

    private val tick = object : Runnable {
        override fun run() {
            if (!alive) return
            Thread { check() }.start()
            ui.postDelayed(this, 60_000L)
        }
    }

    override fun onCreate() {
        super.onCreate()
        alive = true
        makeChannels()
        goForeground()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        alive = true
        ui.removeCallbacks(tick)
        ui.post(tick)
        return START_STICKY
    }

    override fun onDestroy() {
        alive = false
        ui.removeCallbacks(tick)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    // ---------------------------------------------------------------- channels

    private fun makeChannels() {
        val nm = getSystemService(NotificationManager::class.java)

        nm.createNotificationChannel(
            NotificationChannel(CH_SERVICE, "Wanees", NotificationManager.IMPORTANCE_MIN).apply {
                setShowBadge(false)
            }
        )

        /* شاشة الرنة بتشغّل الصوت بنفسها، فقناة الإشعار ساكتة هنا */
        nm.createNotificationChannel(
            NotificationChannel(CH_RING, "رنة المواعيد", NotificationManager.IMPORTANCE_HIGH).apply {
                setSound(null, null)
                enableVibration(false)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
        )

        /* التطبيق قدام المستخدم ساعتها: إشعار عادي، مفيش رنة ولا شاشة مكالمة */
        nm.createNotificationChannel(
            NotificationChannel(CH_DUE, "تذكيرات ونيس", NotificationManager.IMPORTANCE_DEFAULT).apply {
                enableVibration(false)
                setShowBadge(true)
            }
        )

        /* لو أندرويد رفض شاشة الرنة: إشعار عالي الأهمية بصوت واهتزاز */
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

    private fun goForeground() {
        val n = Notification.Builder(this, CH_SERVICE)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle("Wanees")
            .setContentText("مستني ميعادك — هيرنّ في وقته")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setContentIntent(mainPending())
            .build()
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIF_SERVICE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_SERVICE, n)
        }
    }

    // ------------------------------------------------------------------ checks

    private fun check() {
        val token = Prefs.token(this)
        if (token.isEmpty()) return
        var since = Prefs.since(this)
        if (since <= 0L) since = System.currentTimeMillis() - 5 * 60_000L

        var conn: HttpURLConnection? = null
        try {
            conn = (URL("$BASE/api/appointments?due=1&since=$since").openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                setRequestProperty("Authorization", "Bearer $token")
                connectTimeout = 15000
                readTimeout = 20000
            }
            val code = conn.responseCode
            if (code == 401) {
                warnAuth()
                return
            }
            if (code < 200 || code >= 300) return

            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val list = parse(body)
            Prefs.setSince(this, System.currentTimeMillis())
            Prefs.setLastOk(this, System.currentTimeMillis())
            if (list.isEmpty()) return

            val fired = Prefs.fired(this)
            val fresh = list.filter { it.id.isNotEmpty() && !fired.contains(it.id) }
            Prefs.markFired(this, list.map { it.id })
            if (fresh.isNotEmpty()) ring(fresh[0].text)
        } catch (e: Exception) {
            /* الشبكة قطعت — نحاول تاني بعد دقيقة */
        } finally {
            try { conn?.disconnect() } catch (e: Exception) {}
        }
    }

    private class Due(val id: String, val text: String)

    private fun parse(body: String): List<Due> {
        val out = ArrayList<Due>()
        try {
            val t = body.trimStart()
            val arr: JSONArray =
                if (t.startsWith("[")) JSONArray(t)
                else (JSONObject(t).optJSONArray("appointments") ?: JSONArray())
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                var text = ""
                for (k in listOf("title", "name", "text", "label")) {
                    val v = o.optString(k, "")
                    if (v.isNotBlank()) { text = v; break }
                }
                out.add(Due(o.optString("id", ""), if (text.isBlank()) "موعدك الآن" else text))
            }
        } catch (e: Exception) {
        }
        return out
    }

    // -------------------------------------------------------------------- ring

    private fun ring(text: String) {
        val nm = getSystemService(NotificationManager::class.java)

        /* التطبيق مفتوح قدامه؟ يبقى إشعار عادي وبس — مفيش رنة ولا شاشة مكالمة. */
        if (MainActivity.visible) {
            val open = mainPending()
            val n = Notification.Builder(this, CH_DUE)
                .setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle(text)
                .setContentText("موعدك الآن")
                .setContentIntent(open)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .build()
            nm.notify(NOTIF_RING, n)
            return
        }

        val pi = RingingActivity.pending(this, text)
        val canFsi = if (Build.VERSION.SDK_INT >= 34) nm.canUseFullScreenIntent() else true
        val n = Notification.Builder(this, if (canFsi) CH_RING else CH_RING_LOUD)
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
            startActivity(RingingActivity.intent(this, text).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) {
        }
    }

    private fun mainPending(): PendingIntent = PendingIntent.getActivity(
        this, 5, Intent(this, MainActivity::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    private fun warnAuth() {
        if (warned) return
        warned = true
        val nm = getSystemService(NotificationManager::class.java)
        val pi = PendingIntent.getActivity(
            this, 9, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val n = Notification.Builder(this, CH_RING_LOUD)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("افتح ونيس مرة")
            .setContentText("الدخول انتهى، والرنة مش هتشتغل غير لما تفتح التطبيق وتدخل تاني.")
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build()
        nm.notify(NOTIF_AUTH, n)
    }

    companion object {
        const val BASE = "https://wanees-server.sadamaony.workers.dev"
        private const val CH_SERVICE = "wanees_service"
        private const val CH_RING = "wanees_ring"
        private const val CH_RING_LOUD = "wanees_ring_loud"
        private const val CH_DUE = "wanees_due"
        private const val NOTIF_SERVICE = 1001
        private const val NOTIF_RING = 1002
        private const val NOTIF_AUTH = 1003

        fun start(ctx: Context) {
            if (Prefs.token(ctx).isEmpty()) return
            val i = Intent(ctx, ReminderService::class.java)
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
        }
    }
}
