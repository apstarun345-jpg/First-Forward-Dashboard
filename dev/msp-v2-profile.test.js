// v3.125.879 — Master Search agent / TL profile v2 layout
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ms = fs.readFileSync(path.join(root, 'masterSearch.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'mspV2.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('profile card has the four v2 sections and tabs', () => {
  for (const s of ['ov', 'iss', 'stk', 'pay']) assert.match(ms, new RegExp(`data-v2-sec="${s}"`));
  assert.match(ms, /data-v2-sec="team"/);
  assert.match(ms, /v2TabsHtml\(isTlP\(person\)\)/);
  assert.match(ms, /v2MonthTable\(/);
  assert.match(ms, /v2ClassTable\(/);
  assert.match(ms, /v2CallHtml\(/);
});

test('donuts sit inside the issuance section', () => {
  const i = ms.indexOf('data-v2-sec="iss"');
  const j = ms.indexOf('data-v2-sec="stk"');
  const d = ms.indexOf('${donutBlock}', i);
  assert.ok(i > 0 && d > i && d < j);
});

test('mspV2.css is linked and uses no purple or pink', () => {
  assert.match(html, /mspV2\.css\?v=\d+/);
  assert.doesNotMatch(css, /#(7c3aed|8b5cf6|a855f7|9333ea|6d28d9|5b21b6|ede9fe|ec4899|db2777|f472b6|e879f9|d946ef|c026d3)\b/i);
  assert.doesNotMatch(css, /\b(purple|violet|pink|magenta|fuchsia)\b/i);
});

test('v3: page-level tabs and mockup order', () => {
  assert.match(ms, /\['team', 'Team'\]/);
  assert.match(ms, /\['rec', 'Records'\]/);
  assert.match(ms, /class="msp-prof\$\{/);
  for (const [sel, n] of [['data-v2-sec="ov"', 10], ['data-v2-sec="team"', 20], ['#msp-rank', 21], ['data-v2-sec="iss"', 30], ['data-v2-sec="stk"', 40], ['data-v2-sec="pay"', 50], ['#msp-extras', 60]]) {
    assert.ok(css.includes(`${sel}`) && new RegExp(`${sel.replace(/[#\[\]"=]/g, (c) => '\\' + c)}[^{]*\\{ order: ${n}; \\}`).test(css), sel);
  }
});

test('v3.125.881: live-page fixes', () => {
  const newCss = fs.readFileSync(path.join(root, 'mspNew.css'), 'utf8');
  // old name header hidden inside the .msp-prof wrapper too
  assert.match(newCss, /\.msp-in > \.msp-prof > \.msp-hero:not\(\.msp-shell-hero\)/);
  // tabs stick under the measured top bar
  assert.match(css, /\.v3-tabs \{ position: sticky; top: var\(--msp-top, 64px\)/);
  assert.match(ms, /setProperty\('--msp-top'/);
  // stock class chips wrap
  assert.match(css, /\.msp-seg-cls \{ grid-template-columns: repeat\(auto-fill/);
  // issuance stacks
  assert.match(ms, /data-v2-sec="iss"><h4 class="v2-h">Issuance<\/h4><div class="v2-row v2-stack">/);
  // who to call has a visible Call header and a mobile fallback
  assert.match(ms, /<th scope="col" class="num">Call<\/th>/);
  assert.match(ms, /function v2Mob\(/);
  assert.match(ms, /can\('contacts'\)\) return ''/);
  // old 8-box team health hidden in the team card
  assert.match(css, /\.msp-team-card \.pi-boxes/);
});

test('v3.125.882: tabs clear the LIVE ticker, Team health full width', () => {
  assert.match(ms, /\.viewas-banner, #ux4-tick'\)/);
  assert.match(css, /\.msp-v2 \.msp-v2-sec > \.v2-solo \{ display: block !important/);
  assert.match(css, /data-v2-sec="team"\] \.msp-seg-ag \{ grid-template-columns: repeat\(auto-fit, minmax\(120px, 1fr\)\)/);
  assert.match(html, /mspV2\.css\?v=4/);
});
