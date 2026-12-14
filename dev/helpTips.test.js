// v3.125.890 — help tips and narrow-window bottom bar are wired in and versioned.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('index.html loads help tips and the new mobile-fix version', () => {
  const html = read('index.html');
  assert.match(html, /helpTips\.css\?v=1/);
  assert.match(html, /helpTips\.js\?v=2/);
  assert.match(html, /mobile-fix\.css\?v=9/);
});

test('help tips hide long notes but keep them in the page', () => {
  const js = read('helpTips.js');
  assert.match(js, /const MIN = 48/);
  assert.match(js, /p\.sub/);
  assert.match(js, /span\.dim/);
  assert.match(js, /classList\.add\('hlp-src'\)/);
  assert.doesNotMatch(js, /\.remove\(\)/);
  assert.match(js, /aria-label', 'More info'/);
  const css = read('helpTips.css');
  assert.match(css, /\.hlp-src\s*\{\s*display:\s*none/);
  assert.doesNotMatch(css, /pink|purple|magenta|violet/i);
});

test('bottom bar icons and help button are fixed for narrow windows', () => {
  const css = read('mobile-fix.css');
  assert.match(css, /#mobile-nav \.mobile-nav-item \.mnav-ico\s*\{[^}]*display:\s*block !important/);
  assert.match(css, /body\.has-mobile-nav #sr-hub\s*\{[^}]*var\(--mobile-nav-h/);
  assert.match(css, /#sr-hub \.sr-hn\s*\{\s*display:\s*none !important/);
});

test('version is bumped together', () => {
  assert.strictEqual(JSON.parse(read('package.json')).version, '3.125.899');
  assert.match(read('sw.js'), /apnapayment-v313399/);
  assert.ok(fs.existsSync(path.join(root, 'WHATS-NEW-v3.125.899.md')));
});
