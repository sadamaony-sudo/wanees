/* ============================================================
   Wanees · غرفة التحكم
   ------------------------------------------------------------
   صفحة لوحدها (admin.html) لصاحب التطبيق:
     تاب «الحسابات»: أرقام + بحث + فلاتر + كروت فيها تفعيل وإيقاف
     تاب «البلاغات»: البلاغات اللي جاية من «غريب» مع حل/حظر

   الدخول: مفيش OAuth هنا. بناخد جلسة التطبيق من الـlocalStorage
   (نفس الـorigin). الحماية الحقيقية على السيرفر.
   ============================================================ */
(function () {
  "use strict";

  /* ==========================================================
     كل مسارات السيرفر في المكان الواحد ده.
     (اللي عليه * ما زال مستني تأكيد الاسم النهائي من السيرفر)
     ========================================================== */
  var CFG = {
    api: {
      stats: "/api/admin/stats",                 /* GET → {users_total, users_active_7d, vip_count, banned_now, users_new_7d, ...} */
      users: "/api/admin/users",                 /* GET ?q=&filter= → {ok, users:[...]} */
      vip: "/api/admin/users/:id/vip",           /* POST {days} → 30 / 90 / 0 إلغاء / -1 بلا نهاية */
      ban: "/api/admin/users/:id/ban",           /* POST من غير body */
      unban: "/api/admin/users/:id/unban",       /* POST من غير body */
      ageUnlock: "/api/admin/stranger/unlock",   /* POST {user_id, clear_birth_date} — يفتح «غريب» لحساب واحد */
      setBirth: "/api/admin/users/:id/birthdate", /* ٢١٨: POST {birth_date:"2000-08-07"} — تعديل تاريخ الميلاد */
      reports: "/api/admin/reports",             /* GET ?status= → {ok, reports:[...]} */
      resolve: "/api/admin/reports/:id/resolve",  /* POST → {ok} */
      appeals: "/api/admin/appeals",              /* GET ?status=open → {ok, appeals:[...]} */
      appealResolve: "/api/admin/appeals/:id/resolve", /* POST {action:"unban"|"reject"} */
      /* ١٨٦: الاشتراكات والدفعات */
      vipStats: "/api/admin/vip",                /* GET → عدادات active / expiring7 / expired */
      giftSummary: "/api/admin/gifts/summary",
      giftReceived: "/api/admin/gifts/received?limit=50",
      giftLog: "/api/admin/gifts/log?limit=50",
      giftSplit: "/api/admin/gifts/split",
      payments: "/api/admin/payments",           /* GET ?status=&q=&limit=&offset= · POST {user_id|phone|email, amount, method, note, plan_days} */
      paymentsCount: "/api/admin/payments/count",/* GET → {total, pending, confirmed_sum} */
      payment: "/api/admin/payments/:id",        /* POST {status, note} */
      /* ١٤٣: صندوق الاقتراحات */
      suggestions: "/api/admin/suggestions",              /* GET ?status=&q=&limit=&offset= → {ok,count,total,counts,suggestions} */
      suggestionsCount: "/api/admin/suggestions/count",  /* GET → {ok,new,total} */
      suggestionStatus: "/api/admin/suggestions/status", /* POST {id,status,note?} */
      /* ١٢٦: الدخول بالبصمة */
      passkeyLoginStart: "/api/auth/passkey/login/start",   /* POST {} → challenge/rpId/allowCredentials */
      passkeyLoginFinish: "/api/auth/passkey/login/finish", /* POST {id, clientDataJSON, authenticatorData, signature} */
      passkeyRegStart: "/api/auth/passkey/register/start",  /* POST {} + Bearer → challenge/rp/user/pubKeyCredParams */
      passkeyRegFinish: "/api/auth/passkey/register/finish", /* POST {id, clientDataJSON, attestationObject} */
      /* ١٢٧: كلمة سر المشرف */
      pwStatus: "/api/auth/admin/pw/status",   /* GET → {ok, has_password} */
      pwLogin: "/api/auth/admin/pw/login",     /* POST {password} → {token, expires_at, user} */
      pwSetup: "/api/auth/admin/pw/setup",     /* POST {password, code?} + Bearer (أول مرة) */
      pwChange: "/api/auth/admin/pw/change"    /* POST {current, password} + Bearer */
    },
    plans: { m: 30, q: 90, forever: -1, cancel: 0 },
    /* ١٨٦: قيم الدفعات. لو السيرفر بيستنى أسماء تانية، التعديل هنا وبس. */
    payMethods: [
      { v: "cash", t: "كاش" },
      { v: "vodafone_cash", t: "فودافون كاش" },
      { v: "instapay", t: "إنستاباي" },
      { v: "bank_transfer", t: "تحويل بنكي" },
      { v: "card", t: "بطاقة" }
    ],
    payStatus: { pending: "pending", confirmed: "confirmed", rejected: "rejected" },
    sessionKey: "wanees_session",
    appPath: "./"
  };

  var BUILD = "245";
  var users = [];            /* آخر قايمة اتجابت */
  var filter = "all";
  var query = "";
  var reportsN = 0;
  var appealsN = 0;
  var banTarget = null;      /* الحساب اللي بنحظره الآن */
  var banDays = 3;
  /* ١١٢: أسباب الحظر — نص كامل يُكتب في ban_reason ويظهر للمستخدم */
  var BAN_REASONS = {
    abuse:         { label: "إساءة أو تحرش",              text: "إساءة أو تحرش." },
    sexual:        { label: "محتوى جنسي",                 text: "نشر محتوى جنسي." },
    insult:        { label: "سب وقذف",                    text: "سب وقذف." },
    impersonation: { label: "انتحال شخصية",               text: "انتحال شخصية." },
    spam:          { label: "سبام أو إعلانات",            text: "إرسال رسائل مزعجة أو إعلانات." },
    hack:          { label: "محاولة اختراق أو استغلال",   text: "محاولة اختراق أو استغلال." },
    minor:         { label: "استخدام من هم دون السن",     text: "استخدام من هم دون السن المسموح." },
    other:         { label: "سبب آخر",                    text: "" }
  };
  var banReasonKey = "";
  var vipTarget = null;
  var vipDays = 30;
  var vipMode = "vip";       /* vip | cancel */

  function $(id) { return document.getElementById(id); }
  function backend() {
    return (window.WANEES_CONFIG && window.WANEES_CONFIG.backend) || "";
  }

  /* ---------- جلسة التطبيق ---------- */
  function appSession() {
    try {
      var s = JSON.parse(localStorage.getItem(CFG.sessionKey) || "null");
      if (!s || !s.token) return null;
      if (s.expires_at && Number(s.expires_at) < Date.now()) return null;
      return s;
    } catch (e) { return null; }
  }

  /* ---------- نداءات ---------- */
  function api(path, body, method) {
    var base = backend();
    if (!base) return Promise.reject({ status: 0, code: "no-backend" });
    var s = appSession();
    if (!s) return Promise.reject({ status: 401, code: "no-session" });
    var opts = { method: method || (body ? "POST" : "GET"), headers: {} };
    opts.headers.Authorization = "Bearer " + s.token;
    if (body) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    return fetch(base + path, opts).then(function (res) {
      return res.text().then(function (t) {
        var j = {};
        try { j = JSON.parse(t) || {}; } catch (e) { j = {}; }
        if (!res.ok) throw { status: res.status, code: j.error || ("HTTP" + res.status), message: j.message || j.msg || j.detail || j.reason || "" };
        return j;
      });
    });
  }

  /* رسالة الخطأ بقت بتقول السبب الحقيقي: رمز الخادم + الحالة،
     وبيفرّق بين «المسار مش موجود» و«الخادم رفض الطلب». */
  var ERR_CODES = {
    missing_list: "لازم تحدد القائمة.",
    missing_id: "لازم تحدد القائمة أو الرقم.",
    missing_phone: "لازم تحدد الرقم.",
    missing_category: "لازم تحدد التصنيف: موظف أو عميل أو خدمة.",
    bad_category: "التصنيف غير معروف.",
    bad_phone: "الرقم غير صالح.",
    invalid_phone: "الرقم غير صالح.",
    not_found: "العنصر غير موجود.",
    no_session: "الجلسة انتهت. سجّل الدخول من جديد.",
    forbidden: "غير مسموح بهذا الإجراء."
  };
  function errText(err) {
    var st = err && err.status;
    var code = String((err && err.code) || "");
    var srv = String((err && err.message) || "").trim();
    if (st === 0) return "تعذّر الوصول إلى الخادم. تحقق من الاتصال ثم حاول مرة أخرى.";
    if (st === 0) return "تعذّر الاتصال بالخادم. حاول مرة أخرى.";
    if (code === "no-backend") return "لا يوجد خادم مضبوط.";
    if (st === 401 || code === "no_session") return "يجب تسجيل الدخول في التطبيق أولًا.";
    if (st === 403) return "غير مسموح. هذه الصفحة لحساب صاحب التطبيق فقط.";
    if (st === 404 || st === 501) {
      return "المسار غير موجود على الخادم (HTTP " + st + ")" + (code && code.indexOf("HTTP") !== 0 ? " · " + code : "") + ". المشكلة في الخادم مش في البيانات.";
    }
    if (st === 429) return "تم تنفيذ عمليات كثيرة متتابعة. انتظر قليلًا ثم حاول.";
    if (st >= 500) return "خطأ في الخادم (HTTP " + st + ")" + (code && code.indexOf("HTTP") !== 0 ? " · " + code : "") + ". حاول مرة أخرى بعد قليل.";
    if (st >= 400) {
      var base = ERR_CODES[code] || "الخادم رفض الطلب";
      return base + " · الرمز: " + (code || "—") + " (HTTP " + st + ")" + (srv ? " · " + srv : "");
    }
    return "حدثت مشكلة" + (code ? " (" + code + ")" : "") + ". حاول مرة أخرى.";
  }

  /* ==========================================================
     ١٢٧: كلمة سر المشرف
     ========================================================== */
  function httpJson(method, url, body, auth) {
    var base = backend();
    if (!base) return Promise.reject({ status: 0, code: "no-backend", message: "لا يوجد خادم مضبوط." });
    var headers = {};
    if (body) headers["Content-Type"] = "application/json";
    if (auth) {
      var s = appSession();
      if (!s) return Promise.reject({ status: 401, code: "no-session", message: "يجب أن تكون داخلًا الأول." });
      headers.Authorization = "Bearer " + s.token;
    }
    var opts = { method: method, headers: headers };
    if (body) opts.body = JSON.stringify(body);
    return fetch(base + url, opts).then(function (res) {
      return res.text().then(function (t) {
        var j = {};
        try { j = JSON.parse(t) || {}; } catch (e) { j = {}; }
        if (!res.ok) throw { status: res.status, code: j.error || ("HTTP" + res.status), message: j.message || "" };
        return j;
      });
    });
  }

  /* رسالة الخطأ: اللي جاي من السيرفر زي ما هو، وإلا حاجة بسيطة بالعربي */
  function pwErr(err) {
    var st = err && err.status;
    var m = String((err && err.message) || "");
    /* ٢٠١: ممنوع أي نص إنجليزي خام (زي Failed to fetch) يوصل للشاشة */
    if (/[\u0600-\u06FF]/.test(m) && !/failed to fetch|network|load failed/i.test(m)) return m;
    if (st === 0) return "تعذّر الوصول إلى الخادم. تحقق من الاتصال ثم حاول مرة أخرى.";
    if (st === 401) return "كلمة المرور غير صحيحة.";
    if (st === 403) return "غير مسموح. يجب أن تكون داخلًا بحساب المالك.";
    if (st === 429) return "تمت محاولات كثيرة متتابعة. انتظر قليلًا ثم حاول مرة أخرى.";
    if (st === 404) return "ميزة كلمة المرور غير مفعّلة على الخادم بعد.";
    return "تعذّر إتمام الطلب الآن، حاول مرة أخرى بعد قليل.";
  }

  function pwSay(id, text) {
    var el = $(id);
    if (el) el.textContent = text || "";
  }

  /* GET /api/auth/admin/pw/status → نعرض دخول أو تحديد أول مرة */
  function pwInit() {
    var box = $("adPwBox"), link = $("adPwLink");
    if (!box) return Promise.resolve();
    return httpJson("GET", CFG.api.pwStatus, null, false).then(function (j) {
      var has = !!(j && j.has_password);
      box.classList.remove("hidden");
      if (has) {
        $("adPwLogin").classList.remove("hidden");
        $("adPwSetup").classList.add("hidden");
        if (link) { link.textContent = "الدخول بكلمة المرور"; link.classList.remove("hidden"); }
        /* إعادة التحديد بتنفع بس لو فيه جلسة مالك */
        if ($("adPwResetWrap")) $("adPwResetWrap").classList.toggle("hidden", !appSession());
      } else {
        $("adPwLogin").classList.add("hidden");
        $("adPwSetup").classList.remove("hidden");
        /* الكود اختياري: بنعرضه بس لو مفيش جلسة */
        var codeEl = $("adPwCode");
        if (codeEl) codeEl.classList.toggle("hidden", !!appSession());
        /* مفيش كلمة سر ما زال: خانة التحديد ظاهرة، فاللينك مالوش لزمة */
        if (link) { link.textContent = "الدخول بكلمة المرور"; link.classList.add("hidden"); }
      }
    }).catch(function (err) {
      box.classList.add("hidden");
      if (link) link.classList.add("hidden");
      /* ٢٠٥: فحص الخلفية مش خطأ يخصّ الزائر — البوابة تفضل ساكنة */
      pwSay("adGateMsg", "");
    });
  }

  function pwLogin() {
    var btn = $("adPwGo");
    var val = ($("adPwInput") && $("adPwInput").value) || "";
    pwSay("adPwMsg", "");
    if (!val) { pwSay("adPwMsg", "اكتب كلمة المرور الأول."); return; }
    if (btn) btn.disabled = true;
    pwSay("adPwMsg", "بنتأكد…");
    httpJson("POST", CFG.api.pwLogin, { password: val }, false)
      .then(function (j) {
        var sess = passkeySession(j, "password");
        if (!sess) throw { code: "no-token", message: "الخادم رد بشكل غير متوقع. حاول مرة أخرى." };
        try { localStorage.setItem(CFG.sessionKey, JSON.stringify(sess)); } catch (e) {}
        pwSay("adPwMsg", "تمام، بنفتح اللوحة…");
        location.reload();
      })
      .catch(function (err) { pwSay("adPwMsg", pwErr(err)); })
      .then(function () { if (btn) btn.disabled = false; });
  }

  function pwSetup() {
    var btn = $("adPwSet");
    var p1 = ($("adPwNew") && $("adPwNew").value) || "";
    var p2 = ($("adPwNew2") && $("adPwNew2").value) || "";
    var code = ($("adPwCode") && $("adPwCode").value) || "";
    pwSay("adPwMsg", "");
    if (p1.length < 6) { pwSay("adPwMsg", "كلمة المرور لازم ٦ حروف أو أرقام على الأقل."); return; }
    if (p1 !== p2) { pwSay("adPwMsg", "التأكيد غير مطابق."); return; }
    if (btn) btn.disabled = true;
    pwSay("adPwMsg", "بنحفظ…");
    var body = { password: p1 };
    if (code) body.code = code;
    httpJson("POST", CFG.api.pwSetup, body, !!appSession())
      .then(function (j) {
        var sess = passkeySession(j, "password");
        if (sess) {
          try { localStorage.setItem(CFG.sessionKey, JSON.stringify(sess)); } catch (e) {}
          location.reload();
          return;
        }
        if (appSession()) { location.reload(); return; }
        /* اتحفظت بكود التهيئة: بنحوّله لشاشة الدخول */
        pwSay("adPwMsg", "اتحددت. ادخل بكلمة المرور الآن.");
        $("adPwSetup").classList.add("hidden");
        $("adPwLogin").classList.remove("hidden");
        var link = $("adPwLink");
        if (link) { link.textContent = "الدخول بكلمة المرور"; link.classList.remove("hidden"); }
      })
      .catch(function (err) { pwSay("adPwMsg", pwErr(err)); })
      .then(function () { if (btn) btn.disabled = false; });
  }

  /* ١٣١: نسيت كلمة المرور — إعادة تحديد بالجلسة الحالية (setup) */
  function pwReset() {
    var btn = $("adPwReset");
    var p1 = ($("adPwReset1") && $("adPwReset1").value) || "";
    var p2 = ($("adPwReset2") && $("adPwReset2").value) || "";
    pwSay("adPwForgotMsg", "");
    if (p1.length < 6) { pwSay("adPwForgotMsg", "كلمة المرور لازم ٦ حروف أو أرقام على الأقل."); return; }
    if (p1 !== p2) { pwSay("adPwForgotMsg", "التأكيد غير مطابق."); return; }
    if (btn) btn.disabled = true;
    pwSay("adPwForgotMsg", "بنحدد…");
    httpJson("POST", CFG.api.pwSetup, { password: p1 }, true)
      .then(function (j) {
        var sess = passkeySession(j, "password");
        if (sess) {
          try { localStorage.setItem(CFG.sessionKey, JSON.stringify(sess)); } catch (e) {}
          location.reload();
          return;
        }
        pwSay("adPwForgotMsg", "اتحددت. ادخل بكلمة المرور الآن.");
        if ($("adPwForgotBox")) $("adPwForgotBox").classList.add("hidden");
        if ($("adPwLogin")) $("adPwLogin").classList.remove("hidden");
      })
      .catch(function (err) { pwSay("adPwForgotMsg", pwErr(err)); })
      .then(function () { if (btn) btn.disabled = false; });
  }

  function pwChange() {
    var btn = $("adPwChange");
    var cur = ($("adPwCur") && $("adPwCur").value) || "";
    var p1 = ($("adPwChg1") && $("adPwChg1").value) || "";
    var p2 = ($("adPwChg2") && $("adPwChg2").value) || "";
    pwSay("adPwChgMsg", "");
    if (!cur) { pwSay("adPwChgMsg", "اكتب كلمة المرور الحالية."); return; }
    if (p1.length < 6) { pwSay("adPwChgMsg", "كلمة المرور الجديدة لازم ٦ حروف أو أرقام على الأقل."); return; }
    if (p1 !== p2) { pwSay("adPwChgMsg", "التأكيد غير مطابق."); return; }
    if (btn) btn.disabled = true;
    pwSay("adPwChgMsg", "بنغيّر…");
    httpJson("POST", CFG.api.pwChange, { current_password: cur, new_password: p1 }, true)
      .then(function (j) {
        var sess = passkeySession(j, "password");
        if (sess) { try { localStorage.setItem(CFG.sessionKey, JSON.stringify(sess)); } catch (e) {} }
        pwSay("adPwChgMsg", "اتغيّرت");
        if ($("adPwCur")) $("adPwCur").value = "";
        if ($("adPwChg1")) $("adPwChg1").value = "";
        if ($("adPwChg2")) $("adPwChg2").value = "";
        toast("كلمة المرور اتغيّرت");
      })
      .catch(function (err) { pwSay("adPwChgMsg", pwErr(err)); })
      .then(function () { if (btn) btn.disabled = false; });
  }

  /* ==========================================================
     ١٢٦: الدخول بالبصمة (WebAuthn / passkey)
     ========================================================== */
  function passkeyOk() {
    return !!(window.PublicKeyCredential && navigator.credentials &&
      typeof navigator.credentials.get === "function");
  }

  function b64uToBuf(v) {
    if (v == null) return null;
    if (v instanceof ArrayBuffer) return v;
    if (ArrayBuffer.isView(v)) return v.buffer;
    var str = String(v).replace(/-/g, "+").replace(/_/g, "/");
    while (str.length % 4) str += "=";
    var bin = atob(str);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }

  function bufToB64u(buf) {
    var bytes = new Uint8Array(buf || new ArrayBuffer(0));
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function passkeyGetOptions(j) {
    var o = (j && (j.publicKey || j.options)) || j || {};
    var pk = {
      challenge: b64uToBuf(o.challenge),
      rpId: o.rpId || o.rp_id || undefined,
      timeout: Number(o.timeout) || 60000
    };
    if (o.userVerification) pk.userVerification = o.userVerification;
    var list = o.allowCredentials || o.allow_credentials;
    if (list && list.length) {
      pk.allowCredentials = list.map(function (c) {
        return { type: c.type || "public-key", id: b64uToBuf(c.id), transports: c.transports || undefined };
      });
    }
    return pk;
  }

  function passkeyCreateOptions(j) {
    var o = (j && (j.publicKey || j.options)) || j || {};
    var u = o.user || {};
    var params = o.pubKeyCredParams || o.pub_key_cred_params;
    if (!params || !params.length) {
      params = [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }];
    }
    var pk = {
      challenge: b64uToBuf(o.challenge),
      rp: { id: o.rpId || o.rp_id || undefined, name: (o.rp && o.rp.name) || "ونيس" },
      user: {
        id: b64uToBuf(u.id),
        name: u.name || "wanees",
        displayName: u.displayName || u.display_name || u.name || "صدام"
      },
      pubKeyCredParams: params,
      timeout: Number(o.timeout) || 60000,
      authenticatorSelection: o.authenticatorSelection || { userVerification: "preferred", residentKey: "preferred" },
      attestation: o.attestation || "none"
    };
    var ex = o.excludeCredentials || o.exclude_credentials;
    if (ex && ex.length) {
      pk.excludeCredentials = ex.map(function (c) { return { type: c.type || "public-key", id: b64uToBuf(c.id) }; });
    }
    return pk;
  }

  function passkeySession(j, via) {
    var s = (j && (j.session || j.data)) || j || {};
    var tok = s.token || s.access_token || (j && j.token) || "";
    if (!tok) return null;
    var out = { token: tok, expires_at: Number(s.expires_at || s.expires || (j && j.expires_at) || 0) || 0, via: via || "passkey" };
    var u = s.user || (j && j.user);
    if (u) out.user = u;
    if (s.caps) out.caps = s.caps;
    if (s.usage) out.usage = s.usage;
    return out;
  }

  function passkeyError(err) {
    var name = String((err && err.name) || "");
    var code = String((err && err.code) || "");
    var st = err && err.status;
    if (name === "NotAllowedError") return "لا توجد بصمة مسجّلة على هذا الجهاز، أو أُغلقت النافذة. حاول مرة أخرى، وإن كانت المرة الأولى فسجّل البصمة من داخل اللوحة.";
    if (name === "InvalidStateError") return "هذه البصمة مسجّلة على الجهاز من قبل.";
    if (name === "NotSupportedError") return "هذا الجهاز أو المتصفح لا يدعم البصمة.";
    if (name === "SecurityError") return "المتصفح لا يسمح بالبصمة على هذا العنوان.";
    if (st === 401) return "هذه البصمة غير معروفة للخادم. افتح التطبيق مرة واحدة وسجّل البصمة من اللوحة.";
    if (st === 404) return "الدخول بالبصمة ما زال غير مفعّل على الخادم.";
    if (st === 429) return "حاولت كتير ورا بعض. انتظر قليلًا وحاول مرة أخرى.";
    if (code === "no-challenge" || code === "no-token") return "ردّ الخادم بشكل غير متوقع. حاول مرة أخرى بعد قليل.";
    return "غير قادر أدخل بالبصمة الآن. حاول مرة أخرى، أو افتح التطبيق وسجّل الدخول عادي.";
  }

  function pkPost(url, body, auth) {
    var base = backend();
    if (!base) return Promise.reject({ status: 0, code: "no-backend" });
    var headers = { "Content-Type": "application/json" };
    if (auth) {
      var s = appSession();
      if (!s) return Promise.reject({ status: 401, code: "no-session" });
      headers.Authorization = "Bearer " + s.token;
    }
    return fetch(base + url, { method: "POST", headers: headers, body: JSON.stringify(body || {}) })
      .then(function (res) {
        return res.text().then(function (t) {
          var j = {};
          try { j = JSON.parse(t) || {}; } catch (e) { j = {}; }
          if (!res.ok) throw { status: res.status, code: j.error || ("HTTP" + res.status), message: j.message || j.msg || j.detail || j.reason || "" };
          return j;
        });
      });
  }

  /* دخول بالبصمة من شاشة البوابة */
  function passkeyLogin() {
    var msg = $("adPasskeyMsg");
    function say(t) { if (msg) msg.textContent = t || ""; }
    var btn = $("adPasskey");
    say("");
    if (!passkeyOk()) { say("هذا الجهاز أو المتصفح لا يدعم البصمة."); return; }
    if (btn) btn.disabled = true;
    say("بنجهّز البصمة…");
    pkPost(CFG.api.passkeyLoginStart, {}, false)
      .then(function (j) {
        var pk = passkeyGetOptions(j);
        if (!pk.challenge) throw { code: "no-challenge" };
        return navigator.credentials.get({ publicKey: pk });
      })
      .then(function (cred) {
        if (!cred) throw { name: "NotAllowedError" };
        var r = cred.response || {};
        say("بنتأكد من البصمة…");
        return pkPost(CFG.api.passkeyLoginFinish, {
          id: cred.id,
          rawId: bufToB64u(cred.rawId),
          type: cred.type || "public-key",
          clientDataJSON: bufToB64u(r.clientDataJSON),
          authenticatorData: bufToB64u(r.authenticatorData),
          signature: bufToB64u(r.signature),
          userHandle: r.userHandle ? bufToB64u(r.userHandle) : ""
        }, false);
      })
      .then(function (j) {
        var sess = passkeySession(j);
        if (!sess) throw { code: "no-token" };
        try { localStorage.setItem(CFG.sessionKey, JSON.stringify(sess)); } catch (e) {}
        say("");
        openPanel();
        toast("أهلًا بيك");
      })
      .catch(function (err) { say(passkeyError(err)); })
      .then(function () { if (btn) btn.disabled = false; });
  }

  /* تسجيل بصمة جديدة — يجب أن تكون داخلًا اللوحة بجلسة */
  function passkeyRegister() {
    var msg = $("adPasskeyRegMsg");
    function say(t) { if (msg) msg.textContent = t || ""; }
    var btn = $("adPasskeyReg");
    say("");
    if (!passkeyOk()) { say("هذا الجهاز أو المتصفح لا يدعم البصمة."); return; }
    if (btn) btn.disabled = true;
    say("بنجهّز التسجيل…");
    pkPost(CFG.api.passkeyRegStart, {}, true)
      .then(function (j) {
        var pk = passkeyCreateOptions(j);
        if (!pk.challenge || !pk.user.id) throw { code: "no-challenge" };
        return navigator.credentials.create({ publicKey: pk });
      })
      .then(function (cred) {
        if (!cred) throw { name: "NotAllowedError" };
        var r = cred.response || {};
        say("بنحفظ البصمة…");
        return pkPost(CFG.api.passkeyRegFinish, {
          id: cred.id,
          rawId: bufToB64u(cred.rawId),
          type: cred.type || "public-key",
          clientDataJSON: bufToB64u(r.clientDataJSON),
          attestationObject: bufToB64u(r.attestationObject),
          transports: (cred.response && cred.response.getTransports) ? cred.response.getTransports() : []
        }, true);
      })
      .then(function () {
        say("");
        toast("البصمة اتسجلت. هتقدر تدخل بيها من غير التطبيق");
      })
      .catch(function (err) { say(passkeyError(err)); })
      .then(function () { if (btn) btn.disabled = false; });
  }

  /* ---------- أدوات ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"':"&quot;","'":"&#39;" })[c];
    });
  }

  function statNum(v) {
    if (v == null || v === "") return "لا توجد بيانات";
    return num(v);
  }
  function num(v) {
    if (v == null || v === "") return "—";
    try { return new Intl.NumberFormat("ar-EG").format(Number(v)); } catch (e) { return String(v); }
  }

  function ts(v) {
    if (v == null || v === "") return 0;
    if (typeof v === "number") return v > 1e12 ? v : v * 1000;
    var t = Date.parse(String(v));
    return isFinite(t) ? t : 0;
  }

  function dateText(v) {
    var n = ts(v);
    if (!n) return "—";
    try {
      return new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "short", year: "numeric" }).format(new Date(n));
    } catch (e) { return new Date(n).toLocaleDateString(); }
  }

  function timeText(v) {
    var n = ts(v);
    if (!n) return "—";
    var d = new Date(n);
    var now = new Date();
    var sameDay = d.toDateString() === now.toDateString();
    try {
      if (sameDay) return new Intl.DateTimeFormat("ar-EG", { hour: "numeric", minute: "2-digit" }).format(d);
      return new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(d);
    } catch (e) { return d.toLocaleString(); }
  }

  /* vip_until اللي عدّى = غير مشترك */
  function vipLive(flag, until) {
    if (!flag) return false;
    var t = ts(until);
    if (!t) return true;              /* بلا نهاية */
    return t > Date.now();
  }

  function pickUser(u) {
    if (!u) return null;
    /* ١٤٥: السيرفر بيرجّع link_provider — نستخدمه الأول، والاستنتاج من الإيميل للنسخ القديمة بس */
    var lp = String(u.link_provider || "").toLowerCase();
    if (lp === "mobile" || lp === "whatsapp" || lp === "sms") lp = "phone";
    var provider = lp || String(u.provider || "");
    if (!lp) {
      var em = String(u.email || "").toLowerCase();
      if (/@(guest|bench)\.local$/.test(em)) provider = "guest";
      else if (/@wa\.local$/.test(em) || String(u.phone || "")) provider = "phone";
      if (!provider) provider = u.guest ? "guest" : (u.email ? "email" : "");
    }
    return {
      id: String(u.id || u.user_id || u.uid || ""),
      name: String(u.name || u.app_name || u.username || ""),
      email: String(u.email || ""),
      phone: String(u.phone || ""),
      linked: ts(u.linked_at != null ? u.linked_at : u.created_at),
      code: String(u.code || u.invite_code || ""),
      provider: provider,
      created: ts(u.created_at != null ? u.created_at : u.created),
      lastSeen: ts(u.last_seen != null ? u.last_seen : u.lastSeen),
      active: u.active === undefined ? true : !!u.active,
      vip: vipLive(u.vip, u.vip_until),
      until: ts(u.vip_until),
      banned: !!u.banned,
      banReason: String(u.ban_reason || ""),
      bannedUntil: ts(u.banned_until),
      bannedAt: ts(u.banned_at),
      appealPending: !!u.appeal_pending,
      ageBlocked: !!(u.age_blocked === true || u.ageBlocked === true || u.stranger_blocked === true || u.strangerBlocked === true),
      chatUsed: (u.chat_used == null ? null : Number(u.chat_used)),
      /* ٢١٨: تاريخ الميلاد والمعرّف القصير — بيوصلوا من السيرفر */
      birth: String(u.birth_date || u.birthDate || u.birth || "").slice(0, 10),
      publicId: String(u.public_id || u.publicId || u.short_id || u.user_code || "")
    };
  }

  /* ---------- البوابة ---------- */
  var pwReady = false;
  function showGate(msg) {
    $("adMain").classList.add("hidden");
    if ($("adRefresh")) $("adRefresh").classList.add("hidden");
    $("adGate").classList.remove("hidden");
    var el = $("adGateMsg");
    if (el) el.textContent = msg || "";
    /* ١٢٨: أي مرة البوابة تظهر، لازم خانة كلمة المرور تكون موجودة */
    if (!pwReady) { pwReady = true; pwInit(); }
  }

  function openPanel() {
    if ($("adPasskeyCard")) $("adPasskeyCard").classList.toggle("hidden", !passkeyOk());
    $("adGate").classList.add("hidden");
    $("adMain").classList.remove("hidden");
    if ($("adRefresh")) $("adRefresh").classList.remove("hidden");
    loadStats();
    loadUsers();
    loadReports();
    loadSuggestCount();
    showTab("wa");
    loadWaList();
  }

  /* ---------- التابات ----------
     ١٨٦: خمسة أقسام: واتساب · الاقتراحات · المستخدمون · الاشتراكات · الإعدادات.
     البلاغات والطعون بقوا جزء من «المستخدمون» (سيجمنت جوه التاب). */
  var userSub = "accounts";

  function setUserSub(sub) {
    userSub = sub === "reports" || sub === "appeals" ? sub : "accounts";
    var map = { accounts: "usubAccounts", reports: "usubReports", appeals: "usubAppeals" };
    Object.keys(map).forEach(function (k) {
      var el = $(map[k]);
      if (el) el.classList.toggle("hidden", k !== userSub);
    });
    Array.prototype.forEach.call(document.querySelectorAll("#usersSeg .ad-seg-btn"), function (b) {
      b.classList.toggle("on", (b.getAttribute("data-usub") || "accounts") === userSub);
    });
    if (userSub === "reports") loadReports();
    if (userSub === "appeals") loadAppeals();
  }

  function showTab(which) {
    /* توافق: أي نداء قديم بـaccounts/reports/appeals يروح للمستخدمون */
    if (which === "accounts" || which === "reports" || which === "appeals") {
      setUserSub(which);
      which = "users";
    }
    var tabs = { tabWa: "wa", tabSuggest: "suggest", tabUsers: "users", tabVip: "vip", tabGifts: "gifts", tabSettings: "settings" };
    Object.keys(tabs).forEach(function (id) {
      if ($(id)) $(id).classList.toggle("on", tabs[id] === which);
    });
    var panes = { paneWa: "wa", paneSuggest: "suggest", paneUsers: "users", paneVip: "vip", paneGifts: "gifts", paneSettings: "settings" };
    Object.keys(panes).forEach(function (id) {
      if ($(id)) $(id).classList.toggle("hidden", panes[id] !== which);
    });
    if (which === "users") setUserSub(userSub);
    if (which === "vip") { loadVip(); loadPayments(true); }
    if (which === "gifts") loadGifts();
  }

  /* ---------- الهدايا ---------- */
  function loadGifts() {
    api(CFG.api.giftSummary).then(function (j) {
      var g = (j && (j.summary || j)) || {};
      var set = function (id, v) { var e = $(id); if (e) e.textContent = (v == null ? "—" : statNum(v)); };
      set("giftTotal", g.total_coins != null ? g.total_coins : g.total);
      set("giftCount", g.gifts_count != null ? g.gifts_count : g.count);
      set("giftToRecipients", g.recipient_total != null ? g.recipient_total : g.to_recipients);
      set("giftToPlatform", g.platform_total != null ? g.platform_total : g.to_platform);
    }).catch(function () {});
    api("/api/admin/gifts/split").then(function (j) {
      var i = $("giftPct");
      if (i && j && j.pct != null) i.value = j.pct;
    }).catch(function () {});
    api(CFG.api.giftReceived).then(function (j) {
      var box = $("giftList");
      if (!box) return;
      var rows = (j && (j.received || j.rows || j.gifts)) || [];
      box.innerHTML = "";
      if (!rows.length) { box.innerHTML = '<p class="ad-note">لا توجد هدايا بعد.</p>'; return; }
      rows.forEach(function (r) {
        var d = document.createElement("div");
        d.className = "ad-row";
        var when = r.ts ? new Date(Number(r.ts)).toLocaleString("ar-EG") : "";
        d.innerHTML = '<b>' + (r.from_name || r.sender || "—") + ' → ' + (r.to_name || r.recipient || "—") + '</b>' +
                      '<span>' + (r.gift || r.gift_id || "") + ' · ' + (r.total != null ? r.total : "") + ' مسة</span>' +
                      '<i>' + when + '</i>';
        box.appendChild(d);
      });
    }).catch(function () {});
  }
  function bindGifts() {
    var b = $("giftPctSave");
    if (!b || b.getAttribute("data-bound") === "1") return;
    b.setAttribute("data-bound", "1");
    b.addEventListener("click", function () {
      var i = $("giftPct"), m = $("giftPctMsg");
      var pct = i ? Number(i.value) : NaN;
      if (!isFinite(pct) || pct < 0 || pct > 100) { if (m) m.textContent = "أدخل نسبة بين ٠ و١٠٠."; return; }
      api(CFG.api.giftSplit, { pct: pct }).then(function () {
        if (m) m.textContent = "تم حفظ النسبة.";
        loadGifts();
      }).catch(function () { if (m) m.textContent = "تعذّر الحفظ."; });
    });
  }

  /* ---------- الأرقام ---------- */
  function loadStats() {
    var STAT_IDS = ["stTotal", "stActive", "stInactive", "stVip", "stBanned", "stBannedNow", "stAppeals", "stNew", "stOpened", "stTried", "stDl"];
    STAT_IDS.forEach(function (id) {
      var el = $(id);
      if (el) { el.textContent = "…"; el.classList.add("ad-loading"); }
    });
    api(CFG.api.stats).then(function (j) {
      /* ١١٤: السيرفر بيرجّع users_total / users_active_7d / vip_count / banned_now / users_new_7d
         (مش total/active/inactive/banned/new_7d) — الكروت كانت بتقرا أسماء مش موجودة وبتطلع «—». */
      var totN = (j.users_total != null ? j.users_total : (j.total != null ? j.total : j.users));
      var actN = (j.users_active_7d != null ? j.users_active_7d : j.active);
      var banN = (j.banned_now != null ? j.banned_now : j.banned);
      STAT_IDS.forEach(function (id) { var el = $(id); if (el) el.classList.remove("ad-loading"); });
      $("stTotal").textContent = statNum(totN);
      $("stActive").textContent = statNum(actN);
      $("stInactive").textContent = (totN != null && actN != null && isFinite(Number(totN)) && isFinite(Number(actN)))
        ? num(Number(totN) - Number(actN))
        : num(j.inactive);
      $("stVip").textContent = statNum(j.vip_count != null ? j.vip_count : j.vip);
      $("stBanned").textContent = statNum(banN);
      $("stBannedNow").textContent = statNum(j.banned_now != null ? j.banned_now : j.banned);
      /* فلتر «محظور» بيوريك العدد على طول */
      try {
        var chip = document.querySelector('#adFilters .ad-filter[data-filter="banned"]');
        var bn = j.banned_now != null ? j.banned_now : j.banned;
        if (chip) chip.textContent = (bn ? ("محظور ·" + num(bn)) : "محظور");
      } catch (e) {}
      $("stAppeals").textContent = statNum(j.appeals_open != null ? j.appeals_open : j.appeals);
      $("stNew").textContent = statNum(j.users_new_7d != null ? j.users_new_7d : (j.new_7d != null ? j.new_7d : j.new7));
      if (j.appeals_open != null) setAppealsN(Number(j.appeals_open) || 0);
      /* ١٤٨: لو /api/admin/stats بيرجّع عدادات الربط، نستخدمها فورًا */
      try { if (j && j.counts) paintLinkCounts(j.counts); } catch (e1) {}
      /* ١١٣: فتحوا / جرّبوا / حمّلوا */
      try {
        $("stOpened").textContent = statNum(j.opened_today);
        $("stOpenedSub").textContent = "اليوم" + num(j.opened_today) + " · آخر ٧ أيام" + num(j.opened_7d) + " · الإجمالي" + num(j.opened_all);
        $("stTried").textContent = statNum(j.tried_users);
        var signups = (j.signups_total != null ? j.signups_total : (j.users_total != null ? j.users_total : j.total));
        $("stTriedSub").textContent = "بعتوا رسالة واحدة على الأقل · من إجمالي" + num(signups) + " حساب";
        if (j.downloads_total == null) {
          $("stDl").textContent = "لا توجد بيانات";
          $("stDlSub").textContent = "تعذّر جلب التحميلات من GitHub";
        } else {
          $("stDl").textContent = statNum(j.downloads_total);
          $("stDlSub").textContent = "تحميلات الـAPK · آخر إصدار" + (j.downloads_latest_tag ? ("(" + j.downloads_latest_tag + ")") : "") + num(j.downloads_latest);
        }
      } catch (e0) {}
    }).catch(function (err) {
      STAT_IDS.forEach(function (id) {
        var el = $(id);
        if (el) { el.textContent = "لا توجد بيانات"; el.classList.remove("ad-loading"); }
      });
      if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
    });
  }

  /* ---------- الحسابات ---------- */
  /* بنجيب كل الحسابات (كل الصفحات) والفلترة والبحث بيتعملوا هنا في اللوحة.
     السبب: فلتر السيرفر كان بيرجّع نص اللي مطلوب (مثلًا محظور واحد بس)،
     والقايمة كانت بتظهر ناقصة من غير ما حد ياخد باله. */
  function loadUsers() {
    var box = $("adUsers");
    if (!box) return;
    var all = [], offset = 0, PAGE = 200, guard = 0, lastCounts = null;
    function page() {
      var url = CFG.api.users + "?q=&filter=all&limit=" + PAGE + "&offset=" + offset;
      return api(url).then(function (j) {
        var list = (j && j.users) || (Array.isArray(j) ? j : []);
        for (var i = 0; i < list.length; i++) {
          var u = pickUser(list[i]);
          if (u) all.push(u);
        }
        lastCounts = (j && j.counts) || lastCounts;
        var total = Number(j && (j.total != null ? j.total : j.count));
        offset += list.length;
        guard++;
        if (list.length && isFinite(total) && all.length < total && guard < 12) return page();
        return null;
      });
    }
    return page().then(function () {
      /* مفيش تكرار: آخر نسخة من نفس الحساب هي اللي تعد */
      var seen = {}, uniq = [];
      for (var i = 0; i < all.length; i++) {
        if (seen[all[i].id]) continue;
        seen[all[i].id] = 1;
        uniq.push(all[i]);
      }
      users = uniq;
      paintUsers();
      paintLinkCounts(lastCounts);
      try { loadVip(); } catch (e3) {}
      var msg = $("adListMsg");
      if (msg) { msg.textContent = ""; msg.classList.add("hidden"); }
    }).catch(function (err) {
      box.innerHTML = '<p class="ad-note">' + esc(errText(err)) + "</p>";
      if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
      try { loadVip(); } catch (e4) {}
      /* ١٤٨: الكروت ما تفضلش «—» لو القايمة نفسها فشلت — بتتحسب من اللي اتحمّل */
      try { paintLinkCounts(null); } catch (e2) {}
    });
  }

  function matchFilter(u) {
    var q = String(query || "").trim().toLowerCase();
    if (q) {
      /* ٢١٨: البحث بالمعرّف القصير كمان */
      var hay = (u.name + "" + u.email + "" + u.code + "" + u.id + "" + (u.phone || "") + "" + (u.publicId || "")).toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    if (filter === "active") return u.active && !u.banned;
    if (filter === "inactive") return !u.active;
    if (filter === "vip") return u.vip;
    if (filter === "banned") return u.banned;
    if (filter === "new") return !!u.created && (Date.now() - u.created) < 7 * 86400000;
    if (filter === "phone" || filter === "google" || filter === "email" || filter === "guest") return u.provider === filter;
    return true;
  }

  var LINK_LABEL = { phone: "رقم موبايل", google: "جوجل", email: "إيميل", guest: "زائر" };

  function paintLinkCounts(c) {
    var counts = c || {};
    var has = (counts.by_phone != null || counts.by_google != null || counts.by_email != null || counts.by_guest != null);
    var sum = Number(counts.by_phone || 0) + Number(counts.by_google || 0) + Number(counts.by_email || 0) + Number(counts.by_guest || 0);
    /* ١٤٨: بنحسب من القايمة نفسها لو السيرفر مش بيرجّع عدادات، أو رجّع أصفار
       وفيه مستخدمين محمّلين بالفعل — عشان الكروت ما تفضلش «—» */
    if (!has || (sum === 0 && users.length)) {
      counts = { by_phone: 0, by_google: 0, by_email: 0, by_guest: 0 };
      for (var i = 0; i < users.length; i++) {
        var k = "by_" + String(users[i].provider || "email");
        if (counts[k] != null) counts[k]++;
      }
    }
    if ($("stPhone")) $("stPhone").textContent = num(counts.by_phone);
    if ($("stGoogle")) $("stGoogle").textContent = num(counts.by_google);
    if ($("stEmail")) $("stEmail").textContent = num(counts.by_email);
    if ($("stGuest")) $("stGuest").textContent = num(counts.by_guest);
  }

  function paintUsers() {
    var box = $("adUsers");
    if (!box) return;
    var list = users.filter(matchFilter);
    if (!list.length) {
      box.innerHTML = '<p class="ad-note">لا توجد حسابات بهذا الفلتر.</p>';
      return;
    }
    var count = $("adListCount");
    if (count) {
      count.textContent = (list.length === users.length)
        ? (num(users.length) + " حساب")
        : (num(list.length) + " من" + num(users.length) + " حساب");
    }
    box.innerHTML = list.map(function (u) {
      var badges = "";
      if (u.banned) badges += '<span class="ad-badge bad">محظور</span>';
      if (u.ageBlocked || u.strangerBlocked) badges += '<span class="ad-badge warn">موقوف من «غريب»</span>';
      if (u.appealPending) badges += '<span class="ad-badge warn">لديه طعن</span>';
      if (u.provider === "phone") badges += '<span class="ad-badge on">رقم</span>';
      else if (u.provider === "google") badges += '<span class="ad-badge">جوجل</span>';
      else if (u.provider === "guest") badges += '<span class="ad-badge">زائر</span>';
      if (u.vip) badges += '<span class="ad-badge on">' + (u.until ? "VIP" : "VIP بلا نهاية") + "</span>";
      if (!u.active && !u.banned) badges += '<span class="ad-badge">غير نشط</span>';
      var prov = LINK_LABEL[u.provider] || "—";
      var vipLine = u.vip ? (u.until ? ("VIP لحد" + timeText(u.until)) : "VIP بلا نهاية") : "غير مشترك";
      /* الاسم والحالة سطر واحد، وبعده الأزرار على طول — وبعدين التفاصيل.
         اللي بيحظر حد مش محتاج يقرا بياناته كلها. */
      return '<div class="ad-user" data-id="' + esc(u.id) + '" data-banned="' + (u.banned ?"1" :"0") + '">' +
        '<div class="ad-user-top"><b>' + esc(u.name || "بدون اسم") + "</b>" +
          '<span class="ad-badges">' + badges + "</span></div>" +
        '<div class="ad-acts">' +
          '<button class="ad-btn gold small" data-act="vip" type="button">اشترك VIP</button>' +
          (u.vip ? '<button class="ad-btn small" data-act="vipcancel" type="button">إلغاء VIP</button>' : "") +
          '<button class="ad-btn small ' + (u.banned ?"" :"danger") + '" data-act="ban" type="button">' +
            (u.banned ? "فك الحظر" : "حظر") + "</button>" +
          '<button class="ad-btn small" data-act="ageunlock" type="button">فتح «غريب»</button>' +
        "</div>" +
        (u.publicId
          ? '<div class="ad-user-id"><span dir="ltr">' + esc(u.publicId) + '</span>' +
            '<button class="ad-btn small" data-act="copyid" type="button">نسخ</button></div>'
          : "") +
        '<div class="ad-birth">' +
          '<label>تاريخ الميلاد</label>' +
          '<input class="ad-input ad-birth-in" type="date" dir="ltr" data-uid="' + esc(u.id) + '" value="' + esc(u.birth || "") + '">' +
          '<button class="ad-btn small" data-act="setbirth" type="button">حفظ</button>' +
        "</div>" +
        '<div class="ad-user-mail">' + esc(u.email || u.code || u.id || "—") + "</div>" +
        '<div class="ad-meta">' +
          "<span>الربط: <i>" + esc(prov) + (u.phone ? (" ·" + esc(u.phone)) : "") + "</i></span>" +
          "<span>تاريخ الربط: <i>" + esc(dateText(u.linked || u.created)) + "</i></span>" +
          "<span>آخر دخول: <i>" + esc(timeText(u.lastSeen)) + "</i></span>" +
          "<span>رسائل اليوم: <i>" + (u.chatUsed == null ? "—" : num(u.chatUsed)) + "</i></span>" +
          "<span>VIP: <i>" + esc(vipLine) + "</i></span>" +
          (u.banned ? "<span>الحظر: <i>" + esc(banLine(u)) + "</i></span>" : "") +
        "</div>" +
        "</div>";
    }).join("");
  }

  /* ---------- الاشتراكات ----------
     ١٨٦: قسم مستقل. المصدر GET /api/admin/vip (counts + vip[]) من السيرفر،
     ولو مش متاح بنحسب من قايمة المستخدمين. التفعيل والتمديد والإلغاء من ورقة الـVIP. */
  var vipFilter = "active";
  var vipQuery = "";
  var vipRows = [];
  var vipCounts = null;

  function bucketOf(v) {
    var b = String((v && v.bucket) || "");
    if (b === "active" || b === "expiring7" || b === "expired") return b;
    var d = v ? v.days_left : null;
    if (d == null) return (v && v.vip) ? "active" : "expired";
    if (Number(d) < 0) return "expired";
    return Number(d) <= 7 ? "expiring7" : "active";
  }

  function vipRowFromUser(u) {
    if (!u.vip && !u.until) return null;
    var now = Date.now();
    var bucket = u.until ? (u.until <= now ? "expired" : ((u.until - now <= 7 * 86400000) ? "expiring7" : "active")) : "active";
    return {
      id: u.id, name: u.name, email: u.email, phone: u.phone,
      expires_at: u.until || 0,
      bucket: bucket,
      days_left: u.until ? Math.ceil((u.until - now) / 86400000) : null,
      plan: u.plan || ""
    };
  }

  function paintVipCounts() {
    var c = vipCounts;
    if (!c) {
      c = { active: 0, expiring7: 0, expired: 0 };
      for (var i = 0; i < vipRows.length; i++) {
        var b = bucketOf(vipRows[i]);
        if (c[b] != null) c[b]++;
      }
    }
    if ($("stVipActive")) $("stVipActive").textContent = num(c.active);
    if ($("stVipSoon")) $("stVipSoon").textContent = num(c.expiring7);
    if ($("stVipExpired")) $("stVipExpired").textContent = num(c.expired);
    if ($("stVipAll")) {
      $("stVipAll").textContent = num(Number(c.active || 0) + Number(c.expiring7 || 0) + Number(c.expired || 0));
    }
  }

  function vipWhen(v) {
    var b = bucketOf(v);
    var d = v.days_left;
    if (v.expires_at) {
      if (b === "expired") return "انتهى" + timeText(v.expires_at);
      if (d != null) return "باقي" + num(d) + " يوم · لحد" + timeText(v.expires_at);
      return "لحد" + timeText(v.expires_at);
    }
    return b === "expired" ? "منتهي" : "بلا نهاية";
  }

  function paintVip() {
    var box = $("vipList");
    if (!box) return;
    paintVipCounts();

    var q = String(vipQuery || "").trim().toLowerCase();
    var list = vipRows.filter(function (v) {
      if (vipFilter !== "all" && bucketOf(v) !== vipFilter) return false;
      if (!q) return true;
      var hay = ((v.name || "") + "" + (v.email || "") + "" + (v.phone || "") + "" + (v.id || "")).toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    list.sort(function (a, b) { return (a.expires_at || 9e15) - (b.expires_at || 9e15); });

    var c = $("vipCount");
    if (c) {
      c.textContent = (list.length === vipRows.length)
        ? (num(vipRows.length) + " اشتراك")
        : (num(list.length) + " من" + num(vipRows.length));
    }
    if (!list.length) {
      box.innerHTML = '<p class="ad-note">لا توجد اشتراكات في هذا القسم.</p>';
      return;
    }
    box.innerHTML = list.map(function (v) {
      var b = bucketOf(v);
      var badge = b === "expired" ? '<span class="ad-badge bad">منتهي</span>'
        : (b === "expiring7" ? '<span class="ad-badge warn">قرب يخلص</span>' : '<span class="ad-badge on">نشط</span>');
      return '<div class="ad-user" data-id="' + esc(v.id) + '">' +
        '<div class="ad-user-top"><b>' + esc(v.name || "بدون اسم") + '</b><span class="ad-badges">' + badge + "</span></div>" +
        '<div class="ad-acts">' +
          '<button class="ad-btn gold small" data-vipact="vip" data-id="' + esc(v.id) + '" type="button">' +
            (b === "expired" ? "جدّد" : "مدّد") + "</button>" +
          (b === "expired" ? "" :
            '<button class="ad-btn small" data-vipact="cancel" data-id="' + esc(v.id) + '" type="button">إلغاء</button>') +
        "</div>" +
        '<div class="ad-user-mail">' + esc(v.email || v.phone || v.id) + "</div>" +
        '<div class="ad-meta">' +
          "<span>الاشتراك: <i>" + esc(vipWhen(v)) + "</i></span>" +
          "<span>آخر دخول: <i>" + esc(timeText((users.filter(function (x) { return x.id === v.id; })[0] || {}).lastSeen)) + "</i></span>" +
        "</div>" +
        "</div>";
    }).join("");
  }

  function loadVip() {
    return api(CFG.api.vipStats).then(function (j) {
      var arr = (j && j.vip) || [];
      vipRows = Array.isArray(arr) ? arr : [];
      var c = (j && j.counts) || null;
      vipCounts = c ? {
        active: Number(c.active) || 0,
        expiring7: Number(c.expiring7) || 0,
        expired: Number(c.expired) || 0
      } : null;
      paintVip();
    }).catch(function () {
      vipRows = [];
      for (var i = 0; i < users.length; i++) {
        var row = vipRowFromUser(users[i]);
        if (row) vipRows.push(row);
      }
      vipCounts = null;
      paintVip();
    });
  }

  function vipManualOpen() {
    var box = $("vipManualQ");
    var msg = $("vipManualMsg");
    function say(t) {
      if (!msg) return;
      msg.textContent = t || "";
      msg.classList.toggle("hidden", !t);
    }
    var q = box ? String(box.value || "").trim().toLowerCase() : "";
    if (q.length < 3) { say("اكتب ٣ حروف على الأقل."); return; }
    if (!users.length) { say("الحسابات قيد التحميل، حاول بعد لحظة."); return; }
    var hits = users.filter(function (u) {
      return String(u.email || "").toLowerCase() === q ||
        String(u.phone || "") === q ||
        String(u.code || "").toLowerCase() === q ||
        String(u.id).toLowerCase() === q;
    });
    if (!hits.length) {
      hits = users.filter(function (u) {
        var hay = (u.name + "" + u.email + "" + (u.phone || "") + "" + (u.code || "") + "" + u.id).toLowerCase();
        return hay.indexOf(q) >= 0;
      });
    }
    if (!hits.length) { say("لا يوجد حساب بهذه البيانات."); return; }
    say("");
    if (box) box.value = "";
    openVipSheet(hits[0], "vip");
  }

  function setVipFilter(f) {
    vipFilter = f || "active";
    Array.prototype.forEach.call(document.querySelectorAll("#vipFilters .ad-filter"), function (x) {
      x.classList.toggle("on", (x.getAttribute("data-vipf") || "") === vipFilter);
    });
    paintVip();
  }

  function wireVip() {
    if ($("vipFilters")) $("vipFilters").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".ad-filter") : null;
      if (b) setVipFilter(b.getAttribute("data-vipf"));
    });
    if ($("vipStats")) $("vipStats").addEventListener("click", function (e) {
      var c = e.target.closest ? e.target.closest(".ad-stat[data-vipf]") : null;
      if (c) setVipFilter(c.getAttribute("data-vipf"));
    });
    if ($("vipStats")) $("vipStats").addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== "") return;
      var c = e.target.closest ? e.target.closest(".ad-stat[data-vipf]") : null;
      if (!c) return;
      e.preventDefault();
      setVipFilter(c.getAttribute("data-vipf"));
    });
    if ($("vipFind")) $("vipFind").addEventListener("click", function () {
      var b = $("vipQ");
      vipQuery = b ? String(b.value || "") : "";
      paintVip();
    });
    if ($("vipQ")) $("vipQ").addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      vipQuery = String(this.value || "");
      paintVip();
    });
    if ($("vipManualGo")) $("vipManualGo").addEventListener("click", vipManualOpen);
    if ($("vipManualQ")) $("vipManualQ").addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      vipManualOpen();
    });
    if ($("vipList")) $("vipList").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-vipact]") : null;
      if (!b) return;
      var id = b.getAttribute("data-id");
      var u = users.filter(function (x) { return x.id === id; })[0];
      if (!u) return;
      openVipSheet(u, b.getAttribute("data-vipact") === "cancel" ? "cancel" : "vip");
    });
  }

  /* ---------- الدفعات ----------
     ١٨٦: سجل الدفعات + تسجيل دفعة + تأكيد/رفض، بعقد السيرفر الحقيقي:
     ts (مش created_at) · name · amount · currency · method · plan_days · status. */
  var payStatus = "";
  var payQuery = "";
  var payOffset = 0;
  var PAY_PAGE = 100;
  var payRows = [];
  var payTotal = 0;
  var payPlanDays = 30;

  function moneyText(v, cur) {
    var n = Number(v);
    if (!isFinite(n)) return "—";
    var c = String(cur || "EGP").toUpperCase();
    if (c === "EGP") return num(Math.round(n)) + " جنيه";
    return num(Math.round(n)) + "" + c;
  }

  function paySay(elId, t) {
    var el = $(elId);
    if (!el) return;
    el.textContent = t || "";
    el.classList.toggle("hidden", !t);
  }

  function methodText(v) {
    var k = String(v || "");
    for (var i = 0; i < CFG.payMethods.length; i++) {
      if (CFG.payMethods[i].v === k) return CFG.payMethods[i].t;
    }
    return k || "—";
  }

  function payStatusInfo(v) {
    var k = String(v || "").toLowerCase();
    if (k === "confirmed") return { t: "مؤكد", c: "on", raw: "confirmed" };
    if (k === "rejected") return { t: "مرفوض", c: "bad", raw: "rejected" };
    return { t: "معلّق", c: "warn", raw: "pending" };
  }

  function payName(p) {
    return p.name || p.email || p.phone || p.user_id || "—";
  }

  function payErrText(err, fallback) {
    var st = err && err.status;
    var code = String((err && err.code) || "");
    if (st === 404 || code === "user_not_found") return "لا يوجد حساب بهذه البيانات.";
    if (code === "bad_amount") return "المبلغ غير صحيح.";
    if (code === "bad_status") return "الحالة غير مقبولة. حاول مرة أخرى.";
    if (st === 403) return "غير مسموح.";
    if (st === 401) return "الجلسة انتهت. سجّل الدخول من جديد.";
    return fallback;
  }

  function paintPayments() {
    var box = $("payList");
    if (!box) return;
    if (!payRows.length) {
      box.innerHTML = '<p class="ad-note">لا توجد دفعات في هذا القسم.</p>';
    } else {
      box.innerHTML = payRows.map(function (p) {
        var st = payStatusInfo(p.status);
        var days = (p.plan_days != null ? Number(p.plan_days) : null);
        var daysTxt = days ? (days >= 3650 ? "بلا نهاية" : (num(days) + " يوم")) : "—";
        var acts = st.raw === "pending"
          ? '<div class="ad-acts">' +
              '<button class="ad-btn gold small" data-payact="confirm" data-id="' + esc(p.id) + '" type="button">تأكيد</button>' +
              '<button class="ad-btn danger small" data-payact="reject" data-id="' + esc(p.id) + '" type="button">رفض</button>' +
            "</div>"
          : "";
        return '<div class="ad-user" data-payid="' + esc(p.id) + '">' +
          '<div class="ad-user-top"><b>' + esc(payName(p)) + "</b>" +
            '<span class="ad-badges"><span class="ad-badge ' + st.c + '">' + st.t + "</span></span></div>" +
          '<div class="ad-user-mail">' + esc(moneyText(p.amount, p.currency)) + " ·" + esc(methodText(p.method)) +
            " ·" + esc(daysTxt) + " ·" + esc(timeText(p.ts)) + "</div>" +
          (p.note ? '<div class="ad-meta"><span>ملاحظة: <i>' + esc(p.note) + "</i></span></div>" : "") +
          acts +
          "</div>";
      }).join("");
    }
    var c = $("payCount");
    if (c) c.textContent = num(payRows.length) + (payTotal > payRows.length ? (" من" + num(payTotal)) : "") + " دفعة";
    var more = $("payMore");
    if (more) more.classList.toggle("hidden", !(payTotal > payRows.length));
  }

  function loadPayCount() {
    api(CFG.api.paymentsCount).then(function (j) {
      var el = $("paySum");
      if (!el) return;
      el.textContent = "الإجمالي" + num(j.total) + " · معلّق" + num(j.pending) +
        " · محصّل" + moneyText(j.confirmed_sum);
    }).catch(function () {});
  }

  function loadPayments(reset) {
    if (reset) { payOffset = 0; payRows = []; }
    var qs = ["limit=" + PAY_PAGE, "offset=" + payOffset];
    if (payStatus) qs.push("status=" + encodeURIComponent(payStatus));
    if (payQuery) qs.push("q=" + encodeURIComponent(payQuery));
    paySay("payMsg", "");
    return api(CFG.api.payments + "?" + qs.join("&")).then(function (j) {
      var list = (j && (j.payments || j.items || j.rows || j.list)) || (Array.isArray(j) ? j : []);
      payTotal = Number(j && (j.total != null ? j.total : j.count));
      if (!isFinite(payTotal)) payTotal = list.length;
      payRows = payRows.concat(list);
      payOffset = payRows.length;
      paintPayments();
      loadPayCount();
    }).catch(function (err) {
      paySay("payMsg", payErrText(err, "تعذّر جلب الدفعات."));
      if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
      paintPayments();
    });
  }

  function setPayFilter(f) {
    payStatus = f || "";
    Array.prototype.forEach.call(document.querySelectorAll("#payFilters .ad-filter"), function (x) {
      x.classList.toggle("on", (x.getAttribute("data-payf") || "") === payStatus);
    });
    loadPayments(true);
  }

  function setPayStatus(id, status) {
    api(CFG.api.payment.replace(":id", encodeURIComponent(id)), { status: status }).then(function () {
      toast(status === CFG.payStatus.confirmed ? "تم تأكيد الدفعة وتفعيل الاشتراك." : "تم رفض الدفعة.");
      loadPayments(true);
      loadVip();
      loadUsers();
      loadStats();
    }).catch(function (err) {
      toast(payErrText(err, "لم يتم تحديث الدفعة."));
    });
  }

  function paySave() {
    var who = $("payWho") ? String($("payWho").value || "").trim() : "";
    var amount = $("payAmount") ? String($("payAmount").value || "").trim() : "";
    var method = $("payMethod") ? $("payMethod").value : "";
    var note = $("payNote") ? String($("payNote").value || "").trim() : "";
    var btn = $("paySave");
    if (who.length < 3) { paySay("paySaveMsg", "اكتب حساب المستخدم أولًا."); return; }
    var amt = Number(amount);
    if (!isFinite(amt) || amt <= 0) { paySay("paySaveMsg", "اكتب مبلغًا صحيحًا."); return; }
    var body = {
      amount: amt,
      method: method,
      plan_days: payPlanDays,
      days: payPlanDays,
      plan: payPlanDays + "d",
      currency: "EGP"
    };
    if (note) body.note = note;
    if (who.indexOf("@") >= 0) body.email = who;
    else if (/^[+0-9]+$/.test(who)) body.phone = who;
    else body.user_id = who;
    paySay("paySaveMsg", "");
    if (btn) { btn.disabled = true; btn.textContent = "بنسجّل..."; }
    api(CFG.api.payments, body).then(function () {
      paySay("paySaveMsg", "تم تسجيل الدفعة وتفعيل الاشتراك.");
      if ($("payWho")) $("payWho").value = "";
      if ($("payAmount")) $("payAmount").value = "";
      if ($("payNote")) $("payNote").value = "";
      loadPayments(true);
      loadVip();
      loadUsers();
      loadStats();
    }).catch(function (err) {
      paySay("paySaveMsg", payErrText(err, "لم يتم تسجيل الدفعة. حاول مرة أخرى."));
    }).then(function () {
      if (btn) { btn.disabled = false; btn.textContent = "سجّل الدفعة"; }
    });
  }

  function fillPayMethods() {
    var sel = $("payMethod");
    if (!sel || sel.options.length) return;
    sel.innerHTML = CFG.payMethods.map(function (m) {
      return '<option value="' + esc(m.v) + '">' + esc(m.t) + "</option>";
    }).join("");
  }

  function wirePayments() {
    fillPayMethods();
    if ($("payFilters")) $("payFilters").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".ad-filter") : null;
      if (b) setPayFilter(b.getAttribute("data-payf"));
    });
    if ($("payFind")) $("payFind").addEventListener("click", function () {
      var b = $("payQ");
      payQuery = b ? String(b.value || "") : "";
      loadPayments(true);
    });
    if ($("payQ")) $("payQ").addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      payQuery = String(this.value || "");
      loadPayments(true);
    });
    if ($("payMore")) $("payMore").addEventListener("click", function () { loadPayments(false); });
    if ($("payList")) $("payList").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-payact]") : null;
      if (!b) return;
      var id = b.getAttribute("data-id");
      setPayStatus(id, b.getAttribute("data-payact") === "reject" ? CFG.payStatus.rejected : CFG.payStatus.confirmed);
    });
    if ($("payPlan")) $("payPlan").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".ad-dur") : null;
      if (!b) return;
      payPlanDays = Number(b.getAttribute("data-days")) || 30;
      Array.prototype.forEach.call(document.querySelectorAll("#payPlan .ad-dur"), function (x) {
        x.classList.toggle("on", x === b);
      });
    });
    if ($("paySave")) $("paySave").addEventListener("click", paySave);
  }

  /* ---------- ورقة الاشتراك ---------- */
  function openVipSheet(u, mode) {
    vipTarget = u;
    vipMode = mode === "cancel" ? "cancel" : "vip";
    vipDays = 30;
    $("vipSheetWho").textContent = (u.name || "بدون اسم") + (u.email ? " ·" + u.email : "");
    var cancel = vipMode === "cancel";
    $("vipSheetTitle").textContent = cancel ? "إلغاء الاشتراك" : "اشتراك VIP";
    $("vipDurs").classList.toggle("hidden", cancel);
    $("vipCancelNote").classList.toggle("hidden", !cancel);
    var ok = $("vipConfirm");
    ok.textContent = cancel ? "الغِ الاشتراك" : "اشترك";
    ok.classList.toggle("danger", cancel);
    ok.classList.toggle("gold", !cancel);
    Array.prototype.forEach.call(document.querySelectorAll("#vipDurs .ad-dur"), function (b) {
      b.classList.toggle("on", Number(b.getAttribute("data-days")) === 30);
    });
    $("vipSheet").classList.remove("hidden");
  }

  function closeVipSheet() {
    $("vipSheet").classList.add("hidden");
    vipTarget = null;
  }

  function doVip() {
    if (!vipTarget) return;
    var id = vipTarget.id;
    var days = vipMode === "cancel" ? 0 : vipDays;
    $("vipConfirm").disabled = true;
    api(CFG.api.vip.replace(":id", encodeURIComponent(id)), { days: days }).then(function () {
      closeVipSheet();
      var label = days === 0 ? "تم إلغاء الاشتراك."
        : (days === 30 ? "تم التفعيل شهرًا." : (days === 90 ? "تم التفعيل ٣ شهور." : (days === 365 ? "تم التفعيل سنة." : "تم التفعيل بلا نهاية.")));
      toast(label);
      loadUsers();
      loadStats();
      try { loadVip(); } catch (e5) {}
    }).catch(function (err) {
      toast(errText(err));
    }).then(function () { $("vipConfirm").disabled = false; });
  }

  /* «هيفك إمتى» بنفس منطق التطبيق */
  function banLine(u) {
    var why = u.banReason || "دون سبب مكتوب";
    if (!u.bannedUntil) return why + " ·" + timeText((u.bannedAt || u.banned_at || Date.now()) + 7 * 365 * 86400000);
    return why + " · يُفكّ" + timeText(u.bannedUntil);
  }

  function openBanSheet(u) {
    banTarget = u;
    banDays = 3;
    $("banSheetWho").textContent = (u.name || "بدون اسم") + (u.email ? " ·" + u.email : "");
    Array.prototype.forEach.call(document.querySelectorAll("#banDurs .ad-dur"), function (b) {
      b.classList.toggle("on", Number(b.getAttribute("data-days")) === banDays);
    });
    banReasonKey = "";
    var note = $("banNoteInput");
    if (note) { note.value = ""; note.placeholder = "ملاحظة إضافية (اختياري)"; note.classList.remove("req"); }
    paintBanReasons();
    $("banSheet").classList.remove("hidden");
  }

  function closeBanSheet() {
    $("banSheet").classList.add("hidden");
    banTarget = null;
  }

  /* حالة أزرار الأسباب + اشتراط الملاحظة لما يختار «سبب آخر» */
  function paintBanReasons() {
    Array.prototype.forEach.call(document.querySelectorAll("#banReasons .ad-reason"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-reason") === banReasonKey);
    });
    var note = $("banNoteInput");
    if (note) {
      var isOther = banReasonKey === "other";
      note.placeholder = isOther ? "اكتب سبب الحظر (مطلوب)" : "ملاحظة إضافية (اختياري)";
      note.classList.toggle("req", isOther && !String(note.value || "").trim());
    }
    var ok = !!banReasonKey && (banReasonKey !== "other" || !!String(($("banNoteInput") || {}).value || "").trim());
    var btn = $("banConfirm");
    if (btn) btn.disabled = !ok;
  }

  /* النص اللي بيتكتب في ban_reason: جملة كاملة، والملاحظة تتضاف لو موجودة */
  function banReasonText() {
    var r = BAN_REASONS[banReasonKey] || null;
    var note = String((($("banNoteInput") || {}).value) || "").trim().slice(0, 200);
    if (!r) return "";
    if (banReasonKey === "other") return note;
    return note ? (r.text + "" + note) : r.text;
  }

  function doBan() {
    if (!banTarget) return;
    var id = banTarget.id;
    var reason = banReasonText();
    if (!banReasonKey) { toast("اختر سبب الحظر."); paintBanReasons(); return; }
    if (!reason) { toast("اكتب سبب الحظر."); paintBanReasons(); return; }
    /* مفيش «دائم»: أطول مدة = ٧ سنين */
    var body = { days: (banDays === -1 ? 2555 : banDays), reason: reason };
    $("banConfirm").disabled = true;
    api(CFG.api.ban.replace(":id", encodeURIComponent(id)), body).then(function () {
      closeBanSheet();
      var label = (banDays === 2555 || banDays === -1) ? "٧ سنين"
        : (banDays === 1 ? "يوم"
        : (banDays === 7 ? "أسبوع"
        : (banDays === 30 ? "٣٠ يوم"
        : (banDays === 90 ? "٣ شهور"
        : (banDays === 365 ? "سنة" : num(banDays) + " يوم")))));
      toast("تم الحظر:" + label + ".");
      loadUsers();
      loadStats();
    }).catch(function (err) {
      toast(errText(err));
    }).then(function () { $("banConfirm").disabled = false; });
  }

  /* ---------- الطعون ---------- */
  function setAppealsN(n) {
    appealsN = Math.max(0, Number(n) || 0);
    var pill = $("tabAppealsN");
    if (pill) { pill.textContent = num(appealsN); pill.classList.toggle("hidden", !appealsN); }
  }

  function loadAppeals() {
    var box = $("adAppeals");
    if (!box) return;
    api(CFG.api.appeals + "?status=open&limit=200").then(function (j) {
      var list = (j && (j.appeals || j.rows)) || (Array.isArray(j) ? j : []);
      setAppealsN(list.length);
      if (!list.length) {
        box.innerHTML = '<p class="ad-note">لا توجد طعون.</p>';
        return;
      }
      box.innerHTML = list.map(function (a) {
        var who = a.name || a.app_name || "بدون اسم";
        var mail = a.email || "";
        var when = a.created_at != null ? a.created_at : a.created;
        var until = a.banned_until != null ? ts(a.banned_until) : 0;
        return '<div class="ad-rep ad-appeal" data-id="' + esc(a.id ||"") + '" data-uid="' + esc(a.user_id || a.uid ||"") + '">' +
          '<div class="ad-rep-top"><span class="ad-rep-reason">طعن</span>' +
            '<span class="ad-rep-time">' + esc(timeText(when)) + "</span></div>" +
          '<div class="ad-appeal-who"><b>' + esc(who) + "</b>" + (mail ? " ·" + esc(mail) : "") + "</div>" +
          '<div class="ad-appeal-txt">' + esc(String(a.message || a.text || "—")) + "</div>" +
          '<div class="ad-meta">' +
            "<span>سبب الحظر: <i>" + esc(a.ban_reason || "—") + "</i></span>" +
            "<span>يُفكّ: <i>" + esc(timeText(until || ((ts(a.banned_at != null ? a.banned_at : a.bannedAt) || Date.now()) + 7 * 365 * 86400000))) + "</i></span>" +
            "<span>محظور من: <i>" + esc(a.banned_at != null ? dateText(a.banned_at) : "—") + "</i></span>" +
          "</div>" +
          '<div class="ad-acts">' +
            '<button class="ad-btn gold small" data-act="unban" type="button">افك الحظر</button>' +
            '<button class="ad-btn danger small" data-act="reject" type="button">ارفض</button>' +
          "</div>" +
          "</div>";
      }).join("");
    }).catch(function (err) {
      box.innerHTML = '<p class="ad-note">' + esc(errText(err)) + "</p>";
      if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
    });
  }

  function actOn(id, act, bannedNow, extra) {
    if (!id) return;
    var path, body, done;
    if (act === "ban") {
      /* الحظر وفك الحظر مسارين منفصلين، من غير body */
      path = (bannedNow ? CFG.api.unban : CFG.api.ban).replace(":id", encodeURIComponent(id));
      return api(path, null, "POST").then(function () {
        /* بنحدّث الصف في الشاشة فورًا عشان الحالة تبان صح حتى لو التحديث اتأخر */
        try {
          for (var i = 0; i < users.length; i++) {
            if (users[i] && users[i].id === id) {
              users[i].banned = !bannedNow;
              users[i].banReason = bannedNow ? "" : users[i].banReason;
              users[i].bannedUntil = bannedNow ? null : users[i].bannedUntil;
              users[i].bannedAt = bannedNow ? null : users[i].bannedAt;
            }
          }
          paintUsers();
        } catch (e) { /* ignore */ }
        try { var p1 = loadUsers(); if (p1 && p1.catch) p1.catch(function () {}); } catch (e) { /* ignore */ }
        try { var p2 = loadStats(); if (p2 && p2.catch) p2.catch(function () {}); } catch (e) { /* ignore */ }
        return bannedNow ? "تم فك الحظر." : "تم الحظر.";
      });
    } else if (act === "setbirth") {
      /* ٢١٨: تعديل تاريخ الميلاد من اللوحة — بيأثر على بوابة السن على طول */
      var val = String(extra || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return Promise.reject({ status: 0, code: "bad_birth", message: "اختار تاريخ الميلاد الأول." });
      path = CFG.api.setBirth.replace(":id", encodeURIComponent(id));
      return api(path, { birth_date: val }, "POST").then(function () {
        try {
          for (var k = 0; k < users.length; k++) {
            if (users[k] && users[k].id === id) { users[k].birth = val; }
          }
          paintUsers();
        } catch (e) { /* ignore */ }
        try { var p6 = loadUsers(); if (p6 && p6.catch) p6.catch(function () {}); } catch (e) { /* ignore */ }
        return "اتحفظ تاريخ الميلاد: " + val;
      });
    } else if (act === "ageunlock") {
      path = CFG.api.ageUnlock;
      body = { user_id: id, clear_birth_date: true };
      return api(path, body, "POST").then(function () {
        try {
          for (var j = 0; j < users.length; j++) {
            if (users[j] && users[j].id === id) { users[j].ageBlocked = false; users[j].strangerBlocked = false; }
          }
          paintUsers();
        } catch (e) { /* ignore */ }
        try { var p5 = loadUsers(); if (p5 && p5.catch) p5.catch(function () {}); } catch (e) { /* ignore */ }
        return "تم فتح «غريب» لهذا الحساب.";
      });
    } else {
      var days = act === "forever" ? CFG.plans.forever : CFG.plans.m;
      path = CFG.api.vip.replace(":id", encodeURIComponent(id));
      body = { days: days };
      done = act === "forever" ? "تم التفعيل بلا نهاية." : "تم التفعيل ٣٠ يومًا.";
    }
    return api(path, body).then(function () {
      return true;
    }).then(function () {
      try { var p3 = loadUsers(); if (p3 && p3.catch) p3.catch(function () {}); } catch (e) { /* ignore */ }
      try { var p4 = loadStats(); if (p4 && p4.catch) p4.catch(function () {}); } catch (e) { /* ignore */ }
      return done;
    });
  }

  /* shared_messages ممكن تيجي array أو نص JSON أو نص عادي */
  function normMsgs(v) {
    var raw = v;
    if (raw == null || raw === "") return { items: [], raw: "" };
    if (typeof raw === "string") {
      var t = raw.trim();
      if (t.charAt(0) !== "[") return { items: [], raw: raw };
      try { raw = JSON.parse(t); } catch (e) { return { items: [], raw: raw }; }
    }
    if (!Array.isArray(raw)) return { items: [], raw: typeof v === "string" ? v : "" };
    var items = raw.map(function (m) {
      if (typeof m === "string") return { from: "", text: m };
      if (m && typeof m === "object") {
        return {
          from: m.from === "me" ? "me" : (m.from === "them" || m.from ? "them" : ""),
          text: String(m.text || m.body || "")
        };
      }
      return null;
    }).filter(function (x) { return x && x.text; });
    return { items: items, raw: "" };
  }

  /* ---------- البلاغات ---------- */
  /* ================= ١٤٣: صندوق الاقتراحات ================= */
  var sugFilter = "all";
  var sugQuery = "";

  var SUG_STATUS = { new: "جديد", read: "مقروء", done: "تم", archived: "مؤرشف" };

  function sugSay(t) {
    var m = $("sugMsg");
    if (!m) return;
    m.textContent = t || "";
    m.classList.toggle("hidden", !t);
  }

  function sugBadge(n) {
    var pill = $("tabSuggestN");
    if (!pill) return;
    pill.textContent = num(n);
    pill.classList.toggle("hidden", !n);
  }

  function loadSuggestCount() {
    api(CFG.api.suggestionsCount).then(function (j) {
      sugBadge(Number(j && j.new) || 0);
    }).catch(function () {});
  }

  function loadSuggestions() {
    var box = $("sugList");
    if (!box) return;
    var qs = [];
    if (sugFilter && sugFilter !== "all") qs.push("status=" + encodeURIComponent(sugFilter));
    if (sugQuery) qs.push("q=" + encodeURIComponent(sugQuery));
    qs.push("limit=200");
    sugSay("");
    api(CFG.api.suggestions + "?" + qs.join("&")).then(function (j) {
      var list = (j && j.suggestions) || [];
      var counts = (j && j.counts) || {};
      sugBadge(Number(counts.new) || 0);
      var c = $("sugCount");
      if (c) {
        c.textContent = "المعروض" + num(list.length) + " من" + num(j && j.total) +
          " · جديد" + num(counts.new) + " · مقروء" + num(counts.read) +
          " · تم" + num(counts.done) + " · مؤرشف" + num(counts.archived);
      }
      if (!list.length) {
        box.innerHTML = '<p class="ad-note">لا توجد اقتراحات.</p>';
        return;
      }
      box.innerHTML = list.map(function (g) {
        var who = g.name || g.email || g.phone || (g.user_id ? "مستخدم مسجل" : "زائر");
        var contact = [];
        if (g.email) contact.push(g.email);
        if (g.phone) contact.push(g.phone);
        var st = String(g.status || "new");
        var meta = [];
        if (g.page) meta.push("الشاشة:" + g.page);
        if (g.app_version) meta.push("الإصدار" + g.app_version);
        meta.push(g.source === "anon" ? "زائر" : "مسجل");
        var acts = "";
        if (st !== "read" && st !== "done") acts += '<button class="ad-btn gold small" data-sug="read" type="button">مقروء</button>';
        if (st !== "done") acts += '<button class="ad-btn gold small" data-sug="done" type="button">تم</button>';
        if (st !== "archived") acts += '<button class="ad-btn small" data-sug="archived" type="button">أرشف</button>';
        if (st === "archived") acts += '<button class="ad-btn small" data-sug="new" type="button">رجّعه جديد</button>';
        return '<div class="ad-rep" data-id="' + esc(g.id ||"") + '">' +
          '<div class="ad-rep-top"><span class="ad-rep-reason">' + esc(SUG_STATUS[st] || st) + "</span>" +
            '<span class="ad-rep-time">' + esc(timeText(g.created_at)) + "</span></div>" +
          '<div class="ad-rep-details">' + esc(g.text || "") + "</div>" +
          '<div class="ad-rep-who">من: <b>' + esc(who) + "</b>" +
            (contact.length ? " ·" + esc(contact.join(" ·")) : "") + "</div>" +
          '<div class="ad-rep-who">' + esc(meta.join(" ·")) + "</div>" +
          (g.note ? '<div class="ad-rep-details">ملاحظة: ' + esc(g.note) + "</div>" : "") +
          '<div class="ad-acts">' + acts + "</div>" +
          "</div>";
      }).join("");
    }).catch(function (err) {
      box.innerHTML = '<p class="ad-note">' + esc(errText(err)) + "</p>";
      if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
    });
  }

  function setSuggestStatus(id, status) {
    if (!id || !status) return;
    api(CFG.api.suggestionStatus, { id: id, status: status }).then(function () {
      sugSay("");
      loadSuggestions();
      loadSuggestCount();
    }).catch(function (err) {
      sugSay(errText(err));
    });
  }

  function loadReports() {
    var box = $("adReports");
    if (!box) return;
    api(CFG.api.reports + "?status=open&limit=200").then(function (j) {
      var list = (j && j.reports) || (Array.isArray(j) ? j : []);
      reportsN = list.length;
      var pill = $("tabReportsN");
      if (pill) {
        pill.textContent = num(reportsN);
        pill.classList.toggle("hidden", !reportsN);
      }
      if (!list.length) {
        box.innerHTML = '<p class="ad-note">لا توجد بلاغات.</p>';
        return;
      }
      box.innerHTML = list.map(function (r) {
        var who = r.reported || {};
        var whoName = who.name || r.reported_name || "";
        var whoMail = who.email || r.reported_email || r.reported_id || "";
        var msgs = normMsgs(r.shared_messages || r.messages);
        var msgsHtml = "";
        if (msgs.items.length) {
          var shown = msgs.items.slice(-20);
          var head = shown.length < msgs.items.length
            ? ("آخر" + num(shown.length) + " من" + num(msgs.items.length) + " رسالة")
            : ("الرسائل المشتركة (" + num(msgs.items.length) + ")");
          msgsHtml = '<details class="ad-msgs"><summary>' + head + "</summary>" +
            shown.map(function (m) {
              var who = m.from === "me" ? "المُبلِّغ" : (m.from === "them" ? "الطرف الآخر" : "");
              return '<div class="ad-msg ' + (m.from ==="me" ?"me" :"") + '">' +
                (who ? "<b>" + who + ":</b>" : "") + esc(m.text) + "</div>";
            }).join("") + "</details>";
        } else if (msgs.raw) {
          /* السيرفر بيرجّع نص مش JSON صالح: بنعرضه زي ما هو */
          msgsHtml = '<details class="ad-msgs"><summary>الرسائل المشتركة</summary>' +
            '<div class="ad-msg">' + esc(msgs.raw) + "</div></details>";
        }
        return '<div class="ad-rep" data-id="' + esc(r.id ||"") + '" data-uid="' + esc(who.id || r.reported_id ||"") + '">' +
          '<div class="ad-rep-top"><span class="ad-rep-reason">' + esc(r.reason || "بلاغ") + "</span>" +
            '<span class="ad-rep-time">' + esc(timeText(r.created_at != null ? r.created_at : r.created)) + "</span></div>" +
          (r.details ? '<div class="ad-rep-details">' + esc(r.details) + "</div>" : "") +
          '<div class="ad-rep-who">عن: <b>' + esc(whoName || whoMail || "—") + "</b>" +
            (whoMail && whoName ? " ·" + esc(whoMail) : "") + "</div>" +
          msgsHtml +
          '<div class="ad-acts">' +
            '<button class="ad-btn gold small" data-act="resolve" type="button">تم الحل</button>' +
            '<button class="ad-btn danger small" data-act="rban" type="button">احظر</button>' +
          "</div>" +
          "</div>";
      }).join("");
    }).catch(function (err) {
      box.innerHTML = '<p class="ad-note">' + esc(errText(err)) + "</p>";
      if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
    });
  }

  /* ---------- كروت الداشبورد: كل كارت بيفتح قسمه ---------- */
  function setFilter(f, opts) {
    filter = f || "all";
    Array.prototype.forEach.call(document.querySelectorAll(".ad-filter"), function (x) {
      x.classList.toggle("on", (x.getAttribute("data-filter") || "all") === filter);
    });
    if (!opts || opts.repaint !== false) paintUsers();
  }

  function goFromCard(go) {
    var parts = String(go || "").split(":");
    var where = parts[0];
    if (where === "appeals") {
      showTab("users");
      setUserSub("appeals");
      return;
    }
    if (where === "reports") {
      showTab("users");
      setUserSub("reports");
      return;
    }
    /* users:<filter> */
    showTab("users");
    setUserSub("accounts");
    setFilter(parts[1] || "all");
    var box = $("adUsers");
    if (box && box.scrollIntoView) { try { box.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { box.scrollIntoView(); } }
  }

  function wireCards() {
    var stats = $("adStats");
    if (!stats) return;
    stats.addEventListener("click", function (e) {
      var card = e.target.closest ? e.target.closest(".ad-stat[data-go]") : null;
      if (!card) return;
      goFromCard(card.getAttribute("data-go"));
    });
    stats.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== "" && e.key !== "Spacebar") return;
      var card = e.target.closest ? e.target.closest(".ad-stat[data-go]") : null;
      if (!card) return;
      e.preventDefault();
      goFromCard(card.getAttribute("data-go"));
    });
  }

  /* ---------- الربط ---------- */
  function wire() {
    wireCards();
    wireWa();
    wireWaSend();
    wireWaNewChat();
    /* ١٢٧: كلمة المرور */
    if ($("adPwGo")) $("adPwGo").addEventListener("click", pwLogin);
    if ($("adPwSet")) $("adPwSet").addEventListener("click", pwSetup);
    if ($("adPwChange")) $("adPwChange").addEventListener("click", pwChange);
    if ($("adPwInput")) $("adPwInput").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); pwLogin(); } });
    if ($("adPwReset")) $("adPwReset").addEventListener("click", pwReset);
    if ($("adPwForgot")) $("adPwForgot").addEventListener("click", function (e) {
      e.preventDefault();
      var fbox = $("adPwForgotBox");
      if (fbox) fbox.classList.toggle("hidden");
    });
    if ($("adPwLink")) $("adPwLink").addEventListener("click", function (e) {
      e.preventDefault();
      var box = $("adPwBox");
      if (!box) return;
      box.classList.remove("hidden");
      if ($("adPwSetup") && !$("adPwSetup").classList.contains("hidden")) {
        if ($("adPwNew")) $("adPwNew").focus();
      } else if ($("adPwInput")) $("adPwInput").focus();
    });
    /* ١٢٦: أزرار البصمة */
    if ($("adPasskey")) $("adPasskey").addEventListener("click", passkeyLogin);
    if ($("adPasskeyReg")) $("adPasskeyReg").addEventListener("click", passkeyRegister);
    /* ١٨٦: خمسة تابات + سيجمنت «المستخدمون» */
    if ($("tabWa")) $("tabWa").addEventListener("click", function () { showTab("wa"); loadWaList(); });
    if ($("tabSuggest")) $("tabSuggest").addEventListener("click", function () { showTab("suggest"); loadSuggestions(); });
    if ($("tabUsers")) $("tabUsers").addEventListener("click", function () { showTab("users"); });
    if ($("tabVip")) $("tabVip").addEventListener("click", function () { showTab("vip"); });
    if ($("tabGifts")) $("tabGifts").addEventListener("click", function () { showTab("gifts"); bindGifts(); });
    if ($("tabSettings")) $("tabSettings").addEventListener("click", function () { showTab("settings"); });
    if ($("usersSeg")) $("usersSeg").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".ad-seg-btn") : null;
      if (b) setUserSub(b.getAttribute("data-usub"));
    });
    wireVip();
    wirePayments();

    /* ورقة الحظر */
    Array.prototype.forEach.call(document.querySelectorAll("#banDurs .ad-dur"), function (b) {
      b.addEventListener("click", function () {
        banDays = Number(b.getAttribute("data-days")) || 0;
        Array.prototype.forEach.call(document.querySelectorAll("#banDurs .ad-dur"), function (x) {
          x.classList.toggle("on", x === b);
        });
      });
    });
    /* ١١٢: اختيار سبب الحظر من القايمة + الملاحظة الاختيارية */
    Array.prototype.forEach.call(document.querySelectorAll("#banReasons .ad-reason"), function (b) {
      b.addEventListener("click", function () {
        banReasonKey = String(b.getAttribute("data-reason") || "");
        paintBanReasons();
      });
    });
    if ($("banNoteInput")) $("banNoteInput").addEventListener("input", paintBanReasons);
    $("banCancel").addEventListener("click", closeBanSheet);

    /* ورقة الاشتراك */
    Array.prototype.forEach.call(document.querySelectorAll("#vipDurs .ad-dur"), function (b) {
      b.addEventListener("click", function () {
        vipDays = Number(b.getAttribute("data-days")) || 0;
        Array.prototype.forEach.call(document.querySelectorAll("#vipDurs .ad-dur"), function (x) {
          x.classList.toggle("on", x === b);
        });
      });
    });
    $("vipClose").addEventListener("click", closeVipSheet);
    $("vipConfirm").addEventListener("click", doVip);
    $("vipSheet").addEventListener("click", function (e) {
      if (e.target === $("vipSheet")) closeVipSheet();
    });
    $("banConfirm").addEventListener("click", doBan);
    $("banSheet").addEventListener("click", function (e) {
      if (e.target === $("banSheet")) closeBanSheet();
    });

    /* كروت الطعون */
    $("adAppeals").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button[data-act]") : null;
      if (!b) return;
      var card = b.closest(".ad-appeal");
      if (!card) return;
      var aid = card.getAttribute("data-id");
      var act = b.getAttribute("data-act") === "unban" ? "unban" : "reject";
      b.disabled = true;
      api(CFG.api.appealResolve.replace(":id", encodeURIComponent(aid)), { action: act }).then(function () {
        card.remove();
        setAppealsN(appealsN - 1);
        if (!appealsN) {
          var box = $("adAppeals");
          if (box && !box.querySelector(".ad-appeal")) box.innerHTML = '<p class="ad-note">لا توجد طعون.</p>';
        }
        toast(act === "unban" ? "تم فك الحظر." : "تم رفض الطعن.");
        loadStats();
        loadUsers();
      }).catch(function (err) {
        toast(errText(err));
        if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
      }).then(function () { b.disabled = false; });
    });

    /* بحث: نرسم النتيجة وبعدها ننزّل على أول كارت — عشان الأزرار تبقى قصاد عينه */
    function searchNow() {
      query = String($("adQ").value || "").trim();
      paintUsers();
      if (!query) return;
      setTimeout(function () {
        var first = document.querySelector("#adUsers .ad-user");
        if (!first) return;
        try { first.scrollIntoView({ behavior: "smooth", block: "center" }); }
        catch (e) { first.scrollIntoView(); }
      }, 140);
    }
    $("adFind").addEventListener("click", searchNow);
    $("adQ").addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        searchNow();
      }
    });
    $("adQ").addEventListener("input", function () {
      query = String($("adQ").value || "").trim();
      paintUsers();
    });

    $("adFilters").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".ad-filter") : null;
      if (!b) return;
      setFilter(b.getAttribute("data-filter") || "all");
    });

    $("adUsers").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button[data-act]") : null;
      if (!b) return;
      var card = b.closest(".ad-user");
      if (!card) return;
      var id = card.getAttribute("data-id");
      var bannedNow = card.getAttribute("data-banned") === "1";
      var act = b.getAttribute("data-act");
      /* «حظر» بيفتح ورقة المدة والسبب — «فك الحظر» بيمشي على طول */
      if (act === "ban" && !bannedNow) {
        var u = users.filter(function (x) { return x.id === id; })[0] || { id: id };
        openBanSheet(u);
        return;
      }
      if (act === "ageunlock") {
        var ua = users.filter(function (x) { return x.id === id; })[0] || { id: id };
        if (!window.confirm("فتح «غريب» لـ" + (ua.name || ua.email || id) + "؟ القرار نهائي لهذا الحساب حتى تغيّره.")) return;
      }
      if (act === "copyid") {
        var uc = users.filter(function (x) { return x.id === id; })[0] || {};
        var pid = String(uc.publicId || "");
        if (!pid) return;
        var done = function () { toast("اتنسخ المعرّف: " + pid); };
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(pid).then(done, done); }
          else {
            var ta2 = document.createElement("textarea");
            ta2.value = pid; document.body.appendChild(ta2); ta2.select();
            try { document.execCommand("copy"); } catch (e) {}
            document.body.removeChild(ta2);
            done();
          }
        } catch (e) { toast("المعرّف: " + pid); }
        return;
      }
      if (act === "vip" || act === "vipcancel") {
        var uv = users.filter(function (x) { return x.id === id; })[0] || { id: id };
        openVipSheet(uv, act === "vipcancel" ? "cancel" : "vip");
        return;
      }
      var extra = null;
      if (act === "setbirth") {
        var bInp = card.querySelector(".ad-birth-in");
        extra = String((bInp && bInp.value) || "").trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(extra)) { toast("اختار تاريخ الميلاد الأول."); return; }
      }
      b.disabled = true;
      actOn(id, act, bannedNow, extra).then(function (msg) {
        b.disabled = false;
        if (msg) toast(msg);
      }).catch(function (err) {
        b.disabled = false;
        var c = String((err && err.code) || "");
        toast(errText(err) + (c && c.indexOf("HTTP") !== 0 ? " (" + c + ")" : ""));
        if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
      });
    });

    $("adReports").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button[data-act]") : null;
      if (!b) return;
      var card = b.closest(".ad-rep");
      if (!card) return;
      var rid = card.getAttribute("data-id");
      var uid = card.getAttribute("data-uid");
      var act = b.getAttribute("data-act");
      b.disabled = true;
      var p;
      if (act === "resolve") {
        p = api(CFG.api.resolve.replace(":id", encodeURIComponent(rid)), {}).then(function () {
          card.remove();
          reportsN = Math.max(0, reportsN - 1);
          var pill = $("tabReportsN");
          if (pill) { pill.textContent = num(reportsN); pill.classList.toggle("hidden", !reportsN); }
          if (!reportsN) {
            var rbox = $("adReports");
            if (rbox && !rbox.querySelector(".ad-rep")) rbox.innerHTML = '<p class="ad-note">لا توجد بلاغات.</p>';
          }
          toast("تم إغلاق البلاغ.");
        });
      } else {
        /* نفس ورقة المدة والسبب زي زرار الصف — قبل كده كان بيبعت
           من غير أيام ولا سبب، فالمدة كانت بتتحكم فيها افتراضيات السيرفر */
        var ub = users.filter(function (x) { return x.id === uid; })[0] || { id: uid };
        b.disabled = false;
        openBanSheet(ub);
        return;
      }
      p.catch(function (err) {
        toast(errText(err));
        if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
      }).then(function () { b.disabled = false; });
    });

    /* ١٤٩: الزرار ممكن يكون اتشال أو اتغيّر اسمه بإيد صدام — ما ينفعش غيابه يوقف الصفحة */
    if ($("adRefresh")) {
      $("adRefresh").addEventListener("click", function () {
        if (typeof toast === "function") toast("بنحدّث…");
        loadStats();
        loadUsers();
        loadReports();
        loadAppeals();
        if ($("paneWa") && !$("paneWa").classList.contains("hidden")) loadWaList();
        setTimeout(function () { if (typeof toast === "function") toast("اتحدّث."); }, 900);
      });
    }

    var link = $("adOpenApp");
    if (link) link.setAttribute("href", CFG.appPath);
  }

  /* ==========================================================
     واتساب: صندوق خدمة العملاء (١٣٢)
     ========================================================== */
  var waFilter = "all";
  var waQuery = "";
  var waThreads = [];
  var waOpen = null;
  var waVipDays = 30;
  var waReplyTo = null;   /* الرسالة اللي بترد عليها (١٦٩) */

  function setWaCounts(c) {
    c = c || {};
    var n = Number(c.needs || 0) + Number(c.payment || 0);
    var pill = $("tabWaN");
    if (pill) { pill.textContent = num(n); pill.classList.toggle("hidden", !n); }
    var el = $("waCount");
    if (el) el.textContent = num(c.all || 0) + " محادثة ·" + num(c.needs || 0) + " بحاجة إلى صدام ·" + num(c.payment || 0) + " دفع";
  }

  /* ٢١٧: شريط تحذيري فوق المحادثات — GET /api/admin/wa/alerts
     بيظهر بس لما فيه حاجة تستاهل: الحساب مش مؤهل، أو قالب لسه قيد المراجعة. */
  var waAlertsClosed = false;   /* صدام قفل الشريط — يفضل مقفول لحد ما الصفحة تتعاد */
  function loadWaAlerts() {
    var box = $("waAlerts");
    if (!box) return;
    if (waAlertsClosed) { box.classList.add("hidden"); box.innerHTML = ""; return; }
    api("/api/admin/wa/alerts").then(function (j) {
      var list = (j && j.alerts) || [];
      if (!list.length) { box.classList.add("hidden"); box.innerHTML = ""; return; }
      var rest = Math.max(0, list.length - 2);
      box.innerHTML = list.slice(0, 2).map(function (a) {
        var code = String((a && a.code) || "");
        var ec = String((a && a.error_code) || "");
        var tpls = ((a && a.templates) || []).map(function (t) { return String((t && t.name) || ""); })
          .filter(function (x) { return x; }).join("، ");
        var head;
        if (code === "account_not_eligible") head = "الحساب مش مؤهل للإرسال عند ميتا" + (ec ? " — " + ec : "");
        else if (code === "template_pending") head = "قالب الترحيب قيد المراجعة" + (tpls ? ": " + tpls : "");
        else head = String((a && a.message) || code || "تحذير من واتساب");
        var when = (a && a.ts) ? timeText(a.ts) : "";
        return '<div class="ad-wa-alert"><b>' + esc(head) + "</b>" +
          (when ? "<span>" + esc(when) + "</span>" : "") + "</div>";
      }).join("") +
        (rest > 0 ? '<div class="ad-wa-alert-more">+' + num(rest) + " تحذير كمان</div>" : "") +
        '<button type="button" id="waAlertsX" class="ad-wa-alerts-x" aria-label="قفل التحذيرات">\u2715</button>';
      box.classList.remove("hidden");
      var x = $("waAlertsX");
      if (x) x.addEventListener("click", function () {
        waAlertsClosed = true;
        box.classList.add("hidden");
        box.innerHTML = "";
      });
    }).catch(function () { box.classList.add("hidden"); box.innerHTML = ""; });
  }

  function loadWaList() {
    var box = $("waList");
    if (!box) return;
    loadWaAlerts();
    var url = "/api/admin/wa/threads?filter=" + encodeURIComponent(waFilter) + "&q=" + encodeURIComponent(waQuery);
    api(url).then(function (j) {
      waThreads = (j && j.threads) || [];
      paintWaList();
      setWaCounts((j && j.counts) || {});
    }).catch(function (err) {
      box.innerHTML = '<p class="ad-note">' + esc(errText(err)) + "</p>";
      if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
    });
  }

  function paintWaList() {
    var box = $("waList");
    if (!box) return;
    if (!waThreads.length) { box.innerHTML = '<p class="ad-note">لا توجد محادثات في هذا الفلتر.</p>'; return; }
    box.innerHTML = waThreads.map(function (t) {
      var badges = "";
      if (t.payment) badges += '<span class="ad-badge warn">دفع محتاج تفعيل</span>';
      if (t.needs_human) badges += '<span class="ad-badge bad">بحاجة إلى صدام</span>';
      if (t.status === "closed") badges += '<span class="ad-badge">مقفولة</span>';
      else if (t.status === "new" && !(Number(t.unread) > 0)) badges += '<span class="ad-badge on">جديدة</span>';
      if (Number(t.unread) > 0) badges += '<span class="ad-badge on">' + num(t.unread) + " جديد</span>";
      if (t.uvip) badges += '<span class="ad-badge on">VIP</span>';
      var tk = String(t.ticket || t.code || "");
      if (tk) badges += '<span class="ad-badge" dir="ltr">' + esc(tk) + "</span>";
      var ign = Number(t.ignored_until || 0);
      var ignOn = ign === -1 || (ign > 0 && ign > Date.now());
      var blk = Number(t.blocked || 0) === 1;
      if (blk) badges += '<span class="ad-badge bad">محظور</span>';
      if (ignOn) badges += '<span class="ad-badge warn">متجاهل' + (ign === -1 ? " دائم" : " ·" + waDurText(ign - Date.now())) + "</span>";
      var undo = "";
      if (ignOn) undo += '<button class="ad-btn small" data-waundo="ignore" type="button">إلغاء التجاهل</button>';
      if (blk) undo += '<button class="ad-btn small" data-waundo="block" type="button">فك الحظر</button>';
      var last = String(t.last_text || "").slice(0, 90);
      return '<div class="ad-wa-row" data-phone="' + esc(t.phone) + '">' +
        '<div class="ad-wa-top"><b>' + esc(t.name || t.phone) + "</b>" +
          '<span class="ad-wa-time">' + esc(timeText(t.last_at)) + "</span></div>" +
        '<div class="ad-wa-last">' + (t.last_dir === "out" ? '<span class="ad-wa-dir">أنت: </span>' : "") + esc(last || "—") + "</div>" +
        '<div class="ad-wa-badges">' + badges + undo + "</div>" +
        '<div class="ad-wa-phone" dir="ltr">' + esc(t.phone) + (t.uemail ? " ·" + esc(t.uemail) : "") + "</div>" +
        "</div>";
    }).join("");
  }

  /* ١٤٦/١٤٧: حالة القراءة تحت كل رسالة بعتناها — اتبعتت / وصلت / اتقرأت / فشلت + وقت الحالة
     الحقول من GET /api/admin/wa/thread: status, status_at, sent_at, delivered_at, read_at, failed_at */
  /* ٢١٧: حالة التسليم بالنص الصريح — «اتبعتت لميتا» مش «وصلت».
     الحقول من GET /api/admin/wa/thread: status, status_at, sent_at,
     delivered_at, read_at, failed_at. */
  /* ٢١٨: سبب الفشل بكلام مفهوم — الأكواد اللي ميتا بترجّعها كتير */
  var WA_REASON = {
    "131047": "برّه نافذة الـ٢٤ ساعة — محتاج قالب",
    "131042": "مشكلة دفع أو أهلية في حساب ميتا",
    "131026": "الرقم مش متاح على واتساب"
  };

  function waErrReason(m) {
    var meta = waMetaOf(m);
    var code = String(m.err_code || m.errCode || m.error_code || meta.err_code || "");
    var text = String(m.err_text || m.errText || m.error_text || meta.err_text || m.error || "");
    if (WA_REASON[code]) return WA_REASON[code];
    if (text) return text;
    return code ? ("خطأ " + code) : "";
  }

  function waTick(m) {
    var st = String(m.status || m.wa_status || "").toLowerCase();
    var at = m.status_at || m.statusAt || 0;
    var readAt = m.read_at || m.readAt || 0;
    var delivAt = m.delivered_at || m.deliveredAt || 0;
    var failAt = m.failed_at || m.failedAt || 0;
    var sentAt = m.sent_at || m.sentAt || 0;
    var glyph, label, when, color;
    if (st === "failed" || failAt || Number(m.sent_ok) === 0) {
      glyph = "\u2715"; label = "فشلت"; when = failAt || at; color = "#ff8f7a";
    } else if (readAt || st === "read") {
      glyph = "\u2713\u2713"; label = "اتقرأت"; when = readAt || at; color = "#5AA9FF";
    } else if (delivAt || st === "delivered") {
      glyph = "\u2713\u2713"; label = "وصلت"; when = delivAt || at; color = "rgba(255,255,255,.72)";
    } else if (st === "sent" || sentAt) {
      glyph = "\u2713"; label = "اتبعتت"; when = at || sentAt; color = "rgba(255,255,255,.5)";
    } else {
      glyph = "\u2026"; label = "قيد الانتظار"; when = 0; color = "rgba(255,255,255,.45)";
    }
    var t = when ? timeText(when) : "";
    var code = "";
    return '<div class="ad-wa-ticks" style="margin-top:3px;font-size:11px;color:' + color + ';letter-spacing:.3px" dir="rtl">' +
      '<span dir="ltr" style="letter-spacing:1px">' + glyph + "</span>" + esc(label) + code +
      (t ? ' \u00b7 <span style="opacity:.8">' + esc(t) + "</span>" : "") + "</div>";
  }

  /* ١٦٩: معرّف الرسالة الواحدة — بنجرب الأسماء الشائعة بالترتيب */
  function waMsgId(m) {
    if (!m) return "";
    var c = [m.id, m.message_id, m.wamid, m.wa_id, m.msg_id];
    for (var i = 0; i < c.length; i++) {
      if (c[i] !== undefined && c[i] !== null && String(c[i]).trim() !== "") return String(c[i]).trim();
    }
    return "";
  }

  /* ١٦٩: رابط الوسائط — السيرفر بيبعت media_id والبايتات على /api/admin/wa/media */
  function waMediaUrl(m) {
    if (!m) return "";
    var mid = String(m.media_id || m.mediaId || "").trim();
    var base = backend() || "";
    var sess = appSession();
    if (mid && base && sess) {
      return base + "/api/admin/wa/media?id=" + encodeURIComponent(mid) + "&token=" + encodeURIComponent(sess.token);
    }
    var c = [m.media_url, m.mediaUrl, m.sticker_url, m.image_url, m.url, m.link];
    for (var i = 0; i < c.length; i++) {
      var v = c[i];
      if (typeof v === "string" && v && /^(https?:|\/)/i.test(v)) return v;
    }
    return "";
  }

  function waKindLabel(kind) {
    var k = String(kind || "").toLowerCase();
    if (k === "text" || k === "chat" || k === "message") return "";
    if (k === "sticker") return "ستيكر";
    if (k === "image") return "صورة";
    if (k === "audio" || k === "voice") return "رسالة صوتية";
    if (k === "video") return "فيديو";
    if (k === "document" || k === "file") return "ملف";
    if (k === "location") return "موقع";
    return k ? k : "";
  }

  /* ==========================================================
     ٢١٧: ميديا واتساب
     معرّف الوسائط اللي جاي من ويبهوك ميتا صالح ٧ أيام بس، وبعد كده
     البايتس بتبقى ميتة على السيرفر. عشان كده بنشوف عمر الرسالة
     قبل ما نحطّها في <img> أو <video>.
     ========================================================== */
  var WA_MEDIA_TTL = 7 * 24 * 60 * 60 * 1000;

  function waMetaOf(m) {
    var meta = m && (m.meta || m.metadata || m.media_meta);
    if (typeof meta === "string") {
      try { meta = JSON.parse(meta) || {}; } catch (e) { meta = {}; }
    }
    return (meta && typeof meta === "object") ? meta : {};
  }

  function waDocName(m) {
    var meta = waMetaOf(m);
    var n = meta.filename || meta.name || meta.file_name || (m && m.filename) || (m && m.file_name) || "";
    return String(n || "");
  }

  function waMediaExpired(m) {
    var t = ts(m && (m.ts || m.sent_at || m.created_at));
    if (!t) return false;
    return (Date.now() - t) > WA_MEDIA_TTL;
  }

  function waExpiredBubble() {
    return '<div class="ad-wa-media"><span class="ad-wa-media-fb">انتهت صلاحية الملف</span></div>';
  }

  /* ٢١٧: كل نوع وله شكله — صورة، ستيكر، فيديو، صوت، مستند */
  function waMediaBubble(m, label) {
    var k = String((m && (m.kind || m.type)) || "").toLowerCase();
    if (k === "voice") k = "audio";
    var mid = String((m && (m.media_id || m.mediaId)) || "").trim();
    var url = waMediaUrl(m);
    if (!mid && !url) return "";
    if (!url || waMediaExpired(m)) return waExpiredBubble();
    if (k === "video") {
      return '<div class="ad-wa-media"><video class="ad-wa-vid" src="' + esc(url) + '" controls playsinline preload="metadata"></video>' +
        '<a class="ad-wa-dl" href="' + esc(url) + '" target="_blank" rel="noopener">فتح الفيديو</a></div>';
    }
    if (k === "audio") {
      return '<div class="ad-wa-media"><audio class="ad-wa-aud" src="' + esc(url) + '" controls preload="metadata"></audio></div>';
    }
    if (k === "document") {
      var nm = waDocName(m);
      return '<div class="ad-wa-media"><a class="ad-wa-doc" href="' + esc(url) + '" target="_blank" rel="noopener">' +
        '<span class="ad-wa-doc-n">' + esc(nm || "مستند") + '</span>' +
        '<span class="ad-wa-doc-a">تنزيل</span></a></div>';
    }
    var cls = label === "ستيكر" ? " sticker" : "";
    return '<div class="ad-wa-media"><img class="ad-wa-img' + cls + '" src="' + esc(url) + '" data-media="' + esc(url) +
      '" data-kind="' + esc(k || "image") + '" alt="' + esc(label || "وسائط") + '" loading="lazy"></div>';
  }

  /* ١٦٩: الاقتباس — لو السيرفر رجّع حقل للرد عليه، أو بنجيب الرسالة الأصلية بالمعرّف */
  function waQuoteBubble(m, byId) {
    if (!m) return "";
    var q = m.reply_to || m.quoted || m.quote || null;
    var src = null;
    if (q && typeof q === "object") src = q;
    var id = "";
    if (src) id = String(src.message_id || src.id || src.wamid || "").trim();
    if (!id) id = String(m.reply_to_message_id || m.reply_message_id || m.quote_id || "").trim();
    if (!id && !src) return "";
    var orig = null;
    if (byId && id && byId[id]) orig = byId[id];
    var who = "";
    var txt = "";
    if (orig) {
      var mine = orig.direction === "out";
      who = mine ? (orig.by === "sadam" ? "صدام" : "ونيس") : "العميل";
      txt = String(orig.body || waKindLabel(orig.kind) || "رسالة");
    } else if (src) {
      who = String(src.who || src.from || src.author || "");
      txt = String(src.body || src.text || src.snippet || waKindLabel(src.kind) || "رسالة");
    } else {
      txt = "رسالة";
    }
    return '<div class="ad-wa-quote"><span class="ad-wa-quote-who">' + esc(who || "رسالة") + '</span>' +
      '<span class="ad-wa-quote-txt">' + esc(txt.slice(0, 90)) + "</span></div>";
  }

  function waMsgBubble(m, byId) {
    var mine = m.direction === "out";
    var who = mine ? (m.by === "sadam" ? "صدام" : "ونيس") : "العميل";
    /* ٢١٨: سطر واحد للحالة، وتحته سبب الفشل بكلام مفهوم */
    var fail = "";
    var failedNow = mine && (String(m.status || "").toLowerCase() === "failed" || Number(m.sent_ok) === 0 || !!m.failed_at);
    var why = failedNow ? waErrReason(m) : "";
    var whyLine = why ? '<div class="ad-wa-why">' + esc(why) + "</div>" : "";
    var kl = waKindLabel(m.kind);
    var isMediaKind = (kl === "ستيكر" || kl === "صورة" || kl === "فيديو" || kl === "رسالة صوتية" || kl === "ملف");
    var ticks = mine ? waTick(m) : "";
    var quote = waQuoteBubble(m, byId);
    var media = isMediaKind ? waMediaBubble(m, kl) : "";
    var tag = (kl && !isMediaKind) ? '<span class="ad-wa-kind">[' + esc(m.kind) + "]</span>" : "";
    var bodyText = String(m.body || "");
    /* ١٦٩: لو الصورة/الستيكر موجود مش بنعرض نص زي [sticker] مكانها */
    if (isMediaKind && media && /^\s*\[[^\]]+\]\s*$/.test(bodyText)) bodyText = "";
    var showText = bodyText || (isMediaKind ? (media ? "" : kl) : (kl || "\u2014"));
    var id = waMsgId(m);
    var rep = id ? '<button class="ad-wa-rep" type="button" data-rep="' + esc(id) + '">رد</button>' : "";
    var tmeta = waMetaOf(m);
    var tplName = String(tmeta.template_name || tmeta.template || tmeta.tpl || "");
    var tplLang = String(tmeta.lang || tmeta.language || "");
    var tplBadge = tplName ? '<span class="ad-wa-tpl" dir="ltr">' + esc(tplName) + (tplLang ? " · " + esc(tplLang) : "") + "</span>" : "";
    return '<div class="ad-wa-bub ' + (mine ?"out" :"in") + '">' +
      '<div class="ad-wa-bub-head">' + esc(who) + " \u00b7" + esc(timeText(m.ts)) + tplBadge + "</div>" +
      quote + media +
      (showText ? '<div class="ad-wa-bub-body">' + tag + esc(showText) + "</div>" : (tag ? '<div class="ad-wa-bub-body">' + tag + "</div>" : "")) +
      fail + ticks + whyLine + rep + "</div>";
  }

  /* ٢١٧: لو الملف ماوصلش (انتهت صلاحيته أو السيرفر رجّع خطأ) بنعرض
     كلام واضح بدل صورة مكسورة أو مشغّل فاضي */
  function waMediaFail(node, text) {
    if (!node) return;
    var wrap = node.parentNode;
    node.classList.add("failed");
    if (wrap && !wrap.querySelector(".ad-wa-media-fb")) {
      var sp = document.createElement("span");
      sp.className = "ad-wa-media-fb";
      sp.textContent = text || "الملف مش متاح";
      wrap.appendChild(sp);
    }
  }

  function hydrateWaMedia(box) {
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll("img.ad-wa-img"), function (img) {
      img.addEventListener("error", function () { waMediaFail(img, "الملف مش متاح"); });
    });
    Array.prototype.forEach.call(box.querySelectorAll("video.ad-wa-vid, audio.ad-wa-aud"), function (el) {
      el.addEventListener("error", function () { waMediaFail(el, "الملف مش متاح"); });
    });
  }

  function paintWaReplyQuote() {
    var bar = $("waReplyQuote");
    if (!bar) return;
    if (!waReplyTo) { bar.classList.add("hidden"); bar.innerHTML = ""; return; }
    bar.innerHTML = '<div class="ad-wa-quote-txt"><b>' + esc(waReplyTo.who || "رسالة") + ":</b>" +
      esc(String(waReplyTo.text || "ستيكر").slice(0, 90)) + "</div>" +
      '<button type="button" id="waReplyCancel" class="ad-wa-quote-x" aria-label="إلغاء الرد">\u2715</button>';
    bar.classList.remove("hidden");
    var x = $("waReplyCancel");
    if (x) x.addEventListener("click", clearWaReply);
  }

  function startWaReply(id, who, text) {
    if (!id) return;
    waReplyTo = { message_id: id, who: who || "", text: text || "" };
    paintWaReplyQuote();
    var ta = $("waReply");
    if (ta) { try { ta.focus(); } catch (e) {} }
  }

  function clearWaReply() {
    waReplyTo = null;
    paintWaReplyQuote();
  }

  function paintWaThread(j) {
    var t = (j && j.thread) || {};
    var msgs = (j && j.messages) || [];
    var tkHdr = String(t.ticket || t.code || "");
    $("waWho").textContent = (t.name || t.phone || "—") + " ·" + (t.phone || "") + (tkHdr ? (" ·" + tkHdr) : "");
    var st = String(t.status || "new");
    $("waState").textContent = st === "closed" ? "مقفولة" : (st === "read" ? "مفتوحة" : "منتظرة");
    $("waState").className = "ad-wa-state" + (st === "closed" ? "closed" : (st === "read" ? "read" : "new"));
    var box = $("waMsgs");
    var byId = {};
    msgs.forEach(function (x) { var k = waMsgId(x); if (k) byId[k] = x; });
    box.innerHTML = msgs.length ? msgs.map(function (x) { return waMsgBubble(x, byId); }).join("") : '<p class="ad-note">لا توجد رسائل.</p>';
    hydrateWaMedia(box);
    box.scrollTop = box.scrollHeight;
    var vipBtn = $("waVipBtn");
    if (vipBtn) vipBtn.classList.toggle("hidden", !t.payment);
    var lock = $("waLockBtn");
    if (lock) lock.textContent = (st === "closed" ? "فتح" : "قفل");
    waOpen = t;
    waStatusSig = waSig(msgs);
    if ($("waTag")) $("waTag").value = String(t.tag || "");
    paintWaBlockRow(j);
  }

  /* ==========================================================
     ٢١٧: إرسال ميديا من اللوحة
     اختار ملف ← نتأكد من حدود واتساب ← نرفعه على /api/admin/wa/upload
     ← نبعته على /api/admin/wa/send-media بالـmedia_id.
     ========================================================== */
  var waMedia = null;      /* {file, type} */
  var waMediaBusy = false;

  var WA_LIMIT = {
    image:    { max: 5 * 1024 * 1024,   label: "صورة",   forLabel: "للصورة",   mimes: ["image/jpeg", "image/png", "image/webp"] },
    video:    { max: 16 * 1024 * 1024,  label: "فيديو",  forLabel: "للفيديو",  mimes: ["video/mp4", "video/3gpp", "video/quicktime"], exts: ["mp4", "3gp"] },
    audio:    { max: 16 * 1024 * 1024,  label: "صوت",    forLabel: "للصوت",    mimes: ["audio/aac", "audio/amr", "audio/mpeg", "audio/mp3", "audio/mp4", "audio/x-m4a", "audio/m4a", "audio/ogg", "audio/opus", "audio/ogg; codecs=opus"], exts: ["aac", "amr", "mp3", "m4a", "ogg", "opus"] },
    document: { max: 100 * 1024 * 1024, label: "مستند",  forLabel: "للمستند",  exts: ["txt", "xls", "xlsx", "doc", "docx", "ppt", "pptx", "pdf"] },
    sticker:  { max: 500 * 1024,        label: "ستيكر",  forLabel: "للستيكر",  mimes: ["image/webp"], exts: ["webp"] }
  };

  function waExt(name) {
    var s = String(name || "");
    var i = s.lastIndexOf(".");
    return i >= 0 ? s.slice(i + 1).toLowerCase() : "";
  }

  function waMb(bytes) {
    var n = Number(bytes || 0);
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + " كيلو";
    return (Math.round((n / 1048576) * 10) / 10) + " ميجا";
  }

  /* النوع من نوع الملف أو امتداده. webp صغير = ستيكر، كبير = صورة،
     وصدام يقدر يغيّره من القايمة اللي جنب اسم الملف. */
  function waDetectType(file) {
    var mime = String((file && file.type) || "").toLowerCase();
    var ext = waExt(file && file.name);
    var size = Number((file && file.size) || 0);
    if (mime === "image/webp" || ext === "webp") return size <= 500 * 1024 ? "sticker" : "image";
    if (mime.indexOf("image/") === 0) return "image";
    if (mime.indexOf("video/") === 0 || ext === "mp4" || ext === "3gp") return "video";
    if (mime.indexOf("audio/") === 0) return "audio";
    if (ext === "mp3" || ext === "m4a" || ext === "ogg" || ext === "amr" || ext === "aac" || ext === "opus") return "audio";
    return "document";
  }

  /* هل الـwebp متحرك؟ بنبص على أول ٦٤ كيلو بايت وندوّر على ANIM */
  function waWebpAnimated(file) {
    if (!file || waExt(file.name) !== "webp") return Promise.resolve(false);
    return new Promise(function (res) {
      try {
        var fr = new FileReader();
        fr.onload = function () {
          var s = "";
          try {
            var b = new Uint8Array(fr.result);
            var n = Math.min(b.length, 65536);
            for (var i = 0; i < n; i++) s += String.fromCharCode(b[i]);
          } catch (e) { return res(false); }
          res(s.indexOf("ANIM") >= 0);
        };
        fr.onerror = function () { res(false); };
        fr.readAsArrayBuffer(file.slice(0, 65536));
      } catch (e) { res(false); }
    });
  }

  function waImageSize(file) {
    return new Promise(function (res) {
      try {
        var u = URL.createObjectURL(file);
        var im = new Image();
        im.onload = function () {
          var r = { w: im.naturalWidth || 0, h: im.naturalHeight || 0 };
          try { URL.revokeObjectURL(u); } catch (e) {}
          res(r);
        };
        im.onerror = function () {
          try { URL.revokeObjectURL(u); } catch (e) {}
          res(null);
        };
        im.src = u;
      } catch (e) { res(null); }
    });
  }

  /* عدد قنوات الصوت — واتساب بيقبل مونو بس. لو المتصفح مش قادر يفك الملف بنعدّيه. */
  function waAudioChannels(file) {
    return new Promise(function (res) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return res(null);
        var ctx = new AC();
        var fr = new FileReader();
        fr.onload = function () {
          var done = false;
          function fin(v) { if (done) return; done = true; try { ctx.close(); } catch (e) {} res(v); }
          try {
            ctx.decodeAudioData(fr.result, function (buf) { fin(buf && buf.numberOfChannels); }, function () { fin(null); });
          } catch (e) { fin(null); }
        };
        fr.onerror = function () { res(null); };
        fr.readAsArrayBuffer(file);
      } catch (e) { res(null); }
    });
  }

  function waCheckMedia(file, type) {
    var L = WA_LIMIT[type];
    if (!L) return Promise.resolve({ error: "نوع الميديا مش مدعوم." });
    if (!file) return Promise.resolve({ error: "اختار ملف الأول." });
    var mime = String(file.type || "").toLowerCase();
    var ext = waExt(file.name);
    var mimeOk = !L.mimes || L.mimes.indexOf(mime) >= 0;
    var extOk = !L.exts || L.exts.indexOf(ext) >= 0;
    if (!mimeOk && !extOk) {
      return Promise.resolve({ error: "صيغة الملف (" + (ext || mime || "غير معروفة") + ") مش مدعومة " + L.forLabel + " على واتساب." });
    }
    if (type === "sticker") {
      return waWebpAnimated(file).then(function (anim) {
        var cap = anim ? 500 * 1024 : 100 * 1024;
        if (file.size > cap) {
          return { error: "الحد الأقصى للستيكر " + (anim ? "المتحرك 500 كيلو" : "الثابت 100 كيلو") + "، والملف " + waMb(file.size) + "." };
        }
        return { ok: true };
      });
    }
    if (file.size > L.max) {
      return Promise.resolve({ error: "الحد الأقصى " + L.forLabel + " " + waMb(L.max) + "، والملف " + waMb(file.size) + "." });
    }
    if (type === "image") {
      return waWebpAnimated(file).then(function (anim) {
        if (anim) return { error: "واتساب بيرفض الـwebp المتحرك كصورة. حوّله صورة ثابتة، أو ابعته ستيكر." };
        return waImageSize(file).then(function (sz) {
          if (sz && (sz.w > 4096 || sz.h > 4096)) {
            return { error: "أقصى مقاس للصورة 4096 بكسل على أي ضلع، والصورة " + sz.w + "×" + sz.h + "." };
          }
          return { ok: true };
        });
      });
    }
    if (type === "audio") {
      return waAudioChannels(file).then(function (ch) {
        if (ch && ch > 1) return { error: "واتساب بيقبل الصوت المونو بس (قناة واحدة)، والملف ده " + ch + " قنوات." };
        return { ok: true };
      });
    }
    return Promise.resolve({ ok: true });
  }

  function waSay(id, text) {
    var el = $(id);
    if (!el) return;
    if (!text) { el.textContent = ""; el.classList.add("hidden"); return; }
    el.textContent = text;
    el.classList.remove("hidden");
  }

  function paintWaMedia() {
    var chip = $("waMediaChip"), go = $("waMediaGo"), x = $("waMediaX"), sel = $("waMediaType");
    var has = !!waMedia;
    if (chip) {
      chip.classList.toggle("hidden", !has);
      if (has) {
        var L = WA_LIMIT[waMedia.type];
        chip.innerHTML = "<b>" + esc(L ? L.label : waMedia.type) + "</b>" +
          '<span dir="ltr">' + esc(waMedia.file.name || "ملف") + "</span>" +
          "<em>" + esc(waMb(waMedia.file.size)) + "</em>";
      }
    }
    if (sel) {
      sel.classList.toggle("hidden", !has);
      if (has) sel.value = waMedia.type;
    }
    if (go) go.classList.toggle("hidden", !has);
    if (x) x.classList.toggle("hidden", !has);
  }

  function clearWaMedia() {
    waMedia = null;
    var f = $("waMediaFile");
    if (f) { try { f.value = ""; } catch (e) {} }
    paintWaMedia();
    waSay("waMediaNote", "");
    waSay("waMediaProg", "");
  }

  function pickWaMedia(file) {
    if (!file) { clearWaMedia(); return; }
    waSay("waMediaNote", "");
    waSay("waMediaProg", "");
    waMedia = { file: file, type: waDetectType(file) };
    paintWaMedia();
    var picked = waMedia;
    waCheckMedia(file, picked.type).then(function (r) {
      if (!r || !r.error) return;
      if (waMedia !== picked) return;
      waMedia = null;
      paintWaMedia();
      waSay("waMediaNote", r.error);
    });
  }

  /* الرفع بـXHR عشان نشوف نسبة التقدم (fetch مش بيوريك الرفع) */
  function waUpload(file, type, onProg) {
    var base = backend();
    var s = appSession();
    if (!base) return Promise.reject({ status: 0, code: "no-backend" });
    if (!s) return Promise.reject({ status: 401, code: "no-session" });
    return new Promise(function (resolve, reject) {
      var fd = new FormData();
      fd.append("file", file, file.name || "upload");
      fd.append("type", type);
      var xhr = new XMLHttpRequest();
      xhr.open("POST", base + "/api/admin/wa/upload");
      xhr.setRequestHeader("Authorization", "Bearer " + s.token);
      if (xhr.upload && onProg) {
        xhr.upload.onprogress = function (e) {
          if (e && e.lengthComputable && e.total) onProg(e.loaded / e.total);
        };
      }
      xhr.onload = function () {
        var j = {};
        try { j = JSON.parse(xhr.responseText || "{}") || {}; } catch (e) { j = {}; }
        if (xhr.status >= 200 && xhr.status < 300 && j.ok && j.media_id) return resolve(j);
        reject({ status: xhr.status, code: j.error || ("HTTP" + xhr.status), j: j });
      };
      xhr.onerror = function () { reject({ status: 0, code: "upload_failed" }); };
      xhr.send(fd);
    });
  }

  function waMediaErr(err) {
    var code = String((err && err.code) || "");
    var j = (err && err.j) || {};
    var maxMb = j && j.max_mb ? String(j.max_mb) : "";
    var map = {
      bad_type: "نوع الميديا مش مدعوم على واتساب.",
      bad_to: "رقم المستلم مش مقبول عند واتساب.",
      no_source: "الملف مالوش مصدر. ارفعه تاني.",
      too_large: "الملف أكبر من الحد المسموح" + (maxMb ? " (" + maxMb + " ميجا)" : "") + ".",
      unsupported_mime: "صيغة الملف دي مش مدعومة على واتساب.",
      fetch_failed: "واتساب مش قدر يجيب الملف. جرّب ترفعه تاني.",
      upload_failed: "الرفع فشل. جرّب تاني.",
      send_failed: "واتساب رفض الإرسال.",
      no_token: "توكن واتساب مش مضبوط على السيرفر."
    };
    if (map[code]) return map[code];
    if (err && err.status === 413) return "الملف أكبر من الحد اللي السيرفر بيقبله.";
    return errText(err);
  }

  function sendWaMediaNow() {
    if (!waOpen || !waMedia || waMediaBusy) return;
    var picked = waMedia;
    var type = picked.type;
    var file = picked.file;
    var phone = String(waOpen.phone || "");
    /* ٢١٧: السيرفر بيخزّن الرقم في wa_id بأرقام بس، فالمحاولة الأولى كده */
    var digitsOnly = phone.replace(/[^\d]/g, "");
    var caption = $("waReply") ? String($("waReply").value || "").trim() : "";
    waMediaBusy = true;
    var go = $("waMediaGo");
    if (go) { go.disabled = true; go.textContent = "بيترفع…"; }
    waSay("waMediaNote", "");
    waSay("waMediaProg", "");
    waCheckMedia(file, type).then(function (r) {
      if (r && r.error) { waSay("waMediaNote", r.error); throw { stop: true }; }
      return waUpload(file, type, function (p) {
        waSay("waMediaProg", "بيترفع… " + Math.round(p * 100) + "%");
      });
    }).then(function (j) {
      waSay("waMediaProg", "بيتبعت على واتساب…");
      var body = { to: (digitsOnly || phone), type: type, media_id: String((j && j.media_id) || ""), filename: file.name || "" };
      if (caption) body.caption = caption;
      return api("/api/admin/wa/send-media", body).catch(function (err) {
        /* لو الأرقام المجرّدة اترفضت، بنجرب الرقم زي ما هو في المحادثة
           (بـ+) قبل ما نقول لصدام إن الرقم غلط */
        if (String((err && err.code) || "") !== "bad_to") throw err;
        if (!digitsOnly || digitsOnly === phone) throw err;
        body.to = phone;
        return api("/api/admin/wa/send-media", body);
      });
    }).then(function (j) {
      if (!j || !j.ok) throw { code: String((j && j.error) || "send_failed") };
      toast("اتبعتت الميديا.");
      if ($("waReply")) $("waReply").value = "";
      clearWaReply();
      clearWaMedia();
      openWaThread(phone);
    }).catch(function (err) {
      if (err && err.stop) return;
      waSay("waMediaProg", "");
      waSay("waMediaNote", waMediaErr(err));
    }).then(function () {
      waMediaBusy = false;
      var g = $("waMediaGo");
      if (g) { g.disabled = false; g.textContent = "ابعت الميديا"; }
    });
  }

  /* ---------- تجاهل / حظر ---------- */
  function waDurText(ms) {
    var m = Math.round(Number(ms || 0) / 60000);
    if (m <= 0) return "";
    if (m < 60) return num(m) + " دقيقة";
    var h = Math.round(m / 60);
    if (h < 48) return num(h) + " ساعة";
    return num(Math.round(h / 24)) + " يوم";
  }

  function paintWaBlockRow(j) {
    var ig = (j && j.ignore) || {};
    var blocked = !!(j && j.blocked);
    var st = $("waState");
    var lbl = [];
    if (blocked) lbl.push("محظور");
    if (ig.ignored) lbl.push(ig.permanent ? "متجاهل دائم" : ("متجاهل · فاضل" + waDurText(ig.left_ms)));
    if (st && lbl.length) {
      st.textContent = st.textContent + " ·" + lbl.join(" ·");
    }
    var ib = $("waIgnoreBtn");
    if (ib) ib.textContent = ig.ignored ? "إلغاء التجاهل" : "تجاهل";
    var bb = $("waBlockBtn");
    if (bb) bb.textContent = blocked ? "فك الحظر" : "حظر فعلي";
    var pick = $("waIgnorePick");
    if (pick) pick.classList.add("hidden");
  }

  function setWaIgnore(minutes) {
    var phone = (waOpen && waOpen.phone) || "";
    if (!phone) return;
    var msg = $("waBlockMsg");
    api("/api/admin/wa/ignore", { phone: phone, minutes: minutes }).then(function (j) {
      if (msg) {
        msg.textContent = j.permanent ? "الرقم متجاهل بشكل دائم. لن يرد البوت."
          : (j.ignored ? ("متجاهل لمدة" + waDurText(j.left_ms) + ". لن يرد البوت حتى تنتهي المدة.") : "اتلغى التجاهل. البوت رجع يرد.");
        msg.classList.remove("hidden");
      }
      loadWaList();
      openWaThread(phone);
    }).catch(function (err) { if (msg) { msg.textContent = errText(err); msg.classList.remove("hidden"); } });
  }

  function toggleWaBlock() {
    var phone = (waOpen && waOpen.phone) || "";
    if (!phone) return;
    var blocked = !!(waOpen && waOpen.blocked);
    var msg = $("waBlockMsg");
    if (!blocked && !window.confirm("حظر فعلي عند ميتا: لن يتمكن الرقم من إرسال رسائل إليك إطلاقًا. هل نكمل؟")) return;
    api("/api/admin/wa/block", { phone: phone, block: !blocked }).then(function (j) {
      if (msg) { msg.textContent = j.blocked ? "الرقم اتحظر فعليًا عند ميتا." : "اتفك الحظر."; msg.classList.remove("hidden"); }
      loadWaList();
      openWaThread(phone);
    }).catch(function (err) { if (msg) { msg.textContent = errText(err); msg.classList.remove("hidden"); } });
  }

  function openWaThread(phone) {
    /* ١٣٢: زرار الحفظ بيرجع لحالته لكل محادثة */
    if ($("waSaveClient")) { $("waSaveClient").disabled = false; $("waSaveClient").textContent = "حفظ العميل"; }
    if (!phone) return;
    $("waSheet").classList.remove("hidden");
    $("waMsgs").innerHTML = '<p class="ad-note">بنجيب المحادثة…</p>';
    $("waSendMsg").classList.add("hidden");
    $("waReply").value = "";
    clearWaReply();
    clearWaMedia();
    if ($("waTag")) $("waTag").value = "";
    api("/api/admin/wa/thread?phone=" + encodeURIComponent(phone)).then(function (j) {
      paintWaThread(j);
      startWaPoll();
    }).catch(function (err) {
      $("waMsgs").innerHTML = '<p class="ad-note">' + esc(errText(err)) + "</p>";
    });
  }

  /* ==========================================================
     ٢١٨: الحالة بتتحدّث لوحدها — من غير refresh.
     بنسأل المحادثة كل ١٠ ثواني، ولو الحالة اتغيّرت بنعيد الرسم.
     ========================================================== */
  var waPollTimer = null;
  var waStatusSig = "";

  function waSig(msgs) {
    return (msgs || []).map(function (m) {
      return waMsgId(m) + ":" + String(m.status || "") + ":" +
        String(m.status_at || m.read_at || m.delivered_at || m.failed_at || m.sent_at || "");
    }).join("|");
  }

  function stopWaPoll() {
    if (waPollTimer) { clearInterval(waPollTimer); waPollTimer = null; }
  }

  function startWaPoll() {
    stopWaPoll();
    waPollTimer = setInterval(function () {
      if (!waOpen) { stopWaPoll(); return; }
      if (document.hidden) return;
      refreshWaThreadOnce();
    }, 10000);
  }

  function refreshWaThreadOnce() {
    if (!waOpen) return;
    var phone = waOpen.phone;
    api("/api/admin/wa/thread?phone=" + encodeURIComponent(phone)).then(function (j) {
      if (!waOpen || waOpen.phone !== phone) return;
      var msgs = (j && j.messages) || [];
      if (waSig(msgs) === waStatusSig) return;
      paintWaThread(j);
    }).catch(function () { /* الشبكة وقعت — بنحاول في الدورة اللي بعدها */ });
  }

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && waOpen) refreshWaThreadOnce();
  });

  function closeWaThread() {
    stopWaPoll();
    $("waSheet").classList.add("hidden");
    waOpen = null;
    loadWaList();
  }

  function sendWaReply() {
    if (!waOpen) return;
    var body = String($("waReply").value || "").trim();
    if (!body) return;
    var btn = $("waSend");
    btn.disabled = true;
    $("waSendMsg").classList.add("hidden");
    var payload = { phone: waOpen.phone, body: body };
    if (waReplyTo && waReplyTo.message_id) payload.reply_to = waReplyTo.message_id;
    api("/api/admin/wa/reply", payload).then(function (j) {
      /* ٢١٧: العميل ما كتبش في آخر ٢٤ ساعة — ميتا مش هتقبل نص حر */
      if (j && j.mode === "template_required") {
        var el0 = $("waSendMsg");
        el0.textContent = "العميل مابعتش في آخر ٢٤ ساعة، لازم قالب معتمد.";
        el0.classList.remove("hidden");
        return;
      }
      if (j && j.ok) {
        $("waReply").value = "";
        clearWaReply();
        openWaThread(waOpen.phone);
        return;
      }
      var why = String((j && j.error) || "");
      var msg = why.indexOf("133010") >= 0
        ? "رفضت ميتا الإرسال (#133010): الرقم ما زال معلّقًا ويحتاج إلى تفعيل. تم تخزين الرسالة وستظهر في المحادثة."
        : ("ما اتبعتتش:" + (why || "خطأ غير معروف"));
      var el = $("waSendMsg");
      el.textContent = msg;
      el.classList.remove("hidden");
      openWaThread(waOpen.phone);
    }).catch(function (err) {
      var el = $("waSendMsg");
      el.textContent = errText(err);
      el.classList.remove("hidden");
    }).then(function () { btn.disabled = false; });
  }

  function lockWaThread() {
    if (!waOpen) return;
    var closing = String(waOpen.status || "new") !== "closed";
    api("/api/admin/wa/status", { phone: waOpen.phone, status: closing ? "closed" : "read" }).then(function () {
      toast(closing ? "تم قفل المحادثة." : "تم فتح المحادثة.");
      openWaThread(waOpen.phone);
    }).catch(function (err) { toast(errText(err)); });
  }

  function openWaVipSheet() {
    if (!waOpen) return;
    waVipDays = 30;
    $("waVipWho").textContent = (waOpen.name || waOpen.phone) + " ·" + waOpen.phone + (waOpen.uemail ? " ·" + waOpen.uemail : "");
    $("waVipEmail").value = waOpen.uemail || "";
    Array.prototype.forEach.call(document.querySelectorAll("#waVipDurs .ad-dur"), function (b) {
      b.classList.toggle("on", Number(b.getAttribute("data-days")) === 30);
    });
    $("waVipSheet").classList.remove("hidden");
  }

  function doWaVip() {
    if (!waOpen) return;
    var btn = $("waVipGo");
    btn.disabled = true;
    var email = String($("waVipEmail").value || "").trim();
    var payload = { phone: waOpen.phone, days: waVipDays };
    if (email && email !== waOpen.uemail) payload.email = email;
    api("/api/admin/wa/vip", payload).then(function (j) {
      $("waVipSheet").classList.add("hidden");
      if (j && j.wa_sent) toast("تم تفعيل VIP واتبعتت رسالة التأكيد.");
      else toast("تم تفعيل VIP. لم تُرسل رسالة التأكيد (الرقم ما زال معلّقًا في ميتا).");
      openWaThread(waOpen.phone);
      loadWaList();
    }).catch(function (err) {
      if (err && err.status === 404) toast("لا يوجد حساب بهذا الرقم. اكتب بريد الحساب في الخانة.");
      else toast(errText(err));
    }).then(function () { btn.disabled = false; });
  }

  function wireWa() {
    if (!$("waSeg")) return;
    if ($("sugFilters")) $("sugFilters").addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("[data-sugf]") : null;
      if (!b) return;
      sugFilter = b.getAttribute("data-sugf") || "all";
      Array.prototype.forEach.call($("sugFilters").children, function (x) {
        x.classList.toggle("on", x === b);
      });
      loadSuggestions();
    });
    if ($("sugFind")) $("sugFind").addEventListener("click", function () {
      sugQuery = ($("sugQ") && $("sugQ").value || "").trim();
      loadSuggestions();
    });
    if ($("sugQ")) $("sugQ").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); sugQuery = ($("sugQ").value || "").trim(); loadSuggestions(); }
    });
    if ($("sugList")) $("sugList").addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("[data-sug]") : null;
      if (!b) return;
      var card = b.closest("[data-id]");
      if (card) setSuggestStatus(card.getAttribute("data-id"), b.getAttribute("data-sug"));
    });
    if ($("waList")) $("waList").addEventListener("click", function (e) {
      var b = e.target && e.target.getAttribute ? e.target.closest("[data-waundo]") : null;
      if (!b) return;
      e.stopPropagation();
      var row = b.closest("[data-phone]");
      var phone = row ? row.getAttribute("data-phone") : "";
      if (!phone) return;
      var what = b.getAttribute("data-waundo");
      b.disabled = true;
      var p = what === "block" ? api("/api/admin/wa/block", { phone: phone, block: false }) : api("/api/admin/wa/ignore", { phone: phone, minutes: 0 });
      p.then(function () { toast(what === "block" ? "اتفك الحظر." : "اتلغى التجاهل."); loadWaList(); })
        .catch(function (err) { toast(errText(err)); b.disabled = false; });
    });

    $("waFilters").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".ad-filter") : null;
      if (!b) return;
      waFilter = b.getAttribute("data-waf") || "all";
      Array.prototype.forEach.call(document.querySelectorAll("#waFilters .ad-filter"), function (x) {
        x.classList.toggle("on", x === b);
      });
      loadWaList();
    });
    function waSearch() { waQuery = String($("waQ").value || "").trim(); loadWaList(); }
    $("waFind").addEventListener("click", waSearch);
    $("waQ").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); waSearch(); } });
    $("waList").addEventListener("click", function (e) {
      var row = e.target.closest ? e.target.closest(".ad-wa-row") : null;
      if (!row) return;
      openWaThread(row.getAttribute("data-phone"));
    });
    $("waBack").addEventListener("click", closeWaThread);
    $("waSend").addEventListener("click", sendWaReply);
    if ($("waMediaBtn")) $("waMediaBtn").addEventListener("click", function () {
      var f = $("waMediaFile");
      if (f) f.click();
    });
    if ($("waMediaFile")) $("waMediaFile").addEventListener("change", function (e) {
      var f = (e && e.target && e.target.files && e.target.files[0]) || null;
      pickWaMedia(f);
    });
    if ($("waMediaGo")) $("waMediaGo").addEventListener("click", sendWaMediaNow);
    if ($("waMediaX")) $("waMediaX").addEventListener("click", clearWaMedia);
    if ($("waMediaType")) $("waMediaType").addEventListener("change", function () {
      if (!waMedia) return;
      var t = String($("waMediaType").value || "");
      if (!WA_LIMIT[t]) return;
      waMedia.type = t;
      paintWaMedia();
      waSay("waMediaNote", "");
      var picked = waMedia;
      waCheckMedia(picked.file, t).then(function (r) {
        if (waMedia !== picked) return;
        if (r && r.error) waSay("waMediaNote", r.error);
      });
    });
    /* ١٦٩: زرار «رد» على كل رسالة */
    $("waMsgs").addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("[data-rep]") : null;
      if (!b) return;
      var bub = b.closest(".ad-wa-bub");
      var head = bub ? bub.querySelector(".ad-wa-bub-head") : null;
      var bodyEl = bub ? bub.querySelector(".ad-wa-bub-body") : null;
      var who = head ? String(head.textContent || "").split("\u00b7")[0].trim() : "";
      var txt = bodyEl ? String(bodyEl.textContent || "").trim() : "";
      startWaReply(b.getAttribute("data-rep"), who, txt);
    });
    $("waLockBtn").addEventListener("click", lockWaThread);
    $("waVipBtn").addEventListener("click", openWaVipSheet);
    $("waVipCancel").addEventListener("click", function () { $("waVipSheet").classList.add("hidden"); });
    $("waVipGo").addEventListener("click", doWaVip);
    Array.prototype.forEach.call(document.querySelectorAll("#waVipDurs .ad-dur"), function (b) {
      b.addEventListener("click", function () {
        waVipDays = Number(b.getAttribute("data-days")) || 30;
        Array.prototype.forEach.call(document.querySelectorAll("#waVipDurs .ad-dur"), function (x) {
          x.classList.toggle("on", x === b);
        });
      });
    });
    $("waSheet").addEventListener("click", function (e) { if (e.target === $("waSheet")) closeWaThread(); });
  }


  /* ==========================================================
     واتساب: القوالب والإرسال (١٣٤)
     ========================================================== */
  var waSeg = "chat";
  var waTpls = [];
  var waTplCat = "UTILITY";
  var waSending = false;
  var waMode = "tpl";
  var waLists = [];

  function showWaSeg(which) {
    waSeg = which || "chat";
    Array.prototype.forEach.call(document.querySelectorAll("#waSeg .ad-seg-btn"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-waseg") === waSeg);
    });
    if ($("waPaneChat")) $("waPaneChat").classList.toggle("hidden", waSeg !== "chat");
    if ($("waPaneTpl")) $("waPaneTpl").classList.toggle("hidden", waSeg !== "tpl");
    if ($("waPaneSend")) $("waPaneSend").classList.toggle("hidden", waSeg !== "send");
    if ($("waPaneLists")) $("waPaneLists").classList.toggle("hidden", waSeg !== "lists");
    if (waSeg === "tpl") loadWaTemplates(false);
    if (waSeg === "lists") loadWaLists();
    if (waSeg === "send") { loadWaSettings(); loadWaTemplates(false); loadWaBroadcasts(); loadWaLists(); }
  }

  function tplStatusText(st) {
    var v = String(st || "").toUpperCase();
    if (v === "APPROVED") return "موافق";
    if (v === "PENDING") return "قيد المراجعة";
    if (v === "REJECTED") return "مرفوض";
    if (v === "PAUSED") return "موقوف";
    if (v === "DISABLED") return "متوقف";
    return v || "—";
  }
  function tplStatusClass(st) {
    var v = String(st || "").toUpperCase();
    if (v === "APPROVED") return "on";
    if (v === "PENDING") return "warn";
    if (v === "REJECTED" || v === "DISABLED") return "bad";
    return "";
  }

  function loadWaTemplates(refresh) {
    var box = $("waTplList");
    if (!box) return;
    var url = "/api/admin/wa/templates" + (refresh ? "?refresh=1" : "");
    api(url).then(function (j) {
      waTpls = (j && j.templates) || [];
      paintWaTemplates();
      paintWaSendTplSelect();
      if (refresh && j && j.sync && j.sync.ok === false) {
        var m = $("waTplMsg");
        if (m) {
          m.textContent = "ميتا رفضت الجلب:" + String((j.sync && j.sync.error) || "") + " — والقائمة أدناه محفوظة من آخر مرة.";
          m.classList.remove("hidden");
        }
      }
    }).catch(function (err) {
      box.innerHTML = '<p class="ad-note">' + esc(errText(err)) + "</p>";
    });
  }

  function paintWaTemplates() {
    var box = $("waTplList");
    if (!box) return;
    if (!waTpls.length) { box.innerHTML = '<p class="ad-note">لا توجد قوالب بعد. أنشئ قالبًا جديدًا أدناه.</p>'; return; }
    box.innerHTML = waTpls.map(function (t) {
      var why = (String(t.status).toUpperCase() === "REJECTED" && t.rejected_reason)
        ? '<div class="ad-wa-rej">سبب الرفض: ' + esc(t.rejected_reason) + "</div>" : "";
      return '<div class="ad-wa-row">' +
        '<div class="ad-wa-top"><b dir="ltr">' + esc(t.name) + "</b>" +
          '<span class="ad-badge ' + tplStatusClass(t.status) + '">' + esc(tplStatusText(t.status)) + "</span></div>" +
        '<div class="ad-wa-last">' + esc(String(t.body || "").slice(0, 140)).replace(/\{\{(\d+)\}\}/g, "<span dir=\"ltr\" class=\"ad-tok\">{{$1}}</span>") + "</div>" +
        '<div class="ad-wa-phone">' + esc(String(t.category || "")) + " ·" + esc(String(t.lang || "")) + "</div>" +
        why +
        "</div>";
    }).join("");
  }

  function createWaTemplate() {
    var name = String($("waTplName").value || "").trim().toLowerCase();
    var body = String($("waTplBody").value || "").trim();
    var msg = $("waTplCreateMsg");
    msg.classList.add("hidden");
    if (!/^[a-z0-9_]{3,60}$/.test(name)) {
      msg.textContent = "يجب أن يتكوّن الاسم من حروف إنجليزية صغيرة وأرقام وشرطة سفلية فقط، من ٣ إلى ٦٠ حرفًا.";
      msg.classList.remove("hidden");
      return;
    }
    if (body.length < 5) {
      msg.textContent = "اكتب نص القالب.";
      msg.classList.remove("hidden");
      return;
    }
    var btn = $("waTplCreate");
    btn.disabled = true;
    api("/api/admin/wa/templates", { name: name, category: waTplCat, lang: "ar", text: body }).then(function () {
      $("waTplName").value = "";
      $("waTplBody").value = "";
      toast("اتبعت لميتا للمراجعة.");
      loadWaTemplates(true);
    }).catch(function (err) {
      msg.textContent = (err && err.code === "bad_name") ? "الاسم غير مقبول عند ميتا."
        : ("ما اتبعتش:" + String((err && err.code) || "") + ". حاول مرة أخرى أو راجع النص.");
      msg.classList.remove("hidden");
    }).then(function () { btn.disabled = false; });
  }

  function loadWaSettings() {
    api("/api/admin/wa/settings").then(function (j) {
      var info = $("waCapInfo");
      if (info) info.textContent = "اتبعت اليوم" + num(j.sent_today) + " من" + num(j.daily_cap) + " · فاضل" + num(j.remaining);
      var inp = $("waCapInput");
      if (inp && !inp.value) inp.value = String(j.daily_cap);
    }).catch(function () { /* ignore */ });
  }

  function saveWaCap() {
    var n = parseInt($("waCapInput").value, 10);
    if (!isFinite(n) || n < 0) { toast("اكتب رقم صحيح."); return; }
    api("/api/admin/wa/settings", { daily_cap: n }).then(function () {
      toast("تم حفظ السقف.");
      loadWaSettings();
    }).catch(function (err) { toast(errText(err)); });
  }

  function approvedTpls() {
    return waTpls.filter(function (t) { return String(t.status).toUpperCase() === "APPROVED"; });
  }

  function paintWaSendTplSelect() {
    var sel = $("waSendTpl");
    if (!sel) return;
    var list = approvedTpls();
    if (!list.length) {
      sel.innerHTML = '<option value="">لا يوجد قالب معتمد</option>';
      $("waSendParams").innerHTML = "";
      $("waSendPreview").textContent = "لازم قالب معتمد من ميتا الأول.";
      return;
    }
    sel.innerHTML = list.map(function (t) {
      return '<option value="' + esc(t.name) +"|" + esc(t.lang) + '">' + esc(t.name) + " ·" + esc(t.lang) + "</option>";
    }).join("");
    paintWaSendParams();
  }

  function currentTpl() {
    var sel = $("waSendTpl");
    if (!sel || !sel.value) return null;
    var parts = String(sel.value).split("|");
    for (var i = 0; i < waTpls.length; i++) {
      if (waTpls[i].name === parts[0] && String(waTpls[i].lang) === parts[1]) return waTpls[i];
    }
    return null;
  }

  function tplParamCount(body) {
    var m = String(body || "").match(/\{\{\s*\d+\s*\}\}/g);
    return m ? m.length : 0;
  }

  function paintWaSendParams() {
    var t = currentTpl();
    var wrap = $("waSendParams");
    var label = $("waSendParamsWrap");
    if (!t) { wrap.innerHTML = ""; if (label) label.textContent = ""; return; }
    var n = tplParamCount(t.body);
    if (label) label.textContent = n ? ("قيم المعاملات (" + num(n) + ")") : "القالب من غير معاملات";
    var html = "";
    for (var i = 1; i <= n; i++) {
      html += '<input class="ad-input wa-param" data-i="' + i + '" type="text" maxlength="200" placeholder="{{' + i + '}}">';
    }
    wrap.innerHTML = html;
    Array.prototype.forEach.call(wrap.querySelectorAll("input"), function (inp) {
      inp.addEventListener("input", paintWaSendPreview);
    });
    paintWaSendPreview();
  }

  function sendParams() {
    var out = [];
    Array.prototype.forEach.call(document.querySelectorAll("#waSendParams input"), function (inp) {
      out.push(String(inp.value || "").trim());
    });
    return out;
  }

  function paintWaSendPreview() {
    var box = $("waSendPreview");
    if (waMode === "free") {
      var ft = String(($("waFreeText") && $("waFreeText").value) || "").trim();
      box.textContent = ft || "اكتب الرسالة الحرة فوق.";
      if (waSeg === "send") loadWaAudienceInfo();
      return;
    }
    var t = currentTpl();
    if (!t) { box.textContent = "اختر قالبًا أولًا."; return; }
    var body = String(t.body || "");
    var vals = sendParams();
    var i = 0;
    var txt = body.replace(/\{\{\s*\d+\s*\}\}/g, function () {
      var v = vals[i++];
      return v ? v : "…";
    });
    box.textContent = txt;
    if (waSeg === "send") loadWaAudienceInfo();
  }

  function loadWaAudienceInfo() {
    var el = $("waSendAudInfo");
    if (!el) return;
    var aud = currentAudience();
    api("/api/admin/wa/audience?audience=" + encodeURIComponent(aud)).then(function (j) {
      el.textContent = num(j.count) + " رقم هيستلم الرسالة.";
    }).catch(function () { el.textContent = "—"; });
  }

  function sendBroadcast() {
    if (waSending) return;
    var msg = $("waSendMsg");
    msg.classList.add("hidden");
    var aud = currentAudience();
    if (waMode === "free") {
      var txt = String(($("waFreeText") && $("waFreeText").value) || "").trim();
      if (!txt) { toast("اكتب الرسالة الأول."); return; }
      var btnF = $("waSendGo");
      btnF.disabled = true;
      waSending = true;
      $("waSendProg").textContent = "بنجهّز الإرسال…";
      api("/api/admin/wa/broadcast", { text: txt, audience: aud, label: "نص حر ·" + aud }).then(function (j) {
        var b = (j && j.broadcast) || {};
        if (!b.id) throw { code: "no_broadcast" };
        $("waSendProg").textContent = "بيتبعت لـ" + num(b.total) + " رقم" + (b.skipped ? (" (واتخطى" + num(b.skipped) + " بره نافذة الـ٢٤ ساعة)") : "") + "…";
        return stepLoop(b.id, 0, Number(b.total) || 0);
      }).catch(function (err) {
        var code = String((err && (err.code || err.error)) || "");
        var why = code === "no_open_window" ? "لا يوجد أي رقم نافذة الـ٢٤ ساعة مفتوحة معه — استخدم قالبًا."
          : code === "empty_audience" ? "لا توجد أرقام في هذا الجمهور."
          : (errText(err) + (code ? " (" + code + ")" : ""));
        msg.textContent = "ما اتبعتش:" + why;
        msg.classList.remove("hidden");
      }).then(function () {
        btnF.disabled = false;
        waSending = false;
        loadWaSettings();
        loadWaBroadcasts();
      });
      return;
    }
    var t = currentTpl();
    if (!t) { toast("لا يوجد قالب معتمد."); return; }
    var params = sendParams();
    if (params.length !== tplParamCount(t.body)) { toast("كمّل قيم المعاملات."); return; }
    var label = String(t.name) + " ·" + aud;
    var btn = $("waSendGo");
    btn.disabled = true;
    waSending = true;
    $("waSendProg").textContent = "بنجهّز الإرسال…";
    api("/api/admin/wa/broadcast", { template: t.name, lang: t.lang, params: params, audience: aud, label: label }).then(function (j) {
      var b = (j && j.broadcast) || {};
      if (!b.id) throw { code: "no_broadcast" };
      $("waSendProg").textContent = "بيتبعت لـ" + num(b.total) + " رقم…";
      return stepLoop(b.id, 0, Number(b.total) || 0);
    }).catch(function (err) {
      var code = String((err && (err.code || err.error)) || "");
      var why = code === "template_not_approved" ? "القالب ما زال غير معتمد من ميتا."
        : code === "params_mismatch" ? "عدد قيم المعاملات غير مطابق للقالب."
        : code === "empty_audience" ? "لا توجد أرقام في هذا الجمهور."
        : code === "window_closed" ? "نافذة الـ٢٤ ساعة مقفولة."
        : (errText(err) + (code ? " (" + code + ")" : ""));
      msg.textContent = "ما اتبعتش:" + why;
      msg.classList.remove("hidden");
    }).then(function () {
      btn.disabled = false;
      waSending = false;
      loadWaSettings();
      loadWaBroadcasts();
    });
  }

  function stepLoop(id, sentSoFar, total) {
    return api("/api/admin/wa/broadcast/step", { id: id, batch: 8 }).then(function (j) {
      var sent = Number(j.sent || 0);
      $("waSendProg").textContent = "اتبعت" + num(sent) + " من" + num(Number(j.total || total)) +
        (Number(j.failed) ? (" · فشل" + num(j.failed)) : "");
      if (j.paused === "cap") {
        $("waSendProg").textContent = "وقفت عند السقف اليومي: اتبعت" + num(sent) + " من" + num(Number(j.total || total)) + ". أكمل غدًا أو ارفع السقف.";
        return null;
      }
      if (j.done) {
        $("waSendProg").textContent = "خلص: اتبعت" + num(sent) + " من" + num(Number(j.total || total)) +
          (Number(j.failed) ? (" · فشل" + num(j.failed)) : "");
        return null;
      }
      return new Promise(function (res) { setTimeout(res, 700); }).then(function () { return stepLoop(id, sent, total); });
    });
  }

  function loadWaBroadcasts() {
    var box = $("waBcList");
    if (!box) return;
    api("/api/admin/wa/broadcasts").then(function (j) {
      var list = (j && j.broadcasts) || [];
      if (!list.length) { box.innerHTML = '<p class="ad-note">لا توجد عمليات إرسال بعد.</p>'; return; }
      box.innerHTML = list.map(function (b) {
        var st = String(b.status || "");
        var badge = st === "done" ? '<span class="ad-badge on">خلص</span>'
          : st === "paused" ? '<span class="ad-badge warn">موقوف (سقف)</span>'
          : '<span class="ad-badge">شغال</span>';
        return '<div class="ad-wa-row" data-bc="' + esc(b.id) + '">' +
          '<div class="ad-wa-top"><b dir="ltr">' + esc(b.template === "freetext" ? "رسالة حرة" : b.template) + "</b>" + badge + "</div>" +
          '<div class="ad-wa-last">' + num(b.sent) + " اتبعت ·" + num(b.failed) + " فشل · من" + num(b.total) + "</div>" +
          '<div class="ad-wa-phone">' + esc(String(b.audience || "")) + " ·" + esc(timeText(b.created_at)) + "</div>" +
          "</div>";
      }).join("");
    }).catch(function (err) {
      box.innerHTML = '<p class="ad-note">' + esc(errText(err)) + "</p>";
    });
  }

  function saveWaTag() {
    if (!waOpen) return;
    var tag = String($("waTag").value || "").trim();
    api("/api/admin/wa/tag", { phone: waOpen.phone, tag: tag }).then(function () {
      toast(tag ? "تم حفظ الوسم." : "تم شيل الوسم.");
      if (waOpen) waOpen.tag = tag;
    }).catch(function (err) { toast(errText(err)); });
  }

  /* ---------- قوائم الأرقام ---------- */
  function loadWaLists() {
    paintWaCatCounts();
    api("/api/admin/wa/lists").then(function (j) {
      waLists = (j && j.lists) || [];
      paintWaLists();
      fillListPick();
    }).catch(function (err) {
      if ($("waListsBox")) $("waListsBox").innerHTML = '<p class="ad-note">' + esc(errText(err)) + "</p>";
    });
  }

  function paintWaLists() {
    var box = $("waListsBox");
    if (!box) return;
    if (!waLists.length) { box.innerHTML = '<p class="ad-note">لا توجد قوائم بعد. أنشئ قائمة أدناه.</p>'; return; }
    box.innerHTML = waLists.map(function (l) {
      var catb = waCatLabel(l.category) ? '<span class="ad-badge on">' + esc(waCatLabel(l.category)) + "</span>" : "";
      return '<div class="ad-wa-row" data-list="' + esc(l.id) + '">' +
        '<div class="ad-wa-top"><b>' + esc(l.name) + "</b>" +
          '<span class="ad-wa-time">' + num(l.n) + " رقم</span></div>" +
        '<div class="ad-wa-badges">' + catb +
          '<button class="ad-btn gold small" data-listact="send" type="button">ابعت للقايمة</button>' +
          '<button class="ad-btn small" data-listact="del" type="button">امسح القايمة</button>' +
        "</div></div>";
    }).join("");
  }

  function fillListPick() {
    var sel = $("waListPick");
    if (sel) {
      sel.innerHTML = waLists.length
        ? waLists.map(function (l) { return '<option value="' + esc(l.id) + '">' + esc(l.name) + " ·" + num(l.n) + "</option>"; }).join("")
        : '<option value="">لا توجد قوائم</option>';
    }
    var sel2 = $("waSendList");
    if (sel2) {
      sel2.innerHTML = waLists.length
        ? waLists.map(function (l) { return '<option value="' + esc(l.id) + '">' + esc(l.name) + " ·" + num(l.n) + "</option>"; }).join("")
        : '<option value="">لا توجد قوائم</option>';
    }
  }

  function waCatLabel(c) {
    return c === "employee" ? "موظف" : c === "customer" ? "عميل" : c === "service" ? "خدمة" : "";
  }

  /* ١٣٢: «حفظ العميل» — بضغطة من جوه المحادثة */
  function saveClient() {
    var phone = (waOpen && waOpen.phone) || "";
    var btn = $("waSaveClient");
    if (!phone) return;
    if (btn) { btn.disabled = true; btn.textContent = "بيتحفظ…"; }
    /* ١٣٢: endpoint الحفظ المخصص (worker v186) */
    var body = { phone: phone, category: "customer" };
    if (waOpen && waOpen.name) body.name = String(waOpen.name);
    api("/api/admin/wa/save-customer", body).then(function (j) {
      if (btn) { btn.textContent = "محفوظ ✓"; btn.disabled = true; }
      var msg = $("waCatMsg");
      if (msg) {
        msg.textContent = (j.added === false ? "كان محفوظًا من قبل" : "اتحفظ") +
          (j.list_name ? " في قايمة" + j.list_name : "") +
          (j.total != null ? " · الإجمالي" + j.total : "") + ".";
        msg.classList.remove("hidden");
      }
      toast(j.added === false ? "كان محفوظ ✓" : "اتحفظ ✓");
      loadWaLists();
    }).catch(function (err) {
      if (btn) { btn.disabled = false; btn.textContent = "حفظ العميل"; }
      var msg = $("waCatMsg");
      if (msg) { msg.textContent = errText(err); msg.classList.remove("hidden"); }
    });
  }

  /* إضافة صاحب المحادثة لقايمة تصنيف بضغطة */
  function addWaCat(cat) {
    var phone = (waOpen && waOpen.phone) || "";
    var msg = $("waCatMsg");
    if (!phone) return;
    api("/api/admin/wa/lists/add", { phone: phone, category: cat }).then(function (j) {
      if (msg) {
        msg.textContent = "اتضاف لقايمة" + (j.label || waCatLabel(cat)) + " (" + (j.list_name || "") + ").";
        msg.classList.remove("hidden");
      }
      toast("اتضاف لقايمة" + (j.label || waCatLabel(cat)) + ".");
      loadWaLists();
    }).catch(function (err) {
      if (msg) { msg.textContent = errText(err); msg.classList.remove("hidden"); }
    });
  }

  /* ---------- إضافة سريعة + لصق أرقام ---------- */
  function paintWaCatCounts() {
    var box = $("waCatCounts");
    if (!box) return;
    api("/api/admin/wa/lists/cats").then(function (j) {
      var cats = (j && j.cats) || [];
      box.innerHTML = cats.map(function (c) {
        return '<span class="ad-badge on">' + esc(c.label) + " ·" + num(c.n) + "</span>";
      }).join("");
    }).catch(function () { box.innerHTML = ""; });
  }

  var waListSearchTimer = null;
  function searchWaListItems() {
    var box = $("waListSearchBox");
    var inp = $("waListSearch");
    if (!box || !inp) return;
    var q = String(inp.value || "").trim();
    if (!q) { box.innerHTML = ""; return; }
    api("/api/admin/wa/lists/search?q=" + encodeURIComponent(q)).then(function (j) {
      var items = (j && j.items) || [];
      if (!items.length) { box.innerHTML = '<p class="ad-note">لا توجد نتائج لـ«' + esc(q) + '».</p>'; return; }
      box.innerHTML = items.map(function (it) {
        return '<div class="ad-wa-row" data-phone="' + esc(it.phone) + '">' +
          '<div class="ad-wa-top"><b>' + esc(it.person || it.phone) + "</b>" +
            '<span class="ad-wa-time">' + esc(it.list_name || "") + "</span></div>" +
          '<div class="ad-wa-badges">' + (it.label ? '<span class="ad-badge on">' + esc(it.label) + "</span>" : "") + "</div>" +
          '<div class="ad-wa-phone" dir="ltr">' + esc(it.phone) + "</div></div>";
      }).join("");
    }).catch(function (err) { box.innerHTML = '<p class="ad-note">' + esc(errText(err)) + "</p>"; });
  }

  function quickAddToList() {
    var phone = String(($("waQuickPhone") && $("waQuickPhone").value) || "").trim();
    var name = String(($("waQuickName") && $("waQuickName").value) || "").trim();
    var cat = String(($("waQuickCat") && $("waQuickCat").value) || "customer");
    var msg = $("waQuickMsg");
    if (!phone) { if (msg) { msg.textContent = "اكتب الرقم."; msg.classList.remove("hidden"); } return; }
    api("/api/admin/wa/lists/add", { phone: phone, category: cat, name: name }).then(function (j) {
      if (msg) {
        msg.textContent = "اتضاف" + (j.list_name || "") + " —" + (j.label || waCatLabel(cat)) + " ·" + String(j.phone || "");
        msg.classList.remove("hidden");
      }
      if ($("waQuickPhone")) $("waQuickPhone").value = "";
      if ($("waQuickName")) $("waQuickName").value = "";
      loadWaLists();
      paintWaCatCounts();
    }).catch(function (err) {
      if (msg) { msg.textContent = "مقدرتش أضيف:" + errText(err); msg.classList.remove("hidden"); }
    });
  }

  function bulkAddToList() {
    var raw = String(($("waBulkText") && $("waBulkText").value) || "").trim();
    var cat = String(($("waBulkCat") && $("waBulkCat").value) || "customer");
    var msg = $("waBulkMsg");
    if (!raw) { if (msg) { msg.textContent = "الصق أرقام الأول."; msg.classList.remove("hidden"); } return; }
    api("/api/admin/wa/lists/add", { numbers: raw, category: cat }).then(function (j) {
      if (msg) {
        msg.textContent = "اتضاف" + num(j.added) + " رقم · مرفوض" + num(j.failed || 0) + " · إجمالي القايمة" + num(j.total) + " (" + (j.label || waCatLabel(cat)) + ")";
        msg.classList.remove("hidden");
      }
      if ($("waBulkText")) $("waBulkText").value = "";
      loadWaLists();
      paintWaCatCounts();
    }).catch(function (err) {
      if (msg) { msg.textContent = "مقدرتش أضيف:" + errText(err); msg.classList.remove("hidden"); }
    });
  }

  function createWaList() {
    var name = String($("waListName").value || "").trim();
    var msg = $("waListMsg");
    msg.classList.add("hidden");
    if (!name) { msg.textContent = "اكتب اسم القايمة."; msg.classList.remove("hidden"); return; }
    var cat = $("waListCat") ? String($("waListCat").value || "") : "";
    api("/api/admin/wa/lists", { name: name, category: cat }).then(function () {
      $("waListName").value = "";
      toast("اتعملت القايمة.");
      loadWaLists();
    }).catch(function (err) { toast(errText(err)); });
  }

  function addWaListNumbers() {
    var id = $("waListPick").value;
    var raw = String($("waListNumbers").value || "").trim();
    var msg = $("waListAddMsg");
    msg.classList.add("hidden");
    if (!id) { msg.textContent = "اعمل قايمة الأول."; msg.classList.remove("hidden"); return; }
    if (!raw) { msg.textContent = "الصق أرقام."; msg.classList.remove("hidden"); return; }
    api("/api/admin/wa/lists/add", { id: id, numbers: raw }).then(function (j) {
      $("waListNumbers").value = "";
      msg.textContent = "اتضاف" + num(j.added) + " رقم · إجمالي القايمة" + num(j.total);
      msg.classList.remove("hidden");
      loadWaLists();
    }).catch(function (err) { toast(errText(err)); });
  }

  function deleteWaList(id) {
    if (!window.confirm("هل تريد حذف القائمة كلها؟ ستُزال الأرقام من القائمة فقط، وليس من المحادثات.")) return;
    api("/api/admin/wa/lists/delete", { id: id }).then(function () {
      toast("اتمسحت القايمة.");
      loadWaLists();
    }).catch(function (err) { toast(errText(err)); });
  }

  function sendToList(id) {
    showWaSeg("send");
    var aud = $("waSendAud");
    if (aud) aud.value = "list";
    loadWaLists();
    setTimeout(function () {
      var sel = $("waSendList");
      if (sel) { sel.classList.remove("hidden"); sel.value = id; }
      loadWaAudienceInfo();
    }, 250);
  }

  /* ---------- نوع الرسالة ---------- */
  function showWaSendMode(which) {
    waMode = which === "free" ? "free" : "tpl";
    Array.prototype.forEach.call(document.querySelectorAll("#waSendMode .ad-seg-btn"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-wamode") === waMode);
    });
    if ($("waFreeCard")) $("waFreeCard").style.display = waMode === "free" ? "" : "none";
    var tplCard = $("waSendTpl") ? $("waSendTpl").closest(".ad-card") : null;
    if (tplCard) tplCard.style.display = waMode === "free" ? "none" : "";
    var btn = $("waSendGo");
    if (btn) btn.textContent = waMode === "free" ? "أرسل الرسالة الحرة" : "أرسل القالب";
    if ($("waModeNote")) {
      $("waModeNote").textContent = waMode === "free"
        ? "الرسالة الحرة تصل فقط لمن تحدّث معك خلال آخر ٢٤ ساعة. ومن كان خارج المدة يلزمه قالب."
        : "الإعلانات والتسويق تتطلب قالبًا معتمدًا من ميتا. الرسالة الحرة مسموحة فقط لمن تحدّث معك خلال آخر ٢٤ ساعة.";
    }
    paintWaSendPreview();
  }

  function currentAudience() {
    var sel = $("waSendAud");
    if (sel && sel.value === "list") {
      var lid = $("waSendList") ? $("waSendList").value : "";
      return lid ? ("list:" + lid) : "all";
    }
    var tag = String($("waSendTag").value || "").trim();
    if (tag) return "tag:" + tag;
    return String((sel && sel.value) || "all");
  }

  /* ---------- تفاصيل عملية ---------- */
  function openWaBcDetail(id) {
    if (!id) return;
    $("waBcSheet").classList.remove("hidden");
    $("waBcTargets").innerHTML = '<p class="ad-note">بنجيب التفاصيل…</p>';
    api("/api/admin/wa/broadcast/detail?id=" + encodeURIComponent(id)).then(function (j) {
      var b = (j && j.broadcast) || {};
      var list = (j && j.targets) || [];
      $("waBcWho").textContent = String(b.template === "freetext" ? "رسالة حرة" : (b.template || "")) + " ·" + String(b.audience || "");
      $("waBcState").textContent = num(b.sent) + " اتبعت ·" + num(b.failed) + " فشل · من" + num(b.total);
      $("waBcState").className = "ad-wa-state" + (String(b.status) === "done" ? "read" : "new");
      $("waBcTargets").innerHTML = list.length ? list.map(function (t) {
        var st = String(t.status || "");
        var cls = st === "sent" ? "on" : (st === "failed" ? "bad" : "warn");
        return '<div class="ad-wa-bub in">' +
          '<div class="ad-wa-bub-head"><span dir="ltr">' + esc(t.phone) + "</span> ·" + esc(timeText(t.ts)) + "</div>" +
          '<span class="ad-badge ' + cls + '">' + esc(st === "sent" ? "اتبعت" : st === "failed" ? "فشل" : "اتخطى") + "</span>" +
          (t.error ? ' <span class="ad-wa-fail">' + esc(String(t.error).slice(0, 70)) + "</span>" : "") +
          "</div>";
      }).join("") : '<p class="ad-note">لا توجد أرقام في هذه العملية.</p>';
    }).catch(function (err) {
      $("waBcTargets").innerHTML = '<p class="ad-note">' + esc(errText(err)) + "</p>";
    });
  }


  /* ---------- محادثة جديدة ---------- */
  function openWaNewChat() {
    $("waNewSheet").classList.remove("hidden");
    $("waNewMsg").classList.add("hidden");
    $("waNewPhone").value = "";
    $("waNewName").value = "";
    if ($("waNewParamsTxt")) $("waNewParamsTxt").value = "";
    if ($("waNewTplName") && !$("waNewTplName").value) $("waNewTplName").value = "wanees_greeting";
    if ($("waNewLang")) $("waNewLang").value = "ar";
  }

  function paintWaNewTpl() {
    var sel = $("waNewTpl");
    if (!sel) return;
    var list = approvedTpls();
    var greet = $("waNewGreeting");
    if (!list.length) {
      sel.innerHTML = '<option value="">لا يوجد قالب معتمد</option>';
      $("waNewParams").innerHTML = "";
      $("waNewPreview").textContent = "لا يوجد قالب معتمد — نقدّم قوالب الترحيب لميتا للمراجعة، وعند الموافقة أرسل منها: «مرحبا بك في خدمة عملاء ونيس كيف يمكنني مساعدتك اليوم ؟» أو «مرحبا بك».";
      if (greet) greet.classList.remove("hidden");
      autoGreetingTpl();
      return;
    }
    if (greet) greet.classList.add("hidden");
    sel.innerHTML = list.map(function (t) {
      return '<option value="' + esc(t.name) +"|" + esc(t.lang) + '">' + esc(t.name) + " ·" + esc(t.lang) + "</option>";
    }).join("");
    paintWaNewParams();
  }

  function waNewTplObj() {
    var sel = $("waNewTpl");
    if (!sel || !sel.value) return null;
    if (!waTpls.length) return null;
    var parts = String(sel.value).split("|");
    for (var i = 0; i < waTpls.length; i++) {
      if (waTpls[i].name === parts[0] && String(waTpls[i].lang) === parts[1]) return waTpls[i];
    }
    return null;
  }

  function paintWaNewParams() {
    var t = waNewTplObj();
    var wrap = $("waNewParams");
    if (!t) { wrap.innerHTML = ""; return; }
    var n = tplParamCount(t.body);
    var html = "";
    for (var i = 1; i <= n; i++) {
      html += '<input class="ad-input" data-newparam="' + i + '" type="text" maxlength="200" placeholder="{{' + i + '}}">';
    }
    wrap.innerHTML = html;
    Array.prototype.forEach.call(wrap.querySelectorAll("input"), function (inp) {
      inp.addEventListener("input", paintWaNewPreview);
    });
    paintWaNewPreview();
  }

  function paintWaNewPreview() {
    var t = waNewTplObj();
    var box = $("waNewPreview");
    if (!t) { box.textContent = "اختر قالبًا."; return; }
    var vals = [];
    Array.prototype.forEach.call(document.querySelectorAll("#waNewParams input"), function (inp) {
      vals.push(String(inp.value || "").trim());
    });
    var i = 0;
    box.textContent = String(t.body || "").replace(/\{\{\s*\d+\s*\}\}/g, function () {
      var v = vals[i++];
      return v ? v : "…";
    });
  }

  function sendWaNewChat() {
    var msg = $("waNewMsg");
    msg.classList.add("hidden");
    var tplName = String(($("waNewTplName") && $("waNewTplName").value) || "").trim();
    var lang = String(($("waNewLang") && $("waNewLang").value) || "ar").trim() || "ar";
    if (!tplName) { msg.textContent = "اكتب اسم القالب كما هو في واتساب مانجر."; msg.classList.remove("hidden"); return; }
    var phone = String($("waNewPhone").value || "").trim();
    if (!phone) { msg.textContent = "اكتب رقم الموبايل."; msg.classList.remove("hidden"); return; }
    var vals = String(($("waNewParamsTxt") && $("waNewParamsTxt").value) || "").split(",")
      .map(function (x) { return x.trim(); }).filter(function (x) { return x !== ""; });
    var btn = $("waNewGo");
    btn.disabled = true;
    api("/api/admin/wa/newchat", { phone: phone, name: String($("waNewName").value || "").trim(), template: tplName, lang: lang, params: vals }).then(function (j) {
      $("waNewSheet").classList.add("hidden");
      toast("اتبعتت أول رسالة. المحادثة اتفتحت في الصندوق.");
      loadWaList();
      openWaThread(j.phone);
    }).catch(function (err) {
      var code = String((err && err.code) || "");
      msg.textContent = code === "bad_phone" ? "الرقم غير مفهوم. اكتبه 01001234567 أو +201001234567."
        : code === "template_rejected" ? "رفضت ميتا هذا القالب. جرّب قالبًا آخر أو عدّله في مدير واتساب."
        : code === "params_mismatch" ? "عدد قيم المتغيرات غير مطابق للقالب."
        : code === "template_required" ? "العميل مابعتش في آخر ٢٤ ساعة، لازم قالب معتمد."
        : (code && code !== "HTTP 502" ? ("رد ميتا:" + code) : errText(err));
      msg.classList.remove("hidden");
    }).then(function () { btn.disabled = false; });
  }

  var waGreetAsked = false;
  var waTplSyncFailed = false;
  /* نص قالب الترحيب اللي صدام حدده بالحرف — بنقدّمه لميتا مرة واحدة أوتوماتيك */
  function autoGreetingTpl() {
    if (waGreetAsked) return;
    if (waTplSyncFailed) return;
    waGreetAsked = true;
    var msg = $("waNewMsg");
    api("/api/admin/wa/newchat/greeting", {}).then(function (j) {
      if (j && j.existing) return;
      msg.textContent = "اتعملوا قالبين ترحيب — «مرحبا بك في خدمة عملاء ونيس كيف يمكنني مساعدتك اليوم ؟» و«مرحبا بك» — واتبعتوا لميتا للمراجعة.";
      msg.classList.remove("hidden");
      loadWaTemplates(true);
    }).catch(function (err) {
      waGreetAsked = false;
      var m2 = $("waNewMsg");
      if (m2) {
        var code = String((err && err.code) || "");
        m2.textContent = "مقدرتش أقدّم قوالب الترحيب لميتا. رد ميتا:" + (code || errText(err)) + ". حاول الزر أدناه مرة أخرى، وإن تكرر الخطأ نفسه فأرسل هذه الرسالة إلى صدام.";
        m2.classList.remove("hidden");
      }
    });
  }

  function createGreetingTpl() {
    var msg = $("waNewMsg");
    api("/api/admin/wa/newchat/greeting", {}).then(function (j) {
      msg.textContent = j && j.existing
        ? ("القوالب موجودة بالفعل وحالتها:" + tplStatusText(j.status))
        : "اتعملوا قوالب الترحيب واتبعتوا لميتا للمراجعة. أول ما يتوافقوا هيظهروا في القايمة.";
      msg.classList.remove("hidden");
      loadWaTemplates(true);
    }).catch(function (err) {
      msg.textContent = "مقدرتش أعمل القالب. رد ميتا:" + (String((err && err.code) || "") || errText(err));
      msg.classList.remove("hidden");
    });
  }

  function wireWaNewChat() {
    if (!$("waNewChatBtn")) return;
    $("waNewChatBtn").addEventListener("click", openWaNewChat);
    $("waNewCancel").addEventListener("click", function () { $("waNewSheet").classList.add("hidden"); });
    $("waNewGo").addEventListener("click", sendWaNewChat);
    Array.prototype.forEach.call(document.querySelectorAll("#waNewQuick [data-tpl]"), function (b) {
      b.addEventListener("click", function () {
        var n = b.getAttribute("data-tpl");
        if ($("waNewTplName")) $("waNewTplName").value = n;
        if ($("waNewLang")) $("waNewLang").value = n.indexOf("_en") > 0 ? "en" : "ar";
      });
    });
    if ($("waNewGreeting")) $("waNewGreeting").addEventListener("click", createGreetingTpl);
  }

  function wireWaSend() {
    if (!$("waSeg")) return;
    $("waSeg").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".ad-seg-btn") : null;
      if (!b) return;
      showWaSeg(b.getAttribute("data-waseg"));
    });
    $("waTplRefresh").addEventListener("click", function () { loadWaTemplates(true); });
    $("waTplCreate").addEventListener("click", createWaTemplate);
    Array.prototype.forEach.call(document.querySelectorAll("#waTplCat .ad-dur"), function (b) {
      b.addEventListener("click", function () {
        waTplCat = String(b.getAttribute("data-cat") || "UTILITY");
        Array.prototype.forEach.call(document.querySelectorAll("#waTplCat .ad-dur"), function (x) {
          x.classList.toggle("on", x === b);
        });
      });
    });
    $("waCapSave").addEventListener("click", saveWaCap);
    $("waSendTpl").addEventListener("change", function () { paintWaSendParams(); });
    $("waSendAud").addEventListener("change", loadWaAudienceInfo);
    $("waSendTag").addEventListener("input", loadWaAudienceInfo);
    $("waSendGo").addEventListener("click", sendBroadcast);
    $("waTagSave").addEventListener("click", saveWaTag);
    if ($("waQuickAdd")) $("waQuickAdd").addEventListener("click", quickAddToList);
    if ($("waListSearch")) {
      $("waListSearch").addEventListener("input", function () {
        if (waListSearchTimer) clearTimeout(waListSearchTimer);
        waListSearchTimer = setTimeout(searchWaListItems, 250);
      });
      $("waListSearchBox").addEventListener("click", function (e) {
        var row = e.target && e.target.closest ? e.target.closest("[data-phone]") : null;
        if (!row) return;
        var ph = row.getAttribute("data-phone");
        if (ph) openWaThread(ph);
      });
    }
    if ($("waBulkAdd")) $("waBulkAdd").addEventListener("click", bulkAddToList);
    if ($("waIgnoreBtn")) $("waIgnoreBtn").addEventListener("click", function () {
      var ig = (waOpen && waOpen.ignored_until) ? Number(waOpen.ignored_until) : 0;
      if (ig === -1 || ig > Date.now()) { setWaIgnore(0); return; }
      $("waIgnorePick").classList.toggle("hidden");
    });
    if ($("waBlockBtn")) $("waBlockBtn").addEventListener("click", toggleWaBlock);
    Array.prototype.forEach.call(document.querySelectorAll("#waIgnorePick [data-ign]"), function (b) {
      b.addEventListener("click", function () { setWaIgnore(Number(b.getAttribute("data-ign"))); });
    });
    if ($("waSaveClient")) $("waSaveClient").addEventListener("click", saveClient);
    Array.prototype.forEach.call(document.querySelectorAll("#waCatRow [data-wacat]"), function (b) {
      b.addEventListener("click", function () { addWaCat(b.getAttribute("data-wacat")); });
    });
    $("waListCreate").addEventListener("click", createWaList);
    $("waListAdd").addEventListener("click", addWaListNumbers);
    $("waListsBox").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button[data-listact]") : null;
      if (!b) return;
      var row = b.closest(".ad-wa-row");
      var id = row ? row.getAttribute("data-list") : "";
      if (!id) return;
      if (b.getAttribute("data-listact") === "del") deleteWaList(id);
      else sendToList(id);
    });
    $("waSendMode").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".ad-seg-btn") : null;
      if (!b) return;
      showWaSendMode(b.getAttribute("data-wamode"));
    });
    $("waFreeText").addEventListener("input", paintWaSendPreview);
    $("waSendAud").addEventListener("change", function () {
      var isList = $("waSendAud").value === "list";
      if ($("waSendList")) $("waSendList").classList.toggle("hidden", !isList);
      if (isList) loadWaLists();
      loadWaAudienceInfo();
    });
    $("waSendList").addEventListener("change", loadWaAudienceInfo);
    $("waBcList").addEventListener("click", function (e) {
      var row = e.target.closest ? e.target.closest(".ad-wa-row") : null;
      if (!row) return;
      openWaBcDetail(row.getAttribute("data-bc"));
    });
    $("waBcBack").addEventListener("click", function () { $("waBcSheet").classList.add("hidden"); });
  }

  /* ---------- رسالة صغيرة ---------- */
  var toastTimer = null;
  function toast(text) {
    var el = $("adToast");
    if (!el) {
      el = document.createElement("div");
      el.id = "adToast";
      el.className = "ad-toast";
      document.body.appendChild(el);
    }
    el.textContent = text || "";
    el.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("on"); }, 2200);
  }

  function boot() {
    var bd = $("adBuild");
    if (bd) bd.textContent = "نسخة" + String(BUILD).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[Number(d)]; });
    /* ١٢٦: زرار البصمة بيظهر بس لو المتصفح بيدعمها */
    var pkBtn = $("adPasskey");
    if (pkBtn) pkBtn.classList.toggle("hidden", !passkeyOk());
    if (!appSession()) {
      showGate(passkeyOk()
        ? "ادخل بكلمة المرور أو بالبصمة، أو افتح التطبيق وسجّل الدخول ثم ارجع هنا."
        : "ادخل بكلمة المرور، أو افتح التطبيق وسجّل الدخول ثم ارجع إلى هذه الصفحة.");
      /* ١٢٧: نشوف فيه كلمة سر متحددة ولا لأ */
      pwReady = true;
      pwInit();
      return;
    }
    openPanel();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { wire(); boot(); });
  } else {
    wire();
    boot();
  }
})();
