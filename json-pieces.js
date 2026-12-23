// v3.125.998 — big records (tag requests, address book, notifications: many MB) as JSON WITHOUT one huge string.
// JSON.stringify of the whole record made a string of the full size (twice the bytes as soon as one ₹ or emoji is in it) and every
// save kept several of them alive: +70–126 MB on a 512 MB server, which restarted it (22 and 23 Dec, right after the morning stock).
// Here the text is made in small pieces and goes straight into a Buffer, a hash or a gzip copy. The result is byte for byte
// what JSON.stringify gives.
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const plain = (v) => { if (!v || typeof v !== 'object' || typeof v.toJSON === 'function') return false; if (Array.isArray(v)) return true; const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; };

/** Calls sink(text) with consecutive pieces of JSON.stringify(value). `depth` = how many levels are taken apart. */
export function jsonPieces(value, sink, depth = 4) {
  if (depth <= 0 || !plain(value)) { const s = JSON.stringify(value); sink(s === undefined ? 'null' : s); return; }
  if (Array.isArray(value)) {
    sink('[');
    for (let i = 0; i < value.length; i++) { if (i) sink(','); jsonPieces(value[i], sink, depth - 1); }
    sink(']'); return;
  }
  sink('{');
  let first = true;
  for (const k of Object.keys(value)) {
    const v = value[k], t = typeof v;
    if (v === undefined || t === 'function' || t === 'symbol') continue;
    if (v && t === 'object' && typeof v.toJSON === 'function') { const s = JSON.stringify({ [k]: v }); if (s === '{}') continue; sink((first ? '' : ',') + s.slice(1, -1)); first = false; continue; }
    sink(`${first ? '' : ','}${JSON.stringify(k)}:`); first = false;
    jsonPieces(v, sink, depth - 1);
  }
  sink('}');
}
function joined(value, out, size = 65536) {   // small pieces are joined to ~64 KB before they are passed on
  let part = [], n = 0;
  jsonPieces(value, (s) => { part.push(s); n += s.length; if (n >= size) { out(part.join('')); part = []; n = 0; } });
  if (n) out(part.join(''));
}
export function jsonBuffer(value, sizeHint = 0) {
  let buf = Buffer.allocUnsafeSlow(Math.max(65536, Math.ceil(sizeHint * 1.05))), at = 0;
  joined(value, (s) => {
    const need = at + Buffer.byteLength(s);
    if (need > buf.length) { const next = Buffer.allocUnsafeSlow(Math.ceil(need * 1.3)); buf.copy(next, 0, 0, at); buf = next; }
    at += buf.write(s, at, 'utf8');
  });
  return buf.subarray(0, at);
}
export function jsonHash(value) { const h = crypto.createHash('sha1'); joined(value, (s) => h.update(s)); return h.digest('hex'); }

/** The last saved copy of a record, kept compressed (it is only needed to go back after a failed save). */
export const packSync = (buf) => ({ hash: crypto.createHash('sha1').update(buf).digest('hex'), gz: zlib.gzipSync(buf, { level: 1 }) });
export const pack = (buf) => new Promise((ok, no) => { const hash = crypto.createHash('sha1').update(buf).digest('hex'); zlib.gzip(buf, { level: 1 }, (e, gz) => (e ? no(e) : ok({ hash, gz }))); });
export const unpack = (p) => JSON.parse(zlib.gunzipSync(p.gz).toString('utf8'));
