/* ============================================================
   Wanees · التطبيق
   ------------------------------------------------------------
   الشات + الذاكرة + الصوت + المكالمة + الإعدادات.
   كل نداء للموديل بيروح لـ SadiqTransport (assets/providers.js).
   كل كلام البرومبت في SadiqPrompt (assets/prompt.js).
   ============================================================ */
(function () {
  "use strict";

  var T = window.SadiqTransport;
  var P = window.SadiqPrompt;
  var C = window.WaneesConvo;

  /* ==========================================================
     التخزين
     ========================================================== */

  /* قاعدة البيانات ومخزن المحادثات في assets/convo.js.
     هنا بنستعمل نفس القاعدة للذاكرة والتذكير والإعدادات. */
  function openDB() { return C.openDB(); }

  function tx(store, mode) {
    return openDB().then(function (db) {
      return db.transaction(store, mode || "readonly").objectStore(store);
    });
  }

  function dbAll(store) {
    return tx(store).then(function (s) {
      return new Promise(function (resolve, reject) {
        var r = s.getAll();
        r.onsuccess = function () { resolve(r.result || []); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function dbAdd(store, value) {
    return tx(store, "readwrite").then(function (s) {
      return new Promise(function (resolve, reject) {
        var r = s.add(value);
        r.onsuccess = function () { resolve(r.result); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function dbDelete(store, id) {
    return tx(store, "readwrite").then(function (s) {
      return new Promise(function (resolve, reject) {
        var r = s.delete(id);
        r.onsuccess = function () { resolve(true); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function dbPut(store, value) {
    return tx(store, "readwrite").then(function (s) {
      return new Promise(function (resolve, reject) {
        var r = s.put(value);
        r.onsuccess = function () { resolve(r.result); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function dbClear(store) {
    return tx(store, "readwrite").then(function (s) {
      return new Promise(function (resolve, reject) {
        var r = s.clear();
        r.onsuccess = function () { resolve(true); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function kvGet(key) {
    return tx("kv").then(function (s) {
      return new Promise(function (resolve) {
        var r = s.get(key);
        r.onsuccess = function () { resolve(r.result); };
        r.onerror = function () { resolve(undefined); };
      });
    });
  }

  function kvSet(key, value) {
    return tx("kv", "readwrite").then(function (s) {
      return new Promise(function (resolve) {
        var r = s.put(value, key);
        r.onsuccess = function () { resolve(true); };
        r.onerror = function () { resolve(false); };
      });
    });
  }

  /* ==========================================================
     الحالة
     ========================================================== */

  function defaultSettings() {
    return {
      name: "", gender: "", age: "", tz: "Africa/Cairo", city: "الغردقة",
      length: "short",
      dialect: "eg",
      ringTone: "bell",
      keys: { gemini: "", groq: "", openrouter: "" },
      models: { gemini: "", groq: "", openrouter: "" },
      mock: false,
      tts: true,
      voiceGender: "m",
      voiceMode: "natural",
      voiceSet: false,
      voiceURI: "",
      lastConv: "",
      onboarded: false
    };
  }

  var state = {
    settings: defaultSettings(),
    convId: "",
    temp: false,
    conversations: [],
    messages: [],
    memory: [],
    memoryOn: true,
    customToneUrl: "",
    customToneName: "",
    memTick: 0,
    reminders: [],
    sending: false,
    rating: 0,
    appName: "Wanees",
    awaitName: false,
    awaitUserName: false,
    location: undefined,
    abort: null,
    streamingEl: null
  };

  var $ = function (id) { return document.getElementById(id); };

  var els = {
    app: $("app"),
    messages: $("messages"),
    chatScroll: $("chatScroll"),
    typing: $("typing"),
    composer: $("composer"),
    input: $("input"),
    sendBtn: $("sendBtn"),
    micBtn: $("micBtn"),
    attachBtn: $("attachBtn"),
    fileInput: $("fileInput"),
    callBtn: $("callBtn"),
    settingsBtn: $("settingsBtn"),
    settingsScreen: $("settingsScreen"),
    settingsClose: $("settingsClose"),
    statusLine: $("statusLine"),
    presence: $("presence"),
    toast: $("toast")
  };

  /* ==========================================================
     أدوات صغيرة
     ========================================================== */

  var APP_VERSION = "1.0";
  var BUILD = 245;                    /* بيتزوّد مع كل زيب */

  /* سجل التحديثات: الأحدث فوق. زوّد سطر واحد في الأول لكل تحديث. */
  /* سجل التحديثات: إدخال واحد نضيف — التطبيق لسه بيتعرض لأول مرة،
     فمفيش تاريخ إصلاحات ولا أرقام بيلد تطلع للناس. */
  var CHANGELOG = [
    {
      v: "تحديث ٣٠ ديسمبر",
      rows: [
        ["تم التحديث:", "٣٠ ديسمبر ٢٠٢٦"]
      ],
      lines: [
        "ونيس بيتعرّف بشكل صحيح في «عن التطبيق»: ذكاء اصطناعي كامل، لا مساعد بمجال واحد.",
        "الإشعارات والتذكيرات: تنبهك في موعدك حتى والتطبيق مغلق."
      ]
    },
    {
      v: "الإصدار ١.٠",
      rows: [
        ["تم إصدار التطبيق:", "٣٠ ديسمبر ٢٠٢٦"],
        ["بدأ التطوير:", "٢٧ ديسمبر ٢٠٢٦"],
        ["تم النشر:", "٣٠ ديسمبر ٢٠٢٦"]
      ],
      lines: [
        "محادثة ذكية باللهجة المصرية، ترد عليك في أي وقت.",
        "مكالمات صوتية مع ونيس.",
        "ستيكرات بشخصيتين.",
        "قسم «غريب»: محادثة مع شخص لا تعرفه.",
        "«كودي ورابط الدعوة»: تصل إلى صديقك بكود واحد."
      ]
    }
  ];

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* ٢٣٤: نص الرسالة ممكن يوصل مصفوفة أجزاء أو كائن — بنحوّله نص مقروء
     بدل ما الفقاعة تطبع [object Object] */
  function msgText(v) {
    if (v == null) return "";
    if (typeof v === "string") return v;
    if (typeof v === "number" || typeof v === "boolean") return String(v);
    if (Array.isArray(v)) {
      var out = [];
      for (var i = 0; i < v.length; i++) {
        var p = v[i];
        if (p == null) continue;
        if (typeof p === "string") { out.push(p); continue; }
        if (typeof p === "object") {
          var t = p.text != null ? p.text : (p.content != null ? p.content : (p.value != null ? p.value : ""));
          if (typeof t === "string" && t) out.push(t);
        }
      }
      return out.join(" ").trim();
    }
    if (typeof v === "object") {
      var q = v.text != null ? v.text : (v.content != null ? v.content : (v.value != null ? v.value : ""));
      return typeof q === "string" ? q : "";
    }
    return String(v);
  }

  function mdLite(text) {
    var s = escapeHtml(text);
    s = s.replace(/```([\s\S]*?)```/g, function (m, code) {
      return "<pre><code>" + code.replace(/^\n+|\n+$/g, "") + "</code></pre>";
    });
    s = s.replace(/`([^`\n]+)`/g, "<code>$1</code>");
    s = s.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
    s = s.replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<i>$2</i>");
    s = s.replace(/^\s*[-•]\s+/gm, "• ");
    // لينكات قابلة للدوس: إيميل وروابط
    s = s.replace(/([\w.+-]+@[\w-]+\.[\w.-]+)/g, function (m, mail) {
      return '<a href="mailto:' + mail + '">' + mail + "</a>";
    });
    s = s.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
    return s;
  }

  function clockOf(ts) {
    try {
      return new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit", minute: "2-digit", hour12: false
      }).format(new Date(ts));
    } catch (e) {
      return "";
    }
  }

  var toastTimer = null;
  /* أي نص تقني جاي من السيرفر مبيوصلش للمستخدم — بنستبدله بجملة قصيرة */
  function friendlyText(msg) {
    var t = String(msg == null ? "" : msg);
    if (/D1_ERROR|SQLITE|server_error|row read|exceeded|internal error|HTTP 5\d\d|\b50[0-9]\b/i.test(t)) {
      return T18("في مشكلة مؤقتة، جرّب بعد شوية.");
    }
    return t;
  }

  function toast(msg) {
    els.toast.textContent = friendlyText(msg);
    els.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove("show"); }, 2600);
  }

  function scrollToEnd(smooth) {
    try {
      els.chatScroll.scrollTo({ top: els.chatScroll.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    } catch (e) {
      els.chatScroll.scrollTop = els.chatScroll.scrollHeight;
    }
  }

  /* ==========================================================
     الإعدادات
     ========================================================== */

  function applyTransportConfig() {
    T.setConfig({ keys: state.settings.keys, models: state.settings.models });
    T.setMode(state.settings.mock ? "mock" : (T.hasBackend() && T.getSession() ? "server" : "device"));
    updateStatus();
  }

  function updateStatus() {
    var mock = state.settings.mock;
    var hasKey = T.hasKey();
    var el = els.presence;
    el.classList.remove("on", "mock");
    if (T.hasBackend() && T.getSession()) {
      el.classList.add("on");
    }
    els.statusLine.textContent = "معك دائمًا";
  }

  var SESSION_KEY = "wanees_session";
  var DEVICE_KEY = "wanees_device";

  /* وقت انتهاء الجلسة بالمللي ثانية، أو 0 لو مش معروف.
     بنقراه من expires_at (رقم أو نص) ومن exp جوه التوكن نفسه،
     لأن جلسات قديمة اتخزنت من غير expires_at خالص. */
  function jwtExpMs(token) {
    try {
      var parts = String(token || "").split(".");
      if (parts.length < 2) return 0;
      var b = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      while (b.length % 4) b += "=";
      var p = JSON.parse(atob(b));
      return p && p.exp ? p.exp * 1000 : 0;
    } catch (e) { return 0; }
  }

  function sessionExpiry(sess) {
    if (!sess) return 0;
    var e = sess.expires_at;
    if (typeof e === "string") {
      var parsed = Date.parse(e);
      e = isNaN(parsed) ? 0 : parsed;
    }
    e = Number(e) || 0;
    if (e && e < 1e12) e = e * 1000;              /* لو جاي بالثواني */
    if (!e) e = jwtExpMs(sess.token);             /* ولا مفيش، نقرا التوكن */
    return e;
  }

  /* الجلسة شغالة؟ بنسيب هامش ٥ ثواني عشان ما نفتحش حاجة بتقفل على طول */
  function sessionAlive(sess) {
    if (!sess || !sess.token) return false;
    var exp = sessionExpiry(sess);
    return !exp || exp > Date.now() + 5000;
  }

  /* ضيف ولا حساب مربوط؟ بنعتمد على علامة guest، ولو مش موجودة
     بنشوف لو مفيش إيميل على الحساب (الضيف مالوش إيميل). */
  function isGuestSession(sess) {
    if (!sess) return false;
    if (sess.guest) return true;
    var u = sess.user || {};
    if (u.guest) return true;
    return !u.email;
  }

  /* معرّف الجهاز: قيمة واحدة ثابتة للتطبيق كله.
     بيتولّد مرة واحدة أول ما يحتاجه أي حاجة، وبعدها بيتقرا من التخزين
     (أو من السيرفر لو رجّع واحد). مفيش مولّد تاني في التطبيق. */
  function deviceId() {
    var id = "";
    try { id = localStorage.getItem(DEVICE_KEY) || ""; } catch (e) { id = ""; }
    if (id) return id;
    var gen = "";
    try {
      var buf = new Uint8Array(16);
      (window.crypto || window.msCrypto).getRandomValues(buf);
      gen = "d_" + Array.prototype.map.call(buf, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    } catch (e2) {
      gen = "d_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    }
    try { localStorage.setItem(DEVICE_KEY, gen); } catch (e3) {}
    return gen;
  }

  function rememberDevice(id) {
    try { if (id) localStorage.setItem(DEVICE_KEY, id); } catch (e) {}
  }

  /* ================= الدخول بجوجل (تحويل كامل، من غير نافذة منبثقة) ================= */
  var OAUTH_STATE_KEY = "wanees_oauth_state";

  function googleClientId() {
    return (window.WANEES_CONFIG && window.WANEES_CONFIG.googleClientId) || "";
  }

  /* عنوان التطبيق من غير index.html ومن غير بارامترات — ده اللي بيتسجل
     في جوجل كـredirect URI، ولازم يبقى ثابت */
  function appUrl() {
    var p = location.pathname.replace(/index\.html?$/i, "");
    if (p.slice(-1) !== "/") p += "/";
    return location.origin + p;
  }

  /* رابط جوجل: بيرجّع التوكن في آخر العنوان (#id_token=...) عشان
     الموقع ثابت ومش بيقبل POST */
  function googleAuthUrl() {
    var state = "s" + Math.random().toString(36).slice(2, 12);
    try { sessionStorage.setItem(OAUTH_STATE_KEY, state); } catch (e) {}
    var q = [
      "client_id=" + encodeURIComponent(googleClientId()),
      "redirect_uri=" + encodeURIComponent(appUrl()),
      "response_type=id_token",
      "scope=" + encodeURIComponent("openid email profile"),
      "nonce=" + encodeURIComponent(state),
      "state=" + encodeURIComponent(state),
      "prompt=select_account"
    ];
    return "https://accounts.google.com/o/oauth2/v2/auth?" + q.join("&");
  }

  /* ٢٠٩: خيار «المتابعة كضيف» اتشال — السيرفر بيرفضه بـguest_disabled، فوجوده كان فخ */

  /* التنبيه: تقريبًا كل تالت جلسة، مرة واحدة في الجلسة، ومن غير ما يقفل الشات */
  var SESSIONS_KEY = "wanees_sessions";
  var NUDGE_KEY = "wanees_nudge_session";

  function sessionId() {
    try {
      var id = sessionStorage.getItem("wanees_sid");
      if (!id) { id = "s" + Date.now().toString(36); sessionStorage.setItem("wanees_sid", id); }
      return id;
    } catch (e) { return "s"; }
  }

  function bumpSessions() {
    try {
      var n = parseInt(localStorage.getItem(SESSIONS_KEY) || "0", 10) || 0;
      n += 1;
      localStorage.setItem(SESSIONS_KEY, String(n));
      return n;
    } catch (e) { return 0; }
  }

  function maybeNudgeGuest() {
    var sess = T.getSession();
    var box = $("guestNudge");
    if (!box) return;
    if (!sess || !sess.guest) { box.classList.add("hidden"); return; }
    /* ٢٠١: الضيف مالوش أي طريقة تانية يدخل بيها — الشريط يفضل ظاهر طول ما هو ضيف */
    box.classList.remove("hidden");
  }

  function hideNudge() {
    $("guestNudge").classList.add("hidden");
    try { localStorage.setItem(NUDGE_KEY, sessionId()); } catch (e) {}
  }

  function startGoogleSignIn() {
    if (!googleClientId()) {
      $("authMsg").textContent = "تسجيل الدخول بجوجل لم يُضبط بعد. حاول مرة أخرى بعد قليل.";
      return;
    }
    try { sessionStorage.setItem(LINK_PENDING_KEY, "1"); } catch (e) {}
    /* كود الدعوة لازم يفضل محفوظ عبر التحويل لجوجل — الحقل بيتمسح مع الرجوع */
    try {
      var ic = $("inviteCodeInput");
      var cv = ic ? String(ic.value || "").trim().toUpperCase() : "";
      if (cv) sessionStorage.setItem("wanees_invite_pending", cv);
      else sessionStorage.removeItem("wanees_invite_pending");
    } catch (e2) {}
    location.href = googleAuthUrl();
  }

  /* لما نرجع من جوجل: بنشيل التوكن من العنوان ونكمّل الدخول */
  var LINK_PENDING_KEY = "wanees_link_pending";

  /* ===== ١١٠: تسليم الجلسة بين تطبيق أندرويد والويب =====
     جوجل بيرفض OAuth جوه WebView، فالتطبيق بيفتح الصفحة في متصفح حقيقي،
     وبياخد الجلسة منه على شكل `wanees://auth?token=...`.
     العلم بيتخزن قبل التحويل لأن الرجوع من جوجل بيبقى على اللينك من غير query. */
  var APP_REDIRECT_KEY = "wanees_app_redirect";
  var APP_REDIRECT_MAX = 30 * 60 * 1000;   /* بعد نص ساعة بنعتبره قديم */
  var appGoogleFlag = false;

  function qsHas(re) {
    try { return re.test(String(location.search || "")); } catch (e) { return false; }
  }
  function appRedirectOn() {
    try {
      var v = Number(localStorage.getItem(APP_REDIRECT_KEY) || 0);
      if (!v) return false;
      if (Date.now() - v > APP_REDIRECT_MAX) { localStorage.removeItem(APP_REDIRECT_KEY); return false; }
      return true;
    } catch (e) { return false; }
  }
  function handOffToApp(token) {
    try { localStorage.removeItem(APP_REDIRECT_KEY); } catch (e) {}
    if (!token) return;
    try { location.href = "wanees://auth?token=" + encodeURIComponent(String(token)); } catch (e) {}
  }
  function stripAppParams() {
    try {
      if (!history.replaceState) return;
      var qs = String(location.search || "").replace(/^\?/, "");
      if (!qs) return;
      var keep = qs.split("&").filter(function (kv) {
        var k = kv.split("=")[0];
        return k && k !== "app_token" && k !== "app_google" && k !== "app_redirect";
      }).join("&");
      history.replaceState(null, "", location.pathname + (keep ? ("?" + keep) : "") + (location.hash || ""));
    } catch (e) {}
  }
  /* بتتنادى مرة واحدة قبل الإقلاع: بتخزّن علم التسليم، وبتقبل توكن جاهز */
  function captureAppHandoff() {
    if (qsHas(/[?&]app_redirect=wanees(?:&|$)/)) {
      try { localStorage.setItem(APP_REDIRECT_KEY, String(Date.now())); } catch (e) {}
    }
    appGoogleFlag = qsHas(/[?&]app_google=1(?:&|$)/);
    var tok = "";
    try {
      var m = /[?&]app_token=([^&]+)/.exec(String(location.search || ""));
      if (m && m[1]) tok = decodeURIComponent(m[1]);
    } catch (e) { tok = ""; }
    if (tok) {
      var cur = null;
      try { cur = loadSession(); } catch (e) { cur = null; }
      /* جلسة سليمة موجودة؟ التوكن الجاي بيتجاهل */
      if (!cur) {
        /* نفس شكل جلسة جوجل: توكن + مستخدم. الباقي (المستخدم، الكوتة، VIP،
           وهل هو ضيف) بيتجاب من /api/me في refreshVip. */
        saveSession({ token: tok, expires_at: 0, user: {} });
        setTimeout(function () { try { refreshVip(true); } catch (e) {} }, 400);
      }
    }
    if (tok || appGoogleFlag || qsHas(/[?&]app_redirect=/)) stripAppParams();
  }

  /* رسالة عربية واضحة لأخطاء جوجل بدل «حصل خطأ» */
  function oauthErrorText(code) {
    var e = String(code || "");
    if (!e) return T18("لم يكتمل تسجيل الدخول. حاول مرة أخرى.");
    if (e === "access_denied") return T18("ألغيت تسجيل الدخول. يمكنك المحاولة مرة أخرى.");
    if (e === "redirect_uri_mismatch") {
      return T18("تعذر إكمال تسجيل الدخول عبر جوجل. أضف رابط التطبيق إلى عناوين إعادة التوجيه المسموح بها في إعدادات جوجل، أو تواصل مع مالك التطبيق.");
    }
    if (e === "invalid_client" || e === "unauthorized_client") {
      return T18("إعدادات تسجيل الدخول عبر جوجل غير مكتملة. تواصل مع مالك التطبيق.");
    }
    if (e === "invalid_request" || e === "unsupported_response_type" || e === "invalid_scope") {
      return T18("طلب تسجيل الدخول غير صحيح. حاول مرة أخرى بعد قليل.");
    }
    return T18("لم يكتمل تسجيل الدخول. حاول مرة أخرى.");
  }

  function handleOAuthHash() {
    var h = location.hash || "";
    var search = location.search || "";
    var hasHash = h.indexOf("id_token=") >= 0 || h.indexOf("error=") >= 0;
    var hasQueryErr = search.indexOf("error=") >= 0;
    if (!hasHash && !hasQueryErr) {
      /* رجع من جوجل من غير أي حاجة؟ بنقول له بدل ما يفضل مستني */
      try {
        if (sessionStorage.getItem(LINK_PENDING_KEY)) {
          sessionStorage.removeItem(LINK_PENDING_KEY);
          toast("لم يكتمل تسجيل الدخول بجوجل. حاول مرة أخرى.");
        }
      } catch (e) {}
      return false;
    }
    var fromHash = new URLSearchParams(h.replace(/^#/, ""));
    var fromQuery = new URLSearchParams(search);
    var idToken = fromHash.get("id_token") || fromQuery.get("id_token") || "";
    var err = fromHash.get("error") || fromQuery.get("error") || "";
    try {
      var rest = new URLSearchParams(search);
      ["error", "error_description", "state", "id_token", "authuser", "prompt"].forEach(function (k) {
        try { rest.delete(k); } catch (e) {}
      });
      var qs = rest.toString();
      history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
    } catch (e) {
      try { location.hash = ""; } catch (e2) {}
    }
    if (!idToken) {
      showAuth(oauthErrorText(err));
      try { sessionStorage.removeItem(LINK_PENDING_KEY); } catch (e) {}
      return true;
    }
    completeGoogleSignIn(idToken);
    return true;
  }

  var pendingInviteMsg = "";
  var appRedirected = false;

  /* سبب رفض كود الدعوة — فصحى، ومن غير ما يمنع الدخول */
  function inviteRejectText(code) {
    var c = String(code || "").toLowerCase();
    if (c.indexOf("device") >= 0) return "لقد حصل هذا الجهاز على الهدية المجانية من قبل. الهدية متاحة مرة واحدة لكل جهاز.";
    if (c.indexOf("used") >= 0) return "هذا الكود مستخدم من قبل. يمكنك المتابعة، وأهلاً بك.";
    if (c.indexOf("self") >= 0) return "هذا كودك الخاص. يجب أن يكون كود الدعوة من صديق.";
    return "هذا الكود غير صحيح. يمكنك المتابعة، وأهلاً بك.";
  }

  function showInviteBanner(text) {
    var box = $("inviteBanner"), t = $("inviteBannerText");
    console.log("DBG3 banner?", !!box, !!t, String(text).slice(0,20));
    if (!box || !t) return;
    t.textContent = String(text || "");
    box.classList.remove("hidden");
    var x = $("inviteBannerClose");
    if (x && !x.__wired) {
      x.__wired = true;
      x.addEventListener("click", function () { box.classList.add("hidden"); });
    }
  }

  function completeGoogleSignIn(idToken) {
    if (!idToken) {
      showAuth("لم يكتمل تسجيل الدخول. حاول مرة أخرى.");
      return;
    }
    showAuth("جارٍ تسجيل الدخول…");
    var inviteIn = $("inviteCodeInput");
    var inviteTyped = inviteIn ? String(inviteIn.value || "").trim().toUpperCase() : "";
    if (!inviteTyped) {
      try { inviteTyped = String(sessionStorage.getItem("wanees_invite_pending") || "").trim().toUpperCase(); } catch (e9) { inviteTyped = ""; }
    }
    try { sessionStorage.removeItem("wanees_invite_pending"); } catch (e10) {}
    T.auth.google(idToken, deviceId(), inviteTyped).then(function (sess) {
      try { rememberDevice(sess && sess.device_id); } catch (e0) {}
      /* رسايل كود الدعوة (فصحى): بتتخزّن وتتعرض بعد ما الشات يفتح */
      try {
        var bonusOk = inviteTyped && sess && (sess.invite_bonus === true || sess.invite_applied === true || Number(sess.bonus_days) > 0);
        var ierr = String((sess && (sess.invite_error || (sess.invite && sess.invite.error))) || "").toLowerCase();
        if (bonusOk) {
          var uid = (sess.user && (sess.user.id || sess.user.email)) || "me";
          var k = "wanees_invite_notice:" + uid;
          var seen = "";
          try { seen = localStorage.getItem(k) || ""; } catch (e2) {}
          if (!seen) {
            try { localStorage.setItem(k, "1"); } catch (e3) {}
            pendingInviteMsg = "🎉 تهانينا! لديك سبع أيام.";
          }
        } else if (inviteTyped && ierr) {
          pendingInviteMsg = inviteRejectText(ierr);
        }
      } catch (e) {}
      /* لو الرد جه من غير توكن (ربط طريقة على حساب قائم) بنحافظ على الجلسة الحالية */
      var keepSess = (sess && sess.token) ? sess : (T.getSession && T.getSession());
      if (!keepSess || !keepSess.token) throw { status: 401, code: "no_token" };
      saveSession(keepSess);
      applyTransportConfig();
      applyConvoAdapter();
      /* ١١٠: لو الصفحة اتفتحت للتطبيق، بنسلّم التوكن ونقف هنا */
      if (appRedirectOn()) {
        appRedirected = true;
        handOffToApp(sess && sess.token);
        return Promise.resolve();
      }
      hideAuth();
      state.settings.onboarded = true;
      saveSettings();
      $("guestNudge").classList.add("hidden");
      /* ٢٠٧: محادثة الضيف تتنقل للحساب قبل أي تصفير للشاشة */
      return carryGuestChat().then(function (moved) { return moved ? true : openLatestOrNew(); });
    }).then(function () {
      if (appRedirected) return;
      fillSettingsForm();
      refreshConversations();
      try {
        if (pendingInviteMsg) {
          var imsg = pendingInviteMsg;
          pendingInviteMsg = "";
          try { localStorage.setItem("wanees_invite_banner", imsg); } catch (e12) {}
          try { showInviteBanner(imsg); } catch (e13) {}
          toast(imsg);
        }
      } catch (e11) {}
      if (!signupGatesDone) maybeProfileGate();
      /* ٢١٩: الدخول بجوجل كان بيتخطى بوابة السن — بقت بتتنادى هنا كمان */
      try { birthGateMaybe(); } catch (eBG) {}
      var wasLinking = false;
      try {
        wasLinking = !!sessionStorage.getItem(LINK_PENDING_KEY);
        sessionStorage.removeItem(LINK_PENDING_KEY);
      } catch (e) {}
      if (wasLinking) {
        /* الكود الشخصي بيتغيّر بعد الربط — بنمسح القديم ونجيب الجديد */
        myCode = "";
        toast("تم الربط. بياناتك أصبحت معك على أي جهاز 🤍");
        setTimeout(function () {
          try { openSettings(); } catch (e) {}
          try {
            var d = $("myCodeDlg");
            if (d && !d.classList.contains("hidden")) openMyCodeDlg();
          } catch (e) {}
          /* كان واقف على شاشة «اربط حسابك» في «غريب»؟ نفتحه لوحده */
          try { if (strangerOpen) openStranger(); } catch (e) {}
          /* كان مستني الربط عشان يدخل بكود؟ نكمّل لوحدنا */
          try { resumeJoinIfAny(); } catch (e) {}
        }, 600);
      } else {
        toast("أهلاً بيك 🤍");
      }
    }).catch(function (err) {
      try { sessionStorage.removeItem(LINK_PENDING_KEY); } catch (e) {}
      if (maybeBan(err)) return;
      /* لو الدخول نجح والجلسة اتحفظت، مانرجعش لشاشة الدخول بسبب خطأ بعد الدخول */
      var signedSess = null;
      try { signedSess = T.getSession && T.getSession(); } catch (e17) { signedSess = null; }
      if (signedSess && signedSess.token) {
        try { console.error("post-signin step failed (session kept):", err); } catch (e18) {}
        try { hideAuth(); } catch (e19) {}
        try { state.settings.onboarded = true; saveSettings(); } catch (e20) {}
        try { openLatestOrNew(); } catch (e21) {}
        return;
      }
      showAuth(authErrorMessage(err));
    });
  }

  var sessionExpiredAtBoot = false;

  function loadSession() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.token) { localStorage.removeItem(SESSION_KEY); return null; }
      if (!sessionAlive(s)) {
        /* ١٥٠: بدل ما نمسحها فورًا، بنسيبها ونجرّب تجديد صامت مرة واحدة.
           لو التجديد فشل ساعتها بس بنعرض شاشة الدخول. */
        sessionExpiredAtBoot = true;
        return s;
      }
      return s;
    } catch (e) { return null; }
  }

  var lastGoodSess = null;   /* ١٥٠: آخر جلسة سليمة — بنستخدمها للتحقق قبل تسجيل الخروج */
  function saveSession(sess) {
    try {
      if (sess) localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
    lastGoodSess = sess || null;
    T.setSession(sess);
  }

  function saveSettings() {
    applyTransportConfig();
    return kvSet("settings", state.settings);
  }

  /* ==========================================================
     الذاكرة — حاجات ونيس فاكرها عنك (VIP)
     ----------------------------------------------------------
     القاعدة الحاكمة: مفيش حقن في البرومبت غير لما vip_until
     الجاي من السيرفر يبقى تاريخ في المستقبل. لو ناقص أو قديم:
     صفر حقن، والبيانات تفضل متخزنة زي ما هي.
     ========================================================== */
  var MEM_CAP = { facts: 24, sum: 8 };
  var MEM_KEEP_DAYS = 90;          /* بعد ما الاشتراك يخلص: بنحفظ ٩٠ يوم وبعدها بنمسح */
  var MEM_EVERY = 6;               /* كل ٦ رسايل: استخراج وتلخيص */

  function memoryVipOk() {
    var until = 0;
    try { until = vipUntilMs(); } catch (e) { until = 0; }
    return !!until && until > Date.now();
  }

  function memoryOn() { return state.memoryOn !== false; }

  function memoryAllowed() { return memoryOn() && memoryVipOk(); }

  function memKindOf(m) {
    var k = String((m && m.kind) || "").toLowerCase();
    return (k === "like" || k === "summary") ? k : "about";
  }

  function memKeyOf(m) {
    var raw = (m && (m.key || m.text)) || "";
    return P.normalizeAr(String(raw)).toLowerCase().replace(/\s+/g, " ").trim();
  }

  /* بصمة المعنى: بنشيل الضمير والفعل من الأول عشان «اسمي سعد»
     و«اسمه سعد» يبقوا حقيقة واحدة مش اتنين */
  var MEM_STOP = ["انا", "هو", "هي", "اسمي", "اسمه", "اسمها", "ساكن", "ساكنه", "بسكن",
    "من", "في", "بشتغل", "بيشتغل", "بتشتغل", "شغلي", "عندي", "عنده", "عندها",
    "بحب", "بيحب", "بتحب", "بكره", "بيكره", "بتكره", "مش", "ما", "بحبش", "بفضل",
    "بيفضل", "بستلطف", "دايما", "دائما", "ال"];

  function memSig(text) {
    var words = P.normalizeAr(String(text || "")).toLowerCase()
      .replace(/[^\u0621-\u064A0-9\s]/g, " ").split(/\s+/).filter(Boolean);
    var guard = 0;
    while (words.length > 1 && guard++ < 6 && MEM_STOP.indexOf(words[0]) >= 0) words.shift();
    return words.join(" ");
  }

  function memSame(a, b) {
    if (memKeyOf(a) === memKeyOf(b)) return true;
    var x = memSig(a.text), y = memSig(b.text);
    if (!x || !y) return false;
    if (x === y) return true;
    if (x.length > 3 && y.length > 3 && (x.indexOf(y) >= 0 || y.indexOf(x) >= 0)) return true;
    return false;
  }

  function loadMemory() {
    return dbAll("memory").then(function (rows) {
      state.memory = rows.sort(function (a, b) { return (a.id || 0) - (b.id || 0); });
      renderMemory();
      return state.memory;
    });
  }

  /* اللي بيتحقق في البرومبت: سقف ثابت عشان البرومبت ما يتضخمش */
  function memRowsForPrompt() {
    if (!memoryAllowed()) return [];
    var facts = [], sums = [];
    state.memory.forEach(function (m) {
      if (!m || !m.text) return;
      (memKindOf(m) === "summary" ? sums : facts).push(m);
    });
    var byNew = function (a, b) { return (b.ts || 0) - (a.ts || 0); };
    return facts.sort(byNew).slice(0, MEM_CAP.facts)
      .concat(sums.sort(byNew).slice(0, MEM_CAP.sum))
      .map(function (m) { return m.text; });
  }

  /* دمج بالمفتاح: الحقيقة تتحدّث مكان ما تتكرر */
  function mergeFact(item) {
    var key = memKeyOf(item);
    if (!key) return Promise.resolve(null);
    var text = String((item && item.text) || "").trim().slice(0, 220);
    if (!text) return Promise.resolve(null);
    var kind = memKindOf({ kind: item.kind });
    var probe = { key: key, text: text };
    var found = null;
    for (var i = 0; i < state.memory.length; i++) {
      if (memSame(state.memory[i], probe)) { found = state.memory[i]; break; }
    }
    if (found) {
      /* لو نفس المفتاح: القيمة الجديدة تحل محل القديمة.
         لو نفس المعنى بمفتاح مختلف: نسيب الصياغة القديمة زي ما هي. */
      var sameKey = memKeyOf(found) === key;
      if (sameKey && found.text !== text) found.text = text;
      if (sameKey) found.kind = kind;
      found.ts = Date.now();
      found.count = (Number(found.count) || 1) + 1;
      if (found.id != null) dbPut("memory", found);
      renderMemory();
      return Promise.resolve(found);
    }
    var row = { text: text, kind: kind, key: key, ts: Date.now(), count: 1 };
    return dbAdd("memory", row).then(function (id) {
      row.id = id;
      state.memory.push(row);
      renderMemory();
      return row;
    });
  }

  function guessKind(t) {
    var s = P.normalizeAr(String(t || "")).toLowerCase();
    return /(بحب|بكره|مش بحب|مبحبش|ما بحبش|بفضل|بستلطف)/.test(s) ? "like" : "about";
  }

  /* المسار السريع: جملة عن المستخدم تبدأ بكلمة من القائمة */
  function addFact(text) {
    if (!memoryAllowed()) return Promise.resolve(null);
    var fact = P.extractFact(text);
    if (!fact) return Promise.resolve(null);
    return mergeFact({ key: fact, kind: guessKind(fact), text: fact });
  }

  /* المسار الذكي: كل ٦ رسايل، نداء صغير يرجّع JSON */
  var MEM_SYS = [
    "إنت بتقرا محادثة بين مستخدم ومساعد اسمه ونيس. مطلوبك تطلّع حقائق عن المستخدم نفسه وبس.",
    "رجّع JSON بس: مفيش أي كلام قبله ولا بعده، ومفيش ```.",
    'الشكل بالظبط: {"facts":[{"key":"name","value":"اسمه سعد","kind":"about","conf":0.9}]}',
    "key: كلمة إنجليزي قصيرة ثابتة بتمثل المعنى (name, job, city, likes_coffee) عشان الحقيقة الجديدة تحدّث القديمة بدل ما تتكرر.",
    "value: الحقيقة بصيغة المتكلم زي ما المستخدم بيقولها (اسمي سعد / بحب القهوة)، أقل من ١٢٠ حرف، من غير أي زيادة.",
    "kind: about لحقيقة ثابتة (اسم، شغل، سن، بيت، أهل)، like لتفضيل أو حاجة بيكرهها، summary لملخص المحادثة في سطر واحد.",
    "conf: رقم من ٠ لـ١ — قد إيه إنت واثق إن ده كلام المستخدم عن نفسه مش عن حد تاني.",
    "ممنوع: أرقام كروت أو باسوردات، وأي حقيقة عن شخص تاني باسمه.",
    "أقصى ٦ حقائق. لو مفيش حاجة تستاهل، رجّع {\"facts\":[]}."
  ].join("\n");

  function parseMemJson(raw) {
    var s = String(raw || "");
    var a = s.indexOf("{"), b = s.lastIndexOf("}");
    if (a < 0 || b <= a) return null;
    var body = s.slice(a, b + 1);
    try { return JSON.parse(body); } catch (e) {}
    try { return JSON.parse(body.replace(/,\s*([}\]])/g, "$1")); } catch (e2) {}
    return null;
  }

  function runMemoryExtract() {
    if (!memoryAllowed()) return Promise.resolve(null);
    var hist = historyForModel(16).filter(function (m) {
      return (m.role === "user" || m.role === "bot") && String(m.text || "").trim();
    });
    if (hist.length < 4) return Promise.resolve(null);
    var lines = hist.map(function (m) {
      return (m.role === "user" ? "المستخدم: " : "ونيس: ") + String(m.text || "").slice(0, 300);
    }).join("\n");
    return T.chat({
      messages: [{ role: "system", content: MEM_SYS }, { role: "user", content: lines }],
      maxTokens: 420,
      search: false
    }).then(function (raw) {
      var j = parseMemJson(raw);
      if (!j || !Array.isArray(j.facts)) return null;
      var jobs = [];
      j.facts.slice(0, 6).forEach(function (f) {
        if (!f) return;
        var conf = Number(f.conf);
        if (!(conf >= 0.6)) return;
        var text = String(f.value || "").trim();
        if (text.length < 3) return;
        jobs.push(mergeFact({ key: String(f.key || text), kind: f.kind, text: text }));
      });
      return Promise.all(jobs);
    }).catch(function () { return null; });
  }

  /* عدّاد: كل ٦ رسايل نشغّل الاستخراج في السكات */
  function memTick() {
    if (!memoryAllowed()) return;
    state.memTick = (Number(state.memTick) || 0) + 1;
    if (state.memTick < MEM_EVERY) return;
    state.memTick = 0;
    setTimeout(function () { try { runMemoryExtract(); } catch (e) {} }, 1500);
  }

  /* الاشتراك خلص: ٩٠ يوم سماح وبعدها مسح */
  function memoryGrace() {
    if (memoryVipOk()) { kvSet("mem_grace", 0); return Promise.resolve(); }
    return kvGet("mem_grace").then(function (g) {
      var from = Number(g) || 0;
      if (!from) return kvSet("mem_grace", Date.now());
      if (Date.now() - from > MEM_KEEP_DAYS * 86400000) return clearMemory();
      return null;
    });
  }

  function clearMemory() {
    state.memory = [];
    state.memTick = 0;
    return dbClear("memory").then(function () { renderMemory(); });
  }

  function setMemoryOn(on) {
    state.memoryOn = !!on;
    kvSet("memory_on", state.memoryOn);
    renderMemory();
    if (state.memoryOn) toast("حسنًا، سأبدأ التذكر");
    else toast("تم إيقاف الذاكرة");
  }

  var MEM_GROUPS = [
    { kind: "about", title: "عنك" },
    { kind: "like", title: "بتفضّلها" },
    { kind: "summary", title: "محادثاتك" }
  ];

  function renderMemory() {
    var list = $("memoryList"), lock = $("memoryLock"), body = $("memoryBody");
    if (!list || !lock || !body) return;
    var vip = memoryVipOk();
    /* ٢٠٤: العرض والمسح للكل. بوابة «بلس» بقت شرحًا متقدمًا تحت القائمة. */
    lock.classList.toggle("hidden", vip);
    body.classList.remove("hidden");
    var tg = $("memoryToggle");
    if (tg) { tg.checked = vip && memoryOn(); tg.disabled = !vip; }
    if (!state.memory.length) {
      list.innerHTML = '<p class="empty-note">' +
        (memoryVipOk()
          ? (memoryOn() ? "لا توجد معلومات بعد. كل ما تحكيه عن نفسك سأحفظه هنا." : "الذاكرة مقفولة. افتحها وأنا هبدأ أفتكر.")
          : "لا توجد معلومات محفوظة عنك الآن. الحفظ بين المحادثات من مزايا «بلس»، والمسح متاح لك دائمًا.") +
        "</p>";
      return;
    }
    var html = "";
    MEM_GROUPS.forEach(function (g) {
      var rows = state.memory.filter(function (m) { return memKindOf(m) === g.kind; })
        .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
      if (!rows.length) return;
      html += '<p class="mem-group">' + g.title + "</p>";
      rows.forEach(function (m) {
        html += '<div class="memory-item" data-id="' + m.id + '"><span data-no-i18n>' + escapeHtml(m.text) +
          '</span><button type="button" aria-label="امسح"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>';
      });
    });
    list.innerHTML = html;
    Array.prototype.forEach.call(list.querySelectorAll(".memory-item button"), function (btn) {
      btn.addEventListener("click", function () {
        var id = parseInt(btn.parentNode.getAttribute("data-id"), 10);
        dbDelete("memory", id).then(function () {
          state.memory = state.memory.filter(function (m) { return m.id !== id; });
          renderMemory();
          toast("تم حذفها من الذاكرة");
        });
      });
    });
  }

  /* ==========================================================
     رسم الرسايل
     ========================================================== */

  /* صور نتايج البحث: بنقبل روابط أو {url}، وبنشيل المكرر وبنسيب ٣ بالكتير */
  function normalizeImages(list) {
    var out = [], seen = {};
    (list || []).forEach(function (it) {
      var u = typeof it === "string" ? it : (it && (it.url || it.image || it.src)) || "";
      u = String(u || "").trim();
      if (!/^https?:\/\//i.test(u)) return;
      if (seen[u]) return;
      seen[u] = 1;
      out.push(u);
    });
    return out.slice(0, 3);
  }

  var STICKER_ONLY = /^\s*\[\[\s*sticker\s*:\s*([a-z0-9_-]+)\s*\]\]\s*$/i;
  var STICKER_ANY = /\[\[\s*sticker\s*:\s*([a-z0-9_-]+)\s*\]\]/gi;

  /* عيلة الستيكر بتمشي مع اختيار الصوت: ست = نونو، راجل = زغلول */
  function stickerPack() { return state.settings.voiceGender === "f" ? "f" : "m"; }

  function stickerSvg(id, pack) {
    var S = window.WaneesStickers;
    if (!S || !S.has || !S.has(id)) return "";
    return S.html(id, pack || stickerPack());
  }

  function bubbleInner(msg) {
    var html = "";
    /* ستيكر: لو النص هو العلامة بس، بنرسم الستيكر من غير أي كلام */
    var sText = msgText(msg.text);
    var sOnly = STICKER_ONLY.exec(sText);
    var sId = msg.stickerId || "";
    if (sOnly) { sId = sOnly[1].toLowerCase(); sText = ""; }
    else if (!sId && STICKER_ANY.test(sText)) {
      var mAny = STICKER_ANY.exec(sText);
      sId = mAny ? mAny[1].toLowerCase() : "";
      STICKER_ANY.lastIndex = 0;
    }
    var sHtml = sId ? stickerSvg(sId, msg.stickerPack || stickerPack()) : "";

    if (msg.thumb) {
      html += '<img class="thumb" src="' + msg.thumb + '" alt="">';
    }
    if (msg.kind === "voice") {
      var bars = "";
      for (var i = 0; i < 12; i++) {
        bars += '<i style="height:' + (6 + ((i * 7) % 16)) + 'px"></i>';
      }
      html += '<div class="voice-bubble"><div class="bars">' + bars + '</div>' +
        '<span class="vlen">' + (msg.audioLen || "0:00") + '</span></div>';
      if (msg.text) html += '<div style="margin-top:6px">' + mdLite(msg.text) + "</div>";
    } else if (sText) {
      var sClean = sText.replace(STICKER_ANY, "").trim();
      STICKER_ANY.lastIndex = 0;
      if (sClean) html += mdLite(sClean);
    }
    if (sHtml) html += sHtml;
    if (msg.sticker) {
      html += '<div class="sticker">' + escapeHtml(msg.sticker) + "</div>";
    }
    if (msg.imageUrl) {
      html += '<img class="pic" src="' + msg.imageUrl + '" alt="">';
      if (msg.imageCap) html += '<div class="pic-cap">' + escapeHtml(msg.imageCap) + "</div>";
    }
    if (msg.weather) {
      html += '<div class="weather-card"><div><div class="temp">' + msg.weather.temp + '°</div></div>' +
        '<div><div class="wcity">' + escapeHtml(msg.weather.city) + "</div>" +
        '<div class="wmeta">' + escapeHtml(msg.weather.desc) + " · رطوبة " + msg.weather.humidity + "%</div></div></div>";
    }
    if (msg.sources && msg.sources.length) {
      var shown = msg.sources.slice(0, 3);
      var rest = msg.sources.slice(3);
      html += '<div class="sources">' + shown.map(srcChip).join("");
      if (rest.length) {
        html += '<button class="src-more" type="button" data-more="+' + arNum(rest.length) +
          ' مصادر">+' + arNum(rest.length) + " مصادر</button>";
      }
      html += "</div>";
      if (rest.length) {
        html += '<div class="sources src-rest hidden">' + rest.map(srcChip).join("") + "</div>";
      }
    }
    if (msg.images && msg.images.length) {
      html += '<div class="imgs">' + msg.images.map(function (u) {
        return '<img class="img-chip" src="' + escapeHtml(u) + '" alt="" loading="lazy">';
      }).join("") + "</div>";
    }
    if (msg.imageUrl && msg.generated) {
      html += '<a class="pic-save" href="' + escapeHtml(msg.imageUrl) + '" download="wanees.png">حمّل الصورة</a>';
    }
    if (msg.chips && msg.chips.length) {
      html += '<div class="chips">' + msg.chips.map(function (c) {
        if (c.act) {
          return '<button type="button" class="chip act' + (c.muted ? " muted" : "") + '" data-act="' + escapeHtml(c.act) +
            '" data-text="' + escapeHtml(c.data || "") + '">' + escapeHtml(c.label) + "</button>";
        }
        return '<span class="chip' + (c.muted ? " muted" : "") + '">' + escapeHtml(c.label) + "</span>";
      }).join("") + "</div>";
    }
    return html;
  }

  function renderMessage(msg) {
    var wrap = document.createElement("div");
    var onlySticker = STICKER_ONLY.test(msgText(msg.text)) || (!!msg.stickerId && !msgText(msg.text).trim());
    wrap.className = "msg " + (msg.role === "user" ? "user" : "bot") + (onlySticker ? " sticker-only" : "");
    if (msg.id) wrap.setAttribute("data-id", msg.id);
    /* كلام الشات محتوى مش واجهة: ميتترجمش مهما كانت اللغة.
       بس التنبيهات اللي التطبيق نفسه بيكتبها (msg.local) بتترجم عادي. */
    if (!msg.local) wrap.setAttribute("data-no-i18n", "");
    var b = document.createElement("div");
    b.className = "bubble";
    b.innerHTML = bubbleInner(msg);
    wrap.appendChild(b);
    var meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = clockOf(msg.ts);
    wrap.appendChild(meta);
    els.messages.appendChild(wrap);
    return wrap;
  }

  function renderAll() {
    els.messages.innerHTML = "";
    if (!state.messages.length) {
      renderGreeting();
      return;
    }
    state.messages.forEach(function (m) {
      try { renderMessage(m); } catch (e) {}
    });
    /* لو كل الرسايل فشلت في الرسم، منسيبش الشاشة فاضية */
    if (!els.messages.childNodes.length) { renderGreeting(); return; }
    scrollToEnd(false);
  }

  /* ================= اسم التطبيق ================= */
  var NAME_KEY = "wanees_app_name";

  /* الصوت المختار: "man" أو "woman" */
  function voiceName() {
    return state.settings.voiceGender === "f" ? "woman" : "man";
  }

  /* بيحفظ الصوت على الحساب (ولو السيرفر مش داعمه بنكمل بالنسخة المحلية) */
  function syncVoice() {
    if (!T.hasBackend() || !T.getSession()) return;
    try { T.profile.saveVoice(voiceName()).catch(function () {}); } catch (e) {}
  }

  function appName() {
    return state.appName || "ونيس";
  }

  /* الاسم الكبير في الهيدر = اسم المستخدم من البروفايل.
     اسم التطبيق (ونيس) ليه مكانه التاني: التايتل، شاشة الترحيب، والمكالمة. */
  function paintHeaderName() {
    var brand = $("brandName");
    if (!brand) return;
    var n = "";
    try {
      var p = loadProfile();
      n = (state.settings && state.settings.name) || (p && p.name) || "";
    } catch (e) { n = (state.settings && state.settings.name) || ""; }
    brand.textContent = n || "أهلاً";
    brand.setAttribute("dir", "auto");
    paintVipBadge();
  }

  function normalizeName(raw) {
    var n = String(raw || "").trim();
    n = n.replace(/^[«»"'“”\u2018\u2019\s]+/, "").replace(/[«»"'“”\u2018\u2019\s]+$/, "");
    n = n.replace(/[.!؟?،,]+$/g, "").trim();
    n = n.replace(/\s+/g, " ");
    if (n.length > 30) n = n.slice(0, 30).trim();
    return n;
  }

  function currentAppName() {
    var stored = "";
    try { stored = normalizeName(localStorage.getItem(NAME_KEY) || ""); } catch (e) { stored = ""; }
    /* ٢٠٩: ترحيل لمرة واحدة — الاسم المحفوظ القديم «Wanees» بالحرف يتحوّل لـ«ونيس».
       أي اسم اختاره المستخدم بنفسه ما بيتلمسش. */
    if (stored === "Wanees") {
      stored = "ونيس";
      try { localStorage.setItem(NAME_KEY, stored); } catch (e) {}
    }
    return stored || "ونيس";
  }

  /* بيحطّ الاسم في كل مكان ظاهر، ويحفظه على الجهاز وعلى الحساب */
  function applyAppName(raw, announce, persist) {
    var name = normalizeName(raw);
    if (!name) return false;
    state.appName = name;
    try { localStorage.setItem(NAME_KEY, name); } catch (e) {}

    var cn = $("callName");
    if (cn) cn.textContent = name;
    var wn = $("welcomeName");
    if (wn) wn.textContent = name;
    var av = $("avatarBtn");
    if (av) av.setAttribute("aria-label", "عن " + name);
    document.title = name;
    paintHeaderName();
    var apple = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (apple) apple.setAttribute("content", name);

    var inp = $("appNameInput");
    if (inp) inp.value = name;

    if (persist && T.hasBackend() && T.getSession()) {
      try { T.profile.save(name).catch(function () {}); } catch (e) {}
    }

    if (announce) {
      pushMessage({ role: "bot", text: "تمام 🤍 من الآن اسمي " + name + ".", ts: Date.now(), chips: [] });
      renderAll();
    }
    return true;
  }

  function askName() {
    state.awaitName = true;
    pushMessage({ role: "bot", text: "تحب أسميني إيه؟", ts: Date.now(), chips: [] });
    renderAll();
  }

  /* اسم المستخدم نفسه — بيتحفظ في البروفايل وفي الإعدادات، ومش ليه علاقة باسم التطبيق */
  function saveUserName(raw) {
    var n = normalizeName(raw);
    if (!n) return false;
    state.settings.name = n;
    saveSettings();
    paintHeaderName();
    var p = loadProfile() || {};
    p.name = n;
    p.at = p.at || Date.now();
    saveProfileLocal(p);
    try { fillProfileSummary(); } catch (e) {}
    try { if (T.hasBackend() && T.getSession()) T.profile.saveProfile({ name: n }).catch(function () {}); } catch (e) {}
    return true;
  }

  function askUserName() {
    if (state.settings.name) return;
    state.awaitUserName = true;
    pushMessage({ role: "bot", text: "قبل أن نبدأ، ما اسمك؟ لأناديك به 🤍", ts: Date.now(), chips: [] });
    renderAll();
    scrollToEnd(true);
  }

  /* بيعرف إن المستخدم عايز يغيّر الاسم، وبياخد الاسم لو موجود */
  function renameIntent(text) {
    var t = String(text || "").trim();
    if (!t || t.length > 90) return null;
    var n = t.replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/[ًٌٍَُِّْـ]/g, "");
    var low = n.toLowerCase();

    var rest = null;
    var m = low.match(/(?:غير|بدل|عدل|خلي|خليكي|خليه|اجعل|عايز اغير|هغير|اعدل)\s+(?:لي\s+)?(?:ال)?اسمك/);
    if (m) rest = n.slice(m.index + m[0].length);
    if (rest === null) {
      var m2 = low.match(/اسمك\s+(?:الجديد|بقى|يبقى|يكون|هو)/);
      if (m2) rest = n.slice(m2.index + m2[0].length);
    }
    if (rest === null) {
      var m3 = low.match(/(?:change|set)\s+your\s+name(?:\s+to)?/);
      if (m3) rest = n.slice(m3.index + m3[0].length);
      if (rest === null) {
        var m4 = low.match(/your\s+name\s+(?:is|should\s+be)/);
        if (m4) rest = n.slice(m4.index + m4[0].length);
      }
    }
    if (rest === null) return null;

    rest = rest.replace(/^\s*(?:الي|الى|إلي|لـ|ل\s|بـ|ب\s|:|\-|\u2190|\u2192)+/i, "");
    rest = rest.replace(/^\s*(?:بقى|يكون|يبقى|هو|الجديد|خلاص)\s+/, "");
    rest = rest.split(/[.!؟?،,\n]/)[0];
    var name = normalizeName(rest);
    /* كلمة سؤال مش اسم */
    if (/^(امتي|امتى|ليه|ازاي|ازاى|مين|ايه|إيه|فيه|فين|كام|هل|يعني|بقي|بقى)$/i.test(name)) name = "";
    return { name: name || null };
  }

  function renderGreeting() {
    var wrap = document.createElement("div");
    wrap.className = "msg bot";
    wrap.setAttribute("data-no-i18n", "");
    var en = false;
    try { en = window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en"; } catch (e) {}
    /* ١٩٩: ونيس مساعد عام — المذاكرة ميزة جواه لكل المراحل، مش التطبيق كله */
    wrap.innerHTML = '<div class="bubble">' + (en
      ? ("Hi, I'm " + escapeHtml(appName()) + ", your helper for studying and life. What shall we start with?")
      : ("أهلًا بك في ونيس، مساعدك في المذاكرة والحياة. تحب نبدأ بإيه؟")) + "</div>";
    els.messages.appendChild(wrap);
  }

  function pushMessage(msg) {
    msg.ts = msg.ts || Date.now();
    state.messages.push(msg);
    if (state.temp) return Promise.resolve(msg);
    /* ١٢٢: المحادثة بتتعمل هنا — أول رسالة بس هي اللي بتعملها */
    if (!state.convId) {
      return ensureConversation().then(function (id) {
        if (!id) return msg;
        return C.append(id, msg).then(function (row) {
          if (row && row.id) msg.id = row.id;
          return refreshConversationsLocal();
        }).then(function () { return msg; }).catch(function () { return msg; });
      });
    }
    return C.append(state.convId, msg).then(function (row) {
      if (row && row.id) msg.id = row.id;
      return refreshConversationsLocal();
    }).then(function () {
      return msg;
    }).catch(function () {
      return msg;
    });
  }

  /* رسالة في الشات من غير ما تتحفظ في المحادثة (أخطاء التحميل مثلاً) */
  function chatNotice(text, chips) {
    state.messages.push({ role: "bot", text: text, ts: Date.now(), chips: chips || [], local: true });
    renderAll();
    scrollToEnd(true);
  }

  /* تحميل المحادثة فشل: ممنوع الشاشة تفضل فاضية أو تسكت */
  function chatLoadFailed(err) {
    var st = err && err.status;
    var code = String((err && err.message) || "");
    if (st === 401 && T.hasBackend()) { sessionLost(); return; }
    if (!state.messages.length) renderAll();     /* بيعرض الترحيب المحلي */
    var text;
    if (st === 429 || /quota|limit|cap/.test(code)) {
      text = "بلغت الرسائل حدها الآن، لذلك لا أستطيع جلب المحادثة. حاول مرة أخرى بعد قليل.";
    } else if (st >= 500 || /high demand|overloaded|unavailable/.test(code)) {
      text = "الخادم مشغول الآن، لذلك لا أستطيع جلب المحادثة. حاول مرة أخرى بعد لحظات.";
    } else if (!st || st === 0) {
      /* ٢١٩: مفيش رد من الخادم خالص — دي الحالة الوحيدة اللي نلوم فيها الشبكة.
         navigator.onLine لوحده مش دليل: بيكدب جوه WebView. */
      text = "تعذّر الوصول إلى الخادم. تحقق من الاتصال ثم حاول مرة أخرى.";
    } else {
      text = "لا أستطيع جلب المحادثة الآن.";
    }
    chatNotice(text, [{ label: "حاول مرة أخرى", act: "retry-chat" }]);
  }

  /* إعادة محاولة تحميل المحادثة */
  function retryChatLoad() {
    showTyping(true);
    return C.list({ limit: 30 }).then(function (res) {
      state.conversations = keepCounted(res.rows);
      convPage.cursor = res.cursor || "";
      /* ١٢٢: لو مفيش محادثة مفتوحة، مبنعملش واحدة من غير ما المستخدم يبعت */
      if (!state.convId) return null;
      return C.messages(state.convId);
    }).then(function (res) {
      showTyping(false);
      if (res) {
        var rows = rowsOf(res);
        state.messages = rows;
        noteChatPage(res, rows);
      }
      renderAll();
      refreshConversationsLocal();
    }).catch(function (err) {
      showTyping(false);
      chatLoadFailed(err);
    });
  }

  /* مؤشر الانتظار = تلات نقط بس، من غير أي نص ولا صورة ولا أفاتار */
  function showTyping(on) {
    try {
      var junk = els.typing.querySelectorAll("img, picture, svg, .avatar, .typing-avatar");
      for (var i = 0; i < junk.length; i++) junk[i].parentNode.removeChild(junk[i]);
      els.typing.removeAttribute("data-label");
    } catch (e) {}
    els.typing.classList.toggle("hidden", !on);
    if (on) scrollToEnd(true);
  }

  /* ==========================================================
     إضافات الرد: صورة، طقس، تذكير، ستيكر
     ========================================================== */

  var WEATHER_CODES = {
    0: "صافي", 1: "صافي تقريبًا", 2: "غيوم خفيفة", 3: "غيوم", 45: "شبورة", 48: "شبورة",
    51: "رشّة خفيفة", 53: "رشّة", 55: "رشّة تقيلة", 61: "مطر خفيف", 63: "مطر",
    65: "مطر تقيل", 71: "تلج خفيف", 73: "تلج", 75: "تلج تقيل", 80: "زخات مطر",
    81: "زخات مطر", 82: "زخات تقيلة", 95: "رعد وبرق", 96: "رعد وبرد", 99: "رعد وبرد"
  };

  function fetchWeather(city) {
    var name = (city || "").trim() || state.settings.city || "الغردقة";
    var geo = "https://geocoding-api.open-meteo.com/v1/search?count=1&language=ar&name=" +
      encodeURIComponent(name);
    return fetch(geo).then(function (r) { return r.json(); }).then(function (g) {
      if (!g.results || !g.results.length) throw new Error("city");
      var hit = g.results[0];
      var url = "https://api.open-meteo.com/v1/forecast?latitude=" + hit.latitude +
        "&longitude=" + hit.longitude +
        "&current=temperature_2m,relative_humidity_2m,weather_code&timezone=auto";
      return fetch(url).then(function (r) { return r.json(); }).then(function (f) {
        var c = f.current || {};
        return {
          city: hit.name || name,
          temp: Math.round(c.temperature_2m),
          humidity: Math.round(c.relative_humidity_2m),
          desc: WEATHER_CODES[c.weather_code] || "هادئ"
        };
      });
    });
  }

  function fetchImage(term) {
    var url = "https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*" +
      "&generator=search&gsrnamespace=6&gsrlimit=4&gsrsearch=" +
      encodeURIComponent("filetype:bitmap " + term) +
      "&prop=imageinfo&iiprop=url&iiurlwidth=800";
    return fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      var pages = j.query && j.query.pages;
      if (!pages) throw new Error("no image");
      var list = Object.keys(pages).map(function (k) { return pages[k]; });
      list.sort(function (a, b) { return (a.index || 99) - (b.index || 99); });
      for (var i = 0; i < list.length; i++) {
        var ii = list[i].imageinfo && list[i].imageinfo[0];
        if (ii && (ii.thumburl || ii.url)) return ii.thumburl || ii.url;
      }
      throw new Error("no image");
    });
  }

  /* شبكة أمان: لو الموديل حط كلام المستخدم بالحرف («رن عليا الساعة ١٠»)
     بنشيل المقدمة دي عشان نص التذكير يبقى مفهوم لوحده وقت الرنة */
  function cleanReminderText(t) {
    var s = String(t || "").trim();
    var re = /^(يا\s+)?(ونيس\s+)?(فكرني|فكّرني|ذكرني|ذكّرني|نبهني|نبّهني|رن عليا|رن عليّ|رن عليا\s+الساعة)\s*/i;
    var prev = null;
    while (prev !== s) { prev = s; s = s.replace(re, "").trim(); }
    s = s.replace(/^(الساعة|الساعه)\s*[٠-٩0-9]{1,2}(\s*(الصبح|بالليل|مساء|ص|م))?\s*(عشان|علشان|على|علي|لـ|ل)?\s*/i, "").trim();
    s = s.replace(/^(عشان|علشان|على|علي)\s+/i, "").trim();
    return s.length >= 3 ? s : String(t || "").trim();
  }

  /* ==========================================================
     دقة ميعاد الرنة
     ----------------------------------------------------------
     وقت التذكير بيتخزن milliseconds بالوقت المحلي للجهاز.
     «2026-12-30T11:03» من غير Z ولا offset = ١١:٠٣ محلي (مش UTC).
     ========================================================== */
  function latinDigits(s) {
    return String(s == null ? "" : s)
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
  }
  function pad2(n) { n = String(n); return n.length < 2 ? "0" + n : n; }

  function parseReminderAt(raw) {
    var s = latinDigits(raw).replace(/[\u200e\u200f]/g, "").trim();
    if (!s) return NaN;
    if (/^\d{10}$/.test(s)) return Number(s) * 1000;
    if (/^\d{13}$/.test(s)) return Number(s);
    /* تاريخ من غير وقت: بالوقت المحلي، مش UTC */
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(s)) {
      var dm = s.split("-");
      return new Date(Number(dm[0]), Number(dm[1]) - 1, Number(dm[2]), 0, 0, 0, 0).getTime();
    }
    /* «ساعة:دقيقة» لوحدها: النهاردة، ولو عدّت يبقى غدًا */
    var hm = s.match(/^(\d{1,2}):(\d{2})$/);
    if (hm) {
      var d0 = new Date();
      d0.setHours(Number(hm[1]), Number(hm[2]), 0, 0);
      var t0 = d0.getTime();
      if (t0 < Date.now() - 60000) t0 += 86400000;
      return t0;
    }
    /* YYYY-MM-DD HH:MM → ISO محلي */
    s = s.replace(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})/,
      function (m, y, mo, d, h, mi) { return y + "-" + pad2(mo) + "-" + pad2(d) + "T" + pad2(h) + ":" + mi; });
    /* لو فيه Z أو offset صريح، new Date بتحترمه وتحوّله للوقت المحلي */
    var t = new Date(s).getTime();
    return isNaN(t) ? NaN : t;
  }

  /* milliseconds الميعاد لأي تذكير */
  function reminderAtMs(r) {
    if (!r) return NaN;
    if (typeof r.at_ms === "number" && isFinite(r.at_ms) && r.at_ms > 0) return r.at_ms;
    return parseReminderAt(r.at);
  }

  var reminderLog = [];
  function rlog(o) {
    try {
      reminderLog.push(o);
      if (reminderLog.length > 60) reminderLog.shift();
      window.__reminderLog = reminderLog;
      if (window.console && console.info) console.info("[reminder] " + JSON.stringify(o));
    } catch (e) {}
  }

  var reminderTimers = [];
  function clearReminderTimers() {
    for (var i = 0; i < reminderTimers.length; i++) { try { clearTimeout(reminderTimers[i]); } catch (e) {} }
    reminderTimers = [];
  }
  /* setTimeout على الميعاد نفسه: الرنة في الثانية، والـtick شبكة أمان */
  function armReminderTimers() {
    clearReminderTimers();
    if (!state.reminders || !state.reminders.length) return;
    var now = Date.now();
    for (var i = 0; i < state.reminders.length; i++) {
      var r = state.reminders[i];
      if (!r || r.fired) continue;
      var at = reminderAtMs(r);
      if (isNaN(at) || !at) continue;
      var d = at - now;
      if (d > 2140000000) continue;          /* أبعد من ٢٤ يوم: الـtick هيلحقه */
      if (d < 0) d = 0;
      reminderTimers.push(setTimeout(function () { try { reminderTick(); } catch (e) {} }, d));
    }
  }

  var reminderBeat = null, reminderFallback = null;
  function startReminderHeartbeat() {
    if (!reminderBeat) {
      try {
        var src = "var t=setInterval(function(){postMessage(1);},1000);";
        reminderBeat = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
        reminderBeat.onmessage = function () { try { reminderTick(); } catch (e) {} };
      } catch (e) { reminderBeat = null; }
    }
    try {
      if (!reminderFallback) reminderFallback = setInterval(function () { try { reminderTick(); } catch (e) {} }, 1000);
    } catch (e) {}
  }

  /* إشعار من الـservice worker: بيوصل والتطبيق في الخلفية أو الشاشة مقفولة */
  function notifyFromSW(title, body, tag) {
    var opt = {
      body: body || "", icon: "icons/icon-192.png", badge: "icons/icon-192.png",
      tag: tag || "wanees-reminder", renotify: true, data: { url: "./" }
    };
    try {
      if (!navigator.serviceWorker) return;
      navigator.serviceWorker.ready.then(function (reg) {
        if (!reg) return;
        if (reg.showNotification) { try { reg.showNotification(title, opt); return; } catch (e) {} }
        if (reg.active) { try { reg.active.postMessage({ type: "notify", title: title, body: body, tag: opt.tag }); } catch (e) {} }
      }).catch(function () {});
    } catch (e) {}
  }

  function saveReminder(raw) {
    var parts = String(raw || "").split("|");
    var text = cleanReminderText((parts[0] || "").trim());
    var atRaw = (parts[1] || "").trim();
    if (!text) return Promise.resolve(null);
    var atMs = parseReminderAt(atRaw);
    var item = { text: text, at: atRaw, at_ms: isNaN(atMs) ? 0 : atMs, ts: Date.now() };
    rlog({ ev: "saved", requested: atRaw, at_ms: item.at_ms,
      at_local: isNaN(atMs) ? "" : new Date(atMs).toString(), saved_at: item.ts });
    state.reminders.push(item);
    return dbAdd("reminders", item).then(function (id) {
      item.id = id;
      armReminderTimers();
      setTimeout(reminderTick, 60);
      return item;
    });
  }

  /* ==========================================================
     الرنة — التذكير في ميعاده
     ----------------------------------------------------------
     VIP: شاشة رنة + نغمة. المجاني: إشعار عادي.
     ممنوع أي نص يقول «مكالمة تليفون»: الصيغة «ونيس يرن عليك».
     ========================================================== */
  var TONE_FILES = {
    bell: "assets/tones/bell.mp3",
    marimba: "assets/tones/marimba.mp3",
    calm: "assets/tones/calm.mp3",
    digital: "assets/tones/digital.mp3"
  };
  var TONE_NAMES = { bell: "جرس كلاسيكي", marimba: "ماريمبا", calm: "هادئة", digital: "رقمية", custom: "نغمتك" };
  var TONE_MAX_BYTES = 2 * 1024 * 1024;

  var ringAudio = null;
  var ringItem = null;

  function ringVipOk() {
    try { return vipActive(); } catch (e) { return false; }
  }

  function toneUrl(tone) {
    if (tone === "custom") return state.customToneUrl || "";
    return TONE_FILES[tone] || TONE_FILES.bell;
  }

  function playTone(tone, loop) {
    stopTone();
    var url = toneUrl(tone);
    if (!url) return false;
    try {
      ringAudio = new Audio(url);
      ringAudio.loop = !!loop;
      var p = ringAudio.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) { ringAudio = null; return false; }
    return true;
  }

  function stopTone() {
    if (!ringAudio) return;
    try { ringAudio.pause(); ringAudio.currentTime = 0; } catch (e) {}
    ringAudio = null;
  }

  function loadCustomTone() {
    return kvGet("ring_custom").then(function (v) {
      if (!v || !v.blob) return null;
      try { state.customToneUrl = URL.createObjectURL(v.blob); } catch (e) { return null; }
      state.customToneName = v.name || "";
      return state.customToneUrl;
    }).catch(function () { return null; });
  }

  function setCustomTone(file) {
    if (!file) return Promise.resolve(false);
    if (file.size > TONE_MAX_BYTES) {
      toast("الملف كبير. الحد الأقصى ٢ ميجابايت.");
      return Promise.resolve(false);
    }
    if (!/^audio\//.test(file.type || "")) {
      toast("هذا ليس ملف صوت.");
      return Promise.resolve(false);
    }
    return kvSet("ring_custom", { blob: file, name: file.name || "", ts: Date.now() })
      .then(function () {
        try { if (state.customToneUrl) URL.revokeObjectURL(state.customToneUrl); } catch (e) {}
        try { state.customToneUrl = URL.createObjectURL(file); } catch (e) {}
        state.customToneName = file.name || "";
        state.settings.ringTone = "custom";
        saveSettings();
        paintRing();
        toast("بقت نغمتك");
        return true;
      });
  }

  function whenText(at) {
    var d = new Date(at);
    if (isNaN(d.getTime())) return "";
    try {
      return d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
    } catch (e) { return ""; }
  }

  function markReminderFired(item) {
    if (!item || item.fired) return;
    item.fired = true;
    item.fired_at = Date.now();
    if (item.id != null) dbPut("reminders", item);
  }

  function notifyPlain(item) {
    if (window.Notification && Notification.permission === "granted") {
      if (document.hidden && navigator.serviceWorker) {
        notifyFromSW(appName(), item.text || "", "wanees-reminder-" + (item.id || Date.now()));
      } else {
        try {
          new Notification(appName(), { body: item.text, icon: "icons/icon-192.png" });
        } catch (e) {}
      }
    }
    if (!document.hidden) chatNotice("⏰ " + item.text);
  }

  function showRing(item, speakIt) {
    var sc = $("ringScreen");
    if (!sc) return;
    ringItem = item;
    var nm = appName();
    var ar = (nm === "Wanees" || !nm) ? "ونيس" : nm;
    var who = $("ringWho"), txt = $("ringText"), when = $("ringWhen"), ava = $("ringAva");
    if (who) who.textContent = ar + " يرن عليك";
    if (txt) txt.textContent = item.text || "";
    if (when) when.textContent = "";   /* الوقت مش محتاج: الرنة بتحصل في ميعادها */
    if (ava) ava.textContent = (String(ar)[0] || "و").toUpperCase();
    sc.classList.remove("hidden");
    sc.setAttribute("aria-hidden", "false");
    playTone(state.settings.ringTone, true);
    try { if (navigator.vibrate) navigator.vibrate([500, 250, 500, 250, 500]); } catch (e) {}
    /* ١٠٩: لما التطبيق يتفتح من الإشعار، ونيس يقول التذكير بصوته على طول */
    if (speakIt) {
      setTimeout(function () {
        try { if (item && item.text) speak(item.text); } catch (e) {}
      }, 700);
    }
  }

  function hideRing() {
    var sc = $("ringScreen");
    if (sc) { sc.classList.add("hidden"); sc.setAttribute("aria-hidden", "true"); }
    stopTone();
  }

  function ringAccept() {
    var item = ringItem;
    ringItem = null;
    hideRing();
    if (!item) return;
    chatNotice("⏰ " + (item.text || ""));
    try { speak(item.text || ""); } catch (e) {}
  }

  function ringDismiss() {
    ringItem = null;
    hideRing();
  }

  function fireReminder(item) {
    var at = reminderAtMs(item);
    var now = Date.now();
    markReminderFired(item);
    rlog({ ev: "fired", text: item.text, at_ms: isNaN(at) ? 0 : at,
      at_local: isNaN(at) ? "" : new Date(at).toString(), fired_at: now,
      diff_ms: isNaN(at) ? null : now - at, hidden: !!document.hidden, vip: ringVipOk() });
    armReminderTimers();
    if (ringVipOk()) {
      /* الرنة شاشة؛ ولو الشاشة مقفولة الإشعار من الـSW هو اللي بيوصله */
      if (document.hidden) notifyFromSW(appName(), item.text || "", "wanees-reminder-" + (item.id || now));
      showRing(item);
      return;
    }
    notifyPlain(item);
  }

  /* شبكة أمان كل ثانية: الرنة الحقيقية من الـsetTimeout بتاع الميعاد */
  function reminderTick() {
    if (ringItem) return;                    /* فيه رنة شغالة already */
    var now = Date.now();
    for (var i = 0; i < state.reminders.length; i++) {
      var r = state.reminders[i];
      if (!r || r.fired) continue;
      var at = reminderAtMs(r);
      if (isNaN(at) || !at) continue;
      if (at <= now && now - at < 12 * 3600 * 1000) { fireReminder(r); return; }
    }
  }

  function paintRing() {
    var card = $("ringCard");
    if (!card) return;
    var vip = ringVipOk();
    var lock = $("ringLock"), body = $("ringBody");
    if (lock) lock.classList.toggle("hidden", vip);
    if (body) body.classList.toggle("hidden", !vip);
    var cur = String((state.settings && state.settings.ringTone) || "bell");
    Array.prototype.forEach.call(card.querySelectorAll(".tone-row"), function (row) {
      row.classList.toggle("on", row.getAttribute("data-tone") === cur);
    });
    var cn = $("customToneName");
    if (cn) {
      cn.textContent = "نغمتك";
      if (state.customToneName) cn.setAttribute("title", state.customToneName);
      else cn.removeAttribute("title");
    }
    var nb = $("notifBtn"), nh = $("notifHint");
    var perm = (window.Notification && Notification.permission) || "unsupported";
    if (nb) {
      nb.classList.toggle("hidden", perm === "granted");
      nb.textContent = perm === "denied" ? "الإشعارات مقفولة من إعدادات الموبايل" : "فعّل الإشعارات";
    }
    if (nh) {
      nh.textContent = perm === "granted" ? "الإشعارات شغالة." :
        (perm === "denied" ? "لازم تفتحها من إعدادات الموبايل." :
          (perm === "unsupported" ? "هذا المتصفح لا يدعم الإشعارات." : "إذا أغلقتها، لن يصلك التذكير والتطبيق مغلق."));
    }
  }

  function requestNotif() {
    if (!window.Notification) { paintRing(); return; }
    try {
      Notification.requestPermission().then(function () { paintRing(); }).catch(function () { paintRing(); });
    } catch (e) { paintRing(); }
  }

  function pickTone(tone) {
    if (!ringVipOk()) { try { openVip(); } catch (e) {} return; }
    if (tone === "custom" && !state.customToneUrl) {
      var f = $("toneFile");
      if (f) f.click();
      return;
    }
    state.settings.ringTone = tone;
    saveSettings();
    paintRing();
    playTone(tone, false);
  }

  function applyExtras(msg, parsed) {
    var jobs = [];
    var m = parsed.markers || {};

    if (msg.sticker) {
      /* الستيكر بقى إيموجي كبير في نفس الفقاعة */
    }

    if (m.IMAGE && m.IMAGE.length) {
      var term = m.IMAGE[0].replace(/^[:：]\s*/, "").trim();
      jobs.push(fetchImage(term).then(function (url) {
        msg.imageUrl = url;
        msg.imageCap = term;
      }).catch(function () {
        msg.chips.push({ label: "لم أجد صورة واضحة لـ " + term, muted: true });
      }));
    }

    if (m.WEATHER && m.WEATHER.length) {
      var city = m.WEATHER[0].replace(/^[:：]\s*/, "").trim();
      jobs.push(fetchWeather(city).then(function (w) { msg.weather = w; })
        .catch(function () {}));
    }

    if (m.REMIND && m.REMIND.length) {
      m.REMIND.forEach(function (r) {
        jobs.push(saveReminder(r).then(function (item) {
          if (item) msg.chips.push({ label: "⏰ هفكّرك: " + item.text });
        }));
      });
    }

    var skip = { SONG: "الأغاني", VIDEO: "الفيديو", PLACES: "الأماكن", LOC: "اللوكيشن" };
    Object.keys(skip).forEach(function (k) {
      if (m[k] && m[k].length) {
        msg.chips.push({ label: skip[k] + " غير متاحة في نسخة التطبيق بعد", muted: true });
      }
    });

    return Promise.all(jobs);
  }

  /* ==========================================================
     إرسال رسالة
     ========================================================== */

  function historyForModel(limit) {
    var rows = state.messages.slice(-limit);
    /* إشعارات التحميل المحلية مش جزء من الكلام، فمش بتروح للموديل */
    return rows.filter(function (m) { return m.role && (m.text || "").length && !m.local; })
      .map(function (m) {
        /* الستيكر بيتبعت للموديل بوصف مفهوم مش بالعلامة */
        return m.apiText ? { role: m.role, text: m.apiText } : m;
      });
  }

  function maxTokensFor() {
    var t = (window.SADIQ_DATA.maxTokens || {})[state.settings.length];
    return t || 320;
  }

  /* هل السؤال محتاج بحث في النت؟ */
  function needsSearch(text) {
    var t = String(text || "");
    if (t.length < 3) return false;
    return /(سعر|بكام|أسعار|الدولار|اليورو|الجنيه|نتيجة|مباراة|أخبار|الطقس|الجو|إمتى|امتى|متى|فين|مين|كام|آخر|النهاردة|الآن|ترتيب|إحصائ)/.test(t);
  }

  /* هل بيطلب صورة؟ */
  function wantsImage(text) {
    var t = String(text || "");
    var hasPic = /(صورة|صوره|رسمة|رسمه|ارسم|ارسمي|لوحة|بوستر)/.test(t);
    /* بس «اعمل/ارسم/صمم». «هات صورة» أو «عايز صورة» بيفضلوا على مسار الشات والبحث. */
    var hasVerb = /(اعمل|اعملي|أعمل|أعملي|اعملى|ارسم|ارسمي|أرسم|صمم|صممي|أصمم)/.test(t);
    return hasPic && hasVerb;
  }

  function domainOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; }
  }

  function srcChip(src) {
    var u = String((src && src.url) || "");
    if (!/^https?:/i.test(u)) return "";
    var title = String((src && src.title) || domainOf(u) || u);
    if (title.length > 70) title = title.slice(0, 68) + "…";
    return '<a class="src" href="' + escapeHtml(u) + '" target="_blank" rel="noopener">' +
      '<span class="src-t">' + escapeHtml(title) + "</span>" +
      '<span class="src-d">' + escapeHtml(domainOf(u)) + "</span></a>";
  }

  /* ================= الموقع ================= */
  var PLACE_WORDS = /(مطعم|مطاعم|كافيه|كافيها?ت|قهوة|فطار|فطور|غدا|غداء|عشا|عشاء|أكل|اكل|سوبر ماركت|سوبرماركت|بقالة|هايبر|صيدلية|أجزخانة|اجزخانة|مستشفى|عيادة|دكتور|بنزين|محطة|مغسلة|حلاق|كوافير|فندق|فنادق|شاليه|مول|سوق|جيم|جيمات|صالة رياضة|صالة جيم|نادي رياضي|حديقة|كورنيش|شاطئ|بحر|بنك|ATM|ماكينة صراف|مخبز|فرن|مكتبة|ورشة|سباك|كهربائي|نجار)/;
  /* «قريب مني/جنبي/مكاني» كفاية لوحدها */
  var NEAR_WORDS = /(قريب مني|قريبة مني|جنبي|جنبى|حولي|حواليا|مكاني|قريب من هنا|في المكان ده)/;
  /* «قريب/أقرب» لوحدها بتحتاج اسم مكان معاها عشان ما نتعبش المستخدم على الفاضي */
  var SOFT_NEAR = /(قريب|قريبة|أقرب|اقرب|جنب|حول)/;
  var ASK_WORDS = /(فين|أحسن|احسن|أفضل|افضل|اقترح|رشح|عايز|عاوز|محتاج|ممكن|فيه|في)/;

  function needsLocation(text) {
    var t = String(text || "");
    if (NEAR_WORDS.test(t)) return true;
    if (!PLACE_WORDS.test(t)) return false;
    return ASK_WORDS.test(t) || SOFT_NEAR.test(t);
  }

  /* بنسأل على الموقع أول مرة بس، وبعدين بنخزنه للجلسة كلها.
     لو رفض، بنخزن null وبنبعت من غير موقع */
  function ensureLocation() {
    if (state.location !== undefined) return Promise.resolve(state.location);
    if (!navigator.geolocation) { state.location = null; return Promise.resolve(null); }
    return new Promise(function (resolve) {
      var done = false;
      function finish(v) {
        if (done) return;
        done = true;
        state.location = v;
        resolve(v);
      }
      var timer = setTimeout(function () { finish(null); }, 9000);
      try {
        navigator.geolocation.getCurrentPosition(function (pos) {
          clearTimeout(timer);
          var c = pos && pos.coords;
          if (!c) return finish(null);
          finish({ lat: Math.round(c.latitude * 100000) / 100000,
                   lon: Math.round(c.longitude * 100000) / 100000 });
        }, function () {
          clearTimeout(timer);
          finish(null);
        }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
      } catch (e) {
        clearTimeout(timer);
        finish(null);
      }
    });
  }

  /* ================= لوحة الستيكرات ================= */
  function buildStickerGrid(force) {
    var grid = $("stickerGrid");
    if (!grid) return;
    var S = window.WaneesStickers;
    if (!S) return;
    var pack = stickerPack();
    if (!force && grid.childNodes.length && grid.getAttribute("data-pack") === pack) return;
    grid.setAttribute("data-pack", pack);
    grid.innerHTML = S.IDS.map(function (id) {
      return '<button type="button" data-sticker="' + id + '" aria-label="' + id + '">' + S.img(id, pack) + "</button>";
    }).join("");
  }

  function toggleStickerPanel(force) {
    var panel = $("stickerPanel");
    if (!panel) return;
    buildStickerGrid();
    var show = typeof force === "boolean" ? force : panel.classList.contains("hidden");
    panel.classList.toggle("hidden", !show);
    if (show) scrollToEnd(true);
  }

  /* الستيكر مش جملة: بنبعت للموديل وصف مفهوم بدل العلامة الخام */
  var STICKER_WORDS = {
    "laugh": "ضحك", "laugh-hard": "ضحك هستيري", "giggle": "ضحكة خفيفة",
    "love": "حب", "love-eyes": "عيون حب", "kiss": "بوسة",
    "sad": "زعل", "cry": "عياط", "angry": "غضب", "annoyed": "ضيق",
    "shocked": "صدمة", "confused": "حيرة", "think": "تفكير", "smug": "شماتة",
    "side-eye": "نظرة من تحت لتحت", "clap": "تصفيق", "thumbs-up": "حسنًا",
    "no": "لا", "ok": "موافقة", "sleep": "نوم", "coffee": "قهوة",
    "fire": "حماس", "facepalm": "كف على الوش", "scared": "خوف"
  };
  function stickerApiText(id) {
    var w = STICKER_WORDS[id] || "";
    return w ? "بعتلك ستيكر " + w : "بعتلك ستيكر";
  }

  function sendSticker(id) {
    var S = window.WaneesStickers;
    if (!S || !S.has(id)) return;
    toggleStickerPanel(false);
    send("[[sticker:" + id + "]]", { kind: "sticker", stickerPack: stickerPack(), apiText: stickerApiText(id) });
  }

  function send(text, opts) {
    opts = opts || {};
    var clean = (text || "").trim();
    if (!clean && !opts.imageDataUrl) return Promise.resolve();
    if (state.sending) return Promise.resolve();

    /* مفيش جلسة = مفيش شات. بنرجّعه لشاشة جوجل */
    if (T.hasBackend() && !T.getSession()) {
      showAuth("");
      return Promise.resolve();
    }

    /* سؤال مكاني وأول مرة: بنطلب الموقع، وبعدها بنكمّل عادي */
    if (state.location === undefined && needsLocation(clean)) {
      showTyping(true);
      return ensureLocation().then(function () {
        showTyping(false);
        return send(text, opts);
      });
    }

    /* سألناه اسمه مرة واحدة: بناخد الاسم ونحفظه */
    if (state.awaitUserName) {
      var looksName = /^[\u0600-\u06FFa-zA-Z][\u0600-\u06FFa-zA-Z\s'’-]{1,29}$/.test(clean) &&
        clean.split(/\s+/).length <= 3 && clean.indexOf("?") < 0 && clean.indexOf("؟") < 0;
      if (looksName) {
        state.awaitUserName = false;
        pushMessage({ role: "user", text: clean, kind: opts.kind || "text", ts: Date.now() });
        renderAll();
        els.input.value = "";
        autoGrow();
        saveUserName(clean);
        pushMessage({ role: "bot", text: "أهلاً " + normalizeName(clean) + " 🤍", ts: Date.now(), chips: [] });
        renderAll();
        scrollToEnd(true);
        return Promise.resolve();
      }
      state.awaitUserName = false;
    }

    /* تغيير الاسم بيتم في التطبيق نفسه، مش بيتسأل السيرفر */
    if (state.awaitName) {
      state.awaitName = false;
      pushMessage({ role: "user", text: clean, kind: opts.kind || "text", ts: Date.now() });
      renderAll();
      els.input.value = "";
      autoGrow();
      var got = normalizeName(clean);
      if (!got) { askName(); return Promise.resolve(); }
      applyAppName(got, true, true);
      return Promise.resolve();
    }
    var ren = renameIntent(clean);
    if (ren) {
      pushMessage({ role: "user", text: clean, kind: opts.kind || "text", ts: Date.now() });
      renderAll();
      els.input.value = "";
      autoGrow();
      if (ren.name) applyAppName(ren.name, true, true);
      else askName();
      return Promise.resolve();
    }

    state.sending = true;
    els.sendBtn.disabled = true;

    var userMsg = {
      role: "user",
      text: clean,
      kind: opts.kind || "text",
      ts: Date.now(),
      clientId: newClientId(),
      thumb: opts.thumb || "",
      audioLen: opts.audioLen || "",
      stickerPack: opts.stickerPack || "",
      apiText: opts.apiText || ""
    };
    pushMessage(userMsg);
    renderAll();
    els.input.value = "";
    autoGrow();

    /* ٢١٩: مابنمنعش الإرسال بسبب navigator.onLine — بيقول «مفيش نت» وهو غلط جوه WebView.
       بنحاول نبعت فعلًا، ولو فشل الإرسال بيتحفظ في الطابور زي الأول. */

    addFact(clean);
    memTick();
    maybeLearnName(clean);

    if (wantsImage(clean) && !opts.imageDataUrl) {
      return generateImage(clean).then(function () {
        state.sending = false;
        els.sendBtn.disabled = false;
      });
    }

    /* البحث بقى قرار السيرفر بالكامل — التطبيق مش بيبعت أي علم بحث */
    showTyping(true);
    var searchLabelTimer = setTimeout(function () {
      if (state.sending) showTyping(true);
    }, 1000);

    /* ١٩٢: آخر ٨ رسائل بس — البرومبت لوحده ٢٧ ألف حرف، والتاريخ الطويل كان بيضخّم الطلب */
    var history = historyForModel(8);
    /* البرومبت بييجي من السيرفر: بنستناه لحظة قصيرة (بحد أقصى ١.٥ ثانية) قبل أول رسالة،
       وبعد كده بقى محفوظ على الجهاز فمفيش أي انتظار */
    var promptReady = (window.WaneesServerPrompt && window.WaneesServerPrompt.ready) || Promise.resolve();
    return Promise.race([promptReady, new Promise(function (res) { setTimeout(res, 1500); })]).then(function () {
    var messages = P.buildMessages({
      text: opts.apiText || clean,
      appName: appName(),
      settings: Object.assign({}, state.settings, { dialect: promptLang() }),
      facts: memRowsForPrompt(),
      reminders: state.reminders.filter(function (r) { return !r.fired; }).slice(-8),
      history: history.slice(0, -1),
      imageDataUrl: opts.imageDataUrl || ""
    });

    var ctrl = new AbortController();
    state.abort = ctrl;

    var streamMsg = { role: "bot", text: "", ts: Date.now() };
    var streamNode = null;
    var streamBubble = null;
    var started = false;

    /* ١٧٤: الصوت جملة بجملة وإحنا لسه بنستقبل الرد */
    var ttsQ = [], ttsBusy = false, ttsOff = false, ttsCursor = 0, ttsQueued = 0, ttsNote = false;
    var lastVisible = "";
    var mySpeechGen = speechGen;
    var clearSpeechNow = function () { ttsQ.length = 0; ttsOff = true; ttsBusy = false; ttsCursor = 1e9; };
    speechHook(clearSpeechNow);
    var TTS_END = ".!?\u061f\u06d4\n";

    function ttsQueueFrom(visible) {
      if (!state.settings.tts || ttsOff || !visible) return;
      var from = ttsCursor;
      var cut = -1, i, ch;
      for (i = from; i < visible.length; i++) {
        ch = visible.charAt(i);
        if (TTS_END.indexOf(ch) >= 0) { cut = i; break; }
      }
      if (cut < 0) return;
      var chunk = visible.slice(from, cut + 1).replace(/\s+/g, " ").trim();
      ttsCursor = cut + 1;
      if (chunk.length < 2) return;
      ttsQ.push(chunk);
      ttsQueued++;
      pumpTts();
    }

    function pumpTts() {
      if (ttsBusy || ttsOff || !ttsQ.length) return;
      if (mySpeechGen !== speechGen) { ttsQ.length = 0; ttsOff = true; return; }
      var line = ttsQ.shift();
      ttsBusy = true;
      var genNow = speechGen;
      var clean = P.cleanForSpeech(line);
      if (!clean) { ttsBusy = false; pumpTts(); return; }
      var pr;
      try {
        pr = T.speak(clean, {
          voiceURI: state.settings.voiceURI,
          rate: 0.95,
          dialect: effectiveDialect(),
          gender: state.settings.voiceGender === "m" ? "m" : "f",
          signal: speechSignal(),
          onFallback: function () {}
        });
      } catch (e) { pr = Promise.reject(e); }
      Promise.resolve(pr).then(function (ok) {
        if (ok === false) { ttsOff = true; ttsQ.length = 0; showTtsNote(); }
      }).catch(function (err) {
        var code = String((err && (err.code || err.message)) || "");
        if (/tts_unavailable|no_tts|unavailable/.test(code)) { ttsOff = true; ttsQ.length = 0; showTtsNote(); }
      }).then(function () {
        ttsBusy = false;
        if (genNow !== speechGen) return;
        if (!ttsOff) pumpTts();
      });
    }

    function showTtsNote() {
      if (ttsNote) return;
      ttsNote = true;
      try {
        var n = document.createElement("div");
        n.className = "tts-note";
        n.style.cssText = "margin:2px 4px 8px;font-size:11.5px;opacity:.65;text-align:right";
        n.setAttribute("data-no-i18n", "");
        n.textContent = "الصوت غير متاح الآن، وسأكمل بالكتابة.";
        if (els.messages) { els.messages.appendChild(n); scrollToEnd(true); }
      } catch (e) {}
    }

    function onDelta(delta, full) {
      if (!started) {
        started = true;
        showTyping(false);
        streamNode = document.createElement("div");
        streamNode.className = "msg bot";
        streamNode.setAttribute("data-no-i18n", "");
        streamNode.innerHTML = '<div class="bubble"></div>';
        els.messages.appendChild(streamNode);
        streamBubble = streamNode.querySelector(".bubble");
      }
      var visible = full
        .replace(/\[\[[^\]]*\]?\]?/g, "")
        .replace(/\[\s*ستيكر[^\]\n]*\]?/g, "");
      var cut = visible.lastIndexOf("[[");
      if (cut >= 0) visible = visible.slice(0, cut);
      streamBubble.innerHTML = mdLite(visible) || "…";
      scrollToEnd(true);
      lastVisible = visible;
      ttsQueueFrom(visible);
    }

    var foundSources = [];
    var foundImages = [];
    var searchFailed = false;

    /* السيرفر بيقول "مشغول" (503/5xx)؟ بنحاول تاني مرة واحدة قبل ما نقول للمستخدم */
    function busyError(err) {
      var st = err && err.status;
      if (st >= 500 && st < 600) return true;
      var c = String((err && err.message) || "").toLowerCase();
      return /high demand|overloaded|unavailable|503|502/.test(c);
    }

    function ask() {
      return T.chat({
        messages: messages,
        maxTokens: maxTokensFor(),
        vision: !!opts.imageDataUrl,
        conversationId: state.convId,
        clientMessageId: userMsg.clientId || "",
        location: state.location || null,
        signal: ctrl.signal,
        onDelta: onDelta,
        onSources: function (list) {
          if (Array.isArray(list)) foundSources = foundSources.concat(list);
        },
        onImages: function (list) {
          if (Array.isArray(list)) foundImages = foundImages.concat(list);
        },
        onSearchError: function () { searchFailed = true; }
      });
    }

    var tries = 0;

    function askWithRetry() {
      tries++;
      return ask().catch(function (err) {
        if (err && err.name === "AbortError") throw err;
        if (tries === 1 && busyError(err)) {
          if (streamNode) { streamNode.remove(); streamNode = null; streamBubble = null; started = false; }
          foundSources = [];
          searchFailed = false;
          showTyping(true);
          return new Promise(function (res) { setTimeout(res, 900); }).then(askWithRetry);
        }
        throw err;
      });
    }

    return askWithRetry().then(function (raw) {
      clearTimeout(searchLabelTimer);
      showTyping(false);
      if (streamNode) streamNode.remove();
      /* ١٧٤: آخر جملة ناقصة تتكلم كمان */
      var handled = false;
      try {
        if (state.settings.tts && !ttsOff) {
          var src2 = lastVisible || String(raw || "").replace(/\[\[[^\]]*\]?\]?/g, "");
          var tail = src2.slice(Math.min(ttsCursor, src2.length)).replace(/\s+/g, " ").trim();
          if (tail.length > 1) { ttsQ.push(tail); ttsQueued++; pumpTts(); }
          handled = ttsQueued > 0;
        }
      } catch (eTts) {}
      finalizeBotMessage(raw || "", {
        source: clean, sources: foundSources, images: foundImages, searchFailed: searchFailed,
        speechHandled: handled
      });
    }).catch(function (err) {
      clearTimeout(searchLabelTimer);
      showTyping(false);
      if (streamNode) streamNode.remove();
      if (err && err.name === "AbortError") return;
      handleSendError(err, clean);
    }).then(function () {
      speechHookDrop(clearSpeechNow);
      state.sending = false;
      state.abort = null;
      els.sendBtn.disabled = false;
      var qs = T.getSession && T.getSession();
      if (qs && qs.usage && qs.usage.chat != null) quotaSave(qs.usage.chat);
      paintQuota();
      /* ١٢٣: لو فيه رسايل مستنية من وقت الوقفة، بنبعتها دلوقتي */
      try { if (C.outbox.count()) replayOutbox(); } catch (e) {}
    });
    });
  }

  function generateImage(prompt) {
    showTyping(true);
    return T.image(prompt).then(function (res) {
      showTyping(false);
      return blobToDataUrl(res.blob).then(function (dataUrl) {
        var msg = {
          role: "bot",
          text: "",
          ts: Date.now(),
          imageUrl: dataUrl,
          imageCap: res.prompt || "",
          generated: true,
          chips: []
        };
        pushMessage(msg);
        renderAll();
        scrollToEnd(true);
        return msg;
      });
    }).catch(function (err) {
      showTyping(false);
      var st = err && err.status;
      var code = String((err && err.code) || "");
      var text;
      if (st === 429 || code.indexOf("cap") >= 0 || code.indexOf("limit") >= 0) {
        text = "انتهى حد الصور اليوم. حاول غدًا.";
      } else if (st === 401) {
        showTyping(false);
        sessionLost("انتهى وقت الجلسة، فلم تُنشأ الصورة. سجّل الدخول مرة أخرى وأنا أنتظرك.");
        return;
      } else if (st === 502 || st === 503 || st === 500) {
        text = "لا أستطيع إنشاء الصورة الآن. حاول مرة أخرى بعد قليل.";
      } else {
        text = "لا أعرف كيف أنشئ هذه الصورة. حاول وصفها بطريقة أخرى.";
      }
      pushMessage({ role: "bot", text: text, ts: Date.now(), chips: [] });
      renderAll();
      scrollToEnd(true);
    });
  }

  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(fr.error); };
      fr.readAsDataURL(blob);
    });
  }

  function finalizeBotMessage(raw, ctx) {
    var parsed = P.parseReply(raw);
    var text = parsed.text;

    /* «الرد اتقطع» تظهر بس لو مفيش أي محتوى خالص: لا كلام ولا ستيكر ولا صورة ولا أي ماركر */
    var mk = parsed.markers || {};
    var hasMarker = Object.keys(mk).some(function (k) {
      return mk[k] && mk[k].length;
    });
    var imgs = normalizeImages((ctx && ctx.images) || []);
    if (!text && !parsed.sticker && !parsed.stickerId && !hasMarker && !imgs.length) {
      text = "عذرًا، انقطع الرد. حاول إرسالها مرة أخرى 🙏";
    }

    // حماية البوت: مفيش شتيمة في "ردّد بعدي"
    if (ctx && P.isRepeatRequest(ctx.source) && P.hasProfanity(text)) {
      text = P.refuseRepeat;
    }

    var msg = {
      role: "bot",
      text: text,
      ts: Date.now(),
      sticker: parsed.sticker || "",
      stickerId: parsed.stickerId || "",
      chips: []
    };
    if (ctx && ctx.sources && ctx.sources.length) msg.sources = ctx.sources;
    if (imgs.length) msg.images = imgs;
    if (ctx && ctx.searchFailed) {
      msg.chips.push({ label: "لا أستطيع الوصول إلى الإنترنت الآن", muted: true });
    }
    pushMessage(msg);
    renderAll();

    var node = els.messages.lastElementChild;
    return applyExtras(msg, parsed).then(function () {
      if (node) {
        node.querySelector(".bubble").innerHTML = bubbleInner(msg);
      }
      scrollToEnd(true);
      if (state.settings.tts && text && !(ctx && ctx.speechHandled)) speak(text, msg);
      return msg;
    });
  }

  function handleSendError(err, originalText) {
    if (maybeBan(err)) return;
    var status = err && err.status;
    var code = (err && err.message) || "";
    if (code.indexOf("session-expired") >= 0 || (status === 401 && T.hasBackend())) {
      sessionLost("انتهى وقت الجلسة، فلم تصل الرسالة. سجّل الدخول مرة أخرى وأنا أنتظرك.");
      return;
    }
    var msg;
    if (status === 429 && code.indexOf("limit_reached") >= 0) {
      /* الكوتة خلصت: بنقفل خانة الكتابة، وبندعوه لـVIP مرة واحدة في اليوم */
      var q = quotaInfo();
      var qcap = q ? q.cap : (Number(err && err.cap) || 30);
      quotaSave(qcap);
      paintQuota();
      /* silent من السيرفر = صفر كلام. متعرضش الرسالة ولا الأزرار تاني. */
      if (!(err && err.silent) && !quotaNoticeShown()) {
        quotaNoticeShown(true);
        pushMessage({
          role: "bot",
          text: "خلصت الـ" + arNum(qcap) + " رسائل اليوم.\n\n" +
                "يمكنك الاشتراك في «ونيس بلس» والمتابعة فورًا، أو الانتظار حتى صباح الغد.",
          ts: Date.now(),
          chips: [
            { label: "اشترك في بلس", act: "vip" },
            { label: "غدًا", act: "quota-ok", muted: true }
          ]
        });
        renderAll();
        scrollToEnd(true);
      }
      return;
    }
    if (status === 429 || code.indexOf("quota") >= 0 || code.indexOf("limit") >= 0) {
      msg = "انتهى حدك اليوم. يعود غدًا 🤍";
    } else if (T.hasBackend() && T.getSession()) {
      /* ١٢٥: السيرفر بقى idempotent، فبنحفظ الرسالة ونبعتها لوحدها بعدين
         بدل ما نقول للمستخدم إنها فشلت. مفيش خطر تكرار. */
      var last = null;
      for (var i = state.messages.length - 1; i >= 0; i--) {
        var m = state.messages[i];
        if (m.role === "user" && (m.text || "") === originalText) { last = m; break; }
      }
      queueForLater(last || { text: originalText, ts: Date.now(), clientId: newClientId() }, {});
      showTyping(false);
      return;
    } else if (!status) {
      msg = "تعذّر الوصول إلى الخادم. تحقق من الاتصال ثم حاول مرة أخرى 🙏";
    } else {
      msg = "حدثت مشكلة في الاتصال. حاول مرة أخرى بعد قليل 🙏";
    }
    msg += "\n\nإذا استمرت المشكلة، أخبرنا من الإعدادات.";
    var botMsg = { role: "bot", text: msg, ts: Date.now(), chips: [] };
    pushMessage(botMsg);
    renderAll();
    scrollToEnd(true);
  }

  function maybeLearnName(text) {
    var m = /نادي(?:ني|نى|نيلى)\s+(?:يا\s+)?([^\n،.!؟]{2,20})/.exec(text || "");
    if (m) {
      var name = m[1].trim();
      if (name && name !== state.settings.name) {
        saveUserName(name);
        toast("حسنًا، سأسألك " + name);
      }
    }
  }

  /* ==========================================================
     الكلام بصوت
     ========================================================== */

  var voiceWarnAt = 0;

  function voiceFallbackNote(err) {
    var now = Date.now();
    if (now - voiceWarnAt < 5 * 60 * 1000) return;
    voiceWarnAt = now;
    var st = err && err.status;
    var code = String((err && (err.code || err.message)) || "");
    if (st === 429 || code.indexOf("cap") >= 0 || code.indexOf("limit") >= 0) {
      toast("حد الصوت النهاردة خلص، هكلمك بصوت الجهاز لحد غدًا.");
    } else {
      toast("الصوت غير متاح الآن، سأحدثك بصوت الجهاز.");
    }
  }

  /* صوت السيرفر وقع؟ بنكمّل بصوت الجهاز بهدوء، من غير أي تحذير ولا شيب
     في الفقاعة. لو صوت الجهاز نفسه مش متاح، ساعتها بس بنقول مرة واحدة. */
  function offerDeviceVoice(msg, text) {
    if (msg) msg._voiceText = text;
    try {
      var p = T.speakDevice(text, { gender: state.settings.voiceGender === "m" ? "m" : "f", rate: 0.95, dialect: effectiveDialect() });
      if (p && p.catch) p.catch(function () { voiceFallbackNote({}); });
    } catch (e) {
      voiceFallbackNote({});
    }
  }

  /* ===== ١٧٨: مقاطعة الكلام — أي مايك بيبدأ يوقف الصوت ويمسح الطابور ===== */
  var speechGen = 0;
  var speechAbort = null;
  var speechHooks = [];

  function speechHook(fn) { speechHooks.push(fn); }
  function speechHookDrop(fn) {
    var i = speechHooks.indexOf(fn);
    if (i >= 0) speechHooks.splice(i, 1);
  }

  function speechSignal() {
    if (!speechAbort) {
      try { speechAbort = new AbortController(); } catch (e) { speechAbort = null; }
    }
    return speechAbort ? speechAbort.signal : undefined;
  }

  function interruptSpeech() {
    speechGen++;
    try { if (speechAbort) speechAbort.abort(); } catch (e) {}
    speechAbort = null;
    try { if (T && T.stopSpeaking) T.stopSpeaking(); } catch (e2) {}
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e3) {}
    for (var i = 0; i < speechHooks.length; i++) { try { speechHooks[i](); } catch (e4) {} }
    speechHooks.length = 0;
    try { showTyping(false); } catch (e5) {}
    try { if (state.abort) state.abort.abort(); } catch (e6) {}
    try {
      if (typeof call !== "undefined" && call && call.active && !call.muted && typeof callState === "function") {
        callState("يستمع إليك... تحدّث عاديًا", "listening");
      }
    } catch (e7) {}
  }

  /* ===== ١٨٣: صوت الموبايل (Web Speech) هو الافتراضي ===== */
  var arVoiceCache = [];

  /* ١٨٥: الصوت الطبيعي هو الأساسي — وأي «device» متخزّن قديم بيتعامل كـ«natural» */
  function voiceMode() {
    var m = String((state.settings && state.settings.voiceMode) || "natural");
    return m === "device" ? "natural" : "natural";
  }

  /* ١٨٤: توحيد شكل اللغة — كروم ساعات بيبعت ar_EG أو ar أو ar-EG */
  function normLang(v) {
    return String((v && v.lang) || "").toLowerCase().replace(/_/g, "-");
  }

  function allVoices() {
    try {
      return (window.speechSynthesis && window.speechSynthesis.getVoices) ? (window.speechSynthesis.getVoices() || []) : [];
    } catch (e) { return []; }
  }

  function refreshArVoices() {
    var vs = allVoices();
    arVoiceCache = vs.filter(function (v) { return normLang(v).indexOf("ar") === 0; });
    return arVoiceCache;
  }

  /* ١٨٤: مفيش «مفيش» متخزّن للأبد — بنعيد الفحص كل مرة */
  function arVoiceList() {
    var fresh = refreshArVoices();
    if (fresh && fresh.length) return fresh;
    return (arVoiceCache && arVoiceCache.length) ? arVoiceCache : [];
  }

  /* ١٨٤: بنستنى تحميل الأصوات (voiceschanged + مهلة) قبل ما نحكم */
  function waitArabicVoices(ms) {
    var list = arVoiceList();
    if (list.length) return Promise.resolve(true);
    return new Promise(function (resolve) {
      var done = false;
      var timer = null;
      var poll = null;
      function finish(ok) {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        if (poll) clearInterval(poll);
        try { window.speechSynthesis.removeEventListener("voiceschanged", onCh); } catch (e) {}
        resolve(ok);
      }
      function check() {
        if (arVoiceList().length) { finish(true); return true; }
        return false;
      }
      function onCh() { check(); }
      try { window.speechSynthesis.addEventListener("voiceschanged", onCh); } catch (e) {}
      poll = setInterval(check, 120);
      timer = setTimeout(function () { finish(arVoiceList().length > 0); }, ms || 900);
      setTimeout(check, 0);
    });
  }

  /* تشخيص: الأصوات اللي الجهاز شايفها فعلًا */
  window.__waneesVoices = function () {
    return allVoices().map(function (v) { return String(v.name || "") + " · " + String(v.lang || ""); });
  };

  /* يختار صوت عربي: ar-EG الأول، بعدها ar-SA، بعدها أي ar — ويراعي الجنس لو الأسماء بتقول */
  function pickArabicVoice(gender) {
    var ar = arVoiceList();
    if (!ar.length) return null;
    var wantF = gender === "f";
    function score(v) {
      var lang = String(v.lang || "").toLowerCase();
      var sc = 0;
      if (lang === "ar-eg" || lang.indexOf("ar-eg") === 0) sc += 40;
      else if (lang === "ar-sa" || lang.indexOf("ar-sa") === 0) sc += 25;
      else if (lang.indexOf("ar") === 0) sc += 10;
      var nm = (String(v.name || "") + " " + String(v.voiceURI || "")).toLowerCase();
      var fem = /(female|woman|sara|hoda|salma|laila|zariyah|hala|amina|amany|maryam|noura|nour)/.test(nm);
      var mal = /(male|man|ahmed|ali|hazem|omar|naayf|maged|tarik|bassel|shakir)/.test(nm);
      if (wantF && fem) sc += 20;
      if (wantF && mal) sc -= 12;
      if (!wantF && mal) sc += 20;
      if (!wantF && fem) sc -= 12;
      if (v.localService) sc += 3;
      return sc;
    }
    var best = ar[0], bestSc = -1e9;
    for (var i = 0; i < ar.length; i++) {
      var sc2 = score(ar[i]);
      if (sc2 > bestSc) { bestSc = sc2; best = ar[i]; }
    }
    return best;
  }

  function speakDeviceArabic(text, gender) {
    return new Promise(function (resolve) {
      try {
        if (!("speechSynthesis" in window)) return resolve(false);
        var v = pickArabicVoice(gender);
        if (!v) return resolve(false);
        var u = new SpeechSynthesisUtterance(String(text || "").slice(0, 600));
        u.voice = v;
        u.lang = v.lang || "ar-EG";
        u.rate = 1.0;
        u.pitch = 1.0;
        u.volume = 1.0;
        var settled = false;
        u.onend = function () { if (!settled) { settled = true; resolve(true); } };
        u.onerror = function () { if (!settled) { settled = true; resolve(false); } };
        window.speechSynthesis.speak(u);
      } catch (e) { resolve(false); }
    });
  }

  /* الصوت السحابي (طبيعي) — بيتستخدم للـVIP أو لو مفيش صوت عربي على الجهاز */
  function serverSpeak(clean, msg, gender) {
    return T.speak(clean, {
      voiceURI: state.settings.voiceURI,
      rate: 0.95,
      dialect: effectiveDialect(),
      gender: gender,
      signal: speechSignal(),
      onFallback: function () { /* بنكمّل بصوت الجهاز في صمت */ }
    }).then(function (ok) {
      if (ok === false) offerDeviceVoice(msg, clean);
      return ok !== false;
    }).catch(function () {
      offerDeviceVoice(msg, clean);
      return false;
    });
  }

  function speak(text, msg) {
    var clean = P.cleanForSpeech(text);
    if (!clean) return Promise.resolve(false);
    var gender = state.settings.voiceGender === "m" ? "m" : "f";
    /* ١٨٥: الصوت الطبيعي بقى الأساسي لكل المستخدمين (مش مربوط بـVIP) */
    if (voiceMode() === "natural") return serverSpeak(clean, msg, gender);
    return waitArabicVoices(900).then(function (has) {
      if (!has) return serverSpeak(clean, msg, gender);
      return speakDeviceArabic(clean, gender).then(function (ok) {
        if (ok) return true;
        return serverSpeak(clean, msg, gender);
      });
    });
  }

  /* الأصوات بتحمّل بعد ما الصفحة تقوم في بعض المتصفحات */
  try {
    if (window.speechSynthesis) {
      window.speechSynthesis.addEventListener("voiceschanged", function () { refreshArVoices(); });
      refreshArVoices();
    }
  } catch (eVoices) {}

  /* ==========================================================
     الرسالة الصوتية
     ========================================================== */

  var rec = {
    active: false,
    stream: null,
    recorder: null,
    chunks: [],
    startedAt: 0,
    timerId: null,
    rafId: null,
    audioCtx: null,
    analyser: null,
    recognition: null,
    transcript: "",
    bars: []
  };

  function buildWave() {
    var box = $("wave");
    box.innerHTML = "";
    rec.bars = [];
    for (var i = 0; i < 30; i++) {
      var b = document.createElement("i");
      box.appendChild(b);
      rec.bars.push(b);
    }
  }

  function tickWave() {
    if (!rec.analyser) return;
    var data = new Uint8Array(rec.analyser.frequencyBinCount);
    rec.analyser.getByteFrequencyData(data);
    var step = Math.floor(data.length / rec.bars.length) || 1;
    for (var i = 0; i < rec.bars.length; i++) {
      var v = data[i * step] / 255;
      var h = 6 + Math.round(v * 44);
      rec.bars[i].style.height = h + "px";
      rec.bars[i].style.opacity = 0.45 + v * 0.55;
    }
    rec.rafId = requestAnimationFrame(tickWave);
  }

  function fmtLen(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    return Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60);
  }

  function startRecording() {
    try { interruptSpeech(); } catch (e0) {}
    if (rec.active) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      toast("هذا المتصفح لا يدعم التسجيل");
      return;
    }
    if (location.protocol !== "https:" && location.hostname !== "localhost" &&
        location.hostname !== "127.0.0.1") {
      toast("يجب فتح التطبيق من رابط https ليعمل الميكروفون");
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      rec.active = true;
      rec.stream = stream;
      rec.chunks = [];
      rec.transcript = "";
      rec.startedAt = Date.now();

      var mime = "";
      ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].forEach(function (m) {
        if (!mime && window.MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) mime = m;
      });
      try {
        rec.recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      } catch (e) {
        rec.recorder = new MediaRecorder(stream);
      }
      rec.recorder.ondataavailable = function (e) {
        if (e.data && e.data.size) rec.chunks.push(e.data);
      };
      rec.recorder.onerror = function () {
        toast("حصلت مشكلة في التسجيل. حاول مرة أخرى.");
      };
      /* timeslice: بعض الأندرويد بيرجّع ملف فاضي لو سجلنا من غير تقطيع.
         وبنستنى شوية قبل ما نبدأ: أول ٢٠٠ مللي من المايك بتبقى ساكتة على الأندرويد. */
      setTimeout(function () {
        try { rec.recorder.start(1000); } catch (e) {}
      }, 250);

      try {
        rec.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        var src = rec.audioCtx.createMediaStreamSource(stream);
        rec.analyser = rec.audioCtx.createAnalyser();
        rec.analyser.fftSize = 128;
        src.connect(rec.analyser);
        tickWave();
      } catch (e) {}

      // لو المتصفح بيعرف يسمع، بنمسك النص كخطة بديلة لو مفيش مفتاح تحويل
      var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SR) {
        try {
          rec.recognition = new SR();
          rec.recognition.lang = "ar-EG";
          rec.recognition.continuous = true;
          rec.recognition.interimResults = true;
          rec.recognition.onresult = function (ev) {
            var txt = "";
            for (var i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript + " ";
            rec.transcript = txt.trim();
          };
          rec.recognition.start();
        } catch (e) { rec.recognition = null; }
      }

      $("voiceSheet").classList.remove("hidden");
      $("voiceSheet").setAttribute("aria-hidden", "false");
      buildWave();
      $("recHint").textContent = "بتسجل... هحوّلها لكلام أول ما تخلص";
      rec.timerId = setInterval(function () {
        $("recTimer").textContent = fmtLen(Date.now() - rec.startedAt);
      }, 200);
    }).catch(function (err) {
      var n = (err && err.name) || "";
      if (n === "NotAllowedError" || n === "SecurityError") {
        toast("الميكروفون مغلق. اسمح للموقع بالميكروفون من إعدادات المتصفح، ثم حاول مرة أخرى.");
      } else if (n === "NotFoundError" || n === "OverconstrainedError") {
        toast("لا أجد ميكروفونًا في الجهاز.");
      } else if (n === "NotReadableError") {
        toast("الميكروفون مشغول بتطبيق آخر. أغلقه وحاول مرة أخرى.");
      } else {
        toast("يحتاج إذن الميكروفون من المتصفح");
      }
    });
  }

  function stopRecording(sendIt) {
    if (!rec.active) return;
    rec.active = false;
    clearInterval(rec.timerId);
    cancelAnimationFrame(rec.rafId);
    rec.rafId = null;
    var len = Date.now() - rec.startedAt;

    if (rec.recognition) {
      try { rec.recognition.stop(); } catch (e) {}
    }
    var finish = function () {
      if (rec.stream) rec.stream.getTracks().forEach(function (t) { t.stop(); });
      if (rec.audioCtx) { try { rec.audioCtx.close(); } catch (e) {} }
      rec.audioCtx = null;
      rec.analyser = null;
      $("voiceSheet").classList.add("hidden");
      $("voiceSheet").setAttribute("aria-hidden", "true");
    };

    var blob = null;

    if (sendIt && len < 500) {
      finish();
      toast("اضغط على الميكروفون وتحدّث مدة أطول، ثم أرسل.");
      return Promise.resolve();
    }

    /* لو المسجّل قفل لوحده (بيحصل على أندرويد) بنبعت اللي اتسجل بدل ما نعمل ولا حاجة */
    if (sendIt && rec.recorder && rec.recorder.state === "inactive" && rec.chunks.length) {
      var already = new Blob(rec.chunks, { type: rec.chunks[0].type || "audio/webm" });
      finish();
      return handleVoiceBlob(already, len);
    }

    if (sendIt && rec.recorder && rec.recorder.state !== "inactive") {
      var done = new Promise(function (resolve) {
        rec.recorder.onstop = function () {
          resolve(rec.chunks.length
            ? new Blob(rec.chunks, { type: rec.chunks[0].type || "audio/webm" })
            : null);
        };
      });
      rec.recorder.stop();
      return done.then(function (b) {
        blob = b;
        finish();
        return handleVoiceBlob(blob, len);
      });
    }
    if (rec.recorder && rec.recorder.state !== "inactive") rec.recorder.stop();
    finish();
    return Promise.resolve();
  }

  function voiceErrorMessage(err) {
    var st = err && err.status;
    var code = String((err && (err.code || err.message)) || "");
    if (st === 429 || code.indexOf("cap") >= 0 || code.indexOf("limit") >= 0) {
      return "انتهى حد الرسائل الصوتية اليوم. حاول غدًا أو اكتب ما تريد.";
    }
    if (st === 413) return "التسجيل طويل جدًا. حاول التسجيل لمدة أقصر.";
    if (st === 400 || code.indexOf("no_audio") >= 0) return "لا أستطيع قراءة هذا التسجيل. حاول مرة أخرى.";
    if (st === 502 || st === 503 || st === 500) return "الخادم لا يستطيع الاستماع الآن. حاول بعد قليل.";
    if (st === 401) return "انتهى وقت الجلسة. سجّل الدخول مرة أخرى.";
    if (!st) return "تعذّر الوصول إلى الخادم. تحقق من الاتصال ثم حاول مرة أخرى.";
    return "هناك مشكلة في تحويل الصوت. حاول مرة أخرى أو اكتب ما تريد.";
  }

  var MIN_VOICE_BYTES = 4000;

  function handleVoiceBlob(blob, len) {
    var fallback = (rec.transcript || "").trim();

    if (!blob || blob.size < MIN_VOICE_BYTES) {
      toast("التسجيل قصير جدًا. اضغط على الميكروفون وتحدّث مدة أطول.");
      return Promise.resolve();
    }

    toast("بحوّل الصوت لكلام...");
    return T.transcribe(blob).then(function (res) {
      var t = String((res && res.text) || "").trim() || fallback;
      if (!t) {
        toast("لم أسمع شيئًا. اقترب من الميكروفون وتحدّث مرة أخرى.");
        return;
      }
      return send(t, { kind: "voice", audioLen: fmtLen(len) });
    }).catch(function (err) {
      if (err && err.status === 401 && T.hasBackend()) {
        sessionLost("انتهى وقت الجلسة، فلم يُحوَّل التسجيل. سجّل الدخول مرة أخرى وأنا أنتظرك.");
        return;
      }
      if (fallback) return send(fallback, { kind: "voice", audioLen: fmtLen(len) });
      toast(voiceErrorMessage(err));
    });
  }

  /* ==========================================================
     المكالمة
     ========================================================== */

  var call = {
    active: false,
    muted: false,
    speaking: false,
    recognition: null,
    startedAt: 0,
    timerId: null,
    history: [],
    restartTimer: null,
    turns: 0
  };

  function callState(text, mode) {
    $("callState").textContent = text;
    $("callScreen").setAttribute("data-state", mode || "idle");
  }

  function callLine(text, who) {
    var box = $("callTranscript");
    var el = document.createElement("div");
    el.className = "call-line " + (who === "me" ? "me" : "them");
    el.textContent = text;
    box.appendChild(el);
    box.scrollTop = box.scrollHeight;
  }

  function callCanRecord() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  }

  function pickMime() {
    var list = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
    for (var i = 0; i < list.length; i++) {
      try {
        if (window.MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(list[i])) return list[i];
      } catch (e) {}
    }
    return "";
  }

  /* مقطع صوت في المكالمة: بيسجل، ولما يسكت بيتوقف لوحده ويترفع للسيرفر */
  var seg = { active: false, stream: null, recorder: null, chunks: [], ctx: null, timer: null, startedAt: 0, spoke: false, quietSince: 0 };

  function segStopTracks() {
    if (seg.timer) { clearInterval(seg.timer); seg.timer = null; }
    if (seg.stream) {
      try { seg.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      seg.stream = null;
    }
    if (seg.ctx) {
      try { seg.ctx.close(); } catch (e) {}
      seg.ctx = null;
    }
  }

  function callStartSegment() {
    if (!call.active || call.muted || seg.active) return;
    if (!callCanRecord()) {
      callState("هذا المتصفح لا يدعم الميكروفون. اكتب بدلًا من الكلام.", "idle");
      $("callNote").textContent = "المتصفح لا يدعم التسجيل. اكتب في الخانة أدناه وسأجيبك.";
      $("callTypeForm").classList.remove("hidden");
      try { $("callTypeInput").focus(); } catch (e) {}
      return;
    }

    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      if (!call.active) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      seg.stream = stream;
      seg.chunks = [];
      seg.spoke = false;
      seg.quietSince = 0;
      seg.startedAt = Date.now();
      seg.active = true;

      var mime = pickMime();
      try {
        seg.recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      } catch (e) {
        seg.recorder = new MediaRecorder(stream);
      }
      seg.recorder.ondataavailable = function (e) {
        if (e.data && e.data.size) seg.chunks.push(e.data);
      };
      seg.recorder.onstop = function () {
        var blob = seg.chunks.length
          ? new Blob(seg.chunks, { type: seg.chunks[0].type || "audio/webm" })
          : null;
        var spoke = seg.spoke;
        var len = Date.now() - seg.startedAt;
        segStopTracks();
        if (!blob || !spoke) {
          /* مفيش كلام: نفضل سامعين */
          if (call.active && !call.muted && !call.speaking) setTimeout(callStartSegment, 250);
          return;
        }
        callHandleSegment(blob, len);
      };
      setTimeout(function () {
        try { seg.recorder.start(500); } catch (e) {}
      }, 250);

      callState("يستمع إليك... تحدّث عاديًا", "listening");

      try {
        seg.ctx = new (window.AudioContext || window.webkitAudioContext)();
        var src = seg.ctx.createMediaStreamSource(stream);
        var an = seg.ctx.createAnalyser();
        an.fftSize = 512;
        src.connect(an);
        var buf = new Uint8Array(an.frequencyBinCount);
        seg.timer = setInterval(function () {
          if (!seg.active) return;
          an.getByteTimeDomainData(buf);
          var sum = 0;
          for (var i = 0; i < buf.length; i++) {
            var v = (buf[i] - 128) / 128;
            sum += v * v;
          }
          var rms = Math.sqrt(sum / buf.length);
          var now = Date.now();
          /* ١٧٨: بيقاطع ونيس لو صوته عالي بما يكفي (مش أي همس أو صدى) */
          if (call.speaking && rms > 0.12 && now - seg.startedAt > 300) {
            try { interruptSpeech(); } catch (eB) {}
          }
          if (rms > 0.03) {
            seg.spoke = true;
            seg.quietSince = 0;
          } else if (seg.spoke && !seg.quietSince) {
            seg.quietSince = now;
          }
          if (seg.spoke && seg.quietSince && now - seg.quietSince > 1100) { callStopSegment(); return; }
          if (now - seg.startedAt > 12000) { callStopSegment(); }
        }, 120);
      } catch (e) {}
    }).catch(function (err) {
      var n = (err && err.name) || "";
      if (n === "NotAllowedError" || n === "SecurityError") {
        callState("الميكروفون مغلق", "idle");
        $("callNote").textContent = "الميكروفون مغلق. من إعدادات المتصفح اسمح للموقع بالمايك، أو اكتب في الخانة تحت.";
      } else {
        callState("لا أستطيع فتح الميكروفون", "idle");
        $("callNote").textContent = "لا أستطيع فتح الميكروفون. اكتب في الخانة أدناه وسأجيبك.";
      }
      $("callTypeForm").classList.remove("hidden");
    });
  }

  function callStopSegment() {
    if (!seg.active) return;
    seg.active = false;
    if (seg.timer) { clearInterval(seg.timer); seg.timer = null; }
    if (seg.recorder && seg.recorder.state !== "inactive") {
      try { seg.recorder.stop(); } catch (e) {}
    } else {
      segStopTracks();
    }
  }

  function respondInCall(text) {
    try {
      return respondInCallInner(text);
    } catch (e) {
      window.__callErr = (e && e.message) || String(e);
      call.speaking = false;
      callLine("حدثت مشكلة. حاول مرة أخرى.", "them");
      if (call.active && !call.muted) setTimeout(callStartSegment, 600);
      return Promise.resolve();
    }
  }

  function respondInCallInner(text) {
    call.speaking = true;
    callState("بيفكر...", "thinking");
    var t0 = Date.now();
    /* ١٩٢: وضع المكالمة زي الشات — آخر ٨ رسائل بس */
    var history = historyForModel(8).concat(call.history);
    var messages = P.buildMessages({
      text: text,
      settings: Object.assign({}, state.settings, { length: "short", dialect: promptLang() }),
      facts: memRowsForPrompt(),
      reminders: state.reminders.filter(function (r) { return !r.fired; }).slice(-5),
      history: history
    });
    messages[0].content += "\n\nده كلام في مكالمة صوتية: رد قصير جدًا، سطر أو اتنين، " +
      "بكلام يتقال بالصوت من غير رموز ولا ماركداون ولا قوايم. " +
      "الصوت اللي بيقرا كلامك راجل مصري في أواخر العشرينات، بيرد بهدوء ودفء " +
      "وبيتكلم ببطء كافي إن كل كلمة تتسمع.";

    var acc = "";
    var spokenAt = 0;
    var chain = Promise.resolve();
    var firstAudioAt = 0;

    /* بنقطّع الرد جمل، وكل جملة تتقال أول ما تخلص — مش بنستنى الرد كله */
    function pump(final) {
      var pending = acc.slice(spokenAt);
      if (!pending.trim()) return;
      var cut = -1;
      for (var i = pending.length - 1; i >= 0; i--) {
        if (/[.!?؟\n]/.test(pending.charAt(i))) { cut = i; break; }
      }
      var take = "";
      if (final) take = pending;
      else if (cut >= 0 && pending.slice(0, cut + 1).trim().length >= 12) take = pending.slice(0, cut + 1);
      if (!take.trim()) return;
      spokenAt += take.length;
      var chunk = take.trim();
      if (!chunk) return;

      callLine(chunk, "them");

      chain = chain.then(function () {
        var started = Date.now();
        return speak(chunk).then(function (ok) {
          if (!firstAudioAt && window.__playStart) firstAudioAt = window.__playStart;
          else if (!firstAudioAt && ok) firstAudioAt = Date.now();
        });
      }).catch(function () {});
    }

    return T.chat({
      messages: messages,
      maxTokens: 220,
      mode: "call",
      call: true,
      onDelta: function (d, full) {
        acc = full || (acc + d);
        pump(false);
      }
    })
      .then(function (raw) {
        if (!acc) acc = raw || "";
        pump(true);
        return chain;
      })
      .then(function () {
        var fullText = P.cleanForSpeech(acc) || "أنا معك.";
        call.history.push({ role: "user", text: text }, { role: "assistant", text: fullText });
        call.speaking = false;
        window.__callFirstAudio = firstAudioAt ? (firstAudioAt - t0) : -1;
        if (call.active && !call.muted) {
          callState("يستمع إليك... تحدّث عاديًا", "listening");
          callStartSegment();
        }
      })
      .catch(function () {
        call.speaking = false;
        var line = state.settings.mock ? "أنا معك." : "عذرًا، انقطع الإنترنت. حاول مرة أخرى.";
        callLine(line, "them");
        return speak(line).then(function () {
          if (call.active && !call.muted) callStartSegment();
        });
      });
  }

  function callHandleSegment(blob, len) {
    if (!blob || blob.size < MIN_VOICE_BYTES || len < 700) {
      callState("يستمع إليك... تحدّث عاديًا", "listening");
      if (call.active && !call.muted) setTimeout(callStartSegment, 300);
      return;
    }
    callState("بيفهمك...", "thinking");
    T.transcribe(blob).then(function (res) {
      var t = String((res && res.text) || "").trim();
      if (!t) {
        callLine("لم أسمعك، اقترب من الميكروفون وتحدّث مرة أخرى.", "them");
        callState("يستمع إليك... تحدّث عاديًا", "listening");
        if (call.active && !call.muted) setTimeout(callStartSegment, 600);
        return;
      }
      callLine(t, "me");
      call.turns++;
      return respondInCall(t);
    }).catch(function (err) {
      window.__callErr = (err && err.message) || String(err);
      if (err && err.status === 401 && T.hasBackend()) {
        endCall();
        sessionLost("انتهى وقت الجلسة، فتوقفت المكالمة. سجّل الدخول مرة أخرى وأنا أنتظرك.");
        return;
      }
      callLine(voiceErrorMessage(err), "them");
      callState("يستمع إليك... تحدّث عاديًا", "listening");
      if (call.active && !call.muted) setTimeout(callStartSegment, 600);
    });
  }

  /* ================= تجديد صامت للجلسة =================
     مكان جاهز: دالة واحدة بتنادي endpoint التجديد وبتحدّث التوكن في
     التخزين وفي الذاكرة، من غير ما المستخدم يشوف حاجة.
     المسار بيتغير من assets/config.js لو السيرفر قال غير كده. */
  var RENEW_PATH = "/api/auth/refresh";
  var renewPromise = null;

  function renewSession() {
    if (!T.hasBackend()) return Promise.resolve(null);
    if (renewPromise) return renewPromise;
    var sess = T.getSession();
    if (!sess || !sess.token) return Promise.resolve(null);
    var path = (window.WANEES_CONFIG && window.WANEES_CONFIG.renewPath) || RENEW_PATH;
    renewPromise = fetch(T.backend() + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + sess.token
      },
      body: "{}"
    }).then(function (res) {
      if (!res.ok) return null;              /* 401 أو 404: مفيش تجديد، بنسيب الجلسة زي ما هي */
      return res.json().catch(function () { return null; });
    }).then(function (j) {
      if (!j || !j.token) return null;
      var merged = Object.assign({}, sess, j);
      if (!merged.expires_at && j.expires_at) merged.expires_at = j.expires_at;
      saveSession(merged);
      return merged;
    }).catch(function () { return null; }).then(function (r) {
      renewPromise = null;
      return r;
    });
    return renewPromise;
  }

  /* ================= المكالمة الحية (Live) ================= */
  var liveTimerId = null, liveStartedAt = 0, liveOpen = false, liveMuted = false;

  /* ===== إبقاء الشاشة صاحية طول المكالمة =====
     من غير كده، لو حط التليفون على جنب والنظام قفل الشاشة،
     المتصفح بيوقف المايك والمكالمة بتقع. بيتفك أول ما المكالمة تخلص،
     ولو المتصفح مش داعمه بنتجاهله بهدوء. */
  var liveWakeLock = null;
  function liveKeepAwake() {
    try {
      if (!navigator.wakeLock || liveWakeLock) return;
      navigator.wakeLock.request("screen").then(function (l) {
        liveWakeLock = l;
        try { l.addEventListener("release", function () { liveWakeLock = null; }); } catch (e) {}
      }).catch(function () {});
    } catch (e) {}
  }
  function liveLetSleep() {
    try { if (liveWakeLock) { liveWakeLock.release(); liveWakeLock = null; } } catch (e) {}
  }
  document.addEventListener("visibilitychange", function () {
    /* الـwake lock بيتفك لوحده لما الصفحة تختفي: بنطلبه تاني لما ترجع */
    if (document.visibilityState === "visible" && liveOpen) liveKeepAwake();
  });
  /* ١٢٢: قفل التطبيق = الشات بيرجع لمحادثة جديدة.
     مش بنستخدم visibilitychange عشان اختيار صورة بيفتح تطبيق تاني
     وبيرجّع الصفحة مخفية، وكان هيضيّع المحادثة اللي بيتكلم فيها. */
  window.addEventListener("pagehide", function () { detachChat(); });
  /* المكالمة بتقفل قبل ما تجهز؟ بنحاول تاني بعد شوية، مرتين بالكتير،
     عشان ما ناكلش حد المحاولات في الدقيقة على السيرفر */
  var liveAttempts = 0, liveRetryTimer = null;
  var LIVE_MAX_ATTEMPTS = 2;
  var LIVE_RETRY_DELAY = 4000;

  function liveLine(text, role) {
    var box = $("liveTranscript");
    if (!box) return;
    var d = document.createElement("div");
    d.className = "live-line " + (role === "me" ? "me" : role === "sys" ? "sys" : "them");
    d.textContent = text;
    box.appendChild(d);
    box.scrollTop = box.scrollHeight;
  }
  function liveSetState(t) {
    var el = $("liveState");
    if (el) el.textContent = t;
  }
  function liveLevel(v) {
    var bars = document.querySelectorAll("#liveLevel i");
    var n = Math.max(0, Math.min(1, (v || 0) * 6));
    for (var i = 0; i < bars.length; i++) {
      var h = 6 + Math.round(20 * n * (0.45 + 0.55 * ((i % 3) / 2)));
      bars[i].style.height = h + "px";
    }
  }
  function liveClock() {
    var s = Math.floor((Date.now() - liveStartedAt) / 1000);
    return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
  }
  function liveTick() {
    var t = liveClock();
    var el = $("liveTimer");
    if (el) el.textContent = t;
    var pt = $("livePillTimer");
    if (pt) pt.textContent = t;
  }
  /* كتم الميكروفون: بنقفل التراك ونمنع أي فريم إنه يطلع للسيرفر */
  function paintMute() {
    var b = $("liveMute");
    if (b) b.classList.toggle("muted", liveMuted);
    var tag = $("liveMutedTag");
    if (tag) tag.classList.toggle("hidden", !liveMuted);
    var pm = $("livePillMute");
    if (pm) pm.classList.toggle("hidden", !liveMuted);
    var hint = $("liveHint");
    if (hint) hint.textContent = liveMuted ? "الميكروفون مكتوم — اضغط على أيقونة الميكروفون لفتحه" : "الميكروفون مفتوح دائمًا — تحدّث عاديًا";
    if (liveMuted) {
      Array.prototype.forEach.call(document.querySelectorAll("#liveLevel i"), function (b) { b.style.height = "6px"; });
    }
  }
  function liveToggleMute() {
    liveMuted = !liveMuted;
    try { window.WaneesLiveAudio.setMuted(liveMuted); } catch (e) {}
    paintMute();
    if (liveMuted) liveSetState("الميكروفون مكتوم");
    else liveSetState("بسمعك...");
  }

  /* تصغير المكالمة: الصوت بيفضل شغال والمكالمة مستمرة */
  function liveMinimize() {
    if (!liveOpen) return;
    $("liveScreen").classList.remove("open");
    $("liveScreen").setAttribute("aria-hidden", "true");
    var pill = $("livePill");
    if (pill) pill.classList.remove("hidden");
    document.body.classList.add("live-bar");
  }
  function liveRestore() {
    if (!liveOpen) return;
    var pill = $("livePill");
    if (pill) pill.classList.add("hidden");
    document.body.classList.remove("live-bar");
    $("liveScreen").classList.add("open");
    $("liveScreen").setAttribute("aria-hidden", "false");
  }
  /* ملاحظة صغيرة في الشات بعد ما المكالمة تقفل بسبب مش عادي */
  function chatNote(text) {
    pushMessage({ role: "bot", text: text, ts: Date.now(), chips: [] });
    renderAll();
    scrollToEnd(true);
  }

  function openLive() {
    try { paintLiveVip(); } catch (e) {}
    var sess = T.getSession && T.getSession();
    if (!sess || !sess.token) { showAuth(pendingAuthMsg || ""); return; }
    /* جلسة ميتة: منفتحش مكالمة أصلًا، نقول السبب ونرجّعه للدخول */
    if (!sessionAlive(sess)) { sessionLost(AUTH_EXPIRED_MSG); return; }
    liveAttempts = 0;
    if (liveRetryTimer) { clearTimeout(liveRetryTimer); liveRetryTimer = null; }
    liveOpen = true;
    liveKeepAwake();
    liveStartedAt = Date.now();
    $("liveScreen").classList.add("open");
    $("liveScreen").setAttribute("aria-hidden", "false");
    $("liveTranscript").innerHTML = "";
    $("liveTimer").textContent = "0:00";
    var pill0 = $("livePill");
    if (pill0) { pill0.classList.add("hidden"); $("livePillTimer").textContent = "0:00"; }
    $("liveName").textContent = appName();
    liveMuted = false;
    /* الميك مفتوح افتراضيًا مع كل مكالمة جديدة */
    try { window.WaneesLiveAudio.setMuted(false); } catch (e) {}
    paintMute();
    liveSetState("بيوصل...");
    liveTimerId = setInterval(liveTick, 1000);
    /* لو الجلسة قربت تخلص بنجددها في السكات قبل ما نفتح السوكيت.
       لو التجديد مش متاح (لسه مش متظبط) بنكمل بالتوكن اللي معانا. */
    var exp = sessionExpiry(sess);
    if (exp && exp - Date.now() < 10 * 60 * 1000) {
      renewSession().then(function () { beginLiveSocket(); });
    } else {
      beginLiveSocket();
    }
  }

  function beginLiveSocket() {
    if (!liveOpen) return;
    liveAttempts++;
    var sess = T.getSession && T.getSession();
    if (!sess || !sess.token) { closeLive("session-expired"); return; }
    window.WaneesLive.start({
      token: sess.token,
      voice: voiceName(),
      dialect: liveLang(),
      line: liveLine,
      state: liveSetState,
      level: liveLevel,
      hint: function (t) { var h = $("liveHint"); if (h) h.textContent = t; },
      done: function (reason) { closeLive(reason); },
      fail: function (reason) { liveFailed(reason); }
    });
  }

  /* المكالمة قفلت من غير ما المستخدم يقفلها: بنقول ليه */
  function liveFailed(reason) {
    if (reason === "session-expired") { closeLive("session-expired"); return; }
    if (reason === "unavailable") { closeLive("unavailable"); return; }
    if (reason === "refused") {
      var sess = T.getSession && T.getSession();
      if (!sess || !sessionAlive(sess)) { closeLive("session-expired"); return; }
    }
    if (reason === "refused" || reason === "early") { liveRetry(); return; }
    closeLive("dropped");
  }

  /* إعادة المحاولة بتباعد، وبحد أقصى محاولتين */
  function liveRetry() {
    if (!liveOpen) return;
    if (liveAttempts >= LIVE_MAX_ATTEMPTS) { closeLive("gave-up"); return; }
    liveSetState("أنتظر لحظة وأحاول مرة أخرى...");
    liveLine("لم يثبت الاتصال. سأحاول مرة أخرى بعد لحظة.", "sys");
    if (liveRetryTimer) clearTimeout(liveRetryTimer);
    liveRetryTimer = setTimeout(function () {
      liveRetryTimer = null;
      if (!liveOpen) return;
      liveSetState("بيوصل...");
      beginLiveSocket();
    }, LIVE_RETRY_DELAY);
  }
  function closeLive(reason) {
    var wasMin = $("livePill") && !$("livePill").classList.contains("hidden");
    var wasOpen = liveOpen;
    if (liveRetryTimer) { clearTimeout(liveRetryTimer); liveRetryTimer = null; }
    liveOpen = false;
    liveLetSleep();
    if (liveTimerId) { clearInterval(liveTimerId); liveTimerId = null; }
    $("liveScreen").classList.remove("open");
    $("liveScreen").setAttribute("aria-hidden", "true");
    var pill = $("livePill");
    if (pill) pill.classList.add("hidden");
    document.body.classList.remove("live-bar");
    try { window.WaneesLiveAudio.stop(); } catch (e) {}

    /* السبب بيتكتب في الترانسكريبت وفي الشات — مش بنقفل في نص الكلام من غير كلمة */
    if (reason === "session-expired") {
      liveLine("المكالمة وقفت لأن وقت الدخول خلص.", "sys");
      chatNote("توقفت المكالمة لأن وقت الجلسة انتهى. سجّل الدخول مرة أخرى وأنا عائد معك.");
      sessionLost("انتهى وقت الجلسة، ولذلك توقفت المكالمة. سجّل الدخول مرة أخرى لنكمل.");
      return;
    }
    if (reason === "unavailable" || reason === "gave-up") {
      liveLine("المكالمة غير متاحة الآن.", "sys");
      chatNote("المكالمة غير متاحة الآن. سيبها شوية وحاول مرة أخرى بعد كام دقيقة.");
      return;
    }
    if (reason === "no-open") {
      liveLine("المكالمة ما فتحتش.", "sys");
      chatNote("لم تُفتح المكالمة. حاول فتحها مرة أخرى بعد لحظة.");
      return;
    }
    if (reason === "dropped") {
      liveLine("المكالمة قفلت.", "sys");
      chatNote("أُغلقت المكالمة فجأة. حاول فتحها مرة أخرى بعد بضع دقائق.");
      return;
    }
    /* السيرفر قفلها بنفسه (المستخدم قال «اقفل»): قفلة عادية مش خطأ */
    if (reason === "server_end" || reason === "client_end" || reason === "closed") {
      liveLine("المكالمة خلصت.", "sys");
      if (wasMin && wasOpen) toast("المكالمة خلصت.");
      return;
    }
    if (wasMin && wasOpen) toast("المكالمة خلصت.");
  }
  function endLive() {
    try { window.WaneesLive.end(); } catch (e) { closeLive(); }
    setTimeout(closeLive, 400);
  }

  function startCall() {
    call.active = true;
    call.muted = false;
    call.speaking = false;
    call.turns = 0;
    call.history = [];
    call.startedAt = Date.now();
    $("callTranscript").innerHTML = "";
    $("callScreen").classList.remove("hidden");
    $("callScreen").setAttribute("aria-hidden", "false");
    try { paintCallVip(); } catch (e) {}
    $("muteBtn").classList.remove("on");
    $("callTimer").textContent = "0:00";
    $("callNote").textContent = "مكالمة صوتية بالتناوب: يتحدّث، ثم يترك الميكروفون لك، وينتهي عندما تصمت.";
    clearInterval(call.timerId);
    call.timerId = setInterval(function () {
      $("callTimer").textContent = fmtLen(Date.now() - call.startedAt);
    }, 500);

    callState("يستمع إليك...", "listening");
    callLine("ألو، " + appName() + " معك. تحدّث براحتك 🤍", "them");
    speak("ألو، " + appName() + " معك. تحدّث براحتك.").then(function () {
      if (call.active && !call.muted) callStartSegment();
    });
  }

  function endCall() {
    call.active = false;
    call.speaking = false;
    clearInterval(call.timerId);
    clearTimeout(call.restartTimer);
    callStopSegment();
    segStopTracks();
    try { call.recognition && call.recognition.abort(); } catch (e) {}
    T.stopSpeaking();
    $("callScreen").classList.add("hidden");
    $("callScreen").setAttribute("aria-hidden", "true");
    $("callTypeForm").classList.add("hidden");
    if (call.turns > 0) toast("المكالمة خلصت · " + fmtLen(Date.now() - call.startedAt));
  }

  /* ==========================================================
     المحادثات: الدرج اللي بيفتح من اليمين
     ========================================================== */

  var drawer = { open: false, menuFor: "", renameFor: "", deleteFor: "" };

  /* المحادثات على السيرفر لو في حساب، وإلا على الجهاز */
  function applyConvoAdapter() {
    if (T.hasBackend()) {
      C.setAdapter(C.serverAdapter({
        base: function () { return T.backend(); },
        token: function () {
          var s = T.getSession();
          return s && s.token ? s.token : "";
        },
        cache: C.local
      }));
    } else {
      C.setAdapter(C.local);
    }
  }

  /* بعد الدخول: بنجيب قايمة محادثاته، والشات بيبدأ محادثة جديدة فاضية */
  /* ==========================================================
     ٢٠٧: نقل محادثة الضيف إلى الحساب عند أول ربط.
     القواعد: المحادثة الحالية بس، آخر ٤٠ رسالة، ولو رسالة فشلت
     بنكمّل الباقي. مفيش أي رسالة نجاح غير لما رسالة تتكتب فعلًا.
     ========================================================== */
  var guestCarryBusy = false;
  function carryGuestChat() {
    if (guestCarryBusy) return Promise.resolve(false);
    /* ٢٠٩: kvGet بيرجّع Promise — لازم نستناه قبل المقارنة، وإلا العلم ما بيتقراش أبدًا */
    return kvGet("guest_carry_done").then(function (done) {
      if (String(done) === "1") return false;
      return carryGuestChatNow();
    }).catch(function () { return false; });
  }

  function carryGuestChatNow() {
    var oldId = state.convId || (state.settings && state.settings.lastConv) || "";
    if (!oldId) { kvSet("guest_carry_done", "1"); return Promise.resolve(false); }
    guestCarryBusy = true;
    return C.cached(oldId).then(function (rows) {
      var list = (rows || []).filter(function (r) { return r && String(r.text || "").trim(); });
      if (!list.length) { kvSet("guest_carry_done", "1"); return false; }
      list = list.slice(-40);
      return C.create("").then(function (conv) {
        if (!conv || !conv.id) return false;
        var newId = conv.id, ok = 0, chain = Promise.resolve();
        list.forEach(function (r) {
          chain = chain.then(function () {
            return C.append(newId, { role: r.role, text: r.text, ts: r.ts, kind: r.kind || "text" })
              .then(function () { ok++; })
              .catch(function () {});
          });
        });
        return chain.then(function () {
          if (!ok) return false;
          kvSet("guest_carry_done", "1");
          state.convId = newId;
          state.settings.lastConv = newId;
          saveSettings();
          return C.messages(newId).then(function (res) {
            state.messages = (res && res.rows) || [];
            renderAll();
            scrollToEnd(true);
          }).catch(function () {}).then(function () {
            refreshConversations(true);
            try { chatNotice("تم نقل محادثتك إلى حسابك."); } catch (e) {}
            return true;
          });
        });
      }).catch(function () { return false; });
    }).catch(function () { return false; }).then(function (moved) {
      guestCarryBusy = false;
      return moved;
    });
  }

  /* ٢٢٩: سطر «أكمل من حيث توقفت» — بيظهر بس لو فيه محادثة حقيقية فيها رسايل */
  function homeContinuePick() {
    var rows = (state.conversations || []).filter(function (c) { return c && c.id && (c.count || 0) > 0; });
    if (!rows.length) return null;
    var want = (state.settings && state.settings.lastConv) || "";
    var pick = null;
    rows.forEach(function (c) { if (!pick && c.id === want) pick = c; });
    if (pick) return pick;
    return rows.slice().sort(function (a, b) { return (b.updated_at || 0) - (a.updated_at || 0); })[0] || null;
  }
  var homeContinueConv = null;
  function paintHomeContinue() {
    var btn = $("homeContinue");
    if (!btn) return;
    var c = homeContinueConv || homeContinuePick();
    if (!c) { btn.classList.add("hidden"); btn.removeAttribute("data-conv"); return; }
    var title = String(c.title || "").trim();
    if (!title) title = "محادثتك السابقة";
    if (title.length > 60) title = title.slice(0, 58) + "…";
    var el = $("homeContinueTitle");
    if (el) el.textContent = title;
    btn.setAttribute("data-conv", c.id);
    btn.classList.remove("hidden");
  }
  function bindHomeContinue() {
    var btn = $("homeContinue");
    if (!btn || btn.getAttribute("data-bound") === "1") return;
    btn.setAttribute("data-bound", "1");
    btn.addEventListener("click", function () {
      var id = btn.getAttribute("data-conv") || "";
      if (!id) return;
      homeGo("chat");
      openConversation(id).catch(function () {});
    });
  }

  function openLatestOrNew() {
    return C.list({ limit: 30 }).then(function (res) {
      state.conversations = keepCounted(res.rows);
      convPage.cursor = res.cursor || "";
      /* ٢٢٣: بنفتح آخر محادثة (المحفوظة، وإلا الأحدث) بدل شات فاضي.
         مش بنشترط عدد الرسايل من الكاش لأنه ممكن يكون قديم. */
      var allRows = (res.rows || []).slice();
      var want = (state.settings && state.settings.lastConv) || "";
      var pick = null;
      allRows.forEach(function (c) { if (!pick && c.id === want) pick = c; });
      if (!pick) {
        pick = allRows.slice().sort(function (a, b) {
          return (b.updated_at || 0) - (a.updated_at || 0);
        })[0] || null;
      }
      if (pick) homeContinueConv = pick;
      try { paintHomeContinue(); } catch (eHC2) {}
      /* ٢٣٦: المستخدم واقف في قسم (الغرفة الصوتية / الترفيه / الدروس / الإعدادات)؟
         مانفتحش الشات فوقه — ده كان سبب إن الغرفة تفتح والشات يطلع مكانها. */
      if (sectionOpenNow() || userPickedSection) {
        try { refreshConversationsLocal(); } catch (eGS) {}
        return;
      }
      if (pick && pick.id && pick.id !== state.convId) {
        return openConversation(pick.id).then(function () {
          /* المحادثة فاضية فعلًا؟ نبدأ واحدة جديدة */
          if (!state.messages.length) startNewChatState();
          refreshConversationsLocal();
        });
      }
      if (!pick) startNewChatState();
      refreshConversationsLocal();
    }).catch(function () {
      startNewChatState();
    });
  }

  /* لغة الواجهة الحالية — كل تنسيق تاريخ/رقم بيمرق من هنا */
  function uiLang() {
    try { return (window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang()) || "ar"; } catch (e) { return "ar"; }
  }
  function uiLoc() { return uiLang() === "en" ? "en-GB" : "ar-EG"; }

  function arNum(n) {
    try { return new Intl.NumberFormat(uiLoc()).format(n); } catch (e) { return String(n); }
  }

  function plural(n, one, two, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return many;
    return one;
  }

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function relTime(ts) {
    var now = Date.now();
    var t = ts || now;
    var diff = Math.max(0, now - t);
    var min = Math.floor(diff / 60000);
    if (min < 1) return "الآن";
    if (min < 60) return "من " + arNum(min) + " " + plural(min, "دقيقة", "دقيقتين", "دقايق");

    var hrs = Math.floor(min / 60);
    if (hrs < 6) return "من " + arNum(hrs) + " " + plural(hrs, "ساعة", "ساعتين", "ساعات");

    var d = new Date(t);
    var n = new Date();
    if (sameDay(d, n)) return "اليوم";

    var y = new Date(n.getTime() - 86400000);
    if (sameDay(d, y)) return "امبارح";

    var days = Math.floor(diff / 86400000);
    if (days < 7) return "من " + arNum(days) + " " + plural(days, "يوم", "يومين", "أيام");
    if (days < 14) return "الأسبوع الماضي";

    try {
      return new Intl.DateTimeFormat("ar-EG", {
        day: "numeric", month: "long",
        year: d.getFullYear() === n.getFullYear() ? undefined : "numeric"
      }).format(d);
    } catch (e) {
      return "";
    }
  }

  var convPage = { cursor: "", loading: false };

  function keepCounted(rows) {
    return (rows || []).filter(function (r) { return (r.count || 0) > 0; });
  }

  /* ---------- ١٢٢: محادثة جديدة عند الفتح + سحب الرسايل القديمة + التثبيت ---------- */

  /* C.messages بقت بترجّع { rows, has_more, oldest } */
  function rowsOf(res) {
    if (!res) return [];
    if (Array.isArray(res)) return res;
    return res.rows || [];
  }

  var chatPage = { loading: false, hasMore: true, oldest: 0 };
  function resetChatPage() { chatPage.loading = false; chatPage.hasMore = true; chatPage.oldest = 0; }
  function noteChatPage(res, rows) {
    var list = rows || rowsOf(res);
    chatPage.oldest = (res && Number(res.oldest)) || (list[0] && list[0].ts) || 0;
    chatPage.hasMore = !!(res && res.has_more);
    chatPage.loading = false;
  }

  /* محادثة جديدة = حالة فاضية في الذاكرة بس. المحادثة بتتعمل على السيرفر
     أول ما المستخدم يبعت أول رسالة، مش أول ما يفتح التطبيق */
  function startNewChatState() {
    state.convId = "";
    state.messages = [];
    state.settings.lastConv = "";
    saveSettings();
    resetChatPage();
    renderAll();
  }

  /* بنعمل المحادثة مرة واحدة بس، ولو اتنادت أكتر من مرة بنستنى نفس الوعد */
  var convCreating = null;
  function ensureConversation() {
    if (state.convId) return Promise.resolve(state.convId);
    if (convCreating) return convCreating;
    convCreating = C.create("").then(function (conv) {
      convCreating = null;
      if (!conv || !conv.id) return "";
      state.convId = conv.id;
      state.settings.lastConv = conv.id;
      saveSettings();
      refreshConversationsLocal();
      return conv.id;
    }).catch(function () {
      convCreating = null;
      return "";
    });
    return convCreating;
  }

  /* الخروج للقايمة أو قفل التطبيق = الشات بيرجع لمحادثة جديدة */
  function detachChat() {
    if (state.temp || state.sending) return;
    if (!state.convId && !state.messages.length) return;
    startNewChatState();
  }

  /* سحب لفوق = نجيب الصفحة اللي قبلها من غير ما القفزة تتغيّر */
  function loadOlderMessages() {
    if (chatPage.loading || !chatPage.hasMore) return Promise.resolve();
    if (state.temp || !state.convId || !state.messages.length) return Promise.resolve();
    var before = chatPage.oldest || (state.messages[0] && state.messages[0].ts) || 0;
    if (!before) return Promise.resolve();
    var el = els.chatScroll;
    var prevH = el ? el.scrollHeight : 0;
    var prevTop = el ? el.scrollTop : 0;
    chatPage.loading = true;
    return C.messages(state.convId, { before: before, limit: 80 }).then(function (res) {
      var older = rowsOf(res).filter(function (m) { return m && (m.ts || 0) < before; });
      chatPage.hasMore = res && res.has_more !== undefined ? !!res.has_more : older.length >= 80;
      if (!older.length) { chatPage.loading = false; return; }
      state.messages = older.concat(state.messages);
      chatPage.oldest = (res && Number(res.oldest)) || (older[0] && older[0].ts) || before;
      renderAll();
      if (el) el.scrollTop = prevTop + (el.scrollHeight - prevH);
    }).catch(function () {
      /* فشل السحب: بنسكت ونحاول تاني بعدين، مفيش أي رسالة تقنية */
      chatPage.hasMore = false;
    }).then(function () {
      chatPage.loading = false;
    });
  }

  /* ---------- ١٢٣: رسايل وقت انقطاع الشبكة ---------- */

  /* سجل المحادثة من الكاش عشان الرسالة اللي هتتبعت بعدين يبقى معاها سياقها */
  function historyFromRows(rows, upToTs) {
    var out = [];
    (rows || []).forEach(function (m) {
      if (!m || !m.role || !(m.text || "").length || m.local) return;
      if (upToTs && (m.ts || 0) > upToTs) return;
      out.push(m.apiText ? { role: m.role, text: m.apiText } : { role: m.role, text: m.text });
    });
    return out.slice(-8);   /* ١٩٢: نفس حد المحادثة العادية */
  }

  var offlineHintShown = false;

  /* ١٢٥: مفتاح تكرار لكل رسالة — ثابت مع الرسالة حتى لو اتبعتت تاني */
  function newClientId() {
    try {
      if (window.crypto && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    } catch (e) {}
    return "m-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  /* الرسالة اتحفظت على الجهاز خلاص (pushMessage)، هنا بنحطها في الطابور */
  function queueForLater(msg, opts) {
    opts = opts || {};
    /* الصورة بتتحفظ مع الرسالة لو مش كبيرة، وإلا بنقولها صريح */
    var img = opts.imageDataUrl || "";
    var droppedImage = !!img && img.length > 400000;
    if (droppedImage) img = "";
    return ensureConversation().then(function (id) {
      if (!id) return null;
      var item = C.outbox.add({
        convId: id,
        text: msg.text || "",
        apiText: msg.apiText || "",
        kind: msg.kind || "text",
        ts: msg.ts || Date.now(),
        clientId: msg.clientId || "",
        imageDataUrl: img
      });
      if (!offlineHintShown) {
        offlineHintShown = true;
        chatNotice(droppedImage
          ? "تعذّر الوصول إلى الخادم الآن. كلامك محفوظ على جهازك وسيُرسل تلقائيًا عند عودة الاتصال، أما الصورة فتحتاج اتصالًا لتُرسل."
          : "تعذّر الوصول إلى الخادم الآن. رسائلك محفوظة على جهازك وستُرسل تلقائيًا عند عودة الاتصال.");
      }
      return item;
    });
  }

  var replaying = false;

  function replayOne(item) {
    return C.cached(item.convId).then(function (rows) {
      var messages = P.buildMessages({
        text: item.apiText || item.text,
        appName: appName(),
        settings: Object.assign({}, state.settings, { dialect: promptLang() }),
        facts: memRowsForPrompt(),
        reminders: [],
        history: historyFromRows(rows, item.ts),
        imageDataUrl: item.imageDataUrl || ""
      });
      return T.chat({
        messages: messages,
        maxTokens: maxTokensFor(),
        conversationId: item.convId,
        clientMessageId: item.clientId || ""
      });
    }).then(function (raw) {
      var parsed = P.parseReply(raw || "");
      var text = (parsed && parsed.text) || "";
      if (!text) return false;
      var msg = { role: "bot", text: text, ts: Date.now(), chips: [] };
      return C.append(item.convId, msg).then(function () {
        if (state.convId === item.convId) {
          state.messages.push(msg);
          renderAll();
          scrollToEnd(true);
        }
        return true;
      });
    }).catch(function () { return false; });
  }

  /* تزامن هادي: بنبعت اللي في الطابور بالترتيب، ولو حاجة فشلت بنسيبها للجاية */
  function replayOutbox() {
    if (replaying) return Promise.resolve();
    if (T.hasBackend() && !T.getSession()) return Promise.resolve();
    var items = C.outbox.list();
    if (!items.length) return Promise.resolve();
    replaying = true;
    var sent = 0;
    var chain = Promise.resolve();
    items.forEach(function (item) {
      chain = chain.then(function () {
        return replayOne(item).then(function (ok) {
          if (ok) { C.outbox.remove(item.id); sent++; }
          else { C.outbox.bump(item.id); return Promise.reject("stop"); }
        });
      });
    });
    return chain.catch(function () { /* بنكمل بعدين */ }).then(function () {
      replaying = false;
      offlineHintShown = false;
      if (sent) {
        toast("أُرسلت رسائلك التي كانت في الانتظار 🤍");
        refreshConversationsLocal();
      }
    });
  }

  /* ١٢٢: تثبيت المحادثة — بتتقفل فوق القايمة */
  function togglePin(id) {
    var conv = state.conversations.filter(function (c) { return c.id === id; })[0];
    if (!conv) return;
    var next = conv.pinned ? 0 : 1;
    conv.pinned = next;
    renderConversations();
    C.pin(id, next).catch(function () {
      conv.pinned = next ? 0 : 1;
      renderConversations();
      toast("تعذّر تثبيتها الآن، حاول بعد قليل");
    });
  }

  /* القايمة من المصدر (السيرفر لو داخل، وإلا الجهاز) */
  var convRefreshedAt = 0;
  function refreshConversations(force) {
    /* ١٢٠: القايمة بتتقرا من D1 — نداء واحد كل دقيقة بالكتير */
    if (!force && Date.now() - convRefreshedAt < 60000) return Promise.resolve(state.conversations);
    convRefreshedAt = Date.now();
    return C.list({ limit: 30 }).then(function (res) {
      state.conversations = keepCounted(res.rows);
      convPage.cursor = res.cursor || "";
      if (drawer.open) renderConversations();
      return state.conversations;
    }).catch(function () { return state.conversations; });
  }

  /* تحديث سريع من الكاش بعد كل رسالة، من غير نت */
  function refreshConversationsLocal() {
    return C.local.list().then(function (res) {
      state.conversations = keepCounted(res.rows);
      if (drawer.open) renderConversations();
      try { paintHomeContinue(); } catch (eHC) {}
      return state.conversations;
    }).catch(function () { return state.conversations; });
  }

  /* باقي المحادثات القديمة لما ينزل لتحت في الدرج */
  function loadMoreConversations() {
    if (!convPage.cursor || convPage.loading) return Promise.resolve();
    convPage.loading = true;
    return C.list({ limit: 30, cursor: convPage.cursor }).then(function (res) {
      var have = {};
      state.conversations.forEach(function (c) { have[c.id] = 1; });
      (res.rows || []).forEach(function (r) {
        if ((r.count || 0) > 0 && !have[r.id]) state.conversations.push(r);
      });
      convPage.cursor = res.cursor || "";
      renderConversations();
      convPage.loading = false;
    }).catch(function () { convPage.loading = false; });
  }

  function renderConversations() {
    var box = $("convList");
    var empty = $("convEmpty");
    /* ١٢٢: المثبّت فوق، والباقي بترتيبه */
    var rows = state.conversations.slice().sort(function (a, b) {
      var pa = a.pinned ? 1 : 0, pb = b.pinned ? 1 : 0;
      return pb - pa;
    });

    if (!rows.length) {
      box.innerHTML = "";
      box.classList.add("hidden");
      empty.classList.remove("hidden");
      return;
    }
    empty.classList.add("hidden");
    box.classList.remove("hidden");
    var enList = false;
    try { enList = window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en"; } catch (e) {}
    box.innerHTML = rows.map(function (r) {
      var t = r.title || (enList ? "Chat" : "محادثة");
      var cur = r.id === state.convId ? " current" : "";
      return '<div class="conv-row' + cur + '" data-id="' + escapeHtml(r.id) + '" data-no-i18n>' +
        '<button class="conv-open" type="button">' +
          '<span class="conv-title">' + escapeHtml(t) + "</span>" +
          '<span class="conv-time">' + escapeHtml(relTime(r.updated_at)) + "</span>" +
        "</button>" +
        '<button class="conv-menu-btn" type="button" aria-label="خيارات المحادثة">' +
          '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">' +
          '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>' +
        "</button>" +
      "</div>";
    }).join("");
  }

  /* زرار البلاغ في هيدر «غريب» نفسه: بيتفعّل بس لما يبقى فيه حد قدامك */
  function paintReportBtn() {
    var b = $("strangerReportTop");
    if (!b) return;
    var S = window.WaneesStranger;
    var live = !!(S && S.isRunning && S.isRunning() && S.peerId && S.peerId());
    b.disabled = !live;
    b.classList.toggle("off", !live);
  }

  function openDrawer() {
    /* ١٢٢: الخروج للقايمة = الشات بيرجع لمحادثة جديدة */
    detachChat();
    drawer.open = true;
    paintReportBtn();
    renderConversations();
    $("drawer").classList.add("open");
    $("drawer").setAttribute("aria-hidden", "false");
    $("drawerScrim").classList.add("open");
    refreshConversations();
  }

  /* مزامنة المحادثات مع السيرفر لما يفتح الدرج أو يرجع للشبكة */
  function syncConversations() {
    if (!T.hasBackend() || !T.getSession()) return Promise.resolve();
    return refreshConversations();
  }

  function closeDrawer() {
    drawer.open = false;
    $("drawer").classList.remove("open", "dragging");
    $("drawer").setAttribute("aria-hidden", "true");
    $("drawer").style.transform = "";
    $("drawerScrim").classList.remove("open");
    $("drawerScrim").style.opacity = "";
    closeConvMenu();
  }

  function closeConvMenu() {
    drawer.menuFor = "";
    var menu = $("convMenu");
    menu.classList.add("hidden");
    Array.prototype.forEach.call(document.querySelectorAll(".conv-row.menu-open"), function (r) {
      r.classList.remove("menu-open");
    });
  }

  function openConvMenu(id, row) {
    var menu = $("convMenu");
    drawer.menuFor = id;
    Array.prototype.forEach.call(document.querySelectorAll(".conv-row"), function (r) {
      r.classList.remove("menu-open");
    });
    if (row) row.classList.add("menu-open");
    menu.classList.remove("hidden");
    /* ١٢٢: نص زرار التثبيت حسب حالة المحادثة */
    var pinLabel = $("convMenuPinLabel");
    if (pinLabel) {
      var cv = state.conversations.filter(function (c) { return c.id === id; })[0];
      pinLabel.textContent = cv && cv.pinned ? "إلغاء التثبيت" : "تثبيت";
    }

    var rect = row.getBoundingClientRect();
    var mw = menu.offsetWidth || 170;
    var mh = menu.offsetHeight || 92;
    var top = Math.min(window.innerHeight - mh - 12, rect.bottom + 6);
    var right = Math.max(10, Math.min(window.innerWidth - mw - 10, window.innerWidth - rect.right));
    menu.style.top = Math.max(12, top) + "px";
    menu.style.right = right + "px";
  }

  function openConversation(id) {
    if (!id) return Promise.resolve();
    closeDrawer();
    if (state.temp) {
      state.temp = false;
      $("tempBanner").classList.add("hidden");
    }
    if (id === state.convId) return Promise.resolve();
    resetChatPage();
    return C.messages(id).then(function (res) {
      var rows = rowsOf(res);
      state.convId = id;
      state.messages = rows;
      state.settings.lastConv = id;
      noteChatPage(res, rows);
      saveSettings();
      renderAll();
      refreshConversationsLocal();
    }).catch(function (err) {
      state.convId = id;
      chatLoadFailed(err);
    });
  }

  function newConversation() {
    closeDrawer();
    if (state.temp) {
      state.temp = false;
      $("tempBanner").classList.add("hidden");
    }
    /* ١٢٢: محادثة جديدة في الواجهة بس — بتتعمل على السيرفر مع أول رسالة */
    startNewChatState();
    els.input.value = "";
    autoGrow();
    return Promise.resolve();
  }

  /* الدردشة المؤقتة: في الذاكرة بس، مفيش أي تخزين ولا conversationId للسيرفر */
  function startTempChat() {
    closeDrawer();
    state.temp = true;
    state.convId = "";
    state.messages = [];
    els.input.value = "";
    autoGrow();
    $("tempBanner").classList.remove("hidden");
    renderAll();
  }

  function leaveTempChat() {
    if (!state.temp) return;
    state.temp = false;
    $("tempBanner").classList.add("hidden");
    state.messages = [];
    state.convId = "";
    renderAll();
    return openLatestOrNew().catch(function () {});
  }

  function openRename(id) {
    var conv = state.conversations.filter(function (c) { return c.id === id; })[0];
    drawer.renameFor = id;
    $("renameInput").value = (conv && conv.title) || "";
    $("renameDlg").classList.remove("hidden");
    $("renameDlg").setAttribute("aria-hidden", "false");
    setTimeout(function () {
      var inp = $("renameInput");
      try { inp.focus(); inp.select(); } catch (e) {}
    }, 60);
  }

  function closeRename() {
    drawer.renameFor = "";
    $("renameDlg").classList.add("hidden");
    $("renameDlg").setAttribute("aria-hidden", "true");
  }

  function saveRename() {
    var id = drawer.renameFor;
    var name = ($("renameInput").value || "").trim();
    closeRename();
    if (!id || !name) return;
    C.rename(id, name).then(refreshConversationsLocal).catch(function () {});
  }

  function openDelete(id) {
    drawer.deleteFor = id;
    $("deleteDlg").classList.remove("hidden");
    $("deleteDlg").setAttribute("aria-hidden", "false");
  }

  function closeDelete() {
    drawer.deleteFor = "";
    $("deleteDlg").classList.add("hidden");
    $("deleteDlg").setAttribute("aria-hidden", "true");
  }

  function doDelete() {
    var id = drawer.deleteFor;
    closeDelete();
    if (!id) return;
    /* ١٢٢: بتتشال من القايمة على طول، والرجوع لو السيرفر رفض */
    var before = state.conversations.slice();
    var wasOpen = id === state.convId;
    state.conversations = state.conversations.filter(function (c) { return c.id !== id; });
    if (wasOpen) startNewChatState();
    renderConversations();
    C.remove(id).then(function () {
      return refreshConversationsLocal();
    }).catch(function () {
      state.conversations = before;
      renderConversations();
      toast("تعذّر حذفها الآن، حاول بعد قليل");
    });
  }

  function bindDrawer() {
    $("historyBtn").addEventListener("click", openDrawer);
    $("drawerClose").addEventListener("click", closeDrawer);
    $("drawerScrim").addEventListener("click", closeDrawer);
    $("newChatBtn").addEventListener("click", newConversation);
    $("tempChatBtn").addEventListener("click", startTempChat);
    $("tempLeave").addEventListener("click", leaveTempChat);

    var list = $("convList");

    list.addEventListener("click", function (e) {
      if (lp.fired) { lp.fired = false; return; }
      var row = e.target.closest ? e.target.closest(".conv-row") : null;
      if (!row) return;
      var id = row.getAttribute("data-id");
      if (e.target.closest(".conv-menu-btn")) { openConvMenu(id, row); return; }
      if (e.target.closest(".conv-open")) openConversation(id);
    });

    /* ضغط مطوّل على المحادثة يفتح خياراتها */
    var lp = { t: null, x: 0, y: 0, fired: false };

    list.addEventListener("touchstart", function (e) {
      var row = e.target.closest ? e.target.closest(".conv-row") : null;
      if (!row || !e.touches || e.touches.length !== 1) return;
      lp.x = e.touches[0].clientX;
      lp.y = e.touches[0].clientY;
      lp.fired = false;
      clearTimeout(lp.t);
      var id = row.getAttribute("data-id");
      lp.t = setTimeout(function () {
        lp.fired = true;
        openConvMenu(id, row);
      }, 520);
    }, { passive: true });

    list.addEventListener("touchmove", function (e) {
      if (!lp.t || !e.touches || !e.touches.length) return;
      var dx = Math.abs(e.touches[0].clientX - lp.x);
      var dy = Math.abs(e.touches[0].clientY - lp.y);
      if (dx > 12 || dy > 12) { clearTimeout(lp.t); lp.t = null; }
    }, { passive: true });

    list.addEventListener("touchend", function () { clearTimeout(lp.t); lp.t = null; }, { passive: true });

    list.addEventListener("scroll", function () {
      if (list.scrollTop + list.clientHeight > list.scrollHeight - 140) loadMoreConversations();
    });

    /* ١٢٢: سحب الشات لفوق = بنجيب الرسايل الأقدم */
    if (els.chatScroll) {
      els.chatScroll.addEventListener("scroll", function () {
        if (els.chatScroll.scrollTop < 90) loadOlderMessages();
      }, { passive: true });
    }

    window.addEventListener("online", function () {
      if (state.convId) refreshConversations();
      /* ١٢٣: الشبكة رجعت — بنبعت اللي كان مستني وبنزامن بهدوء */
      replayOutbox();
    });

    $("convMenu").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button[data-act]") : null;
      if (!b) return;
      var id = drawer.menuFor;
      closeConvMenu();
      if (!id) return;
      var act = b.getAttribute("data-act");
      if (act === "pin") togglePin(id);
      else if (act === "rename") openRename(id);
      else openDelete(id);
    });

    document.addEventListener("click", function (e) {
      if (drawer.menuFor && !e.target.closest("#convMenu") && !e.target.closest(".conv-menu-btn")) closeConvMenu();
    });

    $("renameCancel").addEventListener("click", closeRename);
    $("renameSave").addEventListener("click", saveRename);
    $("renameInput").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); saveRename(); }
    });
    $("deleteCancel").addEventListener("click", closeDelete);
    $("deleteOk").addEventListener("click", doDelete);

    /* سحب الدرج لبرّه يقفله */
    var sw = { x: 0, y: 0, dx: 0, active: false, cancel: false };
    var panel = $("drawer");

    panel.addEventListener("touchstart", function (e) {
      if (!drawer.open || !e.touches || e.touches.length !== 1) return;
      sw.x = e.touches[0].clientX;
      sw.y = e.touches[0].clientY;
      sw.dx = 0;
      sw.active = false;
      sw.cancel = false;
    }, { passive: true });

    panel.addEventListener("touchmove", function (e) {
      if (!drawer.open || !e.touches || !e.touches.length) return;
      var dx = e.touches[0].clientX - sw.x;
      var dy = e.touches[0].clientY - sw.y;
      if (!sw.active) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dy) > Math.abs(dx) || dx < 0) { sw.cancel = true; return; }
        sw.active = true;
        panel.classList.add("dragging");
      }
      if (sw.cancel) return;
      sw.dx = Math.max(0, dx);
      panel.style.transform = "translateX(" + sw.dx + "px)";
      $("drawerScrim").style.opacity = String(Math.max(0, 1 - sw.dx / 300));
    }, { passive: true });

    panel.addEventListener("touchend", function () {
      panel.classList.remove("dragging");
      if (sw.active && sw.dx > 90) { closeDrawer(); return; }
      panel.style.transform = "";
      $("drawerScrim").style.opacity = "";
      sw.active = false;
    });
  }

  /* ==========================================================
     الإعدادات: ربط العناصر
     ========================================================== */

  /* ==========================================================
     ١٨٩: شاشة المواد — المرحلة ← الصف ← المادة ← الدرس.
     البيانات من assets/lessons.json (stage/grade/subject/title/goal/steps/questions).
     الدرس بيفتح شاشة شرح وأسئلة، وفيها زرار يبعت للسيرفر:
     «اشرحلي درس [العنوان] — [المرحلة] [الصف]».
     ========================================================== */
  var SUBJ = { data: null, content: null, view: "stages", stage: "", grade: 0, subject: "", major: "", lessonId: "", loading: false };

  var SUBJ_STAGES = [
    { id: "primary", name: "ابتدائي", grades: [1, 2, 3, 4, 5, 6] },
    { id: "prep", name: "إعدادي", grades: [7, 8, 9] },
    { id: "secondary", name: "ثانوي", grades: [10, 11, 12] },
    { id: "college", name: "جامعي", grades: [13, 14] },
    { id: "grad", name: "دراسات عليا", grades: [14], majors: [
      { id: "mba", name: "إدارة أعمال" }, { id: "meng", name: "هندسة" }, { id: "mcs", name: "حاسبات" },
      { id: "mlaw", name: "قانون" }, { id: "mmed", name: "طب" }
    ] }
  ];

  var SUBJ_ORD = ["", "الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"];

  function subjNum(n) {
    return String(n == null ? "" : n).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
  }

  function subjGradeLabel(n) {
    n = Number(n);
    if (n >= 1 && n <= 6) return SUBJ_ORD[n] + " الابتدائي";
    if (n >= 7 && n <= 9) return SUBJ_ORD[n - 6] + " الإعدادي";
    if (n >= 10 && n <= 12) return SUBJ_ORD[n - 9] + " الثانوي";
    if (n === 13) return "السنة الجامعية الأولى";
    if (n === 14) return "دراسات عليا";
    return "الصف " + subjNum(n);
  }

  function subjScreen() { return $("subjectsScreen"); }

  function subjFind(list, id) {
    for (var i = 0; i < (list || []).length; i++) if (String(list[i].id) === String(id)) return list[i];
    return null;
  }

  function subjStage() { return subjFind(SUBJ_STAGES, SUBJ.stage); }

  function subjMajor() {
    var st = subjStage();
    return st && st.majors ? subjFind(st.majors, SUBJ.grade) : null;
  }

  function subjLessons() { return (SUBJ.data && SUBJ.data.lessons) || []; }

  /* ٢٠٦: تخصصات المرحلة صف فلتر فوق الدروس، مش صفحة قبلها */
  function subjMajorsRow() {
    var st = subjStage();
    if (!st || !st.majors || !st.majors.length) return "";
    var all = '<button class="subj-chip' + (SUBJ.major ? "" : " on") + '" type="button" data-major-filter="">كل التخصصات</button>';
    var chips = st.majors.map(function (m) {
      return '<button class="subj-chip' + (String(SUBJ.major) === String(m.id) ? " on" : "") +
        '" type="button" data-major-filter="' + escapeHtml(String(m.id)) + '">' + escapeHtml(m.name) + "</button>";
    }).join("");
    return '<div class="subj-majors">' + all + chips + "</div>";
  }

  function subjFiltered(list) {
    if (!SUBJ.major) return list;
    return list.filter(function (l) { return String(l.major || "") === String(SUBJ.major); });
  }

  function subjByGrade(n) {
    return subjLessons().filter(function (l) { return Number(l.grade) === Number(n); });
  }

  function subjSubjectsOf(n) {
    var out = [], seen = {};
    subjByGrade(n).forEach(function (l) {
      var s = String(l.subject || "").trim();
      if (s && !seen[s]) { seen[s] = 1; out.push(s); }
    });
    return out;
  }

  function subjStageNameOf(n) {
    var ls = subjByGrade(n);
    if (ls.length && ls[0].stage) return String(ls[0].stage);
    var st = subjStage();
    return st ? st.name : "";
  }

  /* «[المرحلة] [الصف]» اللي بتتبعت مع نص الدرس */
  function subjLabel() {
    if (subjStage() && subjStage().free) {
      var mj = subjMajor();
      return (subjStage().name + (mj ? " / " + mj.name : "")).trim();
    }
    if (Number(SUBJ.grade) === 14) return "دراسات عليا";
    return (subjStageNameOf(SUBJ.grade) + " " + subjNum(SUBJ.grade)).trim();
  }

  /* ٢٠٥: درس مفرد = صفحة درس كاملة (هدف + نقاط + سؤال) من نفس بيانات الدرس */
  function subjTrimSent(t, max) {
    var s = String(t || "").trim();
    var dot = s.indexOf(".");
    if (dot > 24) s = s.slice(0, dot + 1);
    if (s.length > max) s = s.slice(0, max - 1).trim() + "…";
    return s;
  }

  function subjLessonFill(l) {
    if (!l) return "";
    var w = (SUBJ.content && SUBJ.content[String(l.id)]) || null;
    var learn = (w && w.learn) ? String(w.learn) : "";
    var pts = (w && w.points && w.points.length)
      ? w.points.slice(0, 4).map(function (pt) {
          return "<li><span>" + escapeHtml(String(pt)) + "</span></li>";
        }).join("")
      : (l.steps || []).slice(0, 4).map(function (st) {
          var t = subjTrimSent(st.t, 96);
          return '<li><b>' + escapeHtml(st.h || "") + "</b>" + (t ? "<span>" + escapeHtml(t) + "</span>" : "") + "</li>";
        }).join("");
    var q = (w && w.qa && w.qa.q) ? w.qa : (l.questions || [])[0];
    return '<div class="card lesson-fill">' +
      (learn ? '<h3>ماذا ستتعلم</h3><p class="lesson-goal">' + escapeHtml(learn) + "</p>" : "") +
      (pts ? '<h3>أهم النقاط</h3><ul class="lesson-points">' + pts + "</ul>" : "") +
      (q ? '<h3>سؤال للتأكد</h3><p class="lesson-ask-q">' + escapeHtml(q.q || "") + "</p>" +
        '<button class="ghost-btn" type="button" data-show-a="1">اعرض الإجابة</button>' +
        '<p class="lesson-answer hidden">' + escapeHtml(q.a || "") + "</p>" : "") +
      "</div>" +
      '<button class="primary-btn ask-lesson" type="button" data-ask-lesson="' +
      escapeHtml(String(l.id)) + '">اشرحلي هذا الدرس مع ونيس</button>';
  }

  function subjOpen() {
    var el = subjScreen();
    if (!el) return;
    el.classList.add("open");
    el.setAttribute("aria-hidden", "false");
    SUBJ.stage = ""; SUBJ.grade = 0; SUBJ.subject = ""; SUBJ.lessonId = "";
    SUBJ.view = "stages";
    subjPaint();
    if (!SUBJ.data && !SUBJ.loading) subjLoad();
  }

  function subjClose() {
    var el = subjScreen();
    if (!el) return;
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
  }

  function subjLoad() {
    SUBJ.loading = true;
    var pLessons = fetch("assets/lessons.json?v=" + BUILD, { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        SUBJ.data = (j && j.lessons && j.lessons.length) ? j : { lessons: [] };
      })
      .catch(function () { SUBJ.data = { lessons: [] }; });
    /* ٢٠٨: النصوص المكتوبة هي الأساس. لو الملف مش موجود أو فشل، بنرجع للمولّد. */
    var pContent = fetch("assets/lessons-content.json?v=" + BUILD, { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { SUBJ.content = (j && j.lessons) ? j.lessons : {}; })
      .catch(function () { SUBJ.content = {}; });
    return Promise.all([pLessons, pContent]).then(function () {
      SUBJ.loading = false;
      subjPaint();
    });
  }

  function subjCards(items, attr) {
    return (items || []).map(function (x) {
      return '<button class="subj-card" type="button" data-' + attr + '="' + escapeHtml(String(x.id)) + '">' +
        '<span class="subj-card-t">' + escapeHtml(x.name || "") + "</span></button>";
    }).join("");
  }

  function subjPaint() {
    var grid = $("subjGrid");
    var lessonsBox = $("lessonsList");
    var freeBox = $("subjFree");
    var lessonView = $("lessonView");
    var empty = $("lessonsEmpty");
    var title = $("subjectsTitle");
    var hint = $("subjectsHint");
    if (!grid || !lessonsBox || !freeBox || !lessonView) return;

    var view = SUBJ.view;
    grid.classList.toggle("hidden", view === "lessons" || view === "free" || view === "lesson");
    lessonsBox.classList.toggle("hidden", view !== "lessons");
    freeBox.classList.toggle("hidden", view !== "free");
    lessonView.classList.toggle("hidden", view !== "lesson");
    if (empty) empty.classList.add("hidden");

    var t = "المواد", hn = "";
    var st = subjStage();
    if (view === "stages") { hn = "اختر المرحلة الدراسية."; }
    else if (view === "grades") { t = st ? st.name : t; hn = "اختر الصف."; }
    else if (view === "majors") { t = st ? st.name : t; hn = "اختر التخصص."; }
    else if (view === "subjects") {
      t = st ? st.name : t;
      var subs = subjSubjectsOf(SUBJ.grade);
      hn = subs.length ? "اختر المادة." : "الدروس قادمة قريبًا.";
    } else if (view === "lessons") { t = SUBJ.subject || t; hn = subjLabel(); }
    else if (view === "lesson") { t = "الدرس"; hn = ""; }
    else if (view === "free") {
      t = st ? st.name : t;
      hn = "اكتب المادة أو السؤال، وونيس يشرحه لك.";
      var fh = $("subjFreeHint");
      if (fh) fh.textContent = "أنا معك في " + subjLabel() + ".";
    }
    if (title) title.textContent = t;
    if (hint) { hint.textContent = hn; hint.classList.toggle("hidden", !hn); }

    if (view === "stages") {
      grid.innerHTML = subjCards(SUBJ_STAGES, "stage");
      return;
    }
    if (view === "grades") {
      grid.innerHTML = (st ? st.grades : []).map(function (n) {
        return '<button class="subj-card" type="button" data-grade="' + n + '">' +
          '<span class="subj-card-t">' + escapeHtml(subjGradeLabel(n)) + "</span></button>";
      }).join("");
      return;
    }
    if (view === "majors") {
      grid.innerHTML = subjCards(st ? st.majors : [], "major");
      return;
    }
    if (view === "subjects") {
      var names = subjSubjectsOf(SUBJ.grade);
      if (SUBJ.major && !subjFiltered(subjByGrade(SUBJ.grade)).length) {
        grid.innerHTML = subjMajorsRow() + '<p class="empty-note">لا توجد دروس لهذا التخصص بعد. اختر «كل التخصصات» لترى الدروس المتاحة في هذه المرحلة.</p>';
        if (empty) empty.classList.add("hidden");
        return;
      }
      grid.innerHTML = subjMajorsRow() + names.map(function (name) {
        return '<button class="subj-card" type="button" data-subject="' + escapeHtml(name) + '">' +
          '<span class="subj-card-t">' + escapeHtml(name) + "</span></button>";
      }).join("");
      if (!names.length && empty) empty.classList.remove("hidden");
      return;
    }
    if (view === "lessons") {
      var list = subjByGrade(SUBJ.grade).filter(function (l) {
        return String(l.subject || "").trim() === String(SUBJ.subject || "").trim();
      });
      lessonsBox.classList.toggle("single", list.length === 1);
      if (!list.length) {
        lessonsBox.innerHTML = "";
        if (empty) empty.classList.remove("hidden");
        return;
      }
      lessonsBox.innerHTML = subjMajorsRow() + list.map(function (l) {
        return '<button class="lesson-card" type="button" data-lesson="' + escapeHtml(String(l.id)) + '">' +
          '<span class="lesson-t">' + escapeHtml(l.title || "") + "</span>" +
          (l.unit ? '<span class="lesson-u">' + escapeHtml(l.unit) + "</span>" : "") +
          (l.goal ? '<span class="lesson-g">' + escapeHtml(l.goal) + "</span>" : "") +
          "</button>";
      }).join("") + (list.length === 1 ? subjLessonFill(list[0]) : "");
      return;
    }
    if (view === "lesson") subjPaintLesson();
  }

  function subjPaintLesson() {
    var l = subjFind(subjLessons(), SUBJ.lessonId);
    if (!l) { SUBJ.view = "lessons"; subjPaint(); return; }

    if ($("lessonTitle")) $("lessonTitle").textContent = l.title || "";
    if ($("lessonMeta")) {
      $("lessonMeta").textContent = [l.unit || "", SUBJ.subject || "", subjLabel()].filter(Boolean).join(" · ");
    }
    if ($("lessonGoal")) $("lessonGoal").textContent = l.goal || "";

    var steps = l.steps || [];
    if ($("lessonSteps")) {
      $("lessonSteps").innerHTML = steps.map(function (s, i) {
        return '<div class="lesson-step"><b>' + escapeHtml(s.h || ("الخطوة " + subjNum(i + 1))) + "</b>" +
          '<span>' + escapeHtml(s.t || "") + "</span></div>";
      }).join("");
    }

    var qs = l.questions || [];
    if ($("lessonQs")) {
      $("lessonQs").innerHTML = qs.map(function (q) {
        return '<div class="lesson-q"><b>' + escapeHtml(q.q || "") + "</b>" +
          '<span>' + escapeHtml(q.a || "") + "</span></div>";
      }).join("");
    }
    if ($("lessonQCard")) $("lessonQCard").classList.toggle("hidden", !qs.length);
    if ($("lessonParent")) {
      $("lessonParent").textContent = l.parent_note ? ("لولي الأمر: " + l.parent_note) : "";
      $("lessonParent").classList.toggle("hidden", !l.parent_note);
    }
  }

  function subjBack() {
    if (SUBJ.view === "lesson") { SUBJ.view = "lessons"; SUBJ.lessonId = ""; subjPaint(); return; }
    if (SUBJ.view === "lessons") { SUBJ.view = "subjects"; SUBJ.subject = ""; subjPaint(); return; }
    if (SUBJ.view === "subjects") {
      var bs = subjStage();
      if (bs && bs.grades && bs.grades.length === 1) { SUBJ.view = "stages"; SUBJ.stage = ""; SUBJ.grade = 0; }
      else { SUBJ.view = "grades"; SUBJ.grade = 0; }
      SUBJ.major = "";
      subjPaint(); return;
    }
    if (SUBJ.view === "grades") { SUBJ.view = "stages"; SUBJ.stage = ""; subjPaint(); return; }
    if (SUBJ.view === "free") { SUBJ.view = "majors"; SUBJ.grade = 0; subjPaint(); return; }
    if (SUBJ.view === "majors") { SUBJ.view = "stages"; SUBJ.grade = 0; subjPaint(); return; }
    subjClose();
  }

  function subjSendLesson(title) {
    var name = String(title || "").trim();
    if (!name) return;
    var label = subjLabel();
    subjClose();
    send("اشرحلي درس " + name + (label ? " — " + label : ""));
  }

  function subjOpenLesson(id) {
    var l = subjFind(subjLessons(), id);
    if (!l) return;
    SUBJ.lessonId = String(l.id);
    SUBJ.view = "lesson";
    subjPaint();
    var body = $("subjectsScreen") ? $("subjectsScreen").querySelector(".screen-body") : null;
    if (body && body.scrollTo) { try { body.scrollTo({ top: 0 }); } catch (e) { body.scrollTop = 0; } }
  }

  function subjAskLesson() {
    var l = subjFind(subjLessons(), SUBJ.lessonId);
    if (!l) return;
    subjSendLesson(l.title);
  }

  function subjFreeSend() {
    var box = $("subjFreeInput");
    var text = box ? String(box.value || "").trim() : "";
    if (text.length < 3) {
      var fh = $("subjFreeHint");
      if (fh) fh.textContent = "اكتب المادة أو السؤال أولًا.";
      return;
    }
    if (box) box.value = "";
    subjSendLesson(text);
  }

  function subjWire() {
    var btn = $("subjectsBtn");
    if (btn) btn.addEventListener("click", subjOpen);
    var back = $("subjectsBack");
    if (back) back.addEventListener("click", subjBack);
    var go = $("subjFreeGo");
    if (go) go.addEventListener("click", subjFreeSend);
    var ask = $("lessonAsk");
    if (ask) ask.addEventListener("click", subjAskLesson);
    var el = subjScreen();
    if (!el) return;
    el.addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var b;
      if ((b = t.closest("[data-stage]"))) {
        var st = subjFind(SUBJ_STAGES, b.getAttribute("data-stage"));
        if (!st) return;
        SUBJ.stage = st.id; SUBJ.grade = 0; SUBJ.subject = ""; SUBJ.major = "";
        SUBJ.view = st.free ? "majors" : "grades";
        /* ٢٠٦: مرحلة بصفّ واحد (دراسات عليا) تفتح دروسها مباشرة بدل صفحة فاصلة */
        if (!st.free && st.grades && st.grades.length === 1) { SUBJ.grade = st.grades[0]; SUBJ.view = "subjects"; }
        subjPaint();
        return;
      }
      if ((b = t.closest("[data-grade]"))) {
        SUBJ.grade = Number(b.getAttribute("data-grade"));
        SUBJ.subject = "";
        SUBJ.view = "subjects";
        subjPaint();
        return;
      }
      if ((b = t.closest("[data-major]"))) {
        SUBJ.grade = b.getAttribute("data-major");
        SUBJ.view = "free";
        subjPaint();
        var box = $("subjFreeInput");
        if (box) { try { box.focus(); } catch (err) {} }
        return;
      }
      if ((b = t.closest("[data-subject]"))) {
        SUBJ.subject = b.getAttribute("data-subject");
        SUBJ.view = "lessons";
        subjPaint();
        return;
      }
      if ((b = t.closest("[data-major-filter]"))) {
        SUBJ.major = b.getAttribute("data-major-filter") || "";
        SUBJ.subject = "";
        if (SUBJ.view === "lessons") SUBJ.view = "subjects";
        subjPaint();
        return;
      }
      if ((b = t.closest("[data-show-a]"))) {
        var box = $("lessonsList"), ans = box ? box.querySelector(".lesson-answer") : null;
        if (ans) { var hid = ans.classList.toggle("hidden"); b.textContent = hid ? "اعرض الإجابة" : "اخفِ الإجابة"; }
        return;
      }
      if ((b = t.closest("[data-ask-lesson]"))) {
        var al = subjFind(subjLessons(), b.getAttribute("data-ask-lesson"));
        if (al) subjSendLesson(al.title);
        return;
      }
      if ((b = t.closest("[data-lesson]"))) {
        subjOpenLesson(b.getAttribute("data-lesson"));
        return;
      }
    });
  }

  /* ================= عن التطبيق ================= */
  function renderAbout() {
    $("aboutName").textContent = appName();
    $("aboutVer").textContent = "الإصدار ١.٠";
    $("changelog").innerHTML = CHANGELOG.map(function (it) {
      var rows = (it.rows || []).map(function (r) {
        return '<div class="cl-row"><span class="cl-k">' + escapeHtml(r[0]) +
          '</span><span class="cl-v">' + escapeHtml(r[1]) + "</span></div>";
      }).join("");
      var lines = (it.lines || []).map(function (l) {
        return "<li>" + escapeHtml(l) + "</li>";
      }).join("");
      return '<div class="cl-item"><span class="cl-ver">' + escapeHtml(it.v) + "</span>" +
        rows + '<ul class="cl-list">' + lines + "</ul></div>";
    }).join("");
  }

  /* ================= ونيس VIP ================= */
  /* ١٣٢: فودافون كاش (الدفع) غير رقم واتساب الدعم (اللي بيستقبل الإيصالات) */
  var VIP_NUMBER = "201008189520";
  var VIP_NUMBER_AR = "01008189520";
  var WA_SUPPORT = "201117802997";
  var WA_SUPPORT_AR = "01117802997";
  /* الأسعار النهائية من صدام — بالجنيه المصري */
  var VIP_PLANS = {
    m: { name: "شهر", price: "١٠٠ جنيه", per: "١٠٠ جنيه", wa: "شهر — ١٠٠ جنيه", months: 1 },
    q: { name: "٣ شهور", price: "٢٥٠ جنيه", per: "٨٣ جنيه", wa: "٣ شهور — ٢٥٠ جنيه", months: 3 },
    h: { name: "٦ شهور", price: "٤٥٠ جنيه", per: "٧٥ جنيه", wa: "٦ شهور — ٤٥٠ جنيه", months: 6 },
    y: { name: "سنة", price: "٨٥٠ جنيه", per: "٧١ جنيه", wa: "سنة — ٨٥٠ جنيه", months: 12, best: true }
  };
  var vipPlan = "m";

  function vipUntilMs() {
    var sess = T.getSession && T.getSession();
    if (!sess) return 0;
    var v = sess.vip_until || (sess.user && sess.user.vip_until) || sess.vipUntil || 0;
    if (!v) return 0;
    if (typeof v === "number") return v > 1e12 ? v : v * 1000;
    var t = Date.parse(String(v));
    return isFinite(t) ? t : 0;
  }

  /* درجة الشارة: m شهر · q ٣ شهور · y سنة أو أكتر.
     السيرفر بيبعتها في vip_tier؛ ولو مش موجودة بنحسبها من vip_until. */
  /* أربع درجات = أربع باقات: m شهر · q ٣ شهور · h ٦ شهور · y سنة.
     المصدر: vip_plan (m1/m3/m6/y1) ثم vip_days ثم vip_tier ثم vip_until. */
  function vipTierNow() {
    var sess = T.getSession && T.getSession();
    if (!sess) return "";
    if (!vipActive()) return "";
    var u = sess.user || {};
    var plan = String(sess.vip_plan || u.vip_plan || "").toLowerCase();
    if (plan === "m1" || plan === "m3" || plan === "m6" || plan === "y1") {
      return plan === "y1" ? "y" : (plan === "m6" ? "h" : "m");   /* ٣ شهور = إطار الشهر */
    }
    var daysRaw = parseInt(String(sess.vip_days || u.vip_days || ""), 10);
    if (isFinite(daysRaw) && daysRaw > 0) {
      if (daysRaw <= 120) return "m";     /* شهر و٣ شهور على نفس الإطار */
      if (daysRaw <= 300) return "h";
      return "y";
    }
    var raw = String(sess.vip_tier || u.vip_tier || "").toLowerCase();
    if (raw === "q") return "m";                       /* q القديمة = إطار الشهر */
    if (raw === "m" || raw === "h" || raw === "y") return raw;
    var until = vipUntilMs();
    if (!until) return "y";                       /* بلا نهاية = أعلى درجة */
    var days = (until - Date.now()) / 86400000;
    if (days < 120) return "m";
    if (days < 300) return "h";
    return "y";
  }

  /* vip:true من غير vip_until = اشتراك بلا نهاية */
  function vipActive() {
    var sess = T.getSession && T.getSession();
    if (!sess) return false;
    var flag = sess.vip === true || (sess.user && sess.user.vip === true);
    var until = vipUntilMs();
    if (until > Date.now()) return true;
    return flag && !until;
  }

  /* ===== اللهجة ===== */
  var DIALECTS = ["eg", "gulf", "lev", "magh", "iq"];

  /* ===== اللغة/اللهجة: البلد هو اللي بيحددها =====
     لهجة/لغة بلد المستخدم مجانية دايمًا، وأي لغة تانية VIP.
     الكود اللي بيتبعت للسيرفر: ar-eg · ar-gulf · ar-lev · ar-magh · ar-iq · tr · fa … */
  var LANG_BY_COUNTRY = {
    EG: "ar-eg", SD: "ar-eg",
    SA: "ar-gulf", KW: "ar-gulf", AE: "ar-gulf", QA: "ar-gulf", BH: "ar-gulf", OM: "ar-gulf", YE: "ar-gulf",
    IQ: "ar-iq",
    JO: "ar-lev", LB: "ar-lev", SY: "ar-lev", PS: "ar-lev",
    MA: "ar-magh", DZ: "ar-magh", TN: "ar-magh", MR: "ar-magh",
    TR: "tr", IR: "fa", PK: "ur", IN: "hi", BD: "bn", ID: "id", MY: "ms", PH: "tl",
    NG: "en", GH: "en", ZA: "en", KE: "en",
    ET: "am", SO: "so", DJ: "so", KM: "so",
    DE: "de"
  };

  /* اسم اللغة بالعربي والإنجليزي — للعرض في الإعدادات */
  var LANG_NAMES = {
    "ar-eg": { ar: "المصرية", en: "Egyptian Arabic" },
    "ar-gulf": { ar: "الخليجية", en: "Gulf Arabic" },
    "ar-lev": { ar: "الشامية", en: "Levantine Arabic" },
    "ar-magh": { ar: "المغربية", en: "Moroccan Arabic" },
    "ar-iq": { ar: "العراقية", en: "Iraqi Arabic" },
    en: { ar: "الإنجليزية", en: "English" },
    tr: { ar: "التركية", en: "Turkish" },
    fa: { ar: "الفارسية", en: "Persian" },
    ur: { ar: "الأردية", en: "Urdu" },
    hi: { ar: "الهندية", en: "Hindi" },
    bn: { ar: "البنغالية", en: "Bengali" },
    id: { ar: "الإندونيسية", en: "Indonesian" },
    ms: { ar: "الماليزية", en: "Malay" },
    tl: { ar: "الفلبينية", en: "Filipino" },
    am: { ar: "الأمهرية", en: "Amharic" },
    so: { ar: "الصومالية", en: "Somali" },
    de: { ar: "الألمانية", en: "German" }
  };

  /* اللهجات العربية القديمة (اختيار المستخدم في الإعدادات) → كود اللغة */
  var LEGACY_DIALECT_LANG = { eg: "ar-eg", gulf: "ar-gulf", lev: "ar-lev", magh: "ar-magh", iq: "ar-iq" };

  function countryLang(cc) {
    var c = String(cc || "").toUpperCase();
    /* من غير بلد (زائر لسه ماجاش /api/me): الافتراضي مصري — مش إنجليزي */
    if (!/^[A-Z]{2}$/.test(c)) return "ar-eg";
    return LANG_BY_COUNTRY[c] || "en";
  }

  /* لغة/لهجة بلد المستخدم */
  function homeLang() {
    var c = "";
    try { c = String((loadProfile() || {}).country || "").toUpperCase(); } catch (e) { c = ""; }
    if (!c) { try { c = String((state.settings && state.settings.country) || "").toUpperCase(); } catch (e2) { c = ""; } }
    return countryLang(c);
  }

  /* اللغة الفعلية: لغة بلده مجانية للكل، وأي لغة تانية VIP */
  function effectiveLang() {
    var home = homeLang();
    var picked = !!(state.settings && state.settings.langPicked);
    var d = "";
    if (picked && state.settings && state.settings.lang) d = String(state.settings.lang).toLowerCase();
    else if (state.settings && state.settings.dialectPicked && state.settings.dialect) {
      d = LEGACY_DIALECT_LANG[String(state.settings.dialect).toLowerCase()] || home;
    } else d = home;
    if (!LANG_NAMES[d]) d = home;
    if (d !== home && !vipActive()) return home;
    return d;
  }

  /* توافق: الاسم القديم لسه مستخدم في أماكن كتير */
  function effectiveDialect() { return effectiveLang(); }

  /* كود اللغة اللي بيتبعت للسيرفر في المكالمة */
  function liveLang() {
    var d = effectiveLang();
    if (d === "en" || LANG_NAMES[d]) return d;
    return "ar-eg";
  }

  /* كود اللغة في البرومبت: لو الواجهة إنجليزي، الرد إنجليزي */
  function promptLang() {
    try {
      if (window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en") return "en";
    } catch (e) {}
    return effectiveLang();
  }

  function pickDialect(d) {
    var code = "";
    if (d === "home") {
      var ch = $("langChip");
      code = (ch && ch.getAttribute("data-lang")) || homeLang();
    } else if (DIALECTS.indexOf(d) >= 0) code = LEGACY_DIALECT_LANG[d];
    if (!code) return;
    var home = homeLang();
    if (code !== home && !vipActive()) { try { openVip(); } catch (e) {} return; }
    state.settings.lang = code;
    state.settings.langPicked = true;
    state.settings.dialect = d;
    state.settings.dialectPicked = true;
    saveSettings();
    paintDialects();
    var nm = LANG_NAMES[code] || { ar: "المصرية" };
    toast(T18("حسنًا، سأتحدث بـ") + nm.ar);
  }

  function paintDialects() {
    var seg = $("dialectSeg");
    if (!seg) return;
    var cur = effectiveLang();
    var vip = vipActive();
    var home = homeLang();
    Array.prototype.forEach.call(seg.querySelectorAll("button"), function (b) {
      var d = b.getAttribute("data-d");
      var code = LEGACY_DIALECT_LANG[d];
      b.classList.toggle("on", code === cur);
      b.classList.toggle("locked", code !== home && !vip);
    });
    var en = false;
    try { en = window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en"; } catch (e) {}
    /* لغة بلد مش عربية (تركي/ألماني/إنجليزي...): مالهاش زر في الأزرار الخمسة —
       بنحط زر «لغتي» قبلهم، مجاني ومختار، وإلا المستخدم يشوف كل حاجة مقفولة */
    /* الأزرار الخمسة لهجات عربية بس. لو لغة المستخدم مش واحدة منها
       (تركي/ألماني/إنجليزي...، أو اختار لغة تانية قبل كده) بيظهر زر «لغتي» قبلهم،
       مجاني ومختار — وإلا يشوف كل حاجة مقفولة ومفيش حاجة مختارة. */
    var DIAL_LANGS = ["ar-eg", "ar-gulf", "ar-lev", "ar-magh", "ar-iq"];
    var chipLang = DIAL_LANGS.indexOf(home) < 0 ? home : (DIAL_LANGS.indexOf(cur) < 0 ? cur : "");
    /* الزر بره الـseg (فوقه) عشان الخمسة لهجات يفضلوا سطر واحد زي الأصل */
    var card = $("dialectCard");
    var chip = $("langChip");
    if (chipLang) {
      if (!chip && card) {
        chip = document.createElement("button");
        chip.type = "button";
        chip.id = "langChip";
        chip.className = "lang-chip";
        chip.setAttribute("data-d", "home");
        chip.addEventListener("click", function () { pickDialect("home"); });
        seg.parentNode.insertBefore(chip, seg);
      }
      if (chip) {
        var hnm = LANG_NAMES[chipLang] || { ar: chipLang, en: chipLang };
        chip.setAttribute("data-lang", chipLang);
        chip.textContent = T18("لغتي:") + " " + (en ? hnm.en : hnm.ar);
        chip.classList.toggle("on", cur === chipLang);
      }
    } else if (chip) {
      chip.parentNode.removeChild(chip);
    }
    var note = $("dialectNote");
    if (note) {
      var homeName = (LANG_NAMES[home] || { ar: "لغتك", en: "your language" });
      note.textContent = vip
        ? T18("اللغة تغيّر كلامه في المكالمة أيضًا — الصوت واحد، والكلام هو الذي يتغيّر.")
        : T18("لغتك مجانية دائمًا:") + " " + (en ? homeName.en : homeName.ar) + ". " + T18("اللغات واللهجات الأخرى في بلس.");
    }
    /* كان VIP وخلص اشتراكه والإعداد لسه على لغة تانية:
       مينفعش يتحول للغة بلده في صمت — بنقول له بالحرف */
    var stale = $("dialectStale"), stText = $("dialectStaleText");
    var savedLang = "";
    if (state.settings && state.settings.langPicked && state.settings.lang) savedLang = String(state.settings.lang).toLowerCase();
    else if (state.settings && state.settings.dialectPicked && state.settings.dialect) savedLang = LEGACY_DIALECT_LANG[String(state.settings.dialect).toLowerCase()] || "";
    var staleOn = !vip && !!savedLang && savedLang !== home && !!LANG_NAMES[savedLang];
    if (stale) stale.classList.toggle("hidden", !staleOn);
    if (stText) {
      var en2 = false;
      try { en2 = window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en"; } catch (e) {}
      var sn = LANG_NAMES[savedLang] || LANG_NAMES["ar-gulf"];
      var hn = LANG_NAMES[home] || LANG_NAMES["ar-eg"];
      stText.textContent = !staleOn ? "" : (en2
        ? "Your " + sn.en + " is paused until Wanees Plus comes back — we'll speak " + hn.en + " for now."
        : "لغتك (" + sn.ar + ") متوقفة حتى يعود اشتراك «ونيس بلس» — سنتحدث معك ب" + hn.ar + " الآن.");
    }
  }

  /* ===== صندوق الرسائل ===== */
  var inboxMsgs = [];
  var inboxOpen = false;

  function paintMsgBadge(n) {
    var b = $("msgBadge");
    if (!b) return;
    var k = Math.max(0, Number(n) || 0);
    if (!k) { b.classList.add("hidden"); b.textContent = ""; return; }
    var en = false;
    try { en = window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en"; } catch (e) {}
    b.textContent = en ? (k > 9 ? "9+" : String(k)) : (k > 9 ? "٩+" : arNum(k));
    b.classList.remove("hidden");
  }

  function normMsg(m) {
    if (!m || typeof m !== "object") return null;
    var id = String(m.id || m.message_id || "");
    if (!id) return null;
    return {
      id: id,
      title: String(m.title || m.subject || "رسالة"),
      text: String(m.body || m.text || m.message || m.content || ""),
      ts: toMs(m.created_at != null ? m.created_at : (m.ts != null ? m.ts : m.created)),
      read: m.read === true || m.is_read === true || m.read_at != null,
      open: false
    };
  }

  function unreadCount() {
    var n = 0;
    for (var i = 0; i < inboxMsgs.length; i++) if (!inboxMsgs[i].read) n++;
    return n;
  }

  function paintInbox() {
    var box = $("inboxList");
    if (!box) return;
    if (!inboxMsgs.length) {
      box.innerHTML = '<p class="inbox-empty">لا توجد رسائل.</p>';
      return;
    }
    box.innerHTML = inboxMsgs.map(function (m, i) {
      return '<div class="inbox-item ' + (m.read ? "" : "unread ") + (m.open ? "open" : "closed") +
        '" data-i="' + i + '">' +
        '<div class="inbox-item-top">' +
          (m.read ? "" : '<span class="inbox-item-dot"></span>') +
          "<b>" + escapeHtml(m.title) + "</b>" +
          '<span class="inbox-item-time">' + escapeHtml(relTime(m.ts)) + "</span>" +
        "</div>" +
        '<p class="inbox-item-txt">' + escapeHtml(m.text) + "</p>" +
        "</div>";
    }).join("");
  }

  function loadInbox() {
    var box = $("inboxList");
    if (!box) return;
    inboxLoadedAt = Date.now();
    box.innerHTML = '<p class="inbox-empty">بنجيب الرسائل…</p>';
    T.messages.list().then(function (j) {
      var list = (j && (j.messages || j.rows)) || (Array.isArray(j) ? j : []);
      inboxMsgs = list.map(normMsg).filter(Boolean);
      inboxMsgs.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
      paintInbox();
      if (j && j.unread_messages != null) paintMsgBadge(j.unread_messages);
      else paintMsgBadge(unreadCount());
    }).catch(function (err) {
      if (maybeBan(err)) return;
      if (err && err.status === 401) {
        box.innerHTML = '<p class="inbox-empty">انتهت الجلسة. سجّل الدخول مرة أخرى لعرض رسائلك.</p>' +
          '<button class="primary-btn inbox-signin" id="inboxSignIn" type="button">تسجيل الدخول</button>';
        var ib = document.getElementById("inboxSignIn");
        if (ib) ib.addEventListener("click", function () { closeInboxScreen(); showAuth("سجّل الدخول لمتابعة رسائلك."); });
      } else {
        box.innerHTML = '<p class="inbox-empty">تعذّر جلب الرسائل الآن. حاول مرة أخرى.</p>';
      }
    });
  }

  function openInboxScreen() {
    var scr = $("inboxScreen");
    if (!scr) return;
    closeSettings();
    closeDrawer();
    inboxOpen = true;
    scr.classList.add("open");
    scr.setAttribute("aria-hidden", "false");
    loadInbox();
  }

  function closeInboxScreen() {
    var scr = $("inboxScreen");
    if (!scr) return;
    inboxOpen = false;
    scr.classList.remove("open");
    scr.setAttribute("aria-hidden", "true");
  }

  function openMsgAt(i) {
    var m = inboxMsgs[i];
    if (!m) return;
    m.open = !m.open;
    if (!m.read) {
      m.read = true;
      try { T.messages.read(m.id).catch(function () {}); } catch (e) {}
    }
    paintInbox();
    paintMsgBadge(unreadCount());
  }

  function readAllMsgs() {
    for (var i = 0; i < inboxMsgs.length; i++) inboxMsgs[i].read = true;
    paintInbox();
    paintMsgBadge(0);
    T.messages.readAll().then(function () {
      toast("اتعلّم الكل كمقروء.");
    }).catch(function () {
      toast("لا أستطيع تعليم الكل الآن.");
    });
  }

  function bindInbox() {
    var open = $("openInbox");
    if (open) open.addEventListener("click", openInboxScreen);
    var back = $("inboxBack");
    if (back) back.addEventListener("click", closeInboxScreen);
    var all = $("inboxReadAll");
    if (all) all.addEventListener("click", readAllMsgs);
    var list = $("inboxList");
    if (list) list.addEventListener("click", function (e) {
      var it = e.target.closest ? e.target.closest(".inbox-item") : null;
      if (!it) return;
      openMsgAt(Number(it.getAttribute("data-i")));
    });
  }

  /* ===== علامة VIP =====
     شارة صغيرة مكتوب فيها VIP جنب الاسم في الهيدر وفي «حسابك»،
     ونسخة أصغر منها على فقاعات «غريب». */
  function vipBadgeHtml(tier) {
    var t = tier || vipTierNow() || "m";
    return '<span class="vip-mark t-' + t + '" dir="ltr" role="button" tabindex="0" aria-label="بلس">بلس</span>';
  }

  /* ===== بانر نتيجة الطعن (حظر اتفك) ===== */
  var APPEAL_NOTICE_KEY = "wanees_appeal_notice_seen";

  function showAppealNotice(notice) {
    if (!notice || notice.status !== "unbanned") return;
    var el = $("appealNotice");
    if (!el) return;
    var seen = "";
    try { seen = localStorage.getItem(APPEAL_NOTICE_KEY) || ""; } catch (e) {}
    var stamp = String(notice.resolved_at || notice.resolvedAt || "");
    if (seen && (seen === stamp || seen === "1")) return;
    el.classList.remove("hidden");
    var t = $("appealNoticeText");
    if (t) t.textContent = String(notice.message || "نأسف على الإزعاج، وقد تم رفع الحظر عن حسابك.");
    var close = $("appealNoticeClose");
    if (close) {
      close.onclick = function () {
        el.classList.add("hidden");
        try { localStorage.setItem(APPEAL_NOTICE_KEY, stamp || "1"); } catch (e) {}
      };
    }
  }

  /* ===== تحديث حالة VIP من السيرفر من غير إعادة تحميل =====
     اللوحة بتفعّل الاشتراك يدوي، فلازم التطبيق المفتوح يعرف فورًا. */
  var vipRefreshedAt = 0;
  var inboxLoadedAt = 0;

  /* ===== ١٢٠: توفير قراءات السيرفر =====
     كل نداء لـ/api/me أو /api/conversations بيقرا صفوف من D1 (حد يومي على
     مستوى الحساب). فبنقلّل النداءات: فاصل أطول، منع التكرار، وتهدئة تلقائية
     لو السيرفر رجّع خطأ — بدل ما التطبيق يفضل يخبط ورا بعضه. */
  var netHealth = { fails: 0, holdUntil: 0 };
  function netHeld() { return Date.now() < netHealth.holdUntil; }
  function netFail() {
    netHealth.fails = Math.min(5, (netHealth.fails || 0) + 1);
    var wait = Math.min(15 * 60 * 1000, 60 * 1000 * Math.pow(2, netHealth.fails - 1));
    netHealth.holdUntil = Date.now() + wait;
  }
  function netOk() {
    netHealth.fails = 0;
    netHealth.holdUntil = 0;
    /* ١٢٣: أي طلب نجح = السيرفر رجع، فبنبعت اللي كان مستني */
    try { if (C.outbox.count()) replayOutbox(); } catch (e) {}
  }
  var vipTimer = null;

  /* بانر التفعيل: مرة واحدة لكل اشتراك */
  function showVipActivated() {
    var stamp = String(vipUntilMs() || "forever");
    var key = "wanees_vip_notice";
    var seen = "";
    try { seen = localStorage.getItem(key) || ""; } catch (e) {}
    if (seen === stamp) return;
    try { localStorage.setItem(key, stamp); } catch (e) {}
    try { chatNotice("🎉 تهانينا! تم تفعيل «ونيس بلس»"); } catch (e) {}
    try { toast("🎉 تم تفعيل «ونيس بلس»"); } catch (e) {}
  }

  /* ===== كود الدعوة: الكود بتاع المستخدم + مشاركة ===== */
  var myInviteCode = "", myInviteCount = null;

  function inviteShareText(code) {
    return T18("جرّب ونيس — مساعد ذكي يتحدث العربية. استخدم كودي") + " " + code + " " + T18("واحصل على سبعة أيام هدية.");
  }

  function paintInviteCard() {
    var card = $("inviteCard");
    if (!card) return;
    var sess = T.getSession && T.getSession();
    var guest = !sess || (sess.user && sess.user.guest === true);
    var code = String(myInviteCode || (sess && (sess.invite_code || (sess.user && sess.user.invite_code))) || "").toUpperCase();
    if (guest || !code) { card.classList.add("hidden"); return; }
    card.classList.remove("hidden");
    var el = $("inviteCodeText");
    if (el) el.textContent = code;
    var cnt = $("inviteCount");
    if (cnt) cnt.textContent = (myInviteCount && Number(myInviteCount) > 0)
      ? (T18("دعوت") + " " + arNum(Number(myInviteCount)) + " " + T18("من الأصدقاء."))
      : "";
  }

  function shareInvite() {
    var code = String(myInviteCode || "").toUpperCase();
    if (!code) { toast("لم يُضبط الكود بعد. حاول بعد لحظة."); return; }
    var text = inviteShareText(code);
    try {
      if (navigator.share) {
        navigator.share({ title: "Wanees", text: text }).catch(function () {});
        return;
      }
    } catch (e) {}
    try { copyText(text, "اتنسخ نص الدعوة."); } catch (e) { toast(text); }
  }

  function paintVipSurfaces() {
    try { paintVipBadge(); } catch (e) {}
    try { paintVip(); } catch (e) {}
    try { paintVipSheet(); } catch (e) {}
    try { paintDialects(); } catch (e) {}
    try { paintRing(); } catch (e) {}
    try { renderMemory(); } catch (e) {}
    try { fillProfileSummary(); } catch (e) {}
  }

  function refreshVip(force) {
    if (!T.hasBackend() || !T.me) return Promise.resolve(false);
    var sess = T.getSession && T.getSession();
    if (!sess || !sess.token) return Promise.resolve(false);
    /* ١٢٠: نداء واحد كل ٢٠ ثانية للعادي، وكل ٣ دقايق للإجباري،
       ومفيش أي نداء خالص طول فترة التهدئة. */
    var gap = force ? 180000 : 20000;
    if (Date.now() - vipRefreshedAt < gap) return Promise.resolve(false);
    if (netHeld()) return Promise.resolve(false);
    vipRefreshedAt = Date.now();
    return T.me().then(function (j) {
      if (!j) return false;
      var u = j.user || {};
      var before = vipUntilMs() + "|" + (sess.vip === true);
      if (j.vip !== undefined) sess.vip = j.vip === true;
      else if (u.vip !== undefined) sess.vip = u.vip === true;
      if (j.vip_until !== undefined) sess.vip_until = j.vip_until;
      else if (u.vip_until !== undefined) sess.vip_until = u.vip_until;
      if (j.vip_tier !== undefined) sess.vip_tier = j.vip_tier || "";
      else if (u.vip_tier !== undefined) sess.vip_tier = u.vip_tier || "";
      if (j.chat_cap != null) sess.chat_cap = j.chat_cap;
      if (j.chat_day) sess.chat_day = j.chat_day;
      if (j.chat_used != null) sess.chat_used = j.chat_used;
      /* ١١٠: بيانات المستخدم من السيرفر — و«ضيف» كمان.
         العيب القديم: علامة الضيف كانت بتتحفظ مرة وبس، فاللي بدأ ضيف
         وربط جوجل بعدها كان بيفضل ضيف للأبد لحد ما يمسح التخزين. */
      var u0 = sess.user || {};
      if (u && typeof u === "object") {
        sess.user = {
          id: (u.id !== undefined ? u.id : u0.id),
          email: (u.email !== undefined ? u.email : u0.email),
          country: (u.country !== undefined ? u.country : u0.country),
          guest: u0.guest
        };
      }
      var guestFlag = null;
      if (j.guest !== undefined) guestFlag = (j.guest === true);
      else if (u && u.guest !== undefined) guestFlag = (u.guest === true);
      else if (u && u.email) guestFlag = false;
      var wasGuest = sess.guest === true;
      if (guestFlag !== null) {
        sess.guest = guestFlag;
        if (!sess.user) sess.user = {};
        sess.user.guest = guestFlag;
      }
      saveSession(sess);
      if (wasGuest && sess.guest === false) {
        /* بقى حساب مربوط: بنحدّث كارت الحساب والتنبيه فورًا */
        try { maybeNudgeGuest(); } catch (e) {}
        try { if ($("settingsScreen") && $("settingsScreen").classList.contains("open")) fillSettingsForm(); } catch (e) {}
      }
      paintVipSurfaces();
      try { quotaResetIfNewDay(); paintQuota(); } catch (e) {}
      /* شارة الإنبوكس بتتحدّث في نفس الدورة */
      try {
        if (j.unread_messages != null) paintMsgBadge(j.unread_messages);
      } catch (e) {}
      /* الرسائل الجديدة تظهر لو الشاشة مفتوحة */
      try { if (typeof inboxOpen !== "undefined" && inboxOpen && Date.now() - inboxLoadedAt > 60000) loadInbox(); } catch (e) {}
      /* اتفتح الاشتراك الآن؟ بانر مرة واحدة، مربوط بتاريخ الانتهاء */
      try {
        var was = before.indexOf("|") >= 0 ? before : "";
        var wasVip = was.split("|")[1] === "true" || Number(was.split("|")[0]) > Date.now();
        if (!wasVip && vipActive()) showVipActivated();
      } catch (e) {}
      netOk();
      return before !== (vipUntilMs() + "|" + (sess.vip === true));
    }).catch(function (err) { try { netFail(); } catch (e) {} return false; });
  }


  /* «ونيس لايف»: نفس حكاية المكالمة — إطار الدرجة + شارة VIP جنب الاسم */
  function paintLiveVip() {
    var tag = $("liveVipTag"), box = $("liveFrame");
    var tier = "";
    try { if (vipActive()) tier = vipTierNow() || "m"; } catch (e) {}
    if (tag) tag.classList.toggle("hidden", !tier);
    if (box) {
      if (!tier) { box.innerHTML = ""; box.classList.remove("on"); }
      else {
        try { box.innerHTML = window.WaneesFrames.svg(tier); } catch (e2) { box.innerHTML = ""; }
        box.classList.add("on");
      }
    }
  }

  /* ==========================================================
     ١٠٢: السيرفر — إشعارات push + مواعيد
     ========================================================== */
  function apiUrl(path) {
    var b = "";
    try { b = T.backend ? T.backend() : ""; } catch (e) { b = ""; }
    if (!b) return "";
    return String(b).replace(/\/+$/, "") + path;
  }
  function apiToken() {
    var sess = null;
    try { sess = T.getSession ? T.getSession() : null; } catch (e) { sess = null; }
    return (sess && sess.token) || "";
  }
  function apiGet(path) {
    var url = apiUrl(path), tok = apiToken();
    if (!url || !tok) return Promise.resolve(null);
    return fetch(url, { headers: { Authorization: "Bearer " + tok } })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function apiPost(path, body) {
    var url = apiUrl(path), tok = apiToken();
    if (!url || !tok) return Promise.resolve(null);
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
      body: JSON.stringify(body || {})
    }).then(function (r) { return r.ok ? r.json().catch(function () { return {}; }) : null; })
      .catch(function () { return null; });
  }

  function isIOS() {
    var ua = String(navigator.userAgent || "");
    if (/iP(hone|ad|od)/.test(ua)) return true;
    return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  }
  function isStandalone() {
    try { if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true; } catch (e) {}
    return navigator.standalone === true;
  }
  function pushSupported() {
    return !!(window.Notification && navigator.serviceWorker && window.PushManager);
  }
  function b64ToU8(base64) {
    var pad = "=".repeat((4 - (base64.length % 4)) % 4);
    var b64 = (base64 + pad).replace(/-/g, "+").replace(/_/g, "/");
    var raw = atob(b64), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  /* ===== ١٠٣: مسار الإشعارات — زر واضح، محاولة تانية، وسبب الفشل في وضع التطوير =====
     ليه الزر: طلب الإذن لازم يحصل بدوسة من المستخدم نفسه. طلب تلقائي في الخلفية
     بيترفض أو بيتجاهله المتصفح، ووقتها مفيش اشتراك خالص — وده اللي كان بيحصل. */
  var pushTried = false, pushBusy = false, pushErr = "", pushState = "idle";
  var PUSH_ON_KEY = "wanees_push_on";

  function devMode() {
    try { return /[?&]dev=1/.test(location.search); } catch (e) { return false; }
  }
  function pushLog() {
    if (!devMode()) return;
    try { console.log.apply(console, ["[push]"].concat([].slice.call(arguments))); } catch (e) {}
  }
  function permOf() {
    try { return Notification.permission || "default"; } catch (e) { return "denied"; }
  }
  function pushOn() {
    if (pushTried && pushState !== "failed") return true;
    try { return localStorage.getItem(PUSH_ON_KEY) === "1"; } catch (e) { return false; }
  }
  function showPushHint() {
    var el = $("pushHint");
    if (el) el.classList.remove("hidden");
  }
  function paintPushUI() {
    var btn = $("pushBtn"), st = $("pushState"), dv = $("pushDev");
    if (!btn || !st) return;
    var tok = "";
    try { tok = apiToken(); } catch (e) { tok = ""; }
    var supported = pushSupported();
    var perm = permOf();
    var show = false, label = "تفعيل الإشعارات", text = "";

    if (!tok) { show = false; text = ""; }
    else if (!supported) { show = false; text = "متصفحك لا يدعم الإشعارات."; }
    else if (isIOS() && !isStandalone()) { show = false; text = ""; showPushHint(); }
    else if (perm === "denied") { show = false; text = "الإشعارات مقفولة من إعدادات المتصفح. افتح إعدادات الموقع واسمح بالإشعارات."; }
    else if (perm === "granted" && pushOn()) { show = false; text = "الإشعارات مفعّلة على هذا الجهاز."; }
    else {
      show = true;
      if (pushState === "failed") label = "حاول مرة أخرى";
    }

    if (show) { btn.textContent = label; btn.classList.remove("hidden"); }
    else btn.classList.add("hidden");
    if (text) { st.textContent = text; st.classList.remove("hidden"); }
    else { st.textContent = ""; st.classList.add("hidden"); }

    if (dv) {
      if (devMode() && pushErr) { dv.textContent = "سبب الفشل: " + pushErr; dv.classList.remove("hidden"); }
      else { dv.textContent = ""; dv.classList.add("hidden"); }
    }
    pushLog("ui", { show: show, state: pushState, perm: perm, err: pushErr });
  }
  /* مفتاح الاشتراك الحالي لازم يكون نفس مفتاح السيرفر — لو مختلف، الاشتراك بايظ */
  function sameKey(sub, u8) {
    try {
      var cur = sub && sub.options && sub.options.applicationServerKey;
      if (!cur) return false;
      var a = new Uint8Array(cur);
      if (a.length !== u8.length) return false;
      for (var i = 0; i < a.length; i++) { if (a[i] !== u8[i]) return false; }
      return true;
    } catch (e) { return false; }
  }
  function pushFail(reason) {
    pushBusy = false; pushTried = false;
    pushErr = String(reason || "unknown");
    pushState = "failed";
    pushLog("FAIL:", pushErr);
    try { localStorage.setItem(PUSH_ON_KEY, "0"); } catch (e) {}
    paintPushUI();
    return false;
  }
  /* ===== ١٠٥: مزامنة الاشتراك مع السيرفر =====
     كل اشتراك جديد (أو قديم موجود) لازم يتبعت للسيرفر. من غير كده السيرفر
     بيفضل شايل endpoint ميت وFCM يقبل الرسالة ويرميها. */
  var pushSync = { tail: "", ok: null, at: 0 };
  var syncBusy = false, syncLastAt = 0, syncLastTail = "";
  try {
    var _ps = JSON.parse(localStorage.getItem("wanees_push_sync") || "null");
    if (_ps && typeof _ps === "object") {
      pushSync = { tail: _ps.tail || "", ok: (_ps.ok === true ? true : (_ps.ok === false ? false : null)), at: Number(_ps.at) || 0 };
    }
  } catch (e0) {}
  function endpointTail(ep) { return String(ep || "").slice(-8); }
  function saveSync(o) {
    pushSync = o;
    try { localStorage.setItem("wanees_push_sync", JSON.stringify(o)); } catch (e) {}
  }
  /* بيبعت الاشتراك للسيرفر — نجاح الكود 2xx وبس، مفيش أي قراءة من الرد */
  function postSubscription(sub) {
    if (!sub || !sub.endpoint) return Promise.resolve(false);
    var j = {};
    try { j = sub.toJSON ? sub.toJSON() : {}; } catch (e) { j = {}; }
    var body = { endpoint: sub.endpoint, keys: (j && j.keys) || {} };
    pushLog("POST /api/push/subscribe — tail:", endpointTail(sub.endpoint));
    return apiPost("/api/push/subscribe", body).then(function (res) {
      if (res === null) {
        saveSync({ tail: endpointTail(sub.endpoint), ok: false, at: Date.now() });
        pushState = "failed"; pushErr = "POST /api/push/subscribe failed (non-2xx)";
        try { localStorage.setItem(PUSH_ON_KEY, "0"); } catch (e) {}
        pushLog("POST failed (non-2xx)");
        paintPushUI();
        return false;
      }
      pushBusy = false; pushTried = true; pushState = "on"; pushErr = "";
      saveSync({ tail: endpointTail(sub.endpoint), ok: true, at: Date.now() });
      try { localStorage.setItem(PUSH_ON_KEY, "1"); } catch (e) {}
      pushLog("POST ok — subscription registered on the server");
      paintPushUI();
      return true;
    }).catch(function (e) {
      saveSync({ tail: endpointTail(sub.endpoint), ok: false, at: Date.now() });
      pushState = "failed"; pushErr = "POST threw: " + (e && e.message);
      try { localStorage.setItem(PUSH_ON_KEY, "0"); } catch (e2) {}
      pushLog("POST threw:", e && e.message);
      paintPushUI();
      return false;
    });
  }
  /* اشتراك قديم بمفتاح مختلف: بنبلّغ السيرفر بيه الأول، وبعدين بنفكّه */
  function dropStaleSubscription(sub) {
    var ep = sub && sub.endpoint;
    pushLog("stale subscription — tail:", endpointTail(ep));
    return apiPost("/api/push/unsubscribe", { endpoint: ep }).catch(function () { return null; }).then(function () {
      return sub.unsubscribe().catch(function () {});
    }).then(function () {
      saveSync({ tail: endpointTail(ep), ok: false, at: Date.now() });
      return null;
    });
  }
  /* في كل فتح للتطبيق: لو فيه اشتراك موجود، ابعته للسيرفر تاني (idempotent) */
  function syncPushExisting() {
    if (!pushSupported()) return Promise.resolve(false);
    if (!apiToken()) return Promise.resolve(false);
    if (syncBusy) return Promise.resolve(false);
    syncBusy = true;
    return navigator.serviceWorker.ready.then(function (reg) {
      if (!reg || !reg.pushManager) { syncBusy = false; return false; }
      return reg.pushManager.getSubscription().then(function (sub) {
        if (!sub || !sub.endpoint) { syncBusy = false; pushLog("sync: no subscription on this device"); return false; }
        syncLastTail = endpointTail(sub.endpoint);
        /* لو نفس الاشتراك اتسجل على السيرفر من دقايق في نفس الفتح، مش بنكرر */
        if (pushSync.ok === true && pushSync.tail === syncLastTail && (Date.now() - pushSync.at) < 60000) {
          syncBusy = false;
          pushLog("sync: already registered this session — skipped");
          return true;
        }
        pushLog("sync: sending existing subscription — tail:", syncLastTail);
        return postSubscription(sub).then(function (ok) {
          syncBusy = false; syncLastAt = Date.now();
          return ok;
        });
      });
    }).catch(function (e) {
      syncBusy = false;
      pushLog("sync failed:", e && e.message);
      return false;
    });
  }

  /* ask=true بيتنادى من دوسة المستخدم على الزر بس */
  function ensurePush(ask) {
    pushLog("start", { ask: !!ask, perm: permOf(), supported: pushSupported(), busy: pushBusy, tried: pushTried });
    if (!pushSupported()) return Promise.resolve(pushFail("this browser has no Notification/PushManager"));
    if (pushBusy) return Promise.resolve(false);
    if (pushTried && pushState !== "failed") return Promise.resolve(true);
    if (!apiToken()) return Promise.resolve(false);
    if (isIOS() && !isStandalone()) { showPushHint(); paintPushUI(); return Promise.resolve(false); }

    var perm = permOf();
    if (perm === "denied") return Promise.resolve(pushFail("permission is denied in browser settings"));

    pushBusy = true;
    var askNow;
    if (perm === "granted") { pushLog("permission already granted"); askNow = Promise.resolve("granted"); }
    else if (ask) { pushLog("requestPermission() …"); askNow = Promise.resolve().then(function () { return Notification.requestPermission(); }); }
    else { pushBusy = false; pushLog("no permission yet and no user tap — waiting for the button"); paintPushUI(); return Promise.resolve(false); }

    return askNow.then(function (p) {
      pushLog("permission result:", p);
      if (p !== "granted") {
        if (p === "denied") return pushFail("permission was denied");
        return pushFail("permission not granted (" + p + ")");
      }
      return apiGet("/api/push/key").then(function (k) {
        var key = k && k.publicKey;
        pushLog("publicKey:", key ? ("len " + String(key).length + " " + String(key).slice(0, 10) + "…") : "MISSING");
        if (!key) throw new Error("GET /api/push/key returned no publicKey");
        var u8 = b64ToU8(String(key));
        pushLog("key bytes:", u8.length);
        return navigator.serviceWorker.ready.then(function (reg) {
          pushLog("serviceWorker.ready, pushManager:", !!(reg && reg.pushManager));
          if (!reg || !reg.pushManager) throw new Error("registration has no pushManager");
          return reg.pushManager.getSubscription().then(function (sub) {
            if (sub && sameKey(sub, u8)) { pushLog("existing subscription matches the server key — reused"); return sub; }
            if (sub) { pushLog("existing subscription has a different key — dropping it"); return dropStaleSubscription(sub); }
            return null;
          }).then(function (sub) {
            if (sub) return sub;
            pushLog("pushManager.subscribe() …");
            return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8 });
          });
        });
      }).then(function (sub) {
        if (!sub) throw new Error("subscribe() returned nothing");
        pushLog("subscribed — tail:", endpointTail(sub.endpoint));
        /* كل اشتراك ناجح بيتبعت للسيرفر على طول، حتى لو كان موجود من قبل */
        return postSubscription(sub).then(function (ok) {
          if (!ok) throw new Error("POST /api/push/subscribe failed (non-2xx)");
          return true;
        });
      });
    }).catch(function (e) {
      var msg = e ? ((e.name ? e.name + ": " : "") + (e.message || "")) : "unknown error";
      return pushFail(msg);
    });
  }
  /* ===== ١٠٤: كارت تشخيص الإشعارات — بيتبني مع ?dev=1 بس =====
     عشان أي حد يقدر يبعت صورة واحدة وأنا أعرف: إذن الإشعارات، والـSW،
     والاشتراك، وطول الـendpoint، وآخر خطأ. وفي زر إشعار تجريبي محلي. */
  function paintDiag() {
    var card = $("diagCard");
    if (!card) return;
    if (!devMode()) { card.classList.add("hidden"); card.innerHTML = ""; return; }
    card.classList.remove("hidden");
    var rows = [];
    function row(k, v, cls) {
      rows.push('<div class="diag-row"><span class="diag-k">' + k + '</span><span class="diag-v ' + (cls || "") + '">' + String(v) + '</span></div>');
    }
    var perm = permOf();
    row("build", BUILD);
    row("notification.permission", perm, perm === "granted" ? "diag-ok" : "diag-bad");
    row("push supported", pushSupported() ? "yes" : "no", pushSupported() ? "diag-ok" : "diag-bad");
    row("ios / standalone", (isIOS() ? "ios" : "no") + " / " + (isStandalone() ? "standalone" : "browser"));
    row("pushState", pushState, pushState === "on" ? "diag-ok" : (pushState === "failed" ? "diag-bad" : ""));
    row("pushErr", pushErr || "-");
    row("localStorage push_on", (function () { try { return localStorage.getItem(PUSH_ON_KEY) || "-"; } catch (e) { return "?"; } })());
    row("last sync tail", pushSync.tail || "-", pushSync.tail ? "" : "");
    row("last sync ok", pushSync.ok === null ? "-" : (pushSync.ok ? "yes" : "no"), pushSync.ok === true ? "diag-ok" : (pushSync.ok === false ? "diag-bad" : ""));
    row("last sync at", pushSync.at ? new Date(pushSync.at).toLocaleTimeString(uiLoc()) : "-");
    card.innerHTML = '<h3>تشخيص الإشعارات</h3>' +
      '<div class="diag-list" id="diagBase">' + rows.join("") + '</div>' +
      '<div class="diag-list" id="diagPushLog"></div>' +
      '<div class="diag-list" id="diagLive"></div>' +
      '<button class="primary-btn push-btn" id="diagDirectBtn" type="button">إشعار من غير سيرفر</button>' +
      '<p class="hint" id="diagDirectNote"></p>' +
      '<button class="primary-btn push-btn" id="diagTestBtn" type="button">إشعار تجريبي</button>' +
      '<p class="hint" id="diagTestNote"></p>';

    var live = $("diagLive");
    function lrow(k, v, cls) {
      if (!live) return;
      live.insertAdjacentHTML("beforeend", '<div class="diag-row"><span class="diag-k">' + k + '</span><span class="diag-v ' + (cls || "") + '">' + String(v) + '</span></div>');
    }
    try {
      if (!navigator.serviceWorker || !navigator.serviceWorker.getRegistration) {
        lrow("serviceWorker", "not available", "diag-bad");
      } else {
        lrow("controller", navigator.serviceWorker.controller ? "active" : "none (first load)", navigator.serviceWorker.controller ? "diag-ok" : "diag-bad");
        navigator.serviceWorker.getRegistration().then(function (reg) {
          if (!reg) { lrow("registration", "none", "diag-bad"); return; }
          lrow("registration.scope", reg.scope);
          lrow("active script", (reg.active && reg.active.scriptURL) || "none");
          lrow("waiting", reg.waiting ? "yes (update pending)" : "no");
          if (!reg.pushManager) { lrow("pushManager", "missing", "diag-bad"); return; }
          reg.pushManager.getSubscription().then(function (sub) {
            if (!sub) { lrow("subscription", "none", "diag-bad"); return; }
            var host = "";
            try { host = new URL(sub.endpoint).host; } catch (e) { host = "?"; }
            lrow("subscription", "yes", "diag-ok");
            lrow("endpoint host", host);
            lrow("endpoint length", String(sub.endpoint || "").length);
            lrow("endpoint tail", String(sub.endpoint || "").slice(-8));
            try {
              var cur = sub.options && sub.options.applicationServerKey;
              lrow("sub key bytes", cur ? String(new Uint8Array(cur).length) : "none");
            } catch (e2) { lrow("sub key bytes", "?"); }
          }).catch(function (e) { lrow("subscription", "error: " + (e && e.message), "diag-bad"); });
        }).catch(function (e) { lrow("registration", "error: " + (e && e.message), "diag-bad"); });
      }
    } catch (e) { lrow("sw check", "error: " + (e && e.message), "diag-bad"); }

    /* ١٠٦: اسم كاش الـSW + آخر push وصل + نتيجة العرض — من Cache Storage */
    var plog = $("diagPushLog");
    function prow(k, v, cls) {
      if (!plog) return;
      plog.insertAdjacentHTML("beforeend", '<div class="diag-row"><span class="diag-k">' + k + '</span><span class="diag-v ' + (cls || "") + '">' + String(v) + '</span></div>');
    }
    function agoText(ms) {
      var d = Date.now() - ms;
      if (!ms) return "-";
      if (d < 0) d = 0;
      var n2 = function (v) { try { return Number(v).toLocaleString(uiLoc()); } catch (e) { return String(v); } };
      var s2 = Math.round(d / 1000);
      if (s2 < 60) return "قبل " + n2(s2) + " ثانية";
      var m2 = Math.round(s2 / 60);
      if (m2 < 60) return "قبل " + n2(m2) + " دقيقة";
      var h2 = Math.round(m2 / 60);
      if (h2 < 24) return "قبل " + n2(h2) + " ساعة";
      return "قبل " + n2(Math.round(h2 / 24)) + " يوم";
    }
    try {
      if (window.caches && caches.keys) {
        caches.keys().then(function (keys) {
          var shells = (keys || []).filter(function (k) { return k !== "wanees-pushlog"; });
          prow("SW cache", shells.length ? shells.join(", ") : "none", shells.length ? "" : "diag-bad");
          prow("SW cache (build)", shells.indexOf("wanees-v" + BUILD) >= 0 ? "current" : "OLD — التطبيق شغال بنسخة قديمة", shells.indexOf("wanees-v" + BUILD) >= 0 ? "diag-ok" : "diag-bad");
        }).catch(function () { prow("SW cache", "error", "diag-bad"); });
      } else { prow("SW cache", "caches API missing", "diag-bad"); }
      if (window.caches && caches.open) {
        caches.open("wanees-pushlog").then(function (c) {
          return c.match("./__wanees_push_log");
        }).then(function (res) {
          if (!res) { prow("آخر push وصل", "لا شيء", "diag-bad"); prow("آخر عرض إشعار", "لا شيء", "diag-bad"); return; }
          return res.json().then(function (o) {
            o = o || {};
            if (o.at) prow("آخر push وصل", new Date(o.at).toLocaleTimeString(uiLoc()) + " (" + agoText(o.at) + ")", "diag-ok");
            else prow("آخر push وصل", "لا شيء", "diag-bad");
            if (o.ok === true) prow("آخر عرض إشعار", "resolved", "diag-ok");
            else if (o.ok === false) prow("آخر عرض إشعار", "rejected: " + (o.err || "?"), "diag-bad");
            else prow("آخر عرض إشعار", "لم يكتمل بعد (وصل الـpush والعرض لم ينتهِ)", "diag-bad");
            if (o.title) prow("آخر عنوان", o.title);
          });
        }).catch(function (e) { prow("آخر push وصل", "error: " + (e && e.message), "diag-bad"); });
      }
    } catch (e) { prow("push log", "error: " + (e && e.message), "diag-bad"); }

    /* زر الإشعار المباشر: showNotification من الصفحة نفسها، مفيش push خالص */
    var db = $("diagDirectBtn"), dnote = $("diagDirectNote");
    if (db) db.addEventListener("click", function () {
      if (dnote) dnote.textContent = "جارٍ الإرسال…";
      var t0 = Date.now();
      try {
        navigator.serviceWorker.ready.then(function (reg) {
          if (!reg || !reg.showNotification) { if (dnote) dnote.textContent = "لا يوجد registration أو showNotification"; return; }
          reg.showNotification("ونيس", {
            body: "إشعار مباشر من غير سيرفر — اختبار العرض.",
            tag: "wanees-direct",
            icon: "icons/icon-192.png",
            badge: "icons/icon-192.png",
            data: { url: "./" }
          }).then(function () {
            if (dnote) dnote.textContent = "resolved ✓ (" + (Date.now() - t0) + "ms) — إن لم يظهر على الشاشة فالمشكلة في إعدادات إشعارات كروم أو النظام.";
          }).catch(function (e) {
            if (dnote) dnote.textContent = "rejected: " + ((e && e.name ? e.name + ": " : "") + (e && e.message || e));
          });
        }).catch(function (e) {
          if (dnote) dnote.textContent = "serviceWorker.ready failed: " + (e && e.message);
        });
      } catch (e) { if (dnote) dnote.textContent = "error: " + (e && e.message); }
    });

    var tb = $("diagTestBtn"), note = $("diagTestNote");
    if (tb) tb.addEventListener("click", function () {
      notifyFromSW("ونيس", "إشعار تجريبي — إن ظهر فالعرض يعمل.", "wanees-test");
      if (note) note.textContent = "أُرسل — إن لم يظهر فالإذن أو إعدادات النظام تمنعه.";
    });
  }

  function bindPushBtn() {
    var btn = $("pushBtn");
    if (!btn || btn.dataset.bound === "1") return;
    btn.dataset.bound = "1";
    btn.addEventListener("click", function () {
      btn.disabled = true;
      pushLog("button tapped");
      ensurePush(true).then(function () { btn.disabled = false; paintPushUI(); })
        .catch(function () { btn.disabled = false; paintPushUI(); });
    });
  }
  var apptsLoaded = false;
  function apptTimeText(ms) {
    if (!ms || isNaN(ms)) return "";
    try {
      return new Date(ms).toLocaleString(uiLoc(), { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
    } catch (e) { return new Date(ms).toString(); }
  }
  function apptMsOf(a) {
    var v = a && (a.at_ms || a.atMs || a.ts_ms || a.when_ms || a.at);
    if (!v) return 0;
    if (typeof v === "number") return v < 1e12 ? v * 1000 : v;
    var n = Date.parse(v);
    return isNaN(n) ? 0 : n;
  }
  function apptNameOf(a) {
    return String((a && (a.title || a.name || a.text || a.label)) || "").trim();
  }
  function paintAppointments(list) {
    var box = $("apptsList"), empty = $("apptsEmpty");
    if (!box) return;
    box.innerHTML = "";
    var arr = Array.isArray(list) ? list : [];
    if (empty) empty.classList.toggle("hidden", arr.length > 0);
    for (var i = 0; i < arr.length; i++) {
      (function (a) {
        var row = document.createElement("div");
        row.className = "appt-row";
        var main = document.createElement("div");
        main.className = "appt-main";
        var nm = document.createElement("span");
        nm.className = "appt-name";
        nm.textContent = apptNameOf(a) || "موعد";
        var wh = document.createElement("span");
        wh.className = "appt-when";
        wh.textContent = apptTimeText(apptMsOf(a));
        main.appendChild(nm);
        if (wh.textContent) main.appendChild(wh);
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "appt-cancel";
        btn.textContent = "إلغاء";
        btn.addEventListener("click", function () {
          btn.disabled = true;
          apiPost("/api/appointments/cancel", { id: a.id }).then(function (res) {
            if (res === null) { btn.disabled = false; toast("تعذر الإلغاء الآن. حاول مرة أخرى."); return; }
            toast("تم إلغاء الموعد.");
            loadAppointments();
          });
        });
        row.appendChild(main);
        row.appendChild(btn);
        box.appendChild(row);
      })(arr[i]);
    }
  }
  function loadAppointments(askPush) {
    return apiGet("/api/appointments").then(function (res) {
      var list = [];
      if (Array.isArray(res)) list = res;
      else if (res && Array.isArray(res.appointments)) list = res.appointments;
      paintAppointments(list);
      apptsLoaded = true;
      /* ١٠٣: مفيش طلب إذن تلقائي — الاشتراك بيتم لو الإذن متاح أصلًا،
         والطلب بيحصل من زر «تفعيل الإشعارات» بدوسة المستخدم. */
      try { ensurePush(false); } catch (e) {}
      try { paintPushUI(); } catch (e2) {}
      return list;
    });
  }
  /* التذكيرات المستحقة: بنسأل السيرفر عند فتح التطبيق ونشغّل الرنة */
  function checkDueAppointments() {
    var since = 0;
    try { since = Number(localStorage.getItem("wanees_due_since") || 0) || 0; } catch (e) { since = 0; }
    if (!since) since = Date.now() - 6 * 3600 * 1000;
    return apiGet("/api/appointments?due=1&since=" + encodeURIComponent(String(since))).then(function (res) {
      var list = Array.isArray(res) ? res : ((res && Array.isArray(res.appointments)) ? res.appointments : []);
      try { localStorage.setItem("wanees_due_since", String(Date.now())); } catch (e2) {}
      if (list.length && !ringItem) {
        var a = list[0];
        var item = { text: apptNameOf(a) || "موعدك الآن", id: "srv-" + (a.id || Date.now()) };
        if (typeof ringVipOk === "function" && ringVipOk()) showRing(item);
        else notifyFromSW(appName(), item.text, "wanees-due");
      }
      return list;
    }).catch(function () { return []; });
  }

  /* ===== إطار الأفاتار: ٣ درجات =====
     حلقة ذهبية حوالين صورة ونيس في الهيدر — SVG أصلي.
     شهر: حلقة مزدوجة + حبيبات · ٦ شهور: + تاج وأجنحة وجواهر ·
     سنة: + أجنحة كاملة وتاج بجواهر وياقوت وتوهج أقوى ولمعة بتلف. */
  /* المولّد نفسه في assets/frames.js (window.WaneesFrames) */
  /* مدة الباقة اللي بتظهر جنب «Wanees VIP» على الرِبون وفي شاشة المكالمة.
     المصدر: vip_plan/vip_days من السيرفر لو موجودين، وإلا من درجة vip_tier.
     (درجة q واحدة للـ٣ و٦ شهور — التمييز بينهم محتاج vip_plan من السيرفر) */
  function vipPlanLabel() {
    try { if (!vipActive()) return ""; } catch (e) { return ""; }
    var en = false;
    try { en = window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en"; } catch (e2) {}
    var sess = (T.getSession && T.getSession()) || {};
    var u = sess.user || {};
    var raw = String(sess.vip_plan || u.vip_plan || sess.vip_days || u.vip_days || "").toLowerCase();
    var days = parseInt(raw, 10);
    var key = "";
    if (raw === "m1" || raw === "1m" || days === 30) key = "m1";
    else if (raw === "m3" || raw === "3m" || days === 90) key = "m3";
    else if (raw === "m6" || raw === "6m" || days === 180) key = "m6";
    else if (raw === "y1" || raw === "1y" || days === 365 || days === 366) key = "y1";
    else {
      var t = vipTierNow();
      key = t === "y" ? "y1" : (t === "h" ? "m6" : (t === "q" ? "m3" : "m1"));
    }
    if (en) return key === "y1" ? "1 year" : (key === "m6" ? "6 months" : (key === "m3" ? "3 months" : "1 month"));
    return key === "y1" ? "سنة" : (key === "m6" ? "٦ شهور" : (key === "m3" ? "٣ شهور" : "شهر"));
  }

  function vipFrameSvg(tier) {
    /* صدام رفض مدة الباقة جنب الاسم: «كلمة VIP على حسب الإطار كفاية».
       الرِبون رجع «Wanees VIP» بس — والإطار نفسه هو اللي بيفرّق. */
    try { return window.WaneesFrames.svg(tier); } catch (e) { return ""; }
  }

  /* شاشة المكالمة: الاسم + المدة تحت صورة الطرف التاني */
  /* شاشة المكالمة: شارة صغيرة جنب الاسم «VIP · ٦ شهور» + إطار المدة حوالين الصورة.
     الهيدر نفسه (الرِبون) بيفضل «Wanees VIP» بس — قرار صدام ٣٠ ديسمبر. */
  function paintCallVip() {
    /* شارة «VIP» صغيرة جنب الاسم + إطار الدرجة حوالين الصورة.
       مفيش مدة في أي مكان — قرار صدام ٣٠ ديسمبر. */
    var el = $("callVipTag"), box = $("callFrame");
    var tier = "";
    try { if (vipActive()) tier = vipTierNow() || "m"; } catch (e) {}
    if (el) {
      if (!tier) { el.classList.add("hidden"); el.textContent = ""; }
      else { el.textContent = "بلس"; el.classList.remove("hidden"); }
    }
    if (box) {
      if (!tier) { box.innerHTML = ""; box.classList.remove("on"); }
      else {
        try { box.innerHTML = window.WaneesFrames.svg(tier); } catch (e2) { box.innerHTML = ""; }
        box.classList.add("on");
      }
    }
  }

  function paintVipFrame() {
    var box = $("vipFrame");
    if (!box) return;
    var t = "";
    try { if (vipActive()) t = vipTierNow() || "m"; } catch (e) { t = ""; }
    var avBtn = $("avatarBtn");
    if (!t) {
      box.classList.remove("on");
      if (box.firstChild) box.innerHTML = "";
      box.setAttribute("data-tier", "");
      if (avBtn) avBtn.classList.remove("has-frame");
      return;
    }
    if (avBtn) avBtn.classList.add("has-frame");
    if (box.getAttribute("data-tier") === t && box.firstChild) return;
    box.setAttribute("data-tier", t);
    box.innerHTML = vipFrameSvg(t);
    try { paintCallVip(); } catch (e) {}
    try { paintLiveVip(); } catch (e) {}
    box.classList.add("on");
  }

  function paintVipBadge() {
    var on = false;
    try { on = vipActive(); } catch (e) { on = false; }
    var brand = $("brandName");
    if (brand) {
      var old = brand.querySelector(".vip-mark");
      if (old && old.parentNode) old.parentNode.removeChild(old);
      if (on) brand.insertAdjacentHTML("beforeend", vipBadgeHtml());
    }
    var mail = $("accountEmail");
    if (mail) {
      var old2 = mail.querySelector(".vip-mark");
      if (old2 && old2.parentNode) old2.parentNode.removeChild(old2);
      if (on) mail.insertAdjacentHTML("beforeend", vipBadgeHtml());
    }
    try { paintVipFrame(); } catch (e) {}
  }

  /* ===== كوتة الرسايل: ٣٠ في اليوم لغير المشتركين ===== */
  var QUOTA_KEY = "wanees_quota";

  function quotaToday() {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit"
      }).format(new Date());
    } catch (e) {
      var d = new Date();
      return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
    }
  }

  /* العداد: السيرفر هو المرجع. chat_used بييجي مع كل دخول،
     وchat_day هو يوم الكوتة بتاع السيرفر (مش بالضرورة نص الليل بتوقيتنا). */
  function quotaDayKey() {
    var sess = T.getSession && T.getSession();
    var sday = sess && sess.chat_day ? String(sess.chat_day) : "";
    return sday || quotaToday();
  }

  function quotaResetIfNewDay() {
    var sess = T.getSession && T.getSession();
    if (!sess) return;
    var key = quotaDayKey();
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(QUOTA_KEY) || "null"); } catch (e) { saved = null; }
    if (sess.chat_used != null) {
      /* السيرفر عارف الرقم الصح: هو الأول */
      sess.usage = sess.usage || {};
      sess.usage.chat = Math.max(0, Number(sess.chat_used) || 0);
      try { localStorage.setItem(QUOTA_KEY, JSON.stringify({ day: key, used: sess.usage.chat })); } catch (e) {}
      return;
    }
    if (saved && saved.day === key) {
      sess.usage = sess.usage || {};
      if (sess.usage.chat == null) sess.usage.chat = Math.max(0, Number(saved.used) || 0);
      return;
    }
    /* يوم جديد من غير رقم من السيرفر: نبدأ من صفر */
    sess.usage = sess.usage || {};
    sess.usage.chat = 0;
    try { localStorage.setItem(QUOTA_KEY, JSON.stringify({ day: key, used: 0 })); } catch (e) {}
    saveSession(sess);
  }

  function quotaInfo() {
    if (vipActive()) return null;
    var sess = T.getSession && T.getSession();
    if (!sess) return null;
    /* chat_cap هو رقم السيرفر للشات. caps.chat حاجة تانية (سقف عام) ومش بتاعة العداد. */
    var cap = Number(sess.chat_cap);
    if (!isFinite(cap) || cap <= 0) return null;
    var used = 0;
    if (sess.usage && sess.usage.chat != null) used = Number(sess.usage.chat);
    else if (sess.chat_used != null) used = Number(sess.chat_used);
    else if (sess.user && sess.user.chat_used != null) used = Number(sess.user.chat_used);
    if (!isFinite(used) || used < 0) used = 0;
    used = Math.min(cap, used);
    return { cap: cap, used: used, left: Math.max(0, cap - used) };
  }

  function quotaSave(used) {
    var n = Math.max(0, Number(used) || 0);
    var sess = T.getSession && T.getSession();
    if (sess) {
      sess.usage = sess.usage || {};
      sess.usage.chat = n;
      saveSession(sess);
    }
    try { localStorage.setItem(QUOTA_KEY, JSON.stringify({ day: quotaDayKey(), used: n })); } catch (e) {}
  }

  function setComposerBlocked(on) {
    if (!els.input || !els.sendBtn) return;
    els.input.disabled = !!on;
    els.sendBtn.disabled = !!on;
    try {
      /* t() بقت بتعتمد على اللغة الحالية: عربي في العربي وإنجليزي في الإنجليزي */
      var T18 = (window.WaneesI18n && window.WaneesI18n.t) || null;
      var phOn = "انتهت رسائل اليوم", phOff = "اكتب ما يشغل بالك...";
      if (T18) { phOn = T18(phOn) || phOn; phOff = T18(phOff) || phOff; }
      els.input.setAttribute("placeholder", on ? phOn : phOff);
    } catch (e) {}
  }

  /* رسالة الحد تظهر مرة واحدة في اليوم، وأي رسالة بعدها تتجاهل بهدوء */
  function quotaNoticeShown(set) {
    var key = "wanees_quota_notice";
    var day = quotaDayKey();
    var cur = "";
    try { cur = localStorage.getItem(key) || ""; } catch (e) {}
    if (set === true) { try { localStorage.setItem(key, day); } catch (e) {} return true; }
    if (set === false) { try { localStorage.removeItem(key); } catch (e) {} return false; }
    return cur === day;
  }

  function paintQuota() {
    var el = $("quotaNote");
    if (!el) return;
    var q = quotaInfo();
    if (!q) {
      el.classList.add("hidden");
      el.classList.remove("off");
      setComposerBlocked(false);
      return;
    }
    el.classList.remove("hidden");
    var en = false;
    try { en = window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en"; } catch (e) {}
    if (q.left > 0) {
      el.classList.remove("off");
      el.textContent = en
        ? (q.left + (q.left === 1 ? " message left today" : " messages left today"))
        : ("فاضل " + arNum(q.left) + " " + plural(q.left, "رسالة", "رسالتين", "رسايل") + " النهاردة");
      setComposerBlocked(false);
    } else {
      el.classList.add("off");
      el.textContent = en ? "You're out of messages today." : "انتهت رسائل اليوم.";
      setComposerBlocked(true);
    }
  }

  function vipDateText(ms) {
    try {
      return new Intl.DateTimeFormat(uiLoc(), { day: "numeric", month: "long", year: "numeric" }).format(new Date(ms));
    } catch (e) { return new Date(ms).toLocaleDateString(); }
  }

  function vipWaLink() {
    var plan = VIP_PLANS[vipPlan] || VIP_PLANS.m;
    var sess = T.getSession && T.getSession();
    var email = (sess && sess.user && sess.user.email) || "";
    var p = loadProfile() || {};
    var name = (p && p.name) || (state.settings && state.settings.name) || "";
    var lines = [
      "أرغب في الاشتراك في ونيس بلس.",
      "الباقة: " + plan.wa,
      name ? ("الاسم: " + name) : "",
      email ? ("الإيميل: " + email) : "الحساب: ضيف (هبعت صورة التحويل)",
      "مرفق صورة التحويل على فودافون كاش."
    ].filter(Boolean);
    return "https://wa.me/" + WA_SUPPORT + "?text=" + encodeURIComponent(lines.join("\n"));
  }

  /* ================= شيت VIP =================
     بيتفتح من أي شارة VIP. مشترك: المميزات والمدة. غير مشترك: الباقات والدفع. */
  var vipSheetOpen = false;

  function vipPlanLine(key) {
    var P = VIP_PLANS[key];
    return P ? (P.name + " — " + P.price) : "";
  }

  function vipWaLinkFor(key) {
    var plan = VIP_PLANS[key] || VIP_PLANS.m;
    var sess = T.getSession && T.getSession();
    var email = (sess && sess.user && sess.user.email) || "";
    var p = loadProfile() || {};
    var name = (p && p.name) || (state.settings && state.settings.name) || "";
    var lines = [
      T18("أرغب في الاشتراك في ونيس بلس."),
      T18("الباقة") + ": " + plan.wa,
      name ? (T18("الاسم") + ": " + name) : "",
      email ? (T18("البريد الإلكتروني") + ": " + email) : T18("الحساب: ضيف (هبعت صورة التحويل)"),
      T18("مرفق صورة التحويل على فودافون كاش.")
    ].filter(Boolean);
    return "https://wa.me/" + WA_SUPPORT + "?text=" + encodeURIComponent(lines.join("\n"));
  }

  function T18(s) {
    try { return (window.WaneesI18n && window.WaneesI18n.t) ? window.WaneesI18n.t(s) : s; } catch (e) { return s; }
  }

  /* المدة المتبقية: نفس الدالة المشتركة */
  function vipLeftText(until) {
    if (!until) return "";
    return formatRemaining(Number(until) - Date.now());
  }

  function paintVipSheet() {
    var body = $("vipSheetBody");
    if (!body) return;
    var active = vipActive();
    var tier = vipTierNow();
    var until = vipUntilMs();
    var html = "";

    if (!active) {
      html += '<h3 class="vs-title">' + escapeHtml(T18("اشترك في بلس")) + "</h3>";
      html += '<p class="vs-sub">' + escapeHtml(T18("بلا أي حد للرسائل — تحدّث مع ونيس براحتك طوال اليوم.")) + "</p>";
      var order = ["m", "q", "h", "y"];
      html += '<div class="vs-plans">';
      for (var pi = 0; pi < order.length; pi++) {
        var key = order[pi], P = VIP_PLANS[key];
        html += '<button class="vs-plan' + (key === "m" ? " on" : "") + (P.best ? " best" : "") + '" type="button" data-plan="' + key + '">' +
          '<span class="vp-l"><span class="vp-n">' + escapeHtml(T18(P.name)) + (P.best ? '<span class="vp-best">' + escapeHtml(T18("الأفضل قيمة")) + "</span>" : "") + "</span>" +
          '<span class="vp-per">' + escapeHtml(T18("في الشهر") + " ≈ " + T18(P.per)) + "</span></span>" +
          '<span class="vp-p">' + escapeHtml(T18(P.price)) + "</span></button>";
      }
      html += "</div>";
      html += '<p class="vs-pay">' + escapeHtml(T18("حوّل المبلغ على")) + " <b>" + escapeHtml(T18("فودافون كاش")) + "</b> " + escapeHtml(T18("على الرقم")) + " <b dir=\"ltr\">" + VIP_NUMBER_AR + "</b></p>";
      html += '<p class="vs-pay">' + escapeHtml(T18("أرسلها لنا على واتساب على نفس الرقم.")) + "</p>";
      html += '<div class="vs-actions">' +
        '<button class="vs-btn gold" id="vipSheetBuy" type="button">' + escapeHtml(T18("اشترك")) + "</button>" +
        '<button class="vs-btn ghost" id="vipSheetCloseBtn" type="button">' + escapeHtml(T18("لاحقًا")) + "</button>" +
        "</div>";
    } else {
      html += '<h3 class="vs-title">' + escapeHtml(T18("أنت بالفعل مشترك في بلس")) + vipBadgeHtml(tier) + "</h3>";
      if (until) {
        html += '<p class="vs-left">' + escapeHtml(T18("المدة المتبقية") + ": " + vipLeftText(until)) + "</p>";
      } else {
        html += '<p class="vs-left">' + escapeHtml(T18("اشتراكك سارٍ")) + "</p>";
      }
      html += '<ul class="vs-feats">' +
        '<li><span class="vs-tick">✓</span><span>' + escapeHtml(T18("بلا أي حد للرسائل — تحدّث مع ونيس براحتك طوال اليوم.")) + "</span></li>" +
        '<li><span class="vs-tick">✓</span><span>' + escapeHtml(T18("الصور والتسجيلات الصوتية داخل «غريب».")) + "</span></li>" +
        '<li><span class="vs-tick">✓</span><span>' + escapeHtml(T18("شارة بلس حسب مدة الاشتراك.")) + "</span></li>" +
        "</ul>";
      if (until && (until - Date.now()) < 7 * 86400000) {
        html += '<p class="vs-warn">' + escapeHtml(T18("اشتراكك ينتهي في") + " " + vipDateText(until) + " — " + T18("تحب تجدده؟")) + "</p>";
      }
      html += '<div class="vs-actions">' +
        (until && (until - Date.now()) < 7 * 86400000
          ? '<button class="vs-btn gold" id="vipSheetBuy" type="button">' + escapeHtml(T18("جدّد الاشتراك")) + "</button>"
          : "") +
        '<button class="vs-btn ghost" id="vipSheetCloseBtn" type="button">' + escapeHtml(T18("حسنًا")) + "</button>" +
        "</div>";
    }
    body.innerHTML = html;

    var plan = body.querySelector(".vs-plan.on");
    Array.prototype.forEach.call(body.querySelectorAll(".vs-plan"), function (b) {
      b.addEventListener("click", function () {
        Array.prototype.forEach.call(body.querySelectorAll(".vs-plan"), function (x) { x.classList.toggle("on", x === b); });
        plan = b;
      });
    });
    var buy = $("vipSheetBuy");
    if (buy) buy.addEventListener("click", function () {
      var key = plan ? (plan.getAttribute("data-plan") || "m") : "m";
      try { window.open(vipWaLinkFor(key), "_blank"); } catch (e) {}
    });
    var cl = $("vipSheetCloseBtn");
    if (cl) cl.addEventListener("click", closeVipSheet);
  }

  function openVipSheet() {
    var sh = $("vipSheet");
    if (!sh) return;
    paintVipSheet();
    vipSheetOpen = true;
    sh.classList.remove("hidden");
    sh.setAttribute("aria-hidden", "false");
    var card = $("vipSheetCard");
    if (card) card.style.transform = "";
  }

  function closeVipSheet() {
    var sh = $("vipSheet");
    if (!sh) return;
    vipSheetOpen = false;
    sh.classList.add("hidden");
    sh.setAttribute("aria-hidden", "true");
    var card = $("vipSheetCard");
    if (card) card.style.transform = "";
  }

  function bindVipSheet() {
    var sh = $("vipSheet");
    if (!sh) return;
    /* الضغط بره الشيت بيقفله */
    sh.addEventListener("click", function (e) { if (e.target === sh) closeVipSheet(); });
    /* السحب لتحت بيقفله */
    var card = $("vipSheetCard"), grip = $("vipSheetGrip");
    var startY = 0, dy = 0, dragging = false;
    function down(e) {
      dragging = true; dy = 0;
      startY = (e.touches ? e.touches[0].clientY : e.clientY);
      card.style.transition = "none";
    }
    function move(e) {
      if (!dragging) return;
      var y = (e.touches ? e.touches[0].clientY : e.clientY);
      dy = Math.max(0, y - startY);
      card.style.transform = "translateY(" + dy + "px)";
    }
    function up() {
      if (!dragging) return;
      dragging = false;
      card.style.transition = "transform .2s ease";
      if (dy > 90) { card.style.transform = "translateY(110%)"; setTimeout(closeVipSheet, 160); }
      else card.style.transform = "";
    }
    [grip, card].forEach(function (el) {
      if (!el) return;
      el.addEventListener("touchstart", down, { passive: true });
      el.addEventListener("touchmove", move, { passive: true });
      el.addEventListener("touchend", up);
      el.addEventListener("mousedown", down);
    });
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);

    /* أي شارة VIP في أي مكان = لينك للشيت */
    document.addEventListener("click", function (e) {
      var m = e.target.closest ? e.target.closest(".vip-mark") : null;
      if (!m) return;
      if (m.closest("#vipSheet")) return;
      e.preventDefault();
      e.stopPropagation();
      openVipSheet();
    }, true);
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
      var m = e.target.closest ? e.target.closest(".vip-mark") : null;
      if (!m || m.closest("#vipSheet")) return;
      e.preventDefault();
      openVipSheet();
    });
    /* الشيت بيتكلم بلغة الواجهة */
    document.addEventListener("wanees:lang", function () {
      if (vipSheetOpen) { try { paintVipSheet(); } catch (e) {} }
    });
  }

  function paintVip() {
    var until = vipUntilMs();
    var active = vipActive();
    var activeCard = $("vipActiveCard"), buyBox = $("vipBuyBox"), badge = $("vipBadge");
    var note = $("vipFreeNote");
    if (note) {
      var qc = quotaInfo();
      /* ١٠٨: النص بيتكوّن من أجزاء مترجمة — قبل كده كان عربي دايمًا، وفي الوضع
         الإنجليزي كان بيتقلب لأن الصندوق LTR والنص عربي. */
      note.textContent = qc
        ? (T18("في الخطة المجانية لديك") + " " + arNum(qc.cap) + " " + T18("رسالة في اليوم على الشات."))
        : T18("في الخطة المجانية لديك حد للرسائل في اليوم على الشات.");
    }
    if (activeCard) activeCard.classList.toggle("hidden", !active);
    if (buyBox) buyBox.classList.toggle("hidden", active);
    if (badge) badge.textContent = active ? T18("شغال") : "بلس";
    if (note) note.classList.toggle("hidden", active);
    var line = $("vipActiveLine");
    if (line && active) {
      line.textContent = until
        ? (T18("اشتراكك شغال لحد") + " " + vipDateText(until) + ".")
        : T18("اشتراكك شغال.");
    }
    Array.prototype.forEach.call(document.querySelectorAll("#vipPlans .vip-plan"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-plan") === vipPlan);
    });
    var wa = $("vipWa");
    if (wa) wa.setAttribute("href", vipWaLink());
  }

  function pickVipPlan(p) {
    if (!VIP_PLANS[p]) return;
    vipPlan = p;
    paintVip();
  }

  function openVip() {
    paintVip();
    paintMediaLocks();
    $("vipScreen").classList.add("open");
    $("vipScreen").setAttribute("aria-hidden", "false");
  }

  function closeVip() {
    $("vipScreen").classList.remove("open");
    $("vipScreen").setAttribute("aria-hidden", "true");
  }

  function openAbout() {
    renderAbout();
    $("aboutScreen").classList.add("open");
    $("aboutScreen").setAttribute("aria-hidden", "false");
  }

  /* ١٢٦: شاشة المساعدة — أسئلة قصيرة + واتساب الدعم */
  /* ١٣٠: المشاركة + رقم الإصدار */
  function shareApp() {
    var url = "https://sadamaony-sudo.github.io/wanees/";
    var text = "جرّب تطبيق ونيس — مساعد ذكي يرد عليك ويذكرك بمواعيدك.";
    try {
      if (navigator.share) {
        navigator.share({ title: "ونيس", text: text, url: url }).catch(function () {});
        return;
      }
    } catch (e) {}
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { toast("تم نسخ الرابط"); }).catch(function () { toast(url); });
        return;
      }
    } catch (e2) {}
    toast(url);
  }

  function paintVersion() {
    var el = $("verText");
    if (!el) return;
    var ar = "٠١٢٣٤٥٦٧٨٩";
    var n = String(BUILD).replace(/[0-9]/g, function (d) { return ar[Number(d)]; });
    el.textContent = "الإصدار " + n;
  }

  function openHelp() {
    var el = $("helpScreen");
    if (!el) return;
    el.classList.add("open");
    el.setAttribute("aria-hidden", "false");
  }

  function closeHelp() {
    var el = $("helpScreen");
    if (!el) return;
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
  }

  /* ١٤٢: شاشة الاقتراحات — POST /api/suggestions */
  function openSuggest() {
    var el = $("suggestScreen");
    if (!el) return;
    el.classList.add("open");
    el.setAttribute("aria-hidden", "false");
    var m = $("suggestMsg");
    if (m) { m.classList.add("hidden"); m.textContent = ""; }
  }

  function closeSuggest() {
    var el = $("suggestScreen");
    if (!el) return;
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
  }

  function suggestSay(t, ok) {
    var m = $("suggestMsg");
    if (!m) return;
    m.textContent = t;
    m.style.color = ok ? "" : "#ff9c8a";
    m.classList.remove("hidden");
  }

  var suggestCloseTimer = 0;

  function suggestSend() {
    var box = $("suggestText");
    var text = box ? String(box.value || "").trim() : "";
    var btn = $("suggestSend");
    if (text.length < 3) { suggestSay("اكتب اقتراحك أولًا، ثلاثة أحرف على الأقل.", false); return; }
    var base = "";
    try { base = T.backend ? T.backend() : ""; } catch (e) { base = ""; }
    if (!base) { suggestSay("الإرسال غير متاح الآن. حاول بعد قليل.", false); return; }
    var headers = { "Content-Type": "application/json" };
    try {
      var sess = T.getSession ? T.getSession() : null;
      if (sess && sess.token) headers.Authorization = "Bearer " + sess.token;
    } catch (e) {}
    if (btn) { btn.disabled = true; btn.textContent = "جارٍ الإرسال..."; }
    fetch(base + "/api/suggestions", {
      method: "POST",
      headers: headers,
      body: JSON.stringify({ text: text.slice(0, 2000), page: "settings", version: String(BUILD) })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; });
    }).then(function (res) {
      if (res.ok) {
        if (box) box.value = "";
        suggestSay("وصل اقتراحك. شكرًا لك 🤍", true);
        /* ١٨٦: رسالة الشكر تفضل ثانيتين وبعدها نقفل الشاشة ونرجع للإعدادات */
        clearTimeout(suggestCloseTimer);
        suggestCloseTimer = setTimeout(function () {
          var m = $("suggestMsg");
          if (m) { m.classList.add("hidden"); m.textContent = ""; }
          var b2 = $("suggestText");
          if (b2) b2.value = "";
          closeSuggest();
        }, 2000);
      } else if (res.status === 429) {
        suggestSay("أرسلت اقتراحات كثيرة في وقت قصير. حاول بعد قليل.", false);
      } else if (res.status === 400) {
        suggestSay("اكتب اقتراحك أولًا، ثلاثة أحرف على الأقل.", false);
      } else {
        suggestSay("لم يصل الاقتراح. حاول مرة أخرى.", false);
      }
    }).catch(function () {
      suggestSay("لا أستطيع الإرسال الآن. حاول مرة أخرى.", false);
    }).then(function () {
      if (btn) { btn.disabled = false; btn.textContent = "أرسل الاقتراح"; }
    });
  }

  function closeAbout() {
    $("aboutScreen").classList.remove("open");
    $("aboutScreen").setAttribute("aria-hidden", "true");
  }

  /* ===== ١٩٤: الرئيسية والترفيه ===== */
  function homeUserName() {
    var n = "";
    try {
      var pp = loadPeople();
      n = String((pp.me && pp.me.name) || "");
    } catch (e0) {}
    if (!n) {
      try {
        var p = loadProfile();
        n = (state.settings && state.settings.name) || (p && p.name) || "";
      } catch (e) { n = (state.settings && state.settings.name) || ""; }
    }
    return n || "أهلًا";
  }

  function homePaint() {
    var el = $("homeName");
    if (el) { el.textContent = homeUserName(); el.setAttribute("dir", "auto"); }
    /* ١٩٦: صورة المستخدم، وإلا أول حرف من اسمه، وإلا أيقونة شخص — مش أيقونة التطبيق */
    var photo = "", nm = "";
    try {
      var p = loadPeople();
      photo = String((p.me && p.me.photo) || "");
      nm = String((p.me && p.me.name) || "");
    } catch (e) {}
    if (!nm) { try { nm = String((state.settings && state.settings.name) || ""); } catch (e2) {} }
    if (!nm) { try { var pr = loadProfile(); nm = String((pr && pr.name) || ""); } catch (e3) {} }
    nm = String(nm || "").trim();
    var img = $("homeAvatarImg"), letter = $("homeAvatarLetter"), icon = $("homeAvatarIcon");
    if (img) {
      if (photo) { img.src = photo; img.classList.remove("hidden"); }
      else { img.removeAttribute("src"); img.classList.add("hidden"); }
    }
    var initial = nm ? nm.charAt(0) : "";
    if (letter) {
      letter.textContent = initial;
      letter.classList.toggle("hidden", !!photo || !initial);
    }
    if (icon) icon.classList.toggle("hidden", !!photo || !!initial);
  }

  function homeNavPaint(where) {
    var items = document.querySelectorAll(".hn-item");
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle("active", items[i].getAttribute("data-nav") === where);
    }
  }

  /* ٢٣٤: هل المستخدم فتح قسم بنفسه؟ لو أيوه، مسارات الإقلاع في الخلفية
     مايلمسش الشاشة اللي هو واقف عليها */
  var userPickedSection = false;
  function sectionOpenNow() {
    try {
      if ($("funScreen") && $("funScreen").classList.contains("open")) return true;
      if ($("voiceScreen") && $("voiceScreen").classList.contains("open")) return true;
      if ($("subjectsScreen") && $("subjectsScreen").classList.contains("open")) return true;
      if (els && els.settingsScreen && els.settingsScreen.classList.contains("open")) return true;
    } catch (e) {}
    return false;
  }
  function homeOpenIfIdle() {
    if (userPickedSection || sectionOpenNow()) return;
    homeOpen();
  }

  function homeOpen() {
    var s = $("homeScreen");
    if (!s) return;
    homePaint();
    funClose();
    s.classList.add("open");
    s.setAttribute("aria-hidden", "false");
    homeNavPaint("home");
  }

  function homeClose() {
    var s = $("homeScreen");
    if (!s) return;
    s.classList.remove("open");
    s.setAttribute("aria-hidden", "true");
  }

  function funOpen() {
    var s = $("funScreen");
    if (!s) return;
    homeClose();
    s.classList.add("open");
    s.setAttribute("aria-hidden", "false");
    homeNavPaint("fun");
  }

  function funClose() {
    var s = $("funScreen");
    if (!s) return;
    s.classList.remove("open");
    s.setAttribute("aria-hidden", "true");
  }

  function homeGo(where) {
    /* ٢٤٥: الغرفة الصوتية مستقلة — مفيش تنقّل لأي شاشة تانية وهي مفتوحة.
       الخروج منها بس من زرار الرجوع أو «خروج من الغرفة» جوه الغرفة. */
    try {
      var vsG = document.getElementById("voiceScreen");
      if (vsG && vsG.classList.contains("open")) return;
    } catch (eVg) {}
    /* ٢٣٣: أي انتقال بين الشاشات بيقفل غرفة الصوت لو كانت مفتوحة */
    try { if (window.WaneesVoice && window.WaneesVoice.close) window.WaneesVoice.close(); } catch (eV) {}
    if (where === "home") { homeOpen(); return; }
    if (where === "fun") { funOpen(); return; }
    if (where === "study") { homeClose(); funClose(); homeNavPaint("study"); try { subjOpen(); } catch (e) {} return; }
    /* ونيس: بنقفل الرئيسية والترفيه والشات اللي تحت بيبان */
    homeClose(); funClose(); homeNavPaint("chat");
    try {
      var i = $("input");
      if (i) setTimeout(function () { try { i.focus(); } catch (e) {} }, 240);
    } catch (e) {}
  }

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    /* ٢٤٥: أي ضغطة جوه الغرفة الصوتية ماتوصلش لتابات التنقّل اللي تحتها */
    try {
      var vsO = document.getElementById("voiceScreen");
      if (vsO && vsO.classList.contains("open") &&
          (t.closest(".hn-item") || t.closest(".home-card") || t.closest(".sec[data-go]"))) {
        e.preventDefault(); e.stopPropagation(); return;
      }
    } catch (eV0) {}
    if (t.closest(".hn-item") || t.closest("#secGrid") || t.closest("#secHero") ||
        t.closest("#funVoice") || t.closest("#funLudo") || t.closest("#funStranger") ||
        t.closest("#home-side-study") || t.closest(".home-continue")) {
      userPickedSection = true;
    }
    /* ٢٣٤: أول ثانية في التطبيق قبل ما الأزرار تتوصّل — الضغطة تتضيّع.
       بنتأكد بعد لحظة إن الشاشة المطلوبة فتحت فعلًا، ولو لأ بنفتحها بنفسنا. */
    var navItem = t.closest(".hn-item");
    if (navItem) {
      var nav = navItem.getAttribute("data-nav") || "";
      if (nav && nav !== "chat") {
        [45, 200, 500, 900, 1400, 2000, 2600].forEach(function (delay) {
          setTimeout(function () {
            var opened = false;
            try {
              if (nav === "fun") opened = !!($("funScreen") && $("funScreen").classList.contains("open"));
              else if (nav === "home") opened = !!($("homeScreen") && $("homeScreen").classList.contains("open"));
              else if (nav === "study") opened = !!($("subjectsScreen") && $("subjectsScreen").classList.contains("open"));
            } catch (eN) { opened = true; }
            if (!opened) { try { homeGo(nav); } catch (eG) {} }
          }, delay);
        });
      }
    }
  }, true);

  function bindDeleteAccount() {
    var sd = document.getElementById("setDelete");
    if (!sd || sd.getAttribute("data-bound") === "1") return;
    sd.setAttribute("data-bound", "1");
    sd.addEventListener("click", function () {
      var ok = window.confirm("حذف الحساب نهائيًا؟\nسيُحذف حسابك وبياناتك ولا يمكن التراجع. هل تريد المتابعة؟");
      if (!ok) return;
      var base = "";
      try { base = String((window.WANEES_CONFIG && window.WANEES_CONFIG.backend) || "").replace(/\/+$/, ""); } catch (e0) { base = ""; }
      var tok = "";
      try {
        var ss = (window.SadiqTransport && window.SadiqTransport.getSession && window.SadiqTransport.getSession()) || {};
        tok = ss.token || "";
        if (!tok) tok = (JSON.parse(localStorage.getItem("wanees_session") || "null") || {}).token || "";
      } catch (e1) { tok = ""; }
      if (!tok) { window.alert("سجّل الدخول أولًا لحذف الحساب."); return; }
      var hdr = { "Content-Type": "application/json", Authorization: "Bearer " + tok };
      fetch(base + "/api/account/delete/request", { method: "POST", headers: hdr, body: "{}" })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw j; return j; }); })
        .then(function (j) {
          if (!window.confirm("تأكيد أخير: سيُحذف حسابك الآن نهائيًا.")) return;
          return fetch(base + "/api/account", { method: "DELETE", headers: hdr, body: JSON.stringify({ confirm_token: j.confirm_token }) })
            .then(function (r2) { return r2.json().then(function (j2) { if (!r2.ok) throw j2; return j2; }); })
            .then(function () {
              try { localStorage.clear(); } catch (e2) {}
              window.alert("تم حذف حسابك. سنودّعك.");
              try { location.reload(); } catch (e3) {}
            });
        })
        .catch(function (e) { window.alert("تعذّر إتمام حذف الحساب الآن. حاول بعد قليل."); });
    });
  }

  function bindHome() {
    try { bindDeleteAccount(); } catch (eBD) {}
    var hs = $("homeSettings");
    if (hs) hs.addEventListener("click", function () { try { openSettings(); } catch (e) {} });
    var ha = $("homeAvatar");
    /* ٢٣٤: الدايرة فوق بتفتح تعديل الملف الشخصي على طول */
    if (ha) ha.addEventListener("click", function () { try { openProfScreen(); } catch (e) {} });
    var hb = $("homeBtn");
    if (hb) hb.addEventListener("click", function () { homeOpen(); });
    var fb = $("funBack");
    if (fb) fb.addEventListener("click", function () { homeOpen(); });
    var fl = $("funLudo");
    if (fl) fl.addEventListener("click", function () {
      try { if (window.WaneesLudo && window.WaneesLudo.open) window.WaneesLudo.open(); } catch (e) {}
    });
    var fs = $("funStranger");
    if (fs) fs.addEventListener("click", function () { try { openStranger(); } catch (e) {} });
    var cards = document.querySelectorAll(".home-card");
    for (var i = 0; i < cards.length; i++) {
      (function (c) {
        c.addEventListener("click", function () {
          var go = c.getAttribute("data-go") || "";
          if (go === "soon") { toast("قسم جديد قادم قريبًا."); return; }
          homeGo(go);
        });
      })(cards[i]);
    }
    /* بطاقات الأقسام (sections.js) — تفويض على المستند عشان تشتغل مهما اتأخر الرسم */
    document.addEventListener("click", function (e) {
      var c = e.target && e.target.closest ? e.target.closest(".sec[data-go]") : null;
      if (!c) return;
      var go = c.getAttribute("data-go") || "";
      if (go === "soon") { toast("قسم جديد قادم قريبًا."); return; }
      homeGo(go);
    });
    var navs = document.querySelectorAll(".hn-item");
    for (var j = 0; j < navs.length; j++) {
      (function (b) {
        b.addEventListener("click", function () { homeGo(b.getAttribute("data-nav") || "home"); });
      })(navs[j]);
    }
  }

  /* ٢١٩: صف «لعبة لودو» في الإعدادات بيتحقن من ludo.js نفسه (#ludoEntryBtn).
     لودو بقى له مكان واحد — الترفيه — فبنشيل الصف لو ظهر. ملف لودو ماتلمسش. */
  function dropLudoSettingsRow() {
    var b = document.getElementById("ludoEntryBtn");
    if (b && b.parentNode) b.parentNode.removeChild(b);
  }
  /* ٢٩١: شيلنا الـMutationObserver — كان بيراقب كل الـDOM وبيعلّق الصفحة بالكامل.
     الصف بيتشال مرة واحدة وقت فتح الإعدادات، وبس. */
  dropLudoSettingsRow();

  function openSettings() {
    try { paintVersion(); } catch (e) {}
    try { dropLudoSettingsRow(); } catch (eL) {}
    fillProfileSummary();
    fillSettingsForm();
    try { renderMemory(); } catch (e) {}
    try { bindPushBtn(); } catch (e) {}
    try { paintPushUI(); } catch (e) {}
    try { paintDiag(); } catch (e) {}
    try { loadAppointments(false); } catch (e) {}
    try { if (isIOS() && !isStandalone()) showPushHint(); } catch (e) {}
    try {
      var si = $("settingsSignIn");
      if (si) {
        var ss = T.getSession && T.getSession();
        var need = !T.hasBackend() || !ss || !ss.token || ss.guest === true;
        si.classList.toggle("hidden", !need);
      }
    } catch (e) {}
    els.settingsScreen.classList.add("open");
    els.settingsScreen.setAttribute("aria-hidden", "false");
    /* ٢٣٤: صف «يلا لودو» ميتشالش مرة واحدة بس — ludo.js بيحقنه تاني */
    try { dropLudoSettingsRow(); } catch (eL1) {}
    setTimeout(function () { try { dropLudoSettingsRow(); } catch (eL2) {} }, 90);
  }

  function closeSettings() {
    updateStatus();
    fillSettingsForm();
    els.settingsScreen.classList.remove("open");
    els.settingsScreen.setAttribute("aria-hidden", "true");
  }

  /* بند «اربط حسابك» في الإعدادات */
  function fillLinkCard(sess, isGuest, serverMode) {
    var card = $("linkCard"), title = $("linkTitle"), hint = $("linkHint"), btn = $("linkGoogleBtn");
    if (!card) return;
    if (!serverMode || !sess) { card.classList.add("hidden"); return; }
    card.classList.remove("hidden");
    var email = (sess.user && sess.user.email) || "";
    if (!isGuest) {
      /* ١٣٨: الحساب المربوط مالوش كارت هنا — تفاصيله في «حول الحساب» */
      card.classList.add("hidden");
      return;
    }
    if (title) title.textContent = "اربط حسابك";
    if (hint) hint.textContent = "أنت داخل كضيف. اربط حسابك لتبقى بياناتك ومحادثاتك معك حتى لو حذفت بيانات المتصفح أو غيّرت الهاتف.";
    if (btn) {
      btn.classList.remove("hidden");
      if (!googleClientId()) {
        btn.textContent = "الربط غير متاح الآن";
        btn.disabled = true;
      } else {
        btn.textContent = "اربط بحساب جوجل";
        btn.disabled = false;
      }
    }
  }

  /* ==========================================================
     ١٢٧: قسم «الحساب» — طرق الربط (رقم / جوجل / إيميل)
     ========================================================== */
  var accState = { field: "", phone: "", methods: [] };

  function accBackend() {
    return (window.WANEES_CONFIG && window.WANEES_CONFIG.backend) || "";
  }

  function accSay(t) {
    var el = $("accMsg");
    if (el) el.textContent = t || "";
  }

  function accCall(method, path, body) {
    var base = accBackend();
    var sess = T.getSession && T.getSession();
    if (!base || !sess || !sess.token) return Promise.reject({ status: 401, code: "no-session", message: "يجب تسجيل الدخول أولًا." });
    var opts = { method: method, headers: { Authorization: "Bearer " + sess.token } };
    if (body) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    return fetch(base + path, opts).then(function (res) {
      return res.text().then(function (t) {
        var j = {};
        try { j = JSON.parse(t) || {}; } catch (e) { j = {}; }
        if (!res.ok) throw { status: res.status, code: j.error || "", message: j.message || "" };
        return j;
      });
    });
  }

  /* رسالة الخطأ: نص السيرفر زي ما هو، وإلا حاجة بسيطة */
  function accErr(err) {
    var m = String((err && err.message) || "");
    if (m) return m;
    var c = String((err && err.code) || "");
    if (c === "email_not_configured" || (err && err.status === 501)) return "الربط بالبريد الإلكتروني غير متاح بعد.";
    /* ٢١٩: السبب الحقيقي بدل «مفيش إنترنت» — navigator.onLine بيكدب في WebView */
    if (err && err.status === 0) return "تعذّر الوصول إلى الخادم. تحقق من الاتصال ثم حاول مرة أخرى.";
    if (err && err.status === 404) return "هذه الخدمة غير متاحة على الخادم بعد.";
    if (err && err.status >= 500) return "الخادم مشغول الآن. حاول بعد قليل.";
    return "لم أتمكن من إكمال الطلب. حاول بعد قليل.";
  }

  function accTypeLabel(t) {
    if (t === "phone") return "رقم الهاتف";
    if (t === "google") return "جوجل";
    if (t === "email") return "إيميل";
    return "طريقة";
  }

  /* ١٢٩: بنعرض بس الطرق اللي لسه مش مرتبطة — ومفيش «اربط» لحاجة موجودة */
  function accLinkedTypes(methods) {
    var linked = {};
    (methods || []).forEach(function (m) { if (m && m.type) linked[m.type] = 1; });
    var sess = T.getSession && T.getSession();
    var u = (sess && sess.user) || {};
    var em = String(u.email || "").toLowerCase();
    var isFakeEmail = /@(guest|bench)\.local$/.test(em);
    /* البريد هو هوية الحساب؟ يبقى مش منطقي نعرض «اربط بريد» */
    if (em && !isFakeEmail) linked.email = 1;
    if (u.phone || u.phone_number) linked.phone = 1;
    return linked;
  }

  function paintAccLinkButtons(methods) {
    var linked = accLinkedTypes(methods);
    var hide = { phone: !!linked.phone, google: !!linked.google, email: !!linked.email };
    if ($("accLinkPhone")) $("accLinkPhone").classList.toggle("hidden", hide.phone);
    if ($("accLinkGoogle")) $("accLinkGoogle").classList.toggle("hidden", hide.google);
    if ($("accLinkEmail")) $("accLinkEmail").classList.toggle("hidden", hide.email);
    /* لو كله مرتبط مفيش أزرار خالص */
    var anyLeft = !hide.phone || !hide.google || !hide.email;
    if ($("accLinkBtns")) $("accLinkBtns").classList.toggle("hidden", !anyLeft);
    var wrap = $("accFieldWrap"), otp = $("accOtpWrap");
    if (hide.phone && accState.field === "phone" && wrap) wrap.classList.add("hidden");
    if (hide.email && accState.field === "email" && wrap) wrap.classList.add("hidden");
    if (otp && !accState.phone) otp.classList.add("hidden");
  }

  function accMethodValue(methods, type) {
    var hit = null;
    (methods || []).forEach(function (m) { if (m && m.type === type && !hit) hit = m; });
    return hit ? String(hit.value || "") : "";
  }

  /* ١٣١: شاشة «حول الحساب» — مربعات بحالة كل طريقة */
  function renderAccMethods(methods) {
    accState.methods = methods || [];
    var sess = T.getSession && T.getSession();
    var u = (sess && sess.user) || {};
    var em = String(u.email || "");
    var ph = String(u.phone || u.phone_number || "");
    var fakeEm = /@(guest|bench)\.local$/.test(em.toLowerCase());
    var linked = accLinkedTypes(accState.methods);

    if ($("accWho")) {
      var who = "";
      if (em && !fakeEm) who = "هوية الحساب: " + em;
      else if (ph) who = "هوية الحساب: " + ph;
      else if (em) who = "هوية الحساب: زائر";
      else who = "هوية الحساب غير معروفة";
      $("accWho").textContent = who;
    }

    var pv = accMethodValue(accState.methods, "phone") || (linked.phone ? ph : "");
    if ($("accPhoneState")) $("accPhoneState").textContent = linked.phone ? (pv || "مرتبط") : "غير مرتبط";
    if ($("accGoogleState")) $("accGoogleState").textContent = linked.google ? (accMethodValue(accState.methods, "google") || "مرتبط") : "غير مرتبط";
    var ev = accMethodValue(accState.methods, "email") || (linked.email && !fakeEm ? em : "");
    if ($("accEmailState")) $("accEmailState").textContent = linked.email ? (ev || "مرتبط") : "غير مرتبط";
    var pk = Number(accState.passkeys || 0);
    if ($("accPasskeyState")) $("accPasskeyState").textContent = pk > 0 ? ("مرتبط · " + pk) : "غير مرتبط";
  }

  function loadAccMethods() {
    var sess = T.getSession && T.getSession();
    if (!T.hasBackend() || !sess || !sess.token) {
      if ($("accWho")) $("accWho").textContent = "يجب تسجيل الدخول أولًا.";
      return Promise.resolve();
    }
    return accCall("GET", "/api/auth/methods").then(function (j) {
      accState.passkeys = Number(j.passkeys || 0);
      renderAccMethods(j.methods || []);
    }).catch(function (err) {
      accSay(accErr(err));
    });
  }

  function openAccountScreen() {
    var el = $("accountScreen");
    if (!el) return;
    var sessA = T.getSession && T.getSession();
    if (!T.hasBackend() || !sessA || !sessA.token) { showAuth("سجّل الدخول لعرض حسابك وربط طرق الدخول."); return; }
    accState.field = "";
    if ($("accFieldWrap")) $("accFieldWrap").classList.add("hidden");
    if ($("accOtpWrap")) $("accOtpWrap").classList.add("hidden");
    accSay("");
    el.classList.add("open");
    el.setAttribute("aria-hidden", "false");
    loadAccMethods();
  }

  function openPrivacy() {
    var el = $("privacyScreen");
    if (!el) return;
    try { fillSettingsForm(); } catch (e) {}
    try { renderMemory(); } catch (e) {}
    el.classList.add("open");
    el.setAttribute("aria-hidden", "false");
  }

  function closePrivacy() {
    var el = $("privacyScreen");
    if (!el) return;
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
  }

  function openAppInfo() {
    var el = $("appInfoScreen");
    if (!el) return;
    try { paintVersion(); } catch (e) {}
    el.classList.add("open");
    el.setAttribute("aria-hidden", "false");
  }

  function closeAppInfo() {
    var el = $("appInfoScreen");
    if (!el) return;
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
  }

  function closeAccountScreen() {
    var el = $("accountScreen");
    if (!el) return;
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
  }

  /* الضغط على مربع: مرتبط = فصل، غير مرتبط = ربط */
  function accTile(type) {
    /* ٢٠١: من غير جلسة مفيش ربط — نفتح تسجيل الدخول بدل ما نفضل في نفس الشاشة */
    var sess0 = T.getSession && T.getSession();
    if (!T.hasBackend() || !sess0 || !sess0.token) {
      try { closeAccountScreen(); } catch (e) {}
      showAuth("سجّل الدخول أولًا لتتمكن من ربط حسابك.");
      return;
    }
    var linked = accLinkedTypes(accState.methods);
    if (type === "passkey") {
      toast("البصمة تُدار من لوحة التحكم");
      return;
    }
    if (linked[type]) { accUnlink(type); return; }
    if (type === "google") { accGoogle(); return; }
    accShowField(type);
  }

  function accUnlink(type) {
    accSay("");
    var label = accTypeLabel(type);
    var warn = "إذا فصلت " + label + " فلن تتمكن من الدخول به مجددًا. هل أنت متأكد؟";
    if (accState.methods.length <= 1) warn = "هذه آخر طريقة مرتبطة — يجب ربط طريقة أخرى قبل فصلها. هل تريد المتابعة؟";
    var ok = true;
    try { ok = window.confirm(warn); } catch (e) { ok = true; }
    if (!ok) return;
    accCall("POST", "/api/auth/unlink", { type: type }).then(function (j) {
      renderAccMethods(j.methods || []);
      accSay("تم الفصل.");
      toast("تم فصل " + label);
    }).catch(function (err) {
      accSay(accErr(err));
    });
  }

  /* ١٣٣: علم الدولة ومفتاحها في خانة ربط الرقم */
  function accPaintCC() {
    var iso = (window.phoneCCStateIso && window.phoneCCStateIso()) || "EG";
    try { iso = phoneCCState.iso || "EG"; } catch (e) {}
    var f = $("accCCFlag"), d = $("accCCDial"), btn = $("accCCBtn");
    try {
      if (f) f.textContent = phoneCCFlag(iso);
      if (d) d.textContent = "+" + phoneCCDial(iso);
      if (btn) btn.setAttribute("aria-label", "اختيار الدولة " + phoneCCName(iso));
    } catch (e2) {}
    var inp = $("accFieldInput");
    if (inp && accState.field === "phone") inp.placeholder = iso === "EG" ? "01XXXXXXXXX" : "";
  }

  function accShowField(kind) {
    accState.field = kind;
    accSay("");
    var wrap = $("accFieldWrap"), lbl = $("accFieldLabel"), inp = $("accFieldInput"), go = $("accFieldGo");
    if (!wrap) return;
    wrap.classList.remove("hidden");
    $("accOtpWrap").classList.add("hidden");
    var phoneBox = $("accPhoneField"), mailBox = $("accEmailField"), mail = $("accEmailInput");
    if (kind === "phone") {
      if (lbl) lbl.textContent = "رقم الهاتف";
      if (phoneBox) phoneBox.classList.remove("hidden");
      if (mailBox) mailBox.classList.add("hidden");
      if (inp) { inp.value = ""; }
      if (go) go.textContent = "أرسل الرمز";
      accPaintCC();
    } else {
      if (lbl) lbl.textContent = "البريد الإلكتروني";
      if (phoneBox) phoneBox.classList.add("hidden");
      if (mailBox) mailBox.classList.remove("hidden");
      if (mail) { mail.value = ""; try { mail.focus(); } catch (e) {} }
      if (go) go.textContent = "اربط";
    }
    try { if (inp) inp.focus(); } catch (e) {}
  }

  function accStart() {
    accSay("");
    var body;
    if (accState.field === "phone") {
      var inp = $("accFieldInput");
      var local = String((inp && inp.value) || "").trim();
      if (!local) { accSay("اكتب رقم الهاتف أولًا."); return; }
      var iso = "EG";
      try { iso = phoneCCState.iso || "EG"; } catch (e) {}
      var intl = "";
      try { intl = normalizePhoneWithCountry(local, iso); } catch (e2) { intl = ""; }
      if (!intl) { accSay("رقم الهاتف غير صحيح. راجع الرقم والدولة."); return; }
      body = { type: "phone", phone: intl };
    } else {
      var mail = $("accEmailInput");
      var em = String((mail && mail.value) || "").trim();
      if (!em) { accSay("اكتب البريد الإلكتروني أولًا."); return; }
      body = { type: "email", email: em };
    }
    accCall("POST", "/api/auth/link/start", body).then(function (j) {
      if (accState.field === "phone") {
        accState.phone = String(j.phone || val);
        $("accFieldWrap").classList.add("hidden");
        $("accOtpWrap").classList.remove("hidden");
        var oh = $("accOtpHint");
        if (oh) oh.textContent = "أرسلنا رمزًا على واتساب إلى " + accState.phone + ". اكتبه هنا.";
        var oi = $("accOtpInput");
        if (oi) { oi.value = ""; try { oi.focus(); } catch (e) {} }
      } else {
        accSay("تم. أكمل الخطوات.");
      }
    }).catch(function (err) { accSay(accErr(err)); });
  }

  function accOtp() {
    var inp = $("accOtpInput");
    var code = String((inp && inp.value) || "").trim();
    if (!code) { accSay("اكتب الرمز الذي وصلك."); return; }
    accSay("");
    accCall("POST", "/api/auth/link/finish", { type: "phone", phone: accState.phone, code: code }).then(function (j) {
      renderAccMethods(j.methods || []);
      $("accOtpWrap").classList.add("hidden");
      accSay("تم الربط بنجاح.");
      toast("تم ربط رقمك");
    }).catch(function (err) { accSay(accErr(err)); });
  }

  function accGoogle() {
    accSay("");
    accCall("POST", "/api/auth/link/start", { type: "google" }).then(function () {
      /* بنكمّل بنفس تدفق جوجل اللي في التطبيق — بيرجع ويكمّل الربط لوحده */
      startGoogleSignIn();
    }).catch(function (err) { accSay(accErr(err)); });
  }

  function linkAccount() {
    googleLinkThenSignIn();
  }

  function fillSettingsForm() {
    var s = state.settings;
    var serverMode = T.hasBackend();
    var sess = T.getSession();

    var isGuest = isGuestSession(sess);
    fillLinkCard(sess, isGuest, serverMode);

    $("accountCard").classList.toggle("hidden", !serverMode || !sess || isGuest);
    if ($("logoutCard")) $("logoutCard").classList.toggle("hidden", !serverMode || !sess);
    $("feedbackCard").classList.toggle("hidden", !serverMode || !sess);
    if (sess && sess.user && !isGuest) {
      $("accountEmail").textContent = sess.user.email || "";
    }
    paintVipBadge();
    if (sess) loadFeedback();

    $("appNameInput").value = appName();
    $("ttsToggle").checked = !!s.tts;

    var g = s.voiceGender === "f" ? "f" : "m";
    Array.prototype.forEach.call(document.querySelectorAll("#voiceGender button"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-g") === g);
    });
    if (s.voiceMode === "device") { s.voiceMode = "natural"; try { saveSettings(); } catch (eM) {} }
    var vm = voiceMode();
    Array.prototype.forEach.call(document.querySelectorAll("#voiceModeSeg button"), function (b) {
      b.classList.toggle("on", (b.getAttribute("data-vm") || "natural") === vm);
    });
    if ($("voiceModeHint")) {
      var nAr = arVoiceList().length;
      var nAll = allVoices().length;
      if (nAr) {
        $("voiceModeHint").textContent = "أصوات الجهاز متاحة: " + arNum(nAr) + " صوت عربي من أصل " + arNum(nAll) + ". أما الصوت الطبيعي فينطق العربية بنبرة طبيعية، وهو المختار افتراضيًا.";
      } else if (!nAll) {
        $("voiceModeHint").textContent = "جارٍ تحميل أصوات الجهاز… اضغط «اسمع صوت الموبايل» مرة أخرى بعد لحظة.";
      } else {
        $("voiceModeHint").textContent = "الجهاز يعرض " + arNum(nAll) + " صوتًا، وليس فيها صوت عربي. اختر «طبيعي» لتسمع العربية بصوت ونيس الطبيعي.";
      }
    }
    paintDialects();
    paintRing();
  }

  /* اللغة: عربي (افتراضي) أو English — الاتجاه بيتقلب معاها */
  function bindLang() {
    var seg = $("langSeg");
    if (!seg) return;
    var cur = (window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang()) || "ar";
    Array.prototype.forEach.call(seg.querySelectorAll("button"), function (b) {
      b.classList.toggle("on", (b.getAttribute("data-lang") || "ar") === cur);
      b.addEventListener("click", function () {
        var l = b.getAttribute("data-lang") === "en" ? "en" : "ar";
        Array.prototype.forEach.call(seg.querySelectorAll("button"), function (x) {
          x.classList.toggle("on", x === b);
        });
        try { window.WaneesI18n.setLang(l); } catch (e) {}
      });
    });
    document.addEventListener("wanees:lang", function () {
      var l2 = (window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang()) || "ar";
      Array.prototype.forEach.call(seg.querySelectorAll("button"), function (x) {
        x.classList.toggle("on", (x.getAttribute("data-lang") || "ar") === l2);
      });
      /* النصوص اللي بتتولد في الكود بنعيد رسمها باللغة الجديدة */
      try { paintDialects(); } catch (e) {}
      try { paintQuota(); } catch (e) {}
      try { paintVipBadge(); } catch (e) {}
      try { paintMsgBadge(unreadCount()); } catch (e) {}
      try { if (inboxOpen) paintInbox(); } catch (e) {}
      try { fillProfileSummary(); } catch (e) {}
    });
  }

  function bindSettings() {
    try { bindVipSheet(); } catch (e) {}
    try {
      var siBtn = $("settingsSignIn");
      if (siBtn) siBtn.addEventListener("click", function () {
        closeSettings();
        showAuth("سجّل الدخول لتحفظ محادثاتك وتستخدم كل الميزات.");
      });
    } catch (e) {}
    $("appNameSave").addEventListener("click", function () {
      var name = normalizeName($("appNameInput").value);
      if (!name) {
        $("appNameInput").value = appName();
        toast("اكتب اسم الأول، وبعدين احفظ.");
        return;
      }
      applyAppName(name, false, true);
      paintHeaderName();
      toast("حسنًا، أصبح الاسم " + name + ".");
    });
    $("appNameInput").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); $("appNameSave").click(); }
    });

    $("ttsToggle").addEventListener("change", function () {
      state.settings.tts = this.checked;
      saveSettings();
      if (!this.checked) T.stopSpeaking();
    });

    Array.prototype.forEach.call(document.querySelectorAll("#voiceGender button"), function (b) {
      b.addEventListener("click", function () {
        state.settings.voiceGender = b.getAttribute("data-g") === "f" ? "f" : "m";
        state.settings.voiceSet = true;
        saveSettings();
        syncVoice();
        buildStickerGrid(true);
        fillSettingsForm();
        T.stopSpeaking();
        speak("أهلاً بيك، أنا " + appName() + ". قل لي ما يشغل بالك.");
      });
    });

    $("testVoice").addEventListener("click", function () {
      var btn = this;
      btn.disabled = true;
      speak("أهلاً بيك، أنا " + appName() + ". قل لي ما يشغل بالك.").then(function (ok) {
        btn.disabled = false;
        if (!ok) toast("الصوت غير متاح الآن. حاول مرة أخرى بعد قليل.");
      }).catch(function () {
        btn.disabled = false;
        toast("الصوت غير متاح الآن. حاول مرة أخرى بعد قليل.");
      });
    });

    /* ١٨٣: نوع الصوت (من الموبايل / طبيعي) + تجربة صوت الموبايل */
    Array.prototype.forEach.call(document.querySelectorAll("#voiceModeSeg button"), function (b) {
      b.addEventListener("click", function () {
        state.settings.voiceMode = b.getAttribute("data-vm") === "natural" ? "natural" : "device";
        saveSettings();
        fillSettingsForm();
        T.stopSpeaking();
        var ok = b.getAttribute("data-vm") === "natural"
          ? "الصوت الطبيعي شغال."
          : "تم تحويل الصوت إلى الهاتف.";
        toast(ok);
      });
    });
    if ($("testDeviceVoice")) {
      $("testDeviceVoice").addEventListener("click", function () {
        var btn = this;
        btn.disabled = true;
        try { interruptSpeech(); } catch (e) {}
        waitArabicVoices(1400).then(function (has) {
          if (!has) {
            btn.disabled = false;
            var n = allVoices().length;
            toast(n ? ("الجهاز يرى " + n + " صوتًا، ولا يوجد بينها صوت عربي.") : "لم يُحمَّل أي صوت على الجهاز بعد. حاول مرة أخرى بعد لحظة.");
            try { fillSettingsForm(); } catch (e2) {}
            return;
          }
          return speakDeviceArabic("أهلاً بيك، أنا " + appName() + ". صوتي من موبايلك.", state.settings.voiceGender === "f" ? "f" : "m")
            .then(function (ok) {
              btn.disabled = false;
              if (!ok) toast("الصوت العربي لا يعمل على هذا الجهاز.");
            });
        });
      });
    }

    var phoneCodeField = $("phoneCode");
    if (phoneCodeField) phoneCodeField.addEventListener("input", function () {
      var clean = phoneAsciiDigits(phoneCodeField.value).replace(/\D/g, "").slice(0, 6);
      if (clean !== phoneCodeField.value) phoneCodeField.value = clean;
    });
    var phoneStartForm = $("phoneStartForm");
    if (phoneStartForm) phoneStartForm.addEventListener("submit", phoneAuthSendCode);
    phoneCCInit();
    var phoneVerifyForm = $("phoneVerifyForm");
    if (phoneVerifyForm) phoneVerifyForm.addEventListener("submit", phoneAuthVerify);
    var phoneLoginButton = $("phoneLoginBtn");
    if (phoneLoginButton) phoneLoginButton.addEventListener("click", phoneAuthOpen);
    /* ٢٣٤: شاشة الدخول بحالتين — دخول / حساب جديد */
    var toSignup = $("toSignup");
    if (toSignup) toSignup.addEventListener("click", function () { try { phoneAuthOpen("signup"); } catch (eS1) {} });
    var toLogin = $("toLogin");
    if (toLogin) toLogin.addEventListener("click", function () {
      try {
        phoneAuthReset();
        var m = $("authMethods"), p = $("phoneAuthPanel"), t = $("authTitle"), sb = $("authSub");
        if (m) m.hidden = false;
        if (p) p.hidden = true;
        if (t) t.textContent = T18("أهلًا بك");
        if (sb) sb.textContent = T18("سجّل الدخول للمتابعة.");
      } catch (eS2) {}
    });
    var forgotBtn = $("forgotBtn");
    if (forgotBtn) forgotBtn.addEventListener("click", function () {
      var ph = $("pwPhone");
      var val = ph ? String(ph.value || "").trim() : "";
      pwMsg("pwMsg", "", false);
      if (!val) {
        pwMsg("pwMsg", T18("لو حسابك بجوجل، ادخل بزرار جوجل. ولو حسابك برقم هاتف، اكتب رقمك هنا واضغط «نسيت كلمة السر» تاني وهنبعتلك كود واتساب."), false);
        if (ph) { try { ph.focus(); } catch (eF1) {} }
        return;
      }
      try { phoneAuthState.phone = normalizePhoneWithCountry(val, phoneCCState.iso) || val; } catch (eF2) {}
      try { phoneAuthOpen(); } catch (eF3) {}
      pwMsg("pwMsg", T18("هنبعتلك كود واتساب على رقمك، وبعد ما تدخل هتقدر تحط كلمة سر جديدة."), false);
    });

    var pwLoginButton = $("pwLoginBtn");
    if (pwLoginButton) pwLoginButton.addEventListener("click", pwOpen);
    var pwBackButton = $("pwBack");
    if (pwBackButton) pwBackButton.addEventListener("click", pwClose);
    var pwForm = $("pwLoginForm");
    if (pwForm) pwForm.addEventListener("submit", pwLoginSubmit);
    var pwSetForm = $("pwSetForm");
    if (pwSetForm) pwSetForm.addEventListener("submit", pwSetSubmit);
    var pwSkipButton = $("pwSkipBtn");
    if (pwSkipButton) pwSkipButton.addEventListener("click", function () { pwMarkOffered(); pwHideSet(); });
    var phoneBackButton = $("phoneAuthBack");
    if (phoneBackButton) phoneBackButton.addEventListener("click", phoneAuthReset);
    var phoneChangeButton = $("phoneChangeNumber");
    if (phoneChangeButton) phoneChangeButton.addEventListener("click", function () {
      phoneAuthState.phone = "";
      phoneAuthSetStep("phone");
      var input = $("phoneNumber");
      if (input) { input.value = ""; setTimeout(function () { try { input.focus(); } catch (e) {} }, 80); }
    });
    /* ٢٣٦: تنسيق تاريخ الميلاد وهو بيكتب */
    try { maskDateInput($("signupBirth")); } catch (eDM1) {}
    try { maskDateInput($("birthGateInput")); } catch (eDM2) {}
    /* ٢٣٦: لو رجع من واتساب والصفحة اتعاد تحميلها، نرجّعه لخطوة الكود فورًا */
    try { phoneAuthRestoreWa(); } catch (eRW) {}
    var phoneResendButton = $("phoneResendButton");
    if (phoneResendButton) phoneResendButton.addEventListener("click", function () {
      if (!phoneResendButton.disabled) phoneAuthSendCode();
    });
    $("googleBtn").addEventListener("click", startGoogleSignIn);
    var isb = $("inviteShareBtn");
    if (isb) isb.addEventListener("click", shareInvite);
    var lg = $("linkGoogleBtn");
    if (lg) lg.addEventListener("click", linkAccount);
    $("nudgeLater").addEventListener("click", hideNudge);
    $("nudgeLink").addEventListener("click", function () {
      hideNudge();
      startGoogleSignIn();
    });
    /* ٢٢٥: تأكيد قبل الخروج — الخروج مش بالغلط */
    $("logoutBtn").addEventListener("click", function () {
      var ok = true;
      try { ok = window.confirm("هل أنت متأكد من تسجيل الخروج؟"); } catch (e) { ok = true; }
      if (!ok) return;
      logout();
    });
    $("deleteAccountBtn").addEventListener("click", deleteAccount);
    $("feedbackSend").addEventListener("click", sendFeedback);
    Array.prototype.forEach.call(document.querySelectorAll("#stars button"), function (b) {
      b.addEventListener("click", function () {
        setRating(parseInt(b.getAttribute("data-s"), 10));
      });
    });

    $("stickerBtn").addEventListener("click", function () { toggleStickerPanel(); });
    $("stickerGrid").addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("[data-sticker]") : null;
      if (b) sendSticker(b.getAttribute("data-sticker"));
    });
    var toneList = $("toneList");
    if (toneList) toneList.addEventListener("click", function (e) {
      var t = e.target && e.target.closest ? e.target.closest("[data-play]") : null;
      if (t) {
        e.stopPropagation();
        if (!ringVipOk()) { try { openVip(); } catch (er) {} return; }
        var tn = t.getAttribute("data-play");
        if (tn === "custom" && !state.customToneUrl) { var fi = $("toneFile"); if (fi) fi.click(); return; }
        playTone(tn, false);
        return;
      }
      var row = e.target && e.target.closest ? e.target.closest(".tone-row") : null;
      if (row) pickTone(row.getAttribute("data-tone"));
    });
    var tf = $("toneFile");
    if (tf) tf.addEventListener("change", function () {
      var f = tf.files && tf.files[0];
      tf.value = "";
      if (!ringVipOk()) { try { openVip(); } catch (er) {} return; }
      setCustomTone(f);
    });
    var nb = $("notifBtn");
    if (nb) nb.addEventListener("click", requestNotif);
    var rb = $("ringVipBtn");
    if (rb) rb.addEventListener("click", function () { try { openVip(); } catch (er) {} });
    var ra = $("ringAccept");
    if (ra) ra.addEventListener("click", ringAccept);
    var rd = $("ringDismiss");
    if (rd) rd.addEventListener("click", ringDismiss);
    var dseg = $("dialectSeg");
    if (dseg) dseg.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("button[data-d]") : null;
      if (b) pickDialect(b.getAttribute("data-d"));
    });
    var langChipEl = $("langChip");
    if (langChipEl) langChipEl.addEventListener("click", function () { pickDialect("home"); });
    var dvb = $("dialectVipBtn");
    if (dvb) dvb.addEventListener("click", function () { try { openVip(); } catch (e) {} });
    var memToggle = $("memoryToggle");
    if (memToggle) memToggle.addEventListener("change", function () { setMemoryOn(memToggle.checked); });
    var memVip = $("memoryVipBtn");
    if (memVip) memVip.addEventListener("click", function () { try { openVip(); } catch (e) {} });
    var memClear = $("memoryClearBtn");
    if (memClear) memClear.addEventListener("click", function () {
      var d = $("memClearDlg");
      if (d) { d.classList.remove("hidden"); d.setAttribute("aria-hidden", "false"); }
    });
    var memCancel = $("memClearCancel");
    if (memCancel) memCancel.addEventListener("click", function () {
      var d = $("memClearDlg");
      if (d) { d.classList.add("hidden"); d.setAttribute("aria-hidden", "true"); }
    });
    var memOk = $("memClearOk");
    if (memOk) memOk.addEventListener("click", function () {
      var d = $("memClearDlg");
      if (d) { d.classList.add("hidden"); d.setAttribute("aria-hidden", "true"); }
      clearMemory().then(function () { toast("تم مسح الذاكرة"); });
    });
    $("vipBtn").addEventListener("click", openVip);
    var vp = $("vipPlans");
    if (vp) vp.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".vip-plan") : null;
      if (b) pickVipPlan(b.getAttribute("data-plan"));
    });
    $("vipClose").addEventListener("click", closeVip);
    if ($("aboutBtn")) $("aboutBtn").addEventListener("click", openAbout);
    if ($("privacyBtn")) $("privacyBtn").addEventListener("click", openPrivacy);
    if ($("privacyClose")) $("privacyClose").addEventListener("click", closePrivacy);
    if ($("appInfoBtn")) $("appInfoBtn").addEventListener("click", openAppInfo);
    if ($("appInfoClose")) $("appInfoClose").addEventListener("click", closeAppInfo);
    if ($("accCCBtn")) $("accCCBtn").addEventListener("click", function () { phoneCCOpen(); });
    if ($("accountBtn")) $("accountBtn").addEventListener("click", openAccountScreen);
    if ($("accountClose")) $("accountClose").addEventListener("click", closeAccountScreen);
    if ($("accTilePhone")) $("accTilePhone").addEventListener("click", function () { accTile("phone"); });
    if ($("accTileGoogle")) $("accTileGoogle").addEventListener("click", function () { accTile("google"); });
    if ($("accTileEmail")) $("accTileEmail").addEventListener("click", function () { accTile("email"); });
    if ($("accTilePasskey")) $("accTilePasskey").addEventListener("click", function () { accTile("passkey"); });
    if ($("accLinkEmail")) $("accLinkEmail").addEventListener("click", function () { accShowField("email"); });
    if ($("accLinkGoogle")) $("accLinkGoogle").addEventListener("click", accGoogle);
    if ($("accFieldGo")) $("accFieldGo").addEventListener("click", accStart);
    if ($("accOtpOk")) $("accOtpOk").addEventListener("click", accOtp);
    if ($("qHelp")) $("qHelp").addEventListener("click", openHelp);
    if ($("qShare")) $("qShare").addEventListener("click", shareApp);
    if ($("helpClose")) $("helpClose").addEventListener("click", closeHelp);
    if ($("qSuggest")) $("qSuggest").addEventListener("click", openSuggest);
    if ($("peopleSave")) $("peopleSave").addEventListener("click", savePeopleFromForm);
    if ($("mePhotoInput")) $("mePhotoInput").addEventListener("change", function () {
      var f = this.files && this.files[0];
      if (!f) return;
      shrinkImage(f, function (d) {
        if (!d) { peopleSay("لم أستطع قراءة الصورة. جرّب صورة أخرى.", false); return; }
        peopleDraft.mePhoto = d; paintPeoplePhoto("me"); peopleSay("", true);
      });
    });
    if ($("botPhotoInput")) $("botPhotoInput").addEventListener("change", function () {
      var f = this.files && this.files[0];
      if (!f) return;
      shrinkImage(f, function (d) {
        if (!d) { peopleSay("لم أستطع قراءة الصورة. جرّب صورة أخرى.", false); return; }
        peopleDraft.botPhoto = d; paintPeoplePhoto("bot"); peopleSay("", true);
      });
    });
    if ($("mePhotoClear")) $("mePhotoClear").addEventListener("click", function () { peopleDraft.mePhoto = ""; paintPeoplePhoto("me"); });
    if ($("botPhotoClear")) $("botPhotoClear").addEventListener("click", function () { peopleDraft.botPhoto = ""; paintPeoplePhoto("bot"); });
    try { paintPeople(); } catch (e) {}
    if ($("suggestClose")) $("suggestClose").addEventListener("click", closeSuggest);
    if ($("suggestSend")) $("suggestSend").addEventListener("click", suggestSend);
    $("aboutClose").addEventListener("click", closeAbout);
    $("settingsClose").addEventListener("click", closeSettings);
    els.settingsBtn.addEventListener("click", openSettings);
  }

  function setRating(v) {
    state.rating = (state.rating === v) ? 0 : v;   /* نفس النجمة تاني = بتتشال */
    Array.prototype.forEach.call(document.querySelectorAll("#stars button"), function (b) {
      b.classList.toggle("on", parseInt(b.getAttribute("data-s"), 10) <= state.rating);
    });
  }

  function sendFeedback() {
    var text = ($("feedbackText").value || "").trim();
    if (text.length < 2) {
      toast("اكتب كلمة أولًا ثم أرسل.");
      return;
    }
    var btn = $("feedbackSend");
    btn.disabled = true;
    T.feedback.send(text, APP_VERSION, state.rating).then(function () {
      $("feedbackText").value = "";
      setRating(state.rating);   /* تصفير النجوم */
      state.rating = 0;
      setRating(0);
      $("feedbackOk").classList.remove("hidden");
      setTimeout(function () { $("feedbackOk").classList.add("hidden"); }, 6000);
      loadFeedback();
    }).catch(function () {
      toast("لا أستطيع الإرسال الآن. حاول مرة أخرى.");
    }).then(function () {
      btn.disabled = false;
    });
  }

  /* الآراء بتظهر للكل بالأسماء المستعارة، ولصاحب الحساب كمان بالإيميل الكامل */
  function renderFeedback(items, withEmail) {
    var box = $("feedbackList");
    if (!items.length) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }
    box.innerHTML = items.slice(0, 50).map(function (f) {
      var who = withEmail ? (f.email || f.name || "ضيف") : (f.name || "ضيف");
      var r = parseInt(f.rating || 0, 10);
      var stars = r > 0 ? '<div class="fb-stars">' + "★".repeat(r) + "☆".repeat(5 - r) + "</div>" : "";
      return '<div class="fb-item"><b>' + escapeHtml(who) + "</b>" +
        "<div>" + escapeHtml(f.text || "") + "</div>" +
        stars +
        "<time>" + escapeHtml(relTime(f.created_at || 0)) + "</time></div>";
    }).join("");
    box.classList.remove("hidden");
    renderAverage(items);
  }

  /* متوسط التقييم فوق القايمة */
  function renderAverage(items) {
    var rated = items.filter(function (f) { return parseInt(f.rating || 0, 10) > 0; });
    var el = $("feedbackAvg");
    if (!rated.length) {
      el.classList.add("hidden");
      el.textContent = "";
      return;
    }
    var sum = 0;
    rated.forEach(function (f) { sum += parseInt(f.rating, 10); });
    var avg = sum / rated.length;
    var shown = (Math.round(avg * 10) / 10).toFixed(1);
    el.textContent = arNum(shown).replace("٫", ".") + " من ٥ · " + arNum(rated.length) + " تقييم";
    el.classList.remove("hidden");
  }

  function loadFeedback() {
    return T.feedback.list(false).then(function (j) {
      renderFeedback((j && j.feedback) || [], false);
      if (j && j.owner_view) {
        return T.feedback.list(true).then(function (f) {
          renderFeedback((f && f.feedback) || [], true);
        }).catch(function () {});
      }
    }).catch(function () {
      $("feedbackList").classList.add("hidden");
    });
  }

  function deleteAccount() {
    var sess = T.getSession();
    var email = sess && sess.user ? sess.user.email : "";
    var ok = window.confirm("سيُحذف كل ما هو محفوظ على هذا الجهاز من محادثات وذاكرة. ولحذف حسابك نفسه، أرسل عبارة «حذف الحساب» من رقمك المسجّل إلى sadamaony@gmail.com أو إلى واتساب 01117802997، ونستجيب خلال ثلاثين يومًا. هل نكمل؟");
    if (!ok) return;
    var wa = "https://wa.me/" + WA_SUPPORT + "?text=" +
      encodeURIComponent("أرغب في حذف حسابي" + (email ? ": " + email : ""));
    saveSession(null);
    state.messages = [];
    state.memory = [];
    Promise.all([resetConversations(), dbClear("memory"), dbClear("reminders")]).then(function () {
      applyTransportConfig();
      closeSettings();
      renderAll();
      try { window.open(wa, "_blank"); } catch (e) {}
      showAuth("");
      toast("راسلنا على واتساب وسنحذف الحساب.");
    });
  }

  /* ==========================================================
     ربط الواجهة
     ========================================================== */

  function autoGrow() {
    var el = els.input;
    el.style.height = "auto";
    el.style.height = Math.min(120, el.scrollHeight) + "px";
  }

  function bindProfileGate() {
    var g = $("profileGate");
    if (!g) return;
    Array.prototype.forEach.call(document.querySelectorAll("#profileGender button"), function (b) {
      b.addEventListener("click", function () {
        Array.prototype.forEach.call(document.querySelectorAll("#profileGender button"), function (x) {
          x.classList.toggle("on", x === b);
        });
      });
    });
    $("profileSave").addEventListener("click", function () {
      if ($("profileGate").classList.contains("editing")) {
        submitProfile();
        closeProfileEdit();
      } else {
        submitProfile();
      }
    });
    $("profileCountryBtn").addEventListener("click", openCountrySheet);
    $("countryClose").addEventListener("click", closeCountrySheet);
    $("countrySheet").addEventListener("click", function (e) {
      if (e.target === $("countrySheet")) closeCountrySheet();
    });
    $("countrySearch").addEventListener("input", function () { buildCountryList(this.value); });
    $("countryList").addEventListener("click", function (e) {
      var row = e.target.closest ? e.target.closest(".cs-row") : null;
      if (!row) return;
      countryPick = row.getAttribute("data-c");
      paintCountry();
      buildCountryList($("countrySearch").value);
      closeCountrySheet();
    });
    $("profileEditBtn").addEventListener("click", openProfileEdit);
    if ($("profIdCopy")) $("profIdCopy").addEventListener("click", copyPublicId);
    /* ٢١٩: صفحة الحساب */
    if ($("accOpenProfile")) $("accOpenProfile").addEventListener("click", openProfScreen);
    if ($("profClose")) $("profClose").addEventListener("click", closeProfScreen);
    if ($("p3Copy")) $("p3Copy").addEventListener("click", copyPublicId);
    $("profileBack").addEventListener("click", closeProfileEdit);
    $("profileSkip").addEventListener("click", function () {
      var skipped = { skipped: true, at: Date.now() };
      closeProfileWith(skipped);
      afterProfileGate(skipped);
    });
    $("profileAge").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); submitProfile(); }
    });
    $("profileName").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); var a = $("profileAge"); if (a) a.focus(); }
    });
  }

  /* ================= قسم «غريب» (شات كتابة) ================= */
  var strangerOpen = false;

  /* الدعوة: كود بيطلع من السيرفر، ولينك بيتبعت لصاحبك */
  var inviteCode = "", inviteHost = false, inviteTimer = null, waitText = "";
  var PENDING_INVITE_KEY = "wanees_pending_invite";
  var pendingInviteCode = "";

  var inviteJoin = false, inviteWaitSeen = false, codeFailed = false, joinAt = 0;
  var myCode = "", myCodeOpen = false;
  var resumeJoinCode = "";        /* كود مستني المستخدم يكمّل ملفه */
  var requeueAt = 0;              /* آخر مرة السيرفر قفل الاتصال */
  var inviteEndAt = 0, inviteTick = null;

  /* عدّاد اللي بيدور الآن: «فيه ١٢ واحد بيدور» */
  function arDigits(n) {
    var map = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
    return String(n).replace(/[0-9]/g, function (d) { return map[+d]; });
  }

  function queueText(n) {
    var q = Number(n);
    if (!isFinite(q) || q <= 0) return "";
    q = Math.round(q);
    if (q === 1) return "هناك شخص يبحث الآن";
    if (q === 2) return "هناك شخصان يبحثان الآن";
    if (q <= 10) return "يوجد " + arDigits(q) + " يبحثون الآن";
    return "يوجد " + arDigits(q) + " واحد يبحث الآن";
  }

  /* السيرفر بيقول كام واحد في الطابور */
  function strangerQueue(n) {
    if (!strangerOpen) return;
    if (inviteHost) return;                       /* الكود قدامه، مش محتاج العدّاد */
    /* لسه قايلين له «الاتصال قطع»؟ نسيبها شوية قبل عدّاد الطابور */
    if (requeueAt && Date.now() - requeueAt < 4000) { paintWaitMsg(); return; }
    if (inviteJoin) {
      if (inviteWaitSeen) {                       /* مستنيين صاحبنا يدخل */
        waitText = "مستنيين صاحبك يدخل...";
        paintWaitMsg();
        return;
      }
      waitText = "جارٍ البحث عن صاحبك...";
      paintWaitMsg();
      return;
    }
    if (codeFailed) {
      waitText = "الكود غير صالح. نبحث لك عن شخص آخر.";
      paintWaitMsg();
      return;
    }
    waitText = queueText(n);
    paintWaitMsg();
  }

  function hideWaitCode() {
    var el = $("strangerWaitCode");
    if (el) { el.classList.add("hidden"); el.textContent = ""; }
  }

  function inviteClear() {
    inviteCode = "";
    inviteHost = false;
    clearTimeout(inviteTimer);
    inviteTimer = null;
    clearInterval(inviteTick);
    inviteTick = null;
    inviteEndAt = 0;
  }

  /* العد التنازلي لكود الدعوة */
  function paintCountdown() {
    var el = $("strangerInviteTimer");
    if (!el) return;
    var left = Math.max(0, inviteEndAt - Date.now());
    var m = Math.floor(left / 60000);
    var sec = Math.floor((left % 60000) / 1000);
    el.textContent = "باقي " + arDigits(m) + ":" + (sec < 10 ? "٠" : "") + arDigits(sec);
  }

  function startCountdown(seconds) {
    clearInterval(inviteTick);
    inviteEndAt = Date.now() + Math.max(30, Number(seconds) || 600) * 1000;
    paintCountdown();
    inviteTick = setInterval(function () {
      if (Date.now() >= inviteEndAt) {
        clearInterval(inviteTick);
        inviteTick = null;
        inviteExpired();
        return;
      }
      paintCountdown();
    }, 500);
  }

  function paintWaitMsg() {
    var w = $("strangerWait");
    if (w && !w.classList.contains("hidden")) {
      var msg = $("strangerMsg");
      if (msg) msg.textContent = waitText || "لا يوجد أحد الآن";
    }
  }

  /* اللينك اللي بيتنسخ أو بيتبعت */
  function appLink() {
    var S = window.WaneesStranger;
    return (S && S.shareLink) ? S.shareLink() : "https://sadamaony-sudo.github.io/wanees/";
  }

  function copyText(str, okMsg) {
    var done = function () { toast(okMsg || "اتنسخ."); };
    var legacy = function () {
      try {
        var ta = document.createElement("textarea");
        ta.value = str;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "-1000px";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try { ta.setSelectionRange(0, str.length); } catch (e) {}
        document.execCommand("copy");
        document.body.removeChild(ta);
        done();
      } catch (e) {
        toast("لم نستطع النسخ. حدّد الرابط وانسخه يدويًا.");
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(str).then(done).catch(legacy);
      return;
    }
    legacy();
  }

  function shareOrCopy(text, url, okMsg) {
    if (navigator.share) {
      try {
        navigator.share({ title: "ونيس", text: text, url: url }).catch(function () {});
        return;
      } catch (e) {}
    }
    copyText(text + " " + url, okMsg);
  }

  /* زرار «شارك» في هيدر «غريب» */
  function shareApp() {
    shareOrCopy("حاول ونيس — أتحدث مع أشخاص غرباء من كل العالم. الرابط:", appLink(), "تم نسخ الرابط.");
  }

  /* لوحة الانتظار / الدعوة / «صاحبك مش موجود» */
  function strangerPanels(kind) {
    var w = $("strangerWait"), iv = $("strangerInvitePanel"), ms = $("strangerMissPanel");
    var mc = $("strangerMyCodePanel");
    var cu = $("strangerCodeUsedPanel");
    var ci = $("strangerCodeInvalidPanel");
    var lk = $("strangerLinkPanel");
    var bn = $("strangerBannedPanel");
    var wn = $("strangerWarnPanel");
    var ab = $("strangerAgeBlockPanel");
    var rt = $("strangerRetryPanel");
    if (wn) wn.classList.toggle("hidden", kind !== "warn");
    if (ab) ab.classList.toggle("hidden", kind !== "ageblock");
    if (rt) rt.classList.toggle("hidden", kind !== "retry");
    if (bn) bn.classList.toggle("hidden", kind !== "banned");
    if (w) w.classList.toggle("hidden", kind !== "wait");
    if (iv) iv.classList.toggle("hidden", kind !== "invite");
    if (ms) ms.classList.toggle("hidden", kind !== "miss");
    if (mc) mc.classList.toggle("hidden", kind !== "mycode");
    if (cu) cu.classList.toggle("hidden", kind !== "used");
    if (ci) ci.classList.toggle("hidden", kind !== "invalid");
    if (lk) lk.classList.toggle("hidden", kind !== "link");
    /* «غريب آخر» مالوش لازمة وانت لسه مربطتش */
    var nx = $("strangerNext");
    if (nx) nx.classList.toggle("hidden", kind === "link" || kind === "warn" || kind === "ageblock");
  }

  function inviteExpired() {
    if (!inviteHost) return;
    var S = window.WaneesStranger;
    if (S && S.isConnected && S.isConnected()) return;
    inviteClear();
    waitText = "انتهت صلاحية الرابط. أنشئ دعوة جديدة.";
    strangerPanels("wait");
  }

  function strangerInvite() {
    var S = window.WaneesStranger;
    if (!S || !S.requestInvite) { toast("هذا القسم غير متاح الآن."); return; }
    var sess = T.getSession && T.getSession();
    if (!sess || !sess.token) { showAuth(pendingAuthMsg || ""); return; }
    var btn = $("strangerInviteBtn");
    if (btn) { btn.disabled = true; btn.textContent = "بنجهز الكود..."; }
    var restore = function () { if (btn) { btn.disabled = false; btn.textContent = "دعوة صديق"; } };
    S.requestInvite().then(function (res) {
      inviteCode = res.code;
      inviteHost = true;
      inviteJoin = false;
      inviteWaitSeen = false;
      codeFailed = false;
      waitText = "";
      var codeEl = $("strangerInviteCode");
      if (codeEl) codeEl.textContent = res.code;
      startCountdown(res.expiresIn || 600);
      strangerPanels("invite");
    }).catch(function () {
      toast("لم نستطع تجهيز كود الآن. حاول مرة أخرى.");
    }).then(restore);
  }

  function inviteUrl() {
    var S = window.WaneesStranger;
    return (S && S.inviteLink) ? S.inviteLink(inviteCode) : "";
  }

  function inviteShare() {
    if (!inviteCode) return;
    shareOrCopy("لنتحدث على ونيس:", inviteUrl(), "تم نسخ الرابط. أرسله لصديقك.");
  }

  function inviteCopy() {
    if (!inviteCode) return;
    copyText(inviteCode, "اتنسخ الكود.");
  }

  /* «كودي ورابط الدعوة» من القائمة الجانبية — من غير ما «غريب» يبقى مفتوح */
  function openMyCodeDlg() {
    var d = $("myCodeDlg");
    if (!d) return;
    closeDrawer();
    var codeEl = $("myCodeDlgCode");
    var msgEl = $("myCodeDlgMsg");
    if (msgEl) msgEl.textContent = "";
    if (codeEl) codeEl.textContent = myCode || "…";
    d.classList.remove("hidden");
    d.setAttribute("aria-hidden", "false");
    if (!profileComplete() && msgEl) {
      msgEl.textContent = "أكمل ملفك أولًا (الاسم والسن والجنس والبلد) ليعمل الكود.";
    }
    if (myCode) return;
    var S = window.WaneesStranger;
    if (!S || !S.fetchMyCode) {
      if (msgEl) msgEl.textContent = "لا نستطيع جلب الكود الآن.";
      return;
    }
    S.fetchMyCode().then(function (res) {
      myCode = res.code;
      if (codeEl) codeEl.textContent = myCode;
    }).catch(function () {
      if (codeEl) codeEl.textContent = "—";
      if (msgEl) msgEl.textContent = "لا نستطيع جلب الكود الآن. حاول مرة أخرى بعد شوية.";
    });
  }

  function closeMyCodeDlg() {
    var d = $("myCodeDlg");
    if (!d) return;
    d.classList.add("hidden");
    d.setAttribute("aria-hidden", "true");
  }

  function myCodeDlgCopy() {
    if (!myCode) { toast("الكود في الطريق."); return; }
    copyText(myCode, "اتنسخ الكود.");
  }

  function myCodeDlgShare() {
    if (!myCode) { toast("الكود في الطريق."); return; }
    var S = window.WaneesStranger;
    var url = (S && S.inviteLink) ? S.inviteLink(myCode) : "";
    shareOrCopy("لنتحدث على ونيس:", url, "تم نسخ الرابط. أرسله لصديقك.");
  }

  /* كودي الشخصي (دايم) */
  function strangerMyCode() {
    var S = window.WaneesStranger;
    if (!S || !S.requestMyCode) { toast("هذا القسم غير متاح الآن."); return; }
    var sess = T.getSession && T.getSession();
    if (!sess || !sess.token) { showAuth(pendingAuthMsg || ""); return; }
    if (myCode) { showMyCode(); return; }
    var btn = $("strangerMyCodeBtn");
    if (btn) btn.disabled = true;
    S.requestMyCode().then(function (res) {
      myCode = res.code;
      showMyCode();
    }).catch(function () {
      toast("لم نستطع جلب الكود الآن. حاول مرة أخرى.");
    }).then(function () { if (btn) btn.disabled = false; });
  }

  function showMyCode() {
    var el = $("strangerMyCode");
    if (el) el.textContent = myCode;
    myCodeOpen = true;
    strangerPanels("mycode");
  }

  function myCodeCopy() {
    if (!myCode) return;
    copyText(myCode, "اتنسخ الكود.");
  }

  function myCodeShare() {
    if (!myCode) return;
    var S = window.WaneesStranger;
    var url = (S && S.inviteLink) ? S.inviteLink(myCode) : "";
    shareOrCopy("لنتحدث على ونيس:", url, "تم نسخ الرابط. أرسله لصديقك.");
  }

  function myCodeBack() {
    myCodeOpen = false;
    strangerState("waiting");
  }

  /* ترتيب البوابات: link_required أهم من profile_incomplete أهم من code_used */
  var gateRank = { none: 0, used: 1, profile: 2, link: 3 };
  var currentGate = "none";

  function gateSet(g) {
    if (gateRank[g] <= gateRank[currentGate]) return false;
    currentGate = g;
    return true;
  }

  function gateReset() { currentGate = "none"; }

  /* الكود عايز حساب مربوط الأول */
  function strangerLinkRequired() {
    if (!strangerOpen) return;
    var code = inviteCode || pendingInviteCode || resumeJoinCode;
    if (code) resumeJoinCode = code;
    if (!gateSet("link")) return;
    inviteClear();
    inviteJoin = false;
    inviteWaitSeen = false;
    codeFailed = false;
    hideWaitCode();
    waitText = "";
    try { window.WaneesStranger.stop(); } catch (e) {}
    strangerPanels("link");
  }

  /* ٢٣٥: الربط لازم يبدأ بـ /api/auth/link/start زي شاشة الحساب.
     من غيرها جوجل كان بيعمل دخول لحساب تاني بدل ما يربط الحساب الحالي،
     فالسيرفر يفضل يطلب ربط تاني كل مرة (لوب «غريب»). */
  function googleLinkThenSignIn() {
    if (!googleClientId()) { toast("الربط بجوجل لم يُضبط بعد. حاول مرة أخرى بعد قليل."); return; }
    strangerApi("POST", "/api/auth/link/start", { type: "google" }).then(function () {
      startGoogleSignIn();
    }).catch(function (err) {
      try { toast(accErr(err)); } catch (e) { try { toast("تعذر بدء ربط الحساب. حاول مرة أخرى."); } catch (e2) {} }
    });
  }

  function linkFromStranger() {
    googleLinkThenSignIn();
  }

  /* مش مستخدمة: مفيش طريق للطابور قبل الربط. سايبينها لو احتجناها بعدين */
  function linkQueue() {
    gateReset();
    resumeJoinCode = "";
    inviteClear();
    inviteJoin = false;
    waitText = "";
    strangerState("waiting");
    try { window.WaneesStranger.cancelInvite(); } catch (e) {}
  }

  /* الكود غلط أو منتهي أو مش موجود — السوكت بيفضل مفتوح ومش بيدخل الطابور */
  function strangerCodeInvalid() {
    if (!strangerOpen) return;
    gateReset();
    inviteClear();
    inviteJoin = false;
    inviteWaitSeen = false;
    codeFailed = true;
    hideWaitCode();
    waitText = "";
    strangerPanels("invalid");
  }

  function invalidRetry() {
    openCodeDlg();
  }

  function invalidQueue() {
    codeFailed = false;
    inviteClear();
    inviteJoin = false;
    waitText = "";
    strangerState("waiting");
    try { window.WaneesStranger.cancelInvite(); } catch (e) {}
  }

  /* الكود اتنستخدم قبل كده */
  function strangerCodeUsed() {
    if (!strangerOpen) return;
    if (!gateSet("used")) return;
    inviteClear();
    inviteJoin = false;
    inviteWaitSeen = false;
    codeFailed = false;
    hideWaitCode();
    strangerPanels("used");
  }

  function codeUsedQueue() {
    inviteClear();
    inviteJoin = false;
    waitText = "";
    strangerState("waiting");
    try { window.WaneesStranger.cancelInvite(); } catch (e) {}
  }

  /* الملف ناقص: بنكمّله الأول وبعدها نكمل الدخول بالكود */
  function profileComplete() {
    var p = loadProfile();
    return !!(p && p.name && p.age && p.gender && p.country);
  }

  function openProfileGateNow() {
    var g = $("profileGate");
    if (!g) return;
    var p = loadProfile() || {};
    countryPick = p.country || "EG";
    paintCountry();
    var n = $("profileName");
    if (n) n.value = p.name || "";
    var a = $("profileAge");
    if (a) a.value = p.age ? String(p.age) : "";
    Array.prototype.forEach.call(document.querySelectorAll("#profileGender button"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-g") === (p.gender || ""));
    });
    var skip = $("profileSkip");
    if (skip) skip.classList.add("hidden");
    g.classList.add("open");
    g.setAttribute("aria-hidden", "false");
    setTimeout(function () { try { if (n) n.focus(); } catch (e) {} }, 320);
  }

  /* السيرفر قال الملف ناقص (أو ملفنا المحلي ناقص) */
  function strangerNeedProfile() {
    if (!gateSet("profile")) return;
    var code = inviteCode || pendingInviteCode || resumeJoinCode;
    if (code) resumeJoinCode = code;
    inviteClear();
    inviteJoin = false;
    hideWaitCode();
    waitText = "";
    if (strangerOpen) strangerPanels("wait");
    openProfileGateNow();
  }

  /* بعد ما الملف يتكمّل: نرجع للكود اللي كان مستني */
  function resumeJoinIfAny() {
    if (!resumeJoinCode) return;
    if (!profileComplete()) return;
    var code = resumeJoinCode;
    resumeJoinCode = "";
    setTimeout(function () { joinByCode(code); }, 400);
  }

  /* السيرفر قفل الاتصال (كود 4000): بنقول له وبنرجع الطابور */
  function strangerRequeued() {
    if (!strangerOpen) return;
    inviteClear();
    inviteJoin = false;
    codeFailed = false;
    hideWaitCode();
    requeueAt = Date.now();
    waitText = "انقطع الاتصال. نبحث مرة أخرى...";
    strangerState("waiting");
    paintWaitMsg();
  }

  /* التشفير ماجهزش في ٨ ثواني: رسالة واضحة بدل وقفة ساكتة */
  function strangerKeyFail() {
    if (!strangerOpen) return;
    var S = window.WaneesStranger;
    if (S && S.isKeyReady && S.isKeyReady()) return;
    waitText = "التشفير لم يُجهَّز. اضغط «حاول مرة أخرى».";
    strangerState("waiting");
  }

  /* اللي فتح لينك صاحبه: صاحبه مش أونلاين لسه */
  function inviteWaiting(code) {
    if (!strangerOpen) return;
    inviteJoin = true;
    inviteWaitSeen = true;
    codeFailed = false;
    waitText = "مستنيين صاحبك يدخل...";
    var el = $("strangerWaitCode");
    var c = String(code || inviteCode || "").toUpperCase();
    if (el) {
      if (c) { el.textContent = c; el.classList.remove("hidden"); }
      else { el.classList.add("hidden"); el.textContent = ""; }
    }
    strangerState("waiting");
  }

  /* الدخول بكود كتبه بإيده */
  function joinByCode(raw) {
    var S = window.WaneesStranger;
    if (!S || !S.joinWithCode) { toast("هذا القسم غير متاح الآن."); return; }
    var c = String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
    if (c.length < 6) { toast("الكود ناقص. تحقق منه وحاول مرة أخرى."); return; }
    var sess = T.getSession && T.getSession();
    if (!sess || !sess.token) { showAuth(pendingAuthMsg || ""); return; }
    if (!profileComplete()) {
      resumeJoinCode = c;
      openProfileGateNow();
      return;
    }
    gateReset();
    inviteClear();
    inviteJoin = true;
    inviteWaitSeen = false;
    codeFailed = false;
    joinAt = Date.now();
    waitText = "جارٍ البحث عن صاحبك...";
    hideWaitCode();
    if (!strangerOpen) {
      pendingInviteCode = c;
      openPendingInvite();
      return;
    }
    strangerState("waiting");
    try { S.joinWithCode(c); } catch (e) {}
  }

  function openCodeDlg() {
    var d = $("codeDlg");
    if (!d) return;
    var i = $("codeInput");
    if (i) i.value = "";
    d.classList.remove("hidden");
    d.setAttribute("aria-hidden", "false");
    setTimeout(function () { try { if (i) i.focus(); } catch (e) {} }, 120);
  }

  function closeCodeDlg() {
    var d = $("codeDlg");
    if (!d) return;
    d.classList.add("hidden");
    d.setAttribute("aria-hidden", "true");
  }

  function submitCode() {
    var i = $("codeInput");
    var v = i ? i.value : "";
    closeCodeDlg();
    joinByCode(v);
  }

  /* اللي فتح لينك وصاحبه مش أونلاين */
  function inviteMiss() {
    if (!strangerOpen) return;
    inviteJoin = false;
    strangerPanels("miss");
  }

  function inviteFail(text) {
    if (!strangerOpen) return;
    inviteClear();
    waitText = text || "الرابط غير صالح.";
    strangerPanels("wait");
  }

  function missWait() {
    waitText = "مستنيين صاحبك...";
    strangerState("waiting");
  }

  function missQueue() {
    inviteClear();
    waitText = "";
    strangerState("waiting");
    try { window.WaneesStranger.cancelInvite(); } catch (e) {}
  }

  function strangerSys(text) {
    var box = $("strangerChat");
    if (!box) return;
    var d = document.createElement("div");
    d.className = "st-line";
    d.textContent = text;
    box.appendChild(d);
    box.scrollTop = box.scrollHeight;
  }

  var ST_EMOJI = ["❤️", "😂", "😮", "😢", "👍", "🔥"];

  function strangerItem(role, msgId) {
    var box = $("strangerChat");
    if (!box) return null;
    var wrap = document.createElement("div");
    wrap.className = "st-item " + (role === "me" ? "me" : "them");
    if (msgId) wrap.setAttribute("data-id", msgId);
    var row = document.createElement("div");
    row.className = "st-row";
    /* زرار + جنب رسالة الطرف التاني بس — بيفتح الرياكشنات */
    var btn = null;
    if (role !== "me") {
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "st-react-open";
      btn.setAttribute("aria-label", "رياكشن");
      btn.textContent = "+";
      row.appendChild(btn);
    }
    var reacts = document.createElement("div");
    reacts.className = "st-reacts";
    wrap.appendChild(row);
    wrap.appendChild(reacts);
    box.appendChild(wrap);
    box.scrollTop = box.scrollHeight;
    return { wrap: wrap, row: row, btn: btn, reacts: reacts };
  }

  /* علامة VIP على الفقاعة: معيّن صغير على حرفها.
     للطرف التاني بنعتمد على اللي جاي في الرسالة نفسها (meta.vip) —
     مفيش أي سؤال للسيرفر عن حالة الطرف التاني، عشان المجهولية تفضل. */
  function markBubbleVip(node, role, meta) {
    if (!node) return;
    var on = false, tier = "";
    if (role === "me") {
      try { on = vipActive(); } catch (e) { on = false; }
      try { tier = vipTierNow(); } catch (e) { tier = ""; }
    } else {
      on = !!(meta && meta.vip);
      tier = (meta && (meta.tier === "m" || meta.tier === "q" || meta.tier === "y")) ? meta.tier : "";
      if (on && !tier) tier = "m";
    }
    if (!on) return;
    node.classList.add("vip");
    node.insertAdjacentHTML("beforeend", '<span class="vip-mark bub t-' + (tier || "m") + '" dir="ltr" role="button" tabindex="0" aria-label="بلس">بلس</span>');
  }

  function strangerAdd(role, text, msgId, meta) {
    roomLogPush(role, text);
    var it = strangerItem(role, msgId);
    if (!it) return;
    var b = document.createElement("div");
    b.className = "st-msg " + (role === "me" ? "me" : "them");
    b.setAttribute("data-no-i18n", "");
    b.textContent = text;
    markBubbleVip(b, role, meta);
    it.row.insertBefore(b, it.btn || null);
    var box = $("strangerChat");
    if (box) box.scrollTop = box.scrollHeight;
  }

  /* رياكشن: واحد لكل طرف، ولو وصل تاني بيستبدل */
  function strangerReact(msgId, emoji, from) {
    if (!msgId) return;
    var safe = String(msgId).replace(/"/g, "");
    /* الرياكشن بيروح على رسالة الطرف التاني بالظبط — مش على أي رسالة بنفس الرقم */
    var item = document.querySelector('#strangerChat .st-item.them[data-id="' + safe + '"]')
      || document.querySelector('#strangerChat .st-item[data-id="' + safe + '"]');
    if (!item) return;
    var box = item.querySelector(".st-reacts");
    if (!box) return;
    var side = from === "me" ? "me" : "them";
    var pill = box.querySelector('.st-pill[data-from="' + side + '"]');
    if (!pill) {
      pill = document.createElement("span");
      pill.className = "st-pill";
      pill.setAttribute("data-from", side);
      if (side === "me") box.insertBefore(pill, box.firstChild);
      else box.appendChild(pill);
    }
    pill.textContent = String(emoji || "").slice(0, 8);
  }

  function closeEmojiBars() {
    var bars = document.querySelectorAll("#strangerChat .st-emoji-bar");
    for (var i = 0; i < bars.length; i++) bars[i].parentNode.removeChild(bars[i]);
  }

  function toggleEmojiBar(item) {
    if (!item) return;
    var had = item.querySelector(".st-emoji-bar");
    closeEmojiBars();
    if (had) return;
    var bar = document.createElement("div");
    bar.className = "st-emoji-bar";
    bar.innerHTML = ST_EMOJI.map(function (e) {
      return '<button type="button" data-emoji="' + e + '">' + e + "</button>";
    }).join("");
    item.appendChild(bar);
  }

  /* شارة VIP بتاعة الطرف التاني في «غريب» — بتيجي من السيرفر بس (matched.peerVip).
     لو الحقل مش موجود: مفيش أي حاجة معروضة (مش «مجاني»). */
  var peerVipTier = "";
  function strangerPeerVip(v) {
    var tag = $("strangerVipTag");
    var tier = "", lab = "";
    if (v && v !== false) {
      if (typeof v === "object") {
        var plan = String(v.plan || v.vip_plan || "").toLowerCase();
        var d = parseInt(String(v.days || v.vip_days || ""), 10);
        if (plan === "m1") tier = "m";
        else if (plan === "m3") tier = "q";
        else if (plan === "m6") tier = "h";
        else if (plan === "y1") tier = "y";
        else if (isFinite(d) && d > 0) tier = d <= 45 ? "m" : (d <= 120 ? "q" : (d <= 300 ? "h" : "y"));
        else {
          var t = String(v.tier || v.vip_tier || "").toLowerCase();
          if (t === "m" || t === "q" || t === "h" || t === "y") tier = t;
        }
      } else {
        tier = "m";
      }
    }
    peerVipTier = tier;
    var en = false;
    try { en = window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en"; } catch (e) {}
    if (tag) {
      if (!tier) { tag.classList.add("hidden"); tag.textContent = ""; }
      else { tag.textContent = "بلس"; tag.classList.remove("hidden"); }
    }
  }

  /* سطر البلد فوق الشات */
  function strangerCountry(cc) {
    var el = $("strangerCountry");
    if (!el) return;
    if (cc === null || cc === undefined) { el.classList.add("hidden"); el.textContent = ""; return; }
    var code = String(cc || "").toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) {
      el.textContent = "بتتكلم مع حد غريب";
      el.classList.remove("hidden");
      return;
    }
    var flag = "";
    try { flag = flagOf(code); } catch (e) { flag = ""; }
    var name = "";
    try { name = countryName(code) || ""; } catch (e) { name = ""; }
    el.textContent = "بتتكلم مع حد من " + (flag ? flag + " " : "") + (name || code);
    el.classList.remove("hidden");
  }

  /* ستيكر في شات «غريب» (نفس الـ48 ستيكر) */
  function strangerSticker(pack, id, msgId, role) {
    var S = window.WaneesStickers;
    if (!S || !S.has || !S.has(id)) return;
    var it = strangerItem(role === "me" ? "me" : "them", msgId);
    if (!it) return;
    var d = document.createElement("div");
    d.className = "st-msg sticker";
    d.innerHTML = S.html(id, pack === "f" ? "f" : "m");
    it.row.insertBefore(d, it.btn);
  }

  function buildStrangerStickers() {
    var grid = $("strangerStickerGrid");
    var S = window.WaneesStickers;
    if (!grid || !S) return;
    var pack = stickerPack();
    if (grid.getAttribute("data-pack") === pack && grid.childNodes.length) return;
    grid.setAttribute("data-pack", pack);
    grid.innerHTML = S.IDS.map(function (id) {
      return '<button type="button" data-sticker="' + id + '" aria-label="' + id + '">' + S.img(id, pack) + "</button>";
    }).join("");
  }

  function togglePlusMenu(force) {
    var m = $("strangerPlusMenu");
    if (!m) return;
    var show = typeof force === "boolean" ? force : m.classList.contains("hidden");
    m.classList.toggle("hidden", !show);
    if (show) toggleStrangerStickers(false);
  }

  function toggleStrangerStickers(force) {
    var p = $("strangerStickers");
    if (!p) return;
    var show = typeof force === "boolean" ? force : p.classList.contains("hidden");
    if (show) { buildStrangerStickers(); togglePlusMenu(false); }
    p.classList.toggle("hidden", !show);
  }

  function strangerTyping(on) {
    var t = $("strangerTyping");
    if (t) t.classList.toggle("hidden", !on);
    var box = $("strangerChat");
    if (on && box) box.scrollTop = box.scrollHeight;
  }

  function strangerState(s) {
    var msg = $("strangerMsg");
    var form = $("strangerForm");
    var retry = $("strangerRetry");
    var connected = s === "connected";
    if (connected || s === "connecting") {
      gateReset();
      waitText = "";
      myCodeOpen = false;
      inviteJoin = false;
      inviteWaitSeen = false;
      codeFailed = false;
      hideWaitCode();
      if (inviteHost) inviteClear();
    }
    if (connected) strangerPanels("none");
    else if (s === "connecting") strangerPanels("wait");
    else strangerPanels(myCodeOpen ? "mycode" : inviteHost ? "invite" : "wait");
    if (msg) {
      msg.textContent = waitText || (s === "offline" ? "الاتصال قطع. حاول مرة أخرى."
        : s === "connecting" ? "بنجهز التشفير..."
        : "لا يوجد أحد الآن");
    }
    if (retry) retry.classList.toggle("hidden", s === "connecting");
    var invBtn = $("strangerInviteBtn");
    if (invBtn) invBtn.classList.toggle("hidden", s === "connecting");
    if (form) form.classList.toggle("off", !connected);
    try { paintReportBtn(); } catch (e) {}
    if (connected) {
      var i = $("strangerInput");
      if (i) setTimeout(function () { try { i.focus(); } catch (e) {} }, 120);
    }
  }

  /* ===== ١٩٣: تحذير قبل أول دخول + بوابة السن =====
     السيرفر بيقول stranger_age_required، والتطبيق بيعرض خانة تاريخ الميلاد ويبعته
     وبعدها بيكمّل الاتصال. الفحص قبل الاتصال عشان الرسالة تبان من الأول. */
  var STRANGER_WARN_KEY = "wanees.stranger.warned";

  function strangerWarned() {
    try { return window.localStorage.getItem(STRANGER_WARN_KEY) === "1"; } catch (e) { return false; }
  }

  function strangerWarnOk() {
    try { window.localStorage.setItem(STRANGER_WARN_KEY, "1"); } catch (e) {}
    openStranger();
  }

  function strangerApi(method, path, body) {
    var base = T.backend();
    var sess = T.getSession && T.getSession();
    if (!base) return Promise.reject({ status: 0, code: "no-backend" });
    if (!sess || !sess.token) return Promise.reject({ status: 401, code: "no-session" });
    var opts = { method: method, headers: { Authorization: "Bearer " + sess.token } };
    if (body) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    return fetch(base + path, opts).then(function (res) {
      return res.text().then(function (t) {
        var j = {};
        try { j = JSON.parse(t) || {}; } catch (e) { j = {}; }
        return { status: res.status, ok: res.ok, data: j };
      });
    });
  }

  /* رد السيرفر ممكن يجي بأكتر من شكل — بنقرا كل الاحتمالات */
  /* رد السيرفر بيتقري من code الأول (عقد v263)، وبعدين من الحقول القديمة.
     القيم: ok / ask / retry / blocked / "" (مش عارف). */
  function entryVerdict(res) {
    var j = (res && res.data) || {};
    var code = String(j.code || j.error || j.reason || "").toLowerCase();
    if (code === "ok") return "ok";
    if (code === "stranger_age_required" || code === "need_age") return "ask";
    if (code === "stranger_age_blocked" || code === "age_blocked" || code === "blocked") return "blocked";
    if (code === "stranger_age_retry") return "retry";
    if (code === "too_young" || code === "under_16") {
      return (j.can_retry === false || j.tries_left === 0 || j.attempts_left === 0) ? "blocked" : "retry";
    }
    if (j.stranger_blocked === true || j.blocked === true || j.age_blocked === true) return "blocked";
    if (j.need_birth_date === true || j.need_age === true) return "ask";
    if (j.can_stranger === true) return "ok";
    if (j.tries_left === 0 || j.attempts_left === 0) return "blocked";
    return "";
  }

  /* ==========================================================
     ٢١٩: أرقام الحساب من السيرفر
     المستوى والخبرة ولودو وعدّاد تصحيح تاريخ الميلاد — كلها من الحساب.
     بنخزّن آخر رد من السيرفر كنسخة كاش، وما بنخترعش رقم لو مش موجود.
     ========================================================== */
  var STATS_KEY = "wanees_server_stats";

  function numOrNull(v) {
    if (v === null || v === undefined || v === "") return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  function readServerStats(u) {
    var src = u || {};
    var nest = src.stats || src.ludo || src.ludo_stats || {};
    function pick(keys) {
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var v = (src[k] !== undefined && src[k] !== null && src[k] !== "") ? src[k]
              : ((nest[k] !== undefined && nest[k] !== null) ? nest[k] : null);
        var n = numOrNull(v);
        if (n !== null) return n;
      }
      return null;
    }
    return {
      level: pick(["level", "ludo_level", "lvl"]),
      xp: pick(["xp", "ludo_xp", "experience"]),
      xpNext: pick(["xp_next", "xp_max", "next_level_xp", "ludo_xp_next"]),
      games: pick(["ludo_games", "games_played", "games", "ludo_matches"]),
      wins: pick(["ludo_wins", "wins", "ludo_won"]),
      editsLeft: pick(["birth_edits_left", "birth_edits_remaining", "birth_corrections_left"]),
      editsMax: pick(["birth_edits_max", "birth_corrections_max"])
    };
  }

  function statsCache() {
    try { return JSON.parse(localStorage.getItem(STATS_KEY) || "null") || {}; } catch (e) { return {}; }
  }

  function statsSave(patch) {
    var cur = statsCache(), any = false;
    for (var k in patch) {
      if (Object.prototype.hasOwnProperty.call(patch, k) && patch[k] !== null && patch[k] !== undefined) { cur[k] = patch[k]; any = true; }
    }
    if (any) { try { localStorage.setItem(STATS_KEY, JSON.stringify(cur)); } catch (e) {} }
    return cur;
  }

  function noteServerUser(u) {
    if (!u) return;
    var s = readServerStats(u);
    statsSave({ level: s.level, xp: s.xp, xpNext: s.xpNext, games: s.games, wins: s.wins, editsLeft: s.editsLeft, editsMax: s.editsMax });
  }

  function noteEntryData(res) {
    var j = (res && res.data) || null;
    if (!j) return;
    noteServerUser(j.user || j);
    var bd = String(j.birth_date || j.birthDate || "");
    if (bd) { try { saveBirthDate(bd); } catch (e0) {} }
    try { paintProfPage(); } catch (e1) {}
  }

  function strangerEntryCheck() {
    return strangerApi("GET", "/api/stranger/entry").then(function (res) {
      if (res.status === 401) return "auth";
      try { noteEntryData(res); } catch (eNE) {}
      var v = entryVerdict(res);
      if (v) return v;
      return res.ok ? "ok" : "";            /* ok = السيرفر رد وقال مسموح */
    }).catch(function () { return ""; });   /* "" = السيرفر مش عارف أو الشبكة وقعت */
  }

  /* ==========================================================
     تاريخ الميلاد — جزء من الحساب
     ----------------------------------------------------------
     مفيش سؤال تاريخ جوه «غريب» خلاص. التاريخ بيتسأل مرة واحدة بعد
     الدخول (أو أول فتح لحساب قديم مالوش تاريخ)، وبيتحفظ على الحساب:
       POST /api/stranger/birthdate {birth_date}
         → stranger_age_ok | stranger_age_retry | stranger_age_blocked
       GET  /api/stranger/entry
         → ok | stranger_age_required | stranger_age_retry | stranger_age_blocked
     تحت ١٦: الحساب بيدخل عادي، و«غريب» بس هو اللي بيتقفل.
     مفيش محاولة تصحيح: التاريخ جزء من الحساب، والأدمن هو اللي يمسحه.
     ========================================================== */
  var AGE_KEY = "wanees.stranger.age";
  var AGE_MIN = 16;

  function ageUid() {
    try {
      var s = T.getSession && T.getSession();
      var u = (s && (s.user || s.profile)) || {};
      return String(u.id || u.uid || u.email || u.phone || "");
    } catch (e) { return ""; }
  }

  function ageLoad() {
    var raw = null;
    try { raw = JSON.parse(window.localStorage.getItem(AGE_KEY) || "null"); } catch (e) { raw = null; }
    var uid = ageUid();
    var empty = { uid: uid, birth: "", allowed: false, blocked: false };
    if (!raw || typeof raw !== "object") return empty;
    if (raw.uid && uid && raw.uid !== uid) return empty;   /* حساب تاني على نفس الجهاز */
    return {
      uid: uid,
      birth: String(raw.birth || ""),
      allowed: raw.allowed === true,
      blocked: raw.blocked === true
    };
  }

  function ageSave(next) {
    var v = {
      uid: ageUid(),
      birth: String((next && next.birth) || ""),
      allowed: !!(next && next.allowed),
      blocked: !!(next && next.blocked),
      at: Date.now()
    };
    try { window.localStorage.setItem(AGE_KEY, JSON.stringify(v)); } catch (e) {}
    return v;
  }

  /* التاريخ بييجي YYYY-MM-DD من input[type=date]، أو DD/MM/YYYY لو اتكتب بإيد */
  function ageParse(raw) {
    var s = String(raw || "").trim();
    if (!s) return null;
    var y, m, d;
    var iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    var dmy = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
    if (iso) { y = +iso[1]; m = +iso[2]; d = +iso[3]; }
    else if (dmy) { d = +dmy[1]; m = +dmy[2]; y = +dmy[3]; }
    else return null;
    if (!(y > 1900) || m < 1 || m > 12 || d < 1 || d > 31) return null;
    var dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return { y: y, m: m, d: d, iso: y + "-" + ("0" + m).slice(-2) + "-" + ("0" + d).slice(-2) };
  }

  function ageYears(birth) {
    var b = ageParse(birth);
    if (!b) return -1;
    var now = new Date();
    var y = now.getFullYear(), m = now.getMonth() + 1, d = now.getDate();
    var age = y - b.y;
    if (m < b.m || (m === b.m && d < b.d)) age -= 1;
    return age;
  }

  /* ---------- شاشة تاريخ الميلاد (إلزامية بعد الدخول) ---------- */
  function birthGateErr(msg) {
    var e = $("birthGateErr");
    if (e) e.textContent = msg || "";
  }

  var birthGateMode = "new";

  function birthGateShow(mode) {
    var s = $("birthScreen");
    if (!s) return;
    birthGateMode = (mode === "correct") ? "correct" : "new";
    try { homeClose(); } catch (e) {}
    birthGateErr("");
    var left = numOrNull(statsCache().editsLeft);
    var title = $("birthTitle"), sub = $("birthSub"), okb = $("birthGateOk");
    var inp = $("birthGateInput");
    if (birthGateMode === "correct") {
      if (title) title.textContent = "تصحيح تاريخ الميلاد";
      if (sub) {
        sub.textContent = (left === null)
          ? "اكتب تاريخ الميلاد الصحيح، وسيُحفظ على حسابك."
          : (left <= 0
              ? "استنفدت مرات التصحيح. تغيير تاريخ الميلاد صار عن طريق الدعم."
              : (left === 1 ? "باقي محاولة تصحيح واحدة على حسابك." : "باقي " + arDigits(left) + " محاولات تصحيح على حسابك."));
      }
      if (okb) okb.textContent = (left !== null && left <= 0) ? "تواصل مع الدعم" : "حفظ التصحيح";
      var cur = currentBirthDate();
      if (inp && cur) {
        var mm = String(cur).match(/^(\d{4})-(\d{2})-(\d{2})$/);
        inp.value = mm ? (mm[3] + "/" + mm[2] + "/" + mm[1]) : cur;
      }
    } else {
      if (title) title.textContent = "تاريخ الميلاد";
      if (sub) sub.textContent = "نحتاج تاريخ ميلادك مرة واحدة على حسابك. «غريب» لمن هم في السادسة عشرة أو أكبر، وباقي التطبيق للجميع.";
      if (okb) okb.textContent = "متابعة";
    }

    s.classList.add("open");
    s.setAttribute("aria-hidden", "false");
  }

  function birthGateClose() {
    var s = $("birthScreen");
    if (s) { s.classList.remove("open"); s.setAttribute("aria-hidden", "true"); }
    birthGateErr("");
  }

  function birthGateDone(birth, allowed, blocked) {
    ageSave({ birth: birth, allowed: allowed, blocked: blocked });
    saveBirthDate(birth);
    birthGateClose();
    try { homeOpen(); } catch (e) {}
  }

  function birthGateSubmit() {
    if (birthGateMode === "correct") {
      var leftNow = numOrNull(statsCache().editsLeft);
      if (leftNow !== null && leftNow <= 0) {
        try { window.open("https://wa.me/201117802997", "_blank", "noopener"); } catch (e9) {}
        return;
      }
    }
    var inp = $("birthGateInput");
    var b = ageParse(inp && inp.value);
    if (!b) { birthGateErr("اكتب التاريخ بصيغة يوم/شهر/سنة، مثل 04/05/1999."); return; }
    var yrs = ageYears(b.iso);
    if (yrs < 0) { birthGateErr("تاريخ الميلاد لا يكون في المستقبل."); return; }
    if (yrs > 110) { birthGateErr("تأكد من سنة الميلاد."); return; }
    var btn = $("birthGateOk");
    if (btn) { btn.disabled = true; btn.textContent = "لحظة..."; }
    var restore = function () {
      if (!btn) return;
      btn.disabled = false;
      var lf = numOrNull(statsCache().editsLeft);
      btn.textContent = (birthGateMode === "correct")
        ? ((lf !== null && lf <= 0) ? "تواصل مع الدعم" : "حفظ التصحيح")
        : "متابعة";
    };
    birthGateErr("");
    var wasCorrect = (birthGateMode === "correct");
    var body = { birth_date: b.iso };
    if (wasCorrect) body.correct = true;
    strangerApi("POST", "/api/stranger/birthdate", body).then(function (res) {
      restore();
      var v = entryVerdict(res);
      var code = String((res.data && (res.data.code || res.data.error)) || "").toLowerCase();
      try { noteEntryData(res); } catch (eND) {}
      if (v === "ok") {
        birthGateDone(b.iso, true, false);
        if (wasCorrect) toast("تم حفظ تاريخ الميلاد على حسابك.");
        return;
      }
      /* تحت ١٦: الحساب بيدخل، و«غريب» بس هو اللي بيتقفل */
      if (v === "blocked" || v === "retry") { birthGateDone(b.iso, false, true); return; }
      if (res.status === 400 || code === "bad_birth_date") { birthGateErr("اكتب تاريخ ميلاد صحيح."); return; }
      /* السيرفر ما أكّدش: بنقفل الشاشة من غير أي تصريح، و«غريب» بيفضل مقفول */
      birthGateDone(b.iso, false, false);
      toast("تعذّر التحقق من تاريخ الميلاد الآن. سيبقى «غريب» مغلقًا حتى يؤكده الخادم.");
    }).catch(function () {
      restore();
      birthGateDone(b.iso, false, false);
      toast("تعذّر الاتصال للتحقق من تاريخ الميلاد. سيبقى «غريب» مغلقًا حتى يتأكد.");
    });
  }

  /* لو الشاشة اتقفلت في نفس اللحظة (سباق مع فتح الرئيسية)، بنعيد فتحها
     عشان الحالة تبان للمستخدم بدل شاشة فاضية */
  function strangerScreenAssert() {
    var scr = $("strangerScreen");
    if (!scr) return;
    if (!strangerOpen) strangerOpen = true;
    if (!scr.classList.contains("open")) { scr.classList.add("open"); scr.setAttribute("aria-hidden", "false"); }
  }

  /* السيرفر مش عارف: «غريب» مقفول مع إعادة محاولة واضحة */
  function strangerRetryShow() {
    strangerScreenAssert();
    if (!strangerOpen) return;
    try { window.WaneesStranger.stop(); } catch (e) {}
    strangerState("waiting");
    strangerPanels("retry");
  }

  function strangerRetryAgain() {
    if (!strangerOpen) return;
    strangerPanels("wait");
    strangerEntryCheck().then(function (v) {
      if (!strangerOpen) return;
      if (v === "ok") { closeStranger(); openStranger(); return; }
      if (v === "ask") { closeStranger(); birthGateShow(); return; }
      if (v === "retry" || v === "blocked") { strangerAgeBlockShow(); return; }
      strangerRetryShow();
    }).catch(function () { strangerRetryShow(); });
  }

  /* «غريب» مقفول على الحساب: الشاشة اللي بتقول إن باقي التطبيق شغال */
  function strangerAgeBlockShow() {
    strangerScreenAssert();
    if (!strangerOpen) return;
    try { window.WaneesStranger.stop(); } catch (e) {}
    strangerState("waiting");
    strangerPanels("ageblock");
  }

  /* بيتنادى بعد أي دخول وعند فتح التطبيق: بيوقف أي حساب مالوش تاريخ */
  function birthGateMaybe() {
    var sess = T.getSession && T.getSession();
    if (!sess || !sess.token) return;
    strangerEntryCheck().then(function (v) {
      var st = ageLoad();
      if (v === "ask") {
        if (st.birth) {
          /* محلي معاه تاريخ والسيرفر لسه مش حافظه: بنبعته بدل ما نسأل تاني */
          strangerApi("POST", "/api/stranger/birthdate", { birth_date: st.birth }).then(function (res) {
            var w = entryVerdict(res);
            if (w === "ok") { ageSave({ birth: st.birth, allowed: true, blocked: false }); birthGateClose(); return; }
            if (w === "blocked" || w === "retry") { ageSave({ birth: st.birth, allowed: false, blocked: true }); birthGateClose(); return; }
            birthGateShow();
          }).catch(function () { birthGateClose(); });
          return;
        }
        birthGateShow();
        return;
      }
      if (v === "ok") {
        if (st.blocked || !st.allowed) ageSave({ birth: st.birth, allowed: true, blocked: false });
        return;
      }
      if (v === "blocked" || v === "retry") {
        ageSave({ birth: st.birth, allowed: false, blocked: true });
      }
      /* v === "": السيرفر مش عارف (شبكة أو خطأ). مفيش تصريح هنا،
         و«غريب» بيفضل مقفول عند فتحه لحد ما يتحقق. */
    }).catch(function () {});
  }

  function openStranger() {
    var S = window.WaneesStranger;
    if (!S) { toast("هذا القسم غير متاح الآن."); return; }
    var sess = T.getSession && T.getSession();
    if (!sess || !sess.token) { showAuth(pendingAuthMsg || ""); return; }
    if (!sessionAlive(sess)) { sessionLost(AUTH_EXPIRED_MSG); return; }
    strangerOpen = true;
    var box = $("strangerChat");
    if (box) box.innerHTML = "";
    var inp = $("strangerInput");
    if (inp) inp.value = "";
    paintSendState();
    paintMediaLocks();
    strangerTyping(false);
    toggleStrangerStickers(false);
    closeEmojiBars();
    var scr0 = $("strangerScreen");
    scr0.classList.add("open");
    scr0.setAttribute("aria-hidden", "false");
    /* «غريب» للحسابات المربوطة بس — الضيف بنوريه شاشة الربط
       ومنفتحش سوكت اللوبي أصلاً عشان مايترفضش من السيرفر */
    if (banActive()) {
      try { closeStranger(); } catch (e) {}
      showBanScreen();
      return;
    }
    if (isGuestSession(sess)) {
      inviteClear();
      inviteJoin = false;
      waitText = "";
      hideWaitCode();
      strangerState("waiting");      /* يقفل خانة الكتابة */
      gateSet("link");
      strangerPanels("link");
      return;
    }
    if (!strangerWarned()) {
      gateReset();
      waitText = "";
      hideWaitCode();
      strangerState("waiting");
      strangerPanels("warn");
      return;
    }
    gateReset();
    if (!pendingInviteCode) {
      inviteClear();
      myCodeOpen = false;
      inviteJoin = false;
      inviteWaitSeen = false;
      codeFailed = false;
      waitText = "";
      hideWaitCode();
    }
    strangerState("waiting");
    var scr = $("strangerScreen");
    scr.classList.add("open");
    scr.setAttribute("aria-hidden", "false");
    strangerEntryCheck().then(function (verdict) {
      if (verdict === "auth") { closeStranger(); sessionLost(AUTH_EXPIRED_MSG); return; }
      if (!strangerOpen) return;
      /* التاريخ بقى على الحساب: «غريب» بيفتح على طول، والمقفول بس هو اللي بيشوف الشاشة */
      if (verdict === "retry" || verdict === "blocked") { strangerAgeBlockShow(); return; }
      if (verdict === "ok") {
        var stP = ageLoad();
        if (stP.blocked || !stP.allowed) ageSave({ birth: stP.birth, allowed: true, blocked: false });
      } else if (verdict === "ask") {
        /* مفيش تاريخ على الحساب: «غريب» مفتوحش — بنسأل الأول */
        try { window.WaneesStranger.stop(); } catch (e1) {}
        closeStranger();
        birthGateShow();
        return;
      } else {
        /* السيرفر مش عارف (شبكة/خطأ) أو رد غير مفهوم: مقفول لحد ما نتحقق */
        strangerRetryShow();
        return;
      }
    S.start({
      invite: pendingInviteCode || "",
      vip: function () { try { return vipActive(); } catch (e) { return false; } },
      vipTier: function () { try { return vipTierNow(); } catch (e) { return ""; } },
      sys: strangerSys,
      add: strangerAdd,
      typing: strangerTyping,
      state: strangerState,
      inviteMiss: inviteMiss,
      inviteWaiting: inviteWaiting,
      inviteFail: inviteFail,
      keyFail: strangerKeyFail,
      codeUsed: strangerCodeUsed,
      codeInvalid: strangerCodeInvalid,
      requeued: strangerRequeued,
      linkRequired: strangerLinkRequired,
      needProfile: strangerNeedProfile,
      queue: strangerQueue,
      reset: function () {
        var c = $("strangerChat");
        if (c) c.innerHTML = "";
        roomLog = [];
        strangerTyping(false);
      },
      sticker: strangerSticker,
      react: strangerReact,
      mediaStart: strangerMediaStart,
      media: strangerMedia,
      progress: strangerProgress,
      progressIn: strangerProgressIn,
      mediaLocked: strangerMediaLocked,
      banned: function (info) {
        var b = {
          reason: (info && info.reason) || "",
          until: Number((info && info.until) || 0),
          bannedAt: Date.now(),
          appealPending: !!(info && info.appeal_pending),
          canAppeal: (info && info.can_appeal === false) ? false : true
        };
        strangerState("waiting");
        try { window.WaneesStranger.stop(); } catch (e) {}
        showBanScreen(b);
      },
      unbanned: function () {
        try { saveBan({}); } catch (e) {}
        try { hideBanScreen(); } catch (e) {}
        try { toast(T18("تم رفع الحظر عن حسابك.")); } catch (e) {}
        try { if (typeof myInviteCode !== "undefined") paintInviteCard(); } catch (e) {}
      },
      country: strangerCountry,
      peerVip: strangerPeerVip,
      fail: function (code) {
        if (code === "session-expired" || code === "session-invalid") {
          closeStranger();
          sessionLost("انتهى وقت الجلسة. سجّل الدخول مرة أخرى للعودة إلى «غريب».");
        }
      },
      /* السيرفر قفل بـneed_age / under_16 */
      needAge: function () { birthGateMaybe(); },
      underAge: strangerAgeBlockShow,
      ageOrLink: function () {
        strangerEntryCheck().then(function (v) {
          if (v === "retry" || v === "blocked" || ageLoad().blocked) strangerAgeBlockShow();
          else strangerLinkRequired();
        });
      }
    });
    });
  }

  function closeStranger() {
    if (!strangerOpen) return;
    strangerOpen = false;
    recCancel(true);
    togglePlusMenu(false);
    inviteClear();
    myCodeOpen = false;
    inviteJoin = false;
    waitText = "";
    strangerPanels("wait");
    toggleStrangerStickers(false);
    closeEmojiBars();
    try { window.WaneesStranger.stop(); } catch (e) {}
    var scr = $("strangerScreen");
    if (scr) {
      scr.classList.remove("open");
      scr.setAttribute("aria-hidden", "true");
    }
  }

  function strangerAnother() {
    if (!window.WaneesStranger || !window.WaneesStranger.isRunning()) { openStranger(); return; }
    recCancel(true);
    roomLog = [];
    var box = $("strangerChat");
    if (box) box.innerHTML = "";
    var inp = $("strangerInput");
    if (inp) inp.value = "";
    strangerTyping(false);
    toggleStrangerStickers(false);
    inviteClear();                 /* اختار غريب آخر: الدعوة بتتلغي */
    inviteJoin = false;
    waitText = "";
    strangerState("waiting");
    try { window.WaneesStranger.another(); } catch (e) {}
  }

  function strangerRetry() {
    if (!window.WaneesStranger || !window.WaneesStranger.isRunning()) { openStranger(); return; }
    strangerState("waiting");
    try { window.WaneesStranger.retry(); } catch (e) {}
  }

  /* زرار الإرسال بيبان خفيف وهو فاضي — زي واتساب */
  function paintSendState() {
    var inp = $("strangerInput"), b = $("strangerSend");
    if (!inp || !b) return;
    b.classList.toggle("dim", !String(inp.value || "").trim());
  }

  function strangerSend() {
    togglePlusMenu(false);
    var inp = $("strangerInput");
    if (!inp) return;
    var text = (inp.value || "").trim();
    if (!text) return;
    /* ١٩٣: الفلتر في المتصفح قبل التشفير — السيرفر مش شايف النص */
    try {
      var chk = window.WaneesStranger.checkText ? window.WaneesStranger.checkText(text) : null;
      if (chk && chk.ok === false) {
        strangerSys("هذه الرسالة غير مسموحة هنا.");
        inp.value = "";
        paintSendState();
        return;
      }
    } catch (e0) {}
    var ok = false;
    try { ok = window.WaneesStranger.say(text); } catch (e) { ok = false; }
    if (!ok) { toast("لا يوجد أحد متصل الآن."); return; }
    inp.value = "";
    paintSendState();
    toggleStrangerStickers(false);
    closeEmojiBars();
    try { inp.focus(); } catch (e) {}
  }

  /* ===== صور وتسجيل صوتي في «غريب» (للمشتركين) ===== */
  function isVip() { return vipActive(); }

  function paintMediaLocks() {
    var locked = !isVip();
    /* سطر «غريب»: للمشترك «محادثة» بس، وللمجاني بنفسّر القفل اللي جنب الصورة والصوت */
    var mode = $("strangerMode");
    if (mode) {
      mode.textContent = locked
        ? "محادثة — الصور والرسائل الصوتية في «ونيس بلس»"
        : "محادثة";
    }
    [["strangerImgBtn", "صورة"], ["strangerVoiceBtn", "تسجيل صوتي"]].forEach(function (pair) {
      var b = $(pair[0]);
      if (!b) return;
      b.classList.toggle("locked", locked);
      b.setAttribute("aria-label", locked ? (pair[1] + " — للمشتركين") : pair[1]);
      b.setAttribute("aria-disabled", locked ? "true" : "false");
    });
  }

  /* غير مشترك: الزرار بيفتح شاشة الاشتراك بدل ما يرمي رسالة خطأ */
  function mediaGate() {
    if (isVip()) return true;
    closeEmojiBars();
    togglePlusMenu(false);
    openVip();
    return false;
  }

  /* صورة: نضغطها لأقصى ٢٠٠ كيلو قبل التشفير */
  function downscaleTo(file, maxBytes) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 1280, w = img.width, h = img.height;
        if (w > max || h > max) {
          var k = Math.min(max / w, max / h);
          w = Math.round(w * k); h = Math.round(h * k);
        }
        var c = document.createElement("canvas");
        c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        var round = 0, q = 0.82;
        function attempt() {
          c.toBlob(function (blob) {
            if (!blob) { reject(new Error("image")); return; }
            if (blob.size <= maxBytes || round >= 4) { resolve(blob); return; }
            if (q > 0.45) { q -= 0.12; attempt(); return; }
            round += 1; q = 0.75;
            var c2 = document.createElement("canvas");
            c2.width = Math.max(240, Math.round(c.width * 0.75));
            c2.height = Math.max(240, Math.round(c.height * 0.75));
            c2.getContext("2d").drawImage(c, 0, 0, c2.width, c2.height);
            c = c2;
            attempt();
          }, "image/jpeg", q);
        }
        attempt();
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("image")); };
      img.src = url;
    });
  }

  function pickStrangerImage() {
    if (!mediaGate()) return;
    var S = window.WaneesStranger;
    if (!S || !S.mediaReady || !S.mediaReady()) { toast("انتظر لحظة حتى يجهز الاتصال."); return; }
    var f = $("strangerImgInput");
    if (f) { f.value = ""; f.click(); }
  }

  function sendStrangerImage(file) {
    if (!file) return;
    var S = window.WaneesStranger;
    if (!S || !S.mediaReady || !S.mediaReady()) { toast("انتظر لحظة حتى يجهز الاتصال."); return; }
    downscaleTo(file, 200 * 1024).then(function (blob) {
      return S.sendMedia("image", blob, { name: file.name || "" });
    }).then(function (mid) {
      if (!mid) toast("الصورة ما اتبعتتش. حاول مرة أخرى.");
    }).catch(function () { toast("لا أستطيع قراءة هذه الصورة."); });
  }

  /* صوت: تسجيل بالضغط مرة، وأقصى ٦٠ ثانية */
  var rec = { mr: null, stream: null, chunks: [], t0: 0, timer: null, mime: "" };

  function recPaint() {
    var t = $("strangerRecTime");
    if (!t) return;
    var s = Math.max(0, Math.min(60, Math.round((Date.now() - rec.t0) / 1000)));
    t.textContent = Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
  }

  function recShow(on) {
    var r = $("strangerRec");
    if (r) r.classList.toggle("hidden", !on);
    if (on) { var i = $("strangerRecTime"); if (i) i.textContent = "0:00"; }
  }

  function recStopTracks() {
    try { if (rec.stream) rec.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    rec.stream = null;
  }

  function recCancel(silent) {
    clearInterval(rec.timer); rec.timer = null;
    var mr = rec.mr;
    rec.mr = null;
    rec.chunks = [];
    if (mr && mr.state !== "inactive") { try { mr.onstop = null; mr.stop(); } catch (e) {} }
    recStopTracks();
    recShow(false);
    if (!silent) toast("اتلغى التسجيل.");
  }

  function sendStrangerVoice(blob) {
    var S = window.WaneesStranger;
    if (!S || !S.sendMedia) return;
    S.sendMedia("voice", blob).then(function (mid) {
      if (!mid) toast("التسجيل ما اتبعتش. حاول مرة أخرى.");
    });
  }

  function recStart() {
    try { interruptSpeech(); } catch (e0) {}
    if (!mediaGate()) return;
    if (rec.mr) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      toast("هذا الجهاز لا يسجل صوتًا."); return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      rec.stream = stream;
      var mime = "";
      ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].some(function (m) {
        try { if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) { mime = m; return true; } } catch (e) {}
        return false;
      });
      var mr;
      try {
        mr = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 16000 }) : new MediaRecorder(stream);
      } catch (e) {
        try { mr = new MediaRecorder(stream); } catch (e2) {
          recCancel(true); toast("لا نستطيع التسجيل على هذا الجهاز."); return;
        }
      }
      rec.mr = mr; rec.chunks = []; rec.mime = mr.mimeType || mime || "";
      mr.ondataavailable = function (e) { if (e.data && e.data.size) rec.chunks.push(e.data); };
      mr.onstop = function () {
        var parts = rec.chunks.slice(), m = rec.mime;
        rec.chunks = []; rec.mr = null;
        clearInterval(rec.timer); rec.timer = null;
        recStopTracks();
        recShow(false);
        var blob = null;
        try { blob = new Blob(parts, { type: m || "audio/webm" }); } catch (e) { blob = null; }
        if (!blob || !blob.size) { toast("التسجيل طلع فاضي. حاول مرة أخرى."); return; }
        sendStrangerVoice(blob);
      };
      mr.start();
      rec.t0 = Date.now();
      recShow(true);
      recPaint();
      clearInterval(rec.timer);
      rec.timer = setInterval(function () {
        recPaint();
        if (Date.now() - rec.t0 >= 60000) recSend();
      }, 250);
    }).catch(function () {
      toast("لا نستطيع الوصول إلى الميكروفون. تأكد من منح الإذن بالتسجيل.");
    });
  }

  function recSend() {
    if (!rec.mr) return;
    clearInterval(rec.timer); rec.timer = null;
    var mr = rec.mr;
    if (mr.state !== "inactive") { try { mr.stop(); } catch (e) {} }
  }

  /* عرض الصورة/الصوت في الشات */
  function stMediaItem(role, mid) {
    var safe = String(mid || "").replace(/"/g, "");
    var box = $("strangerChat");
    if (box && safe) {
      var found = box.querySelector('.st-item[data-id="' + safe + '"]');
      if (found) {
        return {
          wrap: found,
          row: found.querySelector(".st-row"),
          btn: found.querySelector(".st-react-open"),
          reacts: found.querySelector(".st-reacts")
        };
      }
    }
    return strangerItem(role, mid);
  }

  function strangerMediaStart(role, mid, kind) {
    roomLogPush(role, kind === "voice" ? "[تسجيل صوتي]" : "[صورة]");
    var it = stMediaItem(role, mid);
    if (!it || !it.row) return;
    var b = document.createElement("div");
    b.className = "st-msg media loading " + (role === "me" ? "me" : "them");
    b.setAttribute("data-media", "1");
    b.innerHTML = '<span class="st-spin"></span><span class="st-media-note">' +
      (kind === "voice" ? "تسجيل بيوصل…" : "صورة بتوصل…") + "</span>";
    it.row.insertBefore(b, it.btn || null);
    var box = $("strangerChat");
    if (box) box.scrollTop = box.scrollHeight;
  }

  function strangerMedia(role, mid, kind, url, mime, meta) {
    if (!url) return;
    var it = stMediaItem(role, mid);
    if (!it || !it.row) return;
    var b = document.createElement("div");
    b.className = "st-msg media " + (role === "me" ? "me" : "them");
    b.setAttribute("data-media", "1");
    if (kind === "voice") {
      b.appendChild(buildAudio(url));
    } else {
      var img = document.createElement("img");
      img.src = url;
      img.alt = "صورة";
      img.decoding = "async";
      img.className = "st-pic";
      /* الصورة في الشات صغيرة، والضغط عليها بيفتحها بالحجم الكامل */
      img.addEventListener("click", function () { try { openLightbox(url); } catch (e) {} });
      img.onload = function () {
        var bx = $("strangerChat");
        if (bx) bx.scrollTop = bx.scrollHeight;
      };
      b.appendChild(img);
    }
    var note = document.createElement("div");
    note.className = "st-media-note";
    if (role === "me") { note.textContent = "جارٍ الإرسال…"; b.appendChild(note); }
    markBubbleVip(b, role, meta);
    var old = it.row.querySelector('[data-media="1"]');
    if (old && old.parentNode) old.parentNode.replaceChild(b, old);
    else it.row.insertBefore(b, it.btn || null);
    var box = $("strangerChat");
    if (box) box.scrollTop = box.scrollHeight;
  }

  /* الملف اللي جاي من الطرف التاني: نسبة الوصول */
  /* مشغّل صوت صغير: زرار تشغيل + موجة من الصوت نفسه + المدة */
  function fmtTime(sec) {
    var s2 = Math.max(0, Math.round(Number(sec) || 0));
    return Math.floor(s2 / 60) + ":" + ("0" + (s2 % 60)).slice(-2);
  }

  function paintWave(wave, ratio) {
    if (!wave) return;
    var bars = wave.children;
    var n = bars.length;
    var upto = Math.round(n * Math.max(0, Math.min(1, ratio)));
    for (var i = 0; i < n; i++) bars[i].classList.toggle("on", i < upto);
  }

  function decodePeaks(url, count) {
    return new Promise(function (resolve) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || !window.fetch) { resolve(null); return; }
      fetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
        var ctx = new AC();
        ctx.decodeAudioData(buf, function (audio) {
          try {
            var data = audio.getChannelData(0);
            var step = Math.floor(data.length / count) || 1;
            var peaks = [], max = 0.0001;
            for (var i = 0; i < count; i++) {
              var sum = 0, start = i * step;
              for (var j = 0; j < step; j += 32) sum += Math.abs(data[start + j] || 0);
              var v = sum / Math.max(1, Math.floor(step / 32));
              peaks.push(v);
              if (v > max) max = v;
            }
            peaks = peaks.map(function (v) { return Math.max(0.12, Math.min(1, v / max)); });
            try { ctx.close(); } catch (e) {}
            resolve(peaks);
          } catch (e) { resolve(null); }
        }, function () { resolve(null); });
      }).catch(function () { resolve(null); });
    });
  }

  function buildAudio(url) {
    var wrap = document.createElement("div");
    wrap.className = "st-audio";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "st-play";
    btn.setAttribute("aria-label", "تشغيل");
    var PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5l10.5 6.5L8 18.5z"/></svg>';
    var PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z"/></svg>';
    btn.innerHTML = PLAY;
    var wave = document.createElement("div");
    wave.className = "st-wave";
    var BARS = 24;
    for (var i = 0; i < BARS; i++) {
      var sp = document.createElement("span");
      sp.style.height = "30%";
      wave.appendChild(sp);
    }
    var dur = document.createElement("span");
    dur.className = "st-dur";
    dur.textContent = "0:00";
    var au = document.createElement("audio");
    au.preload = "metadata";
    au.src = url;
    au.onloadedmetadata = function () {
      dur.textContent = fmtTime(au.duration);
      paintWave(wave, 0);
    };
    decodePeaks(url, BARS).then(function (peaks) {
      if (!peaks) return;
      for (var i2 = 0; i2 < BARS; i2++) {
        if (wave.children[i2]) wave.children[i2].style.height = Math.round(peaks[i2] * 100) + "%";
      }
    });
    btn.addEventListener("click", function () {
      if (au.paused) { var pr = au.play(); if (pr && pr.catch) pr.catch(function () {}); }
      else au.pause();
    });
    au.addEventListener("play", function () { btn.innerHTML = PAUSE; btn.classList.add("on"); });
    au.addEventListener("pause", function () { btn.innerHTML = PLAY; btn.classList.remove("on"); });
    au.addEventListener("timeupdate", function () {
      var p = au.duration ? (au.currentTime / au.duration) : 0;
      paintWave(wave, p);
      dur.textContent = fmtTime(au.currentTime);
    });
    au.addEventListener("ended", function () {
      paintWave(wave, 0);
      dur.textContent = fmtTime(au.duration);
    });
    wrap.appendChild(btn);
    wrap.appendChild(wave);
    wrap.appendChild(dur);
    return wrap;
  }

  function strangerProgressIn(fid, got, total, bad) {
    var safe = String(fid || "").replace(/"/g, "");
    if (!safe) return;
    var item = document.querySelector('#strangerChat .st-item[data-id="' + safe + '"]');
    if (!item) return;
    var note = item.querySelector(".st-media-note");
    if (!note) return;
    if (bad) { note.textContent = "الملف ما وصلش كامل."; return; }
    if (!total) return;
    note.textContent = "بيوصل… " + Math.round((got / total) * 100) + "%";
  }

  /* السيرفر رفض الوسائط: الحساب غير مشترك */
  function strangerMediaLocked() {
    toast("الصور والتسجيل للمشتركين في «ونيس بلس».");
    openVip();
  }

  function strangerProgress(mid, done, total, ok, err) {
    var safe = String(mid || "").replace(/"/g, "");
    if (!safe) return;
    var item = document.querySelector('#strangerChat .st-item[data-id="' + safe + '"]');
    if (!item) return;
    var note = item.querySelector(".st-media-note");
    if (!note) return;
    if (err === "big") { note.textContent = "الملف كبير جدًا. حاول ملفًا أصغر."; return; }
    if (err === "fail") { note.textContent = "ما اتبعتش. حاول مرة أخرى."; return; }
    if (ok) {
      note.textContent = "اتبعت.";
      setTimeout(function () { if (note.parentNode) note.textContent = ""; }, 1800);
      return;
    }
    note.textContent = total > 1 ? ("جارٍ الإرسال… " + Math.round((done / total) * 100) + "%") : "جارٍ الإرسال…";
  }

  /* ===== وقف الحساب ===== */
  var banInfo = { reason: "", until: 0, bannedAt: 0, appealPending: false, canAppeal: true, appeal: null,
                  appealCount: 0, appealLimit: 3, appealExhausted: false,
                  msg: "", appealMsg: "", exhaustedMsg: "" };
  var banTick = null;

  function loadBan() {
    try {
      var b = JSON.parse(localStorage.getItem("wanees_ban") || "null");
      if (b && (b.reason || b.until)) {
        banInfo = {
          reason: String(b.reason || ""),
          until: Number(b.until) || 0,
          bannedAt: Number(b.bannedAt) || 0,
          appealPending: !!b.appealPending,
          canAppeal: b.canAppeal === false ? false : true,
          appeal: (b.appeal && typeof b.appeal === "object") ? b.appeal : null,
          appealCount: Number(b.appealCount || 0),
          appealLimit: Number(b.appealLimit || 3),
          appealExhausted: !!b.appealExhausted,
          msg: String(b.msg || ""),
          appealMsg: String(b.appealMsg || ""),
          exhaustedMsg: String(b.exhaustedMsg || "")
        };
      }
    } catch (e) {}
  }

  /* مفيش حاجة اسمها حظر دائم في وش المستخدم:
     أي حظر مالوش تاريخ نهاية بيتعامل كـ٧ سنين من يوم الحظر، وبيتعرض بتاريخ. */
  var BAN_MAX_YEARS_MS = 7 * 365 * 86400000;
  function banEndsAt(info) {
    if (info && info.until) return Number(info.until);
    var from = (info && info.bannedAt) ? Number(info.bannedAt) : Date.now();
    return from + BAN_MAX_YEARS_MS;
  }

  function saveBan(b) {
    banInfo = {
      reason: String((b && b.reason) || ""),
      until: Number((b && b.until) || 0),
      bannedAt: Number((b && b.bannedAt) || 0),
      appealPending: !!(b && b.appealPending),
      canAppeal: (b && b.canAppeal === false) ? false : true,
      appeal: (b && b.appeal && typeof b.appeal === "object") ? b.appeal : null,
      appealCount: Number((b && b.appealCount) || 0),
      appealLimit: Number((b && b.appealLimit) || 3),
      appealExhausted: !!(b && b.appealExhausted),
      msg: String((b && b.msg) || ""),
      appealMsg: String((b && b.appealMsg) || ""),
      exhaustedMsg: String((b && b.exhaustedMsg) || "")
    };
    /* الحظر المفتوح بياخد نهاية حقيقية قبل ما يتخزن */
    if ((banInfo.reason || banInfo.bannedAt) && !banInfo.until) banInfo.until = banEndsAt(banInfo);
    try {
      if (banInfo.reason || banInfo.until) localStorage.setItem("wanees_ban", JSON.stringify(banInfo));
      else localStorage.removeItem("wanees_ban");
    } catch (e) {}
  }

  /* أي رقم أو نص تاريخ من السيرفر → مللي ثانية */
  function toMs(v) {
    if (v == null || v === "") return 0;
    if (typeof v === "number") return v > 1e12 ? v : v * 1000;
    var t = Date.parse(String(v));
    return isFinite(t) ? t : 0;
  }

  /* جسم رد السيرفر لما يكون الحساب محظور: بنقرا من أكتر من شكل ممكن */
  function banInfoFromPayload(p) {
    var j = p || {};
    var b = (j.ban && typeof j.ban === "object") ? j.ban : j;
    var u = (j.user && typeof j.user === "object") ? j.user : {};
    var until = toMs(b.banned_until != null ? b.banned_until : u.banned_until);
    var at = toMs(b.banned_at != null ? b.banned_at : u.banned_at);
    var pend = b.appeal_pending != null ? b.appeal_pending : u.appeal_pending;
    var can = b.can_appeal != null ? b.can_appeal : u.can_appeal;
    var ap = (b.appeal && typeof b.appeal === "object") ? b.appeal
      : ((j.appeal && typeof j.appeal === "object") ? j.appeal : null);
    return {
      reason: String(b.ban_reason || b.reason || u.ban_reason || ""),
      until: until,
      bannedAt: at,
      appealPending: pend === true || pend === 1 || pend === "1",
      canAppeal: can === false || can === 0 || can === "0" ? false : true,
      msg: String(b.message || u.message || j.message || ""),
      appealCount: Number(b.appeal_count != null ? b.appeal_count : (u.appeal_count != null ? u.appeal_count : 0)) || 0,
      appealLimit: Number(b.appeal_limit != null ? b.appeal_limit : (u.appeal_limit != null ? u.appeal_limit : 3)) || 3,
      appeal: ap ? {
        message: String(ap.message || ""),
        status: String(ap.status || ""),
        resolution: ap.resolution ? String(ap.resolution) : "",
        resolvedAt: toMs(ap.resolved_at),
        canAppealAgainAt: toMs(ap.can_appeal_again_at)
      } : null
    };
  }

  function banDateText(ms) {
    var d = new Date(ms);
    var loc = uiLoc();
    try {
      var day = new Intl.DateTimeFormat(loc, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
      var time = new Intl.DateTimeFormat(loc, { hour: "numeric", minute: "2-digit" }).format(d);
      return day + " · " + time;
    } catch (e) { return d.toLocaleString(loc); }
  }

  /* عدّ فصحى: ١ / ٢ / ٣..١٠ / ١١+ (المفعول به المنصوب) */
  function fushaCount(n, one, two, many, manyPlus) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n <= 10) return arNum(n) + " " + many;
    return arNum(n) + " " + (manyPlus || many);
  }

  /* ============ عدّاد الوقت: دالة واحدة لكل مكان ============
     شاشة الحظر، شيت VIP، وأي مدة في التطبيق بتمرق من هنا.
       days   = floor(totalHours / 24)
       hours  = totalHours % 24
       minutes= floor(totalMs / 60000) % 60
     فوق ٣٠ يوم بنعرض سنين وشهور بدل رقم كبير.
     مفيش تنوين ومفيش تكرار (مفيش «يومان ويومان»). */
  function formatRemaining(ms) {
    ms = Number(ms) || 0;
    var en = false;
    try { en = window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en"; } catch (e) {}
    if (ms <= 0) return en ? "Done" : "خلص";

    var totalMins = Math.floor(ms / 60000);
    /* تقريب لأقرب ساعة: ٢ ساعة و٥٩ دقيقة تتقري «٣ ساعات» مش «ساعتان و٥٩ دقيقة» */
    if (totalMins % 60 >= 55) totalMins += 60 - (totalMins % 60);
    var totalHours = Math.floor(totalMins / 60);
    var days = Math.floor(totalHours / 24);
    var hours = totalHours % 24;
    var mins = totalMins % 60;

    /* وحدة واحدة بالعربي أو بالإنجليزي */
    var U = {
      day:   ["يوم واحد", "يومان", "أيام", "يوم", "day", "days"],
      hour:  ["ساعة واحدة", "ساعتان", "ساعات", "ساعة", "hour", "hours"],
      min:   ["دقيقة واحدة", "دقيقتان", "دقائق", "دقيقة", "minute", "minutes"],
      month: ["شهر واحد", "شهران", "أشهر", "شهر", "month", "months"],
      year:  ["سنة واحدة", "سنتان", "سنوات", "سنة", "year", "years"]
    };
    function cnt(n, u) {
      var k = U[u];
      if (en) return n === 1 ? ("1 " + k[4]) : (n + " " + k[5]);
      return fushaCount(n, k[0], k[1], k[2], k[3]);
    }
    function join(a) { return a.join(en ? " " : " و"); }

    /* مدة طويلة (فوق شهر): سنين وشهور بدل رقم كبير */
    if (days > 30) {
      var years = Math.floor(days / 365);
      var months = Math.floor((days - years * 365) / 30);
      var parts = [];
      if (years > 0) parts.push(cnt(years, "year"));
      if (months > 0) parts.push(cnt(months, "month"));
      if (!parts.length) parts.push(cnt(days, "day"));
      return join(parts.slice(0, 2));
    }
    if (days > 0) {
      var out = [cnt(days, "day")];
      if (hours > 0) out.push(cnt(hours, "hour"));
      return join(out);
    }
    if (hours > 0) {
      var o2 = [cnt(hours, "hour")];
      if (hours < 3 && mins > 0) o2.push(cnt(mins, "min"));
      return join(o2);
    }
    return cnt(Math.max(1, mins), "min");
  }

  function banLeftText(until) {
    if (!until) return "";
    return formatRemaining(Number(until) - Date.now());
  }

  function paintBanLeft() {
    var row = $("banLeftRow"), el = $("banLeft");
    if (!row || !el) return;
    if (!banInfo.until) banInfo.until = banEndsAt(banInfo);
    row.classList.remove("hidden");
    el.textContent = banLeftText(banInfo.until);
    try {
      var ap = banInfo.appeal;
      var btn = $("banAppealBtn");
      if (ap && ap.status === "rejected" && btn && btn.disabled && ap.canAppealAgainAt > Date.now()) {
        btn.textContent = T18("تقديم طعن بعد") + " " + banLeftText(ap.canAppealAgainAt);
      }
    } catch (e) {}
    /* خلص الحظر: الشاشة تتقفل لوحدها */
    if (banInfo.until <= Date.now()) {
      saveBan({});
      hideBanScreen();
      try { showAuth(T18("نأسف على الإزعاج، وقد تم رفع الحظر عن حسابك.")); } catch (e) {}
    }
  }

  function paintAppealState() {
    var wrap = $("banAppealWrap");
    if (!wrap) return;
    var box = $("banResult"), ttl = $("banResultTitle"), txt = $("banResultText");
    var ap = banInfo.appeal || null;
    var st = ap ? ap.status : "";
    if (box) box.classList.add("hidden");

    /* حظر اتفك بسبب طعن: مفيش لازمة للشاشة */
    if (st === "unbanned") {
      hideBanScreen();
      try { showAuth("نأسف على الإزعاج، وقد تم رفع الحظر عن حسابك."); } catch (e) {}
      return;
    }

    /* طعن اترفض: كارت هادي + الزرار بيتقفل لحد ما يقدر يقدم تاني */
    /* الحد الأقصى للطعون */
    var used = Number(banInfo.appealCount || 0);
    var limit = Number(banInfo.appealLimit || 0) || 3;
    var exhausted = banInfo.appealExhausted || used >= limit;
    var cnt = $("banCount");
    if (cnt) {
      cnt.textContent = (used > 0 && !exhausted) ? (T18("قدّمت") + " " + arNum(used) + " " + T18("من") + " " + arNum(limit) + " " + T18("طعون")) : "";
    }

    if (st === "rejected") {
      var again = ap.canAppealAgainAt || 0;
      if (box && ttl && txt) {
        box.classList.remove("hidden");
        ttl.textContent = T18("نتيجة الطعن");
        var line = ap.message || T18("نأسف لإبلاغك أنه لا يمكننا رفع الحظر حالياً بسبب المخالفات المرتكبة.");
        if (!ap.message && !exhausted && again > Date.now()) line += " " + T18("يمكنك تقديم طعن جديد بعد") + " " + banLeftText(again) + ".";
        txt.textContent = line;
      }
      if (exhausted) {
        wrap.innerHTML = '<p class="ban-pending">' + escapeHtml(banInfo.exhaustedMsg || T18("لقد استنفدت عدد الطعون المتاحة.")) + "</p>";
        $("banAppealForm").classList.add("hidden");
        return;
      }
      if (again > Date.now()) {
        wrap.innerHTML = '<button class="gold ban-appeal-btn" id="banAppealBtn" type="button" disabled>' + escapeHtml(T18("تقديم طعن بعد")) + " " + escapeHtml(banLeftText(again)) + "</button>";
        bindAppealBtn();
        $("banAppealForm").classList.add("hidden");
        return;
      }
      if (!wrap.querySelector("#banAppealBtn")) {
        wrap.innerHTML = '<button class="gold ban-appeal-btn" id="banAppealBtn" type="button">' + escapeHtml(T18("تقديم طعن")) + "</button>";
        bindAppealBtn();
      }
      return;
    }

    if (banInfo.appealPending || st === "open") {
      wrap.innerHTML = '<p class="ban-pending">' + escapeHtml(banInfo.appealMsg || (ap && ap.message) || T18("لقد استلمنا طعنك، وسنراجعه في أقرب وقت.")) + "</p>";
      $("banAppealForm").classList.add("hidden");
    } else if (exhausted) {
      wrap.innerHTML = '<p class="ban-pending">' + escapeHtml(banInfo.exhaustedMsg || T18("لقد استنفدت عدد الطعون المتاحة.")) + "</p>";
      $("banAppealForm").classList.add("hidden");
    } else if (banInfo.canAppeal === false) {
      /* السيرفر قال مفيش طعن تاني: بنعرض نصه هو، مش مساحة فاضية */
      wrap.innerHTML = '<p class="ban-pending">' + escapeHtml(banInfo.exhaustedMsg || T18("لقد استنفدت عدد الطعون المتاحة.")) + "</p>";
      $("banAppealForm").classList.add("hidden");
    } else if (!wrap.querySelector("#banAppealBtn")) {
      wrap.innerHTML = '<button class="gold ban-appeal-btn" id="banAppealBtn" type="button">' + escapeHtml(T18("تقديم طعن")) + '</button>';
      bindAppealBtn();
    }
  }

  function showBanScreen(info) {
    if (info) saveBan(info);
    var scr = $("banScreen");
    if (!scr) return;
    var why = $("banReason"), when = $("banWhen");
    if (why) why.textContent = banInfo.msg
      || (banInfo.reason ? (T18("لقد تم حظر حسابك بسبب مخالفات:") + " " + banInfo.reason)
                         : T18("لقد تم حظر حسابك لمخالفة قواعد الاستخدام."));
    if (!banInfo.until) banInfo.until = banEndsAt(banInfo);
    if (when) when.textContent = banDateText(banInfo.until);
    var note = $("banNote");
    if (note) note.textContent = "";
    paintAppealState();
    paintBanLeft();
    try { if (window.WaneesStranger && WaneesStranger.isRunning()) WaneesStranger.stop(); } catch (e) {}
    try { closeDrawer(); } catch (e) {}
    try { closeSettings(); } catch (e) {}
    scr.classList.add("open");
    scr.setAttribute("aria-hidden", "false");
    if (!banTick) banTick = setInterval(paintBanLeft, 30000);
  }

  function hideBanScreen() {
    var scr = $("banScreen");
    if (scr) { scr.classList.remove("open"); scr.setAttribute("aria-hidden", "true"); }
    if (banTick) { clearInterval(banTick); banTick = null; }
  }

  /* لو الخطأ من السيرفر كان «banned»: نعرض شاشة الحظر بدل رسالة عامة */
  function maybeBan(err) {
    var p = err && err.payload;
    var code = String((err && (err.message || err.code)) || "");
    if (code === "banned" && !p) p = {};
    if (!p || (p.error && p.error !== "banned" && code !== "banned")) return false;
    var bi = banInfoFromPayload(p);
    saveBan(bi);
    /* ممنوع نقفل التطبيق: الحظر على «غريب» بس، والشاشة بتطلع من جوّه */
    try { chatNotice(bi.msg || T18("يوجد حظر على حسابك في «غريب».")); } catch (e) {}
    return true;
  }

  function bindAppealBtn() {
    var b = $("banAppealBtn");
    if (!b) return;
    b.addEventListener("click", function () {
      $("banAppealForm").classList.remove("hidden");
      var t = $("banAppealText");
      if (t) { t.value = ""; try { t.focus(); } catch (e) {} }
      $("banNote").textContent = "";
      $("banNote").classList.remove("ok");
    });
  }

  function bindBan() {
    bindAppealBtn();
    var back = $("banBackBtn");
    if (back) back.addEventListener("click", function () {
      hideBanScreen();
      try { openLatestOrNew(); } catch (e) {}
    });
    var cancel = $("banAppealCancel");
    if (cancel) cancel.addEventListener("click", function () {
      $("banAppealForm").classList.add("hidden");
      $("banNote").textContent = "";
    });
    var send = $("banAppealSend");
    if (!send) return;
    send.addEventListener("click", function () {
      var t = $("banAppealText");
      var text = String((t && t.value) || "").trim();
      if (text.length < 5) { $("banNote").textContent = T18("يُرجى كتابة تفاصيل الطعن أولاً."); return; }
      send.disabled = true;
      $("banNote").textContent = T18("جارٍ الإرسال…");
      T.appeal.send(text).then(function (res) {
        /* نص السيرفر هو اللي بيتعرض — مفيش نسخة عربي من عندنا */
        var srvMsg = String((res && res.message) || "");
        banInfo.appealPending = true;
        banInfo.appeal = { status: "open", resolution: "", resolvedAt: 0, canAppealAgainAt: 0, message: srvMsg };
        banInfo.appealCount = Number(banInfo.appealCount || 0) + 1;
        if (srvMsg) banInfo.appealMsg = srvMsg;
        if (res && res.appeal_count != null) banInfo.appealCount = Number(res.appeal_count) || banInfo.appealCount;
        if (res && res.appeal_limit != null) banInfo.appealLimit = Number(res.appeal_limit) || banInfo.appealLimit;
        saveBan(banInfo);
        paintAppealState();
        /* تأكيد صريح تحت الزرار كمان، بلون هادي */
        $("banNote").textContent = srvMsg;
        $("banNote").classList.add("ok");
      }).catch(function (err) {
        var code = String((err && (err.code || err.message)) || "");
        if (code.indexOf("appeal_limit_reached") >= 0) {
          var pl = (err && err.payload) || {};
          banInfo.appealExhausted = true;
          banInfo.appealPending = false;
          banInfo.canAppeal = false;
          if (pl.message) banInfo.exhaustedMsg = String(pl.message);
          if (pl.appeal_count != null) banInfo.appealCount = Number(pl.appeal_count) || banInfo.appealCount;
          if (pl.appeal_limit != null) banInfo.appealLimit = Number(pl.appeal_limit) || banInfo.appealLimit;
          saveBan(banInfo);
          paintAppealState();
          return;
        }
        if (code.indexOf("appeal_too_soon") >= 0) {
          var ms = Number((err && err.payload && err.payload.retry_after_ms) || 0);
          if (err && err.payload && err.payload.message) { $("banNote").textContent = String(err.payload.message); return; }
          $("banNote").textContent = ms > 0
            ? (T18("لقد قدّمت طعنًا مؤخرًا. يمكنك التقديم مجددًا بعد") + " " + banLeftText(Date.now() + ms) + ".")
            : T18("لقد قدّمت طعنًا مؤخرًا. يمكنك التقديم مجددًا لاحقًا.");
          return;
        }
        if (code.indexOf("not_banned") >= 0) {
          var nbMsg = (err && err.payload && err.payload.message) || "";
          saveBan({});
          hideBanScreen();
          try { showAuth(nbMsg || T18("نأسف على الإزعاج، وقد تم رفع الحظر عن حسابك.")); } catch (e) {}
          return;
        }
        if ((err && err.status === 429) || code.indexOf("appeal_pending") >= 0) {
          /* بعت طعن قبل كده: مش خطأ */
          banInfo.appealPending = true;
          if (err && err.payload && err.payload.message) banInfo.appealMsg = String(err.payload.message);
          saveBan(banInfo);
          paintAppealState();
          $("banNote").textContent = "";
          return;
        }
        $("banNote").textContent = T18("تعذّر إرسال الطعن. يُرجى المحاولة بعد قليل.");
      }).then(function () { send.disabled = false; });
    });
  }

  function banActive() {
    if (!banInfo.reason && !banInfo.until) return false;
    return banEndsAt(banInfo) > Date.now();
  }

  function showBanned() {
    var w = $("strangerBannedWhy"), u = $("strangerBannedUntil");
    if (w) w.textContent = banInfo.reason ? (T18("السبب:") + " " + banInfo.reason) : T18("مخالفة قواعد «غريب».");
    if (u) u.textContent = T18("الوقف لحد") + " " + vipDateText(Number(banEndsAt(banInfo))) + ".";
    strangerPanels("banned");
    var nx = $("strangerNext");
    if (nx) nx.classList.add("hidden");
  }

  /* ===== البلاغات ===== */
  var repReason = "";
  var repLive = false;

  function openReport() {
    closeDrawer();
    var d = $("reportDlg");
    if (!d) return;
    var S = window.WaneesStranger;
    var peer = (S && S.peerId) ? S.peerId() : "";
    var live = !!(peer && S.isRunning && S.isRunning());
    repLive = live;
    repReason = "";
    Array.prototype.forEach.call(document.querySelectorAll("#reportReasons .rep-chip"), function (b) {
      b.classList.remove("on");
    });
    var tx = $("reportText");
    if (tx) tx.value = "";
    var sh = $("reportShare");
    if (sh) sh.checked = live;
    var wrap = $("reportShareWrap");
    if (wrap) wrap.classList.toggle("hidden", !live);
    var note = $("reportNote");
    if (note) {
      note.classList.toggle("hidden", live);
      if (!live) note.textContent = "يُرسل البلاغ عن شخص من داخل محادثة «غريب» معه.";
    }
    var sb = $("reportSend");
    if (sb) sb.textContent = live ? "أرسل البلاغ" : "غير متاح الآن";
    paintReportSend();
    d.classList.remove("hidden");
    d.setAttribute("aria-hidden", "false");
  }

  function closeReport() {
    var d = $("reportDlg");
    if (!d) return;
    d.classList.add("hidden");
    d.setAttribute("aria-hidden", "true");
  }

  function pickReportReason(el) {
    if (!el) return;
    repReason = el.getAttribute("data-reason") || "";
    Array.prototype.forEach.call(document.querySelectorAll("#reportReasons .rep-chip"), function (b) {
      b.classList.toggle("on", b === el);
    });
    paintReportSend();
  }

  /* «غير ذلك» لازم معاها كلام. باقي الأسباب التفاصيل اختيارية. */
  function paintReportSend() {
    var ta = $("reportText");
    var details = (ta && ta.value || "").trim();
    var needText = repReason === "غير ذلك";
    if (ta) ta.setAttribute("placeholder", needText ? "اكتب ما حدث" : "تفاصيل (اختياري)");
    var sb = $("reportSend");
    if (!sb) return;
    var ready = repLive && !!repReason && (!needText || !!details);
    sb.disabled = !ready;
  }

  /* آخر رسايل الغرفة — بتتفك على الجهاز، والسيرفر مش شايفها غير لو المستخدم شاركها */
  var roomLog = [];

  function roomLogPush(from, text) {
    var t = String(text || "").trim();
    if (!t) return;
    roomLog.push({ from: from === "me" ? "me" : "them", text: t.slice(0, 500) });
    if (roomLog.length > 40) roomLog = roomLog.slice(-40);
  }

  function sendReport() {
    var S = window.WaneesStranger;
    var peer = (S && S.peerId) ? S.peerId() : "";
    if (!peer || !S.isRunning || !S.isRunning()) {
      toast("يُرسل البلاغ عن شخص من داخل محادثة «غريب».");
      return;
    }
    if (!repReason) { toast("اختار سبب البلاغ الأول."); return; }
    var details = ($("reportText").value || "").trim();
    if (repReason === "غير ذلك" && !details) { toast("اكتب ما حدث."); return; }
    var share = !!($("reportShare") && $("reportShare").checked);
    var shared = share ? roomLog.slice(-20) : null;
    var btn = $("reportSend");
    if (btn) btn.disabled = true;
    T.report.send({ reported_id: peer, reason: repReason, details: details, shared_messages: shared }).then(function () {
      if (btn) btn.disabled = false;
      closeReport();
      toast("تم إرسال البلاغ. سنراجع الحساب.");
      setTimeout(function () {
        if (window.WaneesStranger && window.WaneesStranger.isRunning()) strangerAnother();
      }, 900);
    }).catch(function (err) {
      if (btn) btn.disabled = false;
      var code = String((err && (err.code || err.message)) || "");
      if (code.indexOf("too_many_reports") >= 0 || (err && err.status === 429)) {
        toast("بلّغت كتير النهاردة. حاول مرة أخرى غدًا.");
      } else if (code.indexOf("bad_reported_id") >= 0) {
        toast("لم نستطع الإبلاغ عن هذا الشخص. حاول مرة أخرى.");
      } else if (code.indexOf("unauthorized") >= 0 || (err && err.status === 401)) {
        closeReport();
        sessionLost("انتهى وقت الجلسة. سجّل الدخول مرة أخرى.");
      } else {
        toast("البلاغ ما وصلش. حاول مرة أخرى.");
      }
    });
  }

  function bindStranger() {
    var b = $("strangerBtn");
    if (b) b.addEventListener("click", openStranger);
    var x = $("strangerExit");
    if (x) x.addEventListener("click", closeStranger);
    var n = $("strangerNext");
    if (n) n.addEventListener("click", strangerAnother);
    var rt = $("strangerRetry");
    if (rt) rt.addEventListener("click", strangerRetry);
    var sh = $("strangerShare");
    if (sh) sh.addEventListener("click", shareApp);
    var ib = $("strangerInviteBtn");
    if (ib) ib.addEventListener("click", strangerInvite);
    var ish = $("strangerInviteShare");
    if (ish) ish.addEventListener("click", inviteShare);
    var icp = $("strangerInviteCopy");
    if (icp) icp.addEventListener("click", inviteCopy);
    var mw = $("strangerMissWait");
    if (mw) mw.addEventListener("click", missWait);
    var mq = $("strangerMissQueue");
    if (mq) mq.addEventListener("click", missQueue);
    var hc = $("strangerHaveCode");
    if (hc) hc.addEventListener("click", openCodeDlg);
    var mcb = $("strangerMyCodeBtn");
    if (mcb) mcb.addEventListener("click", strangerMyCode);
    var mcc = $("strangerMyCodeCopy");
    if (mcc) mcc.addEventListener("click", myCodeCopy);
    var mcs = $("strangerMyCodeShare");
    if (mcs) mcs.addEventListener("click", myCodeShare);
    var mck = $("strangerMyCodeBack");
    if (mck) mck.addEventListener("click", myCodeBack);
    var dmc = $("drawerMyCodeBtn");
    if (dmc) dmc.addEventListener("click", openMyCodeDlg);
    var mdc = $("myCodeDlgClose");
    if (mdc) mdc.addEventListener("click", closeMyCodeDlg);
    var mdcp = $("myCodeDlgCopy");
    if (mdcp) mdcp.addEventListener("click", myCodeDlgCopy);
    var mds = $("myCodeDlgShare");
    if (mds) mds.addEventListener("click", myCodeDlgShare);
    var mdlg = $("myCodeDlg");
    if (mdlg) mdlg.addEventListener("click", function (e) { if (e.target === mdlg) closeMyCodeDlg(); });
    var cuq = $("strangerCodeUsedQueue");
    if (cuq) cuq.addEventListener("click", codeUsedQueue);
    var slb = $("strangerLinkBtn");
    if (slb) slb.addEventListener("click", linkFromStranger);
    var ivr = $("strangerInvalidRetry");
    if (ivr) ivr.addEventListener("click", invalidRetry);
    var ivq = $("strangerInvalidQueue");
    if (ivq) ivq.addEventListener("click", invalidQueue);
    var cc = $("codeCancel");
    if (cc) cc.addEventListener("click", closeCodeDlg);
    var cg = $("codeGo");
    if (cg) cg.addEventListener("click", submitCode);
    var ci = $("codeInput");
    if (ci) {
      ci.addEventListener("input", function () {
        var v = String(ci.value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
        if (ci.value !== v) ci.value = v;
      });
      ci.addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); submitCode(); }
      });
    }
    var form = $("strangerForm");
    if (form) form.addEventListener("submit", function (e) { e.preventDefault(); strangerSend(); });
    var inp = $("strangerInput");
    if (inp) inp.addEventListener("input", function () {
      try { window.WaneesStranger.typing(); } catch (e) {}
      paintSendState();
    });
    var chat = $("strangerChat");
    /* ضغطة طويلة على رسالة الطرف التاني = شريط الرياكشن (زي واتساب) */
    if (chat) {
      var lpTimer = null, lpStart = null, lpItem = null, lpFired = false;
      var lpCancel = function () { clearTimeout(lpTimer); lpStart = null; };
      chat.addEventListener("pointerdown", function (e) {
        var item = e.target.closest ? e.target.closest(".st-item.them") : null;
        if (!item) return;
        lpItem = item;
        lpStart = { x: e.clientX, y: e.clientY };
        clearTimeout(lpTimer);
        lpTimer = setTimeout(function () {
          if (!lpItem) return;
          toggleEmojiBar(lpItem);
          lpFired = true;               /* نمنع الـclick اللي بييجي بعد الضغطة الطويلة */
          try { if (navigator.vibrate) navigator.vibrate(12); } catch (err) {}
          lpItem = null;
        }, 480);
      });
      chat.addEventListener("pointermove", function (e) {
        if (!lpStart) return;
        if (Math.abs(e.clientX - lpStart.x) > 10 || Math.abs(e.clientY - lpStart.y) > 10) { lpCancel(); lpItem = null; }
      });
      ["pointerup", "pointercancel", "pointerleave"].forEach(function (t) {
        chat.addEventListener(t, lpCancel);
      });
      chat.addEventListener("contextmenu", function (e) {
        var item = e.target.closest ? e.target.closest(".st-item.them") : null;
        if (!item) return;
        e.preventDefault();
        toggleEmojiBar(item);
        lpFired = true;
      });
    }
    if (chat) chat.addEventListener("click", function (e) {
      if (lpFired) { lpFired = false; return; }   /* دي كانت ضغطة طويلة */
      var open = e.target.closest ? e.target.closest(".st-react-open") : null;
      if (open) { toggleEmojiBar(open.closest(".st-item")); return; }
      var em = e.target.closest ? e.target.closest(".st-emoji-bar button") : null;
      if (em) {
        var item = em.closest(".st-item");
        var id = item && item.getAttribute("data-id");
        var emoji = em.getAttribute("data-emoji");
        if (id && emoji) { try { window.WaneesStranger.react(id, emoji); } catch (err) {} }
        closeEmojiBars();
        return;
      }
      closeEmojiBars();
    });
    var sib = $("strangerImgBtn");
    if (sib) sib.addEventListener("click", pickStrangerImage);
    var svb = $("strangerVoiceBtn");
    if (svb) svb.addEventListener("click", recStart);
    var sfi = $("strangerImgInput");
    if (sfi) sfi.addEventListener("change", function () {
      var f = this.files && this.files[0];
      this.value = "";
      if (f) sendStrangerImage(f);
    });
    var rcc = $("strangerRecCancel");
    if (rcc) rcc.addEventListener("click", function () { recCancel(false); });
    var rcs = $("strangerRecSend");
    if (rcs) rcs.addEventListener("click", recSend);
    var stBtn = $("strangerStickerBtn");
    if (stBtn) stBtn.addEventListener("click", function () { togglePlusMenu(); });
    var pSt = $("strangerPlusStickers");
    if (pSt) pSt.addEventListener("click", function () { toggleStrangerStickers(true); });
    var stGrid = $("strangerStickerGrid");
    if (stGrid) stGrid.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button[data-sticker]") : null;
      if (!b) return;
      var id = b.getAttribute("data-sticker");
      var ok = false;
      try {
        var before = document.querySelectorAll("#strangerChat .st-item").length;
        ok = window.WaneesStranger.saySticker(id, stickerPack());
      } catch (err) { ok = false; }
      if (!ok) toast("لا يوجد أحد متصل الآن.");
      toggleStrangerStickers(false);
    });
    var r = $("strangerReportTop");
    if (r) r.addEventListener("click", openReport);
    var rt = $("reportText");
    if (rt) rt.addEventListener("input", function () { paintReportSend(); });
    var rr = $("reportReasons");
    if (rr) rr.addEventListener("click", function (e) {
      var chip = e.target.closest ? e.target.closest(".rep-chip") : null;
      if (chip) pickReportReason(chip);
    });
    var bok = $("strangerBannedOk");
    if (bok) bok.addEventListener("click", function () { closeStranger(); });
    /* ١٩٣: تحذير قبل الدخول + السن */
    var wok = $("strangerWarnOk");
    if (wok) wok.addEventListener("click", strangerWarnOk);
    var wbk = $("strangerWarnBack");
    if (wbk) wbk.addEventListener("click", closeStranger);
    var blk = $("strangerAgeBlockBack");
    if (blk) blk.addEventListener("click", closeStranger);
    /* ٢١٩: شاشة «تعذّر التحقق» — إعادة محاولة أو رجوع */
    var rtry = $("strangerRetryBtn");
    if (rtry) rtry.addEventListener("click", strangerRetryAgain);
    var rback = $("strangerRetryBack");
    if (rback) rback.addEventListener("click", closeStranger);
    var bgOk = $("birthGateOk");
    if (bgOk) bgOk.addEventListener("click", birthGateSubmit);
    var bgIn = $("birthGateInput");
    if (bgIn) bgIn.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); birthGateSubmit(); }
    });
    var rc = $("reportCancel");
    if (rc) rc.addEventListener("click", closeReport);
    var rs = $("reportSend");
    if (rs) rs.addEventListener("click", sendReport);
    window.addEventListener("pagehide", closeStranger);
  }

  /* ١٩١: لو أيقونة الشاشة ما حمّلتش، بنعرض دايرة فيها «و» بدل صورة مكسورة */
  function authLogoGuard() {
    var imgs = document.querySelectorAll("[data-auth-logo]");
    Array.prototype.forEach.call(imgs, function (img) {
      var wrap = img.parentNode;
      var letter = wrap ? wrap.querySelector("[data-auth-letter]") : null;
      if (!letter) return;
      function fail() {
        img.classList.add("hidden");
        letter.classList.remove("hidden");
      }
      if (img.complete && !img.naturalWidth) { fail(); return; }
      img.addEventListener("error", fail);
    });
  }

  function bindUI() {
    els.composer.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = els.input.value;
      if (!text.trim()) return;
      send(text);
    });

    /* ١٨٧: أزرار المذاكرة السريعة — كل زرار بيبعت نصه زي أي رسالة */
    var studyRow = $("studyRow");
    if (studyRow) {
      studyRow.addEventListener("click", function (e) {
        var b = e.target.closest ? e.target.closest(".study-btn") : null;
        if (!b) return;
        var text = String(b.getAttribute("data-prompt") || "").trim();
        if (!text) return;
        /* ٢٢٧: الأزرار بقت جوّه شاشة المواد — بنقفلها ونبعت زي «اشرحلي درس» */
        try { subjClose(); } catch (eSC) {}
        send(text);
      });
    }

    /* ١٨٩: شاشة المواد */
    subjWire();
    /* ٢٢٩: سطر «أكمل من حيث توقفت» في الرئيسية */
    try { bindHomeContinue(); paintHomeContinue(); } catch (eHCB) {}
    /* ١٩١: احتياطي أيقونة شاشة الدخول */
    try { authLogoGuard(); } catch (e0) {}

    els.input.addEventListener("input", autoGrow);
    els.input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && window.innerWidth > 720) {
        e.preventDefault();
        els.composer.requestSubmit ? els.composer.requestSubmit() : send(els.input.value);
      }
    });

    els.attachBtn.addEventListener("click", function () { els.fileInput.click(); });
    els.fileInput.addEventListener("change", function () {
      var f = this.files && this.files[0];
      this.value = "";
      if (!f) return;
      downscale(f).then(function (dataUrl) {
        var caption = els.input.value.trim();
        els.input.value = "";
        autoGrow();
        send(caption, { imageDataUrl: dataUrl, thumb: dataUrl, kind: "image" });
      }).catch(function () { toast("لا أستطيع قراءة هذه الصورة"); });
    });

    /* صورة مش راضية تتحمّل؟ بتتشال في هدوء، ولو مفيش صورة حقيقية الصف بيختفي */
    els.messages.addEventListener("error", function (e) {
      var img = e.target;
      if (!img || !img.classList || !img.classList.contains("img-chip")) return;
      var row = img.parentNode;
      try { img.remove(); } catch (err) {}
      if (row && row.classList && row.classList.contains("imgs")) {
        if (!row.querySelector("img")) {
          row.classList.add("hidden");
          row.style.display = "none";
        }
      }
    }, true);
    els.messages.addEventListener("click", function (e) {
      var act = e.target.closest ? e.target.closest(".chip.act") : null;
      if (act && act.getAttribute("data-act") === "retry-chat") {
        act.disabled = true;
        retryChatLoad();
        return;
      }
      if (act && act.getAttribute("data-act") === "vip") {
        openVip();
        return;
      }
      if (act && act.getAttribute("data-act") === "quota-ok") {
        var box = act.closest ? act.closest(".msg") : null;
        if (box) {
          var idx = state.messages.length - 1;
          /* بنشيل رسالة الحد من الشات (آخر رسالة بوت بنفس النص) */
          for (var mi = state.messages.length - 1; mi >= 0; mi--) {
            if (state.messages[mi].chips && state.messages[mi].chips.some(function (c) { return c.act === "quota-ok"; })) { idx = mi; break; }
          }
          if (idx >= 0) state.messages.splice(idx, 1);
          renderAll();
        }
        return;
      }
      if (act && act.getAttribute("data-act") === "device") {
        var txt = P.cleanForSpeech(act.getAttribute("data-text") || "");
        if (txt) {
          act.disabled = true;
          T.speakDevice(txt, { gender: state.settings.voiceGender === "m" ? "m" : "f", dialect: effectiveDialect() })
            .then(function (ok) {
              act.disabled = false;
              if (!ok) toast("صوت الجهاز غير متاح على هذا الجهاز.");
            });
        }
        return;
      }
      var more = e.target.closest ? e.target.closest(".src-more") : null;
      if (more) {
        var box = more.closest(".bubble");
        var rest = box ? box.querySelector(".src-rest") : null;
        if (rest) {
          rest.classList.toggle("hidden");
          more.textContent = rest.classList.contains("hidden") ? more.getAttribute("data-more") : "أقل";
        }
        return;
      }
      var img = e.target;
      if (img && img.tagName === "IMG" &&
          (img.classList.contains("pic") || img.classList.contains("thumb") || img.classList.contains("img-chip"))) {
        openLightbox(img.getAttribute("src"));
      }
    });
    $("lightbox").addEventListener("click", closeLightbox);

    els.micBtn.addEventListener("click", startRecording);
    $("recCancel").addEventListener("click", function () { stopRecording(false); });
    $("recSend").addEventListener("click", function () { stopRecording(true); });

    $("liveEnd").addEventListener("click", endLive);
    $("liveMin").addEventListener("click", liveMinimize);
    $("liveMute").addEventListener("click", liveToggleMute);
    $("livePill").addEventListener("click", liveRestore);
    els.callBtn.addEventListener("click", function () {
      /* المكالمة الحية لو الصوت شغال، وإلا نرجع للمكالمة القديمة */
      if (window.WaneesLive && window.WaneesLiveAudio) openLive();
      else startCall();
    });
    $("endCallBtn").addEventListener("click", endCall);
    $("muteBtn").addEventListener("click", function () {
      call.muted = !call.muted;
      this.classList.toggle("on", call.muted);
      if (call.muted) {
        callStopSegment();
        segStopTracks();
        callState("مكتوم", "idle");
      } else {
        callState("يستمع إليك... تحدّث عاديًا", "listening");
        callStartSegment();
      }
    });
    $("callTypeBtn").addEventListener("click", function () {
      $("callTypeForm").classList.toggle("hidden");
      if (!$("callTypeForm").classList.contains("hidden")) $("callTypeInput").focus();
    });
    $("callTypeForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var v = $("callTypeInput").value.trim();
      if (!v) return;
      $("callTypeInput").value = "";
      call.turns++;
      callLine(v, "me");
      respondInCall(v);
    });

    window.addEventListener("resize", setVH);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", setVH);
      window.visualViewport.addEventListener("scroll", setVH);
    }
  }

  function openLightbox(src) {
    if (!src) return;
    $("lightboxImg").setAttribute("src", src);
    $("lightbox").classList.remove("hidden");
    $("lightbox").setAttribute("aria-hidden", "false");
  }

  function closeLightbox() {
    $("lightbox").classList.add("hidden");
    $("lightbox").setAttribute("aria-hidden", "true");
    $("lightboxImg").removeAttribute("src");
  }

  /* ================= البلد (لهجة الكلام) ================= */
  var COUNTRIES = [
    ["EG", "مصر"], ["SA", "السعودية"], ["AE", "الإمارات"], ["KW", "الكويت"], ["QA", "قطر"],
    ["BH", "البحرين"], ["OM", "عمان"], ["JO", "الأردن"], ["LB", "لبنان"], ["SY", "سوريا"],
    ["IQ", "العراق"], ["PS", "فلسطين"], ["YE", "اليمن"], ["SD", "السودان"], ["LY", "ليبيا"],
    ["TN", "تونس"], ["DZ", "الجزائر"], ["MA", "المغرب"], ["MR", "موريتانيا"], ["SO", "الصومال"],
    ["DJ", "جيبوتي"], ["KM", "جزر القمر"], ["TR", "تركيا"], ["IR", "إيران"], ["PK", "باكستان"],
    ["IN", "الهند"], ["BD", "بنغلاديش"], ["ID", "إندونيسيا"], ["MY", "ماليزيا"], ["PH", "الفلبين"],
    ["NG", "نيجيريا"], ["KE", "كينيا"], ["ET", "إثيوبيا"], ["GH", "غانا"], ["ZA", "جنوب أفريقيا"],
    ["SN", "السنغال"], ["CI", "ساحل العاج"], ["CM", "الكاميرون"], ["TZ", "تنزانيا"], ["UG", "أوغندا"],
    ["GB", "بريطانيا"], ["IE", "أيرلندا"], ["FR", "فرنسا"], ["DE", "ألمانيا"], ["IT", "إيطاليا"],
    ["ES", "إسبانيا"], ["PT", "البرتغال"], ["NL", "هولندا"], ["BE", "بلجيكا"], ["CH", "سويسرا"],
    ["AT", "النمسا"], ["SE", "السويد"], ["NO", "النرويج"], ["DK", "الدنمارك"], ["FI", "فنلندا"],
    ["PL", "بولندا"], ["RO", "رومانيا"], ["GR", "اليونان"], ["RU", "روسيا"], ["UA", "أوكرانيا"],
    ["US", "أمريكا"], ["CA", "كندا"], ["MX", "المكسيك"], ["BR", "البرازيل"], ["AR", "الأرجنتين"],
    ["CL", "تشيلي"], ["CO", "كولومبيا"], ["AU", "أستراليا"], ["NZ", "نيوزيلندا"], ["JP", "اليابان"],
    ["CN", "الصين"], ["KR", "كوريا الجنوبية"], ["SG", "سنغافورة"], ["TH", "تايلاند"], ["VN", "فيتنام"]
  ];
  function flagOf(code) {
    var c = String(code || "").toUpperCase();
    if (c.length !== 2) return "🌍";
    return String.fromCodePoint(0x1F1E6 + c.charCodeAt(0) - 65) +
      String.fromCodePoint(0x1F1E6 + c.charCodeAt(1) - 65);
  }
  /* اسم البلد بالعربي لأي كود ISO في العالم: بنسأل المتصفح الأول
     (Intl.DisplayNames بيغطي الـ249 كود)، ولو مش متاح بنرجع للقايمة المحلية. */
  var regionNames = null;
  function countryName(code) {
    var c = String(code || "").toUpperCase();
    if (!/^[A-Z]{2}$/.test(c)) return "";
    try {
      if (regionNames === null) {
        regionNames = (typeof Intl !== "undefined" && Intl.DisplayNames)
          ? new Intl.DisplayNames(["ar"], { type: "region" })
          : false;
      }
      if (regionNames) {
        var n = regionNames.of(c);
        if (n && n !== c) return n;
      }
    } catch (e) {}
    for (var i = 0; i < COUNTRIES.length; i++) if (COUNTRIES[i][0] === c) return COUNTRIES[i][1];
    return "";
  }
  var countryPick = "EG";

  function paintCountry() {
    var f = $("profileCountryFlag"), n = $("profileCountryName");
    if (f) f.textContent = flagOf(countryPick);
    if (n) n.textContent = countryName(countryPick) || "اختر بلدك";
  }
  function buildCountryList(filter) {
    var box = $("countryList");
    if (!box) return;
    var q = String(filter || "").trim().toLowerCase();
    box.innerHTML = COUNTRIES.filter(function (c) {
      return !q || c[1].indexOf(q) >= 0 || c[0].toLowerCase().indexOf(q) === 0;
    }).map(function (c) {
      return '<button type="button" class="cs-row' + (c[0] === countryPick ? " on" : "") +
        '" data-c="' + c[0] + '"><span class="cs-flag">' + flagOf(c[0]) + '</span>' +
        '<span>' + c[1] + '</span><span class="cs-code">' + c[0] + "</span></button>";
    }).join("");
  }
  function openCountrySheet() {
    var sh = $("countrySheet");
    if (!sh) return;
    buildCountryList("");
    var s = $("countrySearch");
    if (s) s.value = "";
    sh.classList.remove("hidden");
    sh.setAttribute("aria-hidden", "false");
    setTimeout(function () { try { if (s) s.focus(); } catch (e) {} }, 200);
  }
  function closeCountrySheet() {
    var sh = $("countrySheet");
    if (!sh) return;
    sh.classList.add("hidden");
    sh.setAttribute("aria-hidden", "true");
  }

  /* ================= أول مرة: الاسم والسن والنوع ================= */
  var PROFILE_KEY = "wanees_profile";

  function loadProfile() {
    try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || "null"); } catch (e) { return null; }
  }
  function saveProfileLocal(p) {
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (e) {}
  }

  /* ==========================================================
     ١٥٨: اسم وصورة المستخدم + اسم وصورة ونيس
     التخزين: wanees_profile (مع البروفايل) + نسخة للعبة في wanees_people
     الشكل: { me: {name, photo}, bot: {name, photo}, updated_at }
     ========================================================== */
  var PEOPLE_KEY = "wanees_people";
  var peopleDraft = { mePhoto: null, botPhoto: null };

  function loadPeople() {
    var out = { me: { name: "", photo: "" }, bot: { name: "", photo: "" }, updated_at: 0 };
    try {
      var raw = JSON.parse(localStorage.getItem(PEOPLE_KEY) || "null");
      if (raw && raw.me) out = { me: raw.me || {}, bot: raw.bot || {}, updated_at: raw.updated_at || 0 };
    } catch (e) {}
    var prof = loadProfile() || {};
    if (!out.me.name && prof.name) out.me.name = prof.name;
    if (!out.me.photo && prof.photo) out.me.photo = prof.photo;
    if (!out.bot.name) out.bot.name = prof.waneesName || prof.botName || "";
    if (!out.bot.photo) out.bot.photo = prof.waneesPhoto || prof.botPhoto || "";
    try {
      if (!out.bot.name) out.bot.name = localStorage.getItem("wanees_ai_name") || "";
      if (!out.bot.photo) out.bot.photo = localStorage.getItem("wanees_ai_photo") || "";
    } catch (e) {}
    return out;
  }

  function savePeople(p) {
    var data = {
      me: { name: String((p && p.me && p.me.name) || "").slice(0, 30), photo: String((p && p.me && p.me.photo) || "") },
      bot: { name: String((p && p.bot && p.bot.name) || "").slice(0, 30), photo: String((p && p.bot && p.bot.photo) || "") },
      updated_at: Date.now()
    };
    try { localStorage.setItem(PEOPLE_KEY, JSON.stringify(data)); } catch (e) {}
    /* ١٥٩: نفس المفاتيح اللي لعبة اللودو بتقراها */
    try {
      localStorage.setItem("wanees_ai_name", data.bot.name || "");
      localStorage.setItem("wanees_ai_photo", data.bot.photo || "");
    } catch (e) {}
    var prof = loadProfile() || {};
    prof.name = data.me.name || prof.name || "";
    prof.photo = data.me.photo || "";
    prof.waneesName = data.bot.name || "";
    prof.waneesPhoto = data.bot.photo || "";
    prof.botName = prof.waneesName;
    prof.botPhoto = prof.waneesPhoto;
    saveProfileLocal(prof);
    return data;
  }

  /* تصغير الصورة قبل التخزين: أقصى ضلع ٢٥٦ بكسل، JPEG ٠٫٨٢ */
  function shrinkImage(file, cb) {
    try {
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          try {
            var max = 256;
            var w = img.width, h = img.height;
            var k = Math.min(1, max / Math.max(w, h));
            w = Math.round(w * k); h = Math.round(h * k);
            var cv = document.createElement("canvas");
            cv.width = w; cv.height = h;
            cv.getContext("2d").drawImage(img, 0, 0, w, h);
            cb(cv.toDataURL("image/jpeg", 0.82));
          } catch (e) { cb(""); }
        };
        img.onerror = function () { cb(""); };
        img.src = String(fr.result || "");
      };
      fr.onerror = function () { cb(""); };
      fr.readAsDataURL(file);
    } catch (e) { cb(""); }
  }

  function paintPeople() {
    var p = loadPeople();
    var meN = $("meNameInput"), botN = $("botNameInput");
    if (meN) meN.value = p.me.name || "";
    if (botN) botN.value = p.bot.name || "";
    peopleDraft.mePhoto = p.me.photo || "";
    peopleDraft.botPhoto = p.bot.photo || "";
    paintPeoplePhoto("me");
    paintPeoplePhoto("bot");
  }

  function paintPeoplePhoto(who) {
    var img = $(who === "me" ? "mePhotoPrev" : "botPhotoPrev");
    var clr = $(who === "me" ? "mePhotoClear" : "botPhotoClear");
    var src = who === "me" ? peopleDraft.mePhoto : peopleDraft.botPhoto;
    if (img) {
      if (src) { img.src = src; img.style.display = "block"; }
      else { img.removeAttribute("src"); img.style.display = "none"; }
    }
    if (clr) clr.classList.toggle("hidden", !src);
  }

  function peopleSay(t, ok) {
    var m = $("peopleMsg");
    if (!m) return;
    m.textContent = t || "";
    m.style.color = ok ? "" : "#ff9c8a";
    m.classList.toggle("hidden", !t);
  }

  function savePeopleFromForm() {
    var name = String(($("meNameInput") && $("meNameInput").value) || "").trim().slice(0, 30);
    var bot = String(($("botNameInput") && $("botNameInput").value) || "").trim().slice(0, 30);
    savePeople({ me: { name: name, photo: peopleDraft.mePhoto }, bot: { name: bot, photo: peopleDraft.botPhoto } });
    paintPeople();
    peopleSay("تم الحفظ.", true);
    /* الاسم بيتزامن مع البروفايل على السيرفر لو فيه جلسة */
    try { if (T.hasBackend() && T.getSession() && name) T.profile.saveProfile({ name: name }).catch(function () {}); } catch (e) {}
  }
  function hideProfileGate() {
    var g = $("profileGate");
    if (!g) return;
    g.classList.remove("open");
    g.setAttribute("aria-hidden", "true");
  }
  function maybeProfileGate() {
    var g = $("profileGate");
    if (!g) return;
    if (loadProfile()) return;                 /* اتسأل خلاص — مش هنسأل تاني */
    countryPick = "EG";
    paintCountry();
    var n = $("profileName");
    if (n) {
      var had = loadProfile();
      n.value = (had && had.name) || "";
    }
    g.classList.add("open");
    g.setAttribute("aria-hidden", "false");
    setTimeout(function () { var f = $("profileName"); if (f && !f.value) try { f.focus(); } catch (e) {} }, 320);
  }
  function profileGenderValue() {
    var on = document.querySelector("#profileGender button.on");
    return on ? on.getAttribute("data-g") : "";
  }
  function closeProfileWith(data) {
    saveProfileLocal(data);
    hideProfileGate();
    var sk = $("profileSkip");
    if (sk) sk.classList.remove("hidden");
    /* الاسم اللي كتبه هو اسمه هو — بيتحفظ في البروفايل وفي الإعدادات.
       اسم التطبيق (ونيس) مالوش علاقة بيه ومش بيتلمس هنا. */
    if (data && data.name) {
      state.settings.name = normalizeName(data.name);
      saveSettings();
    }
    paintHeaderName();
    fillProfileSummary();
    if (data && data.gender && !state.settings.voiceSet) {
      state.settings.voiceGender = data.gender === "female" ? "f" : "m";
      saveSettings();
      try { syncVoice(); } catch (e) {}
      fillSettingsForm();
    }
    buildStickerGrid(true);
    try {
      if (T.hasBackend() && T.getSession() && data && !data.skipped) {
        T.profile.saveProfile(data).catch(function () {});
      }
    } catch (e) {}
  }
  function afterProfileGate(data) {
    if (data && !data.skipped) resumeJoinIfAny();
    if (state.settings.name) return;
    if (data && data.skipped) setTimeout(askUserName, 1200);
  }

  function submitProfile() {
    var name = normalizeName($("profileName") ? $("profileName").value : "");
    var age = parseInt($("profileAge") ? $("profileAge").value : "", 10) || 0;
    if (age && (age < 5 || age > 99)) age = 0;
    var gender = profileGenderValue();
    if (!name && !age && !gender && !countryPick) {
      var skipped = { skipped: true, at: Date.now() };
      closeProfileWith(skipped);
      afterProfileGate(skipped);
      return;
    }
    var full = { name: name, age: age, gender: gender, country: countryPick, at: Date.now() };
    closeProfileWith(full);
    afterProfileGate(full);
  }

  /* تعديل البيانات بعد كده من الإعدادات */
  function openProfileEdit() {
    var p = loadProfile() || {};
    countryPick = p.country || "EG";
    paintCountry();
    if ($("profileName")) $("profileName").value = p.name || "";
    if ($("profileAge")) $("profileAge").value = p.age ? String(p.age) : "";
    Array.prototype.forEach.call(document.querySelectorAll("#profileGender button"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-g") === (p.gender || ""));
    });
    var g = $("profileGate");
    g.classList.add("editing");
    g.classList.add("open");
    g.setAttribute("aria-hidden", "false");
    var skip = $("profileSkip");
    if (skip) skip.classList.add("hidden");
    var back = $("profileBack");
    if (back) back.classList.remove("hidden");
  }
  function closeProfileEdit() {
    var g = $("profileGate");
    if (!g) return;
    g.classList.remove("editing");
    g.classList.remove("open");
    g.setAttribute("aria-hidden", "true");
    var skip = $("profileSkip");
    if (skip) skip.classList.remove("hidden");
    var back = $("profileBack");
    if (back) back.classList.add("hidden");
  }
  /* ==========================================================
     ٢١٨: معرّف الحساب القصير (WN-XXXXX)
     بييجي من السيرفر في /api/me أو من الجلسة، وبنخزّنه محليًا
     عشان يظهر حتى قبل ما الشبكة ترد. لو مش موجود، السطر بيتخبى.
     ========================================================== */
  var PROF_ID_KEY = "wanees_public_id";

  function isEnLang() {
    try { return !!(window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en"); } catch (e) { return false; }
  }

  function cachedPublicId() {
    var v = "";
    try { v = String(localStorage.getItem(PROF_ID_KEY) || ""); } catch (e) { v = ""; }
    if (v) return v;
    var s = null;
    try { s = T.getSession ? T.getSession() : null; } catch (e) { s = null; }
    return String((s && (s.public_id || s.publicId)) || "");
  }

  /* ٢١٨: تاريخ الميلاد اللي بنحسب منه السن — السيرفر أولًا، وبعده بوابة السن المحلية */
  var BIRTH_KEY = "wanees_birth_date";

  function currentBirthDate() {
    var bd = "";
    try { bd = String(localStorage.getItem(BIRTH_KEY) || ""); } catch (e) { bd = ""; }
    if (bd) return bd;
    try { var st = ageLoad(); bd = String((st && st.birth) || ""); } catch (e) { bd = ""; }
    return bd;
  }

  function saveBirthDate(bd) {
    var v = String(bd || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
    try { localStorage.setItem(BIRTH_KEY, v); } catch (e) {}
  }

  function paintProfId(id) {
    var row = $("profIdRow"), val = $("profIdVal"), key = $("profIdKey"), btn = $("profIdCopy");
    if (!row || !val) return;
    var en = isEnLang();
    if (key) key.textContent = en ? "Your account ID" : "معرّف حسابك";
    if (btn) btn.textContent = en ? "Copy" : "نسخ";
    var pid = String(id || cachedPublicId() || "");
    if (!pid) { row.classList.add("hidden"); val.textContent = "\u2014"; return; }
    val.textContent = pid;
    row.classList.remove("hidden");
  }

  var profIdAsked = false;
  function loadPublicId() {
    paintProfId();
    if (cachedPublicId() || profIdAsked) return;
    var base = "", sess = null;
    try { base = T.backend ? T.backend() : ""; sess = T.getSession ? T.getSession() : null; } catch (e) { base = ""; sess = null; }
    if (!base || !sess || !sess.token) return;
    profIdAsked = true;
    fetch(base + "/api/me", { headers: { Authorization: "Bearer " + sess.token } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var u = (j && (j.user || j.profile || j)) || {};
        var pid = String(u.public_id || u.publicId || u.user_code || "");
        /* ٢١٨: تاريخ الميلاد من السيرفر هو الحقيقة — لو صدام غيّره من اللوحة، السن بيتغيّر هنا */
        var bd = String(u.birth_date || u.birthDate || "");
        if (bd) { saveBirthDate(bd); try { fillProfileSummary(); } catch (e) {} }
        /* ٢١٩: أرقام الحساب (مستوى/خبرة/لودو/عدّاد التصحيح) من نفس الرد */
        try { noteServerUser(u); paintProfPage(); } catch (e21) {}
        /* ٢١٩: الصورة والاسم والبلد من الحساب — هي المرجع، مش الجهاز */
        var purl = String(u.photo_url || u.avatar_url || "");
        if (purl) { try { p3ApplyPhotoUrl(purl); } catch (e22) {} }
        var sname = String(u.name || "");
        if (sname) { try { var pp2 = loadProfile() || {}; if (pp2.name !== sname) { pp2.name = sname; saveProfileLocal(pp2); fillProfileSummary(); homePaint(); paintProfPage(); } } catch (e23) {} }
        var sc = String(u.country || "");
        if (sc) { try { var pp3 = loadProfile() || {}; if (pp3.country !== sc) { pp3.country = sc; saveProfileLocal(pp3); paintProfPage(); } } catch (e24) {} }
        if (!pid) return;
        try { localStorage.setItem(PROF_ID_KEY, pid); } catch (e) {}
        paintProfId(pid);
      })
      .catch(function () { profIdAsked = false; });
  }

  function copyPublicId() {
    var pid = cachedPublicId();
    if (!pid) { try { toast("لا يوجد رقم حساب بعد."); } catch (e0) {} return; }
    var en = isEnLang();
    if (!pid) return;
    var done = function () { toast(en ? ("ID copied: " + pid) : ("اتنسخ المعرّف: " + pid)); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(pid).then(done, done);
        return;
      }
      var ta = document.createElement("textarea");
      ta.value = pid;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(ta);
      done();
    } catch (e) { done(); }
  }

  /* ==========================================================
     ٢١٩: صفحة الحساب — الشكل بس.
     بتقرا الاسم والبلد والنوع من البروفايل المحلي، والصورة من
     «اسمك وصورتك»، والرقم من اللي جابه /api/me. مفيش أي منطق
     لعبة أو حساب اتغيّر هنا.
     ========================================================== */
  function openProfScreen() {
    try { paintProfPage(); } catch (e) {}
    var el = $("profScreen");
    if (!el) return;
    el.classList.add("open");
    el.setAttribute("aria-hidden", "false");
    try { var b = el.querySelector(".screen-body"); if (b) b.scrollTop = 0; } catch (e) {}
  }

  function closeProfScreen() {
    var el = $("profScreen");
    if (!el) return;
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
  }

  /* إحصائيات لودو — لسه مفيش مصدر بيحفظها، فبنعرض «—» لحد ما يبقى فيه */
  /* ٢١٩: إحصائيات لودو من الحساب على السيرفر — مفيش عدّاد محلي */
  function ludoStatsNow() {
    var c = statsCache();
    var games = numOrNull(c.games), wins = numOrNull(c.wins);
    if (games === null && wins === null) return null;
    games = games || 0; wins = wins || 0;
    return { games: games, wins: wins, rate: games > 0 ? Math.round((wins / games) * 100) : 0 };
  }

  function paintProfPage() {
    var en = isEnLang();
    var p = null;
    try { p = loadProfile(); } catch (e) { p = null; }
    var name = String((p && p.name) || "").trim();

    if ($("p3Name")) $("p3Name").textContent = name || (en ? "No name" : "بدون اسم");
    var cc = String((p && p.country) || "");
    if ($("p3Country")) {
      $("p3Country").textContent = cc
        ? ((en ? enCountryName(cc) : (countryName(cc) || cc)) || cc)
        : (en ? "Not set" : "غير محدد");
    }
    if ($("p3Gender")) {
      $("p3Gender").textContent = (p && p.gender)
        ? (p.gender === "female" ? (en ? "Female" : "أنثى") : (en ? "Male" : "ذكر"))
        : (en ? "Not set" : "غير محدد");
    }

    var pid = cachedPublicId();
    if ($("p3Id")) $("p3Id").textContent = pid || "\u2014";

    /* الصورة: من «اسمك وصورتك» أو من البروفايل */
    var photo = "";
    try {
      var pl = loadPeople();
      photo = String((pl && pl.me && pl.me.photo) || (p && p.photo) || "");
    } catch (e) { photo = ""; }
    var img = $("p3AvaImg"), letter = $("p3AvaLetter");
    if (img && letter) {
      if (photo) {
        img.src = photo;
        img.classList.remove("hidden");
        letter.classList.add("hidden");
      } else {
        img.classList.add("hidden");
        try { img.removeAttribute("src"); } catch (e) {}
        letter.classList.remove("hidden");
        letter.textContent = name ? name.charAt(0) : "و";
      }
    }

    /* لودو */
    var st = ludoStatsNow();
    if ($("p3Games")) $("p3Games").textContent = st ? String(st.games) : "\u2014";
    if ($("p3Win")) $("p3Win").textContent = st ? (st.rate + "%") : "\u2014";

    /* المستوى والخبرة: من السيرفر بس — ولو مش واصل، «—» من غير اختراع رقم */
    var xp = null;
    var cst = statsCache();
    if (numOrNull(cst.level) !== null) {
      var lvN = numOrNull(cst.level) || 1;
      var xpCur = numOrNull(cst.xp) || 0;
      var xpNx = numOrNull(cst.xpNext) || 0;
      xp = { level: lvN, xp: xpCur, next: xpNx, pct: xpNx > 0 ? Math.round((xpCur / xpNx) * 100) : 0 };
    }
    /* من غير بيانات من السيرفر: البلوك بيتخبى بدل ما يعرض «—» */
    if ($("p3XpWrap")) $("p3XpWrap").classList.toggle("hidden", !xp);
    if ($("p3Lvl")) $("p3Lvl").textContent = xp ? String(xp.level || 1) : "\u2014";
    if ($("p3XpFill")) {
      $("p3XpFill").style.display = xp ? "" : "none";
      $("p3XpFill").style.width = xp ? Math.max(2, Math.min(100, Number(xp.pct || 0))) + "%" : "0%";
    }
    if ($("p3XpTxt")) $("p3XpTxt").textContent = xp ? (Number(xp.xp || 0) + " / " + Number(xp.next || 0)) : (en ? "No experience recorded yet" : "لا توجد خبرة مسجّلة بعد");

    /* ٢١٩: تصحيح تاريخ الميلاد — ٣ مرات على الحساب، والعدّاد من السيرفر */
    if ($("p3BirthVal")) $("p3BirthVal").textContent = currentBirthDate() || "\u2014";
    var left = numOrNull(statsCache().editsLeft);
    if ($("p3BirthFix")) {
      $("p3BirthFix").classList.toggle("hidden", left !== null && left <= 0);
    }
    if ($("p3BirthNote")) {
      if (left === null) { $("p3BirthNote").textContent = ""; $("p3BirthNote").classList.add("hidden"); }
      else {
        $("p3BirthNote").classList.remove("hidden");
        $("p3BirthNote").textContent = left <= 0
          ? (en ? "Corrections used up. Contact support." : "خلصت مرات التصحيح. التعديل صار عن طريق الدعم.")
          : (en ? (left === 1 ? "1 correction left" : left + " corrections left")
                : (left === 1 ? "باقي محاولة تصحيح واحدة" : "باقي " + arDigits(left) + " محاولات تصحيح"));
      }
    }

    if ($("p3LudoCard")) $("p3LudoCard").classList.toggle("hidden", !st);
    /* الشارات: بتتفتح من الإحصائيات لما يبقى فيه مصدر حقيقي */
    var badges = document.querySelectorAll("#p3Badges .p3-badge");
    Array.prototype.forEach.call(badges, function (b) {
      var k = b.getAttribute("data-badge");
      var on = false;
      if (st) {
        if (k === "first") on = st.games >= 1;
        else if (k === "ten") on = st.games >= 10;
        else if (k === "vip") on = false;
      }
      b.classList.toggle("locked", !on);
    });
  }

  /* ==========================================================
     ٢١٩: تعديل الملف من صفحة الحساب
     الاسم والبلد والصورة بيتحفظوا محليًا فورًا، وبيتبعتوا للسيرفر
     لما المسار يكون موجود (PATCH /api/me وPOST /api/me/photo).
     لو السيرفر لسه ماعندهوش المسار، الحفظ المحلي بيفضل شغال.
     ========================================================== */
  var p3CountryMode = false;

  function p3SaveLocal(patch) {
    var p = loadProfile() || {};
    for (var k in patch) { if (Object.prototype.hasOwnProperty.call(patch, k)) p[k] = patch[k]; }
    try { saveProfileLocal(p); } catch (e) {}
    try { fillProfileSummary(); } catch (e1) {}
    try { homePaint(); } catch (e2) {}
    try { paintProfPage(); } catch (e3) {}
    return p;
  }

  function p3ServerPatch(patch) {
    var base = "", sess = null;
    try { base = T.backend(); sess = T.getSession && T.getSession(); } catch (e) { base = ""; sess = null; }
    if (!base || !sess || !sess.token) return Promise.resolve(null);
    return fetch(base + "/api/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + sess.token },
      body: JSON.stringify(patch)
    }).then(function (r) { return r.ok ? r.json().catch(function () { return null; }) : null; })
      .catch(function () { return null; });
  }

  function p3ApplyPhotoUrl(url) {
    var u = String(url || "");
    if (!u) return;
    var pl = loadPeople() || {};
    pl.me = pl.me || {};
    pl.me.photo = u;
    try { localStorage.setItem(PEOPLE_KEY, JSON.stringify(pl)); } catch (e) {}
    var p = loadProfile() || {};
    p.photo = u;
    try { saveProfileLocal(p); } catch (e2) {}
    try { homePaint(); } catch (e3) {}
    try { paintProfPage(); } catch (e4) {}
  }

  function p3ServerPhoto(dataUrl) {
    var base = "", sess = null;
    try { base = T.backend(); sess = T.getSession && T.getSession(); } catch (e) { base = ""; sess = null; }
    if (!base || !sess || !sess.token) return Promise.resolve(null);
    return fetch(base + "/api/me/photo", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + sess.token },
      body: JSON.stringify({ data_url: String(dataUrl || "") })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.ok && j && (j.photo_url || j.avatar_url)) { p3ApplyPhotoUrl(j.photo_url || j.avatar_url); return j; }
        if (r.status === 413) { toast("الصورة كبيرة على السيرفر. جرّب صورة أصغر."); return null; }
        if (r.status === 404) { return null; }   /* المسار لسه مش موجود: الحفظ المحلي بيفضل */
        toast("تم الحفظ على الجهاز. الخادم لم يستقبل الصورة (" + (j.error || r.status) + ").");
        return null;
      });
    }).catch(function () { return null; });
  }

  function p3EditName() {
    var row = $("p3NameRow"), cell = $("p3Name");
    if (!row || !cell || row.getAttribute("data-editing") === "1") return;
    row.setAttribute("data-editing", "1");
    var cur = String((loadProfile() || {}).name || "");
    cell.textContent = "";
    var inp = document.createElement("input");
    inp.className = "p3-inline";
    inp.setAttribute("dir", "auto");
    inp.maxLength = 40;
    inp.value = cur;
    var ok = document.createElement("button");
    ok.type = "button";
    ok.className = "p3-inline-ok";
    ok.textContent = "حفظ";
    cell.appendChild(inp);
    cell.appendChild(ok);
    try { inp.focus(); inp.select(); } catch (e) {}
    function done(save) {
      row.removeAttribute("data-editing");
      var v = String(inp.value || "").trim();
      if (save && v) {
        p3SaveLocal({ name: v });
        p3ServerPatch({ name: v });
        toast("تم حفظ الاسم.");
      }
      paintProfPage();
    }
    ok.addEventListener("click", function (e) { e.stopPropagation(); done(true); });
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); done(true); }
      else if (e.key === "Escape") { done(false); }
    });
  }

  function p3EditCountry() {
    p3CountryMode = true;
    try {
      var p = loadProfile() || {};
      if (p.country) countryPick = String(p.country);
    } catch (e) {}
    try { openCountrySheet(); } catch (e2) {}
  }

  /* اختيار البلد من نفس الشيت: بنلقطه بعد ما الشيت يقفل */
  function p3WatchCountry() {
    var list = $("countryList");
    if (!list) return;
    list.addEventListener("click", function (e) {
      var row = e.target && e.target.closest ? e.target.closest(".cs-row") : null;
      if (!row || !p3CountryMode) return;
      p3CountryMode = false;
      var code = row.getAttribute("data-c") || "";
      if (!code) return;
      p3SaveLocal({ country: code });
      p3ServerPatch({ country: code });
      toast("تم حفظ البلد.");
    });
  }

  /* الصورة: تصغير داخل المتصفح قبل الحفظ — ٥١٢ بكسل وJPEG */
  function p3PhotoChosen(file) {
    if (!file) return;
    if (!/^image\//.test(String(file.type || ""))) { toast("اختر صورة."); return; }
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      var max = 512;
      var w = img.naturalWidth || max, h = img.naturalHeight || max;
      var scale = Math.min(1, max / Math.max(w, h));
      var cw = Math.round(w * scale), ch = Math.round(h * scale);
      var cv = document.createElement("canvas");
      cv.width = cw; cv.height = ch;
      var ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0, cw, ch);
      var data = "";
      try { data = cv.toDataURL("image/jpeg", 0.82); } catch (e) { data = ""; }
      try { URL.revokeObjectURL(url); } catch (e2) {}
      if (!data) { toast("تعذّر تجهيز الصورة."); return; }
      var pl = loadPeople() || {};
      pl.me = pl.me || {};
      pl.me.photo = data;
      try { localStorage.setItem(PEOPLE_KEY, JSON.stringify(pl)); } catch (e3) { toast("الصورة كبيرة على التخزين المحلي."); }
      p3SaveLocal({ photo: data });
      try { homePaint(); } catch (e4) {}
      p3ServerPhoto(data).then(function (j) { if (j) toast("تم حفظ الصورة على حسابك."); });
      toast("تم حفظ الصورة.");
    };
    img.onerror = function () { toast("تعذّر قراءة الصورة."); };
    img.src = url;
  }

  /* ٢١٩: مداخل صفحة الحساب — دايرة الصورة فوق يمين، وزرار تصحيح تاريخ الميلاد */
  function bindProfileEntries() {
    /* ٢١٨: دايرة الهيدر في المحادثة هي «عن Wanees» — مابنلمسهاش.
       مدخل صفحة الحساب بقى #homeAvatar في لوحة الأقسام. */
    var ring = $("p3Ring");
    if (ring && ring.getAttribute("data-bind") !== "1") {
      ring.setAttribute("data-bind", "1");
      ring.addEventListener("click", function (e) { e.preventDefault(); var f = $("p3PhotoInput"); if (f) f.click(); });
      ring.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); var f = $("p3PhotoInput"); if (f) f.click(); } });
    }
    var pfile = $("p3PhotoInput");
    if (pfile && pfile.getAttribute("data-bind") !== "1") {
      pfile.setAttribute("data-bind", "1");
      pfile.addEventListener("change", function () { p3PhotoChosen(this.files && this.files[0]); this.value = ""; });
    }
    var nameRow = $("p3NameRow");
    if (nameRow && nameRow.getAttribute("data-bind") !== "1") {
      nameRow.setAttribute("data-bind", "1");
      nameRow.addEventListener("click", function (e) { if (e.target && e.target.closest && e.target.closest("input,button")) return; p3EditName(); });
    }
    var ctryRow = $("p3CountryRow");
    if (ctryRow && ctryRow.getAttribute("data-bind") !== "1") {
      ctryRow.setAttribute("data-bind", "1");
      ctryRow.addEventListener("click", function () { p3EditCountry(); });
    }
    try { p3WatchCountry(); } catch (eW) {}
    var fix = $("p3BirthFix");
    if (fix && fix.getAttribute("data-bind") !== "1") {
      fix.setAttribute("data-bind", "1");
      fix.addEventListener("click", function (e) {
        e.preventDefault();
        birthGateShow("correct");
      });
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindProfileEntries);
  } else {
    bindProfileEntries();
  }

  function fillProfileSummary() {
    var el = $("profileSummary");
    if (!el) return;
    var p = loadProfile();
    if (!p) { var en0 = false; try { en0 = window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en"; } catch (e) {} el.textContent = en0 ? "No details yet." : "لا توجد بيانات بعد."; return; }
    var en = false;
    try { en = window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en"; } catch (e) {}
    /* الترتيب زي ما اتطلب بالظبط:
       عربي: الاسم · النوع · السن · البلد   |   إنجليزي: Name · Gender · Age · Country */
    var bits = [];
    if (p.name) bits.push(p.name);
    if (p.gender) bits.push(p.gender === "female" ? (en ? "Female" : "أنثى") : (en ? "Male" : "ذكر"));
    /* ٢١٨: السن بيتحسب من تاريخ الميلاد (السيرفر/البوابة) — مش من رقم قديم متخزّن */
    var bdNow = currentBirthDate();
    var yrsNow = bdNow ? ageYears(bdNow) : -1;
    var ageShown = (yrsNow >= 0 && yrsNow <= 120) ? yrsNow : p.age;
    if (ageShown) bits.push(en ? String(ageShown) : (ageShown + " سنة"));
    if (p.country) bits.push(flagOf(p.country) + " " + (en ? enCountryName(p.country) : (countryName(p.country) || p.country)));
    var line = bits.length ? bits.join(" · ") : (en ? "No details yet." : "لا توجد بيانات بعد.");
    /* شارة VIP جنب البيانات — نفس بوابة الهيدر بالظبط: غير المشترك مفيش شارة خالص */
    if (vipActive()) {
      el.innerHTML = escapeHtml(line) + " " + vipBadgeHtml(vipTierNow());
    } else {
      el.textContent = line;
    }
    try { loadPublicId(); } catch (e) {}
  }

  /* اسم البلد بالإنجليزي من نفس كود البلد */
  function enCountryName(code) {
    var cc = String(code || "").toUpperCase();
    if (!cc) return "";
    try {
      if (window.Intl && Intl.DisplayNames) {
        var dn = new Intl.DisplayNames(["en"], { type: "region" });
        var n = dn.of(cc);
        if (n && n !== cc) return n;
      }
    } catch (e) {}
    try { return countryName(cc) || cc; } catch (e) { return cc; }
  }

  var AUTH_EXPIRED_MSG = T18("انتهت الجلسة. سجّل الدخول مرة أخرى للمتابعة من حيث توقفت.");
  var pendingAuthMsg = "";

  /* الجلسة خلصت في أي وقت: بنمسحها، بنقفل أي مكالمة شغالة، وبنعرض
     شاشة الدخول بجملة واضحة — مش رسالة عامة. */
  /* ١٥١: أي مسار بيقول «الجلسة خلصت» بيمر من هنا.
     بنتأكد من /api/me الأول — 401 من نداء واحد مش دليل إن التوكن ميت. */
  var authVerifyBusy = false;
  function verifySessionThenLogout(message) {
    var sess = lastGoodSess || (T.getSession ? T.getSession() : null);
    var base = "";
    try { base = T.backend ? T.backend() : ""; } catch (e) { base = ""; }
    if (!sess || !sess.token || !base) { doSessionLost(message); return; }
    if (authVerifyBusy) return;
    authVerifyBusy = true;
    fetch(base + "/api/me", { headers: { Authorization: "Bearer " + sess.token } })
      .then(function (r) { return r.status; })
      .catch(function () { return 0; })
      .then(function (st) {
        authVerifyBusy = false;
        if (st === 401 || st === 403) { doSessionLost(message); return; }
        /* لسه شغالة: بنرجّعها مكانها بدل ما نطلّع المستخدم من غير سبب */
        saveSession(sess);
        try { applyTransportConfig(); applyConvoAdapter(); } catch (e) {}
      });
  }

  function sessionLost(message) { verifySessionThenLogout(message); }

  function doSessionLost(message) {
    pendingAuthMsg = message || AUTH_EXPIRED_MSG;
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
    saveSession(null);
    try { applyTransportConfig(); applyConvoAdapter(); } catch (e) {}
    if (liveOpen) { try { closeLive("session-expired"); } catch (e) {} }
    showAuth(pendingAuthMsg);
  }

  function showAuth(message) {
    try { homeClose(); funClose(); } catch (e) {}
    $("authMsg").textContent = message || "";
    $("authScreen").classList.add("open");
    $("authScreen").setAttribute("aria-hidden", "false");
    $("welcomeSheet").classList.add("hidden");
  }

  /* ٢٣٦: أي شاشة محتاجة تسجيل دخول (زي الغرفة الصوتية) تنادي الدالة دي
     فيفتح الدخول فوق الشاشة نفسها، وبعد الدخول يرجع لنفس المكان. */
  try {
    window.waneesAskSignIn = function (reason) {
      try { sessionStorage.setItem("wanees_auth_return", sessionStorage.getItem("wanees_auth_return") || "voice"); } catch (e) {}
      showAuth(reason || T18("سجّل الدخول للمتابعة."));
    };
    window.waneesIsSignedIn = function () {
      try { var s = T.getSession && T.getSession(); return !!(s && s.token); } catch (e) { return false; }
    };
  } catch (eBridge) {}

  function hideAuth() {
    pendingAuthMsg = "";
    phoneAuthReset();
    try { quotaResetIfNewDay(); paintQuota(); } catch (e) {}
    $("authScreen").classList.remove("open");
    $("authScreen").setAttribute("aria-hidden", "true");
    /* ١٩٤: بعد أي دخول نروح للرئيسية */
    try { homeOpen(); } catch (e) {}
  }

  function authErrorMessage(err) {
    var code = String((err && err.message) || "").toLowerCase();
    var st = err && err.status;
    var srvMsg = String((err && err.payload && err.payload.message) || "").trim();
    /* ٢٠١: لو السيرفر رفض الضيف، نعرض سببه هو مش رسالة عامة */
    if (code.indexOf("guest_disabled") >= 0 || code.indexOf("guest") >= 0 && st === 403) {
      return /[\u0600-\u06FF]/.test(srvMsg) ? srvMsg : "الدخول كضيف غير متاح الآن. سجّل بحساب جوجل أو برقم الهاتف للمتابعة.";
    }
    if (st === 403 && /[\u0600-\u06FF]/.test(srvMsg)) return srvMsg;
    if (code.indexOf("bad_token") >= 0 || st === 401) return T18("تعذر التحقق من حساب جوجل. حاول تسجيل الدخول مرة أخرى.");
    if (code.indexOf("no-backend") >= 0) return T18("التطبيق غير متاح الآن. حاول مرة أخرى بعد قليل.");
    if (st >= 500) return T18("الخادم مشغول الآن. حاول مرة أخرى بعد لحظات.");
    if (!st) return T18("تعذّر الوصول إلى الخادم. تحقّق من الاتصال ثم حاول مرة أخرى.");
    return T18("لم يكتمل تسجيل الدخول. حاول مرة أخرى.");
  }

  /* دخول برقم مصري عبر كود واتساب */
  var phoneAuthState = { phone: "", busy: false, timer: null, resendUntil: 0, requestId: 0 };

  function phoneAsciiDigits(value) {
    return String(value || "")
      .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 1776); });
  }

  function phoneAuthDisplayDigits(value) {
    var text = String(value);
    var lang = "ar";
    try { lang = window.WaneesI18n.getLang(); } catch (e) {}
    return lang === "en" ? text : text.replace(/[0-9]/g, function (digit) { return String.fromCharCode(digit.charCodeAt(0) + 1584); });
  }

  /* ================= اختيار دولة الرقم ================= */
  var PHONE_CC_RAW = "AD376,AE971,AF93,AG1268,AI1264,AL355,AM374,AO244,AQ672,AR54,AS1684,AT43,AU61,AW297,AX358,AZ994,BA387,BB1246,BD880,BE32,BF226,BG359,BH973,BI257,BJ229,BL590,BM1441,BN673,BO591,BQ599,BR55,BS1242,BT975,BV47,BW267,BY375,BZ501,CA1,CC61,CD243,CF236,CG242,CH41,CI225,CK682,CL56,CM237,CN86,CO57,CR506,CU53,CV238,CW599,CX61,CY357,CZ420,DE49,DJ253,DK45,DM1767,DO1809,DZ213,EC593,EE372,EG20,EH212,ER291,ES34,ET251,FI358,FJ679,FK500,FM691,FO298,FR33,GA241,GB44,GD1473,GE995,GF594,GG44,GH233,GI350,GL299,GM220,GN224,GP590,GQ240,GR30,GS500,GT502,GU1671,GW245,GY592,HK852,HM672,HN504,HR385,HT509,HU36,ID62,IE353,IL972,IM44,IN91,IO246,IQ964,IR98,IS354,IT39,JE44,JM1876,JO962,JP81,KE254,KG996,KH855,KI686,KM269,KN1869,KP850,KR82,KW965,KY1345,KZ7,LA856,LB961,LC1758,LI423,LK94,LR231,LS266,LT370,LU352,LV371,LY218,MA212,MC377,MD373,ME382,MF590,MG261,MH692,MK389,ML223,MM95,MN976,MO853,MP1670,MQ596,MR222,MS1664,MT356,MU230,MV960,MW265,MX52,MY60,MZ258,NA264,NC687,NE227,NF672,NG234,NI505,NL31,NO47,NP977,NR674,NU683,NZ64,OM968,PA507,PE51,PF689,PG675,PH63,PK92,PL48,PM508,PN870,PR1,PS970,PT351,PW680,PY595,QA974,RE262,RO40,RS381,RU7,RW250,SA966,SB677,SC248,SD249,SE46,SG65,SH290,SI386,SJ47,SK421,SL232,SM378,SN221,SO252,SR597,SS211,ST239,SV503,SX1721,SY963,SZ268,TC1649,TD235,TF262,TG228,TH66,TJ992,TK690,TL670,TM993,TN216,TO676,TR90,TT1868,TV688,TW886,TZ255,UA380,UG256,US1,UY598,UZ998,VA3906,VC1784,VE58,VG1284,VI1340,VN84,VU678,WF681,WS685,YE967,YT262,ZA27,ZM260,ZW263";
  var PHONE_CC_KEY = "wanees_phone_cc";
  var PHONE_CC = (function () {
    var map = {};
    String(PHONE_CC_RAW).split(",").forEach(function (pair) {
      var iso = pair.slice(0, 2), dial = pair.slice(2);
      if (iso.length === 2 && dial) map[iso] = dial;
    });
    return map;
  })();
  var phoneCCState = { iso: "EG", names: null };

  function phoneCCFlag(iso) {
    var cc = String(iso || "").toUpperCase();
    if (!/^[A-Z]{2}$/.test(cc)) return "\ud83c\udf0d";
    return String.fromCodePoint(0x1F1E6 + cc.charCodeAt(0) - 65, 0x1F1E6 + cc.charCodeAt(1) - 65);
  }

  function phoneCCDial(iso) { return PHONE_CC[String(iso || "").toUpperCase()] || "20"; }

  function phoneCCLang() {
    try { return window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en" ? "en" : "ar"; } catch (e) { return "ar"; }
  }

  function phoneCCName(iso) {
    var lang = phoneCCLang();
    if (!phoneCCState.names || phoneCCState.namesLang !== lang) {
      phoneCCState.namesLang = lang;
      var dn = null;
      try { dn = new Intl.DisplayNames([lang], { type: "region" }); } catch (e) { dn = null; }
      phoneCCState.names = function (code) {
        if (dn) { try { var n = dn.of(code); if (n && n !== code) return n; } catch (e) {} }
        return code;
      };
    }
    return phoneCCState.names(String(iso || "").toUpperCase());
  }

  function phoneCCLoad() {
    var iso = "";
    try { iso = String(localStorage.getItem(PHONE_CC_KEY) || "").toUpperCase(); } catch (e) { iso = ""; }
    return PHONE_CC[iso] ? iso : "EG";
  }

  /* ٢٣٥: علم مصر كـ SVG بدل الإيموجي (الإيموجي بيطلع مربعات فاضية على أجهزة ناقصة الخط) */
  function phoneCCFlagSvg(iso) {
    if (iso !== "EG") return "";
    return '<svg viewBox="0 0 30 20" width="22" height="15" aria-hidden="true" focusable="false">' +
      '<rect width="30" height="20" fill="#ffffff"/>' +
      '<rect width="30" height="6.6667" fill="#ce1126"/>' +
      '<rect y="13.3333" width="30" height="6.6667" fill="#000000"/>' +
      '</svg>';
  }

  function phoneCCSave(iso) { try { localStorage.setItem(PHONE_CC_KEY, iso); } catch (e) {} }

  function phoneCCSync() {
    var iso = phoneCCState.iso;
    var flag = $("phoneCountryFlag"), dial = $("phoneCountryDial"), btn = $("phoneCountryBtn");
    if (flag) flag.innerHTML = phoneCCFlagSvg(iso);
    if (dial) dial.textContent = "+" + phoneCCDial(iso);
    if (btn) btn.setAttribute("aria-label", T18("اختيار الدولة") + " " + phoneCCName(iso));
    var input = $("phoneNumber"), hint = $("phoneAuthHint");
    if (input) input.placeholder = iso === "EG" ? "01XXXXXXXXX" : "";
    if (hint) hint.textContent = iso === "EG"
      ? T18("يمكنك كتابته بصيغة ٠١٠ أو +٢٠.")
      : T18("اكتب رقمك المحلي بدون مفتاح الدولة.");
  }

  function phoneCCBuild() {
    var list = $("phoneCountryList");
    if (!list) return;
    var items = Object.keys(PHONE_CC).map(function (iso) {
      return { iso: iso, name: phoneCCName(iso), dial: PHONE_CC[iso] };
    }).sort(function (a, b) { return a.name.localeCompare(b.name, phoneCCLang()); });
    var html = "";
    items.forEach(function (it) {
      html += '<li class="phone-cc-item" role="option" data-iso="' + it.iso + '" data-name="' + escapeHtml(it.name) + '" aria-selected="false">'
        + '<span class="phone-cc-flag" aria-hidden="true">' + phoneCCFlag(it.iso) + "</span>"
        + '<span class="phone-cc-name">' + escapeHtml(it.name) + "</span>"
        + '<span class="phone-cc-item-dial" dir="ltr">+' + it.dial + "</span></li>";
    });
    list.innerHTML = html;
  }

  function phoneCCFilter(term) {
    var q = String(term || "").trim().toLowerCase();
    var list = $("phoneCountryList");
    if (!list) return;
    Array.prototype.forEach.call(list.children, function (li) {
      var iso = String(li.getAttribute("data-iso") || "");
      var name = String(li.getAttribute("data-name") || "").toLowerCase();
      var dial = phoneCCDial(iso);
      var hit = !q || name.indexOf(q) >= 0 || iso.toLowerCase() === q || ("+" + dial).indexOf(q) === 0 || dial.indexOf(q) === 0;
      li.hidden = !hit;
      li.setAttribute("aria-selected", iso === phoneCCState.iso ? "true" : "false");
    });
  }

  function phoneCCOpen() {
    var modal = $("phoneCountrySheet");
    if (!modal) return;
    phoneCCBuild();
    phoneCCFilter("");
    modal.classList.remove("hidden");
    var btn = $("phoneCountryBtn");
    if (btn) btn.setAttribute("aria-expanded", "true");
    var search = $("phoneCountrySearch");
    if (search) {
      search.value = "";
      setTimeout(function () { try { search.focus(); } catch (e) {} }, 80);
    }
    var list = $("phoneCountryList");
    /* ١٤١: القايمة تبدأ من أولها — النزول على البلد المختار كان بيوهم إن دي كل الدول */
    if (list) { try { list.scrollTop = 0; } catch (e) {} }
    if (search) {
      var n = list ? list.children.length : 0;
      if (n > 1) search.setAttribute("placeholder", T18("ابحث بين") + " " + n + " " + T18("دولة"));
    }
  }

  function phoneCCClose() {
    var modal = $("phoneCountrySheet");
    if (modal) modal.classList.add("hidden");
    var btn = $("phoneCountryBtn");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function phoneCCPick(iso) {
    var code = String(iso || "").toUpperCase();
    if (!PHONE_CC[code]) return;
    phoneCCState.iso = code;
    phoneCCSave(code);
    phoneCCSync();
    phoneCCClose();
    try { if ($("accountScreen") && $("accountScreen").classList.contains("open")) accPaintCC(); } catch (e) {}
    var input = $("phoneNumber");
    if (input) setTimeout(function () { try { input.focus(); } catch (e) {} }, 90);
  }

  function phoneCCInit() {
    phoneCCState.iso = phoneCCLoad();
    phoneCCSync();
    var btn = $("phoneCountryBtn");
    if (btn) btn.addEventListener("click", function () { phoneCCOpen(); });
    var close = $("phoneCountryClose");
    if (close) close.addEventListener("click", function () { phoneCCClose(); });
    var backdrop = $("phoneCountryBackdrop");
    if (backdrop) backdrop.addEventListener("click", function () { phoneCCClose(); });
    var search = $("phoneCountrySearch");
    if (search) {
      search.addEventListener("input", function () { phoneCCFilter(search.value); });
      search.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          var list = $("phoneCountryList");
          var first = list ? list.querySelector("li:not([hidden])") : null;
          if (first) phoneCCPick(first.getAttribute("data-iso"));
        } else if (e.key === "Escape") {
          e.preventDefault();
          phoneCCClose();
        }
      });
    }
    var list = $("phoneCountryList");
    if (list) list.addEventListener("click", function (e) {
      var li = e.target && e.target.closest ? e.target.closest("li.phone-cc-item") : null;
      if (li) phoneCCPick(li.getAttribute("data-iso"));
    });
  }

  /* الرقم النهائي: مفتاح الدولة المختار + الرقم المحلي، أو زي ما المستخدم كتبه لو دولي */
  function normalizePhoneWithCountry(value, iso) {
    var country = String(iso || "EG").toUpperCase();
    if (country === "EG") return normalizeEgyptianPhone(value);
    var raw = phoneAsciiDigits(value).trim();
    var digits = raw.replace(/\D/g, "");
    if (!digits) return "";
    if (raw.charAt(0) === "+" || digits.indexOf("00") === 0) {
      if (digits.indexOf("00") === 0) digits = digits.slice(2);
      return (digits.length >= 8 && digits.length <= 15) ? digits : "";
    }
    var dial = phoneCCDial(country);
    if (digits.indexOf(dial) === 0 && digits.length >= dial.length + 7) return digits;
    if (digits.charAt(0) === "0") digits = digits.slice(1);
    var full = dial + digits;
    return (full.length >= 8 && full.length <= 15) ? full : "";
  }

  function normalizeEgyptianPhone(value) {
    var digits = phoneAsciiDigits(value).replace(/\D/g, "");
    if (digits.indexOf("00") === 0) digits = digits.slice(2);
    var national = digits;
    if (national.indexOf("20") === 0) {
      national = national.slice(2);
      if (national.length === 11 && national.charAt(0) === "0") national = national.slice(1);
      if (/^1[0125]\d{8}$/.test(national)) return "20" + national;
      return "";
    }
    if (/^01[0125]\d{8}$/.test(national)) return "20" + national.slice(1);
    return "";
  }

  var phoneAuthMode = "login";
  var signupGatesDone = false;

  function phoneAuthStartLabel() { return phoneAuthMode === "signup" ? T18("إنشاء حساب") : T18("إرسال كود"); }


  function phoneAuthMessage(text, error) {
    var el = $("phoneAuthMsg");
    if (!el) return;
    el.textContent = text || "";
    el.classList.toggle("error", !!error);
  }

  function phoneAuthSetStep(step) {
    $("phoneNumberStep").hidden = step !== "phone";
    $("phoneCodeStep").hidden = step !== "code";
    var sub = $("authSub");
    if (sub) sub.textContent = step === "code"
      ? T18("اكتب الرمز الذي وصلك على واتساب. إن لم يصلك الرمز، اضغط مرة أخرى.")
      : T18("أدخل رقم هاتفك لإرسال رمز التحقق عبر واتساب.");
    phoneAuthMessage("", false);
  }

  function phoneAuthOpen(mode) {
    phoneAuthReset();
    var methods = $("authMethods"), panel = $("phoneAuthPanel"), title = $("authTitle");
    if (methods) methods.hidden = true;
    if (panel) panel.hidden = false;
    /* ٢٣٥: العنوان يتبع الحالة اللي المستخدم دخل منها */
    phoneAuthMode = (mode === "signup") ? "signup" : "login";
    if (title) title.textContent = phoneAuthMode === "signup" ? T18("إنشاء حساب") : T18("تسجيل الدخول برقم الهاتف");
    var extra = $("signupExtra");
    if (extra) extra.hidden = phoneAuthMode !== "signup";
    /* ٢٣٧: تنسيق تاريخ الميلاد يتفعّل أول ما الشاشة تفتح (مش مع الإعدادات) */
    try { maskDateInput($("signupBirth")); } catch (eDM0) {}
    try { maskDateInput($("birthGateInput")); } catch (eDM1) {}
    if (phoneAuthMode === "signup") {
      var nmEl = $("signupName"), bdEl = $("signupBirth");
      if (nmEl) nmEl.value = "";
      if (bdEl) bdEl.value = "";
      phoneAuthState.pendingSignup = null;
    }
    var startBtn0 = $("phoneStartButton");
    if (startBtn0) startBtn0.textContent = phoneAuthStartLabel();
    phoneAuthState.phone = "";
    phoneAuthState.busy = false;
    phoneAuthState.requestId += 1;
    phoneAuthSetStep("phone");
    var start = $("phoneStartButton");
    if (start) { start.disabled = false; start.textContent = phoneAuthStartLabel(); }
    var input = $("phoneNumber");
    if (input) { input.value = ""; setTimeout(function () { try { input.focus(); } catch (e) {} }, 120); }
  }

  function phoneAuthReset() {
    if (phoneAuthState.timer) { clearInterval(phoneAuthState.timer); phoneAuthState.timer = null; }
    try { phoneAuthWaStop(); } catch (e0) {}
    phoneAuthState.waLinkId = "";
    var waBox = $("phoneWaSend"), waForm = $("phoneVerifyForm"), waResend = $("phoneResendButton");
    if (waBox) waBox.hidden = true;
    if (waForm) waForm.hidden = false;
    if (waResend) waResend.hidden = false;
    phoneAuthState.phone = "";
    phoneAuthState.busy = false;
    phoneAuthState.resendUntil = 0;
    phoneAuthState.requestId += 1;
    phoneCCClose();
    var methods = $("authMethods"), panel = $("phoneAuthPanel");
    if (methods) methods.hidden = false;
    if (panel) panel.hidden = true;
    var title = $("authTitle"), sub = $("authSub");
    if (title) title.textContent = T18("أهلًا بك");
    if (sub) sub.textContent = T18("سجّل الدخول للمتابعة.");
    ["phoneNumber", "phoneCode"].forEach(function (id) { var el = $(id); if (el) { el.value = ""; el.disabled = false; } });
    phoneAuthMessage("", false);
    var countdown = $("phoneResendCountdown");
    if (countdown) countdown.textContent = "";
    var resend = $("phoneResendButton");
    if (resend) { resend.disabled = true; resend.textContent = T18("إعادة إرسال الرمز"); }
    var startBtn = $("phoneStartButton");
    if (startBtn) { startBtn.disabled = false; startBtn.textContent = phoneAuthStartLabel(); }
    var verifyBtn = $("phoneVerifyButton");
    if (verifyBtn) { verifyBtn.disabled = false; verifyBtn.textContent = T18("تأكيد الرمز"); }
    ["phoneAuthBack", "phoneChangeNumber"].forEach(function (id) { var el = $(id); if (el) el.disabled = false; });
  }

  function phoneAuthCountdown(seconds) {
    if (phoneAuthState.timer) { clearInterval(phoneAuthState.timer); phoneAuthState.timer = null; }
    var total = Math.max(0, Math.ceil(Number(seconds) || 0));
    phoneAuthState.resendUntil = Date.now() + total * 1000;
    var btn = $("phoneResendButton"), label = $("phoneResendCountdown");
    function tick() {
      var left = Math.max(0, Math.ceil((phoneAuthState.resendUntil - Date.now()) / 1000));
      if (btn) {
        btn.disabled = left > 0 || phoneAuthState.busy;
        btn.textContent = left > 0 ? T18("إعادة إرسال الرمز") : T18("إرسال الرمز");
      }
      if (label) {
        var time = ("0" + Math.floor(left / 60)).slice(-2) + ":" + ("0" + (left % 60)).slice(-2);
        var displayTime = phoneAuthDisplayDigits(time);
        label.textContent = left ? (T18("إعادة إرسال الرمز بعد") + " " + displayTime) : "";
      }
      if (!left && phoneAuthState.timer) { clearInterval(phoneAuthState.timer); phoneAuthState.timer = null; }
    }
    tick();
    if (total) phoneAuthState.timer = setInterval(tick, 1000);
  }

  /* ٢٣٦: رجوع المستخدم من واتساب — زر إرسال الرمز يبقى متاح على طول
     ويطلب الرمز من جديد، والرسالة توصل تلقائيًا. */
  function phoneAuthReturnedFromWa() {
    var codeStep = $("phoneCodeStep");
    if (!codeStep || codeStep.hidden) return;
    try { phoneAuthCountdown(0); } catch (eC) {}
    var btn = $("phoneResendButton");
    if (btn) { btn.disabled = !!phoneAuthState.busy; btn.textContent = T18("إرسال الرمز"); }
    var label = $("phoneResendCountdown");
    if (label) label.textContent = "";
  }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible") return;
    try { phoneAuthReturnedFromWa(); } catch (e) {}
  });
  window.addEventListener("focus", function () { try { phoneAuthReturnedFromWa(); } catch (e) {} });
  window.addEventListener("pageshow", function () { try { phoneAuthReturnedFromWa(); } catch (e) {} });

  /* ٢٣٦: تاريخ الميلاد بيتنسّق وهو بيكتب — ١٢/٠٣/١٩٩٩، أرقام بس، والمسح مريح */
  function arDigitsToAscii(v) {
    return String(v || "").replace(/[\u0660-\u0669]/g, function (d) {
      return String(d.charCodeAt(0) - 0x0660);
    }).replace(/[\u06F0-\u06F9]/g, function (d) {
      return String(d.charCodeAt(0) - 0x06F0);
    });
  }

  function maskDateInput(el) {
    if (!el || el.__dateMask) return;
    el.__dateMask = true;
    el.addEventListener("input", function () {
      var digits = arDigitsToAscii(el.value).replace(/\D/g, "").slice(0, 8);
      var out = digits;
      if (digits.length > 4) out = digits.slice(0, 2) + "/" + digits.slice(2, 4) + "/" + digits.slice(4);
      else if (digits.length > 2) out = digits.slice(0, 2) + "/" + digits.slice(2);
      if (el.value !== out) {
        el.value = out;
        try { el.setSelectionRange(out.length, out.length); } catch (e) {}
      }
    });
    el.addEventListener("blur", function () {
      var digits = arDigitsToAscii(el.value).replace(/\D/g, "");
      if (digits.length === 8) {
        var out = digits.slice(0, 2) + "/" + digits.slice(2, 4) + "/" + digits.slice(4);
        if (el.value !== out) el.value = out;
      }
    });
  }

  /* ٢٣٦: فتح واتساب تلقائيًا من نفس الضغطة.
     - بنحفظ حالة الخطوة عشان لو الصفحة اتعاد تحميلها (متصفح، مش WebView) نرجعها.
     - بنتنقل بنفس النافذة: WebView بتاع التطبيق بيعترض wa.me ويفتح واتساب،
       والصفحة بتفضل زي ما هي فلما يرجع يلاقي زر «إرسال الرمز». */
  var WA_PENDING_KEY = "wanees_wa_pending";

  function phoneAuthOpenWhatsApp(link) {
    if (!link) return false;
    try {
      sessionStorage.setItem(WA_PENDING_KEY, JSON.stringify({
        phone: phoneAuthState.phone || "", link_id: phoneAuthState.waLinkId || "", at: Date.now()
      }));
    } catch (e) {}
    try { location.href = link; } catch (e2) {}
    /* لو لسه واقفين على الصفحة بعد ثانيتين، يعني مفيش فتح تلقائي — نظهر زر بديل */
    setTimeout(function () {
      try {
        if (document.visibilityState !== "visible") return;
        var a = $("phoneWaLink");
        if (a) a.hidden = false;
      } catch (e3) {}
    }, 2200);
    return true;
  }

  function phoneAuthRestoreWa() {
    var raw = "";
    try { raw = sessionStorage.getItem(WA_PENDING_KEY) || ""; } catch (e) { raw = ""; }
    if (!raw) return;
    var st = null;
    try { st = JSON.parse(raw); } catch (e2) { st = null; }
    if (!st || !st.phone) return;
    if (Date.now() - Number(st.at || 0) > 15 * 60 * 1000) { try { sessionStorage.removeItem(WA_PENDING_KEY); } catch (e3) {} return; }
    try {
      var s = $("authScreen");
      if (s) { s.classList.add("open"); s.setAttribute("aria-hidden", "false"); }
      var methods = $("authMethods"), panel = $("phoneAuthPanel"), title = $("authTitle");
      if (methods) methods.hidden = true;
      if (panel) panel.hidden = false;
      if (title) title.textContent = T18("تسجيل الدخول برقم الهاتف");
      phoneAuthState.phone = st.phone;
      phoneAuthState.waLinkId = String(st.link_id || "");
      phoneAuthSetStep("code");
      phoneAuthCountdown(0);
      var rs = $("phoneResendButton");
      if (rs) { rs.disabled = false; rs.textContent = T18("إرسال الرمز"); }
    } catch (e4) {}
  }

  function phoneAuthRequest(path, body) {
    var base = T.backend();
    if (!base) return Promise.reject({ status: 0, code: "no-backend" });
    return fetch(base + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + ((T.getSession && T.getSession() && T.getSession().token) || "") },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (payload) {
        if (!res.ok) throw { status: res.status, code: String(payload.error || ""), payload: payload };
        return payload;
      });
    });
  }

  function phoneAuthGet(path) {
    var base = T.backend();
    if (!base) return Promise.reject({ status: 0, code: "no-backend" });
    return fetch(base + path, { headers: { Authorization: "Bearer " + ((T.getSession && T.getSession() && T.getSession().token) || "") } })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (payload) {
          if (!res.ok) throw { status: res.status, code: String(payload.error || ""), payload: payload };
          return payload;
        });
      });
  }

  /* ٢١٩: الباب الشغال للتسجيل — المستخدم هو اللي يبعت الرمز لرقم ونيس،
     ومفيش أي استعلام عن توكن — السيرفر مش بيصدر توكن على المسار ده */
  /* ٢٩١: الرابط بييجي من السيرفر جاهز — مفيش أي كود بنقراه أو بنخزنه أو بنعرضه هنا */
  function phoneAuthWaSend(waLink, linkId) {
    /* ٢٣٦: زر «إرسال الرمز» متاح على طول بعد الطلب — العدّاد بيتحسب بعد التأكيد بس */
    if (!waLink) return false;
    var code = linkId;
    var box = $("phoneWaSend"), form = $("phoneVerifyForm"), resend = $("phoneResendButton");
    /* ٢٩١: بنسيب شاشة كتابة الرمز ظاهرة كـfallback لحد ما نستلم مسار الاستعلام الرسمي */
    if (form) form.hidden = false;
    if (resend) resend.hidden = false;
    if (box) box.hidden = false;
    var a = $("phoneWaLink");
    if (a) { a.setAttribute("href", waLink); a.hidden = true; }
    phoneAuthState.waLinkId = String(linkId || "");
    var cd = $("phoneWaCode");
    if (cd) cd.textContent = code ? String(code) : "—";
    var wait = $("phoneWaWait");
    if (wait) wait.textContent = T18("إن لم يصلك الرمز، اضغط مرة أخرى.");
    return true;
  }

  function phoneAuthWaStop() {
    if (phoneAuthState.waTimer) { clearInterval(phoneAuthState.waTimer); phoneAuthState.waTimer = null; }
  }

  function phoneAuthErrorText(err) {
    var payload = (err && err.payload) || {};
    var code = String((err && err.code) || payload.error || "").toLowerCase();
    var status = Number(err && err.status) || 0;
    if (code === "bad_phone") return T18(phoneCCState.iso === "EG" ? "أدخل رقم هاتف مصريًا صحيحًا." : "أدخل رقم هاتف صحيح.");
    if (code === "phone_taken") return T18("هذا الرقم مرتبط بحساب آخر.");
    if (code === "code_expired") return T18("انتهت صلاحية الرمز. أرسل رمزًا جديدًا.");
    if (code === "code_wrong") {
      var left = Number(payload.attempts_left);
      if (isFinite(left) && left >= 0) {
        return T18("الرمز غير صحيح، المحاولات المتبقية:") + " " + phoneAuthDisplayDigits(left) + ".";
      }
      return T18("الرمز غير صحيح. حاول مرة أخرى.");
    }
    if (status === 429 || code === "rate_limited" || code === "too_many_attempts") return T18("طلبات كثيرة. حاول مرة أخرى بعد قليل.");
    if (status === 0 || code === "failed to fetch" || (err && /fetch/i.test(String(err.message || "")))) {
      return T18("تعذر التحقق من الرمز. تحقق من اتصالك بالإنترنت وحاول مرة أخرى.");
    }
    return $("phoneCodeStep").hidden
      ? T18("تعذر إرسال الرمز الآن. حاول مرة أخرى بعد قليل.")
      : T18("تعذر التحقق من الرمز الآن. حاول مرة أخرى بعد قليل.");
  }

  function phoneAuthLock(lock) {
    phoneAuthState.busy = !!lock;
    ["phoneAuthBack", "phoneChangeNumber", "phoneNumber", "phoneCode", "phoneCountryBtn"].forEach(function (id) { var el = $(id); if (el) el.disabled = !!lock; });
    var resend = $("phoneResendButton");
    if (resend) resend.disabled = !!lock || Date.now() < phoneAuthState.resendUntil;
  }

  /* ٢٩١: مسار الدخول اللي صدام حدده بنفسه
     ١) «إرسال رمز» بينادي /api/auth/wa/link
     ٢) بيفتح wa_link في نفس الضغطة (نافذة بتتفتح فاضية الأول عشان المتصفح ميمنعهاش)
     ٣) بيعرض link_id ككود المستخدم يبعته على واتساب
     ٤) بعدها رمز التحقق (OTP) بيتكتب هنا
     مفيش أي استعلام عن توكن في أي مكان. */
  function phoneAuthSendCode(event) {
    if (event) event.preventDefault();
    if (phoneAuthState.busy) return;
    var codeStep = !$('phoneCodeStep').hidden;
    if (!codeStep && phoneAuthMode === "signup") {
      var nm0 = (($("signupName") && $("signupName").value) || "").trim();
      var bdRaw0 = (($("signupBirth") && $("signupBirth").value) || "").trim();
      var bd0 = ageParse(bdRaw0);
      if (nm0.length < 2) { phoneAuthMessage(T18("اكتب اسمك أولًا."), true); return; }
      if (!bd0) { phoneAuthMessage(T18("اكتب تاريخ ميلادك بالصيغة يوم/شهر/سنة."), true); return; }
      if (!(ageYears(bd0.iso) >= 13)) { phoneAuthMessage(T18("راجع تاريخ الميلاد."), true); return; }
      phoneAuthState.pendingSignup = { name: nm0, birth: bd0.iso };
    }
    var phone = codeStep ? phoneAuthState.phone : normalizePhoneWithCountry($("phoneNumber").value, phoneCCState.iso);
    if (!phone) { phoneAuthMessage(T18(phoneCCState.iso === "EG" ? "أدخل رقم هاتف مصريًا صحيحًا." : "أدخل رقم هاتف صحيح."), true); return; }
    phoneAuthState.phone = phone;
    var requestId = ++phoneAuthState.requestId;
    var btn = $("phoneStartButton");
    if (btn) { btn.disabled = true; btn.textContent = T18("جارٍ تجهيز الكود…"); }
    phoneAuthMessage("", false);
    phoneAuthLock(true);

    /* ٢٣٦: مفيش popup — الـWebView بيبلعه. بنتنقل بنفس الصفحة بعد ما الرد يوصل،
       والـshell بيعترض روابط wa.me ويفتح واتساب على طول. */

    phoneAuthRequest("/api/auth/wa/link", { phone: phone }).then(function (r) {
      if (requestId !== phoneAuthState.requestId) return;
      if (!r || !r.link_id) throw { status: 0, code: "no_link" };
      phoneAuthSetStep("code");
      phoneAuthWaSend(r.wa_link, r.link_id);
      phoneAuthOpenWhatsApp(r.wa_link);
      var c1 = $("phoneCode"); if (c1) { c1.value = ""; setTimeout(function () { try { c1.focus(); } catch (e) {} }, 150); }
      /* ٢٣٦: العدّاد ما يبدأش غير لما السيرفر يأكد إن الرمز اتبعت فعلًا.
         لو مفيش تأكيد، الزر يفضل مفتوح من غير عدّاد. */
      var waSent = !!(r && (r.sent === true || r.wa_sent === true || r.code_sent === true || r.delivered === true));
      phoneAuthCountdown(waSent ? 30 : 0);
    }).catch(function (err) {

      /* سيرفر أقدم: نرجع للمسار القديم بدل ما الشاشة تتكسر */
      if (err && (err.status === 404 || err.code === "no_link")) {
        return phoneAuthRequest("/api/auth/wa/otp/start", { phone: phone }).then(function (result) {
          if (requestId !== phoneAuthState.requestId) return;
          phoneAuthSetStep("code");
          var pl = (result || {});
          if (pl.wa_link) phoneAuthWaSend(pl.wa_link);
          var code = $("phoneCode");
          if (code) { code.value = ""; setTimeout(function () { try { code.focus(); } catch (e) {} }, 100); }
          /* ٢٣٦: مسار احتياطي — من غير تأكيد إرسال، من غير عدّاد */
          phoneAuthCountdown(0);
        }).catch(function (e3) {
          var pl3 = (e3 && e3.payload) || {};
          if (pl3.wa_link) {
            phoneAuthSetStep("code");
            phoneAuthWaSend(pl3.wa_link);
            var c3 = $("phoneCode"); if (c3) { c3.value = ""; }
            phoneAuthCountdown(0);
            return;
          }
          throw e3;
        });
      }
      throw err;
    }).catch(function (err) {
      if (requestId !== phoneAuthState.requestId) return;
      phoneAuthMessage(phoneAuthErrorText(err), true);
    }).then(function () {
      if (requestId !== phoneAuthState.requestId) return;
      phoneAuthLock(false);
      if (btn) { btn.disabled = false; btn.textContent = phoneAuthStartLabel(); }
      /* ٢٣٦: زر إرسال الرمز يفضل متاح بعد الطلب */
      var rs = $("phoneResendButton");
      if (rs && !$("phoneCodeStep").hidden && !phoneAuthState.resendUntil) { rs.disabled = false; rs.textContent = T18("إرسال الرمز"); }
    });
  }

  function phoneAuthVerify(event) {
    if (event) event.preventDefault();
    if (phoneAuthState.busy) return;
    var field = $("phoneCode");
    var code = phoneAsciiDigits(field ? field.value : "").replace(/\D/g, "").slice(0, 6);
    if (field) field.value = code;
    if (code.length !== 6) { phoneAuthMessage(T18("أدخل الرمز المكوّن من ٦ أرقام."), true); return; }
    var requestId = ++phoneAuthState.requestId;
    var btn = $("phoneVerifyButton");
    if (btn) { btn.disabled = true; btn.textContent = T18("جارٍ التحقق…"); }
    phoneAuthMessage("", false);
    phoneAuthLock(true);
    phoneAuthRequest("/api/auth/wa/otp/verify", { phone: phoneAuthState.phone, code: code }).then(function (sess) {
      if (requestId !== phoneAuthState.requestId) return;
      phoneAuthComplete(sess);
    }).catch(function (err) {
      if (requestId !== phoneAuthState.requestId) return;
      phoneAuthMessage(phoneAuthErrorText(err), true);
    }).then(function () {
      if (requestId !== phoneAuthState.requestId) return;
      phoneAuthLock(false);
      if (btn) { btn.disabled = false; btn.textContent = T18("تأكيد الرمز"); }
      if (field) field.value = "";
    });
  }

  function phoneAuthComplete(sess) {
    if (!sess || !sess.token) { phoneAuthMessage(T18("تعذر التحقق من الرمز. تحقق من اتصالك بالإنترنت وحاول مرة أخرى."), true); return; }
    phoneAuthReset();
    authFinish(sess, true);
  }

  /* ==========================================================
     ٢٨٣: كلمة السر — شاشة بعد أول دخول، ودخول برقم + كلمة سر
     ========================================================== */
  var PW_OFFERED_KEY = "wanees_pw_offered";

  function pwMsg(el, text, error) {
    var e = $(el);
    if (!e) return;
    e.textContent = text || "";
    e.classList.toggle("error", !!error);
  }

  function pwShowSet() {
    var s = $("pwSetScreen");
    if (!s) return;
    pwMsg("pwSetMsg", "", false);
    ["pwNew", "pwNew2"].forEach(function (id) { var el = $(id); if (el) el.value = ""; });
    s.classList.add("open");
    s.setAttribute("aria-hidden", "false");
    setTimeout(function () { var el = $("pwNew"); if (el) { try { el.focus(); } catch (e) {} } }, 150);
  }

  function pwHideSet() {
    var s = $("pwSetScreen");
    if (!s) return;
    s.classList.remove("open");
    s.setAttribute("aria-hidden", "true");
  }

  /* الشاشة تظهر بعد أول دخول بواتساب فقط — مش قبل ما حد يسجّل دخول ولا لكل مرة */
  function pwOfferAfterWa(sess) {
    var u = (sess && (sess.user || sess.profile)) || {};
    var has = (typeof u.has_password === "boolean") ? u.has_password : null;
    if (has === true) return;
    if (has === null) {
      var done = "";
      try { done = localStorage.getItem(PW_OFFERED_KEY) || ""; } catch (e) { done = ""; }
      if (done === "1") return;
    }
    pwShowSet();
  }

  function pwMarkOffered() {
    try { localStorage.setItem(PW_OFFERED_KEY, "1"); } catch (e) {}
  }

  function pwSetSubmit(event) {
    if (event) event.preventDefault();
    var a = $("pwNew"), b = $("pwNew2");
    var p1 = a ? String(a.value || "") : "";
    var p2 = b ? String(b.value || "") : "";
    if (p1.length < 8) { pwMsg("pwSetMsg", T18("كلمة السر لازم ٨ حروف على الأقل."), true); return; }
    if (p1 !== p2) { pwMsg("pwSetMsg", T18("كلمتا السر غير متطابقتين."), true); return; }
    var btn = $("pwSaveBtn");
    if (btn) { btn.disabled = true; btn.textContent = T18("جارٍ الحفظ…"); }
    pwMsg("pwSetMsg", "", false);
    phoneAuthRequest("/api/auth/pw/set", { password: p1 }).then(function () {
      pwMarkOffered();
      pwHideSet();
      toast(T18("تم حفظ كلمة السر."));
    }).catch(function (err) {
      var code = String((err && err.code) || "").toLowerCase();
      if (code === "weak_password") pwMsg("pwSetMsg", T18("كلمة السر قصيرة — ٨ حروف على الأقل."), true);
      else pwMsg("pwSetMsg", T18("تعذر حفظ كلمة السر الآن. حاول بعد قليل."), true);
    }).then(function () {
      if (btn) { btn.disabled = false; btn.textContent = T18("حفظ كلمة السر"); }
    });
  }

  function pwOpen() {
    var methods = $("authMethods"), panel = $("pwPanel"), title = $("authTitle"), sub = $("authSub");
    /* ٢٣٤: مفيش لوحة منفصلة لكلمة السر — النموذج جوه حالة الدخول نفسها */
    if (panel && methods) methods.hidden = true;
    if (panel) panel.hidden = false;
    if (title) title.textContent = T18("تسجيل الدخول بكلمة السر");
    if (sub) sub.textContent = T18("رقم هاتفك وكلمة السر.");
    pwMsg("pwMsg", "", false);
    var ph = $("pwPhone");
    if (ph) { ph.value = phoneAuthState.phone || ""; setTimeout(function () { try { ph.focus(); } catch (e) {} }, 120); }
  }

  function pwClose() {
    var methods = $("authMethods"), panel = $("pwPanel"), title = $("authTitle"), sub = $("authSub");
    if (methods) methods.hidden = false;
    if (panel) panel.hidden = true;
    if (title) title.textContent = T18("أهلًا بك");
    if (sub) sub.textContent = T18("سجّل الدخول للمتابعة.");
    pwMsg("pwMsg", "", false);
    var pw = $("pwPass"); if (pw) pw.value = "";
  }

  function pwLoginSubmit(event) {
    if (event) event.preventDefault();
    var phEl = $("pwPhone"), pwEl = $("pwPass");
    var phone = normalizePhoneWithCountry(phEl ? phEl.value : "", phoneCCState.iso);
    var pass = pwEl ? String(pwEl.value || "") : "";
    if (!phone) { pwMsg("pwMsg", T18("أدخل رقم هاتف صحيح."), true); return; }
    if (!pass) { pwMsg("pwMsg", T18("أدخل كلمة السر."), true); return; }
    var btn = $("pwSubmit");
    if (btn) { btn.disabled = true; btn.textContent = T18("جارٍ الدخول…"); }
    pwMsg("pwMsg", "", false);
    phoneAuthRequest("/api/auth/pw/login", { phone: phone, password: pass }).then(function (sess) {
      if (!sess || !sess.token) throw { status: 0, code: "bad_response" };
      pwClose();
      authFinish(sess, false);
    }).catch(function (err) {
      var code = String((err && err.code) || "").toLowerCase();
      var status = Number(err && err.status) || 0;
      if (status === 423 || code === "locked") {
        var ra = Number((err && err.payload && (err.payload.retry_after || err.payload.retryAfter)) || 0);
        var mins = ra > 0 ? Math.max(1, Math.ceil(ra / 60)) : 0;
        pwMsg("pwMsg", mins
          ? T18("الحساب مقفل مؤقتًا، جرب بعد ") + phoneAuthDisplayDigits(mins) + T18(" دقيقة.")
          : T18("الحساب مقفل مؤقتًا. جرب بعد شوية."), true);
      } else if (status === 401 || code === "bad_credentials") {
        pwMsg("pwMsg", T18("رقم الهاتف أو كلمة السر غير صحيحة."), true);
      } else {
        pwMsg("pwMsg", T18("تعذر الدخول الآن. تحقق من اتصالك وحاول مرة أخرى."), true);
      }
    }).then(function () {
      if (btn) { btn.disabled = false; btn.textContent = T18("دخول"); }
    });
  }

  function authFinish(sess, fromWa) {
    saveSession(sess);
    applyTransportConfig();
    applyConvoAdapter();
    if (appRedirectOn()) {
      appRedirected = true;
      handOffToApp(sess.token);
      return;
    }
    hideAuth();
    /* ٢٣٦: الدخول اللي بدأ من الغرفة الصوتية يرجع للغرفة، مش لشات ونيس */
    var authReturn = "";
    try { authReturn = sessionStorage.getItem("wanees_auth_return") || ""; } catch (eAR0) {}
    if (authReturn === "voice") {
      try { sessionStorage.removeItem("wanees_auth_return"); } catch (eAR1) {}
      try { birthGateMaybe(); } catch (eBG0) {}
      try { if (window.WaneesVoice && window.WaneesVoice.open) { window.WaneesVoice.open(); return; } } catch (eAR2) {}
    }
    var sg0 = phoneAuthState.pendingSignup;
    if (sg0) {
      phoneAuthState.pendingSignup = null;
      signupGatesDone = true;
      try {
        var prof0 = loadProfile() || {};
        prof0.name = sg0.name;
        prof0.at = Date.now();
        saveProfileLocal(prof0);
        try {
          var pp0 = JSON.parse(localStorage.getItem(PEOPLE_KEY) || "null") || { me: {}, bot: {} };
          pp0.me = pp0.me || {};
          pp0.me.name = sg0.name;
          pp0.updated_at = Date.now();
          localStorage.setItem(PEOPLE_KEY, JSON.stringify(pp0));
        } catch (ePP) {}
      } catch (ePR) {}
      try { saveBirthDate(sg0.birth); } catch (eBD) {}
      try {
        strangerApi("POST", "/api/stranger/birthdate", { birth_date: sg0.birth }).then(function () {}, function () {});
      } catch (eBI) {}
    }
    if (!signupGatesDone) { try { birthGateMaybe(); } catch (eBG) {} }
    state.settings.onboarded = true;
    saveSettings();
    $("guestNudge").classList.add("hidden");
    openLatestOrNew().then(function () {
      fillSettingsForm();
      refreshConversations();
      if (!signupGatesDone) maybeProfileGate();
      toast(T18("تم تسجيل الدخول."));
    }).catch(function () {
      fillSettingsForm();
      if (!signupGatesDone) maybeProfileGate();
      toast(T18("تم تسجيل الدخول."));
    }).then(function () {
      /* ٢٨٣: شاشة كلمة السر بعد أول دخول بواتساب فقط */
      if (fromWa) { try { pwOfferAfterWa(sess); } catch (ePW) {} }
    });
  }

  function logout() {
    saveSession(null);
    /* ٢٠٧: بعد الخروج، محادثة ضيف جديدة تقدر تتنقل للحساب من تاني */
    try { kvSet("guest_carry_done", ""); } catch (e0) {}
    applyTransportConfig();
    applyConvoAdapter();
    closeSettings();
    state.messages = [];
    renderAll();
    showAuth("خرجت من حسابك.");
    resetConversations().then(function () {
      renderAll();
      refreshConversations();
    });
  }

  /* بنمسح كل المحادثات وبنبدأ واحدة فاضية */
  function resetConversations() {
    return C.clearAll().then(function () {
      return C.create("");
    }).then(function (conv) {
      state.convId = conv.id;
      state.messages = [];
      state.settings.lastConv = conv.id;
      state.conversations = [];
      saveSettings();
      return conv;
    });
  }

  function hideWelcome() {
    state.settings.onboarded = true;
    saveSettings();
    $("welcomeSheet").classList.add("hidden");
    $("welcomeSheet").setAttribute("aria-hidden", "true");
  }

  var THEME_KEY = "wanees_theme";

  function currentTheme() {
    try { return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark"; }
    catch (e) { return "dark"; }
  }

  function applyTheme(t) {
    var theme = t === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#FBF6EC" : "#0C0C18");
    Array.prototype.forEach.call(document.querySelectorAll("#themeSeg button"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-t") === theme);
    });
  }

  function bindTheme() {
    Array.prototype.forEach.call(document.querySelectorAll("#themeSeg button"), function (b) {
      b.addEventListener("click", function () {
        applyTheme(b.getAttribute("data-t"));
      });
    });
  }

  function setVH() {
    var h = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
    document.documentElement.style.setProperty("--vh", (h / 100) + "px");
  }

  function downscale(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 900;
        var w = img.width, h = img.height;
        if (w > max || h > max) {
          var k = Math.min(max / w, max / h);
          w = Math.round(w * k); h = Math.round(h * k);
        }
        var c = document.createElement("canvas");
        c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("image")); };
      img.src = url;
    });
  }

  /* ==========================================================
     الإقلاع
     ========================================================== */

  /* ===== ١٠٩: فتح التطبيق من إشعار التذكير =====
     الرنة القديمة كانت من مؤقّت جوه الصفحة، فالتطبيق المقفول ماكانش بيرن.
     السيرفر بيبعت push فيه معرّف الموعد، واللينك بيوصل هنا `?remind=<id>`:
     بنجيب الموعد وبنعرض شاشة الرنة وونيس يقول التذكير. */
  function pushReminderId() {
    try {
      var m = /(?:^|[?&])(?:remind|appt|appointment_id|appt_id)=([^&]+)/.exec(String(location.search || ""));
      if (m && m[1]) return decodeURIComponent(m[1]);
    } catch (e) {}
    return "";
  }
  function pushLiveFlag() {
    try { return /(?:^|[?&])live=1(?:&|$)/.test(String(location.search || "")); } catch (e) { return false; }
  }
  /* بنشيل باراميترات الإشعار من اللينك بعد ما نستخدمها — عشان الريفريش مايرنّش تاني */
  function clearPushQuery() {
    try {
      if (!history.replaceState) return;
      var qs = String(location.search || "").replace(/^\?/, "");
      if (!qs) return;
      var keep = qs.split("&").filter(function (kv) {
        var k = kv.split("=")[0];
        return k && k !== "remind" && k !== "appt" && k !== "appointment_id" && k !== "appt_id" && k !== "live";
      }).join("&");
      history.replaceState(null, "", location.pathname + (keep ? ("?" + keep) : "") + (location.hash || ""));
    } catch (e) {}
  }
  function apptListOf(res) {
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.appointments)) return res.appointments;
    return [];
  }
  function handlePushOpen() {
    var id = pushReminderId();
    var liveFlag = pushLiveFlag();
    if (!id && !liveFlag) return Promise.resolve(false);
    var rang = false;
    var ringIt = function (a) {
      if (!a) return false;
      var item = { text: apptNameOf(a) || "موعدك الآن", id: "srv-" + (a.id || Date.now()) };
      try { showRing(item, true); } catch (e) {}
      rang = true;
      return true;
    };
    var byId = function () {
      if (!id) return Promise.resolve(false);
      return apiGet("/api/appointments").then(function (res) {
        var list = apptListOf(res);
        for (var i = 0; i < list.length; i++) {
          if (String(list[i] && list[i].id) === String(id)) return ringIt(list[i]);
        }
        return false;
      });
    };
    /* آخر شبكة أمان: أحدث موعد فات في آخر ساعتين ولسه مارنّش — حتى لو السيرفر
       مابعتش المعرّف في الإشعار ومابيرجّعش حاجة في due=1 */
    var rungKey = "wanees_rung_appts";
    var rungMap = function () {
      try {
        var o = JSON.parse(localStorage.getItem(rungKey) || "{}") || {};
        var cut = Date.now() - 24 * 3600 * 1000, out = {};
        for (var k in o) { if (o[k] && o[k] > cut) out[k] = o[k]; }
        return out;
      } catch (e) { return {}; }
    };
    var markRung = function (id2) {
      try { var o = rungMap(); o[String(id2)] = Date.now(); localStorage.setItem(rungKey, JSON.stringify(o)); } catch (e) {}
    };
    var recentDue = function () {
      return apiGet("/api/appointments").then(function (res) {
        var list = apptListOf(res), seen = rungMap(), best = null, bestMs = 0;
        for (var i = 0; i < list.length; i++) {
          var a = list[i]; if (!a || !a.id) continue;
          if (seen[String(a.id)]) continue;
          var ms = apptMsOf(a);
          if (!ms || isNaN(ms)) continue;
          if (ms > Date.now() + 5 * 60 * 1000) continue;
          if (ms < Date.now() - 2 * 3600 * 1000) continue;
          if (ms > bestMs) { bestMs = ms; best = a; }
        }
        if (!best) return false;
        markRung(best.id);
        return ringIt(best);
      });
    };
    var byDue = function () {
      var since = Date.now() - 12 * 3600 * 1000;
      return apiGet("/api/appointments?due=1&since=" + encodeURIComponent(String(since))).then(function (res) {
        var list = apptListOf(res);
        return list.length ? ringIt(list[0]) : false;
      });
    };
    return byId().catch(function () { return false; }).then(function (hit) {
      if (hit) return true;
      return byDue().catch(function () { return false; });
    }).then(function (hit2) {
      if (hit2) return true;
      return recentDue().catch(function () { return false; });
    }).then(function () {
      if (!rang && liveFlag) { try { openLive(); } catch (e) {} }
      clearPushQuery();
      return rang;
    }).catch(function () {
      if (liveFlag) { try { openLive(); } catch (e) {} }
      clearPushQuery();
      return false;
    });
  }

  function boot() {
    setVH();
    paintHeaderName();
    bumpSessions();
    window.__waneesName = appName;
    /* ١٠٩: الإشعار بيفتح /?remind=<id> (أو /?live=1) → شاشة الرنة والتذكير بصوت ونيس */
    try {
      if (pushReminderId() || pushLiveFlag()) {
        setTimeout(function () { try { handlePushOpen(); } catch (e) {} }, 1800);
      }
    } catch (e0) {}
    applyAppName(currentAppName(), false);
    state.temp = false;
    $("tempBanner").classList.add("hidden");
    applyTheme(currentTheme());
    bindTheme();
    bindUI();
    bindHome();
    /* ١٩٤: الرئيسية أول حاجة تبان — طالما التطبيق فتح ومفيش شاشة دخول.
       (الضيف اللي مش داخل بحساب بيشوفها برضه.) */
    setTimeout(function () {
      try {
        var a = $("authScreen");
        if (a && !a.classList.contains("open")) homeOpenIfIdle();
      } catch (eBoot) {}
      try { birthGateMaybe(); } catch (eBG) {}
    }, 80);
    bindStranger();
    bindProfileGate();
    bindSettings();
    bindDrawer();
    bindBan();
    bindInbox();
    bindLang();

    Promise.all([kvGet("settings"), C.list(), dbAll("memory"), dbAll("reminders"), kvGet("memory_on")])
      .then(function (res) {
        var saved = res[0];
        if (saved) state.settings = Object.assign(defaultSettings(), saved, {
          keys: Object.assign({}, defaultSettings().keys, saved.keys || {}),
          models: Object.assign({}, defaultSettings().models, saved.models || {})
        });

        var listFail = null;
        try { listFail = C.lastFailure && C.lastFailure(); } catch (e) {}
        var convRes = res[1] || {};
        var convs = convRes.rows || [];
        convPage.cursor = convRes.cursor || "";
        state.conversations = convs.filter(function (c) { return (c.count || 0) > 0; });
        state.memory = res[2].sort(function (a, b) { return (a.id || 0) - (b.id || 0); });
        state.reminders = res[3] || [];
        state.memoryOn = (res[4] === undefined || res[4] === null) ? true : !!res[4];
        try { renderMemory(); } catch (e) {}
        try { loadCustomTone().then(paintRing); } catch (e) {}
        setTimeout(reminderTick, 2500);
        /* VIP: أول ما اللوحة تفعّله، التطبيق المفتوح يعرف من غير reload */
        setTimeout(function () { refreshVip(); }, 1800);
        /* كل ٦٠ ثانية والتطبيق ظاهر، والعداد بيقف وهو في الخلفية */
        try {
          if (vipTimer) clearInterval(vipTimer);
          /* ١٢٠: كل ٥ دقايق بدل دقيقة، وبس والتطبيق في المقدمة */
          vipTimer = setInterval(function () {
            if (!document.hidden) refreshVip();
          }, 5 * 60 * 1000);
        } catch (e) {}
        /* دقة الرنة: عدّاد كل ثانية (Web Worker + احتياطي)،
           وsetTimeout على الميعاد نفسه. */
        try { startReminderHeartbeat(); } catch (e) {}
        try { armReminderTimers(); } catch (e) {}
        /* ١٠٢: التذكيرات المستحقة من السيرفر + إشعارات push */
        /* ١٠٣: الزر بيتظبط بدري — مش مستني الـ٢.٦ ثانية */
        try { bindPushBtn(); } catch (e) {}
        try { paintPushUI(); } catch (e) {}
        setTimeout(function () {
          try { loadAppointments(false); } catch (e) {}
          try { checkDueAppointments(); } catch (e) {}
          /* ١٠٥: الاشتراك الموجود بيتبعت للسيرفر تاني في كل فتح.
             المزامنة بعد ما ensurePush يخلص عشان مفيش اشتراك ميت يتبعت قبل ما يتشال. */
          try {
            ensurePush(false).then(function () { try { syncPushExisting(); } catch (e) {} })
              .catch(function () { try { syncPushExisting(); } catch (e) {} });
          } catch (e) {}
          try { paintPushUI(); } catch (e) {}
        }, 2600);
        document.addEventListener("visibilitychange", function () {
          if (document.hidden) return;
          try { armReminderTimers(); } catch (e) {}
          try { reminderTick(); } catch (e) {}
          try { refreshVip(); } catch (e) {}
          try { checkDueAppointments(); } catch (e) {}
          /* ١٠٥: رجوع التطبيق للشاشة بعد فترة = مزامنة تانية للاشتراك */
          try { if (Date.now() - syncLastAt > 5 * 60 * 1000) syncPushExisting(); } catch (e) {}
        });
        window.addEventListener("focus", function () {
          try { armReminderTimers(); } catch (e) {}
          try { reminderTick(); } catch (e) {}
          try { refreshVip(); } catch (e) {}
        });
        window.addEventListener("pageshow", function () {
          try { armReminderTimers(); } catch (e) {}
          try { reminderTick(); } catch (e) {}
          try { refreshVip(); } catch (e) {}
        });
        /* بعد ما الجلسة تتحمّل: السماح ٩٠ يوم بيتحسب من فريم السيرفر */
        setTimeout(function () { try { memoryGrace(); renderMemory(); } catch (e) {} }, 4000);

        loadBan();
        /* بانر كود الدعوة المعلّق: بيظهر مرة واحدة بعد الدخول، ولو الصفحة اتعملها reload */
        try {
          var ib = localStorage.getItem("wanees_invite_banner") || "";
          if (ib) {
            localStorage.removeItem("wanees_invite_banner");
            setTimeout(function () { try { showInviteBanner(ib); } catch (e14) {} }, 400);
          }
        } catch (e15) {}
        /* الحظر على «غريب» بس: التطبيق بيفتح عادي، والشاشة بتطلع
           لما يحاول يخش «غريب». مفيش أي قفل للتطبيق من برّه. */
        if (!banActive() && (banInfo.reason || banInfo.until)) saveBan({});
        if (T.hasBackend()) {
          var sess = loadSession();
          T.setSession(sess || null);
          /* ١١٠: app_google=1 ومفيش جلسة → نبدأ الدخول بجوجل على طول */
          if (!sess && appGoogleFlag) {
            setTimeout(function () { try { startGoogleSignIn(); } catch (e) {} }, 400);
          }
          quotaResetIfNewDay();
          paintQuota();
          /* أي 401 من أي نداء = الجلسة خلصت */
          try { T.onAuthLost(function () { verifySessionThenLogout(); }); } catch (e) {}
          /* ١٥٠: جلسة عدّى وقتها وهي متخزنة؟ بنجرّب تجديد صامت قبل ما نطلب دخول */
          if (sess && sessionExpiredAtBoot) {
            renewSession().then(function (r) {
              if (!r || !r.token) { try { sessionLost(); } catch (e2) {} }
            }).catch(function () { try { sessionLost(); } catch (e3) {} });
          }
          /* لو الجلسة قربت تخلص، بنجددها في السكات من غير ما نزعج حد */
          if (sess) {
            var exp0 = sessionExpiry(sess);
            if (exp0 && exp0 - Date.now() < 24 * 60 * 60 * 1000) {
              setTimeout(function () { renewSession(); }, 1200);
            }
          }
          /* الاسم على الحساب بيغلب اللي على الجهاز */
          try {
            T.profile.get().then(function (remote) {
              /* الكوتة اليومية: السيرفر هو المرجع. من غير السطر ده، اللي خلّص
                 حدّه امبارح بيفضل مقفول عليه الشات لحد ما يعمل خروج ودخول،
                 لأن رقم اليوم والاستخدام بيتحفظوا وقت الدخول وبس. */
              try {
                if (remote && remote.appeal_notice) showAppealNotice(remote.appeal_notice);
              } catch (e) {}
              try {
                if (remote && remote.unread_messages != null) paintMsgBadge(remote.unread_messages);
              } catch (e) {}
              /* كود الدعوة بتاعي + عدد الدعوات */
              try {
                if (remote) {
                  if (remote.invite_code) myInviteCode = String(remote.invite_code).toUpperCase();
                  if (remote.invite_count != null) myInviteCount = Number(remote.invite_count);
                  paintInviteCard();
                }
              } catch (e) {}
              /* الحظر: السيرفر هو المرجع — لو قال مش محظور بنمسح المحلي فورًا */
              try {
                if (remote && remote.banned === false && (banInfo.reason || banInfo.until)) {
                  saveBan({});
                  hideBanScreen();
                } else if (remote && remote.banned === true) {
                  var bu = Number(remote.banned_until || 0);
                  /* ١١٢: سبب الحظر جاي من السيرفر (نص كامل) — بنعرضه زي ما هو */
                  var br = String((remote.ban_reason || (remote.user && remote.user.ban_reason) || "")).trim();
                  if (bu && Math.abs(bu - Number(banInfo.until || 0)) > 60000) {
                    saveBan({ reason: br || banInfo.reason, until: bu, bannedAt: banInfo.bannedAt || Date.now() });
                  } else if (br && br !== banInfo.reason) {
                    saveBan({ reason: br, until: banInfo.until || bu, bannedAt: banInfo.bannedAt || Date.now() });
                  }
                }
              } catch (e) {}
              try {
                if (remote && remote.chat_used != null) {
                  var ss = T.getSession && T.getSession();
                  if (ss) {
                    if (remote.chat_cap != null) ss.chat_cap = remote.chat_cap;
                    if (remote.chat_day) ss.chat_day = remote.chat_day;
                    ss.chat_used = remote.chat_used;
                    ss.vip = remote.vip === true;
                    if (remote.vip_until !== undefined) ss.vip_until = remote.vip_until;
                    if (remote.vip_tier !== undefined) ss.vip_tier = remote.vip_tier || "";
                    saveSession(ss);
                    quotaResetIfNewDay();
                    paintQuota();
                    paintVipBadge();
                  }
                }
              } catch (e) {}
              /* اسم التطبيق مش اسم المستخدم: لو السيرفر رجّع app_name مساوي
                 لاسم المستخدم يبقى ده أثر قديم من العيب، وبنستعملهوش */
              if (remote && remote.app_name && remote.app_name !== remote.name) {
                applyAppName(remote.app_name, false);
              }
              if (remote && remote.voice) {
                state.settings.voiceGender = remote.voice === "woman" ? "f" : "m";
                saveSettings();
                fillSettingsForm();
              }
              if (remote && (remote.name || remote.age || remote.gender)) {
                var had = loadProfile();
                if (!had) {
                  saveProfileLocal({
                    name: remote.name || "",
                    age: remote.age || 0,
                    gender: remote.gender || "",
                    country: remote.country || "",
                    at: Date.now()
                  });
                  if (remote.name && !state.settings.name) {
                    state.settings.name = remote.name;
                    saveSettings();
                  }
                  if (remote.gender && !state.settings.voiceSet) {
                    state.settings.voiceGender = remote.gender === "female" ? "f" : "m";
                    saveSettings();
                  }
                }
              }
            }).catch(function () {});
          } catch (e) {}
        }

        applyTransportConfig();
        applyConvoAdapter();
        paintHeaderName();

        /* رجعنا من جوجل؟ نكمّل الدخول على طول */
        if (handleOAuthHash()) {
          registerSW();
          return;
        }

        /* ١٢٢: التطبيق بيفتح على محادثة جديدة دايمًا.
           مفيش تحميل لآخر محادثة ولا لآخر رسايل — المحادثة القديمة
           بتتفتح بس لما المستخدم يختارها من القايمة. */
        state.convId = "";
        state.messages = [];
        state.settings.lastConv = "";
        saveSettings();
        resetChatPage();
        renderAll();
        renderMemory();

        if (!T.hasBackend() && !state.settings.onboarded) {
          $("welcomeSheet").classList.remove("hidden");
          $("welcomeSheet").setAttribute("aria-hidden", "false");
        }
        maybeNudgeGuest();
        if (!signupGatesDone) maybeProfileGate();
        handleUrlParams();
        /* ١٩٤: بعد الدخول بنفتح الرئيسية — إلا لو جاي بلينك دعوة */
        try {
          if (T.getSession && T.getSession() && !pendingInviteCode) homeOpenIfIdle();
        } catch (eHome) {}
        registerSW();
        /* بعد ما الاتصال بالسيرفر بقى شغال، بنجيب قايمة المحادثات منه بس.
           كده اللي داخل تاني على جهاز جديد بيشوف محادثاته، والشات نفسه
           بيفضل محادثة جديدة لحد ما يختار. */
        /* ١٢٣: القايمة بتظهر من الكاش على الجهاز الأول، والسيرفر بيحدّثها بهدوء بعدين.
           لو السيرفر أو القاعدة وقعوا، مفيش أي رسالة خطأ — المستخدم بيلاقي محادثاته زي ما هي. */
        refreshConversationsLocal();
        if (!T.hasBackend() || !T.getSession()) {
          registerSW();
          return;
        }
        /* ٢٢٢: بعد ما السيرفر يرد، بنفتح آخر محادثة فيها رسايل
           بدل ما نسيب الشاشة فاضية. لو مفيش، بنفضل على محادثة جديدة. */
        return openLatestOrNew().then(function () {
          refreshConversationsLocal();
          /* السيرفر رد: بنبعت أي رسايل كانت مستنية */
          replayOutbox();
          /* ٢٢٦: التطبيق بيفتح على الرئيسية، والمحادثة بتتحمّل في الخلفية
             ٢٣٤: بس لو المستخدم لسه مفتحش قسم بنفسه */
          try { homeOpenIfIdle(); } catch (eHO) {}
        }).catch(function () {
          registerSW();
        });
      }).catch(function (err) {
        chatLoadFailed(err);
      });
  }

  function handleUrlParams() {
    var q = new URLSearchParams(location.search);
    var inv = (q.get("invite") || q.get("code") || "").trim();
    if (inv) {
      var code = inv.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40).toUpperCase();
      try { q.delete("invite"); } catch (e) {}
      try { q.delete("code"); } catch (e) {}
      var qs = "";
      try { qs = q.toString(); } catch (e) { qs = ""; }
      try { history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash); } catch (e) {}
      if (code) {
        pendingInviteCode = code;
        try { sessionStorage.setItem(PENDING_INVITE_KEY, code); } catch (e) {}
      }
    }
    if (q.get("screen") === "settings") openSettings();
    if (q.get("screen") === "call") {
      if (q.get("demo") === "1" && !state.settings.mock) {
        state.settings.mock = true;
        saveSettings();
      }
      if (q.get("demo") === "1") call.demo = true;
      startCall();
      if (q.get("demo") === "1") {
        $("callTranscript").innerHTML = "";
        callLine("ألو، " + appName() + " معك. تحدّث براحتك 🤍", "them");
        callLine("لا أستطيع النوم منذ عدة أيام", "me");
        callLine("ما الذي يشغل بالك أكثر الآن؟", "them");
        callState("يستمع إليك...", "listening");
      }
    }
    openPendingInvite();
  }

  /* فتح لينك دعوة: بنروح على «غريب» على طول والكود بيتاخد مع الاتصال */
  function openPendingInvite() {
    if (!pendingInviteCode) {
      try { var s = sessionStorage.getItem(PENDING_INVITE_KEY); if (s) pendingInviteCode = s; } catch (e) {}
    }
    if (!pendingInviteCode || strangerOpen) return;
    var sess = T.getSession && T.getSession();
    if (!sess || !sess.token) return;
    if (!profileComplete()) {
      resumeJoinCode = pendingInviteCode;
      pendingInviteCode = "";
      try { sessionStorage.removeItem(PENDING_INVITE_KEY); } catch (e) {}
      openProfileGateNow();
      return;
    }
    inviteJoin = true;
    inviteWaitSeen = false;
    codeFailed = false;
    joinAt = Date.now();
    waitText = "جارٍ البحث عن صاحبك...";
    hideWaitCode();
    openStranger();
    if (strangerOpen) {
      pendingInviteCode = "";
      try { sessionStorage.removeItem(PENDING_INVITE_KEY); } catch (e) {}
    }
  }

  /* ===== التحديث بينزل من أول فتحة =====
     المشكلة اللي كانت بتحصل: المتصفح بيجيب sw.js من الكاش، فمش بيشوف
     إن فيه نسخة جديدة، والمستخدم يفضل على القديمة لحد ما يقفل ويفتح كتير.
     الحل: نسجّل بمسار متغيّر مع كل بيلد + updateViaCache:none، وبنجبر
     reg.update() على طول، وأول ما الـworker الجديد ياخد السيطرة بنعمل
     reload واحد بس (محمي بـsessionStorage عشان مفيش لوب). */
  var SW_RELOAD_KEY = "wanees_sw_reload";

  function registerSW() {
    if (!("serviceWorker" in navigator)) return;
    if (location.protocol !== "http:" && location.protocol !== "https:") return;

    var url = "sw.js?v=" + BUILD;
    navigator.serviceWorker.register(url, { updateViaCache: "none", scope: "./" }).then(function (reg) {
      /* فحص فوري، وكل مرة التطبيق يرجع للمقدمة */
      try { reg.update(); } catch (e) {}
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible") { try { reg.update(); } catch (e) {} }
      });

      /* نسخة جديدة مستنية من قبل (waiting): بنقولها خد السيطرة.
         من غير ده الـSW القديم يفضل ماسك الصفحة للأبد، والمستخدم
         لازم يمسح التطبيق عشان يشوف أي تحديث. */
      function askSkipWaiting(r) {
        try { if (r && r.waiting) r.waiting.postMessage({ type: "SKIP_WAITING" }); } catch (e) {}
      }
      askSkipWaiting(reg);

      function reloadOnce(reason) {
        var seen = "";
        try { seen = sessionStorage.getItem(SW_RELOAD_KEY) || ""; } catch (e) {}
        if (seen === String(BUILD)) return;
        try { sessionStorage.setItem(SW_RELOAD_KEY, String(BUILD)); } catch (e) {}
        try { location.reload(); } catch (e) {}
      }

      reg.addEventListener("updatefound", function () {
        var nw = reg.installing;
        if (!nw) return;
        nw.addEventListener("statechange", function () {
          if (nw.state !== "installed") return;
          if (navigator.serviceWorker.controller) askSkipWaiting(reg);
          else reloadOnce("installed");
        });
      });
    }).catch(function () {});

    /* الـworker الجديد خد السيطرة (skipWaiting + claim): نعيد التحميل مرة */
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      var seen = "";
      try { seen = sessionStorage.getItem(SW_RELOAD_KEY) || ""; } catch (e) {}
      if (seen === String(BUILD)) return;
      try { sessionStorage.setItem(SW_RELOAD_KEY, String(BUILD)); } catch (e) {}
      try { location.reload(); } catch (e) {}
    });
  }

  window.__sadiq = {
    state: state,
    send: send,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
    newConversation: newConversation,
    startTempChat: startTempChat,
    leaveTempChat: leaveTempChat,
    openConversation: openConversation,
    refreshConversations: refreshConversations,
    openLatestOrNew: openLatestOrNew,
    relTime: relTime,
    renewSession: renewSession,
    openSettings: openSettings,
    startCall: startCall,
    endCall: endCall,
    startRecording: startRecording,
    stopRecording: stopRecording
  };

  /* ١١٠: التسليم لازم يتقرا قبل الإقلاع — الجلسة الجاية من التطبيق
     لازم تكون موجودة قبل ما boot يقرر إن مفيش حساب */
  try { captureAppHandoff(); } catch (e) {}

  /* للعبة: تقرا الاسم والصورة من هنا (نفس المصدر) */
  try {
    window.WaneesPeople = {
      get: function () { try { return loadPeople(); } catch (e) { return { me: {}, bot: {} }; } },
      key: PEOPLE_KEY
    };
  } catch (e) {}

  /* ===== ٢٣٥: زرار الرجوع — يقفل الشاشة المفتوحة، أو يسأل قبل الخروج ===== */
  var exitAllowed = false;
  var backGuardArmed = false;
  function armBackGuard() {
    if (backGuardArmed) return;
    backGuardArmed = true;
    try { history.pushState({ waneesGuard: 1 }, "", location.href); } catch (e) {}
  }
  function topScreenToClose() {
    var ids = ["settingsScreen", "profScreen", "subjectsScreen", "voiceScreen", "funScreen", "aboutScreen", "vipScreen", "liveScreen"];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && el.classList.contains("open")) return ids[i];
    }
    var d = document.getElementById("drawer");
    if (d && d.classList.contains("open")) return "drawer";
    var ban = document.getElementById("banScreen");
    if (ban && ban.classList.contains("open")) return "banScreen";
    return "";
  }
  function closeTopScreen(id) {
    if (id === "voiceScreen") {
      try { if (window.WaneesVoice && window.WaneesVoice.close) { window.WaneesVoice.close(); return true; } } catch (e0) {}
    }
    var el = document.getElementById(id);
    if (!el) return false;
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
    if (id === "drawer") {
      try { var sc = document.getElementById("drawerScrim"); if (sc) sc.classList.remove("open"); } catch (e1) {}
    }
    if (id === "funScreen") {
      try { var h = document.getElementById("homeScreen"); if (h) { h.classList.add("open"); h.setAttribute("aria-hidden", "false"); } } catch (e2) {}
    }
    return true;
  }
  function showExitDialog() {
    var d = document.getElementById("exitDlg");
    if (!d) return;
    d.classList.add("open");
    setTimeout(function () { var b = document.getElementById("exitNo"); if (b) { try { b.focus(); } catch (e) {} } }, 60);
  }
  function hideExitDialog() {
    var d = document.getElementById("exitDlg");
    if (d) d.classList.remove("open");
  }
  window.addEventListener("popstate", function () {
    if (exitAllowed) return;
    backGuardArmed = false;
    var open = topScreenToClose();
    if (open) { closeTopScreen(open); armBackGuard(); return; }
    var d = document.getElementById("exitDlg");
    if (d && d.classList.contains("open")) { hideExitDialog(); armBackGuard(); return; }
    showExitDialog();
    armBackGuard();
  });
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest("#exitNo")) { hideExitDialog(); }
    if (t.closest("#exitYes")) {
      hideExitDialog();
      exitAllowed = true;
      try { history.back(); } catch (e) {}
    }
  }, true);
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var d = document.getElementById("exitDlg");
    if (d && d.classList.contains("open")) hideExitDialog();
  });
  armBackGuard();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
