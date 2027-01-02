import { deflateRawSync, inflateRawSync } from 'node:zlib';
/** 19 Dec — heavy index steps are generators that `yield` every few thousand rows: the sync API runs them straight
 *  through (same result), the async one lets the event loop breathe between slices (Render 0.1 CPU froze 17 s at boot). */
const STEP_ROWS = 2000;
function runSteps(gen) { let r = gen.next(); while (!r.done) r = gen.next(); return r.value; }
export async function runStepsAsync(gen, tick) { let r = gen.next(); while (!r.done) { await tick(); r = gen.next(); } return r.value; }
/* 🧓 STOCK AGEING — server side (v3.31).
 *
 * Kyun server par: StockDataa (~1 lakh rows) + GV Tag Assignment (~60k rows) ki har row browser me
 * download karke index banana bahut bhaari tha (pehli baar drawer kholte hi 20-30 MB JSON → loader
 * atka hua lagta tha). Ab server dono tabs ek baar padhta hai (gviz proxy cache), har agent / TL /
 * network ke bucket counts compact JSON me deta hai, aur tag-level list sirf click par.
 *
 * FF  (StockDataa): umr = Agent Allocated At (J) — khaali ho to BC Allocated At (G).
 * GV  (Tag Assignment): sheet me allocation date column nahi hai (Settings → gv.assignment.allocatedAt
 *     set ho to wahi). Warna GV tag ko StockDataa me TAG_ID / BARCODE (= GV serial) se match karke
 *     uski allocation date (J, phir G = BC/master ko allocate hone ki date) li jaati hai.
 *
 * Buckets cumulative hain (v3.28 jaise): ≥ 1 month (30 din) · ≥ 3 (90) · ≥ 5 (150) · ≥ 6 (180).
 * Groups: 0 = VC4 + VC20 (car) · 1 = VC5+ (commercial).
 * Pure functions — dev/stock-age.test.js inhe seedha test karta hai. */

export const AGE_THRESH = [30, 90, 150, 180];
export const AGE_MONTHS = [1, 3, 5, 6];
const DAY_MS = 86400e3;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
export const digits = (v) => str(v).replace(/\D/g, '');
export const normName = (v) => str(v).toUpperCase().replace(/\s+/g, ' ');
function expandSciDigits(raw) {
  const m = raw.match(/^([+-]?)(\d+)(?:\.(\d*))?[eE]([+-]?\d+)$/);
  if (!m) return raw;
  const sign = m[1] || '', whole = m[2], frac = m[3] || '', exp = Number(m[4]);
  const all = whole + frac, at = whole.length + exp;
  if (at <= 0) return sign + '0.' + '0'.repeat(Math.min(1000, -at)) + all;
  if (at >= all.length) return sign + all + '0'.repeat(Math.min(1000, at - all.length));
  return sign + all.slice(0, at) + '.' + all.slice(at);
}
export function normBarcode(v) {
  const raw = str(v);
  if (!raw || /^0+$/.test(raw)) return '';
  const expanded = expandSciDigits(raw).replace(/\.0+$/, '');
  return expanded.replace(/\D/g, '').replace(/^0+/, '');
}

/** Sheet ke date formats → UTC day number: Date(2026,4,12,…) · 2026-05-12 · 12-05-2026 18:38:03 IST · 12/05/26 · 12-May-2026. */
export function parseStockDay(value) {
  const x = str(value);
  if (!x) return 0;
  let m = x.match(/^Date\((\d{4}),\s*(\d{1,2}),\s*(\d{1,2})/);
  if (m) return Date.UTC(+m[1], +m[2], +m[3]) / DAY_MS;
  m = x.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS;
  m = x.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; if (+m[2] >= 1 && +m[2] <= 12) return Date.UTC(y, +m[2] - 1, +m[1]) / DAY_MS; }
  m = x.match(/^(\d{1,2})[\s/-]+([A-Za-z]{3})[a-z]*[\s/-]+(\d{2,4})/);
  if (m) { const mi = MONTHS.indexOf(m[2].toLowerCase()); const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; if (mi >= 0) return Date.UTC(y, mi, +m[1]) / DAY_MS; }
  return 0;
}
/** VC4 / VC20 → 0 (core) · remaining sab → 1 (VC5+). */
export function groupOf(cls) {
  const c = str(cls).toUpperCase().replace(/^VC/, '').replace(/\.0+$/, '');
  return c === '4' || c === '20' ? 0 : 1;
}
export function normCls(value) {
  const d = digits(value);
  if (/^(4|5|6|7|12|16|20)$/.test(d)) return `VC${d}`;
  return str(value).toUpperCase() || 'NA';
}
const isHeaderTag = (tagId, cls) => /^(TAG[_ ]?ID|TAGID)$/i.test(str(tagId)) || /^(TAG[_ ]?CLASS|VEHICLE[_ ]?CLASS|CLASS)$/i.test(str(cls));

function newNode(name, id, tl) { return { n: name || '', id: id || '', tl: tl || '', t: [0, 0], u: [0, 0], c: [[0, 0, 0, 0], [0, 0, 0, 0]], o: [0, 0], s: [0, 0], byCls: {}, clsStock: {} }; }
const stockBucket = (x) => { const u = String(x || 'VC4').toUpperCase().replace(/\s+/g, ''); if (/^\d+$/.test(u)) return `VC${u}`; return /^VC\d+\+?$/.test(u) ? u : (u.slice(0, 12) || 'VC4'); };
function addAge(node, g, age, cls) {
  node.t[g]++;
  if (cls !== undefined) {
    const bk = stockBucket(cls);
    node.clsStock = node.clsStock || {};
    node.clsStock[bk] = (node.clsStock[bk] || 0) + 1;
    const stdCls = (cls ? normCls(cls) : '') || 'VC4';
    node.byCls = node.byCls || {};
    const ce = node.byCls[stdCls] || (node.byCls[stdCls] = { t: 0, c: [0, 0, 0, 0], o: 0 });
    ce.t++;
    if (age !== null && age !== undefined && age >= 0) {
      if (age > ce.o) ce.o = age;
      for (let i = 0; i < AGE_THRESH.length; i++) if (age >= AGE_THRESH[i]) ce.c[i]++;
    }
  }
  if (age === null || age === undefined || age < 0) { node.u[g]++; return; }
  node.s[g] += age;
  if (age > node.o[g]) node.o[g] = age;
  for (let i = 0; i < AGE_THRESH.length; i++) if (age >= AGE_THRESH[i]) node.c[g][i]++;
}
/** Response ke liye compact shape (sum → avg). */
export function packNode(node) {
  const known = [node.t[0] - node.u[0], node.t[1] - node.u[1]];
  return { n: node.n, id: node.id, tl: node.tl, t: node.t, u: node.u, c: node.c, o: node.o, a: [known[0] ? Math.round(node.s[0] / known[0]) : 0, known[1] ? Math.round(node.s[1] / known[1]) : 0] };
}

