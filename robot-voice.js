// v3.125.1041 — the robot's natural voice. The Mac copy makes it (free, no key, nothing leaves the Mac); the live site asks the Mac for it.
// First start on the Mac: about 430 MB are downloaded once into the data folder. Until then, or while the Mac is off, the robot keeps the browser's voice.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import path from 'node:path';
import { execFile, fork } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { forVoice } from './hindi-names.js';

export const VOICE_PATH = '/api/public/site-copy/voice';
export const ONAIR_PATH = '/api/public/site-copy/onair';
/** v3.125.1056 — `pmset -g assertions` of macOS names "audio-in" while a program uses the microphone (a call). Nothing is heard or recorded. */
export const micInUse = (out) => /\baudio-in\b/.test(String(out || ''));
let micSeen = { at: 0, on: null };
export async function macOnAir(exec = execFile, now = Date.now, os = process.platform) {
  if (os !== 'darwin') return null; if (now() - micSeen.at < 5000) return micSeen.on;
  const on = await new Promise((ok) => { try { exec('/usr/bin/pmset', ['-g', 'assertions'], { timeout: 3000 }, (e, out) => ok(e ? null : micInUse(out))); } catch { ok(null); } }); micSeen = { at: now(), on }; return on;
}
const NPM = 'https://registry.npmjs.org';
/** Exact versions with their checksums: a file that differs is never used. */
export const PARTS = [
  { name: 'onnxruntime-common', url: `${NPM}/onnxruntime-common/-/onnxruntime-common-1.23.2.tgz`, sum: 'sha512-5LFsC9Dukzp2WV6kNHYLNzp8sT6V02IubLCbzw2Xd6X5GOlr65gAX6xiJwyi2URJol/s71gaQLC5F2C25AAR2w==', bytes: 1e5 },
  { name: 'onnxruntime-node', url: `${NPM}/onnxruntime-node/-/onnxruntime-node-1.23.2.tgz`, sum: 'sha512-OBTsG0W8ddBVOeVVVychpVBS87A9YV5sa2hJ6lc025T97Le+J4v++PwSC4XFs1C62SWyNdof0Mh4KvnZgtt4aw==', bytes: 97134627, only: () => ['package/package.json', 'package/dist', `package/bin/napi-v6/${process.platform}/${process.arch}`] },
  { name: 'espeak-ng', url: `${NPM}/espeak-ng/-/espeak-ng-1.0.2.tgz`, sum: 'sha512-Xe4YC7d/+O06zYpsqrJ3LpbETdL/IO8JrnAmWcQEMoRFmMLWU+2y2HnpEkOCnqZfb40MBDVyP4ppfusKdWbPcQ==', bytes: 7e6 },
  { name: 'model', url: 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx', sum: 'sha256-fV347PfUsYeAFaMmhgU/0O6+K8N3I0YIdkzA7zY2psU=', bytes: 325532387 }
];
const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { timeout: 180e3 }, (e) => (e ? no(e) : ok())));
const sumOf = async (file, kind) => { const h = crypto.createHash(kind); for await (const c of createReadStream(file)) h.update(c); return h.digest('base64'); };
const speedOf = (s) => Math.round(Math.max(0.7, Math.min(1.3, Number(s) || 0.96)) * 100) / 100;

