/* ============================================================
   Wanees · لودو — لعبة داخل التطبيق
   ------------------------------------------------------------
   ملف مستقل تمامًا: مفيش اعتماد على app.js ولا على أي مكتبة
   من برّه ولا على CDN. بيتحمّل بسطر واحد في index.html، وبيعمل
   بنفسه حاجتين:
     ١) زر «لعبة لودو» في شاشة الإعدادات (بيتحقن في الـDOM).
     ٢) شاشة اللعبة كاملة: اللوحة، النرد، القطع، دور الكمبيوتر.

   النسخة الأولى: لاعب واحد ضد الكمبيوتر (١ ضد ١) — بيتان
   متقابلان على لوحة كاملة.
   اللوحة والمنطق مبنيين لأربعة لاعبين من الأول: كل اللي محتاجينه
   بعدين إن ACTIVE تبقى ["p","c","g","b"] — من غير أي إعادة بناء.

   حالة اللعبة بتتحفظ في localStorage عشان لو خرج من الشاشة أو
   قفل التطبيق يكمل من نفس المكان.
   ============================================================ */
(function (root) {
  "use strict";

  /* ==========================================================
     ١) اللوحة
     ========================================================== */

  /* مسار الـ٥٢ خانة باتجاه عقارب الساعة، بيبدأ من خانة البداية
     بتاعة اللاعب الأول (١،٦). كل خانة [عمود، صف]. */
  var TRACK = [
    [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
    [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
    [7, 0],
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
    [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
    [14, 7],
    [14, 8], [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
    [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
    [7, 14],
    [6, 14], [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
    [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
    [0, 7],
    [0, 6]
  ];

  /* الخانات الآمنة: أربع خانات بداية + أربع نجوم */
  var SAFE = { 0: 1, 8: 1, 13: 1, 21: 1, 26: 1, 34: 1, 39: 1, 47: 1 };

  /* الوصول للمنتصف = ٥١ خطوة في المسار + ٥ في البيت */
  var START = 56;
  var YARD = -1;

  /* اللاعبون الأربعة. الترتيب والاتجاهات جاهزين لأربعة؛
     النسخة الحالية بتشغّل أول لاعبين بس. */
  var P = {
    /* صدام: البيت تحت شمال (نفس ناحية بانله تحت) */
    p: {
      color: "#F3AD54", start: 39, box: [0, 9],
      yard: [[2, 11], [4, 11], [2, 13], [4, 13]],
      home: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
      tri: [[6.95, 8.38], [8.05, 8.38], [7.05, 7.78], [7.95, 7.78]]
    },
    /* ونيس: البيت فوق يمين (نفس ناحية بانله فوق) */
    c: {
      color: "#F7F1E6", start: 13, box: [9, 0],
      yard: [[11, 2], [13, 2], [11, 4], [13, 4]],
      home: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
      tri: [[6.95, 6.62], [8.05, 6.62], [7.05, 7.22], [7.95, 7.22]]
    },
    g: {
      color: "#66D6A0", start: 13, box: [9, 0],
      yard: [[11, 2], [13, 2], [11, 4], [13, 4]],
      home: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
      tri: [[6.95, 6.62], [8.05, 6.62], [7.05, 7.22], [7.95, 7.22]]
    },
    b: {
      color: "#FF9A8B", start: 39, box: [0, 9],
      yard: [[2, 11], [4, 11], [2, 13], [4, 13]],
      home: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
      tri: [[6.95, 8.38], [8.05, 8.38], [7.05, 7.78], [7.95, 7.78]]
    }
  };

  /* اللاعبون المشاركون في اللعبة الحالية.
     لأربعة لاعبين: ["p", "c", "g", "b"] */
  var ACTIVE = ["p", "c"];

  var HUMAN = "p";              /* اللاعب اللي بيلعب بإيده */

  /* الصور والأسماء الافتراضية. صدام يقدر يغيّرها من الإعدادات، وبتتحفظ في الجهاز. */
  var DEFAULT_FACES = { p: "sadam-portrait.jpg", c: "icons/icon-192.png" };
  var DEFAULT_NAMES = { p: "أنت", c: "ونيس" };
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ==========================================================
     الاسم والصورة: بيتقروا من بروفايل التطبيق (مش إعدادات اللودو)
     ------------------------------------------------------------
     صدام (المستخدم):
       name  ← wanees_profile.name  أو  __sadiq.state.settings.name
       صورة  ← wanees_profile.photo (data URL أو مسار)
     ونيس:
       صورة  ← المفتاح wanees_ai_photo (data URL أو مسار)
       اسم   ← المفتاح wanees_ai_name (اختياري)
     أي قيمة فاضية أو مش نص سليم = الافتراضي.
     ========================================================== */
  var USER_PROFILE_KEY = "wanees_profile";
  var AI_PHOTO_KEY = "wanees_ai_photo";
  var AI_NAME_KEY = "wanees_ai_name";

  function readLS(key) {
    try { return localStorage.getItem(key) || ""; } catch (e) { return ""; }
  }

  function readJSON(key) {
    try { return JSON.parse(readLS(key) || "{}") || {}; } catch (e) { return {}; }
  }

  function cleanName(v) {
    var s = String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, "").trim();
    return s ? s.slice(0, 16) : "";
  }

  /* الصورة: data URL أو مسار نسبي جوه التطبيق بس */
  function cleanImg(v) {
    var s = String(v == null ? "" : v).trim();
    if (!s || s.length > 400000) return "";
    if (/^data:image\//i.test(s)) return s;
    if (/^(assets|icons|img|images)\//i.test(s) || /^[\w.-]+\.(png|jpe?g|webp|gif)$/i.test(s)) return s;
    return "";
  }

  function appProfile() {
    var out = { name: "", img: "" };
    var p = readJSON(USER_PROFILE_KEY);
    var st = {};
    try { st = (root.__sadiq && root.__sadiq.state && root.__sadiq.state.settings) || {}; } catch (e) { st = {}; }
    out.name = cleanName(p.name) || cleanName(st.name);
    out.img = cleanImg(p.photo) || cleanImg(p.avatar) || cleanImg(p.img) || cleanImg(st.photo);
    return out;
  }

  function aiProfile() {
    var p = readJSON(USER_PROFILE_KEY);
    return {
      name: cleanName(readLS(AI_NAME_KEY)) || cleanName(p.waneesName),
      img: cleanImg(readLS(AI_PHOTO_KEY)) || cleanImg(p.waneesPhoto)
    };
  }

  function nameOf(k) {
    if (k === "p") { var n = appProfile().name; if (n) return n; }
    else { var a = aiProfile().name; if (a) return a; }
    return DEFAULT_NAMES[k];
  }

  function faceOf(k) {
    var f = k === "p" ? appProfile().img : aiProfile().img;
    return f || DEFAULT_FACES[k];
  }

  /* ==========================================================
     ٢) منطق اللعبة (من غير أي DOM — عشان يتجرّب لوحده)
     ========================================================== */

  function newState() {
    var t = {}, i;
    for (i = 0; i < ACTIVE.length; i++) t[ACTIVE[i]] = [YARD, YARD, YARD, YARD];
    return { tokens: t, turn: ACTIVE[0], dice: 0, sixes: 0, winner: null };
  }

  function cloneState(s) {
    var t = {}, i, k;
    for (k in s.tokens) if (s.tokens.hasOwnProperty(k)) {
      t[k] = s.tokens[k].slice();
    }
    return { tokens: t, turn: s.turn, dice: s.dice, sixes: s.sixes, winner: s.winner };
  }

  function othersOf(player) {
    var out = [], i;
    for (i = 0; i < ACTIVE.length; i++) if (ACTIVE[i] !== player) out.push(ACTIVE[i]);
    return out;
  }

  function nextPlayer(player) {
    var i = ACTIVE.indexOf(player);
    return ACTIVE[(i + 1) % ACTIVE.length];
  }

  function trackIndex(player, steps) {
    return (P[player].start + steps) % 52;
  }

  /* موقع القطعة بوحدات الخانة (المركز = الخانة + ٠٫٥) */
  function posOf(player, steps, idx) {
    var pl = P[player];
    if (steps <= YARD) {
      var y = pl.yard[idx] || pl.yard[0];
      return { x: y[0], y: y[1] };
    }
    if (steps <= 50) {
      var c = TRACK[trackIndex(player, steps)];
      return { x: c[0] + 0.5, y: c[1] + 0.5 };
    }
    if (steps < START) {
      var h = pl.home[steps - 51];
      return { x: h[0] + 0.5, y: h[1] + 0.5 };
    }
    var t = pl.tri[idx] || pl.tri[0];
    return { x: t[0], y: t[1] };
  }

  /* الحركات الممكنة للنرد الحالي */
  function legalMoves(s, player, roll) {
    var out = [], t = s.tokens[player], i, from, to;
    if (!t) return out;
    for (i = 0; i < 4; i++) {
      from = t[i];
      if (from >= START) continue;
      if (from <= YARD) {
        if (roll === 6) out.push({ i: i, from: YARD, to: 0 });
        continue;
      }
      to = from + roll;
      if (to <= START) out.push({ i: i, from: from, to: to });
    }
    return out;
  }

  /* القطع اللي هتتاكل لو القطعة وقفت على الخانة دي */
  function capturesAt(s, player, to) {
    var out = [], i, k, others;
    if (to <= YARD || to > 50) return out;
    var idx = trackIndex(player, to);
    if (SAFE[idx]) return out;
    others = othersOf(player);
    for (k = 0; k < others.length; k++) {
      var t = s.tokens[others[k]];
      for (i = 0; i < 4; i++) {
        if (t[i] > YARD && t[i] <= 50 && trackIndex(others[k], t[i]) === idx) {
          out.push({ player: others[k], i: i });
        }
      }
    }
    return out;
  }

  function allHome(s, player) {
    var t = s.tokens[player], i;
    for (i = 0; i < 4; i++) if (t[i] !== START) return false;
    return true;
  }

  function countHome(s, player) {
    var t = s.tokens[player], i, n = 0;
    for (i = 0; i < 4; i++) if (t[i] === START) n++;
    return n;
  }

  /* تنفيذ حركة. بيرجّع الحالة الجديدة + اللي حصل */
  function applyMove(s, player, mv, roll) {
    var n = cloneState(s);
    n.tokens[player][mv.i] = mv.to;

    var caps = capturesAt(n, player, mv.to), k;
    for (k = 0; k < caps.length; k++) {
      n.tokens[caps[k].player][caps[k].i] = YARD;
    }

    var finished = mv.to === START;
    if (roll === 6) n.sixes = (s.turn === player ? s.sixes : 0) + 1;
    else n.sixes = 0;

    var extra = (roll === 6) || caps.length > 0 || finished;
    /* تلات ستات ورا بعض = الدور يضيع */
    if (n.sixes >= 3) { extra = false; n.sixes = 0; }

    n.dice = roll;
    if (allHome(n, player)) n.winner = player;

    return { state: n, captured: caps.length, finished: finished, extra: extra };
  }

  /* كم قطعة للخصم تقدر توصل للخانة دي برمية واحدة */
  function threatAt(s, player, steps) {
    if (steps <= YARD || steps > 50) return 0;
    var idx = trackIndex(player, steps);
    if (SAFE[idx]) return 0;
    var others = othersOf(player), n = 0, k, i, t, oi, d;
    for (k = 0; k < others.length; k++) {
      t = s.tokens[others[k]];
      for (i = 0; i < 4; i++) {
        if (t[i] <= YARD || t[i] > 50) continue;
        oi = trackIndex(others[k], t[i]);
        d = (idx - oi + 52) % 52;
        if (d >= 1 && d <= 6) n++;
      }
    }
    return n;
  }

  /* اختيار الكمبيوتر: ترتيب الحركات بالنفع والخطر */
  function pickMove(s, player, roll, moves) {
    var best = moves[0], bestScore = -1e9, k;
    for (k = 0; k < moves.length; k++) {
      var mv = moves[k], sc = 0;

      var caps = capturesAt(s, player, mv.to);
      if (caps.length) sc += 1000 + caps.length * 60;

      if (mv.to === START) sc += 620;
      else if (mv.to > 50) sc += 330 + (mv.to - 51) * 8;

      if (mv.from <= YARD) sc += 170;

      if (mv.to <= 50) {
        if (SAFE[trackIndex(player, mv.to)]) sc += 150;
        else sc -= threatAt(s, player, mv.to) * 95;
      }

      if (mv.from > YARD) sc += threatAt(s, player, mv.from) * 75;

      /* تعديل بسيط: القطعة الأبعد بتتقدم أسرع */
      sc += mv.to * 0.25;
      sc += Math.random() * 5;

      if (sc > bestScore) { bestScore = sc; best = mv; }
    }
    return best;
  }

  /* اختيار الحركة تلقائيًا لصدام — ترتيب واضح:
     ١) اللي بتوكل قطعة  ٢) اللي بتدخل المنتصف  ٣) اللي بتخرج من البيت
     وبعدهم الأبعد في المشوار. مفيش سؤال للاعب. */
  function autoPick(s, player, roll, moves) {
    var best = moves[0], bestSc = -1e9, k;
    for (k = 0; k < moves.length; k++) {
      var mv = moves[k], sc = 0;
      var caps = capturesAt(s, player, mv.to);
      if (caps.length) sc += 1000 + caps.length * 40;
      if (mv.to === START) sc += 600;
      else if (mv.to > 50) sc += 200 + (mv.to - 51) * 8;
      if (mv.from <= YARD) sc += 300;
      sc += mv.to * 0.2;
      if (sc > bestSc) { bestSc = sc; best = mv; }
    }
    return best;
  }

  /* وصف الحركة اللي اتنفذت بدل سؤال «اختر القطعة» */
  function noteKeyFor(s, player, mv) {
    if (capturesAt(s, player, mv.to).length) return "autoEat";
    if (mv.to === START) return "autoHome";
    if (mv.from <= YARD) return "autoYard";
    return "autoStep";
  }

  /* ==========================================================
     ٣) النصوص (فصحى / English)
     ========================================================== */

  var STR = {
    title: ["لودو", "Ludo"],
    entry: ["لعبة لودو", "Ludo game"],
    back: ["رجوع", "Back"],
    dice: ["النرد", "Dice"],
    newGame: ["لعبة جديدة", "New game"],
    yourTurn: ["دورك — اضغط النرد", "Your turn — tap the dice"],
    cpuTurn: ["دور ونيس", "Wanees's turn"],
    choose: ["اختر قطعة لتحريكها", "Choose a token to move"],
    autoYard: ["حرّكت قطعة من البيت", "Moved a token out of the yard"],
    autoEat: ["حرّكت القطعة وأكلت قطعة", "Moved and captured a token"],
    autoHome: ["حرّكت القطعة إلى المنتصف", "Moved a token home"],
    autoStep: ["حرّكت القطعة", "Moved a token"],
    noMove: ["لا توجد حركة ممكنة", "No legal move"],
    extra: ["دور إضافي", "Extra turn"],
    youWin: ["فزت! وصلت قطعك الأربع", "You win! All four tokens are home"],
    cpuWin: ["فاز ونيس هذه المرة", "Wanees wins this time"],
    hint: ["تحتاج ٦ لإخراج قطعة من البيت. أوصل القطع الأربع إلى المنتصف قبل ونيس. الخانات المعلَّمة بنجمة آمنة.",
           "Roll a 6 to leave the yard. Bring all four tokens to the center before Wanees. Starred squares are safe."],
    you: ["أنت", "You"],
    cpu: ["ونيس", "Wanees"],
    diceMine: ["نردك", "Your dice"],
    diceHis: ["نرد ونيس", "Wanees's dice"],
    mic: ["تحدّث مع ونيس", "Talk to Wanees"],
    micOn: ["مستمع", "Listening"],
    listening: ["أستمع إليك… تكلّم بحرية وسأرد عندما تسكت.", "Listening… speak freely, I'll answer when you pause."],
    callEnded: ["انتهت المكالمة.", "Call ended."],
    speakingNow: ["ونيس يتكلم…", "Wanees is speaking…"],
    reactions: ["تفاعلات", "Reactions"],
    noiseOn: ["إلغاء الضوضاء: مُفعّل", "Noise suppression: on"],
    noiseOff: ["إلغاء الضوضاء: متوقف", "Noise suppression: off"],
    noiseHint: ["مُفعّل = استماع أدق في الضوضاء (طلب إضافي لكل جملة). متوقف = استماع أسرع وأوفر.",
                "On = steadier listening in noise (one extra request per sentence). Off = faster and cheaper."],
    arFallback: ["معلش، مخدتش بالي. قول تاني؟", "Sorry, I missed that. Say it again?"],
    chat: ["المحادثة", "Conversation"],
    chatEmpty: ["لا توجد رسائل بعد. اكتب أو تحدّث وسنبدأ.", "No messages yet. Type or talk and we'll start."],
    modeVoice: ["صوت", "Voice"],
    modeText: ["كتابة", "Text"],
    modeHint: ["وضع الرد", "Reply mode"],
    textPh: ["اكتب…", "Type…"],
    send: ["إرسال", "Send"],
    speedTitle: ["سرعة آخر رد", "Last reply timing"],
    speedNone: ["لا يوجد قياس بعد. تحدّث أو اكتب مرة وسيظهر هنا.", "No reading yet. Talk or type once and it will show here."],
    speedTr: ["تحويل الكلام {v} ث", "speech {v}s"],
    speedFirst: ["أول كلمة {v} ث", "first word {v}s"],
    speedFull: ["الرد كامل {v} ث", "full reply {v}s"],
    speedTts: ["الصوت {v} ث", "voice {v}s"],
    speedFirstAudio: ["أول صوت {v} ث", "first audio {v}s"],
    speedCacheHit: ["الصوت من الكاش", "voice from cache"],
    speedCacheMiss: ["الصوت جديد", "voice fresh"],
    speedStream: ["البث {v} جزء", "stream {v} chunk(s)"],
    speedHeard: ["سمع: {t}", "heard: {t}"],
    pingBtn: ["قياس الصوت", "Test voice"],
    pingBusy: ["جارٍ اختبار الصوت…", "Testing voice…"],
    pingFmt: ["أول بايت {a} ث · الصوت كامل {b} ث · {c}", "first byte {a}s · full audio {b}s · {c}"],
    pingErr: ["فشل القياس. تحقّق من الاتصال أو من تسجيل الدخول.", "Test failed. Check the connection or your sign-in."],
    thinking: ["ونيس يفكّر…", "Wanees is thinking…"],
    heardNone: ["لم أسمعك، حاول مرة أخرى.", "Didn't catch you, try again."],
    voiceFail: ["مشكلة في الصوت، حاول مرة أخرى.", "Audio problem, try again."],
    tooShort: ["التسجيل قصير جدًا — تكلّم مدة أطول قليلًا.", "That was too short — hold on and speak a bit longer."],
    retryBtn: ["إعادة المحاولة", "Try again"],
    micDiagNone: ["لا يوجد تسجيل بعد.", "No recording yet."],
    dailyCapNote: ["سقف الصوت اليومي انتهى. حاول غدًا أو اكتب رسالتك نصًا.", "The daily voice limit is used up. Try tomorrow or type your message."],
    diagOn: ["مفعّل", "on"],
    diagOff: ["مقفول", "off"],
    micTestBtn: ["اختبار الميكروفون (٣ ث)", "Test mic (3s)"],
    micTestRec: ["جارٍ التسجيل ٣ ثوانٍ… تحدّث الآن. المستوى:", "Recording 3s… speak now. Level:"],
    micTestGot: ["الحجم {a} ك.ب · الأعلى {b}\nالمتوسط قبل التضخيم {q} · بعده {d}\nأول بايتات: {c}", "Size {a} KB · peak {b}\navg before gain {q} · after {d}\nfirst bytes: {c}"],
    micTestHeard: ["سمع الخادم: {t}", "Server heard: {t}"],
    micTestEmpty: ["أعاد الخادم نصًا فارغًا (استلم الملف لكن بلا كلام).", "Server returned empty text (got the file but no speech)."],
    micTestFail: ["رفض الخادم الملف (الرمز {c}).", "Server rejected the file (code {c})."],
    micDiagFmt: ["آخر تسجيل: {a} · {b} ك.ب · {c} ث\nالمتوسط قبل التضخيم {q} · بعده {d} · الأعلى {p}\nقيود الميكروفون: {f}\nأول بايتات: {e}", "Last recording: {a} · {b} KB · {c}s\navg before gain {q} · after {d} · peak {p}\nmic constraints: {f}\nfirst bytes: {e}"],
    noMic: ["هذا المتصفح لا يدعم التسجيل.", "This browser can't record audio."],
    micDenied: ["لم يُسمح باستخدام الميكروفون. اسمح به من إعدادات المتصفح.", "Microphone access was blocked. Allow it in the browser settings."],
    netErr: ["تعذّر الوصول الآن. تحقّق من الإنترنت وحاول مرة أخرى.", "Couldn't reach Wanees. Check your connection and try again."],
    noSession: ["المحادثة تحتاج حسابًا مرتبطًا. سجّل الدخول من الإعدادات.", "Talking needs a linked account. Sign in from Settings."],
    gear: ["الإعدادات", "Settings"],
    newGameBtn: ["لعبة جديدة", "New game"],
    playAgain: ["العب مرة أخرى", "Play again"],
    exitGame: ["خروج", "Exit"],
    audioHelp: ["مشاكل الصوت", "Audio problems"],
    logout: ["الخروج من اللعبة", "Exit the game"],
    close: ["إغلاق", "Close"],
    stickers: ["ملصقات", "Stickers"],
    report: ["بلاغ", "Report"],
    reportTitle: ["ما المشكلة؟", "What went wrong?"],
    reportPh: ["اكتب ما حدث…", "Describe what happened…"],
    reportSend: ["إرسال البلاغ", "Send report"],
    reportOk: ["وصل البلاغ. شكرًا لك.", "Report sent. Thank you."],
    reportErr: ["لم يصل البلاغ. حاول مرة أخرى.", "Couldn't send the report. Try again."],
    reportShort: ["اكتب البلاغ أولًا.", "Write the report first."],
    winTitle: ["لقد انتصرت", "You won"],
    loseTitle: ["لقد انهزمت", "You lost"],
    audioTitle: ["مشاكل الصوت", "Audio problems"],
    audioBody: [
      "١) اسمح للمتصفح باستخدام الميكروفون من إعدادات الموقع.\n" +
      "٢) افتح التطبيق من رابط https وليس من ملف.\n" +
      "٣) جرّب ترسل رسالة صوتية في المحادثة العادية — لو اشتغلت، الصوت سليم.\n" +
      "٤) لو الرد بيظهر مكتوبًا ولا تسمع صوتًا، اختر صوت الجهاز من إعدادات التطبيق.\n" +
      "٥) لو الميكروفون لا يعمل أصلًا، أغلق التطبيق وافتحه ثم اسمح بالإذن من جديد.",
      "1) Allow the browser to use the microphone in the site settings.\n" +
      "2) Open the app over https, not from a file.\n" +
      "3) Try a voice message in the normal chat — if that works, audio is fine.\n" +
      "4) If replies appear as text but you hear nothing, pick the device voice in the app settings.\n" +
      "5) If the microphone doesn't work at all, close and reopen the app and allow the permission again."
    ],
    youSaid: ["قلت: ", "You: "],
    waneesSaid: ["ونيس: ", "Wanees: "]
  };

  var lang = "ar";

  function readLang() {
    try {
      if (root.WaneesI18n && root.WaneesI18n.getLang) {
        lang = root.WaneesI18n.getLang() === "en" ? "en" : "ar";
        return;
      }
    } catch (e) {}
    try {
      lang = localStorage.getItem("wanees_lang") === "en" ? "en" : "ar";
    } catch (e2) { lang = "ar"; }
  }

  function T(key) {
    var v = STR[key];
    if (!v) return key;
    return lang === "en" ? v[1] : v[0];
  }

  function num(n) {
    if (lang !== "ar") return String(n);
    return String(n).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[+d]; });
  }

  /* ==========================================================
     ٤) الشاشة والرسم
     ========================================================== */

  var S = null;            /* الحالة الحالية */
  var gen = 0;             /* جيل اللعبة: أي كول باك من جيل قديم بيتجاهل */
  function stale(g) { return g !== gen; }
  var busy = false;        /* حركة أو رمية جارية */
  var pending = null;      /* حركات متاحة مستنية اختيار اللاعب */
  var anim = {};           /* مواقع مؤقتة وقت الحركة */
  var lastRoll = { p: 0, c: 0 };  /* آخر رقم ظهر على كل نرد */
  var els = {};
  var built = false;
  var tokenEls = [];
  var STORE = "wanees_ludo_v2";

  function el(tag, cls, html) {
    var d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }

  function pct(v) { return (v / 15 * 100) + "%"; }

  function place(node, x, y) {
    node.style.left = pct(x);
    node.style.top = pct(y);
    node.style.width = pct(1);
    node.style.height = pct(1);
  }

  function inYard(x, y) {
    return (x < 6 && y < 6) || (x > 8 && y < 6) || (x < 6 && y > 8) || (x > 8 && y > 8);
  }
  function inCenter(x, y) { return x >= 6 && x <= 8 && y >= 6 && y <= 8; }

  var TRACK_AT = (function () {
    var m = {}, i;
    for (i = 0; i < TRACK.length; i++) m[TRACK[i][0] + "," + TRACK[i][1]] = i;
    return m;
  })();

  function homeOwnerAt(x, y) {
    var k, i;
    for (k in P) if (P.hasOwnProperty(k)) {
      for (i = 0; i < P[k].home.length; i++) {
        if (P[k].home[i][0] === x && P[k].home[i][1] === y) return k;
      }
    }
    return null;
  }

  function startOwnerAt(index) {
    var k;
    for (k in P) if (P.hasOwnProperty(k) && P[k].start === index) return k;
    return null;
  }

  function buildBoard() {
    var cells = els.cells, x, y, k;

    /* البيوت الأربعة: بيتين بيلعبوا + بيتين فاضيين مرسومين زي البيوت الحقيقية */
    var HOMES = [];
    for (k in P) if (P.hasOwnProperty(k) && ACTIVE.indexOf(k) >= 0) HOMES.push({ pl: P[k], key: k, active: true });
    HOMES.push({ pl: { color: "#F3AD54", box: [0, 0], yard: [[2, 2], [4, 2], [2, 4], [4, 4]] }, key: "", active: false });
    HOMES.push({ pl: { color: "#F7F1E6", box: [9, 9], yard: [[11, 11], [13, 11], [11, 13], [13, 13]] }, key: "", active: false });
    for (var hi = 0; hi < HOMES.length; hi++) {
      var pl = HOMES[hi].pl;
      var active = HOMES[hi].active;
      var box = el("div", "ludo-yard " + (active ? ("yard-" + HOMES[hi].key) : "yard-off"));
      box.style.left = pct(pl.box[0]);
      box.style.top = pct(pl.box[1]);
      box.style.width = pct(6);
      box.style.height = pct(6);
      cells.appendChild(box);

      /* دوائر مكان القطع في البيت */
      var i;
      for (i = 0; i < 4; i++) {
        var slot = el("span", "ludo-slot");
        slot.style.left = pct(pl.yard[i][0]);
        slot.style.top = pct(pl.yard[i][1]);
        slot.style.width = pct(1.15);
        slot.style.height = pct(1.15);
        if (!active) slot.classList.add("off");
        cells.appendChild(slot);
      }
    }

    /* خانات المسار وخانات البيت */
    for (y = 0; y < 15; y++) {
      for (x = 0; x < 15; x++) {
        if (inYard(x, y) || inCenter(x, y)) continue;
        var d = el("div", "ludo-cell");
        var ti = TRACK_AT[x + "," + y];
        if (ti !== undefined) {
          if (SAFE[ti]) {
            d.className += " safe";
            var own = startOwnerAt(ti);
            if (own && ACTIVE.indexOf(own) >= 0) d.className += " safe-" + own;
          }
        } else {
          var owner = homeOwnerAt(x, y);
          if (owner && ACTIVE.indexOf(owner) >= 0) d.className += " lane lane-" + owner;
        }
        place(d, x, y);
        cells.appendChild(d);
      }
    }

    /* المنتصف: أربع مثلثات */
    var center = els.center;
    ["p", "g", "b", "c"].forEach(function (key) {
      var tri = el("span", "ludo-tri tri-" + key);
      if (ACTIVE.indexOf(key) < 0) tri.className += " off";
      center.appendChild(tri);
    });

    /* القطع */
    var tk = els.tokens;
    ACTIVE.forEach(function (key) {
      for (var i = 0; i < 4; i++) {
        var t = el("div", "ludo-token");
        t.style.setProperty("--tok", P[key].color);
        t.setAttribute("data-player", key);
        t.setAttribute("data-i", String(i));
        (function (who, idx) {
          t.addEventListener("click", function (ev) {
            if (ev && ev.preventDefault) ev.preventDefault();
            onTokenTap(who, idx);
          });
        })(key, i);
        tk.appendChild(t);
        tokenEls.push({ player: key, i: i, node: t });
      }
    });
  }

  function hexA(hex, a) {
    var h = hex.replace("#", "");
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }

  function build() {
    if (built) return;
    built = true;

    var sec = el("section", "screen ludo");
    sec.id = "ludoScreen";
    sec.setAttribute("aria-hidden", "true");
    sec.setAttribute("data-no-i18n", "");
    sec.innerHTML =
      '<header class="screen-head">' +
        '<button class="icon-btn" id="ludoBack" type="button">' +
          '<svg class="ic-back" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>' +
        '</button>' +
        '<h2 id="ludoTitle">لودو</h2>' +
        '<button class="icon-btn" id="ludoGear" type="button">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<path d="M4 7h8M16 7h4M4 12h3M11 12h9M4 17h7M15 17h5"/>' +
            '<circle cx="14" cy="7" r="2"/>' +
            '<circle cx="9" cy="12" r="2"/>' +
            '<circle cx="13" cy="17" r="2"/>' +
          '</svg>' +
        '</button>' +
      '</header>' +
      '<div class="ludo-body">' +
        '<div class="ludo-inner">' +
          '<div class="ludo-top">' +
            '<p class="ludo-status" id="ludoStatus"></p>' +
          '</div>' +
          '<div class="ludo-panel ludo-panel-c" id="ludoPanelC">' +
            '<div class="ludo-bubble hidden" id="ludoBubbleC"></div>' +
            '<img class="ludo-face" id="ludoFaceC" alt="" draggable="false">' +
            '<div class="ludo-pinfo">' +
              '<b id="ludoNameC">ونيس</b>' +
              '<span id="ludoScoreC">٠/٤</span>' +
            '</div>' +
            '<button class="ludo-report" id="ludoReportBtn" type="button">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                '<path d="M6 21V4"/><path d="M6 4h11l-2.2 3.5L17 11H6"/>' +
              '</svg>' +
              '<span>بلاغ</span>' +
            '</button>' +
            '<button class="ludo-dice turn-c locked" id="ludoDiceC" type="button" disabled>' +
              cubeHTML("ludoCubeC") +
              '<span class="ludo-q" id="ludoQC">؟</span>' +
            '</button>' +
          '</div>' +
          '<div class="ludo-board" id="ludoBoard">' +
            '<div class="ludo-cells" id="ludoCells"></div>' +
            '<div class="ludo-center" id="ludoCenter"></div>' +
            '<div class="ludo-tokens" id="ludoTokens"></div>' +
            '<div class="ludo-over hidden" id="ludoOver">' +
              '<div class="ludo-crown" id="ludoCrown">' +
                '<svg viewBox="0 0 64 44" aria-hidden="true">' +
                  '<path d="M4 40h56l-5-26-13 10L32 4 22 24 9 14z" fill="url(#ludoCrownGrad)" stroke="#C98A2E" stroke-width="2" stroke-linejoin="round"/>' +
                  '<defs><linearGradient id="ludoCrownGrad" x1="0" y1="0" x2="0" y2="1">' +
                    '<stop offset="0" stop-color="#FFE1A8"/><stop offset="1" stop-color="#E8A445"/>' +
                  '</linearGradient></defs>' +
                '</svg>' +
              '</div>' +
              '<div class="ludo-ribbon"><span id="ludoOverText"></span></div>' +
              '<div class="ludo-ranks">' +
                '<div class="ludo-rank gold">' +
                  '<b class="ludo-rank-pos">١</b>' +
                  '<img class="ludo-rank-face" id="ludoRankFace1" alt="">' +
                  '<span class="ludo-rank-name" id="ludoRankName1"></span>' +
                  '<span class="ludo-rank-score" id="ludoRankScore1"></span>' +
                '</div>' +
                '<div class="ludo-rank teal">' +
                  '<b class="ludo-rank-pos">٢</b>' +
                  '<img class="ludo-rank-face" id="ludoRankFace2" alt="">' +
                  '<span class="ludo-rank-name" id="ludoRankName2"></span>' +
                  '<span class="ludo-rank-score" id="ludoRankScore2"></span>' +
                '</div>' +
              '</div>' +
              '<p class="ludo-over-sub" id="ludoOverSub"></p>' +
              '<button class="ludo-btn" id="ludoOverNew" type="button">العب مرة أخرى</button>' +
              '<button class="ludo-btn ghost" id="ludoOverExit" type="button">خروج</button>' +
            '</div>' +
          '</div>' +
          '<div class="ludo-panel ludo-panel-p" id="ludoPanelP">' +
            '<div class="ludo-bubble hidden" id="ludoBubbleP"></div>' +
            '<img class="ludo-face" id="ludoFaceP" alt="" draggable="false">' +
            '<div class="ludo-pinfo">' +
              '<b id="ludoNameP">أنت</b>' +
              '<span id="ludoScoreP">٠/٤</span>' +
            '</div>' +
            '<button class="ludo-dice" id="ludoDiceP" type="button">' +
              cubeHTML("ludoCubeP") +
              '<span class="ludo-q" id="ludoQP">؟</span>' +
            '</button>' +
          '</div>' +
          '<div class="ludo-bottom" id="ludoBottom">' +
            '<div class="ludo-compose" id="ludoCompose">' +
              '<input class="ludo-text-in" id="ludoTextIn" type="text" maxlength="200" autocomplete="off" enterkeyhint="send">' +
              '<button class="ludo-send" id="ludoSendBtn" type="button">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                  '<path d="M4 12h13"/><path d="m12 6 6 6-6 6"/>' +
                '</svg>' +
              '</button>' +
              '<button class="ludo-mode" id="ludoModeBtn" type="button"></button>' +
            '</div>' +
          '</div>' +
            '<div class="ludo-actions">' +
              '<button class="ludo-fab ludo-mic" id="ludoMic" type="button">' +
                '<i class="ludo-dot" aria-hidden="true"></i>' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                  '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3"/>' +
                '</svg>' +
                '<span class="ludo-mic-txt" id="ludoMicTxt">مستمع</span>' +
              '</button>' +
              '<button class="ludo-fab" id="ludoEmojiBtn" type="button">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                  '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1" fill="currentColor" stroke="none"/>' +
                '</svg>' +
              '</button>' +
              '<button class="ludo-fab" id="ludoChatBtn" type="button">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                  '<path d="M20 12a7.5 7.5 0 0 1-11 6.6L4.5 20l1.4-4.2A7.5 7.5 0 1 1 20 12z"/>' +
                '</svg>' +
              '</button>' +
            '</div>' +
          '<div class="ludo-float hidden" id="ludoEmojiPanel">' +
            '<div class="ludo-float-head">' +
              '<div class="ludo-tabs">' +
                '<button class="ludo-tab on" id="ludoTabReact" type="button">تفاعلات</button>' +
                '<button class="ludo-tab" id="ludoTabStick" type="button">ملصقات</button>' +
              '</div>' +
              '<button class="ludo-float-x" id="ludoFloatClose" type="button" aria-label="إغلاق">×</button>' +
            '</div>' +
            '<div class="ludo-react-grid" id="ludoReactRow"></div>' +
            '<div class="ludo-sticker-grid hidden" id="ludoStickerGrid"></div>' +
          '</div>' +
          '<p class="ludo-hint" id="ludoHint"></p>' +
          '<button class="ludo-retry hidden" id="ludoRetryBtn" type="button">إعادة المحاولة</button>' +
          '<p class="ludo-say hidden" id="ludoSay"></p>' +
        '</div>' +
      '</div>' +
      '<div class="ludo-sheet hidden" id="ludoSheet">' +
        '<div class="ludo-sheet-card">' +
          '<h3 id="ludoSheetTitle">الإعدادات</h3>' +
          '<button class="ludo-sheet-btn" id="ludoNewBtn" type="button">لعبة جديدة</button>' +
          '<button class="ludo-sheet-btn" id="ludoNoiseBtn" type="button">إلغاء الضوضاء</button>' +
          '<p class="ludo-noise-hint" id="ludoNoiseHint"></p>' +
          '<p class="ludo-sheet-sub" id="ludoSpeedTitle">سرعة آخر رد</p>' +
          '<p class="ludo-speed" id="ludoSpeed"></p>' +
          '<button class="ludo-sheet-btn" id="ludoPingBtn" type="button">قياس الصوت</button>' +
          '<p class="ludo-speed" id="ludoMicDiag"></p>' +
          '<button class="ludo-sheet-btn" id="ludoMicTestBtn" type="button">اختبار الميكروفون (٣ ث)</button>' +
          '<p class="ludo-speed" id="ludoMicTestMsg"></p>' +
          '<button class="ludo-sheet-btn" id="ludoAudioBtn2" type="button">مشاكل الصوت</button>' +
          '<button class="ludo-sheet-btn danger" id="ludoLogoutBtn" type="button">الخروج من اللعبة</button>' +
          '<button class="ludo-sheet-btn ghost" id="ludoSheetClose" type="button">إغلاق</button>' +
        '</div>' +
      '</div>' +
      '<div class="ludo-sheet ludo-chat-sheet hidden" id="ludoChatSheet">' +
        '<div class="ludo-chat-card">' +
          '<div class="ludo-chat-head">' +
            '<h3 id="ludoChatTitle">المحادثة</h3>' +
            '<button class="ludo-chat-x" id="ludoChatClose" type="button" aria-label="إغلاق">×</button>' +
          '</div>' +
          '<div class="ludo-chat-list" id="ludoChatList"></div>' +
          '<div class="ludo-chat-slot" id="ludoChatSlot"></div>' +
        '</div>' +
      '</div>' +
      '<div class="ludo-sheet hidden" id="ludoAudioSheet">' +
        '<div class="ludo-sheet-card">' +
          '<h3 id="ludoAudioTitle">مشاكل الصوت</h3>' +
          '<p class="ludo-audio-body" id="ludoAudioBody"></p>' +
          '<button class="ludo-sheet-btn ghost" id="ludoAudioClose" type="button">إغلاق</button>' +
        '</div>' +
      '</div>' +
      '<div class="ludo-sheet hidden" id="ludoReportSheet">' +
        '<div class="ludo-sheet-card">' +
          '<h3 id="ludoReportTitle">ما المشكلة؟</h3>' +
          '<textarea class="ludo-report-box" id="ludoReportBox" rows="4" maxlength="800"></textarea>' +
          '<p class="ludo-report-msg" id="ludoReportMsg"></p>' +
          '<button class="ludo-sheet-btn" id="ludoReportSend" type="button">إرسال البلاغ</button>' +
          '<button class="ludo-sheet-btn ghost" id="ludoReportClose" type="button">إغلاق</button>' +
        '</div>' +
      '</div>' +
      '</div>';

    document.body.appendChild(sec);

    els.sec = sec;
    els.cells = sec.querySelector("#ludoCells");
    els.center = sec.querySelector("#ludoCenter");
    els.tokens = sec.querySelector("#ludoTokens");
    els.board = sec.querySelector("#ludoBoard");
    els.diceP = sec.querySelector("#ludoDiceP");
    els.diceC = sec.querySelector("#ludoDiceC");
    els.cubeP = sec.querySelector("#ludoCubeP");
    els.cubeC = sec.querySelector("#ludoCubeC");
    els.pipsC = sec.querySelector("#ludoPipsC");
    els.qP = sec.querySelector("#ludoQP");
    els.qC = sec.querySelector("#ludoQC");
    els.capP = sec.querySelector("#ludoCapP");
    els.capC = sec.querySelector("#ludoCapC");
    els.mic = sec.querySelector("#ludoMic");
    els.micTxt = sec.querySelector("#ludoMicTxt");
    els.textIn = sec.querySelector("#ludoTextIn");
    els.compose = sec.querySelector("#ludoCompose");
    els.bottom = sec.querySelector("#ludoBottom");
    els.chatBtn = sec.querySelector("#ludoChatBtn");
    els.emojiBtn = sec.querySelector("#ludoEmojiBtn");
    els.emojiPanel = sec.querySelector("#ludoEmojiPanel");
    els.floatClose = sec.querySelector("#ludoFloatClose");
    els.tabReact = sec.querySelector("#ludoTabReact");
    els.tabStick = sec.querySelector("#ludoTabStick");
    els.chatSheet = sec.querySelector("#ludoChatSheet");
    els.chatList = sec.querySelector("#ludoChatList");
    els.chatSlot = sec.querySelector("#ludoChatSlot");
    els.chatClose = sec.querySelector("#ludoChatClose");
    els.chatTitle = sec.querySelector("#ludoChatTitle");
    els.sendBtn = sec.querySelector("#ludoSendBtn");
    els.modeBtn = sec.querySelector("#ludoModeBtn");
    if (els.modeBtn) { els.modeBtn.hidden = true; els.modeBtn.style.display = "none"; }
    els.speed = sec.querySelector("#ludoSpeed");
    els.speedTitle = sec.querySelector("#ludoSpeedTitle");
    els.pingBtn = sec.querySelector("#ludoPingBtn");
    els.micDiag = sec.querySelector("#ludoMicDiag");
    els.micTestBtn = sec.querySelector("#ludoMicTestBtn");
    els.micTestMsg = sec.querySelector("#ludoMicTestMsg");
    els.say = sec.querySelector("#ludoSay");
    els.retryBtn = sec.querySelector("#ludoRetryBtn");
    els.panelP = sec.querySelector("#ludoPanelP");
    els.panelC = sec.querySelector("#ludoPanelC");
    els.bubbleP = sec.querySelector("#ludoBubbleP");
    els.bubbleC = sec.querySelector("#ludoBubbleC");
    els.faceP = sec.querySelector("#ludoFaceP");
    els.faceC = sec.querySelector("#ludoFaceC");
    els.noiseBtn = sec.querySelector("#ludoNoiseBtn");
    els.noiseHint = sec.querySelector("#ludoNoiseHint");
    els.reactRow = sec.querySelector("#ludoReactRow");
    loadWear();
    els.nameP = sec.querySelector("#ludoNameP");
    els.nameC = sec.querySelector("#ludoNameC");
    els.bodyEl = sec.querySelector(".ludo-body");
    els.status = sec.querySelector("#ludoStatus");
    els.hint = sec.querySelector("#ludoHint");
    els.scoreP = sec.querySelector("#ludoScoreP");
    els.scoreC = sec.querySelector("#ludoScoreC");
    els.over = sec.querySelector("#ludoOver");
    els.overText = sec.querySelector("#ludoOverText");
    els.overSub = sec.querySelector("#ludoOverSub");
    els.rankFace1 = sec.querySelector("#ludoRankFace1");
    els.rankFace2 = sec.querySelector("#ludoRankFace2");
    els.rankName1 = sec.querySelector("#ludoRankName1");
    els.rankName2 = sec.querySelector("#ludoRankName2");
    els.rankScore1 = sec.querySelector("#ludoRankScore1");
    els.rankScore2 = sec.querySelector("#ludoRankScore2");
    els.crown = sec.querySelector("#ludoCrown");
    els.overNew = sec.querySelector("#ludoOverNew");
    els.overExit = sec.querySelector("#ludoOverExit");
    els.title = sec.querySelector("#ludoTitle");
    els.back = sec.querySelector("#ludoBack");
    els.gear = sec.querySelector("#ludoGear");
    els.sheet = sec.querySelector("#ludoSheet");
    els.sheetTitle = sec.querySelector("#ludoSheetTitle");
    els.newBtn = sec.querySelector("#ludoNewBtn");
    els.audioBtn2 = sec.querySelector("#ludoAudioBtn2");
    els.audioSheet = sec.querySelector("#ludoAudioSheet");
    els.audioTitle = sec.querySelector("#ludoAudioTitle");
    els.audioBody = sec.querySelector("#ludoAudioBody");
    els.audioClose = sec.querySelector("#ludoAudioClose");
    els.logoutBtn = sec.querySelector("#ludoLogoutBtn");
    els.sheetClose = sec.querySelector("#ludoSheetClose");
    els.reportBtn = sec.querySelector("#ludoReportBtn");
    els.reportSheet = sec.querySelector("#ludoReportSheet");
    els.reportTitle = sec.querySelector("#ludoReportTitle");
    els.reportBox = sec.querySelector("#ludoReportBox");
    els.reportMsg = sec.querySelector("#ludoReportMsg");
    els.reportSend = sec.querySelector("#ludoReportSend");
    els.reportClose = sec.querySelector("#ludoReportClose");
    els.stickerGrid = sec.querySelector("#ludoStickerGrid");

    loadSpeed();
    loadChat();
    buildBoard();
    paintProfiles();
    buildReactions();
    startWatchdog();

    els.back.addEventListener("click", close);
    els.gear.addEventListener("click", function () { openSheet("main"); });
    els.overNew.addEventListener("click", startNew);
    els.overExit.addEventListener("click", close);
    els.diceP.addEventListener("click", humanRoll);
    /* احتياطي: أي لمسة على خانة النرد أو البانل بترمي — عشان الضغطة
       اللي بتفلت من المكعب نفسه ماتقفلش الدور */
    if (els.panelP) {
      els.panelP.addEventListener("click", function (ev) {
        var t = ev.target;
        if (t && t.closest && t.closest("button")) return;
        humanRoll();
      });
    }
    /* لمسة على مقعد الخصم بتفتح التفاعلات — ترميها على مقعده */
    if (els.panelC) {
      els.panelC.addEventListener("click", function (ev) {
        var t = ev.target;
        if (t && t.closest && t.closest("button")) return;
        toggleEmoji("react");
      });
    }
    els.mic.addEventListener("click", toggleMic);
    els.sendBtn.addEventListener("click", sendTyped);
    els.modeBtn.addEventListener("click", toggleMode);
    els.chatBtn.addEventListener("click", function () { openSheet("chat"); });
    els.chatClose.addEventListener("click", closeSheets);
    els.pingBtn.addEventListener("click", measureTts);
    els.micTestBtn.addEventListener("click", testMic);
    els.retryBtn.addEventListener("click", function () { retryVoice(); });
    watchViewport();
    els.textIn.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); sendTyped(); }
    });
    /* لو الكيبورد فتح، نرفع الخانة لفوق عشان تفضل باينة */
    els.textIn.addEventListener("focus", function () {
      setTimeout(function () {
        try { els.textIn.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {}
      }, 280);
    });
    els.textIn.addEventListener("blur", function () {
      if (els.sec) els.sec.style.paddingBottom = "";
    });
    els.sheetClose.addEventListener("click", closeSheets);
    els.newBtn.addEventListener("click", function () { closeSheets(); startNew(); });
    els.audioBtn2.addEventListener("click", function () { openSheet("audio"); });
    els.audioClose.addEventListener("click", closeSheets);
    els.logoutBtn.addEventListener("click", doLogout);
    els.reportBtn.addEventListener("click", function () { openSheet("report"); });
    els.reportClose.addEventListener("click", closeSheets);
    els.reportSend.addEventListener("click", sendReport);
    els.emojiBtn.addEventListener("click", function () { toggleEmoji("react"); });
    els.floatClose.addEventListener("click", function () { closeEmoji(); });
    els.tabReact.addEventListener("click", function () { showEmojiTab("react"); });
    els.tabStick.addEventListener("click", function () { showEmojiTab("stick"); });
    els.noiseBtn.addEventListener("click", toggleNoise);
    els.stickerGrid.addEventListener("click", function (ev) {
      var cell = ev.target && ev.target.closest ? ev.target.closest("[data-sticker]") : null;
      if (!cell) return;
      saySticker(cell.getAttribute("data-sticker"));
    });
    if (!canTalk()) { els.mic.style.display = "none"; els.mic.setAttribute("aria-hidden", "true"); }
  }

  function refreshTexts() {
    if (!built) return;
    readLang();
    els.title.textContent = T("title");
    els.hint.textContent = T("hint");
    els.back.setAttribute("aria-label", T("back"));
    els.gear.setAttribute("aria-label", T("gear"));
    els.gear.setAttribute("title", T("gear"));
    els.diceP.setAttribute("aria-label", T("dice"));
    els.diceC.setAttribute("aria-label", T("diceHis"));
    if (els.mic) els.mic.setAttribute("aria-label", T("mic"));
    els.reportBtn.setAttribute("aria-label", T("report"));
    var rt = els.reportBtn.querySelector("span");
    if (rt) rt.textContent = T("report");
    els.overNew.textContent = T("playAgain");
    els.overExit.textContent = T("exitGame");
    els.sheetTitle.textContent = T("gear");
    els.newBtn.textContent = T("newGameBtn");
    paintNoise();
    paintMode();
    paintSpeed();
    if (els.tabReact) els.tabReact.textContent = T("reactions");
    if (els.tabStick) els.tabStick.textContent = T("stickers");
    if (els.emojiBtn) els.emojiBtn.setAttribute("aria-label", T("reactions"));
    if (els.chatTitle) els.chatTitle.textContent = T("chat");
    renderChat();
    if (els.speedTitle) els.speedTitle.textContent = T("speedTitle");
    if (els.pingBtn) els.pingBtn.textContent = T("pingBtn");
    if (els.micTestBtn) els.micTestBtn.textContent = T("micTestBtn");
    paintMicDiag();
    if (els.textIn) els.textIn.setAttribute("placeholder", T("textPh"));
    if (els.sendBtn) els.sendBtn.setAttribute("aria-label", T("send"));
    els.audioBtn2.textContent = T("audioHelp");
    els.audioTitle.textContent = T("audioTitle");
    els.audioBody.textContent = T("audioBody");
    els.audioClose.textContent = T("close");
    els.logoutBtn.textContent = T("logout");
    els.sheetClose.textContent = T("close");
    els.reportTitle.textContent = T("reportTitle");
    els.reportBox.setAttribute("placeholder", T("reportPh"));
    els.reportSend.textContent = T("reportSend");
    els.reportClose.textContent = T("close");
    if (els.qP) els.qP.textContent = lang === "en" ? "?" : "؟";
    if (els.qC) els.qC.textContent = lang === "en" ? "?" : "؟";
    paintProfiles();
    if (S) {
      renderScores();
      if (!S.winner) setStatus(statusKey());
      else paintOver();
      paintDiceState();
    }
  }

  /* ---------- الرسم ---------- */

  function renderTokens() {
    var groups = {}, list = [], k, i;

    for (k = 0; k < tokenEls.length; k++) {
      var te = tokenEls[k];
      var steps = anim[te.player + te.i] !== undefined ? anim[te.player + te.i] : S.tokens[te.player][te.i];
      var pos = posOf(te.player, steps, te.i);
      var key = steps <= YARD ? "y" + te.player + te.i
              : steps >= START ? "h" + te.player + te.i
              : "c" + Math.round(pos.x * 100) + "," + Math.round(pos.y * 100);
      if (!groups[key]) { groups[key] = { pos: pos, items: [], steps: steps }; list.push(key); }
      groups[key].items.push(te);
    }

    for (i = 0; i < list.length; i++) {
      var g = groups[list[i]], n = g.items.length, steps = g.steps;
      var spread = n === 1 ? 0 : (n === 2 ? 0.19 : (n === 3 ? 0.24 : 0.28));
      var scale = n === 1 ? 1 : (n === 2 ? 0.92 : (n === 3 ? 0.84 : 0.78));
      if (g.steps >= START) scale *= 0.78;
      for (var j = 0; j < n; j++) {
        var item = g.items[j];
        var off = n === 1 ? 0 : (-spread + (2 * spread) * (j / (n - 1)));
        var x = g.pos.x + off, y = g.pos.y + (n > 2 ? off * 0.45 : 0);
        item.node.style.left = (x / 15 * 100) + "%";
        item.node.style.top = (y / 15 * 100) + "%";
        item.node.style.transform = "translate(-50%,-50%) scale(" + scale + ")";
        item.node.style.zIndex = String(10 + j);
      }
    }
  }

  /* أوجه المكعب: كل وش ٩ خانات، والنقط بتظهر حسب الرقم */
  var DICE_FACES = [
    { cls: "f1", pips: [4] },
    { cls: "f2", pips: [0, 8] },
    { cls: "f3", pips: [0, 4, 8] },
    { cls: "f4", pips: [0, 2, 6, 8] },
    { cls: "f5", pips: [0, 2, 4, 6, 8] },
    { cls: "f6", pips: [0, 2, 3, 5, 6, 8] }
  ];
  /* زاوية دوران المكعب عشان الرقم يبان في الوش */
  var FACE_ROT = { 1: [0, 0], 2: [0, -90], 3: [0, 180], 4: [0, 90], 5: [-90, 0], 6: [90, 0] };
  var DIE_TILT_X = -11, DIE_TILT_Y = -13;
  var lastRot = { p: [DIE_TILT_X, DIE_TILT_Y], c: [DIE_TILT_X, DIE_TILT_Y] };

  function cubeHTML(id) {
    var out = '<span class="ludo-die3d"><span class="ludo-cube" id="' + id + '">', i, j;
    for (i = 0; i < DICE_FACES.length; i++) {
      out += '<span class="ludo-cf ' + DICE_FACES[i].cls + '">';
      for (j = 0; j < 9; j++) out += '<i class="ludo-pip' + (DICE_FACES[i].pips.indexOf(j) >= 0 ? "" : " off") + '"></i>';
      out += "</span>";
    }
    return out + "</span></span>";
  }

  var DICE_MAP = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8]
  };

  function renderDiceFor(who, v) {
    var cube = who === "p" ? els.cubeP : els.cubeC;
    var die = who === "p" ? els.diceP : els.diceC;
    if (!cube || !die) return;
    var rot = FACE_ROT[v] || [0, 0];
    var tx = DIE_TILT_X + rot[0], ty = DIE_TILT_Y + rot[1];
    var tf = "rotateX(" + tx + "deg) rotateY(" + ty + "deg)";
    if (cube.style.transform !== tf) {
      cube.style.transition = "none";
      cube.style.transform = tf;
      void cube.offsetWidth;
      cube.style.transition = "";
    }
    lastRot[who] = [tx, ty];
    cube.setAttribute("data-v", String(v || 1));
    die.classList.toggle("empty", !v);
    /* ٢٣٤: الرقم نفسه ظاهر وكبير — مش نقط صغيرة بس */
    try {
      var badge = die.querySelector(".ludo-dice-num");
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "ludo-dice-num";
        badge.setAttribute("aria-hidden", "true");
        die.appendChild(badge);
      }
      badge.textContent = v ? String(num(v)) : "";
      badge.classList.toggle("on", !!v);
    } catch (eDN) {}
  }

  function renderScores() {
    els.scoreP.textContent = num(countHome(S, "p")) + "/" + num(4);
    els.scoreC.textContent = num(countHome(S, "c")) + "/" + num(4);
  }

  function statusKey() { return ""; }

  /* صيغ متنوعة لكل رسالة نظامية — ممنوع نفس الجملة مرتين ورا بعض */
  var VAR = {
    yourTurn: ["دورك — اضغط النرد", "حان دورك، اضغط النرد", "دورك الآن، اضغط النرد", "النرد بانتظارك، اضغط", "تفضّل، اضغط النرد"],
    choose: ["اختر قطعة لتحريكها", "اختر القطعة التي تريد تحريكها", "اختر قطعة من قطعك", "أي قطعة تريد تحريكها؟", "اختر حركتك الآن"],
    autoYard: ["حرّكت قطعة من البيت", "أخرجت قطعة من البيت", "خرجت قطعة إلى اللوح", "حرّكت قطعة وأخرجتها", "قطعة غادرت البيت"],
    autoEat: ["حرّكت القطعة وأكلت قطعة", "أكلت قطعة من ونيس", "القطعة أكلت قطعة أخرى", "أكلت لك قطعة", "حرّكت وأكلت قطعة"],
    autoHome: ["حرّكت القطعة إلى المنتصف", "دخلت قطعة إلى المنتصف", "وصلت قطعة إلى المنتصف", "أدخلت قطعة إلى المنتصف", "قطعة بلغت المنتصف"],
    autoStep: ["حرّكت القطعة", "حرّكت قطعة خطوة واحدة", "تحرّكت قطعة إلى الأمام", "حرّكت قطعة على اللوح", "تقدّمت قطعة خطوة"],
    cpuTurn: ["دور ونيس", "يلعب ونيس الآن", "حان دور ونيس", "انتظر ونيس", "ونيس يرمي النرد"],
    noMove: ["لا توجد حركة ممكنة", "هذا الرقم لا يفيد", "لا توجد قطعة تستطيع التحرك", "الرقم لا يسمح بحركة", "لا يمكن تحريك أي قطعة"],
    extra: ["ألقيت ٦ — ترمي مرة أخرى", "ستة! دور إضافي", "٦ تعني رمية إضافية", "ستة، ارمِ مرة أخرى", "دور إضافي بفضل الستة"],
    listening: ["أستمع إليك… تكلّم بحرية", "أنا سامعك، اتكلم", "قول اللي في بالك", "مستمع لك", "اتفضل، بسمعك"],
    thinking: ["ونيس بيفكر…", "لحظة أفكر…", "بفكر في رد…", "سيبني أفكر شوية…", "همم، لحظة…"],
    speakingNow: ["ونيس يتكلم…", "ونيس بيرد عليك…", "بيتكلم…"],
    heardNothing: ["مسعتش حاجة، جرّب تاني", "مفيش صوت وصلني، جرّب تاني", "التسجيل طلع ساكت، اتكلم أعلى شوية", "مسعتش حاجة خالص — قرّب من المايك وجرب", "الصوت واطي أوي، جرّب تاني"],
    heardNone: ["مسعتكش يا صاحبي، قول تاني", "معلش، مسمعتش، كررها", "الصوت مقطع عندي، قول تاني", "إيه؟ مسعتكش، اعلي شوية", "معلش يا صاحبي، عيدها"],
    dailyCap: ["خلص سقف الصوت النهاردة. جرّب تاني بكرة، أو اكتب رسالتك نص.", "سقف الصوت خلص للنهاردة — اكتب رسالتك وأنا هرد عليك", "مش قادر أتكلم النهاردة (سقف الصوت خلص). نكتب؟", "سقف الصوت اليومي خلص، جرّب بكرة أو اكتب", "الرصيد الصوتي خلص للنهاردة — اكتب وأنا معاك"],
    voiceFail: ["في مشكلة في الصوت، جرّب تاني", "الصوت بيلخبط، جرّب كمان مرة", "حصلت مشكلة وأنا بسمعك، جرّب تاني", "مش عارف أسمع كويس، جرّب تاني", "في حاجة في الصوت، عيد"],
    tooShort: ["التسجيل قصير أوي — اتكلم شوية أطول", "لسه ماكملتش كلام — اتكلم أكتر", "مسمعتش غير حاجة صغيرة، اتكلم أطول", "اضغط واتكلم شوية أطول", "خد وقتك واتكلم جملة كاملة"],
    tooQuiet: ["صوتك واطي، قرّب المايك", "قرّب المايك شوية، صوتك واصل واطي", "مش سامعك كويس — قرّب المايك من بقك", "اتكلم أعلى شوية أو قرّب المايك", "الصوت واطي، قرّب المايك من بقك"],
    cpuWin: ["فاز ونيس هذه المرة", "خسرت هذه الجولة", "هذه المرة لونيس", "وصل ونيس أولًا", "خسارة، والجولة القادمة لك"]
  };
  var lastVar = {};

  function pick(key) {
    var list = VAR[key];
    if (!list || !list.length) return T(key);
    if (list.length === 1) return list[0];
    var i = Math.floor(Math.random() * list.length);
    if (i === lastVar[key]) i = (i + 1) % list.length;
    lastVar[key] = i;
    return list[i];
  }

  function setStatus(key) {
    els.status.textContent = typeof key === "string" ? pick(key) : String(key || "");
  }

  function renderAll() {
    renderTokens();
    renderScores();
    renderDiceFor("p", lastRoll.p);
    renderDiceFor("c", lastRoll.c);
    els.over.classList.add("hidden");
    setStatus(statusKey());
    paintDiceState();
  }

  function paintDiceState() {
    var mine = !S || S.turn === HUMAN;
    var live = !!(S && !S.winner);
    /* نرد صدام: هو اللي بيضغط عليه، وبيبقى شغال في دوره بس */
    var on = !!(live && S.turn === HUMAN && !busy && !pending);
    els.diceP.classList.toggle("ready", on);
    els.diceP.disabled = !on;
    /* نرد ونيس: مبيتضغطش خالص، بينوّر بس وقت دوره */
    els.diceC.disabled = true;
    els.diceC.classList.toggle("ready", !!(live && S.turn !== HUMAN));
    els.diceC.classList.toggle("locked", !(live && S.turn !== HUMAN));
    if (els.panelP) els.panelP.classList.toggle("on", live && mine);
    if (els.panelC) els.panelC.classList.toggle("on", live && !mine);
    /* قطع صدام بتنوّر لما يبقى دوره — من غير أي كلام */
    var lit = !!(live && S.turn === HUMAN && !busy);
    for (var ti = 0; ti < tokenEls.length; ti++) {
      if (tokenEls[ti].player === HUMAN) tokenEls[ti].node.classList.toggle("live", lit);
    }
  }

  function paintMovable(moves) {
    clearMovable();
    if (!moves) return;
    for (var i = 0; i < moves.length; i++) {
      var n = findToken(S.turn, moves[i].i);
      if (n) n.classList.add("can-move");
    }
  }

  function clearMovable() {
    for (var i = 0; i < tokenEls.length; i++) tokenEls[i].node.classList.remove("can-move");
  }

  function findToken(player, i) {
    for (var k = 0; k < tokenEls.length; k++) {
      if (tokenEls[k].player === player && tokenEls[k].i === i) return tokenEls[k].node;
    }
    return null;
  }

  /* ---------- الحركة والرمي ---------- */

  function wait(ms) {
    return new Promise(function (res) { setTimeout(res, ms); });
  }

  function rollAnim(who) {
    var g = gen;
    var die = who === "p" ? els.diceP : els.diceC;
    var cube = who === "p" ? els.cubeP : els.cubeC;
    if (!die) return Promise.resolve(1);
    /* النتيجة بتتحدد قبل اللف، فالمكعب بيهبط على الوش الصح بدل ما ينط عليه في الآخر */
    var v = 1 + Math.floor(Math.random() * 6);
    var rot = FACE_ROT[v] || [0, 0];
    var tx = DIE_TILT_X + rot[0], ty = DIE_TILT_Y + rot[1];
    die.classList.add("rolling");
    die.classList.remove("empty");
    if (cube) {
      var from = lastRot[who] || [DIE_TILT_X, DIE_TILT_Y];
      var dx = 720 + ((((tx - from[0]) % 360) + 360) % 360);
      var dy = 720 + ((((ty - from[1]) % 360) + 360) % 360);
      var endX = from[0] + dx, endY = from[1] + dy;
      cube.style.transition = "none";
      cube.style.transform = "rotateX(" + endX + "deg) rotateY(" + endY + "deg)";
      try {
        if (cube.animate) {
          cube.animate([
            { transform: "rotateX(" + from[0] + "deg) rotateY(" + from[1] + "deg) scale(1)" },
            { transform: "rotateX(" + (from[0] + dx * 0.55) + "deg) rotateY(" + (from[1] + dy * 0.55) + "deg) scale(1.07)", offset: 0.55 },
            { transform: "rotateX(" + endX + "deg) rotateY(" + endY + "deg) scale(1)" }
          ], { duration: 620, easing: "cubic-bezier(.35,.05,.4,1)" });
        }
      } catch (e) {}
    }
    return wait(620).then(function () {
      if (stale(g)) return 0;
      die.classList.remove("rolling");
      renderDiceFor(who, v);
      lastRoll[who] = v;
      return v;
    });
  }
  function animateMove(player, mv) {
    var g = gen;
    var key = player + mv.i;
    if (mv.from <= YARD) {
      anim[key] = 0;
      renderTokens();
      return wait(260).then(function () { if (!stale(g)) delete anim[key]; });
    }
    var chain = Promise.resolve(), s;
    for (s = mv.from + 1; s <= mv.to; s++) {
      (function (step) {
        chain = chain.then(function () {
          if (stale(g)) return;
          anim[key] = step;
          renderTokens();
          return wait(92);
        });
      })(s);
    }
    return chain.then(function () { if (!stale(g)) delete anim[key]; });
  }

  /* آخر سطر شرح للحركة التلقائية: بيفضل ظاهر شوية بدل ما يتغيّر فورًا */
  var note = null;

  function noteMove(key) {
    note = { key: key, at: Date.now() };
    setStatus(key);
  }

  /* رجوع الدور لصدام: لو فيه سطر شرح جديد بنسيبه ظاهر شوية */
  function backToHuman() {
    if (!S || S.winner || S.turn !== HUMAN) return;
    paintDiceState();
    var fresh = !!(note && (Date.now() - note.at) < 2400);
    note = null;
    if (fresh) {
      var g = gen;
      setTimeout(function () {
        if (stale(g)) return;
        if (S && !S.winner && S.turn === HUMAN && !busy && !pending) {
          if (els.status) els.status.textContent = "";
        }
      }, 1300);
      return;
    }
    if (els.status) els.status.textContent = "";
  }


  /* ---------- محرك الدور ----------
     كل خطوة ليها رقم (seq). أي كول باك بيرجع بعد ما الدور اتغيّر بيتجاهل
     نفسه، وأي استثناء جوه أي وعد بيمسك نفسه ويرجّع الدور لصاحبه. ومؤقت
     إنقاذ بيراقب: لو اللعبة قعدت مشغولة من غير تقدّم، بيفكّها. عشان كده
     مستحيل النرد يقفل والشاشة تفضل ساكتة. */

  var turnSeq = 0;      /* رقم الخطوة الحالية */
  var lastBeat = 0;     /* آخر لحظة حصل فيها تقدّم */
  var watch = 0;        /* مؤقت الإنقاذ */

  function beat() { lastBeat = Date.now(); }
  function alive(seq) { return seq === turnSeq && !!S && !S.winner; }

  function finish() {
    busy = false;
    pending = null;
    clearMovable();
    paintDiceState();
    paintOver();
    if (els.over) els.over.classList.remove("hidden");
    setStatus("");
    beat();
  }

  /* أي حاجة باظت: بنفكّ الحالة ونسلّم الدور لصاحبه — اللعبة ماتقفش أبدًا */
  function recover(seq, why) {
    if (seq !== undefined && seq !== turnSeq) return;
    turnSeq++;
    busy = false;
    pending = null;
    clearMovable();
    if (!S || S.winner) { paintDiceState(); return; }
    if (S.turn === HUMAN) backToHuman();
    else cpuTurn();
  }

  function startWatchdog() {
    if (watch) return;
    watch = setInterval(function () {
      if (!S || S.winner) return;
      if (!busy) return;
      if (Date.now() - lastBeat < 4200) return;
      /* الدور علّق — بنفكّه ونكمّل */
      turnSeq++;
      busy = false;
      pending = null;
      clearMovable();
      if (S.turn === HUMAN) backToHuman();
      else cpuTurn();
    }, 900);
  }

  function humanRoll() {
    if (!S || S.winner) return;
    if (busy || pending || S.turn !== HUMAN) return;
    var seq = ++turnSeq;
    busy = true;
    beat();
    paintDiceState();
    rollAnim("p").then(function (v) {
      if (!alive(seq)) return;
      beat();
      S.dice = v;
      var moves = legalMoves(S, HUMAN, v);

      if (!moves.length) {
        setStatus("noMove");
        return wait(900).then(function () {
          if (!alive(seq)) return;
          busy = false;
          beat();
          endTurn();
        });
      }

      /* حركة واحدة بس؟ مفيش اختيار أصلًا — بننفّذها.
         أكتر من واحدة؟ بننوّر القطع ونستنى لمسته. */
      if (moves.length === 1) {
        noteMove(noteKeyFor(S, HUMAN, moves[0]));
        return wait(240).then(function () {
          if (!alive(seq)) return;
          return doMove(moves[0], v, seq);
        });
      }
      pending = moves;
      paintMovable(moves);
      busy = false;            /* مستنيين لمسة — النرد مقفول بسبب pending مش busy */
      paintDiceState();
      setStatus("choose");
    }).catch(function () { recover(seq); });
  }

  /* اللاعب بيختار قطعته بنفسه */
  function onTokenTap(who, idx) {
    if (!S || S.winner || who !== HUMAN || S.turn !== HUMAN) return;
    if (busy || !pending || !pending.length) return;
    var mv = null, k;
    for (k = 0; k < pending.length; k++) {
      if (pending[k].i === idx) { mv = pending[k]; break; }
    }
    if (!mv) return;
    var v = S.dice;
    pending = null;
    clearMovable();
    busy = true;
    paintDiceState();
    noteMove(noteKeyFor(S, HUMAN, mv));
    doMove(mv, v, ++turnSeq);
  }

  function doMove(mv, roll, seq) {
    if (!S || !mv) return;
    if (seq === undefined) seq = ++turnSeq;
    var player = S.turn;
    busy = true;
    beat();
    return animateMove(player, mv).then(function () {
      if (!alive(seq)) return;
      beat();
      var r = applyMove(S, player, mv, roll);
      S = r.state;
      save();
      renderTokens();
      renderScores();

      if (S.winner) { finish(); return; }

      if (r.extra) {
        setStatus("extra");
        return wait(520).then(function () {
          if (!alive(seq)) return;
          busy = false;
          beat();
          if (S.turn === HUMAN) backToHuman();
          else cpuTurn();
        });
      }

      return wait(280).then(function () {
        if (!alive(seq)) return;
        busy = false;
        beat();
        endTurn();
      });
    }).catch(function () { recover(seq); });
  }

  function endTurn() {
    if (!S || S.winner) return;
    S.sixes = 0;
    S.turn = nextPlayer(S.turn);
    pending = null;
    clearMovable();
    save();
    beat();
    if (S.turn === HUMAN) {
      backToHuman();
    } else {
      cpuTurn();
    }
  }

  function cpuTurn() {
    if (!S || S.winner || S.turn === HUMAN) return;
    var seq = ++turnSeq;
    busy = true;
    beat();
    if (els.status) els.status.textContent = "";
    paintDiceState();
    wait(560).then(function () {
      if (!alive(seq)) return;
      beat();
      return rollAnim("c");
    }).then(function (v) {
      if (!alive(seq)) return;
      beat();
      S.dice = v;
      var moves = legalMoves(S, S.turn, v);
      if (!moves.length) {
        setStatus("noMove");
        return wait(760).then(function () {
          if (!alive(seq)) return;
          busy = false;
          beat();
          endTurn();
        });
      }
      var mv = pickMove(S, S.turn, v, moves);
      pending = moves;
      paintMovable(moves);
      return wait(460).then(function () {
        if (!alive(seq)) return;
        pending = null;
        clearMovable();
        return doMove(mv, v, seq);
      });
    }).catch(function () { recover(seq); });
  }

  /* ==========================================================
     المكالمة مع ونيس أثناء اللعب
     ------------------------------------------------------------
     استماع مستمر: SpeechRecognition لو المتصفح بيدعمه (مش بياخد
     مفتاح ولا جلسة، وبيقطّع الجُمل لوحده عند السكوت)، وإلا تسجيل
     بالجملة + كشف سكوت بالصوت. أول ما يسكت: بنبعت اللي قاله،
     ونيس يرد بصوته، وبعدها نرجع نسمع. الميوت بيوقف كل حاجة.
     ========================================================== */

  var TALK_SYS = [
    "أنت ونيس، بتلعب لودو مع صاحبك وبتكلمه بصوتك.",
    "اكتب بالعربية المصرية بالحروف العربية بس — ممنوع أي كلمة إنجليزية.",
    "رد واحد قصير جدًا: سطر واحد أقل من ١٨ كلمة، من غير إيموجي ولا تعداد.",
    "كل رد لازم يبقى جديد ومبني على آخر كلام صاحبه — ممنوع تكرر نفس جملتك السابقة.",
    "لو الكلام مش واضح من الدوشة، اطلب منه يكرر بهزار."
  ].join("\n");

  var NOISE_KEY = "wanees_ludo_noise";

  function noiseOn() {
    try { return localStorage.getItem(NOISE_KEY) !== "0"; } catch (e) { return true; }
  }

  function paintNoise() {
    if (els.noiseBtn) els.noiseBtn.textContent = noiseOn() ? T("noiseOn") : T("noiseOff");
    if (els.noiseHint) els.noiseHint.textContent = T("noiseHint");
  }

  function paintProfiles() {
    if (els.faceP) els.faceP.src = faceOf("p");
    if (els.faceC) els.faceC.src = faceOf("c");
    if (els.nameP) els.nameP.textContent = nameOf("p");
    if (els.nameC) els.nameC.textContent = nameOf("c");
    paintWear("p");
    paintWear("c");
  }

  /* ---------- المحادثة: سجل الرسايل ---------- */
  var CHAT_KEY = "wanees_ludo_chat";
  var chatLog = [];
  var chatHome = null;
  var chatPending = false;

  function loadChat() {
    try {
      var a = JSON.parse(localStorage.getItem(CHAT_KEY) || "[]");
      chatLog = Array.isArray(a) ? a.filter(function (m) { return m && m.t; }).slice(-80) : [];
    } catch (e) { chatLog = []; }
  }

  function saveChat() {
    try { localStorage.setItem(CHAT_KEY, JSON.stringify(chatLog.slice(-80))); } catch (e) {}
  }

  function hhmm(ts) {
    var d = new Date(ts || Date.now());
    var h = d.getHours(), m = d.getMinutes();
    var s = (h < 10 ? "0" + h : h) + ":" + (m < 10 ? "0" + m : m);
    return arDigits(s);
  }

  function pushChat(who, text) {
    var t = String(text || "").trim();
    if (!t) return;
    chatLog.push({ w: who === "c" ? "c" : "p", t: t.slice(0, 600), ts: Date.now() });
    if (chatLog.length > 80) chatLog = chatLog.slice(-80);
    saveChat();
    renderChat();
  }

  function renderChat() {
    if (!els.chatList) return;
    if (!chatLog.length && !chatPending) {
      els.chatList.innerHTML = '<p class="ludo-chat-empty">' + esc(T("chatEmpty")) + "</p>";
      return;
    }
    var html = "", i, m;
    for (i = 0; i < chatLog.length; i++) {
      m = chatLog[i];
      html += '<div class="ludo-msg ' + (m.w === "c" ? "them" : "me") + '">' +
        '<span class="ludo-msg-t">' + esc(m.t) + "</span>" +
        '<span class="ludo-msg-h">' + hhmm(m.ts) + "</span>" +
        "</div>";
    }
    if (chatPending) {
      html += '<div class="ludo-msg them pending"><span class="ludo-msg-t ludo-typing">' + esc(T("thinking")) + "</span></div>";
    }
    els.chatList.innerHTML = html;
    els.chatList.scrollTop = els.chatList.scrollHeight;
  }

  function dockCompose(where) {
    if (!els.compose) return;
    if (!chatHome) chatHome = { parent: els.compose.parentNode, next: els.compose.nextSibling };
    if (where === "chat") {
      if (els.chatSlot && els.compose.parentNode !== els.chatSlot) els.chatSlot.appendChild(els.compose);
    } else if (chatHome && chatHome.parent && els.compose.parentNode !== chatHome.parent) {
      chatHome.parent.insertBefore(els.compose, chatHome.next);
    }
  }

  /* اختبار المايك: بيسجل ٣ ث، بيوريك الحجم والهيدر، بيشغّلها لك تسمعها، وبعدين يبعتها للسيرفر */
  function testMic() {
    if (!els.micTestBtn) return;
    if (!navigator.mediaDevices || !root.MediaRecorder) {
      els.micTestMsg.textContent = T("noMic");
      return;
    }
    els.micTestBtn.disabled = true;
    els.micTestMsg.textContent = T("micTestRec");
    /* نفس إعدادات المسار الحقيقي بالظبط */
    var audio = { echoCancellation: false, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
    navigator.mediaDevices.getUserMedia({ audio: audio }).then(function (stream) {
      var chunks = [], peak = 0, timer = 0;
      var g = {};
      var boosted = buildGainGraph(g, stream);
      var recStream = boosted || stream;
      var sum = 0, n = 0, sumRaw = 0, nRaw = 0;
      try {
        if (g.analyser) {
          var buf = new Uint8Array(g.analyser.fftSize);
          var bufF = g.analyser.getFloatTimeDomainData ? new Float32Array(g.analyser.fftSize) : null;
          var bufRaw = g.analyserRaw ? new Uint8Array(g.analyserRaw.fftSize) : null;
          var bufRawF = (g.analyserRaw && g.analyserRaw.getFloatTimeDomainData) ? new Float32Array(g.analyserRaw.fftSize) : null;
          var tick = function () {
            try { var rms = rmsOf(g.analyser, bufF, buf); } catch (e) { return; }
            sum += rms; n++;
            if (g.analyserRaw) {
              sumRaw += rmsOf(g.analyserRaw, bufRawF, bufRaw); nRaw++;
            }
            peak = Math.max(peak, rms);
            if (els.micTestMsg) els.micTestMsg.textContent = T("micTestRec") + " " + arDigits(String(Math.round(peak * 1000) / 1000));
            timer = setTimeout(tick, 120);
          };
          tick();
        }
      } catch (e) {}

      var mime = "";
      ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].forEach(function (m) {
        if (!mime && root.MediaRecorder.isTypeSupported && root.MediaRecorder.isTypeSupported(m)) mime = m;
      });
      var rec;
      try { rec = new root.MediaRecorder(recStream, mime ? { mimeType: mime } : undefined); }
      catch (e2) { rec = new root.MediaRecorder(recStream); }
      rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
      rec.onstop = function () {
        clearTimeout(timer);
        try { if (g.ctx && g.ctx.state !== "closed") g.ctx.close(); } catch (e3) {}
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e4) {}
        try { if (g.dest && g.dest.stream) g.dest.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e9) {}
        var avg = n ? sum / n : 0, avgRaw = nRaw ? sumRaw / nRaw : 0;
        var blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        readHead(blob).then(function (head) {
          els.micTestMsg.textContent = T("micTestGot")
            .replace("{a}", arDigits(String(Math.round(blob.size / 1024))))
            .replace("{b}", arDigits(String(Math.round(peak * 1000) / 1000)))
            .replace("{d}", arDigits(String(Math.round(avg * 1000) / 1000)))
            .replace("{q}", arDigits(String(Math.round(avgRaw * 1000) / 1000)))
            .replace("{c}", (head.hex || "—") + (head.ok ? " ✓" : " ✗"));
          try {
            var url = URL.createObjectURL(blob);
            var el = new Audio();
            el.src = url;
            el.play().catch(function () {});
            setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e5) {} }, 8000);
          } catch (e6) {}
          var tr = transport();
          if (!tr || !blob.size) { els.micTestBtn.disabled = false; return; }
          tr.transcribe(blob).then(function (res) {
            var txt = String((res && res.text) || "").trim();
            els.micTestMsg.textContent += "\n" + (txt ? T("micTestHeard").replace("{t}", txt) : T("micTestEmpty"));
            els.micTestBtn.disabled = false;
          }).catch(function (err) {
            var cc = String((err && (err.code || err.status)) || "?");
            els.micTestMsg.textContent += "\n" + ((cc === "daily_cap" || cc === "voice_daily_cap") ? T("dailyCapNote") : T("micTestFail").replace("{c}", cc));
            els.micTestBtn.disabled = false;
          });
        });
      };
      try { rec.start(300); } catch (e7) {}
      setTimeout(function () { try { if (rec.state === "recording") rec.stop(); } catch (e8) {} }, 3000);
    }).catch(function () {
      els.micTestBtn.disabled = false;
      els.micTestMsg.textContent = T("micDenied");
    });
  }

  /* قياس من الجهاز: أول بايت صوت + زمن الصوت كامل (بيفيد الكاش فمش بيستهلك من السقف) */
  function measureTts() {
    if (!els.pingBtn) return;
    var tr = transport();
    var base = "", tok = "";
    try { base = (tr && tr.backend) ? tr.backend() : ""; } catch (e) {}
    try { var s = tr && tr.getSession ? tr.getSession() : null; tok = (s && s.token) || ""; } catch (e2) {}
    if (!base || !tok) { els.pingBtn.textContent = T("pingErr"); return; }
    var o = voiceOpts();
    var t0 = (root.performance && performance.now) ? performance.now() : Date.now();
    els.pingBtn.disabled = true;
    els.pingBtn.textContent = T("pingBusy");
    fetch(base + "/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
      body: JSON.stringify({ text: "أهلاً بيك", voice: o.gender === "f" ? "woman" : "man", dialect: o.dialect })
    }).then(function (r) {
      var t1 = (root.performance && performance.now) ? performance.now() : Date.now();
      var hit = String(r.headers.get("x-tts-cache") || "").toLowerCase() === "hit";
      var ct = String(r.headers.get("content-type") || "").toLowerCase();
      if (!r.ok || ct.indexOf("audio/") !== 0) throw new Error("tts " + r.status);
      return r.blob().then(function () {
        var t2 = (root.performance && performance.now) ? performance.now() : Date.now();
        els.pingBtn.disabled = false;
        els.pingBtn.textContent = T("pingFmt")
          .replace("{a}", arDigits(secs(t1 - t0)))
          .replace("{b}", arDigits(secs(t2 - t0)))
          .replace("{c}", hit ? T("speedCacheHit") : T("speedCacheMiss"));
      });
    }).catch(function () {
      els.pingBtn.disabled = false;
      els.pingBtn.textContent = T("pingErr");
    });
  }

  /* الكيبورد بيصغّر الشاشة على الموبايل — بنسيب مساحة تحته عشان الخانة تفضل ظاهرة */
  function watchViewport() {
    var vv = root.visualViewport;
    if (!vv || !els.sec) return;
    var apply = function () {
      var gap = Math.max(0, (root.innerHeight || 0) - vv.height - vv.offsetTop);
      var typing = document.activeElement === els.textIn;
      /* الشاشة ثابتة (مفيش سكرول)، فبنفتح السكرول بس وقت الكتابة
         عشان خانة الكتابة تفضل ظاهرة فوق الكيبورد */
      els.sec.style.paddingBottom = typing ? gap + "px" : "";
      if (els.bodyEl) els.bodyEl.classList.toggle("kb", typing && gap > 30);
      if (!typing) fitBoard();
    };
    try {
      vv.addEventListener("resize", apply);
      vv.addEventListener("scroll", apply);
      root.addEventListener("resize", function () { fitBoard(); });
      root.addEventListener("orientationchange", function () { setTimeout(fitBoard, 250); });
      els.textIn.addEventListener("focus", apply);
      els.textIn.addEventListener("blur", function () { setTimeout(apply, 60); });
    } catch (e) {}
  }

  /* ---------- وضع الرد: صوت أو كتابة ---------- */
  var MODE_KEY = "wanees_ludo_mode";

  /* ٢٣٥: صوت لودو متوقف افتراضيًا. اللاعب يتكلم، وونيس يرد كتابة.
     القدرة الصوتية كلها موجودة في الكود وترجع بتغيير هذا المفتاح فقط. */
  var LUDO_VOICE = false;

  function replyMode() {
    if (!LUDO_VOICE) return "text";
    try { return localStorage.getItem(MODE_KEY) === "text" ? "text" : "voice"; } catch (e) { return "voice"; }
  }

  function paintMode() {
    if (!els.modeBtn) return;
    /* ٢٣٥: زرار «يكتب / يتكلم» اتشال من الواجهة. التبديل نفسه لسه موجود في الكود. */
    els.modeBtn.hidden = true;
    els.modeBtn.style.display = "none";
    els.modeBtn.setAttribute("aria-hidden", "true");
    var text = replyMode() === "text";
    els.modeBtn.textContent = text ? T("modeText") : T("modeVoice");
    els.modeBtn.classList.toggle("text", text);
    els.modeBtn.setAttribute("aria-label", T("modeHint") + ": " + (text ? T("modeText") : T("modeVoice")));
  }

  function toggleMode() {
    try { localStorage.setItem(MODE_KEY, replyMode() === "text" ? "voice" : "text"); } catch (e) {}
    paintMode();
    if (replyMode() === "text") {
      try { var tr = transport(); if (tr && tr.stopSpeaking) tr.stopSpeaking(); } catch (e2) {}
    }
  }

  function sendTyped() {
    if (!els.textIn) return;
    var v = String(els.textIn.value || "").trim();
    if (!v) return;
    els.textIn.value = "";
    try { els.textIn.blur(); } catch (e) {}
    pushChat("p", v);
    liveReply(v, true);
  }

  /* ---------- قياس السرعة: تحويل / أول كلمة / الرد كامل / الصوت ---------- */
  var SPEED_KEY = "wanees_ludo_speed";
  var speed = { tr: 0, first: 0, full: 0, tts: 0, at: 0 };

  function loadSpeed() {
    try {
      var o = JSON.parse(localStorage.getItem(SPEED_KEY) || "{}") || {};
      speed = { tr: o.tr || 0, first: o.first || 0, full: o.full || 0, tts: o.tts || 0, at: o.at || 0,
                deltas: o.deltas || 0, mode: o.mode || "voice", firstAudio: o.firstAudio || 0, cache: o.cache || "",
                lastText: o.lastText || "" };
    } catch (e) {}
  }

  function saveSpeed() {
    speed.at = Date.now();
    try { localStorage.setItem(SPEED_KEY, JSON.stringify(speed)); } catch (e) {}
    paintSpeed();
  }

  function arDigits(s) {
    if (lang === "en") return s;
    var map = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
    return String(s).replace(/[0-9]/g, function (d) { return map[+d]; }).replace(/\./g, "٫");
  }

  function secs(ms) { return (Math.round(ms / 100) / 10).toString(); }

  function paintSpeed() {
    if (!els.speed) return;
    if (!speed.at) { els.speed.textContent = T("speedNone"); return; }
    var parts = [];
    if (speed.tr) parts.push(T("speedTr").replace("{v}", arDigits(secs(speed.tr))));
    if (speed.first) parts.push(T("speedFirst").replace("{v}", arDigits(secs(speed.first))));
    if (speed.full) parts.push(T("speedFull").replace("{v}", arDigits(secs(speed.full))));
    if (speed.firstAudio && speed.mode !== "text") parts.push(T("speedFirstAudio").replace("{v}", arDigits(secs(speed.firstAudio))));
    if (speed.tts && speed.mode !== "text") parts.push(T("speedTts").replace("{v}", arDigits(secs(speed.tts))));
    if (speed.cache && speed.mode !== "text") parts.push(speed.cache === "hit" ? T("speedCacheHit") : T("speedCacheMiss"));
    if (speed.deltas) parts.push(T("speedStream").replace("{v}", arDigits(String(speed.deltas))));
    if (speed.lastText) parts.push(T("speedHeard").replace("{t}", speed.lastText));
    els.speed.textContent = parts.length ? parts.join(" · ") : T("speedNone");
  }

  function toggleNoise() {
    try { localStorage.setItem(NOISE_KEY, noiseOn() ? "0" : "1"); } catch (e) {}
    paintNoise();
    if (call.on) { stopCall(); startCall(); }
  }

  /* ---------- التفاعلات ---------- */
  /* تفاعلات مرسومة بإيدنا (SVG) — مش إيموجي واتساب */
  var PROPS = [
    /* الشبشب — اللي صدام طلبه بالاسم */
    { id: "slipper", splat: "", svg:
      '<svg viewBox="0 0 32 32" aria-hidden="true">' +
        '<path d="M8.4 27.6c-2.6-1-3.9-4.6-2.6-8.9l2-6.6c1-3.4 3.3-5.6 6.6-6.1 4.2-.7 8.2 1.1 9.6 4.2 1.5 3.3-.4 6.2-4 7.6-2.4.9-4 1.6-5.3 3.1-1.8 2-3.3 5.2-6.3 6.7z" fill="#C94B3A" stroke="#7E2A1E" stroke-width="1.2" stroke-linejoin="round"/>' +
        '<path d="M10.2 22.8c2.2-.6 3.9-1.5 5.4-3.1 1.4-1.5 2.9-2.2 4.9-2.9" fill="none" stroke="#F08C6E" stroke-width="1.5" stroke-linecap="round" opacity=".85"/>' +
        '<path d="M13.6 13.9 17 18.6l4.9-2.1" fill="none" stroke="#F3AD54" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="17" cy="18.6" r="1.5" fill="#F3AD54"/>' +
        '<path d="M6.6 25.4c1.6 1.9 3.6 2.7 5.9 2.6" fill="none" stroke="#5E1E15" stroke-width="1.2" stroke-linecap="round" opacity=".7"/>' +
      "</svg>" },
    { id: "rose", splat: "", svg:
      '<svg viewBox="0 0 32 32" aria-hidden="true">' +
        '<path d="M16 27.5v-9.2" stroke="#4E9B4A" stroke-width="2.1" stroke-linecap="round"/>' +
        '<path d="M16.4 22.4c2.4-.6 3.4-2 3.6-3.4-2 .2-3.2 1.2-3.6 3.4z" fill="#4E9B4A"/>' +
        '<path d="M16 20.4c-3.7 0-6.2-2.3-6.2-5.6 0-3.7 3.1-6.4 6.2-6.4s6.2 2.7 6.2 6.4c0 3.3-2.5 5.6-6.2 5.6z" fill="#D6403C"/>' +
        '<path d="M12.9 13.9c1.5-1.5 4.7-1.5 6.2 0" stroke="#F07A78" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
        '<path d="M13.5 17.1c1.3-1.1 3.7-1.1 5 0" stroke="#F07A78" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
      "</svg>" },
    { id: "tomato", splat: "rgba(198,40,40,.85)", svg:
      '<svg viewBox="0 0 32 32" aria-hidden="true">' +
        '<circle cx="16" cy="18.4" r="9.2" fill="#D6342F"/>' +
        '<circle cx="12.4" cy="15" r="3" fill="#E8544E" opacity=".75"/>' +
        '<path d="M16 9.6l-3.6-2.2 1.7 3.3-3.7.5 3.1 2-1.7 2.9 4.2-1.2 4.2 1.2-1.7-2.9 3.1-2-3.7-.5 1.7-3.3z" fill="#4E9B4A"/>' +
      "</svg>" },
    /* تصفيق */
    { id: "clap", splat: "", svg:
      '<svg viewBox="0 0 32 32" aria-hidden="true">' +
        '<path d="M9.6 24.8c-2.3-.8-3.7-3-3.2-5.6l1.3-6.4c.2-1.2 1.9-1 2 .2l.5 3.3.9-6.9c.2-1.3 2-1.2 2.1.1l.5 6.1.8-7.4c.1-1.3 1.9-1.3 2.1 0l.7 7.3 1.1-5.9c.2-1.2 1.9-1 2 .2l.5 7.2c.3 3.9-1.2 6.6-3.9 7.9-1.9.9-4.1.9-6.3.1z" fill="#F2C99A" stroke="#9B6B3A" stroke-width="1.1" stroke-linejoin="round"/>' +
        '<path d="M18.9 21.4c2.2-.3 3.8-2 4-4.4.1-1.6-.3-3.4-.9-4.9" fill="none" stroke="#F2C99A" stroke-width="3.1" stroke-linecap="round"/>' +
        '<path d="M18.9 21.4c2.2-.3 3.8-2 4-4.4.1-1.6-.3-3.4-.9-4.9" fill="none" stroke="#9B6B3A" stroke-width="1.1" stroke-linecap="round" opacity=".55"/>' +
        '<path d="M25.6 9.4l2-1.6M26.6 12.6l2.4-.3M24.6 6.6l1.1-2.2" stroke="#F3AD54" stroke-width="1.5" stroke-linecap="round"/>' +
      "</svg>" },
    /* ضحك */
    { id: "laugh", splat: "", svg:
      '<svg viewBox="0 0 32 32" aria-hidden="true">' +
        '<circle cx="16" cy="16.4" r="11.4" fill="#F7C558" stroke="#B8791C" stroke-width="1.2"/>' +
        '<path d="M10.4 12.6c1.3-1.7 3.1-1.7 4.4 0" fill="none" stroke="#5A3406" stroke-width="2" stroke-linecap="round"/>' +
        '<path d="M17.2 12.6c1.3-1.7 3.1-1.7 4.4 0" fill="none" stroke="#5A3406" stroke-width="2" stroke-linecap="round"/>' +
        '<path d="M9.8 18.2h12.4c-.3 4-3 6.6-6.2 6.6s-5.9-2.6-6.2-6.6z" fill="#5A3406"/>' +
        '<path d="M12.6 21.6h6.8c-.6 1.5-1.9 2.4-3.4 2.4s-2.8-.9-3.4-2.4z" fill="#E8556D"/>' +
        '<path d="M4.2 15.2c.9 2.4 2.4 4 4.4 4.8M27.8 15.2c-.9 2.4-2.4 4-4.4 4.8" fill="none" stroke="#F3AD54" stroke-width="1.5" stroke-linecap="round"/>' +
      "</svg>" }
  ];
  var REACTIONS = PROPS.map(function (x) { return x.id; });
  var PROP_MAP = {};
  PROPS.forEach(function (x) { PROP_MAP[x.id] = x; });

  /* التفاعل بيفضل على دماغ اللي اترمى عليه لحد ما يتغيّر */
  var WEAR_KEY = "wanees_ludo_wear";
  var wear = { p: "", c: "" };
  function loadWear() {
    try {
      var w = JSON.parse(localStorage.getItem(WEAR_KEY) || "{}");
      wear.p = PROP_MAP[w.p] ? w.p : "";
      wear.c = PROP_MAP[w.c] ? w.c : "";
    } catch (e) { wear = { p: "", c: "" }; }
  }
  function saveWear() {
    try { localStorage.setItem(WEAR_KEY, JSON.stringify(wear)); } catch (e) {}
  }
  function paintWear(who) {
    var panel = who === "p" ? els.panelP : els.panelC;
    var face = who === "p" ? els.faceP : els.faceC;
    if (!panel || !face) return;
    var badge = panel.querySelector(".ludo-wear");
    var prop = PROP_MAP[wear[who]];
    if (!prop) { if (badge && badge.parentNode) badge.parentNode.removeChild(badge); return; }
    if (!badge) { badge = el("span", "ludo-wear"); panel.appendChild(badge); }
    badge.className = "ludo-wear" + (prop.splat ? " splat" : "") + " w-" + prop.id;
    badge.innerHTML = prop.svg;
    if (prop.splat) badge.style.setProperty("--splat", prop.splat);
    /* على دماغه بالظبط: في نص الصورة من فوق */
    var bw = 30;
    badge.style.left = (face.offsetLeft + face.offsetWidth / 2 - bw / 2) + "px";
    badge.style.top = (face.offsetTop - 11) + "px";
  }
  function setWear(who, id) {
    wear[who] = id || "";
    saveWear();
    paintWear(who);
    var panel = who === "p" ? els.panelP : els.panelC;
    if (panel) {
      panel.classList.remove("wearhit");
      void panel.offsetWidth;
      panel.classList.add("wearhit");
      setTimeout(function () { panel.classList.remove("wearhit"); }, 520);
    }
  }

  /* البانل العايم: تفاعلات + ستيكرات في مكان واحد فوق صف الأزرار */
  function showEmojiTab(tab) {
    var stick = tab === "stick";
    if (els.reactRow) els.reactRow.classList.toggle("hidden", stick);
    if (els.stickerGrid) els.stickerGrid.classList.toggle("hidden", !stick);
    if (els.tabReact) els.tabReact.classList.toggle("on", !stick);
    if (els.tabStick) els.tabStick.classList.toggle("on", stick);
    if (stick) buildStickerGrid();
  }

  function closeEmoji() {
    if (els.emojiPanel) els.emojiPanel.classList.add("hidden");
    if (els.emojiBtn) {
      els.emojiBtn.classList.remove("open");
      els.emojiBtn.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1" fill="currentColor" stroke="none"/>' +
        '</svg>';
    }
  }

  function toggleEmoji(tab) {
    if (!els.emojiPanel) return;
    var isHidden = els.emojiPanel.classList.contains("hidden");
    if (!isHidden) { closeEmoji(); return; }
    closeSheets();
    els.emojiPanel.classList.remove("hidden");
    showEmojiTab(tab || "react");
    if (els.bottom) {
      var r = els.bottom.getBoundingClientRect();
      var h = window.innerHeight || 640;
      els.emojiPanel.style.bottom = Math.max(12, h - r.top + 8) + "px";
      els.emojiPanel.style.maxHeight = Math.max(180, r.top - 90) + "px";
    }
    if (els.emojiBtn) {
      els.emojiBtn.classList.add("open");
      els.emojiBtn.innerHTML = '<span class="ludo-x">×</span>';
    }
  }

  function buildReactions() {
    if (!els.reactRow || els.reactRow.childNodes.length) return;
    els.reactRow.innerHTML = REACTIONS.map(function (id) {
      var pr = PROP_MAP[id] || {};
      return '<button type="button" class="ludo-react" data-prop="' + id + '" aria-label="' + id + '">' + (pr.svg || "") + "</button>";
    }).join("");
    els.reactRow.addEventListener("click", function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest("[data-prop]") : null;
      if (!b) return;
      closeEmoji();
      throwReaction(b.getAttribute("data-prop"));
    });
  }

  function showBubble(who, html, hold) {
    var b = who === "p" ? els.bubbleP : els.bubbleC;
    if (!b) return;
    b.innerHTML = html;
    b.classList.remove("hidden");
    clearTimeout(b._hide);
    if (hold) return;
    b._hide = setTimeout(function () { b.classList.add("hidden"); }, who === "c" ? 4600 : 3400);
  }

  /* التفاعل بيطير من دماغ صدام لحد دماغ ونيس، وكل حاجة ليها أثرها */
  var IMPACTS = {
    slipper: { spin: -430, size: 46, sparks: 4 },
    rose: { spin: 40, size: 36, sparks: 3 },
    tomato: { splat: "rgba(198,40,40,.9)", size: 48, sparks: 8 },
    clap: { size: 44, sparks: 6, shake: true },
    laugh: { size: 44, sparks: 5, shake: true }
  };

  function spawnSplat(x, y, color, size) {
    var s = el("span", "ludo-splat");
    s.style.left = x + "px";
    s.style.top = y + "px";
    s.style.width = size + "px";
    s.style.height = size + "px";
    s.style.background = "radial-gradient(circle at 45% 40%, " + color + ", rgba(0,0,0,0) 72%)";
    els.sec.appendChild(s);
    try {
      s.animate([
        { transform: "translate(-50%,-50%) scale(.2)", opacity: .95 },
        { transform: "translate(-50%,-50%) scale(1.15)", opacity: .95, offset: .35 },
        { transform: "translate(-50%,-50%) scale(1)", opacity: 0 }
      ], { duration: 1300, easing: "ease-out" });
    } catch (e) {}
    setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 1350);
  }

  function spawnSparks(x, y, n) {
    for (var i = 0; i < (n || 6); i++) {
      (function (k) {
        var sp = el("span", "ludo-spark");
        sp.style.left = x + "px";
        sp.style.top = y + "px";
        els.sec.appendChild(sp);
        var ang = (Math.PI * 2 * k) / (n || 6) + Math.random() * 0.6;
        var dist = 26 + Math.random() * 30;
        var ddx = Math.cos(ang) * dist, ddy = Math.sin(ang) * dist;
        try {
          sp.animate([
            { transform: "translate(-50%,-50%) scale(1)", opacity: 1 },
            { transform: "translate(calc(-50% + " + ddx + "px), calc(-50% + " + ddy + "px)) scale(.3)", opacity: 0 }
          ], { duration: 520, easing: "ease-out" });
        } catch (e) {}
        setTimeout(function () { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 560);
      })(i);
    }
  }

  function throwAt(fromWho, id) {
    var prop = PROP_MAP[id];
    if (!prop) return;
    var fromEl = fromWho === "c" ? els.faceC : els.faceP;
    var toEl = fromWho === "c" ? els.faceP : els.faceC;
    if (!fromEl || !toEl) return;
    var panelTo = fromWho === "c" ? els.panelP : els.panelC;
    var targetWho = fromWho === "c" ? "p" : "c";

    var from = fromEl.getBoundingClientRect();
    var sx = from.x + from.width / 2, sy = from.y + from.height / 2;
    /* ٢٣٥: التفاعل بيطلع من أفاتار صاحبه ويفضل قريب منه — مش ينزل في نص البورد.
       اللي بيبعت لازم يشوف إنه هو اللي بعت. */
    var boardEl = els.board || els.sec;
    var boardRect = boardEl ? boardEl.getBoundingClientRect() : null;
    var up = 130, sideK = 0.16;
    if (boardRect) {
      /* نرفع لفوق لحد ما نوصل لحدود البورد العلوي من ناحية صاحب التفاعل */
      var room = Math.max(70, Math.min(120, Math.abs(sy - boardRect.top) - 10));
      up = room;
    }
    var tx = sx + (fromWho === "p" ? -1 : 1) * sideK * 60;
    var ty = sy - up;
    var dx = tx - sx, dy = ty - sy;
    var cfg = IMPACTS[id] || {};
    var spin = cfg.spin || 0;

    var fly = el("span", "ludo-3d ludo-react-big");
    fly.innerHTML = prop.svg;
    /* ٢٣٥: التفاعل بقى أكبر بمرتين تقريبًا وواضح من أول نظرة */
    var fs = Math.max(76, Math.round((cfg.size || 38) * 2.1));
    fly.style.width = fs + "px";
    fly.style.height = fs + "px";
    fly.style.left = sx + "px";
    fly.style.top = sy + "px";
    els.sec.appendChild(fly);

    /* ٢٣٥: أفاتار اللاعب بيتفاعل — نبضة + تعبير + حلقة ذهبية من مكانه */
    try {
      var srcPanel = fromWho === "c" ? els.panelC : els.panelP;
      if (fromEl) {
        fromEl.classList.remove("react-face");
        void fromEl.offsetWidth;
        fromEl.classList.add("react-face");
        setTimeout(function () { try { fromEl.classList.remove("react-face"); } catch (eRF) {} }, 1100);
      }
      if (srcPanel) {
        srcPanel.classList.remove("react-src");
        void srcPanel.offsetWidth;
        srcPanel.classList.add("react-src");
        setTimeout(function () { try { srcPanel.classList.remove("react-src"); } catch (eRS) {} }, 1100);
      }
      var ring = el("span", "ludo-react-ring");
      ring.style.left = sx + "px";
      ring.style.top = sy + "px";
      els.sec.appendChild(ring);
      setTimeout(function () { try { ring.remove(); } catch (eRR) {} }, 750);
    } catch (eAV) {}

    var at = function (x, y, s, rot) {
      return "translate(calc(-50% + " + x + "px), calc(-50% + " + y + "px)) scale(" + s + ") rotate(" + rot + "deg)";
    };
    var anim = null;
    try {
      /* بيطلع من عند صاحبه، بيطير قوس، بيهبط بترتدّة صغيرة، بيقعد، وبعدها بيروح بنعومة */
      anim = fly.animate([
        { transform: at(0, 0, .2, -22), opacity: 0 },
        { transform: at(dx * .16, dy * .16 - 26, 1.12, 6), opacity: 1, offset: .18 },
        { transform: at(dx * .62, dy * .62 - 78, 1.22, spin * .6), opacity: 1, offset: .46 },
        { transform: at(dx, dy, 1.06, spin), opacity: 1, offset: .66 },
        { transform: at(dx, dy - 6, 1.14, spin), opacity: 1, offset: .72 },
        { transform: at(dx, dy, 1, spin), opacity: 1, offset: .78 },
        { transform: at(dx, dy, 1, spin), opacity: 1, offset: .9 },
        { transform: at(dx, dy - 34, .78, spin), opacity: 0 }
      ], { duration: 2500, easing: "cubic-bezier(.32,.72,.36,1)", fill: "forwards" });
    } catch (e) {}

    var fired = false;
    var done = function () {
      if (fired) return;
      fired = true;

      if (cfg.splat) spawnSplat(tx, ty, cfg.splat, cfg.size || 48);
      spawnSparks(tx, ty, cfg.sparks || 0);

      if (panelTo) {
        panelTo.classList.remove("hit");
        void panelTo.offsetWidth;
        panelTo.classList.add("hit");
        setTimeout(function () { panelTo.classList.remove("hit"); }, 600);
      }

      try {
        fly.animate([
          { transform: "translate(-50%,-50%) scale(1) rotate(" + spin + "deg)" },
          { transform: "translate(-50%,-50%) scale(1.35) rotate(" + spin + "deg)", offset: .3 },
          { transform: "translate(-50%,-50%) scale(.9) rotate(" + spin + "deg)", opacity: 0 }
        ], { duration: 420, easing: "ease-out" });
      } catch (e) {}
      setTimeout(function () { if (fly.parentNode) fly.parentNode.removeChild(fly); }, 440);

      /* الأثر بيفضل مرسوم على دماغه لحد ما يتغيّر */
      setWear(targetWho, id);
    };
    setTimeout(done, 1650);
    setTimeout(function () { if (fly.parentNode) fly.parentNode.removeChild(fly); }, 2560);
  }

  function throwReaction(id) { throwAt("p", id); }


  var talk = { hist: [], hideTimer: 0, lastAi: "" };
  var call = {
    on: false,
    state: "idle",          /* idle | listen | think | speak */
    sr: null, srRunning: false, srPath: false,
    rec: null, stream: null, chunks: [], ctx: null, analyser: null, timer: 0,
    spoke: false, lastVoice: 0, startedAt: 0
  };

  function transport() {
    var t = root.SadiqTransport;
    return (t && t.chat && t.transcribe) ? t : null;
  }

  function canTalk() {
    return !!(transport() && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && root.MediaRecorder);
  }

  function sayLine(text, sticky, who) {
    if (!els.say) return;
    clearTimeout(talk.hideTimer);
    els.say.textContent = text || "";
    els.say.className = "ludo-say" + (who === "me" ? " me" : (who === "them" ? " them" : ""));
    var show = !!text;
    if (!show) els.say.classList.add("hidden");
    if (els.hint) els.hint.style.display = show ? "none" : "";
    if (!show || sticky) return;
    talk.hideTimer = setTimeout(function () {
      if (els.say) els.say.classList.add("hidden");
      if (els.hint) els.hint.style.display = "";
    }, who === "them" ? 9000 : 5000);
  }

  function paintOver() {
    if (!els.overText) return;
    var won = !!(S && S.winner === HUMAN);
    els.overText.textContent = won ? T("winTitle") : T("loseTitle");
    if (els.overSub) els.overSub.textContent = won ? "" : pick("cpuWin");
    if (els.crown) els.crown.classList.toggle("silver", !won);
    var myScore = countHome(S, HUMAN), hisScore = countHome(S, HUMAN === "p" ? "c" : "p");
    if (els.rankFace1) els.rankFace1.src = faceOf(won ? "p" : "c");
    if (els.rankFace2) els.rankFace2.src = faceOf(won ? "c" : "p");
    if (els.rankName1) els.rankName1.textContent = nameOf(won ? "p" : "c");
    if (els.rankName2) els.rankName2.textContent = nameOf(won ? "c" : "p");
    if (els.rankScore1) els.rankScore1.textContent = arDigits(String(won ? myScore : hisScore)) + "/٤";
    if (els.rankScore2) els.rankScore2.textContent = arDigits(String(won ? hisScore : myScore)) + "/٤";
  }

  function paintCall() {
    if (!els.mic) return;
    var listening = !!(call.on && call.state === "listen");
    els.mic.classList.toggle("rec", listening);
    if (els.micTxt) els.micTxt.textContent = T("micOn");
    els.mic.setAttribute("aria-label", listening ? T("micOn") : T("mic"));
    els.mic.classList.toggle("busy", !!(call.on && (call.state === "think" || call.state === "speak")));
    els.mic.classList.toggle("muted", !call.on);
    els.mic.setAttribute("aria-pressed", call.on ? "true" : "false");
  }

  function setCallState(st) {
    call.state = st;
    paintCall();
  }

  function gameContext() {
    if (!S) return "";
    var me = countHome(S, "p"), him = countHome(S, "c");
    return "الوضع دلوقتي: صاحبك عنده " + me + " من ٤ قطع في المنتصف، وإنت عندك " + him +
      ". آخر رقم نرد: " + (S.dice || "لسه") + ". الدور: " + (S.turn === HUMAN ? "صاحبك" : "إنت") + ".";
  }

  /* ---------- المايك ---------- */

  function toggleMic() {
    if (call.on) stopCall();
    else startCall();
  }

  function startCall() {
    if (!canTalk()) { sayLine(T("noMic")); return; }
    var tr = transport();
    try { if (tr.stopSpeaking) tr.stopSpeaking(); } catch (e) {}
    call.on = true;
    /* إلغاء الضوضاء مُفعّل = تسجيل بالجملة مع قمع الضوضاء (أدق في الزحمة) */
    call.srPath = noiseOn() ? false : initSR();
    setCallState("listen");
    sayLine(pick("listening"), true);
    if (call.srPath) srStart(); else startSegment();
  }

  function stopCall() {
    var was = call.on;
    call.on = false;
    call.state = "idle";
    try { srStop(); } catch (e) {}
    clearTimeout(call.timer);
    try { teardownSegment(call.seg); } catch (e2) {}
    call.seg = null;
    call.stream = null;
    call.analyser = null;
    stopMyAudio();
    try { var tr = transport(); if (tr && tr.stopSpeaking) tr.stopSpeaking(); } catch (e5) {}
    paintCall();
    if (was) sayLine(T("callEnded"), false);
  }

  /* ---------- المسار الأول: تعرّف الكلام في المتصفح ---------- */

  function initSR() {
    var SR = root.SpeechRecognition || root.webkitSpeechRecognition;
    if (!SR) return false;
    try {
      var sr = new SR();
      sr.lang = "ar-EG";
      sr.continuous = true;
      sr.interimResults = true;
      sr.onresult = function (ev) {
        if (!call.on || call.state !== "listen") return;
        var text = "", i;
        for (i = ev.resultIndex; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) text += ev.results[i][0].transcript;
        }
        text = String(text || "").trim();
        if (text.length > 1) { srStop(); pushChat("p", text); liveReply(text); }
      };
      sr.onerror = function (ev) {
        var err = ev && ev.error;
        if (err === "not-allowed" || err === "service-not-allowed") {
          sayLine(T("micDenied"));
          stopCall();
        }
        /* no-speech / aborted / network: بنكمل، وonend بيرجّع التشغيل */
      };
      sr.onend = function () {
        call.srRunning = false;
        if (call.on && call.state === "listen") setTimeout(srStart, 260);
      };
      call.sr = sr;
      return true;
    } catch (e) { return false; }
  }

  function srStart() {
    if (!call.on || !call.sr || call.srRunning) return;
    try { call.sr.start(); call.srRunning = true; } catch (e) {}
  }

  function srStop() {
    if (!call.sr) return;
    try { call.sr.stop(); } catch (e) {}
    call.srRunning = false;
  }

  /* ---------- المسار البديل: تسجيل بالجملة + كشف سكوت ---------- */

  /* كل تسجيل ليه جلسة لوحده (rec + chunks + stream) — ممنوع أي خلط بينهم */
  var segSeq = 0;
  /* ميكروفون الموبايل بيطلع صوت واطي (متوسط ~٠٫٠١)، فبنرفع الإشارة
     جين ×٢٫٦ + ليميتر خفيف قبل التسجيل نفسه — مش في التحليل بس */
  var MIC_GAIN = 2.6;

  /* متوسط الصوت من الأنالايزر — float أدق من 8-bit في الأصوات الواطية */
  function rmsOf(an, fb, bb) {
    if (!an) return 0;
    try {
      if (an.getFloatTimeDomainData && fb) {
        an.getFloatTimeDomainData(fb);
        var sf = 0, i;
        for (i = 0; i < fb.length; i++) { var vf = fb[i]; sf += vf * vf; }
        return Math.sqrt(sf / fb.length);
      }
      an.getByteTimeDomainData(bb);
      var sb = 0;
      for (var k = 0; k < bb.length; k++) { var vb = (bb[k] - 128) / 128; sb += vb * vb; }
      return Math.sqrt(sb / bb.length);
    } catch (e) { return 0; }
  }

  /* بيرجّع stream مضخّم جاهز للتسجيل، أو null لو المتصفح مش مساعد */
  function buildGainGraph(s, stream) {
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try {
      var ctx = new AC();
      if (ctx.state === "suspended" && ctx.resume) { try { ctx.resume(); } catch (e0) {} }
      var src = ctx.createMediaStreamSource(stream);
      var gain = ctx.createGain();
      gain.gain.value = MIC_GAIN;
      /* ليميتر ناعم: خط مستقيم لحد ٠٫٧٥ وبعدها بينضغط — مفيش تقطيع للصوت */
      var comp = ctx.createWaveShaper();
      try {
        var N = 2048, curve = new Float32Array(N), knee = 0.75;
        for (var ci = 0; ci < N; ci++) {
          var x = (ci / (N - 1)) * 2 - 1, a = Math.abs(x), y;
          if (a <= knee) y = x;
          else y = (knee + (1 - knee) * Math.tanh((a - knee) / (1 - knee))) * (x < 0 ? -1 : 1);
          curve[ci] = y;
        }
        comp.curve = curve;
        comp.oversample = "2x";
      } catch (e1) {}
      var dest = ctx.createMediaStreamDestination();
      var anPost = ctx.createAnalyser(); anPost.fftSize = 256;
      var anPre = ctx.createAnalyser(); anPre.fftSize = 256;
      src.connect(anPre);          /* قبل الجين — للقياس بس */
      src.connect(gain);
      gain.connect(comp);
      comp.connect(dest);          /* اللي بيتسجل فعليًا */
      comp.connect(anPost);        /* بعد الجين — القياس الحقيقي */
      s.ctx = ctx; s.gainNode = gain; s.dest = dest;
      s.analyser = anPost; s.analyserRaw = anPre;
      return dest.stream;
    } catch (e) {
      try { if (s.ctx && s.ctx.close) s.ctx.close(); } catch (e2) {}
      s.ctx = null; s.analyser = null; s.analyserRaw = null; s.dest = null;
      return null;
    }
  }

  function teardownSegment(s) {
    if (!s) return;
    try { if (s.rec) { s.rec.ondataavailable = null; s.rec.onstop = null; } } catch (e) {}
    try { if (s.rec && s.rec.state && s.rec.state !== "inactive") s.rec.stop(); } catch (e2) {}
    try { if (s.stream) s.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e3) {}
    try { if (s.rawStream) s.rawStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e8) {}
    try { if (s.ctx && s.ctx.state !== "closed") s.ctx.close(); } catch (e4) {}
    s.stream = null; s.rawStream = null; s.ctx = null; s.analyser = null; s.analyserRaw = null;
  }

  function startSegment() {
    if (!call.on || call.state !== "listen") return;
    teardownSegment(call.seg);
    clearTimeout(call.timer);

    var s = {
      id: ++segSeq, chunks: [], rec: null, stream: null, ctx: null, analyser: null,
      spoke: false, loud: 0, peak: 0, startedAt: Date.now(),
      done: false, finished: false, mime: ""
    };
    call.seg = s;
    call.spoke = false;
    call.loud = 0;
    call.peak = 0;
    call.startedAt = s.startedAt;

    var audio = {
      echoCancellation: false,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1
    };

    navigator.mediaDevices.getUserMedia({ audio: audio }).then(function (stream) {
      if (!call.on || call.seg !== s) {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        return;
      }
      s.rawStream = stream;
      var boosted = buildGainGraph(s, stream);
      var recStream = boosted || stream;
      s.stream = recStream;
      var mime = "";
      ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].forEach(function (m) {
        if (!mime && root.MediaRecorder.isTypeSupported && root.MediaRecorder.isTypeSupported(m)) mime = m;
      });
      s.mime = mime;
      try { s.rec = new root.MediaRecorder(recStream, mime ? { mimeType: mime } : undefined); }
      catch (e) { s.rec = new root.MediaRecorder(recStream); }
      s.rec.ondataavailable = function (ev) {
        if (ev.data && ev.data.size) s.chunks.push(ev.data);
      };
      s.rec.onstop = function () { finishSegment(s); };
      try { s.rec.start(400); }
      catch (e2) {
        setTimeout(function () {
          try { if (s.rec && s.rec.state === "inactive" && !s.done) s.rec.start(400); } catch (e3) {}
        }, 220);
      }
      listenLevel(s);
    }).catch(function () {
      sayLine(T("micDenied"));
      stopCall();
    });
  }

  function listenLevel(s) {
    try {
      if (!s.analyser) {
        /* لو الجراف فشل: نقيس على التسجيل الخام */
        s.ctx = new (root.AudioContext || root.webkitAudioContext)();
        var src = s.ctx.createMediaStreamSource(s.stream);
        s.analyser = s.ctx.createAnalyser();
        s.analyser.fftSize = 256;
        src.connect(s.analyser);
      }
      var buf = new Uint8Array(s.analyser.fftSize);
      var bufF = s.analyser.getFloatTimeDomainData ? new Float32Array(s.analyser.fftSize) : null;
      var bufRaw = s.analyserRaw ? new Uint8Array(s.analyserRaw.fftSize) : null;
      var bufRawF = (s.analyserRaw && s.analyserRaw.getFloatTimeDomainData) ? new Float32Array(s.analyserRaw.fftSize) : null;
      var tick = function () {
        if (!call.on || call.seg !== s || !s.analyser || s.done) return;
        var rms = rmsOf(s.analyser, bufF, buf);
        /* نفس القياس على الإشارة قبل الجين */
        var rmsRaw = s.analyserRaw ? rmsOf(s.analyserRaw, bufRawF, bufRaw) : 0;
        s.rmsSumRaw = (s.rmsSumRaw || 0) + rmsRaw;
        s.rmsNRaw = (s.rmsNRaw || 0) + (s.analyserRaw ? 1 : 0);
        var now = Date.now();
        var thresh = noiseOn() ? 0.04 : 0.025;
        s.peak = Math.max(s.peak, rms);
        s.rmsSum = (s.rmsSum || 0) + rms;
        s.rmsN = (s.rmsN || 0) + 1;
        call.peak = s.peak;
        if (els.mic) els.mic.style.setProperty("--lvl", Math.min(1, rms * 7).toFixed(2));
        if (rms > thresh) {
          s.loud += 1;
          if (s.loud >= 1) { s.spoke = true; call.spoke = true; s.lastVoice = now; call.lastVoice = now; }
        } else {
          s.loud = 0;
        }
        var dur = now - s.startedAt;
        var gap = noiseOn() ? 1250 : 1100;
        if (s.spoke && now - s.lastVoice > gap && dur > 900) { endSegment(); return; }
        if (dur > 15000) { endSegment(); return; }
        if (!s.spoke && dur > 9000) { endSegment(); return; }
        call.timer = setTimeout(tick, 90);
      };
      tick();
    } catch (e) {
      call.timer = setTimeout(function () { endSegment(); }, 6000);
    }
  }

  function endSegment() {
    var s = call.seg;
    if (!s || s.done) return;
    s.done = true;
    clearTimeout(call.timer);
    s.analyser = null;
    s.analyserRaw = null;
    /* الـ AudioContext بيفضل مفتوح لحد ما التسجيل يقفل، وإلا الملف بيتقطع */
    var stopped = false;
    try {
      if (s.rec && s.rec.state === "recording") {
        try { s.rec.requestData(); } catch (e2) {}
        s.rec.stop();
        stopped = true;
      }
    } catch (e3) { stopped = false; }
    /* شبكة أمان: لو onstop ماجاش لأي سبب */
    setTimeout(function () { finishSegment(s); }, stopped ? 1500 : 0);
    if (!stopped) finishSegment(s);
  }

  /* أول ١٢ بايت من الملف: webm سليم بيبدأ بـ1a45dfa3، و mp4 فيه ftyp */
  function readHead(blob) {
    return new Promise(function (resolve) {
      if (!blob || !blob.size) { resolve({ hex: "", ok: false }); return; }
      try {
        var fr = new FileReader();
        fr.onload = function () {
          var b = new Uint8Array(fr.result), i, h = "";
          for (i = 0; i < b.length; i++) h += (b[i] < 16 ? "0" : "") + b[i].toString(16);
          resolve({ hex: h, ok: h.indexOf("1a45dfa3") === 0 || h.slice(8, 16) === "66747970" });
        };
        fr.onerror = function () { resolve({ hex: "", ok: false }); };
        fr.readAsArrayBuffer(blob.slice(0, 12));
      } catch (e) { resolve({ hex: "", ok: false }); }
    });
  }

  /* إرسال الصوت: مهلة ٣٠ ثانية + إعادة محاولة واحدة لو الشبكة فشلت */
  function sendVoice(blob, attempt) {
    var tr = transport();
    if (!tr) return Promise.reject(new Error("no-transport"));
    var timed = new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        var e = new Error("timeout");
        e.status = 0;
        e.code = "timeout";
        reject(e);
      }, 30000);
      tr.transcribe(blob).then(function (r) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(r);
      }, function (err) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(err);
      });
    });
    return timed.catch(function (err) {
      var st = (err && err.status) || 0;
      var code = String((err && err.code) || "");
      var retryable = (st === 0 || code === "timeout" || st === 503 || st === 504) &&
                      code !== "daily_cap" && code !== "voice_daily_cap";
      if (attempt < 2 && retryable) {
        return wait(900).then(function () { return sendVoice(blob, attempt + 1); });
      }
      throw err;
    });
  }

  function finishSegment(s) {
    if (!s || s.finished) return;
    s.finished = true;
    try { if (s.stream) s.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { if (s.rawStream) s.rawStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e6) {}
    try { if (s.ctx && s.ctx.state !== "closed") s.ctx.close(); } catch (e7) {}
    s.stream = null;
    s.rawStream = null;
    s.ctx = null;

    var type = (s.rec && s.rec.mimeType) || (s.chunks[0] && s.chunks[0].type) || "audio/webm";
    var blob = null;
    try { blob = new Blob(s.chunks, { type: type }); } catch (e2) {}
    s.chunks = [];
    if (call.seg !== s || !call.on) return;

    var durMs = Date.now() - s.startedAt;
    var avg = (s.rmsN ? (s.rmsSum / s.rmsN) : 0);
    var avgRaw = (s.rmsNRaw ? (s.rmsSumRaw / s.rmsNRaw) : 0);
    readHead(blob).then(function (head) {
      call.lastRec = {
        mime: (blob && blob.type) || "",
        size: blob ? blob.size : 0,
        dur: durMs,
        peak: Math.round(s.peak * 1000) / 1000,
        avg: Math.round(avg * 1000) / 1000,
        avgRaw: Math.round(avgRaw * 1000) / 1000,
        spoke: !!s.spoke,
        head: head.hex,
        ok: head.ok
      };
      paintMicDiag();

      if (!blob || blob.size < 900 || !head.ok) { startSegment(); return; }
      /* صوت واطي أوي (بعد الجين): بنقوله قرّب المايك بدل «مسعتش حاجة» */
      if (avg < 0.005) {
        sayLine(pick("tooQuiet"), false);
        setTimeout(function () { if (call.on) resumeListening(); }, 1600);
        return;
      }
      /* تسجيل قصير أوي: نقوله بدل ما نبعته */
      if (durMs < 900 || blob.size < 2500) {
        sayLine(pick("tooShort"), false);
        setTimeout(function () { if (call.on) resumeListening(); }, 1200);
        return;
      }

      var tr = transport();
      if (!tr) { stopCall(); return; }
      setCallState("think");
      sayLine(pick("thinking"), true);
      var tTr = (root.performance && performance.now) ? performance.now() : Date.now();
      sendVoice(blob, 1).then(function (res) {
        var tTrEnd = (root.performance && performance.now) ? performance.now() : Date.now();
        speed.tr = tTrEnd - tTr;
        speed.first = 0; speed.full = 0; speed.tts = 0;
        var text = String((res && res.text) || "").trim();
        speed.lastText = text.slice(0, 40);
        saveSpeed();
        if (!text || (res && res.empty)) {
          call.lastBlob = null;
          sayLine(pick("heardNone"), false);
          setTimeout(resumeListening, 2500);
          return;
        }
        call.lastBlob = null;
        call.emptyTries = 0;
        pushChat("p", text);
        liveReply(text);
      }).catch(function (err) {
        if (!call.on) return;
        var st = err && (err.status || 0);
        var code = String((err && err.code) || "");
        if (st === 401) { sayLine(T("noSession"), false); return; }
        if (code === "daily_cap" || code === "voice_daily_cap" || st === 429) {
          sayLine(pick("dailyCap"), true);
          showRetry(false);
          try { localStorage.setItem(MODE_KEY, "text"); } catch (e1) {}
          paintMode();
          return;
        }
        call.lastBlob = blob;
        if (st === 502 || code === "voice_failed") {
          sayLine(pick("voiceFail"), true);
          showRetry(true);
          setCallState("idle");
          paintCall();
          return;
        }
        var tag = code || (st ? "HTTP " + st : "network");
        call.lastBlob = blob;
        sayLine(pick("netErr") + " · " + tag, true);
        showRetry(true);
        setCallState("idle");
        paintCall();
      });
    });
  }

  /* ---------- الرد ---------- */

  var AR_RE = /[\u0600-\u06FF]/;
  var SENT_END = ".!?؟۔\n";

  function hasArabic(s) { return AR_RE.test(String(s || "")); }

  /* بيشيل الجمل اللي ملهاش أي حرف عربي (زي المقدمة الإنجليزية) ويسيب العربي بس */
  function arabicOnly(s) {
    var t = String(s || "").replace(/[\u200e\u200f\u202a-\u202e]/g, " ").trim();
    if (!hasArabic(t)) return "";
    var out = [], cur = "", i, ch;
    for (i = 0; i < t.length; i++) {
      ch = t.charAt(i);
      cur += ch;
      if (SENT_END.indexOf(ch) >= 0) { if (cur.trim()) out.push(cur.trim()); cur = ""; }
    }
    if (cur.trim()) out.push(cur.trim());
    var keep = [];
    for (i = 0; i < out.length; i++) if (hasArabic(out[i])) keep.push(out[i]);
    return keep.join(" ").replace(/[ \t]+/g, " ").trim();
  }

  /* أول جملة عربية كاملة في النص — عشان نبدأ الصوت بدري */
  function firstArabicSentence(buf) {
    var i, ch;
    for (i = 0; i < buf.length; i++) {
      ch = buf.charAt(i);
      if (SENT_END.indexOf(ch) >= 0) {
        var head = buf.slice(0, i + 1).trim();
        if (head.length < 8) continue;
        return { head: hasArabic(head) ? head : "", rest: buf.slice(i + 1) };
      }
    }
    return null;
  }

  /* نطق مقطع واحد، ويرجّع وعد بيخلص لما الصوت يخلص */
  function speakOnce(text) {
    /* ٢٣٥: المنطق زي ما هو. الصوت متوقف افتراضيًا بمفتاح LUDO_VOICE،
       وبيرجع بأمر واحد لما نقرر نشغّله. */
    if (!LUDO_VOICE) return Promise.resolve();
    var tr = transport();
    if (!tr || !tr.speak || !text) return Promise.resolve();
    var opts = voiceOpts();
    return Promise.resolve()
      .then(function () { return tr.speak(text, opts); })
      .catch(function () {
        try { if (tr.speakDevice) return tr.speakDevice(text, opts); } catch (e) {}
        return null;
      });
  }

  /* تطبيع النص عشان نقارن الردود ونتأكد إن مفيش تكرار حرفي */
  function normText(s) {
    return String(s || "")
      .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
      .replace(/[^\u0600-\u06FF0-9 ]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function lastAiReply() {
    for (var i = chatLog.length - 1; i >= 0; i--) {
      if (chatLog[i] && chatLog[i].w === "c") return normText(chatLog[i].t);
    }
    return "";
  }

  /* ---------- صوت: طلب TTS بالتوازي + تشغيل بالترتيب ---------- */
  var audio = { el: null, url: "", queue: [], pumping: false, waiters: [], stopped: false };

  function stopMyAudio() {
    audio.stopped = true;
    audio.queue = [];
    audio.pumping = false;
    var w = audio.waiters; audio.waiters = [];
    for (var i = 0; i < w.length; i++) { try { w[i](); } catch (e) {} }
    if (audio.el) {
      try { audio.el.pause(); } catch (e2) {}
      try { audio.el.onended = audio.el.onerror = null; } catch (e3) {}
      audio.el = null;
    }
    if (audio.url) { try { URL.revokeObjectURL(audio.url); } catch (e4) {} audio.url = ""; }
  }

  /* صوت ونيس في اللعبة بيتبع إعدادات التطبيق: النوع (ولد/بنت) واللهجة */
  function voiceOpts() {
    var st = {};
    try { st = (root.__sadiq && root.__sadiq.state && root.__sadiq.state.settings) || {}; } catch (e) { st = {}; }
    var d = String(st.dialect || "ar-eg").toLowerCase();
    if (!/^[a-z]{2}(-[a-z]{2})?$/.test(d)) d = "ar-eg";
    var lang = d.length === 5 ? d.slice(0, 2) + "-" + d.slice(3).toUpperCase() : (d === "en" ? "en-US" : "ar-EG");
    return {
      voiceURI: st.voiceURI,
      rate: 1,
      lang: lang,
      dialect: d,
      gender: st.voiceGender === "f" ? "f" : "m",
      onFallback: function () {}
    };
  }

  /* بيرجّع blob الصوت من غير تشغيل — عشان نقدر نجهّز جمل ورا بعض */
  function ttsFetch(text) {
    var tr = transport();
    var base = "", tok = "";
    try { base = (tr && tr.backend) ? tr.backend() : ""; } catch (e) {}
    try { var s = tr && tr.getSession ? tr.getSession() : null; tok = (s && s.token) || ""; } catch (e2) {}
    if (!base || !tok) return Promise.reject(new Error("no-session"));
    var o = voiceOpts();
    return fetch(base + "/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok },
      body: JSON.stringify({
        text: String(text || "").slice(0, 900),
        voice: o.gender === "f" ? "woman" : "man",
        dialect: o.dialect
      })
    }).then(function (r) {
      if (!r.ok) throw new Error("tts " + r.status);
      var ct = String(r.headers.get("content-type") || "").toLowerCase();
      if (ct.indexOf("audio/") !== 0) throw new Error("tts-not-audio");
      var hit = String(r.headers.get("x-tts-cache") || "").toLowerCase() === "hit";
      return r.blob().then(function (b) { return { blob: b, cached: hit }; });
    });
  }

  function playAudioBlob(blob) {
    return new Promise(function (resolve) {
      if (audio.stopped || !blob || !blob.size) { resolve(false); return; }
      var el;
      try { el = new Audio(); } catch (e) { resolve(false); return; }
      var url = "";
      try { url = URL.createObjectURL(blob); } catch (e2) { resolve(false); return; }
      var settled = false;
      function done(ok) {
        if (settled) return;
        settled = true;
        try { el.onended = el.onerror = el.onplaying = null; } catch (e3) {}
        try { URL.revokeObjectURL(url); } catch (e4) {}
        if (audio.el === el) { audio.el = null; audio.url = ""; }
        resolve(ok);
      }
      el.onended = function () { done(true); };
      el.onerror = function () { done(false); };
      el.onplaying = function () {
        if (speed.firstAudio) return;
        var tn = (root.performance && performance.now) ? performance.now() : Date.now();
        speed.firstAudio = tn - speed.t0;
        saveSpeed();
      };
      audio.el = el;
      audio.url = url;
      el.src = url;
      var p = el.play();
      if (p && p.catch) p.catch(function () { done(false); });
      setTimeout(function () { if (!settled && el.readyState < 2) done(false); }, 8000);
    });
  }

  function pumpAudio() {
    if (audio.pumping || audio.stopped) return;
    audio.pumping = true;
    (function next() {
      if (!audio.stopped) {
        var item = audio.queue.shift();
        if (item) {
          item.p.then(function (res) {
            if (res && res.cached) {
              if (ttsBudget.used > 0) ttsBudget.used -= 1;
              speed.cache = "hit";
              saveSpeed();
            } else if (res) {
              speed.cache = "miss";
            }
            return playAudioBlob(res && res.blob ? res.blob : res);
          }, function () {
            return speakOnce(item.t);
          }).then(next, next);
          return;
        }
      }
      audio.pumping = false;
      var w = audio.waiters; audio.waiters = [];
      for (var i = 0; i < w.length; i++) { try { w[i](); } catch (e) {} }
    })();
  }

  /* سقف الصوت: السيرفر بيحسب الطلبات اللي مش من الكاش (٦٠ في اليوم).
     فبنتكلم أول جملة أو جملتين بس، والباقي يظهر كتابة. */
  var TTS_MAX_CALLS = 1;
  var TTS_MAX_CHARS = 240;
  var ttsBudget = { used: 0, chars: 0 };

  function queueSpeech(text) {
    var t = String(text || "").trim();
    if (!t || !hasArabic(t) || replyMode() === "text") return;
    if (ttsBudget.used >= TTS_MAX_CALLS) return;
    if (ttsBudget.chars && ttsBudget.chars + t.length > TTS_MAX_CHARS) return;
    ttsBudget.used += 1;
    ttsBudget.chars += t.length;
    audio.stopped = false;
    var q0 = (root.performance && performance.now) ? performance.now() : Date.now();
    var pr = ttsFetch(t).then(function (b) {
      if (!speed.tts) {
        var q1 = (root.performance && performance.now) ? performance.now() : Date.now();
        speed.tts = q1 - q0;
        saveSpeed();
      }
      return b;
    });
    audio.queue.push({ t: t, p: pr });
    pumpAudio();
  }

  function audioIdle() {
    if (!audio.queue.length && !audio.pumping) return Promise.resolve();
    return new Promise(function (r) { audio.waiters.push(r); });
  }

  function liveReply(text, typed) {
    var tr = transport();
    if (!tr) { stopCall(); return; }
    var active = call.on || !!typed;
    var textMode = replyMode() === "text";
    speed.mode = textMode ? "text" : "voice";
    speed.deltas = 0;
    var t1 = (root.performance && performance.now) ? performance.now() : Date.now();
    var firstAt = 0;
    speed.t0 = t1;
    speed.firstAudio = 0;
    ttsBudget.used = 0;
    ttsBudget.chars = 0;
    speed.cache = "";
    stopMyAudio();
    audio.stopped = false;

    setCallState("think");
    chatPending = true;
    renderChat();
    showBubble("c", '<span class="ludo-typing">' + esc(T("thinking")) + "</span>", true);
    sayLine(T("youSaid") + text, true, "me");

    /* وضع المكالمة: آخر ٤ رسايل بس. وضع الكتابة: ٦ */
    var histMax = textMode ? 6 : 4;
    var hist = talk.hist.length > histMax ? talk.hist.slice(-histMax) : talk.hist;
    var msgs = [{ role: "system", content: TALK_SYS + "\n" + gameContext() }], i;
    for (i = 0; i < hist.length; i++) msgs.push(hist[i]);
    msgs.push({ role: "user", content: text });

    var streamed = "", early = "", earlyDone = false;

    function say(chunk) {
      if (textMode || !active) return;
      queueSpeech(chunk);
    }

    /* تقسيم باقي الرد لجمل عشان كل جملة تتطلب وتتجهز بالتوازي */
    function splitSentences(s) {
      var out = [], cur = "", i, ch;
      for (i = 0; i < s.length; i++) {
        ch = s.charAt(i);
        cur += ch;
        if (SENT_END.indexOf(ch) >= 0) {
          if (cur.trim()) out.push(cur.trim());
          cur = "";
        }
      }
      if (cur.trim()) out.push(cur.trim());
      return out.slice(0, 6);
    }

    function onDelta(delta, full) {
      var t = (typeof full === "string" && full) ? full : String(delta || "");
      if (!t) return;
      streamed = t;
      speed.deltas = (speed.deltas || 0) + 1;
      if (!firstAt) {
        var tn = (root.performance && performance.now) ? performance.now() : Date.now();
        firstAt = tn;
        speed.first = tn - t1;
      }
      var vis = arabicOnly(t);
      if (vis) showBubble("c", esc(vis) + '<i class="ludo-caret"></i>', true);
      if (earlyDone) return;
      var fs = firstArabicSentence(vis);
      if (!fs && vis.length >= 60) {
        var cut = vis.slice(0, 70);
        var sp = cut.lastIndexOf(" ");
        if (sp > 30) cut = cut.slice(0, sp);
        fs = { head: cut, rest: "" };
      }
      if (!fs) return;
      earlyDone = true;
      if (fs.head) { early = fs.head; say(fs.head); }
    }

    function finish(reply, earlyText, noRegen) {
      var clean = arabicOnly(reply);
      if (!clean) clean = T("arFallback");
      var prev = lastAiReply() || normText(talk.lastAi);
      if (!noRegen && prev && normText(clean) === prev) {
        return regenReply(clean).then(function (r2) {
          var alt = arabicOnly(String(r2 || ""));
          if (alt && normText(alt) !== prev) { stopMyAudio(); return finish(alt, "", true); }
          return finish(clean, earlyText, true);
        });
      }
      talk.lastAi = clean;
      talk.hist.push({ role: "user", content: text }, { role: "assistant", content: clean });
      if (talk.hist.length > 8) talk.hist = talk.hist.slice(-8);
      var tf = (root.performance && performance.now) ? performance.now() : Date.now();
      speed.full = tf - t1;
      chatPending = false;
      saveSpeed();
      pushChat("c", clean);
      showBubble("c", esc(clean));
      if (textMode) {
        saveSpeed();
        sayLine("", false);
        if (call.on) resumeListening();
        else { setCallState("idle"); paintCall(); }
        return;
      }
      setCallState("speak");
      sayLine(pick("speakingNow"), true, "them");
      var rest = clean;
      if (earlyText) rest = clean.indexOf(earlyText) === 0 ? clean.slice(earlyText.length).trim() : "";
      if (rest) {
        var parts = splitSentences(rest), i2;
        for (i2 = 0; i2 < parts.length; i2++) say(parts[i2]);
      }
      return audioIdle().then(function () { if (call.on) resumeListening(); });
    }

    /* لو الرد طلع نفس آخر رد بالحرف: بنطلب توليد تاني بسياق مختلف */
    function regenReply(prev) {
      var m3 = msgs.concat([
        { role: "assistant", content: prev },
        { role: "user", content: "الرد ده نفس اللي قلته قبل كده بالحرف. اكتب رد مختلف تمامًا على آخر رسالة، سطر واحد قصير بالعربية المصرية." }
      ]);
      return tr.chat({ messages: m3, maxTokens: 70, search: false, call: !textMode })
        .then(function (r) { return String(r || ""); })
        .catch(function () { return ""; });
    }

    /* لو الرد رجع إنجليزي بالكامل: محاولة تانية سريعة بحد صريح */
    function retryArabic() {
      var m2 = msgs.concat([{ role: "user", content: "ردك كان مش عربي. اكتب الرد بالعربية المصرية بالحروف العربية بس، سطر واحد قصير." }]);
      return tr.chat({ messages: m2, maxTokens: 60, search: false, call: !textMode }).then(function (r) {
        return String(r || "");
      }).catch(function () { return ""; });
    }

    return tr.chat({
      messages: msgs,
      maxTokens: 70,
      search: false,
      call: !textMode,
      onDelta: onDelta
    })
      .then(function (raw) {
        var reply = String(raw || streamed || "").trim();
        if (arabicOnly(reply)) return finish(reply, early);
        return retryArabic().then(function (r2) {
          var ok = arabicOnly(String(r2 || ""));
          return finish(ok || T("arFallback"), "");
        });
      })
      .catch(function (err) {
        if (!active) return;
        chatPending = false;
        renderChat();
        showBubble("c", esc(err && err.status === 401 ? T("noSession") : T("netErr")));
        sayLine(err && err.status === 401 ? T("noSession") : T("netErr"), false);
        setTimeout(function () { if (call.on) resumeListening(); }, 1300);
      });
  }

  /* لو السيرفر رجّع فاضي مرتين: نجرب تعرّف كلام المتصفح لو متاح */
  function afterEmpty() {
    if (!call.on) return;
    if (!call.srPath && initSR()) {
      call.srPath = true;
      sayLine(pick("heardNone"), false);
      srStart();
      return;
    }
    sayLine(pick("heardNone"), false);
    resumeListening();
  }

  function showRetry(on) {
    if (!els.retryBtn) return;
    els.retryBtn.textContent = T("retryBtn");
    els.retryBtn.classList.toggle("hidden", !on);
  }

  function retryVoice() {
    var blob = call.lastBlob;
    if (!blob) { showRetry(false); return; }
    showRetry(false);
    var tr = transport();
    if (!tr) return;
    setCallState("think");
    sayLine(pick("thinking"), true);
    sendVoice(blob, 1).then(function (res) {
      var txt = String((res && res.text) || "").trim();
      if (!txt || (res && res.empty)) { call.lastBlob = null; sayLine(pick("heardNone"), false); setTimeout(resumeListening, 2500); return; }
      call.lastBlob = null;
      speed.lastText = txt.slice(0, 40);
      saveSpeed();
      pushChat("p", txt);
      liveReply(txt);
    }).catch(function (err) {
      var code2 = String((err && err.code) || "");
      if (code2 === "daily_cap" || code2 === "voice_daily_cap" || (err && err.status === 429)) {
        sayLine(pick("dailyCap"), true);
        showRetry(false);
        try { localStorage.setItem(MODE_KEY, "text"); } catch (e1) {}
        paintMode();
        return;
      }
      if (err && (err.status === 502 || code2 === "voice_failed")) { sayLine(pick("voiceFail"), true); showRetry(true); return; }
      var tag2 = code2 || ((err && err.status) ? "HTTP " + err.status : "network");
      sayLine(pick("netErr") + " · " + tag2, true);
      showRetry(true);
    });
  }

  function paintMicDiag() {
    if (!els.micDiag) return;
    var r = call.lastRec;
    if (!r) { els.micDiag.textContent = T("micDiagNone"); return; }
    els.micDiag.textContent = T("micDiagFmt")
      .replace("{a}", r.mime || "—")
      .replace("{b}", arDigits(String(Math.round((r.size || 0) / 1024))))
      .replace("{c}", arDigits((Math.round((r.dur || 0) / 100) / 10).toString()))
      .replace("{d}", arDigits(String(r.avg == null ? "—" : r.avg)))
      .replace("{q}", arDigits(String(r.avgRaw == null ? "—" : r.avgRaw)))
      .replace("{f}", "ec " + T("diagOff") + " · agc " + T("diagOn") + " · ns " + T("diagOn") + " · gain " + arDigits(String(MIC_GAIN)))
      .replace("{p}", arDigits(String(r.peak || 0)))
      .replace("{e}", (r.head || "—") + (r.ok ? " ✓" : " ✗"));
  }

  function resumeListening() {
    showRetry(false);
    if (!call.on) return;
    setCallState("listen");
    sayLine(pick("listening"), true);
    if (call.srPath) srStart();
    else startSegment();
  }

  function speakIt(text, done) {
    var finish = function () { if (done) setTimeout(done, 240); };
    speakOnce(text).then(finish, finish);
  }

  /* ==========================================================
     الأوراق: الإعدادات، مشاكل الصوت، البلاغ، الستيكرات
     ========================================================== */

  function openSheet(kind) {
    if (!built) return;
    closeSheets();
    closeEmoji();
    if (kind === "chat") {
      els.chatSheet.classList.remove("hidden");
      dockCompose("chat");
      renderChat();
    }
    else if (kind === "audio") els.audioSheet.classList.remove("hidden");
    else if (kind === "report") {
      if (els.reportMsg) els.reportMsg.textContent = "";
      els.reportSheet.classList.remove("hidden");
    } else els.sheet.classList.remove("hidden");
  }

  function closeSheets() {
    if (!built) return;
    els.sheet.classList.add("hidden");
    els.audioSheet.classList.add("hidden");
    els.reportSheet.classList.add("hidden");
    if (els.chatSheet) els.chatSheet.classList.add("hidden");
    dockCompose("board");
  }

  function doLogout() {
    /* «الخروج من اللعبة» = نطفي اللعبة ونرجع للتطبيق (مش تسجيل خروج من الحساب) */
    closeSheets();
    close();
  }

  function stickerPack() {
    var st = (root.__sadiq && root.__sadiq.state && root.__sadiq.state.settings) || {};
    return st.voiceGender === "f" ? "f" : "m";
  }

  function buildStickerGrid() {
    var W = root.WaneesStickers;
    if (!W || !els.stickerGrid) return;
    var pack = stickerPack();
    if (els.stickerGrid.getAttribute("data-pack") === pack && els.stickerGrid.childNodes.length) return;
    els.stickerGrid.setAttribute("data-pack", pack);
    els.stickerGrid.innerHTML = W.IDS.map(function (id) {
      return '<button type="button" class="ludo-sticker-cell" data-sticker="' + id + '">' + W.img(id, pack) + "</button>";
    }).join("");
  }

  function hideSay() {
    if (!els.say) return;
    els.say.classList.add("hidden");
    if (els.hint) els.hint.style.display = "";
  }

  /* ستيكر من صدام فوق دماغه، وونيس بيرد بستيكر فوق دماغه */
  function saySticker(id) {
    var W = root.WaneesStickers;
    if (!W || !W.has(id)) return;
    closeEmoji();
    var pack = stickerPack();
    showBubble("p", W.img(id, pack, "ludo-sticker-img"));
    setTimeout(function () {
      if (!built) return;
      var back = ["laugh", "smug", "think", "side-eye", "clap", "fire", "ok", "giggle", "thumbs-up"];
      var pick = back[Math.floor(Math.random() * back.length)];
      showBubble("c", W.img(pick, pack, "ludo-sticker-img"));
    }, 900);
  }

  function appBuild() {
    try {
      var sc = document.querySelector('script[src*="assets/app.js"]');
      var m = sc && /[?&]v=(\d+)/.exec(sc.getAttribute("src") || "");
      if (m) return m[1];
    } catch (e) {}
    return "0";
  }

  function sendReport() {
    if (!els.reportBox) return;
    var text = String(els.reportBox.value || "").trim();
    if (text.length < 3) { els.reportMsg.textContent = T("reportShort"); return; }
    var tr = root.SadiqTransport;
    var base = "";
    try { base = (tr && tr.backend) ? tr.backend() : ""; } catch (e) {}
    if (!base) { els.reportMsg.textContent = T("reportErr"); return; }

    var headers = { "Content-Type": "application/json" };
    try {
      var sess = tr.getSession ? tr.getSession() : null;
      if (sess && sess.token) headers.Authorization = "Bearer " + sess.token;
    } catch (e2) {}

    els.reportSend.disabled = true;
    els.reportMsg.textContent = "";
    fetch(base + "/api/suggestions", {
      method: "POST",
      headers: headers,
      body: JSON.stringify({
        text: ("[لودو] " + text).slice(0, 2000),
        page: "ludo",
        version: String(appBuild()),
        speed: (speed.at ? { tr: speed.tr, first: speed.first, full: speed.full, firstAudio: speed.firstAudio, tts: speed.tts, deltas: speed.deltas } : null),
        rec: call.lastRec || null,
        emptyTries: call.emptyTries || 0,
        replyMode: replyMode()
      })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function () { return r.ok; });
    }).then(function (ok) {
      els.reportSend.disabled = false;
      if (ok) {
        els.reportBox.value = "";
        els.reportMsg.textContent = T("reportOk");
        setTimeout(closeSheets, 1400);
      } else {
        els.reportMsg.textContent = T("reportErr");
      }
    }).catch(function () {
      els.reportSend.disabled = false;
      els.reportMsg.textContent = T("reportErr");
    });
  }

  /* ---------- الحفظ ---------- */

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) {}
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORE);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.tokens || !s.turn) return null;
      var k, i;
      for (k in s.tokens) {
        if (!s.tokens.hasOwnProperty(k)) continue;
        if (ACTIVE.indexOf(k) < 0) return null;
        if (!s.tokens[k] || s.tokens[k].length !== 4) return null;
        for (i = 0; i < 4; i++) {
          var v = s.tokens[k][i];
          if (typeof v !== "number" || v < -1 || v > START) return null;
        }
      }
      if (ACTIVE.indexOf(s.turn) < 0) return null;
      return { tokens: s.tokens, turn: s.turn, dice: 0, sixes: 0, winner: s.winner || null };
    } catch (e) {
      return null;
    }
  }

  function startNew() {
    gen++;                 /* كل كول باك قديم بقى ميت — ميقدرش يكتب في اللعبة الجديدة */
    turnSeq++;
    lastBeat = Date.now();
    note = null;
    S = newState();
    pending = null;
    busy = false;
    anim = {};
    lastRoll = { p: 0, c: 0 };
    clearMovable();
    if (els.diceP) els.diceP.classList.remove("rolling");
    if (els.diceC) els.diceC.classList.remove("rolling");
    if (els.cubeP) els.cubeP.classList.remove("tumbling");
    if (els.cubeC) els.cubeC.classList.remove("tumbling");
    closeSheets();
    closeEmoji();
    save();
    renderAll();
    renderDiceFor("p", 0);
    renderDiceFor("c", 0);
    if (els.status) els.status.textContent = "";
    paintDiceState();
  }

  /* ---------- الفتح والقفل ---------- */

  /* قياس فعلي: البورد بياخد بالظبط اللي فاضل في الشاشة — مفيش سكرول أبدًا */
  function fitBoard() {
    if (!built || !els.board || !els.bodyEl || !els.inner || !els.sec) return;
    if (document.activeElement === els.textIn) return;   /* الكيبورد مفتوح */
    var vv = root.visualViewport;
    var h = (vv && vv.height) || root.innerHeight || 0;
    if (h) els.sec.style.height = Math.round(h) + "px";
    var cs = getComputedStyle(els.bodyEl);
    var padV = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    var gap = parseFloat(getComputedStyle(els.inner).rowGap || "0") || 0;
    var others = 0, n = 0, i, kids = els.inner.children;
    for (i = 0; i < kids.length; i++) {
      if (kids[i] === els.board) continue;
      if (!kids[i].offsetParent) continue;
      var rh = kids[i].getBoundingClientRect().height;
      if (rh > 0) { others += rh; n++; }
    }
    var avail = els.bodyEl.clientHeight - padV - others - gap * n - 4;
    var maxW = Math.min(430, els.bodyEl.clientWidth - 24);
    els.board.style.width = Math.round(Math.max(140, Math.min(avail, maxW))) + "px";
  }

  function open() {
    build();
    refreshTexts();
    /* كل دخول جديد للقسم بيبدأ لعبة جديدة — لكن النداء المتكرر وانت جوّه ميعملش ريست */
    var entering = !els.sec.classList.contains("open");
    /* بنعمل لعبة جديدة بس لو مفيش لعبة شغالة. أي نداء تاني لـopen
       (أزرار الدخول بتنده أكتر من مرة) ميقدرش يمسح دور جاري. */
    if (!S || S.winner) {
      gen++;
      turnSeq++;
      S = newState();
      pending = null;
      busy = false;
      anim = {};
      lastRoll = { p: 0, c: 0 };
      lastBeat = Date.now();
    } else if (entering) {
      beat();
    }
    if (S.winner) {
      renderTokens();
      renderScores();
      renderDiceFor("p", lastRoll.p);
      renderDiceFor("c", lastRoll.c);
      paintOver();
      els.over.classList.remove("hidden");
      setStatus("");
      paintDiceState();
    } else {
      renderAll();
      if (S.turn !== HUMAN && !busy) cpuTurn();
    }
    els.sec.classList.add("open");
    els.sec.setAttribute("aria-hidden", "false");
    fitBoard();
    setTimeout(fitBoard, 60);
  }

  function close() {
    if (!built) return;
    if (els.reactRow) els.reactRow.classList.add("hidden");
    try { stopMyAudio(); } catch (e0) {}
    try { if (call.on) stopCall(); } catch (e) {}
    try { var tr = transport(); if (tr && tr.stopSpeaking) tr.stopSpeaking(); } catch (e2) {}
    if (els.say) els.say.classList.add("hidden");
    if (els.hint) els.hint.style.display = "";
    els.sec.classList.remove("open");
    els.sec.setAttribute("aria-hidden", "true");
  }

  /* ---------- زر الدخول في الإعدادات ---------- */

  function injectEntry() {
    if (document.getElementById("ludoEntryBtn")) return;
    var anchor = document.getElementById("vipBtn");
    var host = anchor && anchor.parentNode;
    if (!host) return;

    var btn = el("button", "card row-link");
    btn.id = "ludoEntryBtn";
    btn.type = "button";
    btn.setAttribute("data-no-i18n", "");
    btn.innerHTML =
      '<span class="ludo-entry-l">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/>' +
          '<circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/>' +
          '<circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/>' +
          '<circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>' +
          '<circle cx="8.5" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>' +
          '<circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>' +
        '</svg>' +
        '<span class="ludo-entry-t">' + T("entry") + '</span>' +
      '</span>' +
      '<svg class="ic-fwd" viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>';
    var stop = function (ev) {
      try { ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation(); } catch (e) {}
    };
    var enter = function (ev) {
      stop(ev);
      open();
      /* التطبيق ساعات بيعمل تنقل بعد الضغطة — بنتأكد إن الشاشة فاضلة مفتوحة */
      setTimeout(function () { if (!els.sec.classList.contains("open")) open(); }, 140);
      setTimeout(function () { if (!els.sec.classList.contains("open")) open(); }, 450);
      setTimeout(function () { if (!els.sec.classList.contains("open")) open(); }, 900);
    };
    /* بنمسك الحدث بدري (capture) عشان الصفحة الرئيسية ماتستقبلوش */
    ["pointerdown", "pointerup", "touchend", "click"].forEach(function (t) {
      btn.addEventListener(t, enter, true);
    });
    btn.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") { stop(ev); open(); }
    });
    host.insertBefore(btn, anchor);
  }

  /* ---------- الترجمة: نتابع تغيير اللغة ---------- */

  function watchLang() {
    try {
      var api = root.WaneesI18n;
      if (api && api.setLang && !api.__ludoWrapped) {
        var orig = api.setLang;
        api.setLang = function () {
          var r = orig.apply(this, arguments);
          try { refreshTexts(); } catch (e) {}
          return r;
        };
        api.__ludoWrapped = true;
      }
    } catch (e) {}
  }

  /* ---------- التشغيل ---------- */

  function boot() {
    watchLang();
    injectEntry();
    /* لو الإعدادات اتعملت من جديد لأي سبب، بنرجع نحقن الزر */
    try {
      var host = document.getElementById("vipBtn");
      if (host && host.parentNode) {
        var mo = new MutationObserver(function () { injectEntry(); });
        mo.observe(host.parentNode, { childList: true });
      }
    } catch (e) {}
    /* رابط مباشر للعبة: ?ludo=1 */
    try {
      if (location.search.indexOf("ludo=1") >= 0) {
        setTimeout(open, 60);
        setTimeout(function () { if (!els.sec.classList.contains("open")) open(); }, 700);
      }
    } catch (e2) {}
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }

  /* الواجهة العامة (للاختبار وللاستخدام من برّه لو احتاجنا) */
  if (root && typeof root === "object") {
    root.WaneesLudo = {
      /* ٢٣٤: نفس دالة رسم النرد — للتشخيص والاختبار */
      _renderDiceFor: function (who, v) { try { renderDiceFor(who, v); } catch (e) {} },
      /* ٢٣٥: تشخيص التفاعل — نفس دالة الإرسال */
      _react: function (id) { try { throwReaction(id); return true; } catch (e) { return String(e); } },
      open: open,
      close: close,
      startNew: startNew,
      micTest: function () { testMic(); },
      lastRec: function () { return call.lastRec || null; },
      state: function () { return S ? cloneState(S) : null; }
    };
  }

  /* للاختبار في Node: المنطق لوحده من غير DOM */
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      TRACK: TRACK, SAFE: SAFE, START: START, P: P, ACTIVE: ACTIVE,
      newState: newState, cloneState: cloneState, legalMoves: legalMoves,
      autoPick: autoPick, noteKeyFor: noteKeyFor,
      applyMove: applyMove, capturesAt: capturesAt, pickMove: pickMove,
      allHome: allHome, countHome: countHome, posOf: posOf,
      trackIndex: trackIndex, nextPlayer: nextPlayer
    };
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
