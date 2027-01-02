/* 🧾 Inventory Reconciliation (v3.125.820) — GV + FF direct agents & TLs: tags in stock by age (1-3 · 3-5 · 5-6 · 6m+).
 *
 *   • Data = the SAME stock-age index the drawers use (/api/inv-recon, /api/stock-age/tags). Nothing new is stored on the server.
 *   • AS-ON DATE: age = as-on date − allocation date. A report downloaded on 10 Dec can be re-opened on 20 Dec with as-on = 10 Dec
 *     and shows the same buckets (tags allocated after 10 Dec are hidden). Every CSV carries Report ID + As-on date.
 *   • Tags that LEFT stock since the report cannot be rebuilt from today's stock — "Compare with an old report" reads the old
 *     CSV / ZIP in the browser (never uploaded) and shows exactly which tags left, aged into the next bucket, or stayed.
 *   • CSV / ZIP are built in the browser (instant, no server memory). ZIP = standard zip, deflate when the browser supports it. */
window.FF = window.FF || {};
FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util;
  const esc = U.esc;
  const fmt = (n) => U.fmt(n);
  const BANDS = [
    { i: 0, l: '< 1 m', long: 'Under 1 month', c: '#64748b' },
    { i: 1, l: '1–3 m', long: '1-3 months', c: '#0d9488' },
    { i: 2, l: '3–5 m', long: '3-5 months', c: '#2563eb' },
    { i: 3, l: '5–6 m', long: '5-6 months', c: '#ea580c' },
    { i: 4, l: '6 m +', long: '6+ months', c: '#dc2626' }
  ];
  const BAND_BY_LONG = new Map(BANDS.map((b) => [b.long, b.i]));
  const GROUPS = [
    { k: 'gvd', ch: 'gv', direct: true, label: 'GV · Direct agents', short: 'GV Direct', file: 'GV Direct' },
    { k: 'gvs', ch: 'gv', direct: true, label: 'GV · Direct via TL setting', short: 'GV Direct (TL setting)', file: 'GV Direct via TL setting' },
    { k: 'gvt', ch: 'gv', direct: false, label: 'GV · TL teams', short: 'GV TL team', file: 'GV TL team' },
    { k: 'ffd', ch: 'ff', direct: true, label: 'FF · Direct agents', short: 'FF Direct', file: 'FF Direct' },
    { k: 'fft', ch: 'ff', direct: false, label: 'FF · TL teams', short: 'FF TL team', file: 'FF TL team' },
    { k: 'ffo', ch: 'ff', direct: true, label: 'Office / master stock (no agent)', short: 'Office stock', file: 'FF Office stock' }
  ];
  const G_BY = Object.fromEntries(GROUPS.map((g) => [g.k, g]));
  const norm = (v) => String(v || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const prettyDate = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${+m[3]} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1]} ${m[1]}` : ''; };
  const safeName = (s) => String(s || 'file').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'file';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------------------------------------------------------------- CSV / ZIP (browser only) ----
  const csvCell = (v) => `"${String(v ?? '').replace(/^(6\d{5})(\d{3})(\d{7})$/, '$1-$2-$3').replace(/"/g, '""')}"`;
  const csvText = (head, rows) => '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
  function parseCsv(text) {
    const t = String(text || '').replace(/^﻿/, '');
    const out = []; let row = [], cur = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (q) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
      if (ch === '"') q = true;
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\n') { row.push(cur.replace(/\r$/, '')); out.push(row); row = []; cur = ''; }
      else cur += ch;
    }
    if (cur || row.length) { row.push(cur.replace(/\r$/, '')); out.push(row); }
    return out;
  }
  let crcTable = null;
  function crc32(bytes) {
    if (!crcTable) { crcTable = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; } }
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  async function deflateRaw(bytes) {
    if (typeof CompressionStream === 'undefined') return null;
    try { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch { return null; }
  }
  async function inflateRaw(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); }
  /** files: [{ name, text }] → zip Blob */
  async function makeZip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    const d = new Date(), dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name), data = f.data || enc.encode(f.text), crc = crc32(data);
      let body = data, method = 0;
      if (!f.store && data.length > 1024) { const z = await deflateRaw(data); if (z && z.length < data.length) { body = z; method = 8; } }
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true); lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, body.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(lh.buffer, name, body);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, method, true); ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, body.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(ch.buffer, name);
      offset += 30 + name.length + body.length;
    }
    const cdSize = central.reduce((a, b) => a + (b.byteLength !== undefined ? b.byteLength : b.length), 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
  }
  /** zip bytes → [{ name, data }] for the entries whose name passes `accept` */
  async function unzipBytes(buf, accept) {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let e = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('This is not a valid ZIP / Excel file.');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
    const dec = new TextDecoder(), out = [];
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = dec.decode(buf.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + xl + cl;
      if (!accept.test(name)) continue;
      const lnl = dv.getUint16(lo + 26, true), lxl = dv.getUint16(lo + 28, true), start = lo + 30 + lnl + lxl;
      let data = buf.subarray(start, start + csize);
      if (method === 8) data = await inflateRaw(data); else if (method !== 0) continue;
      out.push({ name, data });
    }
    return out;
  }
  /** an .xlsx (bytes) → one csv text per sheet, starting at the header row (title rows above it are dropped) */
  async function xlsxToCsv(bytes, name) {
    const ents = await unzipBytes(bytes, /^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/), dec = new TextDecoder(), P = new DOMParser();
    const ss = [], sst = ents.find((x) => x.name === 'xl/sharedStrings.xml');
    if (sst) P.parseFromString(dec.decode(sst.data), 'application/xml').querySelectorAll('si').forEach((si) => ss.push([...si.querySelectorAll('t')].map((t) => t.textContent).join('')));
    const colIx = (ref) => { let n = 0; for (const ch of /^[A-Z]+/.exec(ref)[0]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
    const out = [];
    for (const sh of ents.filter((x) => /worksheets\/sheet\d+\.xml$/.test(x.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      const doc = P.parseFromString(dec.decode(sh.data), 'application/xml'), rows = [];
      doc.querySelectorAll('sheetData > row').forEach((r) => {
        const arr = [];
        r.querySelectorAll('c').forEach((cell) => {
          const v = cell.querySelector('v'), t = cell.getAttribute('t'), ix = colIx(cell.getAttribute('r') || 'A1');
          let val = '';
          if (t === 's' && v) val = ss[Number(v.textContent)] || ''; else if (t === 'inlineStr') val = [...cell.querySelectorAll('t')].map((x) => x.textContent).join(''); else if (v) val = v.textContent;
          arr[ix] = val;
        });
        rows.push(Array.from(arr, (x) => x ?? ''));
      });
      const hi = rows.findIndex((r) => r.filter((x) => String(x).trim()).length >= 5);
      if (hi < 0) continue;
      out.push({ name: `${name}#${out.length + 1}`, text: rows.slice(hi).map((r) => r.map(csvCell).join(',')).join('\r\n') });
    }
    return out;
  }
  /** zip File → [{ name, text }] (.csv entries, and every sheet of an .xlsx entry) */
  async function readZip(file) {
    const ents = await unzipBytes(new Uint8Array(await file.arrayBuffer()), /\.(csv|xlsx)$/i), dec = new TextDecoder(), out = [];
    for (const e of ents) { if (/\.xlsx$/i.test(e.name)) out.push(...await xlsxToCsv(e.data, e.name)); else out.push({ name: e.name, text: dec.decode(e.data) }); }
    return out;
  }

  // ---------------------------------------------------------------- XLSX writer (coloured header + footer, one tab per table) ----
  const X = { title: 1, hNavy: 2, hTeal: 3, hBlue: 4, hOrange: 5, hRed: 6, hGrey: 7, text: 8, num: 9, nTeal: 10, nBlue: 11, nOrange: 12, nRed: 13, fLab: 14, fNum: 15, tint: [16, 17, 18, 19, 20], note: 21 };
  const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const colName = (i) => { let s = '', n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const STYLES_XML = (() => {
    const fonts = ['<font><sz val="11"/><name val="Calibri"/></font>', '<font><b/><sz val="14"/><color rgb="FF0B1D4A"/><name val="Calibri"/></font>', '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>', '<font><b/><sz val="11"/><color rgb="FF0B1D4A"/><name val="Calibri"/></font>', '<font><b/><sz val="11"/><color rgb="FF0D9488"/><name val="Calibri"/></font>', '<font><b/><sz val="11"/><color rgb="FF2563EB"/><name val="Calibri"/></font>', '<font><b/><sz val="11"/><color rgb="FFEA580C"/><name val="Calibri"/></font>', '<font><b/><sz val="11"/><color rgb="FFDC2626"/><name val="Calibri"/></font>', '<font><i/><sz val="10"/><color rgb="FF64748B"/><name val="Calibri"/></font>'];
    const fl = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
    const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', fl('0B1D4A'), fl('0D9488'), fl('2563EB'), fl('EA580C'), fl('DC2626'), fl('64748B'), fl('DBEAFE'), fl('E2E8F0'), fl('CCFBF1'), fl('DBEAFE'), fl('FFEDD5'), fl('FEE2E2')];
    const bd = (l, r, t, b) => `<border><left${l ? ` style="thin"><color rgb="FFE2E8F0"/></left>` : '/>'}<right${r ? ` style="thin"><color rgb="FFE2E8F0"/></right>` : '/>'}<top${t ? ` style="${t}"><color rgb="FF0B1D4A"/></top>` : '/>'}<bottom${b ? ` style="thin"><color rgb="FFE2E8F0"/></bottom>` : '/>'}<diagonal/></border>`;
    const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>', bd(0, 0, 0, 1), '<border><left style="thin"><color rgb="FFFFFFFF"/></left><right style="thin"><color rgb="FFFFFFFF"/></right><top/><bottom/><diagonal/></border>', bd(0, 0, 'medium', 0)];
    const xf = (font, fill, border, num, al) => `<xf numFmtId="${num || 0}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1" applyFill="1" applyBorder="1"${num ? ' applyNumberFormat="1"' : ''}${al ? ` applyAlignment="1"><alignment ${al}/></xf>` : '/>'}`;
    const H = 'horizontal="center" vertical="center" wrapText="1"';
    const xfs = [xf(0, 0, 0), xf(1, 0, 0), xf(2, 2, 2, 0, H), xf(2, 3, 2, 0, H), xf(2, 4, 2, 0, H), xf(2, 5, 2, 0, H), xf(2, 6, 2, 0, H), xf(2, 7, 2, 0, H), xf(0, 0, 1), xf(0, 0, 1, 3, 'horizontal="right"'), xf(4, 0, 1, 3, 'horizontal="right"'), xf(5, 0, 1, 3, 'horizontal="right"'), xf(6, 0, 1, 3, 'horizontal="right"'), xf(7, 0, 1, 3, 'horizontal="right"'), xf(3, 8, 3), xf(3, 8, 3, 3, 'horizontal="right"'), xf(0, 9, 1), xf(0, 10, 1), xf(0, 11, 1), xf(0, 12, 1), xf(0, 13, 1), xf(8, 0, 0)];
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  })();
  /** sheets: [{ name, title, head, hStyle[], cStyle[], tintCol, numCols[], rows, foot[], footStyle, widths[] }] → xlsx bytes */
  async function makeXlsxBytes(sheets) {
    const sst = new Map(), sidx = (s) => { let i = sst.get(s); if (i === undefined) { i = sst.size; sst.set(s, i); } return i; };
    const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    const sheetXml = sheets.map((sh) => {
      const out = []; let r = 0; const nc = sh.head.length, num = new Set(sh.numCols || []);
      const cell = (ci, v, s) => { const ref = colName(ci) + r; if (v === '' || v == null) return `<c r="${ref}" s="${s}"/>`; if (typeof v === 'number') return `<c r="${ref}" s="${s}"><v>${v}</v></c>`; return `<c r="${ref}" s="${s}" t="s"><v>${sidx(String(v))}</v></c>`; };
      if (sh.title) { r++; out.push(`<row r="${r}" ht="24" customHeight="1">${cell(0, sh.title, X.title)}</row>`); }
      r++; const hr = r; out.push(`<row r="${r}" ht="30" customHeight="1">${sh.head.map((h, i) => cell(i, h, (sh.hStyle && sh.hStyle[i]) || X.hNavy)).join('')}</row>`);
      for (const row of sh.rows) {
        r++; const cells = [];
        for (let i = 0; i < nc; i++) {
          let v = row[i], s = (sh.cStyle && sh.cStyle[i]) || X.text;
          if (num.has(i) && v !== '' && v != null) v = Number(v);
          if (sh.tintCol === i) { const t = BAND_BY_LONG.has(v) ? BAND_BY_LONG.get(v) : -1; if (t >= 0) s = X.tint[t]; }
          cells.push(cell(i, v, s));
        }
        out.push(`<row r="${r}">${cells.join('')}</row>`);
      }
      const last = r;
      if (sh.foot) { r++; out.push(`<row r="${r}" ht="22" customHeight="1">${sh.head.map((_, i) => { const v = sh.foot[i]; return cell(i, v, typeof v === 'number' ? X.fNum : X.fLab); }).join('')}</row>`); }
      const cols = sh.head.map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${(sh.widths && sh.widths[i]) || 16}" customWidth="1"/>`).join('');
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet ${NS}><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="${hr}" topLeftCell="A${hr + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${out.join('')}</sheetData>${last > hr ? `<autoFilter ref="A${hr}:${colName(nc - 1)}${last}"/>` : ''}</worksheet>`;
    });
    const sstXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sst.size}" uniqueCount="${sst.size}">${[...sst.keys()].map((s) => `<si><t xml:space="preserve">${xmlEsc(s)}</t></si>`).join('')}</sst>`;
    const n = sheets.length, REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const files = [
      { name: '[Content_Types].xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>` },
      { name: '_rels/.rels', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { name: 'xl/workbook.xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ${NS}><sheets>${sheets.map((s, i) => `<sheet name="${xmlEsc(String(s.name).replace(/[\[\]:*?/\\]/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
      { name: 'xl/_rels/workbook.xml.rels', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${n + 1}" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId${n + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>` },
      { name: 'xl/styles.xml', text: STYLES_XML },
      ...sheetXml.map((x, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, text: x })),
      { name: 'xl/sharedStrings.xml', text: sstXml }
    ];
    return new Uint8Array(await (await makeZip(files)).arrayBuffer());
  }
  const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  // ---------------------------------------------------------------- data ----
  /** server rows → entities { ch, g (group key), key, name, id, tl, b[0..5] } (office / parked stock left out). */
  function classify(ch, rows) {
    const isDirect = (r) => !!(FF.config && FF.config.isDirectAgent && FF.config.isDirectAgent({ tlName: r.tl, name: r.n, agentName: r.n, agentId: r.id }, ch));
    const list = (rows || []).map((r) => ({ ch, key: r.k, raw: r.n, name: r.n || (r.p ? 'No agent (master / BC stock)' : ''), id: r.id || '', tl: r.p ? '' : (r.tl || ''), b: r.b, off: !!r.p, direct: r.p ? true : isDirect(r) }));
    const tlNames = new Set();   // a name that is somebody else's TL is a TL, not a direct agent
    list.forEach((p) => { if (!p.off && !p.direct && p.tl && norm(p.tl) !== norm(p.name)) tlNames.add(norm(p.tl)); });
    list.forEach((p) => { if (!p.off && p.direct && tlNames.has(norm(p.name))) { p.direct = false; p.tl = p.name; } });
    // v3.125.931 — GV: Settings → Direct agents me add kiye TL ke agents alag group 'gvs' (Actual Direct = gvd + gvs).
    const fakeOf = (p) => ch === 'gv' && !p.off && p.direct && !!(FF.config.isGvFakeTl && FF.config.isGvFakeTl({ agentId: p.id, tlName: p.tl }));
    list.forEach((p) => { p.fk = fakeOf(p); p.g = p.off ? 'ffo' : (ch === 'gv' ? 'gv' : 'ff') + (p.fk ? 's' : p.direct ? 'd' : 't'); p.total = p.b.reduce((a, x) => a + x, 0); });
    return list;
  }

  // v3.125.914 — the old-report comparison lives here, not inside render(), so a data refresh / re-render keeps it
  // v3.125.918 — which part of the page shows (stock table / compare / tag check) and the tag-check state, kept across re-renders
  const VIEW = { v: 'stock' };
  // v3.125.925 — agent activity (last issuance from the ledger) + mobile (profile pack), loaded once, kept across re-renders
  const EXTRA = { p: null, last: new Map(), mob: new Map(), alias: new Map(), ready: false, st: 'all' };
  const ST = { act: ['Active', 'act'], in1: ['Inactive this month', 'in1'], in2: ['Inactive 2 months', 'in2'], in3: ['Inactive 3+ months', 'in3'] };
  const nId = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  function extraLoad() {
    if (EXTRA.p) return EXTRA.p;
    EXTRA.p = (async () => {
      try {
        let rows = [];
        try { rows = (await FF.store.need('daily')) || []; } catch { rows = []; }
        if (FF.gv && typeof FF.gv.issuanceRows === 'function') { const g = FF.gv.issuanceRows(); if (Array.isArray(g) && g.length) rows = rows.filter((r) => r.channel !== 'GV Partner').concat(g.map((r) => ({ key: r.key || (r.date ? U.dateKey(r.date) : ''), n: r.n || 1, agentId: r.agentId || '', agentName: r.agentName || '', channel: 'GV Partner' }))); }
        let i = 0;
        for (const r of rows) {
          if (++i % 5000 === 0) await U.breathe();
          const k = String(r.key || '').slice(0, 10); if (!k || !(Number(r.n) > 0 || r.n === undefined)) continue;
          const ch = /gv/i.test(r.channel || '') ? 'gv' : 'ff';
          for (const kk of [r.agentId ? `${ch}|i|${nId(r.agentId)}` : '', r.agentName ? `${ch}|n|${norm(r.agentName)}` : '']) if (kk && !(EXTRA.last.get(kk) >= k)) EXTRA.last.set(kk, k);
        }
      } catch (err) { console.warn('invRecon activity', err); }
      try {
        if (!FF.auth || !FF.auth.can || FF.auth.can('contacts')) {
          const r = await fetch('/api/profile-pack', { credentials: 'same-origin' });
          const j = r.ok ? await r.json() : {};
          (j.addr || []).forEach((a) => { const m = String(a[3] || '').replace(/\D/g, '').slice(-10); if (m.length !== 10) return; if (a[1]) EXTRA.mob.set(`${a[0]}|i|${nId(a[1])}`, m); if (a[2] && !EXTRA.mob.has(`${a[0]}|n|${norm(a[2])}`)) EXTRA.mob.set(`${a[0]}|n|${norm(a[2])}`, m); });
        }
      } catch { /* no mobiles */ }
      // v3.125.926 — Agent master (Sheet4) has a mobile for (nearly) every agent: New ID · Agent ID · Assistant ID → mobile
      try {
        const canMob = !FF.auth || !FF.auth.can || FF.auth.can('contacts');
        {
          const r = await fetch('/api/agent-aliases', { credentials: 'same-origin' });
          const j = r.ok ? await r.json() : {};
          (j.rows || []).forEach((x) => {
            const ids = [x.a, x.b, x.m].filter(Boolean).map(nId); if (ids.length > 1) ids.forEach((id) => EXTRA.alias.set(id, ids));
            const m = String(x.mo || '').replace(/\D/g, '').slice(-10); if (!canMob || m.length !== 10) return;
            for (const ch of ['ff', 'gv']) {
              [x.a, x.b, x.m].forEach((id) => { if (id && !EXTRA.mob.has(`${ch}|i|${nId(id)}`)) EXTRA.mob.set(`${ch}|i|${nId(id)}`, m); });
              if (x.n && !EXTRA.mob.has(`${ch}|n|${norm(x.n)}`)) EXTRA.mob.set(`${ch}|n|${norm(x.n)}`, m);
            }
          });
        }
      } catch { /* Sheet4 not reachable */ }
      EXTRA.ready = true;
    })();
    return EXTRA.p;
  }
  // the stock file and the issuance ledger can carry different IDs for one agent (New ID / Agent ID / Assistant ID in Sheet4): take the latest of all
  const lastOf = (ch, id, name) => {
    let best = '';
    for (const x of (id && EXTRA.alias.get(nId(id))) || (id ? [nId(id)] : [])) { const v = EXTRA.last.get(`${ch}|i|${x}`) || ''; if (v > best) best = v; }
    return best || EXTRA.last.get(`${ch}|n|${norm(name)}`) || '';
  };
  const mobOf = (ch, id, name) => { for (const x of (id && EXTRA.alias.get(nId(id))) || (id ? [nId(id)] : [])) { const v = EXTRA.mob.get(`${ch}|i|${x}`); if (v) return v; } return EXTRA.mob.get(`${ch}|n|${norm(name)}`) || ''; };
  function stOf(last, today) {
    if (!last) return 'in3';
    const mo = (Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7))) - (Number(last.slice(0, 4)) * 12 + Number(last.slice(5, 7)));
    return mo <= 0 ? 'act' : mo === 1 ? 'in1' : mo === 2 ? 'in2' : 'in3';
  }
  const TC = { text: '', res: null, busy: '', err: '', bk: [true, true, true, true, true], st: 'all' };
  /** Saved old reports: on the Mac in its own data folder, elsewhere in this browser. */
  const SAVED = (() => {
    const mac = () => !!FF.isMac || /^(localhost|127\.0\.0\.1)$|\.ts\.net$/.test(location.hostname);
    const db = () => new Promise((ok, no) => { const q = indexedDB.open('ff-recon', 1); q.onupgradeneeded = () => q.result.createObjectStore('reports', { keyPath: 'id' }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
    const tx = async (mode, f) => { const d = await db(); try { return await new Promise((ok, no) => { const t = d.transaction('reports', mode), r = f(t.objectStore('reports')); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error || new Error('not enough space in this browser')); }); } finally { d.close(); } };
    const api = (u, body) => (body ? FF.auth.api(u, 'POST', body) : FF.auth.api(u)), meta = ({ rows, ...m }) => m, sort = (l) => l.sort((a, b) => b.savedAt - a.savedAt);
    return {
      where: () => (mac() ? 'Saved on this Mac' : 'Saved in this browser'),
      list: async () => sort(mac() ? (await api(`/api/inv-recon/saved?t=${Date.now()}`)).list || [] : ((await tx('readonly', (s) => s.getAll())) || []).map(meta)),
      get: async (id) => (mac() ? (await api(`/api/inv-recon/saved?id=${encodeURIComponent(id)}`)).report : tx('readonly', (s) => s.get(id))),
      put: async (d) => { if (mac()) return api('/api/inv-recon/saved', d); try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch { /* optional */ } return tx('readwrite', (s) => s.put(d)); },
      del: async (id) => (mac() ? api('/api/inv-recon/saved', { remove: id }) : tx('readwrite', (s) => s.delete(id)))
    };
  })();
  const CMP = { saved: [], savedP: null, savedErr: '', at: 0, res: null, busy: null, bk: [true, true, true, true, true], scope: null, q: '', sug: false, view: 'tl', open: '' };
  async function render(root) {
    const S = { asOn: istToday(), seg: 'all', view: 'agent', q: '', min: 0, sort: 4, show: 60, ticked: new Set(), grp: { gvd: true, gvs: true, gvt: true, ffd: true, fft: true, ffo: false }, pick: null, fmt: 'xlsx', packSel: 'both', sugOpen: false, sugI: 0, sug: [], bk: { 1: true, 2: true, 3: true, 4: true }, pack: 'one', onlyStock: true, tagList: true, summary: true, data: null, today: istToday(), at: '' };
    root.innerHTML = `<div class="ir-hero"><div class="ir-hero-t"><span class="ir-hero-ico">🧾</span><div><h1>Inventory Reconciliation</h1><p>Tags held by GV and FF agents, grouped by how old they are</p></div></div>
      <div class="ir-hero-a"><label class="ir-asof">As on <input type="date" id="ir-asof" value="${S.asOn}" max="${S.asOn}"></label><button type="button" class="btn" id="ir-today">Today</button><button type="button" class="btn" id="ir-refresh">↻ Refresh</button></div></div>
      <div id="ir-body">${U.spinner('Reading stock age…')}</div>`;
    const body = U.$('#ir-body', root);
    let seq = 0;

    // ---- derived ----
    const ents = () => S.data || [];
    const segOk = (e) => S.seg === 'all' || e.g === S.seg || (S.seg === 'gva' && (e.g === 'gvd' || e.g === 'gvs'));
    const bandSel = () => [1, 2, 3, 4].filter((i) => S.bk[i]);
    const selSum = (b) => bandSel().reduce((a, i) => a + (b[i] || 0), 0);
    const tlRows = (list) => {
      const m = new Map();
      list.filter((e) => !e.direct).forEach((e) => {
        const k = `${e.ch}|${norm(e.tl || e.name)}`;
        let o = m.get(k);
        if (!o) { o = { ch: e.ch, g: e.g, key: k, name: e.tl || e.name, id: '', tl: e.tl || e.name, n: 0, b: [0, 0, 0, 0, 0, 0], direct: false }; m.set(k, o); }
        o.n++; e.b.forEach((x, i) => { o.b[i] += x; });
      });
      return [...m.values()].map((o) => ({ ...o, total: o.b.reduce((a, x) => a + x, 0) }));
    };
    const tableRows = () => {
      let list = S.pick ? pickList() : ents().filter(segOk);
      const today = String(S.today || '').slice(0, 10);
      if (S.view === 'tl') {
        const mem = new Map(); list.filter((e) => !e.direct).forEach((e) => { const k = `${e.ch}|${norm(e.tl || e.name)}`; const a = mem.get(k) || []; a.push(e); mem.set(k, a); });
        list = tlRows(list).map((t) => { const ms = mem.get(t.key) || []; const lasts = ms.map((e) => lastOf(e.ch, e.id, e.name)); const last = lasts.reduce((a, x) => (x > a ? x : a), ''); return { ...t, last, st: stOf(last, today), actN: lasts.filter((x) => stOf(x, today) === 'act').length, mob: mobOf(t.ch, '', t.name) }; });
      } else list = list.map((e) => { const last = lastOf(e.ch, e.id, e.name); return { ...e, last, st: stOf(last, today), mob: mobOf(e.ch, e.id, e.name) }; });
      if (EXTRA.ready && EXTRA.st !== 'all') list = list.filter((e) => e.st === EXTRA.st);
      const q = S.q.trim().toLowerCase();
      if (q && !S.pick) list = list.filter((e) => `${e.name} ${e.id} ${e.tl}`.toLowerCase().includes(q));
      list = list.filter((e) => (S.onlyStock ? e.total > 0 : true) && selSum(e.b) >= S.min && (S.min === 0 ? true : selSum(e.b) > 0));
      return list.sort((a, b) => (S.sort === 'name' ? String(a.name).localeCompare(b.name) : (S.sort === 't' ? b.total - a.total : (b.b[S.sort] || 0) - (a.b[S.sort] || 0)) || b.total - a.total));
    };

    // ---- draw ----
    function drawShell() {
      body.innerHTML = `<div class="ir-note" id="ir-note"></div><div class="ir-tabs" id="ir-tabs"></div><div class="ir-kpis" id="ir-kpis"></div>
        <div class="ir-main"><div class="ir-card ir-tcard"><div id="ir-table"></div></div><div class="ir-card ir-dl" id="ir-panel"></div></div>
        <div class="ir-card ir-cmp" id="ir-cmp"></div><div class="ir-card ir-tc" id="ir-tc"></div>`;
      drawAll();
    }
    function drawAll() { drawNote(); drawTabs(); drawKpis(); drawTable(); drawPanel(); drawCmp(); drawTc(); applyView(); }
    const C0 = { started: false };   // once per visit of the page
    function applyView() {
      const v = VIEW.v, show = (sel, on) => { const el = U.$(sel, root); if (el) el.hidden = !on; };
      show('#ir-kpis', v === 'stock'); show('.ir-main', v === 'stock'); show('#ir-cmp', v === 'cmp'); show('#ir-tc', v === 'tag');
      if (v === 'cmp' && S.data && !C0.started) { C0.started = true; savedStart(); }
    }
    function drawNote() {
      const el = U.$('#ir-note', root); if (!el) return;
      const past = S.asOn < S.today;
      el.className = 'ir-note' + (past ? ' past' : '');
      el.innerHTML = past
        ? `📅 Showing stock <b>as on ${esc(prettyDate(S.asOn))}</b> — ages are counted to that date and tags allocated later are hidden. Tags issued or moved <i>after</i> that date are no longer in stock: use <b>Compare with an old report</b> (button above) to see them.`
        : `📅 Ages are counted to <b>today (${esc(prettyDate(S.today))})</b>. Every download is stamped with its as-on date and a Report ID, so an old report can be re-checked later.`;
    }
    function drawTabs() {
      const el = U.$('#ir-tabs', root); if (!el) return;
      const cnt = (k) => ents().filter((e) => k === 'all' || e.g === k || (k === 'gva' && (e.g === 'gvd' || e.g === 'gvs'))).length;
      el.innerHTML = [['all', 'All'], ['gvd', 'GV Direct'], ['gva', 'GV Actual Direct'], ...GROUPS.filter((g) => g.k !== 'gvd' && g.k !== 'gvs').map((g) => [g.k, g.short])].map(([k, l]) => `<button type="button" class="${VIEW.v === 'stock' && S.seg === k ? 'on' : ''}" data-seg="${k}">${esc(l)} <em>${fmt(cnt(k))}</em></button>`).join('')
        + `<span class="ir-tsep" aria-hidden="true"></span><button type="button" class="ir-tool${VIEW.v === 'cmp' ? ' on' : ''}" data-irview="cmp" aria-pressed="${VIEW.v === 'cmp'}">⇄ Compare with an old report</button><button type="button" class="ir-tool${VIEW.v === 'tag' ? ' on' : ''}" data-irview="tag" aria-pressed="${VIEW.v === 'tag'}">🔍 Tag check</button>`;
    }
    function drawKpis() {
      const el = U.$('#ir-kpis', root); if (!el) return;
      const list = ents().filter(segOk);
      const U2 = S.seg === 'all' && S.uniq && S.uniq.length === 6 ? S.uniq : null;   // a tag held by both an FF and a GV agent counts once
      const sum = (i) => (U2 ? U2[i] : list.reduce((a, e) => a + e.b[i], 0)), unk = U2 ? U2[5] : list.reduce((a, e) => a + e.b[5], 0);
      const all = U2 ? U2.reduce((a, x) => a + x, 0) : list.reduce((a, e) => a + e.total, 0);
      const holders = list.filter((e) => e.total > 0 && !e.off).length;
      const pc = (n) => (all ? Math.round((n * 100) / all) : 0);
      el.innerHTML = `<div class="ir-kpi"><small>Total tags in stock</small><b>${fmt(all)}</b><em>${fmt(holders)} agents hold stock${unk ? ` · ${fmt(unk)} with no date` : ''}</em><em class="ir-src">${S.seg === 'all' ? 'every StockDataa tag, counted once' : 'StockDataa tags'}</em></div>`
        + BANDS.slice(1).map((b) => `<div class="ir-kpi"><small>${esc(b.long)}</small><b style="color:${b.c}">${fmt(sum(b.i))}</b><em>${pc(sum(b.i))}% of stock</em></div>`).join('');
    }
    function drawTable() {
      const el = U.$('#ir-table', root); if (!el) return;
      if (!EXTRA.p) extraLoad().then(() => { const t = U.$('#ir-table', root); if (t) drawTable(); });
      const rows = tableRows(), shown = rows.slice(0, S.show), isTl = S.view === 'tl';
      const th = (i, l) => `<th class="r"><button type="button" data-sort="${i}" class="${S.sort === i ? 'on' : ''}">${l}${S.sort === i ? ' ▼' : ''}</button></th>`;
      const chips = BANDS.slice(1).map((b) => `<button type="button" class="ir-chip ${S.bk[b.i] ? 'on' : ''}" style="--c:${b.c}" data-bk="${b.i}">${esc(b.l)}</button>`).join('');
      el.innerHTML = `<div class="ir-ch"><b>${isTl ? 'TL-wise stock' : 'Agent-wise stock'}</b><div class="ir-tools">
          <span class="ir-seg"><button type="button" class="${isTl ? '' : 'on'}" data-view="agent">Agents</button><button type="button" class="${isTl ? 'on' : ''}" data-view="tl">TLs</button></span>
          <div class="ir-qw"><input type="search" id="ir-q" autocomplete="off" placeholder="Search TL, agent or ID" value="${esc(S.q)}" aria-label="Search TL or agent" role="combobox" aria-expanded="${S.sugOpen && S.sug.length ? 'true' : 'false'}" aria-controls="ir-sug">${sugHtml()}</div>
          <button type="button" class="btn small" data-tblcsv="1" title="Download this table (all rows that match the filters) as CSV">⬇ CSV</button>
          <select id="ir-min" aria-label="Minimum tags">${[0, 5, 10, 20, 50, 100].map((n) => `<option value="${n}" ${S.min === n ? 'selected' : ''}>${n ? `Min ${n} tags` : 'Any number'}</option>`).join('')}</select></div></div>
        <div class="ir-chips"><span>Tag age</span>${chips}<span class="ir-stsep">Status</span>${[['all', 'All'], ...Object.entries(ST).map(([k, v]) => [k, v[0]])].map(([k, l]) => `<button type="button" class="ir-stf ${k}${EXTRA.st === k ? ' on' : ''}" data-stf="${k}" ${EXTRA.ready ? '' : 'disabled'}>${esc(l)}</button>`).join('')}<em>${fmt(rows.length)} ${isTl ? 'TLs' : 'agents'}${EXTRA.ready ? '' : ' · loading status…'}</em></div>
        <div class="ir-scroll"><table class="ir-t"><thead><tr>${isTl ? '' : '<th class="c"><input type="checkbox" id="ir-all" aria-label="Tick all shown"></th>'}<th><button type="button" data-sort="name" class="${S.sort === 'name' ? 'on' : ''}">${isTl ? 'TL' : 'Agent'}</button></th><th>Mobile</th><th>Status this month</th><th>${isTl ? 'Agents' : 'TL'}</th>${th(0, '&lt; 1 m')}${th(1, '1–3 m')}${th(2, '3–5 m')}${th(3, '5–6 m')}${th(4, '6 m +')}${th('t', 'Total')}<th>Age mix</th><th></th></tr></thead><tbody>${shown.length ? shown.map((e, i) => {
        const t = e.total || 1, bar = [1, 2, 3, 4].map((x) => `<span style="width:${(e.b[x] * 100) / t}%;background:${BANDS[x].c}"></span>`).join('');
        const tag = `<span class="ir-b ${e.ch}">${e.ch.toUpperCase()}</span>${isTl ? '' : `<span class="ir-b ${e.direct ? 'd' : 't'}">${e.fk ? 'Direct · TL setting' : e.direct ? 'Direct' : 'TL'}</span>${e.fk && e.tl ? `<small class="dim"> TL ${esc(e.tl)}</small>` : ''}`}`;
        return `<tr>${isTl ? '' : `<td class="c"><input type="checkbox" data-tick="${esc(e.ch + '|' + e.key)}" ${S.ticked.has(e.ch + '|' + e.key) ? 'checked' : ''} aria-label="Tick ${esc(e.name)}"></td>`}<td><b>${esc(e.name)}</b> ${tag}${e.id ? `<small>${esc(e.id)}</small>` : ''}</td><td class="ir-mob">${e.mob ? `<a href="tel:${esc(e.mob)}">${esc(e.mob)}</a>` : '<span class="ir-z">—</span>'}</td><td>${EXTRA.ready ? `<span class="ir-st ${e.st}">${esc(ST[e.st][0])}</span><small>${e.last ? `last ${esc(prettyDate(e.last))} · ${fmt(Math.max(0, Math.round((Date.parse(String(S.today).slice(0, 10)) - Date.parse(e.last)) / 864e5)))} d` : 'no issuance on record'}${isTl ? ` · ${fmt(e.actN)}/${fmt(e.n)} agents active` : ''}</small>` : '<span class="ir-z">…</span>'}</td><td>${isTl ? fmt(e.n) : esc(e.direct ? '—' : e.tl || '—')}</td>${[0, 1, 2, 3, 4].map((x) => `<td class="r" style="color:${BANDS[x].c}">${fmt(e.b[x])}</td>`).join('')}<td class="r"><b>${fmt(e.total)}</b></td><td><div class="ir-bar">${bar}</div></td><td class="r"><button type="button" class="btn small" data-one="${i}">${S.fmt === 'csv' ? 'CSV' : 'Excel'}</button></td></tr>`;
      }).join('') : `<tr><td colspan="13" class="c">No ${isTl ? 'TLs' : 'agents'} match these filters.</td></tr>`}</tbody></table></div>
        <div class="ir-cf"><span>${isTl ? '' : `${fmt(S.ticked.size)} ticked`}</span><span>${rows.length > shown.length ? `<button type="button" class="btn small" data-more="1">Show ${fmt(Math.min(60, rows.length - shown.length))} more</button>` : ''}</span>${!isTl && S.ticked.size ? '<button type="button" class="btn small" data-dlticked="1">⬇ Download ticked</button>' : '<span></span>'}</div>`;
      el._rows = shown;
    }
    function tableCsv() {
      const rows = tableRows(), isTl = S.view === 'tl', stl = (e) => (EXTRA.ready ? ST[e.st][0] : '');
      const days = (e) => (e.last ? Math.max(0, Math.round((Date.parse(String(S.today).slice(0, 10)) - Date.parse(e.last)) / 864e5)) : '');
      const bandH = BANDS.slice(0, 5).map((b) => b.long);
      const head = isTl ? ['Channel', 'TL', 'Mobile', 'Status this month', 'Last issuance', 'Days since', 'Agents', 'Active agents', ...bandH, 'Total']
        : ['Channel', 'Agent', 'Agent ID', 'Type', 'TL', 'Mobile', 'Status this month', 'Last issuance', 'Days since', ...bandH, 'Total'];
      const body = rows.map((e) => (isTl ? [e.ch.toUpperCase(), e.name, e.mob || '', stl(e), e.last || '', days(e), e.n, e.actN || 0, ...e.b.slice(0, 5), e.total]
        : [e.ch.toUpperCase(), e.name, e.id || '', e.fk ? 'Direct (TL setting)' : e.direct ? 'Direct' : 'TL team', e.direct && !e.fk ? '' : e.tl || '', e.mob || '', stl(e), e.last || '', days(e), ...e.b.slice(0, 5), e.total]));
      const tag = [isTl ? 'TLs' : 'Agents', S.pick ? S.pick.label || S.pick.name : '', EXTRA.st !== 'all' ? ST[EXTRA.st][0] : ''].filter(Boolean).join(' - ');
      U.downloadCsv(`Inventory Reconciliation - ${String(tag).replace(/[\\/:*?"<>|]+/g, ' ')} - ${prettyDate(String(S.today).slice(0, 10)) || S.today}.csv`, head, body);
    }
    // ---- search suggestions + picked TL / agent ----
    const hl = (t, q) => { const s = String(t || ''), i = q ? s.toLowerCase().indexOf(q) : -1; return i < 0 ? esc(s) : `${esc(s.slice(0, i))}<mark>${esc(s.slice(i, i + q.length))}</mark>${esc(s.slice(i + q.length))}`; };
    function buildSug() {
      const q = S.q.trim().toLowerCase();
      if (S.pick || q.length < 2) return [];
      const all = ents().filter((e) => e.g !== 'ffo');
      const tls = new Map();
      all.forEach((e) => { const nm = e.tl || (e.direct ? '' : e.name); if (!nm || !nm.toLowerCase().includes(q)) return; const k = `${e.ch}|${norm(nm)}`; if (!tls.has(k)) tls.set(k, { type: 'tl', ch: e.ch, name: nm, tl: norm(nm), n: 0, tags: 0 }); });
      all.forEach((e) => { const nm = e.tl || (e.direct ? '' : e.name); const o = nm && tls.get(`${e.ch}|${norm(nm)}`); if (o) { o.n++; o.tags += selSum(e.b); } });
      const ags = all.filter((e) => `${e.name} ${e.id}`.toLowerCase().includes(q)).sort((a, b) => b.total - a.total).slice(0, 8)
        .map((e) => ({ type: 'ag', ch: e.ch, key: e.key, name: e.name, id: e.id, tlName: e.direct ? 'Direct' : e.tl, tags: selSum(e.b) }));
      return [...[...tls.values()].sort((a, b) => b.tags - a.tags).slice(0, 6), ...ags];
    }
    function sugHtml() {
      S.sug = S.sugOpen ? buildSug() : [];
      if (!S.sug.length) return '';
      const q = S.q.trim().toLowerCase();
      let last = '';
      return `<div class="ir-sug" id="ir-sug" role="listbox">${S.sug.map((s, i) => {
        const hd = s.type !== last ? `<div class="ir-sg-h">${s.type === 'tl' ? 'Team leaders' : 'Agents'}</div>` : ''; last = s.type;
        const left = s.type === 'tl' ? `<b>${hl(s.name, q)}</b><i class="ir-b ${s.ch}">TL · ${s.ch.toUpperCase()}</i>` : `<b>${hl(s.name, q)}</b><small>${hl(s.id, q)}${s.tlName ? ` · ${esc(s.tlName)}` : ''}</small>`;
        const right = s.type === 'tl' ? `${fmt(s.n)} agents · ${fmt(s.tags)} tags` : `${fmt(s.tags)} tags`;
        return `${hd}<button type="button" role="option" class="ir-sg ${i === S.sugI ? 'on' : ''}" data-pick="${i}"><span class="ir-sg-l">${left}</span><span class="ir-sg-r">${right}</span></button>`;
      }).join('')}<div class="ir-sg-f">↑ ↓ to move · Enter to pick · Esc to close</div></div>`;
    }
    function pickList() {
      const p = S.pick; if (!p) return [];
      if (p.type === 'tl') return ents().filter((e) => e.ch === p.ch && e.g !== 'ffo' && norm(e.tl || (e.direct ? '' : e.name)) === p.tl);
      return ents().filter((e) => e.ch === p.ch && e.key === p.key);
    }
    function doPick(i) {
      const s = S.sug[i]; if (!s) return;
      S.pick = s.type === 'tl' ? { type: 'tl', ch: s.ch, tl: s.tl, label: s.name } : { type: 'ag', ch: s.ch, key: s.key, label: s.name };
      S.q = s.name; S.sugOpen = false; S.show = 60;
      drawTable(); drawPanel(); warmTags();
    }
    function clearPick() { S.pick = null; S.q = ''; S.sugOpen = false; S.show = 60; drawTable(); drawPanel(); }

    // ---- download centre ----
    function planOf() {
      if (S.pick) {
        const list = pickList().filter((e) => (S.onlyStock ? selSum(e.b) > 0 : true));
        return { sel: GROUPS.filter((g) => list.some((e) => e.g === g.k)), list, tags: list.reduce((a, e) => a + selSum(e.b), 0), agents: list.length, tlCount: 1, splitCount: list.length };
      }
      const sel = GROUPS.filter((g) => S.grp[g.k]);
      const list = ents().filter((e) => S.grp[e.g] && (!S.onlyStock || selSum(e.b) > 0));
      const tlCount = sel.reduce((a, g) => a + (g.direct ? 1 : new Set(list.filter((e) => e.g === g.k).map((e) => norm(e.tl || e.name))).size), 0);
      const splitCount = sel.reduce((a, g) => a + (g.direct ? list.filter((e) => e.g === g.k).length : new Set(list.filter((e) => e.g === g.k).map((e) => norm(e.tl || e.name))).size), 0);
      return { sel, list, tags: list.reduce((a, e) => a + selSum(e.b), 0), agents: list.length, tlCount, splitCount };
    }
    function drawPanel() {
      const el = U.$('#ir-panel', root); if (!el) return;
      const pl = planOf(), n = pl.sel.length;
      const packs = S.pick
        ? [['all', 'All tags · one Excel', 'every tag, agent in a column'], ['agents', 'Agent-wise · ZIP', `${fmt(pl.agents)} Excel files, one per agent — each with its own Pivot`], ['pivot', 'Pivot only', 'tag count per agent by age'], ['both', 'Pivot + stock · one Excel', 'Pivot tab, then barcode-wise Stock tab', true]]
        : [['one', 'One file for selected', `1 Excel · Pivot tab first, then ${S.tagList ? 'one tag tab per group' : 'counts only'}`, 'best'], ['split', 'Agents / TLs separate files · one ZIP', `1 ZIP · ${fmt(pl.splitCount)} Excel files, one per TL and per direct agent — each opens with its own Pivot`, true], ['pivot', 'Pivot only', '1 Excel · tag count per agent by age']];
      if (!S.pick && !['one', 'split', 'pivot'].includes(S.pack)) S.pack = 'one';
      const cur = S.pick ? S.packSel : S.pack;
      const isCsv = cur === 'all' || cur === 'pivot' || cur === 'both';
      const files = isCsv || cur === 'one' ? '1 Excel' : cur === 'split' ? `1 ZIP · ${fmt(pl.splitCount)} Excel` : `1 ZIP · ${fmt(pl.agents)} Excel`;
      const who = S.pick
        ? `<h4>1 · Selected</h4><div class="ir-pickc"><span><b>${S.pick.type === 'tl' ? 'TL' : 'Agent'}: ${esc(S.pick.label)}</b> · ${esc(S.pick.ch.toUpperCase())}<small>${fmt(pl.agents)} agents · ${fmt(pl.tags)} tags in the chosen ages</small></span><button type="button" class="btn small" data-clearpick="1" aria-label="Clear selection">✕ Clear</button></div>`
        : `<h4>1 · Who</h4>${GROUPS.map((g) => `<button type="button" class="ir-opt ${S.grp[g.k] ? 'on' : ''}" data-grp="${g.k}"><i>${S.grp[g.k] ? '✓' : ''}</i><span>${esc(g.label)}</span><b>${fmt(ents().filter((e) => e.g === g.k).length)}</b></button>`).join('')}`;
      const fmtSel = `<div class="ir-fmt"><span>File type</span><span class="on">Excel · coloured, separate tabs</span></div>`;
      const extras = S.pick || cur === 'both'
        ? `<h4>4 · Extras</h4>${fmtSel}<label><input type="checkbox" id="ir-x-stock" ${S.onlyStock ? 'checked' : ''}> Only agents who hold stock in the chosen ages</label>`
        : `<h4>4 · Extras</h4>${fmtSel}<label><input type="checkbox" id="ir-x-stock" ${S.onlyStock ? 'checked' : ''}> Only agents who hold stock in the chosen ages</label>
        <label><input type="checkbox" id="ir-x-tags" ${S.tagList ? 'checked' : ''}> Tag-wise list (tag ID, barcode, allocation date, age) — untick for counts only</label>
        <label><input type="checkbox" id="ir-x-sum" ${S.summary ? 'checked' : ''}> Summary tab with totals per TL</label>`;
      const quick = S.pick
        ? `<button type="button" class="ir-q" data-quick="pick">⚡ Pivot + stock now</button><button type="button" class="ir-q" data-quick="pickpivot">⚡ Pivot only</button>`
        : `<button type="button" class="ir-q" data-quick="pivotall">⚡ Pivot of everyone</button><button type="button" class="ir-q" data-quick="six">⚡ All 6 m+ tags</button>`;
      el.innerHTML = `<div class="ir-ch"><div><b>Download centre</b><small>Pick what you need, then download</small></div></div><div class="ir-quick"><span>Quick</span>${quick}</div><div class="ir-pb">
        ${who}
        <h4>2 · Tag age</h4><div class="ir-chips2">${BANDS.slice(1).map((b) => `<button type="button" class="ir-chip ${S.bk[b.i] ? 'on' : ''}" style="--c:${b.c}" data-bk="${b.i}">${esc(b.long)}</button>`).join('')}</div>
        <h4>3 · Pack as</h4>${packs.map((p) => `<button type="button" class="ir-opt col ${cur === p[0] ? 'on' : ''}" data-pack="${p[0]}"><b>${p[1]}${p[3] === 'best' ? ' <em class="ir-new ir-best">BEST</em>' : p[3] ? ' <em class="ir-new">NEW</em>' : ''}</b><span>${esc(p[2])}</span></button>`).join('')}
        ${extras}</div>
        <div class="ir-df"><div><b>${fmt(pl.agents)}</b> agents · <b>${fmt(pl.tags)}</b> tags · <b>${files}</b></div><small>As on ${esc(prettyDate(S.asOn))}</small>
        <button type="button" class="btn primary" id="ir-go" ${n && bandSel().length && pl.agents ? '' : 'disabled'}>⬇ Download ${isCsv || cur === 'one' ? 'Excel' : 'ZIP'}</button><div class="ir-st" id="ir-st"></div></div>`;
    }
    const csvLine = (arr) => arr.map(csvCell).join(',');
    /** Pivot (tag count per agent by age) and / or stock list — as ONE csv with two separate tables, or one csv / one zip. */
    async function downloadSpecial(btn) {
      const st = U.$('#ir-st', root) || { textContent: '' };
      const say = (t) => { st.textContent = t; };
      const pl = planOf(); if (!pl.list.length) { U.toast('Nothing to download for these filters.', 'warn'); return; }
      const mode = S.pick ? S.packSel : S.pack;
      U.setButtonBusy(btn, true, 'Preparing…');
      try {
        const rid = reportId(), stamp = S.asOn, nm = safeName(S.pick ? S.pick.label : 'Inventory reconciliation');
        const list = pl.list.slice().sort((a, b) => String(a.tl || a.name).localeCompare(String(b.tl || b.name)) || String(a.name).localeCompare(String(b.name)));
        const pivotRows = () => pivotRowsOf(rid, list);
        if (mode === 'pivot') { const sh = [pivotSheet(rid, pivotRowsOf(rid, pivotOrder(list)))]; if (!S.pick && S.summary) sh.push(summarySheet(rid, list)); saveFile(`${nm} pivot ${stamp}`, { data: await makeXlsxBytes(sh) }); say(`Done ✓ · ${fmt(list.length)} agents`); return; }
        say('Reading tags…');
        const tagRows = await tagRowsFor(list, rid, say);
        if (mode === 'all') { saveFile(`${nm} tags ${stamp}`, await tableFile('x', 'stock', rid, TAG_HEAD, tagRows.map((t) => t.row))); say(`Done ✓ · ${fmt(tagRows.length)} tags`); return; }
        if (mode === 'both') {
          say('Packing…');
          if (asX()) {
            const data = await makeXlsxBytes([pivotSheet(rid, pivotRows()), stockSheet(rid, tagRows.map((t) => t.row))]);
            saveFile(`${nm} pivot+stock ${stamp}`, { data });
          } else {
            const text = '\ufeff' + [csvLine(['PIVOT — tag count per agent']), csvLine(SUM_HEAD), ...pivotRows().map(csvLine), '', csvLine(['STOCK — tag and barcode wise']), csvLine(TAG_HEAD), ...tagRows.map((t) => csvLine(t.row))].join('\r\n');
            saveFile(`${nm} pivot+stock ${stamp}`, { text });
          }
          say(`Done ✓ · ${asX() ? 'Excel with 2 tabs (Pivot, Stock)' : 'CSV'} · ${fmt(list.length)} agents + ${fmt(tagRows.length)} tags · ${rid}`); return;
        }
        // 'agents' — one file per agent in a ZIP
        say('Packing…');
        const files = [], used = new Set(), by = new Map();
        tagRows.forEach((t) => { const k = t.e.ch + '|' + t.e.key; (by.get(k) || by.set(k, []).get(k)).push(t.row); });
        for (const e of list) {
          const rs = by.get(e.ch + '|' + e.key); if (!rs || !rs.length) continue;
          const f = safeName(`${e.name} ${e.id || ''} ${e.ch.toUpperCase()}`); let n = f, i = 2;
          while (used.has(n)) n = `${f} ${i++}`;
          used.add(n); files.push({ name: `${n}.xlsx`, store: true, data: await makeXlsxBytes([pivotSheet(rid, pivotRowsOf(rid, [e])), stockSheet(rid, rs, 'Tags')]) });
        }
        files.unshift({ ...(await tableFile('00 Pivot - all agents', 'pivot', rid, SUM_HEAD, pivotRows())), store: true });
        files.push({ name: '_report-info.txt', text: [`Inventory Reconciliation`, `Report ID : ${rid}`, `Selection : ${S.pick ? S.pick.label : 'all'}`, `As on date : ${S.asOn}`, `Tag age   : ${bandSel().map((i) => BANDS[i].long).join(', ')}`, `Agents    : ${list.length} · Tags: ${tagRows.length}`].join('\r\n') });
        U.downloadBlob(`${nm} agent-wise ${stamp}.zip`, await makeZip(files));
        say(`Done ✓ · ${fmt(files.length - 2)} agent files · ${rid}`);
      } catch (err) { say(''); U.toast(String((err && err.message) || err), 'error'); }
      finally { U.setButtonBusy(btn, false); }
    }

    // ---- loading ----
    async function load(force) {
      const my = ++seq; tagCache.clear(); warmed = false;
      body.innerHTML = U.spinner('Reading stock age…');
      const t0 = Date.now();
      let out = null;
      for (;;) {
        try { out = await FF.auth.api(`/api/inv-recon?asOn=${encodeURIComponent(S.asOn)}${force ? '&fresh=1' : ''}`); }
        catch (err) { if (my === seq && root.isConnected) body.innerHTML = U.errorBox(err, 'data-ir-retry'); return; }
        if (my !== seq || !root.isConnected) return;
        if (out && out.pending) { if (Date.now() - t0 > 4 * 60e3) { body.innerHTML = U.errorBox(new Error('Stock index is still being built — try again in a minute.'), 'data-ir-retry'); return; } await sleep(3000); continue; }
        break;
      }
      // GV TL-setting rule needs each GV agent's TL ID (stock rows carry only the TL name) — GV REPORT fills that registry.
      if (FF.config.gvFakeTlList && FF.config.gvFakeTlList().length && FF.gv && FF.gv.need) { try { await FF.gv.need('report'); } catch (e) { /* optional */ } if (my !== seq || !root.isConnected) return; }
      S.today = out.today || S.today; S.at = out.at || '';
      S.data = [...classify('gv', out.gv), ...classify('ff', out.ff)]; S.uniq = out.uniq || null;
      S.ticked = new Set(); S.show = 60;
      drawShell();
    }

    // ---- tags → CSV ----
    const TAG_HEAD = ['Report ID', 'As on', 'Channel', 'Group', 'TL', 'Agent', 'Agent ID', 'Tag ID', 'Barcode', 'Class', 'Allocated date', 'Age on as-on date (days)', 'Age bucket', 'Date source'];
    const SRC = { bc: 'BC Allocated At', agent: 'Agent Allocated At' };
    const reportId = () => `INV-${S.asOn.replace(/-/g, '')}-${new Date().toISOString().slice(11, 16).replace(':', '')}`;
    const bandOfAge = (a) => (a === null || a === undefined ? -1 : a >= 180 ? 4 : a >= 150 ? 3 : a >= 90 ? 2 : a >= 30 ? 1 : 0);
    // The whole held-tag list of a channel is fetched ONCE per page visit and kept in the browser (≈ 8-10 MB): every later
    // download — any TL, agent or group — is then instant and puts no load on the server.
    const tagCache = new Map();
    async function rawTags(ch, asOn) {
      const p = new URLSearchParams({ ch, kind: 'all', months: '0', group: '', limit: '150000', bands: '', asOn: asOn || '', compact: '1', recon: '1' });
      let out = null;
      for (let t = 0; t < 40; t++) {   // the server answers `pending` while it boots or is short of memory — wait politely (max ~2 min)
        out = await FF.auth.api(`/api/stock-age/tags?${p}`);
        if (!(out && out.pending)) break;
        await sleep(3000);
      }
      if (out && out.pending) throw new Error('The server is busy right now — try again in a minute.');
      return ((out && out.rows) || []).map((a) => ({ tagId: a[0], barcode: a[1], cls: a[2], date: a[3], agent: a[4], agentId: a[5], tl: a[6], age: a[7], source: a[8] }));
    }
    function allTags(ch, asOn) {
      const k = `${ch}|${asOn || ''}`;
      if (!tagCache.has(k)) {
        if (tagCache.size > 3) tagCache.clear();
        tagCache.set(k, rawTags(ch, asOn).catch((e) => { tagCache.delete(k); throw e; }));
      }
      return tagCache.get(k);
    }
    let warmed = false;
    async function warmTags() {   // started when the user begins typing in the search box — by the time they press download it is usually ready
      if (warmed) return; warmed = true;
      try { for (const ch of ['gv', 'ff']) await allTags(ch, S.asOn); } catch { warmed = false; }
    }
    async function fetchTags(ch, bands, asOn) {
      const rows = await allTags(ch, asOn), bs = new Set(bands);
      return rows.filter((r) => bs.has(bandOfAge(r.age)));
    }
    const entKey = (ch, id, name) => `${ch}|${String(id || '').trim()}|${norm(name)}`;
    function lookup() { const m = new Map(); ents().forEach((e) => m.set(entKey(e.ch, e.id, e.raw !== undefined ? e.raw : e.name), e)); return m; }
    async function tagRowsFor(entsSel, rid, st) {
      const chs = [...new Set(entsSel.map((e) => e.ch))], look = lookup(), want = new Set(entsSel.map((e) => e.ch + '|' + e.key)), out = [];
      for (const ch of chs) {
        st(`Reading ${ch.toUpperCase()} tags…`);
        const tags = await fetchTags(ch, bandSel(), S.asOn);
        for (const r of tags) {
          const e = look.get(entKey(ch, r.agentId, r.agent));
          if (!e || !want.has(e.ch + '|' + e.key)) continue;
          const g = G_BY[e.g];
          out.push({ e, g, row: [rid, S.asOn, ch.toUpperCase(), g.short, e.direct ? '' : e.tl, e.name, e.id, r.tagId, r.barcode, r.cls, r.date, r.age, BANDS[bandOfAge(r.age)] ? BANDS[bandOfAge(r.age)].long : 'No date', SRC[r.source] || r.source || ''] });
        }
      }
      return out;
    }
    const SUM_HEAD = ['Report ID', 'As on', 'Channel', 'Group', 'TL', 'Agent', 'Agent ID', '< 1 month', '1-3 months', '3-5 months', '5-6 months', '6+ months', 'No date', 'Total'];
    const asX = () => true;   // v3.125.873 — Excel only (CSV option removed)
    const TAG_NUM = [11];
    const BAND_H = [X.hGrey, X.hTeal, X.hBlue, X.hOrange, X.hRed, X.hGrey];
    const BAND_N = [X.num, X.nTeal, X.nBlue, X.nOrange, X.nRed, X.num];
    /** pivot sheet: the rows must already hold a TOTAL row last (it becomes the coloured footer) */
    const pivotSheet = (rid, rows, name) => {
      const body = rows.slice(0, -1), foot = rows[rows.length - 1];
      return { name: name || 'Pivot', title: `PIVOT — tag count per agent · Report ${rid} · as on ${prettyDate(S.asOn)} · ages: ${bandSel().map((i) => BANDS[i].long).join(', ')}`, head: SUM_HEAD, hStyle: [...Array(7).fill(X.hNavy), ...BAND_H, X.hNavy], cStyle: [...Array(7).fill(X.text), ...BAND_N, X.num], numCols: [7, 8, 9, 10, 11, 12, 13], rows: body, foot, widths: [22, 12, 9, 14, 24, 28, 22, 11, 11, 11, 11, 11, 10, 11] };
    };
    const stockSheet = (rid, rows, name) => ({ name: name || 'Stock', title: `STOCK — tag and barcode wise · Report ${rid} · as on ${prettyDate(S.asOn)}`, head: TAG_HEAD, hStyle: TAG_HEAD.map((h) => (h === 'Age bucket' ? X.hRed : h === 'Tag ID' || h === 'Barcode' ? X.hTeal : X.hNavy)), tintCol: TAG_HEAD.indexOf('Age bucket'), numCols: TAG_NUM, rows, foot: ['TOTAL TAGS', rows.length], widths: [22, 12, 9, 14, 24, 28, 22, 28, 24, 8, 14, 12, 16, 20] });
    /** a pivot rows array (with TOTAL) from entities, following the chosen tag ages */
    const pivotRowsOf = (rid, list) => {
      const on = bandSel(), cnt = (e) => [0, 1, 2, 3, 4, 5].map((i) => (on.includes(i) ? e.b[i] || 0 : 0));
      const rows = list.map((e) => { const x = cnt(e); return [rid, S.asOn, e.ch.toUpperCase(), G_BY[e.g].short, e.direct ? '' : e.tl, e.name, e.id, ...x, x.reduce((a, v) => a + v, 0)]; });
      const tot = [0, 1, 2, 3, 4, 5].map((i) => rows.reduce((a, r) => a + r[7 + i], 0));
      return [...rows, [rid, S.asOn, '', '', '', 'TOTAL', '', ...tot, tot.reduce((a, x) => a + x, 0)]];
    };
    /** one table → a file in the chosen type: { name, data | text } */
    const tableFile = async (base, kind, rid, head, rows) => {
      if (asX()) return { name: `${base}.xlsx`, data: await makeXlsxBytes([kind === 'pivot' ? pivotSheet(rid, rows) : stockSheet(rid, rows)]) };
      return { name: `${base}.csv`, text: csvText(head, kind === 'pivot' ? rows.slice(0, -1) : rows) };
    };
    const saveFile = (name, f) => U.downloadBlob(name + (asX() ? '.xlsx' : '.csv'), new Blob(f.data ? [f.data] : ['\ufeff' + f.text], { type: f.data ? XLSX_MIME : 'text/csv;charset=utf-8' }));
    const sumRow = (rid, e) => [rid, S.asOn, e.ch.toUpperCase(), G_BY[e.g].short, e.direct ? '' : e.tl, e.name, e.id, ...e.b, e.total];
    const infoText = (rid, pl) => [`Inventory Reconciliation`, `Report ID : ${rid}`, `As on date : ${S.asOn} (tag age is counted to this date; tags allocated later are not included)`, `Downloaded : ${new Date().toISOString()}`, `Groups     : ${pl.sel.map((g) => g.label).join(', ')}`, `Tag age    : ${bandSel().map((i) => BANDS[i].long).join(', ')}`, `Agents     : ${pl.agents}`, `Tags       : ${pl.tags}`, '', 'To re-check this report later, open Inventory Reconciliation → Compare with an old report and pick this ZIP or its CSV files.'].join('\r\n');

    /** pivot order: group, then the TLs holding the most stock first, then each agent by stock */
    const pivotOrder = (list) => {
      const gi = new Map(GROUPS.map((g, i) => [g.k, i])), tlSum = new Map();
      list.forEach((e) => { const k = `${e.g}|${e.direct ? e.key : norm(e.tl || e.name)}`; tlSum.set(k, (tlSum.get(k) || 0) + selSum(e.b)); });
      const tk = (e) => `${e.g}|${e.direct ? e.key : norm(e.tl || e.name)}`;
      return list.slice().sort((a, b) => (gi.get(a.g) - gi.get(b.g)) || (tlSum.get(tk(b)) - tlSum.get(tk(a))) || tk(a).localeCompare(tk(b)) || (selSum(b.b) - selSum(a.b)) || String(a.name).localeCompare(String(b.name)));
    };
    /** Summary tab: one row per TL team (its agents added up) and one row per direct group */
    const summarySheet = (rid, list) => {
      const m = new Map();
      list.forEach((e) => {
        const k = e.direct ? `D|${e.g}` : `T|${e.g}|${norm(e.tl || e.name)}`;
        let o = m.get(k);
        if (!o) { o = { ch: e.ch, g: e.g, direct: false, tl: e.direct ? G_BY[e.g].short : (e.tl || e.name), id: '', n: 0, b: [0, 0, 0, 0, 0, 0] }; m.set(k, o); }
        o.n++; e.b.forEach((x, i) => { o.b[i] += x || 0; });
      });
      const objs = [...m.values()].map((o) => ({ ...o, name: `${o.n} agent${o.n === 1 ? '' : 's'}` }));
      const rows = pivotRowsOf(rid, pivotOrder(objs));
      const sh = pivotSheet(rid, rows, 'Summary');
      return { ...sh, title: `SUMMARY — tag count per TL team / direct group · Report ${rid} · as on ${prettyDate(S.asOn)}`, head: SUM_HEAD.map((h) => (h === 'TL' ? 'TL / direct group' : h === 'Agent' ? 'Agents' : h)) };
    };
    /** runs async jobs a few at a time (fast, without freezing the page) */
    const pool = async (jobs, n, onStep) => { let i = 0, done = 0; const w = async () => { while (i < jobs.length) { const j = jobs[i++]; await j(); done++; if (onStep && done % 10 === 0) onStep(done); } }; await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, w)); };

    async function download(entsOnly) {
      const btn = U.$('#ir-go', root), st = U.$('#ir-st', root) || { textContent: '' };
      const say = (t) => { st.textContent = t; };
      const pl = entsOnly ? (() => { const list = entsOnly; const sel = GROUPS.filter((g) => list.some((e) => e.g === g.k)); return { sel, list, tags: list.reduce((a, e) => a + selSum(e.b), 0), agents: list.length, tlCount: 0 }; })() : planOf();
      if (!pl.list.length) { U.toast('Nothing to download for these filters.', 'warn'); return; }
      if (btn) U.setButtonBusy(btn, true, 'Preparing…');
      try {
        const rid = reportId(), stampName = `${S.asOn}`;
        const tagRows = S.tagList ? await tagRowsFor(pl.list, rid, say) : [];
        say('Packing…');
        if (entsOnly) {
          const sh = [pivotSheet(rid, pivotRowsOf(rid, pivotOrder(pl.list)))];
          if (S.tagList) sh.push(stockSheet(rid, tagRows.map((t) => t.row), 'Tags'));
          saveFile(`inventory-selected-${stampName}`, { data: await makeXlsxBytes(sh) }); say(`Done ✓ · ${fmt(tagRows.length)} tags`); return;
        }
        const list = pivotOrder(pl.list);
        const byEnt = new Map(); tagRows.forEach((t) => { const k = t.e.ch + '|' + t.e.key; (byEnt.get(k) || byEnt.set(k, []).get(k)).push(t.row); });
        const rowsOf = (es) => es.flatMap((e) => byEnt.get(e.ch + '|' + e.key) || []);
        const topSheets = () => { const sh = [pivotSheet(rid, pivotRowsOf(rid, list))]; if (S.summary) sh.push(summarySheet(rid, list)); return sh; };
        if (S.pack !== 'split') {
          // ONE Excel: Pivot, Summary, then one tag tab per selected group
          const sh = topSheets();
          if (S.tagList) pl.sel.forEach((g) => { const rs = rowsOf(list.filter((e) => e.g === g.k)); if (rs.length) sh.push(stockSheet(rid, rs, `${g.short} · tags`)); });
          saveFile(`inventory-reconciliation-${stampName}`, { data: await makeXlsxBytes(sh) });
          say(`Done ✓ · 1 Excel · ${sh.length} tabs · ${fmt(list.length)} agents · ${fmt(tagRows.length)} tags · ${rid}`);
          return;
        }
        // ZIP: one Excel per TL (his agents) and per direct agent — every file opens with its own Pivot
        const files = [], jobs = [], used = new Set();
        const uniq = (base) => { let n = base, i = 2; while (used.has(n.toLowerCase())) n = `${base} ${i++}`; used.add(n.toLowerCase()); return n; };
        const one = (path, es) => jobs.push(async () => {
          const sh = [pivotSheet(rid, pivotRowsOf(rid, es))]; if (S.tagList) sh.push(stockSheet(rid, rowsOf(es), 'Tags'));
          files.push({ name: `${path}.xlsx`, store: true, data: await makeXlsxBytes(sh) });
        });
        for (const g of pl.sel) {
          const inG = list.filter((e) => e.g === g.k), folder = safeName(g.file);
          if (g.direct) inG.forEach((e) => one(`${folder}/${uniq(safeName(`${e.name} ${e.id || ''}`.trim()))}`, [e]));
          else {
            const by = new Map(); inG.forEach((e) => { const k = norm(e.tl || e.name); (by.get(k) || by.set(k, { name: e.tl || e.name, es: [] }).get(k)).es.push(e); });
            by.forEach((t) => one(`${folder}/${uniq(safeName(t.name))}`, t.es));
          }
        }
        const total = jobs.length;
        await pool(jobs, 6, (d) => say(`Packing… ${fmt(d)} / ${fmt(total)} files`));
        files.sort((a, b) => a.name.localeCompare(b.name));
        files.unshift({ name: '00 Pivot - all.xlsx', store: true, data: await makeXlsxBytes(topSheets()) });
        files.push({ name: '_report-info.txt', text: infoText(rid, pl) });
        U.downloadBlob(`inventory-reconciliation-by-TL-${stampName}.zip`, await makeZip(files));
        say(`Done ✓ · 1 ZIP · ${fmt(total)} Excel files + pivot of everyone · ${rid}`);
      } catch (err) { say(''); U.toast(String((err && err.message) || err), 'error'); }
      finally { if (btn) U.setButtonBusy(btn, false); }
    }

    // ---- compare with an old report ----
    // v3.125.912 — old report vs today's stock. Rule (asked by the admin): a tag that is in the old report but not in today's
    // stock = ISSUED. Nothing else is looked up. Scope: everyone, one TL or one agent (search box with a dropdown).
    const C = CMP;   // kept outside render(): the page re-renders on data refresh and must not lose the comparison
    const BL5 = BANDS.map((b) => b.l);
    const pc = (a, b) => (b ? `${Math.round((a * 100) / b)}%` : '—');
    const tlOfT = (t) => t.tl || '— no TL';
    const agKey = (t) => `${t.ch}|${t.id}|${norm(t.name)}`;
    function cmpScoped() {
      const r = C.res; if (!r) return [];
      const all = C.bk.every(Boolean), base = all ? r.tags : r.tags.filter((t) => C.bk[t.b]);
      if (!C.scope) return base;
      return C.scope.kind === 'tl' ? base.filter((t) => norm(tlOfT(t)) === C.scope.key) : base.filter((t) => agKey(t) === C.scope.key);
    }
    function cmpAgg(list) {
      const a = { old: 0, still: 0, iss: 0, by: BANDS.map(() => ({ old: 0, still: 0, iss: 0, aged: 0 })) };
      for (const t of list) { a.old++; const b = a.by[t.b]; b.old++; if (t.iss) { a.iss++; b.iss++; } else { a.still++; b.still++; if (t.nb > t.b) b.aged++; } }
      return a;
    }
    function cmpGroups(list, keyOf, labelOf) {
      const m = new Map();
      for (const t of list) { const k = keyOf(t); let g = m.get(k); if (!g) { g = { k, t, list: [] }; m.set(k, g); } g.list.push(t); }
      return [...m.values()].map((g) => ({ k: g.k, label: labelOf(g.t), first: g.t, agents: new Set(g.list.map(agKey)).size, ...cmpAgg(g.list), tags: g.list })).sort((x, y) => y.iss - x.iss || y.old - x.old);
    }
    function cmpSugHtml() {
      const r = C.res, v = norm(C.q); if (!r || !C.sug || v.length < 2) return '';
      const tls = [...new Set(r.tags.map(tlOfT))].filter((x) => norm(x).includes(v)).slice(0, 6);
      const ags = new Map(); for (const t of r.tags) { if (ags.size >= 8) break; const k = agKey(t); if (!ags.has(k) && (norm(t.name).includes(v) || String(t.id).includes(C.q.trim()))) ags.set(k, t); }
      if (!tls.length && !ags.size) return '<div class="ir-csug"><small>Nothing found</small></div>';
      return `<div class="ir-csug" role="listbox">${tls.length ? `<small>TL</small>${tls.map((x) => `<button type="button" role="option" data-cs="tl" data-k="${esc(norm(x))}" data-l="${esc(x)}"><b>${esc(x)}</b><span>TL</span></button>`).join('')}` : ''}${ags.size ? `<small>Agent</small>${[...ags.entries()].map(([k, t]) => `<button type="button" role="option" data-cs="ag" data-k="${esc(k)}" data-l="${esc(t.name)}"><b>${esc(t.name)}</b><span>${esc(t.id)} · TL ${esc(tlOfT(t))}</span></button>`).join('')}` : ''}</div>`;
    }
    function cmpAgentRows(groups, withTags) {
      return groups.map((g) => {
        const open = withTags && C.open === g.k;
        const iss = g.tags.filter((t) => t.iss);
        const ib = BANDS.map((b) => iss.filter((t) => t.b === b.i).length);
        return `<tr${open ? ' class="on"' : ''}><td><b>${esc(g.first.name)}</b><small>${esc(g.first.id)}${C.scope && C.scope.kind === 'tl' ? '' : ` · TL ${esc(tlOfT(g.first))}`}</small></td><td class="r">${fmt(g.old)}</td><td class="r ir-gn">${fmt(g.still)}</td><td class="r ir-bl">${fmt(g.iss)}</td><td class="r">${pc(g.iss, g.old)}</td>${ib.map((n, i) => `<td class="r"${n ? ` style="color:${BANDS[i].c};font-weight:800"` : ' class="r ir-z"'}>${fmt(n)}</td>`).join('')}<td class="r">${g.iss ? `<button type="button" class="btn small" data-copen="${esc(g.k)}">${open ? 'Hide ▴' : 'Tags ▾'}</button>` : ''}</td></tr>
          ${open ? `<tr class="ir-sub"><td colspan="12">${cmpTagTable(iss, 300)}</td></tr>` : ''}`;
      }).join('');
    }
    function cmpTagTable(list, max) {
      const rows = list.slice().sort((a, b) => b.b - a.b || (a.date < b.date ? -1 : 1)).slice(0, max);
      return `<div class="ir-scroll"><table class="ir-t ir-ct"><thead><tr><th>Barcode</th><th>Tag ID</th><th>Class</th><th>Allocated</th><th class="r">Age in old report</th><th>Bucket</th><th>Status</th></tr></thead><tbody>${rows.map((t) => `<tr><td class="mono">${esc(t.bcShow || t.bc || '—')}</td><td class="mono">${esc(t.tag)}</td><td>${esc(t.cls || '—')}</td><td>${esc(prettyDate(t.date) || '—')}</td><td class="r">${t.age === null ? '—' : `${fmt(t.age)} days`}</td><td><b style="color:${BANDS[t.b].c}">${esc(BANDS[t.b].long)}</b></td><td><span class="ir-bdg" style="background:#2563eb">ISSUED</span></td></tr>`).join('')}</tbody></table></div>${list.length > max ? `<p class="ir-hint">First ${fmt(max)} shown · all ${fmt(list.length)} in the CSV</p>` : ''}`;
    }
    function drawCmp(res) {
      const el = document.getElementById('ir-cmp') || U.$('#ir-cmp', root); if (!el) return;
      if (res && !res.busy && !res.err) { C.res = res; C.busy = null; } else if (res) C.busy = res;
      if (res === undefined) res = C.busy || C.res;
      const known = res && res.ids ? `<div class="ir-ok">✓ ${esc(res.ids.join(', ') || 'file')} · as on ${esc(prettyDate(res.asOn) || 'unknown')} · ${fmt(res.total)} tags</div>` : '';
      const head = `<div class="ir-ch"><div><b>Compare with an old report</b><small>Upload the old CSV / ZIP (this page's download or the IDFC EToll Tag Inventory Report). A tag that is in the old report but not in today's stock is counted as <b>Issued</b>. Save it once and it opens by itself, checked against today's stock, until you remove it.</small></div>
        <label class="btn primary" for="ir-file">Upload old report</label><input type="file" id="ir-file" accept=".csv,.zip,.xlsx,text/csv,application/zip" multiple hidden></div>
        <div class="ir-up"><label class="ir-drop" id="ir-drop" for="ir-file"><span>⬆</span><b>Drop the old report here</b><small>CSV, or a ZIP of CSVs · the Report ID is read from the file · the IDFC EToll Tag Inventory Report works too</small>${known}</label>
          <div class="ir-where"><b>What you get</b><ol><li><b>Old → still → issued</b> cards, age-wise table, TL-wise and agent-wise tables right below.</li><li>Search a <b>TL or agent</b> to see only them — agent-wise, with how old the issued tags were.</li><li><b>Issued tags · CSV</b> — every barcode from the old report that is not in stock today, with agent, TL, class, allocation date and age.</li><li><b>Agent-wise + all tags · Excel</b> — one file, four tabs: Agent pivot, In old report, Still in stock, Issued tags — every barcode.</li></ol></div></div>${savedHtml(res)}`;
      if (!res) { el.innerHTML = head; return; }
      if (res.busy) { el.innerHTML = head + `<div class="ir-pad">${U.spinner(res.busy)}</div>`; return; }
      if (res.err) { el.innerHTML = head + `<div class="ir-pad ir-err">${esc(res.err)}</div>`; return; }
      const list = cmpScoped(), A = cmpAgg(list), sc = C.scope;
      const fresh = !sc ? res.fresh : sc.kind === 'tl' ? (res.freshByTl.get(sc.key) || 0) : (res.freshByAg.get(sc.key) || 0);
      const card = (l, v, s, col) => `<div class="ir-rc" style="--c:${col}"><small>${l}</small><b>${v}</b><em>${s}</em></div>`;
      const cards = card('In old report', fmt(A.old), `${esc(prettyDate(res.asOn))}`, '#0b1d4a') + card('Still in stock', fmt(A.still), `${pc(A.still, A.old)} still with the agent`, '#16a34a') + card('Issued', fmt(A.iss), `${pc(A.iss, A.old)} · in old report, not in stock today`, '#2563eb') + card('New since report', fmt(fresh), 'allocated after the report date', '#0d9488');
      const w = (n) => (A.old ? Math.max(n ? 4 : 0, (n * 100) / A.old) : 0);
      const flow = `<div class="ir-flow"><b>What happened to the ${fmt(A.old)} tags of the old report</b><div class="ir-fbar"><span style="flex:${w(A.still)};background:#16a34a">Still ${fmt(A.still)}</span><span style="flex:${w(A.iss)};background:#2563eb">Issued ${fmt(A.iss)}</span></div><small>${fmt(A.still)} still in stock + ${fmt(A.iss)} issued (in the old report, not in stock today) = <b>${fmt(A.old)}</b>${fresh ? ` · ${fmt(fresh)} new tags came after the report (not counted above)` : ''}</small></div>`;
      const ageRows = BANDS.map((b) => { const x = A.by[b.i]; return x.old ? `<tr><td><b style="color:${b.c}">${esc(b.long)}</b></td><td class="r">${fmt(x.old)}</td><td class="r ir-gn">${fmt(x.still)}</td><td class="r ir-bl">${fmt(x.iss)}</td><td class="r">${pc(x.iss, x.old)}</td><td class="r">${fmt(x.aged)}</td></tr>` : ''; }).join('');
      const ageT = `<div class="ir-box"><h4>Age-wise · how old the tags were, how many stayed, how many were issued <small>age on the old report date</small></h4><div class="ir-scroll"><table class="ir-t ir-ct"><thead><tr><th>Age in old report</th><th class="r">In old</th><th class="r">Still</th><th class="r">Issued</th><th class="r">% issued</th><th class="r">Still, now older</th></tr></thead><tbody>${ageRows}</tbody><tfoot><tr><td>Total</td><td class="r">${fmt(A.old)}</td><td class="r">${fmt(A.still)}</td><td class="r">${fmt(A.iss)}</td><td class="r">${pc(A.iss, A.old)}</td><td class="r">${fmt(A.by.reduce((s, x) => s + x.aged, 0))}</td></tr></tfoot></table></div></div>`;
      const mx = Math.max(1, ...A.by.map((x) => x.iss));
      const bars = `<div class="ir-box"><h4>How old were the issued tags <small>${fmt(A.iss)} issued</small></h4>${BANDS.map((b) => `<div class="ir-ib"><b style="color:${b.c}">${esc(b.l)}</b><i><span style="width:${(A.by[b.i].iss * 100) / mx}%;background:${b.c}"></span></i><b>${fmt(A.by[b.i].iss)}</b><small>${pc(A.by[b.i].iss, A.iss)}</small></div>`).join('')}</div>`;
      const ibHead = `<th class="r">% issued</th>${BL5.map((l) => `<th class="r">${esc(l)}</th>`).join('')}`;
      let table = '';
      if (!sc && C.view === 'tl') {
        const tls = cmpGroups(list, (t) => norm(tlOfT(t)), tlOfT);
        table = `<div class="ir-box"><div class="ir-bh"><h4>TL-wise <small>click a TL to see its agents, with the age of the issued tags</small></h4><span class="ir-cseg"><button type="button" class="on" data-cview="tl">TL</button><button type="button" data-cview="agent">Agent</button></span></div>
          <div class="ir-scroll"><table class="ir-t ir-ct"><thead><tr class="g"><th></th><th class="r" colspan="4">Count</th><th class="r" colspan="6">Issued · age in old report</th></tr><tr><th>TL</th><th class="r">Agents</th><th class="r">In old</th><th class="r">Still</th><th class="r">Issued</th>${ibHead}</tr></thead><tbody>
          ${tls.map((g) => `<tr><td><button type="button" class="ir-lnk" data-cs="tl" data-k="${esc(g.k)}" data-l="${esc(g.label)}">${esc(g.label)}</button></td><td class="r">${fmt(g.agents)}</td><td class="r">${fmt(g.old)}</td><td class="r ir-gn">${fmt(g.still)}</td><td class="r ir-bl">${fmt(g.iss)}</td><td class="r">${pc(g.iss, g.old)}</td>${g.by.map((x, i) => `<td class="r"${x.iss ? ` style="color:${BANDS[i].c};font-weight:800"` : ' class="r ir-z"'}>${fmt(x.iss)}</td>`).join('')}</tr>`).join('')}
          </tbody></table></div></div>`;
      } else {
        const ags = cmpGroups(list, agKey, (t) => t.name);
        const many = !sc && ags.length > 150;
        if (sc && sc.kind === 'ag' && !C.open && ags[0]) C.open = ags[0].k;
        table = `<div class="ir-box"><div class="ir-bh"><h4>${sc ? `Agent-wise · ${esc(sc.label)}` : 'Agent-wise'} <small>how old each agent's issued tags were · "Tags ▾" = issued barcodes</small></h4>${sc ? '' : '<span class="ir-cseg"><button type="button" data-cview="tl">TL</button><button type="button" class="on" data-cview="agent">Agent</button></span>'}</div>
          <div class="ir-scroll"><table class="ir-t ir-ct"><thead><tr class="g"><th></th><th class="r" colspan="3">Count</th><th class="r" colspan="6">Issued · age in old report</th><th></th></tr><tr><th>Agent</th><th class="r">In old</th><th class="r">Still</th><th class="r">Issued</th>${ibHead}<th></th></tr></thead><tbody>
          ${cmpAgentRows(many ? ags.slice(0, 150) : ags, true)}</tbody><tfoot><tr><td>Total${many ? ` (${fmt(ags.length)} agents · top 150 shown)` : ` · ${fmt(ags.length)} agents`}</td><td class="r">${fmt(A.old)}</td><td class="r">${fmt(A.still)}</td><td class="r">${fmt(A.iss)}</td><td class="r">${pc(A.iss, A.old)}</td>${A.by.map((x) => `<td class="r">${fmt(x.iss)}</td>`).join('')}<td></td></tr></tfoot></table></div></div>`;
      }
      const issN = list.filter((t) => t.iss).length;
      el.innerHTML = head + `<div class="ir-pad">${savedOf(res) ? '' : `<div class="ir-keep"><b>Keep this report?</b><span>Save it and you do not have to upload it again</span><button type="button" class="btn small primary" data-sv-save>Save this report</button></div>`}<h4>Result · old report ${esc(prettyDate(res.asOn) || '')} → stock on ${esc(prettyDate(S.today))}${C.bk.every(Boolean) ? '' : ` · <span class="ir-cnote">age filter: ${BANDS.filter((b) => C.bk[b.i]).map((b) => esc(b.long)).join(', ')}</span>`}</h4>
        <div class="ir-cbar"><div class="ir-cq"><label class="sr-only" for="ir-cq">Search TL or agent in this report</label><input id="ir-cq" class="input" autocomplete="off" placeholder="Search TL or agent in this report" value="${esc(C.q)}">${cmpSugHtml()}</div>
          ${sc ? `<span class="ir-cchip">${sc.kind === 'tl' ? 'TL' : 'Agent'} · ${esc(sc.label)}<button type="button" data-cclear aria-label="Clear">✕</button></span>` : ''}<span class="ir-cage" role="group" aria-label="Tag age in old report"><b>Age</b><button type="button" class="ir-cak${C.bk.every(Boolean) ? ' on' : ''}" data-cbk="all" aria-pressed="${C.bk.every(Boolean)}">All</button>${BANDS.map((b) => `<button type="button" class="ir-cak${C.bk[b.i] && !C.bk.every(Boolean) ? ' on' : ''}" style="--c:${b.c}" data-cbk="${b.i}" aria-pressed="${!!C.bk[b.i]}">${esc(b.l)}</button>`).join('')}</span><span class="ir-sp"></span>
          <button type="button" class="btn primary" data-cmpcsv="iss" ${issN ? '' : 'disabled'}>⬇ Issued tags · CSV (${fmt(issN)})</button><button type="button" class="btn" data-cmpcsv="agents">⬇ Agent-wise + all tags · Excel</button></div>
        <div class="ir-rcs">${cards}</div>${flow}
        <div class="ir-two">${ageT}${bars}</div>${table}</div>`;
    }
    // 💾 v3.125.1133 — an uploaded report can be saved: it opens by itself and is checked against today's stock until it is removed.
    const savedOf = (r) => (r ? C.saved.find((x) => x.id === r.savedId || (x.asOn === r.asOn && x.total === r.total && (x.ids || []).join() === (r.ids || []).join())) : null);
    async function savedList(force) {
      if (C.savedP && !force) return C.savedP;
      C.savedP = SAVED.list().then((l) => { C.saved = l; C.savedErr = ''; }).catch((e) => { C.savedErr = 'The saved reports could not be read just now.'; C.savedP = null; console.warn('saved reports', e); });
      return C.savedP;
    }
    async function savedStart() {
      await savedList(); drawCmp();
      const stale = C.res && savedOf(C.res) && Date.now() - (C.at || 0) > 10 * 60e3;
      if (C.busy || (C.res && !stale)) return;
      let last = ''; try { last = localStorage.getItem('ff_recon_open') || ''; } catch { /* optional */ }
      const x = (stale && savedOf(C.res)) || C.saved.find((y) => y.id === last) || C.saved[0]; if (x) openSaved(x.id, stale);
    }
    async function openSaved(id, keep) {
      if (!keep) { C.scope = null; C.q = ''; C.open = ''; C.view = 'tl'; C.bk = [true, true, true, true, true]; }
      drawCmp({ busy: 'Opening the saved report…' });
      try {
        const d = await SAVED.get(id); if (!d || !Array.isArray(d.rows)) throw new Error('This saved report could not be opened. Upload it once more.');
        try { localStorage.setItem('ff_recon_open', id); } catch { /* optional */ }
        await compareOld({ list: d.rows.map(([ch, tag, b, age, date, cls, name, aid, tl, bcShow]) => ({ ch, tag, b, age, date, cls, name, id: aid, tl, bcShow, bc: String(bcShow || '').replace(/\D/g, '') })), asOn: d.asOn, ids: d.ids || [], chs: d.chs || ['ff', 'gv'], savedId: id });
      } catch (err) { drawCmp({ err: String((err && err.message) || err) }); }
    }
    async function saveReport(btn) {
      const r = C.res; if (!r || savedOf(r)) return; U.setButtonBusy(btn, true, 'Saving…');
      try {
        const id = `r${Date.now().toString(36)}`, d = { id, asOn: r.asOn, ids: r.ids, chs: r.chs, total: r.total, savedAt: Date.now(), rows: r.tags.map((t) => [t.ch, t.tag, t.b, t.age, t.date, t.cls, t.name, t.id, t.tl, t.bcShow]) };
        await SAVED.put(d); r.savedId = id; try { localStorage.setItem('ff_recon_open', id); } catch { /* optional */ }
        await savedList(true); drawCmp(); U.toast('Report saved. It opens by itself until you remove it.', 'ok');
      } catch (err) { U.setButtonBusy(btn, false); U.toast(`The report was not saved: ${String((err && err.message) || err)}`, 'err'); }
    }
    async function removeSaved(id, btn) {
      if (btn.dataset.sure !== '1') { btn.dataset.sure = '1'; btn.textContent = 'Tap again to remove'; setTimeout(() => { if (btn.isConnected) { btn.dataset.sure = ''; btn.textContent = 'Remove'; } }, 4000); return; }
      try { await SAVED.del(id); } catch (err) { U.toast(`Not removed: ${String((err && err.message) || err)}`, 'err'); return; }
      const open = C.res && savedOf(C.res); if (open && open.id === id) { C.res = null; C.busy = null; }
      await savedList(true); drawCmp(); U.toast('Saved report removed', 'ok');
    }
    function savedHtml(res) {
      if (C.savedErr) return `<div class="ir-saved"><small>${esc(C.savedErr)}</small></div>`; if (!C.saved.length) return '';
      const on = savedOf(res && !res.busy && !res.err ? res : C.res);
      return `<div class="ir-saved"><b>Saved reports</b>${C.saved.map((x) => `<div class="ir-sv${on && on.id === x.id ? ' on' : ''}"><button type="button" class="ir-sv-o" data-sv-open="${esc(x.id)}" aria-pressed="${!!(on && on.id === x.id)}"><b>${esc(prettyDate(x.asOn) || 'No date')}</b><small>${fmt(x.total)} tags · ${esc((x.chs || []).map((c) => c.toUpperCase()).join(' + '))}</small></button><button type="button" class="ir-sv-x" data-sv-del="${esc(x.id)}">Remove</button></div>`).join('')}<small>${SAVED.where()}</small></div>`;
    }
    async function compareFiles(files) {
      C.scope = null; C.q = ''; C.open = ''; C.view = 'tl'; C.bk = [true, true, true, true, true];
      drawCmp({ busy: 'Reading the old report…' });
      try {
        const sheets = [];
        for (const f of files) {
          if (/\.zip$/i.test(f.name)) (await readZip(f)).forEach((x) => sheets.push(x)); else if (/\.xlsx$/i.test(f.name)) (await xlsxToCsv(new Uint8Array(await f.arrayBuffer()), f.name)).forEach((x) => sheets.push(x)); else sheets.push({ name: f.name, text: await f.text() });
        }
        const old = new Map(), ids = new Set(); let asOn = '', minBand = 4;
        const chs = new Set(), look = lookup();
        const dOf = (s) => { const m = String(s || '').match(/(\d{2})-(\d{2})-(\d{4})/); if (m) return `${m[3]}-${m[2]}-${m[1]}`; const n = String(s || '').match(/(\d{4})-(\d{2})-(\d{2})/); return n ? n[0] : ''; };
        for (const sh of sheets) {
          const rows = parseCsv(sh.text); if (rows.length < 2) continue;
          const h = rows[0].map((x) => x.trim().toLowerCase()), ix = (n) => h.indexOf(n);
          const iTag = ix('tag id'), iBand = ix('age bucket'), iAs = ix('as on'), iRid = ix('report id'), iCh = ix('channel'), iAg = ix('agent'), iAid = ix('agent id'), iTl = ix('tl'), iBc = ix('barcode'), iCls = ix('class'), iDt = ix('allocated date'), iAge = ix('age on as-on date (days)');
          // the raw EToll "Tag Inventory Report" from IDFC (TAG_ID, BARCODE, AGENT_ID, AGENT_ALLOCATED_AT …): only tags allocated to an agent;
          // the as-on date comes from the file name (…_2026-12-16_0900.csv) or the newest allocation.
          const jTag = ix('tag_id'), jAid = ix('agent_id'), jAt = ix('agent_allocated_at');
          if (iTag < 0 && jTag >= 0 && jAid >= 0) {
            const fn = String(sh.name || '').match(/(\d{4}-\d{2}-\d{2})_\d{4}/);
            const jBc = ix('barcode'), jAg = ix('agent_name'), jCls = ix('tag_class');
            let asRaw = fn ? fn[1] : '';
            if (!asRaw) for (let k = 1; k < rows.length; k++) { const d = dOf(rows[k][jAt]); if (d > asRaw) asRaw = d; }
            const asMs = Date.parse(asRaw + 'T00:00:00');
            for (let k = 1; k < rows.length; k++) {
              const r = rows[k]; const tag = (r[jTag] || '').trim(), aid = (r[jAid] || '').trim(); if (!tag || !aid) continue;
              const d = dOf(r[jAt]); const age = d && Number.isFinite(asMs) ? Math.max(0, Math.round((asMs - Date.parse(d + 'T00:00:00')) / 864e5)) : null;
              const bi = bandOfAge(age); if (bi < 0) continue;
              const name = (r[jAg] || '').trim(), e = look.get(entKey('ff', aid, name)), c = jCls >= 0 ? String(r[jCls] || '').trim() : '';
              chs.add('ff'); if (bi < minBand) minBand = bi;
              old.set('ff|' + tag, { ch: 'ff', tag, b: bi, age, date: d, cls: c ? (/^\d+$/.test(c) ? `VC${c}` : c) : '', name, id: aid, tl: (e && e.tl) || '', bcShow: jBc >= 0 ? String(r[jBc] || '').trim() : '', bc: jBc >= 0 ? String(r[jBc] || '').replace(/\D/g, '') : '' });
            }
            if (asRaw && (!asOn || asRaw < asOn)) asOn = asRaw;
            ids.add(String(sh.name || 'EToll report').replace(/^.*[\\/]/, ''));
            continue;
          }
          if (iTag < 0 || iBand < 0) continue;
          for (let k = 1; k < rows.length; k++) {
            const r = rows[k]; const tag = (r[iTag] || '').trim(); if (!tag) continue;
            const bi = BAND_BY_LONG.has(r[iBand]) ? BAND_BY_LONG.get(r[iBand]) : -1;
            if (bi < 0) continue;
            const ch = /gv/i.test(r[iCh] || '') ? 'gv' : 'ff';
            chs.add(ch); if (bi < minBand) minBand = bi;
            if (iAs >= 0 && r[iAs] && (!asOn || r[iAs] < asOn)) asOn = r[iAs];
            if (iRid >= 0 && r[iRid]) ids.add(r[iRid]);
            const ag = iAge >= 0 && r[iAge] !== '' ? Number(r[iAge]) : null;
            old.set(ch + '|' + tag, { ch, tag, b: bi, age: Number.isFinite(ag) ? ag : null, date: iDt >= 0 ? dOf(r[iDt]) : '', cls: iCls >= 0 ? r[iCls] || '' : '', name: r[iAg] || '', id: r[iAid] || '', tl: r[iTl] || '', bcShow: iBc >= 0 ? String(r[iBc] || '').trim() : '', bc: iBc >= 0 ? String(r[iBc] || '').replace(/\D/g, '') : '' });
          }
        }
        if (!old.size) throw new Error('No tag-wise rows found. Use a CSV or ZIP downloaded from this page with "Tag-wise list" ticked, or the IDFC EToll Tag Inventory Report.');
        await compareOld({ list: [...old.values()], asOn, ids: [...ids], chs: [...chs] });
      } catch (err) { drawCmp({ err: String((err && err.message) || err) }); }
    }
    /** old tags (from a file or a saved report) against today's stock */
    async function compareOld({ list, asOn, ids, chs, savedId }) {
      try {
        drawCmp({ busy: 'Checking today\'s stock…' });
        const old = new Map(list.map((o) => [`${o.ch}|${o.tag}`, o]));
        const now = new Map();
        for (const ch of chs) for (const r of await fetchTags(ch, [0, 1, 2, 3, 4], '')) now.set(ch + '|' + r.tagId, { b: bandOfAge(r.age), date: r.date, agent: r.agent, agentId: r.agentId });
        const tags = [];
        old.forEach((o, k) => { const n = now.get(k); o.iss = !n; o.nb = n ? n.b : o.b; tags.push(o); });
        // new since the report: today's tags of the same agents, allocated after the report date
        const agOf = new Map(tags.map((t) => [`${t.ch}|${t.id}|${norm(t.name)}`, t]));
        let fresh = 0; const freshByTl = new Map(), freshByAg = new Map();
        now.forEach((n, k) => {
          if (old.has(k) || !asOn || !(n.date > asOn)) return;
          const ak = `${k.split('|')[0]}|${n.agentId}|${norm(n.agent)}`, t = agOf.get(ak); if (!t) return;
          fresh++; freshByAg.set(ak, (freshByAg.get(ak) || 0) + 1); const tk = norm(tlOfT(t)); freshByTl.set(tk, (freshByTl.get(tk) || 0) + 1);
        });
        C.at = Date.now();
        drawCmp({ ids: [...ids], asOn, total: old.size, chs: [...chs], tags, fresh, freshByTl, freshByAg, savedId: savedId || '' });
      } catch (err) { drawCmp({ err: String((err && err.message) || err) }); }
    }
    // ---- 🔍 Tag check (v3.125.918): paste barcodes / tag IDs → who holds each, TL, age ----
    function drawTc() {
      const el = U.$('#ir-tc', root); if (!el) return;
      if (U.$('#ir-tcin', el)) { tcCount(); drawTcRes(); return; }   // already built: keep the textarea (focus, cursor) as it is
      el.innerHTML = `<div class="ir-tc-top"><div class="ir-tc-in"><b>Tag check</b><label for="ir-tcin">Paste barcodes or tag IDs — one per line, or separated by comma / space. An Excel column pastes straight in.</label>
          <textarea id="ir-tcin" class="input mono" rows="6" spellcheck="false" placeholder="608116-037-1033164&#10;34161FA820328EE84C2D86A0">${esc(TC.text)}</textarea>
          <div class="ir-tc-act"><button type="button" class="btn primary" data-tcgo>Check tags</button><button type="button" class="btn" data-tcclear>Clear</button><small id="ir-tccount"></small></div></div>
        <div class="ir-tc-help"><b>For every tag you get</b><span>• Barcode and tag ID (either one works)</span><span>• Class</span><span>• Agent name + agent ID</span><span>• TL name + TL ID</span><span>• Allocated date, age (days) and bucket</span><span>• Status: With agent / Office stock / Not in stock</span></div></div>
        <div id="ir-tcres"></div>`;
      tcCount(); drawTcRes();
    }
    const tcTokens = (s) => [...new Set(String(s || '').split(/[\s,;|]+/).map((x) => x.trim().replace(/^['"]+|['"]+$/g, '')).filter((x) => x.length >= 6))];
    function tcCount() { const c = U.$('#ir-tccount', root); if (c) { const n = tcTokens(TC.text).length; c.textContent = n ? `${fmt(n)} entered · up to 5,000 at once` : 'Paste and it checks by itself · up to 5,000 at once'; } }
    async function tcRun() {
      const toks = tcTokens(TC.text).slice(0, 5000);
      if (!toks.length) { TC.res = null; TC.err = 'Paste at least one barcode or tag ID.'; drawTcRes(); return; }
      TC.busy = 'Reading today\'s stock…'; TC.err = ''; drawTcRes();
      try {
        const asOn = S.asOn, byTag = new Map(), byBc = new Map();
        for (const ch of ['ff', 'gv']) for (const r of await allTags(ch, asOn)) {
          const o = { ch, ...r }, t = String(r.tagId || '').toUpperCase(), bc = String(r.barcode || '').replace(/\D/g, '');
          if (t && !byTag.has(t)) byTag.set(t, o); if (bc && !byBc.has(bc)) byBc.set(bc, o);
        }
        const idOf = new Map(); ents().forEach((e) => { if (!e.off && e.id) { const k = `${e.ch}|${norm(e.name)}`; if (!idOf.has(k)) idOf.set(k, e.id); } });
        TC.res = toks.map((x, i) => {
          const hex = /^[0-9a-f]{16,}$/i.test(x) && /[a-f]/i.test(x), r = hex ? byTag.get(x.toUpperCase()) : (byBc.get(x.replace(/\D/g, '')) || byTag.get(x.toUpperCase()));
          if (!r) return { n: i + 1, input: x, st: 'none' };
          const off = !String(r.agent || '').trim() && !String(r.agentId || '').trim();
          const b = bandOfAge(r.age);
          return { n: i + 1, input: x, st: off ? 'off' : 'ok', ch: r.ch, bc: r.barcode || '', tag: r.tagId || '', cls: r.cls || '', agent: r.agent || '', agentId: r.agentId || '', tl: r.tl || '', tlId: r.tl ? (idOf.get(`${r.ch}|${norm(r.tl)}`) || '') : '', date: r.date || '', age: Number.isFinite(Number(r.age)) && r.age !== '' && r.age !== null ? Number(r.age) : null, b: b >= 0 && b < 5 ? b : -1 };
        });
        TC.asOn = asOn;
      } catch (err) { TC.err = String((err && err.message) || err); }
      TC.busy = ''; drawTcRes();
    }
    function tcShown() {
      if (!TC.res) return [];
      const allAge = TC.bk.every(Boolean);
      return TC.res.filter((r) => (TC.st === 'all' || r.st === TC.st) && (allAge || (r.b >= 0 && TC.bk[r.b])));
    }
    function drawTcRes() {
      const el = U.$('#ir-tcres', root); if (!el) return;
      if (TC.busy) { el.innerHTML = `<div class="ir-pad">${U.spinner(TC.busy)}</div>`; return; }
      if (TC.err) { el.innerHTML = `<div class="ir-pad ir-err">${esc(TC.err)}</div>`; return; }
      if (!TC.res) { el.innerHTML = ''; return; }
      const R = TC.res, ok = R.filter((r) => r.st === 'ok'), off = R.filter((r) => r.st === 'off'), none = R.filter((r) => r.st === 'none');
      const agents = new Set(ok.map((r) => r.ch + r.agentId + r.agent)).size, tls = new Set(ok.filter((r) => r.tl).map((r) => r.ch + norm(r.tl))).size;
      const card = (l, v, s, col) => `<div class="ir-rc" style="--c:${col}"><small>${l}</small><b>${v}</b><em>${s}</em></div>`;
      const bCnt = (i) => R.filter((r) => r.b === i).length, allAge = TC.bk.every(Boolean);
      const st = { ok: '<span class="ir-tcs ok">With agent</span>', off: '<span class="ir-tcs off">Office stock</span>', none: '<span class="ir-tcs no">Not in stock</span>' };
      const rows = tcShown();
      el.innerHTML = `<div class="ir-rcs ir-tc-cards">${card('Entered', fmt(R.length), 'unique barcodes / tag IDs', '#0b1d4a')}${card('With agent', fmt(ok.length), `${fmt(agents)} agents · ${fmt(tls)} TLs`, '#16a34a')}${card('Office stock', fmt(off.length), 'not given to an agent', '#1e3a8a')}${card('Not in stock', fmt(none.length), 'issued, or a wrong number', '#dc2626')}</div>
        <div class="ir-box"><div class="ir-cbar"><b>Result</b><span class="ir-cage" role="group" aria-label="Age"><b>Age</b><button type="button" class="ir-cak${allAge ? ' on' : ''}" data-tcbk="all">All ${fmt(R.length)}</button>${BANDS.map((b) => `<button type="button" class="ir-cak${TC.bk[b.i] && !allAge ? ' on' : ''}" style="--c:${b.c}" data-tcbk="${b.i}">${esc(b.l)} <em>${fmt(bCnt(b.i))}</em></button>`).join('')}</span>
          <span class="ir-cage" role="group" aria-label="Status">${[['ok', 'With agent', ok.length], ['off', 'Office', off.length], ['none', 'Not in stock', none.length]].map(([k, l, n]) => `<button type="button" class="ir-cak${TC.st === k ? ' on' : ''}" data-tcst="${k}">${l} <em>${fmt(n)}</em></button>`).join('')}</span><span class="ir-sp"></span>
          <button type="button" class="btn primary" data-tccsv ${rows.length ? '' : 'disabled'}>⬇ CSV (${fmt(rows.length)})</button></div>
        <div class="ir-scroll"><table class="ir-t ir-ct"><thead><tr><th>#</th><th>Barcode</th><th>Tag ID</th><th>Class</th><th>Agent · ID</th><th>TL · ID</th><th>Allocated</th><th class="r">Age</th><th>Bucket</th><th>Status</th></tr></thead><tbody>
        ${rows.slice(0, 1000).map((r) => r.st === 'none' ? `<tr><td>${r.n}</td><td class="mono"><b>${esc(r.input)}</b></td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td class="r">—</td><td>—</td><td>${st.none}</td></tr>`
          : `<tr><td>${r.n}</td><td class="mono"><b>${esc(r.bc || r.input)}</b></td><td class="mono">${esc(r.tag)}</td><td>${esc(r.cls || '—')}</td><td>${r.st === 'off' ? '<b>Office stock</b>' : `<b>${esc(r.agent)}</b><small>${esc(r.ch.toUpperCase())} · ${esc(r.agentId)}</small>`}</td><td>${r.tl ? `${esc(r.tl)}<small>${esc(r.tlId || '—')}</small>` : '—'}</td><td>${esc(prettyDate(r.date) || '—')}</td><td class="r">${r.age === null ? '—' : `${fmt(r.age)} days`}</td><td>${r.b >= 0 ? `<b style="color:${BANDS[r.b].c}">${esc(BANDS[r.b].l)}</b>` : '—'}</td><td>${st[r.st]}</td></tr>`).join('')}
        </tbody></table></div>${rows.length > 1000 ? `<p class="ir-hint">First 1,000 shown · all ${fmt(rows.length)} in the CSV</p>` : ''}<p class="ir-hint">Checked against stock as on ${esc(prettyDate(TC.asOn) || '')}.</p></div>`;
    }
    function tcCsv() {
      const rows = tcShown(), lbl = { ok: 'With agent', off: 'Office stock', none: 'Not in stock' };
      U.downloadCsv(`Inventory Reconciliation - Tag check - ${prettyDate(S.today) || S.today}.csv`, ['#', 'Entered', 'Barcode', 'Tag ID', 'Channel', 'Class', 'Agent', 'Agent ID', 'TL', 'TL ID', 'Allocated date', 'Age (days)', 'Age bucket', 'Status', 'Checked on'],
        rows.map((r) => [r.n, r.input, r.bc || '', r.tag || '', r.ch ? r.ch.toUpperCase() : '', r.cls || '', r.agent || '', r.agentId || '', r.tl || '', r.tlId || '', r.date || '', r.age === null || r.age === undefined ? '' : r.age, r.b >= 0 ? BANDS[r.b].long : '', lbl[r.st], TC.asOn || S.asOn]));
    }
    // which = 'iss' | 'still' | 'all' — tag rows with barcode, sorted TL → agent → oldest first
    function cmpTagRows(list, r, which) {
      return list.filter((t) => (which === 'all' ? true : which === 'iss' ? t.iss : !t.iss)).sort((a, b) => tlOfT(a).localeCompare(tlOfT(b)) || a.name.localeCompare(b.name) || b.b - a.b)
        .map((t) => [t.ch.toUpperCase(), t.tl, t.name, t.id, t.tag, t.bcShow || t.bc, t.cls, t.date, t.age === null ? '' : t.age, BANDS[t.b].long, r.asOn, S.today, t.iss ? 'Issued (not in stock today)' : 'Still in stock']);
    }
    const cmpIssuedRows = (list, r) => cmpTagRows(list, r, 'iss');
    /** "Inventory Reconciliation - <TL / agent / All> - 16 Dec 2026" */
    const cmpFileName = (ext) => `Inventory Reconciliation - ${(C.scope ? C.scope.label : 'All').replace(/[\\/:*?"<>|]+/g, ' ').trim()} - ${prettyDate(S.today) || S.today}.${ext}`;
    const CMP_ISS_HEAD = ['Channel', 'TL', 'Agent', 'Agent ID', 'Tag ID', 'Barcode', 'Class', 'Allocated date', 'Age on old report date (days)', 'Age bucket in old report', 'Old report date', 'Checked on', 'Status'];
    async function cmpCsv(kind, btn) {
      const r = C.res; if (!r) return;
      const list = cmpScoped();
      if (kind === 'iss') { U.downloadCsv(cmpFileName('csv'), CMP_ISS_HEAD, cmpIssuedRows(list, r)); return; }
      // one Excel: Agent pivot (old / still / issued + issued by age) + every issued tag with barcode
      if (btn) U.setButtonBusy(btn, true, 'Excel…');
      try {
        const groups = cmpGroups(list, agKey, (t) => t.name).sort((a, b) => tlOfT(a.first).localeCompare(tlOfT(b.first)) || b.iss - a.iss);
        const PH = ['Channel', 'TL', 'Agent', 'Agent ID', 'In old report', 'Still in stock', 'Issued', '% issued', ...BANDS.map((b) => `Issued · ${b.long}`)];
        const A = cmpAgg(list);
        const scopeTxt = `${C.scope ? `${C.scope.kind === 'tl' ? 'TL' : 'Agent'} ${C.scope.label}` : 'All'}${C.bk.every(Boolean) ? '' : ` · age ${BANDS.filter((b) => C.bk[b.i]).map((b) => b.long).join(', ')}`}`;
        const pivot = { name: 'Agent pivot', title: `OLD REPORT ${prettyDate(r.asOn)} → STOCK ${prettyDate(S.today)} · ${scopeTxt} · issued = in old report, not in stock today`, head: PH, numCols: PH.map((_, i) => i).filter((i) => i >= 4),
          rows: groups.map((g) => [g.first.ch.toUpperCase(), g.first.tl, g.first.name, g.first.id, g.old, g.still, g.iss, g.old ? Math.round((g.iss * 1000) / g.old) / 10 : 0, ...g.by.map((x) => x.iss)]),
          foot: ['TOTAL', '', `${fmt(groups.length)} agents`, '', A.old, A.still, A.iss, A.old ? Math.round((A.iss * 1000) / A.old) / 10 : 0, ...A.by.map((x) => x.iss)], widths: [9, 24, 30, 22, 13, 13, 11, 10, 14, 14, 14, 14, 14] };
        const tagSheet = (name, title, which) => { const rows = cmpTagRows(list, r, which); return { name, title: `${title} — barcode wise · ${scopeTxt}`, head: CMP_ISS_HEAD, numCols: [8], tintCol: 9, rows, foot: ['TOTAL TAGS', rows.length], widths: [9, 24, 30, 22, 28, 22, 8, 14, 12, 18, 14, 14, 28] }; };
        const sheets = [pivot, tagSheet('In old report', `IN OLD REPORT (${prettyDate(r.asOn)})`, 'all'), tagSheet('Still in stock', `STILL IN STOCK ON ${prettyDate(S.today)}`, 'still'), tagSheet('Issued tags', 'ISSUED (in old report, not in stock today)', 'iss')];
        U.downloadBlob(cmpFileName('xlsx'), new Blob([await makeXlsxBytes(sheets)], { type: XLSX_MIME }));
      } catch (err) { U.toast(String((err && err.message) || err), 'error'); }
      finally { if (btn) U.setButtonBusy(btn, false); }
    }


    // ---- events ----
    root.addEventListener('click', async (ev) => {
      const t = ev.target; const q = (s) => t.closest(s);
      let b;
      if ((b = q('[data-seg]'))) { S.seg = b.dataset.seg; S.show = 60; VIEW.v = 'stock'; drawTabs(); drawKpis(); drawTable(); applyView(); return; }
      if ((b = q('[data-irview]'))) { VIEW.v = VIEW.v === b.dataset.irview ? 'stock' : b.dataset.irview; drawTabs(); applyView(); if (VIEW.v === 'tag') { const ta = U.$('#ir-tcin', root); if (ta && !TC.res) ta.focus(); } return; }
      if ((b = q('[data-tcgo]'))) { tcRun(); return; }
      if (q('[data-tcclear]')) { TC.text = ''; TC.res = null; TC.err = ''; const ta = U.$('#ir-tcin', root); if (ta) ta.value = ''; drawTcRes(); return; }
      if ((b = q('[data-tcbk]'))) { const v = b.dataset.tcbk; if (v === 'all') TC.bk = [true, true, true, true, true]; else { const i = Number(v); if (TC.bk.every(Boolean)) TC.bk = TC.bk.map((_, j) => j === i); else TC.bk[i] = !TC.bk[i]; if (!TC.bk.some(Boolean)) TC.bk = [true, true, true, true, true]; } drawTcRes(); return; }
      if ((b = q('[data-tcst]'))) { TC.st = TC.st === b.dataset.tcst ? 'all' : b.dataset.tcst; drawTcRes(); return; }
      if (q('[data-tccsv]')) { tcCsv(); return; }
      if ((b = q('[data-view]'))) { S.view = b.dataset.view; S.show = 60; drawTable(); return; }
      if (q('[data-tblcsv]')) { tableCsv(); return; }
      if ((b = q('[data-stf]'))) { EXTRA.st = b.dataset.stf; S.show = 60; drawTable(); return; }
      if ((b = q('[data-bk]'))) { const i = b.dataset.bk; S.bk[i] = !S.bk[i]; drawTable(); drawPanel(); return; }
      if ((b = q('[data-grp]'))) { S.grp[b.dataset.grp] = !S.grp[b.dataset.grp]; drawPanel(); return; }
      if ((b = q('[data-quick]'))) {
        const k = b.dataset.quick, go = U.$('#ir-go', root) || b;
        if (k === 'pick') { S.packSel = 'both'; drawPanel(); downloadSpecial(U.$('#ir-go', root)); return; }
        if (k === 'pickpivot') { S.packSel = 'pivot'; drawPanel(); downloadSpecial(U.$('#ir-go', root)); return; }
        if (k === 'pivotall') { GROUPS.forEach((g) => { S.grp[g.k] = g.k !== 'ffo'; }); S.pack = 'pivot'; drawPanel(); downloadSpecial(U.$('#ir-go', root)); return; }
        if (k === 'six') { [1, 2, 3].forEach((i) => { S.bk[i] = false; }); S.bk[4] = true; GROUPS.forEach((g) => { S.grp[g.k] = g.k !== 'ffo'; }); S.pack = 'one'; drawTable(); drawPanel(); downloadSpecial(U.$('#ir-go', root) || go); return; }
        return;
      }
      if ((b = q('[data-fmt]'))) { S.fmt = b.dataset.fmt; drawPanel(); drawTable(); return; }
      if ((b = q('[data-pick]'))) { doPick(Number(b.dataset.pick)); return; }
      if (q('[data-clearpick]')) { clearPick(); return; }
      if ((b = q('[data-pack]'))) { if (S.pick) S.packSel = b.dataset.pack; else S.pack = b.dataset.pack; drawPanel(); return; }
      if (S.sugOpen && !q('.ir-qw')) { S.sugOpen = false; drawTable(); }
      if ((b = q('[data-sort]'))) { const v = b.dataset.sort; S.sort = v === 'name' || v === 't' ? v : Number(v); drawTable(); return; }
      if (q('[data-more]')) { S.show += 60; drawTable(); return; }
      if (q('#ir-go')) { const md = S.pick ? S.packSel : S.pack; if (S.pick || md === 'pivot') downloadSpecial(U.$('#ir-go', root)); else download(null); return; }
      if (q('[data-dlticked]')) { download(ents().filter((e) => S.ticked.has(e.ch + '|' + e.key))); return; }
      if ((b = q('[data-one]'))) {
        const e = U.$('#ir-table', root)._rows[Number(b.dataset.one)]; if (!e) return;
        U.setButtonBusy(b, true, 'CSV…');
        try { await (S.view === 'tl' ? download(ents().filter((x) => !x.direct && x.ch === e.ch && norm(x.tl || x.name) === norm(e.tl))) : download([e])); } finally { U.setButtonBusy(b, false); }
        return;
      }
      if ((b = q('[data-sv-save]'))) { saveReport(b); return; }
      if ((b = q('[data-sv-open]'))) { openSaved(b.dataset.svOpen); return; }
      if ((b = q('[data-sv-del]'))) { removeSaved(b.dataset.svDel, b); return; }
      if ((b = q('[data-cmpcsv]'))) { cmpCsv(b.dataset.cmpcsv, b); return; }
      if ((b = q('[data-cs]'))) { C.scope = { kind: b.dataset.cs, key: b.dataset.k, label: b.dataset.l }; C.q = ''; C.sug = false; C.open = ''; drawCmp(); U.$('#ir-cmp', root).scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
      if ((b = q('[data-cbk]'))) {
        const v = b.dataset.cbk;
        if (v === 'all') C.bk = [true, true, true, true, true];
        else { const i = Number(v); if (C.bk.every(Boolean)) C.bk = C.bk.map((_, j) => j === i); else C.bk[i] = !C.bk[i]; if (!C.bk.some(Boolean)) C.bk = [true, true, true, true, true]; }
        C.open = ''; drawCmp(); return;
      }
      if (q('[data-cclear]')) { C.scope = null; C.open = ''; drawCmp(); return; }
      if ((b = q('[data-cview]'))) { C.view = b.dataset.cview; C.open = ''; drawCmp(); return; }
      if ((b = q('[data-copen]'))) { C.open = C.open === b.dataset.copen ? '' : b.dataset.copen; drawCmp(); return; }
      if (C.sug && !q('.ir-cq')) { C.sug = false; drawCmp(); }
      if (q('[data-ir-retry]')) load(true);
    });
    root.addEventListener('change', (ev) => {
      const t = ev.target;
      if (t.id === 'ir-asof') { if (t.value && t.value <= S.today) { S.asOn = t.value; load(false); } return; }
      if (t.id === 'ir-min') { S.min = Number(t.value) || 0; drawTable(); return; }
      if (t.id === 'ir-x-stock') { S.onlyStock = t.checked; drawPanel(); drawTable(); return; }
      if (t.id === 'ir-x-tags') { S.tagList = t.checked; drawPanel(); return; }
      if (t.id === 'ir-x-sum') { S.summary = t.checked; drawPanel(); return; }
      if (t.id === 'ir-all') { (U.$('#ir-table', root)._rows || []).forEach((e) => { const k = e.ch + '|' + e.key; if (t.checked) S.ticked.add(k); else S.ticked.delete(k); }); drawTable(); return; }
      if (t.dataset && t.dataset.tick) { if (t.checked) S.ticked.add(t.dataset.tick); else S.ticked.delete(t.dataset.tick); const f = U.$('.ir-cf', root); if (f) drawTable(); return; }
      if (t.id === 'ir-file' && t.files && t.files.length) { compareFiles([...t.files]); t.value = ''; }
    });
    root.addEventListener('dragover', (ev) => { const d = ev.target.closest && ev.target.closest('#ir-drop'); if (d) { ev.preventDefault(); d.classList.add('on'); } });
    root.addEventListener('dragleave', (ev) => { const d = ev.target.closest && ev.target.closest('#ir-drop'); if (d) d.classList.remove('on'); });
    root.addEventListener('drop', (ev) => { const d = ev.target.closest && ev.target.closest('#ir-drop'); if (!d) return; ev.preventDefault(); d.classList.remove('on'); const fl = [...((ev.dataTransfer && ev.dataTransfer.files) || [])]; if (fl.length) compareFiles(fl); });
    let qt = 0;
    let cqT = 0, tcT = 0;
    root.addEventListener('input', (ev) => {
      if (ev.target.id !== 'ir-tcin') return;
      TC.text = ev.target.value; tcCount();
      clearTimeout(tcT); if (/[\s,;]/.test(TC.text.trim()) || ev.inputType === 'insertFromPaste') tcT = setTimeout(tcRun, 700);
    });
    root.addEventListener('input', (ev) => {
      if (ev.target.id !== 'ir-cq') return;
      clearTimeout(cqT); const v = ev.target.value;
      cqT = setTimeout(() => { C.q = v; C.sug = true; drawCmp(); const i = U.$('#ir-cq', root); if (i) { i.focus(); try { i.setSelectionRange(v.length, v.length); } catch { /* ignore */ } } }, 180);
    });
    root.addEventListener('input', (ev) => {
      if (ev.target.id !== 'ir-q') return;
      clearTimeout(qt); const v = ev.target.value; warmTags();
      qt = setTimeout(() => { const had = !!S.pick; S.pick = null; S.q = v; S.sugOpen = true; S.sugI = 0; S.show = 60; if (had) drawPanel(); const pos = v.length; drawTable(); const i = U.$('#ir-q', root); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch { /* ignore */ } } }, 220);
    });
    root.addEventListener('focusin', (ev) => { if (ev.target.id === 'ir-q') warmTags(); });
    root.addEventListener('keydown', (ev) => {
      if (ev.target.id !== 'ir-q') return;
      if (ev.key === 'Escape') { if (S.sugOpen) { S.sugOpen = false; drawTable(); const i = U.$('#ir-q', root); if (i) i.focus(); } return; }
      if (!S.sugOpen || !S.sug.length) return;
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault(); S.sugI = (S.sugI + (ev.key === 'ArrowDown' ? 1 : S.sug.length - 1)) % S.sug.length;
        root.querySelectorAll('.ir-sg').forEach((x, i) => x.classList.toggle('on', i === S.sugI));
        const cur = U.$('.ir-sg.on', root); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
      } else if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(qt); doPick(S.sugI); }
    });
    U.$('#ir-today', root).addEventListener('click', () => { S.asOn = S.today; U.$('#ir-asof', root).value = S.asOn; load(false); });
    U.$('#ir-refresh', root).addEventListener('click', () => load(true));
    await load(false);
  }

  FF.invRecon = { classify, parseCsv, makeZip, readZip, crc32, makeXlsxBytes, xlsxToCsv };
  FF.pages.invRecon = { title: 'Inventory Reconciliation', render };
})(window.FF);
