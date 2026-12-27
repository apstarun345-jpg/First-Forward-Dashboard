// v3.125.1047 — a coloured, centred table as a picture (PNG), drawn on the server without any package. Telegram has no tables and no colours in its text.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { grouped } from './bot-files.js';

let F = null;
function fonts() { if (!F) { const b = zlib.gunzipSync(fs.readFileSync(new URL('./bot-font.bin', import.meta.url))), n = b.readUInt32LE(0); F = { ...JSON.parse(b.subarray(4, 4 + n).toString('utf8')), px: b.subarray(4 + n) }; } return F; }
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)], mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
export const TONE = { blue: '#2563eb', navy: '#1e3a8a', green: '#15803d', teal: '#0f766e', amber: '#b45309', red: '#b91c1c', slate: '#475569', sky: '#0369a1', orange: '#c2410c' };
/** One colour per class; VC12 is pink on the whole site, as the owner chose. */
export const clsTone = (c) => ({ VC4: '#2563eb', 'VC4/VC20': '#2563eb', VC20: '#0f766e', VC5: '#15803d', 'VC5+': '#15803d', VC6: '#a16207', VC7: '#c2410c', VC12: '#db2777', VC15: '#0369a1', VC16: '#b91c1c' }[c] || '#475569');
const clean = (t) => String(t == null ? '' : t).replace(/[\u2018\u2019]/g, "'").normalize('NFC').replace(/[^\x20-\x7e₹·–—…▲▼×•]/gu, '').replace(/\s+/g, ' ').trim(), show = (v) => (typeof v === 'number' ? grouped(v) : clean(v));

class Sheet {
  constructor(w, h) { w = Math.round(w); h = Math.round(h); this.w = w; this.h = h; this.b = Buffer.alloc(w * h * 3, 255); }
  rect(x, y, w, h, c, r = 0) { const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y)), x1 = Math.min(this.w, Math.round(x + w)), y1 = Math.min(this.h, Math.round(y + h)); for (let j = y0; j < y1; j++) { let a = x0, e = x1; if (r) { const d = Math.min(j - y0, y1 - 1 - j); if (d < r) { const k = Math.round(r - Math.sqrt(r * r - (r - d - 0.5) ** 2)); a += k; e -= k; } } for (let i = a, p = (j * this.w + a) * 3; i < e; i++) { this.b[p++] = c[0]; this.b[p++] = c[1]; this.b[p++] = c[2]; } } }
  /** left to right colour change, for the head */
  fade(x, y, w, h, c1, c2) { for (let i = 0; i < w; i += 4) this.rect(x + i, y, Math.min(4, w - i), h, mix(c1, c2, i / w)); }
  text(t, x, y, f, c) { const A = fonts(), S = A[f]; let cx = x; for (const ch of t) { const g = S.g[ch]; if (!g) continue; const [adv, gx, gy, gw, gh, at] = g, X = Math.round(cx) + gx, Y = Math.round(y) + gy; for (let j = 0; j < gh; j++) { const yy = Y + j; if (yy < 0 || yy >= this.h) continue; for (let i = 0; i < gw; i++) { const a = A.px[at + j * gw + i], xx = X + i; if (!a || xx < 0 || xx >= this.w) continue; const p = (yy * this.w + xx) * 3; for (let k = 0; k < 3; k++) this.b[p + k] += Math.round((c[k] - this.b[p + k]) * a / 255); } } cx += adv; } }
  png() { const raw = Buffer.alloc((this.w * 3 + 1) * this.h); for (let j = 0; j < this.h; j++) this.b.copy(raw, j * (this.w * 3 + 1) + 1, j * this.w * 3, (j + 1) * this.w * 3); const chunk = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); o.write(t, 4, 'latin1'); d.copy(o, 8); o.writeUInt32BE(zlib.crc32 ? zlib.crc32(o.subarray(4, 8 + d.length)) : crc(o.subarray(4, 8 + d.length)), 8 + d.length); return o; }, I = Buffer.alloc(13); I.writeUInt32BE(this.w, 0); I.writeUInt32BE(this.h, 4); I[8] = 8; I[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', I), chunk('IDAT', zlib.deflateSync(raw, { level: 5 })), chunk('IEND', Buffer.alloc(0))]); }
}
let T = null; const crc = (b) => { T ||= Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }); let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const wide = (t, f) => { const g = fonts()[f].g; let n = 0; for (const ch of t) n += g[ch] ? g[ch][0] : 0; return n; }, fit = (t, f, max) => { if (wide(t, f) <= max) return t; let s = t; while (s && wide(`${s}…`, f) > max) s = s.slice(0, -1); return `${s.trimEnd()}…`; };
const tall = (f) => fonts()[f].a + fonts()[f].d;

