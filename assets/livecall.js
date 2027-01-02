/* ============================================================
   Wanees · المكالمة الحية (Live) — العميل
   كل الفريمات JSON نصي، والصوت base64 جوّاه:
   - طالع: PCM16 مونو ١٦ كيلو
   - نازل: PCM16 مونو ٢٤ كيلو
   ============================================================ */
window.WaneesLive = (function () {
  "use strict";
  var A = null;                      /* محرك الصوت (assets/live.js) */
  var ws = null, ui = {}, ended = false, ready = false, opened = false, ending = false;

  function audio() {
    if (!A) A = window.WaneesLiveAudio;
    return A;
  }
  function socketUrl(token, dialect) {
    var base = (window.WANEES_CONFIG && window.WANEES_CONFIG.backend) || "";
    base = String(base).replace(/^http/i, "ws").replace(/\/+$/, "");
    /* اللهجة بتروح في الـURL كمان، مش في فريم البداية بس:
       لو السيرفر بيقراها وقت ما الجلسة بتتفتح، بيلاقيها من أول لحظة */
    return base + "/api/live?token=" + encodeURIComponent(token) +
      "&dialect=" + encodeURIComponent(dialect || "eg");
  }
  function send(obj) {
    if (!ws || ws.readyState !== 1) return false;
    try { ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
  }
  function say(text, role) { if (ui.line) ui.line(String(text || ""), role || "them"); }
  function state(s) { if (ui.state) ui.state(s); }

  /* رسالة واضحة حسب سبب فشل الميك */
  function micErrorText(err) {
    var n = String((err && err.name) || "");
    var msg = String((err && err.message) || "");
    if (n === "NotAllowedError" || n === "SecurityError" || /denied|not allowed|permission/i.test(msg)) {
      return "إذن الميكروفون مغلق. افتحه من إعدادات المتصفح لهذا التطبيق ثم حاول مرة أخرى.";
    }
    if (n === "NotFoundError" || n === "DevicesNotFoundError") {
      return "لا يوجد ميكروفون على هذا الجهاز.";
    }
    if (n === "NotReadableError" || n === "TrackStartError") {
      return "الميكروفون مستخدم في تطبيق آخر. أغلقه ثم حاول مرة أخرى.";
    }
    return "تعذّر الوصول إلى الميكروفون.";
  }

  var micTries = 0, micFailed = false;

  function startMic(useMethod) {
    var a = audio();
    if (!a || !a.startCapture) return;
    if (useMethod) micTries++;
    a.startCapture({
      method: useMethod || undefined,
      onChunk: function (b64) { send({ type: "audio", data: b64 }); },
      onLevel: function (v) { if (ui.level) ui.level(v); },
      /* مفيش أي فريم صوت في أول ثانيتين */
      onStuck: function (used) {
        if (micTries >= 2) {
          micFailed = true;
          state("الميكروفون لا يرسل صوتًا");
          if (ui.hint) ui.hint("الميكروفون لا يرسل صوتًا — تحقق من إذن الميكروفون");
          say("الميكروفون لا يرسل صوتًا — تحقق من إذن الميكروفون.", "sys");
          return;
        }
        say("الميكروفون لا يرسل صوتًا. جرّب طريقة أخرى...", "sys");
        state("جارٍ تجربة الميكروفون مرة أخرى...");
        try {
          var next = a.switchMethod ? a.switchMethod() : null;
          startMic(next && next.method ? next.method : "script");
        } catch (e) {
          micFailed = true;
          state("الميكروفون لا يرسل صوتًا");
          say("الميكروفون لا يرسل صوتًا — تحقق من إذن الميكروفون.", "sys");
        }
      }
    }).catch(function (err) {
      micFailed = true;
      var text = micErrorText(err);
      state(/إذن/.test(text) ? "الميكروفون مغلق" : "الميكروفون لا يعمل");
      if (ui.hint) ui.hint("الميكروفون لا يعمل — راجع إذن الميكروفون");
      say(text, "sys");
      if (err && (err.name === "NotAllowedError" || err.name === "SecurityError")) {
        say("من إعدادات المتصفح: الأذونات ← الميكروفون ← اسمح للتطبيق.", "sys");
      }
    });
  }

  function handle(raw) {
    var m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || !m.type) return;
    if (m.type === "ready") {
      ready = true;
      /* لو الميك فشل، منكتبش «بتكلمك» فوق الرسالة اللي بتقول السبب */
      if (!micFailed) state("أكلّمك...");
      return;
    }
    if (m.type === "audio") { if (m.data) audio().play(m.data); return; }
    if (m.type === "transcript") {
      if (m.text) say(m.text, m.role === "user" ? "me" : "them");
      return;
    }
    if (m.type === "interrupted") {
      /* المستخدم قطع الكلام: بنقطع الصوت فورًا */
      audio().flush();
      state("أسمعك...");
      return;
    }
    if (m.type === "turn_complete") { state("أسمعك..."); return; }
    if (m.type === "error") {
      var code = String(m.code || "");
      /* الجلسة خلصت في نص المكالمة: بنقفل ونقول السبب، مش بنسيبها تقع بصمت */
      if (code.indexOf("session-expired") >= 0 || code === "bad_token" || code === "unauthorized") {
        say("توقفت المكالمة لأن وقت الدخول انتهى.", "sys");
        failed("session-expired");
        return;
      }
      /* حد المحاولات في الدقيقة أو ضغط على السيرفر: مفيش إعادة محاولة تلقائية */
      if (code === "live_unavailable" || /quota|rate|busy|overload|unavailable|capacity/i.test(code)) {
        say("المكالمة غير متاحة الآن.", "sys");
        failed("unavailable");
        return;
      }
      var msg = m.message || (code === "live_limit" ? "انتهى وقت المكالمة." : "المكالمة غير متاحة الآن.");
      state(msg);
      say(msg, "sys");
      return;
    }
    /* السيرفر بيقفل المكالمة لما المستخدم يقول «اقفل» أو «سلام» أو «خلصنا»:
       قفلة نضيفة — بنقفل الصوت والمايك ونرجّع الشات من غير أي رسالة خطأ */
    if (m.type === "end") {
      try { say("سلام!", "sys"); } catch (e) {}
      finish("server_end");
      return;
    }
    if (m.type === "closed") { finish(m.reason || "closed"); return; }
  }

  function start(opts) {
    opts = opts || {};
    ui = opts;
    ended = false; ready = false; opened = false; ending = false; micTries = 0; micFailed = false;
    if (!opts.token) { state("لا توجد جلسة"); return; }
    var url = socketUrl(opts.token, opts.dialect || "eg");
    try { ws = new WebSocket(url); } catch (e) { state("تعذّر فتح المكالمة"); if (ui.done) ui.done("open_failed"); return; }

    ws.onopen = function () {
      opened = true;
      /* اللهجة بتروح مع بداية الجلسة: eg / sa / sy / ma */
      send({
        type: "start",
        voice: opts.voice === "woman" ? "woman" : "man",
        dialect: opts.dialect || "eg"
      });
      startMic();
      if (ui.opened) ui.opened();
    };
    ws.onmessage = function (ev) { handle(ev.data); };
    ws.onerror = function () {
      if (!opened) return;                  /* فشل الاتصال من الأول: بيتعامل في onclose */
      state("توجد مشكلة في الاتصال");
      say("انقطع الاتصال بالمكالمة.", "sys");
    };
    ws.onclose = function (ev) {
      if (ended) return;
      if (ending) { finish("client_end"); return; }     /* المستخدم قفل بنفسه */
      if (!opened) { failed("refused"); return; }      /* السوكيت ما فتحش أصلًا (401 أو نت) */
      if (!ready) { failed("early"); return; }         /* فتح وبعدين وقع قبل ما يجهز */
      /* قفل في نص الكلام من غير ما المستخدم يقفل: مفيش إعادة محاولة تلقائية،
         عشان ما ناكلش حد المحاولات في الدقيقة وإحنا لسه بنتكلم */
      failed("dropped");
    };
  }

  function end() {
    ending = true;
    if (ws && ws.readyState === 1) { send({ type: "end" }); }
    setTimeout(function () { finish("client_end"); }, 120);
  }

  function finish(reason) {
    if (ended) return;
    ended = true;
    try { if (ws) ws.close(); } catch (e) {}
    ws = null;
    try { audio().stop(); } catch (e) {}
    if (ui.done) ui.done(reason || "closed");
  }

  /* قفلة مش عادية: بنبلّغ التطبيق بالسبب عشان يكتبه للمستخدم */
  function failed(reason) {
    if (ended) return;
    ended = true;
    try { if (ws) ws.close(); } catch (e) {}
    ws = null;
    try { audio().stop(); } catch (e) {}
    if (ui.fail) ui.fail(reason || "dropped");
    else if (ui.done) ui.done(reason || "dropped");
  }

  function isOpen() { return !!ws && ws.readyState === 1; }
  function isReady() { return ready; }

  return { start: start, end: end, finish: finish, failed: failed, isOpen: isOpen, isReady: isReady };
})();
