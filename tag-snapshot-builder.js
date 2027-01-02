// Reuse the browser's canonical REPORT/EIR parsers without a browser, login or UI.
// Only trusted, local application scripts run in this context. Not a sandbox for user code.
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const names = ['config', 'util', 'data', 'model', 'store', 'gv', 'performance', 'dispatchPlanner', 'tagRequest'];
let scripts;
export async function buildTagSnapshot(settings, readSheet) {
  scripts ||= Promise.all(names.map(async (name) => new vm.Script(await readFile(new URL(`./${name}.js`, import.meta.url), 'utf8'), { filename: `${name}.js` })));
  const timers = new Set();
  const noop = () => {};
  const document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener: noop,
    createElement: () => ({ style: {}, setAttribute: noop, appendChild: noop }), head: { appendChild: noop },
    documentElement: { style: { setProperty: noop } } };
  const ctx = vm.createContext({ console, URL, URLSearchParams, AbortController, document,
    location: { pathname: '/tag-request', search: '', hash: '' }, navigator: {},
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    addEventListener: noop, removeEventListener: noop,
    setInterval: () => ({ unref: noop }), clearInterval: noop,
    setTimeout: (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; },
    clearTimeout: (t) => { clearTimeout(t); timers.delete(t); }
  });
  ctx.window = ctx;
  try {
    for (const script of await scripts) script.runInContext(ctx, { timeout: 10000 });
    const F = ctx.FF;
    F.config.apply(JSON.parse(JSON.stringify(settings)));
    // Same limited REPORT path used by the employee form: no GV Master/raw inventory preload.
    F.config.proxyPath = '/api/public/gviz';
    F.auth = { user: null, can: () => true };
    F.publicForm = { config: {} };
    const jobs = new Map(), errors = [];
    F.data.query = (sheet, tq, opts = {}) => {
      const cfg = F.config.sheetByName(sheet);
      const range = opts.range !== undefined ? opts.range : (cfg && cfg.range) || '';
      const params = new URLSearchParams({ id: F.config.sheetIdFor(cfg), tq: tq || '' });
      if (opts.gid || (cfg && cfg.gid)) params.set('gid', String(opts.gid || cfg.gid));
      else params.set('sheet', (cfg && cfg.tab) || sheet);
      if (range) params.set('range', range);
      if (opts.headers !== undefined) params.set('headers', String(opts.headers));
      const key = params.toString();
      if (!jobs.has(key)) { const pr = Promise.resolve().then(() => readPaged(params, readSheet, F.data.parseGviz)).catch((e) => { errors.push(e); throw e; }); jobs.set(key, pr); pr.then(() => jobs.delete(key), () => jobs.delete(key)); }
      return jobs.get(key);
    };
    const snapshot = await F.pages.tagRequest.buildSnapshot();
    // UI parsers tolerate failed sources; a nightly publication must not.
    if (errors.length) throw new Error(`Snapshot source failed: ${errors[0].message}`);
    return JSON.parse(JSON.stringify(snapshot));
  } finally { for (const t of timers) clearTimeout(t); }
}
// 20 Dec — a big sheet answer (one was ~22 MB of text, 66 MB to read) never fit next to the live server on the 512 MB plan, so
// the sync stopped every night. Queries that can be split are now read in pages of PAGE_ROWS result rows ("limit … offset …")
// and joined: the same rows in the same order, but each answer is a fraction of the size and is let go before the next.
export const PAGE_ROWS = 15000;
export function pageable(tq) {
  const q = String(tq || '').replace(/'[^']*'|"[^"]*"|`[^`]*`/g, "''");
  return !/\b(limit|offset|label|format|options|pivot)\b/i.test(q);   // an empty query (the whole tab) pages as "limit … offset …"
}
// The server reads the sheet as before (small answers and cached ones come whole) and answers "page: …" instead of the body
// when an answer is too big to read whole next to the live server; only then the query is read in pages.
/** A query the sync can ask for in smaller parts: a whole pageable query, or one of its own pages of more than 2000 rows. */
export function canShrink(tq) {
  const m = /(?:^|\s)limit (\d+)(?: offset \d+)?$/.exec(String(tq || ''));
  return m ? Number(m[1]) > 2000 && pageable(String(tq).slice(0, m.index)) : pageable(tq);
}
export async function readPaged(params, readSheet, appParse, pageRows = PAGE_ROWS) {
  const tq = params.get('tq') || '';
  try { return leanParseGviz(await readSheet(params), appParse); }
  catch (err) { if (!pageable(tq) || !/^page:/.test(String(err && err.message))) throw err; }
  const cells = new Map();
  let first = null, rows = [], warnings = [], offset = 0;
  for (let n = 0; n < 2000; n++) {
    const p = new URLSearchParams(params);
    p.set('tq', `${tq.trim()} limit ${pageRows}${offset ? ` offset ${offset}` : ''}`.trim());
    let body;
    try { body = await readSheet(p); }
    catch (err) { if (/^page:/.test(String(err && err.message)) && pageRows > 2000) { pageRows = Math.max(2000, Math.floor(pageRows / 2)); continue; } throw err; }
    const t = leanParseGviz(body, appParse, cells);
    body = null;
    if (!first) first = t;
    for (let i = 0; i < t.rows.length; i++) rows.push(t.rows[i]);
    if (t.warnings && t.warnings.length) warnings = warnings.concat(t.warnings);
    offset += t.rows.length;
    if (t.rows.length < pageRows) break;
  }
  return { ...first, rows, warnings };
}
// 19 Dec — the same table as the app's parseGviz, built for low memory (the nightly sync must fit next to the live server
// on the 512 MB plan): rows are parsed one at a time instead of the whole answer at once, and cells with the same value
// share one object (agent / TL / class names, dates and counts repeat across ~100k grouped rows). No app code changes a
// parsed cell (checked 19 Dec), so a shared cell reads the same. Anything that is not a plain "ok" answer goes to the
// app's own parser (errors, rate-limit pages, odd shapes).
export function leanParseGviz(text, appParse, sharedCells) {
  const t = String(text || '');
  const start = t.indexOf('{'), end = t.lastIndexOf('}');
  if (start < 0 || end < 0 || !/"status"\s*:\s*"ok"/.test(t.slice(start, start + 400))) return appParse(t);
  const body = t.slice(start, end + 1);
  const rowsAt = body.indexOf('"rows":[');
  let json, rows;
  try {
    if (rowsAt < 0) { json = JSON.parse(body); rows = (json.table && json.table.rows) || []; }
    else {
      const open = rowsAt + 7;
      const close = scanRows(body, open, (from, to) => { (rows ||= []).push(body.slice(from, to)); });
      if (close < 0) return appParse(t);
      json = JSON.parse(body.slice(0, open) + '[]' + body.slice(close + 1));
      rows ||= [];
    }
  } catch { return appParse(t); }
  if (!json || json.status !== 'ok') return appParse(t);
  const table = json.table || { cols: [], rows: [] };
  const cols = (table.cols || []).map((c) => ({ id: c.id, label: c.label || '', type: c.type || 'string', pattern: c.pattern || '' }));
  const cells = sharedCells || new Map();
  const shared = (cell) => {
    const v = cell.v, f = cell.f;
    if ((v !== null && typeof v === 'object') || (f !== undefined && f !== null && typeof f !== 'string')) return { v, f };
    const k = `${typeof v}\u0001${v}\u0001${f === undefined ? '\u0002' : f}`;
    let hit = cells.get(k);
    if (!hit) { hit = { v, f }; cells.set(k, hit); }
    return hit;
  };
  const out = new Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    let r = rows[i];
    if (typeof r === 'string') { r = JSON.parse(r); rows[i] = null; }
    const c = (r && r.c) || [];
    for (let j = 0; j < c.length; j++) c[j] = c[j] ? shared(c[j]) : null;
    out[i] = c;
  }
  return { cols, rows: out, headers: table.parsedNumHeaders || 0, warnings: json.warnings || [] };
}
// Calls row(from, to) for each top-level element of the JSON array whose "[" is at `open`; returns the index of its "]" (-1 if unbalanced).
export function scanRows(s, open, row) {
  let depth = 0, inStr = false, from = -1;
  for (let i = open + 1; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    if (inStr) { if (ch === 92) i++; else if (ch === 34) inStr = false; continue; }
    if (ch === 34) { inStr = true; continue; }
    if (ch === 123 || ch === 91) { if (depth === 0) from = i; depth++; }
    else if (ch === 125 || ch === 93) {
      if (depth === 0) return ch === 93 ? i : -1;
      depth--;
      if (depth === 0) row(from, i + 1);
    }
  }
  return -1;
}
