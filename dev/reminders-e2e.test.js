// v3.125.1106 — reminders on the running site: only the own ones, the robot's list is the same list, Telegram message with buttons, a Mac copy stays quiet.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function start(dir, env) {
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, STORAGE_BACKEND: 'files', PORT: '0', DATA_DIR: dir, ADMIN_USER: 'owner', ADMIN_PASSWORD: 'initial-password', RENDER: '', APPS_SCRIPT_URL: '', REMINDER_TICK_MS: '200', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = ''; child.stderr.on('data', (d) => { logs += d; });
  const base = await new Promise((ok, no) => { const t = setTimeout(() => no(new Error(logs)), 20000); child.stdout.on('data', (d) => { logs += d; const m = logs.match(/http:\/\/0\.0\.0\.0:(\d+)/); if (m && m[1] !== '0') { clearTimeout(t); ok(`http://127.0.0.1:${m[1]}`); } }); child.on('exit', () => no(new Error(logs))); });
  return { base, logs: () => logs, stop: async () => { if (child.exitCode === null) { child.kill('SIGTERM'); await once(child, 'exit'); } } };
}
async function call(base, route, method = 'GET', body, cookie = '') { const res = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json', cookie, 'X-Forwarded-Proto': 'https' }, body: body && JSON.stringify(body) }); return { status: res.status, json: await res.json().catch(() => ({})), cookie: (res.headers.get('set-cookie') || '').split(';')[0] }; }
const login = async (b) => (await call(b, '/api/auth/login', 'POST', { username: 'owner', password: 'initial-password' })).cookie;
test('set, robot list, Telegram, Done', async () => {
  const sent = [], tg = http.createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => { const m = q.url.split('/').pop(); sent.push([m, b]); r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify({ ok: true, result: m === 'getMe' ? { username: 'x_bot' } : m === 'getWebhookInfo' ? { url: '' } : { message_id: 5 } })); }); }); await new Promise((ok) => tg.listen(0, ok));
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ff-rem-')); let s;
  const env = { TELEGRAM_CHAT_BOT_TOKEN: '1:abc', TELEGRAM_API_BASE: `http://127.0.0.1:${tg.address().port}` };
  try {
    s = await start(dir, env); let c = await login(s.base);
    assert.ok([401, 403].includes((await call(s.base, '/api/reminders')).status));
    assert.equal((await call(s.base, '/api/reminders', 'POST', { text: 'x', at: Date.now() - 9e6 }, c)).status, 400);
    const at = Date.now() + 3600e3; let d = (await call(s.base, '/api/reminders', 'POST', { text: 'Call the bank', at, via: ['screen', 'tg'] }, c)).json; assert.equal(d.items.length, 1); assert.equal(d.tg, false);
    await call(s.base, '/api/robot/remind', 'POST', { text: 'from the robot', at: at + 1 }, c); assert.equal((await call(s.base, '/api/reminders', 'GET', null, c)).json.items.length, 2);
    const id = (await call(s.base, '/api/robot/remind', 'GET', null, c)).json.items[1].id; await call(s.base, `/api/robot/remind?id=${id}`, 'DELETE', null, c); d = (await call(s.base, '/api/reminders', 'GET', null, c)).json; assert.equal(d.items.length, 1);
    await wait(500); await s.stop();
    // the owner's bot is connected, the time has come, and an old robot reminder is still in the old place
    const nf = (await fs.readdir(dir)).find((f) => /notif/i.test(f)), n = JSON.parse(await fs.readFile(path.join(dir, nf), 'utf8')), r = n.workspace.reminders[d.items[0].id]; r.at = Date.now() - 1000; n.watch ||= {}; n.watch.robotRem = [{ id: 'rem-old', user: 'owner', text: 'old one', at: Date.now() + 9e6 }];
    n.watch.tg = { ...(n.watch.tg || {}), tgChat: { owners: [{ id: '77', username: 'owner', name: 'T' }, { id: '78', username: 'someone', name: 'S' }] } }; n.watch.tgChat = n.watch.tg.tgChat;
    await fs.writeFile(path.join(dir, nf), JSON.stringify(n)); sent.length = 0;
    const quiet = await start(dir, { ...env, SITE_COPY: '1' }); await wait(1500); await quiet.stop(); assert.equal(sent.filter((x) => /Call the bank/.test(x[1])).length, 0, 'the copy sends nothing');
    await fs.writeFile(path.join(dir, nf), JSON.stringify(n));
    s = await start(dir, env); await wait(2500); c = await login(s.base);
    const msgs = sent.filter((x) => x[0] === 'sendMessage' && /Call the bank/.test(x[1])); assert.equal(msgs.length, 1, `once, to the owner only\n${s.logs().slice(-600)}`); assert.match(msgs[0][1], /"77"/); assert.match(msgs[0][1], /callback_data":"rm:/);
    d = (await call(s.base, '/api/reminders', 'GET', null, c)).json; assert.equal(d.tg, true); assert.ok(d.items.some((x) => x.text === 'old one')); const due = d.items.find((x) => x.text === 'Call the bank');
    d = (await call(s.base, '/api/reminders/act', 'POST', { id: due.id, do: 'later', min: 10, due: due.due }, c)).json; assert.ok(d.items.find((x) => x.id === due.id).due > Date.now() + 9 * 60e3);
    d = (await call(s.base, '/api/reminders/act', 'POST', { id: due.id, do: 'done', due: d.items.find((x) => x.id === due.id).due }, c)).json; assert.equal(d.done[0].id, due.id);
  } finally { if (s) await s.stop(); tg.closeAllConnections?.(); tg.close(); await fs.rm(dir, { recursive: true, force: true }); }
});
