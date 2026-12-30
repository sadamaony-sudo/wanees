/* ============================================================
   Wanees · غرفة التحكم
   ------------------------------------------------------------
   صفحة لوحدها (admin.html) لصاحب التطبيق: يدوّر على حساب،
   يفعّله شهر أو ٣ شهور أو يلغي، ويشوف المشتركين والأرقام.

   الدخول: مفيش OAuth هنا خالص. بناخد جلسة التطبيق نفسها
   (نفس الـorigin، فالـlocalStorage مشترك). لو مفيش جلسة،
   بنقول للمستخدم يفتح التطبيق ويسجّل دخول الأول.
   الحماية الحقيقية على السيرفر.
   ============================================================ */
(function () {
  "use strict";

  /* ==========================================================
     كل مسارات السيرفر في المكان الواحد ده.
     ========================================================== */
  var CFG = {
    api: {
      stats: "/api/admin/stats",               /* GET → {users, linked, vip, chat_today, day} */
      users: "/api/admin/users",               /* GET ?q= → {ok, users:[{id,email,name,code,vip,vip_until,created,banned}]} */
      vip: "/api/admin/users/:id/vip",         /* POST {days} → 0 إلغاء، -1 دايم */
      vips: "/api/admin/vips"                  /* GET → {ok, count, vips:[{id,email,name,vip_until,active}]} */
    },
    plans: { m: 30, q: 90, cancel: 0 },
    sessionKey: "wanees_session",
    appPath: "./"
  };

  var BUILD = "67";
  var found = null;                            /* الحساب اللي في نتيجة البحث */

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
    if (!base) return Promise.reject(new Error("no-backend"));
    var s = appSession();
    if (!s) {
      var e0 = new Error("no-session");
      e0.status = 401;
      return Promise.reject(e0);
    }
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
        if (!res.ok) {
          var err = new Error(j.error || ("HTTP " + res.status));
          err.status = res.status;
          err.code = j.error || "";
          throw err;
        }
        return j;
      });
    });
  }

  function errText(err) {
    var st = err && err.status;
    var code = String((err && (err.code || err.message)) || "");
    if (st === 401) return "محتاج تسجّل دخول في التطبيق الأول.";
    if (st === 403) return "مش مسموح. الصفحة دي لحساب صاحب التطبيق بس.";
    if (st === 404 || st === 501) return "الخدمة دي لسه مش متظبطة على السيرفر.";
    if (st === 429) return "عملت حاجات كتير ورا بعض. استنى شوية وجرّب.";
    if (code === "no-backend") return "مفيش سيرفر متظبط.";
    return "حصلت مشكلة. جرّب تاني.";
  }

  /* ---------- البوابة ---------- */
  function showGate(msg) {
    $("adMain").classList.add("hidden");
    $("adOut").classList.add("hidden");
    $("adGate").classList.remove("hidden");
    var el = $("adGateMsg");
    if (el) el.textContent = msg || "";
  }

  function openPanel() {
    $("adGate").classList.add("hidden");
    $("adMain").classList.remove("hidden");
    $("adOut").classList.remove("hidden");
    loadStats();
    loadSubs();
  }

  function num(v) {
    try { return new Intl.NumberFormat("ar-EG").format(Number(v) || 0); } catch (e) { return String(v || 0); }
  }

  function dateText(ms) {
    var n = Number(ms) || 0;
    if (!n) return "—";
    try {
      return new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "long", year: "numeric" }).format(new Date(n));
    } catch (e) { return new Date(n).toLocaleDateString(); }
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  /* ---------- الأرقام ---------- */
  function loadStats() {
    api(CFG.api.stats).then(function (j) {
      $("stUsers").textContent = num(j.users != null ? j.users : j.total);
      $("stLinked").textContent = num(j.linked != null ? j.linked : j.google);
      $("stVip").textContent = num(j.vip != null ? j.vip : j.subscribers);
    }).catch(function (err) {
      $("stUsers").textContent = "—";
      $("stLinked").textContent = "—";
      $("stVip").textContent = "—";
      if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
    });
  }

  /* شكل الحساب ممكن ييجي بأسماء مختلفة — بنوحّده هنا */
  function pickUser(u) {
    if (!u) return null;
    return {
      id: String(u.id || u.user_id || u.uid || ""),
      name: String(u.name || u.app_name || u.username || ""),
      email: String(u.email || ""),
      code: String(u.code || u.invite_code || u.permanent_code || ""),
      vip: !!(u.vip || u.is_vip),
      until: Number(u.vip_until || u.until || 0) || 0,
      raw: u
    };
  }

  function paintUser(u) {
    found = u;
    if (!u) { $("adResult").classList.add("hidden"); return; }
    $("adResult").classList.remove("hidden");
    $("adActMsg").textContent = "";
    $("adName").textContent = u.name || "بدون اسم";
    $("adEmail").textContent = u.email || "—";
    $("adCode").textContent = u.code || "—";
    $("adId").textContent = u.id || "—";
    var badge = $("adBadge");
    badge.textContent = u.vip ? "مشترك" : "عادي";
    badge.classList.toggle("on", !!u.vip);
    $("adUntil").textContent = u.vip ? (u.until ? ("لحد " + dateText(u.until)) : "بلا نهاية") : "—";
  }

  /* أكتر من نتيجة: قايمة صغيرة يختار منها */
  function paintHits(list) {
    var box = $("adHits");
    if (!box) return;
    if (!list || !list.length) { box.innerHTML = ""; box.classList.add("hidden"); return; }
    box.classList.remove("hidden");
    box.innerHTML = list.slice(0, 12).map(function (u, i) {
      return '<button class="ad-hit" type="button" data-i="' + i + '">' +
        "<b>" + esc(u.name || "بدون اسم") + "</b>" +
        "<span>" + esc(u.email || u.code || u.id) + "</span>" +
        (u.vip ? '<i class="ad-badge on">مشترك</i>' : "") +
        "</button>";
    }).join("");
    Array.prototype.forEach.call(box.querySelectorAll(".ad-hit"), function (b2) {
      b2.addEventListener("click", function () {
        var idx = Number(b2.getAttribute("data-i")) || 0;
        paintUser(list[idx]);
        paintHits([]);
      });
    });
  }

  function find() {
    var q = String(($("adQ").value || "")).trim();
    var msg = $("adSearchMsg");
    msg.textContent = "";
    paintHits([]);
    if (!q) { msg.textContent = "اكتب إيميل أو كود أو معرّف."; return; }
    var btn = $("adFind");
    if (btn) btn.disabled = true;
    api(CFG.api.users + "?q=" + encodeURIComponent(q)).then(function (j) {
      var list = (j && j.users) || (Array.isArray(j) ? j : []);
      list = list.map(pickUser).filter(Boolean);
      if (!list.length) {
        paintUser(null);
        msg.textContent = "مفيش حساب بالبيانات دي.";
        return;
      }
      if (list.length === 1) { paintUser(list[0]); return; }
      paintUser(null);
      paintHits(list);
    }).catch(function (err) {
      paintUser(null);
      msg.textContent = errText(err);
      if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
    }).then(function () {
      if (btn) btn.disabled = false;
    });
  }

  function act(plan) {
    if (!found || !found.id) return;
    var ok = $("adActMsg");
    ok.textContent = "";
    var btns = document.querySelectorAll(".ad-btn.act");
    Array.prototype.forEach.call(btns, function (b) { b.disabled = true; });
    var days = CFG.plans[plan];
    if (days == null) days = 0;
    var path = CFG.api.vip.replace(":id", encodeURIComponent(found.id));
    api(path, { days: days }).then(function () {
      /* بنقرا الحساب تاني بدل ما نفترض شكل الرد */
      return api(CFG.api.users + "?q=" + encodeURIComponent(found.id)).then(function (j) {
        var list = ((j && j.users) || []).map(pickUser).filter(Boolean);
        var u = list[0] || null;
        if (u) paintUser(u);
        else if (plan === "cancel") { found.vip = false; found.until = 0; paintUser(found); }
        ok.textContent = plan === "cancel"
          ? "اتلغى."
          : (u && u.until ? ("اتفعّل لحد " + dateText(u.until)) : "اتفعّل.");
      });
    }).then(function () {
      loadStats();
      loadSubs();
    }).catch(function (err) {
      ok.textContent = errText(err);
      if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
    }).then(function () {
      Array.prototype.forEach.call(btns, function (b) { b.disabled = false; });
    });
  }

  function loadSubs() {
    var box = $("adSubs");
    if (!box) return;
    api(CFG.api.vips).then(function (j) {
      var list = Array.isArray(j) ? j : (j.vips || j.users || []);
      if (!list.length) { box.innerHTML = '<p class="ad-note">مفيش مشتركين لحد دلوقتي.</p>'; return; }
      var users = list.map(pickUser).filter(Boolean);
      users.sort(function (a, b) { return (b.until || 0) - (a.until || 0); });
      box.innerHTML = users.map(function (u) {
        return '<div class="ad-sub">' +
          '<div class="ad-sub-l"><b>' + esc(u.name || "بدون اسم") + "</b>" +
          "<span>" + esc(u.email || u.code || u.id || "") + "</span></div>" +
          '<div class="ad-sub-r">' + (u.until ? esc(dateText(u.until)) : "بلا نهاية") + "</div>" +
          "</div>";
      }).join("");
    }).catch(function (err) {
      box.innerHTML = '<p class="ad-note">' + esc(errText(err)) + "</p>";
      if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
    });
  }

  /* ---------- الإقلاع ---------- */
  function wire() {
    $("adFind").addEventListener("click", find);
    $("adQ").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); find(); }
    });
    document.querySelectorAll(".ad-btn.act").forEach(function (b) {
      b.addEventListener("click", function () { act(b.getAttribute("data-plan")); });
    });
    var out = $("adOut");
    if (out) out.addEventListener("click", function () {
      showGate("اقفل الصفحة دي وارجع للتطبيق.");
    });
  }

  function boot() {
    var bd = $("adBuild");
    if (bd) bd.textContent = "نسخة ٦٧";
    var link = $("adOpenApp");
    if (link) link.setAttribute("href", CFG.appPath);
    if (!appSession()) {
      showGate("افتح التطبيق وسجّل دخول بحسابك الأول، وبعدها ارجع للصفحة دي.");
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
