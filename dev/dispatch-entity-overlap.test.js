import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const srv = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

// 15 Dec memory-guard restart: the dispatch email and the entity watch loaded the same agent tables at the same time.
function watchWith(running) {
  const start = srv.indexOf('async function entityWatchTick');
  const end = srv.indexOf('\n}\n', start) + 2;
  const fnSrc = srv.slice(start, end);
  const calls = [];
  const make = new Function('loadDispatchAgents', 'feats', 'running',
    `let entityWatchBusy = false; let dispatchEmailRunning = running; const entityWatchCanStart = () => true; ${fnSrc}; return entityWatchTick;`);
  const tick = make(async (ch) => { calls.push(ch); return []; }, () => ({}), running);
  return { tick, calls };
}

test('entity watch skips its tick while the dispatch email runs', async () => {
  const { tick, calls } = watchWith(1);
  assert.equal(await tick(), null);
  assert.deepEqual(calls, []);
});

test('entity watch loads agents when no dispatch email runs, and when forced', async () => {
  const idle = watchWith(0);
  await idle.tick();
  assert.deepEqual(idle.calls, ['all']);
  const forced = watchWith(1);
  await forced.tick(true);
  assert.deepEqual(forced.calls, ['all']);
});

test('dispatch email waits for a running entity watch and always releases its counter', () => {
  const body = srv.slice(srv.indexOf('async function sendDispatchPlanEmail'), srv.indexOf('// ---- 🧠 Smart Action Center'));
  assert.match(body, /dispatchEmailRunning\+\+/);
  assert.match(body, /entityWatchBusy && waited < 90e3/);
  assert.match(body, /finally \{ dispatchEmailRunning = Math\.max\(0, dispatchEmailRunning - 1\)/);
});
