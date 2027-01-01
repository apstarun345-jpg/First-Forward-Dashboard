// v3.125.1110 — a note is answered at once, its sheet row follows by itself (own lock: tagupsert), never twice
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
test('notes: instant answer, slow and busy Google, one row', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ff-notes-')), rows = new Map(), tries = []; let n = 0;
  const google = http.createServer((req, res) => { let t = ''; req.on('data', (d) => { t += d; }); req.on('end', async () => {
    const b = JSON.parse(t || '{}'); let out = { ok: false, error: 'unknown action' };
    if (b.action === 'tagupsert') { tries.push(b); await sleep(1200); if (++n === 1) out = { ok: false, error: 'temporary' }; else { b.keys.forEach((k, i) => { if (!rows.has(k)) rows.set(k, b.rows[i]); }); out = { ok: true, tab: b.tab, added: 1 }; } }
    res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(out)); }); });
  google.listen(0, '127.0.0.1'); await once(google, 'listening');
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, STORAGE_BACKEND: 'files', PORT: '0', DATA_DIR: dir, ADMIN_USER: 'owner', ADMIN_PASSWORD: 'initial-password', RENDER: '', APPS_SCRIPT_ALLOW_LOCAL: '1', APPS_SCRIPT_URL: `http://127.0.0.1:${google.address().port}/macros/s/mock/exec`, APPS_SCRIPT_SECRET: 'test-secret-0123456789abcdef' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    let log = ''; child.stderr.on('data', () => {}); const base = await new Promise((ok, no) => { child.stdout.on('data', (d) => { log += d; const m = log.match(/http:\/\/0\.0\.0\.0:(\d+)/); if (m && m[1] !== '0') ok(`http://127.0.0.1:${m[1]}`); }); setTimeout(() => no(new Error(log)), 15000).unref(); });
    const call = async (p, method = 'GET', body, cookie = '') => { const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', cookie, 'X-Forwarded-Proto': 'https' }, body: body && JSON.stringify(body) }); return { j: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };
    const admin = (await call('/api/auth/login', 'POST', { username: 'owner', password: 'initial-password' })).cookie, t = Date.now();
    const a = await call('/api/agent-notes', 'POST', { ch: 'ff', kind: 'tl', agentId: 'APN1', name: 'TEST TL', type: 'Hold', details: 'Hold', note: 'low issuance', stock: 5, month: 1, expected: '1' }, admin);
    assert.ok(Date.now() - t < 1000, `answered in ${Date.now() - t} ms`); assert.equal(a.j.item.sheet, 'pending');
    const state = async () => (await call('/api/agent-notes?ch=ff&kind=tl&id=APN1&name=TEST%20TL', 'GET', undefined, admin)).j.items[0].sheet;
    for (let i = 0; i < 40 && await state() !== 'saved'; i++) await sleep(300);
    assert.equal(await state(), 'saved'); assert.equal(rows.size, 1); const row = [...rows.values()][0]; assert.equal(row[4], 'TEST TL'); assert.equal(row[13], a.j.item.id);
    assert.equal(tries[0].positions.length, tries[0].header.length);
  } finally { child.kill(); google.close(); await fs.rm(dir, { recursive: true, force: true }); }
});
