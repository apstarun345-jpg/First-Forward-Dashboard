import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
test('the check for a new daily sheet never asks a copy in memory', () => {
  const f = /async function checkDailyVersions[\s\S]*?\n\}\n/.exec(src)[0];
  const calls = f.match(/gvizPageServerInner\([^)]*\)/g); assert.ok(calls.length); for (const c of calls) assert.match(c, /, true\)$/);
  assert.match(src, /\(direct \? fetchUpstreamGoogle : fetchUpstream\)/);
});
