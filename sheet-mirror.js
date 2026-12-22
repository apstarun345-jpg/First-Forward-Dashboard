/* ⚡ sheet-mirror.js (v3.125.711) — an INSTANT server copy of a big Google Sheet tab (FF: EIR, StockDataa).

   Why: Google answers queries on the FF workbook in 40–110 s (the workbook is full of formula tabs), so pages showed errors / spinners.
   How:
   • The tab is read straight from the sheet with Apps Script (getValues — no Google query engine, no formula wait), a few columns per call.
   • Kept as DICTIONARY-ENCODED columns: every distinct value once + one Uint32 code per row → ~0.4 MB per column per 100k rows.
   • Google Visualization queries on that tab are answered from this copy in the exact gviz JSON format (select / where / group by /
     order by / limit / offset / label; count max min sum avg; lower upper year month day toDate; date literals).
   • FULL PROOF: a query SHAPE (the query with its values blanked) is only answered from the copy after one real Google answer of that
     shape matched the copy cell by cell. Until then Google answers it (as before) and the two are compared on the side. A shape that
     differs stays on Google. If Google fails / times out, a current copy answers instead of an error.
   • The copy is used only while it belongs to the sheet's current version (row-count signature); new data → rebuilt in the background. */

class Unsupported extends Error {}

