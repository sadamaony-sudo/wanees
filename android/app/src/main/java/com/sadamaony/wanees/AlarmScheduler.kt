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
import java.text.SimpleDateFormat
import java.time.Instant
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.util.Locale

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
        armSyncWake(ctx, ctx.getSystemService(AlarmManager::class.java))
        val token = Prefs.token(ctx)
        if (token.isEmpty()) return
        val items = fetch(ctx, token)
        if (items == null) {
            Diag.syncFailed(ctx)
            return
        }
        Diag.syncOk(ctx, items.size)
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
            var skipped = 0
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val id = o.optString("id", "")
                var text = ""
                for (k in listOf("title", "name", "text", "label")) {
                    val v = o.optString(k, "")
                    if (v.isNotBlank()) { text = v; break }
                }
                val at = atOf(o)
                if (id.isEmpty() || at <= 0) {
                    skipped++
                    continue
                }
                if (at < now - 90_000L) continue
                out.add(Item(id, if (text.isBlank()) "موعدك الآن" else text, at))
            }
            Diag.note(ctx, if (skipped > 0) "اتخطى $skipped وقت غلط" else "")
            return out
        } catch (e: Exception) {
            return null
        } finally {
            try { conn?.disconnect() } catch (e: Exception) {}
        }
    }

    /** when_ms بالملي. لو جاي بالثواني (١٢ رقم) بنحوّله، ولو رقم مش منطقي بنعتبره غلط. */
    internal fun normMs(n: Long): Long = when {
        n >= 1_000_000_000_000L -> n          /* مللي ثانية (١٣ رقم) */
        n >= 1_000_000_000L -> n * 1000L      /* ثواني (١٠ أرقام) */
        else -> 0L                           /* رقم مش صالح */
    }

    internal fun atOf(o: JSONObject): Long {
        for (k in listOf("at_ms", "atMs", "ts_ms", "when_ms", "at", "when", "time")) {
            if (!o.has(k)) continue
            val v = o.opt(k)
            if (v is Number) return normMs(v.toLong())
            val s = o.optString(k, "").trim()
            if (s.isEmpty()) continue
            s.toLongOrNull()?.let { n -> return normMs(n) }
            /* ISO بمنطقة زمنية */
            try { return Instant.parse(s).toEpochMilli() } catch (e: Exception) {}
            try { return OffsetDateTime.parse(s).toInstant().toEpochMilli() } catch (e: Exception) {}
            /* تاريخ محلي من غير منطقة: بتوقيت الجهاز (القاهرة) */
            try {
                return LocalDateTime.parse(s).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
            } catch (e: Exception) {}
            for (pat in listOf("yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd'T'HH:mm", "yyyy-MM-dd HH:mm")) {
                try {
                    val f = SimpleDateFormat(pat, Locale.US)
                    f.isLenient = false
                    val d = f.parse(s)
                    if (d != null) return d.time
                } catch (e: Exception) {
                }
            }
        }
        return 0L
    }

    /** مواعيد السيرفر (اللي ونيس بيعملها في الشات). */
    private fun apply(ctx: Context, items: List<Item>) = applySet(ctx, "srv:", items)

    /** تذكيرات الموقع المحفوظة في المتصفح — بنقراها من الصفحة نفسها. */
    fun applyLocal(ctx: Context, items: List<Item>) {
        val app = ctx.applicationContext
        applySet(app, "loc:", items)
    }

    internal class Plan(
        val merged: Map<String, Long>,
        val toSet: List<Item>,
        val toCancel: List<String>
    )

    /**
     * قرار الجدولة من غير أي لمسة لأندرويد — عشان يتختبر.
     * قاعدة مهمة: قائمة فاضية مش معناها إن مفيش مواعيد، فمبنلغيش حاجة بسببها.
     */
    internal fun planSet(prev: Map<String, Long>, prefix: String, items: List<Item>): Plan {
        val merged = HashMap<String, Long>()
        for ((k, v) in prev) if (!k.startsWith(prefix)) merged[k] = v

        val toSet = ArrayList<Item>()
        for (it in items) {
            val key = prefix + it.id
            merged[key] = it.at
            if (prev[key] != it.at) toSet.add(it)
        }

        val toCancel = ArrayList<String>()
        if (items.isNotEmpty()) {
            for ((k, v) in prev) {
                if (k.startsWith(prefix) && !merged.containsKey(k)) toCancel.add(k)
            }
        } else {
            for ((k, v) in prev) {
                if (k.startsWith(prefix) && v > System.currentTimeMillis()) merged[k] = v
            }
        }
        return Plan(merged, toSet, toCancel)
    }

    private fun applySet(ctx: Context, prefix: String, items: List<Item>) {
        val am = ctx.getSystemService(AlarmManager::class.java)
        val prev = Prefs.scheduled(ctx)
        val plan = planSet(prev, prefix, items)
        for (it in plan.toSet) set(ctx, am, prefix + it.id, it.text, it.at)
        for (k in plan.toCancel) cancel(ctx, am, k)
        Prefs.setScheduled(ctx, plan.merged)
        Diag.scheduled(ctx, plan.merged)
        armSyncWake(ctx, am)
    }

    private fun duePending(ctx: Context, id: String, text: String, at: Long): PendingIntent {
        val i = Intent(ctx, AlarmReceiver::class.java).apply {
            action = ACTION_DUE
            putExtra("key", id)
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
