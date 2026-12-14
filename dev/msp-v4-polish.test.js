// v3.125.884 — Master Search v4 profile: overlap / alignment / duplicate-data fixes
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const ms = read('masterSearch.js');
const sr = read('searchReport.js');
const v4 = read('mspV4.css');
const styles = read('styles.css');
const html = read('index.html');

test('old login .v4-card rules no longer hit the profile cards', () => {
  assert.doesNotMatch(styles, /(^|\n)\.v4-card \{ display: flex; align-items: center/);
  assert.doesNotMatch(styles, /(^|\n)\.v4-card b \{ display: block/);
  assert.match(styles, /\.auth-screen \.v4-card \{ display: flex; align-items: center/);
  assert.match(v4, /\.msp-prof\.v4 \.v4-card \{ align-items: stretch; gap: 0; \}/);
});

test('KPI cards ignore the old span-2 rule and there is no pink', () => {
  assert.match(v4, /html body \.msp-prof\.v4 \.v4-kpis > \.msp-kpi \{ grid-column: auto !important;/);
  assert.doesNotMatch(v4, /pink|#fdf2f8|#fce7f3/i);
  assert.doesNotMatch(ms, /v4k-pink/);
  assert.match(html, /mspV4\.css\?v=2/);
  assert.ok(Number((html.match(/styles\.css\?v=(\d+)/) || [])[1]) >= 164, "styles.css cache version bumped");
});

test('month key uses 7 characters and the 7-day window looks forward', () => {
  assert.doesNotMatch(ms, /String\(r\.key \|\| ''\)\.slice\(0, 6\) === ym/);
  assert.match(ms, /String\(r\.ym \|\| String\(r\.key \|\| ''\)\.slice\(0, 7\)\) === ym/);
  assert.doesNotMatch(ms, /if \(k > wk\) return;/);
  assert.match(ms, /if \(!k \|\| k <= wk \|\| k > dayKey\) return;/);
  assert.doesNotMatch(ms, /U\.daysAgoLabel\(/);
});

test('tlStock own/agents are read as { total } objects', () => {
  assert.match(ms, /const finT = \(x\) => \(x != null && typeof x === 'object' \? fin\(x\.total\) : fin\(x\)\)/);
  assert.match(ms, /typeof o === 'object' \? o\.total : o/);
});

test('team health uses the month segments and 3+ months label', () => {
  assert.match(ms, /pick\(segG\.inMonth\)/);
  assert.match(ms, /'Inactive 3\+ months'/);
  assert.doesNotMatch(ms, /'Inactive 2\+ months'/);
});

test('agent ranking: tags first, ID-or-name day keys, top 10 + show all', () => {
  assert.match(ms, /const RANK = \{ sort: 'cur'/);
  assert.match(ms, /`#\$\{normId\(r\.agentId\)\}`/);
  assert.match(ms, /data-v4-rank-more/);
  assert.match(v4, /\.v4-rank:not\(\.open\) \.v4-rank-tbl tr\.more \{ display: none; \}/);
});

test('duplicate found chips: ID-less TL merges, twins show the ID', () => {
  assert.match(sr, /const idlessTlTwin = \(a, b\) => isTlKind\(a\.kind\) && isTlKind\(b\.kind\) && \(idless\(a\) \|\| idless\(b\)\)/);
  assert.match(sr, /g\[ch\] && identitiesLinked\(p, g\[ch\]\)/);
  assert.match(ms, /const twin = groups\.filter/);
});

test('groupPeople merges an ID-less TL row into the same-name TL', async () => {
  const win = { FF: { util: { clean: (v) => String(v == null ? '' : v).trim() }, config: {} } };
  globalThis.window = win;
  const FF = win.FF;
  FF.util.esc = (v) => String(v);
  FF.util.fmt = (v) => String(v);
  FF.masterProfile = { supports: () => true };
  const src = read('searchReport.js');
  // eslint-disable-next-line no-new-func
  new Function('window', 'FF', src)(win, FF);
  const gp = (win.FF.searchReport || FF.searchReport).groupPeople;
  const out = gp([
    { kind: 'ff-tl', name: 'UMESH SHARMA', sub: 'APN2421' },
    { kind: 'ff-tl', name: 'UMESH SHARMA' }
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].ff.sub, 'APN2421');
  const two = gp([
    { kind: 'ff-tl', name: 'RAM', sub: 'APN1111' },
    { kind: 'ff-tl', name: 'RAM', sub: 'APN2222' }
  ]);
  assert.equal(two.length, 2);
});
