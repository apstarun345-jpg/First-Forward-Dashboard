// v3.125.983 — new tag requests made on the admin's own copy of the site (on a Mac) are sent to the live site.
// The sender proves itself with a signature made from the storage secret that both sides have; the secret itself is never sent.
import crypto from 'node:crypto';
export const COPY_PATH = '/api/public/site-copy/tag-requests';
const keyOf = (secret) => Buffer.from(crypto.hkdfSync('sha256', Buffer.from(String(secret)), Buffer.from('first-forward-site-copy'), Buffer.from('tag-requests-v1'), 32));
export const signCopy = (secret, time, body) => crypto.createHmac('sha256', keyOf(secret)).update(`${time}.${body}`).digest('hex');
export function verifyCopy(secret, time, body, sign, now = Date.now()) {
  if (String(secret || '').length < 16 || !/^\d{13}$/.test(String(time)) || Math.abs(now - Number(time)) > 10 * 60e3 || !/^[0-9a-f]{64}$/.test(String(sign))) return false;
  return crypto.timingSafeEqual(Buffer.from(signCopy(secret, time, body), 'hex'), Buffer.from(sign, 'hex'));
}
/** Requests made on the copy have a 5-digit number (the live site gives 4 digits). Each is sent once. */
export const isCopyId = (id) => /^\d{5}$/.test(String(id || ''));
export const toSend = (list, now = Date.now()) => (list || []).filter((r) => r && isCopyId(r.id) && !r.sentToLiveAt && r.status !== 'rejected' && now - (Date.parse(r.at || '') || 0) < 14 * 864e5).slice(0, 20);
/** What the live site needs; no IP address, no submit keys. */
export const forLive = (r) => { const o = {}; for (const k of ['id', 'at', 'batch', 'by', 'byName', 'employee', 'employeeToken', 'agent', 'courier', 'firstBarcode', 'lastBarcode', 'itemName', 'bioQty', 'matQty', 'bioUnits', 'matUnits', 'serialNumber', 'deviceName', 'materialDescription', 'source', 'note', 'rows', 'tls', 'metrics']) if (r[k] !== undefined) o[k] = r[k]; return o; };

// ---- v3.125.985 — live → copy: the copy asks the live site for changes; the live site answers at once when there is one, else after ~20 s ----
export const PULL_PATH = '/api/public/site-copy/changes';
const later = (...v) => v.filter(Boolean).map(String).sort().pop() || '';
/** Moves on every change of a request, also when only its sheet entry was confirmed. */
export const revOf = (r) => later(r && r.updatedAt, r && r.at, r && r.sheetSync && r.sheetSync.at, r && r.sheetApprovalSync && r.sheetApprovalSync.at);
const MORE = ['status', 'total', 'no', 'updatedAt', 'updatedBy', 'approvedAt', 'dispatchedAt', 'adminNote', 'itemReview', 'itemAsked', 'dupOf', 'dupCount', 'editedBy', 'edits', 'sheetSync', 'sheetApprovalSync', 'sheetPartsDone', 'fromCopy', 'submissionId'];
export const forCopy = (r) => { const o = forLive(r); for (const k of MORE) if (r[k] !== undefined) o[k] = r[k]; return o; };
/** Requests changed since `since`, oldest change first. `seen` = "id@rev" that the copy already has. Two minutes overlap: a slow save cannot be missed. */
export function changesFor(list, since, seen, now = Date.now(), max = 40) {
  const t = Date.parse(since || '') || 0, from = new Date(Math.max(now - 45 * 864e5, t ? t - 120e3 : 0)).toISOString(), have = new Set(Array.isArray(seen) ? seen.map(String) : []);
  const all = (list || []).filter((r) => r && r.id && revOf(r) >= from && !have.has(`${r.id}@${revOf(r)}`)).sort((a, b) => (revOf(a) < revOf(b) ? -1 : revOf(a) > revOf(b) ? 1 : 0));
  return { rows: all.slice(0, max), more: all.length > max };
}
const RANK = { pending: 0, approved: 1, dispatched: 2 };
const wrote = (s) => !!(s && s.at && !s.error);
/** live request `x` onto the copy's `mine` → the changed request, or null when the copy's own state stays. A request never moves backwards. */
export function mergeFromLive(mine, x) {
  if (!mine || !x || mine.status === 'rejected' || revOf(x) <= String(mine.liveRev || '')) return null;
  const out = { ...mine, liveRev: revOf(x) };
  const newer = String(x.updatedAt || '') > String(mine.updatedAt || ''), auto = x.updatedBy === 'google-sheet' || x.updatedBy === 'site-copy';
  const onward = x.status === 'rejected' ? mine.status === 'pending' : RANK[x.status] > RANK[mine.status];
  if (newer && (onward || (x.status === mine.status && !auto))) for (const k of ['status', 'rows', 'total', 'updatedAt', 'updatedBy', 'approvedAt', 'dispatchedAt', 'adminNote', 'note', 'courier', 'firstBarcode', 'lastBarcode', 'itemReview', 'itemAsked', 'bioQty', 'matQty', 'bioUnits', 'matUnits', 'serialNumber', 'deviceName', 'materialDescription', 'editedBy', 'edits']) if (x[k] !== undefined) out[k] = x[k];
  if (RANK[out.status] >= 1) {   // the sheet entry was made there → never made again here
    if (wrote(x.sheetSync) && !wrote(mine.sheetSync)) { out.sheetSync = x.sheetSync; delete out.sheetSyncHold; }
    if (wrote(x.sheetApprovalSync) && !wrote(mine.sheetApprovalSync)) out.sheetApprovalSync = x.sheetApprovalSync;
    if (x.sheetPartsDone) out.sheetPartsDone = { ...(mine.sheetPartsDone || {}), ...x.sheetPartsDone };
  }
  return out;
}
export const sheetWritten = (r) => wrote(r && r.sheetSync) || wrote(r && r.sheetApprovalSync);

