// v3.125.889 — the login screen must close after sign-in (login.css display: block !important beat [hidden])
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const read = (f) => fs.readFileSync(fileURLToPath(new URL(`../${f}`, import.meta.url)), 'utf8');
const css = read('login.css');
const auth = read('auth.js');
const html = read('index.html');

test('login.css lets [hidden] win over the lg-on display rule', () => {
  assert.match(css, /#auth-screen\.lg-on \{[^}]*display: block !important/);
  assert.match(css, /#auth-screen\[hidden\], #auth-screen\.lg-on\[hidden\] \{ display: none !important; \}/);
});

test('hideScreen drops lg-on, hides inline and empties the screen', () => {
  const m = /function hideScreen\(\) \{([\s\S]*?)\n  \}/.exec(auth);
  assert.ok(m, 'hideScreen found');
  assert.match(m[1], /el\.hidden = true/);
  assert.match(m[1], /el\.classList\.remove\('lg-on'\)/);
  assert.match(m[1], /el\.style\.display = 'none'/);
  assert.match(m[1], /el\.innerHTML = ''/);
  assert.match(auth, /el\.hidden = false; el\.style\.display = '';/);
});

test('new login files reach browsers', () => {
  assert.match(html, /login\.css\?v=2"/);
  assert.match(html, /auth\.js\?v=93"/);
});
