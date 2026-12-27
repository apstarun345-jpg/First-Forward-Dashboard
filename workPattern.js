/* v3.125.1037 — Working pattern on the Master Search profile card: best weekday, best time, day or night.
   html(key…) gives the box from memory (or a quiet placeholder) and asks the server once; badge() is the small Day / Night worker chip.
   Data: /api/work-pattern (work-pattern.js), built once a day. */
(function (FF) {
  'use strict';
  if (!FF || FF.workPattern) return;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => (Number(n) || 0).toLocaleString('en-IN');
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const MIN_TAGS = 20;                       // fewer tags than this say nothing about habits
  const DAY_FROM = 6, NIGHT_FROM = 19;       // day = 6 AM to 7 PM
  const KEEP_MS = 30 * 60e3, RETRY_MS = 20e3;
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const isNight = (h) => h < DAY_FROM || h >= NIGHT_FROM;
  const clock = (h) => { const x = ((h % 24) + 24) % 24; return `${x % 12 || 12} ${x < 12 ? 'AM' : 'PM'}`; };
  const avgTxt = (n) => (n >= 10 ? fmt(Math.round(n)) : String(Math.round(n * 10) / 10));
  /** The three hours in a row (also across midnight) with the most tags. */
  const best3 = (row) => { let n = -1, at = 0; for (let h = 0; h < 24; h++) { const s = row[h] + row[(h + 1) % 24] + row[(h + 2) % 24]; if (s > n) { n = s; at = h; } } return { at, n }; };

  function facts(d) {
    if (!d || !d.total) return { state: 'none' };
    if (d.total < MIN_TAGS) return { state: 'few', total: d.total };
    const avg = d.days.map((n, i) => (d.count[i] ? n / d.count[i] : 0));
    const known = avg.map((_, i) => i).filter((i) => d.count[i]);
    const bi = known.reduce((a, b) => (avg[b] > avg[a] ? b : a)), wi = known.reduce((a, b) => (avg[b] < avg[a] ? b : a));
    const hours = Array.from({ length: 24 }, (_, h) => sum(d.grid.map((g) => g[h])));
    const out = { state: 'ok', total: d.total, timed: d.timed, avg, bi, wi, hours, hasTime: d.timed >= MIN_TAGS };
    if (out.hasTime) {
      const w = best3(hours), night = sum(hours.filter((_, h) => isNight(h)));
      out.best = w; out.bestPct = Math.round(w.n * 100 / d.timed);
      out.nightPct = Math.round(night * 100 / d.timed); out.dayPct = 100 - out.nightPct;
      out.kind = out.nightPct >= 60 ? 'night' : out.dayPct >= 60 ? 'day' : 'both';
    }
    return out;
  }

  const cache = new Map();   // key → { at, state: 'load' | 'ok' | 'wait', data, day }
  const keyOf = (q) => `${q.ch}|${q.tl ? 'tl' : 'a'}|${q.id || ''}|${q.name || ''}`;
  function ask(q, again) {
    const k = keyOf(q); let e = cache.get(k);
    if (e && (e.busy || Date.now() - e.at < (e.state === 'ok' ? KEEP_MS : RETRY_MS))) { if (e.busy) e.again = again; return e; }
    if (!e) { if (cache.size > 200) cache.delete(cache.keys().next().value); e = { at: 0, state: 'load', data: null, day: -1 }; cache.set(k, e); }
    if (!FF.auth || typeof FF.auth.api !== 'function') return e;
    e.busy = true; e.again = again;
    const qs = new URLSearchParams({ ch: q.ch, id: q.id || '', name: q.name || '', tl: q.tl ? '1' : '' });
    Promise.resolve(FF.auth.api(`/api/work-pattern?${qs}`)).then((r) => {
      if (r && r.ok && !r.pending) { e.state = 'ok'; e.data = r.pattern || null; } else if (e.state !== 'ok') e.state = 'wait';
    }).catch(() => { if (e.state !== 'ok') e.state = 'wait'; }).finally(() => {
      e.busy = false; e.at = Date.now();
      if (typeof e.again === 'function') e.again();
      if (e.state === 'wait') setTimeout(() => { if (typeof e.again === 'function') e.again(); }, RETRY_MS + 500);   // still being prepared: the card on screen asks again
    });
    return e;
  }

  const KIND = { day: ['Day worker', 'day'], night: ['Night worker', 'night'], both: ['Day and night', 'both'] };
  const ICON = {
    day: '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19"/></svg>',
    night: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M20.5 14.5A9 9 0 0 1 9.5 3.5a9 9 0 1 0 11 11z"/></svg>'
  };
  ICON.both = ICON.day;
  function badge(q, again) {
    const f = facts(ask(q, again).data); if (!f.kind) return '';
    const [label, cls] = KIND[f.kind];
    return `<span class="opa-badge wp-kind ${cls}">${ICON[cls]}${label}</span>`;
  }

  function hoursHtml(d, f, day) {
    const row = day < 0 ? f.hours : d.grid[day], mx = Math.max(...row, 1), w = best3(row), any = sum(row) > 0;
    const inBest = (h) => any && [0, 1, 2].some((i) => (w.at + i) % 24 === h);
    const top = row.indexOf(Math.max(...row));
    return `<div class="wp-ct"><b>Tags by hour, ${day < 0 ? 'all days' : `${DAYS[day]} only`}</b>${day < 0 ? '' : '<button type="button" class="wp-all" data-wp-day="-1">Show all days</button>'}</div>
      <div class="wp-hours">${row.map((n, h) => `<div class="wp-h${isNight(h) ? ' n' : ''}${inBest(h) ? ' top' : ''}" title="${clock(h)} – ${clock(h + 1)}: ${fmt(n)} tags">${any && h === top ? `<em>${fmt(n)}</em>` : ''}<i style="height:${n ? Math.max(2, Math.round(n * 96 / mx)) : 0}px"></i></div>`).join('')}</div>
      <div class="wp-ax"><span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span></div>`;
  }
  function html(q, again) {
    const e = ask(q, again), k = keyOf(q), wrap = (sub, body) => `<div class="opa-wp" data-wp="${esc(k)}"><div class="wp-hd"><h4>Working pattern</h4><span>${sub}</span></div>${body}</div>`;
    if (!e.data && e.state !== 'ok') return wrap(e.state === 'wait' ? 'Being prepared, it appears here by itself' : 'Loading…', '');
    const d = e.data, f = facts(d);
    if (f.state === 'none') return wrap('No tags issued in the last 90 days', '');
    const span = Math.round((Date.parse(d.to) - Date.parse(d.from)) / 86400e3) + 1;
    if (f.state === 'few') return wrap(`Not enough data: ${fmt(f.total)} tag${f.total === 1 ? '' : 's'} in the last ${span} days, at least ${MIN_TAGS} are needed`, '');
    const sub = `Last ${span} days, ${fmt(f.total)} tags${q.tl ? ' of the whole team' : ''}, by issue time`;
    const mxA = Math.max(...f.avg) || 1;
    const t2 = f.hasTime ? `<div class="wp-t ${KIND[f.kind][1]}"><small>Best time</small><b>${clock(f.best.at)} – ${clock(f.best.at + 3)}</b><span>${f.bestPct}% of all tags. ${f.best.at >= 8 && f.best.at <= 21 ? `Call before ${clock(f.best.at)}` : 'Call the evening before'}</span></div>
      <div class="wp-t wide"><small>Day or night</small><div class="wp-split" role="img" aria-label="${f.dayPct}% of tags in the day, ${f.nightPct}% at night"><i style="width:${f.dayPct}%"></i><u></u></div><div class="wp-sl"><span><b>${f.dayPct}%</b> day, ${clock(DAY_FROM)} to ${clock(NIGHT_FROM)}</span><span><b>${f.nightPct}%</b> night</span></div></div>`
      : '<div class="wp-t wide"><small>Best time</small><span>The sheet has no issue time for these tags</span></div>';
    return wrap(sub, `<div class="wp-ts"><div class="wp-t best"><small>Best day</small><b>${DAYS[f.bi]}</b><span>${avgTxt(f.avg[f.bi])} tags a day. Weakest: ${DAYS[f.wi]}, ${avgTxt(f.avg[f.wi])}</span></div>${t2}</div>
      <div class="wp-cs"><div class="wp-c1"><div class="wp-ct"><b>Average tags by weekday</b></div><div class="wp-days">${f.avg.map((n, i) => `<button type="button" class="wp-d${i === f.bi ? ' top' : ''}${e.day === i ? ' on' : ''}" data-wp-day="${i}" aria-pressed="${e.day === i}" aria-label="${DAYS[i]}, ${avgTxt(n)} tags a day, show its hours"><b>${avgTxt(n)}</b><i style="height:${n ? Math.max(2, Math.round(n * 84 / mxA)) : 0}px"></i><span>${DAYS[i].slice(0, 3)}</span></button>`).join('')}</div></div>
      ${f.hasTime ? `<div class="wp-c2">${hoursHtml(d, f, e.day)}</div>` : ''}</div>`);
  }
  // A weekday click changes only this box: the rest of the card is not painted again.
  if (typeof document !== 'undefined') document.addEventListener('click', (ev) => {
    const b = ev.target && ev.target.closest && ev.target.closest('[data-wp-day]'), box = b && b.closest('[data-wp]'); if (!box) return;
    const e = cache.get(box.dataset.wp); if (!e || !e.data) return;
    const i = Number(b.dataset.wpDay); e.day = i === e.day ? -1 : i;
    const f = facts(e.data), host = box.querySelector('.wp-c2'); if (host) host.innerHTML = hoursHtml(e.data, f, e.day);
    box.querySelectorAll('.wp-d').forEach((x) => { const on = Number(x.dataset.wpDay) === e.day; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
  });
  FF.workPattern = { html, badge, _facts: facts, _cache: cache };
})(typeof window !== 'undefined' ? window.FF : null);
