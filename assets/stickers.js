/* ============================================================
   Wanees · ستيكرات (SVG مرسومة بإيدنا، مفيش صور ولا خطوط جاهزة)
   عيلتين بنفس الأسلوب ونفس الباليت:
     m = زغلول  (ولدي، شعر قصير، تيشيرت تركواز)
     f = نونو    (بنوتة، شعر طويل وكحكة، توب بنفسجي)
   24 تعبير في كل عيلة، بنفس الـ ids.
   ============================================================ */
window.WaneesStickers = (function () {
  "use strict";

  var INK = "#241A3D", WHITE = "#FFFFFF", CREAM = "#FBF6EC";
  var SKIN_M = "#EFAE74", SKIN_M2 = "#D98F55", SKIN_F = "#F7C79B";
  var HAIR = "#2A2140", AMBER = "#F3AD54", AMBER2 = "#E08C33";
  var TEAL = "#3FBFA8", RED = "#E4573D", PINK = "#F49AB6", BLUE = "#6FB3D9", PURP = "#8A79E8";

  function st(w) { return ' stroke="' + INK + '" stroke-width="' + (w || 4) + '" stroke-linejoin="round" stroke-linecap="round"'; }
  function line(x1, y1, x2, y2, w) { return '<path d="M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2 + '" fill="none"' + st(w || 4) + '/>'; }
  function curve(d, w) { return '<path d="' + d + '" fill="none"' + st(w || 4) + '/>'; }
  function shape(d, fill, w) { return '<path d="' + d + '" fill="' + fill + '"' + st(w || 4) + '/>'; }

  /* ---------------- عيون ---------------- */
  function eye(x, y, r, dx, dy) {
    return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + WHITE + '"' + st(3) + '/>' +
      '<circle cx="' + (x + (dx || 0)) + '" cy="' + (y + (dy || 0)) + '" r="' + (Math.max(2.3, r * 0.5)).toFixed(1) + '" fill="' + INK + '"/>';
  }
  function arcEye(x, y, up) {
    return '<path d="M' + (x - 6) + ' ' + y + 'q6 ' + (up ? -8 : 8) + ' 12 0" fill="none"' + st(3.6) + '/>';
  }
  var EYES = {
    open: function (dx, dy) { return eye(46, 56, 5.6, dx, dy) + eye(74, 56, 5.6, dx, dy); },
    wide: function () { return eye(46, 55, 7.4, 0, 0) + eye(74, 55, 7.4, 0, 0); },
    happy: function () { return arcEye(46, 58, 1) + arcEye(74, 58, 1); },
    closed: function () { return arcEye(46, 56, 0) + arcEye(74, 56, 0); },
    half: function (dx) {
      var d = dx || 0;
      return line(38, 52, 54, 52, 4) + '<circle cx="' + (46 + d) + '" cy="59" r="3" fill="' + INK + '"/>' +
        line(66, 52, 82, 52, 4) + '<circle cx="' + (74 + d) + '" cy="59" r="3" fill="' + INK + '"/>';
    },
    hearts: function () { return heart(46, 56, 0.95) + heart(74, 56, 0.95); },
    squeeze: function () { return arcEye(46, 57, 1) + arcEye(74, 57, 1); },
    up: function (dx) { return eye(46, 54, 5.4, dx || 0, -2) + eye(74, 54, 5.4, dx || 0, -2); }
  };

  /* ---------------- حواجب ---------------- */
  var curPack = "m";
  function bw(w) { return curPack === "m" ? (w === "fat" ? 5.8 : w + 1.4) : w; }
  var BROWS = {
    neutral: function () { return line(39, 48, 53, 48, bw(4.2)) + line(67, 48, 81, 48, bw(4.2)); },
    angry: function () { return line(38, 44, 53, 51, bw(4.4)) + line(67, 51, 82, 44, bw(4.4)); },
    sad: function () { return line(38, 53, 53, 46, bw(4.2)) + line(67, 46, 82, 53, bw(4.2)); },
    raised: function () { return line(39, 43, 53, 42, bw(4.2)) + line(67, 42, 81, 43, bw(4.2)); },
    one: function () { return line(39, 42, 53, 41, bw(4.2)) + line(67, 49, 81, 49, bw(4.2)); },
    flat: function () { return line(40, 49, 53, 49, bw(4.4)) + line(67, 49, 80, 49, bw(4.4)); }
  };

  /* ---------------- بوق ---------------- */
  var M = {
    openLaugh: function () {
      return shape('M43 70Q60 100 77 70Z', INK, 3.4) + '<path d="M52 84Q60 95 68 84Z" fill="' + RED + '"/>' +
        '<path d="M46 71h28v3.4H46z" fill="' + WHITE + '"/>';
    },
    happyOpen: function () {
      return shape('M45 72Q60 95 75 72Z', INK, 3.4) + '<path d="M52 82Q60 92 68 82Z" fill="' + RED + '"/>';
    },
    grin: function () {
      return shape('M45 73h30v3a15 12 0 0 1-30 0z', WHITE, 3.4) + line(52, 74, 52, 82, 2) + line(60, 74, 60, 84, 2) + line(68, 74, 68, 82, 2);
    },
    smile: function () { return curve('M48 76q12 12 24 0', 4); },
    smirk: function () { return curve('M45 77q14 11 29-6', 4.2); },
    small: function () { return curve('M53 78q7 6 14 0', 4); },
    flat: function () { return line(48, 79, 72, 79, 4); },
    frown: function () { return curve('M48 82q12-12 24 0', 4); },
    wavy: function () { return curve('M46 79q5-7 10 0t10 0', 3.8); },
    o: function () { return '<ellipse cx="60" cy="79" rx="6" ry="7" fill="' + INK + '"/>'; },
    kiss: function () { return shape('M53 76q7-7 14 0q-7 11-14 0z', RED, 3.2); },
    gritted: function () {
      return '<rect x="46" y="73" width="28" height="11" rx="3" fill="' + WHITE + '"' + st(3.2) + '/>' +
        line(53, 74, 53, 83, 2) + line(60, 74, 60, 83, 2) + line(67, 74, 67, 83, 2);
    },
    wail: function () { return shape('M50 71q10 21 20 0q-10-4-20 0z', INK, 3.2); },
    tongue: function () { return curve('M48 76q12 12 24 0', 4) + shape('M54 81q6 10 12 0z', PINK, 2.6); }
  };

  /* ---------------- زينة ---------------- */
  function blush(a) {
    var o = a === undefined ? 0.5 : a;
    return '<ellipse cx="39" cy="70" rx="6.4" ry="3.6" fill="' + PINK + '" opacity="' + o + '"/>' +
      '<ellipse cx="81" cy="70" rx="6.4" ry="3.6" fill="' + PINK + '" opacity="' + o + '"/>';
  }
  function heart(cx, cy, s, fill) {
    var f = fill || RED;
    return '<g transform="translate(' + cx + ' ' + cy + ') scale(' + s + ')">' +
      '<path d="M0 12C-8 5-11-1-7-5-4-8 0-6 0-3 0-6 4-8 7-5 11-1 8 5 0 12Z" fill="' + f + '"' + st(3) + '/></g>';
  }
  function sparkle(x, y, s, f) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' +
      '<path d="M0-8l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="' + (f || AMBER) + '"/></g>';
  }
  function drop(x, y, s, f) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' +
      '<path d="M0-9c4 7 7 10 7 13a7 7 0 0 1-14 0c0-3 3-6 7-13z" fill="' + (f || BLUE) + '"' + st(2.8) + '/></g>';
  }
  function tears() {
    return '<path d="M43 63c-2 7-2 13 0 19" fill="none" stroke="' + BLUE + '" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M77 63c2 7 2 13 0 19" fill="none" stroke="' + BLUE + '" stroke-width="5" stroke-linecap="round"/>' +
      drop(43, 88, 0.9) + drop(77, 88, 0.9);
  }
  function steam() {
    return curve('M22 44c-5-3-5-9-1-12', 3.2) + curve('M98 44c5-3 5-9 1-12', 3.2);
  }
  function motion() { return curve('M20 34l-7-5', 3.4) + curve('M100 34l7-5', 3.4); }
  function angerMark(x, y) {
    return '<g transform="translate(' + x + ' ' + y + ')">' +
      '<path d="M-7-7l5 5M7-7l-5 5M-7 7l5-5M7 7l-5-5" fill="none" stroke="' + RED + '" stroke-width="3.2" stroke-linecap="round"/></g>';
  }
  function bang(x, y) {
    return '<g transform="translate(' + x + ' ' + y + ')">' +
      '<path d="M0-11v13" stroke="' + RED + '" stroke-width="6" stroke-linecap="round"/>' +
      '<circle cx="0" cy="9" r="3.6" fill="' + RED + '"/></g>';
  }
  function ask(x, y) {
    return '<g transform="translate(' + x + ' ' + y + ')">' +
      '<path d="M-6-6a6 6 0 1 1 7 6v3" fill="none" stroke="' + AMBER + '" stroke-width="4" stroke-linecap="round"/>' +
      '<circle cx="1" cy="10" r="2.8" fill="' + AMBER + '"/></g>';
  }
  function zzz(x, y, s) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')" fill="none" stroke="' + AMBER + '" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M0 0h10l-10 10h10"/><path d="M16-12h7l-7 7h7" stroke-width="2.8"/></g>';
  }
  function dots(x, y) {
    return '<circle cx="' + x + '" cy="' + y + '" r="2.6" fill="' + AMBER + '"/>' +
      '<circle cx="' + (x + 6) + '" cy="' + (y - 8) + '" r="3.4" fill="' + AMBER + '"/>' +
      '<circle cx="' + (x + 13) + '" cy="' + (y - 18) + '" r="4.2" fill="' + AMBER + '"/>';
  }
  function flame(x, y, s) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' +
      shape('M0 12c-8 0-13-6-13-12 0-7 6-10 9-16 0 7 4 7 6 11 1-2 1-4 0-6 6 4 10 9 10 12 0 6-5 11-12 11z', RED, 3.2) +
      '<path d="M0 9c-4 0-7-3-7-7 0-4 3-6 5-9 0 4 3 5 3 7 2-1 6 1 6 5s-3 4-7 4z" fill="' + AMBER + '"/></g>';
  }

  /* ---------------- إيدين ---------------- */
  function palm(sk, x, y, rot, sc) {
    return '<g transform="translate(' + x + ' ' + y + ') rotate(' + rot + ') scale(' + sc + ')">' +
      shape('M-13 2v-5a4 4 0 0 1 8 0v-2a4 4 0 0 1 8 0v2a4 4 0 0 1 8 0v2a4 4 0 0 1 8 0v7c0 9-7 15-16 15S-13 11-13 2z', sk, 3.6) + '</g>';
  }
  function thumbUp(sk, x, y, rot, sc) {
    return '<g transform="translate(' + x + ' ' + y + ') rotate(' + rot + ') scale(' + sc + ')">' +
      shape('M-13 3h6c1-6 4-11 8-14 4-3 8 0 6 5l-2 5h5c4 0 7 3 6 8l-2 8c-1 4-4 6-8 6h-9c-4 0-8-3-8-8z', sk, 3.6) + '</g>';
  }
  function okHand(sk, x, y, rot, sc) {
    return '<g transform="translate(' + x + ' ' + y + ') rotate(' + rot + ') scale(' + sc + ')">' +
      '<circle cx="-5" cy="-9" r="5" fill="none"' + st(3.4) + '/>' +
      shape('M-12 2h6c2-6 5-9 9-10 5-1 8 3 7 8l-1 5h4c4 0 6 3 5 7l-2 6c-1 4-4 6-8 6h-10c-4 0-7-3-7-8z', sk, 3.6) + '</g>';
  }
  function cup(x, y) {
    return '<g transform="translate(' + x + ' ' + y + ')">' +
      shape('M-11-6h22l-3 18a5 5 0 0 1-5 4h-6a5 5 0 0 1-5-4z', CREAM, 3.6) +
      '<path d="M11-2h4a4 4 0 0 1 0 8h-5" fill="none"' + st(3.4) + '/>' +
      '<path d="M-6-10h12" stroke="' + AMBER + '" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M-5-16c2-3-2-5 0-8M2-16c2-3-2-5 0-8" fill="none" stroke="' + AMBER + '" stroke-width="2.6" stroke-linecap="round" opacity=".85"/></g>';
  }

  /* ---------------- الوشوش نفسها ---------------- */
  var clipSeq = 0;
  function hairClip(id, path, sk) {
    return '<clipPath id="' + id + '"><circle cx="60" cy="60" r="33"/></clipPath>' +
      '<g clip-path="url(#' + id + ')">' +
      '<path d="' + path + '" fill="' + HAIR + '"' + st(4) + '/></g>';
  }
  var MALE_FACE = 'M60 26c18 0 31 11 33 27 1 9 0 17-4 23-6 9-16 15-29 15s-23-6-29-15c-4-6-5-14-4-23 2-16 15-27 33-27z';
  function maleHead(inner, sk) {
    var cid = "wsm" + (++clipSeq);
    return shape('M18 120c2-18 18-27 42-27s40 9 42 27z', TEAL, 4) +
      '<rect x="50" y="76" width="20" height="20" rx="6" fill="' + sk + '"' + st(4) + '/>' +
      '<circle cx="25" cy="64" r="6" fill="' + sk + '"' + st(4) + '/>' +
      '<circle cx="95" cy="64" r="6" fill="' + sk + '"' + st(4) + '/>' +
      shape(MALE_FACE, sk, 4) +
      /* دقن خفيفة على الفك وشنب — باينين على ١٢٠px */
      '<path d="M33 71c2 16 12 25 27 25s25-9 27-25c-5 12-15 17-27 17s-22-5-27-17z" fill="' + SKIN_M2 + '" opacity=".5"/>' +
      '<path d="M47 67q13-6 26 0q-13 6-26 0z" fill="' + SKIN_M2 + '" opacity=".85"/>' +
      /* شعر قصير: خط شعر واضح من غير كحكة ولا شعر طويل */
      '<clipPath id="' + cid + '"><path d="' + MALE_FACE + '"/></clipPath>' +
      '<g clip-path="url(#' + cid + ')">' +
      '<path d="M24 63Q60 16 96 63L96 8L24 8Z" fill="' + HAIR + '"' + st(4) + '/></g>' +
      /* سيبت سايد */
      inner;
  }
  function femaleHead(inner, sk) {
    var cid = "wsf" + (++clipSeq);
    return shape('M16 120c2-18 18-27 44-27s42 9 44 27z', PURP, 4) +
      shape('M14 98c-2-33 19-56 46-56s48 23 46 56c0 7-2 13-5 18h-12c3-7 4-14 2-20-4-12-15-18-31-18s-27 6-31 18c-2 6-1 13 2 20H19c-3-5-5-11-5-18z', HAIR, 4) +
      '<circle cx="60" cy="18" r="10" fill="' + HAIR + '"' + st(4) + '/>' +
      '<rect x="52" y="78" width="16" height="18" rx="7" fill="' + sk + '"' + st(4) + '/>' +
      '<circle cx="28" cy="64" r="5.5" fill="' + sk + '"' + st(4) + '/>' +
      '<circle cx="92" cy="64" r="5.5" fill="' + sk + '"' + st(4) + '/>' +
      '<circle cx="60" cy="60" r="33" fill="' + sk + '"' + st(4) + '/>' +
      hairClip(cid, 'M22 48Q60 21 98 46L98 8L22 8Z', sk) +
      '<circle cx="28" cy="72" r="2.8" fill="' + AMBER + '"/>' +
      '<circle cx="92" cy="72" r="2.8" fill="' + AMBER + '"/>' +
      inner;
  }

  /* ---------------- 24 تعبير ---------------- */
  var DEF = {
    "laugh": function (sk) {
      return EYES.happy() + BROWS.neutral() + M.openLaugh() + blush(.35) + motion();
    },
    "laugh-hard": function (sk) {
      return EYES.squeeze() + BROWS.raised() + M.openLaugh() + tears() +
        curve('M30 26l-8-7', 3.4) + curve('M90 26l8-7', 3.4) + blush(.45);
    },
    "giggle": function (sk) {
      return EYES.closed() + BROWS.neutral() + M.small() + blush(.6) +
        palm(sk, 60, 87, 0, .8) + curve('M28 34l-6-6', 3);
    },
    "love": function (sk) {
      return EYES.hearts() + BROWS.raised() + M.smile() + blush(.55) + heart(97, 30, .8, RED) + heart(23, 40, .55, PINK);
    },
    "love-eyes": function (sk) {
      return EYES.hearts() + BROWS.raised() + M.happyOpen() + blush(.6) +
        heart(20, 32, .9, RED) + heart(101, 26, .7, PINK) + sparkle(30, 22, .8);
    },
    "kiss": function (sk) {
      return EYES.closed() + BROWS.neutral() + M.kiss() + blush(.65) + heart(96, 34, .85, RED);
    },
    "sad": function (sk) {
      return EYES.open(0, 2) + BROWS.sad() + M.frown() + drop(74, 74, .85) ;
    },
    "cry": function (sk) {
      return EYES.closed() + BROWS.sad() + M.wail() + tears() + blush(.4);
    },
    "angry": function (sk) {
      return EYES.open(0, 1) + BROWS.angry() + M.gritted() + steam() + angerMark(88, 34);
    },
    "annoyed": function (sk) {
      return EYES.half(0) + BROWS.flat() + M.flat() + angerMark(90, 36);
    },
    "shocked": function (sk) {
      return EYES.wide() + BROWS.raised() + M.o() + bang(95, 30) + curve('M30 26l-7-6', 3);
    },
    "confused": function (sk) {
      return EYES.open(0, 0) + BROWS.one() + M.wavy() + ask(94, 34);
    },
    "think": function (sk) {
      return EYES.up(2) + BROWS.one() + M.small() + dots(92, 34) + palm(sk, 72, 90, -18, .7);
    },
    "smug": function (sk) {
      return EYES.half(0) + BROWS.one() + M.smirk() + sparkle(96, 30, .7);
    },
    "side-eye": function (sk) {
      return EYES.open(3, 0) + BROWS.flat() + M.flat() + line(96, 44, 104, 40, 3.4);
    },
    "clap": function (sk) {
      return EYES.happy() + BROWS.raised() + M.happyOpen() + blush(.4) +
        palm(sk, 20, 88, -26, .8) + palm(sk, 100, 88, 26, .8) +
        curve('M14 60l-7 4', 3.2) + curve('M106 60l7 4', 3.2);
    },
    "thumbs-up": function (sk) {
      return EYES.happy() + BROWS.neutral() + M.smile() + thumbUp(sk, 96, 82, 10, .95);
    },
    "no": function (sk) {
      return EYES.half(0) + BROWS.angry() + M.flat() + palm(sk, 98, 82, 8, .95) + line(20, 44, 26, 38, 3.4);
    },
    "ok": function (sk) {
      return EYES.happy() + BROWS.neutral() + M.smile() + okHand(SKIN_M2, 101, 88, 4, 1);
    },
    "sleep": function (sk) {
      return EYES.closed() + BROWS.neutral() + M.small() + zzz(84, 30, 1);
    },
    "coffee": function (sk) {
      return EYES.half(0) + BROWS.neutral() + M.smile() + cup(97, 90);
    },
    "fire": function (sk) {
      return EYES.wide() + BROWS.raised() + M.grin() + flame(22, 40, .8) + flame(99, 34, .62) + sparkle(34, 26, .7);
    },
    "facepalm": function (sk) {
      return EYES.closed() + BROWS.sad() + M.wavy() + palm(SKIN_M2, 58, 46, -16, 1.15) + curve('M28 30l-6-6', 3.2) + curve('M92 30l6-6', 3.2);
    },
    "scared": function (sk) {
      return EYES.wide() + BROWS.raised() + M.wavy() + drop(88, 34, .95) + curve('M24 40l-6 6', 3.2) + curve('M96 44l6 6', 3.2);
    }
  };

  var IDS = ["laugh", "laugh-hard", "giggle", "love", "love-eyes", "kiss", "sad", "cry",
    "angry", "annoyed", "shocked", "confused", "think", "smug", "side-eye", "clap",
    "thumbs-up", "no", "ok", "sleep", "coffee", "fire", "facepalm", "scared"];

  function svg(id, pack) {
    var p = pack === "f" ? "f" : "m";
    curPack = p;
    var sk = p === "f" ? SKIN_F : SKIN_M;
    var inner = (DEF[id] || DEF.laugh)(sk);
    var head = p === "f" ? femaleHead(inner, sk) : maleHead(inner, sk);
    return '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + id + '">' + head + "</svg>";
  }

  function has(id) { return IDS.indexOf(id) >= 0; }

  return { IDS: IDS, svg: svg, has: has };
})();
