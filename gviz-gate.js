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
