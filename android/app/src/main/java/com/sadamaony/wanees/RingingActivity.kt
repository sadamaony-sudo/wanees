package com.sadamaony.wanees

import android.app.Activity
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/** شاشة «ونيس يرن عليك» — نفس شكل شاشة الرنة في الموقع. */
class RingingActivity : Activity() {

    private val ui = Handler(Looper.getMainLooper())
    private var bell: MediaPlayer? = null
    private var speech: MediaPlayer? = null
    private var vib: Vibrator? = null
    private var reminder = ""
    private lateinit var body: TextView
    private lateinit var status: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        reminder = intent?.getStringExtra(EXTRA_TEXT) ?: ""
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        try {
            val km = getSystemService(Context.KEYGUARD_SERVICE) as android.app.KeyguardManager
            if (km.isKeyguardLocked) km.requestDismissKeyguard(this, null)
        } catch (e: Exception) {
        }
        setContentView(buildUi())
        startRing()
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        val t = intent?.getStringExtra(EXTRA_TEXT) ?: return
        if (t.isNotBlank() && t != reminder) {
            reminder = t
            body.text = t
        }
    }

    override fun onDestroy() {
        stopAll()
        ui.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    // --------------------------------------------------------------------- ui

    private fun buildUi(): View {
        val root = LinearLayout(this)
        root.orientation = LinearLayout.VERTICAL
        root.gravity = Gravity.CENTER
        root.layoutDirection = View.LAYOUT_DIRECTION_RTL
        root.setPadding(dp(24), dp(24), dp(24), dp(24))
        root.background = GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            intArrayOf(Color.parseColor("#1B1533"), Color.parseColor("#0A0812"))
        )

        val ava = TextView(this)
        ava.text = "و"
        ava.setTextColor(Color.parseColor("#2A1804"))
        ava.textSize = 34f
        ava.gravity = Gravity.CENTER
        ava.setTypeface(null, android.graphics.Typeface.BOLD)
        val avaBg = GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            intArrayOf(Color.parseColor("#FFD696"), Color.parseColor("#C4832F"))
        )
        avaBg.shape = GradientDrawable.OVAL
        ava.background = avaBg
        root.addView(ava, LinearLayout.LayoutParams(dp(96), dp(96)).apply { bottomMargin = dp(14) })

        val who = TextView(this)
        who.text = "ونيس يرن عليك"
        who.setTextColor(Color.parseColor("#B3ADA4"))
        who.textSize = 15f
        who.gravity = Gravity.CENTER
        root.addView(who)

        body = TextView(this)
        body.text = if (reminder.isBlank()) "موعدك الآن" else reminder
        body.setTextColor(Color.parseColor("#F7F1E6"))
        body.textSize = 19f
        body.gravity = Gravity.CENTER
        body.setTypeface(null, android.graphics.Typeface.BOLD)
        root.addView(body, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6) })

        status = TextView(this)
        status.text = "بيرن…"
        status.setTextColor(Color.parseColor("#837D75"))
        status.textSize = 12.5f
        status.gravity = Gravity.CENTER
        root.addView(status, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6) })

        val row = LinearLayout(this)
        row.orientation = LinearLayout.HORIZONTAL
        row.layoutDirection = View.LAYOUT_DIRECTION_RTL
        row.gravity = Gravity.CENTER
        row.weightSum = 2f
        root.addView(row, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(26) })

        val thanks = TextView(this)
        thanks.text = "شكرًا"
        thanks.setTextColor(Color.parseColor("#F7F1E6"))
        thanks.textSize = 15f
        thanks.setTypeface(null, android.graphics.Typeface.BOLD)
        thanks.gravity = Gravity.CENTER
        thanks.setPadding(0, dp(15), 0, dp(15))
        val thBg = GradientDrawable()
        thBg.cornerRadius = dp(16).toFloat()
        thBg.setColor(Color.parseColor("#14FFFFFF"))
        thBg.setStroke(dp(1), Color.parseColor("#17FFFFFF"))
        thanks.background = thBg
        thanks.setOnClickListener { stopAll(); finish() }
        row.addView(thanks, LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = dp(7) })

        val accept = TextView(this)
        accept.text = "رد"
        accept.setTextColor(Color.parseColor("#06251A"))
        accept.textSize = 15f
        accept.setTypeface(null, android.graphics.Typeface.BOLD)
        accept.gravity = Gravity.CENTER
        accept.setPadding(0, dp(15), 0, dp(15))
        val acBg = GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            intArrayOf(Color.parseColor("#5FD39A"), Color.parseColor("#2F9E6B"))
        )
        acBg.cornerRadius = dp(16).toFloat()
        accept.background = acBg
        accept.setOnClickListener { onAccept() }
        row.addView(accept, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = dp(7) })

        return root
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    // ------------------------------------------------------------------- audio

    private fun startRing() {
        try {
            bell = MediaPlayer.create(this, R.raw.ring_bell)
            bell?.isLooping = true
            bell?.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            bell?.start()
        } catch (e: Exception) {
            bell = null
        }
        try {
            val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val max = am.getStreamMaxVolume(AudioManager.STREAM_RING)
            am.setStreamVolume(AudioManager.STREAM_RING, max, 0)
        } catch (e: Exception) {
        }
        try {
            vib = if (Build.VERSION.SDK_INT >= 31) {
                (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            }
            vib?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 500, 250, 500, 250, 500), 1))
        } catch (e: Exception) {
        }
        ui.postDelayed({ if (!isFinishing) missed() }, 45_000L)
    }

    private fun stopAll() {
        try { bell?.stop(); bell?.release() } catch (e: Exception) {}
        bell = null
        try { speech?.stop(); speech?.release() } catch (e: Exception) {}
        speech = null
        try { vib?.cancel() } catch (e: Exception) {}
        val nm = getSystemService(android.app.NotificationManager::class.java)
        try { nm.cancel(1002) } catch (e: Exception) {}
    }

    private fun missed() {
        status.text = "فاتتك الرنة"
        stopAll()
        finish()
    }

    private fun onAccept() {
        status.text = "بسمعك…"
        try { bell?.stop(); bell?.release() } catch (e: Exception) {}
        bell = null
        try { vib?.cancel() } catch (e: Exception) {}
        speak(reminder)
    }

    private fun speak(text: String) {
        Thread {
            val f = fetchTts(text)
            ui.post {
                if (f == null) {
                    status.text = text
                    ui.postDelayed({ if (!isFinishing) { stopAll(); finish() } }, 1500)
                    return@post
                }
                try {
                    speech = MediaPlayer().apply {
                        setAudioAttributes(
                            AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_MEDIA)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                .build()
                        )
                        setDataSource(f.absolutePath)
                        setOnCompletionListener { if (!isFinishing) { stopAll(); finish() } }
                        prepare()
                        start()
                    }
                } catch (e: Exception) {
                    stopAll(); finish()
                }
            }
        }.start()
    }

    private fun fetchTts(text: String): File? {
        val token = Prefs.token(this)
        if (token.isEmpty() || text.isBlank()) return null
        var conn: HttpURLConnection? = null
        try {
            conn = (URL("${ReminderService.BASE}/api/tts").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 15000
                readTimeout = 30000
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Authorization", "Bearer $token")
            }
            val payload = "{\"text\":${quote(text)},\"voice\":\"man\",\"dialect\":\"eg\"}"
            conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
            if (conn.responseCode !in 200..299) return null
            val f = File(cacheDir, "tts_${System.currentTimeMillis()}.mp3")
            conn.inputStream.use { input -> f.outputStream().use { input.copyTo(it) } }
            return if (f.length() > 0) f else null
        } catch (e: Exception) {
            return null
        } finally {
            try { conn?.disconnect() } catch (e: Exception) {}
        }
    }

    private fun quote(s: String): String {
        val sb = StringBuilder("\"")
        for (c in s) {
            when (c) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("")
                else -> if (c < ' ') sb.append(' ') else sb.append(c)
            }
        }
        return sb.append('"').toString()
    }

    companion object {
        private const val EXTRA_TEXT = "text"

        fun intent(ctx: Context, text: String): Intent =
            Intent(ctx, RingingActivity::class.java).putExtra(EXTRA_TEXT, text)

        fun pending(ctx: Context, text: String): PendingIntent {
            val i = intent(ctx, text)
            i.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            return PendingIntent.getActivity(
                ctx, 7, i,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }
    }
}
