/* ============================================================
   فحص اللغة — لازم يعدّي قبل أي زيب
   ------------------------------------------------------------
   بيتأكد من حاجتين على كل الـDOM (مش الشاشة الظاهرة بس):
     ١) تحميل جديد عربي  → صفر كلمة إنجليزي
     ٢) عربي ← إنجليزي ← عربي (٣ مرات) → صفر عربي في الإنجليزي،
        وصفر إنجليزي بعد الرجوع للعربي
   المحتوى اللي عليه data-no-i18n (رسايل الشات، عناوين المحادثات،
   الاسم) مستثنى — ده محتوى المستخدم مش واجهة.

   التشغيل:
     node tools/i18n-check.js http://localhost:8123/
   (محتاج puppeteer-core + كروم على الجهاز اللي بيشغّله)
   ============================================================ */
const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const BASE = process.argv[2] || 'http://127.0.0.1:8123/';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';

const SCAN = () => {
  const AR = /[\u0600-\u06FF]/;
  const ALLOW = [/^Wanees/i, /^VIP$/, /^English$/, /^ABCD2345$/, /^[\d\s:.,+\-()%]+$/, /^[\s·—…🤍🙏🇪🇬]+$/];
  const skipEl = el => el && el.closest && el.closest('[data-no-i18n],script,style');
  const out = { ar: [], en: [], attrs: [] };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
  let n;
  while ((n = w.nextNode())) {
    const txt = (n.nodeValue || '').replace(/\s+/g, ' ').trim();
    if (!txt || skipEl(n.parentElement)) continue;
    if (ALLOW.some(re => re.test(txt))) continue;
    if (AR.test(txt)) out.ar.push({ tag: n.parentElement.tagName + '.' + (n.parentElement.className || ''), txt: txt.slice(0, 80) });
    else if (/[A-Za-z]{2,}/.test(txt)) out.en.push({ tag: n.parentElement.tagName + '.' + (n.parentElement.className || ''), txt: txt.slice(0, 80) });
  }
  document.querySelectorAll('[placeholder],[aria-label],[title]').forEach(el => {
    if (skipEl(el)) return;
    ['placeholder', 'aria-label', 'title'].forEach(a => {
      const v = el.getAttribute(a);
      if (!v || ALLOW.some(re => re.test(v))) return;
      out.attrs.push({ a, tag: el.tagName + '#' + (el.id || ''), v: v.slice(0, 80) });
    });
  });
  return out;
};

(async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  /* ١٠١: بنسجّل الدخول بمستخدم وهمي عشان الإعدادات (وكارت اللغة) تتفتح فعلًا.
     من غير كده الكارت مش بيترسم والفحص بيعدّي وهو مش شايفه. */
  await p.evaluateOnNewDocument(() => {
    try {
      localStorage.setItem('wanees_session', JSON.stringify({token:'t', expires_at:4102444800000, user:{id:'u', email:'a@b.c'}}));
      localStorage.setItem('wanees_profile', JSON.stringify({name:'Sara', age:25, gender:'female', at:1, country:'NG'}));
    } catch (e) {}
  });
  await p.setRequestInterception(true);
  p.on('request', r => {
    const u = r.url();
    if (u.indexOf('/api/') < 0) return r.continue();
    r.respond({status:200, headers:{'content-type':'application/json','access-control-allow-origin':'*'},
      body: JSON.stringify({ok:true, user:{id:'u', email:'a@b.c', country:'NG'}, vip:false, chat_cap:30, chat_used:0,
        conversations:[], messages:[], unread_messages:0})});
  });
  await p.goto(BASE + '?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(1200);
  /* ١٠١: كارت «لغة ونيس» بيتولد وقت فتح الإعدادات — بنفتحه قبل أي فحص
     عشان الزر والتنبيه يدخلوا الفحص في الوضعين */
  await p.evaluate(() => { const b = document.getElementById('settingsBtn'); if (b) b.click(); });
  await sleep(700);
  let bad = 0;
  const check = (tag, list, label) => {
    console.log((list.length ? '✗ ' : '✓ ') + tag + ': ' + label + ' = ' + list.length);
    list.slice(0, 12).forEach(x => console.log('    [' + (x.tag || x.a) + '] ' + (x.txt || x.v)));
    bad += list.length;
  };
  let s = await p.evaluate(SCAN);
  check('تحميل جديد عربي', s.en.concat(s.attrs.filter(a => /[A-Za-z]{2,}/.test(a.v) && !/Wanees/.test(a.v))), 'إنجليزي في العربي');
  for (let i = 0; i < 3; i++) {
    await p.evaluate(() => window.WaneesI18n.setLang('en')); await sleep(400);
    if (i === 0) { s = await p.evaluate(SCAN); check('إنجليزي', s.ar.concat(s.attrs.filter(a => /[\u0600-\u06FF]/.test(a.v))), 'عربي في الإنجليزي'); }
    await p.evaluate(() => window.WaneesI18n.setLang('ar')); await sleep(400);
  }
  s = await p.evaluate(SCAN);
  check('رجوع للعربي', s.en.concat(s.attrs.filter(a => /[A-Za-z]{2,}/.test(a.v) && !/Wanees/.test(a.v))), 'إنجليزي في العربي');
  await b.close();
  console.log(bad ? 'فشل: فيه ' + bad + ' نص مش في لغته' : 'عدّى: مفيش أي نص في اللغة الغلط');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
