import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const r = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('the remembered page comes first, before the opening screen', () => { const h = r('index.html'); assert.ok(h.indexOf('<script src="/instant.js') > 0 && h.indexOf('<script src="/instant.js') < h.indexOf('id="app-boot"')); });
test('never for another user, another page, an old copy, the app lock or a preview; gone on logout', () => {
  const s = r('instant.js'), a = r('auth.js');
  for (const x of ['s.user === who', 's.hash === location.hash', 'Date.now() - s.at < AGE', 'ns.enabled || ns.locked', 'viewingAs()', "ty === 'password'"]) assert.ok(s.includes(x), x);
  assert.ok(!/localStorage\.setItem/.test(s)); assert.match(a, /removeItem\('ff_instant_v1'\)/); assert.match(a, /FF_GHOST\.drop\(\)/);
});
test('Home: New IDs is one line with two counts, each opens its own tab', () => {
  const h = r('home.js'), n = r('newIds.js');
  assert.match(h, /nidChip\('first'/); assert.match(h, /nidChip\('new'/); assert.ok(!h.includes('NEW IDs · STOCK MAPPED')); assert.match(n, /get\('tab'\)/);
});
