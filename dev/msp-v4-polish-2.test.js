// v3.125.885 — Master Search v4 profile: TL last dispatch + What to do now spacing
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const ms = fs.readFileSync(fileURLToPath(new URL('../masterSearch.js', import.meta.url)), 'utf8');

test('TL last dispatch falls back to the dispatch ledger', () => {
  assert.match(ms, /data-v4-lastdisp="\$\{esc\(JSON\.stringify\(dispSpecOf\(/);
  assert.match(ms, /function fillV4LastDisp\(host\)/);
  assert.match(ms, /host\.innerHTML = strip\(person[^\n]*\n\s*try \{ fillV4LastDisp\(host\); \}/);
  assert.match(ms, /dispFetch\(sc\)\.then\(paint\)/);
});
test('What to do now: line text wrapped so flex gap only sits after the number', () => {
  assert.match(ms, /<li class="t-\$\{tone\}"><i>\$\{i \+ 1\}<\/i><span>\$\{txt\}<\/span><\/li>/);
});
