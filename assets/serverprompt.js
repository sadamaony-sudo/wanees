/* ============================================================
   Wanees · البرومبت من السيرفر
   ------------------------------------------------------------
   الشخصية وقواعد الرد بقت في السيرفر مش في بيلد التطبيق.
   الترتيب عند الفتح:
     ١) نسخة محفوظة على الجهاز (آخر نسخة جت من السيرفر)
     ٢) نسخة السيرفر (GET /api/prompt) — بتتجاب أول ما التطبيق يفتح
     ٣) النسخة اللي جوه التطبيق (assets/data.js) لو السيرفر وقع أو اتأخر
   التطبيق عمره ما بيقف عشان السيرفر: أي فشل = بنكمل بالمحفوظ.
   ============================================================ */
(function () {
  "use strict";

  var CACHE_KEY = "wanees.prompt.v1";
  var TIMEOUT = 5000;

  var D = window.SADIQ_DATA || (window.SADIQ_DATA = {});
  var state = { version: "", source: "bundled", fetched: false, error: "" };

  function backend() {
    try {
      var c = window.WANEES_CONFIG || {};
      return String(c.backend || "").replace(/\/+$/, "");
    } catch (e) { return ""; }
  }

  function lang() {
    try {
      if (window.WaneesI18n && window.WaneesI18n.getLang) {
        var l = String(window.WaneesI18n.getLang() || "ar");
        return l === "en" ? "en" : "ar";
      }
    } catch (e) { /* مش حرج */ }
    return "ar";
  }

  /* بنقبل النسخة بس لو شكلها سليمة: فيها برومبت حقيقي */
  function valid(data) {
    if (!data || typeof data !== "object") return false;
    var sp = data.systemPrompt;
    return typeof sp === "string" && sp.trim().length >= 200;
  }

  function apply(data) {
    if (!valid(data)) return false;
    Object.keys(data).forEach(function (k) {
      if (data[k] === undefined || data[k] === null) return;
      D[k] = data[k];
    });
    return true;
  }

  function readCache() {
    try {
      var raw = window.localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var j = JSON.parse(raw);
      if (!j || !j.version || !valid(j.data)) return null;
      return j;
    } catch (e) { return null; }
  }

  function writeCache(version, data) {
    try {
      window.localStorage.setItem(CACHE_KEY, JSON.stringify({
        version: version, source: "server", saved_at: Date.now(), data: data
      }));
    } catch (e) { /* الكاش مش حرج */ }
  }

  /* ١) المحفوظ على الجهاز: بيشتغل قبل أي نت */
  var cached = readCache();
  if (cached && apply(cached.data)) {
    state.version = String(cached.version);
    state.source = "cache";
  }

  /* ٢) نسخة السيرفر */
  var ready = new Promise(function (resolve) {
    var base = backend();
    if (!base || typeof fetch !== "function") { resolve(state); return; }
    var ctrl = null, timer = null;
    try {
      ctrl = new AbortController();
      timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, TIMEOUT);
    } catch (e) { /* متصفح قديم */ }
    fetch(base + "/api/prompt?lang=" + encodeURIComponent(lang()), {
      method: "GET",
      cache: "no-store",
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      if (!res.ok) throw new Error("prompt HTTP " + res.status);
      return res.json();
    }).then(function (j) {
      if (!j || !j.version || !valid(j.data)) throw new Error("prompt bad payload");
      if (j.version === state.version && state.source === "server") {
        state.fetched = true;
        return;
      }
      if (apply(j.data)) {
        state.version = String(j.version);
        state.source = "server";
        state.fetched = true;
        writeCache(state.version, j.data);
      }
    }).catch(function (e) {
      /* السيرفر واقع أو بطيء: بنكمل بالمحفوظ أو بالنسخة اللي جوه التطبيق */
      state.error = String((e && e.message) || e).slice(0, 80);
      state.fetched = true;
    }).then(function () {
      if (timer) clearTimeout(timer);
      resolve(state);
    });
  });

  window.WaneesServerPrompt = {
    ready: ready,
    state: state,
    version: function () { return state.version || "bundled"; },
    source: function () { return state.source; },
    apply: apply,
    refresh: function () { return ready; }
  };
})();
