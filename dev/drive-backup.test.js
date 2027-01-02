/* v3.125.1137 — Drive backup: pieces, only changed files, half-written files, restore with md5 check. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createDriveBackup, piecesOf, fromPieces, tabOf, CHUNK } from '../drive-backup.js';

function fakeSheet() {
  const tabs = new Map(), calls = [];
  const call = async (action, x) => {
    calls.push(action);
    if (x.spreadsheetId !== 'SHEET') throw new Error('wrong sheet');
    if (action === 'sheettest') return { ok: true, exists: tabs.has(x.tab), spreadsheetId: 'SHEET' };
    if (action === 'appendrows') { if (!tabs.has(x.tab)) tabs.set(x.tab, [x.header[0]]); return { ok: true }; }
    if (action === 'writecells') { const t = tabs.get(x.tab); if (!t) throw new Error('no tab'); for (const w of x.writes) t[w.row - 1] = w.value; return { ok: true }; }
    if (action === 'readrange') { const t = tabs.get(x.tab) || []; return { ok: true, rows: t.slice(x.startRow - 1).map((v) => [v == null ? '' : v]) }; }
    throw new Error(action);
  };
  return { tabs, calls, call };
}

test('pieces survive the round trip and never look like numbers', () => {
  const buf = crypto.randomBytes(CHUNK * 2);
  const p = piecesOf(buf);
  assert.ok(p.length >= 3 && p.every((c) => c.startsWith('b') && c.length <= CHUNK + 1));
  assert.deepEqual(fromPieces(p), buf);
  assert.equal(tabOf('raw-archive/ff-2026-10.json.gz'), 'raw-archive__ff-2026-10.json.gz');
});

test('copies every file once, then only what changed, and brings back missing files', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dbk-'));
  await fs.mkdir(path.join(dir, 'raw-archive'));
  const big = crypto.randomBytes(120000), small = Buffer.from('hello');
  await fs.writeFile(path.join(dir, 'raw-archive', 'ff-2026-10.json.gz'), big);
  await fs.writeFile(path.join(dir, 'raw-archive', 'x.tmp'), 'skip');
  await fs.writeFile(path.join(dir, 'month-counts.json.gz'), small);
  await fs.writeFile(path.join(dir, 'drive-backup.json'), JSON.stringify({ sheetId: 'SHEET' }));
  const G = fakeSheet();
  const mk = () => createDriveBackup({ dataDir: dir, call: G.call, dirs: ['raw-archive', 'side-archive'], files: ['month-counts.json.gz', 'agent-days.json.gz'] });
  let B = mk();
  let s = await B.run();
  assert.equal(s.err, ''); assert.equal(s.sent, 2); assert.equal(s.files, 2);
  assert.ok(!G.tabs.has('raw-archive__x.tmp'));
  const t = G.tabs.get('raw-archive__ff-2026-10.json.gz'); const meta = JSON.parse(t[0]);
  assert.equal(meta.n, t.length - 1); assert.deepEqual(fromPieces(t.slice(1)), big);

  const before = G.calls.length; s = await B.run(); assert.equal(s.sent, 0); assert.ok(G.calls.length - before <= 0, 'nothing sent when nothing changed');

  // file gets smaller: old extra pieces are emptied
  await fs.writeFile(path.join(dir, 'raw-archive', 'ff-2026-10.json.gz'), small);
  B = mk(); s = await B.run(); assert.equal(s.sent, 1);
  const t2 = G.tabs.get('raw-archive__ff-2026-10.json.gz'); assert.deepEqual(fromPieces(t2.slice(1)), small);
  assert.ok(t2.slice(2).every((c) => c === ''));

  // the Mac loses the archive: restore brings it back, checked
  await fs.rm(path.join(dir, 'raw-archive', 'ff-2026-10.json.gz'));
  const r = await mk().restore();
  assert.deepEqual(r.restored, ['raw-archive/ff-2026-10.json.gz']); assert.deepEqual(r.broken, []);
  assert.deepEqual(await fs.readFile(path.join(dir, 'raw-archive', 'ff-2026-10.json.gz')), small);

  // a damaged copy is not written
  await fs.rm(path.join(dir, 'month-counts.json.gz'));
  G.tabs.get('month-counts.json.gz')[1] = 'bAAAA';
  const r2 = await mk().restore();
  assert.deepEqual(r2.broken, ['month-counts.json.gz']);
  await assert.rejects(fs.access(path.join(dir, 'month-counts.json.gz')));
});

test('no sheet set: nothing is sent', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dbk-'));
  const G = fakeSheet();
  const s = await createDriveBackup({ dataDir: dir, call: G.call, dirs: [], files: [] }).run();
  assert.match(s.err, /No backup sheet/); assert.equal(G.calls.length, 0);
});

test('server wires it on the Mac only, admin only', async () => {
  const src = await fs.readFile(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /if \(SITE_COPY\) \{ setTimeout\(\(\) => \{ driveBackup\.run\(\)/);
  assert.match(src, /b\.drive === 'restore'/);
  assert.match(src, /user\.role === 'admin'\) \{ try \{ drive = await driveBackup\.status\(\)/);
});
