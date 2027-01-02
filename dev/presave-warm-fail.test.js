/* Presave warm: say which queries fail and why, and drop the ones Google calls invalid. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import zlib from 'node:zlib';

const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const fnSrc = (name) => { const i = src.indexOf(`function ${name}(`); let d = 0, j = src.indexOf('{', i); for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(i, j + 1); };

const gvizFailWhy = new Function(`${fnSrc('gvizFailWhy')}; return gvizFailWhy;`)();

test('gvizFailWhy names the reason', () => {
  assert.equal(gvizFailWhy(404, ''), 'HTTP 404');
  const bad = 'google.visualization.Query.setResponse({"status":"error","errors":[{"reason":"invalid_query","message":"INVALID_QUERY","detailed_message":"Invalid query: Column [BZ] does not exist in table."}]});';
  assert.equal(gvizFailWhy(200, bad), 'invalid_query: Invalid query: Column [BZ] does not exist in table.');
  assert.equal(gvizFailWhy(200, '<html>sign in</html>'), 'no data');
});

test('hotForget removes invalid queries from the saved list', () => {
  const persisted = [];
  const db = { settings: { hotUrls: { at: 5, n: 3, blob: zlib.gzipSync(Buffer.from(JSON.stringify(['a', 'b', 'c']))).toString('base64') } } };
  const HOT = new Map([['b', {}], ['c', {}]]);
  const dead = [];   // 22 Dec — invalid queries are also remembered for 7 days (hotMarkDead)
  const hotForget = new Function('db', 'HOT', 'zlib', 'persist', 'console', 'hotMarkDead', `${fnSrc('hotForget')}; return hotForget;`)(db, HOT, zlib, (k) => { persisted.push(k); return Promise.resolve(); }, { log: () => {} }, (urls) => dead.push(...urls));
  assert.equal(hotForget(new Set(['b'])), 1);
  assert.deepEqual(JSON.parse(zlib.gunzipSync(Buffer.from(db.settings.hotUrls.blob, 'base64')).toString()), ['a', 'c']);
  assert.equal(db.settings.hotUrls.n, 2);
  assert.equal(HOT.has('b'), false);
  assert.deepEqual(persisted, ['settings']);
  assert.deepEqual(dead, ['b']);
  assert.equal(hotForget(new Set(['zzz'])), 0);
  assert.deepEqual(dead, ['b', 'zzz']);
});

test('hotWarm logs the failed queries', () => {
  const w = fnSrc('hotWarm');
  assert.match(w, /refreshCacheWhy\(u\)/);
  assert.match(w, /presave warm failed: /);
  assert.match(w, /hotForget\(dead\)/);
});
