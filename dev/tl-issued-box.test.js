// v3.125.1104 — "Issued under the TL" in the stock box comes from the TL's own full profile, and every helper it uses is in reach.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const s = fs.readFileSync(new URL('../masterSearch.js', import.meta.url), 'utf8');
const body = s.slice(s.indexOf('  function tlProfileFor('), s.indexOf('  const dispClsNum = '));
const make = (profile) => new Function('MP', 'esc', 'U', 'clsSumsFor', 'clsOr', 'clsGrid', 'TVC6', `const tlProfOf = new WeakMap();${body}; return tlIssuedHtml;`)(
  () => ({ buildNow: () => profile }), String, { fmt: (n) => String(n) }, (p) => p.sums, (m) => `<i data-map='${JSON.stringify(m)}'></i>`, () => '', []);
const ym = () => 'December 2026';
test('total, class-wise with VC20 inside VC4, month and drill link', () => {
  const html = make({ found: true, name: 'TL A', id: '9', months: { cur: '2026-12' }, totals: { curTotal: 30, lastTotal: 20 }, sums: { VC4: 20, VC20: 4, VC5: 6 } })({ tl: { name: 'TL A', id: '9' } }, 'gv', ym);
  assert.match(html, /tlx-n">30</); assert.match(html, /{"VC4":24,"VC5":6}/); assert.match(html, /VC4 incl\. VC20 4 · last month 20/); assert.match(html, /Dec 2026/);
  assert.match(html, /src=gv&scope=mtd&ym=2026-12&tl=TL%20A&tlId=9/);
});
test('direct agent or TL not found: nothing is added', () => {
  assert.equal(make({ found: true, totals: {} })({ direct: true, tl: { name: 'APS' } }, 'ff', ym), '');
  assert.equal(make({ found: false })({ tl: { name: 'X' } }, 'ff', ym), '');
});
