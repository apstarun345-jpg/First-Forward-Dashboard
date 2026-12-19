// 19 Dec — boot froze the live site 17 s while the stock index was rebuilt from its saved copy: finish()
// (map summary, GV-only list, compact rows) and the barcode range index ran in one go. Now both run in slices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStockAgeBuilder, buildMapSummary, gvOnlySummary, runStepsAsync, buildMapSummarySteps } from '../stock-age.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = readFileSync(path.join(ROOT, 'server.js'), 'utf8');

function rows(nFf, nGv) {
  const CLS = ['VC4', 'VC4', 'VC20', 'VC5'];
  const ff = [], gv = [];
  for (let i = 0; i < nFf; i++) ff.push({ tagId: `34161FA82032${100000 + i}`, barcode: `608116-011-0${String(i).padStart(6, '0')}`, cls: CLS[i % 4], bcDate: '01-11-2026 10:00:00 IST', agentId: i % 7 ? `58${i % 90}` : '5845036', agentName: `Agent ${i % 90}`, agentDate: i % 5 ? '05-11-2026 10:00:00 IST' : '', tl: `TL ${i % 9}`, id: String(i), name: 'APNA', tagType: 'T' });
  for (let i = 0; i < nGv; i++) gv.push({ cls: CLS[i % 4], tagId: `34161FA82032${(i % 2 ? 100000 : 300000) + i}`, serial: `608116-011-0${String(i % 2 ? i : 200000 + i).padStart(6, '0')}`, status: i % 3 ? 'Assigned' : 'Not Assigned', agentId: `GV${i % 40}`, agentName: `GV Agent ${i % 40}`, tlId: `T${i % 5}`, tlName: `GV TL ${i % 5}`, date: i % 2 ? '' : '02-11-2026' });
  return { ff, gv };
}
const today = Date.UTC(2026, 11, 19) / 86400e3;

test('finishAsync builds the same index as finish, yielding between slices', async () => {
  const { ff, gv } = rows(9000, 7000);
  const a = createStockAgeBuilder({ todayDay: today, compact: true }); a.addFf(ff); a.addGv(gv);
  const b = createStockAgeBuilder({ todayDay: today, compact: true }); b.addFf(ff); b.addGv(gv);
  const sync = a.finish();
  let ticks = 0;
  const slow = await b.finishAsync(() => { ticks++; return new Promise((r) => setImmediate(r)); });
  assert.ok(ticks > 10, `yielded ${ticks} times`);
  assert.deepEqual(slow.map, sync.map);
  assert.equal(slow.ff.count, sync.ff.count);
  assert.equal(slow.gv.count, sync.gv.count);
  assert.deepEqual(slow.ff.find('608116011000123'), sync.ff.find('608116011000123'));
  assert.deepEqual(slow.gv.at(5), sync.gv.at(5));
  assert.deepEqual(slow.ff.raw.slice(0, 50), sync.ff.raw.slice(0, 50));
});

test('sync helpers keep their results (generators run straight through)', async () => {
  const { ff, gv } = rows(3000, 2000);
  const b = createStockAgeBuilder({ todayDay: today }); b.addFf(ff); b.addGv(gv);
  const idx = b.finish();
  // finish() replaces map.gv.notInStockData with the GV-only (barcode) total, so compare the rest
  const fix = (m) => ({ ...m, gv: { ...m.gv, notInStockData: idx.map.gv.notInStockData } });
  const one = buildMapSummary(idx.ff.raw, idx.mapGv, idx.mapOpts);
  assert.deepEqual(fix(one), idx.map);
  assert.deepEqual(await runStepsAsync(buildMapSummarySteps(idx.ff.raw, idx.mapGv, idx.mapOpts), () => Promise.resolve()), one);
  delete idx._gvOnly;
  assert.equal(gvOnlySummary(idx).total, idx.map.gv.notInStockData);
});

test('server: snapshot load and live build use finishAsync; serial index sliced; no sync gzip on boot', () => {
  assert.match(server, /const built = await builder\.finishAsync\(yieldLoop\)/);
  assert.match(server, /const index = await builder\.finishAsync\(yieldLoop\)/);
  assert.doesNotMatch(server, /stockAgeState\.index = builder\.finish\(\)/);
  assert.match(server, /function\* stockSerialIndexSteps\(index\)/);
  assert.match(server, /stockSerialIndexAsync\(stockAgeState\.index\)/);
  assert.doesNotMatch(server, /zlib\.gunzipSync\(gz\)\.toString\('utf8'\); gz = null;/);
  assert.doesNotMatch(server, /writeFileSync\(STOCK_SNAP_FILE, zlib\.gzipSync\(text\)\)/);
});
