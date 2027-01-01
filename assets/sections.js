/* ============================================================
   ونيس — نظام الأقسام
   قسم جديد = مدخل واحد هنا + أصل ثلاثي الأبعاد واحد في assets/img/sec/
   لا حاجة لتعديل أي تصميم عند الإضافة.
   ============================================================ */
(function () {
  var SECTIONS = [
    { id:'chat',      label:'ونيس',        sub:'مساعدك الشخصي', tag:'اسأل، ذاكر، خطّط — في محادثة واحدة', accent:'#F3AD54', img:'orb', route:'chat', hero:true, badge:'مساعدك الشخصي' },

    { id:'study',     label:'المواد',      sub:'كتب وملخصات',          accent:'#4C9E6E', img:'books2',   route:'study' },
    { id:'fun',       label:'الترفيه',     sub:'ألعاب وتحديات',        accent:'#E2603F', img:'fun',      route:'fun' },
    { id:'gift',      label:'الهدايا',     sub:'مكافآت يومية',         accent:'#C4568F', img:'gift',     route:'soon' },

    { id:'medal',     label:'الإنجازات',   sub:'أوسمتك وشاراتك',       accent:'#D9A227', img:'medal',    route:'soon' },
    { id:'tasks',     label:'المهام',      sub:'قائمة يومك',           accent:'#3E8FB0', img:'calendar', route:'soon' },
    { id:'chat2',     label:'المحادثات',   sub:'رسائل وأصدقاء',        accent:'#5A6FD6', img:'bubble',   route:'soon' },
    { id:'music',     label:'الموسيقى',    sub:'قوائمك المفضلة',       accent:'#8B5CD6', img:'music',    route:'soon' },
    { id:'photos',    label:'الصور',       sub:'أرشيفك',               accent:'#4A7FA8', img:'camera',   route:'soon' },
    { id:'shop',      label:'المتجر',      sub:'مشترياتك',             accent:'#B4703C', img:'bag',      route:'soon' },
    { id:'news',      label:'الأخبار',     sub:'آخر المستجدات',        accent:'#6E7A8A', img:'news',     route:'soon' },
    { id:'weather',   label:'الطقس',       sub:'حالة الجو',            accent:'#4C8FC4', img:'weather',  route:'soon' },
    { id:'health',    label:'الصحة',       sub:'تمارين ونصائح',        accent:'#C4485A', img:'heart',    route:'soon' },
    { id:'money',     label:'المال',       sub:'مصروفك وميزانيتك',     accent:'#C9A227', img:'coins',    route:'soon' },
    { id:'travel',    label:'السفر',       sub:'رحلاتك',               accent:'#3C8C7A', img:'plane',    route:'soon' },
    { id:'world',     label:'العالم',      sub:'ثقافات ولغات',         accent:'#4C7BC4', img:'globe',    route:'soon' },
    { id:'notes',     label:'المذكرات',    sub:'أفكارك محفوظة',        accent:'#8A7A5C', img:'notebook', route:'soon' },
    { id:'kitchen',   label:'المطبخ',      sub:'وصفات سريعة',          accent:'#C46A3C', img:'pot',      route:'soon' },
    { id:'movies',    label:'الأفلام',     sub:'ما تشاهده',            accent:'#7A4CC4', img:'clapper',  route:'soon' },
    { id:'design',    label:'التصميم',     sub:'رسم وإبداع',           accent:'#C4527A', img:'palette',  route:'soon' },
    { id:'sports',    label:'الرياضة',     sub:'نتائج وتمارين',        accent:'#A8742C', img:'trophy',   route:'soon' }
  ];

  function card(s) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'sec' + (s.hero ? ' hero' : '');
    b.setAttribute('data-go', s.route || 'soon');
    b.setAttribute('data-sec', s.id);
    b.style.setProperty('--a', s.accent);

    if (s.hero) {
      var lg = document.createElement('img');
      lg.className = 'sec-logo'; lg.src = 'assets/img/logo-cut.png';
      lg.alt = s.label; lg.draggable = false;
      var tg = document.createElement('span');
      tg.className = 'sec-tag'; tg.textContent = s.tag || s.sub;
      b.appendChild(lg); b.appendChild(tg);
      if (s.badge) {
        var bd0 = document.createElement('span'); bd0.className = 'sec-badge'; bd0.textContent = s.badge;
        b.appendChild(bd0);
      }
      /* ٢٠١: اسم واحد واضح لقارئ الشاشة بدل ما يقرأ ثلاث جمل ورا بعض */
      b.setAttribute('aria-label', s.label + ' — ' + (s.tag || s.sub || ''));
      return b;
    }

    var img = document.createElement('img');
    img.className = 'sec-obj'; img.src = 'assets/img/sec/' + s.img + '.png';
    img.alt = ''; img.draggable = false;
    var wrap = document.createElement('span');
    wrap.className = 'sec-objwrap'; wrap.appendChild(img);
    var txt = document.createElement('span');
    txt.className = 'sec-txt';
    var t = document.createElement('b'); t.className = 'sec-t'; t.textContent = s.label;
    var sub = document.createElement('small'); sub.className = 'sec-s'; sub.textContent = s.sub;
    txt.appendChild(t); txt.appendChild(sub);
    b.appendChild(wrap); b.appendChild(txt);
    return b;
  }

  function render(list, heroEl, gridEl) {
    if (!heroEl || !gridEl) return;
    heroEl.innerHTML = ''; gridEl.innerHTML = '';
    var hero = null, rest = [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].hero && !hero) hero = list[i]; else rest.push(list[i]);
    }
    if (hero) heroEl.appendChild(card(hero));
    for (var j = 0; j < rest.length; j++) gridEl.appendChild(card(rest[j]));
    // قاعدة التمدد: آخر بطاقة في صف فردي تأخذ العرض الكامل، فلا يبقى فراغ أبدًا
    var wide = rest.length % 2 === 1;
    if (wide) gridEl.lastChild.classList.add('wide');
    // التوزيع: لو الشاشة بتشيل الصفوف، البطاقات تتوزع على المساحة المتاحة والباقي يروح لصف البطاقة العريضة
    var rows = Math.ceil((rest.length - (wide ? 1 : 0)) / 2);
    if (rows > 0 && rows <= 3) {
      gridEl.style.gridTemplateRows = 'repeat(' + rows + ',minmax(0,1fr))' + (wide ? ' 110px' : '');
    } else {
      gridEl.style.gridTemplateRows = '';
    }
  }

  window.WANEES_SECTIONS = SECTIONS;
  window.renderSections = render;

  function boot() {
    var m = (location.search.match(/[?&]n=(\d+)/) || [])[1];
    var n = m ? parseInt(m, 10) : 4;
    render(SECTIONS.slice(0, Math.max(1, Math.min(n, SECTIONS.length))),
           document.getElementById('secHero'), document.getElementById('secGrid'));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
