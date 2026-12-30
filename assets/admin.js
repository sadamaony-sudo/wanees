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
     (اللي عليه * لسه مستني تأكيد الاسم النهائي من السيرفر)
     ========================================================== */
  var CFG = {
    api: {
      stats: "/api/admin/stats",                 /* GET → {total, active, inactive, vip, banned, new_7d} */
      users: "/api/admin/users",                 /* GET ?q=&filter= → {ok, users:[...]} */
      vip: "/api/admin/users/:id/vip",           /* POST {days} → 30 / 90 / 0 إلغاء / -1 بلا نهاية */
      ban: "/api/admin/users/:id/ban",           /* POST من غير body */
      unban: "/api/admin/users/:id/unban",       /* POST من غير body */
      reports: "/api/admin/reports",             /* GET ?status= → {ok, reports:[...]} */
      resolve: "/api/admin/reports/:id/resolve"  /* POST → {ok} */
    },
    plans: { m: 30, q: 90, forever: -1, cancel: 0 },
    sessionKey: "wanees_session",
    appPath: "./"
  };

  var BUILD = "72";
  var users = [];            /* آخر قايمة اتجابت */
  var filter = "all";
  var query = "";
  var reportsN = 0;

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
        if (!res.ok) throw { status: res.status, code: j.error || ("HTTP " + res.status) };
        return j;
      });
    });
  }

  function errText(err) {
    var st = err && err.status;
    var code = String((err && err.code) || "");
    if (st === 401) return "محتاج تسجّل دخول في التطبيق الأول.";
    if (st === 403) return "مش مسموح. الصفحة دي لحساب صاحب التطبيق بس.";
    if (st === 404 || st === 501) return "الخدمة دي لسه مش متظبطة على السيرفر.";
    if (st === 429) return "عملت حاجات كتير ورا بعض. استنى شوية وجرّب.";
    if (code === "no-backend") return "مفيش سيرفر متظبط.";
    return "حصلت مشكلة. جرّب تاني.";
  }

  /* ---------- أدوات ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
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

  function pickUser(u) {
    if (!u) return null;
    var provider = String(u.provider || "");
    if (!provider) provider = u.guest ? "guest" : (u.email ? "google" : "");
    return {
      id: String(u.id || u.user_id || u.uid || ""),
      name: String(u.name || u.app_name || u.username || ""),
      email: String(u.email || ""),
      code: String(u.code || u.invite_code || ""),
      provider: provider,
      created: ts(u.created_at != null ? u.created_at : u.created),
      lastSeen: ts(u.last_seen != null ? u.last_seen : u.lastSeen),
      active: u.active === undefined ? true : !!u.active,
      vip: !!u.vip,
      until: ts(u.vip_until),
      banned: !!u.banned,
      chatUsed: (u.chat_used == null ? null : Number(u.chat_used))
    };
  }

  /* ---------- البوابة ---------- */
  function showGate(msg) {
    $("adMain").classList.add("hidden");
    $("adRefresh").classList.add("hidden");
    $("adGate").classList.remove("hidden");
    var el = $("adGateMsg");
    if (el) el.textContent = msg || "";
  }

  function openPanel() {
    $("adGate").classList.add("hidden");
    $("adMain").classList.remove("hidden");
    $("adRefresh").classList.remove("hidden");
    loadStats();
    loadUsers();
    loadReports();
  }

  /* ---------- التابات ---------- */
  function showTab(which) {
    var acc = which !== "reports";
    $("tabAccounts").classList.toggle("on", acc);
    $("tabReports").classList.toggle("on", !acc);
    $("paneAccounts").classList.toggle("hidden", !acc);
    $("paneReports").classList.toggle("hidden", acc);
  }

  /* ---------- الأرقام ---------- */
  function loadStats() {
    api(CFG.api.stats).then(function (j) {
      $("stTotal").textContent = num(j.total != null ? j.total : j.users);
      $("stActive").textContent = num(j.active);
      $("stInactive").textContent = num(j.inactive);
      $("stVip").textContent = num(j.vip);
      $("stBanned").textContent = num(j.banned);
      $("stNew").textContent = num(j.new_7d != null ? j.new_7d : j.new7);
    }).catch(function (err) {
      ["stTotal", "stActive", "stInactive", "stVip", "stBanned", "stNew"].forEach(function (id) {
        $(id).textContent = "—";
      });
      if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
    });
  }

  /* ---------- الحسابات ---------- */
  function loadUsers() {
    var box = $("adUsers");
    if (!box) return;
    var url = CFG.api.users + "?q=" + encodeURIComponent(query) + "&filter=" + encodeURIComponent(filter) + "&limit=200&offset=0";
    api(url).then(function (j) {
      var list = (j && j.users) || (Array.isArray(j) ? j : []);
      users = list.map(pickUser).filter(Boolean);
      paintUsers();
      /* لو السيرفر عنده أكتر من اللي وصّلناه، بنقولها صريح بدل ما نقطع بصمت */
      var total = Number(j && (j.total != null ? j.total : j.count));
      var msg = $("adListMsg");
      if (isFinite(total) && total > users.length) {
        msg.textContent = "في " + num(total - users.length) + " حساب كمان مش ظاهرين. استخدم البحث أو الفلاتر.";
        msg.classList.remove("hidden");
      } else {
        msg.textContent = "";
      }
    }).catch(function (err) {
      box.innerHTML = '<p class="ad-note">' + esc(errText(err)) + "</p>";
      if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
    });
  }

  function matchFilter(u) {
    if (filter === "active") return u.active && !u.banned;
    if (filter === "inactive") return !u.active;
    if (filter === "vip") return u.vip;
    if (filter === "banned") return u.banned;
    return true;
  }

  function paintUsers() {
    var box = $("adUsers");
    if (!box) return;
    var list = users.filter(matchFilter);
    if (!list.length) {
      box.innerHTML = '<p class="ad-note">مفيش حسابات بالفلتر ده.</p>';
      return;
    }
    box.innerHTML = list.map(function (u) {
      var badges = "";
      if (u.banned) badges += '<span class="ad-badge bad">محظور</span>';
      if (u.vip) badges += '<span class="ad-badge on">VIP</span>';
      if (!u.active && !u.banned) badges += '<span class="ad-badge">غير نشط</span>';
      var prov = u.provider === "google" ? "جوجل" : (u.provider === "guest" ? "ضيف" : "—");
      var vipLine = u.vip ? (u.until ? ("لحد " + dateText(u.until)) : "بلا نهاية") : "—";
      return '<div class="ad-user" data-id="' + esc(u.id) + '" data-banned="' + (u.banned ? "1" : "0") + '">' +
        '<div class="ad-user-top"><b>' + esc(u.name || "بدون اسم") + "</b>" +
          '<span class="ad-badges">' + badges + "</span></div>" +
        '<div class="ad-user-mail">' + esc(u.email || u.code || u.id || "—") + "</div>" +
        '<div class="ad-meta">' +
          "<span>الدخول: <i>" + esc(prov) + "</i></span>" +
          "<span>سجّل: <i>" + esc(dateText(u.created)) + "</i></span>" +
          "<span>آخر دخول: <i>" + esc(timeText(u.lastSeen)) + "</i></span>" +
          "<span>رسايل النهاردة: <i>" + (u.chatUsed == null ? "—" : num(u.chatUsed)) + "</i></span>" +
          "<span>VIP: <i>" + esc(vipLine) + "</i></span>" +
        "</div>" +
        '<div class="ad-acts">' +
          '<button class="ad-btn gold small" data-act="forever" type="button">VIP بلا نهاية</button>' +
          '<button class="ad-btn small" data-act="30" type="button">VIP ٣٠ يوم</button>' +
          '<button class="ad-btn small ' + (u.banned ? "" : "danger") + '" data-act="ban" type="button">' +
            (u.banned ? "فك الحظر" : "حظر") + "</button>" +
        "</div>" +
        "</div>";
    }).join("");
  }

  function actOn(id, act, bannedNow) {
    if (!id) return;
    var path, body, done;
    if (act === "ban") {
      /* الحظر وفك الحظر مسارين منفصلين، من غير body */
      path = (bannedNow ? CFG.api.unban : CFG.api.ban).replace(":id", encodeURIComponent(id));
      return api(path, null, "POST").then(function () {
        loadUsers();
        loadStats();
        return bannedNow ? "اتفك الحظر." : "اتحظر.";
      });
    } else {
      var days = act === "forever" ? CFG.plans.forever : CFG.plans.m;
      path = CFG.api.vip.replace(":id", encodeURIComponent(id));
      body = { days: days };
      done = act === "forever" ? "اتفعّل بلا نهاية." : "اتفعّل ٣٠ يوم.";
    }
    return api(path, body).then(function () {
      return true;
    }).then(function () {
      loadUsers();
      loadStats();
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
  function loadReports() {
    var box = $("adReports");
    if (!box) return;
    api(CFG.api.reports + "?status=open").then(function (j) {
      var list = (j && j.reports) || (Array.isArray(j) ? j : []);
      reportsN = list.length;
      var pill = $("tabReportsN");
      if (pill) {
        pill.textContent = num(reportsN);
        pill.classList.toggle("hidden", !reportsN);
      }
      if (!list.length) {
        box.innerHTML = '<p class="ad-note">مفيش بلاغات.</p>';
        return;
      }
      box.innerHTML = list.map(function (r) {
        var who = r.reported || {};
        var whoName = who.name || r.reported_name || "";
        var whoMail = who.email || r.reported_email || r.reported_id || "";
        var msgs = normMsgs(r.shared_messages || r.messages);
        var msgsHtml = "";
        if (msgs.items.length) {
          msgsHtml = '<details class="ad-msgs"><summary>الرسايل المشتركة (' + num(msgs.items.length) + ")</summary>" +
            msgs.items.slice(-20).map(function (m) {
              var who = m.from === "me" ? "المُبلِّغ" : (m.from === "them" ? "الطرف التاني" : "");
              return '<div class="ad-msg ' + (m.from === "me" ? "me" : "") + '">' +
                (who ? "<b>" + who + ":</b> " : "") + esc(m.text) + "</div>";
            }).join("") + "</details>";
        } else if (msgs.raw) {
          /* السيرفر بيرجّع نص مش JSON صالح: بنعرضه زي ما هو */
          msgsHtml = '<details class="ad-msgs"><summary>الرسايل المشتركة</summary>' +
            '<div class="ad-msg">' + esc(msgs.raw) + "</div></details>";
        }
        return '<div class="ad-rep" data-id="' + esc(r.id || "") + '" data-uid="' + esc(who.id || r.reported_id || "") + '">' +
          '<div class="ad-rep-top"><span class="ad-rep-reason">' + esc(r.reason || "بلاغ") + "</span>" +
            '<span class="ad-rep-time">' + esc(timeText(r.created_at != null ? r.created_at : r.created)) + "</span></div>" +
          (r.details ? '<div class="ad-rep-details">' + esc(r.details) + "</div>" : "") +
          '<div class="ad-rep-who">عن: <b>' + esc(whoName || whoMail || "—") + "</b>" +
            (whoMail && whoName ? " · " + esc(whoMail) : "") + "</div>" +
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

  /* ---------- الربط ---------- */
  function wire() {
    $("tabAccounts").addEventListener("click", function () { showTab("accounts"); });
    $("tabReports").addEventListener("click", function () { showTab("reports"); loadReports(); });

    $("adFind").addEventListener("click", function () {
      query = String($("adQ").value || "").trim();
      loadUsers();
    });
    $("adQ").addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        query = String($("adQ").value || "").trim();
        loadUsers();
      }
    });

    $("adFilters").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".ad-filter") : null;
      if (!b) return;
      filter = b.getAttribute("data-filter") || "all";
      Array.prototype.forEach.call(document.querySelectorAll(".ad-filter"), function (x) {
        x.classList.toggle("on", x === b);
      });
      paintUsers();
    });

    $("adUsers").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button[data-act]") : null;
      if (!b) return;
      var card = b.closest(".ad-user");
      if (!card) return;
      var id = card.getAttribute("data-id");
      var bannedNow = card.getAttribute("data-banned") === "1";
      b.disabled = true;
      actOn(id, b.getAttribute("data-act"), bannedNow).then(function (msg) {
        b.disabled = false;
        if (msg) toast(msg);
      }).catch(function (err) {
        b.disabled = false;
        toast(errText(err));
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
            if (rbox && !rbox.querySelector(".ad-rep")) rbox.innerHTML = '<p class="ad-note">مفيش بلاغات.</p>';
          }
          toast("اتقفل البلاغ.");
        });
      } else {
        p = actOn(uid, "ban", false).then(function () { toast("اتحظر."); });
      }
      p.catch(function (err) {
        toast(errText(err));
        if (err && (err.status === 401 || err.status === 403)) showGate(errText(err));
      }).then(function () { b.disabled = false; });
    });

    $("adRefresh").addEventListener("click", function () {
      loadStats();
      loadUsers();
      loadReports();
    });

    var link = $("adOpenApp");
    if (link) link.setAttribute("href", CFG.appPath);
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
    if (bd) bd.textContent = "نسخة ٧٢";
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
