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
