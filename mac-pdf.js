// v3.125.1011 — a small PDF writer for the morning report on the admin's Mac (no dependencies): text, boxes and tables with the
// built-in Helvetica font. Plain English letters only; anything else is written as "?".
const W = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const plain = (s) => String(s == null ? '' : s).replace(/[–—]/g, '-').replace(/[·•]/g, '-').replace(/₹\s?/g, 'Rs ').replace(/[^\x20-\x7e]/g, '?');
export const textWidth = (s, size, bold) => { let w = 0; for (const c of plain(s)) w += W[c.charCodeAt(0) - 32] || 556; return (w / 1000) * size * (bold ? 1.06 : 1); };
export function fit(s, size, bold, max) { let t = plain(s); if (textWidth(t, size, bold) <= max) return t; while (t.length > 1 && textWidth(`${t}...`, size, bold) > max) t = t.slice(0, -1); return `${t.trimEnd()}...`; }
const rgb = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
/** One A4 page. y is measured from the top, in points (595 × 842). */
export function createPage() {
  const H = 842, ops = [];
  const api = {
    rect(x, y, w, h, fill) { ops.push(`${rgb(fill)} rg ${x.toFixed(1)} ${(H - y - h).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`); return api; },
    text(s, x, y, { size = 9, bold = false, color = '#0f172a', right = false, max = 0 } = {}) {
      const t = max ? fit(s, size, bold, max) : plain(s), at = right ? x - textWidth(t, size, bold) : x;
      ops.push(`BT /${bold ? 'B' : 'R'} ${size} Tf ${rgb(color)} rg ${at.toFixed(1)} ${(H - y).toFixed(1)} Td (${t.replace(/[\\()]/g, '\\$&')}) Tj ET`); return api;
    },
    /** cols: [{ h, w, right }] · rows: [[...]] (row.bold, row.back) → y below the table */
    table(x, y, width, cols, rows, { head = '#0b1a3d', rh = 15, size = 8.5 } = {}) {
      const tot = cols.reduce((n, c) => n + c.w, 0), xs = []; let at = x; for (const c of cols) { xs.push([at, (width * c.w) / tot]); at += (width * c.w) / tot; }
      const line = (vals, yy, o) => vals.forEach((v, i) => { const [cx, cw] = xs[i]; api.text(v, cols[i].right ? cx + cw - 5 : cx + 5, yy + rh - 4.6, { size, right: cols[i].right, max: cw - 8, ...o }); });
      api.rect(x, y, width, rh, head); line(cols.map((c) => c.h), y, { bold: true, color: '#ffffff' }); y += rh;
      rows.forEach((r, i) => { api.rect(x, y, width, rh, r.back || (i % 2 ? '#eef4fb' : '#ffffff')); line(r, y, { bold: !!r.bold, color: r.color || '#0f172a' }); y += rh; });
      return y;
    },
    build() {
      const body = Buffer.from(ops.join('\n'), 'latin1'), font = (n) => `<< /Type /Font /Subtype /Type1 /BaseFont /${n} /Encoding /WinAnsiEncoding >>`;
      const obj = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /R 5 0 R /B 6 0 R >> >> /Contents 4 0 R >>', `<< /Length ${body.length} >>\nstream\n${body.toString('latin1')}\nendstream`, font('Helvetica'), font('Helvetica-Bold')];
      let out = '%PDF-1.4\n'; const pos = [];
      obj.forEach((o, i) => { pos.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
      const start = out.length; out += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
      return Buffer.from(out, 'latin1');
    }
  };
  return api;
}