/**
 * Index banao — INCREMENTAL builder.
 *
 * Pehle poora StockDataa (~1 lakh+ rows) + Tag Assignment (~60k) ek saath memory me aata tha (gviz JSON ~30 MB →
 * parse ke baad ~200-250 MB heap, measured 1.7 lakh + 59k rows par). Render ke chhote (512 MB) instance par
 * wahi build heap bhar sakta hai / 45 s upstream timeout paar kar sakta hai — tab har drawer + Agent/TL Summary
 * me "stock ageing load ho rahi hai" hamesha ghoomta rehta tha. Ab server page-by-page (25k rows) padhta hai
 * aur har page turant yahan `addFf` / `addGv` se index me mil jaata hai — peak memory sirf ek page + compact index.
 *
 *  Order: pehle saare FF pages (`addFf`), phir GV (`addGv`) — GV tag ki umr StockDataa ke tag ID / barcode
 *  match se aati hai. `finish()` ka output purane `buildStockAgeIndex` jaisa hi hai (same shape / same numbers).
 *
 *  ffRows: [{ id, tagId, barcode, cls, bcDate, agentId, agentName, agentDate, tl }]
 *  gvRows: [{ cls, tagId, serial, status, agentId, agentName, tlId, tlName, date }]
 *  todayDay: aaj ka UTC day number (IST date) · masterId: GV master ID (5845036) — sirf label ke liye.
 */
const NOT_ASSIGNED_RE = /^(not[\s_-]*assigned|unassigned|na|n\/a|none|null|nil|-+|0)$/i;
export const DEFAULT_GV_OUT_WORDS = ['ISSUE', 'SOLD', 'DISPATCH', 'DELIVER', 'RETURN', 'CANCEL', 'DEAD', 'BLOCK', 'LOST', 'DAMAGE', 'REPLAC', 'VOID', 'EXPIRE', 'CLOSED', 'INACTIVE'];
export function isGvOutStatus(status, outWords) {
  const st = str(status);
  if (!st || /not[\s_-]*assigned|unassigned/i.test(st)) return false;
  const words = outWords && outWords.length ? outWords : DEFAULT_GV_OUT_WORDS;
  const up = st.toUpperCase();
  return words.some((w) => up.includes(w));
}
export function isGvInStock(r, outWords) {
  return !!r && !isGvOutStatus(r.status, outWords);
}
/** GV Tag Assignment row tab "assigned" maani jaati hai jab uska GV agent ID / naam ho (not-assigned / blank nahi). */
export function isGvAssigned(r, outWords) {
  const id = str(r.agentId), name = str(r.agentName), st = str(r.status);
  if (/not[\s_-]*assigned|unassigned/i.test(st)) return false;
  if (isGvOutStatus(st, outWords)) return false;   // issued / out status = ab no stock
  const ok = (v) => v && !NOT_ASSIGNED_RE.test(v) && !/not[\s_-]*assigned|unassigned/i.test(v);
  return !!(ok(id) || ok(name));
}
export const TAG_TYPE_LABEL = { VC4: 'Car / Jeep / Van', VC5: 'Light Commercial', VC6: 'Three Axle Commercial', VC7: 'Bus / Truck', VC12: '4 to 6 axle', VC16: 'Heavy Construction', VC20: 'Light Goods / Mini LCV' };
const CLS_ORDER = ['VC12', 'VC16', 'VC4', 'VC5', 'VC6', 'VC7', 'VC20'];
/** StockDataa ke har tag ko 4 me se ek bucket: FF (sirf FF agent ID me) · GV (sirf GV ID me) · BOTH (dono) · OFFICE (kahin map nahi).
 *  Match: TAG_ID ya BARCODE (= GV serial). GV "not assigned" rows count nahi hoti. */
/** Ek StockDataa raw row ka bucket + GV info. */
export function mapBucketOf(r, gvMap, { masterDigits = '', parkedTlNorm = '' } = {}) {
  const tagU = str(r[0]).toUpperCase(), bc = normBarcode(r[1]);
  const agentName = str(r[4]), agentDigits = digits(r[5]), tlName = str(r[6]);
  const parked = (masterDigits && agentDigits === masterDigits) || (parkedTlNorm && normName(tlName) === parkedTlNorm) || (!agentDigits && !agentName);
  const ffMapped = !parked;
  const gvTag = gvMap.tags.has(tagU) ? tagU : (bc && gvMap.bcs.get(bc)) || '';
  const gvInfo = gvTag ? gvMap.tags.get(gvTag) : null;
  const bucket = ffMapped && gvInfo ? 'both' : ffMapped ? 'ff' : gvInfo ? 'gv' : 'office';
  return { bucket, gvInfo, ffMapped, tagU, bc };
}
export function buildMapSummary(ffRaw, gvMap, opts = {}) { return runSteps(buildMapSummarySteps(ffRaw, gvMap, opts)); }
export function* buildMapSummarySteps(ffRaw, gvMap, opts = {}) {
  const byCls = new Map();
  const slot = (c) => { let x = byCls.get(c); if (!x) { x = { cls: c, ff: 0, gv: 0, both: 0, office: 0, total: 0 }; byCls.set(c, x); } return x; };
  const seenTags = new Set();
  const tl = new Map();
  let n = 0;
  for (const r of ffRaw || []) {
    if (++n % STEP_ROWS === 0) yield;
    const { bucket, gvInfo, ffMapped, tagU } = mapBucketOf(r, gvMap, opts);
    seenTags.add(tagU);
    const c = slot(r[2] || 'NA');
    c.total++; c[bucket]++;
    if (ffMapped) { const k = str(r[6]) || '— (TL blank)'; const t = tl.get(k) || { tl: k, ff: 0, both: 0 }; t.ff++; if (gvInfo) t.both++; tl.set(k, t); }
  }
  const rows = [...byCls.values()].sort((a, b) => (CLS_ORDER.indexOf(a.cls) + 1 || 99) - (CLS_ORDER.indexOf(b.cls) + 1 || 99)).map((x) => ({ ...x, type: TAG_TYPE_LABEL[x.cls] || '' }));
  const total = rows.reduce((t, x) => ({ ff: t.ff + x.ff, gv: t.gv + x.gv, both: t.both + x.both, office: t.office + x.office, total: t.total + x.total }), { ff: 0, gv: 0, both: 0, office: 0, total: 0 });
  let gvNotInStock = 0;
  gvMap.tags.forEach((_, t) => { if (!seenTags.has(t)) gvNotInStock++; });
  return { rows, total, gv: { rows: gvMap.rows, assigned: gvMap.assigned, notAssigned: gvMap.notAssigned, outStatus: gvMap.outStatus || 0, notInStockData: gvNotInStock }, ffRows: (ffRaw || []).length, topTl: [...tl.values()].sort((a, b) => b.ff - a.ff).slice(0, 10) };
}
export const MAP_BUCKET_LABEL = { ff: 'First Forward', gv: 'GV Partner', both: 'GV + FF', office: 'Office stock', all: 'All stock', gvonly: 'GV only (not in FF stock)' };
export const GVONLY_REMARK_NONE = 'Not In FF Stock';
export const GVONLY_REMARK_UNASSIGNED = 'Not In FF Stock (GV Not Assigned)';
export const GVONLY_REMARK_OFFICE = 'In FF Office Stock (not in field)';
const rowGvUnassigned = (r) => {
  if (r[11] === 2) return true;
  if (r[11] === 1) return false;
  return !isGvAssigned({ agentId: r[5], agentName: r[4], status: '' }, null);
};
const isHeaderBarcode = (v) => /^(BARCODE|SERIAL[_ ]?NUMBER|SERIAL|SNO)$/i.test(str(v));
/** GV Tag Assignment ke sabhi in-stock tags (Assigned + Not Assigned dono, issued/out chhod kar)
 *  jinka Barcode FF StockDataa ke Barcode column me bilkul nahi hai. Index par memoized. */
