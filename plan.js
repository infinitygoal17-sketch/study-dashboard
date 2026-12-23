/* Study plan engine: content model + deadline-aware day-by-day generator.
   Pure functions, no DOM. Runs in the browser (window.PLAN) and in node (require). */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PLAN = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SUBJECTS = {
    tafsir:  { id: 'tafsir',  name: 'تفسير',        short: 'تفسير',  icon: '📖', hue: 344, pph: 7  },
    adab:    { id: 'adab',    name: 'أدب',           short: 'أدب',    icon: '📚', hue: 26,  pph: 9  },
    balagha: { id: 'balagha', name: 'بلاغة',         short: 'بلاغة',  icon: '🪶', hue: 276, pph: 9  },
    mirath:  { id: 'mirath',  name: 'أحوال وميراث',  short: 'ميراث',  icon: '⚖️', hue: 162, pph: 7  },
    dawa:    { id: 'dawa',    name: 'دعوة',          short: 'دعوة',   icon: '🕌', hue: 45,  pph: 14 },
    english: { id: 'english', name: 'إنجليزي',       short: 'إنجليزي', icon: '🔤', hue: 205, pph: 8  }
  };
  var SUBJECT_ORDER = ['tafsir', 'adab', 'balagha', 'mirath', 'dawa', 'english'];

  /* Exam dates are data, not layout: edit them in the dashboard and everything re-lays out.
     Defaults are read from the faculty timetable (morning session 10:00-12:00). */
  var EXAM_DEFAULTS = [
    { id: 'mirath',  name: 'أحوال شخصية',        date: '2027-01-03', time: '10:00', subjects: ['mirath'] },
    { id: 'tafsir',  name: 'تفسير آيات الأحكام',  date: '2027-01-05', time: '10:00', subjects: ['tafsir'] },
    { id: 'arabic',  name: 'قواعد اللغة العربية', date: '2027-01-10', time: '10:00', subjects: ['adab', 'balagha'] },
    { id: 'dawa',    name: 'منهج الدعوة',         date: '2027-01-12', time: '10:00', subjects: ['dawa'] },
    { id: 'english', name: 'اللغة الإنجليزية',    date: '2027-01-14', time: '10:00', subjects: ['english'] }
  ];

  var BLOCKS = [
    { id: 'tafsir-nur',  subject: 'tafsir',  label: 'سورة النور',       pages: 26, fixed: '2026-12-21' },
    { id: 'tafsir-hajj', subject: 'tafsir',  label: 'الحج + الأحزاب',   pages: 52, fixed: '2026-12-22' },
    { id: 'adab',        subject: 'adab',    label: 'ملف الأدب',        pages: 40, track: 'seq', order: 1, start: '2026-12-23' },
    { id: 'balagha',     subject: 'balagha', label: 'ملف البلاغة',      pages: 37, track: 'seq', order: 2 },
    { id: 'mirath',      subject: 'mirath',  label: 'الأحوال والميراث', pages: 52, track: 'par', start: '2026-12-26' },
    { id: 'dawa',        subject: 'dawa',    label: 'الدعوة',           pages: 8,  track: 'par', start: '2026-12-27' }
  ];

  var ENGLISH_UNITS = 6;
  var START = '2026-12-21';
  var PACE = { light: 0.8, steady: 1, fast: 1.25 };
  var UNIT_MINUTES = 60;
  var REV_FACTOR = 2.8;   /* revision runs faster than first study */

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = parseISO(s); d.setDate(d.getDate() + n); return isoOf(d); }
  function diffDays(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }

  function pph(subject, pace, mode) {
    return SUBJECTS[subject].pph * pace * (mode === 'revise' ? REV_FACTOR : 1);
  }
  function minutesFor(subject, pages, pace, mode) {
    return Math.round(pages / pph(subject, pace, mode) * 60);
  }
  function pagesFor(subject, minutes, pace, mode) {
    return Math.max(0, Math.round(minutes / 60 * pph(subject, pace, mode)));
  }

  function examsMap(exams) {
    var map = {};
    (exams || EXAM_DEFAULTS).forEach(function (e) {
      (e.subjects || [e.id]).forEach(function (s) {
        map[s] = { id: e.id, name: e.name, date: e.date, time: e.time || '10:00' };
      });
    });
    return map;
  }

  /* Split a day's spare minutes across the active page blocks.
     A parallel block's weight is the pages/day it still needs before its exam,
     so the nearest deadline wins the capacity when the day is tight. */
  function allocate(pool, active, pace, mode) {
    var got = {};
    var remaining = pool;
    var pass = 0;
    while (remaining > 10 && pass++ < 4) {
      var open = active.filter(function (b) { return b.left - (got[b.id] || 0) > 0; });
      if (!open.length) break;
      var tw = open.reduce(function (s, b) { return s + b.weight; }, 0);
      var spent = 0;
      for (var i = 0; i < open.length; i++) {
        var b = open[i];
        var share = remaining * b.weight / tw;
        var capLeft = b.left - (got[b.id] || 0);
        var pages = pagesFor(b.subject, share, pace, mode);
        if (pages < 1) pages = share >= 12 ? 1 : 0;
        if (pages > capLeft) pages = capLeft;
        if (pages <= 0) continue;
        got[b.id] = (got[b.id] || 0) + pages;
        spent += minutesFor(b.subject, pages, pace, mode);
      }
      if (spent <= 0) break;
      remaining -= spent;
    }
    var guard = 0;
    while (guard++ < 40) {
      var total = Object.keys(got).reduce(function (s, id) {
        var b = active.filter(function (x) { return x.id === id; })[0];
        return s + minutesFor(b.subject, got[id], pace, mode);
      }, 0);
      if (total <= pool + 8) break;
      var biggest = Object.keys(got).sort(function (a, c) { return got[c] - got[a]; })[0];
      if (!biggest || got[biggest] <= 1) break;
      got[biggest] -= 1;
    }
    Object.keys(got).forEach(function (id) { if (got[id] <= 0) delete got[id]; });
    return got;
  }

  /* opts: {from, hours, pace, blocks, units, doneUnits, exams}
     Returns {days:[{date, items, minutes, cap, over, type}], meta:{...}} */
  function generate(opts) {
    var from = opts.from || START;
    var hours = opts.hours || 4;
    var pace = opts.pace || 1;
    var cap = Math.round(hours * 60);
    var exams = (opts.exams || EXAM_DEFAULTS).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var exMap = examsMap(exams);
    var lastExam = exams.reduce(function (m, e) { return e.date > m ? e.date : m; }, from);
    var firstExam = exams.length ? exams[0].date : null;
    var studyLimit = firstExam ? addDays(firstExam, -1) : lastExam;

    var blocks = (opts.blocks || BLOCKS).map(function (b) {
      var c = {};
      for (var k in b) if (Object.prototype.hasOwnProperty.call(b, k)) c[k] = b[k];
      c.left = b.pages != null ? b.pages : 0;
      return c;
    });
    var unitsQueue = (opts.units || []).map(function (u) { return u.unit; });
    var doneUnits = opts.doneUnits || 0;
    var unitsPlaced = 0;
    var everScheduled = {};
    var lastPick = null;

    /* Day types driven by the exam calendar:
       - exam days: the paper only, nothing else scheduled that day
       - run-in days (-2, -1 before the FIRST paper): that paper's subject only
       - focus days: from the day after a paper to the day before the next one, that
         next paper's subject(s) only, so every gap belongs to the paper it precedes
       - every other day before the first paper: new material, then one revision pass
         over all the subjects that still have a paper ahead of them. */
    var runIn = {}, examDay = {}, focus = {};
    exams.forEach(function (e, idx) {
      if (e.date >= from) examDay[e.date] = e;
      if (idx === 0) {
        [-2, -1].forEach(function (k) {
          var iso = addDays(e.date, k);
          if (iso < from || iso >= e.date) return;
          (runIn[iso] = runIn[iso] || []).push(e);
        });
        return;
      }
      var gap = addDays(exams[idx - 1].date, 1);
      var stop = 0;
      while (gap < e.date && stop++ < 60) {
        if (gap >= from && !examDay[gap]) focus[gap] = e;
        gap = addDays(gap, 1);
      }
    });

    /* revision bookkeeping */
    var revTotal = {}, revTotalAll = 0;
    SUBJECT_ORDER.forEach(function (s) {
      var t = 0;
      BLOCKS.forEach(function (b) { if (b.subject === s) t += b.pages; });
      revTotal[s] = t; revTotalAll += t;
    });
    var revLeft = {}, revRound = 1, firstPassDone = null;
    SUBJECT_ORDER.forEach(function (s) { revLeft[s] = revTotal[s]; });

    var days = {};
    function dayOf(iso) { return days[iso] || (days[iso] = { date: iso, items: [], minutes: 0 }); }

    /* a subject is out of the plan for good once its paper is written */
    function aliveOn(s, iso) {
      var ex = exMap[s];
      return !ex || ex.date >= iso;
    }

    var d = from, guard = 0;
    while (guard++ < 500 && d <= lastExam) {
      var iso = d;

      /* exam day: the paper only */
      if (examDay[iso]) {
        var e = examDay[iso], ed = dayOf(iso);
        ed.items.push({ id: iso + '#exam-' + e.id, kind: 'exam', examId: e.id,
                        subject: (e.subjects || [e.id])[0], label: 'امتحان ' + e.name,
                        time: e.time || '10:00', amount: 0, minutes: 0 });
        d = addDays(d, 1); continue;
      }

      /* focus days between two papers: the next paper's subjects only */
      if (focus[iso]) {
        var fe = focus[iso], fsubs = (fe.subjects || [fe.id]).filter(function (s) { return aliveOn(s, iso); });
        var fd = dayOf(iso), fcap = Math.round(cap * 0.9);
        var pend = blocks.filter(function (b) { return fsubs.indexOf(b.subject) >= 0 && b.left > 0; });
        if (pend.length) {
          /* anything still unstudied for this paper comes first */
          pend.forEach(function (b) {
            var share = fcap / pend.length;
            var pages = Math.min(b.left, pagesFor(b.subject, share, pace, 'study'));
            if (pages <= 0) return;
            var mins = minutesFor(b.subject, pages, pace, 'study');
            b.left -= pages;
            fd.items.push({ id: iso + '#' + b.id, blockId: b.id, subject: b.subject, kind: 'pages',
                            label: b.label, amount: pages, minutes: mins,
                            late: !!(firstExam && iso > studyLimit) });
          });
        } else if (fsubs.length) {
          var ftot = fsubs.reduce(function (s, x) { return s + (revTotal[x] || 0); }, 0) || 1;
          fsubs.forEach(function (s) {
            if (s === 'english') {
              /* English is counted in units, not pages: give it a revision session */
              var em = Math.min(fcap, 90);
              fd.items.push({ id: iso + '#focus-eng', blockId: 'focus-eng', subject: 'english', kind: 'runin',
                              examId: fe.id, label: 'مراجعة إنجليزي', amount: 0,
                              units: doneUnits + unitsPlaced, minutes: em });
              return;
            }
            var share = fcap * ((revTotal[s] || 0) / ftot);
            /* one full pass of the file per day: revision, not a page-count race */
            var pages = Math.min(pagesFor(s, share, pace, 'revise'), revTotal[s] || 0);
            if (pages <= 0) return;
            fd.items.push({ id: iso + '#focus-' + s, blockId: 'focus-' + s, subject: s, kind: 'runin',
                            examId: fe.id, label: 'مراجعة ' + SUBJECTS[s].name,
                            amount: pages, minutes: minutesFor(s, pages, pace, 'revise') });
          });
        }
        fd.minutes = fd.items.reduce(function (s, it) { return s + it.minutes; }, 0);
        d = addDays(d, 1); continue;
      }

      /* dedicated run-in days before the first paper: that subject only */
      if (runIn[iso]) {
        var rd = dayOf(iso);
        runIn[iso].forEach(function (re) {
          var mm = Math.round(cap * 0.85);
          rd.items.push({ id: iso + '#runin-' + re.id, kind: 'runin', examId: re.id,
                          subject: (re.subjects || [re.id])[0], label: 'مراجعة ' + re.name,
                          amount: 0, minutes: mm });
          rd.minutes += mm;
        });
        d = addDays(d, 1); continue;
      }

      var items = [], used = 0;

      /* blocks pinned to a date by his own instruction (تفسير, done by 22 Dec) */
      blocks.forEach(function (b) {
        if (b.fixed === iso && b.left > 0) {
          var fmin = minutesFor(b.subject, b.left, pace, 'study');
          items.push({ id: iso + '#' + b.id, blockId: b.id, subject: b.subject, kind: 'pages',
                       label: b.label, amount: b.left, minutes: fmin, fixed: true,
                       late: !!(firstExam && iso > studyLimit) });
          used += fmin; b.left = 0;
        }
      });

      /* Which content blocks may take pages today: their start date has come, the
         subject still has a paper ahead, and for the sequential ones (أدب then بلاغة)
         everything ordered before them is finished. */
      function openBlocks(iso) {
        return blocks.filter(function (b) {
          if (b.left <= 0 || b.fixed) return false;
          if (!aliveOn(b.subject, iso)) return false;
          if (b.start && b.start > iso) return false;
          if (b.track === 'seq') {
            /* a block whose own date has already gone by (تفسير) is caught up in
               parallel with the next one instead of holding the whole chain back */
            return !blocks.some(function (o) {
              if (o.track !== 'seq' || o.catchUp || o.order >= b.order || o.left <= 0) return false;
              /* the next one may join once the one before it has less than half a
                 day left, so a whole file never lands on a single day */
              return o.left * 60 / pph(o.subject, pace, 'study') > cap * 0.5;
            });
          }
          return true;
        });
      }
      /* Never leave a day carrying one subject when another one is waiting: hand a
         page of the biggest subject to the next one, so heavy rides with light. */
      function mixUp(got, active, pool) {
        var ids = Object.keys(got);
        if (active.length < 2 || pool < 30 || ids.length !== 1) return got;
        var win = ids[0];
        if (got[win] < 2) return got;
        var second = active.filter(function (b) { return b.id !== win; })
          .sort(function (a, c) { return c.weight - a.weight; })[0];
        if (!second) return got;
        got[win] -= 1;
        got[second.id] = (got[second.id] || 0) + 1;
        return got;
      }

      /* English: one unit a day plus a review of the units behind it, alongside the
         other subjects. It never takes the whole day while pages are still waiting. */
      var engAlive = aliveOn('english', iso);
      var before = doneUnits + unitsPlaced;
      var unitMin = (engAlive && unitsQueue.length) ? UNIT_MINUTES : 0;
      var reviewWanted = engAlive ? (before >= ENGLISH_UNITS ? 15 : (before > 0 ? Math.min(30, 10 * before) : 0)) : 0;
      var openNow = openBlocks(iso);
      var engMin = unitMin + reviewWanted;
      if (engMin > 0 && openNow.length) {
        var keep = Math.max(15, Math.min(Math.round(cap * 0.35), cap - 45));
        var allow = Math.max(unitMin + Math.min(reviewWanted, 10), cap - keep);
        engMin = Math.min(cap, allow);
      }
      var unitToday = !!(unitMin && engMin >= unitMin);
      if (unitToday) {
        var u = unitsQueue.shift();
        unitsPlaced++;
        items.push({ id: iso + '#eng-u' + u, blockId: 'eng-u' + u, subject: 'english', kind: 'unit',
                     label: 'Unit ' + u, amount: 1, unit: u, minutes: UNIT_MINUTES });
        used += UNIT_MINUTES;
      }
      var reviewMin = Math.max(0, Math.min(reviewWanted, engMin - (unitToday ? UNIT_MINUTES : 0)));
      if (reviewMin > 0) {
        items.push({ id: iso + '#eng-review', blockId: 'eng-review', subject: 'english', kind: 'review',
                     label: 'مراجعة إنجليزي', amount: 0, units: Math.min(before, ENGLISH_UNITS), minutes: reviewMin });
        used += reviewMin;
      }

      var pool = cap - used;
      var pagesLeft = openNow.length > 0;

      if (pagesLeft) {
        /* --- new material --- */
        var round = 0;
        while (pool > 10 && round++ < 4) {
          var active = openBlocks(iso);
          if (!active.length) break;
          var daysToStop = Math.max(1, diffDays(iso, studyLimit) + 1);
          active.forEach(function (b) {
            var ex = exMap[b.subject];
            var daysLeft = ex ? Math.max(1, diffDays(iso, ex.date)) : 20;
            /* weight = pages it still owes per day left before the papers start,
               so nothing is left unstudied when the exams arrive */
            var need = b.left / Math.min(daysToStop, daysLeft);
            var w = Math.max(1, Math.min(8, need * 1.6));
            /* a block whose start date has arrived and that never got a page yet
               (ميراث من 26، دعوة من 27) is not pushed back again */
            if (b.catchUp) w += 2;
            if (b.start && b.start <= iso && !everScheduled[b.id]) w += 2.5;
            b.weight = w;
          });
          var got;
          if (pool < 45 && active.length > 1) {
            /* a short day reads better as one subject done properly than as a
               page of everything: take the one that needs it most, and let the
               others take the next day */
            var due = active.filter(function (b) {
              return b.start && b.start <= iso && !everScheduled[b.id];
            });
            var pick = (due.length ? due : active).slice().sort(function (a, c) {
              return (c.weight - a.weight) || (c.left - a.left);
            })[0];
            if (pick && pick.id === lastPick) {
              var alt = active.filter(function (b) { return b.id !== lastPick; })
                .sort(function (a, c) { return c.weight - a.weight; })[0];
              if (alt && alt.weight >= pick.weight * 0.6) pick = alt;
            }
            lastPick = pick ? pick.id : lastPick;
            got = allocate(pool, [pick], pace, 'study');
          } else {
            got = mixUp(allocate(pool, active, pace, 'study'), active, pool);
          }
          var spent = 0;
          Object.keys(got).forEach(function (id) {
            var b = blocks.filter(function (x) { return x.id === id; })[0];
            var pages = got[id], mins = minutesFor(b.subject, pages, pace, 'study');
            b.left -= pages; spent += mins; everScheduled[b.id] = true;
            var existing = items.filter(function (it) { return it.id === iso + '#' + b.id; })[0];
            if (existing) { existing.amount += pages; existing.minutes += mins; }
            else items.push({ id: iso + '#' + b.id, blockId: b.id, subject: b.subject, kind: 'pages',
                              label: b.label, amount: pages, minutes: mins,
                              late: !!(firstExam && iso > studyLimit) });
          });
          if (spent <= 0) break;
          used += spent; pool -= spent;
        }
      } else if (pool > 10) {
        /* --- revision pass over the subjects that still have a paper ahead --- */
        var aliveSubs = SUBJECT_ORDER.filter(function (s) { return aliveOn(s, iso); });
        var passDone = aliveSubs.every(function (s) { return revLeft[s] <= 0; });
        if (passDone && aliveSubs.length) {
          if (revRound === 1 && !firstPassDone) firstPassDone = iso;
          revRound++;
          aliveSubs.forEach(function (s) { revLeft[s] = revTotal[s]; });
        }
        var rActive = aliveSubs.filter(function (s) { return revLeft[s] > 0; }).map(function (s) {
          var ex = exMap[s];
          var daysLeft = ex ? Math.max(1, diffDays(iso, ex.date)) : 20;
          /* the nearest paper pulls the most weight */
          return { id: s, subject: s, left: revLeft[s], weight: revLeft[s] * (1 + 8 / daysLeft) };
        });
        var rGot = allocate(pool, rActive, pace, 'revise');
        var rSpent = 0;
        Object.keys(rGot).forEach(function (sid) {
          var pages = rGot[sid], mins = minutesFor(sid, pages, pace, 'revise');
          revLeft[sid] -= pages; rSpent += mins;
          items.push({ id: iso + '#mix-' + sid, blockId: 'mix-' + sid, subject: sid, kind: 'mixed',
                       label: 'مراجعة ' + SUBJECTS[sid].name, amount: pages, minutes: mins, round: revRound });
        });
        used += rSpent; pool -= rSpent;
        if (revRound === 1 && !firstPassDone && aliveSubs.every(function (s) { return revLeft[s] <= 0; })) {
          firstPassDone = iso;
        }
      }

      if (items.length) {
        var dayObj = dayOf(iso);
        dayObj.items = dayObj.items.concat(items);
        dayObj.minutes += used;
      }
      d = addDays(d, 1);
    }

    var out = Object.keys(days).sort().map(function (iso) {
      var dd = days[iso];
      dd.cap = cap;
      dd.over = dd.minutes > cap + 6;
      dd.type = dd.items.some(function (i) { return i.kind === 'exam'; }) ? 'exam'
        : dd.items.some(function (i) { return i.kind === 'runin'; }) ? 'runin'
        : dd.items.some(function (i) { return i.kind === 'pages' || i.kind === 'unit'; }) ? 'new'
        : dd.items.some(function (i) { return i.kind === 'mixed'; }) ? 'mixed' : 'rest';
      return dd;
    });

    var studyEnd = null;
    out.forEach(function (dd) {
      dd.items.forEach(function (it) {
        if (it.kind === 'pages' || it.kind === 'unit') {
          if (!studyEnd || dd.date > studyEnd) studyEnd = dd.date;
        }
      });
    });

    return {
      days: out,
      meta: {
        firstExam: firstExam, lastExam: lastExam, studyLimit: studyLimit,
        studyEnd: studyEnd, firstPassDone: firstPassDone,
        revTotal: revTotal, revTotalAll: revTotalAll, revRounds: revRound
      }
    };
  }

  function initialUnits(start) {
    var out = [];
    for (var i = 1; i <= ENGLISH_UNITS; i++) out.push({ unit: i, date: addDays(start || START, i - 1) });
    return out;
  }
  function totals() {
    var pages = {};
    BLOCKS.forEach(function (b) { pages[b.subject] = (pages[b.subject] || 0) + b.pages; });
    var all = 0;
    SUBJECT_ORDER.forEach(function (s) { all += pages[s] || 0; });
    return { pages: pages, pagesTotal: all, unitsTotal: ENGLISH_UNITS };
  }

  return {
    SUBJECTS: SUBJECTS, SUBJECT_ORDER: SUBJECT_ORDER, BLOCKS: BLOCKS,
    EXAM_DEFAULTS: EXAM_DEFAULTS, ENGLISH_UNITS: ENGLISH_UNITS, START: START,
    PACE: PACE, UNIT_MINUTES: UNIT_MINUTES, REV_FACTOR: REV_FACTOR,
    generate: generate, initialUnits: initialUnits, totals: totals, examsMap: examsMap, pph: pph,
    addDays: addDays, parseISO: parseISO, isoOf: isoOf, diffDays: diffDays, minutesFor: minutesFor
  };
});