// ---- v3.125.991 — copy → live: dispatched / rejected by hand on the copy (and an undo of it) ----
const DONE = ['dispatched', 'rejected'], isAuto = (r) => r.updatedBy === 'google-sheet' || r.updatedBy === 'site-copy';
/** What the live site is known to have: "status@updatedAt". */
export const stateKey = (r) => `${r.status}@${r.updatedAt || r.at || ''}`;
/** After a pull: the live site already has this state, nothing to send back. */
export const sameAsLive = (mine, x) => mine.status === x.status && String(x.updatedAt || '') >= String(mine.updatedAt || '');
/** Requests whose state the live site does not have yet, oldest change first. A new request goes over first (toSend). */
export function statesToSend(list, now = Date.now(), max = 20) {
  return (list || []).filter((r) => {
    if (!r || !r.id || !r.status || r.stateSent === stateKey(r) || (isCopyId(r.id) && !r.sentToLiveAt)) return false;
    if (now - (Date.parse(r.updatedAt || r.at || '') || 0) > 45 * 864e5) return false;
    return DONE.includes(r.status) || (DONE.includes(String(r.stateSent || '').split('@')[0]) && !isAuto(r));
  }).sort((a, b) => (String(a.updatedAt || '') < String(b.updatedAt || '') ? -1 : 1)).slice(0, max);
}
export function stateFor(r) {
  const o = { kind: 'state' };
  for (const k of ['id', 'status', 'updatedAt', 'approvedAt', 'dispatchedAt', 'adminNote', 'courier', 'firstBarcode', 'lastBarcode']) if (r[k] !== undefined) o[k] = r[k];
  o.auto = isAuto(r); o.qty = (r.rows || []).map((x) => ({ agentId: x.agentId || '', cls: x.cls || '', approved: Number(x.approved) || 0 }));
  if (wrote(r.sheetSync)) o.sheetSync = r.sheetSync;
  if (wrote(r.sheetApprovalSync)) o.sheetApprovalSync = r.sheetApprovalSync;
  return o;
}
const day = (v, now) => { const t = Date.parse(v || ''); return Number.isFinite(t) && t <= now + 10 * 60e3 ? new Date(Math.min(t, now)).toISOString() : ''; };
/**
 * The copy's state `x` onto the live request `mine`. → { result, next }
 *   applied  changed here · same  nothing to do · kept  changed here by hand later, so this site's state stays
 */