export function gvOnlyList(index) { return runSteps(gvOnlyListSteps(index)); }
export function* gvOnlyListSteps(index) {
  if (!index || !index.gv) return [];
  if (index._gvOnly && index._gvOnlyAt === index.at) return index._gvOnly;
  const ffAnyBc = new Set((index.ff && index.ff.extraBarcodes) || []);
  let n = 0;
  for (const r of (index.ff && index.ff.raw) || []) {
    if (++n % STEP_ROWS === 0) yield;
    const b = normBarcode(r[1]);
    if (b) ffAnyBc.add(b);
  }
  const out = [], seen = new Set(), remarks = new Map();
  const scan = function* (list) {
    for (const r of list || []) {
      if (++n % STEP_ROWS === 0) yield;
      if (r[11] === 0) continue;                   // issued / out-of-stock GV row → GV Partner Stock in field me nahi
      const b = normBarcode(r[1]);
      if (b && ffAnyBc.has(b)) continue;           // FF StockDataa me ye barcode maujood hai → count nahi
      const tu = str(r[0]).toUpperCase();
      const key = b ? `B:${b}` : tu ? `T:${tu}` : '';
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(r);
      remarks.set(r, rowGvUnassigned(r) ? GVONLY_REMARK_UNASSIGNED : GVONLY_REMARK_NONE);
    }
  };
  yield* scan(index.gv.raw);
  yield* scan(index.gv.extraInStock);
  index._gvOnly = out; index._gvOnlyAt = index.at; index._gvOnlyRemark = remarks;
  return out;
}
export function gvOnlyRemark(index, r) {
  if (index && (!index._gvOnly || index._gvOnlyAt !== index.at)) gvOnlyList(index);
  return (index && index._gvOnlyRemark && index._gvOnlyRemark.get(r)) || (rowGvUnassigned(r) ? GVONLY_REMARK_UNASSIGNED : GVONLY_REMARK_NONE);
}
/** v3.125.1131 — Home "Stock in field" split: who holds the tags, VC4/VC20 vs VC5+.
 *  FF (StockDataa): agents = ff + both buckets · GV agents = FF office tags that a GV agent holds · office = in no one's hands.
 *  GV (Tag Assignment, in stock only): agents = assigned · office = Not Assigned. Memoized per index. */
export function homeSplit(index) {
  if (!index) return null;
  if (index._homeSplit && index._homeSplitAt === index.at) return index._homeSplit;
  const small = (c) => /^VC(4|20)$/i.test(String(c || '').replace(/\s+/g, ''));
  const z = () => ({ total: 0, vc4: 0, vc5p: 0 });
  const add = (o, c, n) => { o.total += n; if (small(c)) o.vc4 += n; else o.vc5p += n; };
  const ff = { agents: z(), gvAgents: z(), office: z() };
  for (const r of (index.map && index.map.rows) || []) { add(ff.agents, r.cls, (r.ff || 0) + (r.both || 0)); add(ff.gvAgents, r.cls, r.gv || 0); add(ff.office, r.cls, r.office || 0); }
  const gv = { agents: z(), office: z() };
  const scan = (list) => { for (const r of list || []) { if (r[11] === 1) add(gv.agents, r[2], 1); else if (r[11] === 2) add(gv.office, r[2], 1); } };
  if (index.gv) { scan(index.gv.raw); scan(index.gv.extraInStock); }
  const out = { ff: index.map ? ff : null, gv: index.gv ? gv : null };
  index._homeSplit = out; index._homeSplitAt = index.at;
  return out;
}
export function gvOnlySummary(index) { return runSteps(gvOnlySummarySteps(index)); }
export function* gvOnlySummarySteps(index) {
  const list = yield* gvOnlyListSteps(index);
  const by = new Map();
  let assigned = 0, unassigned = 0;
  for (const r of list) {
    const cls = r[2] || 'NA';
    by.set(cls, (by.get(cls) || 0) + 1);
    if (rowGvUnassigned(r)) unassigned++; else assigned++;
  }
  const rows = [...by].map(([cls, n]) => ({ cls, n, type: TAG_TYPE_LABEL[cls] || '' })).sort((a, b) => (CLS_ORDER.indexOf(a.cls) + 1 || 99) - (CLS_ORDER.indexOf(b.cls) + 1 || 99));
  const total = list.length;
  return { total, rows, notIn: total, assigned, unassigned, office: 0 };
}
/** Tag-level rows ek bucket (ff|gv|both|office|all|gvonly) + optional class ke liye. */
export function mapRows(index, { bucket = 'all', cls = '', q = '' } = {}) {
  const out = [];
  if (!index) return out;
  const want = str(cls) ? normCls(cls) : '';
  const needle = str(q).toLowerCase();
  if (bucket === 'gvonly') {
    for (const r of gvOnlyList(index)) {
      if (want && r[2] !== want) continue;
      const unassigned = rowGvUnassigned(r);
      const gvAg = str(r[4]) || (unassigned ? 'Not Assigned' : '');
      const gvAgId = unassigned && /^(not[\s_-]*assigned|unassigned)$/i.test(str(r[5])) ? '' : str(r[5]);
      const row = { tagId: str(r[0]), barcode: str(r[1]), cls: r[2], type: TAG_TYPE_LABEL[r[2]] || '', bucket: MAP_BUCKET_LABEL.gvonly, ffAgent: '', ffAgentId: '', ffTl: '', gvAgent: gvAg, gvAgentId: gvAgId, gvTl: str(r[6]), age: r[7] === null || r[7] === undefined ? '' : r[7], remark: gvOnlyRemark(index, r) };
      if (needle && !Object.values(row).some((v) => String(v).toLowerCase().includes(needle))) continue;
      out.push(row);
    }
    return out;
  }
  if (!index.ff || !index.mapGv) return out;
  for (const r of index.ff.raw || []) {
    if (want && r[2] !== want) continue;
    const m = mapBucketOf(r, index.mapGv, index.mapOpts);
    if (bucket !== 'all' && m.bucket !== bucket) continue;
    const g = m.gvInfo || ['', '', ''];
    const row = { tagId: str(r[0]), barcode: str(r[1]), cls: r[2], type: TAG_TYPE_LABEL[r[2]] || '', bucket: MAP_BUCKET_LABEL[m.bucket], ffAgent: str(r[4]), ffAgentId: str(r[5]), ffTl: str(r[6]), gvAgent: g[0], gvAgentId: g[1], gvTl: g[2], age: r[7] === null || r[7] === undefined ? '' : r[7] };
    if (needle && !Object.values(row).some((v) => String(v).toLowerCase().includes(needle))) continue;
    out.push(row);
  }
  return out;
}
/** 🧠 v3.125.32 — RAM bachat (Render 512 MB): ~2.5 lakh tag rows JS arrays (har row ~350 byte heap) ki jagah ek JSON
 *  string me (≈1 byte/char, ~3x kam). `.raw` padhte hi parse hokar 60 sec ke liye rehta hai (drill / CSV / personal links),
 *  phir chhod diya jaata hai. Rows read-only hain, isliye behaviour same. */
