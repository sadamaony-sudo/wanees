package com.sadamaony.wanees

import android.content.Context
import android.text.format.DateFormat
import java.util.Date

/** سطر تشخيص واحد يبان في التطبيق: آخر مزامنة، عدد المواعيد، عدد المنبّهات، أقرب منبّه. */
object Diag {
    private const val K_SYNC = "d_sync"
    private const val K_COUNT = "d_count"
    private const val K_ALARMS = "d_alarms"
    private const val K_NEXT = "d_next"
    private const val K_ERR = "d_err"

    fun syncOk(ctx: Context, count: Int) {
        Prefs.setLong(ctx, K_SYNC, System.currentTimeMillis())
        Prefs.setLong(ctx, K_COUNT, count.toLong())
        Prefs.setStr(ctx, K_ERR, "")
    }

    fun syncFailed(ctx: Context) {
        Prefs.setStr(ctx, K_ERR, "فشل الاتصال")
    }

    fun scheduled(ctx: Context, map: Map<String, Long>) {
        val now = System.currentTimeMillis()
        var next = 0L
        for (v in map.values) {
            if (v > now && (next == 0L || v < next)) next = v
        }
        Prefs.setLong(ctx, K_ALARMS, map.size.toLong())
        Prefs.setLong(ctx, K_NEXT, next)
    }

    /** يظهر سطر التشخيص بس لو فيه مشكلة فعلاً — الواجهة تفضل نضيفة. */
    fun problem(ctx: Context): Boolean {
        if (Prefs.getStr(ctx, K_ERR).isNotEmpty()) return true
        if (Prefs.getStr(ctx, "d_note").isNotEmpty()) return true
        val count = Prefs.getLong(ctx, K_COUNT, 0L)
        val alarms = Prefs.getLong(ctx, K_ALARMS, 0L)
        return count > 0L && alarms == 0L
    }

    fun note(ctx: Context, msg: String) {
        Prefs.setStr(ctx, "d_note", msg)
    }

    fun line(ctx: Context): String {
        val last = Prefs.getLong(ctx, K_SYNC, 0L)
        if (last == 0L) {
            val err = Prefs.getStr(ctx, K_ERR)
            return if (err.isEmpty()) "لسه ما اتعملتش مزامنة" else "مزامنة: " + err
        }
        val count = Prefs.getLong(ctx, K_COUNT, 0L)
        val alarms = Prefs.getLong(ctx, K_ALARMS, 0L)
        val next = Prefs.getLong(ctx, K_NEXT, 0L)
        val fmt = DateFormat.getTimeFormat(ctx)
        val sb = StringBuilder()
        sb.append("مزامنة ").append(fmt.format(Date(last)))
        sb.append(" · مواعيد ").append(count)
        sb.append(" · منبّهات ").append(alarms)
        if (next > System.currentTimeMillis()) sb.append(" · أقرب ").append(fmt.format(Date(next)))
        val note = Prefs.getStr(ctx, "d_note")
        if (note.isNotEmpty()) sb.append(" · ").append(note)
        return sb.toString()
    }
}
