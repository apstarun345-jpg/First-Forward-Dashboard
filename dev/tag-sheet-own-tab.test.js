/* v3.125.1000 — every item only in its own tab: Material asked with FASTag ticked but no tag quantity → no row in Tag Requests. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { startMockAppsScript } from './mock-apps-script.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'test-secret-0123456789abcdef';

async function startServer(dir, mockUrl) {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, STORAGE_BACKEND: 'files', PORT: '0', DATA_DIR: dir, ADMIN_USER: 'owner', ADMIN_PASSWORD: 'initial-password', RENDER: '', APPS_SCRIPT_ALLOW_LOCAL: '1', APPS_SCRIPT_URL: mockUrl, APPS_SCRIPT_SECRET: SECRET },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let logs = '';
  child.stderr.on('data', (d) => { logs += d; });
  const ready = new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => {
      logs += d;
      const m = logs.match(/http:\/\/0\.0\.0\.0:(\d+)/);
      if (m && m[1] !== '0') resolve(`http://127.0.0.1:${m[1]}`);
    });
    child.on('exit', (code) => reject(new Error(`Server exited ${code}: ${logs}`)));
  });
  const base = await Promise.race([ready, new Promise((_, reject) => { const t = setTimeout(() => reject(new Error(`startup timeout: ${logs}`)), 10000); t.unref(); })]);
  return { child, base, async stop() { if (child.exitCode !== null) return; child.kill('SIGTERM'); await once(child, 'exit'); } };
}

async function jsonCall(base, route, method = 'GET', body, cookie = '') {
  const res = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json', cookie, 'X-Forwarded-Proto': 'https' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  return { res, json, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));


const agentsBody = (itemName, withQty) => ({
  itemName, serialNumber: 'SN-1234', deviceName: 'Mantra MFS100', materialDescription: 'Cable',
  employee: { name: 'Emp One' }, note: 'bio test',
  agents: [{ agentId: '1001', name: 'Rahul Sharma', mobile: '9876543210', address: 'House 1 Street 2 Area', pincode: '110001', channel: 'ff', tl: 'TL One',
    rows: withQty ? [{ cls: 'VC4', approved: 5, requested: 5, last: 1, cur: 1, stock: 1 }] : [] }]
});

for (const [label, item, qty, main] of [['FASTag ticked, no quantity', 'FASTag + Matarial', false, 0], ['FASTag with quantity', 'FASTag + Matarial', true, 1], ['Material only', 'Matarial', false, 0]]) {
  test(`own tab only: ${label}`, async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'apna-own-'));
    const mock = await startMockAppsScript({ secret: SECRET });
    let server;
    try {
      server = await startServer(dir, mock.url);
      const admin = (await jsonCall(server.base, '/api/auth/login', 'POST', { username: 'owner', password: 'initial-password' })).cookie;
      const put = await jsonCall(server.base, '/api/tag-request-sheet', 'PUT', { config: { enabled: true, tab: 'Tag Requests', rowMode: 'agent-class-gap', columnMap: { date: 'A', agent: 'B', agentId: 'C', cls: 'D', approved: 'E' }, items: { mat: { enabled: true, tab: 'Material' } } } }, admin);
      assert.equal(put.res.status, 200, JSON.stringify(put.json));
      if (item.includes('FASTag') && !qty) {   // v3.125.1002 — both ticked = both must be filled
        const no = await jsonCall(server.base, '/api/tag-requests', 'POST', { ...agentsBody(item, qty), matQty: 1 }, admin);
        assert.equal(no.res.status, 400); assert.match(no.json.error, /FASTag is ticked/);
        assert.equal((await jsonCall(server.base, '/api/tag-requests', 'GET', undefined, admin)).json.requests.length, 0);
        return;
      }
      const created = await jsonCall(server.base, '/api/tag-requests', 'POST', { ...agentsBody(item, qty), matQty: 1 }, admin);
      assert.equal(created.res.status, 201, JSON.stringify(created.json));
      assert.equal(created.json.request.itemName, main ? 'FASTag + Matarial' : 'Matarial');
      await jsonCall(server.base, `/api/tag-requests/${encodeURIComponent(created.json.request.id)}`, 'PUT', { status: 'approved' }, admin);
      await sleep(3000);
      const count = (tab) => mock.appends.filter((t) => t.tab === tab).flatMap((t) => t.rows).filter((r) => r.some((c) => String(c || '').trim())).length;
      assert.equal(count('Material'), 1, JSON.stringify([mock.appends, (await jsonCall(server.base, '/api/tag-requests', 'GET', undefined, admin)).json.requests[0]])); assert.equal(count('Tag Requests'), main);
      const list = await jsonCall(server.base, '/api/tag-requests', 'GET', undefined, admin), r = list.json.requests[0];
      assert.deepEqual(Object.keys(r.sheetPartsDone).sort(), main ? ['ff', 'mat'] : ['mat']); assert.ok(r.sheetSync && !r.sheetSync.error);
    } finally { if (server) await server.stop(); await mock.close?.(); await fs.rm(dir, { recursive: true, force: true }); }
  });
}
