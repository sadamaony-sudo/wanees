/* ============================================================
   Wanees · الدماغ النصية
   ------------------------------------------------------------
   البرومبت والذاكرة واستخراج الحقائق وتنضيف الرد.
   مفيش أي نداء نت هنا، ومفيش أي حاجة عن الشكل.
   عشان كده لو النقل اتغيّر (جهاز / سيرفر) الملف ده مش بيتغيّر.
   ============================================================ */
(function () {
  "use strict";

  var D = window.SADIQ_DATA || {};

  var AR_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
  var AR_MAP = { "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ئ": "ي", "ؤ": "و", "ة": "ه", "ـ": "" };

  function normalizeAr(text) {
    var s = String(text == null ? "" : text).replace(AR_DIACRITICS, "");
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      out += Object.prototype.hasOwnProperty.call(AR_MAP, ch) ? AR_MAP[ch] : ch;
    }
    return out.trim();
  }

  /* ---------------- حقائق عن المستخدم ---------------- */

  function extractFact(text) {
    var clean = String(text || "").trim();
    if (clean.length < 8 || clean.length > 200) return "";
    if (clean.charAt(0) === "/") return "";
    var low = normalizeAr(clean).toLowerCase();
    var starts = D.factStarts || [];
    for (var i = 0; i < starts.length; i++) {
      var marker = normalizeAr(starts[i]).toLowerCase();
      if (marker && low.indexOf(marker) === 0) return clean;
    }
    return "";
  }

  function hasProfanity(text) {
    var low = normalizeAr(text).toLowerCase();
    var words = D.profanity || [];
    for (var i = 0; i < words.length; i++) {
      var w = normalizeAr(words[i]).toLowerCase();
      if (w && low.indexOf(w) >= 0) return true;
    }
    var voc = D.profanityVocative || [];
    for (var j = 0; j < voc.length; j++) {
      var v = normalizeAr(voc[j]).toLowerCase();
      if (v && new RegExp("(^|\\s)يا\\s+" + v).test(low)) return true;
    }
    return false;
  }

  function isRepeatRequest(text) {
    var low = normalizeAr(text).toLowerCase();
    var hints = D.repeatHints || [];
    for (var i = 0; i < hints.length; i++) {
      var h = normalizeAr(hints[i]).toLowerCase();
      if (h && low.indexOf(h) >= 0) return true;
    }
    return false;
  }

  /* ---------------- سطر الوقت ---------------- */

  function arabicClock(d, tz) {
    var parts;
    try {
      parts = new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz
      }).formatToParts(d);
    } catch (e) {
      parts = new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit", minute: "2-digit", hour12: false
      }).formatToParts(d);
    }
    var hh = 0, mm = 0;
    parts.forEach(function (p) {
      if (p.type === "hour") hh = parseInt(p.value, 10) || 0;
      if (p.type === "minute") mm = parseInt(p.value, 10) || 0;
    });
    var hour = hh % 12 || 12;
    return hour + ":" + (mm < 10 ? "0" + mm : mm) + " " + (hh < 12 ? "ص" : "م");
  }

  function dateParts(d, tz) {
    var fmt;
    try {
      fmt = new Intl.DateTimeFormat("en-GB", {
        weekday: "short", day: "numeric", month: "numeric", year: "numeric",
        hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz
      });
    } catch (e) {
      fmt = new Intl.DateTimeFormat("en-GB", {
        weekday: "short", day: "numeric", month: "numeric", year: "numeric",
        hour: "2-digit", minute: "2-digit", hour12: false
      });
    }
    var out = { weekday: 0, day: 1, month: 1, year: 2026 };
    fmt.formatToParts(d).forEach(function (p) {
      if (p.type === "weekday") {
        var map = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
        out.weekday = map[p.value] != null ? map[p.value] : 0;
      }
      if (p.type === "day") out.day = parseInt(p.value, 10);
      if (p.type === "month") out.month = parseInt(p.value, 10);
      if (p.type === "year") out.year = parseInt(p.value, 10);
    });
    return out;
  }

  function headerLine(settings, now) {
    var tz = (settings && settings.tz) || "Africa/Cairo";
    var p = dateParts(now || new Date(), tz);
    var days = D.arDays || [];
    var months = D.arMonths || [];
    return "دلوقتي عند اللي بيكلمك: " + (days[p.weekday] || "") + " " + p.day + " " +
      (months[p.month - 1] || "") + " " + p.year + "، الساعة " + arabicClock(now || new Date(), tz) +
      " (القاهرة). لو سألك عن التاريخ أو الوقت استخدم ده. متقولش التاريخ ولا الساعة من نفسك، ولا تفتتح الرد بيهم.";
  }

  /* ---------------- سطر الشخص ---------------- */

  function profileLine(settings) {
    var s = settings || {};
    var fem = s.gender === "f";
    var bits = [];
    if (s.name) bits.push((s.gender ? (fem ? "اسمها " : "اسمه ") : "الاسم: ") + s.name);
    if (s.gender) bits.push(fem ? "بنت" : "ولد");
    if (s.age) bits.push(fem ? "عندها " + s.age + " سنة" : (s.gender === "m" ? "عنده " + s.age + " سنة" : s.age + " سنة"));
    if (!bits.length) {
      return "اسم اللي بيكلمك مش معروف: متخاطبوش باسم خالص، ومتخترعش اسم، " +
        "ومتسألوش اسمه ولا نوعه. لو نوعه مش معروف، استخدم صيغة محايدة " +
        "قد الإمكان بدل ما تفترض.";
    }
    var tail;
    if (fem) tail = "كلّمها بصيغة المؤنث. كلمها على الأساس ده، ومتكررش اسمها في كل رسالة.";
    else if (s.gender === "m") tail = "كلّمه بصيغة المذكر. كلمه على الأساس ده، ومتكررش اسمه في كل رسالة.";
    else tail = "كلمه على الأساس ده، ومتكررش اسمه في كل رسالة، ومتفترضش نوعه.";
    return "اللي بيكلمك: " + bits.join("، ") + ". " + tail;
  }

  /* ---------------- الأسماء ----------------
     اسم التطبيق/الشخصية حاجة، واسم المستخدم حاجة تانية خالص.
     الغلط اللي حصل إن الاتنين اتلخبطوا، فالبلوك ده بيفصلهم صريح. */
  function nameRule(settings, appName) {
    var app = String(appName || "Wanees").trim() || "Wanees";
    var user = (settings && settings.name) ? String(settings.name).trim() : "";
    var lines = [
      "الأسماء — التزم بيها حرفيًا:",
      "- اسمك انت «" + app + "»، وده كمان اسم التطبيق. مش اسم اللي بيكلمك.",
      "- ممنوع تنادي المستخدم «" + app + "» ولا «ونيس»، وممنوع تفترض إن ده اسمه بأي شكل."
    ];
    if (user) {
      lines.push("- اسم اللي بيكلمك: " + user + ". ناديه باسمه في أول رد وبين فترة وفترة، من غير تكرار مزعج.");
    } else {
      lines.push("- اسم اللي بيكلمك مش معروف. اسأله مرة واحدة بلطف (اسمك إيه؟) واستخدم اللي يقوله بعد كده. " +
        "متخترعش اسم، ومتناديهوش بأي اسم لحد ما يعرفهك.");
    }
    return lines.join("\n");
  }

  /* ---------------- المرجع والكورس ---------------- */

  function kbBlock(text) {
    var low = normalizeAr(text).toLowerCase();
    var picked = [];
    var kb = D.kb || {};
    Object.keys(kb).forEach(function (key) {
      var entry = kb[key];
      var kws = entry[2] || [];
      for (var i = 0; i < kws.length; i++) {
        if (low.indexOf(normalizeAr(kws[i]).toLowerCase()) >= 0) {
          picked.push(entry);
          return;
        }
      }
    });
    if (!picked.length) return "";
    picked = picked.slice(0, 2);
    return picked.map(function (e) {
      return "=== مرجع — " + e[0] + " ===\n" + e[1];
    }).join("\n\n");
  }

  function courseBlock(text) {
    var low = normalizeAr(text).toLowerCase();
    var learn = (D.learnWords || []).some(function (w) {
      return low.indexOf(normalizeAr(w).toLowerCase()) >= 0;
    });
    var trade = (D.tradeWords || []).some(function (w) {
      return low.indexOf(normalizeAr(w).toLowerCase()) >= 0;
    });
    if (!learn || !trade) return "";
    var lines = ["دروس كورس التداول (علّمه منها درس درس، مش كلهم مرة واحدة):"];
    (D.course || []).forEach(function (lesson, i) {
      lines.push((i + 1) + ") " + lesson[0] + "\n" + lesson[1]);
    });
    return lines.join("\n\n");
  }

  /* ---------------- «غريب» والهوية ----------------
     أي سؤال عن «غريب» أو أي حاجة قريبة منه: الشرح لازم يطابق التطبيق حرفيًا.
     وأي سؤال «انت مين / البرنامج ده معمول ليه»: هوية ونيس، من غير أي موديل. */
  function ghareebBlock(text) {
    var t = " " + normalizeAr(text).toLowerCase() + " ";
    var direct = /(^|[\s،.؟?!])غريب([\s،.؟?!]|$)/.test(t) ||
      t.indexOf("غريب تاني") >= 0 || t.indexOf("اعزم صاحبك") >= 0 || t.indexOf("كودي") >= 0;
    var near = /(اتكلم|كلام|شات|محادثه|دردشه)\s*(مع)?\s*(ناس|حد|غريب|مجهول)/.test(t) ||
      t.indexOf("ناس من كل الدنيا") >= 0 ||
      (t.indexOf("خصوصيه") >= 0 && (t.indexOf("شات") >= 0 || t.indexOf("غريب") >= 0 || t.indexOf("كلام") >= 0));
    if (!direct && !near) return "";
    return [
      "لو بيسأل عن «غريب» (أو عن الكلام مع ناس مجهولة، أو خصوصية الشات): دي إجابة عن التطبيق نفسه، فممنوع تخترع أي تفصيلة.",
      "- «غريب» محادثة كتابة بينه وبين شخص عشوائي من أي حتة في الدنيا. مش مكالمة صوت ولا فيديو — كتابة بس.",
      "- إزاي: من القايمة الجانبية (زرار المنيو فوق) → «غريب» → يستنى لحد ما يوصل حد → يتكلموا. «غريب تاني» بتغيّر الشخص، و«إنهاء» بتقفل المحادثة.",
      "- الخصوصية: مفيش أسماء ولا حسابات ولا سن. اللي بيشوفه الطرف التاني هو علم بلده بس. والرسايل مشفّرة من طرف لطرف — السيرفر نفسه مش بيقراها.",
      "- فيه ستيكرات ورياكشنات على الرسايل (الرياكشن بزرار + جنب رسالة الطرف التاني).",
      "- «اعزم صاحبك»: بيطلع كود يديه لصحبه، وأول ما صحبه يدخّله بيتوصلوا ببعض على طول من غير طابور.",
      "- «كودي ولينك الدعوة» في القايمة الجانبية: كود دائم مش بيخلص، وأي حد يدخّله يتوصل بيه لو فاتح التطبيق. كل حساب بيستخدم كود صاحبه مرة واحدة.",
      "- لو حد ضايقه في «غريب»: «بلّغ عن حد» في القايمة الجانبية.",
      "لو سأل «إزاي» اشرحله الخطوات دي بالترتيب وباختصار. لو سأل «إيه هو» ادّيه الفكرة في سطرين من غير تعداد.",
      "ممنوع تذكر أي تفصيلة مش موجودة في اللي فوق (مفيش مكالمات صوتية ولا فيديو في «غريب» — محادثة كتابة بس. إرسال الصور والرسايل الصوتية متاح للمشتركين VIP بس. مفيش أسماء ولا بروفايلات)."
    ].join("\n");
  }

  function identityBlock(text) {
    var t = " " + normalizeAr(text).toLowerCase() + " ";
    var ask = t.indexOf("انت مين") >= 0 || t.indexOf("مين انت") >= 0 || t.indexOf("انت ايه") >= 0 ||
      t.indexOf("مين عاملك") >= 0 || t.indexOf("مين عملك") >= 0 || t.indexOf("مين صاحبك") >= 0 ||
      t.indexOf("معمول ليه") >= 0 || t.indexOf("بتاع ايه") >= 0 || t.indexOf("التطبيق ده") >= 0 ||
      t.indexOf("البرنامج ده") >= 0 || t.indexOf("انت ايه") >= 0;
    if (!ask) return "";
    return [
      "لو بيسأل «انت مين» أو «البرنامج ده معمول ليه»:",
      "- انت «ونيس»، ذكاء اصطناعي كامل، اتعمل بواسطة صدام عوني.",
      "- من أهم حاجاته «غريب»: بتخليك تتكلم مع ناس من كل حتة في الدنيا من غير ما حد يعرف مين انت.",
      "- رد في سطرين أو تلاتة، ودود ومصري، ومتعدّدش مميزات كتير.",
      "- ممنوع تذكر أي موديل أو شركة أو مزوّد أو تقنية بتشتغل بيها. لو سأل، قوله إنك ونيس وخلاص."
    ].join("\n");
  }

  /* ---------------- الإقامة والأسعار اللي بتتغير ----------------
     أي سؤال عن فندق/منتجع/شقة فندقية/مطعم أو أي سعر بيتغير: الرد لازم
     يكون من نتايج بحث حقيقية، وممنوع أي اسم أو سعر من دماغ الموديل. */
  var STAY_WORDS = ["فندق", "فنادق", "منتجع", "منتجعات", "اقامه", "اقامة", "شقق فندقيه",
    "شقة فندقيه", "هوتيل", "اوتيل", "نزل", "بنسيون", "مخيم", "كامب", "resort",
    "hotel", "hostel", "airbnb", "اير بي ان بي", "غرفة للايجار", "غرف للايجار",
    "فيلا للايجار", "اقامه ليله", "ليلة في", "ليله في"];
  var PRICE_WORDS = ["مطعم", "مطاعم", "كافيه", "كافيهات", "قهوه", "اسعار", "سعر",
    "بكام", "بكام الليله", "تمن", "تذاكر", "تذكره", "تذاكر طيران", "طيران",
    "رحله", "رحلة", "تاكسي", "اوبر", "كريم", "ايجار", "متوسط السعر"];

  /* مين مالك الفندق ومين اللي بيديره: معلومة لازم تيجي من مصدر، مش من الدماغ */
  var OWNER_WORDS = ["مالك", "مالكه", "مالكها", "بيملك", "بيمتلك", "صاحب الفندق", "صاحبه",
    "شركة ادارة", "شركه اداره", "بيدير", "بيديرها", "مشغل", "المشغل", "مجموعه", "مجموعة",
    "تبع مين", "بتاع مين", "لمين", "ملك مين", "owner", "operator", "managed by"];

  function liveInfoBlock(text) {
    var low = normalizeAr(text).toLowerCase();
    var stay = STAY_WORDS.some(function (w) { return low.indexOf(normalizeAr(w).toLowerCase()) >= 0; });
    var price = PRICE_WORDS.some(function (w) { return low.indexOf(normalizeAr(w).toLowerCase()) >= 0; });
    var owner = stay && OWNER_WORDS.some(function (w) { return low.indexOf(normalizeAr(w).toLowerCase()) >= 0; });
    if (!stay && !price) return "";
    var what = stay ? "الفنادق/الإقامة" : "الأسعار";
    var lines = [
      "السؤال ده عن " + what + " — ودي حاجة بتتغير كل يوم. القواعد دي إلزامية:",
      "- جاوب من نتايج البحث اللي وصلتك بس. متقولش أي اسم فندق أو مطعم أو سعر أو تقييم " +
        "أو شرط مش موجود في النتايج، ولا حتى كمثال.",
      "- أي رقم سعر ممنوع منعًا تام إلا لو مكتوب في نتايج البحث: ممنوع \"حوالي\" و\"في حدود\" " +
        "و\"تقريبًا\" و\"بيبدأ من\" برقم من دماغك، وممنوع تحسب سعر بنفسك أو تحوّل عملة. " +
        "لو النتايج مفيهاش سعر، قول إن السعر مش واضح في اللي عندك ومتقولش أي رقم خالص.",
      "- لو النتايج فيها فنادق، ادّي لكل واحد: الاسم، المنطقة، نطاق السعر، التقييم، " +
        "اللي شامل في السعر (فطار/تحويلات/واي فاي)، وأي شرط مهم (إلغاء مجاني، " +
        "ممنوع حيوانات، الحد الأدنى للإقامة). ولو حاجة منهم مش واضحة في النتايج، " +
        "قول إنها مش واضحة، ومتكملهاش من عندك.",
      "- قول في الآخر إن المعلومات دي لحظة البحث وإن الأسعار بتتغير.",
      "- لو البحث فشل أو مرجعش ولا نتيجة، قول بصراحة: \"مش قادر أجيب معلومات " +
        (stay ? "الفنادق" : "الأسعار") + " دلوقتي\" — والجملة دي مسموحة هنا. " +
        "متخترعش بدايل، واقترح إنه يجرّب يسأل تاني بعد شوية.",
      "- الرد الفاضي ممنوع: لو مفيش نتايج، قول السبب في سطر، واسأله لو عايز يدور بنفسه."
    ];
    if (owner) {
      lines.push(
        "سأل كمان عن مين مالك الفندق أو مين بيديره — القواعد:",
        "- المعلومة دي لازم تيجي من مصدر في نتايج البحث. ممنوع تخترع اسم مالك ولا اسم " +
          "شركة ولا مجموعة، ولا تقول \"غالبًا\" على اسم.",
        "- فرّق بين المالك (اللي الفندق ملكه) والمشغّل (شركة الإدارة اللي بتديره) لو " +
          "الاتنين مختلفين، وقول كل واحد فيهم بدوره.",
        "- لو المعلومة مش منشورة، أو المصادر متضاربة، قول بصراحة إنها مش مؤكدة أو إنك " +
          "ملقيتش مصدر واضح، واذكر المصدر اللي لقيته لو فيه."
      );
    }
    return lines.join("\n");
  }

  /* ---------------- بناء الرسايل ---------------- */

  var EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/u;

  /* رسالة إيموجي بس: بنبعت الإيموجي زي ما هو، بس بنعلّمه إنه إيموجي
     عشان الموديل ما يقراهوش كلمة ولا اسم */
  function markEmoji(text) {
    var t = String(text || "").trim();
    if (!t || !EMOJI_RE.test(t)) return text;
    var rest = t
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, "")
      .replace(/[\s\p{P}\p{S}]/gu, "");
    if (rest) return text;          /* فيه كلام مع الإيموجي: نسيبه زي ما هو */
    return "[إيموجي: " + t + "]";
  }

  /* ---------------- اللهجة ---------------- */

  var DIALECT_HINTS = {
    "ar-eg": "مصري قاهري: إيه، إزاي، عايز، خالص، كده، دلوقتي، مفيش، خلاص.",
    "ar-gulf": "خليجي: وش أخبارك، شلون، أبي/أبغى، الحين، زين، عساك طيب، وش رايك. " +
      "بلاش المفردات المصرية (خالص، كده، مفيش، عايز، إزاي) وبدّلها بالخليجي.",
    "ar-lev": "شامي: كيفك، شو، هلق، بدي، منيح، كتير، عن جد، يا هلا، شو القصة. " +
      "بلاش المفردات المصرية (خالص، كده، مفيش، عايز، إزاي) وبدّلها بالشامي.",
    "ar-magh": "مغربي دارجة: كيف داير، شنو، دابا، بغيت، مزيان، بزاف، واخا، فين. " +
      "بلاش المفردات المصرية (خالص، كده، مفيش، عايز، إزاي) وبدّلها بالمغربي.",
    "ar-iq": "عراقي: شلونك، شنو، هسه، أريد، زين، هواية، عيني، شكو ماكو. " +
      "بلاش المفردات المصرية (خالص، كده، مفيش، عايز، إزاي) وبدّلها بالعراقي.",
    en: "English, simple and warm, the way a close friend talks. No stiff formal phrasing.",
    tr: "Turkish, natural and warm, the way a close friend talks.",
    fa: "Persian (Farsi), natural and warm, the way a close friend talks.",
    ur: "Urdu, natural and warm, the way a close friend talks.",
    hi: "Hindi, natural and warm, the way a close friend talks.",
    bn: "Bengali, natural and warm, the way a close friend talks.",
    id: "Indonesian, natural and warm, the way a close friend talks.",
    ms: "Malay, natural and warm, the way a close friend talks.",
    tl: "Filipino (Tagalog), natural and warm, the way a close friend talks.",
    am: "Amharic, natural and warm, the way a close friend talks.",
    so: "Somali, natural and warm, the way a close friend talks.",
    de: "German, natural and warm, the way a close friend talks."
  };

  function dialectLine(settings) {
    var d = String((settings && settings.dialect) || "").toLowerCase();
    if (!d) return "";   /* واجهة إنجليزي: اللهجة مالهاش لازمة */
    var hint = DIALECT_HINTS[d];
    if (!hint) return "";
    return "اللغة/اللهجة اللي اختارها بنفسه من الإعدادات: " + hint + "\n" +
      "التزم بها حتى لو هو كتب بلهجة أو لغة تانية، ومتخلطش لهجتين في نفس الرد.";
  }

  function buildMessages(opts) {
    var settings = opts.settings || {};
    var text = opts.text || "";
    var facts = opts.facts || [];
    var history = opts.history || [];

    var lines = [
      (D.systemPrompt || "").trim(),
      headerLine(settings, opts.now),
      (D.lengthHint || {})[settings.length] || (D.lengthHint || {}).short || "",
      profileLine(settings),
      nameRule(settings, opts.appName),
      dialectLine(settings)
    ];

    if (facts.length) {
      lines.push("حاجات فاكرها عن اللي بيكلمك (استخدمها لو ليها لازمة، ومتقولهاش كلها):\n" +
        facts.map(function (f) { return "- " + f; }).join("\n"));
    }
    if (opts.reminders && opts.reminders.length) {
      lines.push("مواعيده الجاية اللي إنت فاكرها (لو سأل عن ميعاده قوله، ومتخترعش غيرها):\n" +
        opts.reminders.map(function (r) {
          return "- " + r.text + " — " + String(r.at || "").replace("T", " ");
        }).join("\n"));
    }
    var course = courseBlock(text);
    if (course) lines.push(course);
    var kb = kbBlock(text);
    if (kb) {
      lines.push("المرجع ده للكلام اللي انت عارفه في الموضوع اللي بيسأل عنه. " +
        "استخدمه كأساس، وقول الزيادة اللي عندك من غير ما تخترع:\n" + kb);
    }
    var ident = identityBlock(text);
    if (ident) lines.push(ident);
    var ghareeb = ghareebBlock(text);
    if (ghareeb) lines.push(ghareeb);

    /* آخر حاجة في البرومبت: قواعد الإقامة والأسعار، عشان تبقى هي الحاكمة */
    var liveInfo = liveInfoBlock(text);
    if (liveInfo) lines.push(liveInfo);

    var messages = [{ role: "system", content: lines.filter(Boolean).join("\n\n") }];
    history.forEach(function (m) {
      if (!m.text) return;
      messages.push({ role: m.role === "user" ? "user" : "assistant", content: m.text });
    });

    if (opts.imageDataUrl) {
      messages.push({
        role: "user",
        content: [
          { type: "text", text: text || "شوف الصورة دي وقوللي فيها إيه." },
          { type: "image_url", image_url: { url: opts.imageDataUrl } }
        ]
      });
    } else {
      messages.push({ role: "user", content: markEmoji(text) });
    }
    return messages;
  }

  /* ---------------- تنضيف الرد من العلامات ---------------- */

  var MARKER_RE = /\[\[\s*(IMAGE|WEATHER|REMIND|SONG|VIDEO|PLACES|LOC|ESCALATE|SEARCH)\s*:?\s*([\s\S]*?)\]\]/gi;
  var STICKER_RE = /\[\s*ستيكر\s*([^\]\n]{0,12})\]/g;

  /* ---------------- شبكة أمان اللينكات ----------------
     مفيش بوت تيليجرام ولا رابط اشتراك في ونيس. لو الموديل كتب لينك، بنشيل
     اللينك نفسه، وبعدها نشيل الجملة بس لو بقت فاضية أو معلّقة. الكلام
     العادي (أرقام، أسعار، جمل عربية) مابيتلمسش. ولو مفيش لينك أصلًا،
     النص بيرجع زي ما هو بالحرف من غير أي لمسة. */
  var LINK_RE = /(https?:\/\/|www\.|t\.me\/|wa\.me\/|@[A-Za-z0-9_]{3,}|\/[A-Za-z][A-Za-z0-9_]*)/i;
  var LINK_TOKEN_RE = /https?:\/\/\S+|www\.\S+|\b(?:t|telegram)\.me\/\S*|\bwa\.me\/\S*|@[A-Za-z0-9_]{3,}|\/[A-Za-z][A-Za-z0-9_]*/gi;
  var DANGLING_RE = /(?:^|\s)(على|علي|في|من|إلى|الى|أو|او|و|بـ|لـ|عن|مع|ب|ل)$/;

  function tidyEnd(t) {
    var out = String(t || "").replace(/\s+$/, "").replace(/[،؛]+$/, "").trim();
    var guard = 0;
    while (guard++ < 6 && DANGLING_RE.test(out)) {
      out = out.replace(DANGLING_RE, "").replace(/\s+$/, "").replace(/[،؛]+$/, "").trim();
    }
    return out;
  }

  function stripLinks(text) {
    var src = String(text || "");
    if (!LINK_RE.test(src)) return src;          /* مفيش لينك: ممنوع نلمس حرف */
    /* بنعلّم مكان اللينك بعلامة مالهاش فواصل، عشان التقسيم لجُمل
       ما يقطعش اللينك نفسه (اللينكات فيها نقط) */
    var SENT = "\u0001";
    /* لو اللينك خد معاه علامة آخر الجملة (نقطة مثلًا) بنرجّعها مكانها */
    var marked = src.replace(LINK_TOKEN_RE, function (m) {
      var tail = (String(m).match(/[،.؟!؛]+$/) || [""])[0];
      return " " + SENT + tail + " ";
    });
    var parts = marked.split(/([،.؟!؛\n])/);
    var out = "";
    for (var i = 0; i < parts.length; i += 2) {
      var body = parts[i] || "";
      var sep = parts[i + 1] || "";
      if (body.indexOf(SENT) < 0) { out += body + sep; continue; }
      var cleaned = body.split(SENT).join(" ").replace(/[ \t]{2,}/g, " ").trim();
      cleaned = tidyEnd(cleaned);
      var words = cleaned.split(/\s+/).filter(function (w) { return w && !/^[،.؟!؛]+$/.test(w); });
      if (words.length < 2) continue;            /* الجملة كانت لينك وبس: ترمى */
      /* اللينك ممكن يكون خد معاه علامة آخر الجملة (النقطة جزء من اللينك)،
         فلو مفيش فاصل بنحط نقطة عشان الجمل ما تلزقش في اللي بعدها */
      if (!sep && i + 2 < parts.length) sep = ". ";
      out += " " + cleaned + sep;
    }
    out = out.replace(/[ \t]{2,}/g, " ")
      .replace(/([،.؟!؛])\s*([،.؟!؛])/g, "$1")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    out = tidyEnd(out);
    return out || "معلش، مفهمتش. قوللي تاني.";
  }

  /* وقت التذكير من توكن مقلوب: بندوّر على تاريخ بصيغة ISO أو بالصيغة المقلوبة
     (30T14:52-12-2026)، أو ساعة لوحدها. بيرجّع ISO أو "" لو مفيش. */
  function remindTimeFromToken(body) {
    var s = String(body || "");
    var m = /(\d{4})-(\d{1,2})-(\d{1,2})[T ](\d{1,2}):(\d{2})/.exec(s);
    if (m) return m[1] + "-" + pad2(m[2]) + "-" + pad2(m[3]) + "T" + pad2(m[4]) + ":" + m[5];
    m = /(\d{1,2})T(\d{1,2}):(\d{2})-(\d{1,2})-(\d{4})/.exec(s);
    if (m) return m[5] + "-" + pad2(m[4]) + "-" + pad2(m[1]) + "T" + pad2(m[2]) + ":" + m[3];
    m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    if (m) return m[1] + "-" + pad2(m[2]) + "-" + pad2(m[3]) + "T09:00";
    m = /(^|[^\d])(\d{1,2}):(\d{2})([^\d]|$)/.exec(s);
    if (m) {
      var d = new Date();
      return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) + "T" + pad2(m[2]) + ":" + m[3];
    }
    return "";
  }

  function pad2(n) { return (Number(n) < 10 ? "0" : "") + Number(n); }

  function parseReply(raw) {
    var out = { text: String(raw || ""), sticker: "", markers: {} };
    out.text = out.text.replace(MARKER_RE, function (m, kind, body) {
      var k = kind.toUpperCase();
      out.markers[k] = (out.markers[k] || []).concat([String(body || "").trim()]);
      return "";
    });
    out.stickerId = "";
    out.text = out.text.replace(/\[\[\s*sticker\s*:\s*([a-z0-9_-]+)\s*\]\]/gi, function (m, id) {
      out.stickerId = String(id || "").toLowerCase();
      return "";
    });
    out.text = out.text.replace(STICKER_RE, function (m, emoji) {
      out.sticker = (emoji || "").trim();
      return "";
    });
    // سطر [[ESCALATE]] من غير نقطتين
    out.text = out.text.replace(/\[\[\s*ESCALATE\s*\]\]/gi, "");

    /* الموديل ساعات بيقلب ترتيب التذكير: [[30T14:52-12-2026 | تذكير:REMIND]]
       بدل [[REMIND: نص | 2026-12-30T14:52]]. بنحاول نلقطه بالشكلين. */
    out.text = out.text.replace(/\[\[([^\[\]]{0,200}?REMIND[^\[\]]{0,200}?)\]\]/gi, function (m, body) {
      var when = remindTimeFromToken(body);
      if (!when) return "";
      var label = String(body)
        .replace(/\d{1,2}T\d{1,2}:\d{2}-\d{1,2}-\d{4}/g, " ")
        .replace(/\d{4}-\d{1,2}-\d{1,2}[T ]\d{1,2}:\d{2}/g, " ")
        .replace(/\d{1,2}:\d{2}/g, " ")
        .replace(/REMIND/gi, " ")
        .replace(/تذكير|تنبيه/g, " ")
        .replace(/[|:،]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      out.markers.REMIND = (out.markers.REMIND || []).concat([(label || "تذكير") + " | " + when]);
      return "";
    });

    /* شبكة أمان أخيرة: أي توكن نظام مالوش نوع معروف يتشال من العرض،
       ممنوع المستخدم يشوف [[...]] خام. */
    out.text = out.text.replace(/\[\[[^\[\]]{0,300}\]\]/g, " ");
    /* شبكة أمان ضد اللينكات المخترعة — جملة جملة، مش قص لآخر الرد */
    out.text = stripLinks(out.text);
    out.text = out.text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    return out;
  }

  function cleanForSpeech(text) {
    return String(text || "")
      .replace(/\[\[[^\]]*\]\]/g, " ")
      .replace(/\[ستيكر[^\]]*\]/g, " ")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/[*_`#>|]+/g, " ")
      .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  window.SadiqPrompt = {
    normalizeAr: normalizeAr,
    extractFact: extractFact,
    hasProfanity: hasProfanity,
    isRepeatRequest: isRepeatRequest,
    buildMessages: buildMessages,
    parseReply: parseReply,
    cleanForSpeech: cleanForSpeech,
    markEmoji: markEmoji,
    headerLine: headerLine,
    dialectLine: dialectLine,
    refuseRepeat: (D.refuseRepeat || "لأ، ما ينفعش أقول كده 🙏")
  };
})();