/**
 * p: { title, sub, cards: [[label, value, colour]], cols: [{ t, tone, kind }], rows: [[cell]], total: [cell], foot }
 * A cell is a text, a number or { v, s: small line below, pill: colour, up: colour of the text }. kind: name | total | bar. Everything stands in the middle of its column.
 */
export function picture(p) {
  const M = 26, two = (p.rows || []).some((r) => r.some((c) => c && typeof c === 'object' && c.s)), rowH = two ? 58 : 44, headH = 46, V = (c) => show(c && typeof c === 'object' ? c.v : c), cards = p.cards || [], cardH = cards.length ? 96 : 0, top = 92;
  const need = p.cols.map((c, i) => { let w = wide(clean(c.t), 'b18') + 26; for (const r of p.rows) { const x = r[i]; w = Math.max(w, wide(V(x), c.kind === 'name' || c.kind === 'total' ? 'b22' : 'r22') + (x && x.pill ? 46 : 26), x && x.s ? wide(show(x.s), 'r18') + 26 : 0); } if (p.total) w = Math.max(w, wide(V(p.total[i]), 'b22') + 26); return c.kind === 'bar' ? 240 : Math.min(w, 380); });
  const sum = need.reduce((a, b) => a + b, 0), W = Math.round(Math.max(860, Math.min(1500, sum + 2 * M))), room = W - 2 * M; let cw = need.slice();
  if (sum < room) cw = need.map((w) => w + (room - sum) / need.length); else if (sum > room) { const names = need.map((w, i) => (p.cols[i].kind === 'name' ? Math.max(0, w - 170) : 0)), can = names.reduce((a, b) => a + b, 0), over = sum - room; cw = need.map((w, i) => w - (can ? names[i] * Math.min(1, over / can) : 0)); const s2 = cw.reduce((a, b) => a + b, 0); if (s2 > room) cw = cw.map((w) => w * room / s2); }
  const H = top + (cards.length ? cardH + 18 : 0) + 18 + headH + p.rows.length * rowH + (p.total ? 50 : 0) + 46, s = new Sheet(W, H), white = [255, 255, 255], ink = rgb('#0f172a'), dim = rgb('#64748b');
  s.rect(0, 0, W, H, rgb('#eef4ff')); s.fade(0, 0, W, top, rgb('#0b1f4d'), rgb('#1d4ed8')); s.text(fit(clean(p.title), 'b32', W - 2 * M), M, p.sub ? 14 : 26, 'b32', white); if (p.sub) s.text(fit(clean(p.sub), 'r22', W - 2 * M), M, 54, 'r22', rgb('#bfdbfe'));
  let y = top + 18; if (cards.length) { const g = 14, w = (room - g * (cards.length - 1)) / cards.length; cards.forEach(([l, v, t], i) => { const x = M + i * (w + g), c = rgb(t || TONE.blue); s.rect(x, y, w, cardH, c, 14); const a = fit(clean(l), 'r18', w - 16), b0 = show(v), f = wide(b0, 'b32') <= w - 16 ? 'b32' : 'b22', b = fit(b0, f, w - 16); s.text(a, x + (w - wide(a, 'r18')) / 2, y + 14, 'r18', mix(c, white, 0.86)); s.text(b, x + (w - wide(b, f)) / 2, y + (f === 'b32' ? 42 : 48), f, white); }); y += cardH + 18; }
  const mid = (t, f, x, w, yy, hh, c) => { const a = fit(t, f, w - 10); s.text(a, x + (w - wide(a, f)) / 2, yy + (hh - tall(f)) / 2, f, c); };
  let x = M; p.cols.forEach((c, i) => { s.rect(x, y, cw[i] + 1, headH, rgb(c.tone || TONE.navy)); mid(clean(c.t), 'b18', x, cw[i], y, headH, white); x += cw[i]; }); y += headH;
  const line = rgb('#dbe5f3'), mx = p.cols.map((c, i) => (c.kind === 'bar' ? Math.max(1, ...p.rows.map((r) => Number(r[i]) || 0)) : 1));
  p.rows.forEach((r, ri) => { const bg = ri % 2 ? rgb('#f3f7fd') : white; s.rect(M, y, room, rowH, bg); x = M; p.cols.forEach((c, i) => {
    const q = r[i], o = q && typeof q === 'object' ? q : { v: q }, t = V(q), tone = c.tone ? rgb(c.tone) : null;
    if (c.kind === 'total') s.rect(x, y, cw[i], rowH, mix(white, rgb('#f59e0b'), ri % 2 ? 0.24 : 0.17)); else if (tone && c.kind !== 'name' && c.kind !== 'bar' && c.tone !== TONE.navy) s.rect(x, y, cw[i], rowH, mix(white, tone, ri % 2 ? 0.11 : 0.06));
    if (c.kind === 'bar') s.rect(x + 14, y + rowH / 2 - 9, Math.max(6, (cw[i] - 28) * (Number(o.v) || 0) / mx[i]), 18, tone || rgb(TONE.blue), 8);
    else if (o.pill) { const w = Math.min(cw[i] - 8, wide(t, 'b18') + 28); s.rect(x + (cw[i] - w) / 2, y + rowH / 2 - 16, w, 32, rgb(o.pill), 15); mid(t, 'b18', x, cw[i], y, rowH, white); }
    else { const zero = o.v === 0, f = c.kind === 'name' || c.kind === 'total' ? 'b22' : 'r22', col = o.up ? rgb(o.up) : zero ? rgb('#94a3b8') : ink; if (o.s) { mid(t, f, x, cw[i], y + 4, rowH - 24, col); mid(show(o.s), 'r18', x, cw[i], y + rowH - 27, 22, dim); } else mid(t, f, x, cw[i], y, rowH, col); }
    x += cw[i]; }); s.rect(M, y + rowH - 1, room, 1, line); y += rowH; });
  if (p.total) { s.rect(M, y, room, 50, rgb('#0f2a5f')); x = M; p.cols.forEach((c, i) => { if (c.kind !== 'bar') mid(V(p.total[i]), 'b22', x, cw[i], y, 50, i === p.cols.length - 1 || c.kind === 'total' ? rgb('#fde68a') : white); x += cw[i]; }); y += 50; }
  if (p.foot) mid(clean(p.foot), 'r18', M, room, y + 4, 40, dim); return s.png();
}
/** The same table as plain text in equal columns, when a picture cannot be sent. */
export function textTable(p, max = 3000) {
  const cols = p.cols.map((c, i) => ({ ...c, i })).filter((c) => c.kind !== 'bar'), V = (c) => show(c && typeof c === 'object' ? c.v : c), R = [cols.map((c) => clean(c.t)), ...p.rows.map((r) => cols.map((c) => V(r[c.i]))), ...(p.total ? [cols.map((c) => V(p.total[c.i]))] : [])], W = cols.map((_, i) => Math.min(18, Math.max(...R.map((r) => r[i].length)))), mid = (t, w) => { const s = t.slice(0, w), l = Math.floor((w - s.length) / 2); return ' '.repeat(l) + s + ' '.repeat(w - s.length - l); }, bar = W.map((w) => '-'.repeat(w)).join('+');
  const L = R.map((r) => r.map((t, i) => mid(t, W[i])).join('|')); L.splice(1, 0, bar); if (p.total) L.splice(L.length - 1, 0, bar); let o = ''; for (const l of L) { if (o.length + l.length > max) break; o += `${l.trimEnd()}\n`; } return o.trimEnd();
}
