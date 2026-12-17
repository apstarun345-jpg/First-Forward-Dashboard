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
