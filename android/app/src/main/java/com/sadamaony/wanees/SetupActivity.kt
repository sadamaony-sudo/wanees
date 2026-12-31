package com.sadamaony.wanees

import android.Manifest
import android.app.Activity
import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView

/**
 * شاشة واحدة أول مرة (وبتظهر تاني لو حاجة اتقفلت): بتقول إيه اللي ونيس محتاجه وليه،
 * وتطلب الأذونات بنفسها بدل ما صدام يلف في إعدادات أندرويد.
 */
class SetupActivity : Activity() {

    private lateinit var notifRow: TextView
    private lateinit var micRow: TextView
    private lateinit var ringRow: TextView
    private lateinit var battRow: TextView
    private lateinit var exactRow: TextView
    private lateinit var mainBtn: TextView
    private lateinit var hint: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(buildUi())
    }

    override fun onResume() {
        super.onResume()
        paint()
    }

    // --------------------------------------------------------------------- ui

    private fun buildUi(): View {
        val root = LinearLayout(this)
        root.orientation = LinearLayout.VERTICAL
        root.gravity = Gravity.CENTER
        root.layoutDirection = View.LAYOUT_DIRECTION_RTL
        root.setPadding(dp(26), dp(30), dp(26), dp(26))
        root.background = GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            intArrayOf(Color.parseColor("#1B1533"), Color.parseColor("#0A0812"))
        )

        val title = TextView(this)
        title.text = "قبل أن نبدأ"
        title.setTextColor(Color.parseColor("#F7F1E6"))
        title.textSize = 24f
        title.gravity = Gravity.CENTER
        title.setTypeface(null, android.graphics.Typeface.BOLD)
        root.addView(title)

        val sub = TextView(this)
        sub.text = "يحتاج ونيس إلى هذه الأذونات حتى يعمل والتطبيق مغلق:"
        sub.setTextColor(Color.parseColor("#B3ADA4"))
        sub.textSize = 14f
        sub.gravity = Gravity.CENTER
        root.addView(sub, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(10) })

        notifRow = addRow(root, "الإشعارات", "حتى يصل التذكير إلى هاتفك في وقته.")
        micRow = addRow(root, "الميكروفون", "حتى تتحدث مع ونيس بصوتك، في الرسائل والمكالمة.")
        ringRow = addRow(root, "شاشة الرنين", "حتى يظهر التذكير كمكالمة على الشاشة الكاملة.")
        battRow = addRow(root, "البطارية", "حتى لا يوقف أندرويد المنبّه وقت نوم الهاتف.")
        exactRow = addRow(root, "المنبهات الدقيقة", "حتى يرنّ في الميعاد بالظبط، لا متأخرًا.")

        hint = TextView(this)
        hint.setTextColor(Color.parseColor("#837D75"))
        hint.textSize = 12.5f
        hint.gravity = Gravity.CENTER
        hint.setPadding(0, dp(16), 0, 0)
        root.addView(hint, LinearLayout.LayoutParams(-1, -2))

        mainBtn = TextView(this)
        mainBtn.setTextColor(Color.parseColor("#06251A"))
        mainBtn.textSize = 15f
        mainBtn.setTypeface(null, android.graphics.Typeface.BOLD)
        mainBtn.gravity = Gravity.CENTER
        mainBtn.setPadding(0, dp(16), 0, dp(16))
        val bg = GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            intArrayOf(Color.parseColor("#5FD39A"), Color.parseColor("#2F9E6B"))
        )
        bg.cornerRadius = dp(16).toFloat()
        mainBtn.background = bg
        mainBtn.setOnClickListener { onPrimary() }
        root.addView(mainBtn, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(22) })

        val skip = TextView(this)
        skip.text = "تخطي الآن — يمكنك تفعيلها لاحقًا من إعدادات التطبيق"
        skip.setTextColor(Color.parseColor("#837D75"))
        skip.textSize = 12.5f
        skip.gravity = Gravity.CENTER
        skip.setPadding(0, dp(16), 0, 0)
        skip.setOnClickListener { done() }
        root.addView(skip, LinearLayout.LayoutParams(-1, -2))

        return root
    }

    private fun addRow(root: LinearLayout, name: String, why: String): TextView {
        val box = LinearLayout(this)
        box.orientation = LinearLayout.VERTICAL
        box.layoutDirection = View.LAYOUT_DIRECTION_RTL
        box.setPadding(dp(16), dp(12), dp(16), dp(12))
        val b = GradientDrawable()
        b.cornerRadius = dp(14).toFloat()
        b.setColor(Color.parseColor("#14FFFFFF"))
        b.setStroke(dp(1), Color.parseColor("#17FFFFFF"))
        box.background = b

        val h = TextView(this)
        h.text = name
        h.setTextColor(Color.parseColor("#F7F1E6"))
        h.textSize = 15f
        h.setTypeface(null, android.graphics.Typeface.BOLD)
        box.addView(h)

        val w = TextView(this)
        w.text = why
        w.setTextColor(Color.parseColor("#B3ADA4"))
        w.textSize = 13f
        box.addView(w)

        root.addView(box, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(10) })
        return h
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    // ------------------------------------------------------------------ state

    private fun notifOk(): Boolean =
        Build.VERSION.SDK_INT < 33 ||
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    private fun micOk(): Boolean =
        checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    private fun ringOk(): Boolean {
        if (Build.VERSION.SDK_INT < 34) return true
        return getSystemService(NotificationManager::class.java).canUseFullScreenIntent()
    }

    private fun battOk(): Boolean {
        return try {
            val pm = getSystemService(PowerManager::class.java)
            pm.isIgnoringBatteryOptimizations(packageName)
        } catch (e: Exception) {
            true
        }
    }

    private fun exactOk(): Boolean {
        if (Build.VERSION.SDK_INT < 31) return true
        return try {
            getSystemService(AlarmManager::class.java).canScheduleExactAlarms()
        } catch (e: Exception) {
            true
        }
    }

    private fun paint() {
        notifRow.text = mark("الإشعارات", notifOk())
        micRow.text = mark("الميكروفون", micOk())
        ringRow.text = mark("شاشة الرنين", ringOk())
        battRow.text = mark("البطارية", battOk())
        exactRow.text = mark("المنبهات الدقيقة", exactOk())

        val all = notifOk() && micOk() && ringOk() && battOk() && exactOk()
        mainBtn.text = if (all) "ابدأ" else "السماح"
        hint.text = when {
            all -> "كل شيء جاهز — التذكير هيرنّ والتطبيق مقفول."
            !notifOk() && !canAsk(Manifest.permission.POST_NOTIFICATIONS) ->
                "الإشعارات مرفوضة. اضغط «السماح» وهيوديك لإعدادات الإشعارات."
            !micOk() && !canAsk(Manifest.permission.RECORD_AUDIO) ->
                "الميكروفون مرفوض. اضغط «السماح» وهيوديك للإعدادات."
            else -> "سيظهر لك أندرويد سؤال أو اثنان — اضغط «السماح» في كل مرة."
        }
    }

    private fun mark(name: String, ok: Boolean): String = (if (ok) "✓ " else "✗ ") + name

    private fun canAsk(p: String): Boolean =
        try {
            Build.VERSION.SDK_INT < 23 || shouldShowRequestPermissionRationale(p)
        } catch (e: Exception) {
            true
        }

    // ---------------------------------------------------------------- actions

    private fun onPrimary() {
        /* ١) أذونات أندرويد العادية */
        val need = ArrayList<String>()
        if (!notifOk()) need.add(Manifest.permission.POST_NOTIFICATIONS)
        if (!micOk()) need.add(Manifest.permission.RECORD_AUDIO)
        if (need.isNotEmpty() && (canAsk(need[0]) || Build.VERSION.SDK_INT < 33)) {
            try {
                requestPermissions(need.toTypedArray(), REQ_PERMS)
                return
            } catch (e: Exception) {
            }
        }
        /* ٢) البطارية: استثناء من تحسين البطارية */
        if (!battOk()) {
            if (openBatteryExemption()) return
        }
        /* ٣) شاشة الرنين */
        if (!ringOk()) {
            if (openRingSettings()) return
        }
        /* ٤) المنبهات الدقيقة */
        if (!exactOk()) {
            if (openExactSettings()) return
        }
        if (notifOk() && micOk()) {
            done()
            return
        }
        openAppSettings()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQ_PERMS) return
        paint()
        if (notifOk() && micOk()) {
            hint.text = "تم. باقي خطوة أو خطوتين لو ظهرت."
        }
    }

    private fun openBatteryExemption(): Boolean {
        return try {
            startActivity(
                Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
                    .setData(Uri.parse("package:$packageName"))
            )
            true
        } catch (e: Exception) {
            try {
                startActivity(
                    Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                )
                true
            } catch (e2: Exception) {
                false
            }
        }
    }

    private fun openExactSettings(): Boolean {
        if (Build.VERSION.SDK_INT < 31) return false
        return try {
            startActivity(
                Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM)
                    .setData(Uri.parse("package:$packageName"))
            )
            true
        } catch (e: Exception) {
            false
        }
    }

    private fun openRingSettings(): Boolean {
        if (Build.VERSION.SDK_INT < 34) return false
        return try {
            startActivity(
                Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT)
                    .setData(Uri.parse("package:$packageName"))
            )
            true
        } catch (e: Exception) {
            false
        }
    }

    private fun openAppSettings() {
        try {
            startActivity(
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
            )
        } catch (e: Exception) {
            try {
                startActivity(
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
                        .setData(Uri.parse("package:$packageName"))
                )
            } catch (e2: Exception) {
            }
        }
    }

    private fun done() {
        Prefs.setFlag(this, "setup_done", true)
        Prefs.setLong(this, "setup_shown", System.currentTimeMillis())
        startActivity(Intent(this, MainActivity::class.java))
        finish()
    }

    companion object {
        private const val REQ_PERMS = 21
    }
}
