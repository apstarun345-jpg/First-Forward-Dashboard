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
/** v3.125.1092 — new agents (FF and GV): first request → dispatched → delivered → first tag.
 *  New = first tag in the sheets at least 14 days after the sheets start, or a first-ever request in the last 60 days with no tag before it.
 *  rows: robot EIR rows (EIR + GV Master), requests: all tag requests, parcelMap: id → parcel view, seen: awb → [sent, delivered, back]. */
export function newAgentJourney(rows, requests, parcelMap, seen, today, wasOld) {   // wasOld(ch, id, name, day): tags in a month the sheets no longer hold
  const ag = new Map(); let start = '';
  for (const r of rows || []) {
    if (!r || !r.date || r.date >= today) continue;
    if (!start || r.date < start) start = r.date;
    if (r.pseudo || !r.name) continue;
    const k = agentKeyName(r.name); if (!k) continue;
    let a = ag.get(k); if (!a) { a = { name: String(r.name).trim(), tl: r.tl || '', ch: r.ch, days: new Map() }; ag.set(k, a); }
    if (r.tl && !a.tl) a.tl = String(r.tl).trim();
    a.days.set(r.date, (a.days.get(r.date) || 0) + (Number(r.n) || 0));
  }
  if (!start) return { start: '', list: [] };
  const firstOf = (a) => [...a.days.keys()].filter((d) => a.days.get(d) > 0).sort()[0] || '';
  const findAg = (name) => { const k = agentKeyName(name); if (!k) return null; if (ag.has(k)) return ag.get(k); const two = k.split(' ').slice(0, 2).join(' '); if (two.includes(' ')) { const L = [...ag.entries()].filter(([x]) => x.split(' ').slice(0, 2).join(' ') === two); if (L.length === 1) return L[0][1]; } return null; };
  const reqKey = (q) => { const a = (q && q.agent) || {}; return `n:${a.channel === 'gv' ? 'gv' : 'ff'}|${agentKeyName(a.name)}`; };   // one agent may come with and without an ID
  const byAgent = new Map();
  for (const q of requests || []) { if (!q || !q.agent || !q.at || q.status === 'rejected' || q.status === 'cancelled') continue; const k = reqKey(q); if (!byAgent.has(k)) byAgent.set(k, []); byAgent.get(k).push(q); }
  const cut = isoAdd(today, -60), late = isoAdd(start, 14), out = new Map();
  const put = (key, base) => { if (!out.has(key)) out.set(key, base); return out.get(key); };
  // (a) from the requests
  for (const [k, L] of byAgent) {
    L.sort((x, y) => String(x.at).localeCompare(String(y.at)));
    const q = L[0], day = String(q.at).slice(0, 10); if (day < cut) continue;
    const a = findAg(q.agent.name), f = a ? firstOf(a) : '';
    if (f && f < day) continue;                 // sold before the first request: not new
    if (wasOld && wasOld(q.agent.channel === 'gv' ? 'gv' : 'ff', q.agent.agentId || q.agent.id, (a && a.name) || q.agent.name, f || day)) continue;
    put(a ? `a:${agentKeyName(a.name)}` : k, { name: (a && a.name) || String(q.agent.name || '').trim(), id: String((L.find((y) => y.agent.agentId || y.agent.id) || q).agent.agentId || (L.find((y) => y.agent.agentId || y.agent.id) || q).agent.id || ''), ch: q.agent.channel === 'gv' ? 'gv' : (a ? a.ch : 'ff'), tl: (a && a.tl) || q.agent.tl || '', a, reqs: L });
  }
  // (b) from the issuance
  for (const a of ag.values()) { const f = firstOf(a); if (!f || f < late || f < cut || (wasOld && wasOld(a.ch, '', a.name, f))) continue; const key = `a:${agentKeyName(a.name)}`; if (!out.has(key)) { const L = [...byAgent.entries()].find(([k2, R]) => R.some((q) => findAg(q.agent.name) === a)); put(key, { name: a.name, id: L ? String(L[1][0].agent.agentId || L[1][0].agent.id || '') : '', ch: a.ch, tl: a.tl, a, reqs: L ? L[1] : [] }); } }
  const list = [...out.values()].map((x) => {
    const q = x.reqs[0] || null, v = q ? parcelMap.get(q.id) : null, sentDay = (v && v.d) || (q && q.dispatchedAt ? String(q.dispatchedAt).slice(0, 10) : '');
    const sx = v && v.a && seen ? seen[v.a] : null, delDay = sx && sx[1] ? sx[1] : '';
    const f = x.a ? firstOf(x.a) : '', tags = x.a ? [...x.a.days.values()].reduce((m, n) => m + n, 0) : 0;
    const from = delDay || (v && v.s === 'delivered' ? sentDay : '');
    let stage, tone;
    if (f) { stage = 'Selling'; tone = 'ok'; }
    else if (!q) { stage = 'No request yet'; tone = 'gray'; }
    else if (q.status === 'pending') { stage = 'Request waiting for approval'; tone = 'warn'; }
    else if (q.status === 'approved') { stage = 'Approved, not sent yet'; tone = 'warn'; }
    else if (v && v.s === 'back') { stage = 'Parcel coming back'; tone = 'bad'; }
    else if (v && v.s === 'delivered') { const n = from ? gap2(from, today) : null; stage = n != null && n >= 7 ? `Delivered, no tag for ${n} days` : 'Delivered, no tag yet'; tone = n != null && n >= 7 ? 'bad' : 'warn'; }
    else if (v && (v.s === 'way' || v.s === 'out' || v.s === 'stuck')) { stage = v.s === 'stuck' ? 'Parcel stuck on the way' : 'Parcel on the way'; tone = v.s === 'stuck' ? 'bad' : 'warn'; }
    else { stage = 'Sent, not in the courier sheet yet'; tone = 'warn'; }
    return { name: x.name, id: x.id, ch: x.ch, tl: x.tl, reqNo: q ? q.no || '' : '', reqAt: q ? String(q.at).slice(0, 10) : '', reqTags: q ? Number(q.total) || 0 : 0, requests: x.reqs.length,
      sent: sentDay, courier: v ? v.c || '' : (q && q.courier) || '', awb: v ? v.a || '' : (q && q.trackingNo) || '', parcel: v ? v.s : '', delivered: delDay, deliveredKnown: !!delDay || !(v && v.s === 'delivered'),
      firstTag: f, tags, toFirst: f && from ? gap2(from, f) : null, stage, tone };
  });
  const rank = { bad: 0, warn: 1, gray: 2, ok: 3 };
  list.sort((a, b) => rank[a.tone] - rank[b.tone] || String(b.reqAt || b.firstTag).localeCompare(String(a.reqAt || a.firstTag)));
  return { start, list };
}
const gap2 = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
