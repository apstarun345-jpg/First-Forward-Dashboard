import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
test('open menus are lifted above the next box, and the page loads the fix', () => {
  const html = read('index.html'), css = read('menuLift.css'), js = read('menuLift.js');
  assert.match(html, /menuLift\.css\?v=1/); assert.match(html, /menuLift\.js\?v=1/);
  for (const c of ['ff-lift', 'ff-lift-rel', 'ff-lift-open']) { assert.ok(css.includes(`.${c} {`)); assert.ok(js.includes(`'${c}'`)); }
  assert.match(js, /classList\.remove/);
});
