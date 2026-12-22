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
