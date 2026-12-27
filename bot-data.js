// v3.125.1047 — the Telegram bot's own small copy of the figures: tags per agent, day and class, and the stock in hand. Read once, answered from memory.
const DAY = 864e5, norm = (v) => { const t = String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^\d+$/.test(t) ? t.replace(/^0+/, '') : t; };
export const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const monthStart = (d, back = 0) => { const x = new Date(`${d.slice(0, 8)}01T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() - back); return x.toISOString().slice(0, 10); };
export const monthEnd = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
/** "4", "VC4", "Class 7", "VC5+" → VC4, VC4, VC7, VC5+ */
export function clsOf(v) { const c = String(v || '').toUpperCase().replace(/\s+/g, '').replace(/\.0+$/, ''); if (/5\+$/.test(c)) return 'VC5+'; const m = c.match(/(\d+)$/); return m ? `VC${Number(m[1])}` : 'Other'; }
export const clsRank = (c) => (c === 'Other' ? 999 : Number((String(c).match(/\d+/) || [998])[0]) + (/\+/.test(c) ? 0.5 : 0));
export const inClass = (c, want) => !want || want === 'all' || c === want || (want === 'VC5+' && c !== 'VC20' && clsRank(c) >= 5 && clsRank(c) < 900) || (want === 'VC4/20' && (c === 'VC4' || c === 'VC20'));
export const personKey = (src, id, name) => `${src}|${norm(id) || String(name || '').toLowerCase()}`;

/** loadIssue(from, to) → rows [src, id, legacyId, name, tl, tlId, class, day, n]; loadStock() → rows [src, id, name, tl, tlId, class, n]. Both → { rows, errs }. */
export function createBotData({ loadIssue, loadStock, today, now = Date.now, fresh = 10 * 60e3, old = 45 * 60e3, patience = 12e3, log = () => {} }) {
  const cubes = new Map(); let stock = null, stockGoing = null, used = 0;
  const pack = ({ rows, errs }) => { const people = new Map(), P = [], cls = [], ci = new Map(), R = []; for (const [src, id, leg, name, tl, tlId, c0, day, n] of rows) { if (!n || !day) continue; const k = personKey(src, id, name); let i = people.get(k); if (i === undefined) { i = P.length; people.set(k, i); P.push({ k, src, id: String(id || ''), leg: String(leg || ''), name: String(name || id || ''), tl: String(tl || ''), tlId: String(tlId || '') }); } else { const p = P[i]; if (!p.tl && tl) p.tl = String(tl); } const c = clsOf(c0); let x = ci.get(c); if (x === undefined) { x = cls.length; cls.push(c); ci.set(c, x); } R.push(i, Math.round(Date.parse(`${day}T00:00:00Z`) / DAY), x, n); } return { at: now(), P, cls, R: Int32Array.from(R), errs: errs || [] }; };
  function cube(from, to) {
    const key = `${from}|${to}`; let c = cubes.get(key); if (!c) { c = { data: null, going: null, live: to >= addDays(today(), -2) }; cubes.set(key, c); if (cubes.size > 4) for (const k of cubes.keys()) if (k !== key && !cubes.get(k).going && !cubes.get(k).live) { cubes.delete(k); break; } }
    const start = () => (c.going ||= (async () => { try { const d = pack(await loadIssue(from, to)); if (!d.errs.length || !c.data) c.data = d; else c.data.at = now() - fresh + 60e3; } catch (e) { log(`bot data: ${String((e && e.message) || e).slice(0, 120)}`); if (!c.data) throw e; } finally { c.going = null; } return c.data; })());
    return { c, start };
  }
  async function get(slot, start, ttl) { // memory first: a copy that is a little old is given at once and read again behind
    if (!slot.data) return start(); const age = now() - slot.data.at; if (age < ttl) return slot.data; const p = start(); p.catch(() => {}); if (age < old || ttl > fresh) return slot.data;
    return Promise.race([p, new Promise((ok) => setTimeout(() => ok(slot.data), patience).unref?.())]).catch(() => slot.data);
  }
  /** The two months that are asked for most are one copy; an older month is read when it is wanted. */
  const spanOf = (from, to) => { const t = today(), a = monthStart(t, 1); return from >= a ? [a, t] : [monthStart(from), to >= a ? t : monthEnd(to.slice(0, 7))]; };
  async function issue(from, to, { src, cls, keep } = {}) {
    used = now(); const [a, b] = spanOf(from, to), { c, start } = cube(a, b), d = await get(c, start, c.live ? fresh : 6 * 3600e3), f = Date.parse(`${from}T00:00:00Z`) / DAY, l = Date.parse(`${to}T00:00:00Z`) / DAY, list = new Map(), days = new Map(), by = new Map(); let total = 0;
    const okC = d.cls.map((x) => inClass(x, cls)); const okP = keep ? d.P.map(keep) : null; for (let i = 0; i < d.R.length; i += 4) { const day = d.R[i + 1]; if (day < f || day > l) continue; const p = d.P[d.R[i]]; if (src && p.src !== src || okP && !okP[d.R[i]]) continue; const x = d.R[i + 2]; if (!okC[x]) continue; const n = d.R[i + 3]; total += n; days.set(day, (days.get(day) || 0) + n); const cn = d.cls[x]; by.set(cn, (by.get(cn) || 0) + n); let o = list.get(p.k); if (!o) { o = { ...p, n: 0, cls: {}, last: 0 }; list.set(p.k, o); } o.n += n; o.cls[cn] = (o.cls[cn] || 0) + n; if (day > o.last) o.last = day; }
    const iso = (n) => new Date(n * DAY).toISOString().slice(0, 10); for (const o of list.values()) o.last = iso(o.last);
    return { at: d.at, errs: d.errs, total, cls: Object.fromEntries([...by].sort((x, y) => clsRank(x[0]) - clsRank(y[0]))), days: [...days].sort((x, y) => x[0] - y[0]).map(([k, n]) => [iso(k), n]), list: [...list.values()].sort((x, y) => y.n - x.n) };
  }
  async function stockNow({ src, cls, keep } = {}) {
    used = now(); const slot = { get data() { return stock; } }, start = () => (stockGoing ||= (async () => { try { const { rows, errs } = await loadStock(), m = new Map(); for (const [s, id, name, tl, tlId, c0, n] of rows) { if (!n || !id) continue; const k = personKey(s, id, name); let o = m.get(k); if (!o) { o = { k, src: s, id: String(id), name: String(name || id), tl: String(tl || ''), tlId: String(tlId || ''), n: 0, cls: {} }; m.set(k, o); } const c = clsOf(c0); o.n += n; o.cls[c] = (o.cls[c] || 0) + n; } if (!(errs || []).length || !stock) stock = { at: now(), list: [...m.values()], errs: errs || [] }; else stock.at = now() - fresh + 60e3; } finally { stockGoing = null; } return stock; })());
    const d = await get(slot, start, fresh), by = {}; let total = 0; const list = []; for (const o of d.list) { if (src && o.src !== src || keep && !keep(o)) continue; let n = 0; const cl = {}; for (const [c, v] of Object.entries(o.cls)) if (inClass(c, cls)) { n += v; cl[c] = v; by[c] = (by[c] || 0) + v; } if (n) { total += n; list.push({ ...o, n, cls: cl }); } }
    return { at: d.at, errs: d.errs, total, cls: Object.fromEntries(Object.entries(by).sort((x, y) => clsRank(x[0]) - clsRank(y[0]))), list: list.sort((x, y) => y.n - x.n) };
  }
  /** Every (person, day, class, tags) of a time, for the answers that need the days. */
  async function each(from, to, fn) { used = now(); const [a, b] = spanOf(from, to), { c, start } = cube(a, b), d = await get(c, start, c.live ? fresh : 6 * 3600e3), f = Date.parse(`${from}T00:00:00Z`) / DAY, l = Date.parse(`${to}T00:00:00Z`) / DAY; for (let i = 0; i < d.R.length; i += 4) { const x = d.R[i + 1]; if (x >= f && x <= l) fn(d.P[d.R[i]], new Date(x * DAY).toISOString().slice(0, 10), d.cls[d.R[i + 2]], d.R[i + 3]); } return d; }
  /** Reads both copies again behind the scenes. */
  function warm() { const t = today(), [a, b] = spanOf(monthStart(t), t), { c, start } = cube(a, b); for (const [k, v] of cubes) if (k !== `${a}|${b}` && !v.going && v.live) cubes.delete(k); return Promise.allSettled([!c.data || now() - c.data.at > fresh * 0.8 ? start() : 0, !stock || now() - stock.at > fresh * 0.8 ? stockNow() : 0]); }
  return { issue, each, stock: stockNow, warm, lastUsed: () => used };
}
export { norm };
