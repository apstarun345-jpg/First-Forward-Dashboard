// v3.125.888 — Master Search profile back to the earlier box layout; KPI details stays new
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const ms = read('masterSearch.js');
const msCode = ms.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
const html = read('index.html');
const styles = read('styles.css');
const sr = read('searchReport.js');

test('redesign stylesheets are gone and the profile uses the box layout', () => {
  assert.doesNotMatch(html, /mspV2\.css|mspV4\.css/);
  assert.ok(!fs.existsSync(path.join(root, 'mspV2.css')) && !fs.existsSync(path.join(root, 'mspV4.css')));
  assert.doesNotMatch(ms, /data-v2-sec=|msp-prof\.v4|v4-hero|fillV4LastDisp/);
  assert.match(ms, /msp-kpis msp-uni|msp-uni/);
  assert.match(html, /mspNew\.css\?v=\d+/);
});

test('KPI details keeps the new layout', () => {
  const kd = read('kpiDetail.js');
  assert.match(kd, /const K2_CLS = \{/);
});

test('restored page keeps English text and no purple or pink', () => {
  assert.doesNotMatch(ms, /#(7c3aed|8b5cf6|a855f7|9333ea|6d28d9|5b21b6|ede9fe|ec4899|db2777|f472b6|e879f9|d946ef|c026d3)\b/i);
  assert.match(ms, /text: 'GV\+FF', icon: '🔷'/);
  for (const t of ['Poori report', 'Yahin poori report', 'Agents & TLs — poori kundli', 'click karo', 'Pin karo', 'Report kholo', 'Last 7 din']) assert.ok(!msCode.includes(t), t);
});

test('same-name chips show the ID', () => {
  assert.match(ms, /const twinIdTxt = \(groups, gp\) =>/);
  assert.equal((ms.match(/\$\{twinIdTxt\(groups, gp\)\}/g) || []).length, 2);
});

test('login card rules stay scoped and the ID-less TL merge stays', () => {
  assert.match(styles, /\.auth-screen \.v4-card \{ display: flex; align-items: center/);
  assert.match(sr, /const idlessTlTwin = \(a, b\) => isTlKind\(a\.kind\) && isTlKind\(b\.kind\)/);
});
