package com.sadamaony.wanees

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.time.OffsetDateTime

/**
 * بدل الخدمة الشغالة على طول: منبّهات مضبوطة على ميعاد كل موعد.
 * مفيش أي إشعار دايم في الشريط — المنبّه بيصحّي التطبيق في ميعاده وبس.
 */
object AlarmScheduler {

    const val BASE = "https://wanees-server.sadamaony.workers.dev"
    const val ACTION_DUE = "com.sadamaony.wanees.DUE"
    const val ACTION_SYNC = "com.sadamaony.wanees.SYNC"
    private const val SYNC_EVERY_MS = 15 * 60 * 1000L

    class Item(val id: String, val text: String, val at: Long)

    /** إعادة قراءة المواعيد من السيرفر وضبط المنبّهات — في الخلفية. */
    fun sync(ctx: Context) {
        val app = ctx.applicationContext
        Thread { runSync(app) }.start()
    }

    private fun runSync(ctx: Context) {
        val token = Prefs.token(ctx)
        if (token.isEmpty()) return
        val items = fetch(ctx, token) ?: return
        apply(ctx, items)
        Prefs.setLastOk(ctx, System.currentTimeMillis())
    }

    private fun fetch(ctx: Context, token: String): List<Item>? {
        var conn: HttpURLConnection? = null
        try {
            conn = (URL("$BASE/api/appointments").openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                setRequestProperty("Authorization", "Bearer $token")
                connectTimeout = 15000
                readTimeout = 20000
            }
            val code = conn.responseCode
            if (code == 401) {
                Notify.warnAuth(ctx)
                return null
            }
            if (code !in 200..299) return null
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val t = body.trimStart()
            val arr = if (t.startsWith("[")) JSONArray(t)
            else (JSONObject(t).optJSONArray("appointments") ?: JSONArray())
            val now = System.currentTimeMillis()
            val out = ArrayList<Item>()
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val id = o.optString("id", "")
                var text = ""
                for (k in listOf("title", "name", "text", "label")) {
                    val v = o.optString(k, "")
                    if (v.isNotBlank()) { text = v; break }
                }
                val at = atOf(o)
                if (id.isEmpty() || at <= 0) continue
                if (at < now - 90_000L) continue
                out.add(Item(id, if (text.isBlank()) "موعدك الآن" else text, at))
            }
            return out
        } catch (e: Exception) {
            return null
        } finally {
            try { conn?.disconnect() } catch (e: Exception) {}
        }
    }

    private fun atOf(o: JSONObject): Long {
        for (k in listOf("at_ms", "atMs", "ts_ms", "when_ms", "at")) {
            if (!o.has(k)) continue
            val v = o.opt(k)
            if (v is Number) {
                val n = v.toLong()
                return if (n < 1_000_000_000_000L) n * 1000L else n
            }
            val s = o.optString(k, "").trim()
            if (s.isEmpty()) continue
            s.toLongOrNull()?.let { n -> return if (n < 1_000_000_000_000L) n * 1000L else n }
            try { return Instant.parse(s).toEpochMilli() } catch (e: Exception) {}
            try { return OffsetDateTime.parse(s).toInstant().toEpochMilli() } catch (e: Exception) {}
        }
        return 0L
    }

    private fun apply(ctx: Context, items: List<Item>) {
        val am = ctx.getSystemService(AlarmManager::class.java)
        val prev = Prefs.scheduled(ctx)
        val keep = HashMap<String, Long>()
        for (it in items) {
            keep[it.id] = it.at
            if (prev[it.id] == it.at) continue
            set(ctx, am, it.id, it.text, it.at)
        }
        for (id in prev.keys) {
            if (!keep.containsKey(id)) cancel(ctx, am, id)
        }
        Prefs.setScheduled(ctx, keep)
        armSyncWake(ctx, am)
    }

    private fun duePending(ctx: Context, id: String, text: String, at: Long): PendingIntent {
        val i = Intent(ctx, AlarmReceiver::class.java).apply {
            action = ACTION_DUE
            putExtra("id", id)
            putExtra("text", text)
            putExtra("at", at)
        }
        return PendingIntent.getBroadcast(
            ctx, id.hashCode(), i,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun set(ctx: Context, am: AlarmManager, id: String, text: String, at: Long) {
        val pi = duePending(ctx, id, text, at)
        try {
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            }
        } catch (e: SecurityException) {
            try { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi) } catch (e2: Exception) {}
        } catch (e: Exception) {
        }
    }

    private fun cancel(ctx: Context, am: AlarmManager, id: String) {
        try {
            am.cancel(duePending(ctx, id, "", 0L))
        } catch (e: Exception) {
        }
    }

    /** شبكة أمان: كل ربع ساعة نعيد المزامنة لو حاجة اتضافت من مكان تاني. */
    fun armSyncWake(ctx: Context, am: AlarmManager) {
        val i = Intent(ctx, AlarmReceiver::class.java).apply { action = ACTION_SYNC }
        val pi = PendingIntent.getBroadcast(
            ctx, 4242, i,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val whenAt = System.currentTimeMillis() + SYNC_EVERY_MS
        try {
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, whenAt, pi)
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, whenAt, pi)
            }
        } catch (e: Exception) {
            try { am.set(AlarmManager.RTC_WAKEUP, whenAt, pi) } catch (e2: Exception) {}
        }
    }

    /** المنبّه صحّى: إما إشعار (التطبيق قدامه) أو رنة زي مكالمة. */
    fun fire(ctx: Context, text: String) {
        if (MainActivity.visible) Notify.due(ctx, text) else Notify.ring(ctx, text)
    }
}