export const RAW_KEEP_MS = 10e3;
export function compactRaw(c) { return runSteps(compactRawSteps(c)); }
export function* compactRawSteps(c) {
  if (!c || !Array.isArray(c.raw)) return c;
  const rows = c.raw;
  // Har row ek JSON line (JSON.stringify '\n' escape karta hai, isliye line todna safe) + line ke shuru ka offset.
  // v3.125.338 — RAM: row text ab 512-row blocks me deflate hota hai (~5x chhota); ek block hi parse hota hai (last block cached).
  const BLK = 512, count = rows.length;
  const blocks = [];
  for (let i = 0; i < count; i += BLK) { blocks.push(deflateRawSync(Buffer.from(rows.slice(i, i + BLK).map((r) => JSON.stringify(r)).join('\n'), 'utf8'))); if ((i / BLK) % 4 === 3) yield; }
  let lastBi = -1, lastLines = null;
  const blockLines = (bi) => { if (bi !== lastBi) { lastLines = inflateRawSync(blocks[bi]).toString('utf8').split('\n'); lastBi = bi; } return lastLines; };
  const lineAt = (i) => blockLines(i >> 9)[i & 511];
  const textBytes = blocks.reduce((n, b) => n + b.length, 0);
  // ⚡ v3.125.35 — Instant barcode / tag lookup: har row ki "BARCODE_DIGITS TAG_ID" ek line (indexOf se substring search).
  const keyLines = new Array(count);
  for (let i = 0; i < count; i++) { keyLines[i] = `${normBarcode(rows[i][1])} ${str(rows[i][0]).toUpperCase()}`; if (i % (STEP_ROWS * 2) === STEP_ROWS * 2 - 1) yield; }
  const kStarts = new Int32Array(keyLines.length + 1);
  let pos = 0;
  for (let i = 0; i < keyLines.length; i++) { kStarts[i] = pos; pos += keyLines[i].length + 1; }
  kStarts[keyLines.length] = pos;
  const keys = keyLines.join('\n');
  let cache = null, timer = null;
  Object.defineProperty(c, 'raw', {
    configurable: true, enumerable: false,
    get() {
      if (!cache) {
        cache = new Array(count); for (let i = 0; i < count; i++) cache[i] = JSON.parse(lineAt(i));
        timer = setTimeout(() => { cache = null; timer = null; }, RAW_KEEP_MS);
        if (timer && typeof timer.unref === 'function') timer.unref();
      }
      return cache;
    }
  });
  const rowAt = (i) => JSON.parse(lineAt(i));
  const lineOf = (p) => { let lo = 0, hi = count - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (kStarts[m] <= p) lo = m; else hi = m - 1; } return lo; };
  /** needle (already normalized: digits ya UPPERCASE tag) → matching rows (max `limit`). */
  Object.defineProperty(c, 'find', {
    configurable: true, enumerable: false,
    value(needle, limit = 20) {
      const out = [], seen = new Set();
      if (!needle || needle.length < 4) return out;
      const addAt = (p) => {
        const i = lineOf(p);
        if (!seen.has(i)) { seen.add(i); out.push(rowAt(i)); }
        return i;
      };
      // Token searches rank exact hits first without walking every matching row for a
      // common partial prefix (608116…). Only returned rows are parsed; .raw stays cold.
      const exactToken = (token, offset) => {
        let p = keys.indexOf(token);
        while (p >= 0 && out.length < limit) {
          const at = p + offset;
          if (at === 0 || keys[at - 1] === '\n' || keys[at - 1] === ' ') addAt(at);
          p = keys.indexOf(token, p + token.length);
        }
      };
      exactToken(`${needle} `, 0);             // whole barcode (first field)
      exactToken(` ${needle}\n`, 1);           // whole tag ID (last field)
      if (out.length < limit && keys.endsWith(` ${needle}`)) addAt(keys.length - needle.length);
      let p = keys.indexOf(needle);
      while (p >= 0 && out.length < limit) {
        const i = addAt(p);
        p = keys.indexOf(needle, kStarts[i + 1]);
      }
      return out;
    }
  });
  // v3.125.989 — row of one whole barcode without reading the full text: a missing (issued) barcode used to scan all rows four
  //    times, so one dispatch list of 500 barcodes froze the server for 1–5 s. Sorted numbers: 12 bytes per row, built on first use.
  let nums = null, order = null;
  const numAt = (i) => { const st = kStarts[i], e = keys.indexOf(' ', st); const t = keys.slice(st, e); return /^\d{4,15}$|^[1-8]\d{15}$/.test(t) ? Number(t) : -1; };
  Object.defineProperty(c, 'exact', {
    configurable: true, enumerable: false,
    value(digits) {
      const d = String(digits || '');
      if (!/^\d{4,15}$|^[1-8]\d{15}$/.test(d)) return this.find(d, 3).find((r) => String(r[1] || '').replace(/\D/g, '') === d) || null;
      if (!nums) {
        const v = new Float64Array(count); for (let i = 0; i < count; i++) v[i] = numAt(i);
        const o = new Int32Array(count); for (let i = 0; i < count; i++) o[i] = i;
        o.sort((a, b) => v[a] - v[b] || a - b);
        order = o; nums = v;
      }
      const n = Number(d); let lo = 0, hi = count;
      while (lo < hi) { const m = (lo + hi) >> 1; if (nums[order[m]] < n) lo = m + 1; else hi = m; }
      for (; lo < count && nums[order[lo]] === n; lo++) if (keys.startsWith(`${d} `, kStarts[order[lo]])) { const r = rowAt(order[lo]); if (String(r[1] || '').replace(/\D/g, '') === d) return r; }
      return null;
    }
  });
  /** 🔎 v3.125.739 — barcodes (digits) within `maxD` different digits of `digits` (same length): fixes a misread photo number. */
  Object.defineProperty(c, 'near', {
    configurable: true, enumerable: false,
    value(digits, maxD = 2, limit = 40) {
      const out = []; const L = digits.length; if (L < 8) return out;
      for (let i = 0; i < count && out.length < limit; i++) {
        const st = kStarts[i];
        if (keys.charCodeAt(st + L) !== 32) continue;   // barcode field must be the same length
        let d = 0;
        for (let j = 0; j < L && d <= maxD; j++) if (keys.charCodeAt(st + j) !== digits.charCodeAt(j)) d++;
        if (d <= maxD) out.push({ barcode: keys.slice(st, st + L), d });
      }
      return out;
    }
  });
  /** Har row par fn(row, i) — sirf ek row parse hoti hai (snapshot export ke liye; .raw cold rehta hai). */
  Object.defineProperty(c, 'each', { configurable: true, enumerable: false, value(fn, from = 0, to = count) { for (let i = from; i < Math.min(to, count); i++) fn(rowAt(i), i); return count; } });
  Object.defineProperty(c, 'at', { configurable: true, enumerable: false, value: (i) => (i >= 0 && i < count ? rowAt(i) : null) });
  Object.defineProperty(c, 'count', { configurable: true, enumerable: false, value: count });
  Object.defineProperty(c, 'rawBytes', { value: textBytes + keys.length, enumerable: true, configurable: true });
  return c;
}
/** ⚡ v3.125.40 — Browser snapshot line (TSV): ch · barcodeKey · barcode · tagId · cls · day · agent · agentId · tl · inStock */
export function snapshotLine(ch, r) {
  const t = (v) => str(v).replace(/[\t\n\r]/g, ' ');
  return [ch, normBarcode(r[1]), t(r[1]), t(r[0]).toUpperCase(), t(r[2]), r[3] || '', t(r[4]), t(r[5]), t(r[6]), ch === 'gv' ? (r[11] === undefined ? '' : r[11]) : ''].join('\t');
}
export function createStockAgeBuilder({ compact = false, todayDay, masterId = '5845036', parkedTl = 'ApnaPayment Pvt. Ltd.', gvOutWords = null } = {}) {
  const outWords = Array.isArray(gvOutWords) ? gvOutWords.map((w) => str(w).toUpperCase()).filter(Boolean) : null;
  const today = Number.isFinite(todayDay) ? todayDay : Math.floor(Date.now() / DAY_MS);
  const ageOf = (day) => (day ? Math.max(0, Math.round(today - day)) : null);
  const masterDigits = digits(masterId), parkedTlNorm = normName(parkedTl);
  // Agent / TL / class naam hazaaron rows me repeat hote hain — ek hi string copy share karo (raw list halki rehti hai).
  const pool = new Map();
  const same = (s) => {
    if (!s || s.length > 48) return s;
    const hit = pool.get(s);
    if (hit !== undefined) return hit;
    pool.set(s, s);
    return s;
  };
  // field = agents with (asli field stock) · parked = master (5845036) / "ApnaPayment Pvt. Ltd." / bina agent (BC + GV ka stock)
  const ff = { all: newNode('First Forward · poora StockDataa'), field: newNode('First Forward · field (agents with)'), parked: newNode('🏬 Master / GV parked (ApnaPayment)'), agents: new Map(), tls: new Map(), raw: [], extraBarcodes: new Set(), total: 0, unknown: 0, rows: 0 };
  const byTag = new Map(), byBarcode = new Map();
  const gvMap = { tags: new Map(), bcs: new Map(), assigned: 0, notAssigned: 0, outStatus: 0, rows: 0 };   // 🗺️ mapping summary ke liye (finish par saaf)
  const gv = { all: newNode('GV Partner · poora network'), agents: new Map(), tls: new Map(), raw: [], extraInStock: [], total: 0, unknown: 0, matched: 0, own: 0, rows: 0 };
  /** FF (StockDataa) rows ka ek page / chunk. */
  function addFf(rows) {
    for (const r of rows || []) {
      if (!r) continue;
      const tagId = str(r.tagId);
      if (isHeaderTag(tagId, r.cls) || isHeaderBarcode(r.barcode)) continue;
      const bc = normBarcode(r.barcode);
      if (!tagId) { if (bc) ff.extraBarcodes.add(bc); continue; }
      ff.rows++;
      const aDay = parseStockDay(r.agentDate);
      const day = aDay || parseStockDay(r.bcDate);
      const src = aDay ? 'agent' : day ? 'bc' : '';
      if (day) byTag.set(tagId.toUpperCase(), day);
      if (bc && day) byBarcode.set(bc, day);
      const age = ageOf(day);
      if (age === null) ff.unknown++;
      const g = groupOf(r.cls);
      const agentName = same(str(r.agentName)), agentDigits = same(digits(r.agentId));
      const aKey = agentDigits ? agentDigits : agentName ? same(`n:${normName(agentName)}`) : '__none__';
      let an = ff.agents.get(aKey);
      if (!an) { an = newNode(agentName || (aKey === '__none__' ? 'Bina agent (BC / master stock)' : str(r.agentId)), agentDigits, str(r.tl)); ff.agents.set(aKey, an); }
      if (!an.tl && r.tl) an.tl = str(r.tl);
      if (!an.n && agentName) an.n = agentName;
      addAge(an, g, age, r.cls);
      const tKey = same(normName(r.tl)) || '__none__';
      let tn = ff.tls.get(tKey);
      if (!tn) { tn = newNode(str(r.tl) || '— (TL blank)'); ff.tls.set(tKey, tn); }
      addAge(tn, g, age, r.cls);
      addAge(ff.all, g, age, r.cls);
      const parked = (masterDigits && agentDigits === masterDigits) || (parkedTlNorm && normName(r.tl) === parkedTlNorm) || (!agentDigits && !agentName);
      addAge(parked ? ff.parked : ff.field, g, age, r.cls);
      ff.total++;
      // v3.125.106 — FASTag Mapping bhi isi copy se: [11] row id · [12] inventory · [13] tag type · [14] BC date · [15] agent date (asli text)
      ff.raw.push([tagId, str(r.barcode), same(normCls(r.cls)), day, agentName, same(str(r.agentId)), same(str(r.tl)), age, aKey, tKey, src, str(r.id), same(str(r.name)), same(str(r.tagType)), str(r.bcDate), str(r.agentDate)]);
    }
  }
  /** GV (Tag Assignment) rows — saare FF rows add hone ke BAAD (umr StockDataa match se aati hai). */
  function addGv(rows) {
    for (const r of rows || []) {
      if (!r) continue;
      const tagId = str(r.tagId);
      if (isHeaderTag(tagId, r.cls) || isHeaderBarcode(r.serial)) continue;
      const outSt = isGvOutStatus(r.status, outWords);
      const assigned = !outSt && isGvAssigned(r, outWords);
      const inStockFlag = outSt ? 0 : (assigned ? 1 : 2);
      if (!tagId) {
        const sb = normBarcode(r.serial);
        if (sb && inStockFlag > 0) {
          const day = parseStockDay(r.date) || byBarcode.get(sb) || 0;
          gv.extraInStock.push(['', str(r.serial), same(normCls(r.cls)), day, same(str(r.agentName)), same(str(r.agentId)), same(str(r.tlName)), ageOf(day), '', '', '', inStockFlag]);
        }
        continue;
      }
      gv.rows++;
      gvMap.rows++;
      if (assigned) {
        gvMap.assigned++;
        const tu = tagId.toUpperCase();
        gvMap.tags.set(tu, [same(str(r.agentName)), same(str(r.agentId)), same(str(r.tlName))]);
        const sb = normBarcode(r.serial); if (sb) gvMap.bcs.set(sb, tu);
      } else if (outSt) gvMap.outStatus++;
      else gvMap.notAssigned++;
      let day = parseStockDay(r.date), src = day ? 'sheet' : '';
      if (day) gv.own++;
      if (!day) { day = byTag.get(tagId.toUpperCase()) || byBarcode.get(normBarcode(r.serial)) || 0; if (day) { src = 'stockdataa'; gv.matched++; } }
      const age = ageOf(day);
      if (age === null) gv.unknown++;
      const g = groupOf(r.cls);
      const agentName = same(str(r.agentName)), agentId = same(str(r.agentId).toUpperCase());
      const aKey = agentId || (agentName ? same(`n:${normName(agentName)}`) : '__none__');
      let an = gv.agents.get(aKey);
      if (!an) { an = newNode(agentName || agentId || 'Bina agent', agentId, str(r.tlName)); gv.agents.set(aKey, an); }
      if (!an.tl && r.tlName) an.tl = str(r.tlName);
      addAge(an, g, age, r.cls);
      const tlName = same(str(r.tlName)), tlId = str(r.tlId);
      const tKey = tlName ? same(normName(tlName)) : tlId ? `ID:${tlId.toUpperCase()}` : '__direct__';
      let tn = gv.tls.get(tKey);
      if (!tn) { tn = newNode(tlName || (tlId ? `TL ${tlId}` : 'Direct agents (no TL)')); gv.tls.set(tKey, tn); }
      addAge(tn, g, age, r.cls);
      addAge(gv.all, g, age, r.cls);
      gv.total++;
      gv.raw.push([tagId, str(r.serial), same(normCls(r.cls)), day, agentName, same(str(r.agentId)), tlName, age, aKey, tKey, src, inStockFlag]);
    }
  }
  function* finishSteps() {
    byTag.clear(); byBarcode.clear(); pool.clear();
    const mapOpts = { masterDigits, parkedTlNorm };
    const map = yield* buildMapSummarySteps(ff.raw, gvMap, mapOpts);
    const idx = { at: Date.now(), today, masterId: str(masterId), masterDigits, parkedTlNorm, ff, gv, map, mapGv: gvMap, mapOpts };
    map.gv.notInStockData = (yield* gvOnlySummarySteps(idx)).total;
    if (compact) { yield* compactRawSteps(ff); yield* compactRawSteps(gv); }
    return idx;
  }
  const finish = () => runSteps(finishSteps());
  /** Same index as finish(), built in slices with `await tick()` between them (tick = e.g. setImmediate promise). */
  const finishAsync = (tick) => runStepsAsync(finishSteps(), tick);
  return { addFf, addGv, finish, finishAsync, get today() { return today; } };
}

