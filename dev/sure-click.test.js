import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const r = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('approve: quantities, items and status in one call; the page moves on before the answer', () => {
  const s = r('tagRequest.js'), f = s.slice(s.indexOf('function ixApprove('), s.indexOf('function ixSaveQty('));
  assert.match(f, /putRequest\(r, \{ \.\.\.\(items \|\| \{\}\), \.\.\.\(qty \|\| \{\}\), status: 'approved' \}\)/); assert.ok(f.indexOf('ixPaint(true)') < f.indexOf('p.then('));
  assert.equal((s.match(/ixApprove\(dr\)/g) || []).length, 3);
});
test('a click lost by a redraw goes to the same button; loaded on every page', () => { const c = r('sureClick.js'); assert.match(c, /sig\(x\) === p\.sig/); assert.match(c, /L\.length === 1/); assert.match(r('index.html'), /sureClick\.js/); assert.match(r('styles.css'), /\.mc-bot\.mc-through \{ pointer-events: none/); });
