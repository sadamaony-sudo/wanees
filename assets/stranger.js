/* ============================================================
   Wanees · «غريب» — شات كتابة بين اتنين مش عارفين بعض
   ------------------------------------------------------------
   الاتصال: wss://<backend>/api/room/<roomId>/ws?token=<جلسة المستخدم>
   مفيش كاميرا ولا ميك ولا أي إذن في القسم ده.
   مفيش أي بيانات عن الطرف التاني — السيرفر مش بيبعتها.
   ============================================================ */
window.WaneesStranger = (function () {
  "use strict";

  var ws = null, roomId = "", myId = "", role = "", peers = 0;
  var running = false, ui = {}, connected = false;
  var typingTimer = null, lastTypingSent = 0, peerTypingTimer = null;
  var seq = 0;
  function nextId() { seq += 1; return "m" + seq; }

  /* ---------- التشفير من الطرف للطرف ----------
     ECDH P-256 → HKDF-SHA256 → AES-GCM 256.
     السيرفر بيعدّي المفاتيح العامة والحروف المشفرة بس. */
  var kp = null, aesKey = null, peerPub = "", keyReady = false;

  function b64(buf) {
    var bytes = new Uint8Array(buf), s2 = "", i, step = 0x8000;
    for (i = 0; i < bytes.length; i += step) {
      s2 += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return btoa(s2);
  }
  function unb64(str) {
    var bin = atob(String(str || ""));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function subtle() { return window.crypto && window.crypto.subtle; }

  function resetKeys() {
    kp = null; aesKey = null; peerPub = ""; keyReady = false;
    if (ui.keyReady) ui.keyReady(false);
    paintState();
  }

  function sendPub() {
    var c = subtle();
    if (!c) return;
    c.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"])
      .then(function (pair) {
        kp = pair;
        return c.exportKey("spki", pair.publicKey);
      })
      .then(function (spki) {
        send({ type: "pub", payload: { k: b64(spki) } });
      })
      .catch(function () {});
  }

  function derive() {
    var c = subtle();
    if (!c || !kp || !kp.privateKey || !peerPub || keyReady) return;
    var peerB64 = peerPub;
    c.importKey("spki", unb64(peerB64), { name: "ECDH", namedCurve: "P-256" }, false, [])
      .then(function (peerKey) {
        return c.deriveBits({ name: "ECDH", public: peerKey }, kp.privateKey, 256);
      })
      .then(function (bits) {
        return c.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
      })
      .then(function (hkdf) {
        return c.deriveKey(
          { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: new TextEncoder().encode("wanees-stranger-v1") },
          hkdf,
          { name: "AES-GCM", length: 256 },
          false,
          ["encrypt", "decrypt"]
        );
      })
      .then(function (key) {
        aesKey = key;
        keyReady = true;
        if (ui.keyReady) ui.keyReady(true);
        paintState();
      })
      .catch(function () {});
  }

  function encryptObj(obj) {
    var c = subtle();
    if (!c || !aesKey) return Promise.reject(new Error("no-key"));
    var iv = window.crypto.getRandomValues(new Uint8Array(12));
    var data = new TextEncoder().encode(JSON.stringify(obj));
    return c.encrypt({ name: "AES-GCM", iv: iv }, aesKey, data).then(function (ct) {
      var all = new Uint8Array(iv.length + ct.byteLength);
      all.set(iv, 0);
      all.set(new Uint8Array(ct), iv.length);
      return b64(all);
    });
  }

  function decryptStr(b64c) {
    var c = subtle();
    if (!c || !aesKey) return Promise.reject(new Error("no-key"));
    var all;
    try { all = unb64(b64c); } catch (e) { return Promise.reject(new Error("bad-b64")); }
    if (all.length < 13) return Promise.reject(new Error("short"));
    var iv = all.subarray(0, 12);
    var ct = all.subarray(12);
    return c.decrypt({ name: "AES-GCM", iv: iv }, aesKey, ct).then(function (plain) {
      return JSON.parse(new TextDecoder().decode(plain));
    });
  }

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

  function send(obj) {
    if (!ws || ws.readyState !== 1) return false;
    try { ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
  }
  /* الـid: "m/laugh" أو "laugh" (بياخد باك المستخدم) */
  function parseSticker(raw) {
    var v = String(raw || "").trim();
    if (!v || v.length > 40) return null;
    var pack = "", id = v;
    var slash = v.indexOf("/");
    if (slash >= 0) {
      pack = v.slice(0, slash).toLowerCase();
      id = v.slice(slash + 1);
    }
    if (pack && pack !== "m" && pack !== "f") return null;
    var S = window.WaneesStickers;
    if (!S || !S.has || !S.has(id)) return null;
    return { pack: pack || "", id: id };
  }

  function paintState() {
    if (!ui.state) return;
    if (!connected) { ui.state("waiting"); return; }
    ui.state(keyReady ? "connected" : "connecting");
  }

  function setConnected(on) {
    if (connected === !!on) return;
    connected = !!on;
    paintState();
  }

  /* نص الرسالة جاي من أي شكل من السيرفر */
  function textOf(m) {
    if (!m) return "";
    if (typeof m.text === "string") return m.text;
    var p = m.payload || {};
    if (typeof p.text === "string") return p.text;
    if (typeof p.message === "string") return p.message;
    if (typeof m.message === "string") return m.message;
    return "";
  }

  function handle(raw) {
    try { handleInner(raw); } catch (e) { /* أي فريم مش مفهوم بيتجاهل */ }
  }

  function handleInner(raw) {
    var m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || !m.type) return;
    var t = String(m.type);

    if (t === "waiting") {
      /* في الطابور: مفيش حد لسه */
      setConnected(false);
      if (ui.typing) ui.typing(false);
      if (ui.country) ui.country(null);
      return;
    }
    if (t === "matched") {
      roomId = m.room || "";
      role = m.role === "caller" ? "caller" : "callee";
      peers = 1;
      setConnected(false);
      resetKeys();                       /* مفتاح جديد من الأول */
      if (ui.country) ui.country(m.peerCountry || "");
      if (ui.reset) ui.reset();          /* شات جديد من الأول */
      sendPub();
      return;
    }
    if (t === "pub") {
      var pk = String((m.payload && m.payload.k) || "");
      if (!pk || pk.length > 2000) return;
      peerPub = pk;
      derive();
      return;
    }
    if (t === "enc") {
      var enc = String((m.payload && m.payload.c) || "");
      if (!enc) return;
      decryptStr(enc).then(function (obj) {
        if (!obj || !obj.t) return;
        var mid2 = String(obj.id || "").slice(0, 24) || nextId();
        if (obj.t === "text" && obj.text && ui.add) { ui.add("them", String(obj.text).slice(0, 1200), mid2); }
        else if (obj.t === "sticker" && obj.sticker && ui.sticker) {
          var ps = parseSticker(obj.sticker);
          if (ps) ui.sticker(ps.pack, ps.id, mid2, "them");
        } else if (obj.t === "react" && obj.emoji && ui.react) {
          ui.react(mid2, String(obj.emoji).slice(0, 8), "them");
        }
        if (ui.typing) ui.typing(false);
      }).catch(function () { /* فشل الفك: بنتجاهل الرسالة */ });
      return;
    }
    if (t === "peer_joined") {
      peers = 2;
      if (m.peerCountry && ui.country) ui.country(m.peerCountry);
      setConnected(true);
      if (ui.sys) ui.sys("اتوصلتوا. خلوا بالكم من بعض.");
      return;
    }
    if (t === "peer_left") {
      peers = 1;
      setConnected(false);
      resetKeys();
      if (ui.typing) ui.typing(false);
      if (ui.country) ui.country(null);
      /* السيرفر بيرجّعنا للطابور لوحده وبيبعت waiting — بنستنى */
      return;
    }
    if (t === "msg" || t === "message" || t === "chat" || t === "text") {
      var pl = m.payload || {};
      var mid = String(pl.id || m.id || "").slice(0, 24) || nextId();
      var st = pl.sticker || m.sticker || "";
      if (st && ui.sticker) {
        var parsed = parseSticker(st);
        if (parsed) ui.sticker(parsed.pack, parsed.id, mid, "them");   /* مش معروف؟ بيتجاهل */
      } else {
        var body = textOf(m);
        if (body && ui.add) ui.add("them", body, mid);
      }
      if (ui.typing) ui.typing(false);
      return;
    }
    if (t === "react") {
      var rp = m.payload || {};
      var rid = String(rp.id || "").slice(0, 24);
      var emo = String(rp.emoji || "").slice(0, 8);
      if (rid && emo && ui.react) ui.react(rid, emo, "them");
      return;
    }
    if (t === "typing") {
      if (ui.typing) ui.typing(true);
      clearTimeout(peerTypingTimer);
      peerTypingTimer = setTimeout(function () { if (ui.typing) ui.typing(false); }, 2500);
      return;
    }
    if (t === "error") {
      var code = String(m.code || "");
      if (code === "session-expired") { fail("session-expired", "خلص وقت الدخول."); return; }
      if (code === "session-invalid") { fail("session-invalid", "الجلسة مش صالحة. سجّل دخول تاني."); return; }
      if (code === "account-disabled") { fail("account-disabled", "الحساب مقفول."); return; }
      if (ui.sys) ui.sys(m.message || "في مشكلة في الاتصال.");
      return;
    }
  }

  function fail(code, text) {
    if (ui.sys) ui.sys(text || "في مشكلة في الاتصال.");
    if (ui.fail) ui.fail(code, text);
  }

  /* نقفل السوكيت القديم من غير ما أحداثه تزغرط على الشاشة */
  function detach() {
    if (!ws) return;
    try { ws.onmessage = null; ws.onerror = null; ws.onclose = null; } catch (e) {}
    try { ws.close(); } catch (e) {}
    ws = null;
  }

  function connect() {
    detach();
    setConnected(false);
    /* السيرفر هو اللي بيطابق: مفيش room من عندنا */
    var url = wsBase() + "/api/stranger/ws?token=" + encodeURIComponent(sessionToken());
    try { ws = new WebSocket(url); } catch (e) {
      if (ui.state) ui.state("offline");
      return;
    }
    ws.onmessage = function (ev) { handle(ev.data); };
    ws.onerror = function () { if (running && ui.state) ui.state("offline"); };
    ws.onclose = function (ev) {
      if (!running) return;
      if (ev && (ev.code === 4401 || ev.code === 4403)) {
        fail("session-invalid", "الجلسة خلصت. سجّل دخول تاني.");
        return;
      }
      setConnected(false);
      if (ui.state) ui.state("offline");
    };
  }

  function start(opts) {
    ui = opts || {};
    running = true;
    setConnected(false);
    connect();
    return Promise.resolve(true);
  }

  /* إرسال رسالة كتابة */
  function say(text) {
    var body = String(text || "").trim().slice(0, 1200);
    if (!body || !connected || !keyReady) return false;
    var id = nextId();
    encryptObj({ t: "text", text: body, id: id }).then(function (cstr) {
      if (!send({ type: "enc", payload: { c: cstr } })) return;
      if (ui.add) ui.add("me", body, id);
    }).catch(function () {});
    return true;
  }

  /* رياكشن على رسالة: واحد لكل طرف، ولو بعت تاني بيستبدل */
  function react(id, emoji) {
    var mid = String(id || "").slice(0, 24);
    var emo = String(emoji || "").slice(0, 8);
    if (!mid || !emo || !connected || !keyReady) return false;
    encryptObj({ t: "react", id: mid, emoji: emo }).then(function (cstr) {
      if (!send({ type: "enc", payload: { c: cstr } })) return;
      if (ui.react) ui.react(mid, emo, "me");
    }).catch(function () {});
    return true;
  }

  /* ستيكر: نفس فريم الرسالة بحقل sticker */
  function saySticker(id, pack) {
    var p = pack === "f" ? "f" : "m";
    var clean = String(id || "").trim();
    var S = window.WaneesStickers;
    if (!clean || !S || !S.has || !S.has(clean)) return false;
    if (!connected) return false;
    var mid = nextId();
    if (!keyReady) return false;
    encryptObj({ t: "sticker", sticker: p + "/" + clean, id: mid }).then(function (cstr) {
      if (!send({ type: "enc", payload: { c: cstr } })) return;
      if (ui.sticker) ui.sticker(p, clean, mid, "me");
    }).catch(function () {});
    return true;
  }

  /* «بيكتب...» — مش أكتر من مرة كل ثانيتين */
  function typing() {
    if (!connected) return;
    var now = Date.now();
    if (now - lastTypingSent < 2000) return;
    lastTypingSent = now;
    send({ type: "typing" });
  }

  /* «غريب تاني»: نقفل الحالي ونفتح غرفة جديدة */
  function another() {
    if (!running) return;
    if (ui.typing) ui.typing(false);
    setConnected(false);
    if (!send({ type: "next" })) connect();   /* السوكيت مقفول؟ نفتح واحد جديد */
  }

  /* محاولة اتصال تانية بعد ما الاتصال يقفل */
  function retry() {
    if (!running) return;
    setConnected(false);
    if (!send({ type: "next" })) connect();
  }

  function stop() {
    running = false;
    send({ type: "bye" });
    detach();
    clearTimeout(typingTimer);
    clearTimeout(peerTypingTimer);
    setConnected(false);
    ui = {};
    peers = 0; role = ""; myId = ""; roomId = "";
  }

  return {
    start: start,
    say: say,
    saySticker: saySticker,
    react: react,
    typing: typing,
    another: another,
    retry: retry,
    stop: stop,
    isRunning: function () { return running; },
    isConnected: function () { return connected; },
    isKeyReady: function () { return keyReady; },
    roomId: function () { return roomId; },
    myId: function () { return myId; }
  };
})();
