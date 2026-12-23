/* Home → "Office stock is low": built-in limits, so a lost or empty setting never switches the warning off */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'home.js'), 'utf8');
const code = src.slice(src.indexOf('  const OFFICE_LIMITS'), src.indexOf('  function stockWarnHtml'));
const run = (cfg, rows) => new Function('FF', 'localStorage', `${code}; return stockMapWarnings;`)({ auth: { settings: { stockMapAlert: cfg } } }, {})({ map: { rows } }).map((x) => x.cls);
const rows = [['VC4', 10222], ['VC5', 535], ['VC6', 831], ['VC7', 1866], ['VC12', 2010], ['VC16', 93]].map(([cls, office]) => ({ cls, office }));
test('built-in limits work with no setting, an empty one and blank fields', () => {
  for (const cfg of [undefined, {}, { enabled: true, limits: {} }, { limits: { VC4: '', VC5: '' } }]) assert.deepEqual(run(cfg, rows), ['VC5', 'VC6', 'VC16']);
  assert.deepEqual(run({}, rows.map((r) => (r.cls === 'VC4' ? { ...r, office: 9999 } : r))), ['VC4', 'VC5', 'VC6', 'VC16']);
});
test('own limits win, 0 = no alert, a class without stock counts as 0, off means off', () => {
  assert.deepEqual(run({ limits: { VC4: 12000, VC5: 0, VC6: 500 } }, rows), ['VC4', 'VC16']);
  assert.deepEqual(run({}, rows.filter((r) => r.cls !== 'VC7')), ['VC5', 'VC6', 'VC7', 'VC16']);
  assert.deepEqual(run({ enabled: false }, rows), []); assert.deepEqual(run({}, []), []);
});
test('the server has the same limits built in', () => {
  assert.match(fs.readFileSync(path.join(root, 'server.js'), 'utf8'), /stockMapAlert: \{ enabled: true, limits: \{ VC4: 10000, VC5: 1000, VC6: 1000, VC7: 1000, VC12: 1000, VC16: 1000 \} \}/);
});
