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

  function buildConfig() {
    return (window.WANEES_CONFIG && typeof window.WANEES_CONFIG === "object")
      ? window.WANEES_CONFIG : {};
  }

  var session = null;   // { token, expires_at, user, caps, usage }

  /* أي 401 من السيرفر معناه إن الجلسة خلصت. بنبلّغ التطبيق عشان يعرض
     شاشة الدخول بجملة واضحة بدل ما يفشل النداء ويسكت. */
  var authLostCb = null;
  function notifyAuthLost() { if (authLostCb) { try { authLostCb(); } catch (e) {} } }
  function srvFetch(url, opts) {
    return fetch(url, opts).then(function (res) {
      if (res && res.status === 401) { session = null; notifyAuthLost(); }
      return res;
    });
  }

  var config = {
    keys: { gemini: "", groq: "", openrouter: "" },
    models: { gemini: "", groq: "", openrouter: "" },
    temperature: 0.85
  };

  function setConfig(next) {
    if (!next) return;
    if (next.keys) config.keys = Object.assign({}, config.keys, next.keys);
    if (next.models) config.models = Object.assign({}, config.models, next.models);
    if (typeof next.temperature === "number") config.temperature = next.temperature;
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

  function readSSE(res, onDelta, onSources, onImages) {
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
        if (j && j.sources && onSources) onSources(j.sources);
        if (j && j.images && onImages) onImages(j.images);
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

      image: function () {
        return Promise.reject(TransportError("no-image", 0, "device"));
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
            var t = String(j.text || "").trim();
            return { text: t, empty: !t };
          });
        });
      },

      speak: function (text, opts) {
        return speakAny(text, opts);
      }
    },

    /* ==========================================================
       ★★★  مقعد السيرفر  ★★★
       لما يبقى فيه باك اند: خلي mode = "server" واملا الدوال دي.
       كل حاجة تانية في التطبيق هتفضل زي ما هي.

       الشكل المقترح:
         POST /api/chat   { messages, maxTokens, vision }
                          → text/event-stream بنفس صيغة OpenAI
         POST /api/voice  (multipart audio) → { text }
         POST /api/tts    { text }          → audio/mpeg

       السيرفر هو اللي شايل المفتاح، والجهاز مش شايفه خالص.
       ========================================================== */
    server: {
      chat: function (payload) {
        var base = Transport.backend();
        if (!base) return Promise.reject(TransportError("no-backend", 0, "server"));
        if (!session || !session.token) {
          return Promise.reject(TransportError("no-session", 401, "server"));
        }
        return srvFetch(base + "/api/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + session.token
          },
          body: JSON.stringify((function () {
            var b = {
              messages: payload.messages,
              maxTokens: payload.maxTokens || 0,
              conversationId: payload.conversationId || ""
            };
            /* ١٢٥: مفتاح تكرار لكل رسالة — السيرفر بيرجّع نفس الرد لو وصلته مرتين */
            if (payload.clientMessageId) b.clientMessageId = payload.clientMessageId;
            /* وضع المكالمة: السيرفر بيستخدم موديل أسرع وبيتخطى البحث
               إلا لو السؤال عن حاجة حالّة */
            if (payload.call || payload.mode === "call") b.call = true;
            /* ★ بحث الويب: التطبيق بيحدده صريح — false معناها متبحثش */
            if (payload.search === false) b.search = false;
            else if (payload.search === true) b.search = true;
            if (payload.call === false) b.call = false;
            /* لغة الواجهة: ونيس بيرد بنفس اللغة اللي المستخدم اختارها */
            try { b.lang = (window.WaneesI18n && window.WaneesI18n.getLang()) || "ar"; } catch (e) { b.lang = "ar"; }
            if (payload.location && payload.location.lat != null) {
              b.location = { lat: payload.location.lat, lon: payload.location.lon };
            }
            return b;
          })()),
          signal: payload.signal
        }).then(function (res) {
          if (res.status === 401) {
            session = null;
            throw TransportError("session-expired", 401, "server");
          }
          if (!res.ok) {
            return res.text().then(function (t) {
              var code = "", srvMsg = "";
              try {
                var j = JSON.parse(t) || {};
                code = j.error || "";
                srvMsg = j.message || "";
              } catch (e) {}
              var err = TransportError(code || ("HTTP " + res.status), res.status, "server");
              err.code = code;
              err.serverMessage = srvMsg;
              try {
                var jj = JSON.parse(t) || {};
                err.silent = jj.silent === true;
                err.repeat = jj.repeat === true;
                if (jj.cap != null) err.cap = Number(jj.cap) || 0;
                if (jj.error === "banned") err.payload = jj;
              } catch (e2) {}
              throw err;
            });
          }
          var searchErr = res.headers.get("x-search-error") || "";
          if (searchErr && payload.onSearchError) payload.onSearchError(searchErr);
          var cap = parseInt(res.headers.get("x-chat-cap") || "0", 10);
          var used = parseInt(res.headers.get("x-chat-used") || "0", 10);
          if (session) {
            session.usage = session.usage || {};
            if (cap > 0) session.chat_cap = cap;      /* نفس اسم الحقل اللي في رد الدخول */
            if (isFinite(used) && used >= 0) session.usage.chat = used;
          }
          var ct = res.headers.get("content-type") || "";
          if (ct.indexOf("text/event-stream") >= 0 && res.body) {
            return readSSE(res, payload.onDelta, payload.onSources, payload.onImages);
          }
          return res.json().then(function (j) {
            var t = j.text || j.reply ||
              (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "";
            if (j && j.images && payload.onImages) payload.onImages(j.images);
            if (t && payload.onDelta) payload.onDelta(t, t);
            return t;
          });
        });
      },
      image: function (prompt, opts) {
        var base = Transport.backend();
        if (!base || !session || !session.token) {
          return Promise.reject(TransportError("no-session", 401, "server"));
        }
        var clean = String(prompt || "").slice(0, 400).trim();
        if (!clean) return Promise.reject(TransportError("empty-prompt", 0, "server"));
        return srvFetch(base + "/api/image", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + session.token
          },
          body: JSON.stringify({ prompt: clean }),
          signal: opts && opts.signal
        }).then(function (res) {
          if (!res.ok) {
            return res.text().then(function (t) {
              var code = "";
              try { code = (JSON.parse(t) || {}).error || ""; } catch (e) {}
              var err = TransportError(code || ("image HTTP " + res.status), res.status, "server");
              err.code = code;
              throw err;
            });
          }
          var used = "";
          try { used = decodeURIComponent(res.headers.get("x-image-prompt") || ""); } catch (e) {
            used = res.headers.get("x-image-prompt") || "";
          }
          return res.blob().then(function (b) {
            return { blob: b, prompt: used };
          });
        });
      },
      transcribe: function (blob, opts) {
        var base = Transport.backend();
        if (!base || !session || !session.token) {
          return Promise.reject(TransportError("no-session", 401, "server"));
        }
        var fd = new FormData();
        var btype = (blob.type || "").toLowerCase();
        var ext = btype.indexOf("mp4") >= 0 ? "m4a"
          : btype.indexOf("wav") >= 0 ? "wav"
          : btype.indexOf("ogg") >= 0 ? "ogg"
          : btype.indexOf("mpeg") >= 0 ? "mp3"
          : "webm";
        fd.append("audio", blob, "voice-note." + ext);

        var info = { url: base + "/api/voice", field: "audio", type: blob.type || "", size: blob.size };
        window.__lastVoice = info;

        return srvFetch(base + "/api/voice", {
          method: "POST",
          headers: { Authorization: "Bearer " + session.token },
          body: fd,
          signal: opts && opts.signal
        }).then(function (res) {
          info.status = res.status;
          return res.text().then(function (body) {
            info.body = String(body || "").slice(0, 300);
            var j = {};
            try { j = JSON.parse(body) || {}; } catch (e) {}
            if (!res.ok) {
              var e2 = TransportError(j.error || ("voice HTTP " + res.status), res.status, "server");
              e2.code = j.error || "";
              throw e2;
            }
            return { text: String(j.text || "").trim(), empty: !!j.empty || !String(j.text || "").trim() };
          });
        });
      },
      speak: function (text, opts) {
        var base = Transport.backend();
        if (!base || !session || !session.token) return deviceSpeak(text, opts);
        var clean = String(text || "").slice(0, 900).trim();
        if (!clean) return Promise.resolve(false);
        return srvFetch(base + "/api/tts", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + session.token
          },
          body: JSON.stringify({
            text: clean,
            voice: (opts && opts.gender) === "f" ? "woman" : "man",
            /* ١٨٢: الجنس زي ما المستخدم مختار في التطبيق، والافتراضي أنثى */
            voiceGender: (opts && opts.gender) === "m" ? "male" : "female",
            /* اللهجة: السيرفر بيتجاهلها دلوقتي، ولو دعمها هتشتغل من غير أي تعديل هنا */
            dialect: (opts && opts.dialect) || "eg"
          }),
          signal: opts && opts.signal
        }).then(function (res) {
          var ct = String(res.headers.get("content-type") || "").toLowerCase();
          if (!res.ok) {
            var e1 = TransportError("tts HTTP " + res.status, res.status, "server");
            e1.code = "tts-status";
            throw e1;
          }
          /* مهم: لو السيرفر رجّع JSON (خطأ أو حد يومي) مش صوت، مش بنشغّله */
          if (ct.indexOf("audio/") !== 0) {
            var e2 = TransportError("tts-not-audio:" + ct, 502, "server");
            e2.code = "tts-not-audio";
            throw e2;
          }
          return res.blob().then(function (b) {
            if (!b || !b.size) {
              var e3 = TransportError("tts-empty", 502, "server");
              e3.code = "tts-empty";
              throw e3;
            }
            lastTTS = "server";
            return playBlob(b).then(function (ok) {
              if (!ok) {
                var e4 = TransportError("tts-playback", 502, "server");
                e4.code = "tts-playback";
                throw e4;
              }
              return true;
            });
          });
        }).catch(function (err) {
          if (err && err.name === "AbortError") return false;
          lastTTS = "none";
          /* مش بنبدّل صوته في السر: بنقول له، وهو اللي يختار */
          if (opts && opts.onFallback) {
            try { opts.onFallback(err); } catch (e) {}
          }
          return false;
        });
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
        return Promise.resolve({ text: "", empty: true });
      },
      image: function () {
        return Promise.reject(TransportError("no-image", 0, "device"));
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

  var DIALECT_LANGS = {
    eg: ["ar-EG", "ar"],
    gulf: ["ar-SA", "ar-AE", "ar-KW", "ar-QA", "ar-BH", "ar-OM", "ar"],
    lev: ["ar-SY", "ar-LB", "ar-JO", "ar-PS", "ar"],
    magh: ["ar-MA", "ar-DZ", "ar-TN", "ar"]
  };

  function pickVoiceForDialect(dialect, preferred) {
    if (!("speechSynthesis" in window)) return null;
    if (!voices.length) loadVoices();
    var d = String(dialect || "eg").toLowerCase();
    if (d === "eg" && preferred) {
      for (var i = 0; i < voices.length; i++) if (voices[i].voiceURI === preferred) return voices[i];
    }
    var langs = DIALECT_LANGS[d] || DIALECT_LANGS.eg;
    for (var k = 0; k < langs.length - 1; k++) {
      for (var j = 0; j < voices.length; j++) {
        if (String(voices[j].lang || "").toLowerCase() === langs[k].toLowerCase()) return voices[j];
      }
    }
    if (d === "eg") return pickVoice(preferred);
    return null;   /* مفيش صوت للهجة دي على الجهاز: بنسيب lang يوجّه */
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
      var dl = String(opts.dialect || "eg").toLowerCase();
      var v = pickVoiceForDialect(dl, opts.voiceURI);
      if (v) u.voice = v;
      u.lang = (v && v.lang) || (DIALECT_LANGS[dl] || DIALECT_LANGS.eg)[0];
      u.rate = opts.rate || 0.95;
      u.pitch = 1;
      u.onend = function () { resolve(true); };
      u.onerror = function () { resolve(false); };
      window.speechSynthesis.speak(u);
    });
  }


  /* ---------------- كلام Gemini (نفس صوت الفيديوهات) ---------------- */

  // نفس تعليمات الستايل اللي بتستخدمها في فيديوهات يوتيوب، حرفيًا.
  var TTS_STYLE_M =
    "A confident Egyptian man in his late twenties teaching something practical " +
    "straight to camera: clear, natural Cairo colloquial, warm and energetic but " +
    "never rushed, every word fully pronounced, short beats between sentences. " +
    "Not a narrator, not a commercial announcer.";
  // نفس التعليمات للصوت النسائي، مع كلمة woman بدل man عشان الصوت ميتكسفش.
  var TTS_STYLE_F = TTS_STYLE_M
    .replace("Egyptian man", "Egyptian woman")
    .replace("his late twenties", "her late twenties");

  var TTS_MODELS = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
  var TTS_VOICES = {
    m: ["Orus", "Alnilam", "Iapetus"],
    f: ["Sulafat", "Leda", "Aoede"]
  };

  /* كل لهجة ليها وصف صوت مختلف — الوصف هو اللي بيغيّر النبرة
     والنطق في Gemini TTS، مش مجرد اسم الصوت */
  var TTS_DIALECT = {
    eg: { adj: "Egyptian", accent: "natural Cairo colloquial", extra: "" },
    gulf: { adj: "Gulf Arab", accent: "natural Khaleeji Arabic as spoken in Riyadh and Kuwait",
      extra: " Pronounce ق as a voiced Gulf g and ك in the Gulf way, keep the Gulf rhythm and vocabulary." },
    lev: { adj: "Levantine", accent: "natural Shami Arabic as spoken in Beirut and Damascus",
      extra: " Use the Levantine rhythm and vocabulary, soften the qaf the Shami way." },
    magh: { adj: "Moroccan", accent: "natural Moroccan Darija",
      extra: " Use the Maghrebi rhythm and vocabulary as heard in Casablanca." }
  };

  function ttsStyleFor(gender, dialect) {
    var g = gender === "f" ? "woman" : "man";
    var d = TTS_DIALECT[String(dialect || "eg").toLowerCase()] || TTS_DIALECT.eg;
    if (d === TTS_DIALECT.eg) return gender === "f" ? TTS_STYLE_F : TTS_STYLE_M;
    return "A confident " + d.adj + " " + g + " in his late twenties talking warmly and directly to one person: " +
      "clear, " + d.accent + ", calm and warm but never rushed, every word fully pronounced, " +
      "short beats between sentences." + d.extra +
      " Not a narrator, not a commercial announcer.";
  }

  var currentAudio = null;
  var lastTTS = "";

  function geminiTTSBase() {
    var p = provider("gemini");
    var base = ((p && p.base) || "https://generativelanguage.googleapis.com/v1beta/openai")
      .replace(/\/+$/, "");
    return base.replace(/\/openai$/, "");
  }

  function b64ToBytes(b64) {
    var bin = window.atob(b64 || "");
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function pcmToWav(bytes, rate) {
    var header = new ArrayBuffer(44);
    var v = new DataView(header);
    function str(off, s) { for (var i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); }
    var len = bytes.length;
    str(0, "RIFF"); v.setUint32(4, 36 + len, true); str(8, "WAVE");
    str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, 1, true); v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, "data"); v.setUint32(40, len, true);
    return new Blob([header, bytes], { type: "audio/wav" });
  }

  /* عنصر صوت واحد بنعيد استخدامه لكل حاجة. إنشاء عنصر جديد كل مرة
     هو اللي كان بيعمل تكسير على الموبايل (كل عنصر بيفتح جلسة صوت جديدة). */
  var audioEl = null;
  var currentAudio = null;
  var audioUrl = null;
  var playSeq = 0;

  function getAudioEl() {
    if (audioEl) return audioEl;
    audioEl = document.createElement("audio");
    audioEl.setAttribute("playsinline", "");
    audioEl.preload = "auto";
    audioEl.style.display = "none";
    document.body.appendChild(audioEl);
    return audioEl;
  }

  function releaseAudio() {
    if (!audioEl) return;
    try { audioEl.pause(); } catch (e) {}
    try { audioEl.removeAttribute("src"); audioEl.load(); } catch (e) {}
    if (audioUrl) {
      try { URL.revokeObjectURL(audioUrl); } catch (e) {}
      audioUrl = null;
    }
  }

  function playBlob(blob) {
    var mySeq = ++playSeq;
    return new Promise(function (resolve) {
      var el;
      try {
        releaseAudio();
        el = getAudioEl();
        audioUrl = URL.createObjectURL(blob);
        currentAudio = el;

        var settled = false;
        var timer = null;
        function done(ok) {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          el.onended = el.onerror = el.oncanplaythrough = null;
          if (playSeq === mySeq) {
            currentAudio = null;
            if (audioUrl) {
              try { URL.revokeObjectURL(audioUrl); } catch (e) {}
              audioUrl = null;
            }
          }
          resolve(ok);
        }

        el.onended = function () { done(true); };
        el.onerror = function () { done(false); };
        el.oncanplaythrough = function () {
          if (settled) return;
          window.__playStart = Date.now();
          var p = el.play();
          if (p && p.catch) p.catch(function () { done(false); });
        };

        el.src = audioUrl;
        el.load();

        /* لو المتصفح مابلغش إنه جاهز، بنشغّل على أي حال */
        timer = setTimeout(function () {
          if (settled) return;
          if (el.readyState >= 2) return;
          var p = el.play();
          if (p && p.catch) p.catch(function () { done(false); });
        }, 1200);

        if (el.readyState >= 3) {
          var p2 = el.play();
          if (p2 && p2.catch) p2.catch(function () { done(false); });
        }
      } catch (e) {
        resolve(false);
      }
    });
  }

  function stopAudio() {
    playSeq++;
    currentAudio = null;
    releaseAudio();
  }

  function geminiSpeakOnce(model, voice, text, style, signal) {
    var body = {
      contents: [{
        role: "user",
        parts: [{ text: text, speechMetadata: { style: style } }]
      }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } }
        }
      }
    };
    return fetch(geminiTTSBase() + "/models/" + model + ":generateContent", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": keysFor("gemini")
      },
      body: JSON.stringify(body),
      signal: signal
    }).then(function (res) {
      if (!res.ok) throw TransportError("tts HTTP " + res.status, res.status, "gemini");
      return res.json();
    }).then(function (j) {
      var cand = j.candidates && j.candidates[0];
      var part = cand && cand.content && cand.content.parts && cand.content.parts[0];
      var inline = part && (part.inlineData || part.inline_data);
      var data = inline && inline.data;
      if (!data) throw TransportError("tts no audio", 0, "gemini");
      var bytes = b64ToBytes(data);
      var isWav = bytes.length > 4 && bytes[0] === 0x52 && bytes[1] === 0x49 &&
        bytes[2] === 0x46 && bytes[3] === 0x46;
      return playBlob(isWav ? new Blob([bytes], { type: "audio/wav" }) : pcmToWav(bytes, 24000));
    });
  }

  function geminiSpeak(text, opts) {
    opts = opts || {};
    if (!keysFor("gemini")) {
      return Promise.reject(TransportError("no-gemini-key", 0, "gemini"));
    }
    var clean = String(text || "").slice(0, 600).trim();
    if (!clean) return Promise.resolve(false);
    var gender = opts.gender === "f" ? "f" : "m";
    var style = ttsStyleFor(gender, opts.dialect);
    var voices = TTS_VOICES[gender].slice();
    if (opts.voiceName) voices.unshift(opts.voiceName);

    var mi = 0, vi = 0;
    function tryNext() {
      if (mi >= TTS_MODELS.length) {
        return Promise.reject(TransportError("tts all failed", 0, "gemini"));
      }
      var model = TTS_MODELS[mi];
      var voice = voices[vi];
      return geminiSpeakOnce(model, voice, clean, style, opts.signal).then(function (ok) {
        if (!ok) throw TransportError("tts playback failed", 0, "gemini");
        return true;
      }).catch(function (err) {
        if (err && err.name === "AbortError") throw err;
        // لو المشكلة نت أو صلاحية، مش هتتحل بصوت تاني: نرجع لصوت الجهاز على طول
        var st = err && err.status;
        if (!st || st === 401 || st === 403 || st >= 500) throw err;
        vi++;
        if (vi >= voices.length) { vi = 0; mi++; }
        return tryNext();
      });
    }
    return tryNext();
  }

  // الكلام: Gemini لو فيه مفتاح، وإلا صوت الجهاز.
  function speakAny(text, opts) {
    opts = opts || {};
    if (!keysFor("gemini")) {
      lastTTS = "device";
      return deviceSpeak(text, opts);
    }
    return geminiSpeak(text, opts).then(function (ok) {
      lastTTS = "gemini";
      return ok;
    }).catch(function (err) {
      if (err && err.name === "AbortError") return false;
      lastTTS = "device";
      return deviceSpeak(text, opts);
    });
  }

  /* ---------------- ردود وضع التجربة ---------------- */
  function mockReply(text, mode) {
    var t = (text || "").trim();
    var low = t.toLowerCase();
    if (!t) return "قولي إيه اللي في نفسك، وأنا هنا 🤍";
    var NAME = (window.__waneesName && window.__waneesName()) || "Wanees";
    if (/مين عملك|مين صممك|who made/.test(low)) {
      return "اسمي " + NAME + "، والمهندس صدام عوني هو اللي عمله 🤍";
    }
    if (/انت مين|اسمك ايه|اسمك إيه/.test(t)) {
      return "أنا " + NAME + ". ناديني زي ما تحب، مفيش مشكلة 🤍";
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

  /* ---------------- تسجيل الدخول ---------------- */

  function authCall(path, email, password) {
    var base = Transport.backend();
    if (!base) return Promise.reject(TransportError("no-backend", 0, "server"));
    return fetch(base + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password })
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) {
        if (!res.ok) {
          throw TransportError(j.error || ("HTTP " + res.status), res.status, "server");
        }
        session = j;
        return j;
      });
    });
  }

  /* ---------------- الواجهة الوحيدة ---------------- */
  var mode = "device";

  var Transport = {
    providers: PROVIDERS,
    order: ORDER,
    setConfig: setConfig,
    get keys() { return config.keys; },
    backend: function () {
      var b = buildConfig().backend;
      return (typeof b === "string" && b.trim()) ? b.trim().replace(/\/+$/, "") : "";
    },
    hasBackend: function () { return !!Transport.backend(); },
    setSession: function (sess) { session = sess || null; },
    onAuthLost: function (fn) { authLostCb = fn; },
    getSession: function () { return session; },
    auth: {
      /* جوجل بس: بنبعت الـid_token للسيرفر وهو اللي بيتأكد منه */
      google: function (idToken, deviceId, inviteCode) {
        var base = Transport.backend();
        if (!base) return Promise.reject(TransportError("no-backend", 0, "server"));
        if (!idToken) return Promise.reject(TransportError("missing_token", 400, "server"));
        var body = { id_token: idToken };
        /* device_id بيساعد السيرفر يدمج محادثات الضيف على الحساب الجديد */
        if (deviceId) body.device_id = deviceId;
        /* كود الدعوة اختياري: لو مكتوب بيتبعت مع نفس نداء الدخول */
        var code = String(inviteCode || "").trim().toUpperCase();
        if (code) body.invite_code = code.slice(0, 12);
        /* جلسة موجودة (داخل أصلاً كضيف أو برقم)؟ بنبعت توكنها مع نداء جوجل
           عشان السيرفر يربط جوجل بالحساب الحالي، بدل ما يعمل حساب منفصل
           ويحوّل المستخدم عليه. من غير الجلسة: دخول عادي زي الأول. */
        var current = (session && session.token) ? String(session.token) : "";
        var headers = { "Content-Type": "application/json" };
        if (current) headers.Authorization = "Bearer " + current;
        return fetch(base + "/api/auth/google", {
          method: "POST",
          headers: headers,
          body: JSON.stringify(body)
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (j) {
            if (!res.ok) {
              var e = TransportError(j.error || ("HTTP " + res.status), res.status, "server");
              e.payload = j;
              throw e;
            }
            /* رد الربط ممكن ييجي من غير توكن جديد (الحساب هو هو).
               ساعتها بنكمّل بالجلسة الحالية بدل ما نمسحها ونطلّع المستخدم. */
            if (!j || !j.token) {
              if (current && session) return session;
              throw TransportError("no_token", 500, "server");
            }
            session = j;
            return j;
          });
        });
      },

      /* ضيف: من غير حساب، ونفس الحساب لو بعتنا نفس device_id */
      guest: function (deviceId) {
        var base = Transport.backend();
        if (!base) return Promise.reject(TransportError("no-backend", 0, "server"));
        return fetch(base + "/api/auth/guest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(deviceId ? { device_id: deviceId } : {})
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (j) {
            if (!res.ok) {
              var e = TransportError(j.error || ("HTTP " + res.status), res.status, "server");
              e.payload = j;
              throw e;
            }
            session = j;
            return j;
          });
        });
      }
    },

    /* الرسائل من الإدارة */
    messages: {
      list: function () {
        var base = Transport.backend();
        if (!base || !session || !session.token) return Promise.reject(TransportError("no-session", 401, "server"));
        return srvFetch(base + "/api/messages?limit=100", { headers: { Authorization: "Bearer " + session.token } })
          .then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (j) {
              if (!res.ok) {
                var e = TransportError(j.error || ("HTTP " + res.status), res.status, "server");
                e.payload = j;
                throw e;
              }
              return j;
            });
          });
      },
      read: function (id) {
        var base = Transport.backend();
        if (!base || !session || !session.token) return Promise.reject(TransportError("no-session", 401, "server"));
        return srvFetch(base + "/api/messages/" + encodeURIComponent(String(id || "")) + "/read", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.token },
          body: "{}"
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (j) {
            if (!res.ok) throw TransportError(j.error || ("HTTP " + res.status), res.status, "server");
            return j;
          });
        });
      },
      readAll: function () {
        var base = Transport.backend();
        if (!base || !session || !session.token) return Promise.reject(TransportError("no-session", 401, "server"));
        return srvFetch(base + "/api/messages/read-all", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.token },
          body: "{}"
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (j) {
            if (!res.ok) throw TransportError(j.error || ("HTTP " + res.status), res.status, "server");
            return j;
          });
        });
      }
    },

    /* طعن على الحظر */
    appeal: {
      send: function (message) {
        var base = Transport.backend();
        if (!base) return Promise.reject(TransportError("no-backend", 0, "server"));
        var body = { message: String(message || "").trim().slice(0, 1000) };
        if (!body.message) return Promise.reject(TransportError("empty", 400, "server"));
        var headers = { "Content-Type": "application/json" };
        if (session && session.token) headers.Authorization = "Bearer " + session.token;
        return fetch(base + "/api/appeal", { method: "POST", headers: headers, body: JSON.stringify(body) })
          .then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (j) {
              if (!res.ok) {
                var e = TransportError(j.error || ("HTTP " + res.status), res.status, "server");
                e.payload = j;
                throw e;
              }
              return j;
            });
          });
      }
    },

    /* رأي المستخدم */
    report: {
      send: function (payload) {
        var base = Transport.backend();
        if (!base || !session || !session.token) return Promise.reject(TransportError("no-session", 401, "server"));
        var body = {
          reported_id: String((payload && payload.reported_id) || "").slice(0, 64),
          reason: String((payload && payload.reason) || "").slice(0, 120)
        };
        var details = String((payload && payload.details) || "").trim().slice(0, 600);
        if (details) body.details = details;
        var shared = (payload && payload.shared_messages) || null;
        if (shared && shared.length) {
          body.shared_messages = shared.slice(-20).map(function (m) {
            return { from: m.from === "me" ? "me" : "them", text: String(m.text || "").slice(0, 500) };
          });
        }
        return srvFetch(base + "/api/report", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + session.token
          },
          body: JSON.stringify(body)
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (j) {
            if (!res.ok) {
              var err = TransportError(j.error || ("HTTP " + res.status), res.status, "server");
              err.code = j.error || "";
              throw err;
            }
            return j;
          });
        });
      }
    },
    feedback: {
      send: function (text, version, rating) {
        var base = Transport.backend();
        if (!base || !session || !session.token) return Promise.reject(TransportError("no-session", 401, "server"));
        return srvFetch(base + "/api/feedback", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + session.token
          },
          body: JSON.stringify({
            text: String(text || "").slice(0, 1000),
            version: version || "",
            rating: rating || 0
          })
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (j) {
            if (!res.ok) throw TransportError(j.error || ("HTTP " + res.status), res.status, "server");
            return j;
          });
        });
      },
      list: function (full) {
        var base = Transport.backend();
        if (!base || !session || !session.token) return Promise.reject(TransportError("no-session", 401, "server"));
        return srvFetch(base + "/api/feedback" + (full ? "?full=1" : ""), {
          headers: { Authorization: "Bearer " + session.token }
        }).then(function (res) {
          if (!res.ok) throw TransportError("HTTP " + res.status, res.status, "server");
          return res.json();
        });
      }
    },
    /* /api/me خام: منه بنعرف VIP والكوتة من غير ما نعمل خروج ودخول */
    me: function () {
      var base = Transport.backend();
      if (!base || !session || !session.token) return Promise.resolve(null);
      return srvFetch(base + "/api/me", { headers: { Authorization: "Bearer " + session.token } })
        .then(function (res) { return res.ok ? res.json() : null; })
        .catch(function () { return null; });
    },
    profile: {
      /* بيرجّع {app_name, voice, name, age, gender} — اللي مش موجود بيرجع فاضي */
      get: function () {
        var base = Transport.backend();
        if (!base || !session || !session.token) return Promise.resolve({ app_name: "", voice: "", name: "", age: 0, gender: "" });
        return srvFetch(base + "/api/me", { headers: { Authorization: "Bearer " + session.token } })
          .then(function (res) { return res.ok ? res.json() : null; })
          .then(function (j) {
            var u = (j && j.user) || {};
            return {
              app_name: u.app_name || "",
              voice: u.voice === "woman" ? "woman" : (u.voice === "man" ? "man" : ""),
              name: u.name || "",
              age: parseInt(u.age, 10) || 0,
              gender: (u.gender === "male" || u.gender === "female") ? u.gender : "",
              country: /^[A-Za-z]{2}$/.test(String(u.country || "")) ? String(u.country).toUpperCase() : "",
              /* الكوتة: السيرفر هو المرجع، ومش بناخدها من التخزين المحلي */
              chat_cap: (j && j.chat_cap != null) ? Number(j.chat_cap) : null,
              chat_day: (j && j.chat_day) ? String(j.chat_day) : "",
              chat_used: (j && j.chat_used != null) ? Number(j.chat_used) : null,
              vip: !!(j && j.vip === true),
              vip_until: (j && j.vip_until) || null,
              vip_tier: (j && (j.vip_tier === "m" || j.vip_tier === "q" || j.vip_tier === "y")) ? j.vip_tier : null,
              appeal_notice: (j && j.appeal_notice && typeof j.appeal_notice === "object") ? j.appeal_notice : null,
              unread_messages: (j && j.unread_messages != null) ? Number(j.unread_messages) : null,
              /* كود الدعوة بتاع المستخدم نفسه + عدد اللي دخلوا بيه */
              invite_code: (j && (j.invite_code || (u && u.invite_code))) ? String(j.invite_code || u.invite_code).toUpperCase() : "",
              invite_count: (j && j.invite_count != null) ? Number(j.invite_count) : ((j && j.invites != null) ? Number(j.invites) : null),
              /* حالة الحظر من السيرفر — المرجع */
              banned: (j && j.banned === true) ? true : ((j && j.banned === false) ? false : null),
              banned_until: (j && (j.banned_until || (u && u.banned_until))) || null
            };
          })
          .catch(function () { return { app_name: "", voice: "", name: "", age: 0, gender: "" }; });
      },
      /* بيانات أول مرة: الاسم والسن والنوع */
      saveProfile: function (p) {
        var base = Transport.backend();
        if (!base || !session || !session.token) return Promise.reject(TransportError("no-session", 401, "server"));
        var body = {};
        if (p && p.name) body.name = String(p.name).slice(0, 30);
        if (p && p.age) body.age = parseInt(p.age, 10) || 0;
        if (p && (p.gender === "male" || p.gender === "female")) body.gender = p.gender;
        if (p && p.country && /^[A-Za-z]{2}$/.test(p.country)) body.country = p.country.toUpperCase();
        return srvFetch(base + "/api/me", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + session.token
          },
          body: JSON.stringify(body)
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (j) {
            if (!res.ok) throw TransportError(j.error || ("HTTP " + res.status), res.status, "server");
            return j;
          });
        });
      },
      saveVoice: function (voice) {
        var base = Transport.backend();
        if (!base || !session || !session.token) return Promise.reject(TransportError("no-session", 401, "server"));
        var v = voice === "woman" ? "woman" : "man";
        return srvFetch(base + "/api/me", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + session.token
          },
          body: JSON.stringify({ voice: v })
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (j) {
            if (!res.ok) throw TransportError(j.error || ("HTTP " + res.status), res.status, "server");
            return j;
          });
        });
      },
      save: function (name) {
        var base = Transport.backend();
        if (!base || !session || !session.token) return Promise.reject(TransportError("no-session", 401, "server"));
        return srvFetch(base + "/api/me", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + session.token
          },
          body: JSON.stringify({ app_name: String(name || "").slice(0, 30) })
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (j) {
            if (!res.ok) throw TransportError(j.error || ("HTTP " + res.status), res.status, "server");
            return j;
          });
        });
      }
    },
    setMode: function (m) {
      mode = (m === "server" || m === "mock") ? m : "device";
    },
    getMode: function () { return mode; },
    hasKey: function () { return availableIds(false).length > 0; },
    hasVision: function () { return availableIds(true).length > 0; },
    hasVoiceKey: function () { return !!keysFor("groq"); },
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
    /* ★ توليد الصور ★ */
    image: function (prompt, opts) {
      return adapters[mode].image(prompt, opts || {});
    },
    /* ★ نقطة الدخول الوحيدة للكلام ★ */
    speak: function (text, opts) {
      return adapters[mode].speak(text, opts || {});
    },
    speakDevice: function (text, opts) {
      return deviceSpeak(text, opts || {});
    },
    stopSpeaking: function () {
      stopAudio();
      try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) {}
    },
    lastTTS: function () { return lastTTS; },
    ttsStyle: function (gender, dialect) {
      return ttsStyleFor(gender, dialect);
    },
    ttsVoiceName: function (gender) {
      return (TTS_VOICES[gender === "f" ? "f" : "m"] || [""])[0];
    }
  };

  window.SadiqTransport = Transport;
})();
