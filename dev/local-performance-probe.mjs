// Synthetic local HTTP/server probe only. Does not run a browser or contact production accounts.
// Usage: node dev/local-performance-probe.mjs /tmp/probe.json
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ff-local-perf-'));
const secret = crypto.randomBytes(20).toString('hex');
const jobs = [];
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function port() { const s = net.createServer(); s.listen(0, '127.0.0.1'); await once(s, 'listening'); const p = s.address().port; await new Promise((r) => s.close(r)); return p; }
async function start(file, env, regex) {
  // Never inherit production storage URLs, account secrets, or deployment flags.
  const environment = Object.fromEntries(['PATH', 'HOME', 'LANG', 'TZ', 'SystemRoot'].filter((key) => process.env[key]).map((key) => [key, process.env[key]]));
  const child = spawn(process.execPath, ['--expose-gc', file], { cwd: root, env: { ...environment, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); jobs.push(child);
  let logs = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('startup timed out: ' + logs.slice(-2000))), 20000);
    const read = (b) => { logs += b; if (regex.test(logs)) { clearTimeout(timer); resolve(); } };
    child.stdout.on('data', read); child.stderr.on('data', read);
    child.once('exit', (n) => { clearTimeout(timer); reject(new Error(`server exited ${n}`)); });
  });
  return { child, logs: () => logs };
}
const mockPort = await port();
let proxy;
try {
  await start('dev/mock-gviz.js', { MOCK_PORT: String(mockPort) }, /mock gviz on/);
  const reads = [], origin = performance.now();
  proxy = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://local'); const start = performance.now();
    try {
      const r = await fetch(`http://127.0.0.1:${mockPort}${req.url}`, { signal: AbortSignal.timeout(15000) });
      const b = await r.text(); res.writeHead(r.status); res.end(b);
      reads.push({ seconds: Math.round((start - origin) / 1000), sheet: u.searchParams.get('sheet') || 'gid:' + u.searchParams.get('gid'), ms: Math.round(performance.now() - start), status: r.status });
    } catch { res.writeHead(502); res.end(); }
  });
  proxy.listen(0, '127.0.0.1'); await once(proxy, 'listening');
  const app = await start('server.js', { PORT: '0', DATA_DIR: dir, STORAGE_BACKEND: 'files', REQUIRE_DURABLE_CLOUD: '0', RENDER: '', APPS_SCRIPT_URL: '', ADMIN_USER: 'probe-admin', ADMIN_PASSWORD: secret, GVIZ_BASE: `http://127.0.0.1:${proxy.address().port}`, KEEP_AWAKE: '0' }, /First Forward Dashboard → http:\/\/0\.0\.0\.0:\d+/);
  const p = /First Forward Dashboard → http:\/\/0\.0\.0\.0:(\d+)/.exec(app.logs())[1];
  const base = `http://127.0.0.1:${p}`;
  const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'probe-admin', password: secret }) });
  if (!login.ok) throw new Error('local login failed');
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const headers = { cookie, 'Accept-Encoding': 'gzip' };
  async function timed(url) {
    const start = performance.now(); const r = await fetch(base + url, { headers, signal: AbortSignal.timeout(20000) }); const body = await r.text();
    return { url, status: r.status, ms: +(performance.now() - start).toFixed(1), encoding: r.headers.get('content-encoding'), wireBytes: Number(r.headers.get('content-length')) || null, decodedBytes: Buffer.byteLength(body), cache: r.headers.get('x-cache'), body };
  }
  const rootResponse = await timed('/');
  const assets = [...new Set([...rootResponse.body.matchAll(/(?:src|href)="([^"?#]+\.(?:js|css)(?:\?[^" ]*)?)"/g)].map((m) => '/' + m[1].replace(/^\//, '')))];
  const downloaded = [];
  for (let i = 0; i < assets.length; i += 6) downloaded.push(...await Promise.all(assets.slice(i, i + 6).map(timed)));
  const sample = [];
  for (const url of ['/api/health', '/api/gv-today', '/api/today', '/api/public/tag-request/agents']) {
    for (let i = 0; i < 2; i++) { const { body, ...result } = await timed(url); sample.push(result); }
  }
  const snapshots = [];
  const snapshot = async () => {
    const h = JSON.parse((await timed('/api/health')).body);
    snapshots.push({ elapsedSeconds: Math.round((performance.now() - origin) / 1000), memory: h.memory, cached: h.cached, upstreamReads: reads.length });
  };
  await snapshot();
  await delay(30000); await snapshot();
  await delay(35000); await snapshot();
  const { body: privateLog, ...rootInfo } = rootResponse;
  const result = { kind: 'synthetic local HTTP probe; no browser JS execution, no production latency claims', fixture: 'dev/mock-gviz.js (default 60 agents)', root: rootInfo,
    assets: downloaded.map(({ body, ...r }) => r), endpointSamples: sample, snapshots, upstreamReads: reads,
    warnings: app.logs().split('\n').filter((l) => /fail|error|warn|memory guard|incomplete|timeout/i.test(l)).map((s) => s.slice(0, 200)).slice(-30) };
  await fs.writeFile(process.argv[2] || '/tmp/ff-local-probe.json', JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ snapshots, sample, upstreamReads: reads.length }, null, 2));
} finally {
  await Promise.all(jobs.map(async (child) => { if (child.exitCode === null) { const exited = once(child, 'exit'); child.kill('SIGKILL'); await exited; } }));
  if (proxy) await new Promise((r) => proxy.close(r));
  await fs.rm(dir, { recursive: true, force: true });
}
