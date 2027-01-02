/* Wanees · service worker
   بيخلي التطبيق يفتح من غير نت، وبيجيب أي نسخة جديدة من أول تحديث.

   - صفحات التطبيق والكود (HTML/JS/CSS): من الشبكة الأول.
     لو النت رد بسرعة بنعرض الجديد على طول، ولو النت وقع أو اتأخر
     أكتر من ٤ ثواني بنعرض النسخة المحفوظة (فالتطبيق بيفتح أوفلاين عادي).
   - الأيقونات والصور والخطوط: من الكاش الأول (أسرع ومش بتتغير). */

<<<<<<<
var CACHE = "wanees-v230";
=======
var CACHE = "wanees-v219";
>>>>>>>
var NET_TIMEOUT = 4000;   /* لو النت اتأخر أكتر من كده بنعرض المحفوظ */

/* ١٠٦: سجل آخر push — الـSW مالوش localStorage، فبنسجّل في Cache Storage
   والصفحة بتقرا من نفس المكان في كارت التشخيص. */
var PUSH_LOG_CACHE = "wanees-pushlog";
var PUSH_LOG_URL = "./__wanees_push_log";
function writePushLog(obj) {
  try {
    return caches.open(PUSH_LOG_CACHE).then(function (c) {
      return c.put(PUSH_LOG_URL, new Response(JSON.stringify(obj), { headers: { "content-type": "application/json" } }));
    }).catch(function () {});
  } catch (e) { return Promise.resolve(); }
}

var SHELL = [
  "./",
  "./index.html",
  "./about.html",
  "./sadam-portrait.jpg",
  "./manifest.webmanifest",
  "./assets/styles.css",
  "./assets/config.js",
  "./assets/data.js",
  "./assets/serverprompt.js",
  "./assets/providers.js",
  "./assets/prompt.js",
  "./assets/stickers.js",
  "./assets/live.js",
  "./assets/livecall.js",
  "./assets/stranger.js",
  "./assets/convo.js",
  "./assets/frames.js",
  "./assets/i18n.js",
  "./assets/app.js",
  "./assets/voice.js",
  "./assets/ludo.js",
  "./assets/ludo.css",
  "./assets/tones/bell.mp3",
  "./assets/tones/marimba.mp3",
  "./assets/tones/calm.mp3",
  "./assets/tones/digital.mp3",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-512x512.png",
  "./icons/apple-touch-icon-180.png"
];

/* الستيكرات: ملف لكل id في العيلتين.
   المسار فيه رقم النسخة (?v=N) زي اللي في التطبيق، عشان أي بيلد جديد
   يجيب الصور الجديدة بدل ما يخدم القديمة من الكاش. */
/* رقم نسخة ملفات التطبيق (نفس ?v= اللي في index.html) — بناخده من رابط
   الـSW نفسه (sw.js?v=112) عشان precache الستيكرات يفضل على نفس المسارات
   اللي الصفحة بتطلبها. كاش الـSW لوحده بيتغيّر من غير ما يغيّر المسارات. */
var VERSION = (function () {
  try {
    var v = new URL(self.location.href).searchParams.get("v");
    if (v) return v;
  } catch (e) {}
  return CACHE.replace(/^wanees-v/, "");
})();
var STICKER_IDS = ["laugh","laugh-hard","giggle","love","love-eyes","kiss","sad","cry",
  "angry","annoyed","shocked","confused","think","smug","side-eye","clap",
  "thumbs-up","no","ok","sleep","coffee","fire","facepalm","scared"];
["m","f"].forEach(function (p) {
  STICKER_IDS.forEach(function (id) {
    SHELL.push("./assets/stickers/" + p + "/" + id + ".png?v=" + VERSION);
  });
});

/* ===== ١٠٢: إشعارات الـpush =====
   السيرفر بيبعت {title, body, data:{url}} — بنعرضهم زي ما هما،
   والضغط بيفتح التطبيق على data.url (اللي هو /?live=1) ويشغّل اللايف. */
