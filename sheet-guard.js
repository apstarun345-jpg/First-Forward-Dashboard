// 🛡️ v3.125.1065 — Sheet Guard: every sheet the site lives on is looked at all day, and the robot tells when something is wrong.
// It only reads: nothing is ever written to a sheet from here. Rules are plain functions (tested in dev/sheet-guard.test.js);
// createGuard() runs the checks, remembers when a trouble began and makes the robot's news (English on screen, Hindi spoken).

const DAY = 864e5, IST = 5.5 * 3600e3;
export const dayKey = (ms) => new Date(ms + IST).toISOString().slice(0, 10);
export const istHour = (ms) => { const d = new Date(ms + IST); return d.getUTCHours() + d.getUTCMinutes() / 60; };
const gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY), fmt = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const nice = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}` : '');
const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------- courier sheets
/** "03.12.2026", "12-12-2026", "28-12-26", "1711.2026", "2026-12-03", "3/11/26" → 2026-12-03; '' when it is no date */
export function dateOf(v) {
  const s = clean(v); let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s), y, mo, d;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]]; else if ((m = /^(\d{1,2})[./\-\s]*(\d{2}|\d(?=[./\-\s]))[./\-\s]+(\d{4}|\d{2})$/.exec(s))) [d, mo, y] = [+m[1], +m[2], +m[3]]; else return '';
  if (y < 100) y += 2000; const t = new Date(Date.UTC(y, mo - 1, d)); return mo >= 1 && mo <= 12 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : '';
}
export const STATUS = { delivered: 'Delivered', out: 'Out for delivery', way: 'On the way', back: 'Coming back', cancelled: 'Cancelled', none: 'No status yet', odd: 'Status not clear' };
export function statusOf(v) {
  const s = clean(v).toLowerCase(); if (!s) return 'none'; if (/\brto\b|return|wapas/.test(s)) return 'back'; if (/cancel/.test(s)) return 'cancelled'; if (/un ?deliver|not deliver|fail/.test(s)) return 'out';
  if (/ofd|out ?for/.test(s)) return 'out'; if (/deliv|dilev|delev/.test(s)) return 'delivered'; if (/in ?-?tra?n?s|intr|ship|transit|pick|book|dispatch|reach|way/.test(s)) return 'way'; return 'odd';
}
const mobileOf = (v) => { const s = String(v == null ? '' : v).replace(/\D/g, '').replace(/^(0|91)(?=\d{10}$)/, ''); return /^[5-9]\d{9}$/.test(s) ? s : ''; }, pinOf = (v) => { const s = clean(v).replace(/\s/g, ''); return /^[1-9]\d{5}$/.test(s) ? s : ''; };
/** One month tab → rows. Mobile and pincode are found by what stands in a column, not by its (partly wrong) heading. */
export function parseCourier(values, { sheet = '', ym = '' } = {}) {
  const V = (values || []).map((r) => (r || []).map(clean)), hi = V.findIndex((r) => r.some((x) => /^awb/i.test(x)) && r.some((x) => /status/i.test(x))); if (hi < 0) return { ok: false, rows: [] };
  const H = V[hi].map((x) => x.toUpperCase()), at = (re) => H.findIndex((x) => re.test(x)), c = { date: at(/^DATE/), awb: at(/^AWB/), status: at(/STATUS/), name: at(/^NAME/), courier: at(/COURIER/), place: at(/PLACE|TO ADD|ADDRESS|CITY/) };
  const body = V.slice(hi + 1).map((r, i) => [r, hi + 2 + i]).filter(([r]) => r[c.awb] || r[c.name]), most = (f, not) => { let b = -1, n = 0; for (let i = 0; i < H.length; i++) { if (i === c.awb || i === not) continue; const k = body.reduce((s, [r]) => s + (f(r[i]) ? 1 : 0), 0); if (k > n) { n = k; b = i; } } return b; };
  c.mobile = most(mobileOf, -1); c.pin = most(pinOf, c.mobile);
  return { ok: true, rows: body.map(([r, n]) => { const g = (k) => (c[k] >= 0 ? r[c[k]] || '' : ''), raw = g('courier'); return { sheet, row: n, date: dateOf(g('date')), dateRaw: g('date'), awb: g('awb').toUpperCase().replace(/\s/g, ''), name: g('name'), place: g('place'), pin: pinOf(g('pin')), pinRaw: g('pin'), mobile: mobileOf(g('mobile')), mobileRaw: g('mobile'), courier: /dtdc|ddtc/i.test(raw) ? 'DTDC' : /^de.*l.*v|^dehl/i.test(raw) ? 'Delhivery' : /post/i.test(raw) ? 'India Post' : /maruti/i.test(raw) ? 'Shree Maruti' : raw, status: statusOf(g('status')), statusRaw: g('status'), ym }; }) };
}
export const LATE = 5, OUT_LATE = 2, NONE_LATE = 2;
/** What is wrong with a parcel, for today (YYYY-MM-DD): [{ k, t }], the weightiest first */
export function troubles(r, today) {
  const out = [], age = r.date ? gap(r.date, today) : null, d = (n) => `${n} day${n === 1 ? '' : 's'}`;
  if (r.status === 'back') out.push({ k: 'back', t: 'Coming back to the office' }); if (r.status === 'odd') out.push({ k: 'odd', t: `The status is not clear: “${r.statusRaw.slice(0, 30)}”` });
  if (age != null) { if (r.status === 'way' && age >= LATE) out.push({ k: 'late', t: `On the way for ${d(age)}` }); if (r.status === 'out' && age >= LATE) out.push({ k: 'late', t: `Out for delivery, sent ${d(age)} ago` }); if (r.status === 'none' && age >= NONE_LATE) out.push({ k: 'none', t: `No status for ${d(age)}` }); }
  if (!r.awb) out.push({ k: 'awb', t: 'No tracking number' }); if (!r.date) out.push({ k: 'date', t: `The date is not readable: “${r.dateRaw}”` }); else if (age < -1) out.push({ k: 'date', t: 'The date is in the future' }); else if (r.ym && r.date.slice(0, 7) !== r.ym) out.push({ k: 'date', t: `The date is not of this month: ${r.dateRaw}` });
  if (r.status !== 'delivered' && r.status !== 'cancelled') { if (!r.mobile) out.push({ k: 'mobile', t: r.mobileRaw ? 'The mobile number is not right' : 'No mobile number' }); if (!r.pin) out.push({ k: 'pin', t: r.pinRaw ? 'The pincode is not right' : 'No pincode' }); }
  return out;
}
/** A courier sheet in numbers. rows of this and the month before; only open parcels of the older month count as trouble. */
export function courierState(rows, today) {
  const ym = today.slice(0, 7), cur = rows.filter((r) => r.ym === ym), seen = new Map(), list = []; for (const r of rows) if (r.awb) seen.set(r.awb, (seen.get(r.awb) || 0) + 1);
  for (const r of rows) { const t = troubles(r, today).filter((x) => r.ym === ym || /^(late|none|odd)$/.test(x.k)); if (r.awb && seen.get(r.awb) > 1 && r.ym === ym) t.push({ k: 'twice', t: 'The tracking number stands twice' }); r.t = t; if (t.length) list.push(r); }
  const n = (k) => cur.filter((r) => r.status === k).length, last = rows.map((r) => r.date).filter((d) => d && d <= today).sort().pop() || '', T = (k) => list.filter((r) => r.t.some((x) => x.k === k)).length;
  return { total: cur.length, delivered: n('delivered'), out: n('out'), way: n('way'), back: n('back'), none: n('none'), cancelled: n('cancelled'), odd: n('odd'), last, lastN: rows.filter((r) => r.date === last).length, late: T('late'), noStatus: T('none'), wrong: list.filter((r) => r.t.some((x) => /^(odd|awb|date|twice)$/.test(x.k))).length, address: list.filter((r) => r.t.some((x) => /^(mobile|pin)$/.test(x.k))).length, trouble: list.length };
}
/** Parcels sent on the site that stand in no courier sheet yet. A parcel fits by mobile, or by pincode and first name. */
export function missingParcels(requests, rows, now) {
  const byMob = new Map(), byPin = new Map(), first = (s) => clean(s).toUpperCase().replace(/[^A-Z ]/g, '').split(' ').find((w) => w.length > 2) || '', add = (m, k, r) => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(r); };
  for (const r of rows) { add(byMob, r.mobile, r); if (r.pin && first(r.name)) add(byPin, `${r.pin}|${first(r.name)}`, r); }
  const out = []; for (const q of requests || []) {
    const at = Date.parse(q.dispatchedAt || ''); if (q.status !== 'dispatched' || !at || now - at < 2 * DAY || now - at > 14 * DAY) continue; const a = q.agent || {}, from = dayKey(at - 3 * DAY), hit = [...(byMob.get(mobileOf(a.mobile)) || []), ...(byPin.get(`${pinOf(a.pincode)}|${first(a.name)}`) || [])].some((r) => !r.date || r.date >= from);
    if (!hit && !/hand|self|office/i.test(q.courier || '')) out.push({ id: q.id, no: q.no || '', name: clean(a.name), mobile: mobileOf(a.mobile), pin: pinOf(a.pincode), at: dayKey(at), courier: clean(q.courier) });
  } return out;
}
/** v3.125.1066 — the parcel(s) of every tag request, looked up in both courier sheets: Map(id → view).
 *  A number the admin typed counts first; then the agent's mobile number; first name and pincode only when the sheet row has no
 *  mobile number. A parcel is never older than its request, and goes to the request whose dispatch day is the nearest.
 *  view: { s: status | 'missing', l, t (tone), c courier, a tracking number, d sent, pl place, by, sh sheet, x: [other parcels] } */
export function matchParcels(requests, rows, now) {
  const first = (v) => clean(v).toUpperCase().replace(/[^A-Z ]/g, '').split(' ').find((w) => w.length > 2) || '', key = (a) => { const p = pinOf(a && a.pincode), n = first(a && a.name); return p && n ? `${p}|${n}` : ''; }, today = dayKey(now), out = new Map();
  const byMob = new Map(), byPin = new Map(), byAwb = new Map(), owners = new Map(), add = (m, k, r) => { if (k) { if (!m.has(k)) m.set(k, []); m.get(k).push(r); } };
  for (const r of rows || []) { if (r.status === 'cancelled') continue; add(byAwb, r.awb, r); if (!r.date || !r.awb) continue; if (r.mobile) add(byMob, r.mobile, r); else if (r.pin && first(r.name)) add(byPin, `${r.pin}|${first(r.name)}`, r); }
  const Q = (requests || []).filter((q) => q && q.id && (q.status === 'dispatched' || q.status === 'approved')); for (const q of requests || []) { const k = key(q && q.agent); if (k) { if (!owners.has(k)) owners.set(k, new Set()); owners.get(k).add(mobileOf(q.agent.mobile) || clean(q.agent.name).toUpperCase()); } }
  const pairs = [], used = new Map(), got = new Map(), take = (q, r, by) => { got.set(q.id, { r, by }); if (!used.has(r)) used.set(r, q.id); };
  for (const q of Q) {
    const no = clean(q.trackingNo).toUpperCase().replace(/\s/g, ''); if (no) { const r = (byAwb.get(no) || [])[0]; if (r) take(q, r, 'hand'); else out.set(q.id, { s: 'none', l: STATUS.none, t: 'gray', c: clean(q.courier), a: no, d: '', pl: '', by: 'hand', sh: '', x: [] }); continue; }
    const asked = Date.parse(q.at || ''), sent = Date.parse(q.dispatchedAt || q.approvedAt || q.at || ''); if (!asked || !sent) continue; const from = dayKey(asked), day = dayKey(sent), till = dayKey(sent + (q.dispatchedAt ? 7 : 12) * DAY), k = key(q.agent);
    const L = [...(byMob.get(mobileOf(q.agent && q.agent.mobile)) || []).map((r) => [r, 'mobile']), ...(k && owners.get(k).size === 1 ? byPin.get(k) || [] : []).map((r) => [r, 'name'])];
    for (const [r, by] of L) if (r.date >= from && r.date <= till) { const far = Math.abs(gap(day, r.date)); pairs.push({ q, r, by, far, w: far + (q.courier && r.courier && q.courier.toLowerCase() !== r.courier.toLowerCase() ? 0.4 : 0) + (by === 'name' ? 0.2 : 0) }); }
  }
  pairs.sort((a, b) => a.w - b.w || (a.r.date < b.r.date ? 1 : -1)); for (const x of pairs) if (!got.has(x.q.id) && !used.has(x.r)) take(x.q, x.r, x.by);
  for (const x of pairs) if (!got.has(x.q.id) && x.far <= 2) take(x.q, x.r, x.by);   // two requests that went in one parcel
  const view = (r, by) => { const age = r.date ? gap(r.date, today) : 0, stuck = (r.status === 'way' || r.status === 'out') && age >= LATE; return { s: stuck ? 'stuck' : r.status, l: stuck ? `Stuck for ${age} days` : r.status === 'back' ? 'Returned' : STATUS[r.status] || STATUS.odd, t: stuck || r.status === 'back' ? 'red' : r.status === 'delivered' ? 'green' : r.status === 'none' || r.status === 'odd' ? 'gray' : 'blue', c: r.courier || (r.sheet === 'dtdc' ? 'DTDC' : 'Trackon'), a: r.awb, d: r.date, pl: r.place, by, sh: r.sheet === 'dtdc' ? 'DTDC' : 'Trackon' }; };
  for (const [id, { r, by }] of got) { const more = by === 'hand' ? [] : [...new Set(pairs.filter((x) => x.q.id === id && x.r !== r && x.r.date === r.date && !used.has(x.r)).map((x) => x.r))]; out.set(id, { ...view(r, by), x: more.map((m) => view(m, by)) }); }
  for (const q of Q) { if (out.has(q.id) || q.status !== 'dispatched' || /hand|self|office|\bbus\b/i.test(q.courier || '')) continue; const at = Date.parse(q.dispatchedAt || q.approvedAt || q.at || ''); if (at && now - at < 14 * DAY) out.set(q.id, { s: 'missing', l: 'Not in the courier sheet yet', t: 'amber', c: clean(q.courier), a: '', d: '', pl: '', by: '', sh: '', x: [] }); }
  return out;
}
/** Names a month tab may have: "DEC 2026", "oct 2026", "Dec 26", "December 2026" … */
export function tabNames(ym) { const [y, m] = ym.split('-').map(Number), out = []; for (const w of [MON[m - 1], FULL[m - 1], ...(m === 9 ? ['Sept'] : [])]) for (const yy of [String(y), String(y).slice(2)]) for (const f of [w.toUpperCase(), w, w.toLowerCase()]) for (const sep of [' ', '-']) out.push(`${f}${sep}${yy}`); return [...new Set(out)]; }
export const prevYm = (ym) => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };

// ---------------------------------------------------------------- the other sheets
const ok = (last, note = '') => ({ state: 'ok', last, note }), watch = (last, note, code) => ({ state: 'watch', last, note, code }), bad = (last, note, code) => ({ state: 'bad', last, note, code });
/** Issuance by day: [{ d, n }]. due: the hour from which a day `lag` days back must be there. */
export function dayRule(days, now, { lag = 1, due = 14, what = 'report' } = {}) {
  const L = (days || []).filter((x) => x.d && x.n > 0).sort((a, b) => (a.d < b.d ? -1 : 1)), last = L[L.length - 1], today = dayKey(now); if (!last) return bad('', `No ${what} at all`, 'empty');
  const want = dayKey(now - (istHour(now) >= due ? lag : lag + 1) * DAY), when = `up to ${nice(last.d)}`; if (last.d < want) { const n = gap(last.d, today); return bad(when, `The ${what} of ${nice(want)} has not come. Last one: ${nice(last.d)}`, 'late', n); }
  // a sudden fall: a finished day against the same weekday and the days before
  const done = last.d < today ? last : L[L.length - 2]; if (done) { const before = L.filter((x) => x.d < done.d && gap(x.d, done.d) <= 21), same = before.filter((x) => gap(x.d, done.d) % 7 === 0).map((x) => x.n), all = before.map((x) => x.n).sort((a, b) => a - b), mid = all[Math.floor(all.length / 2)] || 0, base = Math.min(mid, same.length ? same.reduce((a, b) => a + b, 0) / same.length : mid); if (all.length >= 7 && base >= 20 && done.n < base * 0.45) return watch(when, `Only ${fmt(done.n)} tags on ${nice(done.d)}, usually about ${fmt(base)}`, 'fall'); }
  return ok(when, `${fmt(last.n)} tags on ${nice(last.d)}`);
}
/** A sheet that is imported every morning. at: time of the last import (ms) */
export function importRule(at, now, { due = 11 } = {}) {
  if (!at) return { state: 'wait', last: '', note: 'The time of the last import is not known yet' }; const d = dayKey(at), today = dayKey(now), t = new Date(at + IST).toISOString().slice(11, 16), when = d === today ? `today ${t}` : `${nice(d)} ${t}`;
  if (d === today || (d === dayKey(now - DAY) && istHour(now) < due)) return ok(when); return bad(when, `Not updated today. Last import: ${when}`, 'late');
}
/** A number of rows that must not fall suddenly */
export function dropRule(n, before, name = 'rows') { if (!before || n >= before * 0.75) return null; return n ? bad('', `Only ${fmt(n)} ${name}, before it was ${fmt(before)}`, 'drop') : bad('', `The sheet is empty, before it had ${fmt(before)} ${name}`, 'empty'); }
/** Agent master: what is not filled in */
export function masterRule(rows) {
  const ids = new Map(), L = (rows || []).filter((r) => r.name || r.id || r.newId); for (const r of L) { const k = clean(r.newId || r.id).toUpperCase(); if (k) ids.set(k, (ids.get(k) || 0) + 1); }
  const twice = [...ids].filter(([, n]) => n > 1).length, noTl = L.filter((r) => !clean(r.tlName)).length, noMob = L.filter((r) => !mobileOf(r.mobile)).length, noId = L.filter((r) => !clean(r.newId || r.id)).length, parts = [twice && `${fmt(twice)} IDs stand twice`, noId && `${fmt(noId)} agents without an ID`, noTl && `${fmt(noTl)} without a TL`, noMob && `${fmt(noMob)} without a mobile number`].filter(Boolean);
  return { n: L.length, twice, noTl, noMob, noId, note: parts.join(' · ') };
}

// ---------------------------------------------------------------- the service
const HI = { eir: 'फ़र्स्ट फ़ॉरवर्ड की ई आई आर शीट', stock: 'स्टॉक डेटा की शीट', gvmaster: 'जी वी मास्टर शीट', gvstock: 'जी वी के स्टॉक का डेटा', tih: 'टैग इन हैंड की शीट', complaints: 'बैंक कंप्लेंट की शीट', chassis: 'चेसिस क्लोज़र की शीट', toll: 'टोल टैग की शीट', master: 'एजेंट मास्टर शीट', requests: 'टैग रिक्वेस्ट की शीट', dispatch: 'डिस्पैच की शीट', payout: 'पेआउट की शीट', trackon: 'ट्रैकऑन कूरियर की शीट', dtdc: 'डी टी डी सी गोकुल नगर की शीट' };
/** The sentence the robot speaks for a trouble */
export function sayOf(key, code, x = {}) {
  const N = HI[key] || 'एक शीट', n = fmt(x.n);
  const S = { late: `बॉस, ${N} आज अपडेट नहीं हुई है। एक बार देख लीजिए।`, empty: `बॉस, ध्यान दीजिए, ${N} खाली दिख रही है।`, drop: `बॉस, ${N} में रोज़ से बहुत कम डेटा आया है। कहीं आधा डेटा तो नहीं चढ़ा?`, fall: `बॉस, ${N} में पिछले दिन के टैग बहुत कम हैं। या तो काम कम हुआ है या डेटा पूरा नहीं आया।`, read: `बॉस, ${N} खुल नहीं रही है। उसकी शेयरिंग एक बार देख लीजिए।`, tab: `बॉस, ${N} में नए महीने का टैब अभी नहीं बना है।`, stuck: `बॉस, ${n} पार्सल पाँच दिन से ज़्यादा से रास्ते में अटके हैं। कूरियर वाले से बात कर लीजिए।`, back: `बॉस, ${n} पार्सल वापस आ रहे हैं।`, nostatus: `बॉस, ${N} में ${n} पार्सल का स्टेटस नहीं लिखा है।`, wrong: `बॉस, ${N} में ${n} जगह गलती है। लिस्ट बोर्ड पर है।`, old: `बॉस, ${N} में कुछ दिन से नई एंट्री नहीं हुई है।`, write: `बॉस, ${N} में लिखा नहीं जा रहा है। मैं कोशिश कर रहा हूँ।`, missing: `बॉस, ${n} पार्सल साइट पर भेजे हुए हैं, पर किसी कूरियर शीट में नहीं मिले।`, unsent: `बॉस, ${n} अप्रूव रिक्वेस्ट शीट में नहीं चढ़ी हैं।`, fixed: `बॉस, ${N} अब ठीक है।` };
  return S[code] || `बॉस, ${N} में एक बात देखनी है।`;
}
/**
 * checks: [{ key, name, group, link, every (ms), run(prev) → { state, last, note, code, n?, count? } | [{…}] }]
 * state: a plain object that survives a restart ({ [key]: { since, code, count, fails } })
 */
export function createGuard({ checks, state = {}, now = () => Date.now(), save = () => {}, onNews = () => {} }) {
  const res = new Map(), at = new Map(), healed = []; let busy = null, done = 0;
  async function one(c) {
    const st = state[c.key] ||= {}; let r; try { r = await c.run(st); st.fails = 0; } catch (e) { st.fails = (st.fails || 0) + 1; const old = res.get(c.key); if (st.fails < 3 && old) { at.set(c.key, now() - (c.every || 0) + 3 * 60e3); return; } r = st.fails < 3 ? { state: 'wait', last: '', note: 'Not read yet, it is tried again by itself' } : { state: 'bad', last: (old && old.last) || '', note: 'The sheet cannot be read. Please check its sharing', code: 'read' }; r.why = clean((e && e.message) || e).slice(0, 160); if (st.fails < 6) at.set(c.key, now() - (c.every || 0) + 3 * 60e3); }
    if (r.count != null && r.state !== 'bad') st.count = r.count; const was = st.code || ''; const code = r.state === 'bad' || r.state === 'watch' ? r.code || 'late' : '';
    if (code !== was) { if (!code && r.state === 'ok' && was && was !== 'read' && !/^(stuck|back|nostatus|wrong|missing|fall)$/.test(was)) { healed.push({ key: c.key, at: now(), name: c.name }); if (healed.length > 8) healed.shift(); } st.code = code; st.since = code ? now() : 0; save(); }
    res.set(c.key, { ...r, key: c.key, name: c.name, group: c.group, link: c.link || '', at: now(), since: st.since || 0 });
  }
  function run({ force = false } = {}) {
    if (busy) return busy; busy = (async () => { for (const c of checks) { if (!force && now() - (at.get(c.key) || 0) < (c.every || 15 * 60e3)) continue; at.set(c.key, now()); await one(c); } done = now(); try { onNews(news()); } catch { /* optional */ } })().finally(() => { busy = null; }); return busy;
  }
  const items = () => checks.map((c) => res.get(c.key) || { key: c.key, name: c.name, group: c.group, link: c.link || '', state: 'wait', last: '', note: 'Being looked at…', at: 0 });
  /** What the robot has to say now; the key holds the day, so a thing is told once a day */
  function news() {
    const day = dayKey(now()), out = []; for (const x of items()) { if (x.state !== 'bad' && x.state !== 'watch') continue; for (const p of [x, ...(x.more || [])]) if (p.code) out.push({ key: `srv:guard:${x.key}:${p.code}:${day}`, title: `🛡️ ${x.name}`, body: p.note, link: '#/sheetGuard', say: sayOf(x.key, p.code, p), prio: x.state === 'bad' }); }
    for (const h of healed) if (now() - h.at < 6 * 3600e3) out.push({ key: `srv:guard:${h.key}:fixed:${day}`, title: `🛡️ ${h.name}`, body: 'This sheet is fine again', link: '#/sheetGuard', say: sayOf(h.key, 'fixed') }); return out;
  }
  return { run, items, news, status: () => ({ at: done, busy: !!busy }) };
}
