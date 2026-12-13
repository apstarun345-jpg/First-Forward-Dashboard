import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const html = read('index.html');
const css = read('look3.css');
const js = read('look3.js');

function loadHelpers(stored = null) {
  const classes = new Set();
  const documentElement = { classList: { add: (c) => classes.add(c), contains: (c) => classes.has(c), toggle() {} } };
  const document = { readyState: 'loading', documentElement, addEventListener() {}, getElementById: () => null, querySelector: () => null };
  const localStorage = { getItem: () => stored, setItem() {}, removeItem() {} };
  const window = { FF: {} };
  vm.runInNewContext(js, { window, document, localStorage, setTimeout() {}, setInterval() {}, location: {} });
  return { look3: window.FF.look3, classes };
}

test('look3 is wired in: stylesheet before mobile-polish, script deferred, class set before first paint', () => {
  const links = [...html.matchAll(/<link rel="stylesheet" href="([^"?]+)/g)].map((m) => m[1]);
  assert.equal(links[links.length - 2], 'look3.css');
  assert.match(html, /<script defer src="look3\.js\?v=\d+"><\/script>/);
  assert.match(read('ui-boot.js'), /getItem\('ff_look3'\) !== 'off'\) document\.documentElement\.classList\.add\('ff-look3'\)/);
});

test('every look3 rule is scoped to html.ff-look3 so Classic look stays as it was', () => {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media print\s*\{([\s\S]*?\})\s*\}/g, '$1');
  const selectors = [...body.matchAll(/([^{}@]+)\{[^{}]*\}/g)].map((m) => m[1].trim()).filter(Boolean);
  assert.ok(selectors.length > 40);
  for (const sel of selectors) for (const part of sel.split(',')) assert.match(part.trim(), /^html\.ff-look3/, `unscoped selector: ${part.trim()}`);
});

test('no purple or pink colour in the new look or the table theme', () => {
  const hue = (r, g, b) => {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx - mn < 40) return -1;
    let h = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
    return (h * 60 + 360) % 360;
  };
  for (const file of ['look3.css', 'look3.js', 'tables-theme.css']) {
    const src = read(file);
    for (const m of src.matchAll(/#([0-9a-f]{6})\b/gi)) {
      const n = parseInt(m[1], 16), h = hue(n >> 16, (n >> 8) & 255, n & 255);
      assert.ok(!(h >= 245 && h <= 345), `${file}: purple/pink colour #${m[1]}`);
    }
    for (const m of src.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g)) {
      const h = hue(+m[1], +m[2], +m[3]);
      assert.ok(!(h >= 245 && h <= 345), `${file}: purple/pink colour ${m[0]}`);
    }
  }
});

test('site text added by the new look is English only', () => {
  assert.doesNotMatch(js + css, /[ऀ-ॿ]/);
});

test('turning on and off: the class follows the saved choice', () => {
  assert.equal(loadHelpers(null).classes.has('ff-look3'), true);
  assert.equal(loadHelpers('off').classes.has('ff-look3'), false);
  assert.equal(loadHelpers('off').look3.enabled, false);
});

test('page titles lose the leading emoji', () => {
  const { look3 } = loadHelpers();
  assert.equal(look3.stripLeadEmoji('📦 Stock / Inventory'), 'Stock / Inventory');
  assert.equal(look3.stripLeadEmoji('🏷️ GV & FF Tag Issued'), 'GV & FF Tag Issued');
  assert.equal(look3.stripLeadEmoji('Stock'), 'Stock');
});

test('number cells, up/down chips and numeric columns are detected', () => {
  const { look3 } = loadHelpers();
  for (const t of ['1,234', '₹ 1,200', '12.5%', '-4', '0']) assert.equal(look3.isNumText(t), true, t);
  for (const t of ['2026-12-13', '13 Dec', 'VC4', '', 'Ravi']) assert.equal(look3.isNumText(t), false, t);
  assert.equal(look3.trendOf('▲ 12'), 'up');
  assert.equal(look3.trendOf('+4.5%'), 'up');
  assert.equal(look3.trendOf('▼ 3'), 'down');
  assert.equal(look3.trendOf('−2%'), 'down');
  assert.equal(look3.trendOf('12'), '');
  const rows = [['Ravi', '1,204', '▲ 12', 'Jaipur'], ['Asha', '980', '▼ 3', 'Ajmer'], ['Mohan', '—', '+4%', 'Kota']];
  assert.deepEqual([...look3.numericColumns(rows, 4)], [1, 2]);
  assert.equal(look3.BAR_HEAD.test('Issued'), true);
  assert.equal(look3.ID_HEAD.test('Agent ID'), true);
  assert.equal(look3.ID_HEAD.test('Mobile'), true);
  assert.equal(look3.ID_HEAD.test('Issued'), false);
});

test('pending Tag Request badge endpoint is cheap and permission-checked', () => {
  const server = read('server.js');
  const i = server.indexOf("p === '/api/nav-badges'");
  assert.ok(i > 0);
  const block = server.slice(i, i + 700);
  assert.match(block, /includes\('tagRequest'\)/);
  assert.match(block, /r\.status === 'pending'/);
  assert.match(block, /r\.by === user\.username/);
  assert.doesNotMatch(block, /await/);
});