/** Purana one-shot API (tests / chhote data) — builder ke upar hi bana hai. */
export function buildStockAgeIndex({ ffRows = [], gvRows = [], todayDay, masterId = '5845036', parkedTl = 'ApnaPayment Pvt. Ltd.', gvOutWords = null } = {}) {
  const builder = createStockAgeBuilder({ todayDay, masterId, parkedTl, gvOutWords });
  builder.addFf(ffRows);
  builder.addGv(gvRows);
  return builder.finish();
}

/** Ageing for follow-up: GV excludes issued / not-assigned rows; unknown dates are not treated as young. */
export function followupAgeByAgent(index, ch) {
  const src = index && index[ch];
  if (!src) return [];
  const groups = new Map();
  const handleRow = (r) => {
    if (ch === 'gv' && r[11] !== 1) return;
    if (ch === 'ff' && index.mapGv && !mapBucketOf(r, index.mapGv, index.mapOpts || {}).ffMapped) return;
    const id = str(r[5]).toUpperCase().replace(/\.0+$/, ''), name = str(r[4]);
    const key = id ? `I:${id}` : name ? `N:${normName(name)}` : '';
    if (!key) return;
    const group = groups.get(key) || { id, name, age90: 0, known: 0, unknown: 0 };
    const age = r[7];
    if (age === null || age === undefined || age === '' || !Number.isFinite(Number(age))) group.unknown++;
    else { group.known++; if (Number(age) >= 90) group.age90++; }
    groups.set(key, group);
  };
  if (typeof src.each === 'function') src.each(handleRow);
  else (src.raw || []).forEach(handleRow);
  if (ch === 'gv' && Array.isArray(src.extraInStock)) src.extraInStock.forEach(handleRow);
  return [...groups.values()];
}

