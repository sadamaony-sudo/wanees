/* ============================================================
   Wanees · عميل السيرفر
   ------------------------------------------------------------
   ده اللي بيكلم الـ Worker بتاع server/.
   المفتاح مش هنا خالص: السيرفر هو اللي شايله.
   المستخدم بيدخل بإيميل وباسورد، وبنحفظ توكن على الجهاز بس.
   ============================================================ */
(function () {
  "use strict";

  var TOKEN_KEY = "wanees_token_v1";
  var EMAIL_KEY = "wanees_email_v1";

  function store(key, value) {
    try {
      if (value === null || value === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (e) { /* متصفح بيمنع التخزين: بنكمل من غير حفظ */ }
  }
  function read(key) {
    try { return localStorage.getItem(key) || ""; } catch (e) { return ""; }
  }

  function backend() {
    var b = window.SADIQ_BACKEND || (window.SADIQ_CONFIG && window.SADIQ_CONFIG.backend) || "";
    return String(b).replace(/\/+$/, "");
  }

  function ApiError(code, status, body) {
    var e = new Error(code || "api_error");
    e.name = "ApiError";
    e.code = code || "api_error";
    e.status = status || 0;
    e.body = body || null;
    return e;
  }

  function token() { return read(TOKEN_KEY); }
  function email() { return read(EMAIL_KEY); }
  function isSignedIn() { return !!token(); }

  function saveSession(data) {
    if (data && data.token) store(TOKEN_KEY, data.token);
    if (data && data.user && data.user.email) store(EMAIL_KEY, data.user.email);
  }
  function clearSession() {
    store(TOKEN_KEY, null);
    store(EMAIL_KEY, null);
  }

  function headers(extra) {
    var h = Object.assign({ "Content-Type": "application/json" }, extra || {});
    if (token()) h.Authorization = "Bearer " + token();
    return h;
  }

  function request(path, opts) {
    opts = opts || {};
    var base = backend();
    if (!base) return Promise.reject(ApiError("no_backend", 0));
    return fetch(base + path, {
      method: opts.method || "GET",
      headers: opts.headers || headers(),
      body: opts.body,
      signal: opts.signal
    }).catch(function () {
      throw ApiError("offline", 0);
    });
  }

  function jsonRequest(path, opts) {
    return request(path, opts).then(function (res) {
      return res.text().then(function (text) {
        var j = null;
        try { j = text ? JSON.parse(text) : null; } catch (e) { j = null; }
        if (!res.ok) throw ApiError((j && j.error) || ("http_" + res.status), res.status, j);
        return j || {};
      });
    });
  }

  var Server = {
    ApiError: ApiError,
    backend: backend,
    token: token,
    email: email,
    isSignedIn: isSignedIn,
    clearSession: clearSession,

    health: function () {
      return jsonRequest("/api/health");
    },

    signup: function (mail, password) {
      return jsonRequest("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: mail, password: password })
      }).then(function (data) {
        saveSession(data);
        return data;
      });
    },

    login: function (mail, password) {
      return jsonRequest("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: mail, password: password })
      }).then(function (data) {
        saveSession(data);
        return data;
      });
    },

    logout: function () {
      var t = token();
      clearSession();
      if (!t) return Promise.resolve({ ok: true });
      return jsonRequest("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }
      }).catch(function () { return { ok: true }; });
    },

    me: function () {
      return jsonRequest("/api/me");
    },

    /* بيرجّع الـ Response نفسه عشان التطبيق يقرأ الستريم */
    chat: function (opts) {
      opts = opts || {};
      return request("/api/chat", {
        method: "POST",
        headers: headers(),
        signal: opts.signal,
        body: JSON.stringify({
          messages: opts.messages || [],
          maxTokens: opts.maxTokens || 0,
          vision: !!opts.vision,
          search: !!opts.search,
          temperature: opts.temperature
        })
      }).then(function (res) {
        if (res.ok) return res;
        return res.text().then(function (text) {
          var j = null;
          try { j = text ? JSON.parse(text) : null; } catch (e) { j = null; }
          throw ApiError((j && j.error) || ("http_" + res.status), res.status, j);
        });
      });
    },

    search: function (query) {
      return jsonRequest("/api/search", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ query: query })
      });
    },

    image: function (prompt) {
      return jsonRequest("/api/image", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ prompt: prompt })
      }).then(function (j) {
        if (!j.image) throw ApiError("no_image", 502, j);
        return j.image;
      });
    },

    tts: function (text) {
      return request("/api/tts", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ text: text })
      }).then(function (res) {
        if (!res.ok) throw ApiError("tts_failed", res.status);
        return res.blob();
      });
    },

    transcribe: function (blob, opts) {
      opts = opts || {};
      var fd = new FormData();
      var name = (blob.type || "").indexOf("mp4") >= 0 ? "voice-note.m4a" : "voice-note.webm";
      fd.append("audio", blob, name);
      return request("/api/voice", {
        method: "POST",
        headers: { Authorization: "Bearer " + token() },
        body: fd,
        signal: opts.signal
      }).then(function (res) {
        return res.json().then(function (j) {
          if (!res.ok) throw ApiError((j && j.error) || "voice_failed", res.status, j);
          return (j.text || "").trim();
        });
      });
    },

    /* بينضف الجلسة لو السيرفر قال إنها خلصت */
    handleError: function (err) {
      if (err && (err.status === 401)) {
        clearSession();
        return true;
      }
      return false;
    }
  };

  window.SadiqServer = Server;
})();
