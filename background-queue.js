// Optional background work only. Foreground reads/mutations must never await this queue.
export function waitForBackgroundJob(fn, { name, warnAfterMs = 120000, warn = console.warn, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  // A warning deadline is NOT cancellation. Keep the slot until the actual work settles.
  const timer = setTimer(() => warn(`background job ${name || 'unnamed'} is still running; next job remains queued`), warnAfterMs);
  timer?.unref?.();
  return Promise.resolve().then(fn).finally(() => clearTimer(timer));
}

export function createBackgroundQueue({ canRun = () => true, sleep = (ms) => new Promise((resolve) => { const t = setTimeout(resolve, ms); t.unref?.(); }), warn = console.warn, pollMs = 5000, gapMs = 3000, warnAfterMs = 120000 } = {}) {
  const jobs = [], names = new Set();
  let running = false, active = null;
  async function pump() {
    if (running) return;
    running = true;
    try {
      while (jobs.length) {
        // Never force-start a heavy job simply because memory has stayed high for three minutes.
        while (!canRun()) await sleep(pollMs);
        const job = jobs.shift(); active = job.name;
        try { await waitForBackgroundJob(job.fn, { name: job.name, warn, warnAfterMs }); }
        catch (err) { warn(`background job ${job.name}: ${String(err?.message || err).slice(0, 120)}`); }
        finally { names.delete(job.name); active = null; }
        await sleep(gapMs);
      }
    } finally { running = false; }
  }
  return {
    enqueue(name, fn) {
      if (names.has(name)) return false;
      names.add(name); jobs.push({ name, fn });
      void pump();
      return true;
    },
    status: () => ({ active, queued: jobs.map((job) => job.name), waitingForMemory: running && !active && jobs.length > 0 })
  };
}
