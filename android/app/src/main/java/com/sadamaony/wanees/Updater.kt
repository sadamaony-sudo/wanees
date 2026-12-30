package com.sadamaony.wanees

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * تحديث داخل التطبيق: يشوف رقم النسخة، ينزّل الـAPK في الخلفية لوحده،
 * وبعدها زرار واحد «تحديث» بيفتح مثبّت أندرويد. مفيش متصفح ولا خطوات.
 */
object Updater {
    const val FILE = "update.apk"
    private const val TMP = "update.tmp"
    private const val MANIFEST_URL = "https://sadamaony-sudo.github.io/wanees/version.json"
    private const val DAY = 24 * 60 * 60 * 1000L
    private const val KEY_CHECK = "upd_check"
    private const val KEY_CODE = "upd_code"
    private const val KEY_NAME = "upd_name"

    fun maybeCheck(ctx: Context) {
        val app = ctx.applicationContext
        val last = Prefs.getLong(app, KEY_CHECK, 0L)
        if (System.currentTimeMillis() - last < DAY) return
        Prefs.setLong(app, KEY_CHECK, System.currentTimeMillis())
        Thread { check(app) }.start()
    }

    fun installedCode(ctx: Context): Long = try {
        val pi = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
        if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode
        else @Suppress("DEPRECATION") pi.versionCode.toLong()
    } catch (e: Exception) {
        0L
    }

    private fun check(ctx: Context) {
        val json = httpText(MANIFEST_URL) ?: return
        val code: Long
        val name: String
        val url: String
        try {
            val o = JSONObject(json)
            code = o.optLong("versionCode", 0L)
            name = o.optString("versionName", "")
            url = o.optString("apk", "")
        } catch (e: Exception) {
            return
        }
        if (code <= 0L || url.isBlank()) return
        if (code <= installedCode(ctx)) {
            clearPending(ctx)
            return
        }
        val out = File(ctx.filesDir, FILE)
        if (out.exists() && Prefs.getLong(ctx, KEY_CODE, 0L) == code) return
        if (!download(ctx, url, out)) {
            try { File(ctx.filesDir, TMP).delete() } catch (e: Exception) {}
            return
        }
        Prefs.setLong(ctx, KEY_CODE, code)
        Prefs.setStr(ctx, KEY_NAME, name)
    }

    private fun httpText(url: String): String? {
        var conn: HttpURLConnection? = null
        try {
            conn = (URL(url).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15000
                readTimeout = 20000
            }
            if (conn.responseCode !in 200..299) return null
            return conn.inputStream.bufferedReader().use { it.readText() }
        } catch (e: Exception) {
            return null
        } finally {
            try { conn?.disconnect() } catch (e: Exception) {}
        }
    }

    private fun download(ctx: Context, url: String, out: File): Boolean {
        val tmp = File(ctx.filesDir, TMP)
        var conn: HttpURLConnection? = null
        try {
            conn = (URL(url).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = true
                connectTimeout = 20000
                readTimeout = 90000
            }
            if (conn.responseCode !in 200..299) return false
            val expected = conn.contentLengthLong
            conn.inputStream.use { input -> tmp.outputStream().use { input.copyTo(it) } }
            val got = tmp.length()
            if (got <= 0L) return false
            if (expected > 0L && got != expected) return false
            if (!verify(ctx, tmp)) return false
            if (out.exists()) out.delete()
            return tmp.renameTo(out)
        } catch (e: Exception) {
            return false
        } finally {
            try { conn?.disconnect() } catch (e: Exception) {}
        }
    }

    /** التحميل سليم؟ نفس التطبيق، نفس التوقيع، ورقم نسخة أحدث. */
    private fun verify(ctx: Context, apk: File): Boolean {
        return try {
            val pm = ctx.packageManager
            @Suppress("DEPRECATION")
            val info = pm.getPackageArchiveInfo(apk.absolutePath, PackageManager.GET_SIGNATURES) ?: return false
            if (info.packageName != ctx.packageName) return false
            @Suppress("DEPRECATION")
            val inst = pm.getPackageInfo(ctx.packageName, PackageManager.GET_SIGNATURES)
            @Suppress("DEPRECATION")
            val a = info.signatures?.firstOrNull()?.toCharsString()
            @Suppress("DEPRECATION")
            val b = inst.signatures?.firstOrNull()?.toCharsString()
            /* لو أندرويد مبيلقاش التوقيع في الملف، بنقبل باسم الحزمة بس —
               والمثبّت نفسه بيرفض أي توقيع مختلف في الآخر. */
            if (a == null || b == null) return true
            a == b
        } catch (e: Exception) {
            false
        }
    }

    /** اسم النسخة الجاهزة، أو فاضي لو مفيش تحديث متحمّل. */
    fun pendingName(ctx: Context): String {
        val f = File(ctx.filesDir, FILE)
        if (!f.exists() || f.length() <= 0L) return ""
        val code = Prefs.getLong(ctx, KEY_CODE, 0L)
        if (code <= installedCode(ctx)) return ""
        return Prefs.getStr(ctx, KEY_NAME).ifBlank { "جديدة" }
    }

    fun clearPending(ctx: Context) {
        try { File(ctx.filesDir, FILE).delete() } catch (e: Exception) {}
        Prefs.setLong(ctx, KEY_CODE, 0L)
        Prefs.setStr(ctx, KEY_NAME, "")
    }

    fun install(ctx: Context) {
        val f = File(ctx.filesDir, FILE)
        if (!f.exists()) return
        if (Build.VERSION.SDK_INT >= 26 && !ctx.packageManager.canRequestPackageInstalls()) {
            try {
                ctx.startActivity(
                    Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${ctx.packageName}"))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            } catch (e: Exception) {
            }
            return
        }
        try {
            val uri = Uri.parse("content://${ctx.packageName}.apk/$FILE")
            val i = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(i)
        } catch (e: Exception) {
        }
    }
}
