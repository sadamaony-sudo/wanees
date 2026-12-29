/* ============================================================
   Wanees · المكالمة الحية (Live) — العميل
   كل الفريمات JSON نصي، والصوت base64 جوّاه:
   - طالع: PCM16 مونو ١٦ كيلو
   - نازل: PCM16 مونو ٢٤ كيلو
   ============================================================ */
window.WaneesLive = (function () {
  "use strict";
  var A = null;                      /* محرك الصوت (assets/live.js) */
  var ws = null, ui = {}, ended = false, ready = false;

  function audio() {
    if (!A) A = window.WaneesLiveAudio;
    return A;
  }
  function socketUrl(token) {
    var base = (window.WANEES_CONFIG && window.WANEES_CONFIG.backend) || "";
    base = String(base).replace(/^http/i, "ws").replace(/\/+$/, "");
    return base + "/api/live?token=" + encodeURIComponent(token);
  }
  function send(obj) {
    if (!ws || ws.readyState !== 1) return false;
    try { ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
  }
  function say(text, role) { if (ui.line) ui.line(String(text || ""), role || "them"); }
  function state(s) { if (ui.state) ui.state(s); }

  function startMic() {
    var a = audio();
    if (!a || !a.startCapture) return;
    a.startCapture({
      onChunk: function (b64) { send({ type: "audio", data: b64 }); },
      onLevel: function (v) { if (ui.level) ui.level(v); }
    }).catch(function () {
      state("مش قادر أوصل للميكروفون");
      say("الميكروفون مش متاح. تقدر تكتب وأنا أرد عليك صوت.", "sys");
    });
  }

  function handle(raw) {
    var m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || !m.type) return;
    if (m.type === "ready") { ready = true; state("بتكلمك..."); return; }
    if (m.type === "audio") { if (m.data) audio().play(m.data); return; }
    if (m.type === "transcript") {
      if (m.text) say(m.text, m.role === "user" ? "me" : "them");
      return;
    }
    if (m.type === "interrupted") {
      /* المستخدم قطع الكلام: بنقطع الصوت فورًا */
      audio().flush();
      state("بسمعك...");
      return;
    }
    if (m.type === "turn_complete") { state("بسمعك..."); return; }
    if (m.type === "error") {
      var msg = m.message || (m.code === "live_limit" ? "خلص وقت المكالمة." : "المكالمة مش متاحة دلوقتي.");
      state(msg);
      say(msg, "sys");
      return;
    }
    if (m.type === "closed") { finish(m.reason || "closed"); return; }
  }

  function start(opts) {
    opts = opts || {};
    ui = opts;
    ended = false; ready = false;
    if (!opts.token) { state("مفيش جلسة"); return; }
    var url = socketUrl(opts.token);
    try { ws = new WebSocket(url); } catch (e) { state("مش قادر أفتح المكالمة"); if (ui.done) ui.done("open_failed"); return; }

    ws.onopen = function () {
      send({ type: "start", voice: opts.voice === "woman" ? "woman" : "man" });
      startMic();
      if (ui.opened) ui.opened();
    };
    ws.onmessage = function (ev) { handle(ev.data); };
    ws.onerror = function () {
      state("في مشكلة في الاتصال");
      say("الاتصال بالمكالمة اتقطع.", "sys");
    };
    ws.onclose = function () { finish("client_closed"); };
  }

  function end() {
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

  function isOpen() { return !!ws && ws.readyState === 1; }
  function isReady() { return ready; }

  return { start: start, end: end, finish: finish, isOpen: isOpen, isReady: isReady };
})();