/** Summary response (sab agents / TLs ke compact nodes). */
export function summaryOf(index, opts = {}) {
  const pack = (ch) => {
    const c = index[ch];
    if (!c) return null;
    const obj = (map) => { const o = {}; map.forEach((node, key) => { o[key] = packNode(node); }); return o; };
    return { total: c.total, unknown: c.unknown, rows: c.rows, matched: c.matched || 0, own: c.own || 0, all: packNode(c.all), field: c.field ? packNode(c.field) : null, parked: c.parked ? packNode(c.parked) : null, agents: obj(c.agents), tls: obj(c.tls) };
  };
  const out = { ok: true, at: new Date(index.at).toISOString(), today: new Date(index.today * DAY_MS).toISOString().slice(0, 10), thresholds: AGE_THRESH, months: AGE_MONTHS };
  if (opts.ff !== false) out.ff = pack('ff');
  if (opts.gv !== false) out.gv = pack('gv');
  if (index.errors) out.errors = index.errors;
  return out;
}

/** 🔗 Personal link: ek agent / TL ka stock (VC4+VC20 · VC5+) + ageing + class-wise stock, aur TL ke saare agents ka stock.
 *  → { t:[core,comm], c, o, agents:[packNode…], byCls:{VC4:{t,c,o}}, personId } ya null (index not found in). */
