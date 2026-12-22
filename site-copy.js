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
const MORE = ['status', 'total', 'no', 'updatedAt', 'updatedBy', 'approvedAt', 'dispatchedAt', 'adminNote', 'itemReview', 'itemAsked', 'dupOf', 'dupCount', 'editedBy', 'edits', 'sheetSync', 'sheetApprovalSync', 'sheetPartsDone', 'fromCopy'];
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
