// 🧯 16 Dec — which recent server starts were crashes of the same build, and which were deploys of a new one.
// The crash-loop breaker (bootTimes) counts every start. On 16 Dec there were 11 deploys before 12:30 PM IST, so it
// went into its 20-min safe mode after deploys alone, and the EIR / StockDataa copies (which wait while safe mode is
// on) could not start in the short gaps between deploys. This keeps a second list with the build of each start, so a
// job can tell a real crash loop (3+ starts of the SAME build in 30 min) from a run of deploys.
export const BOOT_WINDOW_MS = 30 * 60e3;
export const BOOT_RUNS_KEEP = 6;

/**
 * @param {Array<{t:number,b:string}>|undefined} runs saved list (settings.bootRuns)
 * @param {number} now
 * @param {string} build commit or version of this start
 * @returns {{ runs: Array<{t:number,b:string}>, starts: number, sameBuild: number }}
 */
export function recordStart(runs, now, build) {
  const b = String(build || '');
  const list = (Array.isArray(runs) ? runs : [])
    .filter((r) => r && typeof r === 'object' && Number.isFinite(r.t) && now - r.t >= 0 && now - r.t < BOOT_WINDOW_MS)
    .map((r) => ({ t: r.t, b: String(r.b || '') }));
  list.push({ t: now, b });
  const kept = list.slice(-BOOT_RUNS_KEEP);
  return { runs: kept, starts: kept.length, sameBuild: kept.filter((r) => r.b === b).length };
}
