// v3.125.1020 — who was on the site, from when to when. One visit = { u, n, in, out, s: 'live' | 'mac', p, x }.
// Every open page of a user reports about each 45 s; "out" is its last report, so a leaving time is right to about a minute.
// Three minutes without a report ends the visit (a tab in the background still reports once a minute). x: logged out by hand.
// The other site's visits come every two minutes, so they are judged by the time of the last exchange, not by the clock.
// After a restart (an update) the saved times are up to 15 minutes old: who reports again in the first minutes goes on with the same visit.
export const GAP = 3 * 60e3, RESUME = 16 * 60e3, BOOT = 4 * 60e3, FAR = 10 * 60e3, KEEP_DAYS = 30, MAX = 3000;
const T0 = 16e11, num = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0), txt = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').slice(0, n);
export function cleanVisit(x, now = Date.now()) {
  if (!x || typeof x !== 'object') return null; const u = txt(x.u, 60), a = num(x.in), b = num(x.out);
  if (!u || a < T0 || b < a || b > now + 10 * 60e3 || now - b > KEEP_DAYS * 864e5) return null;
  return { u, n: txt(x.n, 80) || u, in: a, out: b, s: x.s === 'mac' ? 'mac' : 'live', p: txt(x.p, 60), ...(x.x ? { x: 1 } : {}) };
}
const idOf = (x) => `${x.s}|${x.u}|${x.in}`;
export function createVisitLog(site, list, now = Date.now()) {
  const born = now; let heard = 0;
  const all = new Map(), open = new Map();   // open: user → the running visit on this site
  const add = (x) => { const id = idOf(x), old = all.get(id); if (old && old.out >= x.out && !(x.x && !old.x)) return false; all.set(id, old ? { ...old, ...x, out: Math.max(old.out, x.out) } : x); if (x.s === site) { const o = open.get(x.u); if (!o || o === id || all.get(o).in < x.in) open.set(x.u, id); } return true; };
  const isOn = (x, t) => !x.x && (x.s === site ? t - x.out < GAP || (x.out < born && t - born < BOOT && born - x.out < RESUME) : t - heard < FAR && heard - x.out < GAP);
  for (const x of Array.isArray(list) ? list : []) { const c = cleanVisit(x, now); if (c) add(c); }
  const trim = (t) => { for (const [id, x] of all) if (t - x.out > KEEP_DAYS * 864e5) all.delete(id); if (all.size > MAX) for (const x of [...all.values()].sort((a, b) => a.out - b.out).slice(0, all.size - MAX)) all.delete(idOf(x)); };
  return {
    /** A page reported. true = a new visit has begun. */
    touch(u, n, p, t = Date.now()) {
      const cur = all.get(open.get(u));
      if (cur && isOn(cur, t)) { if (t > cur.out) cur.out = t; if (p) cur.p = txt(p, 60); if (n) cur.n = txt(n, 80); return false; }
      const x = cleanVisit({ u, n, in: t, out: t, s: site, p }, t); if (!x) return false; add(x); trim(t); return true;
    },
    /** Logged out: the visit ends now. */
    end(u, t = Date.now()) { const cur = all.get(open.get(u)); if (!cur || !isOn(cur, t)) return false; cur.out = Math.max(cur.out, t); cur.x = 1; return true; },
    /** Visits of the other site. */
    merge(rows, t = Date.now()) { let n = 0; if (Array.isArray(rows)) heard = Math.max(heard, t); for (const x of (Array.isArray(rows) ? rows : []).slice(0, MAX)) { const c = cleanVisit(x, t); if (c && c.s !== site && add(c)) n++; } return n; },
    /** This site's visits that changed after a time (for the other site). */
    mine(since = 0) { return [...all.values()].filter((x) => x.s === site && x.out > since); },
    newestOther() { let m = 0; for (const x of all.values()) if (x.s !== site && x.out > m) m = x.out; return m; },
    list(since = 0, t = Date.now()) { return [...all.values()].filter((x) => x.out >= since).sort((a, b) => b.in - a.in).map((x) => ({ ...x, on: isOn(x, t) })); },
    dump() { return [...all.values()].sort((a, b) => a.out - b.out).slice(-MAX); }
  };
}
