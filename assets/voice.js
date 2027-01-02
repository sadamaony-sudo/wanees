/* ============================================================
   ونيس · الغرفة الصوتية (٢١٨)
   ------------------------------------------------------------
   عشرة أشخاص كحد أقصى، وجودة الصوت تعتمد على سرعة الاتصال.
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
    seats: null,     /* ٢٤٥: خريطة الكراسي من السيرفر */
    mySeat: null,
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
    if (c === "room_full") return "الغرفة كاملة — عشرة كراسي مايك وثلاثة مستمعين بالفعل.";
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
    /* ٢٤٥: أي إغلاق للغرفة بينتهي على قائمة الغرف */
    S.fromFun = false;
    try {
      var h2 = $("homeScreen"); if (h2) { h2.classList.remove("open"); h2.setAttribute("aria-hidden", "true"); }
      var f2 = $("funScreen"); if (f2) { f2.classList.remove("open"); f2.setAttribute("aria-hidden", "true"); }
      var c2 = $("chatScreen"); if (c2) { c2.classList.remove("open"); c2.setAttribute("aria-hidden", "true"); }
      s.classList.add("open"); s.setAttribute("aria-hidden", "false");
      try { showJoin(); } catch (eSJ) {}
      try { invitesLoad(); } catch (eIL2) {}
    } catch (eBF) {}
  }

  function closeScreen() {
    /* ٢٤٥: الخروج من الغرفة بينتهي على قائمة الغرف — مش على شات ونيس */
    try { closeMenu(); } catch (e0) {}
    try { micGate(false); } catch (e1) {}
    try { joinAsk(false); } catch (e2) {}
    try { leave(false); } catch (e3) {}
    var s = $("voiceScreen");
    if (s) { s.classList.add("open"); s.setAttribute("aria-hidden", "false"); }
    try { showJoin(); } catch (e4) {}
    try { invitesLoad(); } catch (e5) {}
  }

  function showJoin() {
    var lz = $("vrList"); if (lz) lz.classList.add("hidden");
    setTimeout(function () { try { invitesLoad(); } catch (eIL) {} }, 400);
    if (typeof listTimer !== "undefined" && listTimer) { clearInterval(listTimer); listTimer = null; }
    var j = $("voiceJoin"), r = $("voiceRoom");
    if (j) j.classList.remove("hidden");
    if (r) r.classList.add("hidden");
    var s = $("voiceScreen");
    if (s) s.classList.remove("in-room");
    if ($("voiceCode")) $("voiceCode").textContent = "";
    S.logRoom = "";
    S.welcomed = "";
    S.lastGift = "";
    var box = $("voiceLog"); if (box) box.innerHTML = "";
    var eh2 = $("vrLogEmpty"); if (eh2) eh2.classList.remove("hidden");
  }

  function showRoom() {
    var j = $("voiceJoin"), r = $("voiceRoom");
    if (j) j.classList.add("hidden");
    if (r) r.classList.remove("hidden");
    var s = $("voiceScreen");
    if (s) s.classList.add("in-room");
    if ($("voiceCode")) $("voiceCode").textContent = S.room;
    paintName(); paintBg(); paintId(); paintHost(); paintSlogan();
    if (S.room && S.welcomed !== S.room) {
      S.welcomed = S.room;
      S.logRoom = S.room;
      var lbox = $("voiceLog");
      var already = false;
      if (lbox) {
        for (var li = 0; li < lbox.children.length; li++) {
          if (String(lbox.children[li].textContent || "").indexOf("مرحبًا بك في غرفة ونيس") === 0) { already = true; break; }
        }
      }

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
    roll.setAttribute("data-live", "1");
    roll.textContent = text || "";
    clearTimeout(roll._back);
    roll._back = setTimeout(function () {
      roll.removeAttribute("data-live");
      try { roll.textContent = sloganText(); } catch (eTS) {}
    }, 7000);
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

  function membersCount() {
    var n = 0;
    try { if (S.me) n += 1; } catch (e) {}
    try { n += Object.keys(S.peers || {}).length; } catch (e2) {}
    return n;
  }
  function paintCount() {
    var n = membersCount();
    var a = $("vrCountNum"); if (a) a.textContent = arNum(n);
    var b = $("vrMemCount"); if (b) b.textContent = "الأعضاء في الغرفة: " + arNum(n);
  }

  function paintHostChip() {
    var nameEl = $("voiceHostName"), idEl = $("voiceIdVal"), photo = $("voiceHostPhoto"), ava = $("voiceHostAva");
    /* ٢٤٥: وهو مستني الموافقة، الهيدر يعرض الغرفة مش الزائر نفسه */
    if (S.pending) {
      if (nameEl) nameEl.textContent = "غرفة " + (S.room || "");
      if (idEl) idEl.textContent = S.room || "—";
      if (photo) photo.classList.add("hidden");
      if (ava) { ava.classList.remove("hidden"); ava.textContent = "غ"; }
      return;
    }
    var tr = $("voiceTrophyNum");
    if (tr) tr.textContent = arNum(trophies());
    var owner = null;
    /* ٢٤٤: الحكم على إنه صاحب الغرفة من الكود نفسه — مش من علم ممكن يتأخر */
    var isOwnerNow = !!(publicId() && String(publicId()) === String(S.room));
    S.isOwner = isOwnerNow;
    if (isOwnerNow) {
      owner = { name: name(), photo: myPhoto(), id: S.me && S.me.id };
    } else {
      /* ٢٤٤: الزائر بيشوف هوية صاحب الغرفة، مش هويته هو */
      owner = { name: S.hostName || "", photo: S.hostPhoto || "", id: S.room || "" };
      if (!owner.name) owner.name = roomName();
    }
    /* للزائر: لو بيانات صاحب الغرفة لسه مجتش، منعرضش هوية الزائر نفسه */
    if (nameEl) nameEl.textContent = (owner && owner.name) || roomName() || "الغرفة الصوتية";
    if (idEl) idEl.textContent = (owner && owner.id) || S.room || "—";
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
  /* سقف المستمعين: ٣ حاليًا.
     السبب: الصوت بيتنقل peer-to-peer (mesh) وكل مستمع بيزوّد رفع كل متحدث على تليفونه.
     لما نضيف SFU (سيرفر صوت) الرقم ده هو اللي يترفع — مفيش مكان تاني في الكود بيحدد السقف. */
  var MIC_SEATS = 10;
  var LISTENER_CAP = 0;   /* ٠ = مقفول: الغرفة بتتنشر بـ١٠ كراسي مايك بس، زي ما صدام قرر.
                             الكود جاهز: لما نضيف SFU نرفع الرقم لـ٣ (أو أي سقف) والمستمعون يظهروا أوتوماتيك. */
  var SLOGAN_KEY = "wanees_room_slogan:";
  var ROOMIMG_KEY = "wanees_room_img:";   /* رابط صورة الشعار من السيرفر */
  var BGURL_KEY = "wanees_room_bg_url:";  /* رابط صورة الخلفية من السيرفر */
  var SEEN_KEY = "wanees_seen:";
  var DEFAULT_SLOGAN = "أهلًا بك في غرفة ونيس الصوتية. تحدّث بلطف، وأفسح المجال لغيرك، واستمتع بوقتك.";
  function sloganText() { return (S.room && read(SLOGAN_KEY + S.room)) || DEFAULT_SLOGAN; }
  function roomImg() { return (S.room && (read(ROOMIMG_KEY + S.room) || read(BG_KEY + S.room + ":slogan"))) || ""; }
  function maybeGreet() {
    try {
      if (!S.room || !S.me) return;
      var sn = "";
      try { sn = localStorage.getItem(SEEN_KEY + S.room) || ""; } catch (eSN5) {}
      if (sn) return;
      try { localStorage.setItem(SEEN_KEY + S.room, "1"); } catch (eSN6) {}
      greetShow();
    } catch (eMG) {}
  }

  function greetShow() {
    var el = $("vrGreet"), nm = $("vrGreetName"), sl = $("vrGreetSlogan"), im = $("vrGreetImg");
    if (!el) return;
    if (nm) nm.textContent = "أهلًا " + (name() || "") + "، نوّرت الغرفة";
    if (sl) sl.textContent = sloganText();
    if (im) {
      var u = roomImg() || myPhoto();
      if (u) { im.src = u; im.classList.remove("hidden"); } else { im.classList.add("hidden"); }
    }
    el.classList.remove("hidden");
    clearTimeout(el._hide);
    el._hide = setTimeout(function () { el.classList.add("hidden"); }, 6500);
  }

  function paintSlogan() {
    var t = $("vrTickerRoll");
    if (t && !t.getAttribute("data-live")) t.textContent = sloganText();
  }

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
    var el = $("giftBanner"), txt = $("giftBannerTxt"), ico = $("giftBannerIco");
    if (!el || !txt) return;
    if (ico) ico.innerHTML = giftIcon(a.gift);
    var gname = GIFTS[a.gift] || a.gift || "هدية";
    var qty = Number(a.qty) > 1 ? " ×" + Number(a.qty) : "";
    txt.textContent = (a.from_name || "عضو") + " أرسل " + gname + qty + (a.to_name ? " إلى " + a.to_name : "") + " في غرفة " + (a.room || a.room_id || "");
    el.classList.remove("hidden");
    document.body.classList.add("gb-on");
    el.setAttribute("data-room", a.room || a.room_id || "");
    clearTimeout(el._hide);
    el._hide = setTimeout(function () { el.classList.add("hidden"); document.body.classList.remove("gb-on"); }, 8000);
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
    if (!S.room) return;
    /* ٢٤٢: البانر للهدايا الكبيرة (المستوى ٣) — والسيرفر بيفرضها كمان */
    if (giftTier(gift) < 3) return;
    apiPost("/api/voice/gift/announce", {
      room: S.room, gift_id: gift, qty: 1, to: to || ""
    }).then(function (j) {
      try { if (j && j.split) giftStageSplit(j.split); } catch (eSP) {}
      try { if (j && j.balance !== undefined) msg("تم إرسال الهدية · رصيدك: " + j.balance + " مسة.", false); } catch (eBL) {}
    }).catch(function (e) {
      if (e && Number(e.status) === 429) logAdd("إعلان الهدايا مقيّد مؤقتًا، جرّب بعد قليل.");
    });
  }

  /* ٢٤٣: الشريط العلوي بيفتح شيت الأعضاء وتعديل الملف واسم الغرفة */
  function membersOpen() {
    var sheet = $("vrMemSheet"), list = $("vrMemList"), inp = $("vrMeName");
    if (!sheet) return;
    if (list) {
      list.innerHTML = "";
      var rows = [];
      if (S.me) rows.push({ name: S.me.name, photo: myPhoto(), self: true });
      Object.keys(S.peers || {}).forEach(function (id) {
        var pr = S.peers[id] || {};
        rows.push({ name: pr.name || "عضو", photo: pr.photo || "", self: false });
      });
      rows.forEach(function (r, idx) {
        if (idx >= MIC_SEATS) r.listener = true;
        var d = document.createElement("div");
        d.className = "vr-mem-row";
        if (r.photo) {
          var im = document.createElement("img");
          im.src = r.photo; im.alt = "";
          d.appendChild(im);
        } else {
          var ph = document.createElement("span");
          ph.className = "vr-mem-ph";
          ph.textContent = (r.name || "ع").slice(0, 1);
          d.appendChild(ph);
        }
        var b = document.createElement("b");
        b.textContent = r.name || "عضو";
        if (!r.self && isMod(r.name)) {
          var mb = document.createElement("span");
          mb.className = "vr-mod"; mb.textContent = "مشرف";
          b.appendChild(mb);
        }
        d.appendChild(b);
        var i = document.createElement("i");
        i.textContent = r.self ? "أنت" : (r.listener ? "مستمع" : "في الغرفة");
        d.appendChild(i);
        if (S.isOwner && !r.self) {
          var tb = document.createElement("button");
          tb.type = "button";
          tb.className = "vr-modbtn" + (isMod(r.name) ? " on" : "");
          tb.textContent = isMod(r.name) ? "إلغاء الإشراف" : "تعيين مشرف";
          tb.addEventListener("click", function (ev2) {
            try { ev2.stopPropagation(); } catch (eS) {}
            modToggle(r.name);
          });
          d.appendChild(tb);
        }
        list.appendChild(d);
      });
    }
    if (inp) inp.value = name();
    var rnIn = $("vrRoomNameInput"), sl = $("vrRoomSlogan"), note = $("vrOwnerNote");
    var rn = $("vrRoomName"), rid = $("vrRoomId"), rph = $("vrRoomPhoto");
    if (rn) rn.textContent = roomName();
    if (rid) rid.textContent = "ID " + (publicId() || S.room || "—");
    if (rph) {
      var ru = roomImg() || myPhoto();
      if (ru) { rph.src = ru; rph.classList.remove("hidden"); } else { rph.classList.add("hidden"); }
    }
    if (rnIn) { rnIn.value = roomName(); rnIn.disabled = !S.isOwner; }
    if (sl) { sl.value = sloganText(); sl.disabled = !S.isOwner; }
    if (note) note.classList.toggle("hidden", !!S.isOwner);
    var ir = $("vrInviteRow"); if (ir) ir.classList.toggle("hidden", !S.isOwner);
    var prr = $("vrPriceRow"); if (prr) prr.classList.toggle("hidden", !S.isOwner);
    var pin = $("vrJoinPrice"); if (pin && !pin.value) pin.value = String(S.joinPrice || 50);
    if (S.isOwner) { try { reqPollStart(); } catch (eRQ) {} }
    var rpb = $("vrRoomPhotoBtn");
    if (rpb) rpb.disabled = !S.isOwner;
    sheet.classList.remove("hidden");
  }
  function membersClose() {
    var sheet = $("vrMemSheet");
    if (sheet) sheet.classList.add("hidden");
  }
  function meSavePhoto(file, target) {
    if (!file) return;
    var r = new FileReader();
    r.onload = function () {
      var img = new Image();
      img.onload = function () {
        try {
          var w = 240, h = Math.round(img.height * (240 / img.width));
          if (h > 240) { h = 240; w = Math.round(img.width * (240 / img.height)); }
          var c = document.createElement("canvas"); c.width = w; c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          var url = c.toDataURL("image/jpeg", 0.72);
          if (url.length > 120000) { msg("الصورة كبيرة — اختر صورة أصغر.", true); return; }
          if (target === "room") {
            imgUpload(url, "slogan")
              .then(function () {
                try { paintSlogan(); } catch (eRP) {}
                try { metaSend(); } catch (eRP2) {}
                try { membersOpen(); } catch (eRP3) {}
                msg("تم حفظ صورة الغرفة.", false);
              })
              .catch(function (e) { msg(imgErr(e), true); });
            return;
          }
          profileSave({ photo: url });
        } catch (e) { msg("تعذّر تجهيز الصورة.", true); }
      };
      img.onerror = function () { msg("تعذّر قراءة الصورة.", true); };
      img.src = String(r.result || "");
    };
    r.readAsDataURL(file);
  }
  function profileSave(patch) {
    try {
      var p = JSON.parse(localStorage.getItem("wanees_profile") || "null") || {};
      Object.keys(patch).forEach(function (k) { p[k] = patch[k]; });
      p.at = Date.now();
      localStorage.setItem("wanees_profile", JSON.stringify(p));
    } catch (e) {}
    try { paint(); } catch (eP2) {}
    try { metaSend(); } catch (eM2) {}
    try { membersOpen(); } catch (eM3) {}
    msg("تم حفظ بياناتك.", false);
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
    try { tickerRoom(); paintHostChip(); paintLevel(); paintCount(); themeApply(); } catch (ePH) {}
    if (S.pending) { g.innerHTML = ""; try { paintWait(); } catch (ePW) {} return; }
    /* ٢٤٤: كارت الترحيب بيظهر بعد ما الغرفة والعضو يبقوا جاهزين (مرة واحدة لكل شخص في كل غرفة) */
    try { maybeGreet(); } catch (eGR2) {}
    g.innerHTML = "";
    /* ٢٤٥: الكراسي بقت من خريطة السيرفر — مفيش تخمين من الأعضاء */
    if (Array.isArray(S.seats) && S.seats.length === MIC_SEATS) {
      for (var si = 0; si < MIC_SEATS; si++) {
        var sl = S.seats[si];
        if (sl) {
          var selfSeat = !!(S.me && String(sl.id) === String(S.me.id));
          var pr = S.peers[sl.id] || {};
          var tp = {
            id: sl.id,
            name: selfSeat ? "أنت" : (sl.name || pr.name || "عضو"),
            self: selfSeat,
            state: "connected",
            photo: selfSeat ? myPhoto() : (pr.photo || ""),
            micOn: true
          };
          var el2 = tile(tp);
          if (!selfSeat) {
            el2.style.cursor = "pointer";
            (function (mid) {
              el2.addEventListener("click", function () { micMenu(true, mid); });
            })(sl.id);
          } else { el2.classList.add("self"); }
          try {
            var nm2 = String(sl.name || "").trim();
            if (nm2 && isMod(nm2)) {
              el2.classList.add("is-mod");
              var nb2 = el2.querySelector(".voice-name");
              if (nb2 && !nb2.querySelector(".vr-mod")) {
                var bd = document.createElement("span"); bd.className = "vr-mod"; bd.textContent = "مشرف";
                nb2.appendChild(bd);
              }
            }
          } catch (eSM) {}
          el2.classList.add("live");
          var st2 = el2.querySelector(".voice-state");
          st2.textContent = selfSeat ? ((S.micReady && S.micOn) ? "أنت · المايك شغال" : "أنت · المايك مقفول")
                                     : (sl.name ? "على المايك" : "على المايك");
          st2.setAttribute("data-state", "connected");
          g.appendChild(el2);
        } else {
          var e3 = document.createElement("div");
          e3.className = "voice-peer voice-seat empty";
          e3.innerHTML = '<span class="voice-mic-orb">' + LOCK_SVG + '</span><b class="voice-name">مقفل</b>';
          e3.style.cursor = "pointer";
          (function (idx) {
            e3.addEventListener("click", function () { takeSeat(idx); });
          })(si);
          g.appendChild(e3);
        }
      }
      paintCount();
      return;
    }
    var all = [];
    if (S.me) all.push({ id: S.me.id, name: S.me.name, self: true, state: "connected", photo: myPhoto(), micOn: !!S.micOn });
    Object.keys(S.peers).forEach(function (id) {
      var p = S.peers[id];
      all.push({ id: id, name: p.name, state: p.state || "connecting", photo: p.photo || "", micOn: p.micOn });
    });
    all.slice(0, MIC_SEATS).forEach(function (p) {
      /* كارت صاحب الغرفة فوق هو اللي شايل الاسم والمعرّف — المقعد بيسيب الحد الأدنى */
      if (p.self) p = { id: p.id, name: "أنت", self: true, state: p.state, photo: p.photo, micOn: p.micOn };
      var el = tile(p);
      if (!p.self) {
        el.style.cursor = "pointer";
        el.addEventListener("click", function () {
          micMenu(true, p.id);
        });
      }
      if (p.self) el.classList.add("self");
      try {
        var nmMod = String(p.name || "").trim();
        if (nmMod && isMod(nmMod)) {
          el.classList.add("is-mod");
          var nb = el.querySelector(".voice-name");
          if (nb && !nb.querySelector(".vr-mod")) {
            var badge = document.createElement("span");
            badge.className = "vr-mod"; badge.textContent = "مشرف";
            nb.appendChild(badge);
          }
        }
      } catch (eMD2) {}
      el.classList.add("live");   /* أي مقعد مشغول مايكه ذهبي — الحالة تتكتب تحته */
      var st = el.querySelector(".voice-state");
      st.textContent = p.self ? ((S.micReady && S.micOn) ? "أنت · المايك شغال" : "أنت · المايك مقفول")
                              : (STATE_TEXT[p.state] || STATE_TEXT.connecting);
      st.setAttribute("data-state", p.state || "connecting");
      g.appendChild(el);
    });
    for (var i = Math.min(all.length, MIC_SEATS); i < MAX; i++) {
      var e = document.createElement("div");
      e.className = "voice-peer voice-seat empty";
      e.innerHTML = '<span class="voice-mic-orb">' + LOCK_SVG + '</span><b class="voice-name">مقفل</b>';
      e.style.cursor = "pointer";
      e.addEventListener("click", function () {
        if (S.pending) { msg("لازم موافقة صاحب الغرفة الأول.", true); return; }
        seatSheet(true);
      });
      g.appendChild(e);
    }
    /* المستمعون: أي حد بعد كراسي المايك، بسقف LISTENER_CAP */
    try {
      var extra = all.slice(MIC_SEATS);
      var lst = $("vrListeners"), ltxt = $("vrListenersTxt");
      if (lst && ltxt) {
        if (LISTENER_CAP > 0 && extra.length) {
          var arN = String(extra.length).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)); });
          var arC = String(LISTENER_CAP).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)); });
          ltxt.textContent = "مستمعون (" + arN + "/" + arC + "): " + extra.map(function (p) { return p.name || "عضو"; }).join("، ");
          lst.classList.remove("hidden");
        } else {
          lst.classList.add("hidden");
        }
      }
    } catch (eLS) {}

    var m = $("voiceMic");
    if (m) {
      m.classList.toggle("mic-off", !(S.micReady && S.micOn));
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
    var eh = $("vrLogEmpty"); if (eh) eh.classList.add("hidden");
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
  var GIFTS = { rose: "وردة", heart: "قلب", star: "نجمة", coffee: "قهوة", crown: "تاج", ring: "خاتم", palace: "قصر" };
  var GIFT_COINS = { rose: 1, heart: 3, star: 5, coffee: 10, crown: 25, ring: 60, palace: 150 };
  var GIFT_TIER = { rose: 1, heart: 1, star: 1, coffee: 2, crown: 3, ring: 3, palace: 3 };
  var GIFT_SVG = {
    rose: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="4.4"/><path d="M12 13.4V21"/><path d="M12 17.5c-2.6 0-4.4-1.6-4.4-3.6 2.4 0 4.4 1.4 4.4 3.6z"/><path d="M12 15.6c2.4 0 4.2-1.4 4.2-3.4-2.2 0-4.2 1.3-4.2 3.4z"/></svg>',
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9z"/></svg>',
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.4 6.7 19.2l1.1-5.9L3.5 9.2l5.9-.8L12 3z"/></svg>',
    coffee: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9h11v5a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V9z"/><path d="M16 10h2a2.5 2.5 0 0 1 0 5h-2"/><path d="M7 5.5c0 1 1 1 1 2M11 4.5c0 1 1 1 1 2"/></svg>',
    crown: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8l4 3 4-6 4 6 4-3-2 10H6L4 8z"/><path d="M6 18h12"/></svg>',
    ring: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="15" r="5"/><path d="M9 8l3-4 3 4"/><path d="M9 8h6"/></svg>',
    palace: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10l3-3 3 3v10"/><path d="M14 20V9l3-3 3 3v11"/><path d="M3 20h18"/><path d="M10 20v-5h4v5"/></svg>'
  };
  function giftIcon(g) { return GIFT_SVG[g] || GIFT_SVG.star; }
  /* ٢٤٥: مسرح الهدايا — كل هدية ليها أصل اختياري (mp4/webm) يتحط هنا لما يتوفر */
  var GIFT_MEDIA = {};   /* مثال: { crown: "assets/gifts/crown.webm" } */
  var GIFT_SPLIT = 0.7;  /* نصيب المستلم */
  var giftQ = [], giftBusy = false;
  function giftStagePlay(item) {
    var st = $("vrGiftStage"), md = $("gsMedia"), nm = $("gsNames"), am = $("gsAmount");
    if (!st || !md) return;
    var g = item.gift || "star";
    md.innerHTML = "";
    var src = GIFT_MEDIA[g];
    if (src) {
      if (/\.(mp4|webm)$/i.test(src)) {
        var vd = document.createElement("video");
        vd.src = src; vd.muted = true; vd.autoplay = true; vd.playsInline = true; vd.setAttribute("playsinline", "");
        md.appendChild(vd);
        try { vd.play().catch(function () {}); } catch (eVD) {}
      } else {
        var im = document.createElement("img"); im.src = src; im.alt = ""; md.appendChild(im);
      }
    } else {
      md.innerHTML = '<span class="gs-art">' + giftIcon(g) + "</span>";
    }
    var who = item.from || "عضو";
    var to = item.to || "";
    if (nm) nm.textContent = to ? (who + " أهدى " + to + " " + (GIFTS[g] || "هدية")) : (who + " أرسل " + (GIFTS[g] || "هدية"));
    if (am) {
      var pct = Math.round(GIFT_SPLIT * 100);
      am.textContent = "المستلم " + pct + "٪ · المنصة " + (100 - pct) + "٪";
    }
    S.giftStageGift = g;
    st.classList.remove("hidden");
    void st.offsetWidth;
    st.classList.add("on");
    setTimeout(function () {
      st.classList.remove("on");
      setTimeout(function () {
        st.classList.add("hidden");
        giftBusy = false;
        if (giftQ.length) { var nx = giftQ.shift(); giftBusy = true; giftStagePlay(nx); }
      }, 380);
    }, 3400);
  }
  function giftStageSplit(split) {
    var am = $("gsAmount");
    if (!am || !split) return;
    var rs = split.recipient_share, ps = split.platform_share;
    if (rs === undefined || ps === undefined) return;
    var rp = split.recipient_pct !== undefined ? split.recipient_pct : Math.round(GIFT_SPLIT * 100);
    var pp = split.platform_pct !== undefined ? split.platform_pct : (100 - rp);
    am.textContent = "يصل للمستلم " + rs + " مسة (" + rp + "٪) · المنصة " + ps + " مسة (" + pp + "٪)";
  }
  function giftStage(item) {
    if (!item) return;
    if (giftBusy) { if (giftQ.length < 5) giftQ.push(item); return; }
    giftBusy = true;
    giftStagePlay(item);
  }
  function giftTier(g) { return GIFT_TIER[g] || 1; }
  var ANNOUNCE_MIN_KEY = "wanees_gift_announce_min";
  function announceMin() {
    var v = 0;
    try { v = Number(localStorage.getItem(ANNOUNCE_MIN_KEY)); } catch (e) { v = 0; }
    return isFinite(v) && v > 0 ? v : 500;   /* ٢٣٩: الحد إعداد مش ثابت في الكود */
  }
  var MODS_KEY = "wanees_room_mods_";
  function modsGet() {
    if (!S.room) return [];
    try { var a = JSON.parse(read(MODS_KEY + S.room) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function modsSet(arr) {
    if (!S.room) return;
    store(MODS_KEY + S.room, JSON.stringify(arr || []));
    try { paint(); } catch (eM) {}
    try { membersOpen(); } catch (eM2) {}
    try { metaSend(); } catch (eM3) {}
  }
  function isMod(nm) {
    var n = String(nm || "").trim();
    if (!n) return false;
    return modsGet().indexOf(n) > -1;
  }
  function modToggle(nm) {
    var n = String(nm || "").trim();
    if (!n) return;
    var a = modsGet();
    var i = a.indexOf(n);
    if (i > -1) a.splice(i, 1); else a.push(n);
    modsSet(a);
    msg(i > -1 ? ("تم إلغاء إشراف " + n + ".") : ("تم تعيين " + n + " مشرفًا."), false);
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
    /* ٢٤٤: كود الغرفة = كود حساب صاحبها، فلو الحساب مش معروف بنعرض كود الغرفة نفسه */
    v.textContent = publicId() || S.room || "—";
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
    /* ٢٤٢: خلفية الغرفة صورة كاملة ورا كل حاجة، مش كورة جوه المسرح */
    var el = document.querySelector("#voiceRoom .vr");
    var url = S.room ? (read(BGURL_KEY + S.room) || read(BG_KEY + S.room)) : "";
    if (el) el.style.backgroundImage = url ? 'url("' + url + '")' : "";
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
    var payload = { type: "meta", name: roomName(), bg: S.room ? read(BG_KEY + S.room) : "", pname: name(), photo: myPhoto(), theme: themeGet(), slogan: sloganText(), rimg: roomImg(), bgurl: (S.room && read(BGURL_KEY + S.room)) || "", mods: modsGet(), pid: publicId() };
    Object.keys(S.peers).forEach(function (id) { send({ t: "signal", to: id, data: payload }); });
  }
  function metaApply(d) {
    if (!S.room || S.isOwner) return;
    if (d.type === "metaReq") { try { metaSend(); } catch (eMR) {} return; }
    if (d.pname) { S.hostName = String(d.pname); }
    if (d.pid) { S.hostPid = String(d.pid); }
    if (d.photo) { S.hostPhoto = String(d.photo); }
    if (d.theme) { try { localStorage.setItem(THEME_ROOM_KEY + S.room, String(d.theme)); } catch (eTH) {} try { themeApply(); } catch (eTH2) {} }
    if (d.slogan) { try { localStorage.setItem(SLOGAN_KEY + S.room, String(d.slogan)); } catch (eSL) {} }
    if (d.rimg) { try { localStorage.setItem(ROOMIMG_KEY + S.room, String(d.rimg)); } catch (eRI) {} }
    if (d.bgurl) { try { localStorage.setItem(BGURL_KEY + S.room, String(d.bgurl)); } catch (eBU) {} }
    if (d.mods && d.mods.length !== undefined) { try { localStorage.setItem(MODS_KEY + S.room, JSON.stringify(d.mods)); } catch (eMD) {} }
    try { paintSlogan(); } catch (eSL2) {}
    if (d.name) store(NAME_KEY + S.room, String(d.name).slice(0, 32));
    if (d.bg) store(BG_KEY + S.room, String(d.bg));
    paintName(); paintBg();
    try { paintHostChip(); } catch (ePH2) {}
    try { paint(); } catch (eP3) {}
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
    /* ٢٤٥: «خروج من الغرفة» بيرجع لقائمة الغرف */
    closeScreen();
  }

  function pickBg() { var i = $("voiceBgInput"); if (i) i.click(); }
  function imgUpload(url, kind) {
    return apiPost("/api/voice/room/image", { room: S.room, kind: kind, data_url: url })
      .then(function (j) {
        if (!j || !j.url) throw { status: 0, code: "no_url" };
        if (kind === "slogan") store(ROOMIMG_KEY + S.room, j.url);
        else store(BGURL_KEY + S.room, j.url);
        return j.url;
      });
  }
  function imgErr(e) {
    var st = e && Number(e.status);
    var code = String((e && e.code) || "");
    if (st === 400 || code === "image_rejected") return "الصورة غير لائقة، اختر صورة أخرى.";
    if (st === 403 || code === "not_owner") return "صور الغرفة يغيّرها صاحب الغرفة فقط.";
    if (st === 429 || code === "too_many_images") return "محاولات رفع كثيرة — جرّب بعد قليل.";
    if (st === 503 || code === "moderation_unavailable") return "تعذّر فحص الصورة، جرّب مرة أخرى.";
    return "تعذّر رفع الصورة، جرّب مرة أخرى.";
  }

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
          /* ٢٤٤: الصورة بتترفع للسيرفر اللي بيفحصها ويخزنها — مفيش data URL محفوظ */
          imgUpload(url, "bg")
            .then(function () { paintBg(); try { metaSend(); } catch (eB) {} msg("تم حفظ صورة الخلفية.", false); })
            .catch(function (e) { msg(imgErr(e), true); });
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
    if (data.type === "gift") { giftRender((S.peers[from] && S.peers[from].name) || data.name || "عضو", data.gift, data.to || ""); return; }
    if (data.type === "music") {
      var who2 = (S.peers[from] && S.peers[from].name) || data.by || "صاحب الغرفة";
      if (data.stop) { logAdd("تم إيقاف الموسيقى."); tickerShow("تم إيقاف الموسيقى"); }
      else { logAdd(who2 + " يشغّل: " + (data.name || "مقطع")); tickerShow("🎵 " + (data.name || "مقطع")); }
      return;
    }
    if (data.type === "song") { songRender((S.peers[from] && S.peers[from].name) || data.name || "عضو", data.title); return; }
    if (data.type === "mic") { if (S.peers[from]) { S.peers[from].micOn = !!data.on; paint(); } return; }
    if (data.type === "profile") { if (S.peers[from]) { S.peers[from].name = data.name || S.peers[from].name; S.peers[from].photo = data.photo || ""; if (data.pid) S.peers[from].public_id = String(data.pid); paint(); } return; }
    if (data.type === "micInvite") {
      var who = String(data.from || "عضو");
      if (window.confirm(who + " يدعوك للمايك. هل تقبل؟")) {
        setMic(true);
        logAdd("قبلت دعوة المايك من " + who + ".");
        send({ t: "signal", to: from, data: { type: "micInviteOk", name: name() } });
      } else {
        send({ t: "signal", to: from, data: { type: "micInviteNo", name: name() } });
      }
      return;
    }
    if (data.type === "micInviteOk") { logAdd(String(data.name || "عضو") + " قبل دعوة المايك."); return; }
    if (data.type === "micInviteNo") { logAdd(String(data.name || "عضو") + " رفض دعوة المايك."); return; }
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
    if (data.type === "micAsk") {
      var whoA = String(data.from || "عضو");
      var verb = data.on ? "فتح" : "إغلاق";
      if (window.confirm(whoA + " يطلب " + verb + " المايك. هل توافق؟")) {
        /* ٢٤٥: الكراسي على السيرفر — الموافقة معناها mic_on / mic_off فعلي */
        if (data.on) { takeSeat(S.mySeat === null || S.mySeat === undefined ? firstFreeSeat() : S.mySeat); }
        else { leaveSeat(); }
        send({ t: "signal", to: from, data: { type: "micAck", on: !!data.on, name: name() } });
      } else {
        send({ t: "signal", to: from, data: { type: "micNack", name: name() } });
      }
      return;
    }
    if (data.type === "micAck") { logAdd(String(data.name || "عضو") + (data.on ? " فتح المايك." : " أغلق المايك.")); return; }
    if (data.type === "micNack") { logAdd(String(data.name || "عضو") + " رفض طلب المايك."); return; }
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
            send({ t: "signal", to: m.peer.id, data: { type: "profile", name: name(), photo: myPhoto(), pid: publicId() } });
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
      } else if (m.t === "mic") {
        S.seats = Array.isArray(m.seats) ? m.seats : [];
        S.mySeat = null;
        S.seats.forEach(function (sl, i) { if (sl && S.me && String(sl.id) === String(S.me.id)) S.mySeat = i; });
        S.micOn = S.mySeat !== null ? true : false;
        paint();
      } else if (m.t === "approved") {
        try {
          if (!m.user_id || !S.me || String(m.user_id) === String(S.me.id) || !S.unapproved) {
            if (String(m.user_id || "") === String((S.me && S.me.id) || "") || !m.user_id) {
              S.unapproved = false;
              micGate(false);
              if (APPROVE_POLL) { clearInterval(APPROVE_POLL); APPROVE_POLL = null; }
              paint();
            }
          }
        } catch (eAP) {}
      } else if (m.t === "mic_error") {
        var mc2 = String(m.code || "");
        if (mc2 === "seat_taken") msg("الكرسي ده اتاخد، جرّب كرسي تاني.", true);
        else if (mc2 === "bad_seat") msg("الكرسي غير متاح.", true);
        else if (mc2 === "not_yours") msg("الكرسي مش بتاعك.", true);
        else if (mc2 === "mic_not_approved") { S.unapproved = true; micGate(true); }
        else msg("تعذّر تغيير الكرسي.", true);
        send({ t: "mic" });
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
    if (S.isOwner) reqPollStart();
    setTimeout(function () { try { send({ t: "mic" }); } catch (eMC) {} }, 1200);
    setTimeout(maybeGreet, 700);
    setTimeout(maybeGreet, 2200);
    /* الزائر بيطلب هوية صاحب الغرفة من الأعضاء */
    function askMeta() {
      if (S.isOwner) return;
      Object.keys(S.peers || {}).forEach(function (pid) { send({ t: "signal", to: pid, data: { type: "metaReq" } }); });
    }
    setTimeout(askMeta, 900);
    setTimeout(askMeta, 2500);
    setTimeout(function () { try { paintHostChip(); } catch (eHC) {} }, 3000);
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
    S.pending = false;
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

  function paintWait() {
    var w = $("vrWait");
    if (w) w.classList.toggle("hidden", !S.pending);
    var c = $("vrWaitCode"); if (c) c.textContent = S.room || "—";
    var ow = $("vrWaitOwner");
    if (ow) ow.textContent = (S.hostName || "").trim() || "صاحب الغرفة";
  }
  function joinAsk(show, peerId, who) {
    var b = $("vrJoinAsk");
    if (!b) return;
    if (show) {
      S.askPeer = String(peerId || "");
      var tx = $("vrJoinAskTxt");
      if (tx) tx.textContent = (who || "عضو") + " يطلب الانضمام إلى غرفتك.";
    } else { S.askPeer = ""; }
    b.classList.toggle("hidden", !show);
  }
  var WAIT_POLL = null, REQ_POLL = null, INV_POLL = null;
  function stopWait() { if (WAIT_POLL) { clearInterval(WAIT_POLL); WAIT_POLL = null; } }
  function doJoin(c) {
    apiPost("/api/voice/room/join", { room_id: c }).then(function (j) {
      stopWait();
      S.pending = false; try { paintWait(); } catch (e) {}
      S.isOwner = String(publicId() || "") === String((j && j.room_id) || c);
      /* ٢٤٥: غير المعتمد بيدخل فورًا — المايك بس هو اللي مقفول */
      S.unapproved = !S.isOwner && j && j.approved !== undefined && Number(j.approved) === 0;
      S.joinPrice = Number((j && j.join_price) || 50);
      enterRoom((j && j.room_id) || c, j && j.ws_path);
      if (S.isOwner) reqPollStart();
      try { priceLoad(); } catch (ePL) {}
      if (S.unapproved) { noticeOnce(); approvalPoll(c); }
    }).catch(function (e) {
      var code = String((e && e.code) || "");
      if (code === "request_pending" || code === "need_access") { waitLoop(c); return; }
      stopWait(); S.pending = false; try { paintWait(); } catch (e2) {}
      msg(errText(e), true); showJoin();
    });
  }
  function waitLoop(c) {
    stopWait();
    WAIT_POLL = setInterval(function () { doJoin(c); }, 3000);
  }
  function askJoin(c) {
    return apiPost("/api/voice/room/request", { room: c }).then(function (j) {
      if (j && j.member) { doJoin(c); return; }
      S.pending = true; S.reqId = (j && j.request_id) || ""; S.room = c;
      /* ٢٤٥: شاشة الانتظار جوه الغرفة، مش على شاشة الانضمام */
      try { showRoom(); } catch (eSR) {}
      try { paintWait(); } catch (e) {}
      try { paintHostChip(); } catch (ePH6) {}
      try { paint(); } catch (ePT2) {}
      waitLoop(c);
    });
  }
  var APPROVE_POLL = null;
  var NOTICE_KEY = "wanees_join_notice_";
  function noticeOnce() {
    if (!S.room) return;
    try { if (localStorage.getItem(NOTICE_KEY + S.room)) return; localStorage.setItem(NOTICE_KEY + S.room, "1"); } catch (e) {}
    msg("أنت في الغرفة. المايك مقفول حتى يوافق صاحب الغرفة على انضمامك.", false);
  }
  function approvalPoll(c) {
    if (APPROVE_POLL) clearInterval(APPROVE_POLL);
    APPROVE_POLL = setInterval(function () {
      if (!S.unapproved || !S.room) { clearInterval(APPROVE_POLL); APPROVE_POLL = null; return; }
      apiPost("/api/voice/room/join", { room_id: c }).then(function (j) {
        if (j && j.approved !== undefined && Number(j.approved) === 1) {
          S.unapproved = false;
          clearInterval(APPROVE_POLL); APPROVE_POLL = null;
          try { micGate(false); } catch (eMG2) {}
          paint();
        }
      }).catch(function () {});
    }, 5000);
  }
  function micGate(show) {
    var g = $("vrMicGate");
    if (!g) return;
    var pr = $("vrMicGatePrice");
    if (pr) pr.textContent = arNum(S.joinPrice || 50);
    g.classList.toggle("hidden", !show);
  }
  function priceLoad() {
    if (!S.room) return;
    apiGet("/api/voice/room/join_price?room=" + encodeURIComponent(S.room)).then(function (j) {
      if (j && j.price !== undefined) S.joinPrice = Number(j.price);
    }).catch(function () {});
  }

  function reqPollStart() {
    if (REQ_POLL) { clearInterval(REQ_POLL); REQ_POLL = null; }
    if (!S.isOwner || !S.room) return;
    var tick = function () {
      if (!S.room || !S.isOwner) { if (REQ_POLL) { clearInterval(REQ_POLL); REQ_POLL = null; } return; }
      apiGet("/api/voice/room/requests?room=" + encodeURIComponent(S.room)).then(function (j) {
        reqRender((j && j.requests) || []);
      }).catch(function () {});
    };
    tick();
    REQ_POLL = setInterval(tick, 4000);
  }
  function reqRender(list) {
    var box = $("vrReqs"), lst = $("vrReqList");
    if (!box || !lst) return;
    lst.innerHTML = "";
    (list || []).forEach(function (r) {
      var d = document.createElement("div");
      d.className = "vr-req-row";
      if (r.photo) { var im = document.createElement("img"); im.src = r.photo; im.alt = ""; d.appendChild(im); }
      var b = document.createElement("b"); b.textContent = r.name || "عضو"; d.appendChild(b);
      var y = document.createElement("button"); y.type = "button"; y.textContent = "موافقة";
      y.addEventListener("click", function () { answerReq(r.id, true); });
      var n = document.createElement("button"); n.type = "button"; n.className = "no"; n.textContent = "رفض";
      n.addEventListener("click", function () { answerReq(r.id, false); });
      d.appendChild(y); d.appendChild(n);
      lst.appendChild(d);
    });
    box.classList.toggle("hidden", !(list && list.length));
  }
  function answerReq(id, ok) {
    apiPost("/api/voice/room/request/answer", { request_id: id, accept: !!ok }).then(function () {
      msg(ok ? "تمت الموافقة على الانضمام." : "تم رفض الطلب.", false);
      reqPollStart();
    }).catch(function (e) { msg(errText(e), true); });
  }
  function invitesLoad() {
    apiGet("/api/voice/room/invites").then(function (j) {
      var box = $("vrInvites");
      if (!box) return;
      var list = (j && j.invites) || [];
      box.innerHTML = "";
      list.forEach(function (v2) {
        var d = document.createElement("div");
        d.className = "vr-invite-card";
        var tx = document.createElement("span"); tx.className = "t";
        var b = document.createElement("b"); b.textContent = (v2.from_name || "صاحب الغرفة") + " يدعوك";
        tx.appendChild(b);
        tx.appendChild(document.createTextNode(" · غرفة " + (v2.room_name || v2.room || "")));
        d.appendChild(tx);
        var y = document.createElement("button"); y.type = "button"; y.textContent = "قبول";
        y.addEventListener("click", function () { answerInvite(v2, true); });
        var n = document.createElement("button"); n.type = "button"; n.className = "ghost"; n.textContent = "رفض";
        n.addEventListener("click", function () { answerInvite(v2, false); });
        d.appendChild(y); d.appendChild(n);
        box.appendChild(d);
      });
      box.classList.toggle("hidden", !list.length);
    }).catch(function () {});
  }
  function answerInvite(v2, ok) {
    apiPost("/api/voice/room/invite/answer", { invite_id: v2.id, accept: !!ok }).then(function () {
      invitesLoad();
      if (ok) { joinRoom(v2.room); }
      else msg("تم رفض الدعوة.", false);
    }).catch(function (e) { msg(errText(e), true); });
  }
  function inviteSend() {
    var i = $("vrInviteId");
    var pid = i ? String(i.value || "").trim() : "";
    if (!pid) { msg("اكتب معرّف الشخص.", true); return; }
    apiPost("/api/voice/room/invite", { room: S.room, public_id: pid }).then(function (j) {
      if (i) i.value = "";
      msg((j && j.to_name ? ("تم إرسال الدعوة إلى " + j.to_name + ".") : "تم إرسال الدعوة."), false);
    }).catch(function (e) { msg(errText(e), true); });
  }

  function joinRoom(code, silent) {
    var c = String(code || ($("voiceJoinInput") && $("voiceJoinInput").value) || "").trim().toUpperCase();
    if (!c) { if (!silent) msg("اكتب كود الغرفة أولًا.", true); return; }
    if (!silent) msg("جارٍ الانضمام…");
    /* ٢٤٥: مفيش كارت انتظار حاجب — بندخل ونطلب، والمايك بس هو اللي مقفول */
    S.room = c;
    try { msg(""); } catch (eMG) {}
    doJoin(c);
    askJoin(c).catch(function (err) {
      S.pending = false; try { paintWait(); } catch (ePW2) {}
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
    S.pending = false; try { paintWait(); } catch (ePW2) {} try { joinAsk(false); } catch (eJA) {}
    try { stopWait(); } catch (eSW) {}
    if (REQ_POLL) { clearInterval(REQ_POLL); REQ_POLL = null; }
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
    var eh = $("vrLogEmpty"); if (eh) eh.classList.add("hidden");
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

  function giftRender(who, gift, to) {
    try { giftStage({ gift: gift, from: who, to: to || "" }); } catch (eGS) {}
    try { tickerShow((who || "عضو") + " أرسل " + (GIFTS[gift] || "هدية")); } catch (eTK) {}
    /* ٢٤٥: مفيش إعلان مكرر — المسرح هو الإعلان الوحيد جوه الغرفة */
  }

  function sendGift(gift) {
    if (!GIFTS[gift]) return;
    /* ٢٤٥: المستلم بمعرّف يفهمه السيرفر — public_id، والافتراضي صاحب الغرفة */
    var to = String(S.giftTo || S.room || "");
    /* ٢٤٥: ما ينفعش تهدي نفسك */
    if (to && String(to) === String(publicId() || "")) {
      msg("لا يمكنك إرسال هدية لنفسك.", true);
      S.giftTo = "";
      return;
    }
    try { announceSend(gift); } catch (eAN) {}
    giftRender(name(), gift, to);
    Object.keys(S.peers).forEach(function (id) {
      send({ t: "signal", to: id, data: { type: "gift", gift: gift, name: name(), to: to } });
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

  /* ٢٤٤: دعوة المايك — المقعد بيتاخد بموافقة العضو */
  var seatPick = "";
  function seatSheet(show) {
    var sh = $("vrSeatSheet");
    if (!sh) return;
    if (show) {
      seatPick = "";
      var list = $("vrSeatList");
      if (list) {
        list.innerHTML = "";
        var ids = Object.keys(S.peers || {});
        if (!ids.length) {
          var em = document.createElement("div");
          em.className = "vr-mem-row";
          em.textContent = "لا يوجد أعضاء آخرون في الغرفة الآن.";
          list.appendChild(em);
        }
        ids.forEach(function (id) {
          var pr = S.peers[id] || {};
          var d = document.createElement("div");
          d.className = "vr-mem-row";
          d.setAttribute("data-pick", id);
          d.style.cursor = "pointer";
          if (pr.photo) {
            var im = document.createElement("img"); im.src = pr.photo; im.alt = ""; d.appendChild(im);
          } else {
            var ph = document.createElement("span"); ph.className = "vr-mem-ph"; ph.textContent = String(pr.name || "ع").slice(0, 1); d.appendChild(ph);
          }
          var b = document.createElement("b"); b.textContent = pr.name || "عضو"; d.appendChild(b);
          var i = document.createElement("i"); i.textContent = pr.micOn ? "على المايك" : ""; d.appendChild(i);
          d.addEventListener("click", function () {
            seatPick = id;
            [].slice.call(list.children).forEach(function (c) { c.style.outline = ""; });
            d.style.outline = "1px solid rgba(239,199,120,.8)";
          });
          list.appendChild(d);
        });
      }
    }
    sh.classList.toggle("hidden", !show);
  }

  function micMenu(show, targetId) {
    var m = $("vrMicMenu");
    if (!m) return;
    if (show) {
      S.menuTarget = String(targetId || "");
      var who = $("vrMicMenuWho");
      var nm = S.menuTarget && S.peers[S.menuTarget] ? (S.peers[S.menuTarget].name || "عضو") : "";
      if (who) who.textContent = nm ? ("خيارات: " + nm) : "خيارات المايك";
    }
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

  function firstFreeSeat() {
    if (Array.isArray(S.seats)) {
      for (var i = 0; i < S.seats.length; i++) { if (!S.seats[i]) return i; }
    }
    return 0;
  }
  function takeSeat(i) {
    if (S.unapproved) { micGate(true); return; }
    if (!S.ws) { msg("لسه بنتصل بالغرفة…", true); return; }
    var go = function () {
      send({ t: "mic_on", seat: i });
      setTimeout(function () { send({ t: "mic" }); }, 600);
    };
    if (S.micReady || S.local) { go(); return; }
    micStart().then(function () { go(); })
      .catch(function () { msg("تعذّر تشغيل المايك — تقدر تسمع بس.", true); });
  }
  function leaveSeat() {
    if (S.mySeat === null || S.mySeat === undefined) { setMic(false); return; }
    send({ t: "mic_off", seat: S.mySeat });
    setTimeout(function () { send({ t: "mic" }); }, 400);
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
    if (mm) mm.addEventListener("click", function (e) {
      e.preventDefault();
      if (S.pending) { msg("لازم موافقة صاحب الغرفة الأول.", true); return; }
      var hidden = $("vrMicMenu").classList.contains("hidden");
      micMenu(hidden, "");
    });
    var menu = $("vrMicMenu");
    if (menu) menu.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("[data-act]") : null;
      if (!b) return;
      var act = b.getAttribute("data-act");
      micMenu(false);
      if (act === "open" || act === "close") {
        var want = (act === "open");
        if (!S.menuTarget) { if (want) { takeSeat(S.mySeat === null ? firstFreeSeat() : S.mySeat); } else { leaveSeat(); } return; }
        var tgt = S.menuTarget;
        if (tgt) {
          var tnm = (S.peers[tgt] && S.peers[tgt].name) || "العضو";
          send({ t: "signal", to: tgt, data: { type: "micAsk", on: want, from: name() } });
          logAdd("تم إرسال طلب " + (want ? "فتح" : "إغلاق") + " المايك إلى " + tnm + ".");
          S.menuTarget = "";
          return;
        }
        setMic(want);
      }
      else if (act === "down") {
        if (S.menuTarget) {
          send({ t: "signal", to: S.menuTarget, data: { type: "down", id: String(S.me && S.me.id) } });
          logAdd("تم طلب نزول العضو من المايك.");
          S.menuTarget = "";
          return;
        }
        var me = String(S.me && S.me.id);
        S.micOn = false;
        if (S.local) S.local.getAudioTracks().forEach(function (t) { t.enabled = false; });
        paint(); micBroadcast();
        Object.keys(S.peers).forEach(function (pid) { send({ t: "signal", to: pid, data: { type: "down", id: me } }); });
        logAdd("تم النزول من المايك.");
      } else if (act === "ban") { var bp = S.menuTarget || firstPeerId(); if (bp) banPeer(bp); else msg("لا يوجد عضو آخر في الغرفة.", true); }
      else if (act === "pin") { var pp2 = S.menuTarget || firstPeerId(); if (pp2) pinPeer(pp2); else msg("لا يوجد عضو آخر في الغرفة.", true); }
      else if (act === "gift") {
        var gp = S.menuTarget && S.peers[S.menuTarget];
        if (!gp) { msg("اختر عضوًا أولًا.", true); return; }
        S.giftTo = String(gp.public_id || "");
        if (!S.giftTo) { msg("معرّف العضو لم يصل بعد، جرّب بعد لحظة.", true); return; }
        S.menuTarget = "";
        giftSheet(true);
      }
      else if (act === "details") {
        var dp = (S.menuTarget && S.peers[S.menuTarget]) || null;
        if (dp) msg("تفاصيل: " + (dp.name || "عضو") + " · " + (dp.micOn ? "على المايك" : "ليس على المايك"), false);
        else msg("لا تفاصيل متاحة.", true);
      }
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
    var vtop = document.querySelector("#voiceRoom .vr-top");
    if (vtop) vtop.addEventListener("click", function (e) {
      var t = e.target;
      if (t && t.closest && t.closest("button")) return;
      membersOpen();
    });
    var jy = $("vrJoinYes");
    if (jy) jy.addEventListener("click", function () {
      var pid = S.askPeer;
      if (pid) send({ t: "signal", to: pid, data: { type: "joinOk" } });
      logAdd("تمت الموافقة على طلب انضمام.");
      joinAsk(false);
    });
    var jn = $("vrJoinNo");
    if (jn) jn.addEventListener("click", function () {
      var pid2 = S.askPeer;
      if (pid2) send({ t: "signal", to: pid2, data: { type: "joinNo" } });
      joinAsk(false);
    });
    var mp = $("vrMicGatePay");
    if (mp) mp.addEventListener("click", function () {
      micGate(false);
      apiPost("/api/voice/room/join/pay", { room_id: S.room }).then(function (j) {
        S.unapproved = false;
        if (APPROVE_POLL) { clearInterval(APPROVE_POLL); APPROVE_POLL = null; }
        paint();
        var sp = j && j.split;
        msg(sp && sp.owner_share !== undefined
          ? ("تم الدفع · للمالك " + sp.owner_share + " وللمنصة " + sp.platform_share + " · رصيدك: " + j.balance + " مسة.")
          : (j && j.balance !== undefined ? ("تم الدفع · رصيدك: " + j.balance + " مسة.") : "تم الدفع، المايك متاح الآن."), false);
      }).catch(function (e) {
        var st = Number(e && e.status);
        if (st === 404) msg("الدفع غير مُفعَّل بعد على الخادم — لم يُخصم منك أي مبلغ.", true);
        else if (st === 402) msg("رصيدك لا يكفي للانضمام الفوري.", true);
        else msg("تعذّر إتمام الدفع الآن، حاول بعد قليل.", true);
      });
    });
    var mw = $("vrMicGateWait");
    if (mw) mw.addEventListener("click", function () { micGate(false); });
    var jpb = $("vrJoinPriceBtn");
    if (jpb) jpb.addEventListener("click", function () {
      var pi = $("vrJoinPrice");
      var price = pi ? Number(pi.value) : NaN;
      if (!isFinite(price) || price < 0) { msg("أدخل سعرًا صحيحًا.", true); return; }
      apiPost("/api/voice/room/join_price", { room_id: S.room, price: price }).then(function () {
        S.joinPrice = price;
        msg(price > 0 ? ("تم حفظ سعر الانضمام: " + price + " مسة.") : "تم إيقاف الانضمام المدفوع.", false);
      }).catch(function (e) {
        if (Number(e && e.status) === 404) msg("تعديل السعر غير مُفعَّل بعد على الخادم.", true);
        else msg("تعذّر حفظ السعر الآن.", true);
      });
    });
    var ib = $("vrInviteBtn");
    if (ib) ib.addEventListener("click", function () { inviteSend(); });
    var wc = $("vrWaitCancel");
    if (wc) wc.addEventListener("click", function () { stopWait(); try { leave(false); } catch (eWC) {} });
    var mc = $("vrMemClose"); if (mc) mc.addEventListener("click", membersClose);
    var sc = $("vrSeatClose"); if (sc) sc.addEventListener("click", function () { seatSheet(false); });
    var ss = $("vrSeatSend");
    if (ss) ss.addEventListener("click", function () {
      if (!seatPick) { msg("اختر عضوًا أولًا.", true); return; }
      send({ t: "signal", to: seatPick, data: { type: "micInvite", from: name() } });
      seatSheet(false);
      msg("تم إرسال دعوة المايك.", false);
    });
    var rn = $("vrRoomNameBtn"); if (rn) rn.addEventListener("click", function () { membersClose(); editName(); });
    var pb = $("vrMePhotoBtn"); var pf = $("vrMePhotoFile");
    if (pb && pf) {
      pb.addEventListener("click", function () { pf.click(); });
      pf.addEventListener("change", function () { if (pf.files && pf.files[0]) meSavePhoto(pf.files[0]); });
    }
    var rpf = $("vrRoomPhotoFile");
    var rpb2 = $("vrRoomPhotoBtn");
    if (rpb2 && rpf) rpb2.addEventListener("click", function () { if (S.isOwner) rpf.click(); });
    if (rpf) rpf.addEventListener("change", function () {
      if (rpf.files && rpf.files[0]) meSavePhoto(rpf.files[0], "room");
    });
    var ms = $("vrMemSave");
    if (ms) ms.addEventListener("click", function () {
      if (S.isOwner) {
        var rnIn2 = $("vrRoomNameInput"), sl2 = $("vrRoomSlogan");
        if (rnIn2) nameSave(rnIn2.value);
        if (sl2) { store(SLOGAN_KEY + S.room, String(sl2.value || "").trim().slice(0, 160)); }
        try { paintSlogan(); } catch (ePS) {}
        try { metaSend(); } catch (eMS) {}
      }
      var inp = $("vrMeName");
      var nm = inp ? String(inp.value || "").trim() : "";
      profileSave(nm ? { name: nm } : {});
      membersClose();
    });
    var bb = $("voiceBgBtn");
    if (bb) bb.addEventListener("click", function () {
      if (!S.isOwner) { msg("خلفية الغرفة يغيّرها صاحب الغرفة فقط.", false); return; }
      /* ٢٣٩: القواعد أولًا، وبعدها التغيير المجاني مرة كل أسبوع */
      var last = 0;
      try { last = Number(localStorage.getItem("wanees_bg_last") || 0); } catch (eBL) {}
      var week = 7 * 24 * 60 * 60 * 1000;
      if (last && (Date.now() - last) < week) {
        /* ٢٤٢: أي خصم بيبان مبلغه بالظبط وبيتأكد قبل ما يتم */
        var left = Math.ceil((week - (Date.now() - last)) / (24 * 60 * 60 * 1000));
        var pay = $("vrBgPay"), note = $("vrBgPayNote");
        var ar = String(left).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)); });
        if (note) note.textContent = "باقي " + ar + " يومًا على التغيير المجاني.";
        /* ٢٤٥: نسأل السيرفر الأول — الرصيد والتكلفة منه هو */
        apiGet("/api/voice/bg/charge?room=" + encodeURIComponent(S.room)).then(function (st) {
          if (st && st.free_available) { pickBg(); return; }
          if (note) note.textContent = "باقي " + ar + " يومًا على التغيير المجاني. التكلفة " + arNum((st && st.cost) || 50) + " مسة، ورصيدك " + arNum((st && st.balance) || 0) + " مسة.";
          if (st && st.can_pay === false) {
            msg("رصيدك لا يكفي للتغيير الإضافي. لم يُخصم منك أي مبلغ.", true);
            return;
          }
          if (pay) pay.classList.remove("hidden");
        }).catch(function () {
          if (pay) pay.classList.remove("hidden");
        });
        return;
        msg("التغيير الإضافي يكلّف ٥٠ مسة — باقي " + left + " يومًا.", false);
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
    var pn = $("vrBgPayNo");
    if (pn) pn.addEventListener("click", function () {
      var pay = $("vrBgPay");
      if (pay) pay.classList.add("hidden");
    });
    var py = $("vrBgPayYes");
    if (py) py.addEventListener("click", function () {
      var pay = $("vrBgPay"), note = $("vrBgPayNote");
      py.disabled = true;
      /* ٢٤٥: كل محاولة بنونس فريد — إعادة المحاولة ما تخصمش مرتين */
      var nonce = "bg-" + String(Date.now()) + "-" + String(Math.random()).slice(2, 10);
      apiPost("/api/voice/bg/charge", { room_id: S.room, cost: 50, nonce: nonce })
        .then(function (j) {
          try { localStorage.setItem("wanees_bg_last", String(Date.now())); } catch (ePC) {}
          if (pay) pay.classList.add("hidden");
          if (j && j.duplicate) msg("العملية كانت مسجّلة بالفعل — لم يُخصم مبلغ إضافي.", false);
          else if (j && j.free) msg("تم التغيير مجانًا.", false);
          else if (j && j.charged) msg("تم خصم " + arNum(j.cost || 50) + " مسة. رصيدك: " + arNum(j.balance) + ".", false);
          pickBg();
        })
        .catch(function (e) {
          py.disabled = false;
          var st = e && Number(e.status);
          if (st === 402) {
            var sh = (e && e.shortfall) || 0;
            if (note) note.textContent = "رصيدك لا يكفي. ينقصك " + arNum(sh) + " مسة. لم يُخصم منك أي مبلغ.";
          } else if (st === 403) {
            if (note) note.textContent = "تغيير الخلفية الإضافي لصاحب الغرفة فقط.";
          } else if (st === 401) {
            if (note) note.textContent = "سجّل الدخول أولًا لتغيير الخلفية.";
          } else {
            if (note) note.textContent = "تعذّر إتمام الخصم الآن، حاول بعد قليل. لم يُخصم منك أي مبلغ.";
          }
        });
    });
    /* أيقونات الهدايا SVG بدل الإيموجي */
    try {
      [].slice.call(document.querySelectorAll(".vr-gifts [data-gift]")).forEach(function (b) {
        var g = b.getAttribute("data-gift");
        if (g && GIFTS[g]) b.innerHTML = giftIcon(g) + "<span>" + GIFTS[g] + '</span><i class="vr-gift-price">' + (GIFT_COINS[g] || 1) + " مسة</i>";
      });
    } catch (eGI) {}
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
      document.body.classList.remove("gb-on");
      if (!code) return;
      try { openScreen(); } catch (e0) {}
      setTimeout(function () { joinRoom(code); }, 400);
    });
  } catch (eGB) {}
  try { announceStart(); } catch (eAS) {}

  window.WaneesVoice = { open: openScreen, close: closeScreen, forceClose: forceClose, leave: leave };
})();
