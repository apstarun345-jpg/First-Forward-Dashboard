// v3.125.1087 — repeat material / device, end to end: warning before sending, highlight for admin and employee, notification, and still there
// after a restart when the first request has left the list of 500.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
async function start(dir) {
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, STORAGE_BACKEND: 'files', PORT: '0', DATA_DIR: dir, ADMIN_USER: 'owner', ADMIN_PASSWORD: 'initial-password', RENDER: '', APPS_SCRIPT_URL: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = ''; child.stderr.on('data', (d) => { logs += d; });
  const base = await new Promise((ok, no) => { const t = setTimeout(() => no(new Error(logs)), 20000); child.stdout.on('data', (d) => { logs += d; const m = logs.match(/http:\/\/0\.0\.0\.0:(\d+)/); if (m && m[1] !== '0') { clearTimeout(t); ok(`http://127.0.0.1:${m[1]}`); } }); child.on('exit', () => no(new Error(logs))); });
  return { base, stop: async () => { if (child.exitCode === null) { child.kill('SIGTERM'); await once(child, 'exit'); } } };
}
async function call(base, route, method = 'GET', body, cookie = '') {
  const res = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json', cookie, 'X-Forwarded-Proto': 'https' }, body: body && JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => ({})), cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
}
const form = (item, qty) => ({ employee: { name: 'Repeat QA' }, itemName: 'Matarial', matUnits: [{ item, qty }], agents: [{ agentId: '5551', agentName: 'Repeat Agent', channel: 'ff', mobile: '9812345678', address: '99, Test Road, Jaipur', pincode: '302016', rows: [] }] });
test('repeat material is shown to employee and admin with no time limit', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ff-item-rep-')); let s;
  try {
    s = await start(dir);
    const pub = '/api/public/tag-request';
    assert.deepEqual((await call(s.base, `${pub}/check`, 'POST', form('Umbrella', 1))).json.itemRepeats, []);
    const a = await call(s.base, pub, 'POST', form('Umbrella', 2)); assert.equal(a.status, 201, JSON.stringify(a.json));
    assert.equal((await call(s.base, `${pub}/check`, 'POST', form('Umbrella', 1))).json.itemRepeats[0].n, 2);
    assert.deepEqual((await call(s.base, `${pub}/check`, 'POST', form('Bag', 1))).json.itemRepeats, []);
    const b = await call(s.base, pub, 'POST', form('Umbrella', 1)); const id2 = b.json.request.id;
    const login = await call(s.base, '/api/auth/login', 'POST', { username: 'owner', password: 'initial-password' });
    const list = (await call(s.base, '/api/tag-requests', 'GET', null, login.cookie)).json.requests;
    assert.equal(list.find((r) => r.id === id2).itemRepeat.items[0].name, 'Umbrella'); assert.equal(list.find((r) => r.id === a.json.request.id).itemRepeat, undefined);
    const put = await call(s.base, `/api/tag-requests/${id2}`, 'PUT', { status: 'approved' }, login.cookie); assert.equal(put.json.request.itemRepeat.n, 2);
    const st = (await call(s.base, `${pub}/status?mobile=9812345678`)).json.requests; assert.equal(st.find((r) => r.id === id2).itemRepeat.n, 2);
    const nt = JSON.stringify((await call(s.base, '/api/notifications', 'GET', null, login.cookie)).json); assert.match(nt, /Umbrella \(2nd time\)/);
    await s.stop();
    // years later: the first request is no longer in the list, only its history line is
    const files = await fs.readdir(dir); const nf = files.find((f) => /notif/i.test(f)), sf = files.find((f) => /^settings/i.test(f));
    const n = JSON.parse(await fs.readFile(path.join(dir, nf), 'utf8')), cfg = JSON.parse(await fs.readFile(path.join(dir, sf), 'utf8'));
    const old = { id: '1', at: '2021-02-03T05:00:00.000Z', st: 'dispatched', by: 'Old', a: { i: '5551', n: 'repeat agent', m: '9812345678', c: 'ff' }, it: [{ key: 'mat:umbrella', n: 'Umbrella', q: 4 }] };
    n.workspace.tagRequests = n.workspace.tagRequests.filter((r) => r.id === id2);
    cfg.__tagDataBackup = { sig: 'x', gz: zlib.gzipSync(JSON.stringify({ v: 1, tagRequests: [], itemLines: [old] })).toString('base64') };
    await fs.writeFile(path.join(dir, nf), JSON.stringify(n)); await fs.writeFile(path.join(dir, sf), JSON.stringify(cfg));
    s = await start(dir);
    const r = (await call(s.base, `${pub}/status?mobile=9812345678`)).json.requests.find((x) => x.id === id2);
    assert.equal(r.itemRepeat.n, 2); assert.equal(r.itemRepeat.list[0].at.slice(0, 4), '2021');
    await new Promise((ok) => setTimeout(ok, 4000)); await s.stop(); s = null;   // the next save keeps the old line
    const bk = JSON.parse(await fs.readFile(path.join(dir, sf), 'utf8')).__tagDataBackup; const o = JSON.parse(zlib.gunzipSync(Buffer.from(bk.gz, 'base64')));
    assert.notEqual(bk.sig, 'x'); assert.equal(o.itemLines.length, 2);
  } finally { if (s) await s.stop(); await fs.rm(dir, { recursive: true, force: true }); }
});
