// v3.125.987 — whole sheet tabs in the memory of the admin's own copy of the site (a Mac), so its pages never wait for Google.
// The rows come from Google's own query answers: every column, with Google's types, so an answer from here has the same values.
// The table is also kept on the Mac's disk and is there right after a start. A changed sheet is read again behind the open pages.
//   • answer(url)          → from the table as it is (pages: at once, at most a few minutes old while a new version is being read)
//   • answer(url, true)    → only when the table is up to date (indexes and saved reports are never built from an older one)
import fs from 'node:fs';
import path from 'node:path';
import v8 from 'node:v8';
import { createEngine, parse, shapeOf, normCell, withLocalGate, gvizBodyText, letterIdx, idxLetter } from './sheet-mirror.js';

const KNOWN = new Set(['string', 'number', 'boolean', 'date', 'datetime', 'timeofday']);
/** Google cell → the value kept in the table (dates as YYYY-MM-DD; times keep Google's own form). */
export function cellValue(c, type) {
  if (!c || c.v === null || c.v === undefined || c.v === '') return null;
  if (type === 'date') { const m = /^Date\((\d+),(\d+),(\d+)/.exec(c.v); return m ? `${m[1].padStart(4, '0')}-${String(Number(m[2]) + 1).padStart(2, '0')}-${m[3].padStart(2, '0')}` : null; }
  if (type === 'datetime' || type === 'timeofday') return JSON.stringify(c.f === undefined ? { v: c.v } : { v: c.v, f: c.f });
  return c.v;
}
const MAPS = new WeakMap();   // value list → value → number (kept, so new rows do not index the whole list again)
function column(type, label, from) {
  const dict = from ? from.dict : [null]; let map = MAPS.get(dict);
  if (!map) { map = new Map(); for (let i = 1; i < dict.length; i++) map.set(dict[i], i); MAPS.set(dict, map); }
  return { type, label: label || '', dict, map };
}
/** Same values? Worked out in slices, so nobody waits for it. '' = same. Groups may come in another order. */
async function differs(g, l, grouped) {
  if ((g.cols || []).length !== l.cols.length) return `columns ${(g.cols || []).length} / ${l.cols.length}`;
  const a = g.rows || [], b = l.rows || []; if (a.length !== b.length) return `rows ${a.length} / ${b.length}`;
  const types = l.cols.map((c) => c.type), line = (x) => (x.c || []).map((c, i) => normCell(c, types[i])).join('\u0001');
  if (grouped) {
    const left = new Map();
    for (let i = 0; i < a.length; i++) { const k = line(a[i]); left.set(k, (left.get(k) || 0) + 1); if ((i & 511) === 511) await tick(); }
    for (let i = 0; i < b.length; i++) { const k = line(b[i]), n = left.get(k); if (!n) return `row differs: ${k.slice(0, 80)}`; left.set(k, n - 1); if ((i & 511) === 511) await tick(); }
    return '';
  }
  for (let i = 0; i < a.length; i++) { const x = line(a[i]), y = line(b[i]); if (x !== y) return `row ${i + 1}: ${x.slice(0, 80)} / ${y.slice(0, 80)}`; if ((i & 511) === 511) await tick(); }
  return '';
}
const codeOf = (k, v) => { if (v === null) return 0; let c = k.map.get(v); if (c === undefined) { c = k.dict.length; k.dict.push(v); k.map.set(v, c); } return c; };
const tick = () => new Promise((r) => setImmediate(r));

/** opts: { name, dir, target() → {id, tab, gid} | null, read(tq) → Promise<gviz table>, sig() → version string ('' = not known) or
 *  null for a tab that only grows (its end is read again every tailMs), pageRows, tailMs, fullMs, log, busy() } */
export function createLiveMirror(opts) {
  const o = { pageRows: 5000, tail: 300, tailMs: 45e3, retryMs: 2e3, waitMs: 5 * 60e3, waitTailMs: 20e3, waitStepMs: 500, settleMs: 60e3, fullMs: 60 * 60e3, maxAgeMs: 4 * 3600e3, log: (m) => console.log(m), ...opts };
  const file = path.join(o.dir, `live-${o.name.replace(/[^A-Za-z0-9]+/g, '-')}.bin`), shapeFile = `${file}.checked.json`;
  const st = { table: null, engine: null, sig: '', at: 0, tailAt: 0, ms: 0, working: null, err: '', failUntil: 0, served: 0, toGoogle: 0, last: '', checked: {}, queue: [], checking: false, savedAt: 0, dirty: false };
  try { st.checked = JSON.parse(fs.readFileSync(shapeFile, 'utf8')) || {}; } catch { /* first time */ }
  const grows = !o.sig;
  const tgKey = () => { const t = o.target(); return t && t.id ? `${t.id}|${t.tab}` : ''; };
  const upToDate = () => !!st.engine && (grows ? Date.now() - st.tailAt < o.tailMs * 2.5 : !!o.sig() && o.sig() === st.sig);
  function use(table, more) { st.table = table; st.engine = createEngine(table); Object.assign(st, more); st.err = ''; }

  /** One part of the sheet; a part that fails is asked for again, the others are kept. */
  async function part(q) { for (let i = 0; ; i++) { try { return await o.read(q); } catch (e) { if (i >= 2) throw e; await new Promise((r) => setTimeout(r, o.retryMs * (i + 1))); } } }
  let kept = null;   // parts of a reading that stopped half-way (the Mac went to sleep): the next try goes on from there
  async function full(reason) {
    const t0 = Date.now(), key = tgKey(), sig = grows ? '' : o.sig();
    if (!kept || grows || kept.key !== key || kept.sig !== sig || t0 - kept.at > 30 * 60e3) kept = { key, sig, at: t0, parts: new Map() };
    const bag = kept, take = async (at) => { if (bag.parts.has(at)) return bag.parts.get(at); const t = await part(`select * limit ${o.pageRows} offset ${at}`); if (!grows) bag.parts.set(at, t); return t; };
    const pages = []; let width = 0, meta = null;
    for (let at = 0, end = false; !end;) {
      const batch = await Promise.all([0, 1, 2].map((i) => take(at + i * o.pageRows)));
      for (const t of batch) {
        if (end) { if ((t.rows || []).length) throw new Error('rows moved while reading'); continue; }
        if (!meta) { meta = (t.cols || []).map((c) => ({ id: String(c.id || '').toUpperCase(), type: c.type, label: c.label || '' })); width = meta.length; if (!width) throw new Error('no columns'); }
        if ((t.rows || []).length && (t.cols || []).some((c, i) => meta[i] && c.type !== meta[i].type)) throw new Error('column types changed while reading');
        pages.push(t); if ((t.rows || []).length < o.pageRows) end = true;
      }
      at += 3 * o.pageRows;
    }
    const n = pages.reduce((a, t) => a + (t.rows || []).length, 0); if (!n) throw new Error('no rows');
    const ks = meta.map((m) => ({ ...column(m.type, m.label), codes: new Uint32Array(n) }));
    let r = 0;
    for (const t of pages) { for (const row of t.rows || []) { const c = row.c || []; for (let i = 0; i < width; i++) ks[i].codes[r] = codeOf(ks[i], cellValue(c[i], ks[i].type)); r++; if ((r & 1023) === 0) await tick(); } }
    const cols = {}; meta.forEach((m, i) => { if (/^[A-Z]{1,3}$/.test(m.id) && KNOWN.has(m.type)) cols[letterIdx(m.id)] = { type: m.type, label: m.label, dict: ks[i].dict, codes: ks[i].codes }; });
    kept = null; if (key !== tgKey()) throw new Error('the sheet setting changed while reading');
    use({ n, cols, headers: 1, all: meta.map((m) => m.id) }, { sig, at: Date.now(), tailAt: Date.now(), ms: Date.now() - t0, dirty: true, quick: 0 });
    o.log(`🖥️ ${o.name}: ${n} rows · ${Object.keys(cols).length} columns in memory · ${Math.round(st.ms / 1000)} s · ${reason}`);
    await save();
  }
  /** A growing tab: its last rows again, with everything that came after them. */
  async function tail() {
    const T = st.table, from = Math.max(0, T.n - o.tail), t = await o.read(`select * offset ${from}`), rows = t.rows || [];
    if (rows.length < T.n - from) return full('rows were removed');
    const ids = (t.cols || []).map((c) => String(c.id || '').toUpperCase()); if (ids.join() !== T.all.join()) return full('columns changed');
    const idx = ids.map((id, i) => [i, T.cols[letterIdx(id)]]).filter((x) => x[1]);
    if (idx.some(([i, k]) => t.cols[i].type !== k.type)) return full('column types changed');
    let same = rows.length === T.n - from;
    if (same) same = rows.every((row, r) => idx.every(([i, k]) => cellValue((row.c || [])[i], k.type) === k.dict[k.codes[from + r]]));
    if (same) { st.tailAt = Date.now(); return; }
    const n = from + rows.length, cols = {};
    for (const [i, k] of idx) {
      const w = column(k.type, k.label, { dict: k.dict }), codes = new Uint32Array(n); codes.set(k.codes.subarray(0, from));
      for (let r = 0; r < rows.length; r++) codes[from + r] = codeOf(w, cellValue((rows[r].c || [])[i], k.type));
      cols[letterIdx(ids[i])] = { type: k.type, label: k.label, dict: w.dict, codes }; await tick();
    }
    use({ n, cols, headers: 1, all: T.all }, { tailAt: Date.now(), dirty: true });
  }
  /** A daily tab got new rows: only its end is read, and the table goes on from the old one (rows taken away at the top are taken
   *  away here too). false = the old rows are not found again in the same order → the whole tab is read. */
  async function append() {
    const T = st.table, sig = o.sig(), key = tgKey(), enc = (t) => { const ids = (t.cols || []).map((c) => String(c.id || '').toUpperCase()); if (ids.join() !== T.all.join()) return null; const idx = ids.map((id, i) => [i, T.cols[letterIdx(id)]]).filter((x) => x[1]); return idx.some(([i, k]) => t.cols[i].type !== k.type) ? null : { ids, idx, rows: t.rows || [] }; };
    const same = (E, r, old) => old >= 0 && old < T.n && E.idx.every(([i, k]) => cellValue((E.rows[r].c || [])[i], k.type) === k.dict[k.codes[old]]);
    if (T.n < 1000) return false; const back = Math.min(T.n - 200, o.pageRows - 500 > 1000 ? o.pageRows - 500 : 1000), from = T.n - back, spots = [0, 0.25, 0.5, 0.75].map((p) => Math.floor(from * p));
    // all questions at once: Google needs up to a minute for each on this workbook
    const [end0, ...looks] = await Promise.all([part(`select * offset ${from}`), ...spots.map((at) => part(`select * limit 40 offset ${at}`))]), E = enc(end0); if (!E || E.rows.length < 60) return false;
    // where does the old end (40 rows in a row) stand now? The first place from the end counts.
    let end = -1; for (let r = Math.min(E.rows.length, back) - 1; r >= 39 && end < 0; r--) { if (!same(E, r, T.n - 1)) continue; let ok = true; for (let i = 1; i < 40 && ok; i++) ok = same(E, r - i, T.n - 1 - i); if (ok) end = r; }
    if (end < 0) return false; const cut = T.n - 1 - (from + end); if (cut < 0) return false;
    for (const [j, at] of spots.entries()) { const P = enc(looks[j]); if (!P || P.rows.length < 40 || !P.rows.every((_, i) => same(P, i, at + i + cut))) return false; }
    const keep = T.n - cut, more = E.rows.slice(end + 1), n = keep + more.length, cols = {};
    for (const [i, k] of E.idx) { const w = column(k.type, k.label, { dict: k.dict }), codes = new Uint32Array(n); codes.set(k.codes.subarray(cut)); for (let r = 0; r < more.length; r++) codes[keep + r] = codeOf(w, cellValue((more[r].c || [])[i], k.type)); cols[letterIdx(E.ids[i])] = { type: k.type, label: k.label, dict: w.dict, codes }; await tick(); }
    if (o.sig() !== sig || tgKey() !== key) return false;
    use({ n, cols, headers: 1, all: T.all }, { sig, tailAt: Date.now(), dirty: true, quick: Date.now() }); o.log(`🖥️ ${o.name}: ${more.length} new rows added (${n} rows${cut ? `, ${cut} old ones gone` : ''}); the whole tab is read again behind it`); await save(); return true;
  }
  async function save() {
    if (!st.table || !st.dirty) return;
    try { const buf = v8.serialize({ v: 1, key: tgKey(), sig: st.sig, at: st.at, quick: st.quick || 0, table: st.table }); await fs.promises.mkdir(o.dir, { recursive: true }); await fs.promises.writeFile(`${file}.tmp`, buf, { mode: 0o600 }); await fs.promises.rename(`${file}.tmp`, file); st.dirty = false; st.savedAt = Date.now(); }
    catch (e) { o.log(`🖥️ ${o.name}: not saved to disk: ${String(e.message || e).slice(0, 100)}`); }
  }
  /** The table of the last run, right after a start. */
  function load() {
    try {
      if (st.table || !fs.existsSync(file)) return false;
      const j = v8.deserialize(fs.readFileSync(file)); if (!j || j.v !== 1 || !j.table || j.key !== tgKey()) return false;
      use(j.table, { sig: j.sig || '', at: j.at || 0, tailAt: 0, quick: j.quick || 0 });
      o.log(`🖥️ ${o.name}: ${j.table.n} rows from this Mac's disk (${Math.round((Date.now() - st.at) / 60e3)} min old)`); return true;
    } catch (e) { o.log(`🖥️ ${o.name}: disk copy not used: ${String(e.message || e).slice(0, 100)}`); return false; }
  }
  /** Called every few seconds; does one step of work when something is due. */
  function step() {
    if (st.working || Date.now() < st.failUntil || !tgKey()) return st.working;
    let job = null;
    if (!grows && !o.sig()) return null;                              // version not known yet
    if (!st.table) job = () => full('first time');
    else if (grows) { const late = Date.now() - st.tailAt > o.tailMs; if (Date.now() - st.at > o.fullMs && !(late && Date.now() - st.tailAt > 5 * 60e3)) job = () => full('hourly'); else if (late) job = tail; }   // after a pause the new rows first, the hourly reading behind them
    else if (o.sig() !== st.sig) job = async () => { if (st.triedSig !== o.sig()) { const s = o.sig(); if (await append()) return; st.triedSig = s; } await full('the sheet changed'); };
    else if (st.quick && Date.now() - st.quick > o.settleMs) job = () => full('after the new rows');
    else if (Date.now() - st.at > o.maxAgeMs) job = () => full('older than 4 hours');   // changes that leave the row count alone
    if (!job && st.dirty && Date.now() - st.savedAt > 10 * 60e3) job = save;
    if (!job) return null;
    st.working = job().then(() => { st.fails = 0; }, (e) => { st.err = String((e && e.message) || e).slice(0, 160); st.fails = (st.fails || 0) + 1; st.failUntil = Date.now() + Math.min(5 * 60e3, 20e3 * st.fails); if (st.fails < 3 || st.fails % 10 === 0) o.log(`🖥️ ${o.name}: ${st.err}`); }).finally(() => { st.working = null; });
    return st.working;
  }
  /** The Mac is awake again: no waiting after earlier failures. */
  const nudge = () => { st.failUntil = 0; st.fails = 0; };
  function match(url) {
    let u; try { u = new URL(url); } catch { return null; }
    const tg = o.target(); if (!tg || !tg.id || (u.pathname.match(/\/d\/([A-Za-z0-9_-]+)/) || [])[1] !== tg.id) return null;
    const sheet = u.searchParams.get('sheet') || '', gid = u.searchParams.get('gid') || '';
    if (!((sheet && sheet === tg.tab) || (gid && tg.gid && gid === tg.gid))) return null;
    const range = u.searchParams.get('range') || '', hdr = u.searchParams.get('headers');
    if ((range && !/^A1(:[A-Z]{1,3})?$/i.test(range)) || (hdr && hdr !== '1')) return null;
    return { tq: (u.searchParams.get('tq') || '').trim() || 'select *' };
  }
  function prep(m) {
    const all = st.table.all; let q = m.tq;
    if (/^select\s+\*/i.test(q)) { if (all.some((id) => !st.table.cols[letterIdx(id)])) throw new Error('a column of another kind'); q = q.replace(/^select\s+\*/i, `select ${all.join(', ')}`); }
    return parse(q);
  }
  async function answer(url, strict) {
    const m = st.engine ? match(url) : null; if (!m) return null;
    // Behind the pages: while the new version of this tab is on its way, wait for it. Asking Google as well only holds the reading up.
    if (strict && !upToDate() && st.checked[shapeOf(m.tq)] !== 'bad' && st.working) { const end = Date.now() + (grows ? o.waitTailMs : o.waitMs); while (!upToDate() && Date.now() < end && st.working) await new Promise((ok) => { const t = setTimeout(ok, o.waitStepMs); if (t.unref) t.unref(); }); }
    if (strict && !upToDate()) return null;
    const shape = shapeOf(m.tq), mark = st.checked[shape]; if (mark === 'bad') return null;
    try {
      const ast = prep(m), eng = st.engine, sig = `l${st.at}-${st.table.n}`;
      const table = await withLocalGate(() => eng.runAsync(ast, { text: true }));
      st.served++; if (mark !== 'ok' && st.queue.length < 40 && !st.queue.some((x) => x.shape === shape)) st.queue.push({ shape, m, tries: 0 });
      return { status: 200, body: gvizBodyText(sig, table), local: true };
    } catch (e) { st.toGoogle++; st.last = `${String(e.message || e).slice(0, 80)} · ${m.tq.slice(0, 100)}`; return null; }
  }
  /** Each kind of question is compared once with Google's own answer, behind the page. A kind that differs goes to Google from then on. */
  async function check() {
    if (st.checking || st.working || !st.queue.length || !upToDate() || (o.busy && o.busy())) return;
    st.checking = true; const job = st.queue.shift();
    try {
      const plan = prep(job.m), plain = !plan.where && !plan.group && !plan.order && !plan.select.some((x) => x.agg || x.fn);
      if (plain) { st.checked[job.shape] = 'ok'; return; }   // only columns as they were read: nothing to compare
      const same = async () => differs(g, await st.engine.runAsync(plan), !!(plan.group || plan.select.some((x) => x.agg)));
      if (grows) await tail();
      const g = await o.read(job.m.tq); let why = await same();
      if (why && grows) { await tail(); why = await same(); }
      if (!why) st.checked[job.shape] = 'ok';
      else if (++job.tries >= 3) { st.checked[job.shape] = 'bad'; o.log(`🖥️ ${o.name}: this question goes to Google (${why}): ${job.shape.slice(0, 120)}`); }
      else st.queue.push(job);
      if (st.checked[job.shape]) fs.writeFileSync(shapeFile, JSON.stringify(st.checked));
    } catch { if (++job.tries < 5) st.queue.push(job); } finally { st.checking = false; }
  }
  const status = () => ({ ready: !!st.engine, upToDate: upToDate(), rows: st.table ? st.table.n : 0, columns: st.table ? Object.keys(st.table.cols).length : 0, readAt: st.at ? new Date(st.at).toISOString() : '', readSec: Math.round(st.ms / 1000), working: !!st.working, served: st.served, toGoogle: st.toGoogle, lastToGoogle: st.last, checked: Object.values(st.checked).filter((v) => v === 'ok').length, different: Object.values(st.checked).filter((v) => v === 'bad').length, waiting: st.queue.length, error: st.err });
  return { name: o.name, nudge, stamp: () => (st.engine ? `${st.sig}/${st.table.n}` : ''), answer, step, check, load, save, status, ready: () => !!st.engine, letters: () => (st.table ? Object.keys(st.table.cols).map((c) => idxLetter(Number(c))) : []) };
}
