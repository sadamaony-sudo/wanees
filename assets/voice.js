/* ============================================================
   ونيس · الغرفة الصوتية (٢١٨)
   ------------------------------------------------------------
   ستة أشخاص كحد أقصى، وجودة الصوت تعتمد على سرعة الاتصال.
   السيرفر بيوصل الإشارات بس — مفيش صوت بيعدي عليه.

   العقد:
     POST /api/voice/room/create  → {room_id, max, ws_path, share_text}
     POST /api/voice/room/join    → {room_id, count, max, ws_path} | 409 room_full
     GET  /api/voice/room/status?room=
     WS   /api/voice/ws?room=&token=
   رسائل السوكت: welcome · join · leave · signal · ping/pong · bye · peer_gone
   ============================================================ */
(function () {
  "use strict";

  var MAX = 10;
  var STUN = [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }];

  var S = {
    room: "",
    ws: null,
    me: null,
    peers: {},       /* id → {id, name, state} */
    pcs: {},         /* id → RTCPeerConnection */
    speakerOn: true, /* ٢٣٩: سماعة الغرفة */
    music: { on: false, name: "", by: "", el: null, track: null, sender: null },
    streams: {},     /* id → MediaStream */
    local: null,
    micReady: false,
    micOn: true,
    ping: null,
    retry: 0,
    isOwner: false,
    closing: false
  };

  function $(id) { return document.getElementById(id); }
  function en() {
    try { return window.WaneesI18n && window.WaneesI18n.getLang && window.WaneesI18n.getLang() === "en"; } catch (e) { return false; }
  }
  function T(ar) { return en() ? ar : ar; }

  function backend() {
    var b = (window.WANEES_CONFIG && window.WANEES_CONFIG.backend) || "";
    return String(b).replace(/\/+$/, "");
  }
  function token() {
    try {
      var s = window.SadiqTransport && window.SadiqTransport.getSession();
      return (s && s.token) || "";
    } catch (e) { return ""; }
  }
  function name() {
    try {
      var s = window.SadiqTransport && window.SadiqTransport.getSession();
      var u = (s && (s.user || s.profile)) || {};
      var p = null;
      try { p = JSON.parse(localStorage.getItem("wanees_profile") || "null"); } catch (e) { p = null; }
      return String((p && p.name) || u.name || u.first_name || "عضو");
    } catch (e) { return "عضو"; }
  }

  /* ٢٣٨: اسم وصورة العضو من حسابه — نفس اللي ظاهر بره الغرفة */
  function myPhoto() {
    try {
      var p = JSON.parse(localStorage.getItem("wanees_profile") || "null") || {};
      var pp = JSON.parse(localStorage.getItem("wanees_people") || "null") || {};
      return String((pp && pp.me && pp.me.photo) || p.photo || p.avatar || "");
    } catch (e) { return ""; }
  }

  function msg(text, isErr) {
    var roomView = $("voiceRoom") && !$("voiceRoom").classList.contains("hidden");
    var el = roomView ? $("voiceRoomMsg") : $("voiceMsg");
    var other = roomView ? $("voiceMsg") : $("voiceRoomMsg");
    if (other) { other.textContent = ""; other.classList.add("hidden"); }
    if (!el) return;
    if (text && el.textContent === text && !el.classList.contains("hidden")) return;   /* مش بنكرر نفس السطر */
    if (text) { el.textContent = text; el.classList.toggle("err", !!isErr); el.classList.remove("hidden"); }
    else { el.textContent = ""; el.classList.add("hidden"); }
  }

  function apiPost(path, body) {
    var base = backend();
    if (!base) return Promise.reject({ status: 0, code: "no-backend" });
    return fetch(base + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token() },
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = {};
        try { j = JSON.parse(t) || {}; } catch (e) { j = {}; }
        if (!r.ok) throw { status: r.status, code: String(j.error || j.code || ("HTTP" + r.status)) };
        return j;
      });
    });
  }

  function errText(err) {
    var c = String((err && err.code) || "");
    var st = Number(err && err.status) || 0;
    if (st === 0) return "تعذّر الوصول إلى الخادم. تحقق من الاتصال ثم حاول مرة أخرى.";
    if (st === 0 || c === "no-backend") return "تعذّر الاتصال بالخادم.";
    if (st === 401) return "يجب تسجيل الدخول أولًا.";
    if (c === "room_full") return "الغرفة كاملة — ستة أشخاص بالفعل.";
    if (c === "not_found" || st === 404) return "لا توجد غرفة بهذا الكود.";
    if (st === 429) return "طلبات كثيرة. انتظر قليلًا ثم حاول.";
    return "تعذّر إتمام الطلب (" + (c || st || "خطأ") + ").";
  }

  /* ---------- الشاشة ---------- */
  function openScreen() {
    var s = $("voiceScreen");
    if (!s) return;
    /* ٢٣٦: لو الدخول اتعمل من جوّه الغرفة، نرجع للغرفة بعد الدخول مش للشات */
    try { sessionStorage.setItem("wanees_auth_return", "voice"); } catch (eAR) {}
    /* ٢٣٤: نتذكر إن الغرفة اتفتحت من «الترفيه» عشان نرجع له عند الخروج */
    try { S.fromFun = !!($("funScreen") && $("funScreen").classList.contains("open")); } catch (eF) { S.fromFun = false; }
    try { if (window.homeClose) window.homeClose(); } catch (e) {}
    var others = document.querySelectorAll(".screen.open");
    for (var i = 0; i < others.length; i++) { others[i].classList.remove("open"); others[i].setAttribute("aria-hidden", "true"); }
    s.classList.add("open");
    s.setAttribute("aria-hidden", "false");
    if (!S.room) {
      var k = null;
      try { k = JSON.parse(read(KEEP_KEY) || "null"); } catch (e) { k = null; }
      showJoin();
      if (k && k.room) joinRoom(k.room, true);
    } else { paintName(); paintBg(); paintId(); }
  }

  /* ٢٣٣: إغلاق مضمون — بنشيل كل حاجة ممكن تسيب الشاشة معلّقة فوق الرئيسية */
  function forceClose() {
    var s = $("voiceScreen");
    try { if (sessionStorage.getItem("wanees_auth_return") === "voice") sessionStorage.removeItem("wanees_auth_return"); } catch (eAR2) {}
    var backToFun = false;
    try { backToFun = !!S.fromFun; } catch (eF2) {}
    if (s) {
      s.classList.remove("open");
      s.classList.remove("in-room");
      s.setAttribute("aria-hidden", "true");
    }
    try { closeMenu(); } catch (e1) {}
    var j = $("voiceJoin"), r = $("voiceRoom");
    if (j) j.classList.add("hidden");
    if (r) r.classList.add("hidden");
    /* ٢٣٤: خرج من الغرفة اللي اتفتحت من «الترفيه»؟ يرجع للترفيه مش لونيس */
    if (backToFun) {
      S.fromFun = false;
      try {
        var f = $("funScreen"), h = $("homeScreen");
        if (h) { h.classList.remove("open"); h.setAttribute("aria-hidden", "true"); }
        if (f) { f.classList.add("open"); f.setAttribute("aria-hidden", "false"); }
      } catch (eBF) {}
    }
  }

  function closeScreen() {
    forceClose();
    try { leave(true); } catch (e2) {}
  }

  function showJoin() {
    var lz = $("vrList"); if (lz) lz.classList.add("hidden");
    if (typeof listTimer !== "undefined" && listTimer) { clearInterval(listTimer); listTimer = null; }
    var j = $("voiceJoin"), r = $("voiceRoom");
    if (j) j.classList.remove("hidden");
    if (r) r.classList.add("hidden");
    var s = $("voiceScreen");
    if (s) s.classList.remove("in-room");
    if ($("voiceCode")) $("voiceCode").textContent = "";
    S.logRoom = "";
    var box = $("voiceLog"); if (box) box.innerHTML = "";
  }

  function showRoom() {
    var j = $("voiceJoin"), r = $("voiceRoom");
    if (j) j.classList.add("hidden");
    if (r) r.classList.remove("hidden");
    var s = $("voiceScreen");
    if (s) s.classList.add("in-room");
    if ($("voiceCode")) $("voiceCode").textContent = S.room;
    paintName(); paintBg(); paintId(); paintHost();
    if (S.room && S.logRoom !== S.room) {
      S.logRoom = S.room;
      logAdd("مرحبًا بك في غرفة ونيس الصوتية. الكلام الطيب والاحترام أولًا.");
    }
  }

  /* ---------- رسم المشاركين ---------- */
  var STATE_TEXT = {
    connecting: "جارٍ الاتصال",
    connected: "متصل",
    weak: "الشبكة ضعيفة",
    failed: "تعذّر الاتصال",
    waiting: "بانتظار الإشارة"
  };

  var MIC_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="10" rx="3"/><path d="M6.5 11a5.5 5.5 0 0 0 11 0"/><path d="M12 16.6V21"/><path d="M8.6 21h6.8"/></svg>';
  var LOCK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.4"/><path d="M8.4 10.5V7.8a3.6 3.6 0 0 1 7.2 0v2.7"/></svg>';

  function tile(p) {
    var d = document.createElement("div");
    d.className = "voice-peer voice-seat";
    d.setAttribute("data-peer", p.id);
    d.innerHTML =
      '<span class="voice-mic-orb' + (p.micOn === false ? " off" : "") + (p.photo ? " has-photo" : "") + '">' + MIC_SVG +
        (p.photo ? '<img class="voice-ava-img" alt="" src="' + String(p.photo).replace(/"/g, "&quot;") + '">' : '') +
        '<i class="voice-ini">' + (String(p.name || "?").trim().charAt(0) || "?") + "</i>" +
      "</span>" +
      '<b class="voice-name"></b>' +
      '<span class="voice-state"></span>';
    d.querySelector(".voice-name").textContent = p.name || "عضو";
    return d;
  }

  /* ٢٣٩: شريط الهدايا — بيتغذى من أحداث الهدايا الحقيقية */
  function tickerShow(text) {
    var roll = $("vrTickerRoll");
    if (!roll) return;
    roll.textContent = text || "";
    roll.classList.remove("roll");
    void roll.offsetWidth;
    roll.classList.add("roll");
  }

  function tickerRoom() {
    var num = $("vrTickerNum");
    if (num) num.textContent = S.room || "—";
  }

  /* ٢٣٩: شريحة الهيدر — صورة صاحب الغرفة واسمه ومعرّفه وكؤوسه */
  function trophies() {
    try {
      var st = JSON.parse(localStorage.getItem("wanees_server_stats") || "null") || {};
      var w = Number(st.wins);
      return isFinite(w) && w > 0 ? w : 0;
    } catch (e) { return 0; }
  }

  function paintHostChip() {
    var nameEl = $("voiceHostName"), idEl = $("voiceIdVal"), photo = $("voiceHostPhoto"), ava = $("voiceHostAva");
    var tr = $("voiceTrophyNum");
    if (tr) tr.textContent = arNum(trophies());
    var owner = null;
    if (S.isOwner) {
      owner = { name: name(), photo: myPhoto(), id: S.me && S.me.id };
    } else {
      var ids = Object.keys(S.peers || {});
      if (ids.length) owner = S.peers[ids[0]];
    }
    if (nameEl) nameEl.textContent = roomName() || (owner && owner.name) || "الغرفة الصوتية";
    if (idEl) idEl.textContent = (S.room || (owner && owner.id) || "—");
    if (photo && ava) {
      var src = (owner && owner.photo) || "";
      if (src) { photo.src = src; photo.classList.remove("hidden"); ava.classList.add("hidden"); }
      else { photo.classList.add("hidden"); ava.classList.remove("hidden"); }
    }
  }

  function arNum(n) {
    var map = ["٠","١","٢","٣","٤","٥","٦","٧","٨","٩"];
    return String(n == null ? 0 : n).replace(/[0-9]/g, function (d) { return map[+d]; });
  }

  /* ٢٣٩: موسيقى الغرفة — صاحب الغرفة يختار ملف من جهازه، وبيتبعت لكل الأعضاء
     على نفس مسار الصوت (تراك جوه نفس الاتصال)، فسماعة الغرفة بتتحكم فيه كمان. */
  function musicAttach(pc) {
    try {
      if (!S.music.on || !S.music.track) return;
      var sender = pc.addTrack(S.music.track, new MediaStream([S.music.track]));
      S.music.senders = S.music.senders || [];
      S.music.senders.push({ pc: pc, sender: sender });
    } catch (e) {}
  }

  function musicStop(broadcast) {
    if (S.music.track) { try { S.music.track.stop(); } catch (e0) {} }
    if (S.music.el) { try { S.music.el.pause(); S.music.el.src = ""; } catch (e1) {} }
    (S.music.senders || []).forEach(function (x) {
      try { x.pc.removeTrack(x.sender); } catch (e2) {}
    });
    S.music = { on: false, name: "", by: "", el: null, track: null, senders: [] };
    if (broadcast) {
      Object.keys(S.peers).forEach(function (id) {
        send({ t: "signal", to: id, data: { type: "music", stop: true } });
      });
      logAdd("تم إيقاف الموسيقى.");
      tickerShow("تم إيقاف الموسيقى");
    }
  }

  function musicPlayFile(file) {
    if (!file) return;
    if (!S.isOwner) { msg("الموسيقى يشغّلها صاحب الغرفة فقط.", true); return; }
    musicStop(false);
    var url = URL.createObjectURL(file);
    var el = new Audio(url);
    el.loop = true;
    el.volume = 1;
    var stream = null;
    try { stream = el.captureStream ? el.captureStream() : el.mozCaptureStream(); } catch (e3) { stream = null; }
    if (!stream || !stream.getAudioTracks().length) {
      /* ٢٣٩: بديل لو captureStream مش مدعوم — Web Audio بيرسل نفس الملف كتراك */
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          S.musicCtx = S.musicCtx || new AC();
          var src = S.musicCtx.createMediaElementSource(el);
          var dest = S.musicCtx.createMediaStreamDestination();
          src.connect(dest);
          stream = dest.stream;
        }
      } catch (e4) { stream = null; }
    }
    if (!stream || !stream.getAudioTracks().length) { msg("تعذّر تجهيز الملف للبث.", true); return; }
    S.music = { on: true, name: String(file.name || "مقطع"), by: name(), el: el, track: stream.getAudioTracks()[0], senders: [] };
    Object.keys(S.pcs || {}).forEach(function (id) { musicAttach(S.pcs[id]); });
    el.play().catch(function () {});
    logAdd("يشغّل الآن: " + S.music.name);
    tickerShow("🎵 " + S.music.name);
    Object.keys(S.peers).forEach(function (id) {
      send({ t: "signal", to: id, data: { type: "music", name: S.music.name, by: name() } });
    });
  }

  /* ٢٣٩: شكل الغرفة — إعداد لكل مستخدم، والتاني والتالت يتفتحوا لاحقًا */
  var THEME_KEY = "wanees_room_theme";
  var THEMES = [
    { id: "nebula", name: "سديم", minLevel: 1 },
    { id: "emerald", name: "زمردي", minLevel: 5 },
    { id: "royal", name: "ملكي", minLevel: 10 }
  ];
  var THEME_ROOM_KEY = "wanees_room_theme_for:";

  function myLevel() {
    try {
      var st = JSON.parse(localStorage.getItem("wanees_server_stats") || "null") || {};
      var lv = Number(st.level);
      return isFinite(lv) && lv > 0 ? lv : 1;
    } catch (e) { return 1; }
  }
  function themeUnlocked(t) { return myLevel() >= (t.minLevel || 1); }

  function themeGet() {
    var v = "";
    try { v = localStorage.getItem(THEME_KEY) || ""; } catch (e) {}
    var t = THEMES.filter(function (x) { return x.id === v && themeUnlocked(x); })[0];
    return (t && t.id) || "nebula";
  }

  /* ٢٣٩: شكل الغرفة بتاع صاحبها — الزائر بيشوف شكل صاحب الغرفة */
  function themeActive() {
    if (S.isOwner) return themeGet();
    var v = "";
    try { v = S.room ? (localStorage.getItem(THEME_ROOM_KEY + S.room) || "") : ""; } catch (e) {}
    var t = THEMES.filter(function (x) { return x.id === v; })[0];
    return (t && t.id) || "nebula";
  }

  function themeApply() {
    var vr = document.querySelector("#voiceRoom .vr");
    if (vr) vr.setAttribute("data-theme", themeActive());
    var box = $("vrThemes");
    if (box) {
      [].slice.call(box.querySelectorAll(".vr-theme")).forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-theme") === themeActive());
      });
    }
  }

  function themeSet(id) {
    var t = THEMES.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    if (!S.isOwner) { msg("شكل الغرفة يختاره صاحب الغرفة.", false); return; }
    if (!themeUnlocked(t)) { msg("هذا الشكل يُفتح عند المستوى " + t.minLevel + ".", false); return; }
    try { localStorage.setItem(THEME_KEY, id); } catch (e) {}
    themeApply();
    themeSheet(false);
    logAdd("تم تغيير شكل الغرفة.");
  }

  function themeBuild() {
    var box = $("vrThemes");
    if (!box || box.childNodes.length) return;
    THEMES.forEach(function (t) {
      var b = document.createElement("button");
      b.type = "button";
      var un = themeUnlocked(t);
      b.className = "vr-theme" + (un ? "" : " locked");
      b.setAttribute("data-theme", t.id);
      b.innerHTML = '<span class="sw"></span>' + (un ? t.name : t.name + " 🔒 المستوى " + t.minLevel);
      box.appendChild(b);
    });
  }

  function themeSheet(show) {
    themeBuild();
    var el = $("vrThemeSheet");
    if (!el) return;
    el.classList.toggle("hidden", !show);
    if (show) themeApply();
  }

  /* ٢٣٩: بانر الهدايا الكبيرة بين الغرف */
  var announceSince = 0;
  var announceTimer = null;

  function bannerShow(a) {
    var el = $("giftBanner"), txt = $("giftBannerTxt");
    if (!el || !txt) return;
    var gname = GIFTS[a.gift] || a.gift || "هدية";
    var qty = Number(a.qty) > 1 ? " ×" + Number(a.qty) : "";
    txt.textContent = (a.from_name || "عضو") + " أرسل " + gname + qty + (a.to_name ? " إلى " + a.to_name : "") + " في غرفة " + (a.room || a.room_id || "");
    el.classList.remove("hidden");
    el.setAttribute("data-room", a.room || a.room_id || "");
    clearTimeout(el._hide);
    el._hide = setTimeout(function () { el.classList.add("hidden"); }, 8000);
  }

  function announcePoll() {
    if (document.hidden) return;
    var q = "/api/voice/announcements?room=" + encodeURIComponent(S.room || "") + "&limit=5";
    if (announceSince) q += "&since=" + encodeURIComponent(announceSince);
    apiGet(q)
      .then(function (j) {
        var list = j.announcements || [];
        list.forEach(function (a) {
          var ts = Number(a.ts) || 0;
          if (ts > announceSince) announceSince = ts;
          var rm = String(a.room || a.room_id || "");
          if (rm && rm === String(S.room || "")) return;   /* غرفتي أنا — مش محتاج إعلان */
          bannerShow(a);
        });
      })
      .catch(function () {});
  }

  function announceStart() {
    if (announceTimer) return;
    announcePoll();
    announceTimer = setInterval(announcePoll, 10000);
  }

  function announceSend(gift, to) {
    var coins = GIFT_COINS[gift] || 0;
    if (!S.room || coins < announceMin()) return;
    apiPost("/api/voice/gift/announce", {
      room: S.room, gift_id: gift, qty: 1, to: to || ""
    }).catch(function (e) {
      if (e && Number(e.status) === 429) logAdd("إعلان الهدايا مقيّد مؤقتًا، جرّب بعد قليل.");
    });
  }

  function speakerToggle() {
    S.speakerOn = !S.speakerOn;
    var btn = $("vrSpeaker");
    if (btn) btn.classList.toggle("off", !S.speakerOn);
    try {
      [].slice.call(document.querySelectorAll("audio[id^='voiceAudio-']")).forEach(function (a) {
        try { a.muted = !S.speakerOn; } catch (e) {}
      });
    } catch (eSP) {}
    logAdd(S.speakerOn ? "تم تشغيل صوت الغرفة." : "تم كتم صوت الغرفة.");
  }

  function paintLevel() {
    var el = $("vrLevelNum");
    if (!el) return;
    try {
      var st = JSON.parse(localStorage.getItem("wanees_server_stats") || "null") || {};
      el.textContent = arNum(Number(st.level) || 1);
    } catch (e) { el.textContent = arNum(1); }
  }

  function paint() {
    var g = $("voiceGrid");
    if (!g) return;
    try { tickerRoom(); paintHostChip(); paintLevel(); themeApply(); } catch (ePH) {}
    g.innerHTML = "";
    var all = [];
    if (S.me) all.push({ id: S.me.id, name: S.me.name, self: true, state: "connected", photo: myPhoto(), micOn: !!S.micOn });
    Object.keys(S.peers).forEach(function (id) {
      var p = S.peers[id];
      all.push({ id: id, name: p.name, state: p.state || "connecting", photo: p.photo || "", micOn: p.micOn });
    });
    all.forEach(function (p) {
      /* كارت صاحب الغرفة فوق هو اللي شايل الاسم والمعرّف — المقعد بيسيب الحد الأدنى */
      if (p.self) p = { id: p.id, name: "أنت", self: true, state: p.state, photo: p.photo, micOn: p.micOn };
      var el = tile(p);
      if (p.self) el.classList.add("self");
      el.classList.add("live");   /* أي مقعد مشغول مايكه ذهبي — الحالة تتكتب تحته */
      var st = el.querySelector(".voice-state");
      st.textContent = p.self ? ((S.micReady && S.micOn) ? "أنت · المايك شغال" : "أنت · المايك مقفول")
                              : (STATE_TEXT[p.state] || STATE_TEXT.connecting);
      st.setAttribute("data-state", p.state || "connecting");
      g.appendChild(el);
    });
    for (var i = all.length; i < MAX; i++) {
      var e = document.createElement("div");
      e.className = "voice-peer voice-seat empty";
      e.innerHTML = '<span class="voice-mic-orb">' + LOCK_SVG + '</span><b class="voice-name">مقفل</b>';
      g.appendChild(e);
    }
    var m = $("voiceMic");
    if (m) {
      var live = !!(S.micReady && S.micOn);
      m.classList.toggle("on", live);
      m.classList.toggle("off", !live);
      m.setAttribute("aria-pressed", live ? "true" : "false");
      m.setAttribute("aria-label", live ? "إيقاف المايك" : "تشغيل المايك");
      /* الزرار الجديد أيقونة بس — مش بنستبدل محتواه بنص */
      if (!m.querySelector("svg")) m.textContent = live ? "إيقاف المايك" : "تشغيل المايك";
    }
    paintId();
    paintName();
    paintBg();
    paintHost();
  }

  /* كارت صاحب الغرفة + قائمة رسايل الغرفة */
  function paintHost() {
    var n = (S.me && S.me.name) || name() || "عضو";
    var el = $("voiceHostName"); if (el) el.textContent = n;
    var av = $("voiceHostAva"); if (av) av.textContent = String(n).trim().charAt(0) || "و";
    paintId();
  }
  function logAdd(text, kind) {
    var box = $("voiceLog");
    if (!box) return;
    var p = document.createElement("p");
    if (kind) p.className = kind;
    p.textContent = text;
    box.appendChild(p);
    while (box.children.length > 4) box.removeChild(box.firstChild);
  }

  /* ==========================================================
     ٢١٩: هيكل الغرفة — معرّف الحساب، اسم الغرفة، الخلفية،
     قائمة (احتفاظ بالرووم / خروج)
     ========================================================== */
  var ID_KEY = "wanees_public_id";
  var GIFTS = { rose: "🌹", heart: "💛", crown: "👑", star: "⭐" };
  var GIFT_COINS = { rose: 10, heart: 50, crown: 500, star: 2000 };
  var ANNOUNCE_MIN_KEY = "wanees_gift_announce_min";
  function announceMin() {
    var v = 0;
    try { v = Number(localStorage.getItem(ANNOUNCE_MIN_KEY)); } catch (e) { v = 0; }
    return isFinite(v) && v > 0 ? v : 500;   /* ٢٣٩: الحد إعداد مش ثابت في الكود */
  }
  var NAME_KEY = "wanees_room_name_";
  var BG_KEY = "wanees_room_bg_";
  var KEEP_KEY = "wanees_room_keep";
  var DEFAULT_NAME = "الغرفة الصوتية";

  function store(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function read(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }

  function publicId() {
    var v = read(ID_KEY);
    if (v) return v;
    try {
      var s = window.SadiqTransport && window.SadiqTransport.getSession();
      var u = (s && (s.user || s.profile)) || {};
      return String((s && (s.public_id || s.publicId)) || u.public_id || u.publicId || u.user_code || "");
    } catch (e) { return ""; }
  }
  function paintId() {
    var v = $("voiceIdVal");
    if (!v) return;
    v.textContent = publicId() || "—";
  }

  function roomName() {
    if (!S.room) return DEFAULT_NAME;
    return read(NAME_KEY + S.room) || DEFAULT_NAME;
  }
  function paintName() {
    var h = $("voiceName");
    if (h && h.getAttribute("contenteditable") !== "true") h.textContent = S.room ? roomName() : DEFAULT_NAME;
    var side = $("voiceNameSide");
    if (side) side.textContent = S.room ? roomName() : DEFAULT_NAME;
    var b = $("voiceBgBtn");
    if (b) {
      var mine = !!(S.room && S.isOwner);
      b.classList.toggle("off", !mine);
      b.setAttribute("aria-disabled", mine ? "false" : "true");
    }
  }
  function nameSave(v) {
    if (!S.room) return;
    store(NAME_KEY + S.room, String(v || "").trim().slice(0, 32));
    paintName();
    metaSend();
  }

  function paintBg() {
    var el = $("voiceBg");
    if (!el) return;
    var url = S.room ? read(BG_KEY + S.room) : "";
    el.style.backgroundImage = url ? 'url("' + url + '")' : "";
  }
  function bgSave(url) {
    if (!S.room) return;
    store(BG_KEY + S.room, url || "");
    paintBg();
    metaSend();
  }

  /* اسم الغرفة والخلفية بيمشوا مع الإشارة نفسها (data) — مفيش عقود جديدة على السيرفر */
  function metaSend() {
    if (!S.ws) return;
    var payload = { type: "meta", name: roomName(), bg: S.room ? read(BG_KEY + S.room) : "", pname: name(), photo: myPhoto(), theme: themeGet() };
    Object.keys(S.peers).forEach(function (id) { send({ t: "signal", to: id, data: payload }); });
  }
  function metaApply(d) {
    if (!S.room || S.isOwner) return;
    if (d.theme) { try { localStorage.setItem(THEME_ROOM_KEY + S.room, String(d.theme)); } catch (eTH) {} try { themeApply(); } catch (eTH2) {} }
    if (d.name) store(NAME_KEY + S.room, String(d.name).slice(0, 32));
    if (d.bg) store(BG_KEY + S.room, String(d.bg));
    paintName(); paintBg();
  }

  /* ٢١٩: لو الصوت مااتوصلش، الشخص لازم يعرف — مش يقعد في غرفة ساكتة فاكر إنه جوّاها */
  function warn(text) {
    var box = $("vrWarn"), t = $("vrWarnText");
    if (!box || !t) return;
    t.textContent = text;
    box.classList.remove("hidden");
  }
  function clearWarn() {
    var box = $("vrWarn");
    if (box) box.classList.add("hidden");
  }

  function openMenu() { var m = $("voiceMenu"); if (m) m.classList.remove("hidden"); }
  function closeMenu() { var m = $("voiceMenu"); if (m) m.classList.add("hidden"); }

  /* احتفاظ بالرووم: الشاشة تتقفل والسوكت يفضل شغّال — ترجع تلاقي نفس الغرفة والمقعد */
  function keepRoom() {
    if (S.room) store(KEEP_KEY, JSON.stringify({ room: S.room }));
    closeMenu();
    var s = $("voiceScreen");
    if (s) { s.classList.remove("open"); s.setAttribute("aria-hidden", "true"); }
    msg("");
  }

  function exitRoom() {
    closeMenu();
    store(KEEP_KEY, null);
    leave(true);
    var s = $("voiceScreen");
    if (s) { s.classList.remove("open"); s.setAttribute("aria-hidden", "true"); }
  }

  function pickBg() { var i = $("voiceBgInput"); if (i) i.click(); }
  function bgFile(file) {
    if (!file) return;
    var r = new FileReader();
    r.onload = function () {
      var img = new Image();
      img.onload = function () {
        try {
          var w = 720, h = Math.round(img.height * (720 / img.width));
          if (h > 1100) { h = 1100; w = Math.round(img.width * (1100 / img.height)); }
          var c = document.createElement("canvas"); c.width = w; c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          var url = c.toDataURL("image/jpeg", 0.72);
          if (url.length > 300000) { msg("الصورة كبيرة — اختر صورة أصغر.", true); return; }
          bgSave(url);
        } catch (e) { msg("تعذّر تجهيز الصورة.", true); }
      };
      img.onerror = function () { msg("تعذّر قراءة الصورة.", true); };
      img.src = String(r.result || "");
    };
    r.readAsDataURL(file);
  }

  function editName() {
    var h = $("voiceName");
    if (!h || !S.room) return;
    if (h.getAttribute("contenteditable") === "true") return;
    h.setAttribute("contenteditable", "true");
    h.focus();
    try {
      var rg = document.createRange(); rg.selectNodeContents(h);
      var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(rg);
    } catch (e) {}
    function done() {
      h.setAttribute("contenteditable", "false");
      h.removeEventListener("blur", done);
      h.removeEventListener("keydown", key);
      nameSave(h.textContent);
    }
    function key(e) {
      if (e.key === "Enter") { e.preventDefault(); h.blur(); }
      if (e.key === "Escape") { h.textContent = roomName(); h.blur(); }
    }
    h.addEventListener("blur", done);
    h.addEventListener("keydown", key);
  }

  /* ---------- الصوت ---------- */
  function micStart() {
    if (S.local) return Promise.resolve(S.local);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return Promise.reject({ code: "no-media" });
    }
    return navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    }).then(function (stream) {
      S.local = stream;
      S.micReady = true;
      S.local.getAudioTracks().forEach(function (t) { t.enabled = S.micOn; });
      msg("");                       /* الصوت بقى شغال: الرسالة تتشال */
      paint();
      return stream;
    });
  }

  function pcFor(id) {
    if (S.pcs[id]) return S.pcs[id];
    var pc = new RTCPeerConnection({ iceServers: STUN });
    S.pcs[id] = pc;
    if (S.local) S.local.getTracks().forEach(function (t) { pc.addTrack(t, S.local); });
    pc.onicecandidate = function (e) {
      if (e.candidate) send({ t: "signal", to: id, data: { type: "candidate", candidate: e.candidate } });
    };
    pc.ontrack = function (e) {
      var stream = e.streams && e.streams[0];
      if (!stream) return;
      S.streams[id] = stream;
      var sid = (stream.id || "s").replace(/[^A-Za-z0-9]/g, "").slice(-8);
      var aid = "voiceAudio-" + id + "-" + sid;
      var a = document.getElementById(aid);
      if (!a) {
        a = document.createElement("audio");
        a.id = aid;
        a.autoplay = true;
        a.setAttribute("playsinline", "");
        document.body.appendChild(a);
      }
      a.srcObject = stream;
      try { a.muted = !S.speakerOn; } catch (eMU) {}
      try { a.play().catch(function () {}); } catch (ePL) {}
      try { a.play(); } catch (err) {}
    };
    pc.onnegotiationneeded = function () {
      if (!pc.currentRemoteDescription && !pc.localDescription) return;  /* العرض الأول بيتبعت من offerTo */
      pc.createOffer().then(function (o) { return pc.setLocalDescription(o); })
        .then(function () { send({ t: "signal", to: id, data: { type: "offer", sdp: pc.localDescription } }); })
        .catch(function () {});
    };
    pc.onconnectionstatechange = function () {
      var st = pc.connectionState;
      var p = S.peers[id];
      if (!p) return;
      if (st === "connected") {
        p.state = "connected";
        if (p.timer) { clearTimeout(p.timer); p.timer = null; }
        var anyBad = Object.keys(S.peers).some(function (k) { return S.peers[k].state === "failed"; });
        if (!anyBad) clearWarn();
      }
      else if (st === "failed") {
        p.state = "failed";
        if (p.timer) { clearTimeout(p.timer); p.timer = null; }
        warn("تعذّر توصيل صوت " + (p.name || "عضو") + ". جرّب أن تخرج من الغرفة وتدخلها مرة أخرى، أو اطلب منه تشغيل المايك من جديد.");
      }
      else if (st === "disconnected") { p.state = "weak"; }
      else if (st === "connecting" || st === "new") {
        p.state = "connecting";
        if (!p.timer) {
          p.timer = setTimeout(function () {
            var q = S.peers[id];
            if (!q || q.state === "connected") return;
            q.state = "failed";
            paint();
            warn("الصوت مع " + (q.name || "عضو") + " لم يصل. الشبكة لديكم تعطّل الاتصال المباشر.");
          }, 15000);
        }
      }
      paint();
    };
    return pc;
  }

  function attachLocalToPCs() {
    if (!S.local) return;
    Object.keys(S.pcs).forEach(function (id) {
      var pc = S.pcs[id];
      var have = pc.getSenders().map(function (s) { return s.track; });
      S.local.getTracks().forEach(function (t) {
        if (have.indexOf(t) < 0) { try { pc.addTrack(t, S.local); } catch (e) {} }
      });
    });
  }

  function closePeer(id) {
    try { if (S.pcs[id]) S.pcs[id].close(); } catch (e) {}
    delete S.pcs[id];
    var a = document.getElementById("voiceAudio-" + id);
    if (a) { try { a.srcObject = null; } catch (e) {} a.remove(); }
    delete S.streams[id];
    delete S.peers[id];
  }

  function send(obj) {
    if (!S.ws || S.ws.readyState !== 1) return false;
    try { S.ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
  }

  function offerTo(id) {
    var pc = pcFor(id);
    return pc.createOffer().then(function (o) { return pc.setLocalDescription(o); })
      .then(function () { send({ t: "signal", to: id, data: { type: "offer", sdp: pc.localDescription } }); })
      .catch(function () {});
  }

  function handleSignal(from, data) {
    if (!from || !data) return;
    if (data.type === "meta") { metaApply(data); return; }
    /* ٢٣٨: رسايل الغرفة والهدايا والأغاني وحالة المايك بين الأعضاء */
    if (data.type === "chat") {
      var who = (S.peers[from] && S.peers[from].name) || data.name || "عضو";
      chatRender(who, data.text, data.photo);
      if (data.text && String(data.text).indexOf("@" + name()) > -1) {
        try { chatRender("", "تم ذكرك في الغرفة", ""); } catch (eMN) {}
      }
      return;
    }
    if (data.type === "gift") { giftRender((S.peers[from] && S.peers[from].name) || data.name || "عضو", data.gift); return; }
    if (data.type === "music") {
      var who2 = (S.peers[from] && S.peers[from].name) || data.by || "صاحب الغرفة";
      if (data.stop) { logAdd("تم إيقاف الموسيقى."); tickerShow("تم إيقاف الموسيقى"); }
      else { logAdd(who2 + " يشغّل: " + (data.name || "مقطع")); tickerShow("🎵 " + (data.name || "مقطع")); }
      return;
    }
    if (data.type === "song") { songRender((S.peers[from] && S.peers[from].name) || data.name || "عضو", data.title); return; }
    if (data.type === "mic") { if (S.peers[from]) { S.peers[from].micOn = !!data.on; paint(); } return; }
    if (data.type === "profile") { if (S.peers[from]) { S.peers[from].name = data.name || S.peers[from].name; S.peers[from].photo = data.photo || ""; paint(); } return; }
    if (data.type === "pin") { S.pinned = String(data.id || ""); paint(); logAdd("تم تثبيت عضو في الغرفة."); return; }
    if (data.type === "ban") {
      if (String(data.id) === String(S.me && S.me.id)) {
        logAdd("تم حظرك من الغرفة.");
        try { leave(false); } catch (eB) {}
        showJoin();
      } else if (S.peers[data.id]) {
        delete S.peers[data.id]; closePeer(data.id); paint();
      }
      return;
    }
    if (data.type === "down") {
      if (String(data.id) === String(S.me && S.me.id)) { S.micOn = false; if (S.local) S.local.getAudioTracks().forEach(function (t) { t.enabled = false; }); paint(); logAdd("تم النزول من المايك."); }
      return;
    }
    var pc = pcFor(from);
    if (data.type === "offer") {
      pc.setRemoteDescription(new RTCSessionDescription(data.sdp))
        .then(function () { return pc.createAnswer(); })
        .then(function (a) { return pc.setLocalDescription(a); })
        .then(function () { send({ t: "signal", to: from, data: { type: "answer", sdp: pc.localDescription } }); })
        .catch(function () {});
    } else if (data.type === "answer") {
      pc.setRemoteDescription(new RTCSessionDescription(data.sdp)).catch(function () {});
    } else if (data.type === "candidate") {
      try { pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(function () {}); } catch (e) {}
    }
  }

  /* ---------- السوكت ---------- */
  function wsUrl(path) {
    var base = backend().replace(/^http/i, "ws");
    var sep = path.indexOf("?") >= 0 ? "&" : "?";
    return base + path + sep + "token=" + encodeURIComponent(token());
  }

  function connect(path) {
    disconnectSocket();
    var url = wsUrl(path);
    var ws;
    try { ws = new WebSocket(url); } catch (e) { msg("تعذّر فتح اتصال الغرفة.", true); return; }
    S.ws = ws;
    ws.onopen = function () {
      S.retry = 0;
      if (S.ping) clearInterval(S.ping);
      S.ping = setInterval(function () { send({ t: "ping" }); }, 30000);
    };
    ws.onmessage = function (ev) {
      var m = null;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (!m || !m.t) return;
      if (m.t === "welcome") {
        S.me = m.you || { id: "me", name: name() };
        S.peers = {};
        (m.peers || []).forEach(function (p) { S.peers[p.id] = { id: p.id, name: p.name, state: "connecting" }; });
        paint();
        /* اللي معاه id أصغر هو اللي يبدأ العرض — يمنع تصادم العروض */
        Object.keys(S.peers).forEach(function (id) {
          if (String(S.me.id) < String(id)) offerTo(id);
        });
      } else if (m.t === "join") {
        if (m.peer && m.peer.id) {
          S.peers[m.peer.id] = { id: m.peer.id, name: m.peer.name, state: "connecting" };
          paint();
          logAdd(String(m.peer.name || "عضو") + " انضم للغرفة.");
          offerTo(m.peer.id);
          setTimeout(function () { try { if (S.pcs[m.peer.id]) musicAttach(S.pcs[m.peer.id]); } catch (eMA) {} }, 900);
          /* ٢٣٨: اسمي وصورتي من حسابي تروح للعضو الجديد */
          setTimeout(function () {
            send({ t: "signal", to: m.peer.id, data: { type: "profile", name: name(), photo: myPhoto() } });
            send({ t: "signal", to: m.peer.id, data: { type: "mic", on: !!S.micOn } });
            if (S.music && S.music.on) send({ t: "signal", to: m.peer.id, data: { type: "music", name: S.music.name, by: name() } });
          }, 300);
          if (S.isOwner) setTimeout(metaSend, 400);
        }
      } else if (m.t === "leave") {
        if (m.id) {
          var gone = S.peers[m.id];
          if (gone) logAdd(String(gone.name || "عضو") + " خرج من الغرفة.");
          closePeer(m.id); paint();
        }
      } else if (m.t === "peer_gone") {
        if (m.to) { closePeer(m.to); paint(); }
      } else if (m.t === "signal") {
        handleSignal(m.from, m.data);
      }
    };
    ws.onclose = function () {
      if (S.ping) { clearInterval(S.ping); S.ping = null; }
      if (S.closing) return;
      /* قطع غير متوقع: بنحاول نرجع لنفس الغرفة — عضو جديد وهوية جديدة، فالشبكة تتبني من الأول */
      if (S.room && S.retry < 3) {
        S.retry += 1;
        msg("انقطع الاتصال. جارٍ إعادة المحاولة (" + S.retry + "/3)…", true);
        setTimeout(function () { if (S.room && !S.closing) joinRoom(S.room, true); }, 1500 * S.retry);
      } else if (S.room) {
        msg("انقطع الاتصال بالغرفة.", true);
      }
    };
  }

  function disconnectSocket() {
    if (S.ping) { clearInterval(S.ping); S.ping = null; }
    if (S.ws) { try { S.ws.close(); } catch (e) {} S.ws = null; }
  }

  /* ---------- الدخول والخروج ---------- */
  function enterRoom(roomId, wsPath) {
    S.room = String(roomId || "").toUpperCase();
    try { beatStart(); } catch (eBT) {}
    S.closing = false;
    showRoom();
    paint();
    connect(wsPath || ("/api/voice/ws?room=" + encodeURIComponent(S.room)));
    micStart().then(function () {
      attachLocalToPCs();
    }).catch(function (err) {
      /* المايك مرفوض: بنقعد في الغرفة سامعين، والحالة بتظهر بدل ما الغرفة تتقفل */
      S.micOn = false;
      S.micReady = false;
      paint();
      msg(err && err.code === "no-media" ? "المتصفح لا يسمح باستخدام المايك — أنت في الغرفة للسماع فقط." : "تعذّر تشغيل المايك — أنت في الغرفة للسماع فقط.", true);
    });
  }

  function askSignIn(text) {
    try { if (window.waneesAskSignIn) { window.waneesAskSignIn(text); return true; } } catch (e) {}
    return false;
  }

  function createRoom() {
    if (window.waneesIsSignedIn && !window.waneesIsSignedIn()) {
      msg("سجّل الدخول أولًا لإنشاء غرفة.", true);
      askSignIn("سجّل الدخول لإنشاء غرفة صوتية.");
      return;
    }
    msg("جارٍ إنشاء الغرفة…");
    apiPost("/api/voice/room/create", {}).then(function (j) {
      msg("");
      if (!j || !j.room_id) { msg("لم يُرجع الخادم كود غرفة.", true); return; }
      S.isOwner = true;
      enterRoom(j.room_id, j.ws_path);
    }).catch(function (err) {
      msg(errText(err), true);
      if (err && (Number(err.status) === 401 || String(err.code || "").indexOf("session") > -1)) {
        askSignIn("سجّل الدخول لإنشاء غرفة صوتية.");
      }
    });
  }

  function joinRoom(code, silent) {
    var c = String(code || ($("voiceJoinInput") && $("voiceJoinInput").value) || "").trim().toUpperCase();
    if (!c) { if (!silent) msg("اكتب كود الغرفة أولًا.", true); return; }
    if (!silent) msg("جارٍ الانضمام…");
    apiPost("/api/voice/room/join", { room_id: c }).then(function (j) {
      msg("");
      S.isOwner = false;
      enterRoom((j && j.room_id) || c, j && j.ws_path);
    }).catch(function (err) {
      if (silent) return;
      msg(errText(err), true);
      showJoin();
      if (err && (Number(err.status) === 401 || String(err.code || "").indexOf("session") > -1)) {
        askSignIn("سجّل الدخول للانضمام إلى غرفة صوتية.");
      }
    });
  }

  function leave(silent) {
    S.closing = true;
    if (S.room) send({ t: "bye" });
    disconnectSocket();
    Object.keys(S.pcs).forEach(function (id) { closePeer(id); });
    if (S.local) { S.local.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); S.local = null; }
    S.micReady = false;
    try { beatEnd(); } catch (eBE) {}
    /* ٢٣٨: بنسيب كود الغرفة محفوظ عشان لما يرجع يلاقي نفسه في غرفته */
    if (S.room) store(KEEP_KEY, JSON.stringify({ room: S.room, at: Date.now() }));
    S.room = ""; S.me = null; S.peers = {}; S.retry = 0;
    clearWarn();
    if (!silent) { showJoin(); msg(""); }
    paint();
  }

  function toggleMic() {
    if (!S.local) {
      /* المايك مش شغال: بنحاول نشغّله بدل ما نقلب حالة وهمية */
      micStart().then(function () { S.micOn = true; msg(""); paint(); })
        .catch(function () { S.micOn = false; S.micReady = false; paint(); msg("تعذّر تشغيل المايك. تحقق من الإذن.", true); });
      return;
    }
    S.micOn = !S.micOn;
    if (S.local) S.local.getAudioTracks().forEach(function (t) { t.enabled = S.micOn; });
    paint();
  }

  function share() {
    var text = "انضم للغرفة الصوتية في ونيس: كود " + S.room;
    try {
      if (navigator.share) { navigator.share({ text: text }).catch(function () {}); return; }
    } catch (e) {}
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(S.room).then(function () { msg("تم نسخ كود الغرفة."); }, function () {});
        return;
      }
    } catch (e) {}
    msg("كود الغرفة: " + S.room);
  }

  /* ==========================================================
     ٢٣٨: شات الغرفة + الهدايا + الأغاني + قائمة المايك
     ========================================================== */
  function chatRender(who, text, photo) {
    var box = $("voiceLog");
    if (!box || !text) return;
    var d = document.createElement("div");
    d.className = "vr-chat";
    var b = document.createElement("b");
    b.textContent = (who ? who + ": " : "");
    d.appendChild(b);
    d.appendChild(document.createTextNode(String(text).slice(0, 300)));
    box.appendChild(d);
    while (box.children.length > 6) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
  }

  function sendChat() {
    var inp = $("vrChatInput");
    if (!inp) return;
    var text = String(inp.value || "").trim();
    if (!text) return;
    inp.value = "";
    chatRender(name(), text, myPhoto());
    Object.keys(S.peers).forEach(function (id) {
      send({ t: "signal", to: id, data: { type: "chat", text: text, name: name(), photo: myPhoto() } });
    });
  }

  function giftRender(who, gift) {
    try { tickerShow((who || "عضو") + " أرسل " + (GIFTS[gift] || "🎁")); } catch (eTK) {}
    var box = $("voiceLog");
    if (!box) return;
    var d = document.createElement("div");
    d.className = "vr-chat vr-gift";
    d.textContent = (who || "عضو") + " أرسل هدية: " + (GIFTS[gift] || "🎁");
    box.appendChild(d);
    while (box.children.length > 6) box.removeChild(box.firstChild);
  }

  function sendGift(gift) {
    if (!GIFTS[gift]) return;
    try { announceSend(gift); } catch (eAN) {}
    giftRender(name(), gift);
    Object.keys(S.peers).forEach(function (id) {
      send({ t: "signal", to: id, data: { type: "gift", gift: gift, name: name() } });
    });
  }

  function songRender(who, title) {
    var box = $("voiceLog");
    if (!box) return;
    var d = document.createElement("div");
    d.className = "vr-chat";
    d.textContent = (who || "عضو") + " شغّل: " + (title || "مقطع موسيقي");
    box.appendChild(d);
    while (box.children.length > 6) box.removeChild(box.firstChild);
  }

  function playSong(file, title) {
    try {
      var a = new Audio(file);
      a.volume = 0.85;
      a.play().catch(function () {});
    } catch (e) {}
    songRender(name(), title);
    Object.keys(S.peers).forEach(function (id) {
      send({ t: "signal", to: id, data: { type: "song", title: title, name: name() } });
    });
  }

  function micMenu(show) {
    var m = $("vrMicMenu");
    if (!m) return;
    m.classList.toggle("hidden", !show);
  }

  function giftSheet(show) {
    var g = $("vrGiftSheet");
    if (!g) return;
    g.classList.toggle("hidden", !show);
  }

  function setMic(on) {
    if (on) {
      if (!S.local) {
        micStart().then(function () { S.micOn = true; paint(); micBroadcast(); })
          .catch(function () { S.micOn = false; msg("تعذّر تشغيل المايك. تحقق من الإذن.", true); paint(); });
        return;
      }
      S.micOn = true;
      if (S.local) S.local.getAudioTracks().forEach(function (t) { t.enabled = true; });
    } else {
      S.micOn = false;
      if (S.local) S.local.getAudioTracks().forEach(function (t) { t.enabled = false; });
    }
    paint();
    micBroadcast();
  }

  function micBroadcast() {
    Object.keys(S.peers).forEach(function (id) {
      send({ t: "signal", to: id, data: { type: "mic", on: !!S.micOn } });
    });
  }

  function pinPeer(id) {
    S.pinned = String(id || "");
    paint();
    logAdd("تم تثبيت عضو في الغرفة.");
    Object.keys(S.peers).forEach(function (pid) {
      send({ t: "signal", to: pid, data: { type: "pin", id: S.pinned } });
    });
  }

  function banPeer(id) {
    if (!id) return;
    Object.keys(S.peers).forEach(function (pid) {
      send({ t: "signal", to: pid, data: { type: "ban", id: id } });
    });
    delete S.peers[id]; closePeer(id); paint();
    logAdd("تم حظر عضو من الغرفة.");
  }

  function firstPeerId() {
    var keys = Object.keys(S.peers || {});
    return keys.length ? keys[0] : "";
  }

  /* ==========================================================
     ٢٣٨: الشائعة والاكتشاف والبحث + نبضة الغرفة
     ========================================================== */
  function apiGet(path) {
    var base = backend();
    if (!base) return Promise.reject({ status: 0, code: "no-backend" });
    return fetch(base + path, { headers: { Authorization: "Bearer " + token() } })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw { status: r.status, code: String((j && j.error) || "HTTP" + r.status) }; return j; }); });
  }

  var COUNTRY_MAP = { "مصر": "EG", "السعودية": "SA", "الإمارات": "AE", "الكويت": "KW", "قطر": "QA", "البحرين": "BH", "عمان": "OM", "الأردن": "JO", "العراق": "IQ", "المغرب": "MA", "الجزائر": "DZ", "تونس": "TN", "ليبيا": "LY", "السودان": "SD", "اليمن": "YE", "سوريا": "SY", "لبنان": "LB", "فلسطين": "PS" };

  function myCountry() {
    try {
      var p = JSON.parse(localStorage.getItem("wanees_profile") || "null") || {};
      var c = String(p.country || "").trim();
      if (COUNTRY_MAP[c]) return COUNTRY_MAP[c];
      if (/^[A-Za-z]{2}$/.test(c)) return c.toUpperCase();
    } catch (e) {}
    return "EG";
  }

  var beatTimer = null;
  function beatStart() {
    beatStop();
    beatTimer = setInterval(beatOnce, 15000);
    beatOnce();
  }
  function beatStop() {
    if (beatTimer) { clearInterval(beatTimer); beatTimer = null; }
  }
  function beatOnce() {
    if (!S.room) return;
    var count = 1 + Object.keys(S.peers || {}).length;
    apiPost("/api/voice/rooms/beat", { room_id: S.room, count: count, kind: "voice", game: null }).catch(function () {});
  }
  function beatEnd() {
    beatStop();
    if (!S.room) return;
    var id = S.room;
    apiPost("/api/voice/rooms/beat", { room_id: id, count: 0, kind: "voice", game: null }).catch(function () {});
    apiPost("/api/voice/rooms/leave", { room_id: id }).catch(function () {});
  }

  function listLoading(text) {
    var box = $("vrList");
    if (!box) return;
    box.innerHTML = "";
    box.classList.remove("hidden");
    var d = document.createElement("div");
    d.className = "vr-empty vr-loading";
    d.textContent = text || "جارٍ التحميل…";
    box.appendChild(d);
  }

  function listRender(items, emptyText) {
    var box = $("vrList");
    if (!box) return;
    box.innerHTML = "";
    box.classList.remove("hidden");
    if (!items || !items.length) {
      var e = document.createElement("div");
      e.className = "vr-empty";
      e.textContent = emptyText || "لا توجد غرف الآن.";
      box.appendChild(e);
      return;
    }
    items.forEach(function (r) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "vr-row";
      b.setAttribute("data-room", r.room_id);
      var ava = r.owner_photo
        ? '<img src="' + String(r.owner_photo).replace(/"/g, "&quot;") + '" alt="">'
        : '<span class="vr-row-ava">' + (String(r.owner_name || "?").trim().charAt(0) || "?") + '</span>';
      var sub = (r.members || 0) + " في الغرفة" + (r.kind === "playing" ? " · يلعبون" : "");
      b.innerHTML = ava + '<span class="vr-row-txt"><b></b><i>' + sub + '</i></span><span class="vr-row-go">دخول</span>';
      b.querySelector("b").textContent = r.owner_name || r.room_id;
      box.appendChild(b);
    });
  }

  var listKind = "";
  var listTimer = null;
  function loadRooms(kind) {
    listKind = kind;
    if (listTimer) { clearInterval(listTimer); listTimer = null; }
    var go = function () {
      listLoading(kind === "discovery" ? "جارٍ تحميل الاكتشاف…" : "جارٍ تحميل الغرف…");
      apiGet("/api/voice/rooms?country=" + encodeURIComponent(myCountry()) + "&kind=" + encodeURIComponent(kind) + "&limit=50")
        .then(function (j) { listRender(j.rooms || [], kind === "discovery" ? "لا يوجد أحد يلعب أو يشاهد الآن." : "لا توجد غرف مفتوحة في بلدك الآن."); })
        .catch(function (err) { listRender([], "تعذّر تحميل القائمة. " + errText(err)); });
    };
    go();
    listTimer = setInterval(go, 30000);   /* ٢٣٨: تحديث القائمة كل ٣٠ ثانية */
  }

  function searchPeople() {
    var inp = $("vrSearchInput");
    var q = String((inp && inp.value) || "").trim();
    if (listTimer) { clearInterval(listTimer); listTimer = null; }
    if (q.length < 2) { listRender([], "اكتب حرفين على الأقل."); return; }
    listLoading("جارٍ البحث…");
    apiGet("/api/people/search?q=" + encodeURIComponent(q) + "&limit=20")
      .then(function (j) {
        var rows = (j.results || []).map(function (u) {
          return { room_id: u.room_id, owner_name: u.name, owner_photo: u.photo_url, members: u.room_id ? 1 : 0, kind: "" };
        });
        listRender(rows.filter(function (r) { return r.room_id; }), "لا يوجد أحد بهذا الاسم لديه غرفة مفتوحة.");
      })
      .catch(function (err) { listRender([], "تعذّر إتمام البحث. " + errText(err)); });
  }

  function bind() {
    var open = $("funVoice");
    if (open) open.addEventListener("click", function (e) { e.preventDefault(); openScreen(); });
    var back = $("voiceBack");
    if (back) back.addEventListener("click", function () { closeScreen(); });
    var c = $("voiceCreate");
    if (c) c.addEventListener("click", function (e) { e.preventDefault(); createRoom(); });
    var j = $("voiceJoinBtn");
    if (j) j.addEventListener("click", function (e) { e.preventDefault(); joinRoom(); });
    var inp = $("voiceJoinInput");
    if (inp) inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); joinRoom(); } });
    var m = $("voiceMic");
    if (m) m.addEventListener("click", function () { toggleMic(); });
    var s = $("voiceShare");
    if (s) s.addEventListener("click", function () { share(); });
    var l = $("voiceLeave");
    if (l) l.addEventListener("click", function () { leave(false); });
    var br = $("voiceBackRoom");
    if (br) br.addEventListener("click", function () { closeScreen(); });
    var cb = $("voiceCodeBtn");
    if (cb) cb.addEventListener("click", function () { share(); });
    /* ٢٣٨: تبويبات الشائعة / الاكتشاف / البحث */
    var tabs = $("vrTabs");
    if (tabs) tabs.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("[data-tab]") : null;
      if (!b) return;
      var tab = b.getAttribute("data-tab");
      [].slice.call(tabs.querySelectorAll("[data-tab]")).forEach(function (x) { x.classList.toggle("on", x === b); });
      if (tab === "code") {
        if (listTimer) { clearInterval(listTimer); listTimer = null; }
        var l0 = $("vrList"); if (l0) l0.classList.add("hidden");
        return;
      }
      loadRooms(tab);
    });
    var sb = $("vrSearchBtn");
    if (sb) sb.addEventListener("click", function (e) { e.preventDefault(); searchPeople(); });
    var si = $("vrSearchInput");
    if (si) si.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); searchPeople(); } });
    var lbox = $("vrList");
    if (lbox) lbox.addEventListener("click", function (e) {
      var r = e.target && e.target.closest ? e.target.closest("[data-room]") : null;
      if (!r) return;
      var code = r.getAttribute("data-room");
      if (code) joinRoom(code);
    });
    /* ٢٣٨: الشات والهدايا والأغاني والمايك — شغالة بدل «قريبًا» */
    var cs = $("vrChatSend"); if (cs) cs.addEventListener("click", function (e) { e.preventDefault(); sendChat(); });
    var ci = $("vrChatInput");
    if (ci) ci.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); sendChat(); } });
    var mm = $("voiceMic");
    if (mm) mm.addEventListener("click", function (e) { e.preventDefault(); micMenu($("vrMicMenu").classList.contains("hidden")); });
    var menu = $("vrMicMenu");
    if (menu) menu.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("[data-act]") : null;
      if (!b) return;
      var act = b.getAttribute("data-act");
      micMenu(false);
      if (act === "open") setMic(true);
      else if (act === "close") setMic(false);
      else if (act === "down") {
        var me = String(S.me && S.me.id);
        S.micOn = false;
        if (S.local) S.local.getAudioTracks().forEach(function (t) { t.enabled = false; });
        paint(); micBroadcast();
        Object.keys(S.peers).forEach(function (pid) { send({ t: "signal", to: pid, data: { type: "down", id: me } }); });
        logAdd("تم النزول من المايك.");
      } else if (act === "ban") { var bp = firstPeerId(); if (bp) banPeer(bp); else msg("لا يوجد عضو آخر في الغرفة.", true); }
      else if (act === "pin") { var pp2 = firstPeerId(); if (pp2) pinPeer(pp2); else msg("لا يوجد عضو آخر في الغرفة.", true); }
    });
    var gb2 = $("voiceGiftBtn");
    if (gb2) gb2.addEventListener("click", function (e) { e.preventDefault(); giftSheet($("vrGiftSheet").classList.contains("hidden")); });
    var gs = $("vrGiftSheet");
    if (gs) gs.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("[data-gift]") : null;
      if (!b) return;
      sendGift(b.getAttribute("data-gift"));
      giftSheet(false);
    });
    var thb = $("voiceThemeBtn");
    if (thb) thb.addEventListener("click", function (e) {
      e.preventDefault();
      try { closeMenu(); } catch (eC) {}
      themeSheet(true);
    });
    var ths = $("vrThemeSheet");
    if (ths) ths.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("[data-theme]") : null;
      if (!b) return;
      themeSet(b.getAttribute("data-theme"));
    });
    var sp = $("vrSpeaker");
    if (sp) sp.addEventListener("click", function (e) { e.preventDefault(); speakerToggle(); });
    var mb = $("vrMusicBtn");
    if (mb) mb.addEventListener("click", function (e) {
      e.preventDefault();
      if (!S.isOwner) { msg("الموسيقى يشغّلها صاحب الغرفة فقط.", true); return; }
      if (S.music && S.music.on) { musicStop(true); return; }
      var inp = $("vrMusicInput");
      if (inp) inp.click();
    });
    var mi = $("vrMusicInput");
    if (mi) mi.addEventListener("change", function () {
      var f = this.files && this.files[0];
      this.value = "";
      if (f) musicPlayFile(f);
    });
    var eb = $("vrEmojiBtn");
    if (eb) eb.addEventListener("click", function (e) { e.preventDefault(); giftSheet(true); });
    var msgb = $("vrMsgsBtn");
    if (msgb) msgb.addEventListener("click", function (e) { e.preventDefault(); var i2 = $("vrChatInput"); if (i2) { try { i2.focus(); } catch (e2) {} } });
    var gmb = $("vrGamesBtn");
    if (gmb) gmb.addEventListener("click", function (e) { e.preventDefault(); msg("ألعاب الغرفة ستتوفر في تحديث لاحق.", false); });
    var mb = $("voiceMenuBtn"); if (mb) mb.addEventListener("click", function () { openMenu(); });
    var mc = $("voiceMenuCancel"); if (mc) mc.addEventListener("click", function () { closeMenu(); });
    var kp = $("voiceKeep"); if (kp) kp.addEventListener("click", function () { keepRoom(); });
    var ex = $("voiceExitRoom"); if (ex) ex.addEventListener("click", function () { exitRoom(); });
    var ne = $("voiceNameEdit"); if (ne) ne.addEventListener("click", function () { editName(); });
    var bb = $("voiceBgBtn");
    if (bb) bb.addEventListener("click", function () {
      if (!S.isOwner) { msg("خلفية الغرفة يغيّرها صاحب الغرفة فقط.", false); return; }
      /* ٢٣٩: القواعد أولًا، وبعدها التغيير المجاني مرة كل أسبوع */
      var last = 0;
      try { last = Number(localStorage.getItem("wanees_bg_last") || 0); } catch (eBL) {}
      var week = 7 * 24 * 60 * 60 * 1000;
      if (last && (Date.now() - last) < week) {
        var left = Math.ceil((week - (Date.now() - last)) / (24 * 60 * 60 * 1000));
        msg("التغيير المجاني مرة كل أسبوع. التغيير الإضافي يكلّف مسات أو ذهبًا — باقي " + left + " يومًا.", false);
        return;
      }
      var rules = $("vrBgRules");
      if (rules) { rules.classList.remove("hidden"); return; }
      pickBg();
    });
    var ag = $("vrBgAgree");
    if (ag) ag.addEventListener("click", function () {
      var rules = $("vrBgRules");
      if (rules) rules.classList.add("hidden");
      try { localStorage.setItem("wanees_bg_last", String(Date.now())); } catch (eBS) {}
      pickBg();
    });
    var bc = $("vrBgCancel");
    if (bc) bc.addEventListener("click", function () {
      var rules = $("vrBgRules");
      if (rules) rules.classList.add("hidden");
    });
    var wc = $("vrWarnClose"); if (wc) wc.addEventListener("click", function () { clearWarn(); });
    var bi = $("voiceBgInput");
    if (bi) bi.addEventListener("change", function () { bgFile(this.files && this.files[0]); this.value = ""; });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();

  /* ٢٣٣: أي ضغطة على زر الرجوع جوّه الغرفة بتقفلها، وأي خروج من الشاشة بيقفلها،
     والـEscape كمان — عشان ما تعلقش فوق الرئيسية أو الترفيه */
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest("#voiceBack") || t.closest("#voiceBackRoom")) {
      e.preventDefault();
      closeScreen();
    }
  }, true);
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var s = $("voiceScreen");
    if (s && s.classList.contains("open")) closeScreen();
  });

  try {
    var gbEl = document.getElementById("giftBanner");
    if (gbEl) gbEl.addEventListener("click", function () {
      var code = gbEl.getAttribute("data-room") || "";
      gbEl.classList.add("hidden");
      if (!code) return;
      try { openScreen(); } catch (e0) {}
      setTimeout(function () { joinRoom(code); }, 400);
    });
  } catch (eGB) {}
  try { announceStart(); } catch (eAS) {}

  window.WaneesVoice = { open: openScreen, close: closeScreen, forceClose: forceClose, leave: leave };
})();
