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
    p: {
      color: "#F3AD54", start: 0, box: [0, 0],
      yard: [[2, 2], [4, 2], [2, 4], [4, 4]],
      home: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
      tri: [[6.62, 6.95], [6.62, 8.05], [7.22, 7.05], [7.22, 7.95]]
    },
    c: {
      color: "#F7F1E6", start: 26, box: [9, 9],
      yard: [[11, 11], [13, 11], [11, 13], [13, 13]],
      home: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
      tri: [[8.38, 6.95], [8.38, 8.05], [7.78, 7.05], [7.78, 7.95]]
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
    recNow: ["جارٍ التسجيل… اضغط مرة أخرى للإرسال", "Recording… tap again to send"],
    thinking: ["ونيس بيفكر…", "Wanees is thinking…"],
    heardNone: ["لم أسمعك. اقترب من الميكروفون وحاول مرة أخرى.", "I didn't catch that. Move closer to the mic and try again."],
    noMic: ["هذا المتصفح لا يدعم التسجيل.", "This browser can't record audio."],
    micDenied: ["لم يُسمح باستخدام الميكروفون. اسمح به من إعدادات المتصفح.", "Microphone access was blocked. Allow it in the browser settings."],
    netErr: ["تعذّر الوصول الآن. تحقّق من الإنترنت وحاول مرة أخرى.", "Couldn't reach Wanees. Check your connection and try again."],
    noSession: ["المحادثة تحتاج حسابًا مرتبطًا. سجّل الدخول من الإعدادات.", "Talking needs a linked account. Sign in from Settings."],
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
  var busy = false;        /* حركة أو رمية جارية */
  var pending = null;      /* حركات متاحة مستنية اختيار اللاعب */
  var anim = {};           /* مواقع مؤقتة وقت الحركة */
  var els = {};
  var built = false;
  var tokenEls = [];
  var STORE = "wanees_ludo_v1";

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

    /* البيوت الأربعة */
    for (k in P) if (P.hasOwnProperty(k)) {
      var pl = P[k];
      var active = ACTIVE.indexOf(k) >= 0;
      var box = el("div", "ludo-yard" + (active ? "" : " off"));
      box.style.left = pct(pl.box[0]);
      box.style.top = pct(pl.box[1]);
      box.style.width = pct(6);
      box.style.height = pct(6);
      box.style.background = active ? hexA(pl.color, 0.09) : "rgba(255,255,255,.018)";
      box.style.borderColor = active ? hexA(pl.color, 0.38) : "rgba(255,255,255,.07)";
      cells.appendChild(box);

      /* دوائر مكان القطع في البيت */
      var i;
      for (i = 0; i < 4; i++) {
        var slot = el("span", "ludo-slot");
        slot.style.left = pct(pl.yard[i][0]);
        slot.style.top = pct(pl.yard[i][1]);
        slot.style.width = pct(1.15);
        slot.style.height = pct(1.15);
        slot.style.borderColor = active ? hexA(pl.color, 0.45) : "rgba(255,255,255,.09)";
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
            if (own && ACTIVE.indexOf(own) >= 0) {
              d.style.background = hexA(P[own].color, 0.34);
              d.style.borderColor = hexA(P[own].color, 0.6);
            }
          }
        } else {
          var owner = homeOwnerAt(x, y);
          if (owner && ACTIVE.indexOf(owner) >= 0) {
            d.className += " lane";
            d.style.background = hexA(P[owner].color, owner === "c" ? 0.80 : 0.72);
            d.style.borderColor = hexA(P[owner].color, 0.35);
          }
        }
        place(d, x, y);
        cells.appendChild(d);
      }
    }

    /* المنتصف: أربع مثلثات */
    var center = els.center;
    ["p", "g", "b", "c"].forEach(function (key) {
      var tri = el("span", "ludo-tri tri-" + key);
      var active = ACTIVE.indexOf(key) >= 0;
      tri.style.background = hexA(P[key].color, active ? 0.9 : 0.14);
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
        t.addEventListener("click", function (ev) {
          ev.preventDefault();
          var n = ev.currentTarget;
          onTokenTap(n.getAttribute("data-player"), +n.getAttribute("data-i"));
        });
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
        '<button class="icon-btn" id="ludoNew" type="button">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<path d="M20 12a8 8 0 1 1-2.35-5.65"/><path d="M20 4v4h-4"/>' +
          '</svg>' +
        '</button>' +
      '</header>' +
      '<div class="ludo-body">' +
        '<div class="ludo-inner">' +
        '<div class="ludo-top">' +
          '<span class="ludo-chip ludo-chip-p" id="ludoChipP"><i></i><em id="ludoNameP">أنت</em><b id="ludoScoreP">٠/٤</b></span>' +
          '<p class="ludo-status" id="ludoStatus"></p>' +
          '<span class="ludo-chip ludo-chip-c" id="ludoChipC"><i></i><em id="ludoNameC">ونيس</em><b id="ludoScoreC">٠/٤</b></span>' +
        '</div>' +
        '<div class="ludo-board" id="ludoBoard">' +
          '<div class="ludo-cells" id="ludoCells"></div>' +
          '<div class="ludo-center" id="ludoCenter"></div>' +
          '<div class="ludo-tokens" id="ludoTokens"></div>' +
          '<div class="ludo-over hidden" id="ludoOver">' +
            '<p id="ludoOverText"></p>' +
            '<button class="ludo-btn" id="ludoOverNew" type="button">لعبة جديدة</button>' +
          '</div>' +
        '</div>' +
        '<div class="ludo-foot">' +
          '<div class="ludo-actions">' +
            '<button class="ludo-mic" id="ludoMic" type="button">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3"/>' +
              '</svg>' +
            '</button>' +
            '<div class="ludo-dice-col">' +
              '<button class="ludo-dice" id="ludoDice" type="button">' +
                '<span class="ludo-pips" id="ludoPips"></span>' +
                '<span class="ludo-q" id="ludoQ">؟</span>' +
              '</button>' +
              '<p class="ludo-dice-cap" id="ludoDiceCap"></p>' +
            '</div>' +
          '</div>' +
          '<p class="ludo-hint" id="ludoHint"></p>' +
          '<p class="ludo-say hidden" id="ludoSay"></p>' +
        '</div>' +
        '</div>' +
      '</div>';

    document.body.appendChild(sec);

    els.sec = sec;
    els.cells = sec.querySelector("#ludoCells");
    els.center = sec.querySelector("#ludoCenter");
    els.tokens = sec.querySelector("#ludoTokens");
    els.board = sec.querySelector("#ludoBoard");
    els.dice = sec.querySelector("#ludoDice");
    els.pips = sec.querySelector("#ludoPips");
    els.q = sec.querySelector("#ludoQ");
    els.diceCap = sec.querySelector("#ludoDiceCap");
    els.mic = sec.querySelector("#ludoMic");
    els.say = sec.querySelector("#ludoSay");
    els.chipP = sec.querySelector("#ludoChipP");
    els.chipC = sec.querySelector("#ludoChipC");
    els.nameP = sec.querySelector("#ludoNameP");
    els.nameC = sec.querySelector("#ludoNameC");
    els.status = sec.querySelector("#ludoStatus");
    els.hint = sec.querySelector("#ludoHint");
    els.scoreP = sec.querySelector("#ludoScoreP");
    els.scoreC = sec.querySelector("#ludoScoreC");
    els.over = sec.querySelector("#ludoOver");
    els.overText = sec.querySelector("#ludoOverText");
    els.overNew = sec.querySelector("#ludoOverNew");
    els.title = sec.querySelector("#ludoTitle");
    els.back = sec.querySelector("#ludoBack");
    els.newBtn = sec.querySelector("#ludoNew");

    /* النرد: ٩ نقط */
    var pips = "";
    for (var i = 0; i < 9; i++) pips += '<span class="ludo-pip off"></span>';
    els.pips.innerHTML = pips;

    buildBoard();

    els.back.addEventListener("click", close);
    els.newBtn.addEventListener("click", startNew);
    els.overNew.addEventListener("click", startNew);
    els.dice.addEventListener("click", humanRoll);
    els.mic.addEventListener("click", toggleMic);
    if (!canTalk()) { els.mic.style.display = "none"; els.mic.setAttribute("aria-hidden", "true"); }
  }

  function refreshTexts() {
    if (!built) return;
    readLang();
    els.title.textContent = T("title");
    els.hint.textContent = T("hint");
    els.back.setAttribute("aria-label", T("back"));
    els.newBtn.setAttribute("aria-label", T("newGame"));
    els.newBtn.setAttribute("title", T("newGame"));
    els.dice.setAttribute("aria-label", T("dice"));
    if (els.mic) els.mic.setAttribute("aria-label", T("mic"));
    els.overNew.textContent = T("newGame");
    if (els.nameP) els.nameP.textContent = T("you");
    if (els.nameC) els.nameC.textContent = T("cpu");
    if (els.q) els.q.textContent = lang === "en" ? "?" : "؟";
    var entry = document.getElementById("ludoEntryBtn");
    if (entry) {
      var lbl = entry.querySelector(".ludo-entry-t");
      if (lbl) lbl.textContent = T("entry");
    }
    if (S) {
      renderScores();
      if (!S.winner) setStatus(statusKey());
      else els.overText.textContent = S.winner === HUMAN ? T("youWin") : T("cpuWin");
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

  function renderDice(v) {
    var map = {
      1: [4],
      2: [0, 8],
      3: [0, 4, 8],
      4: [0, 2, 6, 8],
      5: [0, 2, 4, 6, 8],
      6: [0, 2, 3, 5, 6, 8]
    };
    var on = map[v] || [];
    var pips = els.pips.children, i;
    for (i = 0; i < 9; i++) {
      pips[i].className = "ludo-pip" + (on.indexOf(i) >= 0 ? "" : " off");
    }
    if (els.dice) els.dice.classList.toggle("empty", !v);
  }

  function renderScores() {
    els.scoreP.textContent = num(countHome(S, "p")) + "/" + num(4);
    els.scoreC.textContent = num(countHome(S, "c")) + "/" + num(4);
  }

  function statusKey() {
    if (!S) return "yourTurn";
    if (S.turn === HUMAN) return pending ? "choose" : "yourTurn";
    return "cpuTurn";
  }

  function setStatus(key) {
    els.status.textContent = typeof key === "string" ? T(key) : String(key || "");
  }

  function renderAll() {
    renderTokens();
    renderScores();
    renderDice(S.dice);
    els.over.classList.add("hidden");
    setStatus(statusKey());
    paintDiceState();
  }

  function paintDiceState() {
    var mine = !S || S.turn === HUMAN;
    var on = !!(S && !S.winner && S.turn === HUMAN && !busy);
    els.dice.classList.toggle("ready", on);
    els.dice.disabled = !on;
    els.dice.classList.toggle("turn-p", mine);
    els.dice.classList.toggle("turn-c", !mine);
    if (els.diceCap) els.diceCap.textContent = mine ? T("diceMine") : T("diceHis");
    var live = !!(S && !S.winner);
    if (els.chipP) els.chipP.classList.toggle("on", live && mine);
    if (els.chipC) els.chipC.classList.toggle("on", live && !mine);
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

  function rollAnim() {
    els.dice.classList.add("rolling");
    var ticks = 5, i;
    var chain = Promise.resolve();
    for (i = 0; i < ticks; i++) {
      (function () {
        chain = chain.then(function () {
          renderDice(1 + Math.floor(Math.random() * 6));
          return wait(65);
        });
      })();
    }
    return chain.then(function () {
      els.dice.classList.remove("rolling");
      var v = 1 + Math.floor(Math.random() * 6);
      renderDice(v);
      return v;
    });
  }

  function animateMove(player, mv) {
    var key = player + mv.i;
    if (mv.from <= YARD) {
      anim[key] = 0;
      renderTokens();
      return wait(260).then(function () { delete anim[key]; });
    }
    var chain = Promise.resolve(), s;
    for (s = mv.from + 1; s <= mv.to; s++) {
      (function (step) {
        chain = chain.then(function () {
          anim[key] = step;
          renderTokens();
          return wait(92);
        });
      })(s);
    }
    return chain.then(function () { delete anim[key]; });
  }

  function humanRoll() {
    if (busy || !S || S.winner || S.turn !== HUMAN || pending) return;
    busy = true;
    paintDiceState();
    rollAnim().then(function (v) {
      S.dice = v;
      var moves = legalMoves(S, HUMAN, v);

      if (!moves.length) {
        setStatus("noMove");
        return wait(900).then(function () {
          busy = false;
          endTurn();
        });
      }
      if (moves.length === 1) {
        pending = moves;
        paintMovable(moves);
        return wait(430).then(function () {
          pending = null;
          clearMovable();
          return doMove(moves[0], v);
        });
      }
      pending = moves;
      paintMovable(moves);
      setStatus("choose");
      busy = false;
      paintDiceState();
    });
  }

  function onTokenTap(player, i) {
    if (busy || !pending || !S || S.turn !== HUMAN || player !== HUMAN) return;
    var mv = null, k;
    for (k = 0; k < pending.length; k++) if (pending[k].i === i) mv = pending[k];
    if (!mv) return;
    pending = null;
    clearMovable();
    busy = true;
    paintDiceState();
    doMove(mv, S.dice);
  }

  function doMove(mv, roll) {
    var player = S.turn;
    return animateMove(player, mv).then(function () {
      var r = applyMove(S, player, mv, roll);
      S = r.state;
      save();
      renderTokens();
      renderScores();

      if (S.winner) {
        busy = false;
        paintDiceState();
        els.overText.textContent = S.winner === HUMAN ? T("youWin") : T("cpuWin");
        els.over.classList.remove("hidden");
        setStatus("");
        return;
      }

      if (r.extra) {
        setStatus("extra");
        return wait(520).then(function () {
          busy = false;
          if (S.turn === HUMAN) { paintDiceState(); setStatus("yourTurn"); }
          else cpuTurn();
        });
      }

      return wait(280).then(function () {
        busy = false;
        endTurn();
      });
    });
  }

  function endTurn() {
    if (!S || S.winner) return;
    S.sixes = 0;
    S.turn = nextPlayer(S.turn);
    S.dice = 0;
    save();
    renderDice(0);
    if (S.turn === HUMAN) {
      setStatus("yourTurn");
      paintDiceState();
    } else {
      cpuTurn();
    }
  }

  function cpuTurn() {
    if (!S || S.winner || S.turn === HUMAN || busy) return;
    busy = true;
    setStatus("cpuTurn");
    paintDiceState();
    wait(600).then(function () {
      return rollAnim();
    }).then(function (v) {
      S.dice = v;
      var moves = legalMoves(S, S.turn, v);
      if (!moves.length) {
        setStatus("noMove");
        return wait(760).then(function () {
          busy = false;
          endTurn();
        });
      }
      var mv = pickMove(S, S.turn, v, moves);
      pending = moves;
      paintMovable(moves);
      return wait(480).then(function () {
        pending = null;
        clearMovable();
        return doMove(mv, v);
      });
    });
  }

  /* ==========================================================
     الكلام مع ونيس أثناء اللعب
     بيمشي على نفس طبقة الصوت اللي في التطبيق (SadiqTransport):
     تحويل الكلام لنص، وبعدين رد من الموديل، وبعدين صوت.
     ========================================================== */

  var TALK_SYS = [
    "أنت ونيس، وبتلعب لودو دلوقتي مع صاحبك، وهو بيكلمك بصوته وأنت بترد عليه بصوتك.",
    "اتكلم بالعامية المصرية زي شخصيتك العادية، وردودك قصيرة جدًا: سطر واحد، أقل من ٢٠ كلمة.",
    "علّق على اللعبة بخفة: لما ياخد قطعة منك اشتكي بمزاح، ولما يقع في خطر نبهه بلطف.",
    "ممنوع تقول إنك موديل أو ذكاء اصطناعي، وممنوع تشرح القواعد إلا لو سأل.",
    "لو سألك عن حاجة برّه اللعبة رد باختصار في سطر ورجّع الكلام للعبة."
  ].join("\n");

  var talk = { rec: null, stream: null, chunks: [], active: false, busy: false, timer: 0, hideTimer: 0, hist: [] };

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

  function setMicUI(rec) {
    if (!els.mic) return;
    els.mic.classList.toggle("rec", !!rec);
    els.mic.disabled = !rec && talk.busy;
  }

  function toggleMic() {
    if (talk.busy) return;
    if (talk.active) { stopTalk(); return; }
    startTalk();
  }

  function startTalk() {
    if (!canTalk()) { sayLine(T("noMic")); return; }
    var tr = transport();
    try { if (tr.stopSpeaking) tr.stopSpeaking(); } catch (e) {}

    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      talk.stream = stream;
      talk.chunks = [];
      var mime = "";
      ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].forEach(function (m) {
        if (!mime && root.MediaRecorder.isTypeSupported && root.MediaRecorder.isTypeSupported(m)) mime = m;
      });
      try { talk.rec = new root.MediaRecorder(stream, mime ? { mimeType: mime } : undefined); }
      catch (e) { talk.rec = new root.MediaRecorder(stream); }
      talk.rec.ondataavailable = function (ev) {
        if (ev.data && ev.data.size) talk.chunks.push(ev.data);
      };
      talk.rec.onstop = function () { finishTalk(); };
      talk.active = true;
      setMicUI(true);
      sayLine(T("recNow"), true);
      /* أول ٢٠٠ مللي في أندرويد بتبقى ساكتة */
      setTimeout(function () { try { talk.rec.start(500); } catch (e) {} }, 200);
      talk.timer = setTimeout(function () { if (talk.active) stopTalk(); }, 20000);
    }).catch(function () {
      setMicUI(false);
      sayLine(T("micDenied"));
    });
  }

  function stopTalk() {
    if (!talk.active) return;
    talk.active = false;
    clearTimeout(talk.timer);
    try { talk.rec.stop(); } catch (e) { finishTalk(); }
  }

  function finishTalk() {
    try { if (talk.stream) talk.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    talk.stream = null;
    var blob = null;
    try { blob = new Blob(talk.chunks, { type: (talk.chunks[0] && talk.chunks[0].type) || "audio/webm" }); } catch (e) {}
    talk.chunks = [];
    setMicUI(false);
    if (!blob || !blob.size) { sayLine(T("heardNone")); return; }

    talk.busy = true;
    setMicUI(false);
    sayLine(T("thinking"), true);
    var tr = transport();
    tr.transcribe(blob).then(function (res) {
      var text = String((res && res.text) || "").trim();
      if (!text) { talk.busy = false; setMicUI(false); sayLine(T("heardNone")); return; }
      askWanees(text);
    }).catch(function (err) {
      talk.busy = false;
      setMicUI(false);
      sayLine(err && err.status === 401 ? T("noSession") : T("netErr"));
    });
  }

  function gameContext() {
    if (!S) return "";
    var me = countHome(S, "p"), him = countHome(S, "c");
    return "الوضع دلوقتي: صاحبك عنده " + me + " من ٤ قطع في المنتصف، وإنت عندك " + him +
      ". آخر رقم نرد: " + (S.dice || "لسه") + ". الدور: " + (S.turn === HUMAN ? "صاحبك" : "إنت") + ".";
  }

  function askWanees(text) {
    var tr = transport();
    if (!tr) { talk.busy = false; sayLine(T("noMic")); return; }
    sayLine(T("youSaid") + text, true, "me");
    var msgs = [{ role: "system", content: TALK_SYS + "\n" + gameContext() }];
    for (var i = 0; i < talk.hist.length; i++) msgs.push(talk.hist[i]);
    msgs.push({ role: "user", content: text });

    tr.chat({ messages: msgs, maxTokens: 140, search: false }).then(function (raw) {
      var reply = String(raw || "").trim();
      talk.busy = false;
      setMicUI(false);
      if (!reply) { sayLine(T("netErr")); return; }
      talk.hist.push({ role: "user", content: text }, { role: "assistant", content: reply });
      if (talk.hist.length > 8) talk.hist = talk.hist.slice(-8);
      sayLine(T("waneesSaid") + reply, false, "them");
      speakIt(reply);
    }).catch(function (err) {
      talk.busy = false;
      setMicUI(false);
      sayLine(err && err.status === 401 ? T("noSession") : T("netErr"));
    });
  }

  function speakIt(text) {
    var tr = transport();
    if (!tr || !tr.speak) return;
    var st = (root.__sadiq && root.__sadiq.state && root.__sadiq.state.settings) || {};
    var opts = {
      voiceURI: st.voiceURI,
      rate: 0.95,
      dialect: st.dialect,
      gender: st.voiceGender === "f" ? "f" : "m",
      onFallback: function () {}
    };
    try {
      var p = tr.speak(text, opts);
      if (p && p.catch) p.catch(function () {
        try { if (tr.speakDevice) tr.speakDevice(text, opts); } catch (e) {}
      });
    } catch (e) {
      try { if (tr.speakDevice) tr.speakDevice(text, opts); } catch (e2) {}
    }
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
    S = newState();
    pending = null;
    busy = false;
    anim = {};
    clearMovable();
    save();
    renderAll();
  }

  /* ---------- الفتح والقفل ---------- */

  function open() {
    build();
    refreshTexts();
    if (!S) S = load() || newState();
    if (!S) S = newState();
    if (S.winner) {
      renderTokens();
      renderScores();
      renderDice(0);
      els.overText.textContent = S.winner === HUMAN ? T("youWin") : T("cpuWin");
      els.over.classList.remove("hidden");
      setStatus("");
      paintDiceState();
    } else {
      renderAll();
      if (S.turn !== HUMAN && !busy) cpuTurn();
    }
    els.sec.classList.add("open");
    els.sec.setAttribute("aria-hidden", "false");
  }

  function close() {
    if (!built) return;
    try { if (talk.active) stopTalk(); } catch (e) {}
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
    btn.addEventListener("click", open);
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
      if (location.search.indexOf("ludo=1") >= 0) setTimeout(open, 60);
    } catch (e2) {}
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }

  /* الواجهة العامة (للاختبار وللاستخدام من برّه لو احتاجنا) */
  if (root && typeof root === "object") {
    root.WaneesLudo = {
      open: open,
      close: close,
      startNew: startNew,
      state: function () { return S ? cloneState(S) : null; }
    };
  }

  /* للاختبار في Node: المنطق لوحده من غير DOM */
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      TRACK: TRACK, SAFE: SAFE, START: START, P: P, ACTIVE: ACTIVE,
      newState: newState, cloneState: cloneState, legalMoves: legalMoves,
      applyMove: applyMove, capturesAt: capturesAt, pickMove: pickMove,
      allHome: allHome, countHome: countHome, posOf: posOf,
      trackIndex: trackIndex, nextPlayer: nextPlayer
    };
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
