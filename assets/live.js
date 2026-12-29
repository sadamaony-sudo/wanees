/* ============================================================
   Wanees · طبقة صوت المكالمة الحية
   - التقاط الميكروفون → PCM 16-bit / 16 kHz / mono (base64)
   - تشغيل PCM 16-bit / 24 kHz / mono جاي من السيرفر، ورا بعضه
   - إيقاف فوري (barge-in) لما المستخدم يبدأ يتكلم
   مستقلة عن شكل الرسايل — الشكل بيتحدد في liveCall.js
   ============================================================ */
window.WaneesLiveAudio = (function () {
  var IN_RATE = 16000;
  var OUT_RATE = 24000;
  var CHUNK = 1024;              /* ~64 مللي عند 16 kHz */

  var WORKLET = [
    "class PCMTap extends AudioWorkletProcessor {",
    "  constructor(){ super(); this.buf = new Float32Array(" + CHUNK + "); this.n = 0; }",
    "  process(inputs){",
    "    const ch = inputs[0] && inputs[0][0];",
    "    if (!ch) return true;",
    "    for (let i = 0; i < ch.length; i++) {",
    "      this.buf[this.n++] = ch[i];",
    "      if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }",
    "    }",
    "    return true;",
    "  }",
    "}",
    "registerProcessor('pcm-tap', PCMTap);"
  ].join("\n");

  var inCtx = null, outCtx = null, stream = null, node = null, srcNode = null;
  var playHead = 0, sources = [];
  var onChunk = null, onLevel = null;
  var started = false;
  var muted = false;

  function bytesToB64(bytes) {
    var s = "", i, step = 0x8000;
    for (i = 0; i < bytes.length; i += step) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return btoa(s);
  }

  function b64ToBytes(b64) {
    var bin = atob(String(b64 || ""));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function floatToPcm16(f32) {
    var out = new Int16Array(f32.length);
    for (var i = 0; i < f32.length; i++) {
      var s = Math.max(-1, Math.min(1, f32[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  /* ---------------- الالتقاط ----------------
     طريقتين: AudioWorklet (الأساسية) وScriptProcessor (البديل).
     لو الأولى فشلت أو ما بعتتش صوت، بنبدّل للتانية تلقائيًا. */

  var method = "worklet";          /* worklet أو script */
  var chunkCount = 0;
  var stuckTimer = null;
  var onStuck = null;
  var triedMethods = {};

  function makeCtx() {
    var AC = window.AudioContext || window.webkitAudioContext;
    try { return new AC({ sampleRate: IN_RATE }); }
    catch (e) { return new AC(); }
  }

  /* إعادة عيّنة بسيطة: لو الجهاز مش بيدينا 16k بالظبط */
  function downsample(f32, from, to) {
    if (!from || from === to) return f32;
    var ratio = from / to;
    var n = Math.floor(f32.length / ratio);
    if (n < 1) return new Float32Array(0);
    var out = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var a = Math.floor(i * ratio), b = Math.min(f32.length, Math.floor((i + 1) * ratio));
      var sum = 0, k = 0;
      for (var j = a; j < b; j++) { sum += f32[j]; k++; }
      out[i] = k ? sum / k : (f32[a] || 0);
    }
    return out;
  }

  function emit(raw) {
    /* الفريم وصل فعلًا: بنعدّه حتى لو مكتوم (الكتم مش معناه إن الميك واقع) */
    var f32 = downsample(raw, inCtx ? inCtx.sampleRate : IN_RATE, IN_RATE);
    if (!f32.length) return;
    chunkCount++;
    if (muted) { if (onLevel) onLevel(0); return; }
    if (onLevel) {
      var sum = 0;
      for (var i = 0; i < f32.length; i++) sum += f32[i] * f32[i];
      onLevel(Math.sqrt(sum / f32.length));
    }
    if (onChunk) onChunk(bytesToB64(new Uint8Array(floatToPcm16(f32).buffer)), f32.length);
  }

  function armWatchdog() {
    clearTimeout(stuckTimer);
    chunkCount = 0;
    stuckTimer = setTimeout(function () {
      if (chunkCount > 0) return;
      if (onStuck) onStuck(method);
    }, 2000);
  }

  function connectWorklet() {
    var url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    var add = inCtx.audioWorklet && inCtx.audioWorklet.addModule
      ? inCtx.audioWorklet.addModule(url)
      : Promise.reject(new Error("no-worklet"));
    /* لو الموديول اتعلّق، منستناش أكتر من ٣ ثواني */
    var timeout = new Promise(function (_, rej) { setTimeout(function () { rej(new Error("worklet-timeout")); }, 3000); });
    return Promise.race([add, timeout]).then(function () {
      node = new AudioWorkletNode(inCtx, "pcm-tap");
      node.port.onmessage = function (ev) { emit(ev.data); };
      srcNode.connect(node);
      var mute = inCtx.createGain();
      mute.gain.value = 0;
      node.connect(mute);
      mute.connect(inCtx.destination);
      return "worklet";
    });
  }

  function connectScript() {
    var size = 2048;   /* ~128 مللي عند 16k */
    node = inCtx.createScriptProcessor(size, 1, 1);
    node.onaudioprocess = function (e) {
      if (!e || !e.inputBuffer) return;
      emit(e.inputBuffer.getChannelData(0));
    };
    srcNode.connect(node);
    var mute = inCtx.createGain();
    mute.gain.value = 0;
    node.connect(mute);
    mute.connect(inCtx.destination);
    return Promise.resolve("script");
  }

  function startCapture(handlers) {
    handlers = handlers || {};
    onChunk = handlers.onChunk || null;
    onLevel = handlers.onLevel || null;
    onStuck = handlers.onStuck || null;
    if (handlers.method === "worklet" || handlers.method === "script") method = handlers.method;
    if (started) return Promise.resolve(method);

    function gum(constraints) {
      return navigator.mediaDevices.getUserMedia(constraints);
    }

    return gum({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1
      }
    }).catch(function (err) {
      /* بعض الأجهزة بترفض القيود دي: بنطلب ميك عادي */
      if (err && (err.name === "OverconstrainedError" || err.name === "TypeError")) {
        return gum({ audio: true });
      }
      throw err;
    }).then(function (st) {
      stream = st;
      /* التراك مفتوح من الأول: الكتم بيحصل بس لما المستخدم يدوس */
      try { st.getAudioTracks().forEach(function (t) { t.enabled = !muted; }); } catch (e) {}
      inCtx = makeCtx();
      /* كروم بيسيب الـcontext معلّق لحد إيماءة من المستخدم: بنفكّه */
      try { if (inCtx.state === "suspended") inCtx.resume(); } catch (e) {}
      srcNode = inCtx.createMediaStreamSource(stream);

      var first = method === "script" ? connectScript() : connectWorklet();
      return first.catch(function () {
        /* الأولى فشلت: بنجرب التانية على نفس الستريم */
        try { if (node) { node.disconnect(); node = null; } } catch (e) {}
        method = method === "worklet" ? "script" : "worklet";
        return method === "script" ? connectScript() : connectWorklet();
      });
    }).then(function (used) {
      method = used || method;
      started = true;
      armWatchdog();
      return method;
    }).catch(function (err) {
      stopCapture();
      throw err;
    });
  }

  /* بدّل الطريقة (بيتنادى لما مفيش صوت خالص) */
  function switchMethod() {
    var next = method === "worklet" ? "script" : "worklet";
    stopCapture();
    method = next;
    return { method: next };
  }

  /* كتم/فتح المايك: بنقفل التراك نفسه مش بس بنخفّض الصوت */
  function setMuted(on) {
    muted = !!on;
    try {
      if (stream) stream.getAudioTracks().forEach(function (t) { t.enabled = !muted; });
    } catch (e) {}
    return muted;
  }
  function isMuted() { return muted; }

  function stopCapture() {
    clearTimeout(stuckTimer);
    stuckTimer = null;
    try { if (node) { node.port && (node.port.onmessage = null); node.onaudioprocess = null; } } catch (e) {}
    try { if (node) node.disconnect(); } catch (e) {}
    try { if (srcNode) srcNode.disconnect(); } catch (e) {}
    try { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { if (inCtx) inCtx.close(); } catch (e) {}
    node = null; srcNode = null; stream = null; inCtx = null; started = false; muted = false;
  }

  /* ---------------- التشغيل ---------------- */
  function ensureOut() {
    if (!outCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      outCtx = new AC({ sampleRate: OUT_RATE });
      playHead = 0;
    }
    if (outCtx.state === "suspended") { try { outCtx.resume(); } catch (e) {} }
    return outCtx;
  }

  function play(b64) {
    var bytes = b64ToBytes(b64);
    if (!bytes.length) return 0;
    var ctx = ensureOut();
    var i16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    var f32 = new Float32Array(i16.length);
    for (var i = 0; i < i16.length; i++) f32[i] = i16[i] / 32768;

    var buf = ctx.createBuffer(1, f32.length, OUT_RATE);
    buf.copyToChannel(f32, 0);
    var src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);

    var now = ctx.currentTime;
    if (playHead < now + 0.03) playHead = now + 0.03;
    try { src.start(playHead); } catch (e) { return 0; }
    playHead += buf.duration;
    sources.push(src);
    src.onended = function () {
      var idx = sources.indexOf(src);
      if (idx >= 0) sources.splice(idx, 1);
    };
    return buf.duration;
  }

  /* إيقاف فوري: بنقطع كل حاجة متشغّلة أو مستنية */
  function flush() {
    sources.forEach(function (s) { try { s.stop(); } catch (e) {} });
    sources = [];
    playHead = 0;
    if (outCtx) { try { playHead = outCtx.currentTime; } catch (e) {} }
  }

  function isPlaying() { return sources.length > 0; }

  function queuedSeconds() {
    if (!outCtx) return 0;
    return Math.max(0, playHead - outCtx.currentTime);
  }

  function stop() {
    flush();
    stopCapture();
    try { if (outCtx) outCtx.close(); } catch (e) {}
    outCtx = null; playHead = 0;
  }

  return {
    startCapture: startCapture,
    switchMethod: switchMethod,
    getMethod: function () { return method; },
    setMuted: setMuted,
    isMuted: isMuted,
    stopCapture: stopCapture,
    play: play,
    flush: flush,
    isPlaying: isPlaying,
    queuedSeconds: queuedSeconds,
    stop: stop,
    b64ToBytes: b64ToBytes,
    bytesToB64: bytesToB64,
    floatToPcm16: floatToPcm16,
    IN_RATE: IN_RATE,
    OUT_RATE: OUT_RATE,
    CHUNK: CHUNK
  };
})();
