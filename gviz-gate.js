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
export function gvizHeavyLimitFor(rssMB) {
  return rssMB > 400 ? 1 : 2;
}
