// v3.125.1047 — Excel and PDF files made on the server for the Telegram bot. No packages: the Excel writer of the site (xlsx.js) and a small PDF table writer.
import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';

let X = null;
/** sheets: [{ name, header, rows }] → Buffer (.xlsx), coloured like the downloads of the site. */
export async function xlsxFile(sheets) {
  if (!X) { const colLetter = (i) => { let s = '', n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }, window = { FF: { util: { colLetter } } }; vm.runInNewContext(fs.readFileSync(new URL('./xlsx.js', import.meta.url), 'utf8'), { window, Blob, TextEncoder, Uint8Array, Uint32Array, DataView, ArrayBuffer, Date }); X = window.FF.xlsx; }
  return Buffer.from(await X.build(sheets).arrayBuffer());
}

// widths of Helvetica (1/1000 em) for the characters 32…126
const W = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const plain = (t) => String(t == null ? '' : t).replace(/₹\s?/g, 'Rs ').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/·/g, '|').normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/ +/g, ' ').trim();
const wide = (t, size, bold) => { let n = 0; for (let i = 0; i < t.length; i++) n += W[t.charCodeAt(i) - 32] || 556; return n * size / 1000 * (bold ? 1.07 : 1); };
const cut = (t, size, max, bold) => { if (wide(t, size, bold) <= max) return t; let s = t; while (s && wide(`${s}..`, size, bold) > max) s = s.slice(0, -1); return `${s.trimEnd()}..`; };
const pdfStr = (t) => `(${t.replace(/[\\()]/g, '\\$&')})`;
export const grouped = (n) => { const v = Math.round(Number(n) * 100) / 100, [a, b] = Math.abs(v).toString().split('.'), last = a.slice(-3), rest = a.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ','); return `${v < 0 ? '-' : ''}${rest ? `${rest},` : ''}${last}${b ? `.${b.padEnd(2, '0')}` : ''}`; };
/**
 * A table as a PDF. o: { title, sub: [lines], cards: [[label, value]], header, rows, total: row | null }. IDs stay as they are; numbers are grouped the Indian way.
 */
export function pdfFile(o) {
  const H = (o.header || []).map(plain), body = (o.rows || []).map((r) => r.map((v) => (typeof v === 'number' ? grouped(v) : plain(v)))), tot = o.total && (o.rows || []).length ? o.total.map((v) => (typeof v === 'number' ? grouped(v) : plain(v))) : null, num = H.map((_, i) => (o.rows || []).some((r) => typeof r[i] === 'number'));
  const wideTable = H.length > 7, PW = wideTable ? 842 : 595, PH = wideTable ? 595 : 842, M = 28, size = H.length > 11 ? 6.6 : H.length > 8 ? 7.4 : 8.4, rowH = size + 6.6;
  const natural = H.map((h, i) => { let w = wide(h, size, true); for (const r of body.slice(0, 400)) w = Math.max(w, wide(r[i] || '', size)); if (tot) w = Math.max(w, wide(tot[i] || '', size, true)); return Math.min(w, 190) + 9; });
  const room = PW - 2 * M, sum = natural.reduce((a, b) => a + b, 0) || 1; let cw = natural.slice();
  if (sum <= room) cw = natural.map((w) => w * room / sum); else { const shrink = natural.map((w, i) => (num[i] ? 0 : Math.max(0, w - 42))), can = shrink.reduce((a, b) => a + b, 0) || 1, need = sum - room; cw = natural.map((w, i) => w - shrink[i] * Math.min(1, need / can)); const s2 = cw.reduce((a, b) => a + b, 0); if (s2 > room) cw = cw.map((w) => w * room / s2); }
  const pages = []; let c = null, y = 0;
  const text = (t, x, yy, sz, bold, col) => c.push(`BT /${bold ? 'B' : 'R'} ${sz} Tf ${col || '0.07 0.1 0.17'} rg ${x.toFixed(2)} ${yy.toFixed(2)} Td ${pdfStr(t)} Tj ET`), box = (x, yy, w, h, col) => c.push(`${col} rg ${x.toFixed(2)} ${yy.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  const line = (cells, bold, col, bg) => { if (bg) box(M, y - rowH + 1, room, rowH, bg); let x = M; cells.forEach((t, i) => { const s = cut(String(t || ''), size, cw[i] - 6, bold); text(s, num[i] ? x + cw[i] - 3.5 - wide(s, size, bold) : x + 3.5, y - size - 1.6, size, bold, col); x += cw[i]; }); y -= rowH; };
  const page = (first) => { c = []; pages.push(c); y = PH - M; if (first) { box(0, PH - 46, PW, 46, '0.06 0.13 0.3'); text(cut(plain(o.title), 15, PW - 2 * M, true), M, PH - 29, 15, true, '1 1 1'); y = PH - 60; for (const s of o.sub || []) { text(cut(plain(s), 9, room), M, y - 4, 9, false, '0.28 0.33 0.41'); y -= 13; }
      if ((o.cards || []).length) { y -= 4; const n = Math.min(6, o.cards.length), w = (room - (n - 1) * 8) / n; o.cards.slice(0, 6).forEach(([l, v], i) => { const x = M + i * (w + 8); box(x, y - 36, w, 36, '0.93 0.96 1'); text(cut(plain(l), 7.6, w - 12), x + 6, y - 12, 7.6, false, '0.28 0.33 0.41'); text(cut(typeof v === 'number' ? grouped(v) : plain(v), 12, w - 12, true), x + 6, y - 28, 12, true, '0.06 0.13 0.3'); }); y -= 44; } y -= 4; }
    if (H.length) line(H, true, '1 1 1', '0.12 0.23 0.54'); };
  page(true); body.forEach((r, i) => { if (y - rowH < M + 14) page(false); line(r, false, null, i % 2 ? '0.965 0.975 0.99' : ''); }); if (tot) { if (y - rowH < M + 14) page(false); line(tot, true, null, '0.87 0.9 0.95'); } if (!body.length) text('No entries.', M + 4, y - 14, 10, false);
  pages.forEach((p, i) => { c = p; text(`ApnaPayment | ${plain(o.made || '')} | page ${i + 1} of ${pages.length}`, M, 14, 7, false, '0.45 0.5 0.58'); });
  const obj = [], add = (s) => obj.push(Buffer.isBuffer(s) ? s : Buffer.from(s, 'latin1')) , kids = pages.map((_, i) => `${5 + i * 2} 0 R`);
  add('<< /Type /Catalog /Pages 2 0 R >>'); add(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`); add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  pages.forEach((p, i) => { add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`); const z = zlib.deflateSync(Buffer.from(p.join('\n'), 'latin1')); add(Buffer.concat([Buffer.from(`<< /Length ${z.length} /Filter /FlateDecode >>\nstream\n`), z, Buffer.from('\nendstream')])); });
  const out = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')], at = []; let pos = out[0].length; obj.forEach((b, i) => { at.push(pos); const s = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), b, Buffer.from('\nendobj\n')]); out.push(s); pos += s.length; });
  out.push(Buffer.from(`xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF`)); return Buffer.concat(out);
}
