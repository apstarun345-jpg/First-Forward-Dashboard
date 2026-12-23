import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const s = readFileSync(new URL('../masterSearch.js', import.meta.url), 'utf8');
const clean = (v) => String(v == null ? '' : v).trim(), normId = (v) => clean(v).toUpperCase().replace(/[^A-Z0-9]/g, ''), normName = (v) => clean(v).toLowerCase();
const newestName = new Function('clean', 'normId', 'normName', `${s.slice(s.indexOf('  function newestName('), s.indexOf('  const earlierName'))}; return newestName;`)(clean, normId, normName);
test('the newest row gives the name, in any order; an ID is never a name', () => {
  for (const rows of [[['SHWETA', 1], ['RUDRA', 3], ['RUDRA', 2]], [['RUDRA', 3], ['SHWETA', 1]]]) {
    const p = { sub: 'APS020013', name: rows[0][0], alias: new Set() }; rows.forEach(([n, t]) => newestName(p, n, t)); newestName(p, 'APS020013', 9);
    assert.equal(p.name, 'RUDRA'); assert.deepEqual([...p.oldNames.values()], ['SHWETA']);
  }
});
test('Live activity asks the GV API for one person', () => { const r = readFileSync(new URL('../siteRefresh.js', import.meta.url), 'utf8'), v = readFileSync(new URL('../server.js', import.meta.url), 'utf8'); assert.match(r, /gv-api-report\?from=\$\{from\}&to=\$\{to\}&who=/); assert.match(v, /whoSet\.has\(nrm\(v\)\)/); });
