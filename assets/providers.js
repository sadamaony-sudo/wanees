/* ============================================================
   Wanees · طبقة المزوّد (Transport)
   ------------------------------------------------------------
   كل نداء للموديل في التطبيق بيمر من هنا وبس:
       SadiqTransport.chat({...})      ← الشات والمكالمة
       SadiqTransport.transcribe(blob) ← الرسالة الصوتية
       SadiqTransport.speak(text)      ← الكلام بصوت

   النهارده الوضع = "device": المفتاح بيتحفظ على جهاز المستخدم
   وبيروح للمزود على طول.

   بكرة لما يبقى فيه سيرفر: غيّر mode لـ "server" واملا
   adapters.server تحت. مش هتلمس الشات ولا البرومبت ولا الذاكرة،
   لأنهم كلهم بيتكلموا مع SadiqTransport بس.
   ============================================================ */
(function () {
  "use strict";

  var PROVIDERS = [
    {
      id: "gemini",
      label: "Gemini",
      base: "https://generativelanguage.googleapis.com/v1beta/openai",
      models: ["gemini-3.5-flash-lite", "gemini-3.8-flash"],
      vision: true
    },
    {
      id: "groq",
      label: "Groq",
      base: "https://api.groq.com/openai/v1",
      models: ["qwen/qwen3.8-27b", "openai/gpt-oss-120b", "openai/gpt-oss-20b"],
      vision: false
    },
    {
      id: "openrouter",
      label: "OpenRouter",
      base: "https://openrouter.ai/api/v1",
      models: ["google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free"],
      vision: false
    }
  ];

  // ترتيب التجربة زي البوت بالظبط: جيميني الأول، وبعده جرو، وبعده أوبن راوتر.
  var ORDER = ["gemini", "groq", "openrouter"];

  var config = {
    keys: { gemini: "", groq: "", openrouter: "" },
    models: { gemini: "", groq: "", openrouter: "" },
    serverTts: false,
    temperature: 0.85
  };

  function setConfig(next) {
    if (!next) return;
    if (next.keys) config.keys = Object.assign({}, config.keys, next.keys);
    if (next.models) config.models = Object.assign({}, config.models, next.models);
    if (typeof next.temperature === "number") config.temperature = next.temperature;
    if (typeof next.serverTts === "boolean") config.serverTts = next.serverTts;
  }

  function provider(id) {
    for (var i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].id === id) return PROVIDERS[i];
    return null;
  }

  function modelsFor(p) {
    var custom = (config.models[p.id] || "").trim();
    return custom ? [custom].concat(p.models) : p.models.slice();
  }

  function keysFor(id) {
    return (config.keys[id] || "").trim();
  }

  function availableIds(vision) {
    return ORDER.filter(function (id) {
      var p = provider(id);
      if (!p) return false;
      if (!keysFor(id)) return false;
      if (vision && !p.vision) return false;
      return true;
    });
  }

  function TransportError(message, status, providerId) {
    var e = new Error(message || "transport error");
    e.name = "TransportError";
    e.status = status || 0;
    e.provider = providerId || "";
    return e;
  }

  /* ---------------- قراءة الستريم ---------------- */

  function readSSE(res, onDelta) {
    var reader = res.body.getReader();
    var dec = new TextDecoder();
    var buf = "";
    var full = "";

    function handleLine(line) {
      line = line.trim();
      if (!line || line.indexOf("data:") !== 0) return false;
      var data = line.slice(5).trim();
      if (data === "[DONE]") return true;
      try {
        var j = JSON.parse(data);
        var ch = j.choices && j.choices[0];
        var d = ch && ch.delta && ch.delta.content;
        if (typeof d === "string" && d) {
          full += d;
          if (onDelta) onDelta(d, full);
        }
      } catch (e) {
        /* سطر مش JSON: بنعديه */
      }
      return false;
    }

    return (function pump() {
      return reader.read().then(function (r) {
        if (r.done) return full;
        buf += dec.decode(r.value, { stream: true });
        var idx;
        while ((idx = buf.indexOf("\n")) >= 0) {
          var line = buf.slice(0, idx);
          buf = buf.slice(idx + 1);
          if (handleLine(line)) return full;
        }
        return pump();
      });
    })();
  }

  /* ---------------- نداء مزود واحد ---------------- */

  function callOnce(p, model, payload, onDelta, signal) {
    var body = {
      model: model,
      messages: payload.messages,
      temperature: config.temperature,
      stream: !!onDelta
    };
    if (payload.maxTokens) body.max_tokens = payload.maxTokens;

    return fetch(p.base + "/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + keysFor(p.id)
      },
      body: JSON.stringify(body),
      signal: signal
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) {
          var msg = "HTTP " + res.status;
          try {
            var j = JSON.parse(t);
            if (j.error && j.error.message) msg += ": " + j.error.message;
          } catch (e) {
            if (t) msg += ": " + t.slice(0, 140);
          }
          throw TransportError(msg, res.status, p.id);
        });
      }
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("text/event-stream") >= 0 && res.body) {
        return readSSE(res, onDelta);
      }
      return res.json().then(function (j) {
        var txt = j.choices && j.choices[0] && j.choices[0].message
          ? j.choices[0].message.content
          : "";
        txt = typeof txt === "string" ? txt : "";
        if (txt && onDelta) onDelta(txt, txt);
        return txt;
      });
    });
  }

  /* ---------------- المحوّلات ---------------- */

  var adapters = {
    /* المفتاح على جهاز المستخدم — الوضع الحالي */
    device: {
      chat: function (payload) {
        var ids = availableIds(payload.vision);
        if (!ids.length) {
          return Promise.reject(TransportError(
            payload.vision ? "no-key-vision" : "no-key", 0, ""));
        }
        var lastErr = null;
        var i = 0;

        function tryProvider() {
          if (i >= ids.length) {
            return Promise.reject(lastErr || TransportError("all-failed", 0, ""));
          }
          var p = provider(ids[i++]);
          var models = modelsFor(p);
          var m = 0;

          function tryModel() {
            if (m >= models.length) return tryProvider();
            var model = models[m++];
            return callOnce(p, model, payload, payload.onDelta, payload.signal)
              .catch(function (err) {
                if (err && err.name === "AbortError") throw err;
                lastErr = err;
                return tryModel();
              });
          }
          return tryModel();
        }
        return tryProvider();
      },

      transcribe: function (blob, opts) {
        var key = keysFor("groq");
        if (!key) return Promise.reject(TransportError("no-voice-key", 0, "groq"));
        var fd = new FormData();
        var name = "voice-note." + ((blob.type || "").indexOf("mp4") >= 0 ? "m4a" : "webm");
        fd.append("file", blob, name);
        fd.append("model", "whisper-large-v3");
        fd.append("language", "ar");
        fd.append("response_format", "json");
        return fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
          method: "POST",
          headers: { Authorization: "Bearer " + key },
          body: fd,
          signal: opts && opts.signal
        }).then(function (res) {
          if (!res.ok) throw TransportError("whisper HTTP " + res.status, res.status, "groq");
          return res.json().then(function (j) {
            return (j.text || "").trim();
          });
        });
      },

      speak: function (text, opts) {
        return deviceSpeak(text, opts);
      }
    },

    /* ==========================================================
       ★★★  السيرفر  ★★★
       المفتاح جوه السيرفر، والمستخدم بيدخل بإيميل وباسورد.
       نفس شكل الرسايل، فالشات والبرومبت والذاكرة مش بيتغيروا.
       ========================================================== */
    server: {
      chat: function (payload) {
        var S = window.SadiqServer;
        if (!S) return Promise.reject(TransportError("no-server", 0, "server"));
        if (!S.isSignedIn()) return Promise.reject(TransportError("not-signed-in", 401, "server"));
        return S.chat({
          messages: payload.messages,
          maxTokens: payload.maxTokens,
          vision: !!payload.vision,
          search: !!payload.search,
          signal: payload.signal
        }).then(function (res) {
          var ct = res.headers.get("content-type") || "";
          if (ct.indexOf("text/event-stream") >= 0 && res.body) {
            return readSSE(res, payload.onDelta);
          }
          return res.json().then(function (j) {
            var t = j.text || j.reply ||
              (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "";
            if (t && payload.onDelta) payload.onDelta(t, t);
            return t;
          });
        });
      },

      transcribe: function (blob, opts) {
        var S = window.SadiqServer;
        if (!S) return Promise.reject(TransportError("no-server", 0, "server"));
        return S.transcribe(blob, opts || {});
      },

      speak: function (text, opts) {
        var S = window.SadiqServer;
        if (!S || !config.serverTts) return deviceSpeak(text, opts);
        return S.tts(text).then(function (blob) {
          return playAudioBlob(blob);
        }).catch(function () {
          return deviceSpeak(text, opts);
        });
      },

      image: function (prompt) {
        var S = window.SadiqServer;
        if (!S || !S.isSignedIn()) return Promise.reject(TransportError("not-signed-in", 401, "server"));
        return S.image(prompt);
      },

      search: function (query) {
        var S = window.SadiqServer;
        if (!S || !S.isSignedIn()) return Promise.reject(TransportError("not-signed-in", 401, "server"));
        return S.search(query);
      }
    },

    /* وضع التجربة: ردود جاهزة من غير أي مفتاح ولا نت */
    mock: {
      chat: function (payload) {
        var last = "";
        var msgs = payload.messages || [];
        for (var i = msgs.length - 1; i >= 0; i--) {
          if (msgs[i].role === "user") {
            last = typeof msgs[i].content === "string"
              ? msgs[i].content
              : (msgs[i].content.find(function (c) { return c.type === "text"; }) || {}).text || "";
            break;
          }
        }
        var reply = mockReply(last, payload.mode);
        return mockStream(reply, payload.onDelta, payload.signal);
      },
      transcribe: function () {
        return Promise.resolve("");
      },
      speak: function (text, opts) {
        return deviceSpeak(text, opts);
      }
    }
  };

  /* ---------------- كلام الجهاز ---------------- */
  var voices = [];
  function loadVoices() {
    if (!("speechSynthesis" in window)) return;
    voices = window.speechSynthesis.getVoices() || [];
  }
  if ("speechSynthesis" in window) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  function pickVoice(preferred) {
    if (!("speechSynthesis" in window)) return null;
    if (!voices.length) loadVoices();
    if (preferred) {
      for (var i = 0; i < voices.length; i++) if (voices[i].voiceURI === preferred) return voices[i];
    }
    var ar = voices.filter(function (v) { return /^ar/i.test(v.lang); });
    var eg = ar.filter(function (v) { return /EG|ar-EG/i.test(v.lang); });
    return eg[0] || ar[0] || null;
  }

  /* صوت جاي من السيرفر (WAV): بنشغله في المتصفح */
  var audioEl = null;
  function playAudioBlob(blob) {
    return new Promise(function (resolve, reject) {
      try {
        if (audioEl) { audioEl.pause(); audioEl = null; }
        var url = URL.createObjectURL(blob);
        audioEl = new Audio(url);
        audioEl.onended = function () { URL.revokeObjectURL(url); resolve(true); };
        audioEl.onerror = function () { URL.revokeObjectURL(url); reject(new Error("audio")); };
        audioEl.play().catch(function (e) { reject(e); });
      } catch (e) { reject(e); }
    });
  }

  function deviceSpeak(text, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      if (!("speechSynthesis" in window)) return resolve(false);
      var clean = String(text || "").replace(/\[\[[^\]]*\]\]/g, " ")
        .replace(/\[ستيكر[^\]]*\]/g, " ")
        .replace(/[*_`#>|]+/g, " ")
        .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu, " ")
        .replace(/\s+/g, " ").trim();
      if (!clean) return resolve(false);
      try { window.speechSynthesis.cancel(); } catch (e) {}
      var u = new SpeechSynthesisUtterance(clean.slice(0, 900));
      var v = pickVoice(opts.voiceURI);
      if (v) u.voice = v;
      u.lang = (v && v.lang) || "ar-EG";
      u.rate = opts.rate || 0.95;
      u.pitch = 1;
      u.onend = function () { resolve(true); };
      u.onerror = function () { resolve(false); };
      window.speechSynthesis.speak(u);
    });
  }

  /* ---------------- ردود وضع التجربة ---------------- */
  function mockReply(text, mode) {
    var t = (text || "").trim();
    var low = t.toLowerCase();
    if (!t) return "قولي إيه اللي في نفسك، وأنا هنا 🤍";
    if (/مين عملك|مين صممك|who made/.test(low)) {
      return "اسمي Wanees، والمهندس صدام عوني هو اللي عمله 🤍";
    }
    if (/انت مين|اسمك ايه|اسمك إيه/.test(t)) {
      return "أنا Wanees. ناديني زي ما تحب، مفيش مشكلة 🤍";
    }
    if (/السلام عليكم|سلام عليكم|صلام عليكم/.test(t)) {
      return "وعليكم السلام، عامل إيه النهارده؟ 🙂";
    }
    if (/تعبان|مضايق|زعلان|مش قادر|مخنوق/.test(t)) {
      return "خد نفسك الأول. إيه أكتر حاجة مضايقاك دلوقتي؟";
    }
    if (/قول ورايا|ردد/.test(t)) {
      return "ماشي، قول وأنا أقول وراك زي ما هو.";
    }
    if (/شكرا|شكرًا|تسلم/.test(t)) {
      return "ولا يهمك، أنا موجود 🤍";
    }
    if (/الطقس|درجة الحرارة/.test(t)) {
      return "الجو في الغردقة دافي وهادي النهارده. لو عايز تفاصيل أكتر قولي المدينة.";
    }
    if (mode === "call") {
      return "مش مستعجل، قول اللي عندك براحتك.";
    }
    return "فهمت. " + t.slice(0, 60) + (t.length > 60 ? "..." : "") +
      " كمل من الأول، إيه اللي حصل بعد كده؟ 🤍";
  }

  function mockStream(reply, onDelta, signal) {
    return new Promise(function (resolve, reject) {
      if (!onDelta) return setTimeout(function () { resolve(reply); }, 380);
      var i = 0;
      var timer = setInterval(function () {
        if (signal && signal.aborted) {
          clearInterval(timer);
          return reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        }
        var step = 1 + Math.floor(Math.random() * 3);
        i = Math.min(reply.length, i + step);
        onDelta(reply.slice(Math.max(0, i - step), i), reply.slice(0, i));
        if (i >= reply.length) {
          clearInterval(timer);
          resolve(reply);
        }
      }, 26);
    });
  }

  /* ---------------- الواجهة الوحيدة ---------------- */
  var mode = "device";

  var Transport = {
    providers: PROVIDERS,
    order: ORDER,
    setConfig: setConfig,
    get keys() { return config.keys; },
    setMode: function (m) {
      mode = (m === "server" || m === "mock") ? m : "device";
    },
    getMode: function () { return mode; },
    hasKey: function () {
      if (mode === "server") return !!(window.SadiqServer && window.SadiqServer.isSignedIn());
      return availableIds(false).length > 0;
    },
    hasVision: function () {
      if (mode === "server") return true;
      return availableIds(true).length > 0;
    },
    hasVoiceKey: function () {
      if (mode === "server") return !!(window.SadiqServer && window.SadiqServer.isSignedIn());
      return !!keysFor("groq");
    },
    isServer: function () { return mode === "server"; },
    voices: function () { if (!voices.length) loadVoices(); return voices; },
    pickVoice: pickVoice,

    /* ★ نقطة الدخول الوحيدة للشات والمكالمة ★ */
    chat: function (payload) {
      return adapters[mode].chat(payload || {});
    },
    /* ★ نقطة الدخول الوحيدة للصوت ★ */
    transcribe: function (blob, opts) {
      return adapters[mode].transcribe(blob, opts || {});
    },
    /* ★ نقطة الدخول الوحيدة للكلام ★ */
    speak: function (text, opts) {
      return adapters[mode].speak(text, opts || {});
    },
    /* ★ توليد صورة (السيرفر بس) ★ */
    image: function (prompt) {
      if (!adapters[mode].image) return Promise.reject(TransportError("image-unavailable", 0, mode));
      return adapters[mode].image(prompt);
    },
    /* ★ بحث في النت (السيرفر بس) ★ */
    search: function (query) {
      if (!adapters[mode].search) return Promise.reject(TransportError("search-unavailable", 0, mode));
      return adapters[mode].search(query);
    },
    stopSpeaking: function () {
      try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) {}
      try { if (audioEl) { audioEl.pause(); audioEl = null; } } catch (e) {}
    }
  };

  window.SadiqTransport = Transport;
})();
