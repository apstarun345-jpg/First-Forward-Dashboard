import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { startMockAppsScript } from './mock-apps-script.js';
import { AppsScriptStore } from '../apps-script-storage.js';

test('admin history-health retry is read-only, auth protected and updates health metadata', async () => {
  const previous = process.env.APPS_SCRIPT_ALLOW_LOCAL;
  process.env.APPS_SCRIPT_ALLOW_LOCAL = '1';
  const secret = 'local-recovery-health-secret-12345';
  const mock = await startMockAppsScript({ secret });
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ff-recovery-health-'));
  let child;
  try {
    const store = new AppsScriptStore({ url: mock.url, secret });
    const password = `salt:${crypto.scryptSync('local-password', 'salt', 64).toString('hex')}`;
    mock.records.users = store.encode('users', [
      { username: 'owner', name: 'Owner', role: 'admin', approved: true, password, permissions: [] },
      { username: 'agent', name: 'Agent', role: 'user', approved: true, password, permissions: ['home'] }
    ]);
    mock.records.settings = store.encode('settings', { brand: 'Recovery health fixture' });
    mock.records.sessions = store.encode('sessions', {});
    mock.records.resets = store.encode('resets', []);
    mock.records.notify = store.encode('notify', { items: [], watch: {}, push: [], tagRequests: [] });
    child = spawn(process.execPath, ['server.js'], { cwd: new URL('..', import.meta.url), env: {
      PATH: process.env.PATH, PORT: '0', DATA_DIR: dir, STORAGE_BACKEND: 'appsscript', APPS_SCRIPT_URL: mock.url,
      APPS_SCRIPT_SECRET: secret, APPS_SCRIPT_ALLOW_LOCAL: '1', ADMIN_USER: '', ADMIN_PASSWORD: '', RENDER: ''
    }, stdio: ['ignore', 'pipe', 'pipe'] });
    let logs = '';
    const base = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('startup timeout: ' + logs)), 20000);
      const read = (b) => { logs += b; const m = /First Forward Dashboard → http:\/\/0\.0\.0\.0:(\d+)/.exec(logs); if (m) { clearTimeout(timer); resolve(`http://127.0.0.1:${m[1]}`); } };
      child.stdout.on('data', read); child.stderr.on('data', read);
      child.once('exit', (n) => { clearTimeout(timer); reject(new Error(`exit ${n}: ${logs}`)); });
    });
    for (const file of ['background-queue.js', 'recovery-monitor.js']) {
      const r = await fetch(`${base}/${file}`); assert.equal(r.status, 404, 'backend modules must not be served');
    }
    const call = (cookie = '') => fetch(base + '/api/storage/history/check', { method: 'POST', headers: { cookie } });
    assert.equal((await call()).status, 403);
    const login = async (username) => {
      const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'local-password' }) });
      assert.equal(r.status, 200); return r.headers.get('set-cookie').split(';')[0];
    };
    const agent = await login('agent'); assert.equal((await call(agent)).status, 403);
    const owner = await login('owner'); const r = await call(owner); assert.equal(r.status, 200);
    const out = await r.json(); assert.equal(out.recoverable.error, null); assert.ok(out.recoverable.lastSuccessAt);
    assert.equal(out.recoverable.pending, false);
    const health = await (await fetch(base + '/api/health')).json();
    assert.equal(health.storage.recoverable.lastSuccessAt, out.recoverable.lastSuccessAt);
    assert.equal(health.storage.recoverable.error, null); assert.equal(health.storage.error, null);
    assert.ok(mock.calls.some((c) => c.action === 'history'));
    assert.equal(mock.appends.length, 0);
    // Login/migration can legitimately re-encrypt users; identities/passwords must not be restored or replaced.
    const savedUsers = store.decode('users', mock.records.users);
    assert.deepEqual(savedUsers.map((u) => u.username), ['owner', 'agent']);
    assert.ok(savedUsers.every((u) => u.password === password));
  } finally {
    if (child && child.exitCode === null) { const exited = once(child, 'exit'); child.kill('SIGKILL'); await exited; }
    await mock.close(); await fs.rm(dir, { recursive: true, force: true });
    if (previous === undefined) delete process.env.APPS_SCRIPT_ALLOW_LOCAL; else process.env.APPS_SCRIPT_ALLOW_LOCAL = previous;
  }
});
