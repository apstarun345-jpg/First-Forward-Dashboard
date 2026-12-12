import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const html = source('index.html');
const css = source('mobile-polish.css');

test('mobile-polish.css is the last stylesheet so no later layer undoes the phone fixes', () => {
  const links = [...html.matchAll(/<link rel="stylesheet" href="([^"?]+)/g)].map((m) => m[1]);
  assert.equal(links[links.length - 1], 'mobile-polish.css');
});

test('every mobile-polish rule is scoped to phones so desktop does not change', () => {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [...body.matchAll(/([^{}@]+)\{[^{}]*\}/g)].map((m) => m[1].trim()).filter(Boolean);
  assert.ok(selectors.length > 5);
  for (const sel of selectors) {
    for (const part of sel.split(',')) assert.match(part.trim(), /^html\.mobile-ui/, `unscoped selector: ${part.trim()}`);
  }
});

test('agent profile KPI boxes drop the forced 4 columns on phones', () => {
  assert.match(css, /html\.mobile-ui \.msp-in \.msp-kpis\.msp-uni\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\) !important;/);
});

test('wide auto-fit card grids shrink to the screen on phones', () => {
  for (const cls of ['radar-grid', 'kd-grid', 'gs-grid2', 'dispatch-slip', 'as-two', 'notify-route-grid']) {
    assert.match(css, new RegExp(`html\\.mobile-ui \\.${cls}`), cls);
  }
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /minmax\((3\d\d)px/, 'every wide minimum is wrapped in min(100%, …)');
  assert.doesNotMatch(css, /purple|pink|#a855f7|#ec4899/i);
});
