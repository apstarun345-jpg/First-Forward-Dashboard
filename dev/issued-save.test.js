import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createIssuedStore } from '../issuedBarcodes.js';

test('background save keeps everything and blocks nobody', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iss-'));
  const s = createIssuedStore({ dir, saveMs: 20 }); s.load();
  const t = performance.now();
  for (let i = 0; i < 60000; i++) s.setResolved(String(6081160100000000 + i), { t: `TAG${i}`, c: 'VC4', v: `RJ14AB${i}`, d: '2026-12-22', a: 'Agent "x"', s: 'gv' });
  assert.ok(performance.now() - t < 1500);
  s.addPending('6081169999999999', 'T9', 'VC4', 'gv'); s.meta({ lastRunDay: '2026-12-22' });
  let worst = 0, last = performance.now(); const iv = setInterval(() => { const n = performance.now(); worst = Math.max(worst, n - last - 5); last = n; }, 5);
  await new Promise((r) => setTimeout(r, 2500)); clearInterval(iv);
  assert.ok(worst < 250, `worst pause ${worst}`);
  const b = createIssuedStore({ dir }); b.load();
  assert.equal(b.codes().length, 60000); assert.equal(b.get('6081160100000007').v, 'RJ14AB7'); assert.equal(b.get('6081160100000007').a, 'Agent "x"');
  assert.equal(b.getPending('6081169999999999').t, 'T9'); assert.equal(b.meta().lastRunDay, '2026-12-22');
  s.setResolved('6081168888888888', { t: 'LAST' }); s.flush();
  await new Promise((r) => setTimeout(r, 300));
  const d = createIssuedStore({ dir }); d.load(); assert.equal(d.get('6081168888888888').t, 'LAST');
});
