import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const s = readFileSync(new URL('../agentsOverview.js', import.meta.url), 'utf8');
test('an agent with an ID never gets a namesake\'s issuance', () => {
  const a = s.indexOf('    const byId = (m, id, name)'), b = s.indexOf('\n', s.indexOf('    const get = (m, id, name)'));
  const get = new Function('keyOf', `${s.slice(a, b)}; return get;`)((v) => String(v || '').trim().toUpperCase());
  const m = new Map([['APS1', 18], ['N:AMIT KUMAR', 18]]);
  assert.equal(get(m, 'APS1', 'Amit Kumar'), 18); assert.equal(get(m, 'APS2', 'Amit Kumar'), 0); assert.equal(get(m, '', 'Amit Kumar'), 18);
});
