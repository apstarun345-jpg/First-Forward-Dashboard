import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const js = await fs.readFile(new URL('../mascot.js', import.meta.url), 'utf8');
const css = await fs.readFile(new URL('../styles.css', import.meta.url), 'utf8');

test('Chhotu is gone', () => {
  assert.ok(!/ch+hotu/i.test(js + css));
  assert.ok(!/chotuSay|chChat/.test(js));
});
test('nothing is told twice', () => {
  const show = js.slice(js.indexOf('async function show('), js.indexOf('AUDIT_TXT'));
  assert.ok(!show.includes('showBubble('), 'the bubble must not repeat the board');
  const twin = new RegExp(js.match(/AUD_TWIN = \/(.+?)\/;/)[1]);
  assert.ok(twin.test('tag_request_created') && twin.test('tag_request_public_created') && !twin.test('tag_request_deleted'));
  assert.match(js, /toldOnce\(p\)/);
  const body = js.slice(js.indexOf('  const plain = '), js.indexOf('  // a notification / audit line'));
  const said = new Function('histLoad', `${body}; return topicSaid;`)(() => [{ title: '📦 Low stock', rows: [{ name: 'Rahul' }], at: Date.now() - 6e4 }, { title: 'Run rate', at: Date.now() - 2 * 3600e3 }]);
  assert.equal(said({ title: 'Low stock', rows: [{ name: 'RAHUL' }], head: 'other numbers' }), true);
  assert.equal(said({ title: 'Low stock', rows: [{ name: 'Amit' }] }), false);
  assert.equal(said({ title: 'Run rate' }), false);
});
test('Santa suit only at Christmas', () => {
  assert.match(js, /\['xmas'.+md >= '12-20' && md <= '12-26'/);
  for (const k of ['sx-sack', 'sx-coat', 'sx-sleeve', 'sx-beard', 'sx-hat', 'sx-sled', 'sx-gift']) assert.ok(js.includes(k), k);
});
