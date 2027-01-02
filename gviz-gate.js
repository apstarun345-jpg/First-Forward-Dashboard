// 🧠 How many Google Sheet reads may run at once, by server memory (Render free plan, 512 MB, guard restarts at 470 MB).
// v3.125.883 — 13 Dec 16:53 IST: four big reads (Tag Assignment ×2, EIR, GV Master) ran together at 463 MB and the guard
// restarted the server at 482 MB, because page (priority) reads skipped the memory limit. Near the line now only one
// read runs at a time, and priority reads only jump the queue instead of skipping it.
export function gvizLimitFor(rssMB, base = 4) {
  if (rssMB > 440) return 1;
  if (rssMB > 400) return Math.min(base, 2);
  if (rssMB > 375) return Math.min(base, 3);
  return base;
}
// 🧯 22 Dec — right after a start (06:06 UTC on 22 Dec), every open page reloaded at once and ~25 page reads went to Google
// together before the saved answers were back in memory: heap 91 → 180 MB, rss 486 MB → clean restart, and the pages got
// 503s. For the first 5 minutes at most 2 reads go to Google at a time; the pages retry their 503s by themselves.
export const GVIZ_BOOT_WINDOW_SEC = 300;
export function gvizBootLimitFor(uptimeSec, windowSec = GVIZ_BOOT_WINDOW_SEC) {
  return uptimeSec < windowSec ? 2 : Infinity;
}
export function gvizPriorityMayBypass(rssMB) {
  return rssMB <= 400;
}

