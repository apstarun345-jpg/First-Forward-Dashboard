// 💾 v3.125.859 — gviz cache disk file, without unzipping.
// The old save wrote every entry as `{ b: e.body }`. For a packed entry `body` is a getter that gunzips the WHOLE answer, and it was
// called twice per entry (type check + stringify), then JSON.stringify made a third, escaped copy. Big answers (EIR / StockDataa /
// GV Master full reads) are tens of MB raw, so one save every 10 min pushed memory past 512 MB (Render out-of-memory restart, 12 Dec).
// Now the gzip bytes already in memory are written as base64 (the same way the Sheet snapshot does it), and read back with no
// re-compress. Small unpacked entries (plain string body) are still written as `b`.

/** One NDJSON line for a cache entry, or '' when the entry should not be saved. Never touches a packed entry's `body` getter. */
export function cacheEntryLine(url, e, now = Date.now(), maxAgeMs = Infinity) {
  if (!url || !e || !(e.status >= 200 && e.status < 300) || !(now - e.at <= maxAgeMs)) return '';
  if (e.gz && typeof e.gz.length === 'number') {
    return `${JSON.stringify({ u: url, at: e.at, s: e.status, v: e.ver || '', t: e.etag || '', r: e.rawLen || 0, g: (Buffer.isBuffer(e.gz) ? e.gz : Buffer.from(e.gz)).toString('base64') })}\n`;
  }
  const own = Object.getOwnPropertyDescriptor(e, 'body');   // plain object only — never call a getter here
  if (!own || typeof own.value !== 'string') return '';
  return `${JSON.stringify({ u: url, at: e.at, s: e.status, v: e.ver || '', b: own.value })}\n`;
}

/** Parses one saved line. Returns { url, gz: { at, status, ver, etag, rawLen, gz } } for packed entries,
 *  { url, plain: { at, body, status, ver } } for plain ones, or null when the line is bad or too old. */
export function cacheEntryFromLine(line, now = Date.now(), maxAgeMs = Infinity) {
  if (!line) return null;
  let o; try { o = JSON.parse(line); } catch { return null; }
  if (!o || !o.u || !(now - o.at <= maxAgeMs)) return null;
  if (typeof o.g === 'string' && o.g) {
    const gz = Buffer.from(o.g, 'base64');
    if (!gz.length) return null;
    return { url: o.u, gz: { at: o.at, status: o.s || 200, ver: o.v || '', etag: o.t || '', rawLen: o.r || 0, gz } };
  }
  if (typeof o.b === 'string') return { url: o.u, plain: { at: o.at, body: o.b, status: o.s || 200, ver: o.v || '' } };
  return null;
}
