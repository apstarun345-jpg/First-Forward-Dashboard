// v3.125.1012 — any Excel or CSV from the bank → what the site knows about every row. No fixed format: a barcode, tag ID or vehicle number
// is known by how it looks, an agent by the agent list, and money columns by their numbers.
import { xlsxMatrices, csvMatrix } from './address-import.js';
import { normBarcode, normCls } from './stock-age.js';
const S = (v) => String(v == null ? '' : v).trim(), U = (v) => S(v).toUpperCase(), nk = (v) => U(v).replace(/[^A-Z0-9]+/g, ' ').trim();
const plain = (v) => { const s = S(v); if (/^\d(\.\d+)?e\+?\d+$/i.test(s)) { if (s.replace(/e.*/i, '').length < 14) return s; const n = Number(s); return Number.isSafeInteger(n) ? String(n) : s; } return s.replace(/^'/, ''); };   // Excel writes a long number as 6.0811602003572620E+15; when digits are cut off (6.08E+15) it stays unknown
export const asBarcode = (v) => { const p = plain(v); if (/e/i.test(p)) return ''; const b = normBarcode(p.replace(/[\s-]/g, '').replace(/\.0+$/, '')); return /^\d{16}$/.test(b) && b.startsWith('60') ? b : ''; };
export const asTag = (v) => { const t = U(v).replace(/\s/g, ''); return /^34161[0-9A-F]{8,25}$/.test(t) ? t : ''; };
export const asVrn = (v) => { const t = U(v).replace(/[^A-Z0-9]/g, ''); return /^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}|\d{2}BH\d{4}[A-Z]{1,2})$/.test(t) ? t : ''; };
const pad = (n) => String(n).padStart(2, '0');
export function asDay(v) {
  const s = S(v); let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/); if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = s.match(/^(\d{1,2})[-/. ]([A-Za-z]{3}|\d{1,2})[a-z]*[-/. ](\d{4}|\d{2})\b/); if (m) { const mo = /\d/.test(m[2]) ? Number(m[2]) : 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[2].toLowerCase()) / 3 + 1; if (Number.isInteger(mo) && mo >= 1 && mo <= 12) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${pad(mo)}-${pad(m[1])}`; }
  if (/^\d{5}(\.\d+)?$/.test(s) && s > 40000 && s < 60000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 864e5).toISOString().slice(0, 10);
  return '';
}
const asNum = (v) => { const s = S(v).replace(/[₹,\s]|^rs\.?/gi, ''); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null; };

export async function tablesOf(name, buf, readXls) {
  const head = buf.subarray(0, 4).toString('latin1');
  if (head.startsWith('PK')) return xlsxMatrices(buf);
  if (buf[0] === 0xd0 && buf[1] === 0xcf) { const r = await readXls(buf); return r.sheets.map((s) => (s.rows || []).map((x) => (x || []).map((c) => S(c instanceof Date ? c.toISOString().slice(0, 10) : c)))); }
  const text = buf[0] === 0xff && buf[1] === 0xfe ? buf.toString('utf16le') : buf.toString('utf8');
  if (/^\s*<(!doctype|html|table)/i.test(text)) { const cell = (x) => x.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim(); return [[...text.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => cell(c[1])))]; }   // many banks send a web page named .xls
  return [csvMatrix(text)];
}
const WORD = /date|time|barcode|serial|tag|vehicle|vrn|agent|name|id\b|code|class|amount|status|mobile|amt|commission|total|count|channel|reason/i;
/** known: { ids: Map ID → agent, names: Map name → agent } → { head, rows, col } or null when the sheet has nothing the site can look up */
export function understand(matrix, known) {
  const M = matrix.filter((r) => r.some((c) => S(c))); if (!M.length) return null;
  let h = -1, best = 0; M.slice(0, 30).forEach((r, i) => { const n = r.filter((c) => S(c) && S(c).length < 50 && WORD.test(c) && !/\d{4}/.test(c)).length; if (n > best) { best = n; h = i; } });
  if (best < 2 && !(best === 1 && M[h].filter((c) => S(c)).length <= 2)) h = -1;
  const rows = M.slice(h + 1), width = rows.reduce((n, r) => Math.max(n, r.length), h < 0 ? 0 : M[h].length); if (!rows.length) return null;
  const head = Array.from({ length: width }, (_, i) => (h >= 0 && S(M[h][i])) || `Column ${i + 1}`), sample = rows.length > 400 ? rows.filter((_, i) => i % Math.floor(rows.length / 400) === 0) : rows, col = { sums: [] };
  const share = (i, f) => { let n = 0, y = 0; for (const r of sample) { const c = S(r[i]); if (!c) continue; n++; if (f(c)) y++; } return n ? { part: y / n, y } : { part: 0, y: 0 }; };
  const pick = (f, min, used = []) => { let at = -1, top = 0; for (let i = 0; i < width; i++) { if (used.includes(i)) continue; const s = share(i, f); if (s.part >= min && s.y > top) { top = s.y; at = i; } } return at; };
  col.barcode = pick(asBarcode, 0.5); col.tag = pick(asTag, 0.5); col.vrn = pick(asVrn, 0.5);
  const notTl = (i) => !/\b(tl|team|leader|supervisor)\b/i.test(head[i]), ban = head.map((_, i) => i).filter((i) => !notTl(i)), tags = [col.barcode, col.tag, col.vrn];
  col.id = pick((c) => known.ids.has(U(plain(c)).replace(/\.0+$/, '')), 0.3, [...ban, ...tags]); if (col.id < 0) col.id = head.findIndex((x, i) => notTl(i) && /\b(agent|pos|partner|retailer)\b.*\b(id|code)\b/i.test(x));
  col.name = pick((c) => known.names.has(nk(c)), 0.3, [...ban, ...tags, col.id]); if (col.name < 0) col.name = head.findIndex((x, i) => notTl(i) && i !== col.id && /\b(agent|pos|partner|retailer)\b(.*\bname\b)?/i.test(x) && !/\b(id|code)\b/i.test(x));
  col.date = head.findIndex((x, i) => /date|time/i.test(x) && share(i, asDay).part > 0.5);
  const cut = head.map((_, i) => i).filter((i) => share(i, (c) => /^\d\.\d{1,11}e\+1[5-9]$/i.test(c)).part > 0.5); if (cut.length && col.barcode < 0 && col.tag < 0) throw new Error(`The numbers in “${head[cut[0]]}” are cut off in the file (like 6.08E+15). Please set that column to Text in Excel, or ask the bank for the original file.`);
  if (col.barcode < 0 && col.tag < 0 && col.vrn < 0 && col.id < 0 && col.name < 0) return null;
  for (let i = 0; i < width && col.sums.length < 8; i++) { if ([...tags, col.id, col.name, col.date].includes(i) || /\b(id|code|no|number|sr|sl|pin|pincode|mobile|phone|class|vc|date|year|month|day|bank|npci|account|a\/c|ifsc|utr|txn|transaction id|reference|ref)\b\.?/i.test(head[i])) continue; const s = share(i, (c) => asNum(c) !== null); if (s.part >= 0.7 && share(i, (c) => /^[6-9]\d{9}$/.test(c)).part < 0.3 && share(i, (c) => c.replace(/\D/g, '').length > 11).part < 0.3) col.sums.push(i); }
  return { head, rows, col };
}
const CH = { ff: 'First Forward', gv: 'GV Partner', office: 'Office' };
/**
 * t: understand(); look: { stock(key) → { ch, id, name, tl, cls } | null, sold(barcode, tag, vrn) → { d, ch, id, name, tl, c, v } | null }; known as above
 * → { sheets, facts }
 */
export function bankReport(t, look, known, file = '') {
  const { head, rows, col } = t, at = (r, i) => (i < 0 ? '' : S(r[i])), tags = [col.barcode, col.tag, col.vrn], hasTag = col.barcode >= 0 || col.tag >= 0 || col.vrn >= 0, seen = new Map(), groups = new Map(), every = [], lost = [], twice = [];
  const f = { file, rows: 0, office: 0, stock: 0, issued: 0, lost: 0, twice: 0, other: 0, agents: 0, noAgent: 0, sums: col.sums.map((i) => [head[i], 0]), hasTag };
  const agentOf = (id, name) => known.ids.get(U(plain(id)).replace(/\.0+$/, '')) || known.names.get(nk(name)) || null;
  const dateCols = head.map((x, i) => (/date|time/i.test(x) ? i : -1)).filter((i) => i >= 0);
  for (const r of rows) {
    const b = col.barcode < 0 ? '' : asBarcode(r[col.barcode]), g = col.tag < 0 ? '' : asTag(r[col.tag]), v = col.vrn < 0 ? '' : asVrn(r[col.vrn]), rid = at(r, col.id), rname = at(r, col.name), key = b || g || v;
    const odd = !key && tags.map((i) => at(r, i)).find((x) => x && !/total/i.test(x)); if (!key && !odd && !rid && !rname) continue; if (!rid && !key && /total/i.test(rname)) continue;   // the bank's own total line
    f.rows++; const own = agentOf(rid, rname); let status = '', h = null, day = '', cls = '', car = v, note = '';
    if (hasTag && key) {
      const s = (b && look.stock(b)) || (g && look.stock(g)) || null, x = look.sold(b, g, v);
      if (x) { status = s ? 'Issued (still in the stock list)' : 'Issued'; h = x; day = x.d || ''; cls = x.c || (s && s.cls) || ''; car = x.v || v; f.issued++; } else if (s) { status = s.ch === 'office' ? 'In stock, office' : 'In stock, with agent'; h = s; cls = s.cls || ''; if (s.ch === 'office') f.office++; else f.stock++; } else { status = 'Not found on the site'; f.lost++; }
      const n = (seen.get(key) || 0) + 1; seen.set(key, n); if (n > 1) { f.twice++; note = 'Same tag again in this file'; }
      if (own && h && h.ch !== 'office' && U(h.id) !== U(own.id) && nk(h.name) !== nk(own.name)) { f.other++; note = [note, 'The site has another agent'].filter(Boolean).join('; '); }
    } else if (hasTag) { status = odd ? 'Not a known tag number' : 'No tag in this row'; f.lost++; } else if (!own) { status = 'Agent not found on the site'; f.lost++; f.noAgent++; } else status = 'Agent found';
    const info = h && h.ch !== 'office' ? agentOf(h.id, h.name) || h : h, who = own || info || { name: rname || (status.startsWith('No') || status.startsWith('Agent') ? 'Not known' : ''), id: rid, ch: '', tl: '' };
    const line = [...head.map((_, i) => { const c = plain(r[i]); if (dateCols.includes(i)) return asDay(c) || c; if (col.sums.includes(i)) { const n = asNum(c); return n === null ? c : n; } return c; }), status, h ? h.name || '' : own ? own.name : '', h ? h.id || '' : own ? own.id : '', (info && info.tl) || (own && own.tl) || '', CH[(h || own || {}).ch] || '', normCls(cls) || '', day, car || '', note];
    every.push(line); if (/^(Not |No tag|Agent not)/.test(status)) lost.push(line); if (/Same tag/.test(note)) twice.push(line);
    const gk = `${who.ch}|${U(who.id) || nk(who.name)}`; let a = groups.get(gk); if (!a) groups.set(gk, a = { who, n: 0, stock: 0, issued: 0, lost: 0, sums: col.sums.map(() => 0) });
    a.n++; if (status.startsWith('In stock')) a.stock++; else if (status.startsWith('Issued')) a.issued++; else if (status !== 'Agent found') a.lost++; col.sums.forEach((i, k) => { const n = asNum(r[i]) || 0; a.sums[k] += n; f.sums[k][1] += n; });
  }
  const round = (n) => Math.round(n * 100) / 100, L = [...groups.values()].sort((a, b) => b.n - a.n), sumHead = col.sums.map((i) => head[i]), cnt = hasTag ? ['In stock', 'Issued', 'Not found'] : [], cells = (a) => [a.n, ...(hasTag ? [a.stock, a.issued, a.lost] : []), ...a.sums.map(round)];
  f.agents = L.filter((a) => a.who.ch && a.who.ch !== 'office').length; f.sums = f.sums.map(([k, n]) => [k, round(n)]);
  const tot = (list, skip) => (list.length ? [...list, ['TOTAL', ...Array.from({ length: list[0].length - 1 }, (_, i) => (i + 1 < skip ? '' : round(list.reduce((n, r) => n + (Number(r[i + 1]) || 0), 0))))]] : list), tls = new Map();
  for (const a of L) { const k = a.who.ch === 'office' ? 'Office stock' : a.who.tl || (a.who.ch ? 'Direct agents' : 'Not known'), kk = `${a.who.ch}|${nk(k)}`; let x = tls.get(kk); if (!x) tls.set(kk, x = { name: k, ch: a.who.ch, ids: 0, n: 0, stock: 0, issued: 0, lost: 0, sums: a.sums.map(() => 0) }); x.ids++; for (const y of ['n', 'stock', 'issued', 'lost']) x[y] += a[y]; a.sums.forEach((n, i) => { x.sums[i] += n; }); }
  const H = [...head, 'Site: status', 'Site: with / issued by', 'Site: ID', 'Site: TL', 'Site: channel', 'Site: class', 'Site: issued on', 'Site: vehicle', 'Site: note'];
  const summary = [['File', file], ['Rows', f.rows], ...(hasTag ? [['In stock with agents', f.stock], ['In stock in the office', f.office], ['Issued', f.issued], ['Not found on the site', f.lost], ['Same tag more than once', f.twice], ['The site has another agent', f.other]] : [['Agents not found on the site', f.noAgent]]), ['Agents', f.agents], ...f.sums.map(([k, n]) => [`Total: ${k}`, n])];
  const sheets = [{ name: 'Summary', header: ['What', 'Result'], rows: summary }, { name: 'By agent', header: ['Agent', 'Agent ID', 'Channel', 'TL', 'Rows', ...cnt, ...sumHead], rows: tot(L.map((a) => [a.who.name || a.who.id || 'Not known', a.who.id || '', CH[a.who.ch] || '', a.who.tl || '', ...cells(a)]), 4) }, { name: 'By TL', header: ['TL', 'Channel', 'IDs', 'Rows', ...cnt, ...sumHead], rows: tot([...tls.values()].sort((a, b) => b.n - a.n).map((x) => [x.name, CH[x.ch] || '', x.ids, ...cells(x)]), 2) }, { name: 'Every row', header: H, rows: every }];
  if (lost.length) sheets.push({ name: 'Not found', header: H, rows: lost }); if (twice.length) sheets.push({ name: 'Same tag again', header: H, rows: twice });
  return { sheets, facts: f };
}
