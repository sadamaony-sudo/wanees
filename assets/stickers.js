/* ============================================================
   Wanees · الستيكرات — صور جاهزة من فولدر، مش رسومات في الكود
   assets/stickers/m/<id>.png  = العيلة الولادية
   assets/stickers/f/<id>.png  = العيلة البنوتية
   كل ستيكر ملف لوحده، وبنفس الـ id في العيلتين.
   الأنيميشن كله في CSS عن طريق data-id، فإضافة ستيكر جديد
   محتاجة ملف صورة + سطر CSS بس، من غير أي تعديل في JS.
   ============================================================ */
window.WaneesStickers = (function () {
  "use strict";

  var IDS = ["laugh", "laugh-hard", "giggle", "love", "love-eyes", "kiss", "sad", "cry",
    "angry", "annoyed", "shocked", "confused", "think", "smug", "side-eye", "clap",
    "thumbs-up", "no", "ok", "sleep", "coffee", "fire", "facepalm", "scared"];

  var BASE = "assets/stickers/";

  /* رقم البيلد جوّه مسار الصورة (زي index.html بالظبط): كده أي نسخة جديدة
     بتجبر الصور تتحدّث، ومش بنعتمد على المستخدم يقفل ويفتح التطبيق. */
  var BUILD = (function () {
    try {
      var s = (document.currentScript && document.currentScript.src) || "";
      var m = /[?&]v=(\d+)/.exec(s);
      if (m) return m[1];
    } catch (e) {}
    return "103";
  })();

  function packOf(p) { return p === "f" ? "f" : "m"; }
  function src(id, pack) { return BASE + packOf(pack) + "/" + id + ".png?v=" + BUILD; }
  function has(id) { return IDS.indexOf(id) >= 0; }

  /* ماركب الصورة: data-id و data-pack بيفتحوا الباب للأنيميشن في CSS */
  function img(id, pack, cls) {
    if (!has(id)) return "";
    var p = packOf(pack);
    return '<img class="sticker-img' + (cls ? " " + cls : "") + '" src="' + src(id, p) +
      '" data-id="' + id + '" data-pack="' + p + '" alt="" draggable="false">';
  }

  /* الستيكر الكبير اللي بيتحط في الشات */
  function html(id, pack) {
    if (!has(id)) return "";
    var p = packOf(pack);
    return '<div class="sticker-big" data-id="' + id + '" data-pack="' + p + '">' + img(id, p) + "</div>";
  }

  return { IDS: IDS, img: img, html: html, src: src, has: has, BUILD: BUILD };
})();
