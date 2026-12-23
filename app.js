(function () {
  'use strict';

  var P = window.PLAN;
  var KEY = 'study.dashboard.v3';
  var DOW = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var MON = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var ORD = ['الأول', 'التاني', 'التالت', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];
  var CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg>';
  var PHASES = [
    { id: 'dawn',    from: 4,  to: 7,  greet: 'صباح الفل',   label: 'الفجر' },
    { id: 'morning', from: 7,  to: 11, greet: 'صباح الخير',  label: 'الصبح' },
    { id: 'noon',    from: 11, to: 16, greet: 'نهارك سعيد',  label: 'الظهر' },
    { id: 'evening', from: 16, to: 19, greet: 'مساء الخير',  label: 'المغرب' },
    { id: 'night',   from: 19, to: 4,  greet: 'سهرة هادية',  label: 'بالليل' }
  ];

  var state = null;
  var chartMode = 'day';
  var PAGES = ['home', 'schedule', 'subjects', 'progress', 'settings'];
  var PAGE_TITLES = { home: 'النهاردة', schedule: 'الجدول', subjects: 'المواد', progress: 'التقدم', settings: 'الإعدادات' };
  var page = 'home';

  /* ---------- helpers ---------- */
  function todayISO() { return P.isoOf(new Date()); }
  function phaseFor(h) {
    for (var i = 0; i < PHASES.length; i++) {
      var p = PHASES[i];
      if (p.from < p.to ? (h >= p.from && h < p.to) : (h >= p.from || h < p.to)) return p;
    }
    return PHASES[4];
  }
  function dur(m) {
    m = Math.round(m || 0);
    if (m < 60) return m + 'د';
    var h = Math.floor(m / 60), r = m % 60;
    return h + 'س' + (r ? ' ' + r + 'د' : '');
  }
  function dayName(iso) { return DOW[P.parseISO(iso).getDay()]; }
  function dateName(iso) { var d = P.parseISO(iso); return d.getDate() + ' ' + MON[d.getMonth()]; }
  /* the comprehensive revision pass may not fit before the first paper */
  function revPassText(m) {
    if (!m || !m.firstExam) return '';
    if (!m.firstPassDone || m.firstPassDone >= m.firstExam) return 'المراجعة الشاملة مش هتلحق تخلص قبل أول امتحان';
    return 'المراجعة الشاملة بتخلص ' + dateName(m.firstPassDone);
  }
  function longDate(iso) { var d = P.parseISO(iso); return dayName(iso) + ' ' + d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear(); }
  function weekStart(iso) {
    var d = P.parseISO(iso), back = (d.getDay() + 1) % 7;
    d.setDate(d.getDate() - back);
    return P.isoOf(d);
  }
  function amtShort(it) {
    if (it.kind === 'pages' || it.kind === 'mixed') return it.amount + ' صفحة';
    if (it.kind === 'unit') return 'وحدة';
    if (it.kind === 'runin') return 'مراجعة';
    return '';
  }
  function amtText(it) {
    if (it.kind === 'pages') return it.amount + ' صفحة';
    if (it.kind === 'mixed') return 'مراجعة ' + it.amount + ' صفحة';
    if (it.kind === 'unit') return 'وحدة إنجليزي';
    if (it.kind === 'review') return 'مراجعة ' + it.units + ' وحدات';
    if (it.kind === 'runin') return 'مراجعة مخصصة قبل الامتحان';
    return '';
  }
  var DAY_TYPE = {
    new:   { label: 'مادة جديدة',      cls: 't-new' },
    mixed: { label: 'مراجعة مختلطة',   cls: 't-mixed' },
    runin: { label: 'مراجعة مخصصة',    cls: 't-runin' },
    exam:  { label: 'يوم امتحان',      cls: 't-exam' },
    rest:  { label: 'يوم خفيف',        cls: 't-rest' }
  };
  function dayBadge(day) {
    var t = DAY_TYPE[day.type] || DAY_TYPE.rest;
    var extra = '';
    if (day.type === 'runin') {
      var r = day.items.filter(function (i) { return i.kind === 'runin'; })[0];
      if (r) extra = ' · ' + r.label.replace('مراجعة ', '');
    }
    if (day.type === 'exam') {
      var e = day.items.filter(function (i) { return i.kind === 'exam'; })[0];
      if (e) extra = ' · ' + e.time;
    }
    return '<span class="tag ' + (day.type === 'runin' ? 'hot' : day.type === 'exam' ? 'good' : day.type === 'mixed' ? 'gold' : '') + '">' +
      t.label + extra + '</span>';
  }
  function planHealth() {
    var m = state.meta || {}, out = { ok: true, msgs: [], needHours: 0 };
    if (m.studyEnd && m.studyLimit && m.studyEnd > m.studyLimit) {
      out.ok = false; out.msgs.push('المنهج مش هيلحق يخلص قبل أول امتحان');
    }
    if (m.firstExam && (!m.firstPassDone || m.firstPassDone >= m.firstExam)) {
      out.ok = false; out.msgs.push('المراجعة الشاملة مش هتلحق تخلص قبل أول امتحان');
    }
    /* how many hours a day the work still left actually needs before the papers */
    var today = todayISO();
    if (m.studyLimit && today <= m.studyLimit) {
      var pb = progressByBlock(), ud = unitsDoneMap(), leftMin = 0;
      var paceV = P.PACE[state.paceKey] || 1;
      P.BLOCKS.forEach(function (b) {
        var left = Math.max(0, b.pages - (pb[b.id] || 0));
        leftMin += left / P.pph(b.subject, paceV, 'study') * 60;
        /* plus one revision pass over the whole file before the first paper */
        leftMin += b.pages / P.pph(b.subject, paceV, 'revise') * 60;
      });
      for (var i = 1; i <= P.ENGLISH_UNITS; i++) if (!ud[i]) leftMin += P.UNIT_MINUTES;
      var daysLeft = Math.max(1, P.diffDays(today, m.studyLimit) + 1);
      out.needHours = Math.ceil(leftMin / daysLeft / 60 * 2) / 2;
    }
    return out;
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function labelHTML(it) { return it.kind === 'unit' ? '<span dir="ltr">' + esc(it.label) + '</span>' : esc(it.label); }

  /* ---------- state ---------- */
  function defaults() {
    return {
      v: 3, engine: 3, start: P.START, hours: 4, paceKey: 'steady',
      done: {}, carry: { pages: {}, units: [] }, unitDates: {}, plan: [], daysDone: {},
      exams: [], log: [], builtAt: null, theme: 'dark'
    };
  }
  var authUser = null, pushTimer = 0, syncState = 'off';

  function storageKey() { return KEY + (authUser ? ':u:' + authUser.id : ''); }
  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(storageKey()) || 'null'); } catch (e) { s = null; }
    if (s && s.v === 3 && s.plan) {
      var was = s.engine || 1;
      s = migrate(s);
      if ((s.engine || 1) !== was) { try { localStorage.setItem(storageKey(), JSON.stringify(s)); } catch (e) {} }
      return s;
    }
    if (!s || s.v !== 3 || !s.plan) {
      s = defaults();
      P.initialUnits(P.START).forEach(function (u) { s.unitDates[u.unit] = u.date; });
      s.plan = makePlan(s, P.START);
      s.builtAt = new Date().toISOString();
      save(s, true);
    }
    return s;
  }
  /* A saved plan built by the old engine (engine 1) scheduled revision of subjects
     whose paper was already written, and mixed revision on exam days. Rebuild it:
     ticked work becomes carry, then the schedule is regenerated from today. */
  function migrate(s) {
    if (!s || (s.engine || 1) >= 3) return s;
    state = s;
    var pb = progressByBlock(), ud = unitsDoneMap();
    var carryPages = {};
    P.BLOCKS.forEach(function (b) { carryPages[b.id] = pb[b.id] || 0; });
    var carryUnits = [];
    for (var i = 1; i <= P.ENGLISH_UNITS; i++) if (ud[i]) carryUnits.push(i);
    s.carry = { pages: carryPages, units: carryUnits };
    s.done = {};
    s.engine = 3;
    var from = todayISO() > s.start ? todayISO() : s.start;
    s.plan = makePlan(s, from);
    s.builtAt = new Date().toISOString();
    return s;
  }
  function save(s, skipPush) {
    var st = s || state;
    try { localStorage.setItem(storageKey(), JSON.stringify(st)); } catch (e) { /* private mode */ }
    try { localStorage.setItem('study.theme', st.theme || 'dark'); } catch (e) {}
    var A = window.AUTH;
    if (!skipPush && A && A.hasSession()) {
      clearTimeout(pushTimer);
      pushTimer = setTimeout(function () {
        var payload = JSON.parse(JSON.stringify(state));
        if (payload.log) payload.log = payload.log.slice(-40);
        A.push(payload).then(function (ok) {
          syncState = ok ? 'ok' : 'err';
          renderAccount();
        });
      }, 900);
    }
  }
  function examsNow(st) {
    var src = st || state || {};
    return P.EXAM_DEFAULTS.map(function (e) {
      var saved = (src.exams || []).filter(function (x) { return x.id === e.id; })[0];
      return {
        id: e.id, name: e.name, time: e.time, subjects: e.subjects,
        date: saved && saved.date ? saved.date : e.date
      };
    });
  }
  function exBySubject() { return P.examsMap(examsNow()); }

  function blocksFor(s, from) {
    return P.BLOCKS.map(function (b) {
      var donePages = (s.carry.pages && s.carry.pages[b.id]) || 0;
      var left = Math.max(0, b.pages - donePages);
      var c = { id: b.id, subject: b.subject, label: b.label, pages: left };
      if (b.fixed && b.fixed >= from) c.fixed = b.fixed;
      else if (b.fixed) { c.track = 'seq'; c.order = 0; c.start = from; c.weight = 2.5; c.catchUp = true; }
      else { c.track = b.track; c.order = b.order; c.start = b.start; c.weight = b.weight; }
      return c;
    });
  }
  function unitsFor(s, from) {
    var out = [], next = from;
    for (var i = 1; i <= P.ENGLISH_UNITS; i++) {
      if (s.carry.units.indexOf(i) >= 0) continue;
      var d = s.unitDates[i] || next;
      if (d < from) d = next;
      out.push({ unit: i, date: d });
      next = P.addDays(d, 1);
    }
    return out;
  }
  function makePlan(s, from) {
    var res = P.generate({
      from: from, hours: s.hours, pace: P.PACE[s.paceKey] || 1,
      blocks: blocksFor(s, from), units: unitsFor(s, from),
      doneUnits: s.carry.units.length, exams: examsNow(s)
    });
    s.meta = res.meta;
    return res.days;
  }

  function dayByDate(iso) {
    for (var i = 0; i < state.plan.length; i++) if (state.plan[i].date === iso) return state.plan[i];
    return null;
  }
  function findItem(id) {
    for (var i = 0; i < state.plan.length; i++) {
      var d = state.plan[i];
      for (var j = 0; j < d.items.length; j++) if (d.items[j].id === id) return { day: d, item: d.items[j] };
    }
    return null;
  }
  function progressByBlock() {
    var map = {};
    P.BLOCKS.forEach(function (b) { map[b.id] = (state.carry.pages && state.carry.pages[b.id]) || 0; });
    state.plan.forEach(function (d) {
      d.items.forEach(function (it) {
        if (it.kind === 'pages' && state.done[it.id]) map[it.blockId] = (map[it.blockId] || 0) + it.amount;
      });
    });
    return map;
  }
  function unitsDoneMap() {
    var set = {};
    state.carry.units.forEach(function (u) { set[u] = true; });
    state.plan.forEach(function (d) {
      d.items.forEach(function (it) { if (it.kind === 'unit' && state.done[it.id]) set[it.unit] = true; });
    });
    return set;
  }
  function planEnd() { return state.plan.length ? state.plan[state.plan.length - 1].date : state.start; }
  function streak() {
    var d = todayISO(), n = 0;
    if (!state.daysDone[d]) d = P.addDays(d, -1);
    while (state.daysDone[d]) { n++; d = P.addDays(d, -1); }
    return n;
  }
  function behindInfo() {
    var today = todayISO(), items = 0, pages = 0, units = 0;
    state.plan.forEach(function (d) {
      if (d.date >= today) return;
      d.items.forEach(function (it) {
        if (state.done[it.id] || it.kind === 'exam') return;
        items++;
        if (it.kind === 'pages') pages += it.amount;
        if (it.kind === 'unit') units++;
      });
    });
    return { items: items, pages: pages, units: units };
  }
  function studyEndBySubject() {
    var m = {};
    state.plan.forEach(function (d) {
      d.items.forEach(function (it) {
        if (it.kind === 'pages' || it.kind === 'unit') {
          if (!m[it.subject] || d.date > m[it.subject]) m[it.subject] = d.date;
        }
      });
    });
    return m;
  }
  function subjectStat(id) {
    var pb = progressByBlock(), ud = unitsDoneMap(), ex = exBySubject()[id];
    var blocks = P.BLOCKS.filter(function (b) { return b.subject === id; });
    var total = blocks.reduce(function (s, b) { return s + b.pages; }, 0);
    var done = blocks.reduce(function (s, b) { return s + (pb[b.id] || 0); }, 0);
    var pct = total ? Math.round(done / total * 100) : (Object.keys(ud).length ? 100 : 0);
    var unitsDone = Object.keys(ud).length;
    var finished = id === 'english' ? unitsDone >= P.ENGLISH_UNITS : (total > 0 && done >= total);
    var today = todayISO();
    var daysToExam = ex ? P.diffDays(today, ex.date) : null;
    var remaining = id === 'english' ? (P.ENGLISH_UNITS - unitsDone) : (total - done);
    var pph = P.SUBJECTS[id].pph * (P.PACE[state.paceKey] || 1);
    var hoursNeeded = id === 'english' ? remaining * 1 : remaining / pph;
    var daysNeeded = Math.ceil(hoursNeeded / Math.max(0.5, state.hours));
    var atRisk = !finished && ex && daysNeeded >= Math.max(1, daysToExam);
    var revDone = 0;
    state.plan.forEach(function (d) {
      d.items.forEach(function (it) {
        if (it.kind === 'mixed' && it.subject === id && state.done[it.id]) revDone += it.amount;
      });
    });
    var revPct = total ? Math.min(100, Math.round(revDone / total * 100)) : 0;
    return {
      id: id, total: total, done: done, pct: pct, finished: finished,
      exam: ex, daysToExam: daysToExam, remaining: remaining,
      atRisk: !!atRisk, unitsDone: unitsDone, revDone: revDone, revPct: revPct
    };
  }
  function nextDayAfter(iso) {
    for (var i = 0; i < state.plan.length; i++) if (state.plan[i].date > iso) return state.plan[i];
    return null;
  }

  /* ---------- svg bits ---------- */
  function ring(pct, size, big, small, uid) {
    var r = size / 2 - 11, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(1, pct / 100)));
    return '<div class="ring" style="--size:' + size + 'px">' +
      '<svg viewBox="0 0 ' + size + ' ' + size + '">' +
        '<defs><linearGradient id="' + uid + '" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0" stop-color="#e0577a"/><stop offset="1" stop-color="#c9a227"/>' +
        '</linearGradient></defs>' +
        '<circle class="ring-bg" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '"/>' +
        '<circle class="ring-fg" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" ' +
          'stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" stroke="url(#' + uid + ')"/>' +
      '</svg>' +
      '<div class="ring-txt"><b>' + big + '</b><span>' + small + '</span></div>' +
    '</div>';
  }

  function chartSVG(points, mode) {
    var W = 1000, H = 320, padL = 8, padR = 8, padT = 26, padB = 18;
    var max = Math.max.apply(null, points.map(function (p) { return Math.max(p.plan, p.done); }).concat([1]));
    max = Math.ceil(max * 1.15);
    var n = points.length;
    /* RTL: the first day of the plan sits at the right edge, matching the label row */
    var x = function (i) { return n === 1 ? W / 2 : (W - padR) - (W - padL - padR) * i / (n - 1); };
    var y = function (v) { return H - padB - (H - padT - padB) * (v / max); };
    var line = function (key) {
      var d = '';
      for (var i = 0; i < n; i++) {
        var px = x(i), py = y(points[i][key]);
        if (i === 0) { d += 'M' + px.toFixed(1) + ',' + py.toFixed(1); continue; }
        var prevX = x(i - 1), prevY = y(points[i - 1][key]);
        var cx = (prevX + px) / 2;
        d += 'C' + cx.toFixed(1) + ',' + prevY.toFixed(1) + ' ' + cx.toFixed(1) + ',' + py.toFixed(1) + ' ' + px.toFixed(1) + ',' + py.toFixed(1);
      }
      return d;
    };
    var area = line('plan') + ' L' + x(n - 1).toFixed(1) + ',' + (H - padB) + ' L' + x(0).toFixed(1) + ',' + (H - padB) + ' Z';
    var grid = '';
    for (var g = 0; g <= 3; g++) {
      var gy = padT + (H - padT - padB) * g / 3;
      grid += '<line x1="0" y1="' + gy.toFixed(1) + '" x2="' + W + '" y2="' + gy.toFixed(1) + '" class="grid"/>';
    }
    var dots = '';
    for (var i = 0; i < n; i++) {
      if (points[i].done > 0) dots += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(points[i].done).toFixed(1) + '" r="5" class="dot-gold"/>';
    }
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" class="chart-svg">' +
      '<defs><linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#c23a5c" stop-opacity=".55"/>' +
        '<stop offset="1" stop-color="#c23a5c" stop-opacity="0"/>' +
      '</linearGradient></defs>' + grid +
      '<path d="' + area + '" fill="url(#areaGrad)"/>' +
      '<path d="' + line('plan') + '" class="line-wine"/>' +
      '<path d="' + line('done') + '" class="line-gold"/>' +
      dots + '</svg>';
  }

  /* ---------- render ---------- */
  function itemHTML(it, mini) {
    if (it.kind === 'exam') {
      return '<div class="exam-row"><span class="exam-ic">🎓</span><span class="exam-txt">' +
        esc(it.label) + '</span><span class="exam-time">' + it.time + '</span></div>';
    }
    var on = !!state.done[it.id], subj = P.SUBJECTS[it.subject];
    if (mini) {
      return '<button class="mini" data-id="' + it.id + '" aria-pressed="' + on + '">' +
        '<span class="box">' + CHECK + '</span>' +
        '<span class="ml">' + esc(subj.name) + ' · ' + labelHTML(it) + '</span>' +
        '<span class="mm">' + amtShort(it) + '</span></button>';
    }
    return '<button class="item" data-id="' + it.id + '" aria-pressed="' + on + '">' +
      '<span class="box">' + CHECK + '</span>' +
      '<span class="item-body">' +
        '<span class="item-top"><span class="subj"><i class="dot" style="--c:hsl(' + subj.hue + ' 62% 60%)"></i>' + esc(subj.name) + '</span>' +
          (it.late ? '<span class="tag hot tiny">متأخر</span>' : '') + '</span>' +
        '<span class="item-label">' + labelHTML(it) + '</span>' +
        '<span class="item-meta">' + amtText(it) + ' · حوالي ' + dur(it.minutes) + '</span>' +
      '</span>' +
      '<span class="amt">' + amtShort(it) + '</span>' +
    '</button>';
  }

  function renderTop() {
    var now = new Date(), phase = phaseFor(now.getHours());
    var h = now.getHours(), m = now.getMinutes();
    var hh = h % 12 || 12;
    document.getElementById('greet').textContent = phase.greet;
    document.getElementById('dateRange').textContent = dateName(state.start) + ' → ' + dateName(planEnd());
    document.getElementById('clock').textContent = hh + ':' + (m < 10 ? '0' + m : m) + ' ' + (h < 12 ? 'ص' : 'م') + ' · ' + phase.label;
  }

  function renderToday() {
    var today = todayISO();
    var day = dayByDate(today);
    var title = document.getElementById('todayTitle');
    var sub = document.getElementById('todaySub');
    var tags = document.getElementById('todayTags');
    var meter = document.getElementById('todayPct');
    var list = document.getElementById('todayItems');
    var behind = document.getElementById('behindSlot');

    var b = behindInfo();
    behind.innerHTML = b.items ? '<div class="banner">' +
      '<p>فايتك <b>' + b.pages + ' صفحة</b>' + (b.units ? ' و<b>' + b.units + ' وحدة إنجليزي</b>' : '') +
      ' من أيام فاتت.</p><button class="btn" id="catchUp">لمّ الفوات</button></div>' : '';

    var sec = document.getElementById('sec-today');
    sec.className = 'panel today glass' + (day ? ' day-' + day.type : '');
    title.textContent = dayName(today) + ' ' + dateName(today);
    var items = day ? day.items : [];
    var tickable = items.filter(function (it) { return it.kind !== 'exam'; });
    var doneCount = tickable.filter(function (it) { return state.done[it.id]; }).length;
    var pct = tickable.length ? Math.round(doneCount / tickable.length * 100) : (day ? 100 : 0);
    meter.textContent = day ? pct + '%' : '—';

    if (!day) {
      var nx = nextDayAfter(today);
      if (today > planEnd()) {
        sub.textContent = 'خلصت كل الامتحانات. أخيرًا 🎉';
        tags.innerHTML = '<span class="tag good">الخطة خلصت</span>';
      } else if (nx) {
        sub.textContent = 'مفيش حاجة عليك النهاردة. الجاي: ' + dayName(nx.date) + ' ' + dateName(nx.date) + ' — ' +
          nx.items.map(function (it) { return it.label; }).slice(0, 3).join(' · ');
        tags.innerHTML = '<span class="tag">يوم راحة</span>';
      } else {
        sub.textContent = 'مفيش حاجة متبقية.';
        tags.innerHTML = '';
      }
      list.innerHTML = '';
      return;
    }

    var remMin = 0, remPages = 0, remUnits = 0, hasExam = null;
    tickable.forEach(function (it) {
      if (state.done[it.id]) return;
      remMin += it.minutes || 0;
      if (it.kind === 'pages') remPages += it.amount;
      if (it.kind === 'unit') remUnits++;
    });
    items.forEach(function (it) { if (it.kind === 'exam') hasExam = it; });

    if (hasExam) sub.textContent = hasExam.label + ' النهاردة — ' + hasExam.time + '. بالتوفيق 🤲';
    else if (day.type === 'runin') {
      var rr = items.filter(function (i) { return i.kind === 'runin'; })[0];
      sub.textContent = 'مراجعة مخصصة' + (rr ? ' لـ' + rr.label.replace('مراجعة ', '') : '') + ' — مفيش حاجة جديدة النهاردة.';
    }
    else if (!tickable.length) sub.textContent = 'مفيش حاجة عليك النهاردة.';
    else if (pct === 100) sub.textContent = 'خلصت كل حاجة النهاردة. برافو 👏';
    else {
      var bits = [];
      if (remPages) bits.push(remPages + ' صفحة');
      if (remUnits) bits.push(remUnits + ' وحدة إنجليزي');
      if (remMin) bits.push('حوالي ' + dur(remMin));
      sub.textContent = 'فاضل ' + bits.join(' · ');
    }

    var t = dayBadge(day);
    if (day.over) t += '<span class="tag hot">يوم تقيل · ' + dur(day.minutes) + ' على ' + state.hours + ' ساعات</span>';
    if (pct === 100 && tickable.length) t += '<span class="tag good">✓ خلصت النهاردة</span>';
    if (tickable.length) t += '<span class="tag">' + tickable.length + ' عناصر · ' + dur(day.minutes) + '</span>';
    tags.innerHTML = t;

    list.innerHTML = items.map(function (it) { return itemHTML(it, false); }).join('');
  }

  function renderStats() {
    var pb = progressByBlock(), ud = unitsDoneMap(), tot = P.totals();
    var pagesDone = 0;
    Object.keys(pb).forEach(function (k) { pagesDone += pb[k]; });
    var subsDone = P.SUBJECT_ORDER.filter(function (id) { return subjectStat(id).finished; }).length;
    var today = todayISO(), day = dayByDate(today);
    var items = day ? day.items.filter(function (it) { return it.kind !== 'exam'; }) : [];
    var doneToday = items.filter(function (it) { return state.done[it.id]; }).length;
    var st = streak();
    var cards = [
      { cls: 's1', icon: '📚', num: subsDone + '/' + P.SUBJECT_ORDER.length, label: 'مواد خلصت' },
      { cls: 's2', icon: '📄', num: (tot.pagesTotal - pagesDone), label: 'صفحة فاضلة' },
      { cls: 's3', icon: '✅', num: doneToday + '/' + items.length, label: 'عناصر النهاردة' },
      { cls: 's4', icon: '🔥', num: st, label: 'يوم ورا بعض' }
    ];
    document.getElementById('stats').innerHTML = cards.map(function (c) {
      return '<div class="stat ' + c.cls + '">' +
        '<div class="ic">' + c.icon + '</div>' +
        '<b>' + c.num + '</b><span>' + c.label + '</span></div>';
    }).join('');
  }

  function chartPoints() {
    var pts = [];
    if (chartMode === 'day') {
      state.plan.forEach(function (d) {
        var plan = d.items.reduce(function (s, it) { return s + (it.minutes || 0); }, 0) / 60;
        var done = d.items.reduce(function (s, it) { return s + (state.done[it.id] ? (it.minutes || 0) : 0); }, 0) / 60;
        pts.push({ label: dayName(d.date).slice(0, 3) + ' ' + P.parseISO(d.date).getDate(), plan: plan, done: done });
      });
    } else if (chartMode === 'week') {
      var buckets = {}, order = [];
      state.plan.forEach(function (d) {
        var wk = weekStart(d.date);
        if (!buckets[wk]) { buckets[wk] = { plan: 0, done: 0, date: wk }; order.push(wk); }
        d.items.forEach(function (it) {
          buckets[wk].plan += (it.minutes || 0) / 60;
          if (state.done[it.id]) buckets[wk].done += (it.minutes || 0) / 60;
        });
      });
      order.forEach(function (wk) {
        pts.push({ label: 'أسبوع ' + P.parseISO(wk).getDate() + '/' + (P.parseISO(wk).getMonth() + 1), plan: buckets[wk].plan, done: buckets[wk].done });
      });
    } else {
      var cp = 0, cd = 0;
      state.plan.forEach(function (d) {
        d.items.forEach(function (it) {
          cp += (it.minutes || 0) / 60;
          if (state.done[it.id]) cd += (it.minutes || 0) / 60;
        });
        pts.push({ label: P.parseISO(d.date).getDate() + '/' + (P.parseISO(d.date).getMonth() + 1), plan: cp, done: cd });
      });
    }
    return pts;
  }

  function renderChart() {
    var pts = chartPoints();
    document.getElementById('chart').innerHTML = chartSVG(pts, chartMode);
    var step = Math.ceil(pts.length / 8);
    var labels = '';
    pts.forEach(function (p, i) {
      if (i % step === 0 || i === pts.length - 1) labels += '<span>' + p.label + '</span>';
    });
    document.getElementById('chartLabels').innerHTML = labels;
    Array.prototype.forEach.call(document.querySelectorAll('#chartSeg button'), function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-range') === chartMode);
    });
  }

  function renderRing() {
    var pb = progressByBlock(), ud = unitsDoneMap(), tot = P.totals();
    var pagesDone = 0;
    Object.keys(pb).forEach(function (k) { pagesDone += pb[k]; });
    var unitsCount = Object.keys(ud).length;
    var weighted = pagesDone + unitsCount * 8;
    var weightedTotal = tot.pagesTotal + P.ENGLISH_UNITS * 8;
    var pct = Math.round(weighted / weightedTotal * 100);
    document.getElementById('bigRing').innerHTML = ring(pct, 190, pct + '%', 'من الخطة', 'rgAll');
    document.getElementById('lgDone').textContent = pagesDone;
    document.getElementById('lgLeft').textContent = tot.pagesTotal - pagesDone;
  }

  function renderSubjects() {
    var html = '';
    P.SUBJECT_ORDER.forEach(function (id) {
      var st = subjectStat(id), subj = P.SUBJECTS[id];
      var pill = '', pillCls = '';
      if (st.exam) {
        if (st.daysToExam < 0) { pill = 'الامتحان فات'; pillCls = 'muted-pill'; }
        else if (st.daysToExam === 0) { pill = 'الامتحان النهاردة'; pillCls = 'hot'; }
        else { pill = 'فاضل ' + st.daysToExam + ' يوم'; pillCls = st.daysToExam <= 3 ? 'hot' : ''; }
      }
      var note;
      if (st.finished) note = st.exam && st.daysToExam > 0 ? 'خلصت · فاضل مراجعة' : 'خلصت ✓';
      else if (st.atRisk) note = 'متأخر عن ميعاد الامتحان';
      else note = 'فاضل ' + (id === 'english' ? (P.ENGLISH_UNITS - st.unitsDone) + ' وحدات' : st.remaining + ' صفحة');
      html += '<div class="subj-card' + (st.atRisk ? ' risk' : '') + '">' +
        '<div class="subj-top">' +
          '<span class="subj-ic" style="--c:hsl(' + subj.hue + ' 62% 55%)">' + subj.icon + '</span>' +
          '<span class="subj-name">' + esc(subj.name) + '</span>' +
          (pill ? '<span class="pill ' + pillCls + '">' + pill + '</span>' : '') +
        '</div>' +
        '<div class="bars">' +
          '<div class="brow study"><span>مذاكرة</span><div class="bar"><i style="width:' + st.pct + '%"></i></div><b>' + st.pct + '%</b></div>' +
          '<div class="brow rev"><span>مراجعة</span><div class="bar"><i style="width:' + st.revPct + '%"></i></div><b>' + st.revPct + '%</b></div>' +
        '</div>' +
        '<div class="subj-exam">' + note +
          (st.exam ? ' · امتحان ' + dateName(st.exam.date) + ' (' + esc(st.exam.name) + ')' : '') + '</div>' +
      '</div>';
    });
    document.getElementById('subjectList').innerHTML = html;
    var risk = P.SUBJECT_ORDER.filter(function (id) { return subjectStat(id).atRisk; });
    var h = planHealth(), m = state.meta || {};
    var msg;
    if (!h.ok) msg = '⚠️ ' + h.msgs.join(' · ') +
      (h.needHours > state.hours ? ' — محتاج حوالي ' + h.needHours + ' ساعات/يوم' : ' — قلّل الساعات أو ابدأ بدري');
    else if (risk.length) msg = '⚠️ ' + risk.length + ' مواد متأخرة عن ميعاد امتحانها';
    else msg = '✓ المنهج بيخلص ' + dateName(m.studyEnd) + ' · ' + revPassText(m) +
      ' · أول امتحان ' + dateName(m.firstExam);
    document.getElementById('subjNote').textContent = msg;
  }

  function relTime(iso) {
    var mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (mins < 1) return 'الآن';
    if (mins < 60) return 'من ' + mins + ' دقيقة';
    var h = Math.round(mins / 60);
    if (h < 24) return 'من ' + h + ' ساعة';
    return 'من ' + Math.round(h / 24) + ' يوم';
  }
  function renderActivity() {
    var log = (state.log || []).slice(-8).reverse();
    if (!log.length) {
      document.getElementById('activityList').innerHTML = '<p class="muted">لسه مفيش حاجة اتعلّمت. أول ما تخلّص حاجة هتظهر هنا.</p>';
      return;
    }
    document.getElementById('activityList').innerHTML = log.map(function (l) {
      var subj = P.SUBJECTS[l.subject] || P.SUBJECTS.tafsir;
      return '<div class="act">' +
        '<span class="act-dot" style="--c:hsl(' + subj.hue + ' 62% 58%)"></span>' +
        '<div class="act-body"><b>' + esc(l.label) + '</b><span>' + esc(subj.name) + (l.amount ? ' · ' + l.amount + ' صفحة' : '') + '</span></div>' +
        '<span class="act-time">' + relTime(l.ts) + '</span></div>';
    }).join('');
  }

  function renderTable() {
    var today = todayISO();
    document.getElementById('schedTitle').textContent = 'من ' + dateName(state.start) + ' لـ ' + dateName(planEnd());
    var m = state.meta || {};
    var hh = planHealth(), late = !!(m.studyEnd && m.studyLimit && m.studyEnd > m.studyLimit);
    document.getElementById('schedNote').textContent =
      state.plan.length + ' يوم · ' + state.hours + ' ساعات/يوم · ' +
      (late ? '⚠️ المنهج بيخلص ' + dateName(m.studyEnd) + '، بعد أول امتحان'
            : 'المنهج بيخلص ' + dateName(m.studyEnd)) + ' · ' + revPassText(m) +
      ' · آخر امتحان ' + dateName(m.lastExam) +
      (hh.needHours > state.hours ? ' · محتاج حوالي ' + hh.needHours + ' ساعات/يوم' : '');
    var rows = '';
    state.plan.forEach(function (d) {
      var tick = d.items.filter(function (it) { return it.kind !== 'exam'; });
      var done = tick.filter(function (it) { return state.done[it.id]; }).length;
      var cls = d.date === today ? ' is-today' : (d.date < today ? ' is-past' : '');
      rows += '<tr class="dayrow' + cls + ' type-' + d.type + '" id="row-' + d.date + '"><td colspan="4">' +
        '<span class="dr-date">' + dayName(d.date) + ' ' + dateName(d.date) + '</span>' +
        '<span class="dr-load">' + dayBadge(d) + ' ' +
          (tick.length ? done + '/' + tick.length + ' · ' + dur(d.minutes) : '') + '</span>' +
      '</td></tr>';
      d.items.forEach(function (it) {
        if (it.kind === 'exam') {
          rows += '<tr class="examtr"><td colspan="4"><span class="exam-ic">🎓</span> ' + esc(it.label) + ' — ' + it.time + '</td></tr>';
          return;
        }
        var subj = P.SUBJECTS[it.subject];
        rows += '<tr>' +
          '<td><span class="dot" style="--c:hsl(' + subj.hue + ' 62% 60%);display:inline-block;margin-inline-end:6px"></span>' + esc(subj.name) + '</td>' +
          '<td>' + labelHTML(it) + '</td>' +
          '<td class="num">' + amtText(it) + '</td>' +
          '<td class="tickcell"><button class="tick" data-id="' + it.id + '" aria-pressed="' + !!state.done[it.id] + '">' + CHECK + '</button></td>' +
        '</tr>';
      });
    });
    document.getElementById('tableWrap').innerHTML = '<table><thead><tr><th>المادة</th><th>المطلوب</th><th>المقدار</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function renderSettings() {
    document.getElementById('hoursRange').value = state.hours;
    document.getElementById('hoursOut').textContent = state.hours + ' ساعات';
    Array.prototype.forEach.call(document.querySelectorAll('#paceSeg button'), function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-pace') === state.paceKey);
    });
    var ex = examsNow();
    document.getElementById('examList').innerHTML = ex.map(function (e) {
      return '<label class="exam-line"><span>' + esc(e.name) + '</span>' +
        '<input type="date" value="' + e.date + '" data-exam="' + e.id + '"></label>';
    }).join('');
  }

  var SUN = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4"/></svg>';
  var MOON = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>';
  var USER_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c1.2-3.6 4-5.4 7.5-5.4s6.3 1.8 7.5 5.4"/></svg>';
  var G_ICON = '<svg viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.6 30.2.5 24 .5 14.6.5 6.4 5.9 2.6 13.8l7.8 6.1C12.3 13.6 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-2.8-.4-4.1H24v8.4h12.8c-.3 2.1-1.7 5.2-4.8 7.3l7.6 5.9c4.5-4.2 6.9-10.3 6.9-17.5z"/><path fill="#FBBC05" d="M10.4 28.1a14.6 14.6 0 0 1 0-8.2l-7.8-6.1a24 24 0 0 0 0 20.4z"/><path fill="#34A853" d="M24 47.5c6.2 0 11.5-2 15.3-5.6l-7.6-5.9c-2.1 1.4-4.8 2.4-7.7 2.4-6.4 0-11.7-4.1-13.6-9.9l-7.8 6.1C6.4 42.1 14.6 47.5 24 47.5z"/></svg>';

  function applyTheme(t) {
    state.theme = t === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', state.theme);
    try { localStorage.setItem('study.theme', state.theme); } catch (e) {}
    renderThemeUI();
  }
  function renderThemeUI() {
    var btn = document.getElementById('themeBtn');
    if (btn) btn.innerHTML = state.theme === 'light' ? MOON : SUN;
    Array.prototype.forEach.call(document.querySelectorAll('#themeSeg button'), function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-set-theme') === state.theme);
    });
  }
  function toggleTheme(t) {
    applyTheme(t || (state.theme === 'light' ? 'dark' : 'light'));
    save();
    toast(state.theme === 'light' ? 'الوضع الفاتح' : 'الوضع الداكن');
  }

  function accountInner() {
    var A = window.AUTH;
    if (!authUser) return USER_ICON;
    var pic = A ? A.avatar(authUser) : '';
    if (pic) return '<img src="' + esc(pic) + '" alt="">';
    var nm = A ? A.displayName(authUser) : '';
    return '<span>' + esc((nm || '؟').trim().charAt(0).toUpperCase()) + '</span>';
  }
  function signedOutHTML() {
    return '<p>سجّل بحساب جوجل عشان تقدمك يتحفظ على حسابك وتقدر تكمّل من أي جهاز. من غير حساب، تقدمك محفوظ على المتصفح ده بس.</p>' +
      '<button class="g-btn" data-action="signin" style="margin-top:14px">' + G_ICON + ' الدخول بحساب جوجل</button>';
  }
  function signedInHTML() {
    var A = window.AUTH, nm = A ? A.displayName(authUser) : '', pic = A ? A.avatar(authUser) : '';
    var dot = syncState === 'err' ? 'err' : (syncState === 'ok' ? '' : 'off');
    var line = syncState === 'err' ? 'مش قادر أحفظ دلوقتي — هحاول تاني.'
      : syncState === 'ok' ? 'تقدمك محفوظ على حسابك.' : 'متزامن مع حسابك.';
    return '<div class="who">' +
        (pic ? '<img src="' + esc(pic) + '" alt="">' : '<span class="ini">' + esc((nm || '؟').charAt(0).toUpperCase()) + '</span>') +
        '<div><b>' + esc(nm) + '</b><span>' + esc(authUser.email || '') + '</span></div>' +
      '</div>' +
      '<p><span class="sync-dot ' + dot + '"></span>' + line + '</p>' +
      '<button class="btn danger" data-action="signout" style="margin-top:14px">تسجيل الخروج</button>';
  }
  function renderAccount() {
    var inner = accountInner();
    ['accountBtn', 'accountBtnTop'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.innerHTML = inner;
      el.classList.toggle('is-out', !authUser);
    });
    var b1 = document.getElementById('sheetBody'), b2 = document.getElementById('accountCardBody');
    var html = authUser ? signedInHTML() : signedOutHTML();
    if (b1) b1.innerHTML = html;
    if (b2) b2.innerHTML = html;
  }
  function openSheet() {
    document.getElementById('accountSheet').classList.add('is-on');
    document.getElementById('sheetBack').classList.add('is-on');
    document.getElementById('accountSheet').setAttribute('aria-hidden', 'false');
  }
  function closeSheet() {
    document.getElementById('accountSheet').classList.remove('is-on');
    document.getElementById('sheetBack').classList.remove('is-on');
    document.getElementById('accountSheet').setAttribute('aria-hidden', 'true');
  }

  function onAuth() {
    var A = window.AUTH;
    var u = A ? A.user() : null;
    var nowId = u ? u.id : null, wasId = authUser ? authUser.id : null;
    if (nowId === wasId) { renderAccount(); return; }
    var guest = wasId === null ? state : null;
    var hadLocal = false;
    authUser = u;
    try { hadLocal = !!localStorage.getItem(storageKey()); } catch (e) {}
    state = load();
    if (u && !hadLocal && guest && ((Object.keys(guest.done || {}).length) || (guest.log || []).length)) {
      state = guest;
      save(state, true);
    }
    applyTheme(state.theme);
    renderAccount();
    render();
    if (u && A) {
      A.pull().then(function (remote) {
        if (remote && remote.v === 3 && remote.plan) {
          state = migrate(remote);
          save(state, true);
          applyTheme(state.theme);
          renderAccount();
          render();
          toast('تقدمك اتحمّل من حسابك');
        } else {
          save(state);
          toast('تقدمك اتحفظ على حسابك');
        }
      });
    } else if (!u) {
      syncState = 'off';
      toast('خرجت من الحساب');
    }
  }

  function render() {
    var phase = phaseFor(new Date().getHours());
    document.documentElement.setAttribute('data-phase', phase.id);
    var meta = document.querySelector('meta[name=theme-color]');
    if (meta) {
      var bg = getComputedStyle(document.documentElement).getPropertyValue('--bg0').trim();
      if (bg) meta.setAttribute('content', bg);
    }
    renderTop();
    renderThemeUI();
    if (page === 'home') { renderToday(); renderStats(); renderNext(); }
    else if (page === 'schedule') renderTable();
    else if (page === 'subjects') renderSubjects();
    else if (page === 'progress') { renderRing(); renderChart(); renderActivity(); }
    else if (page === 'settings') renderSettings();
    document.getElementById('foot').textContent =
      'الخطة: ' + dateName(state.start) + ' → ' + dateName(planEnd()) + ' · ' +
      P.totals().pagesTotal + ' صفحة + ' + P.ENGLISH_UNITS + ' وحدات إنجليزي · ' + state.hours + ' ساعات/يوم';
  }

  /* ---------- actions ---------- */
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }
  function checkDayDone(day) {
    var tick = day.items.filter(function (it) { return it.kind !== 'exam'; });
    var all = tick.length > 0 && tick.every(function (it) { return state.done[it.id]; });
    if (all) state.daysDone[day.date] = true; else delete state.daysDone[day.date];
  }
  function nextPending(day) {
    for (var i = 0; i < day.items.length; i++) {
      var it = day.items[i];
      if (it.kind !== 'exam' && !state.done[it.id]) return it;
    }
    return null;
  }
  function toggle(id) {
    var found = findItem(id);
    if (!found) return;
    var it = found.item;
    if (state.done[id]) {
      delete state.done[id];
      toast('شيلنا العلامة');
    } else {
      state.done[id] = new Date().toISOString();
      state.log = (state.log || []).concat([{ ts: state.done[id], subject: it.subject, label: it.label, amount: it.amount || 0 }]);
      if (state.log.length > 60) state.log = state.log.slice(-60);
      checkDayDone(found.day);
      var nx = nextPending(found.day);
      toast('✓ ' + (it.kind === 'pages' ? it.amount + ' صفحة ' + it.label : it.label) + (nx ? ' · بعده: ' + nx.label : ' · كده خلصت النهاردة'));
    }
    checkDayDone(found.day);
    save();
    render();
  }
  function rebalance(msg) {
    var today = todayISO();
    var from = today > state.start ? today : state.start;
    var pb = progressByBlock(), ud = unitsDoneMap();
    var carryPages = {};
    P.BLOCKS.forEach(function (b) { carryPages[b.id] = pb[b.id] || 0; });
    var carryUnits = [];
    for (var i = 1; i <= P.ENGLISH_UNITS; i++) if (ud[i]) carryUnits.push(i);
    state.carry = { pages: carryPages, units: carryUnits };
    state.done = {};
    state.plan = makePlan(state, from);
    state.builtAt = new Date().toISOString();
    save();
    render();
    if (msg) toast(msg);
  }
  function reset() {
    if (!confirm('هتمسح كل التقدم والجدول وترجع للتواريخ الأصلية. متأكد؟')) return;
    state = defaults();
    P.initialUnits(P.START).forEach(function (u) { state.unitDates[u.unit] = u.date; });
    state.plan = makePlan(state, P.START);
    state.builtAt = new Date().toISOString();
    save();
    render();
    toast('بدأنا من جديد');
  }
  function route(p) {
    if (PAGES.indexOf(p) < 0) p = 'home';
    page = p;
    Array.prototype.forEach.call(document.querySelectorAll('.page'), function (s) {
      s.classList.toggle('is-on', s.id === 'page-' + p);
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-page]'), function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-page') === p);
    });
    document.getElementById('pageTitle').textContent = PAGE_TITLES[p];
    document.title = 'جدول المذاكرة · ' + PAGE_TITLES[p];
    window.scrollTo(0, 0);
    render();
  }
  function go(p) {
    var want = '#/' + p;
    if (location.hash === want) { route(p); return; }
    location.hash = want;
  }
  function renderNext() {
    var today = todayISO(), el = document.getElementById('nextList');
    var upcoming = state.plan.filter(function (d) { return d.date > today; }).slice(0, 4);
    if (!upcoming.length) {
      el.innerHTML = '<p class="muted">مفيش أيام جاية — دي آخر صفحة في الخطة.</p>';
      return;
    }
    el.innerHTML = upcoming.map(function (d) {
      var tick = d.items.filter(function (it) { return it.kind !== 'exam'; });
      var first = d.items.slice(0, 3).map(function (it) { return it.label; }).join(' · ');
      return '<div class="next-row">' +
        '<div class="next-date"><b>' + dayName(d.date) + '</b><span>' + dateName(d.date) + '</span></div>' +
        '<div class="next-mid">' + dayBadge(d) + '<span class="next-items">' + esc(first) + '</span></div>' +
        '<div class="next-load">' + (tick.length ? dur(d.minutes) : 'امتحان') + '</div>' +
      '</div>';
    }).join('');
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t.closest) return;
    if (t.closest('#accountBtn') || t.closest('#accountBtnTop')) { openSheet(); return; }
    if (t.closest('#sheetClose') || t.closest('#sheetBack')) { closeSheet(); return; }
    if (t.closest('#themeBtn')) { toggleTheme(); return; }
    var tb = t.closest('[data-set-theme]');
    if (tb) { toggleTheme(tb.getAttribute('data-set-theme')); return; }
    var act = t.closest('[data-action]');
    if (act) {
      var a = act.getAttribute('data-action');
      if (a === 'signin') { if (window.AUTH) { closeSheet(); window.AUTH.signIn(); } }
      if (a === 'signout') { closeSheet(); if (window.AUTH) window.AUTH.signOut(); }
      return;
    }
    var nb = t.closest('[data-page]');
    if (nb) { go(nb.getAttribute('data-page')); return; }
    if (t.closest('#toSchedule')) { go('schedule'); return; }
    var seg = t.closest('[data-range]');
    if (seg) { chartMode = seg.getAttribute('data-range'); renderChart(); return; }
    var pace = t.closest('[data-pace]');
    if (pace) {
      state.paceKey = pace.getAttribute('data-pace');
      save(); rebalance('السرعة اتغيرت، والجدول اتظبط'); return;
    }
    var item = t.closest('[data-id]');
    if (item) { toggle(item.getAttribute('data-id')); return; }
    if (t.closest('#catchUp') || t.closest('#rebuildBtn')) { rebalance('لمّينا الفوات وأعدنا التوزيع'); return; }
    if (t.closest('#resetBtn')) { reset(); return; }
    if (t.closest('#jumpToday')) {
      var row = document.getElementById('row-' + todayISO());
      if (row) row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
  });

  document.getElementById('hoursRange').addEventListener('change', function (e) {
    var v = parseFloat(e.target.value);
    if (!v || v === state.hours) return;
    state.hours = v;
    save();
    rebalance('بقى ' + v + ' ساعات/يوم، والجدول اتوزّع من جديد');
  });
  document.getElementById('hoursRange').addEventListener('input', function (e) {
    document.getElementById('hoursOut').textContent = e.target.value + ' ساعات';
  });
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el && el.matches && el.matches('input[data-exam]')) {
      var id = el.getAttribute('data-exam'), val = el.value;
      if (!val) return;
      var list = examsNow().map(function (x) { return { id: x.id, date: x.id === id ? val : x.date }; });
      state.exams = list;
      save();
      rebalance('تاريخ الامتحان اتغيّر، والجدول اتبنى من جديد');
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.target.matches('input, textarea')) return;
    var k = e.key.toLowerCase();
    if (k >= '1' && k <= '5') { go(PAGES[+k - 1]); return; }
    if (k === 't') { go('home'); return; }
    if (k === 'r') { rebalance('لمّينا الفوات وأعدنا التوزيع'); return; }
    if (k === ' ') {
      var day = dayByDate(todayISO());
      if (!day) return;
      var nx = nextPending(day);
      if (nx) { e.preventDefault(); toggle(nx.id); }
    }
  });

  /* ---------- boot ---------- */
  state = load();
  applyTheme(state.theme);
  renderAccount();
  function startAuth() {
    if (!window.AUTH) return;
    window.AUTH.on(onAuth);
    window.AUTH.init();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startAuth);
  else startAuth();
  window.addEventListener('hashchange', function () {
    route((location.hash || '').replace(/^#\/?/, ''));
  });
  route((location.hash || '').replace(/^#\/?/, '') || 'home');
  setInterval(function () {
    var phase = phaseFor(new Date().getHours());
    var d = todayISO();
    if (document.documentElement.getAttribute('data-phase') !== phase.id || render._day !== d) {
      render._day = d;
      render();
    } else {
      renderTop();
    }
  }, 30000);
})();
