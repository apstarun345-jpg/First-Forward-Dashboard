/* 📦 gv-tag-api.js (v3.125.706) — GV stock straight from the Tag Assignment API, not from the Google Sheet copy.

   • Every 5 min the server reads the API (the same one the Apps Script importer copies into the "Tag Assignment" tab) and keeps
     columns A–H in a compact in-memory table (repeated text is stored once).
   • The response is parsed as a STREAM, one record at a time — the full JSON text is never held in memory, so there is no
     100+ MB spike on the 512 MB plan.
   • Every Google query on the Tag Assignment tab (from any page: Home, Master Search, Stock, Cockpit, GV agents, the stock index …)
     is answered from this table in the exact Google Visualization format. A query this module cannot answer exactly
     (columns I–L, "select *", pivot, format, dates, arithmetic …) goes to Google as before — nothing breaks.
   • Safety (same rules as the importer): truncated / invalid JSON, 0 rows, or less than 50 % of the last good count → the new
     data is rejected and the last good table (or the Google Sheet) keeps being used.
   • The key comes only from an environment variable (GV_ASSIGNED_API_KEY, else GV_API_SECRET). Never from code. */

import { rowsJsonSteps, drain, drainAsync, withLocalGate, gvizBodyText } from './sheet-mirror.js';

