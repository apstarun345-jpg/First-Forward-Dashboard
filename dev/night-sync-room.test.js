// 21 Dec — (1) the nightly agent sync never found memory under its start line (server idles at ~340–410 MB): it now makes
// room first (caches, then the sheet copies) and starts if memory is then under the line; (2) the entity watch's Tag Assignment
// answer is not parsed again when Google sends the same answer (it froze the server ~2 s every 20–40 min).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const srv = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const body = (start, end) => { const i = srv.indexOf(start); assert.ok(i > 0, start); return srv.slice(i, srv.indexOf(end, i + start.length)); };

test('nightly sync: makes room when due and memory is a little above the start line, at most 3 tries a night', () => {
  assert.match(srv, /const TAG_SYNC_ROOM_FROM_MB = Number\(process\.env\.TAG_SYNC_ROOM_FROM_MB\) \|\| 430;/);
  assert.match(srv, /rssMB\(\) > TAG_SYNC_MAX_RSS_MB && rssMB\(\) <= TAG_SYNC_ROOM_FROM_MB && Date\.now\(\) >= \(tagSync\.retryAt \|\| 0\) && nightlyDue\(tagAgentsSnap && tagAgentsSnap\.at, tagSync\.attemptedWindow\) && tagSyncRoomDue\(\)/);
  assert.match(srv, /tagSyncMakeRoom\(\)\.then\(\(ok\) => \{ if \(ok\) bgQ\('tagAgentsNightly', \(\) => tagAgentsNightly\(\)\); \}\)/);
  const due = body('function tagSyncRoomDue()', '\n}\n');
  assert.match(due, /tagSyncRoom\.tries < 3 && Date\.now\(\) - tagSyncRoom\.lastAt > 20 \* 60e3/);
  const make = body('async function tagSyncMakeRoom(', '\nfunction tagAgentsNightly');
  assert.ok(make.indexOf('softTrim({ cacheAlways: true })') < make.indexOf("m.drop('making room for the agent sync')"), 'caches first, sheet copies only if still needed');
  assert.match(make, /if \(always \|\| now > TAG_SYNC_MAX_RSS_MB\) \{/);
  assert.match(make, /const ok = now <= TAG_SYNC_MAX_RSS_MB;/);
  assert.match(make, /finally \{ tagSyncRoom\.busy = false; \}/);
});

test('nightly sync: room-making never runs in safe mode, in the first 10 min, or before a postponed retry', () => {
  const line = srv.slice(srv.indexOf('!tagSyncRoom.busy'), srv.indexOf('tagSyncRoomDue())'));
  for (const bit of ['process.uptime() > 600', '!bootSafeMode()', 'Date.now() >= (tagSync.retryAt || 0)', '!tagSync.running']) assert.ok(srv.slice(srv.indexOf('!tagSync.running && !tagSyncRoom.busy') - 5, srv.indexOf('tagSyncRoomDue())')).includes(bit), bit);
  void line;
});

test('Tag Assignment live totals are reused when Google sends the same answer', () => {
  const f = body('async function liveGvDispatchRows(', '\nasync function loadDispatchAgents(');
  assert.match(f, /const bodyHash = crypto\.createHash\('sha1'\)\.update\(String\(out\.body \|\| ''\)\)\.digest\('base64'\);/);
  assert.match(f, /if \(gvLiveMemo\.key === memoKey && gvLiveMemo\.hash === bodyHash && gvLiveMemo\.live\) live = gvLiveMemo\.live;/);
  assert.ok(f.indexOf('gvLiveMemo.hash === bodyHash') < f.indexOf('parseGvizServer(out.body)'), 'checked before parsing');
  assert.match(f, /Object\.assign\(gvLiveMemo, \{ key: memoKey, hash: bodyHash, live \}\);/);
  // rows copy the totals (live entries are never changed after the parse)
  assert.match(f, /stock: \{ vc4: l\.vc4, comm: Math\.max\(0, l\.total - l\.vc4\), total: l\.total \}/);
});

test('21 Dec — the night sync gets all the room there is, its reads skip the gviz cache, and copies wait while it runs', () => {
  assert.match(srv, /if \(!manual\) await tagSyncMakeRoom\(\{ always: true \}\)\.catch\(\(\) => false\);/);
  const make = body('async function tagSyncMakeRoom(', '\nfunction tagAgentsNightly');
  assert.match(make, /if \(always \|\| now > TAG_SYNC_MAX_RSS_MB\) \{/);
  const sync = body('function syncTagAgents(', '\nfunction tagAgentsNightly');
  assert.match(sync, /const fresh = await fetchUpstream\(url\);/);
  assert.doesNotMatch(sync, /refreshCache\(url\)/);
  assert.match(body('async function ffMirrorTick(', '\n}\n'), /if \(tagSync\.running\) return;/);
});

test('21 Dec — EIR raw days are read and unzipped without holding the server, one day per turn', () => {
  const rows = body('async function eirRawRows(', '\nasync function eirRawSnapSave(');
  assert.match(rows, /nRead\+\+; await new Promise\(\(r\) => setImmediate\(r\)\);\n\s*const ent = await eirRawReadAsync\(d, cfg\);/);
  const rd = body('async function eirRawReadAsync(', '\nasync function eirRawFetchSpan(');
  assert.match(rd, /await gunzipAsync\(await fs\.readFile\(f\)\)/);
  assert.doesNotMatch(rd, /gunzipSync|readFileSync/);
});
