import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
test('decorations rest after a few seconds, loaders and the robot keep moving', () => {
  const src = read('ui-motion.js'), rx = new RegExp(src.match(/WORKS = \/(.+)\/i;/)[1], 'i'), names = (l) => l.map((n) => rx.test(n));
  assert.deepEqual(names(['uxSpin', 'btnBusySpin', 'skelSweep', 'uxSk', 'loaderSpin', 'srShim', 'gvDot', 'ffl-blink']), Array(8).fill(true));
  assert.deepEqual(names(['ux2-slide', 'ux2-prog', 'ff3dFloat', 'ff3dShine', 'kpiShine', 'smapPulse', 'smapChip', 'livePulse', 'uxFloat', 'rbFloat']), Array(10).fill(false));
  assert.match(src, /KEEP = '#ff-mascot/);
});
test('answers are saved in the browser one after the other, only the newest of each', () => { const s = read('data.js'); assert.match(s, /PSNAP\.q\.delete\(k\); PSNAP\.q\.set\(k, table\)/); assert.match(s, /requestIdleCallback\(run, \{ timeout: 6000 \}\)/); });
test('new server files are not public', () => { const s = read('server.js'); for (const f of ['office-forecast.js', 'bank-file.js']) assert.ok(s.match(/BLOCKED_FILES = new Set\(\[[^\]]+/)[0].includes(`'${f}'`)); });
