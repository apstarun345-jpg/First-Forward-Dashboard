// v3.125.1037 — WORKING PATTERN of every agent (Master Search → profile card): on which weekday and at which hour the tags are issued.
//   Built once a day from the issue date + issue time (First Forward: EIR, GV: GV Master), kept as one small record per agent, so a
//   profile only asks for its own record. Pure functions; server.js reads the sheets and dev/work-pattern.test.js tests this file.
const S = (v) => String(v == null ? '' : v).trim();
export const patId = (v) => S(v).toUpperCase().replace(/\.0+$/, '').replace(/[^A-Z0-9]/g, '');
export const patName = (v) => S(v).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const dayNo = (key) => Math.floor(Date.parse(`${key}T00:00:00Z`) / 86400e3);
/** 0 = Monday … 6 = Sunday */
export const weekdayOf = (key) => (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7;

export function createPattern(from, to) {
  const recs = new Map();
  return {
    size: () => recs.size,
    /** One issued tag. hour −1 = the sheet has no time for it: it counts for the weekday only. */
    add(ch, id, name, tl, tlId, day, hour) {
      if (!day || day < from || day > to) return;
      const i = patId(id), n = patName(name); if (!i && !n) return;
      const k = `${ch}|${i || `N:${n}`}`;
      let r = recs.get(k);
      if (!r) { r = { ch, id: i, name: n, tl: '', tlId: '', at: '', first: day, days: new Uint16Array(7), cells: new Uint16Array(168) }; recs.set(k, r); }
      if (day >= r.at) { r.at = day; r.name = n || r.name; r.tl = patName(tl); r.tlId = patId(tlId); }   // the newest row says who the TL is
      if (day < r.first) r.first = day;
      const w = weekdayOf(day); r.days[w]++;
      if (hour >= 0 && hour < 24) r.cells[w * 24 + hour]++;
    },
    /** Small, savable form: [channel, id, name, TL, TL ID, first day, 7 weekday totals, "cell:count" pairs in base 36]. */
    pack() {
      const rows = [];
      for (const r of recs.values()) {
        const c = []; for (let i = 0; i < 168; i++) if (r.cells[i]) c.push(`${i.toString(36)}:${r.cells[i].toString(36)}`);
        rows.push([r.ch, r.id, r.name, r.tl, r.tlId, r.first, [...r.days], c.join(' ')]);
      }
      return { v: 1, from, to, rows };
    }
  };
}

/** The pattern of one agent, or of a whole TL team. null = nobody of that name or ID issued a tag in the window. */
export function patternOf(data, q) {
  if (!data || !Array.isArray(data.rows)) return null;
  const id = patId(q.id), name = patName(q.name), ch = q.ch === 'gv' ? 'gv' : 'ff';
  const mine = data.rows.filter((r) => r[0] === ch);
  let hit;
  if (q.tl) hit = mine.filter((r) => (name && (r[3] === name || r[2] === name)) || (id && (r[4] === id || r[1] === id)));
  else {
    hit = id ? mine.filter((r) => r[1] === id) : [];
    // First Forward: one name under two or three IDs is one agent. GV: two people can share a name, so the ID decides when it is known.
    if (name && (ch === 'ff' || !hit.length)) { const seen = new Set(hit); for (const r of mine) if (r[2] === name && !seen.has(r)) hit.push(r); }
  }
  if (!hit.length) return null;
  const days = Array(7).fill(0), grid = Array.from({ length: 7 }, () => Array(24).fill(0));
  let first = data.to;
  for (const r of hit) {
    if (r[5] < first) first = r[5];
    r[6].forEach((n, i) => { days[i] += n; });
    if (r[7]) for (const p of r[7].split(' ')) { const [c, n] = p.split(':'), i = parseInt(c, 36); grid[Math.floor(i / 24)][i % 24] += parseInt(n, 36); }
  }
  // How many Mondays, Tuesdays … since the first tag (or the start of the window): a new agent is not measured against weeks before he joined.
  const count = Array(7).fill(0), a = dayNo(first), b = dayNo(data.to);
  for (let d = a; d <= b; d++) count[(d + 3) % 7]++;   // 1 Jan 1970 was a Thursday
  const total = days.reduce((x, y) => x + y, 0), timed = grid.reduce((x, g) => x + g.reduce((p, n) => p + n, 0), 0);
  return { from: data.from, to: data.to, first, total, timed, days, count, grid, agents: hit.length };
}
