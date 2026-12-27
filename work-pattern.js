// v3.125.1037 — WORKING PATTERN of every agent (Master Search → profile card): on which weekday and at which hour the tags are issued.
//   Built once a day from the issue date + issue time (First Forward: EIR, GV: GV Master), kept as one small record per agent, so a
//   profile only asks for its own record. Pure functions; server.js reads the sheets and dev/work-pattern.test.js tests this file.
const S = (v) => String(v == null ? '' : v).trim();
export const patId = (v) => S(v).toUpperCase().replace(/\.0+$/, '').replace(/[^A-Z0-9]/g, '');
export const patName = (v) => S(v).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const cellText = (a) => { const c = []; for (let i = 0; i < 168; i++) if (a[i]) c.push(`${i.toString(36)}:${a[i].toString(36)}`); return c.join(' '); };
const prevMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
/** Saved copies of an older shape are built again. */
export const PATTERN_V = 2;
const dayNo = (key) => Math.floor(Date.parse(`${key}T00:00:00Z`) / 86400e3);
/** 0 = Monday … 6 = Sunday */
export const weekdayOf = (key) => (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7;

export function createPattern(from, to) {
  const recs = new Map(), curYm = to.slice(0, 7), prevYm = prevMonth(curYm);
  return {
    size: () => recs.size,
    /** One issued tag. hour −1 = the sheet has no time for it: it counts for the weekday only. */
    add(ch, id, name, tl, tlId, day, hour) {
      if (!day || day < from || day > to) return;
      const i = patId(id), n = patName(name); if (!i && !n) return;
      const k = `${ch}|${i || `N:${n}`}`;
      let r = recs.get(k);
      if (!r) { r = { ch, id: i, name: n, tl: '', tlId: '', at: '', first: day, days: new Uint16Array(7), cells: new Uint16Array(168), cur: new Uint16Array(168), prev: new Uint16Array(168), nCur: 0, nPrev: 0 }; recs.set(k, r); }
      if (day >= r.at) { r.at = day; r.name = n || r.name; r.tl = patName(tl); r.tlId = patId(tlId); }   // the newest row says who the TL is
      if (day < r.first) r.first = day;
      const w = weekdayOf(day); r.days[w]++;
      const ym = day.slice(0, 7), mon = ym === curYm ? r.cur : ym === prevYm ? r.prev : null;
      if (mon) { if (mon === r.cur) r.nCur++; else r.nPrev++; }
      if (hour >= 0 && hour < 24) { r.cells[w * 24 + hour]++; if (mon) mon[w * 24 + hour]++; }
    },
    /** Small, savable form: [channel, id, name, TL, TL ID, first day, 7 weekday totals, "cell:count" pairs in base 36, the same for
     *  this month and last month, tags of this month, tags of last month]. */
    pack() {
      const rows = [];
      for (const r of recs.values()) {
        rows.push([r.ch, r.id, r.name, r.tl, r.tlId, r.first, [...r.days], cellText(r.cells), cellText(r.cur), cellText(r.prev), r.nCur, r.nPrev]);
      }
      return { v: PATTERN_V, from, to, rows };
    }
  };
}

/** The saved records behind one agent or one TL team. */
function recordsOf(data, q) {
  const id = patId(q.id), name = patName(q.name), ch = q.ch === 'gv' ? 'gv' : 'ff';
  const mine = data.rows.filter((r) => r[0] === ch);
  let hit;
  if (q.tl) hit = mine.filter((r) => (name && (r[3] === name || r[2] === name)) || (id && (r[4] === id || r[1] === id)));
  else {
    hit = id ? mine.filter((r) => r[1] === id) : [];
    // First Forward: one name under two or three IDs is one agent. GV: two people can share a name, so the ID decides when it is known.
    if (name && (ch === 'ff' || !hit.length)) { const seen = new Set(hit); for (const r of mine) if (r[2] === name && !seen.has(r)) hit.push(r); }
  }
  return hit;
}
/** Every agent of a TL team with the hours of this month and last month (weekday × hour, "cell:count" in base 36). */
export function teamOf(data, q) {
  if (!data || !Array.isArray(data.rows)) return null;
  return recordsOf(data, { ...q, tl: true }).map((r) => ({ id: r[1], name: r[2], cur: r[8] || '', prev: r[9] || '', nCur: r[10] || 0, nPrev: r[11] || 0 })).filter((r) => r.nCur || r.nPrev);
}
/** The pattern of one agent, or of a whole TL team. null = nobody of that name or ID issued a tag in the window. */
export function patternOf(data, q) {
  if (!data || !Array.isArray(data.rows)) return null;
  const hit = recordsOf(data, q);
  if (!hit.length) return null;
  const days = Array(7).fill(0), empty = () => Array.from({ length: 7 }, () => Array(24).fill(0)), grid = empty(), cur = empty(), prev = empty();
  const fill = (g, text) => { if (text) for (const p of text.split(' ')) { const [c, n] = p.split(':'), i = parseInt(c, 36); g[Math.floor(i / 24)][i % 24] += parseInt(n, 36); } };
  let first = data.to, nCur = 0, nPrev = 0;
  for (const r of hit) {
    if (r[5] < first) first = r[5];
    r[6].forEach((n, i) => { days[i] += n; });
fill(grid, r[7]); fill(cur, r[8]); fill(prev, r[9]); nCur += r[10] || 0; nPrev += r[11] || 0;
  }
  // How many Mondays, Tuesdays … since the first tag (or the start of the window): a new agent is not measured against weeks before he joined.
  const count = Array(7).fill(0), a = dayNo(first), b = dayNo(data.to);
  for (let d = a; d <= b; d++) count[(d + 3) % 7]++;   // 1 Jan 1970 was a Thursday
  const total = days.reduce((x, y) => x + y, 0), timed = grid.reduce((x, g) => x + g.reduce((p, n) => p + n, 0), 0);
  return { from: data.from, to: data.to, first, total, timed, days, count, grid, agents: hit.length, months: { cur: { ym: data.to.slice(0, 7), total: nCur, grid: cur }, prev: { ym: prevMonth(data.to.slice(0, 7)), total: nPrev, grid: prev } } };
}
