// Pages must not look like they restart: a background redraw keeps the page on screen until the new one is
// ready, several redraws in a row become one, and a tab on screen is never reloaded for a new version.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

function fnSource(name) {
  const start = app.indexOf(`function ${name}(`);
  assert.ok(start > 0, `${name} exists`);
  let i = app.indexOf('{', start), depth = 0;
  for (; i < app.length; i++) { if (app[i] === '{') depth++; else if (app[i] === '}' && --depth === 0) break; }
  return app.slice(start, i + 1);
}

// --- tiny DOM, just enough for the swap helpers -----------------------------------------------------
class El {
  constructor(tag, id) { this.nodeType = 1; this.tag = tag; this.id = id || ''; this.childNodes = []; this.parentNode = null; this.style = {}; this.inert = false; const cl = new Set(); this.classList = { add: (c) => cl.add(c), contains: (c) => cl.has(c) }; }
  appendChild(n) { if (n.parentNode) n.parentNode._drop(n); n.parentNode = this; this.childNodes.push(n); return n; }
  insertBefore(n, ref) { if (n.parentNode) n.parentNode._drop(n); n.parentNode = this; this.childNodes.splice(this.childNodes.indexOf(ref), 0, n); return n; }
  _drop(n) { this.childNodes = this.childNodes.filter((c) => c !== n); n.parentNode = null; }
  remove() { if (this.parentNode) this.parentNode._drop(this); }
  removeAttribute(a) { if (a === 'id') this.id = ''; }
  querySelectorAll(sel) { assert.equal(sel, '[id]'); const out = []; const walk = (n) => n.childNodes.forEach((c) => { if (c.id) out.push(c); walk(c); }); walk(this); return out; }
  querySelector() { return null; }
}

function helpers() {
  const src = `let softSwap = null; let current = { token: 1 };\n${fnSource('softSwapStart')}\n${fnSource('softSwapEnd')}\nasync ${fnSource('softSettle')}\nreturn { softSwapStart, softSwapEnd, softSettle, get active() { return softSwap; } };`;
  const getComputedStyle = () => ({ position: 'static', paddingTop: '18px', paddingLeft: '22px', paddingRight: '22px' });
  return new Function('getComputedStyle', 'setTimeout', 'clearTimeout', src)(getComputedStyle, () => 0, () => {});
}

test('background redraw keeps the old page on screen until the new page is ready, then swaps once', () => {
  const h = helpers();
  const main = new El('main', 'main');
  const oldPage = new El('div'); const oldTile = new El('div', 'home-kpi'); oldPage.appendChild(oldTile); main.appendChild(oldPage);
  const root = new El('div'); const chSw = new El('div');
  const sw = h.softSwapStart(main, root, chSw);
  assert.ok(main.childNodes.includes(oldPage), 'old page still shown while the new one builds');
  assert.equal(root.style.visibility, 'hidden');
  assert.equal(root.style.position, 'absolute');
  assert.equal(root.style.top, '18px');
  assert.ok(root.classList.contains('page-soft'), 'no fade-in on the swapped page');
  assert.equal(oldTile.id, '', 'old ids dropped so the new page finds its own elements');
  assert.equal(oldPage.inert, true);
  assert.equal(main.style.position, 'relative');
  h.softSwapEnd(sw, true);
  assert.deepEqual(main.childNodes, [chSw, root], 'old page gone, channel switch + new page left');
  assert.equal(root.style.visibility, '');
  assert.equal(root.style.position, '');
  assert.equal(main.style.position, undefined);
  assert.equal(h.active, null);
});

test('a failed or superseded background redraw keeps the good page as it was', () => {
  const h = helpers();
  const main = new El('main', 'main');
  const oldPage = new El('div'); const tile = new El('div', 'kpi-1'); oldPage.appendChild(tile); main.appendChild(oldPage);
  const root = new El('div');
  const sw = h.softSwapStart(main, root, null);
  h.softSwapEnd(sw, false);
  assert.deepEqual(main.childNodes, [oldPage]);
  assert.equal(tile.id, 'kpi-1', 'ids are back');
  assert.equal(oldPage.inert, false);
  // a newer redraw ends an older one first
  const r1 = new El('div'); const s1 = h.softSwapStart(main, r1, null);
  const r2 = new El('div'); const s2 = h.softSwapStart(main, r2, null);
  assert.ok(!main.childNodes.includes(r1), 'older hidden page removed');
  h.softSwapEnd(s1, true);   // stale handle does nothing
  assert.ok(main.childNodes.includes(oldPage));
  h.softSwapEnd(s2, true);
  assert.deepEqual(main.childNodes, [r2]);
});

test('renderCurrent uses the swap only for background redraws of the page already shown', () => {
  const rc = fnSource('renderCurrent');
  assert.match(rc, /const soft = \(!!\(ctx && ctx\.bgUpdated\) \|\| calm\) && !!shownRoot/);
  assert.match(rc, /if \(soft\) sw = softSwapStart\(main, root, chSw\);/);
  assert.match(rc, /if \(sw\) softSwapEnd\(sw, false\);\s*else if \(token === current\.token\) root\.innerHTML = U\.errorBox/);
  assert.match(rc, /await softSettle\(root, token, 1500\)/);
  assert.match(rc, /applySavedTweaks\(root\);\s*softSwapEnd\(sw, true\);/);
  assert.match(css, /#main > \.page\.page-soft \{ animation: none !important; \}/);
  assert.match(fnSource('runOdometerCounters'), /closest\('\.page-soft'\)/, 'numbers do not count up again on a background redraw');
});

test('several background redraws in a short window become one', async () => {
  const src = fnSource('softRender').replace('function softRender', 'function softRenderX');
  let calls = 0;
  const softRenderX = new Function('softRenderNow', `let softQueued = null; ${src}; return softRenderX;`)(() => { calls++; return 'drawn'; });
  const all = await Promise.all([softRenderX(), softRenderX(), softRenderX()]);
  assert.equal(calls, 1);
  assert.deepEqual(all, ['drawn', 'drawn', 'drawn']);
  await softRenderX();
  assert.equal(calls, 2, 'a later redraw still happens');
});

test('a tab on screen is never reloaded for a new version, only a background tab left alone', () => {
  const cv = fnSource('checkVersion');
  assert.match(cv, /const away = document\.visibilityState === 'hidden' && Date\.now\(\) - lastActAt >= 10 \* 60e3;/);
  assert.match(cv, /if \(built && v !== built && away && !sessionStorage\.getItem/);
  assert.doesNotMatch(cv, /!busy/);
});