const HEADERS = ['VEHICLE_CLASS', 'TAG_ID', 'SERIAL_NUMBER', 'TAG_STATUS', 'AGENT_ID', 'AGENT_NAME', 'SUPERVISOR_ID', 'SUPERVISOR_NAME'];
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
// Columns after H are not row data in the sheet (I–L = a separate VLOOKUP helper list; the old "GV unique ID/name" mapping points
// there, M does not even exist) → answered as empty columns, so EVERY Tag Assignment query can come from the API.
const SHEET_EXTRA = ['ID', 'Name', 'TL ID', 'TL Name'];
const letterIdx = (L) => { let n = 0; for (const ch of L) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
const idxLetter = (i) => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const headOf = (i) => (i < 8 ? HEADERS[i] : (SHEET_EXTRA[i - 8] || ''));
const INTERN = [true, false, false, true, true, true, true, true];   // columns with many repeats → one shared string
const MAX_LATE_MS = 25 * 60e3;         // older than (refresh gap + this) → stop answering, Google takes over
const MIN_RATIO = 0.5;

class Unsupported extends Error {}

function createGvTagApi(opts) {
  const o = opts || {};
  const state = {
    store: null,          // { n, cols: [8 arrays], hash, at, ms }
    lastErr: '', lastTryAt: 0, running: null,
    served: 0, fallbacks: 0, lastFallback: ''
  };
  const env = (k) => String(process.env[k] || '').trim();
  const apiUrl = () => env('GV_ASSIGNED_API_URL') || 'https://www.apnapayment.com/api/agent/dailytag/idfc-assigned';
  const apiKey = () => env('GV_ASSIGNED_API_KEY') || env('GV_API_SECRET');
  const enabled = () => !!apiKey() && env('GV_STOCK_API') !== 'off';
  const istDay = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

  /* ---------- streaming fetch + parse ---------- */
  async function fetchStore() {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 170e3);
    const t0 = Date.now();
    try {
      const res = await fetch(apiUrl(), {
        method: 'POST', signal: ctl.signal,
        headers: { 'Content-Type': 'application/json', 'X-Secret-Key': apiKey(), 'Accept-Encoding': 'gzip' },
        body: JSON.stringify({ report_date: istDay() })
      });
      if (!res.ok) throw new Error(`API HTTP ${res.status}`);
      if (!res.body) throw new Error('API sent no body');
      const cols = LETTERS.map(() => []);
      const pools = LETTERS.map(() => new Map());
      let h = 2166136261 >>> 0;
      const mix = (s) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } h ^= 31; h = Math.imul(h, 16777619) >>> 0; };
      const add = (rec) => {
        for (let c = 0; c < 8; c++) {
          const raw = rec[HEADERS[c]];
          let v = raw == null ? '' : String(raw);
          if (INTERN[c]) { const p = pools[c].get(v); if (p !== undefined) v = p; else pools[c].set(v, v); }
          cols[c].push(v); mix(v);
        }
      };
      // tiny JSON scanner: every object whose parent is an array is one record
      const stack = [];             // '[' or '{'
      let inStr = false, esc = false, buf = '', cap = false, capDepth = 0, done = false, sawRoot = false;
      const dec = new TextDecoder('utf-8');
      const reader = res.body.getReader();
      for (;;) {
        const { value, done: end } = await reader.read();
        const chunk = end ? dec.decode() : dec.decode(value, { stream: true });
        let from = cap ? 0 : -1;
        for (let i = 0; i < chunk.length; i++) {
          const ch = chunk.charCodeAt(i);
          if (inStr) { if (esc) esc = false; else if (ch === 92) esc = true; else if (ch === 34) inStr = false; continue; }
          if (ch === 34) { inStr = true; continue; }
          if (ch === 123 || ch === 91) {                 // { [
            if (done) throw new Error('API sent extra data after the JSON');
            if (ch === 123 && !cap && stack[stack.length - 1] === '[') { cap = true; capDepth = stack.length + 1; from = i; buf = ''; }
            stack.push(ch === 123 ? '{' : '['); sawRoot = true;
          } else if (ch === 125 || ch === 93) {          // } ]
            stack.pop();
            if (cap && ch === 125 && stack.length === capDepth - 1) {
              const txt = buf + chunk.slice(from, i + 1);
              cap = false; buf = ''; from = -1;
              let rec; try { rec = JSON.parse(txt); } catch (e) { throw new Error(`Invalid record in API data: ${e.message}`); }
              if (rec && typeof rec === 'object' && !Array.isArray(rec)) add(rec);
            }
            if (!stack.length) done = true;
          }
        }
        if (cap && from >= 0) { buf += chunk.slice(from); }
        if (end) break;
        await new Promise((r) => setImmediate(r));   // one chunk at a time — keeps the server responsive
      }
      if (!sawRoot || !done || inStr) throw new Error('TRUNCATED API RESPONSE — the JSON did not end properly');
      const n = cols[0].length;
      if (!n) throw new Error('API returned 0 records');
      return { n, cols, hash: (h >>> 0).toString(16), at: Date.now(), ms: Date.now() - t0, day: istDay() };
    } finally { clearTimeout(timer); }
  }

  async function refresh(reason) {
    if (!enabled()) { state.lastErr = 'GV_API_SECRET / GV_ASSIGNED_API_KEY not set'; return null; }
    if (state.running) return state.running;
    state.running = (async () => {
      state.lastTryAt = Date.now();
      try {
        const next = await fetchStore();
        const prev = state.store;
        if (prev && next.n < prev.n * MIN_RATIO) throw new Error(`Row count dropped from ${prev.n} to ${next.n} (< 50 %) — kept the last good data`);
        const changed = !prev || prev.hash !== next.hash || prev.n !== next.n;
        state.store = next; state.lastErr = '';
        if (changed && typeof o.onChange === 'function') { try { o.onChange(next, reason); } catch (e) { console.warn('gvTagApi onChange:', e.message); } }
        return next;
      } catch (err) {
        state.lastErr = String(err && err.message || err);
        console.warn('📦 GV stock API:', state.lastErr);
        return null;
      }
    })().finally(() => { state.running = null; });
    return state.running;
  }

  const everyMs = () => { const v = typeof o.everyMs === 'function' ? Number(o.everyMs()) : 0; return v > 0 ? v : 30 * 60e3; };
  const active = () => !!(state.store && Date.now() - state.store.at < everyMs() + MAX_LATE_MS);
  /** Called every minute: fetch again once the configured gap (Settings → GV stock API) has passed. */
  const tick = () => {
    if (!state.lastTryAt) return refresh('first');
    const gap = state.lastErr ? Math.min(everyMs(), 5 * 60e3) : everyMs();   // a failed read is retried after 5 min
    return Date.now() - state.lastTryAt >= gap ? refresh(`every ${Math.round(everyMs() / 60e3)} min`) : null;
  };

  const due = () => { if (!state.lastTryAt) return true; const gap = state.lastErr ? Math.min(everyMs(), 5 * 60e3) : everyMs(); return Date.now() - state.lastTryAt >= gap; };

  /* ---------- Google Visualization query subset ---------- */
  const KW = new Set(['select', 'where', 'group', 'by', 'order', 'limit', 'offset', 'label', 'format', 'options', 'pivot', 'and', 'or', 'not', 'is', 'null', 'contains', 'starts', 'ends', 'with', 'matches', 'like', 'asc', 'desc', 'true', 'false']);
  function tokenize(q) {
    const out = []; let i = 0;
    while (i < q.length) {
      const c = q[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === "'" || c === '"') {
        const j = q.indexOf(c, i + 1); if (j < 0) throw new Unsupported('open string');
        out.push({ t: 'str', v: q.slice(i + 1, j) }); i = j + 1; continue;
      }
      if (c === '`') { const j = q.indexOf('`', i + 1); if (j < 0) throw new Unsupported('open id'); out.push({ t: 'id', v: q.slice(i + 1, j) }); i = j + 1; continue; }
      if (/[0-9.]/.test(c)) { const m = /^\d+(\.\d+)?/.exec(q.slice(i)); if (!m) throw new Unsupported('num'); out.push({ t: 'num', v: Number(m[0]) }); i += m[0].length; continue; }
      if (/[A-Za-z_]/.test(c)) { const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(q.slice(i)); const w = m[0]; out.push(KW.has(w.toLowerCase()) ? { t: 'kw', v: w.toLowerCase() } : { t: 'id', v: w }); i += w.length; continue; }
      const two = q.slice(i, i + 2);
      if (two === '!=' || two === '<>' || two === '<=' || two === '>=') { out.push({ t: 'op', v: two === '<>' ? '!=' : two }); i += 2; continue; }
      if ('=<>'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
      if ('(),*'.includes(c)) { out.push({ t: c }); i++; continue; }
      throw new Unsupported(`char ${c}`);
    }
    return out;
  }
  function parse(q) {
    const tk = tokenize(q); let p = 0;
    const peek = () => tk[p], next = () => tk[p++];
    const isKw = (w) => peek() && peek().t === 'kw' && peek().v === w;
    const eatKw = (w) => { if (!isKw(w)) throw new Unsupported(`expected ${w}`); p++; };
    const expect = (t) => { if (!peek() || peek().t !== t) throw new Unsupported(`expected ${t}`); return next(); };
    const col = () => {
      const t = next(); if (!t || t.t !== 'id') throw new Unsupported('column');
      const L = t.v.toUpperCase();
      if (!/^[A-Z]{1,2}$/.test(L)) throw new Unsupported(`column ${L}`);
      return letterIdx(L);
    };
    // expression item: col | fn(col)
    const item = () => {
      const t = peek(); if (!t || t.t !== 'id') throw new Unsupported('item');
      const w = t.v.toLowerCase();
      if (tk[p + 1] && tk[p + 1].t === '(' && ['count', 'max', 'min', 'lower', 'upper'].includes(w)) {
        p += 2; const c = col(); expect(')');
        return { fn: w, c, agg: ['count', 'max', 'min'].includes(w) };
      }
      return { fn: '', c: col(), agg: false };
    };
    const ast = { select: null, where: null, group: null, order: null, limit: null, offset: 0, labels: new Map() };
    if (isKw('select')) {
      p++;
      if (peek() && peek().t === '*') { p++; ast.select = LETTERS.map((_, c) => ({ fn: '', c, agg: false })); }
      else ast.select = [item()];
      while (ast.select.length && peek() && peek().t === ',') { p++; ast.select.push(item()); }
    } else ast.select = LETTERS.map((_, c) => ({ fn: '', c, agg: false }));   // no select = the whole tab (A–H)
    const operand = () => {
      const t = peek();
      if (!t) throw new Unsupported('operand');
      if (t.t === 'str') { p++; return { lit: t.v }; }
      if (t.t === 'num' || t.t === 'kw') throw new Unsupported('literal type');
      const it = item(); if (it.agg) throw new Unsupported('agg in where'); return it;
    };
    const cmp = () => {
      if (peek() && peek().t === '(') { p++; const e = orE(); expect(')'); return e; }
      if (isKw('not')) { p++; const e = cmp(); return { not: e }; }
      const a = operand();
      const t = peek();
      if (t && t.t === 'op') { p++; const b = operand(); return { op: t.v, a, b }; }
      if (isKw('is')) { p++; let neg = false; if (isKw('not')) { p++; neg = true; } eatKw('null'); return { isnull: a, neg }; }
      if (isKw('contains')) { p++; return { op: 'contains', a, b: operand() }; }
      if (isKw('starts')) { p++; eatKw('with'); return { op: 'starts', a, b: operand() }; }
      if (isKw('ends')) { p++; eatKw('with'); return { op: 'ends', a, b: operand() }; }
      if (isKw('matches')) { p++; return { op: 'matches', a, b: operand() }; }
      if (isKw('like')) { p++; return { op: 'like', a, b: operand() }; }
      throw new Unsupported('condition');
    };
    const andE = () => { let e = cmp(); while (isKw('and')) { p++; e = { and: [e, cmp()] }; } return e; };
    const orE = () => { let e = andE(); while (isKw('or')) { p++; e = { or: [e, andE()] }; } return e; };
    if (isKw('where')) { p++; ast.where = orE(); }
    if (isKw('group')) { p++; eatKw('by'); ast.group = [col()]; while (peek() && peek().t === ',') { p++; ast.group.push(col()); } }
    if (isKw('pivot')) throw new Unsupported('pivot');
    if (isKw('order')) {
      p++; eatKw('by'); ast.order = [];
      do { if (ast.order.length) p++; const it = item(); let desc = false; if (isKw('asc')) p++; else if (isKw('desc')) { p++; desc = true; } ast.order.push({ it, desc }); } while (peek() && peek().t === ',');
    }
    if (isKw('limit')) { p++; ast.limit = expect('num').v; }
    if (isKw('offset')) { p++; ast.offset = expect('num').v; }
    if (isKw('label')) {
      p++;
      do { if (peek() && peek().t === ',') p++; const it = item(); const s = expect('str'); ast.labels.set(`${it.fn}|${it.c}`, s.v); } while (peek() && peek().t === ',');
    }
    if (p < tk.length) throw new Unsupported(`extra ${tk[p].t}:${tk[p].v}`);
    // grouped / aggregate validity
    const hasAgg = ast.select.some((x) => x.agg);
    if (ast.group || hasAgg) {
      const g = ast.group || [];
      for (const s of ast.select) if (!s.agg && !(s.fn === '' && g.includes(s.c))) throw new Unsupported('non-grouped column');
      for (const o2 of ast.order || []) if (!o2.it.agg && !(o2.it.fn === '' && g.includes(o2.it.c))) throw new Unsupported('order on non-grouped');
    }
    return ast;
  }
  const likeRe = (s) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.')}$`, 's');
  function compileWhere(e, colArr) {
    if (!e) return null;
    if (e.and) { const a = compileWhere(e.and[0], colArr), b = compileWhere(e.and[1], colArr); return (r) => a(r) && b(r); }
    if (e.or) { const a = compileWhere(e.or[0], colArr), b = compileWhere(e.or[1], colArr); return (r) => a(r) || b(r); }
    if (e.not) { const a = compileWhere(e.not, colArr); return (r) => !a(r); }
    const val = (x) => {
      if ('lit' in x) { const v = x.lit; return () => v; }
      const arr = colArr(x.c);
      if (x.fn === 'lower') return (r) => { const v = arr[r]; return v === '' ? null : v.toLowerCase(); };
      if (x.fn === 'upper') return (r) => { const v = arr[r]; return v === '' ? null : v.toUpperCase(); };
      return (r) => { const v = arr[r]; return v === '' ? null : v; };
    };
    if (e.isnull) { const a = val(e.isnull); return e.neg ? (r) => a(r) !== null : (r) => a(r) === null; }
    const a = val(e.a), b = val(e.b);
    let re = null;
    if (e.op === 'matches') { if (!('lit' in e.b)) throw new Unsupported('matches column'); try { re = new RegExp(`^(?:${e.b.lit})$`, 's'); } catch { throw new Unsupported('regex'); } }
    if (e.op === 'like') { if (!('lit' in e.b)) throw new Unsupported('like column'); re = likeRe(e.b.lit); }
    const f = {
      '=': (x, y) => x === y, '!=': (x, y) => x !== y, '<': (x, y) => x < y, '>': (x, y) => x > y, '<=': (x, y) => x <= y, '>=': (x, y) => x >= y,
      contains: (x, y) => x.includes(y), starts: (x, y) => x.startsWith(y), ends: (x, y) => x.endsWith(y),
      matches: (x) => re.test(x), like: (x) => re.test(x)
    }[e.op];
    if (!f) throw new Unsupported(`op ${e.op}`);
    return (r) => { const x = a(r), y = b(r); if (x === null || y === null) return false; return f(x, y); };
  }
  const cmpStr = (x, y) => (x === y ? 0 : x === null ? -1 : y === null ? 1 : x < y ? -1 : 1);

  function* runSteps(ast, opt) {
    const asText = !!(opt && opt.text);
    const st = state.store, n = st.n;
    const colArr = (c) => (c < 8 ? st.cols[c] : (st.empty || (st.empty = new Array(n).fill(''))));
    const w = compileWhere(ast.where, colArr);
    const sel = ast.select;
    const label = (it) => ast.labels.get(`${it.fn}|${it.c}`) ?? (it.fn ? (it.agg ? `${it.fn} ${headOf(it.c)}` : `${it.fn}(${headOf(it.c)})`) : headOf(it.c));
    const colsOut = sel.map((it) => ({ id: it.fn ? `${it.fn}-${idxLetter(it.c)}` : idxLetter(it.c), label: label(it), type: it.fn === 'count' ? 'number' : 'string' }));
    const cell = (v) => (v === null || v === '' ? null : { v });
    const plain = (it, r) => { const v = colArr(it.c)[r]; if (v === '') return null; return it.fn === 'lower' ? v.toLowerCase() : it.fn === 'upper' ? v.toUpperCase() : v; };
    let rows;
    const hasAgg = sel.some((x) => x.agg);
    if (ast.group || hasAgg) {
      const g = ast.group || [];
      const aggs = []; const aggKey = (it) => `${it.fn}|${it.c}`;
      for (const it of [...sel, ...(ast.order || []).map((o2) => o2.it)]) if (it.agg && !aggs.some((a) => aggKey(a) === aggKey(it))) aggs.push(it);
      const groups = new Map();
      for (let r = 0; r < n; r++) {
        if ((r & 4095) === 4095) yield;
        if (w && !w(r)) continue;
        const keyVals = g.map((c) => colArr(c)[r]);
        const k = keyVals.join('\u0001');
        let gr = groups.get(k);
        if (!gr) { gr = { keyVals, acc: aggs.map((a) => (a.fn === 'count' ? 0 : null)) }; groups.set(k, gr); }
        for (let i = 0; i < aggs.length; i++) {
          const v = colArr(aggs[i].c)[r]; if (v === '') continue;
          const fn = aggs[i].fn;
          if (fn === 'count') gr.acc[i]++;
          else if (fn === 'max') { if (gr.acc[i] === null || v > gr.acc[i]) gr.acc[i] = v; }
          else if (fn === 'min') { if (gr.acc[i] === null || v < gr.acc[i]) gr.acc[i] = v; }
        }
      }
      if (!g.length && !groups.size) groups.set('', { keyVals: [], acc: aggs.map((a) => (a.fn === 'count' ? 0 : null)) });
      const valOf = (gr, it) => (it.agg ? gr.acc[aggs.findIndex((a) => aggKey(a) === aggKey(it))] : (gr.keyVals[g.indexOf(it.c)] || null));
      let list = [...groups.values()];
      list.sort((a, b) => { for (let i = 0; i < g.length; i++) { const d = cmpStr(a.keyVals[i] || null, b.keyVals[i] || null); if (d) return d; } return 0; });
      if (ast.order) list.sort((a, b) => { for (const o2 of ast.order) { const x = valOf(a, o2.it), y = valOf(b, o2.it); const d = typeof x === 'number' ? x - y : cmpStr(x, y); if (d) return o2.desc ? -d : d; } return 0; });
      if (ast.offset) list = list.slice(ast.offset);
      if (ast.limit != null) list = list.slice(0, ast.limit);
      const cellsOf = (gr) => sel.map((it) => { const v = valOf(gr, it); return v === null ? null : { v }; });
      if (asText) return { cols: colsOut, rowsJson: yield* rowsJsonSteps(list.length, (i) => cellsOf(list[i])), parsedNumHeaders: 1 };
      rows = list.map((gr) => ({ c: cellsOf(gr) }));
    } else {
      let idx = [];
      for (let r = 0; r < n; r++) { if ((r & 8191) === 8191) yield; if (!w || w(r)) idx.push(r); }
      if (ast.order) idx.sort((a, b) => { for (const o2 of ast.order) { const d = cmpStr(plain(o2.it, a), plain(o2.it, b)); if (d) return o2.desc ? -d : d; } return a - b; });
      if (ast.offset) idx = idx.slice(ast.offset);
      if (ast.limit != null) idx = idx.slice(0, ast.limit);
      if (asText) return { cols: colsOut, rowsJson: yield* rowsJsonSteps(idx.length, (i) => sel.map((it) => cell(plain(it, idx[i])))), parsedNumHeaders: 1 };
      rows = idx.map((r) => ({ c: sel.map((it) => cell(plain(it, r))) }));
    }
    return { cols: colsOut, rows, parsedNumHeaders: 1 };
  }
  const run = (ast, opt) => drain(runSteps(ast, opt));

  /** Answer a Google gviz URL for the Tag Assignment tab from the API table, or null (→ Google). */
  function answer(url) { const m = matchUrl(url); if (!m) return null; return finish(m, () => run(m.ast, { text: true })); }
  /** 20 Dec — same answer, worked out in short slices so other requests are served in between (no long freeze). */
  async function answerAsync(url) {
    const m = matchUrl(url); if (!m) return null;
    let table, hash = '';
    try { table = await withLocalGate(() => { hash = state.store.hash; return drainAsync(runSteps(m.ast, { text: true })); }); }
    catch (err) { return fail(err, m.tq); }
    state.served++;
    return { status: 200, body: gvizBodyText(hash, table), local: true };
  }
  function fail(err, tq) {
    state.fallbacks++; state.lastFallback = `${err.message} · ${tq.slice(0, 120)}`;
    if (!(err instanceof Unsupported)) console.warn('📦 GV stock API query → Google:', err.message);
    return null;
  }
  function finish(m, work) {
    try { const table = work(); state.served++; return { status: 200, body: gvizBodyText(state.store.hash, table), local: true }; }
    catch (err) { return fail(err, m.tq); }
  }
  function matchUrl(url) {
    if (!active()) return null;
    let u; try { u = new URL(url); } catch { return null; }
    const tgt = typeof o.target === 'function' ? o.target() : null;
    if (!tgt || !tgt.id) return null;
    const id = (u.pathname.match(/\/d\/([A-Za-z0-9_-]+)/) || [])[1] || '';
    if (id !== tgt.id) return null;
    const sheet = u.searchParams.get('sheet') || '', gid = u.searchParams.get('gid') || '';
    if (!((sheet && sheet === tgt.tab) || (gid && tgt.gid && gid === tgt.gid))) return null;
    const tq = u.searchParams.get('tq') || '';
    const range = u.searchParams.get('range') || '';
    const hdr = u.searchParams.get('headers');
    try {
      if (range && !/^A1(:[A-Z]{1,3}\d*)?$/i.test(range)) throw new Unsupported(`range ${range}`);
      if (hdr != null && hdr !== '' && hdr !== '1') throw new Unsupported(`headers ${hdr}`);
      return { tq, ast: parse(tq) };   // rows are written as text, no row objects (see sheet-mirror.js rowsJsonOf)
    } catch (err) { return fail(err, tq); }
  }

  function status() {
    const s = state.store;
    return {
      enabled: enabled(), active: active(), refreshing: !!state.running, everyMin: Math.round(everyMs() / 60e3), rows: s ? s.n : 0, ageSec: s ? Math.round((Date.now() - s.at) / 1000) : null,
      fetchSec: s ? Math.round(s.ms / 1000) : null, served: state.served, toGoogle: state.fallbacks, lastToGoogle: state.lastFallback, error: state.lastErr
    };
  }
  const signature = () => (active() ? [String(state.store.n), state.store.hash] : null);

  return { refresh, tick, due, answer, answerAsync, active, status, signature, _parse: parse, _run: run, _runAsync: (ast, opt) => drainAsync(runSteps(ast, opt)), _state: state };
}

export { createGvTagApi };