self.addEventListener("push", function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) {
    try { d = { body: e.data ? e.data.text() : "" }; } catch (e2) { d = {}; }
  }
  if (!d || typeof d !== "object") d = {};
  /* بعض المرسلين بيلفّوا الحمولة في notification{} — بنقبل الشكلين */
  var n = (d.notification && typeof d.notification === "object") ? d.notification : {};
  var nd = (n.data && typeof n.data === "object") ? n.data : {};
  var title = d.title || n.title || "ونيس";
  var body = d.body || n.body || "";
  /* ١٠٩: الإشعار لازم يحمل معرّف الموعد عشان التطبيق يعرف يرنّ بأنهي تذكير */
  var apptId = (d.data && (d.data.id || d.data.appt || d.data.appointment_id)) || nd.id || d.id || d.appt || "";
  var url = (d.data && d.data.url) || d.url || nd.url || (apptId ? ("./?remind=" + encodeURIComponent(String(apptId))) : "./?live=1");
  var tag = (d.data && d.data.tag) || d.tag || n.tag || "wanees-push";
  var opt = {
    body: body,
    icon: "./icons/icon-192.png",
    badge: "./icons/icon-192.png",
    tag: tag,
    renotify: true,
    vibrate: [180, 90, 180],
    data: { url: url, id: apptId ? String(apptId) : "" }
  };
  /* showNotification لازم يتنادى في كل مرة، وجوه waitUntil، وإلا الإشعار مش بيظهر */
  var at = Date.now();
  var show = (function () {
    try {
      return Promise.resolve(self.registration.showNotification(title, opt)).catch(function () {
        /* لو الأيقونة أو أي حاجة في الشكل وقّعت العرض، بنعرض أبسط شكل */
        return self.registration.showNotification(title, { body: body, tag: tag, data: { url: url } });
      });
    } catch (err) {
      try { return Promise.resolve(self.registration.showNotification(title, { body: body })); } catch (e2) { return Promise.reject(err); }
    }
  })();
  /* بنسجّل الوصول الأول (ok=null)، وبعدين نتيجة العرض — عشان التشخيص يفرّق
     بين «الـpush ما وصلش» و«وصل بس العرض رفض». */
  e.waitUntil(
    writePushLog({ at: at, ok: null, err: "", title: title, urlTail: String(url || "").slice(-8) }).then(function () {
      return show.then(function () {
        return writePushLog({ at: at, ok: true, err: "", title: title, urlTail: String(url || "").slice(-8) });
      }, function (err) {
        var msg = err ? ((err.name ? err.name + ": " : "") + (err.message || err)) : "unknown error";
        return writePushLog({ at: at, ok: false, err: msg, title: title, urlTail: String(url || "").slice(-8) });
      });
    })
  );
});

self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || "./?live=1";
  e.waitUntil((function () {
    return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (!c) continue;
        return c.focus().then(function (cl) {
          if (cl && cl.navigate) return cl.navigate(url).catch(function () {});
        }).catch(function () {});
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    });
  })());
});

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return c.addAll(SHELL).catch(function () {});
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE && k !== PUSH_LOG_CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isAppCode(req, url) {
  if (req.mode === "navigate") return true;
  var d = req.destination;
  if (d === "document" || d === "script" || d === "style") return true;
  return /\.(html|js|css|webmanifest)$/i.test(url.pathname);
}

function putInCache(req, res) {
  if (!res || res.status !== 200 || res.type !== "basic") return;
  var copy = res.clone();
  caches.open(CACHE).then(function (c) { c.put(req, copy); });
}

function offlineFallback(req) {
  /* ignoreSearch: الصفحة بتطلب app.js?v=6 والكاش فيه app.js */
  return caches.match(req, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    if (req.mode === "navigate") {
      return caches.match("./index.html").then(function (idx) {
        return idx || new Response("", { status: 504 });
      });
    }
    return new Response("", { status: 504 });
  });
}

function networkFirst(req) {
  return new Promise(function (resolve) {
    var settled = false;
    var timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      offlineFallback(req).then(resolve);
    }, NET_TIMEOUT);

    /* الصفحة نفسها بنطلبها من غير كاش المتصفح خالص: عشان أول فتحة
       بعد أي نشر تيجي بالـHTML الجديد مش نسخة عنده من ١٠ دقايق */
    var opts = (req.mode === "navigate" || req.destination === "document") ? { cache: "no-store" } : undefined;
    fetch(req, opts).then(function (res) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      putInCache(req, res);
      resolve(res);
    }).catch(function () {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      offlineFallback(req).then(resolve);
    });
  });
}

function cacheFirst(req) {
  return caches.match(req).then(function (hit) {
    if (hit) return hit;
    return fetch(req).then(function (res) {
      putInCache(req, res);
      return res;
    });
  });
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;

  var url;
  try { url = new URL(req.url); } catch (err) { return; }

  /* أي حاجة بره التطبيق (السيرفر، الطقس، الصور) بتروح للنت على طول */
  if (url.origin !== location.origin) return;

  e.respondWith(isAppCode(req, url) ? networkFirst(req) : cacheFirst(req));
});

/* إشعار التذكير من الـservice worker: بيوصل والتطبيق في الخلفية
   أو الشاشة مقفولة. الصفحة بتبعت {type:"notify"}، أو بتستخدم
   registration.showNotification مباشرة. */
self.addEventListener("message", function (e) {
  var d = (e && e.data) || {};
  /* الصفحة بتقول للنسخة الجديدة تاخد السيطرة على طول بدل ما تقعد waiting */
  if (d.type === "SKIP_WAITING") { self.skipWaiting(); return; }
  if (d.type !== "notify") return;
  e.waitUntil(self.registration.showNotification(d.title || "ونيس", {
    body: d.body || "",
    icon: "./icons/icon-192.png",
    badge: "./icons/icon-192.png",
    tag: d.tag || "wanees-reminder",
    renotify: true,
    data: { url: "./" }
  }));
});
