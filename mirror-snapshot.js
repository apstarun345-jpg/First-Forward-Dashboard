// 💾 16 Dec — saved FF instant copies (EIR, StockDataa). A copy lives only in memory, so every restart or deploy threw it
// away (16 Dec: 13 deploys + restarts, and the EIR copy takes ~19 min to build), so the copies were almost never ready.
// A finished copy is now packed small (each column's codes as 2- or 4-byte numbers, gzip) and saved to the Google Sheet
// storage; after a restart it is unpacked in seconds — but only when the sheet version still matches the saved one.
import zlib from 'node:zlib';

const gz = (buf) => new Promise((ok, bad) => zlib.gzip(buf, (e, b) => (e ? bad(e) : ok(b))));
const gunz = (buf) => new Promise((ok, bad) => zlib.gunzip(buf, (e, b) => (e ? bad(e) : ok(b))));
const pause = () => new Promise((r) => setImmediate(r));

export const COPY_SNAP_VERSION = 1;
export const COPY_SNAP_MAX_BYTES = 11.5e6;   // same limit as the other Sheet snapshots (the durable store's 12 MB record)

/**
 * copy: { n, headers, sig, at, ms, cols: { [index]: { type, label, dict, codes } } } (from mirror.snapshot()).
 * opts.goOn() → false stops (memory); opts.maxBytes.
 * → { ok: true, bytes, obj } | { ok: false, why }
 */
export async function packCopy(copy, opts = {}) {
  if (!copy || !copy.cols || !(copy.n >= 0)) return { ok: false, why: 'no copy' };
  const max = Number(opts.maxBytes) || COPY_SNAP_MAX_BYTES;
  const cols = {}; let bytes = 0;
  for (const [idx, k] of Object.entries(copy.cols)) {
    if (opts.goOn && !opts.goOn()) return { ok: false, why: 'memory high' };
    const w = k.dict.length > 65536 ? 4 : 2;
    const arr = w === 4 ? Uint32Array.from(k.codes) : Uint16Array.from(k.codes);
    const c = (await gz(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength))).toString('base64');
    const d = (await gz(Buffer.from(JSON.stringify(k.dict)))).toString('base64');
    bytes += c.length + d.length;
    if (bytes > max) return { ok: false, why: `too large (over ${Math.round(max / 1048576)} MB)` };
    cols[idx] = { t: k.type, l: k.label || '', w, len: k.codes.length, c, d };
    await pause();
  }
  return { ok: true, bytes, obj: { v: COPY_SNAP_VERSION, n: copy.n, headers: copy.headers || 1, sig: copy.sig || '', at: copy.at || 0, ms: copy.ms || 0, cols } };
}

/** obj from packCopy → copy (same shape as mirror.snapshot()), or throws when anything does not add up. */
export async function unpackCopy(obj, opts = {}) {
  if (!obj || obj.v !== COPY_SNAP_VERSION || !obj.cols || typeof obj.cols !== 'object') throw new Error('not a saved copy');
  const n = Number(obj.n);
  if (!Number.isInteger(n) || n < 0) throw new Error('bad row count');
  const cols = {};
  for (const [idx, p] of Object.entries(obj.cols)) {
    if (opts.goOn && !opts.goOn()) throw new Error('memory high');
    if (!/^\d+$/.test(idx) || !p || (p.w !== 2 && p.w !== 4) || p.len !== n) throw new Error(`column ${idx} does not match`);
    const raw = await gunz(Buffer.from(p.c, 'base64'));
    if (raw.byteLength !== n * p.w) throw new Error(`column ${idx} size`);
    const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    const codes = Uint32Array.from(p.w === 4 ? new Uint32Array(ab) : new Uint16Array(ab));
    const dict = JSON.parse((await gunz(Buffer.from(p.d, 'base64'))).toString('utf8'));
    if (!Array.isArray(dict) || dict[0] !== null) throw new Error(`column ${idx} values`);
    for (let r = 0; r < n; r++) if (codes[r] >= dict.length) throw new Error(`column ${idx} code`);
    cols[idx] = { type: p.t, label: p.l || '', dict, codes };
    await pause();
  }
  if (!Object.keys(cols).length) throw new Error('no columns');
  return { n, headers: obj.headers || 1, sig: obj.sig || '', at: Number(obj.at) || 0, ms: Number(obj.ms) || 0, cols };
}
