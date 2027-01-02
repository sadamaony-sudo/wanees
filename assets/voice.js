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

  var MAX = 6;
  var STUN = [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }];

  var S = {
    room: "",
    ws: null,
    me: null,
    peers: {},       /* id → {id, name, state} */
    pcs: {},         /* id → RTCPeerConnection */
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
      '<span class="voice-mic-orb">' + MIC_SVG +
        '<i class="voice-ini">' + (String(p.name || "?").trim().charAt(0) || "?") + "</i>" +
      "</span>" +
      '<b class="voice-name"></b>' +
      '<span class="voice-state"></span>';
    d.querySelector(".voice-name").textContent = p.name || "عضو";
    return d;
  }

  function paint() {
    var g = $("voiceGrid");
    if (!g) return;
    g.innerHTML = "";
    var all = [];
    if (S.me) all.push({ id: S.me.id, name: S.me.name, self: true, state: "connected" });
    Object.keys(S.peers).forEach(function (id) {
      var p = S.peers[id];
      all.push({ id: id, name: p.name, state: p.state || "connecting" });
    });
    all.forEach(function (p) {
      /* كارت صاحب الغرفة فوق هو اللي شايل الاسم والمعرّف — المقعد بيسيب الحد الأدنى */
      if (p.self) p = { id: p.id, name: "أنت", self: true, state: p.state };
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
    var payload = { type: "meta", name: roomName(), bg: S.room ? read(BG_KEY + S.room) : "" };
    Object.keys(S.peers).forEach(function (id) { send({ t: "signal", to: id, data: payload }); });
  }
  function metaApply(d) {
    if (!S.room || S.isOwner) return;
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
      var a = document.getElementById("voiceAudio-" + id);
      if (!a) {
        a = document.createElement("audio");
        a.id = "voiceAudio-" + id;
        a.autoplay = true;
        a.setAttribute("playsinline", "");
        document.body.appendChild(a);
      }
      a.srcObject = stream;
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
        warn("تعذّر توصيل صوت " + (p.name || "عضو") + ". جرّب تخرج وتدخل الغرفة تاني، أو قول له يشغّل المايك من جديد.");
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
            warn("الصوت مع " + (q.name || "عضو") + " مااتوصلش. الشبكة عندكم بتعطّل الاتصال المباشر.");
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
    S.room = ""; S.me = null; S.peers = {}; S.retry = 0;
    clearWarn();
    store(KEEP_KEY, null);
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
    var gb = $("voiceGiftBtn");
    if (gb) gb.addEventListener("click", function () { msg("الهدايا قريبًا — بنجهزها.", false); });
    [
      ["vrMsgsBtn", "الرسائل"], ["vrMusicBtn", "الموسيقى"],
      ["vrGamesBtn", "الألعاب"], ["vrEmojiBtn", "الإيموجي"], ["vrChatSlot", "الكتابة في الغرفة"]
    ].forEach(function (p) {
      var el = $(p[0]);
      if (el) el.addEventListener("click", function () { msg(p[1] + " قريبًا.", false); });
    });
    var mb = $("voiceMenuBtn"); if (mb) mb.addEventListener("click", function () { openMenu(); });
    var mc = $("voiceMenuCancel"); if (mc) mc.addEventListener("click", function () { closeMenu(); });
    var kp = $("voiceKeep"); if (kp) kp.addEventListener("click", function () { keepRoom(); });
    var ex = $("voiceExitRoom"); if (ex) ex.addEventListener("click", function () { exitRoom(); });
    var ne = $("voiceNameEdit"); if (ne) ne.addEventListener("click", function () { editName(); });
    var bb = $("voiceBgBtn");
    if (bb) bb.addEventListener("click", function () {
      if (!S.isOwner) { msg("خلفية الغرفة يغيّرها صاحب الغرفة بس.", false); return; }
      pickBg();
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

  window.WaneesVoice = { open: openScreen, close: closeScreen, forceClose: forceClose, leave: leave };
})();