export function personalStock(index, ch, kind, name) {
  const c = index && index[ch === 'gv' ? 'gv' : 'ff'];
  const names = (Array.isArray(name) ? name : [name]).filter((x) => str(x));
  if (!c || !names.length) return null;
  const isTl = kind === 'tl';
  const isGroup = kind === 'group';   // v180 — admin ke chune hue agents ka custom team
  const map = isTl ? c.tls : c.agents;
  const keys = [...resolveKeys(c, ch === 'gv' ? 'gv' : 'ff', isTl ? 'tl' : 'agent', names)];
  if (!keys.length) return null;
  const keySet = new Set(keys);
  const nodes = keys.map((k) => map.get(k)).filter(Boolean);
  const out = { t: [0, 0], c: [[0, 0, 0, 0], [0, 0, 0, 0]], o: [0, 0], agents: [], byCls: {}, personId: '' };
  nodes.forEach((n) => {
    if (!out.personId && n.id) out.personId = n.id;
    for (let g = 0; g < 2; g++) { out.t[g] += n.t[g]; out.o[g] = Math.max(out.o[g], n.o[g]); for (let i = 0; i < 4; i++) out.c[g][i] += n.c[g][i]; }
  });
  const hasPrecomputed = nodes.some((n) => n && n.byCls && Object.keys(n.byCls).length > 0);
  if (hasPrecomputed) {
    nodes.forEach((n) => {
      if (n.byCls) {
        Object.entries(n.byCls).forEach(([cls, v]) => {
          const ce = out.byCls[cls] || (out.byCls[cls] = { t: 0, c: [0, 0, 0, 0], o: 0 });
          ce.t += v.t; ce.o = Math.max(ce.o, v.o);
          for (let i = 0; i < 4; i++) ce.c[i] += v.c[i];
        });
      }
    });
  } else {
    for (const r of c.raw || []) {
      const matchKey = isTl ? r[9] : r[8];
      if (!keySet.has(matchKey)) continue;
      const cls = r[2] || 'VC4';
      const age = r[7];
      if (!out.personId && !isTl && r[5]) out.personId = String(r[5]).trim();
      const ce = out.byCls[cls] || (out.byCls[cls] = { t: 0, c: [0, 0, 0, 0], o: 0 });
      ce.t++;
      if (age !== null && age !== undefined && age >= 0) {
        if (age > ce.o) ce.o = age;
        for (let i = 0; i < AGE_THRESH.length; i++) if (age >= AGE_THRESH[i]) ce.c[i]++;
      }
    }
  }
  if (isGroup) {
    nodes.forEach((n) => out.agents.push(packNode(n)));
    out.agents.sort((a, b) => (b.t[0] + b.t[1]) - (a.t[0] + a.t[1]));
  }
  if (isTl) {
    const want = normName(name);
    c.agents.forEach((n) => { if (normName(n.tl) === want) out.agents.push(packNode(n)); });
    out.agents.sort((a, b) => (b.t[0] + b.t[1]) - (a.t[0] + a.t[1]));
  }
  return out;
}

/** Per-agent class-wise stock counts for a TL's agents or a custom group: Map(normName(agent) → { VC4, VC20, 'VC5+' }). */
export function personalClassStockByAgent(index, ch, kind, name) {
  const out = new Map();
  const c = index && index[ch === 'gv' ? 'gv' : 'ff'];
  if (!c) return out;
  const bucket = (x) => { const u = String(x || 'VC4').toUpperCase().replace(/\s+/g, ''); if (/^\d+$/.test(u)) return `VC${u}`; return /^VC\d+\+?$/.test(u) ? u : (u.slice(0, 12) || 'VC4'); };
  let keySet;
  if (kind === 'tl') {
    const want = normName(name);
    keySet = new Set();
    c.agents.forEach((n, k) => { if (normName(n.tl) === want) keySet.add(k); });
  } else {
    keySet = resolveKeys(c, ch === 'gv' ? 'gv' : 'ff', 'agent', (Array.isArray(name) ? name : [name]).filter((x) => str(x)));
  }
  if (!keySet.size) return out;
  let hasPrecomputed = false;
  for (const k of keySet) {
    const node = c.agents.get(k);
    if (node && node.clsStock && Object.keys(node.clsStock).length > 0) {
      hasPrecomputed = true;
      const nm = normName(node.n);
      if (nm) out.set(nm, { ...node.clsStock });
    }
  }
  if (hasPrecomputed) return out;
  for (const r of c.raw || []) {
    const k = r[8];
    if (!keySet.has(k)) continue;
    const node = c.agents.get(k);
    const nm = normName(node ? node.n : '');
    if (!nm) continue;
    const e = out.get(nm) || {};
    const bk = bucket(r[2]); e[bk] = (e[bk] || 0) + 1;
    out.set(nm, e);
  }
  return out;
}

/** Agent key resolution: digits / ID / naam — client jo bhi bheje. */
function resolveKeys(chIndex, ch, kind, keyList) {
  const map = kind === 'tl' ? chIndex.tls : chIndex.agents;
  const out = new Set();
  for (const raw of keyList) {
    const k = str(raw);
    if (!k) continue;
    if (map.has(k)) { out.add(k); continue; }
    if (kind === 'tl') {
      const nk = normName(k);
      if (map.has(nk)) { out.add(nk); continue; }
      continue;
    }
    const d = digits(k), up = k.toUpperCase();
    if (ch === 'ff' && d && map.has(d)) { out.add(d); continue; }
    if (ch === 'gv' && map.has(up)) { out.add(up); continue; }
    const nk = `n:${normName(k)}`;
    if (map.has(nk)) { out.add(nk); continue; }
    const want = normName(k);
    for (const [key, node] of map) if (normName(node.n) === want || (node.n0 && normName(node.n0) === want)) { out.add(key); break; }
  }
  return out;
}

/** 'YYYY-MM-DD' → UTC day number, clamped to [today-730, today] (bad / empty → today). */
export function asOnDayOf(v, today) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''));
  if (!m) return today;
  const d = Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS);
  return Number.isFinite(d) ? Math.min(today, Math.max(today - 730, d)) : today;
}
/** Non-cumulative band: 0 <30d · 1 30-89 · 2 90-149 · 3 150-179 · 4 ≥180. */
export const bandOf = (age) => (age >= 180 ? 4 : age >= 150 ? 3 : age >= 90 ? 2 : age >= 30 ? 1 : 0);
/** 📦 Inventory Reconciliation universe (v3.125.825) = the tags in the StockDataa sheet — nothing else.
 *  FF  → every StockDataa row (field agents, plus master / office / no-agent stock, flagged `p` in reconFor).
 *  GV  → StockDataa rows whose tag / barcode is ASSIGNED in the GV Tag Assignment sheet (not-assigned and issued GV rows are
 *        not counted); agent / TL = the GV agent, age = StockDataa allocation date.  A tag held on both sides shows in both. */
