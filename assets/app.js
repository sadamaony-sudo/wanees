/* ============================================================
   Wanees · التطبيق
   ------------------------------------------------------------
   الشات + الذاكرة + الصوت + المكالمة + الإعدادات.
   كل نداء للموديل بيروح لـ SadiqTransport (assets/providers.js).
   كل كلام البرومبت في SadiqPrompt (assets/prompt.js).
   ============================================================ */
(function () {
  "use strict";

  var T = window.SadiqTransport;
  var P = window.SadiqPrompt;

  /* ==========================================================
     التخزين
     ========================================================== */

  var DB_NAME = "wanees";
  var DB_VER = 1;
  var dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains("messages")) {
          var m = db.createObjectStore("messages", { keyPath: "id", autoIncrement: true });
          m.createIndex("ts", "ts");
        }
        if (!db.objectStoreNames.contains("memory")) {
          var mem = db.createObjectStore("memory", { keyPath: "id", autoIncrement: true });
          mem.createIndex("text", "text");
        }
        if (!db.objectStoreNames.contains("reminders")) {
          db.createObjectStore("reminders", { keyPath: "id", autoIncrement: true });
        }
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbPromise;
  }

  function tx(store, mode) {
    return openDB().then(function (db) {
      return db.transaction(store, mode || "readonly").objectStore(store);
    });
  }

  function dbAll(store) {
    return tx(store).then(function (s) {
      return new Promise(function (resolve, reject) {
        var r = s.getAll();
        r.onsuccess = function () { resolve(r.result || []); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function dbAdd(store, value) {
    return tx(store, "readwrite").then(function (s) {
      return new Promise(function (resolve, reject) {
        var r = s.add(value);
        r.onsuccess = function () { resolve(r.result); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function dbDelete(store, id) {
    return tx(store, "readwrite").then(function (s) {
      return new Promise(function (resolve, reject) {
        var r = s.delete(id);
        r.onsuccess = function () { resolve(true); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function dbClear(store) {
    return tx(store, "readwrite").then(function (s) {
      return new Promise(function (resolve, reject) {
        var r = s.clear();
        r.onsuccess = function () { resolve(true); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }

  function kvGet(key) {
    return tx("kv").then(function (s) {
      return new Promise(function (resolve) {
        var r = s.get(key);
        r.onsuccess = function () { resolve(r.result); };
        r.onerror = function () { resolve(undefined); };
      });
    });
  }

  function kvSet(key, value) {
    return tx("kv", "readwrite").then(function (s) {
      return new Promise(function (resolve) {
        var r = s.put(value, key);
        r.onsuccess = function () { resolve(true); };
        r.onerror = function () { resolve(false); };
      });
    });
  }

  /* ==========================================================
     الحالة
     ========================================================== */

  function defaultSettings() {
    return {
      name: "", gender: "", age: "", tz: "Africa/Cairo", city: "الغردقة",
      length: "short",
      keys: { gemini: "", groq: "", openrouter: "" },
      models: { gemini: "", groq: "", openrouter: "" },
      mock: false,
      tts: true,
      voiceURI: "",
      serverUrl: "",
      accountEmail: "",
      serverTts: false,
      onboarded: false
    };
  }

  var state = {
    settings: defaultSettings(),
    messages: [],
    memory: [],
    reminders: [],
    sending: false,
    abort: null,
    streamingEl: null
  };

  var $ = function (id) { return document.getElementById(id); };

  var els = {
    app: $("app"),
    messages: $("messages"),
    chatScroll: $("chatScroll"),
    typing: $("typing"),
    composer: $("composer"),
    input: $("input"),
    sendBtn: $("sendBtn"),
    micBtn: $("micBtn"),
    attachBtn: $("attachBtn"),
    fileInput: $("fileInput"),
    callBtn: $("callBtn"),
    settingsBtn: $("settingsBtn"),
    settingsScreen: $("settingsScreen"),
    settingsClose: $("settingsClose"),
    statusLine: $("statusLine"),
    presence: $("presence"),
    toast: $("toast")
  };

  /* ==========================================================
     أدوات صغيرة
     ========================================================== */

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function mdLite(text) {
    var s = escapeHtml(text);
    s = s.replace(/```([\s\S]*?)```/g, function (m, code) {
      return "<pre><code>" + code.replace(/^\n+|\n+$/g, "") + "</code></pre>";
    });
    s = s.replace(/`([^`\n]+)`/g, "<code>$1</code>");
    s = s.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
    s = s.replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<i>$2</i>");
    s = s.replace(/^\s*[-•]\s+/gm, "• ");
    return s;
  }

  function clockOf(ts) {
    try {
      return new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit", minute: "2-digit", hour12: false
      }).format(new Date(ts));
    } catch (e) {
      return "";
    }
  }

  var toastTimer = null;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove("show"); }, 2600);
  }

  function scrollToEnd(smooth) {
    try {
      els.chatScroll.scrollTo({ top: els.chatScroll.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    } catch (e) {
      els.chatScroll.scrollTop = els.chatScroll.scrollHeight;
    }
  }

  /* ==========================================================
     الإعدادات
     ========================================================== */

  /* رابط السيرفر: اللي في الإعدادات الأول، وبعده اللي في assets/config.js */
  function backendUrl() {
    var fromSettings = (state.settings.serverUrl || "").trim().replace(/\/+$/, "");
    if (fromSettings) return fromSettings;
    var fromConfig = (window.SADIQ_CONFIG && window.SADIQ_CONFIG.backend) || "";
    return String(fromConfig).trim().replace(/\/+$/, "");
  }

  function applyModeVisibility() {
    var server = !!backendUrl();
    Array.prototype.forEach.call(document.querySelectorAll("[data-when]"), function (el) {
      var want = el.getAttribute("data-when");
      var show = (want === "server") === server;
      el.style.display = show ? "" : "none";
    });
  }

  function applyTransportConfig() {
    var srv = backendUrl();
    window.SADIQ_BACKEND = srv;
    T.setConfig({
      keys: state.settings.keys,
      models: state.settings.models,
      serverTts: !!state.settings.serverTts
    });
    if (srv) T.setMode("server");
    else T.setMode(state.settings.mock ? "mock" : "device");
    applyModeVisibility();
    updateStatus();
  }

  function updateStatus() {
    var mock = state.settings.mock;
    var server = T.isServer();
    var hasKey = T.hasKey();
    var el = els.presence;
    el.classList.remove("on", "mock");
    if (server) {
      if (hasKey) {
        el.classList.add("on");
        els.statusLine.textContent = "معاك دلوقتي";
      } else {
        els.statusLine.textContent = "محتاج تسجيل دخول";
      }
    } else if (mock) {
      el.classList.add("mock");
      els.statusLine.textContent = "وضع التجربة · ردود جاهزة";
    } else if (hasKey) {
      el.classList.add("on");
      els.statusLine.textContent = "معاك دلوقتي";
    } else {
      els.statusLine.textContent = "محتاج مفتاح من الإعدادات";
    }
  }

  function saveSettings() {
    applyTransportConfig();
    return kvSet("settings", state.settings);
  }

  /* ==========================================================
     الذاكرة
     ========================================================== */

  function loadMemory() {
    return dbAll("memory").then(function (rows) {
      state.memory = rows.sort(function (a, b) { return a.id - b.id; });
      renderMemory();
      return state.memory;
    });
  }

  function addFact(text) {
    var fact = P.extractFact(text);
    if (!fact) return Promise.resolve(null);
    var norm = P.normalizeAr(fact).toLowerCase();
    var dup = state.memory.some(function (m) {
      return P.normalizeAr(m.text).toLowerCase() === norm;
    });
    if (dup) return Promise.resolve(null);
    var item = { text: fact, ts: Date.now() };
    return dbAdd("memory", item).then(function (id) {
      item.id = id;
      state.memory.push(item);
      renderMemory();
      return item;
    });
  }

  function renderMemory() {
    var box = $("memoryList");
    if (!box) return;
    if (!state.memory.length) {
      box.innerHTML = '<p class="empty-note">لسه مفيش حاجة. كل ما تقول حاجة عن نفسك هتتحفظ هنا.</p>';
      return;
    }
    box.innerHTML = state.memory.map(function (m) {
      return '<div class="memory-item" data-id="' + m.id + '"><span>' + escapeHtml(m.text) +
        '</span><button type="button" aria-label="امسح"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>';
    }).join("");
    Array.prototype.forEach.call(box.querySelectorAll(".memory-item button"), function (btn) {
      btn.addEventListener("click", function () {
        var id = parseInt(btn.parentNode.getAttribute("data-id"), 10);
        dbDelete("memory", id).then(function () {
          state.memory = state.memory.filter(function (m) { return m.id !== id; });
          renderMemory();
          toast("اتشالت من الذاكرة");
        });
      });
    });
  }

  /* ==========================================================
     رسم الرسايل
     ========================================================== */

  function bubbleInner(msg) {
    var html = "";
    if (msg.thumb) {
      html += '<img class="thumb" src="' + msg.thumb + '" alt="">';
    }
    if (msg.kind === "voice") {
      var bars = "";
      for (var i = 0; i < 12; i++) {
        bars += '<i style="height:' + (6 + ((i * 7) % 16)) + 'px"></i>';
      }
      html += '<div class="voice-bubble"><div class="bars">' + bars + '</div>' +
        '<span class="vlen">' + (msg.audioLen || "0:00") + '</span></div>';
      if (msg.text) html += '<div style="margin-top:6px">' + mdLite(msg.text) + "</div>";
    } else if (msg.text) {
      html += mdLite(msg.text);
    }
    if (msg.sticker) {
      html += '<div class="sticker">' + escapeHtml(msg.sticker) + "</div>";
    }
    if (msg.imageUrl) {
      html += '<img class="pic" src="' + msg.imageUrl + '" alt="">';
      if (msg.imageCap) html += '<div class="pic-cap">' + escapeHtml(msg.imageCap) + "</div>";
    }
    if (msg.weather) {
      html += '<div class="weather-card"><div><div class="temp">' + msg.weather.temp + '°</div></div>' +
        '<div><div class="wcity">' + escapeHtml(msg.weather.city) + "</div>" +
        '<div class="wmeta">' + escapeHtml(msg.weather.desc) + " · رطوبة " + msg.weather.humidity + "%</div></div></div>";
    }
    if (msg.chips && msg.chips.length) {
      html += '<div class="chips">' + msg.chips.map(function (c) {
        return '<span class="chip' + (c.muted ? " muted" : "") + '">' + escapeHtml(c.label) + "</span>";
      }).join("") + "</div>";
    }
    return html;
  }

  function renderMessage(msg) {
    var wrap = document.createElement("div");
    wrap.className = "msg " + (msg.role === "user" ? "user" : "bot");
    if (msg.id) wrap.setAttribute("data-id", msg.id);
    var b = document.createElement("div");
    b.className = "bubble";
    b.innerHTML = bubbleInner(msg);
    wrap.appendChild(b);
    var meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = clockOf(msg.ts);
    wrap.appendChild(meta);
    els.messages.appendChild(wrap);
    return wrap;
  }

  function renderAll() {
    els.messages.innerHTML = "";
    if (!state.messages.length) {
      renderGreeting();
      return;
    }
    state.messages.forEach(renderMessage);
    scrollToEnd(false);
  }

  function renderGreeting() {
    var wrap = document.createElement("div");
    wrap.className = "msg bot";
    wrap.innerHTML = '<div class="bubble">أهلاً بيك 🤍 أنا Wanees. ' +
      'قولي إيه اللي في نفسك، وأنا سامعك.</div>';
    els.messages.appendChild(wrap);
  }

  function pushMessage(msg) {
    msg.ts = msg.ts || Date.now();
    state.messages.push(msg);
    var row = { role: msg.role, text: msg.text || "", ts: msg.ts, kind: msg.kind || "text" };
    return dbAdd("messages", row).then(function (id) {
      msg.id = id;
      return msg;
    });
  }

  function showTyping(on) {
    els.typing.classList.toggle("hidden", !on);
    if (on) scrollToEnd(true);
  }

  /* ==========================================================
     إضافات الرد: صورة، طقس، تذكير، ستيكر
     ========================================================== */

  var WEATHER_CODES = {
    0: "صافي", 1: "صافي تقريبًا", 2: "غيوم خفيفة", 3: "غيوم", 45: "شبورة", 48: "شبورة",
    51: "رشّة خفيفة", 53: "رشّة", 55: "رشّة تقيلة", 61: "مطر خفيف", 63: "مطر",
    65: "مطر تقيل", 71: "تلج خفيف", 73: "تلج", 75: "تلج تقيل", 80: "زخات مطر",
    81: "زخات مطر", 82: "زخات تقيلة", 95: "رعد وبرق", 96: "رعد وبرد", 99: "رعد وبرد"
  };

  function fetchWeather(city) {
    var name = (city || "").trim() || state.settings.city || "الغردقة";
    var geo = "https://geocoding-api.open-meteo.com/v1/search?count=1&language=ar&name=" +
      encodeURIComponent(name);
    return fetch(geo).then(function (r) { return r.json(); }).then(function (g) {
      if (!g.results || !g.results.length) throw new Error("city");
      var hit = g.results[0];
      var url = "https://api.open-meteo.com/v1/forecast?latitude=" + hit.latitude +
        "&longitude=" + hit.longitude +
        "&current=temperature_2m,relative_humidity_2m,weather_code&timezone=auto";
      return fetch(url).then(function (r) { return r.json(); }).then(function (f) {
        var c = f.current || {};
        return {
          city: hit.name || name,
          temp: Math.round(c.temperature_2m),
          humidity: Math.round(c.relative_humidity_2m),
          desc: WEATHER_CODES[c.weather_code] || "جو عادي"
        };
      });
    });
  }

  function fetchImage(term) {
    var url = "https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*" +
      "&generator=search&gsrnamespace=6&gsrlimit=4&gsrsearch=" +
      encodeURIComponent("filetype:bitmap " + term) +
      "&prop=imageinfo&iiprop=url&iiurlwidth=800";
    return fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      var pages = j.query && j.query.pages;
      if (!pages) throw new Error("no image");
      var list = Object.keys(pages).map(function (k) { return pages[k]; });
      list.sort(function (a, b) { return (a.index || 99) - (b.index || 99); });
      for (var i = 0; i < list.length; i++) {
        var ii = list[i].imageinfo && list[i].imageinfo[0];
        if (ii && (ii.thumburl || ii.url)) return ii.thumburl || ii.url;
      }
      throw new Error("no image");
    });
  }

  /* في وضع السيرفر بنولّد الصورة، وفي الوضع القديم بنجيبها من ويكيبيديا */
  function renderImageFor(term) {
    if (T.isServer()) {
      return T.image(term).catch(function () { return fetchImage(term); });
    }
    return fetchImage(term);
  }

  function saveReminder(raw) {
    var parts = String(raw || "").split("|");
    var text = (parts[0] || "").trim();
    var at = (parts[1] || "").trim();
    if (!text) return Promise.resolve(null);
    var item = { text: text, at: at, ts: Date.now() };
    state.reminders.push(item);
    return dbAdd("reminders", item).then(function (id) {
      item.id = id;
      scheduleLocalReminder(item);
      return item;
    });
  }

  function scheduleLocalReminder(item) {
    if (!item.at) return;
    var when = new Date(item.at).getTime();
    if (isNaN(when)) return;
    var delay = when - Date.now();
    if (delay <= 0 || delay > 6 * 3600 * 1000) return;
    setTimeout(function () {
      if (window.Notification && Notification.permission === "granted") {
        try { new Notification("Wanees", { body: item.text, icon: "icons/icon-192.png" }); } catch (e) {}
      }
    }, delay);
  }

  function applyExtras(msg, parsed) {
    var jobs = [];
    var m = parsed.markers || {};

    if (msg.sticker) {
      /* الستيكر بقى إيموجي كبير في نفس الفقاعة */
    }

    if (m.IMAGE && m.IMAGE.length) {
      var term = m.IMAGE[0].replace(/^[:：]\s*/, "").trim();
      jobs.push(renderImageFor(term).then(function (url) {
        msg.imageUrl = url;
        msg.imageCap = term;
      }).catch(function () {
        msg.chips.push({ label: "مش قادر أعمل صورة لـ " + term, muted: true });
      }));
    }

    if (m.WEATHER && m.WEATHER.length) {
      var city = m.WEATHER[0].replace(/^[:：]\s*/, "").trim();
      jobs.push(fetchWeather(city).then(function (w) { msg.weather = w; })
        .catch(function () {}));
    }

    if (m.REMIND && m.REMIND.length) {
      m.REMIND.forEach(function (r) {
        jobs.push(saveReminder(r).then(function (item) {
          if (item) msg.chips.push({ label: "⏰ هفكّرك: " + item.text });
        }));
      });
    }

    var skip = { SONG: "الأغاني", VIDEO: "الفيديو", PLACES: "الأماكن", LOC: "اللوكيشن" };
    Object.keys(skip).forEach(function (k) {
      if (m[k] && m[k].length) {
        msg.chips.push({ label: skip[k] + " مش شغالة في نسخة التطبيق لسه", muted: true });
      }
    });

    return Promise.all(jobs);
  }

  /* ==========================================================
     إرسال رسالة
     ========================================================== */

  function historyForModel(limit) {
    var rows = state.messages.slice(-limit);
    return rows.filter(function (m) { return m.role && (m.text || "").length; });
  }

  function maxTokensFor() {
    var t = (window.SADIQ_DATA.maxTokens || {})[state.settings.length];
    return t || 320;
  }

  function send(text, opts) {
    opts = opts || {};
    var clean = (text || "").trim();
    if (!clean && !opts.imageDataUrl) return Promise.resolve();
    if (state.sending) return Promise.resolve();

    state.sending = true;
    els.sendBtn.disabled = true;

    var userMsg = {
      role: "user",
      text: clean,
      kind: opts.kind || "text",
      ts: Date.now(),
      thumb: opts.thumb || "",
      audioLen: opts.audioLen || ""
    };
    pushMessage(userMsg);
    renderAll();
    els.input.value = "";
    autoGrow();

    addFact(clean);
    maybeLearnName(clean);

    showTyping(true);

    var history = historyForModel(40);
    var messages = P.buildMessages({
      text: clean,
      settings: state.settings,
      facts: state.memory.map(function (m) { return m.text; }),
      reminders: state.reminders.slice(-8),
      history: history.slice(0, -1),
      imageDataUrl: opts.imageDataUrl || ""
    });

    var ctrl = new AbortController();
    state.abort = ctrl;

    var streamMsg = { role: "bot", text: "", ts: Date.now() };
    var streamNode = null;
    var streamBubble = null;
    var started = false;

    function onDelta(delta, full) {
      if (!started) {
        started = true;
        showTyping(false);
        streamNode = document.createElement("div");
        streamNode.className = "msg bot";
        streamNode.innerHTML = '<div class="bubble"></div>';
        els.messages.appendChild(streamNode);
        streamBubble = streamNode.querySelector(".bubble");
      }
      var visible = full
        .replace(/\[\[[^\]]*\]?\]?/g, "")
        .replace(/\[\s*ستيكر[^\]\n]*\]?/g, "");
      var cut = visible.lastIndexOf("[[");
      if (cut >= 0) visible = visible.slice(0, cut);
      streamBubble.innerHTML = mdLite(visible) || "…";
      scrollToEnd(true);
    }

    return T.chat({
      messages: messages,
      maxTokens: maxTokensFor(),
      vision: !!opts.imageDataUrl,
      signal: ctrl.signal,
      onDelta: onDelta
    }).then(function (raw) {
      showTyping(false);
      if (streamNode) streamNode.remove();
      finalizeBotMessage(raw || "", { source: clean });
    }).catch(function (err) {
      showTyping(false);
      if (streamNode) streamNode.remove();
      if (err && err.name === "AbortError") return;
      handleSendError(err, clean);
    }).then(function () {
      state.sending = false;
      state.abort = null;
      els.sendBtn.disabled = false;
    });
  }

  function finalizeBotMessage(raw, ctx) {
    var parsed = P.parseReply(raw);
    var text = parsed.text;

    if (!text && !parsed.sticker) {
      text = "معلش، الرد اتقطع. جرّب تبعتها تاني 🙏";
    }

    // حماية البوت: مفيش شتيمة في "قول ورايا"
    if (ctx && P.isRepeatRequest(ctx.source) && P.hasProfanity(text)) {
      text = P.refuseRepeat;
    }

    var msg = {
      role: "bot",
      text: text,
      ts: Date.now(),
      sticker: parsed.sticker || "",
      chips: []
    };
    pushMessage(msg);
    renderAll();

    var node = els.messages.lastElementChild;
    return applyExtras(msg, parsed).then(function () {
      if (node) {
        node.querySelector(".bubble").innerHTML = bubbleInner(msg);
      }
      scrollToEnd(true);
      if (state.settings.tts && text) speak(text);
      return msg;
    });
  }

  function handleSendError(err, originalText) {
    var msg;
    var status = err && err.status;
    var code = (err && (err.code || err.message)) || "";
    if (status === 401 && T.isServer()) {
      if (window.SadiqServer) window.SadiqServer.clearSession();
      updateStatus();
      showAuth();
      msg = "الجلسة خلصت. ادخل تاني وأنا معاك 🤍";
    } else if (code === "daily_cap") {
      msg = "خلص حدّك النهارده 🙏 استنى لبكرة وأنا مستنيك.";
    } else if (code === "global_cap") {
      msg = "الحد العام لليوم خلص. جرّب تاني بعد شوية.";
    } else if (T.isServer()) {
      msg = status === 429
        ? "السيرفر مزحوم دلوقتي. استنى شوية وجرّب تاني."
        : "مش قادر أوصل للسيرفر. اتأكد من النت وجرّب تاني 🙏";
    } else if (!T.hasKey() && !state.settings.mock) {
      msg = "محتاج مفتاح الأول 🔑 افتح الإعدادات وحط مفتاح Gemini، أو شغّل وضع التجربة.";
    } else if (status === 429) {
      msg = "المزود مزحوم دلوقتي (حد الاستخدام). استنى شوية وجرّب تاني.";
    } else if (status === 401 || status === 403) {
      msg = "المفتاح مرفوض. راجع المفتاح في الإعدادات.";
    } else if (status === 0 && err && /no-key/.test(err.message || "")) {
      msg = "الصور محتاجة مفتاح Gemini تحديدًا، وهو مش موجود.";
    } else {
      msg = "النت قطع أو المزود مش راضي يرد. جرّب تاني 🙏";
    }
    var botMsg = { role: "bot", text: msg, ts: Date.now(), chips: [] };
    pushMessage(botMsg);
    renderAll();
    scrollToEnd(true);
  }

  function maybeLearnName(text) {
    var m = /نادي(?:ني|نى|نيلى)\s+(?:يا\s+)?([^\n،.!؟]{2,20})/.exec(text || "");
    if (m) {
      var name = m[1].trim();
      if (name && name !== state.settings.name) {
        state.settings.name = name;
        saveSettings();
        toast("تمام، هسألك " + name);
      }
    }
  }

  /* ==========================================================
     الكلام بصوت
     ========================================================== */

  function speak(text) {
    var clean = P.cleanForSpeech(text);
    if (!clean) return Promise.resolve(false);
    return T.speak(clean, { voiceURI: state.settings.voiceURI, rate: 0.95 });
  }

  /* ==========================================================
     الرسالة الصوتية
     ========================================================== */

  var rec = {
    active: false,
    stream: null,
    recorder: null,
    chunks: [],
    startedAt: 0,
    timerId: null,
    rafId: null,
    audioCtx: null,
    analyser: null,
    recognition: null,
    transcript: "",
    bars: []
  };

  function buildWave() {
    var box = $("wave");
    box.innerHTML = "";
    rec.bars = [];
    for (var i = 0; i < 30; i++) {
      var b = document.createElement("i");
      box.appendChild(b);
      rec.bars.push(b);
    }
  }

  function tickWave() {
    if (!rec.analyser) return;
    var data = new Uint8Array(rec.analyser.frequencyBinCount);
    rec.analyser.getByteFrequencyData(data);
    var step = Math.floor(data.length / rec.bars.length) || 1;
    for (var i = 0; i < rec.bars.length; i++) {
      var v = data[i * step] / 255;
      var h = 6 + Math.round(v * 44);
      rec.bars[i].style.height = h + "px";
      rec.bars[i].style.opacity = 0.45 + v * 0.55;
    }
    rec.rafId = requestAnimationFrame(tickWave);
  }

  function fmtLen(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    return Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60);
  }

  function startRecording() {
    if (rec.active) return;
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      toast("المتصفح ده مش بيدعم التسجيل");
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      rec.active = true;
      rec.stream = stream;
      rec.chunks = [];
      rec.transcript = "";
      rec.startedAt = Date.now();

      var mime = "";
      ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].forEach(function (m) {
        if (!mime && window.MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) mime = m;
      });
      try {
        rec.recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      } catch (e) {
        rec.recorder = new MediaRecorder(stream);
      }
      rec.recorder.ondataavailable = function (e) {
        if (e.data && e.data.size) rec.chunks.push(e.data);
      };
      rec.recorder.start();

      try {
        rec.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        var src = rec.audioCtx.createMediaStreamSource(stream);
        rec.analyser = rec.audioCtx.createAnalyser();
        rec.analyser.fftSize = 128;
        src.connect(rec.analyser);
        tickWave();
      } catch (e) {}

      // لو المتصفح بيعرف يسمع، بنمسك النص كخطة بديلة لو مفيش مفتاح تحويل
      var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SR) {
        try {
          rec.recognition = new SR();
          rec.recognition.lang = "ar-EG";
          rec.recognition.continuous = true;
          rec.recognition.interimResults = true;
          rec.recognition.onresult = function (ev) {
            var txt = "";
            for (var i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript + " ";
            rec.transcript = txt.trim();
          };
          rec.recognition.start();
        } catch (e) { rec.recognition = null; }
      }

      $("voiceSheet").classList.remove("hidden");
      $("voiceSheet").setAttribute("aria-hidden", "false");
      buildWave();
      $("recHint").textContent = T.hasVoiceKey()
        ? "بتسجل... هحوّلها لكلام أول ما تخلص"
        : "بتسجل... (من غير مفتاح Groq التحويل بيعتمد على سماع المتصفح)";
      rec.timerId = setInterval(function () {
        $("recTimer").textContent = fmtLen(Date.now() - rec.startedAt);
      }, 200);
    }).catch(function () {
      toast("محتاج إذن المايك من المتصفح");
    });
  }

  function stopRecording(sendIt) {
    if (!rec.active) return;
    rec.active = false;
    clearInterval(rec.timerId);
    cancelAnimationFrame(rec.rafId);
    rec.rafId = null;
    var len = Date.now() - rec.startedAt;

    if (rec.recognition) {
      try { rec.recognition.stop(); } catch (e) {}
    }
    var finish = function () {
      if (rec.stream) rec.stream.getTracks().forEach(function (t) { t.stop(); });
      if (rec.audioCtx) { try { rec.audioCtx.close(); } catch (e) {} }
      rec.audioCtx = null;
      rec.analyser = null;
      $("voiceSheet").classList.add("hidden");
      $("voiceSheet").setAttribute("aria-hidden", "true");
    };

    var blob = null;
    if (sendIt && rec.recorder && rec.recorder.state !== "inactive") {
      var done = new Promise(function (resolve) {
        rec.recorder.onstop = function () {
          resolve(rec.chunks.length ? new Blob(rec.chunks, { type: rec.chunks[0].type }) : null);
        };
      });
      rec.recorder.stop();
      return done.then(function (b) {
        blob = b;
        finish();
        return handleVoiceBlob(blob, len);
      });
    }
    if (rec.recorder && rec.recorder.state !== "inactive") rec.recorder.stop();
    finish();
    return Promise.resolve();
  }

  function handleVoiceBlob(blob, len) {
    var fallback = (rec.transcript || "").trim();
    if (!blob) {
      if (fallback) return send(fallback, { kind: "voice", audioLen: fmtLen(len) });
      toast("مفيش تسجيل، جرّب تاني");
      return Promise.resolve();
    }
    toast("بحوّل الصوت لكلام...");
    return T.transcribe(blob).then(function (text) {
      var t = (text || "").trim() || fallback;
      if (!t) throw new Error("empty");
      return send(t, { kind: "voice", audioLen: fmtLen(len) });
    }).catch(function () {
      if (fallback) return send(fallback, { kind: "voice", audioLen: fmtLen(len) });
      toast(T.isServer() ? "مش عارف أسمع التسجيل. جرّب تاني." : "مش عارف أسمع التسجيل. حط مفتاح Groq في الإعدادات.");
    });
  }

  /* ==========================================================
     المكالمة
     ========================================================== */

  var call = {
    active: false,
    muted: false,
    speaking: false,
    recognition: null,
    startedAt: 0,
    timerId: null,
    history: [],
    restartTimer: null,
    turns: 0
  };

  function callState(text, mode) {
    $("callState").textContent = text;
    $("callScreen").setAttribute("data-state", mode || "idle");
  }

  function callLine(text, who) {
    var box = $("callTranscript");
    var el = document.createElement("div");
    el.className = "call-line " + (who === "me" ? "me" : "them");
    el.textContent = text;
    box.appendChild(el);
    box.scrollTop = box.scrollHeight;
  }

  function startCall() {
    call.active = true;
    call.demo = !!call.demo;
    call.muted = false;
    call.speaking = false;
    call.turns = 0;
    call.history = [];
    call.startedAt = Date.now();
    $("callTranscript").innerHTML = "";
    $("callScreen").classList.remove("hidden");
    $("callScreen").setAttribute("aria-hidden", "false");
    $("muteBtn").classList.remove("on");
    $("callTimer").textContent = "0:00";
    clearInterval(call.timerId);
    call.timerId = setInterval(function () {
      $("callTimer").textContent = fmtLen(Date.now() - call.startedAt);
    }, 500);

    if (call.demo) {
      callState("بيسمعك...", "listening");
      return;
    }

    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      callState("المتصفح ده مش بيدعم المايك. اكتب بدل الكلام.", "idle");
      $("callNote").textContent = "المتصفح مش بيدعم التعرف على الصوت. استخدم Chrome على أندرويد، أو اكتب هنا.";
      $("callTypeForm").classList.remove("hidden");
      $("callTypeInput").focus();
      return;
    }
    callState("بيسمعك...", "listening");
    callLine("ألو، Wanees معاك. اتكلم براحتك 🤍", "them");
    speak("ألو، Wanees معاك. اتكلم براحتك.").then(function () {
      if (call.active) listenOnce();
    });
  }

  function listenOnce() {
    if (!call.active || call.muted || call.speaking) return;
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    try { call.recognition && call.recognition.abort(); } catch (e) {}
    var r = new SR();
    call.recognition = r;
    r.lang = "ar-EG";
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 1;
    var finalText = "";

    r.onresult = function (ev) {
      var interim = "";
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var res = ev.results[i];
        if (res.isFinal) finalText += res[0].transcript + " ";
        else interim += res[0].transcript + " ";
      }
      if (interim) callState("سامعك: " + interim.trim(), "listening");
    };
    r.onerror = function (ev) {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        callState("محتاج إذن المايك", "idle");
        toast("محتاج إذن المايك من المتصفح");
      }
    };
    r.onend = function () {
      if (!call.active) return;
      var text = finalText.trim();
      if (text) {
        handleCallSpeech(text);
      } else if (!call.muted && !call.speaking) {
        clearTimeout(call.restartTimer);
        call.restartTimer = setTimeout(listenOnce, 500);
      }
    };
    try {
      r.start();
      callState("بيسمعك...", "listening");
    } catch (e) {
      clearTimeout(call.restartTimer);
      call.restartTimer = setTimeout(listenOnce, 900);
    }
  }

  function handleCallSpeech(text) {
    callLine(text, "me");
    call.turns++;
    respondInCall(text);
  }

  function respondInCall(text) {
    call.speaking = true;
    callState("بيفكر...", "thinking");
    var history = historyForModel(20).concat(call.history);
    var messages = P.buildMessages({
      text: text,
      settings: Object.assign({}, state.settings, { length: "short" }),
      facts: state.memory.map(function (m) { return m.text; }),
      reminders: state.reminders.slice(-5),
      history: history
    });
    messages[0].content += "\n\nده كلام في مكالمة صوتية: رد قصير جدًا، سطر أو اتنين، " +
      "بكلام يتقال بالصوت من غير رموز ولا ماركداون ولا قوايم.";

    T.chat({ messages: messages, maxTokens: 220, mode: "call" })
      .then(function (raw) {
        var parsed = P.parseReply(raw);
        var reply = P.cleanForSpeech(parsed.text) || "أنا معاك.";
        callLine(reply, "them");
        call.history.push({ role: "user", text: text }, { role: "assistant", text: reply });
        callState("بيتكلم...", "speaking");
        return speak(reply).then(function () {
          call.speaking = false;
          if (call.active && !call.muted) {
            callState("بيسمعك...", "listening");
            listenOnce();
          }
        });
      })
      .catch(function () {
        call.speaking = false;
        var line = state.settings.mock ? "أنا معاك." : "معلش، النت قطع. جرّب تاني.";
        callLine(line, "them");
        speak(line).then(function () {
          if (call.active && !call.muted) listenOnce();
        });
      });
  }

  function endCall() {
    call.active = false;
    call.speaking = false;
    clearInterval(call.timerId);
    clearTimeout(call.restartTimer);
    try { call.recognition && call.recognition.abort(); } catch (e) {}
    T.stopSpeaking();
    $("callScreen").classList.add("hidden");
    $("callScreen").setAttribute("aria-hidden", "true");
    $("callTypeForm").classList.add("hidden");
    if (call.turns > 0) toast("المكالمة خلصت · " + fmtLen(Date.now() - call.startedAt));
  }

  /* ==========================================================
     الإعدادات: ربط العناصر
     ========================================================== */

  function openSettings() {
    fillSettingsForm();
    els.settingsScreen.classList.add("open");
    els.settingsScreen.setAttribute("aria-hidden", "false");
  }

  function closeSettings() {
    updateStatus();
    fillSettingsForm();
    els.settingsScreen.classList.remove("open");
    els.settingsScreen.setAttribute("aria-hidden", "true");
  }

  function fillSettingsForm() {
    var s = state.settings;
    $("keyGemini").value = s.keys.gemini || "";
    $("keyGroq").value = s.keys.groq || "";
    $("keyOpenrouter").value = s.keys.openrouter || "";
    $("modelGemini").value = s.models.gemini || "";
    $("modelGroq").value = s.models.groq || "";
    $("mockToggle").checked = !!s.mock;
    $("setName").value = s.name || "";
    $("setGender").value = s.gender || "";
    $("setLength").value = s.length || "short";
    $("setCity").value = s.city || "";
    $("ttsToggle").checked = !!s.tts;
    $("serverUrl").value = s.serverUrl || "";
    $("serverTtsToggle").checked = !!s.serverTts;
    fillAccountState();

    var sel = $("setVoice");
    sel.innerHTML = '<option value="">صوت الجهاز الافتراضي</option>';
    T.voices().forEach(function (v) {
      if (!/^ar/i.test(v.lang)) return;
      var o = document.createElement("option");
      o.value = v.voiceURI;
      o.textContent = v.name + " (" + v.lang + ")";
      sel.appendChild(o);
    });
    sel.value = s.voiceURI || "";

    var keyBits = [];
    if (s.keys.gemini) keyBits.push("Gemini");
    if (s.keys.groq) keyBits.push("Groq");
    if (s.keys.openrouter) keyBits.push("OpenRouter");
    $("keyState").textContent = keyBits.length
      ? "المفاتيح المحفوظة: " + keyBits.join("، ") + "."
      : "مفيش مفاتيح لسه. التطبيق هيشتغل في وضع التجربة بس.";
    $("storageLine").textContent = state.messages.length + " رسالة محفوظة على الجهاز";
  }

  function bindSettings() {
    var map = [
      ["keyGemini", function (v) { state.settings.keys.gemini = v.trim(); }],
      ["keyGroq", function (v) { state.settings.keys.groq = v.trim(); }],
      ["keyOpenrouter", function (v) { state.settings.keys.openrouter = v.trim(); }],
      ["modelGemini", function (v) { state.settings.models.gemini = v.trim(); }],
      ["modelGroq", function (v) { state.settings.models.groq = v.trim(); }],
      ["setName", function (v) { state.settings.name = v.trim(); }],
      ["setCity", function (v) { state.settings.city = v.trim(); }]
    ];
    map.forEach(function (pair) {
      var el = $(pair[0]);
      el.addEventListener("input", function () {
        pair[1](el.value);
        saveSettings();
      });
    });

    $("setGender").addEventListener("change", function () {
      state.settings.gender = this.value; saveSettings();
    });
    $("setLength").addEventListener("change", function () {
      state.settings.length = this.value; saveSettings();
    });
    $("setVoice").addEventListener("change", function () {
      state.settings.voiceURI = this.value; saveSettings();
    });
    $("mockToggle").addEventListener("change", function () {
      state.settings.mock = this.checked;
      saveSettings();
      toast(this.checked ? "وضع التجربة شغال" : "وضع التجربة مقفول");
    });
    $("ttsToggle").addEventListener("change", function () {
      state.settings.tts = this.checked;
      saveSettings();
      if (!this.checked) T.stopSpeaking();
    });
    $("testVoice").addEventListener("click", function () {
      speak("أهلاً بيك، أنا Wanees. قولي إيه اللي في نفسك.");
    });
    $("clearMemory").addEventListener("click", function () {
      dbClear("memory").then(function () {
        state.memory = [];
        renderMemory();
        toast("الذاكرة اتمسحت");
      });
    });
    $("clearChat").addEventListener("click", function () {
      dbClear("messages").then(function () {
        state.messages = [];
        renderAll();
        fillSettingsForm();
        toast("الرسايل اتمسحت");
      });
    });
    $("serverUrl").addEventListener("change", function () {
      state.settings.serverUrl = this.value.trim().replace(/\/+$/, "");
      saveSettings();
      $("serverState").textContent = state.settings.serverUrl ? "الرابط محفوظ." : "رجعت لوضع المفتاح.";
      if (state.settings.serverUrl) showAuth();
    });
    $("serverTest").addEventListener("click", function () {
      var S = window.SadiqServer;
      if (!S || !backendUrl()) { toast("حط رابط السيرفر الأول"); return; }
      $("serverState").textContent = "بنجرب...";
      S.health().then(function (j) {
        if (j.missing && j.missing.length) {
          $("serverState").textContent = "السيرفر شغال بس ناقصه: " + j.missing.join("، ");
          toast("ناقص إعداد في السيرفر");
          return;
        }
        $("serverState").textContent = "السيرفر شغال ✅ · نسخة " + (j.version || "") +
          (j.search ? " · بحث: " + j.search : "") + (j.tts ? " · صوت: شغال" : " · صوت: مقفول");
        toast("السيرفر شغال");
      }).catch(function (e) {
        $("serverState").textContent = "مش قادر أوصل للسيرفر: " + ((e && e.code) || "خطأ");
        toast("الاتصال فشل");
      });
    });
    $("accountSignOut").addEventListener("click", function () {
      var S = window.SadiqServer;
      if (!S) return;
      S.logout().then(function () {
        state.settings.accountEmail = "";
        saveSettings();
        updateStatus();
        fillAccountState();
        showAuth();
        toast("خرجت من الحساب");
      });
    });
    $("serverTtsToggle").addEventListener("change", function () {
      state.settings.serverTts = this.checked;
      saveSettings();
      if (!this.checked) T.stopSpeaking();
    });
    $("settingsClose").addEventListener("click", closeSettings);
    els.settingsBtn.addEventListener("click", openSettings);
  }

  /* ==========================================================
     ربط الواجهة
     ========================================================== */

  function autoGrow() {
    var el = els.input;
    el.style.height = "auto";
    el.style.height = Math.min(120, el.scrollHeight) + "px";
  }

  function bindUI() {
    els.composer.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = els.input.value;
      if (!text.trim()) return;
      send(text);
    });

    els.input.addEventListener("input", autoGrow);
    els.input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && window.innerWidth > 720) {
        e.preventDefault();
        els.composer.requestSubmit ? els.composer.requestSubmit() : send(els.input.value);
      }
    });

    els.attachBtn.addEventListener("click", function () { els.fileInput.click(); });
    els.fileInput.addEventListener("change", function () {
      var f = this.files && this.files[0];
      this.value = "";
      if (!f) return;
      downscale(f).then(function (dataUrl) {
        var caption = els.input.value.trim();
        els.input.value = "";
        autoGrow();
        send(caption, { imageDataUrl: dataUrl, thumb: dataUrl, kind: "image" });
      }).catch(function () { toast("مش عارف أقرا الصورة دي"); });
    });

    els.micBtn.addEventListener("click", startRecording);
    $("recCancel").addEventListener("click", function () { stopRecording(false); });
    $("recSend").addEventListener("click", function () { stopRecording(true); });

    els.callBtn.addEventListener("click", startCall);
    $("endCallBtn").addEventListener("click", endCall);
    $("muteBtn").addEventListener("click", function () {
      call.muted = !call.muted;
      this.classList.toggle("on", call.muted);
      if (call.muted) {
        try { call.recognition && call.recognition.abort(); } catch (e) {}
        callState("مكتوم", "idle");
      } else {
        listenOnce();
      }
    });
    $("callTypeBtn").addEventListener("click", function () {
      $("callTypeForm").classList.toggle("hidden");
      if (!$("callTypeForm").classList.contains("hidden")) $("callTypeInput").focus();
    });
    $("callTypeForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var v = $("callTypeInput").value.trim();
      if (!v) return;
      $("callTypeInput").value = "";
      handleCallSpeech(v);
    });

    $("welcomeKey").addEventListener("click", function () {
      hideWelcome();
      openSettings();
    });
    $("welcomeMock").addEventListener("click", function () {
      state.settings.mock = true;
      state.settings.onboarded = true;
      saveSettings();
      hideWelcome();
      toast("وضع التجربة شغال");
    });

    window.addEventListener("resize", setVH);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", setVH);
      window.visualViewport.addEventListener("scroll", setVH);
    }
  }

  function hideWelcome() {
    state.settings.onboarded = true;
    saveSettings();
    $("welcomeSheet").classList.add("hidden");
    $("welcomeSheet").setAttribute("aria-hidden", "true");
  }

  function setVH() {
    var h = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
    document.documentElement.style.setProperty("--vh", (h / 100) + "px");
  }

  function downscale(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 900;
        var w = img.width, h = img.height;
        if (w > max || h > max) {
          var k = Math.min(max / w, max / h);
          w = Math.round(w * k); h = Math.round(h * k);
        }
        var c = document.createElement("canvas");
        c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("image")); };
      img.src = url;
    });
  }

  /* ==========================================================
     الحساب (وضع السيرفر)
     ========================================================== */

  var auth = { mode: "login", busy: false };

  function showAuth() {
    if (!backendUrl()) return;
    $("authBackend").textContent = backendUrl();
    setAuthMode(auth.mode);
    $("authSheet").classList.remove("hidden");
    $("authSheet").setAttribute("aria-hidden", "false");
  }

  function hideAuth() {
    $("authSheet").classList.add("hidden");
    $("authSheet").setAttribute("aria-hidden", "true");
  }

  function setAuthMode(mode) {
    auth.mode = mode === "signup" ? "signup" : "login";
    Array.prototype.forEach.call(document.querySelectorAll("#authTabs button"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-mode") === auth.mode);
    });
    $("authTitle").textContent = auth.mode === "signup" ? "حساب جديد" : "ادخل على Wanees";
    $("authSubmit").textContent = auth.mode === "signup" ? "اعمل الحساب" : "دخول";
    $("authPassword").setAttribute("autocomplete", auth.mode === "signup" ? "new-password" : "current-password");
    $("authError").textContent = "";
  }

  function authMessage(err) {
    var code = (err && err.code) || "";
    if (code === "bad_credentials") return "الإيميل أو الباسورد غلط.";
    if (code === "email_taken") return "الإيميل ده متسجل قبل كده. جرّب تدخل.";
    if (code === "weak_password") return "الباسورد لازم ٨ حروف على الأقل.";
    if (code === "bad_email") return "الإيميل شكله مش مظبوط.";
    if (code === "too_many_attempts") return "محاولات كتير. استنى شوية وجرّب تاني.";
    if (code === "signups_closed") return "التسجيل مقفول دلوقتي.";
    if (code === "offline" || code === "no_backend") return "مش قادر أوصل للسيرفر. اتأكد من النت والرابط.";
    return "حصلت مشكلة: " + (code || "unknown");
  }

  function submitAuth() {
    if (auth.busy) return;
    var S = window.SadiqServer;
    if (!S) return;
    var mail = $("authEmail").value.trim();
    var pw = $("authPassword").value;
    if (!mail || pw.length < 8) {
      $("authError").textContent = "اكتب إيميل صح وباسورد ٨ حروف على الأقل.";
      return;
    }
    auth.busy = true;
    $("authSubmit").disabled = true;
    $("authError").textContent = "بنجهز...";
    var mode = auth.mode;
    var call = mode === "signup" ? S.signup(mail, pw) : S.login(mail, pw);
    call.then(function (data) {
      auth.busy = false;
      $("authSubmit").disabled = false;
      state.settings.accountEmail = (data.user && data.user.email) || mail;
      state.settings.onboarded = true;
      saveSettings();
      $("authPassword").value = "";
      hideAuth();
      updateStatus();
      fillAccountState(data);
      toast(mode === "signup" ? "اتعمل حسابك 🤍" : "أهلاً بيك تاني 🤍");
    }).catch(function (err) {
      auth.busy = false;
      $("authSubmit").disabled = false;
      $("authError").textContent = authMessage(err);
    });
  }

  function fillAccountState(data) {
    var S = window.SadiqServer;
    var signed = !!(S && S.isSignedIn());
    var mail = (data && data.user && data.user.email) || state.settings.accountEmail || (S ? S.email() : "");
    var stateEl = $("accountState");
    if (stateEl) stateEl.textContent = signed ? "داخل بحساب " + mail : "مش داخل بأي حساب لسه.";
    var emailInput = $("accountEmail");
    if (emailInput) emailInput.value = mail || "";
    var usage = $("accountUsage");
    if (!usage) return;
    if (!signed) { usage.textContent = ""; return; }
    var apply = function (j) {
      if (!j || !j.usage || !j.caps) return;
      usage.textContent = "النهارده: " + j.usage.chat + "/" + j.caps.chat + " رسالة · " +
        j.usage.image + "/" + j.caps.image + " صورة · " +
        j.usage.search + "/" + j.caps.search + " بحث";
    };
    if (data && data.usage) apply(data);
    else if (S) S.me().then(apply).catch(function () {});
  }

  function bindAuth() {
    $("authForm").addEventListener("submit", function (e) {
      e.preventDefault();
      submitAuth();
    });
    Array.prototype.forEach.call(document.querySelectorAll("#authTabs button"), function (b) {
      b.addEventListener("click", function () { setAuthMode(b.getAttribute("data-mode")); });
    });
    $("authLater").addEventListener("click", function () { hideAuth(); });
  }

  /* ==========================================================
     الإقلاع
     ========================================================== */

  function boot() {
    setVH();
    bindUI();
    bindSettings();
    bindAuth();

    Promise.all([kvGet("settings"), dbAll("messages"), dbAll("memory"), dbAll("reminders")])
      .then(function (res) {
        var saved = res[0];
        if (saved) state.settings = Object.assign(defaultSettings(), saved, {
          keys: Object.assign({}, defaultSettings().keys, saved.keys || {}),
          models: Object.assign({}, defaultSettings().models, saved.models || {})
        });
        state.messages = res[1].sort(function (a, b) { return a.ts - b.ts; });
        state.memory = res[2].sort(function (a, b) { return a.id - b.id; });
        state.reminders = res[3] || [];

        applyTransportConfig();
        renderAll();
        renderMemory();
        var S = window.SadiqServer;
        if (backendUrl()) {
          hideWelcome();
          if (!(S && S.isSignedIn())) showAuth();
          else fillAccountState();
        } else if (!state.settings.onboarded) {
          $("welcomeSheet").classList.remove("hidden");
          $("welcomeSheet").setAttribute("aria-hidden", "false");
        }
        handleUrlParams();
        registerSW();
      });
  }

  function handleUrlParams() {
    var q = new URLSearchParams(location.search);
    if (q.get("screen") === "settings") openSettings();
    if (q.get("screen") === "call") {
      if (q.get("demo") === "1" && !state.settings.mock) {
        state.settings.mock = true;
        saveSettings();
      }
      if (q.get("demo") === "1") call.demo = true;
      startCall();
      if (q.get("demo") === "1") {
        $("callTranscript").innerHTML = "";
        callLine("ألو، Wanees معاك. اتكلم براحتك 🤍", "them");
        callLine("أنا مش قادر أنام من كام يوم", "me");
        callLine("إيه اللي شاغل دماغك أكتر حاجة دلوقتي؟", "them");
        callState("بيسمعك...", "listening");
      }
    }
  }

  function registerSW() {
    if (!("serviceWorker" in navigator)) return;
    if (location.protocol !== "http:" && location.protocol !== "https:") return;
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }

  window.__sadiq = {
    state: state,
    showAuth: showAuth,
    hideAuth: hideAuth,
    send: send,
    openSettings: openSettings,
    startCall: startCall,
    endCall: endCall,
    startRecording: startRecording,
    stopRecording: stopRecording
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
