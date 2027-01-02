/* ============================================================
   ونيس · الغرفة الصوتية (٢١٨)
   ------------------------------------------------------------
   ستة أشخاص كحد أقصى، صوت مباشر بين الأجهزة (WebRTC mesh).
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
    closing: false,
    /* ٢١٩ */
    public: false,          /* الغرفة دي هي الغرفة العامة؟ */
    publicRoom: "",         /* كود الغرفة العامة الشغالة دلوقتي */
    beatTimer: null,
    balance: 0,
    giftPeer: "",           /* مين هياخد الهدية */
    giftName: "",
    anas: {},               /* مستويات الصوت لكل مقعد */
    raf: null,
    prog: null,             /* مسار صوت ونيس اللي بيتبعت للغرفة */
    wnBusy: false,
    wnWelcome: false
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

  function closeScreen() {
    var s = $("voiceScreen");
    if (s) { s.classList.remove("open"); s.setAttribute("aria-hidden", "true"); }
    leave(true);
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
    listLoad();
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
      if (p.self) el.classList.remove("sel");
      else {
        if (S.giftPeer === p.id) el.classList.add("sel");
        el.setAttribute("role", "button");
        el.setAttribute("tabindex", "0");
        el.setAttribute("title", "اختَر " + p.name + " للهدية");
        (function (id, nm) {
          el.addEventListener("click", function () {
            S.giftPeer = (S.giftPeer === id) ? "" : id;
            S.giftName = nm;
            paint();
            if (S.giftPeer) msg("الهدية هتكون لـ " + nm, false);
          });
        })(p.id, p.name);
      }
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
      if (S.me) levelWatch(S.me.id, stream);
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
    if (S.prog) addProgTo(id);
    pc.onicecandidate = function (e) {
      if (e.candidate) send({ t: "signal", to: id, data: { type: "candidate", candidate: e.candidate } });
    };
    pc.ontrack = function (e) {
      var stream = e.streams && e.streams[0];
      if (!stream) return;
      S.streams[id] = stream;
      levelWatch(id, stream);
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
    if (S.anas[id]) delete S.anas[id];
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
    if (data.type === "gift") { giftApply(data); return; }
    if (data.type === "chat") {
      bubble(String(data.from || "عضو"), String(data.text || ""));
      logAdd(String(data.from || "عضو") + ": " + String(data.text || ""));
      return;
    }
    if (data.type === "react") { reactFly(String(data.e || "❤️"), from); return; }
    if (data.type === "wn") { S.wnCool = Date.now() + 20000; return; }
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
          if (S.isOwner && !S.wnWelcome) { S.wnWelcome = true; setTimeout(function () { wnAsk("hello"); }, 1400); }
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
    beatStart();
    levelsStart();
    jewelsLoad();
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

  function createRoom(publicRoom) {
    msg("جارٍ إنشاء الغرفة…");
    apiPost("/api/voice/room/create", {}).then(function (j) {
      msg("");
      if (!j || !j.room_id) { msg("لم يُرجع الخادم كود غرفة.", true); return; }
      S.isOwner = true;
      S.public = !!publicRoom;
      if (S.public) store(NAME_KEY + String(j.room_id).toUpperCase(), "الغرفة العامة");
      enterRoom(j.room_id, j.ws_path);
    }).catch(function (err) { msg(errText(err), true); });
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
    });
  }

  function leave(silent) {
    S.closing = true;
    if (S.room) send({ t: "bye" });
    /* ٢١٩: نسيب الدليل ونوقف المؤثرات */
    if (S.room && !Object.keys(S.peers).length) {
      try {
        apiPost("/api/voice/rooms/leave", {
          room_id: S.room,
          host: S.isOwner ? ((S.me && S.me.name) || name()) : ""
        }).catch(function () {});
      } catch (e) {}
    }
    beatStop();
    levelsStop();
    giftClose();
    reactsToggle(false);
    stopProgram();
    disconnectSocket();
    Object.keys(S.pcs).forEach(function (id) { closePeer(id); });
    if (S.local) { S.local.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); S.local = null; }
    S.micReady = false;
    S.room = ""; S.me = null; S.peers = {}; S.retry = 0; S.giftPeer = ""; S.giftName = ""; S.public = false;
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
    if (gb) gb.addEventListener("click", function () { giftOpen(); });
    var gx = $("vrGiftClose"); if (gx) gx.addEventListener("click", function () { giftClose(); });
    var gs = $("vrGiftSheet");
    if (gs) gs.addEventListener("click", function (e) { if (e.target === gs) giftClose(); });
    var eb = $("vrEmojiBtn");
    if (eb) eb.addEventListener("click", function () { reactsToggle(); });
    var rb = $("vrReacts");
    if (rb) {
      rb.addEventListener("click", function (e) {
        var b = e.target && e.target.closest ? e.target.closest("button[data-react]") : null;
        if (b) reactSend(b.getAttribute("data-react"));
      });
    }
    var ci = $("vrChatInput");
    if (ci) ci.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); chatSend(); }
    });
    var cs = $("vrChatSend"); if (cs) cs.addEventListener("click", function () { chatSend(); });
    var wb = $("vrWaneesBtn");
    if (wb) wb.addEventListener("click", function () { wnAsk("topic"); });
    var rf = $("voiceRefresh"); if (rf) rf.addEventListener("click", function () { listLoad(); });
    var pb = $("voicePublic"); if (pb) pb.addEventListener("click", function () { publicTap(); });
    [
      ["vrMsgsBtn", "الرسائل"], ["vrMusicBtn", "الموسيقى"], ["vrGamesBtn", "الألعاب"]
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

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { bind(); reactBuild(); });
  else { bind(); reactBuild(); }


  /* ==========================================================
     ٢١٩: الغرف الشغالة + الجواهر والهدايا + حضور الغرفة
     ========================================================== */

  function apiGet(path) {
    var base = backend();
    if (!base) return Promise.reject({ status: 0, code: "no-backend" });
    return fetch(base + path, { headers: { Authorization: "Bearer " + token() } })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = {};
          try { j = JSON.parse(t) || {}; } catch (e) { j = {}; }
          if (!r.ok) throw { status: r.status, code: String(j.error || ("HTTP" + r.status)) };
          return j;
        });
      });
  }

  /* ---------- دليل الغرف: مين شغال دلوقتي ---------- */
  function listLoad() {
    var box = $("voiceList");
    if (!box) return;
    apiGet("/api/voice/rooms").then(function (j) {
      listPaint((j && j.rooms) || []);
    }).catch(function () {
      listPaint(null);
    });
  }

  function listPaint(rooms) {
    var box = $("voiceList");
    var pub = $("voicePublic");
    S.publicRoom = "";
    if (!box) return;
    box.innerHTML = "";
    if (rooms === null) {
      var e = document.createElement("p");
      e.className = "vr-list-empty";
      e.textContent = "تعذّر تحميل الغرف. اكتب كود الغرفة أو أنشئ غرفة جديدة.";
      box.appendChild(e);
    } else if (!rooms.length) {
      var e2 = document.createElement("p");
      e2.className = "vr-list-empty";
      e2.textContent = "مفيش غرفة شغالة دلوقتي. افتح الغرفة العامة وخلي حد يدخل معاك — أول واحد يفتحها بيبان للباقي.";
      box.appendChild(e2);
    } else {
      rooms.forEach(function (r) {
        if (r && r.is_public && !S.publicRoom) S.publicRoom = String(r.room_id || "");
        box.appendChild(roomCard(r));
      });
    }
    if (pub) pub.textContent = S.publicRoom ? "ادخل الغرفة العامة" : "افتح الغرفة العامة";
  }

  function roomCard(r) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "vr-room-card" + (r && r.is_public ? " pub" : "");
    var n = Math.max(1, Math.min(MAX, Number(r && r.count) || 1));
    b.innerHTML = '<span class="vrc-dot" aria-hidden="true"></span>' +
      '<span class="vrc-txt"><b></b><i></i></span>' +
      '<span class="vrc-count"><b>' + n + '</b>/' + MAX + '</span>';
    var nm = String((r && r.name) || "غرفة بدون اسم");
    b.querySelector(".vrc-txt b").textContent = nm;
    b.querySelector(".vrc-txt i").textContent = (r && r.is_public)
      ? "الغرفة العامة" + (r.host ? " · " + String(r.host) : "")
      : ((r && r.host) ? String(r.host) : "غرفة");
    b.addEventListener("click", function () { joinRoom(String(r.room_id || "")); });
    return b;
  }

  function publicTap() {
    if (S.publicRoom) { joinRoom(S.publicRoom); return; }
    createRoom(true);
  }

  /* نبضة كل ٢٠ ثانية: الغرفة بتبان في القائمة طول ما فيها حد */
  function beatNow() {
    if (!S.room) return;
    apiPost("/api/voice/rooms/beat", {
      room_id: S.room,
      name: roomName(),
      count: 1 + Object.keys(S.peers).length,
      host: S.isOwner ? ((S.me && S.me.name) || name()) : "",
      public: S.public ? 1 : 0
    }).catch(function () {});
  }
  function beatStart() { beatStop(); beatNow(); S.beatTimer = setInterval(beatNow, 20000); }
  function beatStop() { if (S.beatTimer) { clearInterval(S.beatTimer); S.beatTimer = null; } }

  /* ---------- الجواهر والهدايا ---------- */
  var GIFTS = [
    { id: "rose",   n: "وردة",       p: 1,   tier: 1, svg: '<path d="M12 9.6c0-2 1.5-3.6 3.4-3.6s3.4 1.6 3.4 3.6-1.5 3.6-3.4 3.6"/><path d="M12 13c-1.9 0-3.4-1.6-3.4-3.6S10.1 5.8 12 5.8"/><path d="M12 13v7.2"/><path d="M12 16.2c-2.1 0-3.4-1.1-3.9-2.5"/><path d="M12 17.6c2.1 0 3.4-1.1 3.9-2.5"/>' },
    { id: "heart",  n: "قلب",        p: 3,   tier: 1, svg: '<path d="M12 20.2s-7.2-4.4-7.2-9.2a4.1 4.1 0 0 1 7.2-2.7 4.1 4.1 0 0 1 7.2 2.7c0 4.8-7.2 9.2-7.2 9.2z"/>' },
    { id: "star",   n: "نجمة",       p: 5,   tier: 1, svg: '<path d="M12 4.2l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4L4.2 9.9l5.4-.8z"/>' },
    { id: "coffee", n: "فنجان قهوة", p: 10,  tier: 2, svg: '<path d="M5 8.2h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 9.2h2.2a2.8 2.8 0 0 1 0 5.6H16"/><path d="M8.2 5.4c0-1 1-1.4 1-2.2M11.6 5.4c0-1 1-1.4 1-2.2"/>' },
    { id: "crown",  n: "تاج",        p: 25,  tier: 2, svg: '<path d="M4 17.6h16"/><path d="M5 17.6 3.6 9.4l4.7 3.2L12 6.2l3.7 6.4 4.7-3.2L19 17.6z"/>' },
    { id: "ring",   n: "خاتم",       p: 60,  tier: 3, svg: '<circle cx="12" cy="15" r="4.2"/><path d="M12 10.8 9.8 8.4 12 5.6l2.2 2.8z"/>' },
    { id: "castle", n: "قصر",        p: 150, tier: 3, svg: '<path d="M4 20.2V9.4h3v2h3v-2h4v2h3v-2h3v10.8z"/><path d="M10 20.2v-4h4v4"/>' }
  ];
  function giftIcon(g, cls) {
    return '<svg class="' + (cls || "g-svg") + '" viewBox="0 0 24 24" aria-hidden="true">' + g.svg + "</svg>";
  }
  function giftById(id) {
    for (var i = 0; i < GIFTS.length; i++) if (GIFTS[i].id === id) return GIFTS[i];
    return null;
  }
  function nonce() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  function paintJewels() {
    var a = $("vrJewels") && $("vrJewels").querySelector("b");
    if (a) a.textContent = String(S.balance);
    var b = $("vrGiftBal") && $("vrGiftBal").querySelector("b");
    if (b) b.textContent = String(S.balance);
    var grid = $("vrGiftGrid");
    if (grid) {
      for (var i = 0; i < grid.children.length; i++) {
        var cell = grid.children[i];
        var g = giftById(cell.getAttribute("data-gift"));
        if (!g) continue;
        cell.disabled = S.balance < g.p;
      }
    }
  }

  function jewelsLoad() {
    apiGet("/api/jewels").then(function (j) {
      S.balance = Number(j && j.balance) || 0;
      paintJewels();
      if (j && j.daily && j.daily.available) claimDaily();
    }).catch(function () {});
  }
  function claimDaily() {
    apiPost("/api/jewels/daily", {}).then(function (j) {
      if (!j) return;
      S.balance = Number(j.balance) || 0;
      paintJewels();
      if (j.added) msg("+" + j.added + " جوهرة هدية اليوم.", false);
    }).catch(function () {});
  }

  function giftTarget() {
    if (S.giftPeer && S.peers[S.giftPeer]) return { id: S.giftPeer, name: S.peers[S.giftPeer].name };
    var ids = Object.keys(S.peers);
    if (ids.length) return { id: ids[0], name: S.peers[ids[0]].name };
    return null;
  }

  function giftOpen() {
    var sheet = $("vrGiftSheet");
    if (!sheet) return;
    var grid = $("vrGiftGrid");
    if (grid && !grid.children.length) {
      GIFTS.forEach(function (g) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "vr-gift-cell t" + g.tier;
        b.setAttribute("data-gift", g.id);
        b.innerHTML = '<span class="g-e">' + giftIcon(g) + '</span><span class="g-n"></span><span class="g-p"></span>';
        b.querySelector(".g-n").textContent = g.n;
        b.querySelector(".g-p").textContent = g.p;
        b.addEventListener("click", function () { giftSend(g); });
        grid.appendChild(b);
      });
    }
    var to = giftTarget();
    var t = $("vrGiftTo");
    if (t) t.textContent = to ? to.name : "الغرفة";
    paintJewels();
    if (!S.balance) jewelsLoad();
    sheet.classList.remove("hidden");
  }
  function giftClose() { var s = $("vrGiftSheet"); if (s) s.classList.add("hidden"); }

  function giftSend(g) {
    if (!S.room || !g) return;
    var to = giftTarget();
    var me = (S.me && S.me.name) || name();
    apiPost("/api/jewels/send", {
      room: S.room, to: to ? to.name : "", gift_id: g.id, qty: 1, nonce: nonce()
    }).then(function (j) {
      if (j && typeof j.balance === "number") { S.balance = j.balance; paintJewels(); }
      var d = { type: "gift", g: g.id, f: me, to: to ? to.name : "" };
      giftClose();
      giftApply(d);
      Object.keys(S.peers).forEach(function (id) { send({ t: "signal", to: id, data: d }); });
    }).catch(function (err) {
      var c = String((err && err.code) || "");
      if (c === "no_jewels") msg("الجواهر مش كفاية. جواهر اليوم بتتجدد كل يوم.", true);
      else if (c === "no-backend" || (err && err.status === 0)) msg("تعذّر الوصول للخادم — الهدية مش هتتحسب.", true);
      else msg(errText(err), true);
    });
  }

  function giftApply(d) {
    var g = giftById(d && d.g);
    if (!g) return;
    var from = String((d && d.f) || "عضو");
    var to = String((d && d.to) || "");
    giftAnim(g, from, to);
    logAdd(from + " أهدى " + g.n + (to ? " إلى " + to : ""), "gift");
  }

  function giftAnim(g, from, to) {
    var layer = $("vrFx");
    if (!layer) return;
    var i, node;
    if (g.tier >= 3) {
      node = document.createElement("div");
      node.className = "vr-gift-full";
      node.innerHTML = '<span class="vfg-emoji">' + giftIcon(g, "vfg-svg") + '</span><span class="vfg-line"></span><span class="vfg-sub"></span>';
      node.querySelector(".vfg-line").textContent = from + " أهدى " + g.n + (to ? " إلى " + to : "");
      node.querySelector(".vfg-sub").textContent = g.p + " جوهرة";
      layer.appendChild(node);
      setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 3300);
    } else if (g.tier === 2) {
      node = document.createElement("div");
      node.className = "vr-gift-banner";
      node.innerHTML = "<span>" + giftIcon(g, "vfg-svg sm") + "</span><b></b>";
      node.querySelector("b").textContent = from + " أهدى " + g.n + (to ? " لـ " + to : "");
      layer.appendChild(node);
      setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 2500);
    } else {
      for (i = 0; i < 4; i++) {
        (function (k) {
          var s = document.createElement("span");
          s.className = "vr-react";
          s.innerHTML = giftIcon(g, "vfg-svg sm");
          s.style.left = (30 + Math.random() * 40) + "vw";
          s.style.top = "58vh";
          s.style.animationDelay = (k * 130) + "ms";
          layer.appendChild(s);
          setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 2400);
        })(i);
      }
    }
  }

  /* ---------- رسايل الغرفة والتفاعل ---------- */
  function bubble(who, text) {
    var box = $("vrBubbles");
    if (!box || !text) return;
    var d = document.createElement("div");
    d.className = "vr-bubble" + (who === "ونيس" ? " ai" : "");
    var b = document.createElement("b");
    b.textContent = who;
    var sp = document.createElement("span");
    sp.textContent = text;
    d.appendChild(b);
    d.appendChild(sp);
    box.appendChild(d);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 12000);
    return d;
  }

  function chatSend() {
    var i = $("vrChatInput");
    if (!i || !S.room) return;
    var t = String(i.value || "").replace(/\s+/g, " ").trim().slice(0, 140);
    if (!t) return;
    i.value = "";
    var me = (S.me && S.me.name) || name();
    bubble(me, t);
    logAdd(me + ": " + t);
    Object.keys(S.peers).forEach(function (id) {
      send({ t: "signal", to: id, data: { type: "chat", from: me, text: t } });
    });
  }

  function reactsToggle(force) {
    var bar = $("vrReacts");
    if (!bar) return;
    var open = typeof force === "boolean" ? force : bar.classList.contains("hidden");
    bar.classList.toggle("hidden", !open);
    var eb = $("vrEmojiBtn");
    if (eb) eb.setAttribute("aria-expanded", open ? "true" : "false");
  }

  var REACTS = [
    { id: "love", svg: '<path d="M12 20.2s-7.2-4.4-7.2-9.2a4.1 4.1 0 0 1 7.2-2.7 4.1 4.1 0 0 1 7.2 2.7c0 4.8-7.2 9.2-7.2 9.2z"/>' },
    { id: "fire", svg: '<path d="M12 3.4c3.1 3.3 4.7 5.7 4.7 8.3A4.7 4.7 0 0 1 12 16.4a4.7 4.7 0 0 1-4.7-4.7c0-2.6 1.6-5 4.7-8.3z"/><path d="M12 16.4c1.5 0 2.6-1 2.6-2.4 0-1.2-.9-2.4-2.6-3.9-1.7 1.5-2.6 2.7-2.6 3.9 0 1.4 1.1 2.4 2.6 2.4z"/>' },
    { id: "clap", svg: '<path d="M7.6 13.4 5.2 11a1.7 1.7 0 0 1 2.4-2.4l2.1 2.1"/><path d="M16.4 13.4l2.4-2.4a1.7 1.7 0 0 0-2.4-2.4l-2.1 2.1"/><path d="M9.2 14.6l-1.7-1.7M14.8 14.6l1.7-1.7"/><path d="M12 18.6c-2.6 0-4.4-1.6-4.4-4M12 18.6c2.6 0 4.4-1.6 4.4-4"/>' },
    { id: "laugh", svg: '<circle cx="12" cy="12" r="8.4"/><path d="M8.2 13.4h7.6a3.8 3.8 0 0 1-7.6 0z"/><path d="M9.2 9.6h.9M13.9 9.6h.9"/>' },
    { id: "wow", svg: '<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="15.2" r="1.9"/><circle cx="9.4" cy="9.8" r=".9" fill="currentColor" stroke="none"/><circle cx="14.6" cy="9.8" r=".9" fill="currentColor" stroke="none"/>' }
  ];
  function reactSvg(id) {
    for (var i = 0; i < REACTS.length; i++) {
      if (REACTS[i].id === id) {
        return '<svg class="vr-react-svg" viewBox="0 0 24 24" aria-hidden="true">' + REACTS[i].svg + "</svg>";
      }
    }
    return "";
  }
  function reactBuild() {
    var bar = $("vrReacts");
    if (!bar || bar.children.length) return;
    REACTS.forEach(function (r) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("data-react", r.id);
      b.setAttribute("aria-label", r.id);
      b.innerHTML = reactSvg(r.id);
      bar.appendChild(b);
    });
  }

  function reactSend(e) {
    if (!S.room) return;
    reactFly(e, S.me ? S.me.id : "");
    reactsToggle(false);
    var me = (S.me && S.me.name) || name();
    Object.keys(S.peers).forEach(function (id) {
      send({ t: "signal", to: id, data: { type: "react", e: e, from: me } });
    });
  }

  function reactFly(e, peerId) {
    var layer = $("vrFx");
    if (!layer) return;
    var seat = peerId ? document.querySelector('.voice-seat[data-peer="' + peerId + '"]') : null;
    var r = seat ? seat.getBoundingClientRect() : null;
    for (var i = 0; i < 3; i++) {
      (function (k) {
        var s = document.createElement("span");
        s.className = "vr-react";
        s.innerHTML = reactSvg(e);
        if (r) {
          s.style.left = (r.left + r.width / 2 - 12) + "px";
          s.style.top = (r.top - 4) + "px";
        } else {
          s.style.left = "50vw";
          s.style.top = "70vh";
        }
        s.style.animationDelay = (k * 110) + "ms";
        layer.appendChild(s);
        setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 2400);
      })(i);
    }
  }

  /* ---------- مين بيتكلم: مستوى الصوت لكل مقعد ---------- */
  var AC = null;
  function actx() {
    if (AC) return AC;
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try { AC = new C(); } catch (e) { AC = null; }
    return AC;
  }

  function levelWatch(id, stream) {
    if (!id || !stream || S.anas[id]) return;
    var ctx = actx();
    if (!ctx) return;
    try {
      var src = ctx.createMediaStreamSource(stream);
      var an = ctx.createAnalyser();
      an.fftSize = 512;
      an.smoothingTimeConstant = 0.6;
      src.connect(an);
      S.anas[id] = { an: an, buf: new Uint8Array(an.fftSize), lvl: 0 };
    } catch (e) {}
  }

  function levelTick() {
    S.raf = null;
    var ids = Object.keys(S.anas);
    for (var k = 0; k < ids.length; k++) {
      var a = S.anas[ids[k]];
      try { a.an.getByteTimeDomainData(a.buf); } catch (e) { continue; }
      var sum = 0;
      for (var i = 0; i < a.buf.length; i++) { var v = (a.buf[i] - 128) / 128; sum += v * v; }
      a.lvl = a.lvl * 0.65 + Math.sqrt(sum / a.buf.length) * 0.35;
      var el = document.querySelector('.voice-seat[data-peer="' + ids[k] + '"]');
      if (el) el.classList.toggle("speaking", a.lvl > 0.04);
    }
    if (ids.length) S.raf = requestAnimationFrame(levelTick);
  }
  function levelsStart() {
    if (!S.raf) S.raf = requestAnimationFrame(levelTick);
    try { if (AC && AC.state === "suspended") AC.resume(); } catch (e) {}
  }
  function levelsStop() {
    if (S.raf) { try { cancelAnimationFrame(S.raf); } catch (e) {} S.raf = null; }
    S.anas = {};
  }

  /* ---------- ونيس في الغرفة ---------- */
  var WN_PROMPTS = {
    hello: "عرّف نفسك للغرفة في جملتين قصيرتين، وقل إنك ونيس وإنك موجود تسمعهم وتساعدهم.",
    topic: "اقترح موضوع كلام واحد للغرفة الليلة في جملتين قصيرتين، ويكون قريب من ناس في مصر.",
    q: "اسأل الغرفة سؤال واحد بسيط يخلي اللي جوّا يردوا عليه، في جملة واحدة.",
    joke: "قول حاجة خفيفة تضحك من غير إسفاف، في جملة واحدة."
  };

  function wnAsk(kind) {
    if (!S.room) return;
    if (S.wnBusy || (S.wnCool && Date.now() < S.wnCool)) {
      msg("ونيس بيتكلم دلوقتي — استنى ثانية.", false);
      return;
    }
    var keys = Object.keys(WN_PROMPTS);
    var pick = kind && WN_PROMPTS[kind] ? kind : keys[Math.floor(Math.random() * keys.length)];
    S.wnBusy = true;
    S.wnCool = Date.now() + 20000;
    Object.keys(S.peers).forEach(function (id) { send({ t: "signal", to: id, data: { type: "wn" } }); });
    var wait = bubble("ونيس", "لحظة…", false);
    Promise.resolve().then(function () {
      var T = window.SadiqTransport;
      if (!T || !T.chat) throw new Error("no-chat");
      return T.chat({
        messages: [
          { role: "system", content: "أنت ونيس، رفيق عربي بيتكلم مصري. إنت في غرفة صوتية مع ناس. رد بجملتين قصيرتين (٢٥ كلمة بالكتير)، من غير إيموجي ولا ماركداون ولا رموز، لأن الرد هيتقرا بصوت عالي." },
          { role: "user", content: WN_PROMPTS[pick] }
        ],
        call: true,
        search: false,
        maxTokens: 160
      });
    }).then(function (r) {
      var t = typeof r === "string" ? r : ((r && (r.text || r.content)) || "");
      t = String(t).replace(/[*_`#>•\-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 240);
      if (!t) throw new Error("empty");
      if (wait && wait.parentNode) wait.parentNode.removeChild(wait);
      bubble("ونيس", t);
      logAdd("ونيس: " + t);
      return speakIntoRoom(t);
    }).catch(function () {
      if (wait && wait.parentNode) wait.parentNode.removeChild(wait);
      bubble("ونيس", "مش قادر أتكلم دلوقتي — جرّب تاني بعد شوية.");
    }).then(function () { S.wnBusy = false; });
  }

  /* صوت ونيس بيدخل الغرفة كمسار زيادة على نفس الاتصال — كل اللي في الغرفة بيسمعه */
  function speakIntoRoom(text) {
    var base = backend();
    if (!base) return Promise.reject(new Error("no-backend"));
    return fetch(base + "/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token() },
      body: JSON.stringify({ text: text, voiceGender: "male", dialect: "eg" })
    }).then(function (r) {
      var ct = String(r.headers.get("content-type") || "").toLowerCase();
      if (!r.ok || ct.indexOf("audio/") !== 0) throw new Error("tts");
      return r.blob();
    }).then(function (b) { return programPlay(b); });
  }

  function programTrack() {
    var ctx = actx();
    if (!ctx) return null;
    if (S.prog) return S.prog.track;
    try {
      var dest = ctx.createMediaStreamDestination();
      S.prog = { dest: dest, track: dest.stream.getAudioTracks()[0], els: [] };
    } catch (e) { return null; }
    Object.keys(S.pcs).forEach(function (id) { addProgTo(id); });
    return S.prog.track;
  }

  function addProgTo(id) {
    if (!S.prog || !S.pcs[id]) return;
    try {
      var have = S.pcs[id].getSenders().map(function (s) { return s.track; });
      if (have.indexOf(S.prog.track) >= 0) return;
      S.pcs[id].addTrack(S.prog.track, S.local || S.prog.dest.stream);
    } catch (e) {}
  }

  function programPlay(blob) {
    var ctx = actx();
    if (!ctx) return Promise.resolve(false);
    try { if (ctx.state === "suspended") ctx.resume(); } catch (e) {}
    programTrack();
    var url = URL.createObjectURL(blob);
    var el = new Audio();
    el.src = url;
    el.setAttribute("playsinline", "");
    var src = ctx.createMediaElementSource(el);
    src.connect(ctx.destination);
    if (S.prog) src.connect(S.prog.dest);
    if (S.prog) S.prog.els.push(el);
    el.onended = function () { try { URL.revokeObjectURL(url); } catch (e) {} };
    var p = el.play();
    if (p && p.catch) p.catch(function () {});
    return Promise.resolve(true);
  }

  function stopProgram() {
    if (S.prog && S.prog.els) {
      S.prog.els.forEach(function (el) { try { el.pause(); } catch (e) {} });
      S.prog.els = [];
    }
    S.wnBusy = false;
  }

  window.WaneesVoice = { open: openScreen, close: closeScreen, leave: leave };
})();
