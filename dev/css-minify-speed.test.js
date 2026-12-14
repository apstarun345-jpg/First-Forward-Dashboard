/* v3.125.903 — minifyCss must stay linear: styles.css used to take ~4 min of CPU on the live server after each restart. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const body = src.slice(src.indexOf('function minifyCss(src) {'), src.indexOf('const CSS_BUNDLE = {'));
const minifyCss = new Function(`${body}; return minifyCss;`)();

test('minifyCss keeps strings, drops comments and extra spaces', () => {
  assert.equal(minifyCss('a  b'), 'a b');
  assert.equal(minifyCss('a { b : c ; }'), 'a{b : c;}');
  assert.equal(minifyCss('"x  y"  z'), '"x  y" z');
  assert.equal(minifyCss('a /* c */b'), 'a b');
  assert.equal(minifyCss('x"a\\"b"  y'), 'x"a\\"b" y');
  assert.equal(minifyCss('  /* only */  '), '');
});

test('minifyCss handles styles.css quickly', () => {
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const t = Date.now();
  const out = minifyCss(css);
  assert.ok(out.length > 0 && out.length < css.length);
  assert.ok(Date.now() - t < 2000, `took ${Date.now() - t} ms`);
});