export function heldScan(index, ch, fn) {
  const c = index && index.ff;
  if (!c || !index.mapGv) return;
  const gm = index.mapGv, mo = index.mapOpts || {};
  const scan = (f) => { if (typeof c.each === 'function') c.each(f); else (c.raw || []).forEach(f); };
  if (ch === 'ff') { scan(fn); return; }   // v3.125.828 — the whole StockDataa sheet (field agents + master / office stock)
  scan((r) => {
    const g = mapBucketOf(r, gm, mo).gvInfo;
    if (!g) return;
    const nm = g[0], id = str(g[1]).toUpperCase(), tl = g[2];
    fn([r[0], r[1], r[2], r[3], nm, id, tl, r[7], id || (nm ? `n:${normName(nm)}` : '__none__'), tl ? normName(tl) : '__direct__', r[10]]);
  });
}
/** Every StockDataa tag once (a tag that a GV agent also holds is not counted twice) per band — the "All" total. */
export function heldUnique(index, asOn) {
  const b = [0, 0, 0, 0, 0, 0];
  const c = index && index.ff;
  if (!c || !index.mapGv) return b;
  const shift = index.today - asOnDayOf(asOn, index.today);
  const scan = (f) => { if (typeof c.each === 'function') c.each(f); else (c.raw || []).forEach(f); };
  scan((r) => {
    let age = r[7];
    if (age !== null && shift) { age -= shift; if (age < 0) return; }
    b[age === null ? 5 : bandOf(age)]++;
  });
  return b;
}
/** Inventory Reconciliation — per-agent band counts as on a date (no tag list; compact). */
export function reconFor(index, q = {}) {
  const ch = q.ch === 'gv' ? 'gv' : 'ff';
  const c = index[ch];
  if (!c) return { ch, rows: [] };
  const shift = index.today - asOnDayOf(q.asOn, index.today);
  const parkedOf = (r) => (index.masterDigits && digits(r[5]) === index.masterDigits) || (index.parkedTlNorm && r[9] === index.parkedTlNorm) || r[8] === '__none__';
  const map = new Map();
  const scan = (fn) => { if (q.recon === false) { if (typeof c.each === 'function') c.each(fn); else (c.raw || []).forEach(fn); } else heldScan(index, ch, fn); };
  scan((r) => {
    let age = r[7];
    if (age !== null && shift) { age -= shift; if (age < 0) return; }
    let o = map.get(r[8]);
    if (!o) { o = { k: r[8], n: r[4], id: r[5], tl: r[6], p: parkedOf(r) ? 1 : 0, b: [0, 0, 0, 0, 0, 0] }; map.set(r[8], o); }
    o.b[age === null ? 5 : bandOf(age)]++;
  });
  return { ch, rows: [...map.values()] };
}
/** Tag-level list (drill / CSV). months: 0 = sab · 1/3/5/6 = utne months se purane · group: 'core'|'comm'|'' · unknown: true = sirf date-nahi. */
// 19 Dec — totals for many agents / TLs with ONE pass over the stock rows. The Tag Request needs list asked tagsFor once or
// twice per row (each call scans every stock row), and with a few hundred rows that blocked the server for 53–57 s.
// Same count as tagsFor({ ch, kind, key }).total with no age / group / date filter.
export function totalsFor(index, ch, kind, keys) {
  const c = index && index[ch === 'gv' ? 'gv' : 'ff'];
  const list = Array.isArray(keys) ? keys : [];
  if (!c) return list.map(() => 0);
  const col = kind === 'tl' ? 9 : 8;
  const counts = new Map();
  const fn = (r) => { const k = r[col]; counts.set(k, (counts.get(k) || 0) + 1); };
  if (typeof c.each === 'function') c.each(fn); else (c.raw || []).forEach(fn);
  return list.map((key) => {
    let t = 0;
    for (const k of resolveKeys(c, ch === 'gv' ? 'gv' : 'ff', kind === 'tl' ? 'tl' : 'agent', [key])) t += counts.get(k) || 0;
    return t;
  });
}
export function tagsFor(index, q = {}) {
  const ch = q.ch === 'gv' ? 'gv' : 'ff';
  const c = index[ch];
  if (!c) return { total: 0, rows: [] };
  const kind = ['agent', 'tl', 'agents', 'all', 'field', 'parked'].includes(q.kind) ? q.kind : 'all';
  const parkedOf = (r) => (index.masterDigits && digits(r[5]) === index.masterDigits) || (index.parkedTlNorm && r[9] === index.parkedTlNorm) || r[8] === '__none__';
  const keyList = [...(Array.isArray(q.keys) ? q.keys : []), ...(q.key ? [q.key] : [])].slice(0, (q.recon === true || q.recon === '1') ? 1500 : 400);
  const tlList = (Array.isArray(q.tls) ? q.tls : []).slice(0, 100);
  const reconKeys = q.recon === true || q.recon === '1';
  const agentKeys = kind === 'agent' || kind === 'agents' ? (reconKeys ? new Set(keyList.map(String)) : resolveKeys(c, ch, 'agent', keyList)) : null;
  const tlKeys = kind === 'tl' ? resolveKeys(c, ch, 'tl', keyList) : (tlList.length ? resolveKeys(c, ch, 'tl', tlList) : null);
  const mi = AGE_MONTHS.indexOf(Number(q.months));
  const minAge = mi >= 0 ? AGE_THRESH[mi] : 0;
  const g = q.group === 'core' ? 0 : q.group === 'comm' ? 1 : -1;
  const onlyUnknown = q.unknown === true || q.unknown === '1';
  // 📅 v3.125.820 — as-on date (age = as-on − allocation date) + non-cumulative bands (0 <1m · 1 1-3m · 2 3-5m · 3 5-6m · 4 6m+)
  const shift = index.today - asOnDayOf(q.asOn, index.today);
  const bandSet = q.bands === undefined || q.bands === null || q.bands === '' ? null : new Set((Array.isArray(q.bands) ? q.bands : String(q.bands).split(',')).map((x) => String(x).trim()));
  const rows = [];
  const recon = q.recon === true || q.recon === '1';
  const scan = (fn) => {
    if (recon) { heldScan(index, ch, fn); return; }
    if (typeof c.each === 'function') c.each(fn);
    else (c.raw || []).forEach(fn);
  };
  scan((r) => {
    if (kind === 'agent' && !agentKeys.has(r[8])) return;
    if (kind === 'agents' && !(agentKeys.has(r[8]) || (tlKeys && tlKeys.has(r[9])))) return;
    if (kind === 'tl' && !tlKeys.has(r[9])) return;
    if (kind === 'field' && (ch !== 'ff' || parkedOf(r))) return;
    if (kind === 'parked' && (ch !== 'ff' || !parkedOf(r))) return;
    if (g >= 0 && groupOf(r[2]) !== g) return;
    let age = r[7];
    if (age !== null && shift) { age -= shift; if (age < 0) return; }   // allocated after the as-on date → not in stock then
    if (onlyUnknown) { if (r[7] !== null) return; }
    else if (minAge && (age === null || age < minAge)) return;
    if (bandSet) { if (age === null) { if (!bandSet.has('u')) return; } else if (!bandSet.has(String(bandOf(age)))) return; }
    rows.push(shift && age !== r[7] ? Object.assign(r.slice(), { 7: age }) : r);
  });
  rows.sort((a, b) => (b[7] ?? -1) - (a[7] ?? -1));
  const limit = Math.max(1, Math.min(150000, Number(q.limit) || 2000));
  const iso = (day) => (day ? new Date(day * DAY_MS).toISOString().slice(0, 10) : '');
  return {
    ch, total: rows.length,
    rows: q.compact === true || q.compact === '1'
      ? rows.slice(0, limit).map((r) => [r[0], r[1], r[2], iso(r[3]), r[4], r[5], r[6], r[7], r[10] || ''])   // lean arrays: ~40% smaller JSON, far less heap
      : rows.slice(0, limit).map((r) => ({ tagId: r[0], barcode: r[1], cls: r[2], date: iso(r[3]), agent: r[4], agentId: r[5], tl: r[6], age: r[7], source: r[10] || '' }))
  };
}
