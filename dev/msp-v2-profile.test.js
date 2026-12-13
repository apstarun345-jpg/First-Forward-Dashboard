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
  assert.match(ms, /v2TabsHtml\(isTl\)/);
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
