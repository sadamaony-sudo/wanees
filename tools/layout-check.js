/* فحص التداخل والقطع — زي i18n-check بس للشكل.
   بيفتح الإعدادات على ٣٦٠ و٣٩٠، عربي وإنجليزي، وبيفشل لو:
   ١) نص جوه زر أوسع من الزر (Range أوسع من صندوق المحتوى)
   ٢) أي زرين في نفس الصف مستطيلاتهم بتتقاطع
   ٣) أي عنصر في كارت اللغة عنده scrollWidth أكبر من clientWidth بأكتر من ٤px
   الاستخدام: node tools/layout-check.js http://localhost:PORT/ */
const puppeteer = require('/tmp/pptr/node_modules/puppeteer-core');
const BASE = (process.argv[2] || 'http://localhost:8140/').replace(/\/?$/, '/');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CORS = {'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'};
const J = o => ({status:200, headers:Object.assign({'content-type':'application/json'}, CORS), body: JSON.stringify(o)});

async function open(b, country, en, w) {
  const page = await b.newPage();
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', r => {
    const u = r.url();
    if (u.indexOf('/assets/config.js') >= 0) return r.respond({status:200, headers:Object.assign({'content-type':'application/javascript'}, CORS), body:'window.WANEES_CONFIG={backend:"http://mock.local",googleClientId:"x"};'});
    if (u.indexOf('/api/me') >= 0) return r.respond(J({user:{id:'u',email:'a@b.c',country:country},vip:false,chat_cap:30,chat_used:0}));
    if (u.indexOf('/api/') >= 0) return r.respond(J({ok:true,conversations:[],messages:[],unread_messages:0}));
    r.continue();
  });
  await page.setViewport({width:w,height:900,deviceScaleFactor:1,isMobile:true,hasTouch:true});
  await page.goto(BASE + 'index.html', {waitUntil:'domcontentloaded'});
  await page.evaluate(([c,en]) => {
    localStorage.clear();
    localStorage.setItem('wanees_session', JSON.stringify({token:'t',expires_at:4102444800000,user:{id:'u',email:'a@b.c'}}));
    localStorage.setItem('wanees_profile', JSON.stringify({name:'Sara',age:25,gender:'female',at:1,country:c}));
    if (en) localStorage.setItem('wanees_lang','en');
  }, [country, en]);
  await page.reload({waitUntil:'domcontentloaded'});
  await sleep(2300);
  await page.evaluate(() => document.getElementById('settingsBtn').click());
  await sleep(700);
  return page;
}

async function measure(page) {
  return page.evaluate(() => {
    const card = document.getElementById('dialectCard');
    const seg = document.getElementById('dialectSeg');
    const bs = [...seg.querySelectorAll('button')];
    const bad = [];
    bs.forEach(b => {
      const r = document.createRange(); r.selectNodeContents(b);
      const tw = r.getBoundingClientRect().width;
      const cs = getComputedStyle(b);
      const inner = b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (tw > inner + 1) bad.push({kind:'text-clip', t:b.textContent.trim(), text:Math.round(tw), inner:Math.round(inner)});
    });
    const rects = bs.map(b => ({t:b.textContent.trim(), r:b.getBoundingClientRect()}));
    for (let i=0;i<rects.length;i++) for (let j=i+1;j<rects.length;j++) {
      const a=rects[i].r, c=rects[j].r;
      if (a.left < c.right-1 && c.left < a.right-1 && a.top < c.bottom-1 && c.top < a.bottom-1)
        bad.push({kind:'overlap', t:rects[i].t+' × '+rects[j].t});
    }
    card.querySelectorAll('*').forEach(el => {
      if (el.scrollWidth > el.clientWidth + 4) bad.push({kind:'overflow', t:(el.id||el.className||el.tagName)+' :'+(el.textContent||'').slice(0,24)});
    });
    return bad;
  });
}

(async () => {
  const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--disable-gpu']});
  let fails = 0;
  for (const w of [360, 390]) for (const en of [false, true]) for (const cc of ['EG','TR']) {
    const page = await open(b, cc, en, w);
    const bad = await measure(page);
    const tag = cc + ' ' + (en?'EN':'AR') + ' ' + w;
    if (bad.length) { fails += bad.length; console.log('✗ ' + tag); bad.forEach(x => console.log('    ' + JSON.stringify(x))); }
    else console.log('✓ ' + tag);
    await page.close();
  }
  await b.close();
  if (fails) { console.log('فشل: ' + fails + ' مشكلة شكل'); process.exit(1); }
  console.log('عدّى: مفيش تداخل ولا قطع في أي لغة');
})().catch(e => { console.error('FAILED', e.message); process.exit(1); });
