/* 📥 v3.125.906 — "new data arrived" alerts (EIR / StockDataa / Tag Assignment). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describeArrival, arrivalNotification } from '../data-arrival.js';

const srv = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const mascot = readFileSync(new URL('../mascot.js', import.meta.url), 'utf8');
const settings = readFileSync(new URL('../settings.js', import.meta.url), 'utf8');

test('EIR — new rows are counted, latest date shown', () => {
  const r = describeArrival('EIR', '98416|2026-12-14', '99656|2026-12-15');
  assert.equal(r.delta, 1240);
  assert.equal(r.text, 'EIR: 1,240 new rows (now 99,656) · latest issue date 2026-12-15');
  assert.equal(r.voice, '1,240 new rows arrived in EIR.');
  assert.equal(r.link, '#/tagIssued');
});

test('EIR — same count (date text from another read method) or a 1-row header difference is not new data', () => {
  assert.equal(describeArrival('EIR', '99656|15/12/2026', '99656|2026-12-15'), null);
  assert.equal(describeArrival('EIR', '99656|x', '99657|x'), null);
  assert.equal(describeArrival('EIR', '99656|x', '99656|x'), null);
});

test('StockDataa — new tags and new agent allocations', () => {
  const r = describeArrival('StockDataa', '45000|2026-12-14|30000', '45320|2026-12-15|30120');
  assert.equal(r.text, 'StockDataa: 320 new tags · 120 more allocated to agents (now 45,320 tags)');
  assert.equal(r.kind, 'new');
  const moved = describeArrival('StockDataa', '45000|2026-12-14|30000', '45000|2026-12-15|30050');
  assert.equal(moved.text, 'StockDataa: 50 more allocated to agents (now 45,000 tags)');
  const left = describeArrival('StockDataa', '45000|d|30000', '44800|d|29800');
  assert.match(left.text, /200 tags left stock · 200 fewer allocated to agents/);
});

test('Tag Assignment — sheet counts, API hash, and a sheet↔API switch is only a baseline', () => {
  const s = describeArrival('Tag Assignment', '113000|90000', '113210|90100');
  assert.equal(s.text, 'Tag Assignment: 210 new tags in stock · 100 more assigned to agents (now 1,13,210 tags)');
  const api = describeArrival('Tag Assignment', '113000|9f3a2b1c', '113000|77aa01ff');
  assert.equal(api.text, 'Tag Assignment: tags moved between agents (now 1,13,000 tags)');
  const apiNew = describeArrival('Tag Assignment', '113000|9f3a2b1c', '113400|77aa01ff');
  assert.equal(apiNew.voice, '400 new GV tags arrived in Tag Assignment.');
  assert.equal(describeArrival('Tag Assignment', '113000|90000', '113000|77aa01ff'), null);
});

test('unknown sheet / empty signatures → nothing', () => {
  assert.equal(describeArrival('GV Master', '1|2', '3|4'), null);
  assert.equal(describeArrival('EIR', '', '5|x'), null);
  assert.equal(describeArrival('EIR', '|x', '5|x'), null);
});

test('one check → one English notification with all sheets', () => {
  const rows = [describeArrival('EIR', '100|a', '1340|b'), describeArrival('StockDataa', '10|a|5', '30|b|5')];
  const n = arrivalNotification(rows, Date.UTC(2026, 11, 16, 4, 30));
  assert.equal(n.routeKey, 'dataArrival');
  assert.equal(n.title, '📥 New data · EIR and StockDataa');
  assert.match(n.body, /^EIR: 1,240 new rows/);
  assert.match(n.body, /\nStockDataa: 20 new tags/);
  assert.match(n.body, /Checked at 10:00 IST$/);
  assert.equal(n.meta.dataArrival, true);
  assert.equal(n.meta.rows.length, 2);
  assert.equal(n.meta.voice, '1,240 new rows arrived in EIR. 20 new tags arrived in StockDataa.');
  assert.doesNotMatch(n.title + n.body + n.meta.voice, /\b(aaya|naya|nayi|hai|ho gaye)\b/i, 'English only');
  const one = arrivalNotification([describeArrival('EIR', '100|a', '1340|b')]);
  assert.equal(one.title, '📥 New data · EIR: +1,240 rows');
  assert.equal(arrivalNotification([null]), null);
});

test('server wiring — signature checks feed one alert, no rows kept', () => {
  assert.match(srv, /import \{ describeArrival, arrivalNotification[^}]*\} from '\.\/data-arrival\.js'/);
  assert.match(srv, /dataArrival: 'admin'/);
  assert.match(srv, /const changed = \[\], arrivals = \[\];/);
  assert.match(srv, /describeArrival\(t\.label, prev\.sig, sig\)/);
  assert.match(srv, /notifyDataArrival\(arrivals\);/);
  assert.match(srv, /notifyDataArrival\(\[describeArrival\(t\.label, prevSig, sig\.join\('\|'\)\)\]\)/);
  assert.match(srv, /function notifyDataArrival\(rows\)[\s\S]{0,200}feats\(\)\.dataArrival === false/);
  assert.match(srv, /return recordNotification\(payload\)/);
  assert.match(settings, /\['dataArrival', '📥 New data arrived'/);
  assert.match(mascot, /function dataArrivalItem\(x, link\)/);
  assert.match(mascot, /const arr = dataArrivalItem\(x, link\);/);
});

test('notifyDataArrival — same change never alerts twice', () => {
  const start = srv.indexOf('const dataArrivalLast');
  const fn = srv.slice(start, srv.indexOf('const cleanId', start));
  const sent = [];
  const ctx = {};
  new Function('ctx', 'feats', 'arrivalNotification', 'recordNotification', `${fn}; ctx.notify = notifyDataArrival;`)(
    ctx, () => ({}), arrivalNotification, (p) => { sent.push(p); return p; });
  const row = describeArrival('EIR', '100|a', '1340|b');
  assert.ok(ctx.notify([row]));
  assert.equal(ctx.notify([row]), null);
  assert.equal(sent.length, 1);
  assert.ok(ctx.notify([describeArrival('EIR', '1340|b', '2000|c')]));
  assert.equal(sent.length, 2);
});
