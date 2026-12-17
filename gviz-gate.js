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
export function gvizReadCostMB(tq) {
  const q = String(tq || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (q && (/\bgroup by\b/.test(q) || /\b(count|sum|max|min|avg)\(/.test(q))) return 1;   // aggregates come back small
  const m = q.match(/\blimit (\d+)/);
  const rows = m ? Math.min(Number(m[1]), 60000) : 60000;
  const sel = q.match(/^select (.+?)(?= where | order by | limit | offset | label | format | options |$)/);
  const cols = !q || !sel || sel[1].trim() === '*' ? 30 : Math.max(1, sel[1].split(',').length);
  return Math.max(1, Math.round((rows * cols * BYTES_PER_CELL) / 1048576));
}
export function gvizBudgetFor(rssMB, copyBuilding = false) {
  return Math.max(0, (copyBuilding ? GVIZ_BUDGET_TOP_COPY_MB : GVIZ_BUDGET_TOP_MB) - rssMB);
}
/** May a read of `cost` MB start now? `running` = reads in flight, `inFlightMB` = their summed cost. */
export function gvizBudgetFits(cost, running, inFlightMB, rssMB, copyBuilding = false) {
  if (running === 0) return true;
  return inFlightMB + cost <= gvizBudgetFor(rssMB, copyBuilding);
}
