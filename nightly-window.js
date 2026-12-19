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
// 19 Dec — since 17 Dec the sync runs in its own capped thread that stops itself at 455 MB (server.js; 400 before the lean parser), and the server
// now idles at ~290–370 MB, so after 10 min of uptime memory was never below 280 and the nightly sync was skipped every
// night. The server's lowest memory is a few minutes after a start (~180–220 MB on 19 Dec), so the sync may now start
// from 3 min of uptime, below the start line server.js passes in (330 MB since the lean parser of 19 Dec).
export const TAG_SYNC_MIN_UPTIME_SEC = 180;
export function tagSyncShouldQueue({ running = false, snapshotAt = 0, attemptedWindow = 0, retryAt = 0, uptimeSec = 0, safeMode = false, rssMB = 0, maxRssMB = 280, now = Date.now() } = {}) {
  if (running || safeMode) return false;
  if (uptimeSec < TAG_SYNC_MIN_UPTIME_SEC || rssMB > maxRssMB || now < retryAt) return false;
  return nightlyDue(snapshotAt, attemptedWindow, now);
}
