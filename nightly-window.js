// Most recent 02:00 IST boundary (IST has no daylight-saving transition).
export function nightlyWindow(now = Date.now()) {
  const shifted = new Date(now + 19800e3);
  shifted.setUTCHours(2, 0, 0, 0);
  let at = shifted.getTime() - 19800e3;
  if (at > now) at -= 86400e3;
  return at;
}

export function nightlyDue(snapshotAt, attemptedWindow, now = Date.now()) {
  const window = nightlyWindow(now);
  return Number(snapshotAt || 0) < window && attemptedWindow !== window;
}

// 🧯 v3.125.860 — the nightly agent-snapshot sync builds the whole site model (~150 MB). It must never start on top of the boot
// warm-up or during a crash-loop: only after 10 min of uptime, outside safe mode, with memory low, and not before a postponed retry time.
export function tagSyncShouldQueue({ running = false, snapshotAt = 0, attemptedWindow = 0, retryAt = 0, uptimeSec = 0, safeMode = false, rssMB = 0, now = Date.now() } = {}) {
  if (running || safeMode) return false;
  if (uptimeSec < 600 || rssMB > 280 || now < retryAt) return false;
  return nightlyDue(snapshotAt, attemptedWindow, now);
}
