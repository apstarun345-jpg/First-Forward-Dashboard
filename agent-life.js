// 🧭 v3.125.1128 — One record per agent and per TL over every saved month (FF payout counts + tag archive, GV API): the months with tags and the last tag's day.
// The pages use it to tell a new agent from an old one who came back, and for how long an agent has been inactive. Pure functions (server + tests).
// A life: { from, yms: [ym …], a: [[ids joined with |, NAME, mask, last day, old]], t: [the same for TLs] }. Bit i of mask = tags in yms[i]; old = 1: tags before yms[0].
import { idNorm } from './payout-core.js';

export const lifeName = (s) => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const goodId = (x) => x.length >= 5;
const noName = /^(|APS|NA|N A|DIRECT|TOTAL|GRAND TOTAL)$/;

/** months: { ym: { rows: [{ i: [ids], n, t, tn, d? }], alias: [[a, b]] } } (one channel; several entries per month as an array) → life */
export function buildLife(months) {
  const list = Object.entries(months).flatMap(([ym, m]) => (Array.isArray(m) ? m : [m]).filter((x) => x && x.rows && x.rows.length).map((x) => [ym, x]));
  const yms = [...new Set(list.map(([ym]) => ym))].sort();
  return { from: yms[0] || '', yms, a: people(list, yms, (r) => ({ ids: r.i || [], n: r.n })), t: people(list, yms, (r) => ({ ids: [r.t], n: r.tn })) };
}
function people(list, yms, pick) {
  const at = new Map(yms.map((y, i) => [y, i]));
  // An ID two different names carry in one month (a shared login, "NA") joins nobody.
  const who = new Map(), shared = new Set();
  for (const [ym, m] of list) for (const r of m.rows) { const p = pick(r), n = lifeName(p.n); for (const x of p.ids) { const id = idNorm(x); if (!goodId(id)) continue; const k = `${ym}|${id}`, h = who.get(k); if (h === undefined) who.set(k, n); else if (h !== n) shared.add(id); } }
  const up = new Map(), root = (x) => { if (!up.has(x)) up.set(x, x); while (up.get(x) !== x) { up.set(x, up.get(up.get(x))); x = up.get(x); } return x; };
  const join = (a, b) => { const x = root(a), y = root(b); if (x !== y) up.set(x, y); };
  const idsOf = (p) => [...new Set(p.ids.map(idNorm).filter(goodId))], clean = (L) => { const c = L.filter((x) => !shared.has(x)); return c.length ? c : L.slice(0, 1); };
  for (const [, m] of list) {
    for (const r of m.rows) { const L = clean(idsOf(pick(r))); for (const x of L.slice(1)) join(x, L[0]); }
    for (const [a, b] of m.alias || []) { const x = idNorm(a), y = idNorm(b); if (goodId(x) && goodId(y) && !shared.has(x) && !shared.has(y)) join(x, y); }
  }
  const G = new Map();
  for (const [ym, m] of list) for (const r of m.rows) {
    const p = pick(r), n = lifeName(p.n), L = clean(idsOf(p)); if (!L.length && noName.test(n)) continue;
    const k = L.length ? root(L[0]) : `n:${n}`;
    let o = G.get(k); if (!o) G.set(k, o = { ids: new Set(), n: '', ny: '', mask: 0, d: '' });
    L.forEach((x) => o.ids.add(x)); if (n && ym >= o.ny) { o.n = n; o.ny = ym; }
    o.mask |= 1 << at.get(ym); if (r.d && r.d > o.d) o.d = r.d;
  }
  return [...G.values()].map((o) => [[...o.ids].join('|'), o.n, o.mask, o.d, 0]);
}
const ymBack = (ym, n) => { const t = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 - n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };

/** What the live site and everyone but the admin on the Mac get: the last three months, and of anything older only that there was something. */
export function clipLife(life, curYm) {
  const w = ymBack(curYm, 2), keep = life.yms.map((y, i) => [y, i]).filter(([y]) => y >= w), cut = (L) => L.map(([ids, n, mask, d, old]) => {
    let m = 0, before = old ? 1 : 0; keep.forEach(([, i], j) => { if (mask & (1 << i)) m |= 1 << j; }); life.yms.forEach((y, i) => { if (y < w && mask & (1 << i)) before = 1; });
    return [ids, n, m, d >= w ? d : '', before];
  });
  return { from: w, yms: keep.map(([y]) => y), a: cut(life.a), t: cut(life.t), clip: 1 };
}

/** Did this agent have tags before month `ym`? → true / false, null when the agent is not known. */
export function lifeFinder(life) {
  const ids = new Map(), names = new Map();
  for (const r of life.a) { for (const x of r[0].split('|')) if (x) ids.set(x, r); if (r[1]) names.set(r[1], names.has(r[1]) ? null : r); }
  return (id, name) => { const k = idNorm(id); return (k && ids.get(k)) || names.get(lifeName(name)) || null; };
}
export const hadTagsBefore = (life, row, ym) => (!row ? null : !!row[4] || life.yms.some((y, i) => y < ym && row[2] & (1 << i)));
