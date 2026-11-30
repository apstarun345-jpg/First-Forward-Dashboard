// Read-only history diagnostics: bounded retries, single flight, and last-good metadata.
// This must never restore data or change the storage write/error state.
export const transientRecoveryError = (err) => /timeout|timed out|HTTP (429|5\d\d)|busy, retry|rate.?limit|too many requests|fetch failed|ECONN|ENOTFOUND|EAI_AGAIN|socket/i.test(String(err?.message || err));
export function createRecoveryMonitor({ read, onStatus = () => {}, onSuccess = () => {}, onError = () => {}, describeError = (err) => String(err?.message || err), now = Date.now, schedule = setTimeout, cancel = clearTimeout, retryDelays = [60000, 300000, 900000] } = {}) {
  let state = { available: null, pending: false, lastSuccessAt: null, checkedAt: null, error: null, stale: false, nextRetryAt: null, retryAttempt: 0 };
  let inflight = null, timer = null, round = 0;
  const publish = (patch) => { state = { ...state, ...patch }; onStatus({ ...state }); };
  function check() {
    if (inflight) return inflight;
    if (timer !== null) { cancel(timer); timer = null; }
    publish({ pending: true, nextRetryAt: null });
    inflight = Promise.resolve().then(read).then(async (out) => {
      if (!out || !Array.isArray(out.snapshots)) throw new Error('Invalid recovery history response');
      const snapshots = out.snapshots;
      round = 0;
      publish({ available: snapshots.length, newestAt: snapshots[0]?.at || null, oldestAt: snapshots.at(-1)?.at || null,
        pending: false, lastSuccessAt: new Date(now()).toISOString(), checkedAt: new Date(now()).toISOString(), error: null, stale: false, nextRetryAt: null, retryAttempt: 0 });
      // Tag-request recovery has independent status. A callback error must not invalidate this history read.
      void Promise.resolve().then(() => onSuccess(out)).catch(() => {});
      return { ...state };
    }).catch((err) => {
      const delay = transientRecoveryError(err) ? retryDelays[round] : undefined;
      if (delay !== undefined) round++;
      publish({ pending: false, checkedAt: new Date(now()).toISOString(), error: describeError(err),
        stale: !!state.lastSuccessAt, nextRetryAt: delay === undefined ? null : new Date(now() + delay).toISOString(), retryAttempt: round });
      // Never replace last-good counts/timestamps with zero on a failed read.
      if (delay !== undefined) { timer = schedule(() => { timer = null; void check(); }, delay); timer?.unref?.(); }
      try { onError(err, { ...state }); } catch { /* logging must not break retry cleanup */ }
      return { ...state };
    }).finally(() => { inflight = null; });
    return inflight;
  }
  return { check, status: () => ({ ...state }) };
}