// 🧱 16 Dec — big reads get their own gate. At 5:15 PM IST five 25,000-row page reads (EIR + GV Master) ran together and
// memory went to 470 MB (GC freed nothing) → two clean restarts; at 5:20 PM a GV Master full-tab read right after boot
// did the same. A big read = a whole tab, a plain select with no limit / group by, or a page of 10,000+ rows.
export function gvizIsHeavy(tq) {
  const q = String(tq || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!q) return true;   // full tab
  const m = q.match(/\blimit (\d+)/);
  if (m) return Number(m[1]) >= 10000;
  if (/\bgroup by\b/.test(q) || /\b(count|sum|max|min|avg)\(/.test(q)) return false;   // aggregates come back small
  return true;   // plain select with no limit → every matching row
}
// 🧯 24 Dec — a whole-tab read (no query at all) is the biggest answer Google sends (tens of MB as text, then as objects).
// At 7:19 AM IST two of them (a gid tab and GV Master) ran together with three page reads and memory went to 500 MB →
// clean restart. Whole-tab reads now go one at a time, whatever the memory.
export function gvizIsFullTab(tq) { return !String(tq || '').trim(); }
export const GVIZ_FULL_TAB_LIMIT = 1;
// Above 400 MB only one big read at a time, two below (calm baseline ~350–400 MB, the guard restarts at 470 MB).
// 17 Dec — while an EIR / StockDataa copy is being built, one big read at a time whatever the memory (see below).
export function gvizHeavyLimitFor(rssMB, copyBuilding = false) {
  if (copyBuilding) return 1;
  return rssMB > 400 ? 1 : 2;
}

// 🧯 17 Dec — after the 11:28 AM IST deploy the StockDataa copy started at ~375 MB, then page reads (EIR month counts,
// Tag Assignment groups, two at a time) took memory past the copy's give-up line within 20 s and the copy was let go
// (EIR the same at 11:41). Without the copies every EIR / StockDataa page read goes to Google, which keeps memory high,
// which keeps the copies from finishing. While a copy is being built and memory is at or above the line where a copy may
// start, other Google reads now go one at a time; below that line two. No copy running → no extra limit.
export function gvizCopyLimitFor(rssMB, copyBuilding, startMB = 380) {
  if (!copyBuilding) return Infinity;
  return rssMB >= startMB ? 1 : 2;
}

// 🧯 17 Dec — a copy that stopped only because memory was high said nothing about the sheet, yet it waited 1 h, then 2 h,
// 4 h … like a real failure. Now a memory stop tries again in 15 min (up to 6 times in a row); any other failure keeps the
// growing wait (1, 2, 4 … 12 h). A good copy clears the record (server.js).
export const MIRROR_MEMORY_RETRY_MS = 15 * 60e3;
export const MIRROR_MEMORY_RETRIES = 6;
export function mirrorRetryPlan(error, prev, now = Date.now()) {
  const n = (prev && prev.n) || 0, memN = (prev && prev.memN) || 0;
  if (/memory/i.test(String(error || '')) && memN < MIRROR_MEMORY_RETRIES) {
    return { n, memN: memN + 1, until: now + MIRROR_MEMORY_RETRY_MS, why: 'memory' };
  }
  const n2 = n + 1, hours = Math.min(12, 2 ** (n2 - 1));
  return { n: n2, memN, until: now + hours * 3600e3, hours, why: 'error' };
}

// 🧮 17 Dec — a memory budget for Google reads, instead of more fixed lines. Each read is priced by what it asks for (rows ×
// columns ≈ 56 bytes a cell while the reply is held, parsed and packed), and reads only start while the reads already running
// plus this one fit under the room left below 430 MB (410 MB while a copy is being built). With nothing running, one read
// always goes, so a big read is never stuck. In a 25 min local test of 9,400 random big reads, two big reads that started
// together lifted memory by 61 MB in 10 s and reached 458 MB; priced this way they wait for each other.
export const GVIZ_BUDGET_TOP_MB = 430;
export const GVIZ_BUDGET_TOP_COPY_MB = 410;
const BYTES_PER_CELL = 56;
// 17 Dec (later) — the price above guessed 30 columns for "select *", but EIR has ~78, so an EIR page really cost about
// twice its price, and four priced-to-fit reads right after a restart took memory from 170 to 529 MB in 10 s (local test,
// 1.9x today's data). Each tab's real shape is now learned from its own answers (columns, and text bytes per cell), and a
// read is priced at 5x the text it will bring (measured 4.7-4.8x: the text, the parsed rows and the packed answer at once).
// Until a tab has answered once, "select *" is priced as 80 columns.
export const GVIZ_PEAK_PER_TEXT_BYTE = 5;
export const GVIZ_UNKNOWN_STAR_COLS = 80;
// A grouped read is small when it groups by a few columns, but one that groups by many (e.g. date + agent + class …)
// can come back with almost a row per tag: 6+ selected columns are priced like a plain read. And a read the server has
// done before is priced at least at 5x the text it brought last time (`seenBytes`; for a grouped read, at exactly that).
export function gvizReadCostMB(tq, shape, seenBytes = 0) {
  const seen = seenBytes > 0 ? Math.round((seenBytes * GVIZ_PEAK_PER_TEXT_BYTE) / 1048576) : 0;
  const grouped = /\bgroup by\b|\b(count|sum|max|min|avg)\(/i.test(String(tq || ''));
  if (grouped && seenBytes > 0) return Math.max(1, seen);   // a grouped answer's size is only known once seen
  return Math.max(gvizReadCostFresh(tq, shape), seen, 1);
}
function gvizReadCostFresh(tq, shape) {
  const q = String(tq || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const sel = q.match(/^select (.+?)(?= where | group by | pivot | order by | limit | offset | label | format | options |$)/);
  let grouped = false;
  if (q && (/\bgroup by\b/.test(q) || /\b(count|sum|max|min|avg)\(/.test(q))) {
    const n = sel ? sel[1].split(',').length : 1;
    if (n < 6) return 1;   // aggregates by a few columns come back small
    grouped = true;        // … by many: up to a row per tag (EIR, ~170k rows at double today's data)
  }
  const m = q.match(/\blimit (\d+)/);
  const rows = m ? Math.min(Number(m[1]), 60000) : (grouped ? 200000 : 60000);
  const star = !q || !sel || sel[1].trim() === '*';
  const cols = star ? (shape && shape.cols > 0 ? shape.cols : GVIZ_UNKNOWN_STAR_COLS) : Math.max(1, sel[1].split(',').length);
  const perCell = shape && shape.bpc > 0 ? Math.max(24, shape.bpc * GVIZ_PEAK_PER_TEXT_BYTE) : BYTES_PER_CELL;
  return Math.max(1, Math.round((rows * cols * perCell) / 1048576));
}
/** Columns and text bytes per cell of one gviz answer, counted without parsing it (null when it has no rows). */
export function gvizShapeOf(body) {
  const text = String(body || '');
  const c0 = text.indexOf('"cols":['); if (c0 < 0) return null;
  const r0 = text.indexOf('"rows":[', c0); if (r0 < 0) return null;
  const head = text.slice(c0, r0);   // only the column list (searching past it would scan the whole answer)
  let cols = 0; for (let i = head.indexOf('"id":'); i >= 0; i = head.indexOf('"id":', i + 5)) cols++;
  // 19 Dec — rows are counted in the first 256 KB only and the rest is estimated: counting every row of a 20 MB answer took
  // ~35 ms here (several hundred ms on the live server) on the main thread, for a price that only needs to be close.
  const span = Math.min(text.length, r0 + 262144);
  const sample = text.slice(r0, span);
  let rows = 0; for (let i = sample.indexOf('{"c":['); i >= 0; i = sample.indexOf('{"c":[', i + 6)) rows++;
  if (!cols || rows < 50) return null;   // too small to say anything
  const bpr = (span - r0) / rows;          // text bytes per row in the sample
  const total = span >= text.length ? rows : Math.max(rows, Math.round((text.length - r0) / bpr));
  return { cols, rows: total, bpc: bpr / cols };
}
export function gvizBudgetFor(rssMB, copyBuilding = false, top = GVIZ_BUDGET_TOP_MB) {
  return Math.max(0, (copyBuilding ? top - (GVIZ_BUDGET_TOP_MB - GVIZ_BUDGET_TOP_COPY_MB) : top) - rssMB);
}
/** May a read of `cost` MB start now? `running` = reads in flight, `inFlightMB` = their summed cost. */
export function gvizBudgetFits(cost, running, inFlightMB, rssMB, copyBuilding = false, top = GVIZ_BUDGET_TOP_MB) {
  if (running === 0) return true;
  return inFlightMB + cost <= gvizBudgetFor(rssMB, copyBuilding, top);
}
