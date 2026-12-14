import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// A frame time older than the start time made progress negative, and cubic easing then
// turned it into huge negative tile numbers. Every count-up must clamp progress at 0.
test('count-up progress never goes below zero', () => {
  assert.match(read('app.js'), /const p = Math\.max\(0, Math\.min\(elapsed \/ duration, 1\)\)/);
  assert.match(read('ui-extra.js'), /const k = Math\.max\(0, Math\.min\(1, \(now - t0\) \/ dur\)\)/);
  assert.match(read('ui-motion.js'), /const k = Math\.max\(0, Math\.min\(1, \(now - t0\) \/ D\)\)/);
  assert.match(read('hovercard.js'), /const p = Math\.max\(0, Math\.min\(1, \(t - t0\) \/ 650\)\)/);
});
