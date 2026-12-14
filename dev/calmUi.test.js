// v3.125.890 — Smart alerts, no popups, Tag Request form, tidy top bar, days of stock left.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(root, f), 'utf8');

test('A · activity types do not count toward the bell badge', () => {
  const js = read('notifications.js');
  assert.match(js, /ACTIVITY_TYPES = new Set\(\['activity', 'click', 'search', 'login'\]\)/);
  assert.match(js, /x\.local && !isActivity\(x\) && itemUnread\(x\)/);
  assert.match(js, /out\.unreadImportant !== undefined/);
  assert.match(js, /data-notify-type="__team"/);
  assert.match(js, /Needs you/);
  const server = read('server.js');
  assert.match(server, /unreadImportant = unreadList\.filter/);
  assert.match(server, /sendJson\(res, 200, \{ items, unread, unreadImportant/);
});

test('B · sound and mic prompts are top-bar chips, not popups', () => {
  assert.match(read('officeBell.js'), /class="calm-chip" id="ff-sound-chip"/);
  const a = read('assistant.js');
  assert.match(a, /function showMicChip/);
  assert.doesNotMatch(a, /U\.toast\(`👂 Wake word/);
  assert.match(read('app.js'), /el\.classList\.contains\('calm-chip'\)/);
});

test('C · Tag Request items card stacks instead of squeezing', () => {
  assert.match(read('calmUi.css'), /\.tr-items-card \.tr-form-extra \{ display: flex !important; flex-direction: column/);
});

test('D · tidy top bar: Install App in the menu, one icon, ticker hidden while empty', () => {
  assert.doesNotMatch(read('app.js'), /el\.id === 'pwa-install' \|\| el\.id === 'top-refresh'/);
  assert.match(read('calmUi.css'), /#notification-btn svg\.ff-ico \{ display: none !important; \}/);
  const ux = read('ux4.js');
  assert.match(ux, /classList\.toggle\('is-empty', !L\.length\)/);
  assert.doesNotMatch(ux, /Live news is loading/);
  assert.match(read('ux4.css'), /#ux4-tick\.is-empty \{ display: none !important; \}/);
});

test('E · days of stock left card with green, amber and red bands', () => {
  const s = read('stock.js');
  assert.match(s, /function daysLeftCard\(P\)/);
  assert.match(s, /days >= 60 \? 'ok' : days >= 30 \? 'warn' : 'low'/);
  assert.match(s, /\$\{daysLeftCard\(P\)\}/);
});

test('calmUi.css is linked before look3.css and uses no pink or purple', () => {
  const html = read('index.html');
  const calm = html.indexOf('calmUi.css?v=2'), look3 = html.indexOf('look3.css');
  assert.ok(calm > 0 && calm < look3);
  assert.match(html, /app\.js\?v=128/);
  assert.match(html, /ux4\.js\?v=4/);
  const css = read('calmUi.css') + read('notifyPanel.css');
  assert.doesNotMatch(css, /pink|purple|magenta|violet|#a855f7|#ec4899|#d946ef/i);
});

test('F · one search box: the extra pill goes once the full search box mounts', () => {
  const l3 = read('look3.js');
  assert.match(l3, /D\.getElementById\('master-search'\) && D\.getElementById\('l3-search'\)\) syncSearchPill\(\)/);
  assert.match(read('index.html'), /look3\.js\?v=4/);
  assert.match(read('masterSearch.js'), /placeholder="Search agent, TL, ID, barcode or VRN"/);
});

test('G · six tiles show as even rows, Needs attention first', () => {
  const css = read('calmUi.css');
  assert.match(css, /:has\(> \.kpi:nth-child\(6\):last-child\) \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\) !important; \}/);
  const perf = read('performance.js');
  const grid = perf.indexOf('el.innerHTML = `<div class="kpi-grid six">');
  assert.ok(perf.indexOf('kpi g8 kpi-attn', grid) < perf.indexOf('list=perf.agents"><div class="kpi-top"><span class="kpi-title">Agents', grid));
});

test('H · saved header and tiles show while a page loads again', () => {
  const app = read('app.js');
  assert.match(app, /function savePageSnap\(root, routeKey\)/);
  assert.match(app, /const snap = readPageSnap\(routeKey\);/);
  assert.match(app, /Updating · last saved/);
  assert.match(app, /FF\.auth\.viewingAs && FF\.auth\.viewingAs\(\)\)\) return ''/);
  assert.match(app, /class="page-snap-body" inert aria-hidden="true"/);
});

test('I · Performance header: Share menu, no second Refresh', () => {
  const perf = read('performance.js');
  assert.match(perf, /<details class="head-share"><summary class="btn">📤 Share ▾<\/summary>/);
  assert.match(perf, /Open sheet →/);
  assert.doesNotMatch(perf, /<button class="btn primary" data-action="refresh">↻ Refresh<\/button>\$\{FF\.auth\.can\('sheet:REPORT'\)/);
});

test('Share menu items keep dark readable text inside the dark page head', () => {
  const css = read('calmUi.css');
  assert.match(css, /html\.ff-look3 body #main \.page-head \.head-share-pop \.btn[^{]*\{[^}]*-webkit-text-fill-color: #0f172a !important/);
});
