/* v3.125.1039 — Working pattern on the Master Search profile card: this month and last month by time of day, day or night share,
   best weekday, and this month hour by hour (point at an hour for last month).
   html(key…) gives the box from memory (or a quiet placeholder) and asks the server once; badge() is the small Day / Night worker chip.
   Data: /api/work-pattern (work-pattern.js), built once a day. */
(function (FF) {
  'use strict';
  if (!FF || FF.workPattern) return;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => (Number(n) || 0).toLocaleString('en-IN');
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const MIN_TAGS = 20;                       // fewer tags than this say nothing about habits
  const DAY_FROM = 6, NIGHT_FROM = 18;       // day = 6 AM to 6 PM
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
    const k = keyOf(q); let e = cache.get(k); if (e) e.q = q;
    if (e && (e.busy || Date.now() - e.at < (e.state === 'ok' ? KEEP_MS : RETRY_MS))) { if (e.busy) e.again = again; return e; }
    if (!e) { if (cache.size > 200) cache.delete(cache.keys().next().value); e = { at: 0, state: 'load', data: null, day: -1, q }; cache.set(k, e); }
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

  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const monName = (ym) => MON[Number(ym.slice(5, 7)) - 1] || ym;
  const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
  const byHour = (g, day) => (day < 0 ? Array.from({ length: 24 }, (_, h) => sum(g.map((r) => r[h]))) : g[day]);
  const SLOTS = [['12 AM – 6 AM', 0, 6, 'n'], ['6 AM – 6 PM', 6, 18, 'd'], ['6 PM – 12 AM', 18, 24, 'n']];

  /** This month hour by hour; last month stands in the small box that opens at the hour. */
  function hoursHtml(d, day, tl) {
    const cur = byHour(d.months.cur.grid, day), prev = byHour(d.months.prev.grid, day), mx = Math.max(...cur, 1), tot = sum(cur), w = best3(cur);
    const inBest = (h) => tot > 0 && [0, 1, 2].some((i) => (w.at + i) % 24 === h);
    return `<div class="wp-ct"><b>Tags by hour, ${day < 0 ? 'all days' : `${DAYS[day]} only`}${tot ? ` <span>best time ${clock(w.at)} – ${clock(w.at + 3)}</span>` : ''}</b><em>${day < 0 ? '' : '<button type="button" class="wp-all" data-wp-day="-1">Show all days</button>'}<b>This month ${fmt(tot)}</b> <span>${tl ? 'click an hour to see which agents work then' : 'point at or tap an hour to see last month'}</span></em></div>
      <div class="wp-scroll"><div class="wp-hours">${cur.map((n, h) => `<button type="button" class="wp-h${isNight(h) ? ' n' : ''}${inBest(h) ? ' top' : ''}${h < 2 ? ' l' : h > 21 ? ' r' : ''}"${tl ? ` data-wp-open="${h}"` : ''} aria-label="${clock(h)} to ${clock(h + 1)}: this month ${fmt(n)}, last month ${fmt(prev[h])}${tl ? '. Open the agents' : ''}"><span class="wp-tip"><b>${clock(h)} – ${clock(h + 1)}</b><span>Last month: <b>${fmt(prev[h])}</b></span><span>This month: <b>${fmt(n)}</b></span>${tl ? '<span>Click for the agents</span>' : ''}</span><span class="wp-bar"><b>${fmt(n)}</b><i style="height:${n ? Math.max(2, Math.round(n * 90 / mx)) : 0}px"></i></span><span class="wp-hl">${clock(h)}</span></button>`).join('')}</div></div>`;
  }
  function slotsHtml(d, tl) {
    const cur = byHour(d.months.cur.grid, -1), prev = byHour(d.months.prev.grid, -1), of = (r, a, b) => sum(r.slice(a, b));
    const top = Math.max(1, ...SLOTS.map(([, a, b]) => Math.max(of(cur, a, b), of(prev, a, b))));
    const cell = (n, k) => `<td><div><b>${fmt(n)}</b><i class="${k}" style="width:${n ? Math.max(2, Math.round(n * 60 / top)) : 0}%"></i></div></td>`;
    const noC = d.months.cur.total - sum(cur), noP = d.months.prev.total - sum(prev);
    return `<table class="wp-slots"><thead><tr><th scope="col">Time</th><th scope="col">Last month</th><th scope="col">This month</th></tr></thead><tbody>${SLOTS.map(([l, a, b, k]) => `<tr class="${k}"><th scope="row">${tl ? `<button type="button" class="wp-lk" data-wp-open="s${a}" title="See the agents of this time">${l}</button>` : l}</th>${cell(of(prev, a, b), 'p')}${cell(of(cur, a, b), 'c')}</tr>`).join('')}${noC + noP > 0 ? `<tr><th scope="row">No time in the sheet</th><td>${fmt(noP)}</td><td>${fmt(noC)}</td></tr>` : ''}</tbody><tfoot><tr><th scope="row">Total</th><td>${fmt(d.months.prev.total)}</td><td>${fmt(d.months.cur.total)}</td></tr></tfoot></table>`;
  }
  function splitHtml(d) {
    const one = (label, m) => {
      const r = byHour(m.grid, -1), t = sum(r); if (!t) return `<div class="wp-sp"><div class="wp-sl"><span>No tags</span><em>${label}</em><span></span></div><div class="wp-split none"></div></div>`;
      const day = Math.round(sum(r.slice(DAY_FROM, NIGHT_FROM)) * 100 / t);
      return `<div class="wp-sp"><div class="wp-sl"><span><b class="d">${day}%</b> day</span><em>${label}</em><span><b class="n">${100 - day}%</b> night</span></div><div class="wp-split" role="img" aria-label="${label}: ${day}% day, ${100 - day}% night"><i style="width:${day}%"></i><u></u></div></div>`;
    };
    return one('Last month', d.months.prev) + one('This month', d.months.cur);
  }
  function html(q, again) {
    const e = ask(q, again), k = keyOf(q), wrap = (cls, body) => `<div class="opa-wp${cls}" data-wp="${esc(k)}">${body}</div>`, note = (t) => wrap(' wp-note', `<b>Working pattern</b> <span>${t}</span>`);
    if (!e.data && e.state !== 'ok') return note(e.state === 'wait' ? 'Being prepared, it appears here by itself' : 'Loading…');
    const d = e.data, f = facts(d);
    if (f.state === 'none' || !d.months) return note('No tags issued in the last 90 days');
    const span = Math.round((Date.parse(d.to) - Date.parse(d.from)) / 86400e3) + 1;
    if (f.state === 'few') return note(`Not enough data: ${fmt(f.total)} tag${f.total === 1 ? '' : 's'} in the last ${span} days, at least ${MIN_TAGS} are needed`);
    const mxA = Math.max(...f.avg) || 1;
    return wrap('', `<div class="wp-cs">
      <div class="wp-c wp-c1"><div class="wp-ct"><b>Issuance by time of day <span>all of ${monName(d.months.prev.ym)}, ${monName(d.months.cur.ym)} to the ${nth(Number(d.to.slice(8, 10)))}${q.tl ? ', whole team' : ''}</span></b></div>${slotsHtml(d, q.tl)}</div>
      <div class="wp-c wp-c2"><div class="wp-ct"><b>Day or night <span>day is ${clock(DAY_FROM)} to ${clock(NIGHT_FROM)}</span></b></div><div class="wp-box">${splitHtml(d)}</div></div>
      <div class="wp-c wp-c3"><div class="wp-ct"><b><mark title="Average of the last ${span} days">Best day: ${DAYS[f.bi]}, ${avgTxt(f.avg[f.bi])} a day</mark> <span>weakest ${DAYS[f.wi]}</span></b></div><div class="wp-days">${f.avg.map((n, i) => `<button type="button" class="wp-d${i === f.bi ? ' top' : ''}${e.day === i ? ' on' : ''}" data-wp-day="${i}" aria-pressed="${e.day === i}" aria-label="${DAYS[i]}, ${avgTxt(n)} tags a day${i === f.bi ? ', best day' : ''}, show its hours">${i === f.bi ? '<em>Best</em>' : ''}<b>${avgTxt(n)}</b><i style="height:${n ? Math.max(2, Math.round(n * 62 / mxA)) : 0}px"></i><span>${DAYS[i].slice(0, 3)}</span></button>`).join('')}</div></div></div>
      ${f.hasTime ? `<div class="wp-hr">${hoursHtml(d, e.day, q.tl)}</div>` : ''}`);
  }
  // ---------------------------------------------------------------- TL: which agents work at this time (v3.125.1040)
  const T = { q: null, list: null, at: '0', day: -1, sort: 'cur', dir: -1, seq: 0, month: null };
  const unpack = (t) => { const g = new Uint16Array(168); if (t) t.split(' ').forEach((p) => { const [c, n] = p.split(':'); g[parseInt(c, 36)] += parseInt(n, 36); }); return g; };
  const spanOf = (at) => (at === 'all' ? [0, 24] : at === 's0' ? [0, 6] : at === 's6' ? [6, 18] : at === 's18' ? [18, 24] : [Number(at), Number(at) + 1]);
  const spanTxt = (at) => (at === 'all' ? 'All day' : `${clock(spanOf(at)[0])} – ${clock(spanOf(at)[1])}`);
  const count = (g, a, b, day) => { let n = 0; for (let w = 0; w < 7; w++) if (day < 0 || w === day) for (let h = a; h < b; h++) n += g[w * 24 + h]; return n; };
  const idKey = (v) => String(v == null ? '' : v).toUpperCase().replace(/\.0+$/, '').replace(/[^A-Z0-9]/g, '');
  const nameKey = (v) => String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const canMob = () => { try { return !(FF.auth && FF.auth.can) || FF.auth.can('contacts'); } catch { return false; } };
  /** Stock, mobile and last tag come from what the site already has in memory. */
  function extras(ch) {
    const stock = new Map(), last = new Map(), put = (m, id, nm, v) => { if (id) m.set(`i:${id}`, v); if (nm && !m.has(`n:${nm}`)) m.set(`n:${nm}`, v); };
    try { const R = FF.smartQ && FF.smartQ._rows; ((R && (ch === 'gv' ? R.gvRows() : R.ffRows())) || []).forEach((r) => put(stock, idKey(r.id), nameKey(r.name), Number(r.stock) || 0)); } catch { /* shown as — */ }
    try {
      const rows = ch === 'gv' ? ((FF.gv && FF.gv.liveDailyRows && FF.gv.liveDailyRows()) || (FF.gv && FF.gv.issuanceRows && FF.gv.issuanceRows()) || []) : ((FF.store && FF.store.get && FF.store.get('daily')) || []).filter((r) => r.channel !== 'GV Partner');
      rows.forEach((r) => { if (!(Number(r.n) > 0) || !r.key) return; [`i:${idKey(r.agentId)}`, `n:${nameKey(r.agentName || r.name)}`].forEach((k) => { if (k.length > 2 && !(last.get(k) >= r.key)) last.set(k, r.key); }); });
    } catch { /* shown as — */ }
    const get = (m, a) => (m.has(`i:${idKey(a.id)}`) ? m.get(`i:${idKey(a.id)}`) : m.get(`n:${a.name}`));
    const mob = (a) => { if (!canMob()) return ''; let m = ''; try { m = (FF.agentMobiles && FF.agentMobiles.of({ id: a.id, name: a.name })) || ''; } catch { m = ''; } if (!m) try { m = (FF.masterProfile && FF.masterProfile.mobileFor && FF.masterProfile.mobileFor(a.name, a.id)) || ''; } catch { m = ''; } m = String(m).replace(/\D/g, '').slice(-10); return /^[6-9]\d{9}$/.test(m) ? m : ''; };
    return { stock: (a) => get(stock, a), last: (a) => get(last, a) || '', mob };
  }
  const shortDay = (k) => (k ? `${Number(k.slice(8, 10))} ${(MON[Number(k.slice(5, 7)) - 1] || '').slice(0, 3)}` : '');
  function teamRows() {
    const [a, b] = spanOf(T.at), x = T.x;
    const all = T.list.map((r) => {
      const both = Array.from({ length: 24 }, (_, h) => count(r.c, h, h + 1, -1) + count(r.p, h, h + 1, -1)), tot = sum(both), w = best3(both);
      return { name: r.name, id: r.id, cur: count(r.c, a, b, T.day), prev: count(r.p, a, b, T.day), mCur: r.nCur, mPrev: r.nPrev, best: tot ? w.at : -1, day: tot ? Math.round(sum(both.slice(DAY_FROM, NIGHT_FROM)) * 100 / tot) : -1, stock: x.stock(r), last: x.last(r), mob: x.mob(r) };
    });
    const rows = all.filter((r) => r.cur || r.prev), k = T.sort, v = (r) => (r[k] == null || r[k] === '' ? (T.dir < 0 ? -Infinity : Infinity) : r[k]);
    rows.sort((p, q) => { const A = v(p), B = v(q); return (typeof A === 'string' && typeof B === 'string' ? A.localeCompare(B) : A < B ? -1 : A > B ? 1 : 0) * T.dir || q.cur - p.cur || q.prev - p.prev; });
    return { rows, team: all.length };
  }
  const COLS = [['name', 'Agent', ''], ['mob', 'Mobile', ''], ['cur', 'This month', 'num'], ['share', 'Share', 'num'], ['prev', 'Last month', 'num'], ['mCur', 'All hours, this month', 'num'], ['mPrev', 'All hours, last month', 'num'], ['best', 'Best time', ''], ['day', 'Day / night', ''], ['stock', 'Stock', 'num'], ['last', 'Last tag', '']];
  function teamHtml() {
    const { rows, team } = teamRows(), tc = sum(rows.map((r) => r.cur)), tp = sum(rows.map((r) => r.prev)), work = rows.filter((r) => r.cur).length;
    const opt = (v, l, on) => `<option value="${v}"${on ? ' selected' : ''}>${l}</option>`;
    const lead = rows.filter((r) => r.cur).sort((p, q) => q.cur - p.cur)[0];
    const td = (r, i) => `<tr><td class="num dim">${i + 1}</td><td><button type="button" class="wp-ag" data-wp-agent="${esc(r.name)}">${esc(r.name)}</button><small>${esc(r.id || '')}</small></td>
      <td>${r.mob ? `<span class="wp-mb"><span class="mono">${r.mob}</span> <a href="tel:+91${r.mob}">Call</a> <a href="https://wa.me/91${r.mob}" target="_blank" rel="noopener">WhatsApp</a></span>` : '<span class="dim">—</span>'}</td>
      <td class="num hot"><b>${fmt(r.cur)}</b></td><td class="num">${tc ? `${Math.round(r.cur * 100 / tc)}%` : '—'}</td><td class="num">${fmt(r.prev)}</td><td class="num">${fmt(r.mCur)}</td><td class="num">${fmt(r.mPrev)}</td>
      <td>${r.best < 0 ? '—' : `${clock(r.best)} – ${clock(r.best + 3)}`}</td><td>${r.day < 0 ? '—' : `<span class="wp-dn ${r.day >= 50 ? 'd' : 'n'}">${r.day >= 50 ? `${r.day}% day` : `${100 - r.day}% night`}</span>`}</td>
      <td class="num${r.stock === 0 ? ' zero' : ''}">${r.stock == null ? '—' : fmt(r.stock)}</td><td>${r.last ? esc(shortDay(r.last)) : '—'}</td></tr>`;
    return `<div class="wp-tb no-cards"><div class="wp-tc"><button type="button" class="btn small" data-wp-step="-1" aria-label="Hour before">‹</button>
      <label>Time <select class="input" data-wp-at>${opt('all', 'All day', T.at === 'all')}${SLOTS.map(([l, a]) => opt(`s${a}`, l, T.at === `s${a}`)).join('')}${Array.from({ length: 24 }, (_, h) => opt(h, `${clock(h)} – ${clock(h + 1)}`, T.at === String(h))).join('')}</select></label>
      <button type="button" class="btn small" data-wp-step="1" aria-label="Next hour">›</button>
      <label>Weekday <select class="input" data-wp-wd>${opt(-1, 'All days', T.day < 0)}${DAYS.map((n, i) => opt(i, n, T.day === i)).join('')}</select></label></div>
      <p class="wp-ts2"><b>${fmt(work)}</b> of ${fmt(team)} agents issued <b>${fmt(tc)}</b> tags at this time this month, last month <b>${fmt(tp)}</b>.${lead ? ` Most by <b>${esc(lead.name)}</b>, ${fmt(lead.cur)}.` : ''}</p>
      ${rows.length ? `<div class="wp-tw"><table class="wp-tt"><thead><tr><th class="num">#</th>${COLS.map(([k, l, c]) => { const s = k === 'share' ? 'cur' : k; return `<th class="${c}" aria-sort="${T.sort === s && k !== 'share' ? (T.dir < 0 ? 'descending' : 'ascending') : 'none'}"><button type="button" data-wp-sort="${s}">${l}${T.sort === s && k !== 'share' ? (T.dir < 0 ? ' ▼' : ' ▲') : ''}</button></th>`; }).join('')}</tr></thead><tbody>${rows.map(td).join('')}</tbody>
      <tfoot><tr><td></td><td>Total</td><td></td><td class="num">${fmt(tc)}</td><td class="num">${tc ? '100%' : '—'}</td><td class="num">${fmt(tp)}</td><td class="num">${fmt(sum(rows.map((r) => r.mCur)))}</td><td class="num">${fmt(sum(rows.map((r) => r.mPrev)))}</td><td></td><td></td><td class="num">${fmt(sum(rows.map((r) => Number(r.stock) || 0)))}</td><td></td></tr></tfoot></table></div>` : '<p class="dim">No agent of this team issued a tag at this time.</p>'}</div>`;
  }
  const drawTeam = () => { const box = document.querySelector('#drawer-body .wp-tb'); if (!box) return; const w = box.querySelector('.wp-tw'), x = w ? w.scrollLeft : 0; box.outerHTML = teamHtml(); const t = document.querySelector('#drawer-title'); if (t) t.textContent = titleOf(); const n = document.querySelector('#drawer-body .wp-tw'); if (n) n.scrollLeft = x; };
  const titleOf = () => `${T.q.name}: ${spanTxt(T.at)}${T.day >= 0 ? `, ${DAYS[T.day]}` : ''}`;
  async function openTeam(e, at) {
    if (!FF.app || !FF.app.openDrawer) return;
    const my = ++T.seq; T.q = e.q; T.at = String(at); T.day = e.day; T.sort = 'cur'; T.dir = -1;
    const head = { kicker: 'Working pattern · agents by time', sub: 'Tags this month and last month at this time', wide: true, age: false };
    FF.app.openDrawer({ ...head, title: titleOf(), loading: true, body: '<div class="loading">Loading the agents…</div>' });
    try {
      if (!e.team || Date.now() - e.teamAt > KEEP_MS) {
        const r = await FF.auth.api(`/api/work-pattern?${new URLSearchParams({ ch: e.q.ch, id: e.q.id || '', name: e.q.name || '', tl: '1', team: '1' })}`);
        if (!r || !r.team) throw new Error('not ready');
        e.team = r.team.map((a) => ({ id: a.id, name: a.name, nCur: a.nCur, nPrev: a.nPrev, c: unpack(a.cur), p: unpack(a.prev) })); e.teamAt = Date.now();
      }
      await Promise.race([Promise.all([FF.smartQ || !FF.lazy ? null : FF.lazy.inject('smartQ'), canMob() && FF.agentMobiles && FF.agentMobiles.load ? FF.agentMobiles.load() : null]).catch(() => {}), new Promise((ok) => setTimeout(ok, 1500))]);
    } catch { if (my === T.seq) FF.app.openDrawer({ ...head, title: titleOf(), replace: true, body: '<p class="dim">The agents of this team are being prepared. Please open it again in a moment.</p>' }); return; }
    if (my !== T.seq) return;
    T.list = e.team; T.x = extras(e.q.ch);
    FF.app.openDrawer({ ...head, title: titleOf(), replace: true, body: teamHtml() });
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('click', (ev) => {
      const c = (s) => ev.target && ev.target.closest && ev.target.closest(s);
      const o = c('[data-wp-open]'); if (o) { const box = o.closest('[data-wp]'), e = box && cache.get(box.dataset.wp); if (e && e.q) openTeam(e, o.dataset.wpOpen); return; }
      if (!c('.wp-tb') || !T.list) return;
      const st = c('[data-wp-step]'); if (st) { const [a] = spanOf(T.at); T.at = String((a + Number(st.dataset.wpStep) + 24) % 24); drawTeam(); return; }
      const so = c('[data-wp-sort]'); if (so) { const k = so.dataset.wpSort; if (T.sort === k) T.dir = -T.dir; else { T.sort = k; T.dir = /^(name|best|mob)$/.test(k) ? 1 : -1; } drawTeam(); return; }
      const ag = c('[data-wp-agent]'); if (ag && FF.masterSearch && FF.masterSearch.openSearchPage) { try { if (FF.app.closeDrawer) FF.app.closeDrawer(); } catch { /* optional */ } FF.masterSearch.openSearchPage(ag.dataset.wpAgent); }
    });
    document.addEventListener('change', (ev) => {
      const t = ev.target; if (!t || !t.closest || !t.closest('.wp-tb') || !T.list) return;
      if (t.matches('[data-wp-at]')) { T.at = t.value; drawTeam(); } else if (t.matches('[data-wp-wd]')) { T.day = Number(t.value); drawTeam(); }
    });
  }
  // A weekday click changes only this box: the rest of the card is not painted again.
  if (typeof document !== 'undefined') document.addEventListener('click', (ev) => {
    const b = ev.target && ev.target.closest && ev.target.closest('[data-wp-day]'), box = b && b.closest('[data-wp]'); if (!box) return;
    const e = cache.get(box.dataset.wp); if (!e || !e.data) return;
    const i = Number(b.dataset.wpDay); e.day = i === e.day ? -1 : i;
    const host = box.querySelector('.wp-hr'); if (host) host.innerHTML = hoursHtml(e.data, e.day, e.q && e.q.tl);
    box.querySelectorAll('.wp-d').forEach((x) => { const on = Number(x.dataset.wpDay) === e.day; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
  });
  FF.workPattern = { html, badge, _facts: facts, _cache: cache };
})(typeof window !== 'undefined' ? window.FF : null);
