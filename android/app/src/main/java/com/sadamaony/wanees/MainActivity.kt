package com.sadamaony.wanees

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout

/**
 * الشاشة الوحيدة: الموقع نفسه جوه WebView.
 * الموقع هو المصدر — أي تحديث عليه بيوصل من غير APK جديد.
 */
class MainActivity : Activity() {

    private lateinit var web: WebView

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = FrameLayout(this)
        root.setBackgroundColor(BG)
        web = WebView(this)
        root.addView(web, FrameLayout.LayoutParams(-1, -1))
        setContentView(root)

        web.setBackgroundColor(BG)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true
            loadWithOverviewMode = true
            cacheMode = WebSettings.LOAD_DEFAULT
            /* جوجل بترفض تسجيل الدخول جوه ويب فيو لو عرفت إنه ويب فيو */
            userAgentString = userAgentString.replace("; wv", "").replace(" Version/4.0", "")
        }
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true)

        web.addJavascriptInterface(Bridge(), "WaneesNative")
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                view?.evaluateJavascript(WATCH_JS, null)
            }
        }
        web.webChromeClient = WebChromeClient()
        web.loadUrl(SITE)

        askNotifications()
        ReminderService.start(this)
        askBattery()
    }

    override fun onResume() {
        super.onResume()
        web.evaluateJavascript(WATCH_JS, null)
        ReminderService.start(this)
    }

    @Deprecated("Android 13+ has predictive back, but this still works")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
    }

    /** الويب فيو بيبعت التوكن هنا أول ما الصفحة تحمّله — من غير ما المستخدم ينسخ حاجة. */
    inner class Bridge {
        @JavascriptInterface
        fun setToken(token: String?, exp: String?) {
            val t = (token ?: "").trim()
            if (t.isEmpty()) return
            runOnUiThread {
                if (Prefs.token(this@MainActivity) != t) {
                    Prefs.setToken(this@MainActivity, t)
                    ReminderService.start(this@MainActivity)
                }
            }
        }
    }

    private fun askNotifications() {
        if (Build.VERSION.SDK_INT < 33) return
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return
        try {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        } catch (e: Exception) {
        }
    }

    /** مرة واحدة بس: نطلب من أندرويد ما يقفلش الخدمة وقت النوم. */
    private fun askBattery() {
        if (Prefs.flag(this, "asked_battery")) return
        Prefs.setFlag(this, "asked_battery", true)
        try {
            val pm = getSystemService(PowerManager::class.java)
            if (pm.isIgnoringBatteryOptimizations(packageName)) return
            startActivity(
                Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
                    .setData(Uri.parse("package:$packageName"))
            )
        } catch (e: Exception) {
        }
    }

    companion object {
        const val SITE = "https://sadamaony-sudo.github.io/wanees/"
        private val BG = Color.parseColor("#0C0C18")

        private const val WATCH_JS = """
(function(){
  if (window.__waneesHooked) return;
  window.__waneesHooked = true;
  function push(){
    try{
      var raw = localStorage.getItem('wanees_session');
      if(!raw) return;
      var s = JSON.parse(raw);
      if(s && s.token) window.WaneesNative.setToken(String(s.token), String(s.expires_ms || s.exp || ''));
    }catch(e){}
  }
  push();
  setInterval(push, 3000);
})();
"""
    }
}
