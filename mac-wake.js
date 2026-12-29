// v3.125.1059 — the Mac copy after sleep. Reads that were on their way when the lid was closed never get an answer: they held every
// place in the queue to Google for minutes, and the first look at the sheets came before the Wi-Fi was back and was not repeated.
// Now: the sleep is seen within two seconds, dead reads are dropped at once, and as soon as the internet answers everything is read again.
const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])$/;

/** Wraps fetch: outside GET reads can be dropped. Writes and the Mac's own storage are never touched. */
export function guardReads(go, now = Date.now) {
  const open = new Set();
  const guarded = (input, init) => {
    let host = '', method = 'GET';
    try { host = new URL(typeof input === 'string' ? input : input.url || String(input)).hostname; method = String((init && init.method) || (input && typeof input === 'object' && input.method) || 'GET').toUpperCase(); } catch { return go(input, init); }
    if (LOCAL.test(host) || (method !== 'GET' && method !== 'HEAD')) return go(input, init);
    const c = new AbortController(), own = init && init.signal, e = { c, at: now() };
    if (own) { if (own.aborted) c.abort(own.reason); else own.addEventListener('abort', () => c.abort(own.reason), { once: true }); }
    for (const x of open) if (now() - x.at > 6 * 60e3) open.delete(x);   // no read is allowed to take that long
    open.add(e); const p = go(input, { ...init, signal: c.signal }); p.catch(() => open.delete(e)); return p;   // stays listed while the body is read
  };
  /** Drops what was started before t. */
  const drop = (t) => { let n = 0; for (const e of open) if (e.at <= t) { open.delete(e); if (!e.c.signal.aborted) { e.c.abort(new Error('the Mac was asleep')); n++; } } return n; };
  return { fetch: guarded, drop };
}

/** o: { drop(t), online() → Promise<bool>, catchUp(minutes) → Promise<bool: everything was read>, log, gapMs, now, sleep } */
export function createWake(o) {
  const now = o.now || Date.now, nap = o.sleep || ((ms) => new Promise((r) => { const t = setTimeout(r, ms); if (t.unref) t.unref(); })), gapMs = o.gapMs || 15e3, st = { last: now(), run: 0, busy: false, at: 0, onlineMs: 0 };
  async function awake(gap) {
    const run = ++st.run, t0 = now(), min = Math.round(gap / 60e3); st.busy = true; const n = o.drop(t0 - 1);
    o.log(`🖥️ awake again after ${min ? `${min} min` : `${Math.round(gap / 1000)} s`}${n ? ` · ${n} old reads dropped` : ''}`);
    try {
      for (let i = 0; run === st.run; i++) { if (await o.online().catch(() => false)) break; if (i > 600) return; await nap(i < 60 ? 1500 : 6000); }
      if (run !== st.run) return; st.onlineMs = now() - t0;
      for (const wait of [0, 8e3, 20e3, 45e3, 90e3]) { if (wait) await nap(wait); if (run !== st.run) return; if (await o.catchUp(min).catch(() => false)) break; }
      if (run === st.run) o.log(`🖥️ up to date after waking: internet after ${Math.round(st.onlineMs / 1000)} s, data after ${Math.round((now() - t0) / 1000)} s`);
    } finally { if (run === st.run) { st.busy = false; st.at = now(); } }
  }
  return { tick() { const t = now(), gap = t - st.last; st.last = t; return gap > gapMs ? awake(gap) : null; }, busy: () => st.busy };
}
