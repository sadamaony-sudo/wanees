/* ===== إطار أفاتار VIP =====
   SVG أصلي بيتولّد في المتصفح. تلات درجات (m/q/y):
   شهر = دايرة ذهبية + حبيبات + بلاطة Wanees VIP
   ٦ شهور = إطار دابل + حروف 3D + تاج صغير + زمرد
   سنة = تاج كامل بياقوت + ياقوت وأزرق ملكي + توهج + لمعة بتلف
   الحجم: صندوق ٧٦px حوالين أفاتار ٥٦px. */
(function () {
  "use strict";

  var R = 36.8; /* نص قطر الأفاتار داخل صندوق ١٠٠×١٠٠ */

  var DEFS =
    '<linearGradient id="fg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF6DC"/><stop offset=".32" stop-color="#F2CB84"/><stop offset=".7" stop-color="#C08A2A"/><stop offset="1" stop-color="#F7DCA4"/></linearGradient>' +
    '<linearGradient id="fg2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFEBB4"/><stop offset="1" stop-color="#A96F1C"/></linearGradient>' +
    '<radialGradient id="fr"><stop offset="0" stop-color="#FFA6B0"/><stop offset=".55" stop-color="#E23A4E"/><stop offset="1" stop-color="#8E0C22"/></radialGradient>' +
    '<radialGradient id="fs"><stop offset="0" stop-color="#B9D6FF"/><stop offset=".6" stop-color="#4A7BF0"/><stop offset="1" stop-color="#10214F"/></radialGradient>' +
    '<radialGradient id="fe"><stop offset="0" stop-color="#B4F5D6"/><stop offset="1" stop-color="#0A6344"/></radialGradient>';

  /* شريط الاسم: بلاطة ذهبية تحت الحلقة مكتوب عليها Wanees VIP
     بخط نظام مفتوح (Georgia/Times — مش خط تجاري).
     الحروف 3D = طبقات متراكبة: ضل غامق، ثم وسط، ثم وجه فاتح بحدود. */
  function namePlate(t) {
    var big = t === "y" ? 1 : (t === "h" ? .96 : .84);
    var w = 31 * big * 2;
    var h = 15 * big;
    var x = 50 - w / 2, y = 79.5 - h / 2;
    var fs = 11.2 * big;
    var txt = "Wanees VIP";
    var out = "";
    out += '<rect x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + w.toFixed(2) + '" height="' + h.toFixed(2) +
      '" rx="' + (h / 2.4).toFixed(2) + '" fill="url(#fg)" stroke="#7A4A0E" stroke-width="' + (t === "m" ? .6 : (t === "h" ? 1.05 : .9)) + '"/>';
    if (t !== "m") {
      out += '<rect x="' + (x + 1).toFixed(2) + '" y="' + (y + 1).toFixed(2) + '" width="' + (w - 2).toFixed(2) + '" height="' + (h - 2).toFixed(2) +
        '" rx="' + (h / 2.8).toFixed(2) + '" fill="url(#fg2)" opacity=".55"/>';
    }
    var tx = 50, ty = y + h * 0.72;
    var common = 'text-anchor="middle" direction="ltr" font-family="Georgia,\'Times New Roman\',serif" font-weight="bold" letter-spacing="' +
      (big * .35).toFixed(2) + '" font-size="' + fs.toFixed(2) + '"' +
      '';
    if (t === "m") {
      out += '<text x="' + tx + '" y="' + ty.toFixed(2) + '" ' + common + ' fill="#3A2200">' + txt + '</text>';
    } else {
      var d = t === "y" ? 1.5 : (t === "h" ? 1.3 : 1.1);
      out += '<text x="' + tx + '" y="' + (ty + d).toFixed(2) + '" ' + common + ' fill="#5A3200" opacity=".85">' + txt + '</text>';
      out += '<text x="' + tx + '" y="' + (ty + d * 0.5).toFixed(2) + '" ' + common + ' fill="#8A5A12">' + txt + '</text>';
      out += '<text x="' + tx + '" y="' + ty.toFixed(2) + '" ' + common + ' fill="#FFF6D8" stroke="#7A4A0E" stroke-width=".22">' + txt + '</text>';
      out += '<text x="' + tx + '" y="' + (ty - d * 0.55).toFixed(2) + '" ' + common + ' fill="#FFFDF4" opacity=".55">' + txt + '</text>';
    }
    return out;
  }

  function crownGold(big) {
    if (big) {
      return '<path d="M30,15 L35,4.2 L42.5,11.4 L50,2.2 L57.5,11.4 L65,4.2 L70,15 Z" fill="url(#fg)" stroke="#8A5A12" stroke-width=".8"/>' +
        '<path d="M30,15 L70,15 L69,19 L31,19 Z" fill="url(#fg2)"/>' +
        '<circle cx="35" cy="3.8" r="2.5" fill="url(#fr)"/><circle cx="50" cy="1.9" r="2.9" fill="url(#fr)"/><circle cx="65" cy="3.8" r="2.5" fill="url(#fr)"/>' +
        '<circle cx="50" cy="9" r="2" fill="url(#fs)"/>';
    }
    return '<path d="M39,15.4 L42.5,7.6 L46.5,12.2 L50,5.6 L53.5,12.2 L57.5,7.6 L61,15.4 Z" fill="url(#fg)" stroke="#8A5A12" stroke-width=".7"/>' +
      '<circle cx="42.5" cy="7" r="1.6" fill="#FFE9B0"/><circle cx="50" cy="5" r="1.9" fill="#FFEFC2"/><circle cx="57.5" cy="7" r="1.6" fill="#FFE9B0"/>';
  }

  function svg(tier) {
    /* ٣ إطارات بس: m (شهر و٣ شهور) · h (٦ شهور) · y (سنة) */
    var t = tier === "y" ? "y" : (tier === "h" ? "h" : "m");
    /* مفيش مدة على الإطار — قرار صدام: ٣ إطارات بس */
    /* h = ٦ شهور: نفس عيلة q بس أعلى — تاج أكبر وفصوص أكتر وحلقة أتخن */
    var sw = t === "y" ? 4.0 : (t === "h" ? 3.6 : 2.4);
    var glow = t === "y" ? 2.6 : (t === "h" ? 2.1 : 1.0);
    var n = t === "y" ? 22 : (t === "h" ? 20 : 14);
    var br = t === "y" ? 2.2 : (t === "h" ? 2.0 : 1.45);

    var s = '<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true" focusable="false"><defs>' + DEFS +
      '<filter id="fgl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="' + glow +
      '" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';

    s += '<g filter="url(#fgl)"><circle cx="50" cy="50" r="' + R + '" fill="none" stroke="url(#fg)" stroke-width="' + sw + '"/>';
    if (t !== "m") s += '<circle cx="50" cy="50" r="' + (R + 3.2) + '" fill="none" stroke="#E8C489" stroke-width="1.2" opacity=".85"/>';
    s += '</g>';

    /* حبيبات على الحلقة، من غير اللي تحت البلاطة */
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2 - Math.PI / 2;
      var by = 50 + Math.sin(a) * R;
      if (by > 78) continue;
      s += '<circle cx="' + (50 + Math.cos(a) * R).toFixed(2) + '" cy="' + by.toFixed(2) + '" r="' + br + '" fill="#FFF6DC"/>';
    }

    if (t === "h") {
      /* ٦ شهور: تاج q مكبّر + قاعدتين جواه + زمرد وصفير على الجانبين + لمعة صغيرة */
      s += '<g transform="translate(50 15.6) scale(1.16) translate(-50 -15.6)">' + crownGold(false) + '</g>';
      s += '<path d="M40,17.5 L60,17.5 L59,20.6 L41,20.6 Z" fill="url(#fg2)" opacity=".95"/>';
      s += '<circle cx="21.5" cy="64" r="2.6" fill="url(#fe)"/><circle cx="78.5" cy="64" r="2.6" fill="url(#fe)"/>';
      s += '<circle cx="25.5" cy="36" r="2.1" fill="url(#fs)"/><circle cx="74.5" cy="36" r="2.1" fill="url(#fs)"/>';
      s += '<path class="vf-shine" d="M50,12 A39,39 0 0 1 73,20" fill="none" stroke="#FFFDF4" stroke-width="1.5" stroke-linecap="round" opacity=".8"/>';
    }
    if (t === "y") {
      s += crownGold(true);
      s += '<circle cx="19" cy="62" r="2.9" fill="url(#fs)"/><circle cx="81" cy="62" r="2.9" fill="url(#fs)"/>';
      s += '<circle cx="23.5" cy="31" r="2.6" fill="url(#fe)"/><circle cx="76.5" cy="31" r="2.6" fill="url(#fe)"/>';
      s += '<path class="vf-shine" d="M50,9 A41,41 0 0 1 79,22" fill="none" stroke="#FFFDF4" stroke-width="2.2" stroke-linecap="round" opacity=".9"/>';
    }
    s += namePlate(t);
    return s + '</svg>';
  }

  window.WaneesFrames = { svg: svg };
})();