/** The maker: only on the Mac copy. */
export function createRobotVoice({ dir, engineFile, dataDir, idleMs = 10 * 60e3, cacheMax = 200e6, log = () => {} }) {
  const home = path.join(dir, 'kokoro-1'), cache = path.join(dir, 'said'), st = { state: 'off', done: 0, error: '' };
  const total = PARTS.reduce((n, p) => n + p.bytes, 0);
  let installing = null, child = null, opening = null, n = 0, sinceTidy = 0, badStarts = 0;
  const waits = new Map(), making = new Map();

  async function fetchPart(p, file) {
    const tmp = `${file}.part`, have = await fs.stat(tmp).then((s) => s.size, () => 0);
    const stop = new AbortController(); let beat = Date.now(); const dog = setInterval(() => { if (Date.now() - beat > 60e3) stop.abort(); }, 5e3);
    try {
      const r = await fetch(p.url, { headers: have ? { Range: `bytes=${have}-` } : {}, signal: stop.signal });
      if (r.status !== 416) {   // 416: everything is here already
        if (!r.ok) throw new Error(`download answered ${r.status}`);
        const more = r.status === 206, base = st.done; let got = more ? have : 0;
        await pipeline(Readable.fromWeb(r.body), async function* (src) { for await (const c of src) { beat = Date.now(); got += c.length; st.done = base + got; yield c; } }, createWriteStream(tmp, { flags: more ? 'a' : 'w' }));
        st.done = base;
      }
    } finally { clearInterval(dog); }
    const [kind, sum] = [p.sum.slice(0, p.sum.indexOf('-')), p.sum.slice(p.sum.indexOf('-') + 1)];
    if (await sumOf(tmp, kind) !== sum) { await fs.rm(tmp, { force: true }); throw new Error(`${p.name}: the download was damaged`); }
    await fs.rename(tmp, file);
  }
  async function install() {
    await fs.mkdir(path.join(home, 'node_modules'), { recursive: true }); await fs.mkdir(cache, { recursive: true });
    st.done = 0;
    for (const p of PARTS) {
      const to = p.name === 'model' ? path.join(home, 'model.onnx') : path.join(home, 'node_modules', p.name);
      if (!existsSync(to)) {
        st.state = 'downloading';
        if (p.name === 'model') await fetchPart(p, to);
        else {
          const tgz = path.join(home, `${p.name}.tgz`), out = path.join(home, `${p.name}.new`);
          await fetchPart(p, tgz); await fs.rm(out, { recursive: true, force: true }); await fs.mkdir(out);
          await run('tar', ['-xzf', tgz, '-C', out, ...(p.only ? p.only() : [])]);
          await fs.rename(path.join(out, 'package'), to); await fs.rm(out, { recursive: true, force: true }); await fs.rm(tgz, { force: true });
        }
      }
      st.done += p.bytes;
    }
    st.state = 'ready'; st.error = '';
  }
  /** Downloads what is missing; tries again by itself (the Mac may be offline). */
  function start() {
    return installing ||= (async () => {
      for (let i = 0; st.state !== 'ready'; i++) {
        try { await install(); log('robot voice: ready'); }
        catch (e) { st.state = 'waiting'; st.error = String((e && e.message) || e).slice(0, 160); log(`robot voice: ${st.error}, trying again`); await new Promise((ok) => setTimeout(ok, Math.min(30, 1 + i * 3) * 60e3).unref?.()); }
      }
    })();
  }
  function open() {
    if (child && child.up) return Promise.resolve(child);
    return opening ||= new Promise((ok, no) => {
      const c = fork(engineFile, [home, dataDir, String(idleMs)], { execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'], env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR || '' } });
      let why = 'the voice stopped';
      const slow = setTimeout(() => { why = 'the voice did not start'; c.kill('SIGKILL'); }, 60e3);
      c.on('message', (m) => {
        if (m.ready) { clearTimeout(slow); c.up = true; child = c; opening = null; badStarts = 0; ok(c); return; }
        if (m.fatal) { why = m.fatal; return; }
        const w = waits.get(m.id); if (!w) return; waits.delete(m.id); m.ok ? w.ok() : w.no(new Error(m.error));
      });
      c.on('error', (e) => { why = e.message; });
      c.on('exit', () => {
        clearTimeout(slow); if (child === c) child = null;
        if (!c.up) { opening = null; badStarts++; st.error = why; log(`robot voice: ${why}`); no(new Error(why)); }
        for (const [k, w] of waits) if (w.c === c) { waits.delete(k); w.no(new Error(why)); }
      });
    });
  }
  async function make(text, speed, file) {
    const c = await open(), id = ++n, raw = `${file}.${id}.wav`;
    await new Promise((ok, no) => { const t = setTimeout(() => { waits.delete(id); no(new Error('too slow')); }, 45e3); waits.set(id, { c, ok: () => { clearTimeout(t); ok(); }, no: (e) => { clearTimeout(t); no(e); } }); c.send({ id, text, speed, file: raw }, (e) => { if (e) { const w = waits.get(id); waits.delete(id); if (w) w.no(e); } }); });
    if (process.platform === 'darwin') {
      const small = `${file}.${id}.m4a`;
      try { await run('/usr/bin/afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '64000', raw, small]); await fs.rename(small, `${file}.m4a`); await fs.rm(raw, { force: true }); return; } catch { await fs.rm(small, { force: true }); }
    }
    await fs.rename(raw, `${file}.wav`);
  }
  const saved = async (file) => { for (const [ext, type] of [['m4a', 'audio/mp4'], ['wav', 'audio/wav']]) { try { const body = await fs.readFile(`${file}.${ext}`); fs.utimes(`${file}.${ext}`, new Date(), new Date()).catch(() => {}); return { type, body }; } catch { /* the other kind */ } } return null; };
  async function tidy() {
    const all = await Promise.all((await fs.readdir(cache)).map(async (f) => { const s = await fs.stat(path.join(cache, f)).catch(() => null); return s && { f, at: s.mtimeMs, size: s.size }; }));
    let sum = 0; for (const x of all.filter(Boolean).sort((a, b) => b.at - a.at)) { sum += x.size; if (sum > cacheMax) await fs.rm(path.join(cache, x.f), { force: true }); }
  }
  /** → { type, body } for one line, from the disk when it was said before. */
  async function speak(text, speed) {
    if (st.state !== 'ready') throw new Error('not ready');
    if (badStarts >= 3) throw new Error(st.error || 'the voice does not start');
    const line = forVoice(text).slice(0, 600), sp = speedOf(speed); if (!line) throw new Error('nothing to say');
    const file = path.join(cache, crypto.createHash('sha256').update(`1|${sp}|${line}`).digest('hex').slice(0, 32));
    const had = await saved(file); if (had) return had;
    if (!making.has(file)) { if (making.size >= 30) throw new Error('busy'); making.set(file, make(line, sp, file).finally(() => making.delete(file))); }
    await making.get(file);
    if (++sinceTidy >= 50) { sinceTidy = 0; tidy().catch(() => {}); }
    return saved(file);
  }
  return {
    start, speak,
    wake: () => (st.state === 'ready' && badStarts < 3 ? open().then(() => true, () => false) : Promise.resolve(false)),   // answers when the voice can speak
    status: () => ({ state: st.state === 'ready' && badStarts >= 3 ? 'failed' : st.state, ...(st.state === 'downloading' || st.state === 'waiting' ? { percent: Math.min(99, Math.floor(st.done / total * 100)) } : {}), ...(st.error ? { error: st.error } : {}) }),
    close: () => { if (child) child.kill(); }
  };
}

/** The robot's everyday lines without names or figures, made once with the same voice (dev/make-robot-lines.mjs): they sound the same when the Mac is off. */
export const lineKey = (text) => crypto.createHash('sha256').update(forVoice(text)).digest('hex').slice(0, 16);
export function createLines(dataDir) {
  let index = null; const file = path.join(dataDir, 'robot-lines.bin');
  return async (text) => {
    try { index ||= JSON.parse(await fs.readFile(path.join(dataDir, 'robot-lines.json'), 'utf8')); } catch { index = {}; }
    const at = index[lineKey(text)]; if (!at) return null; const f = await fs.open(file).catch(() => null); if (!f) return null;
    try { const body = Buffer.alloc(at[1]); await f.read(body, 0, at[1], at[0]); return { type: 'audio/mpeg', body }; } finally { await f.close(); }
  };
}

/** Public link of the Mac copy (Tailscale), e.g. https://name.tail1234.ts.net — nothing else is accepted. */
export const macLinkOf = (host) => { const h = String(host || '').toLowerCase().replace(/^https:\/\//, '').replace(/\/$/, ''); return /^[a-z0-9-]{1,63}\.[a-z0-9-]{1,63}\.ts\.net$/.test(h) ? `https://${h}` : ''; };

/** The live site's side: asks the Mac, and stays quiet for a minute when it does not answer. */
export function createVoiceFar({ sign, fetchIt = fetch, now = Date.now }) {
  const born = now(), far = { link: '', at: 0, state: '', downUntil: 0 };
  return {
    heard(link, state) { const l = macLinkOf(link); if (!l) return; if (far.state !== 'ready' && state === 'ready') far.downUntil = 0; far.link = l; far.at = now(); far.state = String(state || '').slice(0, 20); },
    on: () => !!far.link && now() - far.at < 7 * 60e3 && far.state === 'ready' && now() >= far.downUntil,
    status: () => ({ state: !far.link ? (now() - born < 4 * 60e3 ? 'starting' : 'no-mac') : now() - far.at >= 7 * 60e3 ? 'mac-off' : far.state === 'ready' && now() < far.downUntil ? 'mac-slow' : far.state }),
    /** Is the microphone of the Mac in use? null = not known. */
    async onAir() {
      if (!far.link || now() - far.at > 7 * 60e3) return null; const body = '{"onair":true}', time = String(now());
      try { const r = await fetchIt(far.link + ONAIR_PATH, { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', 'x-ff-time': time, 'x-ff-sign': sign(time, body) }, body, signal: AbortSignal.timeout(4e3) }); const j = r.ok ? await r.json() : null; return j && typeof j.on === 'boolean' ? j.on : null; } catch { return null; }
    },
    async speak(text, speed, wake) {
      const body = JSON.stringify(wake ? { wake: true } : { text, speed }), time = String(now());
      try {
        const r = await fetchIt(far.link + VOICE_PATH, { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', 'x-ff-time': time, 'x-ff-sign': sign(time, body) }, body, signal: AbortSignal.timeout(20e3) });
        if (wake) { await r.arrayBuffer(); return null; }
        const type = String(r.headers.get('content-type') || ''); if (!r.ok || !/^audio\/(mp4|wav)$/.test(type)) throw new Error(`the Mac answered ${r.status}`);
        const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > 4e6) throw new Error('too large');
        return { type, body: buf };
      } catch (e) { far.downUntil = now() + 60e3; throw e; }
    }
  };
}
