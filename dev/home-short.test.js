import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const r = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), h = r('home.js');
test('stock holders: no nameless holder; tags given to nobody are told apart', () => {
  const a = h.indexOf('  function stockHolders('), b = h.indexOf('  // ----', a);
  const f = new Function(`${h.slice(a, b)}; return stockHolders;`)();
  const o = f([{ tlName: '—', agentName: '—', n: 50 }, { tlName: 'Unassigned', agentName: 'Asha', n: 7 }, { tlName: 'T1', agentName: 'x', n: 3 }, { tlName: 't1', agentName: 'y', n: 9 }]);
  assert.deepEqual(o.rows.map((x) => [x.name, x.n]), [['T1', 12], ['Asha', 7]]); assert.equal(o.free, 50);
});
test('robot: the same agent under several IDs is one row, stock added up', () => {
  const s = r('smartQ.js'), a = s.indexOf('  function oneEach('), b = s.indexOf('  const rowsFor =', a);
  const f = new Function(`${s.slice(a, b)}; return oneEach;`)(), R = (id, tl, stock) => ({ name: 'Dinesh', id, tl, cur: 134, last: 422, stock, rate: 5, need: 0 });
  const o = f([R('123456789012345678', 'NA', 1), R('12345678', 'K', 47), { name: 'Dinesh', id: '9', tl: '', cur: 1, last: 0, stock: 1, rate: 1, need: 0 }], 15);
  assert.equal(o.length, 2); assert.deepEqual([o[0].id, o[0].tl, o[0].stock, o[0].need], ['12345678', 'K', 48, 27]);
});
test('one forecast, milestone strip outside the box, layout saved with the user', () => {
  assert.match(h, /const total = fc \? Math\.round\(fc\.expected\)/); assert.match(h, /mount\.parentNode\.insertBefore\(el, mount\)/); assert.ok(!h.includes('mount.prepend(el)'));
  assert.match(h, /'\/api\/auth\/profile', 'POST', \{ home: v \}/); assert.match(r('server.js'), /body\.home !== undefined/); assert.match(r('tagRequest.js'), /function takePrefill/);
});
