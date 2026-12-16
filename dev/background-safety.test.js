import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBackgroundQueue, waitForBackgroundJob } from '../background-queue.js';
import { createRecoveryMonitor } from '../recovery-monitor.js';
import { AppsScriptStore } from '../apps-script-storage.js';
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

test('warning deadline does not free a still-running background job; timer is cleared', async () => {
  const work = deferred(); let deadline, cleared = false, finished = false; const warnings = [];
  const p = waitForBackgroundJob(() => work.promise, { name: 'slow', warn: (s) => warnings.push(s), setTimer: (fn) => { deadline = fn; return 42; }, clearTimer: (id) => { assert.equal(id, 42); cleared = true; } });
  p.then(() => { finished = true; });
  await flush(); deadline(); await flush();
  assert.equal(finished, false); assert.equal(warnings.length, 1);
  work.resolve(); await p; assert.equal(cleared, true);
});

test('queue serializes real promises, deduplicates active names and continues after rejection', async () => {
  const first = deferred(), events = [];
  const q = createBackgroundQueue({ sleep: async () => {}, warn: () => {} });
  q.enqueue('first', async () => { events.push('first'); await first.promise; throw new Error('failed'); });
  q.enqueue('second', async () => events.push('second'));
  assert.equal(q.enqueue('first', () => events.push('duplicate')), false);
  await flush(); assert.deepEqual(events, ['first']); assert.equal(q.status().active, 'first');
  first.resolve(); await flush(); assert.deepEqual(events, ['first', 'second']);
  assert.equal(q.status().active, null); assert.deepEqual(q.status().queued, []);
});

test('high memory never force-starts jobs even after more than 36 checks', async () => {
  let low = false, runs = 0; const sleepers = [];
  const q = createBackgroundQueue({ canRun: () => low, sleep: () => { const d = deferred(); sleepers.push(d); return d.promise; } });
  q.enqueue('heavy', () => { runs++; });
  for (let i = 0; i < 45; i++) { sleepers.shift().resolve(); await flush(); }
  assert.equal(runs, 0); assert.equal(q.status().waitingForMemory, true);
  low = true; sleepers.shift().resolve(); await flush(); assert.equal(runs, 1);
  sleepers.shift().resolve(); await flush();
});

function monitorFixture(read, extra = {}) {
  const tasks = [], states = []; let clock = 100000;
  const m = createRecoveryMonitor({ read, now: () => clock, schedule: (fn, ms) => { const t = { fn, ms }; tasks.push(t); return t; }, cancel: (t) => { const i = tasks.indexOf(t); if (i >= 0) tasks.splice(i, 1); }, onStatus: (s) => states.push(s), ...extra });
  return { m, tasks, states, advance: (ms) => { clock += ms; } };
}
test('history check is single flight and retains last-good count/time on timeout then heals', async () => {
  let n = 0; const pending = deferred();
  const { m, tasks, advance } = monitorFixture(() => { n++; if (n === 1) return pending.promise; if (n === 2) throw new Error('Apps Script storage timeout'); return { snapshots: [] }; });
  const a = m.check(); assert.equal(m.check(), a); await flush(); assert.equal(n, 1);
  pending.resolve({ snapshots: [{ at: '2026-11-30T00:00:00Z' }] }); await a;
  const good = m.status(); advance(5000); await m.check();
  assert.equal(m.status().available, 1); assert.equal(m.status().lastSuccessAt, good.lastSuccessAt); assert.equal(m.status().stale, true);
  assert.match(m.status().error, /timeout/); assert.equal(tasks.length, 1); assert.equal(tasks[0].ms, 60000);
  advance(60000); tasks.shift().fn(); await flush();
  assert.equal(m.status().available, 0); assert.equal(m.status().error, null); assert.equal(m.status().stale, false); assert.equal(m.status().retryAttempt, 0);
});

test('history transient retries are bounded and deployment errors are not automatically retried', async () => {
  const { m, tasks } = monitorFixture(() => { throw new Error('Apps Script HTTP 503'); });
  await m.check();
  for (const delay of [60000, 300000, 900000]) { assert.equal(tasks[0].ms, delay); tasks.shift().fn(); await flush(); }
  assert.equal(tasks.length, 0); assert.equal(m.status().nextRetryAt, null); assert.equal(m.status().retryAttempt, 3);
  const permanent = monitorFixture(() => { throw new Error('unknown action history'); });
  await permanent.m.check(); assert.equal(permanent.tasks.length, 0); assert.match(permanent.m.status().error, /unknown action/);
});

test('manual check cancels pending retry and independent recovery callback errors do not corrupt success', async () => {
  let fail = true;
  const { m, tasks } = monitorFixture(() => { if (fail) throw new Error('fetch failed'); return { snapshots: [] }; }, { onSuccess: () => { throw new Error('tag recovery error'); } });
  await m.check(); assert.equal(tasks.length, 1); fail = false; await m.check();
  assert.equal(tasks.length, 0); assert.equal(m.status().error, null); assert.equal(m.status().pending, false);
});

test('diagnostic history requests leave storage errors intact, use requested attempts and never write', async () => {
  const actions = []; let fail = true;
  const store = new AppsScriptStore({ url: 'https://script.google.com/macros/s/test/exec', secret: 'synthetic-secret-0123456789', fetchImpl: async (_url, opts) => {
    actions.push(JSON.parse(opts.body).action); if (fail) throw new Error('fetch failed');
    return { status: 200, text: async () => JSON.stringify({ ok: true, entries: [] }) };
  }, wait: async () => {} });
  store.lastError = 'existing write error';
  await assert.rejects(store.snapshots({ callOptions: { attempts: 1, diagnostic: true } }), /fetch failed/);
  assert.equal(actions.length, 1); assert.equal(store.lastError, 'existing write error');
  fail = false; await store.snapshots({ callOptions: { diagnostic: true } });
  assert.equal(store.lastError, 'existing write error'); assert.deepEqual(actions, ['history', 'history']);
  await store.ping(); assert.equal(store.lastError, null);
});

test('server wiring keeps queue optional, awaits nested warmers and scopes history diagnostics', () => {
  const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(server, /bootQueue\.enqueue\(name, fn(, opts)?\)/);
  assert.match(server, /return profilePackNightly\(\)/);
  assert.match(server, /await waitForBackgroundJob\(fn/);
  assert.match(server, /attempts: 1, timeoutMs: 30000, diagnostic: true/);
  const recovery = server.slice(server.indexOf('const recoveryMonitor ='), server.indexOf('async function tagReqRecoveryHint()'));
  assert.doesNotMatch(recovery, /tagReqRecoveryInfo\s*=/);
  assert.match(recovery, /!transientRecoveryError\(err\)/);
});
