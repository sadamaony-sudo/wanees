/* ============================================================
   Wanees · غرفة التحكم
   ------------------------------------------------------------
   صفحة لوحدها (admin.html) لصاحب التطبيق: يدوّر على حساب،
   يفعّله شهر أو ٣ شهور أو يلغي، ويشوف المشتركين والأرقام.

   الحماية الحقيقية على السيرفر. اللي هنا واجهة بس.
   ============================================================ */
(function () {
  "use strict";

  /* ==========================================================
     كل مسارات السيرفر في المكان الواحد ده.
     السيرفر لسه بيظبط الأسماء النهائية — لما توصل، بنغيّر
     القيم اللي تحت وبس. مفيش أي مسار مكتوب في أي مكان تاني.
     ========================================================== */
  var CFG = {
    owner: "sadamaony@gmail.com",
    api: {
      googleAuth: "/api/auth/google",          /* POST {id_token} → {token, expires_at, user} */
      stats: "/api/admin/stats",               /* GET → {users, linked, vip, chat_today, day} */
      users: "/api/admin/users",               /* GET ?q= → {ok, users:[{id,email,name,code,vip,vip_until,created,banned}]} */
      vip: "/api/admin/users/:id/vip",         /* POST {days} → 0 إلغاء، -1 دايم */
      vips: "/api/admin/vips"                  /* GET → {ok, count, vips:[{id,email,name,vip_until,active}]} */
    },
    plans: { m: 30, q: 90, cancel: 0 }
  };

  var KEY = "wanees_admin";
  var BUILD = "63";
  var found = null;                            /* الحساب اللي في نتيجة البحث */

  function $(id) { return document.getElementById(id); }
  function backend() {
    return (window.WANEES_CONFIG && window.WANEES_CONFIG.backend) || "";
  }
  function clientId() {
    return (window.WANEES_CONFIG && window.WANEES_CONFIG.googleClientId) || "";
  }

  /* ---------- الجلسة ---------- */
  function session() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!s || !s.token) return null;
      if (s.expires_at && Number(s.expires_at) < Date.now()) return null;
      return s;
    } catch (e) { return null; }
  }
  function saveSession(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }
  function clearSession() {
    try { localStorage.removeItem(KEY); } catch (e) {}
  }

  /* ---------- نداءات ---------- */
  function api(path, body, method) {
    var base = backend();
    if (!base) return Promise.reject(new Error("no-backend"));
    var s = session();
    var opts = { method: method || (body ? "POST" : "GET"), headers: {} };
    if (s && s.token) opts.headers.Authorization = "Bearer " + s.token;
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
    if (st === 401) return "خلص وقت الدخول. اعمل دخول تاني.";
    if (st === 403) return "مش مسموح.";
    if (st === 404 || st === 501) return "الخدمة دي لسه مش متظبطة على السيرفر.";
    if (st === 429) return "عملت حاجات كتير ورا بعض. استنى شوية وجرّب.";
    if (code === "no-backend") return "مفيش سيرفر متظبط.";
    return "حصلت مشكلة. جرّب تاني.";
  }

  /* ---------- دخول جوجل ---------- */
  function randomStr(n) {
    var a = new Uint8Array(n);
    try { window.crypto.getRandomValues(a); } catch (e) {}
    var out = "";
    for (var i = 0; i < a.length; i++) out += ("0" + (a[i] % 36).toString(36)).slice(-1);
    return out || String(Math.random()).slice(2, 2 + n);
  }

  /* جوجل مسجّل عليها عنوان التطبيق بس (/wanees/)، مش admin.html.
     فبنروح بيه، والتطبيق نفسه بيرجّعنا هنا بالتوكن (admin_return). */
  function appRoot() {
    var p = location.pathname.replace(/[^/]*$/i, "");
    if (p.slice(-1) !== "/") p += "/";
    return location.origin + p;
  }

  function googleUrl() {
    var cid = clientId();
    if (!cid) return "";
    var state = randomStr(16), nonce = randomStr(16);
    try {
      sessionStorage.setItem("wanees_admin_state", state);
      sessionStorage.setItem("wanees_admin_nonce", nonce);
      localStorage.setItem("admin_return", "1");
    } catch (e) {}
    var redirect = appRoot();
    var q = [
      "client_id=" + encodeURIComponent(cid),
      "redirect_uri=" + encodeURIComponent(redirect),
      "response_type=id_token",
      "scope=" + encodeURIComponent("openid email profile"),
      "nonce=" + encodeURIComponent(nonce),
      "state=" + encodeURIComponent(state),
      "prompt=select_account"
    ];
    return "https://accounts.google.com/o/oauth2/v2/auth?" + q.join("&");
  }

  function gateMsg(t) {
    var el = $("adGateMsg");
    if (el) el.textContent = t || "";
  }

  function readHash() {
    var h = String(location.hash || "").replace(/^#/, "");
    if (!h || h.indexOf("id_token=") < 0) return false;
    var parts = {}, list = h.split("&");
    for (var i = 0; i < list.length; i++) {
      var kv = list[i].split("=");
      if (!kv[0]) continue;
      parts[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || "");
    }
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    if (parts.error) { gateMsg("الدخول اتلغى."); return true; }
    var want = "";
    try { want = sessionStorage.getItem("wanees_admin_state") || ""; } catch (e) {}
    if (want && parts.state && want !== parts.state) {
      gateMsg("الدخول مش مظبوط. جرّب تاني.");
      return true;
    }
    if (!parts.id_token) { gateMsg("الدخول مكتملش. جرّب تاني."); return true; }
    signIn(parts.id_token);
    return true;
  }

  function signIn(idToken) {
    gateMsg("");
    var btn = $("adGoogle");
    if (btn) { btn.disabled = true; btn.textContent = "بندخّلك..."; }
    api(CFG.api.googleAuth, { id_token: idToken }).then(function (s) {
      var email = String((s && s.user && s.user.email) || "").toLowerCase();
      if (email !== CFG.owner.toLowerCase()) {
        clearSession();
        gateMsg("مش مسموح. الصفحة دي لحساب صاحب التطبيق بس.");
        return;
      }
      saveSession({
        token: s.token,
        expires_at: s.expires_at || 0,
        email: email,
        name: (s.user && s.user.name) || ""
      });
      openPanel();
    }).catch(function (err) {
      gateMsg(errText(err));
    }).then(function () {
      if (btn) { btn.disabled = false; btn.textContent = "الدخول بحساب جوجل"; }
    });
  }

  /* ---------- اللوحة ---------- */
  function openPanel() {
    $("adGate").classList.add("hidden");
    $("adMain").classList.remove("hidden");
    $("adOut").classList.remove("hidden");
    loadStats();
    loadSubs();
  }

  function closePanel() {
    clearSession();
    $("adMain").classList.add("hidden");
    $("adGate").classList.remove("hidden");
    $("adOut").classList.add("hidden");
    gateMsg("");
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

  function loadStats() {
    api(CFG.api.stats).then(function (j) {
      $("stUsers").textContent = num(j.users != null ? j.users : j.total);
      $("stLinked").textContent = num(j.linked != null ? j.linked : j.google);
      $("stVip").textContent = num(j.vip != null ? j.vip : j.subscribers);
    }).catch(function (err) {
      $("stUsers").textContent = "—";
      $("stLinked").textContent = "—";
      $("stVip").textContent = "—";
      if (err && (err.status === 401)) closePanel();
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
      if (err && err.status === 401) closePanel();
    }).then(function () {
      if (btn) btn.disabled = false;
    });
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
      if (err && err.status === 401) closePanel();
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
      if (err && err.status === 401) closePanel();
    });
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  /* ---------- الإقلاع ---------- */
  function boot() {
    var bd = $("adBuild");
    if (bd) bd.textContent = "نسخة ٦٣";
    var s = session();
    if (s) {
      if (String(s.email || "").toLowerCase() !== CFG.owner.toLowerCase()) {
        clearSession();
        gateMsg("مش مسموح. الصفحة دي لحساب صاحب التطبيق بس.");
        return;
      }
      openPanel();
      return;
    }
    if (readHash()) return;
  }

  /* نفس الربط لازم يتعمل لو الدخول جاي من الجلسة */
  function wire() {
    var g = $("adGoogle");
    if (g) g.addEventListener("click", function () {
      var url = googleUrl();
      if (!url) { gateMsg("الربط بجوجل مش متظبط."); return; }
      location.href = url;
    });
    $("adOut").addEventListener("click", closePanel);
    $("adFind").addEventListener("click", find);
    $("adQ").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); find(); }
    });
    document.querySelectorAll(".ad-btn.act").forEach(function (b) {
      b.addEventListener("click", function () { act(b.getAttribute("data-plan")); });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { wire(); boot(); });
  } else {
    wire();
    boot();
  }
})();
