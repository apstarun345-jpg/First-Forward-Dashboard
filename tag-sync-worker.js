// 🧱 17 Dec — the Tag agents snapshot is built here, in its own thread with its own memory cap, so it can never take the
// whole server past the free plan's 512 MB. Sheet reads still go through the main thread (cache, Google budget, copies).
import { parentPort, workerData } from 'node:worker_threads';
import { buildTagSnapshot } from './tag-snapshot-builder.js';
let seq = 0;
const waits = new Map();
parentPort.on('message', (m) => {
  if (!m || m.type !== 'body') return;
  const w = waits.get(m.id); if (!w) return;
  waits.delete(m.id);
  // 19 Dec — clear what the previous sheet left behind before the next one is unpacked (the server runs with --expose-gc,
  // which reaches this thread too): the thread then holds one big answer at a time.
  if (typeof globalThis.gc === 'function') { try { globalThis.gc(); } catch { /* optional */ } }
  if (m.error) w.reject(new Error(m.error)); else w.resolve(m.body);
});
const readSheet = (params) => new Promise((resolve, reject) => {
  const id = ++seq;
  waits.set(id, { resolve, reject });
  parentPort.postMessage({ type: 'read', id, params: params.toString() });
});
buildTagSnapshot(workerData.settings, readSheet).then(
  (snap) => parentPort.postMessage({ type: 'done', snap }),
  (e) => parentPort.postMessage({ type: 'error', error: String((e && e.message) || e).slice(0, 240) })
);
