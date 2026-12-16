/* ⚡ Today feed speed: the app's auto sync must not force a Google re-read of the live feed, and a forced
   admin call within a minute of the last build reuses that build (17–37 s Google reads, 504-guard hits). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

function fnBody(src, header) {
  const start = src.indexOf(header);
  assert.ok(start >= 0, `${header} exists`);
  let depth = 0, i = src.indexOf('{', start);
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}' && --depth === 0) return src.slice(start, j + 1);
  }
  throw new Error(`no end for ${header}`);
}

test('change check after a refresh reads the server feed without forcing Google', () => {
  const body = fnBody(app, 'async function checkFeedChange(');
  assert.match(body, /today\(\{ nocache: true \}\)/);
  assert.doesNotMatch(body, /today\(\{ fresh: true \}\)/);
});

test('auto sync probes and light syncs without ?fresh=1; only a full manual sync forces', () => {
  const body = fnBody(app, 'async function syncNow(');
  assert.match(body, /probe = feedSig\(await FF\.data\.today\(\{ nocache: true \}\)\)/);
  assert.match(body, /lightSync\(false\)/);
  assert.match(body, /today\(o\.full \? \{ fresh: true \} : \{ nocache: true \}\)/);
});

test('server: a forced feed within 3 min of the last build is reused, refreshed in the background', () => {
  assert.match(server, /const TODAY_FORCE_REUSE_MS = 3 \* 60e3;/);
  const body = fnBody(server, 'async function todayFeed(');
  const reuse = body.indexOf('TODAY_FORCE_REUSE_MS');
  const build = body.indexOf('const job = (async');
  assert.ok(reuse > 0 && reuse < build, 'reuse check runs before a new build starts');
  assert.match(body, /if \(force && !bg && todayFeedCache\.body && Date\.now\(\) - todayFeedCache\.at < TODAY_FORCE_REUSE_MS\)/);
  assert.match(body, /todayFeed\(true, true\)/, 'an older reused feed is rebuilt in the background');
});
