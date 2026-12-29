/* ============================================================
   Wanees · «غريب» — مكالمة فيديو مع حد مش عارفه
   ------------------------------------------------------------
   الاتصال:  wss://<backend>/api/room/<roomId>/ws?token=<جلسة المستخدم>
   الميديا:  getUserMedia (صوت + فيديو) + RTCPeerConnection
   الـiceServers بتيجي من GET /api/room/ice
   مفيش أي بيانات عن الطرف التاني — السيرفر مش بيبعتها،
   وإحنا مش بنضيف أي حاجة من عندنا.
   ============================================================ */
window.WaneesStranger = (function () {
  "use strict";

  var ws = null, pc = null, stream = null;
  var roomId = "", myId = "", role = "", peers = 0;
  var running = false, iceServers = null, ui = {}, pendingIce = [];

  function backend() {
    var b = (window.WANEES_CONFIG && window.WANEES_CONFIG.backend) || "";
    return String(b).replace(/\/+$/, "");
  }
  function wsBase() { return backend().replace(/^http/i, "ws"); }
  function sessionToken() {
    try {
      var s = window.SadiqTransport && window.SadiqTransport.getSession();
      return (s && s.token) || "";
    } catch (e) { return ""; }
  }
  function newRoomId() {
    var chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    var s = "r";
    for (var i = 0; i < 12; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
    return s;
  }
  function status(t) { if (ui.status) ui.status(t); }
  function safePlay(el) {
    try {
      var p = el.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }
  function send(obj) {
    if (!ws || ws.readyState !== 1) return false;
    try { ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
  }

  /* ---------------- الميديا ---------------- */
  function mediaLive() {
    return !!(stream && stream.getVideoTracks().some(function (t) { return t.readyState === "live"; }));
  }

  function ensureMedia() {
    if (mediaLive()) {
      if (ui.local && ui.local.srcObject !== stream) {
        ui.local.srcObject = stream;
        safePlay(ui.local);
      }
      return Promise.resolve(stream);
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return Promise.reject(new Error("no-media"));
    }
    return navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: true })
      .then(function (st) {
        stream = st;
        if (ui.local) {
          ui.local.srcObject = st;
          ui.local.muted = true;
          safePlay(ui.local);
        }
        return st;
      });
  }

  function loadIce() {
    if (iceServers) return Promise.resolve(iceServers);
    return fetch(backend() + "/api/room/ice", {
      headers: sessionToken() ? { Authorization: "Bearer " + sessionToken() } : {}
    }).then(function (r) {
      return r.ok ? r.json() : null;
    }).then(function (j) {
      var list = [];
      if (Array.isArray(j)) list = j;
      else if (j && Array.isArray(j.iceServers)) list = j.iceServers;
      else if (j && Array.isArray(j.ice_servers)) list = j.ice_servers;
      iceServers = list.length ? list : [{ urls: "stun:stun.l.google.com:19302" }];
      return iceServers;
    }).catch(function () {
      iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
      return iceServers;
    });
  }

  /* ---------------- الاتصال ---------------- */
  function closePeer() {
    pendingIce = [];
    if (pc) {
      try { pc.ontrack = null; pc.onicecandidate = null; pc.onconnectionstatechange = null; } catch (e) {}
      try { pc.close(); } catch (e) {}
      pc = null;
    }
    if (ui.remote) { try { ui.remote.srcObject = null; } catch (e) {} }
  }

  function makePC() {
    if (pc) return pc;
    var cfg = { iceServers: iceServers || [{ urls: "stun:stun.l.google.com:19302" }] };
    pc = new RTCPeerConnection(cfg);
    if (stream) {
      stream.getTracks().forEach(function (t) { try { pc.addTrack(t, stream); } catch (e) {} });
    }
    pc.onicecandidate = function (e) {
      if (e && e.candidate) send({ type: "ice", payload: { candidate: e.candidate } });
    };
    pc.ontrack = function (e) {
      var s = (e.streams && e.streams[0]) || null;
      if (ui.remote && s) {
        ui.remote.srcObject = s;
        safePlay(ui.remote);
      }
      status("");
    };
    pc.onconnectionstatechange = function () {
      var st = pc ? pc.connectionState : "";
      if (st === "failed") { status("الاتصال وقع. دوس «غريب تاني»."); }
      if (st === "connected") { status(""); }
    };
    return pc;
  }

  function makeOffer() {
    makePC();
    return pc.createOffer().then(function (off) {
      return pc.setLocalDescription(off).then(function () {
        send({ type: "offer", payload: { sdp: off.sdp, type: off.type } });
      });
    }).catch(function () { status("مش قادر أبدأ المكالمة. جرّب «غريب تاني»."); });
  }

  function onSignal(m) {
    if (!m || !m.payload) return;
    var p = m.payload || {};
    if (m.type === "offer") {
      makePC();
      var desc = { type: "offer", sdp: p.sdp || (p.sdp && p.sdp.sdp) || "" };
      if (!desc.sdp) return;
      pc.setRemoteDescription(desc).then(function () {
        return pc.createAnswer();
      }).then(function (ans) {
        return pc.setLocalDescription(ans).then(function () {
          send({ type: "answer", payload: { sdp: ans.sdp, type: ans.type } });
        });
      }).catch(function () {});
      return;
    }
    if (m.type === "answer") {
      if (!pc) return;
      var a = { type: "answer", sdp: p.sdp || "" };
      if (!a.sdp) return;
      pc.setRemoteDescription(a).catch(function () {});
      return;
    }
    if (m.type === "ice") {
      var cand = p.candidate || p;
      if (!cand) return;
      if (!pc) { pendingIce.push(cand); return; }
      pc.addIceCandidate(cand).catch(function () {});
    }
  }

  function handle(raw) {
    var m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || !m.type) return;

    if (m.type === "joined") {
      myId = m.id || "";
      role = m.role === "caller" ? "caller" : "callee";
      peers = m.peers || 1;
      if (peers >= 2) {
        status("بوصلك...");
        if (role === "caller") makeOffer();
      } else {
        status("مفيش حد دلوقتي");
      }
      return;
    }
    if (m.type === "peer_joined") {
      peers = 2;
      status("بوصلك...");
      if (role === "caller") makeOffer();
      return;
    }
    if (m.type === "peer_left") {
      peers = 1;
      closePeer();
      status("مفيش حد دلوقتي");
      return;
    }
    if (m.type === "offer" || m.type === "answer" || m.type === "ice") {
      onSignal(m);
      return;
    }
    if (m.type === "error") {
      var code = String(m.code || "");
      var text = m.message || "";
      if (code === "session-expired") { fail("session-expired", "خلص وقت الدخول."); return; }
      if (code === "session-invalid") { fail("session-invalid", "الجلسة مش صالحة. سجّل دخول تاني."); return; }
      if (code === "account-disabled") { fail("account-disabled", "الحساب مقفول."); return; }
      status(text || "في مشكلة في الاتصال.");
      return;
    }
  }

  function fail(code, text) {
    status(text || "في مشكلة في الاتصال.");
    if (ui.fail) ui.fail(code, text);
  }

  function connect() {
    closePeer();
    roomId = newRoomId();
    status("بدوّر على حد...");
    var url = wsBase() + "/api/room/" + encodeURIComponent(roomId) + "/ws?token=" + encodeURIComponent(sessionToken());
    try { ws = new WebSocket(url); } catch (e) { status("مش قادر أفتح الاتصال."); return; }
    ws.onopen = function () {
      if (ui.onOpen) ui.onOpen();
    };
    ws.onmessage = function (ev) { handle(ev.data); };
    ws.onerror = function () { if (running) status("في مشكلة في الاتصال."); };
    ws.onclose = function (ev) {
      if (!running) return;
      if (ev && (ev.code === 4401 || ev.code === 4403)) {
        fail("session-invalid", "الجلسة خلصت. سجّل دخول تاني.");
        return;
      }
      closePeer();
      status("مفيش حد دلوقتي");
      if (ui.onClosed) ui.onClosed();
    };
  }

  function start(opts) {
    ui = opts || {};
    running = true;
    if (ui.local) { ui.local.muted = true; safePlay(ui.local); }
    return ensureMedia().then(function () {
      return loadIce();
    }).then(function () {
      if (!running) return;
      connect();
      return true;
    }).catch(function (err) {
      var name = String((err && err.name) || "");
      var msg = "مش قادر أفتح الكاميرا والميك.";
      if (name === "NotAllowedError" || name === "SecurityError") {
        msg = "الكاميرا والميك مقفولين. افتح الإذن من إعدادات المتصفح للتطبيق ده.";
      } else if (name === "NotFoundError") {
        msg = "مفيش كاميرا على الجهاز ده.";
      } else if (name === "NotReadableError") {
        msg = "الكاميرا مشغولة بتطبيق تاني. اقفله وجرّب تاني.";
      }
      status(msg);
      throw err;
    });
  }

  /* «غريب تاني»: نفس الكاميرا، غرفة جديدة */
  function another() {
    if (!running) return Promise.resolve(false);
    send({ type: "bye" });
    try { if (ws) ws.close(); } catch (e) {}
    ws = null;
    closePeer();
    status("بدوّر على حد...");
    return ensureMedia().then(function () {
      if (!running) return false;
      connect();
      return true;
    }).catch(function () { return false; });
  }

  function stop() {
    running = false;
    send({ type: "bye" });
    try { if (ws) ws.close(); } catch (e) {}
    ws = null;
    closePeer();
    if (stream) {
      try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      stream = null;
    }
    if (ui.local) { try { ui.local.srcObject = null; } catch (e) {} }
    if (ui.remote) { try { ui.remote.srcObject = null; } catch (e) {} }
    ui = {};
    peers = 0; role = ""; myId = ""; roomId = "";
  }

  return {
    start: start,
    another: another,
    stop: stop,
    isRunning: function () { return running; },
    roomId: function () { return roomId; },
    myId: function () { return myId; }
  };
})();
