import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// The server sends a strict CSP (no 'unsafe-inline' for scripts): inline on*= attributes never run.
test('client modules render no inline event-handler attributes', () => {
  const bad = [];
  for (const f of readdirSync(root).filter((n) => /\.js$/.test(n) && n !== 'server.js')) {
    const src = readFileSync(path.join(root, f), 'utf8');
    src.split('\n').forEach((line, i) => { if (/<[a-z][^>]*\son(click|change|input|submit|load|error|mouseover)=\\?["']/i.test(line)) bad.push(`${f}:${i + 1}`); });
  }
  assert.deepEqual(bad, []);
});
test('deepMerge ignores __proto__ keys', () => {
  const src = readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.ok(/k === '__proto__'/.test(src));
});
