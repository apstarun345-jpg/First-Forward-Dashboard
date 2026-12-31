/** v3.125.1089 — pure helpers of the daily agent watch (server.js agentWatch): idle delivered parcels and quiet regular agents. */
export const agentKeyName = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
export const isoAdd = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const niceDay = (iso) => { const t = Date.parse(`${iso}T00:00:00Z`); return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : String(iso || ''); };
/** pure: agents (from robot EIR rows) → idle delivered parcels and quiet agents */
export function agentWatchCalc(rows, requests, parcelMap, today) {
  const ag = new Map(); let last = '';
  for (const r of rows || []) {
    if (!r || !r.date || r.date >= today) continue;
    if (!r.agentOnly && r.date > last) last = r.date;
    if (r.pseudo || !r.name) continue;
    const k = agentKeyName(r.name); if (!k) continue;
    let a = ag.get(k); if (!a) { a = { name: String(r.name).trim(), tl: r.tl || '', ch: r.ch, days: new Map() }; ag.set(k, a); }
    if (r.tl && !a.tl) a.tl = String(r.tl).trim();
    a.days.set(r.date, (a.days.get(r.date) || 0) + (Number(r.n) || 0));
  }
  if (!last) return { last: '', idle: [], quiet: [] };
  const sumRange = (a, from, to) => { let n = 0, d = 0; for (const [day, v] of a.days) if (day > from && day <= to && v > 0) { n += v; d++; } return { n, d }; };
  const find = (name) => { const k = agentKeyName(name); if (!k) return null; if (ag.has(k)) return ag.get(k); const two = k.split(' ').slice(0, 2).join(' '); if (two.includes(' ')) { const L = [...ag.entries()].filter(([x]) => x.split(' ').slice(0, 2).join(' ') === two); if (L.length === 1) return L[0][1]; } return null; };
  // (1) delivered, sent 7–45 days before the last issuance day, no tag since the day it was sent
  const idle = [];
  for (const q of requests || []) {
    const v = parcelMap.get(q.id); if (!v || v.s !== 'delivered' || !/^\d{4}-\d{2}-\d{2}$/.test(v.d || '')) continue;
    if (v.d > isoAdd(last, -7) || v.d < isoAdd(last, -45)) continue;
    const a = find(q.agent && q.agent.name); if (!a) continue;
    if (sumRange(a, isoAdd(v.d, -1), last).n > 0) continue;
    idle.push({ id: q.id, no: q.no || '', name: a.name, tl: a.tl || (q.agent && q.agent.tl) || '', ch: a.ch, sent: v.d, days: Math.round((Date.parse(last) - Date.parse(v.d)) / 864e5), courier: v.c || '', awb: v.a || '' });
  }
  // (4) 0 tags in the last 3 issuance days, but ≥5 tags on ≥2 days in the 14 days before
  const quiet = [];
  for (const a of ag.values()) {
    if (sumRange(a, isoAdd(last, -3), last).n > 0) continue;
    const before = sumRange(a, isoAdd(last, -17), isoAdd(last, -3)); if (before.n < 5 || before.d < 2) continue;
    const ds = [...a.days.keys()].filter((d) => a.days.get(d) > 0).sort();
    quiet.push({ name: a.name, tl: a.tl, ch: a.ch, before: before.n, lastDay: ds[ds.length - 1] || '' });
  }
  quiet.sort((x, y) => y.before - x.before);
  return { last, idle, quiet };
}
export const byTl = (L) => { const m = new Map(); for (const x of L) { const k = `${x.ch}|${agentKeyName(x.tl) || '—'}`; if (!m.has(k)) m.set(k, { tl: x.tl || 'No TL', ch: x.ch, L: [] }); m.get(k).L.push(x); } return [...m.values()].sort((a, b) => b.L.length - a.L.length); };
/** v3.125.1090 — how many days each stock lasts: stock now ÷ average daily issuance of the last 7 finished days.
 *  VC4 and VC20 come out of one stock, so they are one group. stocks: { ff: { classes }, gv: { classes } } (classBucket keys). */
export function stockForecast(rows, stocks, last) {
  if (!last) return [];
  const from = isoAdd(last, -7), iss = { ff: { core: 0, comm: 0 }, gv: { core: 0, comm: 0 } };
  for (const r of rows || []) { if (!r || r.agentOnly || !r.date || r.date <= from || r.date > last || !iss[r.ch]) continue; iss[r.ch][r.cls === 'vc5' ? 'comm' : 'core'] += Number(r.n) || 0; }
  const out = [];
  for (const ch of ['ff', 'gv']) {
    const c = (stocks && stocks[ch] && stocks[ch].classes) || null; if (!c) continue;
    const core = (Number(c.VC4) || 0) + (Number(c.VC20) || 0), comm = Object.entries(c).filter(([k]) => k !== 'VC4' && k !== 'VC20').reduce((m, [, v]) => m + (Number(v) || 0), 0);
    for (const [k, name, stock] of [['core', 'VC4 + VC20', core], ['comm', 'VC5+', comm]]) {
      const perDay = iss[ch][k] / 7; if (!(perDay > 0) || !stock) continue;
      const days = stock / perDay;
      out.push({ ch, key: `${ch}:${k}`, name, stock, perDay: Math.round(perDay * 10) / 10, days: Math.round(days * 10) / 10, endsOn: isoAdd(last, Math.floor(days)) });
    }
  }
  return out;
}