export function mergeState(mine, x, now = Date.now()) {
  const at = day(x && x.updatedAt, now);
  if (!mine || !x || !at || !['pending', ...DONE, 'approved'].includes(x.status)) return { result: 'bad' };
  const newer = at > String(mine.updatedAt || mine.at || '');
  // an undone rejection waits here again; its approval comes with the sheet entry (never a second entry from here)
  const status = x.status === 'approved' && mine.status !== 'dispatched' && mine.status !== 'approved' ? 'pending' : x.status;
  if (status === mine.status && (!newer || x.auto)) return { result: 'same' };
  if (status !== mine.status && !newer && !(isAuto(mine) && DONE.includes(status))) return { result: 'kept' };
  const next = { ...mine, status, updatedBy: 'site-copy', updatedAt: newer ? at : new Date(Date.parse(mine.updatedAt) + 1).toISOString() };
  for (const [k, n] of [['adminNote', 300], ['courier', 40], ['firstBarcode', 40], ['lastBarcode', 40]]) if (typeof x[k] === 'string') next[k] = x[k].slice(0, n);
  for (const k of ['approvedAt', 'dispatchedAt']) { const v = day(x[k], now); if (v && (k === 'approvedAt' ? !mine[k] : status === 'dispatched')) next[k] = v; }
  const q = Array.isArray(x.qty) ? x.qty : [], rows = mine.rows || [];
  if (q.length === rows.length && rows.every((r, i) => q[i] && String(q[i].cls) === String(r.cls || '') && String(q[i].agentId) === String(r.agentId || '') && Number.isInteger(q[i].approved) && q[i].approved >= 0 && q[i].approved <= 100000)) {
    next.rows = rows.map((r, i) => (q[i].approved === (Number(r.approved) || 0) ? r : { ...r, requested: r.requested === undefined ? Number(r.approved) || 0 : r.requested, approved: q[i].approved }));
    if (rows.length) next.total = next.rows.reduce((n, r) => n + (Number(r.approved) || 0), 0);
  }
  for (const k of ['sheetSync', 'sheetApprovalSync']) if (wrote(x[k]) && !wrote(mine[k])) { next[k] = { at: day(x[k].at, now) || at, event: String(x[k].event || 'approved').slice(0, 40), tab: String(x[k].tab || '').slice(0, 80) }; delete next.sheetSyncHold; }
  return { result: 'applied', next };
}

// ---- v3.125.1029 — what users do on the live site → the copy's robot ----
const NEWS = new Set(['activity', 'click', 'search', 'login', 'signup', 'user', 'location', 'settings', 'assist']);
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
/** Notifications for the admin about people, after a time. Tag requests, stock updates and reports are made by the copy itself;
 *  changing the window or tab is no news. */
export function newsFor(items, since, max = 30) {
  const out = [], from = String(since || ''); if (!from) return out;
  for (let i = (items || []).length - 1; i >= 0 && out.length < max; i--) {
    const x = items[i]; if (!x || !x.createdAt) continue; if (String(x.createdAt) <= from) break;
    if (NEWS.has(x.type) && x.routeKey !== 'entityUpdate' && x.audience !== 'users' && !/^🪟/u.test(String(x.title || '')) && !/^user:/.test(String(x.target || ''))) out.push({ id: x.id, type: x.type, title: x.title, body: x.body, meta: x.meta || {}, createdAt: x.createdAt });
  }
  return out.reverse();
}
export function cleanNews(x, now = Date.now()) {
  const t = Date.parse((x && x.createdAt) || ''); if (!x || !NEWS.has(x.type) || !x.id || !Number.isFinite(t) || t > now + 10 * 60e3) return null;
  const meta = {}; for (const [k, v] of Object.entries(x.meta && typeof x.meta === 'object' ? x.meta : {}).slice(0, 20)) if (/^[A-Za-z]{1,30}$/.test(k) && ['string', 'number', 'boolean'].includes(typeof v)) meta[k] = typeof v === 'string' ? v.slice(0, 300) : v;
  // new here now: the robot asks for what came after the last one it told
  return { id: `live-${str(x.id, 60)}`, type: x.type, title: str(x.title, 120), body: str(x.body, 800), target: 'admin', meta: { ...meta, from: 'live' }, liveAt: new Date(t).toISOString(), createdAt: new Date(now - t < 10 * 60e3 ? now : t).toISOString() };
}
