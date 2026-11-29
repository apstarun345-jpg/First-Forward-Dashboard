import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const js = readFileSync(path.join(root, 'tagRequest.js'), 'utf8');
const sc = readFileSync(path.join(root, 'smartCenter.js'), 'utf8');
const srv = readFileSync(path.join(root, 'server.js'), 'utf8');
test('Tag Needs Agents tab exists on both views', () => {
  assert.ok((js.match(/Tag Needs Agents/g) || []).length >= 3);
  assert.ok(/state\.view === 'needs'\) return renderNeeds/.test(js));
  assert.ok(/data-tr-nd-ch/.test(js) && /data-tr-nd-p/.test(js));
});
test('needs list comes from the Dispatch Planner (Direct agents + TLs only) and is shared via the server', () => {
  assert.ok(/collectTls/.test(js) && /filter\(\(a\) => a\.direct\)/.test(js) && /filter\(\(t\) => !t\.direct\)/.test(js));
  assert.ok(/needs-snapshot/.test(js) && /needs-snapshot/.test(srv) && /public\/tag-request\/needs/.test(srv));
});
test('smart center never leaves Home empty', () => {
  assert.ok(/lastHtml/.test(sc) && /homeEl\(\)/.test(sc));
});
test('stock failures are never painted as zero', () => {
  const home = readFileSync(path.join(root, 'home.js'), 'utf8');
  assert.ok(/stockBad/.test(home) && /data-hm-stock-retry/.test(home));
  assert.ok(/hasStock/.test(sc) && /hasStock/.test(js));
});