const letterIdx = (L) => { let n = 0; for (const ch of String(L).toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
const idxLetter = (i) => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/* ---------------- column store ---------------- */
/** values: array of raw strings (Apps Script text) for one column; type: 'string' | 'number' | 'date' */
function buildColumn(values, type, label) {
  const dict = [null], map = new Map(), codes = new Uint32Array(values.length);
  for (let r = 0; r < values.length; r++) {
    const raw = values[r];
    let v = raw == null ? '' : String(raw);
    if (v === '') continue;
    if (type === 'number') { const t = v.trim(); const x = Number(t.replace(/,/g, '')); if (!t || !Number.isFinite(x)) continue; v = x; }
    else if (type === 'date') { if (!ISO.test(v.trim())) continue; v = v.trim(); }
    else if (type === 'boolean') { const t = v.trim().toLowerCase(); if (t !== 'true' && t !== 'false') continue; v = t === 'true'; }   // v3.125.987 — the KYC column
    let c = map.get(v);
    if (c === undefined) { c = dict.length; dict.push(v); map.set(v, c); }
    codes[r] = c;
  }
  return { type, label: label || '', dict, codes };
}

/* ---------------- gviz query subset ---------------- */
const KW = new Set(['select', 'where', 'group', 'by', 'order', 'limit', 'offset', 'label', 'format', 'options', 'pivot', 'and', 'or', 'not', 'is', 'null', 'contains', 'starts', 'ends', 'with', 'matches', 'like', 'asc', 'desc', 'true', 'false', 'date', 'datetime', 'timeofday', 'timestamp']);
const SCALAR = new Set(['lower', 'upper', 'year', 'month', 'day', 'todate']);
const AGG = new Set(['count', 'max', 'min', 'sum', 'avg']);
function tokenize(q) {
  const out = []; let i = 0;
  while (i < q.length) {
    const c = q[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "'" || c === '"') { const j = q.indexOf(c, i + 1); if (j < 0) throw new Unsupported('open string'); out.push({ t: 'str', v: q.slice(i + 1, j) }); i = j + 1; continue; }
    if (c === '`') { const j = q.indexOf('`', i + 1); if (j < 0) throw new Unsupported('open id'); out.push({ t: 'id', v: q.slice(i + 1, j) }); i = j + 1; continue; }
    if (/[0-9]/.test(c) || (c === '-' && /[0-9]/.test(q[i + 1] || '') && (!out.length || ['op', '(', ','].includes(out[out.length - 1].t)))) {
      const m = /^-?\d+(\.\d+)?/.exec(q.slice(i)); out.push({ t: 'num', v: Number(m[0]) }); i += m[0].length; continue;
    }
    if (/[A-Za-z_]/.test(c)) { const w = /^[A-Za-z_][A-Za-z0-9_]*/.exec(q.slice(i))[0]; out.push(KW.has(w.toLowerCase()) ? { t: 'kw', v: w.toLowerCase() } : { t: 'id', v: w }); i += w.length; continue; }
    const two = q.slice(i, i + 2);
    if (two === '!=' || two === '<>' || two === '<=' || two === '>=') { out.push({ t: 'op', v: two === '<>' ? '!=' : two }); i += 2; continue; }
    if ('=<>'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    if ('(),*'.includes(c)) { out.push({ t: c }); i++; continue; }
    throw new Unsupported(`char ${c}`);
  }
  return out;
}
/** The query with every value blanked — queries that differ only in names / dates / numbers share one shape. */
function shapeOf(tq) { return String(tq || '').replace(/'[^']*'|"[^"]*"/g, '?').replace(/\b\d+(\.\d+)?\b/g, '#').replace(/\s+/g, ' ').trim().toLowerCase(); }

function parse(q) {
  const tk = tokenize(q); let p = 0;
  const peek = () => tk[p], next = () => tk[p++];
  const isKw = (w) => peek() && peek().t === 'kw' && peek().v === w;
  const eatKw = (w) => { if (!isKw(w)) throw new Unsupported(`expected ${w}`); p++; };
  const expect = (t) => { if (!peek() || peek().t !== t) throw new Unsupported(`expected ${t}`); return next(); };
  const col = () => { const t = next(); if (!t || t.t !== 'id' || !/^[A-Z]{1,3}$/i.test(t.v)) throw new Unsupported('column'); return letterIdx(t.v); };
  const item = () => {
    const t = peek(); if (!t || t.t !== 'id') throw new Unsupported('item');
    const w = t.v.toLowerCase();
    if (tk[p + 1] && tk[p + 1].t === '(' && (SCALAR.has(w) || AGG.has(w))) {
      p += 2;
      let inner;
      if (AGG.has(w)) inner = item(); else inner = item();
      expect(')');
      if (AGG.has(w)) { if (inner.agg) throw new Unsupported('nested agg'); return { agg: w, inner }; }
      if (inner.agg) throw new Unsupported('scalar of agg');
      return { fn: w, inner };
    }
    return { c: col() };
  };
  const ast = { select: null, where: null, group: null, order: null, limit: null, offset: 0, labels: new Map() };
  if (isKw('select')) {
    p++;
    if (peek() && peek().t === '*') throw new Unsupported('select *');
    ast.select = [item()];
    while (peek() && peek().t === ',') { p++; ast.select.push(item()); }
  } else throw new Unsupported('no select');
  const operand = () => {
    const t = peek(); if (!t) throw new Unsupported('operand');
    if (t.t === 'str') { p++; return { lit: t.v, lt: 'string' }; }
    if (t.t === 'num') { p++; return { lit: t.v, lt: 'number' }; }
    if (t.t === 'kw' && t.v === 'date') { p++; const s = expect('str').v; if (!ISO.test(s)) throw new Unsupported('date literal'); return { lit: s, lt: 'date' }; }
    if (t.t === 'kw') throw new Unsupported(`literal ${t.v}`);
    const it = item(); if (it.agg) throw new Unsupported('agg in where'); return it;
  };
  const cond = () => {
    if (peek() && peek().t === '(') { p++; const e = orE(); expect(')'); return e; }
    if (isKw('not')) { p++; return { not: cond() }; }
    const a = operand(), t = peek();
    if (t && t.t === 'op') { p++; return { op: t.v, a, b: operand() }; }
    if (isKw('is')) { p++; let neg = false; if (isKw('not')) { p++; neg = true; } eatKw('null'); return { isnull: a, neg }; }
    if (isKw('contains')) { p++; return { op: 'contains', a, b: operand() }; }
    if (isKw('starts')) { p++; eatKw('with'); return { op: 'starts', a, b: operand() }; }
    if (isKw('ends')) { p++; eatKw('with'); return { op: 'ends', a, b: operand() }; }
    if (isKw('matches')) { p++; return { op: 'matches', a, b: operand() }; }
    if (isKw('like')) { p++; return { op: 'like', a, b: operand() }; }
    throw new Unsupported('condition');
  };
  const andE = () => { let e = cond(); while (isKw('and')) { p++; e = { and: [e, cond()] }; } return e; };
  const orE = () => { let e = andE(); while (isKw('or')) { p++; e = { or: [e, andE()] }; } return e; };
  if (isKw('where')) { p++; ast.where = orE(); }
  if (isKw('group')) { p++; eatKw('by'); ast.group = [item()]; while (peek() && peek().t === ',') { p++; ast.group.push(item()); } }
  if (isKw('pivot')) throw new Unsupported('pivot');
  if (isKw('order')) {
    p++; eatKw('by'); ast.order = [];
    do { if (ast.order.length) p++; const it = item(); let desc = false; if (isKw('asc')) p++; else if (isKw('desc')) { p++; desc = true; } ast.order.push({ it, desc }); } while (peek() && peek().t === ',');
  }
  if (isKw('limit')) { p++; ast.limit = expect('num').v; }
  if (isKw('offset')) { p++; ast.offset = expect('num').v; }
  if (isKw('label')) { p++; do { if (peek() && peek().t === ',') p++; const it = item(); ast.labels.set(keyOf(it), expect('str').v); } while (peek() && peek().t === ','); }
  if (p < tk.length) throw new Unsupported(`extra ${tk[p].t}${tk[p].v !== undefined ? ':' + tk[p].v : ''}`);
  return ast;
}
const keyOf = (it) => (it.agg ? `${it.agg}(${keyOf(it.inner)})` : it.fn ? `${it.fn}(${keyOf(it.inner)})` : idxLetter(it.c));

/* ---------------- answer text without row objects ---------------- */
// 🧯 17 Dec — a copy answer of 56k rows built 56k row objects and ~220k cell objects (heap +60 MB in a local load test) only to
// turn them into text. Rows are now written as text straight away (same bytes as JSON.stringify), in blocks of 2000 rows.
function cellJson(c) {
  if (c === null || c === undefined) return 'null';
  return c.v === undefined ? '{}' : c.f === undefined ? `{"v":${JSON.stringify(c.v)}}` : `{"v":${JSON.stringify(c.v)},"f":${JSON.stringify(c.f)}}`;
}
/** n rows; cellsOf(i) → the cells of row i → the text of the rows array without the brackets */
function* rowsJsonSteps(n, cellsOf) {
  const blocks = []; let block = [];
  for (let i = 0; i < n; i++) {
    const cs = cellsOf(i); let t = '{"c":[';
    for (let k = 0; k < cs.length; k++) t += (k ? ',' : '') + cellJson(cs[k]);
    block.push(t + ']}');
    if (block.length === 2000) { blocks.push(block.join(',')); block = []; yield; }
  }
  if (block.length) blocks.push(block.join(','));
  return blocks.join(',');
}
/** Run a step generator to the end in one go (the old, blocking way). */
function drain(it) { let s; do { s = it.next(); } while (!s.done); return s.value; }
/** 20 Dec — run a step generator, giving the server back every ~sliceMs so other requests are served in between. */
async function drainAsync(it, sliceMs = 30) {
  let t = Date.now();
  for (;;) {
    const s = it.next();
    if (s.done) return s.value;
    if (Date.now() - t >= sliceMs) { await new Promise((r) => setImmediate(r)); t = Date.now(); }
  }
}
function rowsJsonOf(n, cellsOf) { return drain(rowsJsonSteps(n, cellsOf)); }
/** 20 Dec — one sliced local answer at a time (shared by the EIR / StockDataa copies and the GV stock table): answers that
 *  used to run one after another because each froze the server must not now all be half-built in memory together. */
const localGate = { busy: false, queue: [] };
async function withLocalGate(fn) {
  if (localGate.busy) await new Promise((r) => localGate.queue.push(r)); else localGate.busy = true;
  try { return await fn(); }
  finally { const next = localGate.queue.shift(); if (next) next(); else localGate.busy = false; }
}
/** The gviz answer text — the same bytes JSON.stringify gives for { version, reqId, status, sig, table }. */
function gvizBodyText(sig, table) {
  if (typeof table.rowsJson !== 'string') return `/*O_o*/\ngoogle.visualization.Query.setResponse(${JSON.stringify({ version: '0.6', reqId: '0', status: 'ok', sig, table })});`;
  return `/*O_o*/\ngoogle.visualization.Query.setResponse({"version":"0.6","reqId":"0","status":"ok","sig":${JSON.stringify(sig)},"table":{"cols":${JSON.stringify(table.cols)},"rows":[${table.rowsJson}],"parsedNumHeaders":${JSON.stringify(table.parsedNumHeaders)}}});`;
}

/* ---------------- evaluation ---------------- */
const GIVE_UP_IN_A_ROW = 3;
/** Kept in Google's own form (live-mirror.js): can be shown and grouped, not compared or sorted. */
const TIMES = new Set(['datetime', 'timeofday']);
const sortable = (x) => { if (TIMES.has(x.type)) throw new Unsupported(`sort ${x.type}`); return x; };

function createEngine(table) {
  const n = table.n;
  const colOf = (c) => { const k = table.cols[c]; if (!k) throw new Unsupported(`column ${idxLetter(c)} not in the copy`); return k; };
  /** compile a scalar expression → { type, get(r) → value|null } */
  function expr(it) {
    if (it.agg) throw new Unsupported('agg here');
    if (it.fn) {
      const inner = expr(it.inner);
      const f = it.fn;
      let type, map;
      if (f === 'lower' || f === 'upper') { if (inner.type !== 'string') throw new Unsupported(`${f} on ${inner.type}`); type = 'string'; map = f === 'lower' ? (v) => v.toLowerCase() : (v) => v.toUpperCase(); }
      else if (f === 'todate') { if (inner.type !== 'date') throw new Unsupported(`toDate on ${inner.type}`); return inner; }
      else {
        if (inner.type !== 'date') throw new Unsupported(`${f} on ${inner.type}`);
        const at = f === 'year' ? 0 : f === 'month' ? 1 : 2;
        type = 'number'; map = (v) => { const x = Number(v.split('-')[at]); return at === 1 ? x - 1 : x; };   // gviz month() is 0-based
      }
      const vf = (v) => { const x = inner.vf(v); return x === null ? null : map(x); };
      return { type, col: inner.col, vf, get: (r) => vf(inner.col.dict[inner.col.codes[r]]) };
    }
    const k = colOf(it.c), dict = k.dict, codes = k.codes;
    return { type: k.type, col: k, vf: (v) => v, get: (r) => dict[codes[r]] };
  }
  const likeRe = (s) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.')}$`, 's');
  function cond(e) {
    if (e.and) { const a = cond(e.and[0]), b = cond(e.and[1]); return (r) => a(r) && b(r); }
    if (e.or) {
      // v3.125.994 — "X = 'a' or X = 'b' or …" (60 tag IDs at a time): one look at the distinct values instead of one per tag ID.
      const leaves = [], walk = (x) => { if (x.or) { walk(x.or[0]); walk(x.or[1]); } else leaves.push(x); }; walk(e);
      const by = new Map(), rest = [];
      for (const x of leaves) { if (x.op === '=' && x.a && x.b && 'c' in x.a && !x.a.fn && !x.a.agg && 'lit' in x.b) { if (!by.has(x.a.c)) by.set(x.a.c, []); by.get(x.a.c).push(x); } else rest.push(x); }
      if ([...by.values()].some((l) => l.length > 1)) {
        const tests = rest.map(cond);
        for (const l of by.values()) {
          if (l.length === 1) { tests.push(cond(l[0])); continue; }
          const k = colOf(l[0].a.c), { dict, codes } = k, want = new Set();
          for (const x of l) { if (x.b.lt !== k.type) throw new Unsupported(`compare ${k.type} with ${x.b.lt}`); want.add(x.b.lit); }
          const ok = new Uint8Array(dict.length); for (let i = 1; i < dict.length; i++) if (want.has(dict[i])) ok[i] = 1;
          tests.push((r) => ok[codes[r]] === 1);
        }
        return tests.length === 1 ? tests[0] : (r) => tests.some((t) => t(r));
      }
      const a = cond(e.or[0]), b = cond(e.or[1]); return (r) => a(r) || b(r);
    }
    if (e.not) { const a = cond(e.not); return (r) => !a(r); }
    const val = (x) => ('lit' in x ? { type: x.lt, get: () => x.lit, lit: true } : expr(x));
    if (e.isnull) { const a = val(e.isnull); return e.neg ? (r) => a.get(r) !== null : (r) => a.get(r) === null; }
    const a = val(e.a), b = val(e.b);
    const textOps = ['contains', 'starts', 'ends', 'matches', 'like'];
    if (textOps.includes(e.op)) { if (a.type !== 'string' || b.type !== 'string') throw new Unsupported(`${e.op} on ${a.type}`); }
    else if (a.type !== b.type) throw new Unsupported(`compare ${a.type} with ${b.type}`);
    let re = null;
    if (e.op === 'matches') { if (!b.lit) throw new Unsupported('matches column'); try { re = new RegExp(`^(?:${e.b.lit})$`, 's'); } catch { throw new Unsupported('regex'); } }
    if (e.op === 'like') { if (!b.lit) throw new Unsupported('like column'); re = likeRe(e.b.lit); }
    const f = {
      '=': (x, y) => x === y, '!=': (x, y) => x !== y, '<': (x, y) => x < y, '>': (x, y) => x > y, '<=': (x, y) => x <= y, '>=': (x, y) => x >= y,
      contains: (x, y) => x.includes(y), starts: (x, y) => x.startsWith(y), ends: (x, y) => x.endsWith(y), matches: (x) => re.test(x), like: (x) => re.test(x)
    }[e.op];
    if (!f) throw new Unsupported(`op ${e.op}`);
    // fast path: column vs literal → decide once per distinct value, then only look at the row codes
    if (b.lit && a.col && a.vf) {
      const { dict, codes } = a.col, y = e.b.lit, ok = new Uint8Array(dict.length);
      for (let i = 1; i < dict.length; i++) { const x = a.vf(dict[i]); ok[i] = x !== null && f(x, y) ? 1 : 0; }
      return (r) => ok[codes[r]] === 1;
    }
    return (r) => { const x = a.get(r), y = b.get(r); if (x === null || y === null) return false; return f(x, y); };
  }
  const cmp = (x, y) => (x === y ? 0 : x === null ? -1 : y === null ? 1 : x < y ? -1 : 1);
  const outCell = (type, v) => {
    if (v === null || v === undefined) return null;
    if (type === 'date') { const m = ISO.exec(v); return { v: `Date(${Number(m[1])},${Number(m[2]) - 1},${Number(m[3])})` }; }
    if (type === 'boolean') return { v, f: v ? 'TRUE' : 'FALSE' };
    if (TIMES.has(type)) return JSON.parse(v);
    return { v };
  };
  function* runSteps(ast, opt) {
    const asText = !!(opt && opt.text);
    const w = ast.where ? cond(ast.where) : null;
    const sel = ast.select;
    const hasAgg = sel.some((x) => x.agg) || (ast.order || []).some((o) => o.it.agg);
    const labelOf = (it) => ast.labels.get(keyOf(it)) ?? (it.agg ? `${it.agg} ${labelOf(it.inner)}` : it.fn ? `${it.fn}(${labelOf(it.inner)})` : (table.cols[it.c] ? table.cols[it.c].label : ''));
    const idOf = (it) => (it.agg ? `${it.agg}-${idOf(it.inner)}` : it.fn ? `${it.fn}-${idOf(it.inner)}` : idxLetter(it.c));
    if (ast.group || hasAgg) {
      const g = (ast.group || []).map(expr), gKeys = (ast.group || []).map(keyOf);
      const aggs = [];
      const aggIdx = (it) => { const k = keyOf(it); let i = aggs.findIndex((a) => a.k === k); if (i < 0) { const inner = expr(it.inner); if (it.agg === 'max' || it.agg === 'min') sortable(inner); if ((it.agg === 'sum' || it.agg === 'avg') && inner.type !== 'number') throw new Unsupported(`${it.agg} on ${inner.type}`); aggs.push({ k, fn: it.agg, inner, type: it.agg === 'count' || it.agg === 'sum' || it.agg === 'avg' ? 'number' : inner.type }); i = aggs.length - 1; } return i; };
      const outs = sel.map((it) => { if (it.agg) return { agg: aggIdx(it) }; const gi = gKeys.indexOf(keyOf(it)); if (gi < 0) throw new Unsupported('non-grouped column'); return { g: gi }; });
      const ords = (ast.order || []).map((o) => { if (o.it.agg) return { agg: aggIdx(o.it), desc: o.desc }; const gi = gKeys.indexOf(keyOf(o.it)); if (gi < 0) throw new Unsupported('order on non-grouped'); return { g: gi, desc: o.desc }; });
      if (ords.length || ast.limit != null || ast.offset) g.forEach(sortable);
      const groups = new Map();
      for (let r = 0; r < n; r++) {
        if ((r & 4095) === 4095) yield;
        if (w && !w(r)) continue;
        const kv = g.map((x) => x.get(r));
        const key = kv.length === 1 ? kv[0] : JSON.stringify(kv);
        let gr = groups.get(key);
        if (!gr) { gr = { kv, acc: aggs.map((a) => (a.fn === 'count' ? 0 : a.fn === 'avg' ? { s: 0, n: 0 } : null)) }; groups.set(key, gr); }
        for (let i = 0; i < aggs.length; i++) {
          const a = aggs[i], v = a.inner.get(r); if (v === null) continue;
          if (a.fn === 'count') gr.acc[i]++;
          else if (a.fn === 'sum') gr.acc[i] = (gr.acc[i] || 0) + v;
          else if (a.fn === 'avg') { gr.acc[i].s += v; gr.acc[i].n++; }
          else if (a.fn === 'max') { if (gr.acc[i] === null || v > gr.acc[i]) gr.acc[i] = v; }
          else if (a.fn === 'min') { if (gr.acc[i] === null || v < gr.acc[i]) gr.acc[i] = v; }
        }
      }
      if (!g.length && !groups.size) groups.set('', { kv: [], acc: aggs.map((a) => (a.fn === 'count' ? 0 : a.fn === 'avg' ? { s: 0, n: 0 } : null)) });
      const fin = (a, x) => (a.fn === 'avg' ? (x.n ? x.s / x.n : null) : x);
      let list = [...groups.values()];
      list.sort((a, b) => { for (let i = 0; i < g.length; i++) { const d = cmp(a.kv[i], b.kv[i]); if (d) return d; } return 0; });
      if (ords.length) list.sort((a, b) => { for (const o of ords) { const x = o.agg !== undefined ? fin(aggs[o.agg], a.acc[o.agg]) : a.kv[o.g]; const y = o.agg !== undefined ? fin(aggs[o.agg], b.acc[o.agg]) : b.kv[o.g]; const d = cmp(x, y); if (d) return o.desc ? -d : d; } return 0; });
      if (ast.offset) list = list.slice(ast.offset);
      if (ast.limit != null) list = list.slice(0, ast.limit);
      const types = outs.map((o) => (o.agg !== undefined ? aggs[o.agg].type : g[o.g].type));
      const cols = sel.map((it, i) => ({ id: idOf(it), label: labelOf(it), type: types[i] }));
      const cellsOf = (gr) => outs.map((o, i) => outCell(types[i], o.agg !== undefined ? fin(aggs[o.agg], gr.acc[o.agg]) : gr.kv[o.g]));
      if (asText) return { cols, rowsJson: yield* rowsJsonSteps(list.length, (i) => cellsOf(list[i])), parsedNumHeaders: table.headers || 1 };
      const rows = list.map((gr) => ({ c: cellsOf(gr) }));
      return { cols, rows, parsedNumHeaders: table.headers || 1 };
    }
    const xs = sel.map(expr);
    let idx = [];
    // no order → the first offset+limit matches are the answer; stop there instead of walking every row of the copy
    const stopAt = !ast.order && ast.limit != null ? (ast.offset || 0) + ast.limit : Infinity;
    for (let r = 0; r < n && idx.length < stopAt; r++) { if ((r & 8191) === 8191) yield; if (!w || w(r)) idx.push(r); }
    if (ast.order) { const os = ast.order.map((o) => ({ x: sortable(expr(o.it)), desc: o.desc })); idx.sort((a, b) => { for (const o of os) { const d = cmp(o.x.get(a), o.x.get(b)); if (d) return o.desc ? -d : d; } return a - b; }); }
    if (ast.offset) idx = idx.slice(ast.offset);
    if (ast.limit != null) idx = idx.slice(0, ast.limit);
    const cols = sel.map((it, i) => ({ id: idOf(it), label: labelOf(it), type: xs[i].type }));
    if (asText) return { cols, rowsJson: yield* rowsJsonSteps(idx.length, (i) => xs.map((x) => outCell(x.type, x.get(idx[i])))), parsedNumHeaders: table.headers || 1 };
    const rows = idx.map((r) => ({ c: xs.map((x) => outCell(x.type, x.get(r))) }));
    return { cols, rows, parsedNumHeaders: table.headers || 1 };
  }
  const run = (ast, opt) => drain(runSteps(ast, opt));
  const runAsync = (ast, opt) => drainAsync(runSteps(ast, opt));
  return { run, runAsync, letters: () => Object.keys(table.cols).map((c) => idxLetter(Number(c))) };
}

/* ---------------- compare a Google answer with the copy (cell by cell) ---------------- */
function normCell(c, type) {
  if (!c || c.v === null || c.v === undefined) return '';
  const v = c.v;
  if (typeof v === 'number') return String(Math.round(v * 1e6) / 1e6);
  if (typeof v === 'string' && /^Date\(/.test(v)) { const m = /^Date\((\d+),(\d+),(\d+)/.exec(v); return m ? `D${m[1]}-${m[2]}-${m[3]}` : v; }
  if (type === 'number') { const x = Number(v); return Number.isFinite(x) ? String(Math.round(x * 1e6) / 1e6) : String(v); }
  return String(v);
}
function sameTable(g, l, grouped) {
  if (!g || !l) return 'missing';
  if ((g.cols || []).length !== (l.cols || []).length) return `columns ${(g.cols || []).length} vs ${l.cols.length}`;
  const gr = g.rows || [], lr = l.rows || [];
  if (gr.length !== lr.length) return `rows ${gr.length} vs ${lr.length}`;
  const types = l.cols.map((c) => c.type);
  const line = (r) => (r.c || []).map((c, i) => normCell(c, types[i])).join('\u0001');
  if (grouped) {   // group order may differ a little (text sort rules) — compare as sets
    const a = gr.map(line).sort(), b = lr.map(line).sort();
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return `row differs: ${a[i].slice(0, 80)} ≠ ${b[i].slice(0, 80)}`;
    return '';
  }
  for (let i = 0; i < gr.length; i++) { const a = line(gr[i]), b = line(lr[i]); if (a !== b) return `row ${i + 1} differs: ${a.slice(0, 80)} ≠ ${b.slice(0, 80)}`; }
  return '';
}

/* ---------------- the mirror ---------------- */
/**
 * opts: {
 *   name, target() → { id, tab, gid } | null, sig() → current sheet version string ('' = unknown),
 *   wantedCols() → letters to keep, readCols(letters) → Promise<string[][] rows> (Apps Script getValues, row 2 → last row),
 *   probe() → Promise<{ cols: [{ id, label, type }], parsedNumHeaders }>, shapes: { get(), save(obj) }, canBuild() → bool,
 *   canContinue() → bool (checked between reads; defaults to canBuild), colsPerRead, log,
 *   pauseMaxMs / pauseStepMs / relieve() → when canContinue turns false, wait up to pauseMaxMs (checking every pauseStepMs,
 *   relieve() called once first) before stopping; 0 (default) stops at once;
 *   giveUp() → true stops a paused copy at once (memory near the restart line)
 * }
 */
function createSheetMirror(opts) {
  const o = opts || {};
  const st = { table: null, engine: null, sig: '', at: 0, ms: 0, building: null, err: '', served: 0, verified: 0, mismatched: 0, toGoogle: 0, lastToGoogle: '', lastMismatch: '', wanted: new Set() };
  const shapes = () => (o.shapes && o.shapes.get()) || {};
  const log = o.log || ((m) => console.log(m));

  async function build(reason) {
    if (st.building) return st.building;
    st.building = (async () => {
      const t0 = Date.now();
      try {
        if (o.canBuild && !o.canBuild()) throw new Error('memory is high — copy not built now');
        const sig = o.sig ? o.sig() : '';
        const pr = await o.probe();
        const types = new Map((pr.cols || []).map((c) => [String(c.id).toUpperCase(), c]));
        const want = [...new Set([...(o.wantedCols ? o.wantedCols() : []), ...st.wanted].map((x) => String(x || '').toUpperCase()).filter((x) => /^[A-Z]{1,3}$/.test(x)))]
          .filter((L) => { const c = types.get(L); return c && ['string', 'number', 'date', 'boolean'].includes(c.type); })
          .sort((a, b) => letterIdx(a) - letterIdx(b));
        if (!want.length) throw new Error('no columns to copy');
        const cols = {}; let n = -1;
        // v3.125.863 — 2 columns per read (was 4): half the peak memory of each Apps Script answer
        const PER = Math.max(1, Number(o.colsPerRead) || 2);
        for (let i = 0; i < want.length; i += PER) {
          const part = want.slice(i, i + PER);
          const rows = await o.readCols(part);
          if (n < 0) n = rows.length; else if (rows.length !== n) throw new Error(`row count changed while reading (${n} vs ${rows.length})`);
          part.forEach((L, j) => { const c = types.get(L); cols[letterIdx(L)] = buildColumn(rows.map((r) => r[j]), c.type, c.label); });
          const goOn = o.canContinue || o.canBuild;
          if (goOn && !goOn()) {
            // 16 Dec — a short memory spike from another job stopped the StockDataa copy part way and threw away the
            // columns already read (and the next try waited 1 h, 2 h …). Now the copy pauses and waits for memory to
            // settle (up to pauseMaxMs), keeping what it has read, and only gives up if memory stays high.
            const maxWait = Math.max(0, Number(o.pauseMaxMs) || 0), step = Math.max(10, Number(o.pauseStepMs) || 15000);
            let waited = 0;
            if (maxWait && o.relieve) { try { o.relieve(); } catch { /* optional */ } }
            // 16 Dec — while paused the columns already read stay in memory; at 2:57 PM IST other work pushed memory from
            // 446 to 475 MB during a pause and the memory guard restarted the server. Past the give-up line the copy now
            // stops at once and lets go of what it read, so the server never restarts because of a copy.
            // 17 Dec — memory swings ±40 MB within a second under heavy page use, so one high reading stopped copies that would
            // have finished (local test: StockDataa let go at one 430 MB reading, memory back at 390 MB a second later). Now the
            // copy lets go only when memory stays past the line for GIVE_UP_IN_A_ROW checks in a row (15 s at 5 s steps).
            let high = 0;
            const giveUp = () => { high = o.giveUp && o.giveUp() ? high + 1 : 0; return high >= GIVE_UP_IN_A_ROW; };
            while (waited < maxWait && !goOn() && !giveUp()) { await new Promise((r) => setTimeout(r, step)); waited += step; }
            if (high >= GIVE_UP_IN_A_ROW) throw new Error('memory near the restart line while copying — stopped, copy let go');
            if (!goOn()) throw new Error('memory went high while copying — stopped');
            log(`⚡ ${o.name} copy: paused ${Math.round(waited / 1000)} s for memory, going on`);
          }
          await new Promise((r) => setImmediate(r));
        }
        // drop trailing rows that are empty in every copied column (Apps Script last row can include formatting-only rows)
        let last = n;
        const colList = Object.values(cols);
        while (last > 0 && colList.every((k) => k.codes[last - 1] === 0)) last--;
        if (last < n) for (const k of colList) k.codes = k.codes.slice(0, last);
        const table = { n: last, cols, headers: pr.parsedNumHeaders || 1 };
        st.table = table; st.engine = createEngine(table); st.sig = sig; st.at = Date.now(); st.ms = Date.now() - t0; st.err = '';
        log(`⚡ ${o.name} copy: ${last} rows · ${want.length} columns (${want.join(',')}) · ${Math.round(st.ms / 1000)} s · ${reason}`);
        return true;
      } catch (err) {
        st.err = String(err && err.message || err);
        log(`⚡ ${o.name} copy failed (${reason}): ${st.err}`);
        return false;
      }
    })().finally(() => { st.building = null; });
    return st.building;
  }
  const current = () => !!(st.engine && (!o.sig || !o.sig() || o.sig() === st.sig));

  function match(url) {
    let u; try { u = new URL(url); } catch { return null; }
    const tg = o.target ? o.target() : null; if (!tg || !tg.id) return null;
    const id = (u.pathname.match(/\/d\/([A-Za-z0-9_-]+)/) || [])[1] || '';
    if (id !== tg.id) return null;
    const sheet = u.searchParams.get('sheet') || '', gid = u.searchParams.get('gid') || '';
    if (!((sheet && sheet === tg.tab) || (gid && tg.gid && gid === tg.gid))) return null;
    const range = u.searchParams.get('range') || '', hdr = u.searchParams.get('headers');
    return { tq: u.searchParams.get('tq') || '', range, hdr };
  }
  function localTable(m, opt) { const p = localPrep(m); return { table: p.engine.run(p.ast, opt), grouped: p.grouped }; }
  async function localTableAsync(m, opt) { const p = localPrep(m); return { table: await p.engine.runAsync(p.ast, opt), grouped: p.grouped }; }
  function localPrep(m) {
    if (m.range && !/^A1(:[A-Z]{1,3}\d*)?$/i.test(m.range)) throw new Unsupported(`range ${m.range}`);
    if (m.hdr != null && m.hdr !== '' && Number(m.hdr) !== (st.table.headers || 1)) throw new Unsupported(`headers ${m.hdr}`);
    let ast;
    try { ast = parse(m.tq); } catch (e) { throw e; }
    // remember columns this tab is asked for, so the next copy includes them
    const seen = (it) => { if (!it) return; if (it.c !== undefined) { const L = idxLetter(it.c); if (!st.wanted.has(L)) { st.wanted.add(L); if (o.onWanted) try { o.onWanted([...st.wanted]); } catch { /* optional */ } } } if (it.inner) seen(it.inner); };
    const walk = (e) => { if (!e) return; if (e.and) e.and.forEach(walk); else if (e.or) e.or.forEach(walk); else if (e.not) walk(e.not); else { seen(e.a); seen(e.b); seen(e.isnull); } };
    ast.select.forEach(seen); (ast.group || []).forEach(seen); (ast.order || []).forEach((x) => seen(x.it)); walk(ast.where);
    return { engine: st.engine, ast, grouped: !!(ast.group || ast.select.some((x) => x.agg)) };
  }
  const body = (table) => gvizBodyText(`m${st.at}`, table);

  /** Before Google: answer from the copy when this query shape is proven. */
  function answer(url) {
    const m = match(url); if (!m || !current()) return null;
    const sh = shapeOf(m.tq), mark = shapes()[sh];
    if (mark !== 'ok') return null;
    try { const { table } = localTable(m, { text: true }); st.served++; return { status: 200, body: body(table), local: true }; }
    catch (err) { st.toGoogle++; st.lastToGoogle = `${err.message} · ${m.tq.slice(0, 100)}`; return null; }
  }
  /** 20 Dec — same as answer(), but a big answer is worked out in short slices so the server keeps serving others meanwhile
   *  (a 3-month EIR daily answer froze the whole server ~10 s on the 0.1 CPU plan). */
  async function answerAsync(url) {
    const m = match(url); if (!m || !current()) return null;
    const sh = shapeOf(m.tq), mark = shapes()[sh];
    if (mark !== 'ok') return null;
    try { let at = 0; const { table } = await withLocalGate(() => { at = st.at; return localTableAsync(m, { text: true }); }); st.served++; return { status: 200, body: gvizBodyText(`m${at}`, table), local: true }; }
    catch (err) { st.toGoogle++; st.lastToGoogle = `${err.message} · ${m.tq.slice(0, 100)}`; return null; }
  }
  /** Google failed / too slow → a current copy answers anyway (better than an error). */
  function rescue(url) {
    const m = match(url); if (!m || !current()) return null;
    if (shapes()[shapeOf(m.tq)] === 'bad') return null;
    try { const { table } = localTable(m, { text: true }); st.served++; return { status: 200, body: body(table), local: true, rescued: true }; }
    catch { return null; }
  }
  /** After a Google answer: compare once per shape and remember the verdict. */
  function verify(url, googleBody, parseGviz) {
    try {
      const m = match(url); if (!m || !current()) return;
      const sh = shapeOf(m.tq), all = shapes();
      if (all[sh] === 'ok' || all[sh] === 'bad') return;
      let lt;
      try { lt = localTable(m); } catch (err) { if (err instanceof Unsupported) { st.toGoogle++; st.lastToGoogle = `${err.message} · ${m.tq.slice(0, 100)}`; } return; }
      const g = parseGviz(googleBody);
      const why = sameTable(g, lt.table, lt.grouped);
      const tries = Number(all[`${sh}#n`] || 0) + 1;
      if (!why) { all[sh] = 'ok'; delete all[`${sh}#n`]; st.verified++; }
      else { st.mismatched++; st.lastMismatch = `${why} · ${m.tq.slice(0, 100)}`; if (tries >= 3) { all[sh] = 'bad'; delete all[`${sh}#n`]; } else all[`${sh}#n`] = tries; }
      const keys = Object.keys(all); if (keys.length > 600) keys.slice(0, keys.length - 600).forEach((k) => delete all[k]);
      if (o.shapes) o.shapes.save(all);
    } catch { /* never break the Google path */ }
  }
  function drop(reason) { if (st.table) log(`⚡ ${o.name} copy dropped: ${reason}`); st.table = null; st.engine = null; st.sig = ''; }
  /** 16 Dec — the current copy, to save it (only when it still matches the sheet version). */
  function snapshot() {
    if (!st.table || !current()) return null;
    return { n: st.table.n, headers: st.table.headers || 1, sig: st.sig, at: st.at, ms: st.ms, cols: st.table.cols };
  }
  /** 16 Dec — put a saved copy back after a restart. Only when the sheet version is known and is the saved one. */
  function restore(copy, reason) {
    if (st.building || current() || !copy || !copy.cols) return false;
    const now = o.sig ? o.sig() : '';
    if (!now || copy.sig !== now) return false;
    const table = { n: copy.n, cols: copy.cols, headers: copy.headers || 1 };
    st.table = table; st.engine = createEngine(table); st.sig = copy.sig; st.at = copy.at || Date.now(); st.ms = copy.ms || 0; st.err = '';
    log(`⚡ ${o.name} copy restored: ${table.n} rows · ${Object.keys(table.cols).length} columns · ${reason}`);
    return true;
  }
  function status() {
    const all = shapes(); const ok = Object.values(all).filter((v) => v === 'ok').length, bad = Object.values(all).filter((v) => v === 'bad').length;
    return { ready: current(), rows: st.table ? st.table.n : 0, columns: st.table ? Object.keys(st.table.cols).length : 0, builtAt: st.at ? new Date(st.at).toISOString() : '', buildSec: st.at ? Math.round(st.ms / 1000) : null, building: !!st.building, error: st.err, served: st.served, shapesOk: ok, shapesBad: bad, mismatched: st.mismatched, lastMismatch: st.lastMismatch, toGoogle: st.toGoogle, lastToGoogle: st.lastToGoogle, sigMatches: current() };
  }
  return { build, answer, answerAsync, rescue, verify, drop, status, current, snapshot, restore, _engine: () => st.engine };
}

export { normCell, createSheetMirror, createEngine, buildColumn, parse, shapeOf, sameTable, letterIdx, idxLetter, Unsupported, rowsJsonOf, rowsJsonSteps, drain, drainAsync, withLocalGate, gvizBodyText, cellJson };
