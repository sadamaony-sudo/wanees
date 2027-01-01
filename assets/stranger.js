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
  var inviteCode = "";            /* كود الدعوة اللي جاي من لينك صاحبك */
  var switching = false;          /* بننقل السوكيت بنفسنا؟ مش انقطاع */
  var inRoom = false;             /* إحنا في سوكت الغرفة مش اللوبي */
  var pingTimer = null, lastRequeue = 0;
  var peerUid = "";               /* معرّف الطرف التاني لو السيرفر بعته (للبلاغات) */
  var seq = 0;
  /* كل جهاز ليه بادئة عشوائية: عشان id الرسالة مايتصادمش بين الطرفين
     (لو الاتنين بدأوا من m1، الرياكشن كان بيقع على رسالة غلط). */
  var IDP = Math.random().toString(36).slice(2, 6);
  function nextId() { seq += 1; return IDP + "-" + seq; }

  /* ---------- التشفير من الطرف للطرف ----------
     ECDH P-256 → HKDF-SHA256 → AES-GCM 256.
     السيرفر بيعدّي المفاتيح العامة والحروف المشفرة بس. */
  var kp = null, aesKey = null, peerPub = "", keyReady = false;
  var pubB64 = "";                 /* مفتاحنا العام للجولة الحالية (بيتبعت تاني زي ما هو) */
  var pubRetry = null, pubTries = 0, keyFailTimer = null, pubReplied = false;
  var pendingEnc = [];             /* فريمات enc وصلت قبل ما المفتاح يجهز */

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
    pubB64 = "";
    pubReplied = false;
    clearInterval(pubRetry); pubRetry = null; pubTries = 0;
    clearTimeout(keyFailTimer); keyFailTimer = null;
    pendingEnc = [];
    inMedia = {};
    mediaMime = {};
    if (ui.keyReady) ui.keyReady(false);
    paintState();
  }

  /* مفتاح واحد بس لكل جولة: لو بعتنا pub تاني بنبعت نفس المفتاح،
     عشان الطرف التاني مايبنيش مفتاح على مفتاح اتغير في النص. */
  function ensureKeyPair() {
    if (kp) return Promise.resolve(pubB64);
    var c = subtle();
    if (!c) return Promise.reject(new Error("no-crypto"));
    return c.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"])
      .then(function (pair) {
        kp = pair;
        return c.exportKey("spki", pair.publicKey);
      })
      .then(function (spki) {
        pubB64 = b64(spki);
        return pubB64;
      });
  }

  function sendPub() {
    ensureKeyPair().then(function (k) {
      if (!k) return;
      send({ type: "pub", payload: { k: k } });
    }).catch(function () {});
  }

  /* لو مفتاح الطرف التاني مجاش: نعيد نبعت مفتاحنا كل ٣ ثواني (٤ مرات) */
  function startPubRetry() {
    clearInterval(pubRetry);
    pubTries = 0;
    pubRetry = setInterval(function () {
      if (!running || !inRoom || keyReady) {
        clearInterval(pubRetry);
        pubRetry = null;
        return;
      }
      pubTries += 1;
      if (pubTries > 4) {
        clearInterval(pubRetry);
        pubRetry = null;
        return;
      }
      sendPub();
    }, 3000);
  }

  /* ٨ ثواني من غير تشفير = رسالة واضحة بدل وقفة ساكتة */
  function startKeyFailTimer() {
    clearTimeout(keyFailTimer);
    keyFailTimer = setTimeout(function () {
      if (!running || keyReady || !inRoom) return;
      if (ui.keyFail) ui.keyFail();
    }, 8000);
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
        clearInterval(pubRetry); pubRetry = null;
        clearTimeout(keyFailTimer); keyFailTimer = null;
        if (ui.keyReady) ui.keyReady(true);
        paintState();
        flushPendingEnc();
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

  /* ١٩٣: آخر رد من السيرفر عن السن — بيحدد إزاي نفسّر قفل 4403 */
  var ageState = "";

  function send(obj) {
    if (!ws || ws.readyState !== 1) return false;
    try { ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
  }

  /* ---------- فلتر الكلام (١٩٣) ----------
     «غريب» مشفّر من طرف لطرف، فالسيرفر مش شايف النص — الفلتر لازم يبقى هنا
     في المتصفح قبل التشفير. ده بيمنع المستخدم العادي، مش اللي بيعدّل الكود. */
  var F_PHONE = /(?:\d[\s\-.\u0640]*){9,}/;
  var F_LINK = /(https?:\/\/|www\.|wa\.me|t\.me|telegram\.|@[A-Za-z0-9_]{4,})/i;
  var F_MAIL = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/;
  var F_BAD = ["كس", "كسم", "كسمك", "زبي", "زب", "طيز", "نيك", "نياك", "متناك", "منيك",
    "شرموط", "شرموطه", "عرص", "خول", "لبوه", "قحبه", "عاهر", "عاهره", "سكس", "سيكس",
    "جنس", "جنسي", "جنسيه", "بورن", "porn", "nude", "nudes", "sex", "sexting", "xxx"];
  var F_BAD_SUB = ["شرموط", "متناك", "قحبه", "عاهر", "سكس", "بورن"];
  var F_ADDR = ["شارع", "عماره", "شقه", "الدور", "مدخل", "فيلا", "كمبوند", "بلوك",
    "عنواني", "عنوانك", "بسكن", "ساكن", "اسكن"];

  function normWord(s) {
    return String(s || "")
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
      .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
      .replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/\u0640/g, "")
      .toLowerCase();
  }

  var BAD_SET = null, BAD_SUB = null, ADDR_SET = null;
  function buildSets() {
    if (BAD_SET) return;
    BAD_SET = {}; BAD_SUB = []; ADDR_SET = {};
    var i;
    for (i = 0; i < F_BAD.length; i++) BAD_SET[normWord(F_BAD[i])] = 1;
    for (i = 0; i < F_BAD_SUB.length; i++) BAD_SUB.push(normWord(F_BAD_SUB[i]));
    for (i = 0; i < F_ADDR.length; i++) ADDR_SET[normWord(F_ADDR[i])] = 1;
  }

  /* بيرجع {ok:true} أو {ok:false, why} */
  function checkText(text) {
    var raw = String(text || "");
    if (!raw.trim()) return { ok: true };
    var ascii = raw.replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); });
    if (F_PHONE.test(ascii)) return { ok: false, why: "phone" };
    if (F_LINK.test(raw)) return { ok: false, why: "link" };
    if (F_MAIL.test(raw)) return { ok: false, why: "email" };
    buildSets();
    var n = normWord(raw), i;
    for (i = 0; i < BAD_SUB.length; i++) if (n.indexOf(BAD_SUB[i]) >= 0) return { ok: false, why: "word" };
    var toks = n.split(/[^\p{L}\p{N}]+/u);
    for (i = 0; i < toks.length; i++) {
      var t = toks[i];
      if (!t) continue;
      if (BAD_SET[t]) return { ok: false, why: "word" };
      if (ADDR_SET[t]) return { ok: false, why: "address" };
    }
    return { ok: true };
  }

  /* ---------- الدعوة: لينك لصاحبك ----------
     الكود بيتولد من السيرفر على سوكت اللوبي ({"type":"invite"}) وبعدها
     اللي يفتح اللينك بيبعته في نفس اتصال «غريب» وهو اللي بيوصّل الاتنين. */
  var APP_LINK = "https://sadamaony-sudo.github.io/wanees/";
  function inviteLink(code) {
    return APP_LINK + "?code=" + encodeURIComponent(String(code || "").toUpperCase());
  }
  function shareLink() { return APP_LINK; }

  /* طلب كود دعوة: على سوكت اللوبي نفسه.
     بنبعت {"type":"invite"} والسيرفر بيرد {"type":"invite",code,expiresIn} */
  var inviteReq = null;

  function whenSocketOpen() {
    return new Promise(function (resolve, reject) {
      var tries = 0;
      (function tick() {
        if (ws && ws.readyState === 1) { resolve(true); return; }
        if (!running) { reject(new Error("stopped")); return; }
        tries += 1;
        if (tries > 40) { reject(new Error("offline")); return; }
        setTimeout(tick, 100);
      })();
    });
  }

  function requestInvite() {
    if (!running) return Promise.reject(new Error("not-running"));
    if (!ws || ws.readyState !== 1) openLobby();
    return whenSocketOpen().then(function () {
      return new Promise(function (resolve, reject) {
        inviteReq = { resolve: resolve, reject: reject };
        inviteReq.timer = setTimeout(function () {
          if (inviteReq) { inviteReq.reject(new Error("timeout")); inviteReq = null; }
        }, 8000);
        if (!send({ type: "invite" })) {
          clearTimeout(inviteReq.timer);
          inviteReq = null;
          reject(new Error("offline"));
        }
      });
    });
  }

  /* كودي الشخصي: {"type":"mycode"} → {"type":"mycode",code,permanent} */
  var myCodeReq = null;

  function requestMyCode() {
    if (!running) return Promise.reject(new Error("not-running"));
    if (!ws || ws.readyState !== 1) openLobby();
    return whenSocketOpen().then(function () {
      return new Promise(function (resolve, reject) {
        myCodeReq = { resolve: resolve, reject: reject };
        myCodeReq.timer = setTimeout(function () {
          if (myCodeReq) { myCodeReq.reject(new Error("timeout")); myCodeReq = null; }
        }, 8000);
        if (!send({ type: "mycode" })) {
          clearTimeout(myCodeReq.timer);
          myCodeReq = null;
          reject(new Error("offline"));
        }
      });
    });
  }

  /* نفس الكود لكن من غير ما «غريب» يبقى مفتوح:
     بنفتح سوكت لوبي مؤقت، نطلب mycode، ونقفله على طول. */
  function fetchMyCode() {
    if (running && ws && ws.readyState === 1) return requestMyCode();
    var base = backend(), tok = sessionToken();
    if (!base || !tok) return Promise.reject(new Error("no-session"));
    return new Promise(function (resolve, reject) {
      var tmp = null, done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        try { if (tmp) tmp.close(); } catch (e) {}
        reject(new Error("timeout"));
      }, 9000);
      try {
        tmp = new WebSocket(wsBase() + "/api/stranger/ws?token=" + encodeURIComponent(tok));
      } catch (e) {
        clearTimeout(timer);
        reject(e);
        return;
      }
      tmp.onopen = function () {
        try { tmp.send(JSON.stringify({ type: "mycode" })); } catch (e) {}
      };
      tmp.onmessage = function (ev) {
        var m;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (!m || m.type !== "mycode" || done) return;
        var c = String(m.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
        if (!c) return;
        done = true;
        clearTimeout(timer);
        try { tmp.close(); } catch (e) {}
        resolve({ code: c, permanent: !!m.permanent });
      };
      tmp.onerror = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { if (tmp) tmp.close(); } catch (e) {}
        reject(new Error("offline"));
      };
    });
  }

  /* الدخول بكود: نفس سوكت اللوبي بباراميتر code */
  function joinWithCode(code) {
    var c = String(code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
    if (!c) return false;
    inviteCode = c;
    openLobby();
    return true;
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
    /* المفتاح جاهز = الطرف التاني موجود فعلاً، حتى لو peer_joined ماجاش */
    if (keyReady) { ui.state("connected"); return; }
    if (!connected) { ui.state(inRoom ? "connecting" : "waiting"); return; }
    ui.state("connecting");
  }

  function setConnected(on) {
    if (connected === !!on) return;
    connected = !!on;
    paintState();
  }

  /* نص الرسالة جاي من أي شكل من السيرفر */
  function peerIdOf(m) {
    if (!m) return "";
    var v = m.peer_id || m.peerId || m.peer_uid || m.peerUid || m.peer || m.uid || "";
    return String(v || "").replace(/[^A-Za-z0-9_\-]/g, "").slice(0, 40);
  }

  function textOf(m) {
    if (!m) return "";
    if (typeof m.text === "string") return m.text;
    var p = m.payload || {};
    if (typeof p.text === "string") return p.text;
    if (typeof p.message === "string") return p.message;
    if (typeof m.message === "string") return m.message;
    return "";
  }

  function tierOf(m) {
    var t = m && (m.vipTier || m.vip_tier || (m.payload && (m.payload.vipTier || m.payload.vip_tier)));
    t = String(t || "").toLowerCase();
    return (t === "m" || t === "q" || t === "y") ? t : "";
  }

  function handleEnc(enc, vip, vipTier) {
    decryptStr(enc).then(function (obj) {
      if (!obj || !obj.t) return;
      if (obj.t === "batch" && obj.items && obj.items.length) {
        /* أكتر من حاجة في فريم واحد: بنعرضهم بالترتيب */
        for (var i = 0; i < obj.items.length && i < 20; i++) {
          var it = obj.items[i];
          if (it && it.t) { it.id = it.id || nextId(); renderOp(it, "them", vip, vipTier); }
        }
      } else {
        obj.id = obj.id || nextId();
        renderOp(obj, "them", vip, vipTier);
      }
      if (ui.typing) ui.typing(false);
    }).catch(function () { /* فشل الفك: بنتجاهل الرسالة */ });
  }

  /* أول ما المفتاح يجهز: بنفك اللي كان مستني بالترتيب */
  function flushPendingEnc() {
    var items = pendingEnc;
    pendingEnc = [];
    for (var i = 0; i < items.length; i++) handleEnc(items[i]);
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
      /* في الطابور: مفيش حد لسه، والسيرفر بيقول كام واحد بيدور */
      inRoom = false;
      setConnected(false);
      if (ui.typing) ui.typing(false);
      if (ui.country) ui.country(null);
      if (ui.queue) ui.queue(m.queue);
      return;
    }
    if (t === "matched") {
      roomId = m.room || "";
      peerUid = peerIdOf(m);
      role = m.role === "caller" ? "caller" : "callee";
      peers = 1;
      inviteCode = "";                    /* الكود بيتحرق أول ما يتوصلوا */
      inRoom = true;                     /* من هنا الرسايل على الغرفة */
      setConnected(false);
      resetKeys();                       /* مفتاح جديد من الأول */
      if (ui.country) ui.country(m.peerCountry || "");
      if (ui.peerVip) ui.peerVip(m.peerVip);
      if (ui.reset) ui.reset();          /* شات جديد من الأول */
      /* نقفل سوكت اللوبي على طول ونفتح سوكت الغرفة اللي السيرفر بعته */
      var rurl = roomUrl(m.chat, m.room);
      if (!rurl) { if (ui.sys) ui.sys("في مشكلة في الاتصال."); return; }
      moveTo(rurl);
      paintState();
      return;
    }
    if (t === "pub") {
      var pk = String((m.payload && m.payload.k) || "");
      if (!pk || pk.length > 2000) return;
      peerPub = pk;
      /* أول مفتاح نستقبله في الجولة: بنبعت مفتاحنا مرة واحدة كرد.
         لو مفتاحنا الأول كان ضاع (الطرف التاني مكانش في الغرفة لسه)،
         ده اللي بيضمن إنه يوصله. مرة واحدة بس عشان مفيش لفّة لا نهائية. */
      if (!pubReplied) { pubReplied = true; sendPub(); }
      derive();
      return;
    }
    if (t === "enc") {
      var pl = m.payload || {};
      var enc = String(pl.c || "");
      if (!enc) return;
      if (pl.m) {                     /* فريم وسائط: السيرفر بيعديه زي ما هو */
        handleMediaFrame(pl);
        return;
      }
      if (!keyReady || !aesKey) {
        /* الرسالة سبقت المفتاح: بنحتفظ بيها ونفكها أول ما المفتاح يجهز */
        if (pendingEnc.length < 40) pendingEnc.push(enc);
        return;
      }
      handleEnc(enc, pl.vip ? 1 : 0, tierOf(pl));
      return;
    }
    if (t === "banned") {
      if (ui.banned) ui.banned({
        reason: String(m.ban_reason || m.reason || "").slice(0, 200),
        until: m.banned_until || m.until || 0
      });
      running = false;
      stopPing();
      detach();
      inRoom = false;
      setConnected(false);
      return;
    }
    if (t === "need_age") {
      ageState = "need_age";
      if (ui.needAge) ui.needAge();
      return;
    }
    if (t === "under_16" || t === "too_young") {
      ageState = "too_young";
      if (ui.underAge) ui.underAge();
      return;
    }
    if (t === "media_locked") {
      /* السيرفر رفض الوسائط: الحساب غير مشترك */
      if (ui.mediaLocked) ui.mediaLocked();
      return;
    }
    if (t === "mycode") {
      var mc = String(m.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
      if (!mc) return;
      if (myCodeReq) {
        var mq = myCodeReq;
        myCodeReq = null;
        clearTimeout(mq.timer);
        mq.resolve({ code: mc, permanent: !!m.permanent });
      }
      return;
    }
    if (t === "invite") {
      /* السيرفر ولّد كود دعوة */
      var ic = String(m.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
      if (!ic) return;
      var ttl = Number(m.expiresIn || m.expires_in || 600) || 600;
      if (inviteReq) {
        var rq = inviteReq;
        inviteReq = null;
        clearTimeout(rq.timer);
        rq.resolve({ code: ic, expiresIn: ttl });
      }
      return;
    }
    if (t === "ping") {
      /* السيرفر بيسأل عن حياتنا — بنرد عشان lastSeen يتحدّث */
      send({ type: "pong" });
      return;
    }
    if (t === "pong") return;

    /* حالات الكود الدائم — الأسماء النهائية من السيرفر */
    if (t === "code_used") {
      inviteCode = "";
      if (ui.codeUsed) ui.codeUsed();
      return;
    }
    if (t === "link_required") {
      /* الحساب مش مربوط: نقفل السوكيت على طول ومفيش أي إعادة محاولة،
         والبابا بتاعة الربط هي اللي تظهر */
      inviteCode = "";
      running = false;
      stopPing();
      detach();
      inRoom = false;
      setConnected(false);
      if (ui.linkRequired) ui.linkRequired();
      return;
    }
    if (t === "code_invalid") {
      inviteCode = "";
      if (ui.codeInvalid) ui.codeInvalid();
      return;
    }
    if (t === "profile_incomplete") {
      if (ui.needProfile) ui.needProfile();
      return;
    }
    if (t === "owner_offline") {
      /* اللي فتح لينك صاحبه: صاحبه مش أونلاين لسه — السوكت بيفضل مفتوح */
      if (ui.inviteWaiting) ui.inviteWaiting(inviteCode);
      return;
    }
    if (t === "peer_joined") {
      peers = 2;
      var pu = peerIdOf(m);
      if (pu) peerUid = pu;
      if (m.peerCountry && ui.country) ui.country(m.peerCountry);
      if (m.peerVip !== undefined && ui.peerVip) ui.peerVip(m.peerVip);
      setConnected(true);
      if (!keyReady) sendPub();          /* تبادل المفاتيح جوه الغرفة (نفس المفتاح لو اتبعت قبل كده) */
      if (ui.sys) ui.sys("اتوصلتوا. خلوا بالكم من بعض.");
      return;
    }
    if (t === "peer_left") {
      peers = 1;
      setConnected(false);
      resetKeys();
      if (ui.typing) ui.typing(false);
      if (ui.country) ui.country(null);
      /* الطرف التاني مشي: الغرفة خلصت، بنرجع اللوبي من الأول */
      openLobby();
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
      /* لو مفيش إشارة جديدة في ٦ ثواني، النقط بتختفي لوحدها */
      peerTypingTimer = setTimeout(function () { if (ui.typing) ui.typing(false); }, 6000);
      return;
    }
    if (t === "error") {
      var code = String(m.code || "");
      if (code === "session-expired") { fail("session-expired", "خلص وقت الدخول."); return; }
      if (code === "session-invalid") { fail("session-invalid", "الجلسة غير صالحة. سجّل الدخول مرة أخرى."); return; }
      if (code === "account-disabled") { fail("account-disabled", "الحساب مقفول."); return; }
      if (code.indexOf("invite") === 0) { inviteProblem(code, m.message); return; }
      if (ui.sys) ui.sys(m.message || "في مشكلة في الاتصال.");
      return;
    }

    /* فريمات الدعوة: صاحبك مش أونلاين، أو الكود خلص/اتستخدم */
    if (t === "invite_absent" || t === "invite_pending" || t === "invite_wait" || t === "invite_waiting" || t === "invite_miss") {
      if (ui.inviteMiss) ui.inviteMiss();
      return;
    }
    if (t === "invite_expired" || t === "invite_used" || t === "invite_invalid" || t === "invite_bad") {
      inviteProblem(t);
      return;
    }
  }

  function inviteProblem(code, message) {    inviteCode = "";
    var text = message || "";
    if (!text) {
      if (code === "invite_expired") text = "انتهت صلاحية هذا الرابط.";
      else if (code === "invite_used") text = "هذا الرابط مستخدم من قبل.";
      else text = "الرابط غير صالح.";
    }
    if (ui.inviteFail) ui.inviteFail(text);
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

  /* لينك اللوبي: هو اللي بيطابق. كود الدعوة بيتبعت معاه كمان
     عشان السيرفر مايحطش اللي فاتح لينك صاحبه في الطابور العادي. */
  /* ---------- الموقع الحقيقي ----------
     «غريب» بيعرض بلد الجهاز اللي هو فيه فعلًا، مش بلد البروفايل ولا الـIP.
     بنطلب الموقع بدقة متوسطة، بنقرّبه لخانتين عشريتين (~١ كم)، وبنبعته مع
     طلب الطابور. مفيش تخزين: المتغير ده بيفضى أول ما الجلسة تخلص. */
  var geo = null, geoAsked = false;

  function round2(n) { return Math.round(Number(n) * 100) / 100; }

  function askGeo() {
    if (geoAsked || geo) return;
    geoAsked = true;
    try {
      if (!navigator.geolocation || !navigator.geolocation.getCurrentPosition) return;
      navigator.geolocation.getCurrentPosition(function (pos) {
        var c = pos && pos.coords;
        if (!c || !isFinite(c.latitude) || !isFinite(c.longitude)) return;
        geo = { lat: round2(c.latitude), lon: round2(c.longitude) };
        /* لو لسه في الطابور (مش في غرفة)، نعيد الدخول بالإحداثيات */
        if (running && !inRoom) { try { openLobby(); } catch (e) {} }
      }, function () { /* رفض الإذن: بنكمل من غير GPS والسيرفر يرجع لبلد الشبكة */ },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 0 });
    } catch (e) {}
  }

  function lobbyUrl() {
    var u = wsBase() + "/api/stranger/ws?token=" + encodeURIComponent(sessionToken());
    if (inviteCode) u += "&code=" + encodeURIComponent(inviteCode);
    if (geo) u += "&lat=" + encodeURIComponent(geo.lat) + "&lon=" + encodeURIComponent(geo.lon);
    return u;
  }

  /* لينك الغرفة اللي بيجي في matched.chat */
  function roomUrl(chat, room) {
    var path = String(chat || "");
    if (!path) {
      if (!room) return "";
      path = "/api/stranger/room?room=" + encodeURIComponent(room);
    }
    if (path.charAt(0) !== "/") path = "/" + path;
    return wsBase() + path + (path.indexOf("?") >= 0 ? "&" : "?") + "token=" + encodeURIComponent(sessionToken());
  }

  /* ---------- نبضة الحياة ----------
     السيرفر بيقفل أي سوكت لوبي عدّى ١٢٠ ثانية من غير فريم،
     فبنسأل كل ٥٥ ثانية وبنرد على ping بتاعه. */
  var PING_EVERY = 55000;   /* السيرفر بيقفل السوكت بعد ١٢٠ ثانية سكوت */
  function startPing() {
    stopPing();
    pingTimer = setInterval(function () {
      if (!running || inRoom) return;
      send({ type: "ping" });
    }, PING_EVERY);
  }
  function stopPing() {
    clearInterval(pingTimer);
    pingTimer = null;
  }

  function openLobby() {
    detach();
    setConnected(false);
    inRoom = false;
    openSocket(lobbyUrl());
  }

  function openSocket(url) {
    try { ws = new WebSocket(url); } catch (e) {
      switching = false;
      if (ui.state) ui.state("offline");
      return;
    }
    ws.onmessage = function (ev) { handle(ev.data); };
    ws.onopen = function () {
      switching = false;
      if (!inRoom) startPing();
      else stopPing();
      if (inRoom) {
        /* أول ما الغرفة تفتح: مفتاحنا بيتولد ويتبعت على طول.
           مش بنستنى peer_joined — ممكن السيرفر يبعته للطرف الجديد بس. */
        sendPub();
        startPubRetry();
        startKeyFailTimer();
      }
    };
    ws.onerror = function () {
      switching = false;
      if (running && ui.state) ui.state("offline");
    };
    ws.onclose = function (ev) {
      switching = false;
      if (!running) return;
      if (ev && ev.code === 4403) {
        /* ١٩٣: 4403 بقى بيقفل كمان لما السن مطلوب أو أقل من ١٦.
           بنفسّر القفل حسب آخر فريم جه من السيرفر، ولو مفيش فريم
           بنسأل السيرفر نفسه قبل ما نفترض إنه حساب مش مربوط. */
        running = false;
        stopPing();
        inRoom = false;
        setConnected(false);
        if (ageState === "too_young") { if (ui.underAge) ui.underAge(); return; }
        if (ageState === "need_age") { if (ui.needAge) ui.needAge(); return; }
        if (ui.ageOrLink) { ui.ageOrLink(); return; }
        if (ui.linkRequired) ui.linkRequired();
        return;
      }
      if (ev && ev.code === 4401) {
        fail("session-invalid", "انتهت الجلسة. سجّل الدخول مرة أخرى.");
        return;
      }
      if (ev && ev.code === 4000 && !inRoom) {
        /* السيرفر قفل السوكت لأنه مسمعش مننا: بنرجع الطابور لوحدنا */
        var now2 = Date.now();
        if (now2 - lastRequeue < 3000) {      /* لو بيعيد بسرعة، منلفّش في حلقة */
          setConnected(false);
          if (ui.state) ui.state("offline");
          return;
        }
        lastRequeue = now2;
        if (ui.requeued) ui.requeued();
        openLobby();
        return;
      }
      setConnected(false);
      if (ui.state) ui.state("offline");
    };
  }

  /* نقل الاتصال بنفسنا (مثلاً من سوكيت اللوبي لسوكيت الغرفة بعد المطابقة):
     الشات مبيبانش إنه اتقطع ولا بيتفضى، والمفاتيح بتفضل زي ما هي */
  function moveTo(url) {
    if (!running || !url) return false;
    switching = true;
    stopPing();                      /* الغرفة ليها سكونها المختلف */
    detach();
    openSocket(url);
    /* لو الغرفة نفسها مافتحتش، بنطلع برسالة بعد ٨ ثواني */
    startKeyFailTimer();
    return true;
  }

  function start(opts) {
    ui = opts || {};
    running = true;
    ageState = "";
    askGeo();
    inviteCode = String(ui.invite || "").trim().toUpperCase().slice(0, 40);
    setConnected(false);
    openLobby();
    return Promise.resolve(true);
  }

  /* «دور على غريب»: نلغي الدعوة ونرجع للطابور العادي */
  function cancelInvite() {
    inviteCode = "";
    openLobby();
  }

  /* ---------- تجميع الفريمات ----------
     لو طلع أكتر من حاجة في نفس اللحظة (ستيكر + نص، أو رياكشن + رسالة)
     بتتبعت في فريم واحد مش اتنين. وحاجة واحدة بتتبعت زي ما هي. */
  var outQ = [], flushTimer = null, FLUSH_MS = 90;

  function renderOp(op, side, vip, vipTier) {
    if (!op) return;
    /* vip: السيرفر بيحطها في غلاف الفريم لو المُرسل مشترك — مفيش أي اعتماد
       على حاجة الكلاينت بيبعتها. */
    var v = !!vip;
    var tier = (vipTier === "m" || vipTier === "q" || vipTier === "y") ? vipTier : (v ? "m" : "");
    if (op.t === "text" && op.text && ui.add) {
      ui.add(side, String(op.text).slice(0, 1200), op.id, { vip: v, tier: tier });
    } else if (op.t === "sticker" && op.sticker) {
      var ps = parseSticker(op.sticker);
      if (ps && ui.sticker) ui.sticker(ps.pack, ps.id, op.id, side);
    } else if (op.t === "react" && op.emoji && ui.react) {
      ui.react(String(op.id || "").slice(0, 24), String(op.emoji).slice(0, 8), side);
    } else if (op.t === "mhead") {
      handleMediaHead(op);
    }
  }

  function flushOps() {
    flushTimer = null;
    var items = outQ;
    outQ = [];
    if (!items.length) return;
    if (!keyReady) return;                    /* مفيش مفتاح: زي الأول، مفيش إرسال */
    var body = items.length === 1 ? items[0] : { t: "batch", items: items };
    encryptObj(body).then(function (cstr) {
      if (!send({ type: "enc", payload: { c: cstr } })) return;
      for (var i = 0; i < items.length; i++) renderOp(items[i], "me");
    }).catch(function () {});
  }

  function queueOp(op) {
    /* vip مش بنبعتها من عندنا: السيرفر هو اللي بيحطها في الفريم */
    outQ.push(op);
    if (flushTimer) return;
    flushTimer = setTimeout(flushOps, FLUSH_MS);
  }

  /* إرسال رسالة كتابة */
  function say(text) {
    var body = String(text || "").trim().slice(0, 1200);
    if (!body || !keyReady) return false;
    if (!checkText(body).ok) return false;      /* ١٩٣: ممنوع يخرج مشفّر */
    queueOp({ t: "text", text: body, id: nextId() });
    typingStop();
    return true;
  }

  /* رياكشن على رسالة: واحد لكل طرف، ولو بعت تاني بيستبدل */
  function react(id, emoji) {
    var mid = String(id || "").slice(0, 24);
    var emo = String(emoji || "").slice(0, 8);
    if (!mid || !emo || !keyReady) return false;
    queueOp({ t: "react", id: mid, emoji: emo });
    return true;
  }

  /* ستيكر: نفس فريم الرسالة بحقل sticker */
  function saySticker(id, pack) {
    var p = pack === "f" ? "f" : "m";
    var clean = String(id || "").trim();
    var S = window.WaneesStickers;
    if (!clean || !S || !S.has || !S.has(clean)) return false;
    if (!keyReady) return false;
    queueOp({ t: "sticker", sticker: p + "/" + clean, id: nextId() });
    typingStop();
    return true;
  }

  /* ---------- صور وتسجيل صوتي ----------
     الملف كله بيتشفر مرة واحدة (AES-GCM بمفتاح الغرفة)، والناتج المشفر
     بيتقسم لقطع. كل قطعة بتروح في فريم عليه علامة m:1، والسيرفر بيعديه
     زي ما هو من غير ما يفكه. الطرف التاني بيجمع القطع بالـid ويفكها. */
  var MEDIA_PART = 48000;             /* بايت مشفّر للقطعة: base64 ≈ ٦٤٠٠٠ حرف، تحت سقف السيرفر ٦٥٥٣٦ */
  var MEDIA_MAX = 10 * 1024 * 1024;   /* سقف الملف */
  var inMedia = {};                   /* id → { kind, n, parts, got, mime } */
  var mediaMime = {};                 /* id → نوع الملف (بييجي في رأس صغير) */

  function bytesOf(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(new Uint8Array(fr.result)); };
      fr.onerror = function () { reject(new Error("read")); };
      fr.readAsArrayBuffer(blob);
    });
  }

  function encryptBytes(bytes) {
    var c = subtle();
    if (!c || !aesKey) return Promise.reject(new Error("no-key"));
    var iv = window.crypto.getRandomValues(new Uint8Array(12));
    return c.encrypt({ name: "AES-GCM", iv: iv }, aesKey, bytes).then(function (ct) {
      var all = new Uint8Array(iv.length + ct.byteLength);
      all.set(iv, 0);
      all.set(new Uint8Array(ct), iv.length);
      return all;
    });
  }

  function decryptBytes(all) {
    var c = subtle();
    if (!c || !aesKey) return Promise.reject(new Error("no-key"));
    if (!all || all.length < 13) return Promise.reject(new Error("short"));
    return c.decrypt({ name: "AES-GCM", iv: all.subarray(0, 12) }, aesKey, all.subarray(12));
  }

  function mediaReady() { return !!(running && connected && keyReady); }

  function mediaId() {
    return "f_" + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  }

  /* إرسال صورة أو تسجيل: مفتاح صغير بيوصف الملف (اسم ونوع)، وبعده القطع */
  function sendMedia(kind, blob, meta) {
    if (!mediaReady() || !blob) return Promise.resolve(null);
    var k = kind === "voice" ? "voice" : "image";
    var mime = String((blob && blob.type) || "").slice(0, 60);
    var fid = mediaId();
    var preview = "";
    try { preview = URL.createObjectURL(blob); } catch (e) { preview = ""; }
    if (ui.media) ui.media("me", fid, k, preview, mime, {
      vip: !!(ui && ui.vip && ui.vip()),
      tier: (ui && ui.vipTier && ui.vipTier()) || ""
    });
    return bytesOf(blob).then(function (bytes) {
      if (!bytes.length) throw new Error("empty");
      if (bytes.length > MEDIA_MAX) throw new Error("big");
      return encryptBytes(bytes).then(function (enc) {
        var n = Math.max(1, Math.ceil(enc.length / MEDIA_PART));
        if (n > 4000) throw new Error("big");
        if (ui.progress) ui.progress(fid, 0, n);
        /* رأس صغير: النوع والاسم، عشان الطرف التاني يعرض صح */
        return encryptObj({ t: "mhead", id: fid, mime: mime, name: String((meta && meta.name) || "").slice(0, 40), size: bytes.length })
          .then(function (h) {
            send({ type: "enc", payload: { c: h } });
            var at = 0;
            function step() {
              if (at >= n) return Promise.resolve(true);
              var part = enc.subarray(at * MEDIA_PART, Math.min((at + 1) * MEDIA_PART, enc.length));
              var frame = { type: "enc", payload: { c: b64(part), m: 1, id: fid, i: at, n: n, kind: k } };
              at += 1;
              if (!send(frame)) return Promise.reject(new Error("closed"));
              if (ui.progress) ui.progress(fid, at, n);
              return new Promise(function (res) { setTimeout(res, 12); }).then(step);
            }
            return step();
          });
      });
    }).then(function () {
      if (ui.progress) ui.progress(fid, 1, 1, true);
      return fid;
    }).catch(function (err) {
      if (ui.progress) ui.progress(fid, 0, 1, false, (err && err.message === "big") ? "big" : "fail");
      return null;
    });
  }

  /* استقبال قطعة: بنجمعها مع اللي قبلها، ولما تكتمل بنفكها ونعرضها */
  function handleMediaFrame(pl) {
    var fid = String(pl.id || "").slice(0, 32);
    var n = parseInt(pl.n, 10), i = parseInt(pl.i, 10);
    if (!fid || !(n > 0 && n <= 4000) || !(i >= 0 && i < n)) return;
    var e = inMedia[fid];
    if (!e) {
      e = inMedia[fid] = { kind: pl.kind === "voice" ? "voice" : "img", n: n, parts: new Array(n), got: 0, mime: mediaMime[fid] || "", vip: 0, tier: "" };
      if (ui.mediaStart) ui.mediaStart("them", fid, e.kind);
    }
    if (pl.vip) e.vip = 1;
    if (!e.tier) e.tier = tierOf(pl);
    if (e.parts[i]) return;
    var part;
    try { part = unb64(pl.c); } catch (err) { return; }
    e.parts[i] = part;
    e.got += 1;
    if (e.got < e.n) {
      if (ui.progressIn) ui.progressIn(fid, e.got, e.n);
      return;
    }
    var total = 0, j;
    for (j = 0; j < e.n; j++) {
      if (!e.parts[j]) return;                 /* فيه قطعة ناقصة */
      total += e.parts[j].length;
    }
    var all = new Uint8Array(total), off = 0;
    for (j = 0; j < e.n; j++) { all.set(e.parts[j], off); off += e.parts[j].length; }
    delete inMedia[fid];
    var mime = e.mime || (e.kind === "voice" ? "audio/webm" : "image/jpeg");
    decryptBytes(all).then(function (raw) {
      var blob = null;
      try { blob = new Blob([raw], { type: mime }); } catch (err) { blob = null; }
      if (!blob || !blob.size) return;
      var url = "";
      try { url = URL.createObjectURL(blob); } catch (err) { return; }
      if (ui.media) ui.media("them", fid, e.kind, url, mime, { vip: !!e.vip, tier: e.tier || "" });
    }).catch(function () { if (ui.progressIn) ui.progressIn(fid, 0, 0, "bad"); });
  }

  /* رأس الملف (النوع والاسم) ممكن يوصل قبل القطع أو بعدها */
  function handleMediaHead(op) {
    var fid = String(op.id || "").slice(0, 32);
    if (!fid) return;
    mediaMime[fid] = String(op.mime || "").slice(0, 60);
    if (inMedia[fid]) inMedia[fid].mime = mediaMime[fid];
  }

  /* «بيكتب...» — إشارة واحدة كل ٤ ثواني بالكتير (كل إشارة بتتحسب في كوتة السيرفر) */
  var TYPING_EVERY = 4000;
  function typing() {
    if (!keyReady) return;
    var now = Date.now();
    if (now - lastTypingSent < TYPING_EVERY) return;
    lastTypingSent = now;
    send({ type: "typing" });
  }

  /* وقف يكتب: إشارة واحدة بس أول ما الرسالة تتبعت */
  function typingStop() {
    if (!keyReady) return;
    lastTypingSent = 0;
    send({ type: "typing", payload: { on: false } });
  }

  /* «غريب آخر»: نقفل الحالي ونفتح غرفة جديدة */
  function another() {
    if (!running) return;
    peerUid = "";
    if (ui.typing) ui.typing(false);
    setConnected(false);
    resetKeys();
    /* اقفل سوكت الغرفة وافتح سوكت لوبي جديد */
    openLobby();
  }

  /* محاولة اتصال تانية بعد ما الاتصال يقفل */
  function retry() {
    if (!running) return;
    setConnected(false);
    resetKeys();
    openLobby();
  }

  function stop() {
    running = false;
    geo = null; geoAsked = false;   /* مفيش موقع متخزّن بعد الجلسة */
    if (inRoom) send({ type: "bye" });      /* bye على الغرفة */
    inRoom = false;
    stopPing();
    detach();
    clearTimeout(typingTimer);
    clearTimeout(peerTypingTimer);
    clearTimeout(flushTimer);
    outQ = [];
    inMedia = {};
    mediaMime = {};
    if (inviteReq) { clearTimeout(inviteReq.timer); inviteReq.reject(new Error("stopped")); inviteReq = null; }
    if (myCodeReq) { clearTimeout(myCodeReq.timer); myCodeReq.reject(new Error("stopped")); myCodeReq = null; }
    setConnected(false);
    inviteCode = "";
    ageState = "";
    ui = {};
    peers = 0; role = ""; myId = ""; roomId = ""; peerUid = "";
  }

  return {
    start: start,
    say: say,
    saySticker: saySticker,
    sendMedia: sendMedia,
    mediaReady: mediaReady,
    react: react,
    typing: typing,
    another: another,
    retry: retry,
    stop: stop,
    requestInvite: requestInvite,
    requestMyCode: requestMyCode,
    fetchMyCode: fetchMyCode,
    inviteLink: inviteLink,
    shareLink: shareLink,
    cancelInvite: cancelInvite,
    joinWithCode: joinWithCode,
    moveTo: moveTo,
    checkText: checkText,
    hasInvite: function () { return !!inviteCode; },
    isRunning: function () { return running; },
    isConnected: function () { return connected; },
    isKeyReady: function () { return keyReady; },
    roomId: function () { return roomId; },
    peerId: function () { return peerUid; },
    myId: function () { return myId; }
  };
})();
