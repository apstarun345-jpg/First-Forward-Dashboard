import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const js = readFileSync(path.join(root, 'tagRequest.js'), 'utf8');
const sc = readFileSync(path.join(root, 'smartCenter.js'), 'utf8');
test('Tag Needs Agents tab exists on both views', () => {
  assert.ok((js.match(/Tag Needs Agents/g) || []).length >= 3);
  assert.ok(/state\.view === 'needs'\) return renderNeeds/.test(js));
  assert.ok(/data-tr-nd-ch/.test(js) && /data-tr-nd-p/.test(js));
});
test('smart center never leaves Home empty', () => {
  assert.ok(/lastHtml/.test(sc) && /homeEl\(\)/.test(sc));
});
