package com.sadamaony.wanees

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.webkit.WebResourceRequest
import android.os.Build
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.ValueCallback
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView

/**
 * الشاشة الوحيدة: الموقع نفسه جوه WebView.
 * الموقع هو المصدر — أي تحديث عليه بيوصل من غير APK جديد.
 */
class MainActivity : Activity() {

    private lateinit var web: WebView
    private var authTokenPending = ""
    private var injectedOnce = false
    private var pendingAudio: PermissionRequest? = null
    private var pendingFile: ValueCallback<Array<Uri>>? = null
    private lateinit var updateBtn: TextView
    private lateinit var diagLabel: TextView
    private var tickCount = 0
    private val ui = android.os.Handler(android.os.Looper.getMainLooper())
    private val updateTick = object : Runnable {
        override fun run() {
            refreshUpdate()
            tickCount++
            if (tickCount % 2 == 0) AlarmScheduler.sync(this@MainActivity)
            try {
                diagLabel.text = Diag.line(this@MainActivity)
            } catch (e: Exception) {
            }
            ui.postDelayed(this, 15_000L)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = FrameLayout(this)
        root.setBackgroundColor(BG)
        web = WebView(this)
        root.addView(web, FrameLayout.LayoutParams(-1, -1))
        val testBtn = TextView(this)
        testBtn.text = "جرّب الرنة"
        testBtn.textSize = 11f
        testBtn.gravity = android.view.Gravity.CENTER
        testBtn.setTextColor(Color.parseColor("#F7F1E6"))
        testBtn.setPadding(18, 8, 18, 8)
        val tbg = android.graphics.drawable.GradientDrawable()
        tbg.cornerRadius = 12f * resources.displayMetrics.density
        tbg.setColor(Color.parseColor("#3317172C"))
        tbg.setStroke(1, Color.parseColor("#33FFFFFF"))
        testBtn.background = tbg
        testBtn.setOnClickListener {
            try {
                startActivity(RingingActivity.intent(this, "دي تجربة — كده بالظبط هيرنّ عليك في ميعادك."))
            } catch (e: Exception) {
            }
        }
        root.addView(testBtn, FrameLayout.LayoutParams(-2, -2, android.view.Gravity.TOP or android.view.Gravity.START).apply {
            leftMargin = (10 * resources.displayMetrics.density).toInt()
            topMargin = (8 * resources.displayMetrics.density).toInt()
        })

        val diag = TextView(this)
        diag.textSize = 10f
        diag.setTextColor(Color.parseColor("#B3ADA4"))
        diag.setPadding(10, 4, 10, 4)
        diagLabel = diag
        root.addView(diag, FrameLayout.LayoutParams(-2, -2, android.view.Gravity.TOP or android.view.Gravity.START).apply {
            leftMargin = (10 * resources.displayMetrics.density).toInt()
            topMargin = (40 * resources.displayMetrics.density).toInt()
        })

        updateBtn = TextView(this)
        updateBtn.visibility = View.GONE
        updateBtn.textSize = 14f
        updateBtn.gravity = android.view.Gravity.CENTER
        updateBtn.setTextColor(Color.parseColor("#06251A"))
        updateBtn.setTypeface(null, android.graphics.Typeface.BOLD)
        updateBtn.setPadding(0, 14, 0, 14)
        val ubg = android.graphics.drawable.GradientDrawable(
            android.graphics.drawable.GradientDrawable.Orientation.TL_BR,
            intArrayOf(Color.parseColor("#FFD696"), Color.parseColor("#C4832F"))
        )
        ubg.cornerRadius = 14f * resources.displayMetrics.density
        updateBtn.background = ubg
        updateBtn.setOnClickListener { Updater.install(this) }
        root.addView(updateBtn, FrameLayout.LayoutParams(-1, -2, android.view.Gravity.BOTTOM).apply {
            leftMargin = (16 * resources.displayMetrics.density).toInt()
            rightMargin = (16 * resources.displayMetrics.density).toInt()
            bottomMargin = (18 * resources.displayMetrics.density).toInt()
        })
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
            /* اللينكات اللي target=_blank تتحوّل للتنقّل العادي، وبعدها بنمسكها فوق */
            setSupportMultipleWindows(false)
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
                view?.evaluateJavascript(REMINDERS_JS, null)
                if (authTokenPending.isNotEmpty() && !injectedOnce) {
                    injectedOnce = true
                    val js = "(function(){try{if(!localStorage.getItem('wanees_session')){" +
                        "localStorage.setItem('wanees_session',JSON.stringify({token:" + jsString(authTokenPending) + "}));" +
                        "location.reload();}}catch(e){}})();"
                    view?.evaluateJavascript(js, null)
                }
            }

            override fun shouldOverrideUrlLoading(view: WebView?, req: WebResourceRequest?): Boolean {
                val uri = req?.url ?: return false
                val raw = uri.toString()
                val scheme = (uri.scheme ?: "").lowercase()
                val host = (uri.host ?: "").lowercase()

                /* تسجيل الدخول بجوجل: كروم مش الويب فيو */
                if (req != null && req.isForMainFrame && host.contains("accounts.google.com")) {
                    openInChrome()
                    return true
                }

                /* أي حاجة جوه موقعنا نفسه: تفضل هنا */
                val ours = scheme == "http" || scheme == "https"
                if (ours && (host == OUR_HOST || host.endsWith("." + OUR_HOST))) return false

                /* كل حاجة تانية (واتساب، تليفون، ميل، أي موقع بره): بره التطبيق */
                openExternal(raw)
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: FileChooserParams?
            ): Boolean {
                pendingFile?.onReceiveValue(null)
                pendingFile = callback
                val intent = try {
                    params?.createIntent()
                } catch (e: Exception) {
                    null
                } ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                }
                return try {
                    @Suppress("DEPRECATION")
                    startActivityForResult(intent, REQ_FILE)
                    true
                } catch (e: Exception) {
                    pendingFile = null
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                if (!request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                    request.deny()
                    return
                }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                } else {
                    pendingAudio = request
                    try {
                        requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_MIC)
                    } catch (e: Exception) {
                        request.deny()
                        pendingAudio = null
                    }
                }
            }
        }

        val fromLink = tokenFromLink(intent)
        if (fromLink.isNotEmpty()) {
            authTokenPending = fromLink
            Prefs.setToken(this, fromLink)
            web.loadUrl(appTokenUrl(fromLink))
        } else {
            web.loadUrl(SITE)
        }

        Notify.ensure(this)
        Updater.maybeCheck(this)
        if (!Prefs.flag(this, "setup_done")) {
            try { startActivity(Intent(this, SetupActivity::class.java)) } catch (e: Exception) {}
        }
        AlarmScheduler.sync(this)
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        val t = tokenFromLink(intent)
        if (t.isNotEmpty()) {
            authTokenPending = t
            injectedOnce = false
            Prefs.setToken(this, t)
            web.loadUrl(appTokenUrl(t))
            AlarmScheduler.sync(this)
        }
    }

    override fun onResume() {
        super.onResume()
        visible = true
        Updater.maybeCheck(this)
        ui.removeCallbacks(updateTick)
        ui.post(updateTick)
        web.evaluateJavascript(WATCH_JS, null)
        web.evaluateJavascript(REMINDERS_JS, null)
        AlarmScheduler.sync(this)
    }

    override fun onPause() {
        super.onPause()
        visible = false
        ui.removeCallbacks(updateTick)
    }

    @Deprecated("Android 13+ has predictive back, but this still works")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
    }

    /** الويب فيو بيبعت التوكن هنا أول ما الصفحة تحمّله — من غير ما المستخدم ينسخ حاجة. */
    inner class Bridge {
        /** تذكيرات الموقع من الـIndexedDB: بنضبط لها منبّهات نيتف. */
        @JavascriptInterface
        fun setReminders(json: String?) {
            val raw = (json ?: "").trim()
            if (raw.isEmpty()) return
            val items = ArrayList<AlarmScheduler.Item>()
            try {
                val arr = org.json.JSONArray(raw)
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val id = o.optString("id", "")
                    val at = o.optLong("at_ms", 0L)
                    if (id.isEmpty() || at <= 0L) continue
                    val text = o.optString("text", "").ifBlank { "موعدك الآن" }
                    items.add(AlarmScheduler.Item(id, text, at))
                }
            } catch (e: Exception) {
                return
            }
            runOnUiThread { AlarmScheduler.applyLocal(this@MainActivity, items) }
        }

        /** الموقع بيقول للتطبيق: في موعد اتضاف/اتلغى — اضبط المنبّهات. */
        @JavascriptInterface
        fun syncNow() {
            runOnUiThread { AlarmScheduler.sync(this@MainActivity) }
        }

        @JavascriptInterface
        fun setToken(token: String?, exp: String?) {
            val t = (token ?: "").trim()
            if (t.isEmpty()) return
            runOnUiThread {
                if (Prefs.token(this@MainActivity) != t) {
                    Prefs.setToken(this@MainActivity, t)
                    AlarmScheduler.sync(this@MainActivity)
                }
            }
        }
    }


    /** wanees://auth?token=... — اللي بيرجع من تاب كروم بعد تسجيل الدخول بجوجل. */
    private fun tokenFromLink(i: Intent?): String {
        val d = i?.data ?: return ""
        if (!"wanees".equals(d.scheme, true)) return ""
        if (!"auth".equals(d.host, true)) return ""
        return (d.getQueryParameter("token") ?: "").trim()
    }

    private fun appTokenUrl(token: String): String =
        SITE + "?app_token=" + Uri.encode(token)

    /** الدخول بجوجل مرفوض جوه الويب فيو، فبنفتحه في كروم نفسه. */
    private fun openInChrome() {
        try {
            val i = Intent(Intent.ACTION_VIEW, Uri.parse(SITE + "?app_redirect=wanees&app_google=1"))
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(i)
        } catch (e: Exception) {
        }
    }

    /** لينك بره التطبيق: بنسلّمه للنظام، ولو مفيش تطبيق يفتحه منرجعش لشاشة بيضا. */
    private fun openExternal(raw: String) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(raw)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return
        } catch (e: Exception) {
        }
        /* whatsapp://send?phone=... من غير تطبيق واتساب: نحاول نسخة الويب */
        try {
            val u = Uri.parse(raw)
            val phone = u.getQueryParameter("phone")
            if (!phone.isNullOrBlank()) {
                startActivity(
                    Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/" + phone))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            }
        } catch (e: Exception) {
            /* مفيش حاجة تفتحه — بنسيب المستخدم في التطبيق زي ما هو */
        }
    }

    private fun jsString(s: String): String {
        val sb = StringBuilder("\"")
        for (c in s) {
            when (c) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                else -> if (c < ' ') sb.append(' ') else sb.append(c)
            }
        }
        return sb.append('"').toString()
    }

    /** زرار التحديث بيظهر بس لما الملف يكون متحمّل وسليم. */
    private fun refreshUpdate() {
        try {
            val name = Updater.pendingName(this)
            if (name.isBlank()) {
                updateBtn.visibility = View.GONE
            } else {
                updateBtn.text = "تحديث ونيس" + (if (name == "جديدة") "" else " — $name")
                updateBtn.visibility = View.VISIBLE
            }
        } catch (e: Exception) {
        }
    }

    @Deprecated("startActivityForResult is still fine for the file picker")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQ_FILE) return
        val cb = pendingFile
        pendingFile = null
        if (cb == null) return
        val uri = data?.data
        cb.onReceiveValue(if (resultCode == RESULT_OK && uri != null) arrayOf(uri) else null)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQ_MIC) return
        val req = pendingAudio
        pendingAudio = null
        if (req == null) return
        val ok = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
        try {
            if (ok) req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else req.deny()
        } catch (e: Exception) {
        }
    }

    companion object {
        private const val REQ_MIC = 31
        private const val REQ_FILE = 41
        private const val OUR_HOST = "sadamaony-sudo.github.io"

        /** التطبيق قدام المستخدم دلوقتي؟ الرنة بتفرق على الأساس ده. */
        @Volatile
        var visible = false
            private set
        const val SITE = "https://sadamaony-sudo.github.io/wanees/"
        private val BG = Color.parseColor("#0C0C18")

        /** بيقرا تذكيرات الموقع من IndexedDB ويبعتها للتطبيق عشان تضبط منبّهات. */
        private const val REMINDERS_JS = """
(function(){
  try{
    var req = indexedDB.open('wanees');
    req.onsuccess = function(){
      try{
        var db = req.result;
        if(!db.objectStoreNames.contains('reminders')) return;
        var st = db.transaction('reminders','readonly').objectStore('reminders');
        var all = st.getAll();
        all.onsuccess = function(){
          var out = [];
          (all.result||[]).forEach(function(r){
            if(!r || r.fired) return;
            var at = Number(r.at_ms||0);
            if(!at || at < Date.now() - 60000) return;
            out.push({id:String(r.id), text:String(r.text||''), at_ms:at});
          });
          try{ window.WaneesNative.setReminders(JSON.stringify(out)); }catch(e){}
        };
      }catch(e){}
    };
  }catch(e){}
})();
"""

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
