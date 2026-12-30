/* ===== إطارات أفاتار VIP =====
   SVG أصلي بيتولّد في المتصفح. تلات درجات (m/q/y) وتلات اتجاهات فنيّة
   للدرجة التالتة (a = ذهبي كلاسيكي، b = ناري، c = أزرق ملكي).
   الحجم: صندوق ٧٦px حوالين أفاتار ٥٦px، فالمساحة الحرة للزخرفة ١٠px من كل ناحية. */
(function () {
  "use strict";

  var R = 36.8; /* نص قطر الأفاتار داخل صندوق ١٠٠×١٠٠ */

  var DEFS = {
    a: '<linearGradient id="fg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF6DC"/><stop offset=".32" stop-color="#F2CB84"/><stop offset=".7" stop-color="#C08A2A"/><stop offset="1" stop-color="#F7DCA4"/></linearGradient>' +
       '<linearGradient id="fg2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFEBB4"/><stop offset="1" stop-color="#A96F1C"/></linearGradient>' +
       '<radialGradient id="fr"><stop offset="0" stop-color="#FFA6B0"/><stop offset=".55" stop-color="#E23A4E"/><stop offset="1" stop-color="#8E0C22"/></radialGradient>' +
       '<radialGradient id="fs"><stop offset="0" stop-color="#B9D6FF"/><stop offset=".6" stop-color="#4A7BF0"/><stop offset="1" stop-color="#10214F"/></radialGradient>' +
       '<radialGradient id="fe"><stop offset="0" stop-color="#B4F5D6"/><stop offset="1" stop-color="#0A6344"/></radialGradient>',
    b: '<linearGradient id="fg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF0B0"/><stop offset=".35" stop-color="#FFB43C"/><stop offset=".72" stop-color="#E2521E"/><stop offset="1" stop-color="#FF8A2E"/></linearGradient>' +
       '<linearGradient id="fg2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE08A"/><stop offset="1" stop-color="#C02A16"/></linearGradient>' +
       '<radialGradient id="fr"><stop offset="0" stop-color="#FFF0C0"/><stop offset=".45" stop-color="#FF9A2E"/><stop offset="1" stop-color="#B3162F"/></radialGradient>' +
       '<radialGradient id="fs"><stop offset="0" stop-color="#FFD7A0"/><stop offset="1" stop-color="#D2451C"/></radialGradient>' +
       '<radialGradient id="fe"><stop offset="0" stop-color="#FFE7B0"/><stop offset="1" stop-color="#E2521E"/></radialGradient>',
    c: '<linearGradient id="fg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF6DC"/><stop offset=".34" stop-color="#EFD08F"/><stop offset=".72" stop-color="#BE8A2E"/><stop offset="1" stop-color="#F8E2B4"/></linearGradient>' +
       '<linearGradient id="fg2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFEFC6"/><stop offset="1" stop-color="#9A6A1A"/></linearGradient>' +
       '<radialGradient id="fr"><stop offset="0" stop-color="#CFE0FF"/><stop offset=".55" stop-color="#4A7BF0"/><stop offset="1" stop-color="#10214F"/></radialGradient>' +
       '<radialGradient id="fs"><stop offset="0" stop-color="#EAF2FF"/><stop offset=".5" stop-color="#7FA6FF"/><stop offset="1" stop-color="#152A63"/></radialGradient>' +
       '<radialGradient id="fe"><stop offset="0" stop-color="#D9F6FF"/><stop offset="1" stop-color="#1B4E86"/></radialGradient>'
  };

  function beads(n, r, color) {
    var out = "";
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2 - Math.PI / 2;
      out += '<circle cx="' + (50 + Math.cos(a) * R).toFixed(2) + '" cy="' + (50 + Math.sin(a) * R).toFixed(2) + '" r="' + r + '" fill="' + (color || "#FFF6DC") + '"/>';
    }
    return out;
  }

  function wing(side, sc, fill) {
    var x = side < 0 ? 10.6 : 89.4;
    var rot = side < 0 ? -16 : 196;
    return '<g transform="translate(' + x + ',52) scale(' + sc + ') rotate(' + rot + ')">' +
      '<ellipse cx="0" cy="-10" rx="3.9" ry="11" fill="url(#' + fill + ')" transform="rotate(-28)"/>' +
      '<ellipse cx="0" cy="-9" rx="3.6" ry="10.4" fill="url(#' + fill + '2)" transform="rotate(-9)"/>' +
      '<ellipse cx="0" cy="-8" rx="3.3" ry="9.6" fill="url(#' + fill + ')" transform="rotate(10)"/>' +
      '</g>';
  }

  function flame(side, sc) {
    var x = side < 0 ? 10.6 : 89.4;
    var rot = side < 0 ? -14 : 194;
    return '<g transform="translate(' + x + ',52) scale(' + sc + ') rotate(' + rot + ')">' +
      '<path d="M0,-14 C4.6,-8 6.2,-2 4.4,3 C2.6,8 -2.6,8 -4.4,3 C-6.2,-2 -4.6,-8 0,-14 Z" fill="url(#fg)"/>' +
      '<path d="M0,-9 C2.6,-4.6 3.4,-1 2.4,2 C1.4,5 -1.4,5 -2.4,2 C-3.4,-1 -2.6,-4.6 0,-9 Z" fill="url(#fg2)"/>' +
      '</g>';
  }

  function crownGold(big) {
    var s = big ? '' : '';
    if (big) {
      return '<path d="M30,15 L35,4.2 L42.5,11.4 L50,2.2 L57.5,11.4 L65,4.2 L70,15 Z" fill="url(#fg)" stroke="#8A5A12" stroke-width=".8"/>' +
        '<path d="M30,15 L70,15 L69,19 L31,19 Z" fill="url(#fg2)"/>' +
        '<circle cx="35" cy="3.8" r="2.5" fill="url(#fr)"/><circle cx="50" cy="1.9" r="2.9" fill="url(#fr)"/><circle cx="65" cy="3.8" r="2.5" fill="url(#fr)"/>' +
        '<circle cx="50" cy="9" r="2" fill="url(#fs)"/>';
    }
    return '<path d="M39,15.4 L42.5,7.6 L46.5,12.2 L50,5.6 L53.5,12.2 L57.5,7.6 L61,15.4 Z" fill="url(#fg)" stroke="#8A5A12" stroke-width=".7"/>' +
      '<circle cx="42.5" cy="7" r="1.6" fill="#FFE9B0"/><circle cx="50" cy="5" r="1.9" fill="#FFEFC2"/><circle cx="57.5" cy="7" r="1.6" fill="#FFE9B0"/>';
  }

  function crownRoyal() {
    return '<path d="M30,15 L35,4.2 L42.5,11.4 L50,2.2 L57.5,11.4 L65,4.2 L70,15 Z" fill="url(#fg)" stroke="#8A5A12" stroke-width=".8"/>' +
      '<path d="M30,15 L70,15 L69,19 L31,19 Z" fill="url(#fg2)"/>' +
      '<circle cx="35" cy="3.8" r="2.5" fill="url(#fs)"/><circle cx="50" cy="1.9" r="3" fill="url(#fs)"/><circle cx="65" cy="3.8" r="2.5" fill="url(#fs)"/>' +
      '<circle cx="50" cy="9" r="1.9" fill="url(#fr)"/>';
  }

  function crownFire() {
    return '<path d="M32,15 L36,5.6 L42,11.2 L46.5,2.6 L50,9 L53.5,2.6 L58,11.2 L64,5.6 L68,15 Z" fill="url(#fg)" stroke="#A8331A" stroke-width=".7"/>' +
      '<path d="M32,15 L68,15 L67,18.8 L33,18.8 Z" fill="url(#fg2)"/>' +
      '<circle cx="46.5" cy="3.9" r="2.3" fill="url(#fr)"/><circle cx="53.5" cy="3.9" r="2.3" fill="url(#fr)"/><circle cx="50" cy="12" r="1.8" fill="#FFE7B0"/>';
  }

  function stars() {
    var out = "", pts = [], i;
    for (i = 0; i < 6; i++) {
      var a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      pts.push([+(50 + Math.cos(a) * 41.5).toFixed(2), +(50 + Math.sin(a) * 41.5).toFixed(2)]);
    }
    pts.forEach(function (p) {
      out += '<path d="M' + p[0] + ',' + (p[1] - 4.2) + ' L' + (p[0] + 1.4) + ',' + (p[1] - 1.4) + ' L' + (p[0] + 4.2) + ',' + p[1] +
        ' L' + (p[0] + 1.4) + ',' + (p[1] + 1.4) + ' L' + p[0] + ',' + (p[1] + 4.2) + ' L' + (p[0] - 1.4) + ',' + (p[1] + 1.4) +
        ' L' + (p[0] - 4.2) + ',' + p[1] + ' L' + (p[0] - 1.4) + ',' + (p[1] - 1.4) + ' Z" fill="#FFF6DC" opacity=".95"/>';
    });
    return out;
  }

  /* شريط الاسم: بلاطة ذهبية تحت الحلقة مكتوب عليها Wanees VIP
     بخط مفتوح (Georgia/Times — خطوط النظام، مش تجاري).
     الحروف 3D = طبقات متراكبة: ضل غامق، ثم وسط، ثم وجه فاتح بحدود. */
  function namePlate(t) {
    var big = t === "y" ? 1 : (t === "q" ? .92 : .84);
    var w = 31 * big * 2;                    /* نص العرض */
    var h = 15 * big;
    var x = 50 - w / 2, y = 79.5 - h / 2;
    var fs = 11.2 * big;
    var txt = "Wanees VIP";
    var out = "";
    /* البلاطة */
    out += '<rect x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + w.toFixed(2) + '" height="' + h.toFixed(2) +
      '" rx="' + (h / 2.4).toFixed(2) + '" fill="url(#fg)" stroke="#7A4A0E" stroke-width="' + (t === "m" ? .6 : .9) + '"/>';
    if (t !== "m") {
      out += '<rect x="' + (x + 1).toFixed(2) + '" y="' + (y + 1).toFixed(2) + '" width="' + (w - 2).toFixed(2) + '" height="' + (h - 2).toFixed(2) +
        '" rx="' + (h / 2.8).toFixed(2) + '" fill="url(#fg2)" opacity=".55"/>';
    }
    var tx = 50, ty = y + h * 0.72;
    var common = 'text-anchor="middle" font-family="Georgia,\'Times New Roman\',serif" font-weight="bold" letter-spacing="' + (big * .35).toFixed(2) + '" font-size="' + fs.toFixed(2) + '"';
    if (t === "m") {
      out += '<text x="' + tx + '" y="' + ty.toFixed(2) + '" ' + common + ' fill="#3A2200">' + txt + '</text>';
    } else {
      /* 3D: طبقات */
      var d = t === "y" ? 1.5 : 1.1;
      out += '<text x="' + tx + '" y="' + (ty + d).toFixed(2) + '" ' + common + ' fill="#5A3200" opacity=".85">' + txt + '</text>';
      out += '<text x="' + tx + '" y="' + (ty + d * 0.5).toFixed(2) + '" ' + common + ' fill="#8A5A12">' + txt + '</text>';
      out += '<text x="' + tx + '" y="' + ty.toFixed(2) + '" ' + common + ' fill="#FFF6D8" stroke="#7A4A0E" stroke-width=".22">' + txt + '</text>';
      out += '<text x="' + tx + '" y="' + (ty - d * 0.55).toFixed(2) + '" ' + common + ' fill="#FFFDF4" opacity=".55">' + txt + '</text>';
    }
    return out;
  }

  function svg(tier, variant) {
    var t = (tier === "q" || tier === "y") ? tier : "m";
    var v = (variant === "b" || variant === "c") ? variant : "a";
    var sw = t === "y" ? 3.6 : (t === "q" ? 3.0 : 2.4);
    var glow = t === "y" ? 2.6 : (t === "q" ? 1.6 : 1.0);
    var n = t === "y" ? 22 : (t === "q" ? 18 : 14);
    var br = t === "y" ? 2.0 : (t === "q" ? 1.7 : 1.4);

    var s = '<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true" focusable="false"><defs>' +
      DEFS[v] +
      '<filter id="fgl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="' + glow + '" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '</defs>';

    s += '<g filter="url(#fgl)"><circle cx="50" cy="50" r="' + R + '" fill="none" stroke="url(#fg)" stroke-width="' + sw + '"/>';
    if (t !== "m") s += '<circle cx="50" cy="50" r="' + (R + 3.2) + '" fill="none" stroke="#E8C489" stroke-width="1.2" opacity=".85"/>';
    s += '</g>';

    /* حبيبات على الحلقة، من غير اللي تحت البلاطة */
    var beadOut = "";
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2 - Math.PI / 2;
      var y = 50 + Math.sin(a) * R;
      if (y > 78) continue;
      beadOut += '<circle cx="' + (50 + Math.cos(a) * R).toFixed(2) + '" cy="' + y.toFixed(2) + '" r="' + br + '" fill="#FFF6DC"/>';
    }
    s += beadOut;

    if (t === "q") {
      s += crownGold(false);
      s += '<circle cx="23" cy="66" r="2.2" fill="url(#fe)"/><circle cx="77" cy="66" r="2.2" fill="url(#fe)"/>';
    }
    if (t === "y") {
      s += crownGold(true);
      s += '<circle cx="19" cy="62" r="2.6" fill="url(#fs)"/><circle cx="81" cy="62" r="2.6" fill="url(#fs)"/>';
      s += '<circle cx="26" cy="30" r="2.2" fill="url(#fe)"/><circle cx="74" cy="30" r="2.2" fill="url(#fe)"/>';
      s += '<path class="vf-shine" d="M50,9 A41,41 0 0 1 79,22" fill="none" stroke="#FFFDF4" stroke-width="2.2" stroke-linecap="round" opacity=".9"/>';
    }
    s += namePlate(t);
    return s + '</svg>';
  }

  window.WaneesFrames = { svg: svg };
})();
