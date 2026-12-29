/* ============================================================
   Wanees · ستيكرات (SVG مرسومة بإيدنا)
   عيلة واحدة: نفس الطبق، نفس اللمبة، نفس السماكة، نفس الألوان.
   ============================================================ */
window.WaneesStickers = (function () {
  var AMBER = "#F3AD54", AMBER2 = "#E0A24A", CREAM = "#FBF6EC", DARK = "#1A1207",
      RED = "#E4572E", BLUE = "#6FB3D9", TILE = "#151527";

  function face(d) { return d; }

  /* اللمبة: نفس الشكل في كل ستيكر */
  function bulb(inner) {
    return '<circle cx="60" cy="50" r="25" fill="' + CREAM + '"/>' +
      '<path d="M50 70h20v8a5 5 0 0 1-5 5h-10a5 5 0 0 1-5-5z" fill="' + CREAM + '"/>' +
      '<rect x="47" y="83" width="26" height="5.5" rx="2.75" fill="' + AMBER + '"/>' +
      '<rect x="50" y="90" width="20" height="5.5" rx="2.75" fill="' + AMBER2 + '"/>' +
      inner;
  }

  var EYES = {
    dots: '<circle cx="51" cy="48" r="3.2" fill="' + DARK + '"/><circle cx="69" cy="48" r="3.2" fill="' + DARK + '"/>',
    happy: '<path d="M46.5 49.5q4.5-6 9 0" fill="none" stroke="' + DARK + '" stroke-width="3" stroke-linecap="round"/>' +
           '<path d="M64.5 49.5q4.5-6 9 0" fill="none" stroke="' + DARK + '" stroke-width="3" stroke-linecap="round"/>',
    closed: '<path d="M47 49q4 4.5 8 0" fill="none" stroke="' + DARK + '" stroke-width="3" stroke-linecap="round"/>' +
            '<path d="M65 49q4 4.5 8 0" fill="none" stroke="' + DARK + '" stroke-width="3" stroke-linecap="round"/>',
    wink: '<path d="M47 49h8" fill="none" stroke="' + DARK + '" stroke-width="3" stroke-linecap="round"/>' +
          '<circle cx="69" cy="48" r="3.2" fill="' + DARK + '"/>',
    wide: '<circle cx="51" cy="47" r="5" fill="none" stroke="' + DARK + '" stroke-width="2.6"/>' +
          '<circle cx="51" cy="47" r="1.8" fill="' + DARK + '"/>' +
          '<circle cx="69" cy="47" r="5" fill="none" stroke="' + DARK + '" stroke-width="2.6"/>' +
          '<circle cx="69" cy="47" r="1.8" fill="' + DARK + '"/>',
    cross: '<path d="M47 44l8 8M55 44l-8 8" stroke="' + DARK + '" stroke-width="3" stroke-linecap="round"/>' +
           '<path d="M65 44l8 8M73 44l-8 8" stroke="' + DARK + '" stroke-width="3" stroke-linecap="round"/>',
    angle: '<path d="M46 45l9 6" stroke="' + DARK + '" stroke-width="3" stroke-linecap="round"/>' +
           '<path d="M74 45l-9 6" stroke="' + DARK + '" stroke-width="3" stroke-linecap="round"/>',
    mixed: '<circle cx="51" cy="48" r="3.2" fill="' + DARK + '"/>' +
           '<circle cx="69" cy="47" r="5.2" fill="none" stroke="' + DARK + '" stroke-width="2.6"/>'
  };

  var MOUTHS = {
    grin: '<path d="M48 56h24a12 12 0 0 1-24 0z" fill="' + DARK + '"/>' +
          '<path d="M53 64a7 5 0 0 1 14 0z" fill="' + RED + '"/>',
    smile: '<path d="M52 58q8 8 16 0" fill="none" stroke="' + DARK + '" stroke-width="3" stroke-linecap="round"/>',
    small: '<path d="M55 59q5 4 10 0" fill="none" stroke="' + DARK + '" stroke-width="3" stroke-linecap="round"/>',
    frown: '<path d="M52 63q8-8 16 0" fill="none" stroke="' + DARK + '" stroke-width="3" stroke-linecap="round"/>',
    o: '<ellipse cx="60" cy="61" rx="5" ry="6" fill="' + DARK + '"/>',
    flat: '<path d="M53 61h14" fill="none" stroke="' + DARK + '" stroke-width="3" stroke-linecap="round"/>',
    squiggle: '<path d="M52 61q4-4 8 0t8 0" fill="none" stroke="' + DARK + '" stroke-width="3" stroke-linecap="round"/>',
    bigsmile: '<path d="M50 57h20a10 10 0 0 1-20 0z" fill="' + DARK + '"/>'
  };

  var ACCENT = {
    laugh: '<path d="M24 30l4 8-8-3z" fill="' + AMBER + '"/><path d="M96 34l3 7-7-2z" fill="' + AMBER + '"/>',
    love: '<path d="M26 36c0-4 6-4 6 0 0-4 6-4 6 0 0 4-6 8-6 8s-6-4-6-8z" fill="' + RED + '"/>' +
          '<path d="M88 26c0-3.4 5-3.4 5 0 0-3.4 5-3.4 5 0 0 3.4-5 6.6-5 6.6s-5-3.2-5-6.6z" fill="' + AMBER + '"/>',
    sad: '<path d="M71 54c3 5 6 8 6 11a6 6 0 0 1-12 0c0-3 3-6 6-11z" fill="' + BLUE + '" opacity=".9"/>',
    wow: '<path d="M88 22l3 6 6 1-4 5 1 6-6-3-6 3 1-6-4-5 6-1z" fill="' + AMBER + '"/>',
    think: '<circle cx="88" cy="40" r="2.6" fill="' + AMBER + '"/><circle cx="95" cy="32" r="3.4" fill="' + AMBER + '"/>' +
           '<circle cx="101" cy="22" r="4.2" fill="' + AMBER + '"/>',
    ok: '<path d="M84 30l5 6 10-13" fill="none" stroke="' + AMBER + '" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>',
    no: '<path d="M82 24l14 14M96 24l-14 14" stroke="' + RED + '" stroke-width="4.5" stroke-linecap="round"/>',
    sleep: '<path d="M86 24h10l-10 10h10" fill="none" stroke="' + AMBER + '" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>' +
           '<path d="M97 40h6l-6 6h6" fill="none" stroke="' + AMBER + '" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
    coffee: '<rect x="82" y="74" width="16" height="13" rx="3" fill="' + AMBER + '"/>' +
            '<path d="M98 77h4a4 4 0 0 1 0 8h-4" fill="none" stroke="' + AMBER + '" stroke-width="2.6"/>' +
            '<path d="M87 70q2-3 0-6M92 70q2-3 0-6" fill="none" stroke="' + CREAM + '" stroke-width="2" stroke-linecap="round" opacity=".7"/>',
    fire: '<path d="M60 12c6 8 12 10 12 18a12 12 0 0 1-24 0c0-6 5-8 8-13 1 4 4 5 4 8 0-5-2-8 0-13z" fill="' + RED + '"/>' +
          '<path d="M60 22c3 4 6 6 6 10a6 6 0 0 1-12 0c0-3 3-5 6-10z" fill="' + AMBER + '"/>',
    clap: '<path d="M20 66q6-8 12 0 4 6-2 10t-12-2z" fill="' + AMBER + '"/>' +
          '<path d="M100 66q-6-8-12 0-4 6 2 10t12-2z" fill="' + AMBER + '"/>' +
          '<path d="M60 6v6M40 10l3 5M80 10l-3 5" stroke="' + AMBER + '" stroke-width="2.6" stroke-linecap="round"/>',
    confused: '<path d="M88 24q8 0 8 7 0 5-6 6v5" fill="none" stroke="' + AMBER + '" stroke-width="3.6" stroke-linecap="round"/>' +
              '<circle cx="90" cy="47" r="2.6" fill="' + AMBER + '"/>'
  };

  var DEF = {
    laugh:    { eyes: EYES.happy,  mouth: MOUTHS.grin },
    love:     { eyes: EYES.happy,  mouth: MOUTHS.smile },
    sad:      { eyes: EYES.dots,   mouth: MOUTHS.frown },
    wow:      { eyes: EYES.wide,   mouth: MOUTHS.o },
    think:    { eyes: EYES.mixed,  mouth: MOUTHS.small },
    ok:       { eyes: EYES.wink,   mouth: MOUTHS.smile },
    no:       { eyes: EYES.cross,  mouth: MOUTHS.flat },
    sleep:    { eyes: EYES.closed, mouth: MOUTHS.small },
    coffee:   { eyes: EYES.happy,  mouth: MOUTHS.smile },
    fire:     { eyes: EYES.angle,  mouth: MOUTHS.grin },
    clap:     { eyes: EYES.happy,  mouth: MOUTHS.bigsmile },
    confused: { eyes: EYES.mixed,  mouth: MOUTHS.squiggle }
  };

  var IDS = ["laugh", "love", "sad", "wow", "think", "ok", "no", "sleep", "coffee", "fire", "clap", "confused"];

  function svg(id) {
    var d = DEF[id] || DEF.ok;
    var acc = ACCENT[id] || "";
    return '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + id + '">' +
      '<rect x="3" y="3" width="114" height="114" rx="26" fill="' + TILE + '" stroke="' + AMBER + '" stroke-opacity=".3" stroke-width="2"/>' +
      acc + bulb(d.eyes + d.mouth) +
      "</svg>";
  }

  function has(id) { return IDS.indexOf(id) >= 0; }

  return { IDS: IDS, svg: svg, has: has };
})();
