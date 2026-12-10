// 🐕 Off-loop watchdog (v3.125.825). A worker thread keeps its own clock, so it still runs while the main thread is frozen
// (09:57–10:02 on 10 Dec: 274 s freeze at the 512 MB limit — login sat on "Authenticating…"). If the main thread has not
// ticked for 60 s and memory is at the limit (or it has not ticked for 120 s), the process is killed so Render restarts it
// in ~30 s instead of the site staying dead for minutes. Data is in durable storage; nothing is lost that a freeze would not lose.
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import fs from 'node:fs';

// v3.125.833 — the 120 s 'any stall' rule killed healthy servers on the 0.15-CPU plan (boot work is slow, and a paused
//   container looks frozen when it resumes): 6 restarts in 22 min on 10 Dec. Now: never in the first 5 min, a stall must be
//   seen on two checks in a row, and only kill at the memory limit (or a 10-minute freeze).
const STALL_MEM_MS = 60e3, STALL_ANY_MS = 600e3, MEM_MB = 470, BOOT_GRACE_MS = 300e3;

export function startWatchdog() {
  if (!isMainThread || process.env.WATCHDOG === '0') return null;
  try {
    const sab = new SharedArrayBuffer(8);
    const beat = new Float64Array(sab);
    beat[0] = Date.now();
    const t = setInterval(() => { beat[0] = Date.now(); }, 1000);
    t.unref();
    const w = new Worker(new URL(import.meta.url), { workerData: { sab }, resourceLimits: { maxOldGenerationSizeMb: 16 } });
    w.unref();
    w.on('error', () => { /* watchdog is optional */ });
    return w;
  } catch { return null; }
}

if (!isMainThread && workerData && workerData.sab) {
  const beat = new Float64Array(workerData.sab), born = Date.now();
  let seen = 0;
  setInterval(() => {
    const stall = Date.now() - beat[0];
    if (stall < STALL_MEM_MS || Date.now() - born < BOOT_GRACE_MS) { seen = 0; return; }
    if (++seen < 2) return;   // confirm on the next check: after a container pause the main thread ticks again at once
    const rss = Math.round(process.memoryUsage.rss() / 1048576);
    if (rss >= MEM_MB || stall >= STALL_ANY_MS) {
      try { fs.writeSync(2, `🐕 watchdog: main thread frozen ${Math.round(stall / 1000)}s · rss ${rss} MB — restarting the process\n`); } catch { /* ignore */ }
      try { process.kill(process.pid, 'SIGKILL'); } catch { process.exit(1); }
    }
  }, 2000);
}
