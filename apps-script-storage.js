// Durable storage through a Google Apps Script web app bound to a Google Sheet.
// Why: Render (free / no disk) wipes the app folder on every deploy / restart / sleep, so users,
// settings, sessions and notifications went back to defaults. This backend needs NO Google Cloud
// project or service account — just paste google-apps-script/Code.gs into the sheet
// (Extensions → Apps Script), deploy it as a web app and set two Render environment variables:
//   APPS_SCRIPT_URL     = https://script.google.com/macros/s/…/exec
//   APPS_SCRIPT_SECRET  = the same long random secret written in Code.gs
// Every record is encrypted (AES-256-GCM, key derived from the secret) BEFORE it leaves this
// server, so even a publicly viewable workbook never exposes usernames, password hashes or sessions.
import crypto from 'node:crypto';
import zlib from 'node:zlib';

export const APPS_SCRIPT_KINDS = ['users', 'sessions', 'settings', 'resets', 'notify'];
const VERSION = 'APNAPAYMENT_AS_V1';
// v3.125.1095 — records are gzipped before they are encrypted (a 10 MB notify record goes as ~1 MB): Render's free 5 GB of bandwidth
const VERSION_Z = 'APNAPAYMENT_AS_V2Z';
const gzipAsync = (b) => new Promise((ok, no) => zlib.gzip(b, { level: 6 }, (e, out) => (e ? no(e) : ok(out))));
export const storeBytes = { out: 0, writes: 0, all: 0, by: {} };   // what the storage writes sent, for the bandwidth meter
const MAX_BYTES = 12 * 1024 * 1024;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class AppsScriptStore {
  constructor({ url, secret, fetchImpl = globalThis.fetch, wait = sleep, batchDelay = 350, slowKinds = { notify: Number(process.env.NOTIFY_SAVE_MS) || (process.env.SITE_COPY === '1' ? 4000 : 20000) } } = {}) {
    const allowLocal = process.env.APPS_SCRIPT_ALLOW_LOCAL === '1'; // tests / local mock only
    if (!/^https:\/\/script\.google(usercontent)?\.com\/.+/.test(url || '') && !(allowLocal && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(url || ''))) {
      throw new Error('APPS_SCRIPT_URL must be the deployed Apps Script web-app URL (https://script.google.com/macros/s/…/exec).');
    }
    if (typeof secret !== 'string' || secret.length < 16) throw new Error('APPS_SCRIPT_SECRET must be at least 16 characters (use a long random value).');
    this.url = url;
    this.secret = secret;
    this.key = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(secret), Buffer.from('apnapayment-app-storage'), Buffer.from('aes-256-gcm-v1'), 32));
    this.fetch = fetchImpl;
    this.wait = wait;
    this.batchDelay = batchDelay;
    this.slowKinds = slowKinds;
    // Keep storage calls bounded so a slow Apps Script cannot hold Render in boot forever.
    // Environment overrides remain available for unusually slow tenants.
    this.attempts = Math.max(1, Number(process.env.APPS_SCRIPT_ATTEMPTS || 4));
    this.timeoutMs = Math.max(5000, Number(process.env.APPS_SCRIPT_TIMEOUT_MS || 20000));
    // v3.125.193 — bade Sheet par WRITE 20s se upar jaata tha → "storage timeout"; abort + retry usi busy Sheet par pile hota tha. Only write ko 40s (boot read 20s hi rahe).
    this.writeTimeoutMs = Math.max(this.timeoutMs, Number(process.env.APPS_SCRIPT_WRITE_TIMEOUT_MS || 40000));
    this.onSaved = null; // (kinds) => void — background retry success par server 'not saved' banner hata sake
    this.pending = new Map(); // kind → { value, waiters: [] }
    this.timer = null;
    this.timerAt = 0;
    this.flushing = null;
    this.lastSavedAt = null;
    this.lastError = null;
  }

  get acceptsRaw() { return true; }
  aad(kind, ver = VERSION) { return Buffer.from(`${ver}:${kind}`); }
  encode(kind, value, raw) {
    if (!APPS_SCRIPT_KINDS.includes(kind)) throw new Error('Unknown storage record.');
    const plain = Buffer.isBuffer(raw) ? raw : Buffer.from(typeof raw === 'string' ? raw : JSON.stringify(value));
    if (plain.length > MAX_BYTES) throw new Error(`${kind} storage exceeds 12 MB. Reduce uploaded images or archive records.`);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(this.aad(kind));
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
    return { v: VERSION, data: Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64') };
  }
  /** v3.125.998 — the whole write request as bytes, in ONE buffer: encrypted and base64-encoded piece by piece straight into it. */
  writeBody(batch) {
    const items = []; let total = 2;
    const lead = Buffer.from(`{"secret":${JSON.stringify(this.secret)},"action":"write","records":{`);
    total += lead.length;
    for (const [kind, entry] of batch) {
      if (!APPS_SCRIPT_KINDS.includes(kind)) throw new Error('Unknown storage record.');
      const raw0 = Buffer.isBuffer(entry.raw) ? entry.raw : Buffer.from(typeof entry.raw === 'string' ? entry.raw : JSON.stringify(entry.value));
      if (raw0.length > MAX_BYTES) throw new Error(`${kind} storage exceeds 12 MB. Reduce uploaded images or archive records.`);
      const ver = Buffer.isBuffer(entry.gz) ? VERSION_Z : VERSION, plain = ver === VERSION_Z ? entry.gz : raw0;
      const head = `${items.length ? ',' : ''}"${kind}":{"v":"${ver}","data":"`;
      items.push({ kind, plain, head, ver }); total += head.length + Math.ceil((28 + plain.length) / 3) * 4 + 2;
    }
    const body = Buffer.allocUnsafeSlow(total); let at = lead.copy(body, 0);
    for (const { kind, plain, head, ver } of items) {
      at += body.write(head, at, 'latin1');
      const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
      cipher.setAAD(this.aad(kind, ver));
      // record = iv (12) + tag (16) + encrypted bytes. The tag is known only at the end, so the first 30 bytes (40 characters) are filled in last.
      const start = at, two = cipher.update(plain.subarray(0, 2));
      at += Math.ceil((28 + two.length) / 3) * 4;
      for (let i = 2; i < plain.length; i += 196608) at += body.write(cipher.update(plain.subarray(i, i + 196608)).toString('base64'), at, 'latin1');   // a multiple of 3
      cipher.final();   // GCM: no bytes left here
      body.write(Buffer.concat([iv, cipher.getAuthTag(), two]).toString('base64'), start, 'latin1');
      at += body.write('"}', at, 'latin1');
    }
    at += body.write('}}', at, 'latin1');
    if (at !== total) throw new Error('storage request has the wrong length');
    return body;
  }
  decode(kind, record) {
    if (!record || (record.v !== VERSION && record.v !== VERSION_Z) || typeof record.data !== 'string') throw new Error(`Invalid ${kind} record in APP_STORAGE.`);
    try {
      const sealed = Buffer.from(record.data, 'base64');
      const decipher = crypto.createDecipheriv('aes-256-gcm', this.key, sealed.subarray(0, 12));
      decipher.setAuthTag(sealed.subarray(12, 28));
      decipher.setAAD(this.aad(kind, record.v));
      const open = Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]);
      return JSON.parse((record.v === VERSION_Z ? zlib.gunzipSync(open) : open).toString('utf8'));
    } catch {
      throw new Error(`Cannot decrypt ${kind} from APP_STORAGE. APPS_SCRIPT_SECRET changed? Use the ORIGINAL secret. Nothing was reset.`);
    }
  }

  async call(action, extra = {}, opts = {}) {
    let lastErr;
    const maxAttempts = opts.attempts || this.attempts || 3;
    // 🧯 22 Dec — the request body is built ONCE, not again on every retry (a busy Sheet retries a write up to 5 times)
    const body = opts.body || opts.rawBody || JSON.stringify({ secret: this.secret, action, ...extra });
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), opts.timeoutMs || this.timeoutMs);   // v3.125.117 — bade snapshot reads ko zyada samay
      try {
        const sendBody = body;   // built once above
        { const n = typeof sendBody === 'string' ? Buffer.byteLength(sendBody) : (sendBody && sendBody.length) || 0; storeBytes.all += n; storeBytes.by[action] = (storeBytes.by[action] || 0) + n; }   // 📉 the meter: every call to the Sheet
        const response = await this.fetch(this.url, {
          method: 'POST', redirect: 'follow', signal: controller.signal,
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: sendBody
        });
        const text = await response.text();
        if (response.status === 429 || response.status >= 500) throw Object.assign(new Error(`Apps Script HTTP ${response.status}`), { retry: true, safe: response.status === 429 });
        let json;
        try { json = JSON.parse(text); } catch {
          // 🌐 HTML page kabhi UI me nahi: rate-limit page ko saaf message banao (ek-do retry bhi).
          const limited = /too many requests|rate.?limit|\b429\b/i.test(text);
          if (limited) {
            throw Object.assign(new Error('Google/Apps Script ne rate limit kiya (Too Many Requests) — thodi der baad dobara try karo. Sheet ka data safe hai.'), { retry: true, safe: true });
          }
          throw new Error(/<html/i.test(text)
            ? 'Apps Script returned an HTML page. Deploy it as Web app → Execute as: Me, Who has access: Anyone, and use the /exec URL.'
            : 'Apps Script returned an invalid response.');
        }
        if (!json.ok) {
          let errStr = json.error || 'request failed';
          if (/grown too large|cannot be modified/i.test(errStr)) {
            errStr += ' (Google Sheet document size limit reached: delete APP_STORAGE_HISTORY tab or deploy Apps Script in a fresh clean sheet)';
          }
          throw new Error(`${this.label || 'Apps Script storage'}: ${errStr}`);
        }
        if (!opts.diagnostic) this.lastError = null;
        return json;
      } catch (err) {
        lastErr = err.name === 'AbortError' ? Object.assign(new Error(`${this.label || 'Apps Script storage'} timeout`), { retry: true }) : err;
        // 'busy, retry' = Apps Script lock contention (another write in flight) — retryable by design.
        const retry = lastErr.retry || /busy, retry|fetch failed|ECONN|ENOTFOUND|EAI_AGAIN|socket/i.test(String(lastErr.message) + String(lastErr.cause || ''));
        // v3.125.624 — non-idempotent writes (appendrows): timeout / 5xx / network-cut par script ne row likh di ho sakti hai →
        // blind retry duplicate row banata tha. Only "script ne kaam shuru hi nahi kiya" (busy / 429 / rate-limit) par retry; remaining par ambiguous error.
        if (opts.noRetryAmbiguous && retry && !lastErr.safe && !/busy, retry/i.test(String(lastErr.message))) { lastErr.ambiguous = true; break; }
        if (!retry || attempt === maxAttempts - 1) break;
        // 'busy, retry' = doosra Apps Script kaam lock pakde hai → thoda lamba ruko (2s, 4s, 8s…), warna turant fir busy
        const busy = /busy, retry/i.test(String(lastErr.message));
        await this.wait((busy ? 2000 : 500) * 2 ** attempt + Math.floor(Math.random() * 300));
      } finally { clearTimeout(timer); }
    }
    if (!opts.diagnostic) this.lastError = lastErr ? lastErr.message : 'Apps Script storage failed';
    throw lastErr;
  }

  async ping() { return this.call('ping'); }

  /** ⏪ APP_STORAGE_HISTORY ke encrypted records. `rows` + `withData` se ciphertext bhi mangwa sakte hain. */
  async history({ rows = null, withData = false } = {}, callOptions = {}) {
    const out = await this.call('history', { ...(rows && rows.length ? { rows: rows.slice(0, 40) } : {}), ...(withData ? { withData: true } : {}) }, callOptions);
    return { entries: (out.entries || []).filter((e) => APPS_SCRIPT_KINDS.includes(e.kind)), truncated: !!out.truncated };
  }

  /** History rows ko "save batch" (snapshot) me group karo — ek hi write call ke sab records ek saath. */
  groupSnapshots(entries) {
    const sorted = [...entries].sort((a, b) => (Date.parse(b.savedAt) || 0) - (Date.parse(a.savedAt) || 0));
    const groups = [];
    for (const e of sorted) {
      const time = Date.parse(e.savedAt) || 0;
      // Purane deployments me har record ka timestamp alag tha (kuch ms ka farq) — 1.5s tak ek hi save maano.
      let group = groups.find((g) => Math.abs(g.time - time) <= 1500);
      if (!group) { group = { at: e.savedAt, time, entries: [] }; groups.push(group); }
      group.entries.push(e);
      if (time > group.time) { group.time = time; group.at = e.savedAt; }
    }
    return groups.map((g) => ({
      at: g.at, time: g.time,
      kinds: g.entries.map((e) => e.kind).sort(),
      rows: g.entries.map((e) => e.row).sort((a, b) => a - b),
      bytes: g.entries.reduce((n, e) => n + (Number(e.bytes) || 0), 0),
      entries: g.entries
    }));
  }

  /** Purani saves ki list (nayi pehle). */
  async snapshots({ limit = 0, callOptions = {} } = {}) {
    const { entries, truncated } = await this.history({}, callOptions);
    const all = this.groupSnapshots(entries);
    return { snapshots: limit > 0 ? all.slice(0, limit) : all, total: all.length, truncated };
  }

  /** Ek older save ka DECRYPTED data (sirf server with key hai). */
  async snapshotData(at, kinds = null) {
    const { entries } = await this.history();
    const all = this.groupSnapshots(entries);
    const key = String(at || '').trim();
    const snap = all.find((s) => s.at === key) || all.find((s) => String(s.at).startsWith(key.slice(0, 19)));
    if (!snap) throw new Error('Ye older save sheet history me nahi mili (ho sakta hai APP_STORAGE_HISTORY tab se hat gayi ho).');
    const want = snap.entries.filter((e) => !kinds || kinds.includes(e.kind));
    if (!want.length) throw new Error('Is save me users/settings ka koi record nahi hai.');
    const { entries: detailed, truncated } = await this.history({ rows: want.map((e) => e.row), withData: true });
    const data = {}; const locked = {};
    for (const e of detailed) {
      if (!e.data) { locked[e.kind] = 'ciphertext not found (response bada tha)'; continue; }
      try { data[e.kind] = this.decode(e.kind, { v: e.version, data: e.data }); }
      catch (err) { locked[e.kind] = err.message; }
    }
    return { at: snap.at, rows: snap.rows, kinds: want.map((e) => e.kind), data, locked, truncated };
  }

  /** Returns null when the storage tab is still empty (first run), else { users, sessions, … }. */
  async read() {
    // v3.125.229 — poori APP_STORAGE (bada Sheet ~20 MB + Apps Script lock ka intezaar ~23 s) 20 s me nahi aati thi →
    // boot par baar-baar "storage timeout" aur site "Unable to connect". Read ko 75 s do (Apps Script khud 6 min tak chal sakta hai).
    let out;
    try { out = await this.call('read', {}, { timeoutMs: Math.max(this.timeoutMs, Number(process.env.APPS_SCRIPT_READ_TIMEOUT_MS || 75000)), attempts: 3 }); }   // v3.125.251 — 'busy, retry' (lock) par dobara
    catch (err) {
      // 🔓 Lock lamba busy (koi bada sheet kaam is running) → read ke liye lock ki zaroorat hi nahi: lock-free 'readtab' se
      // APP_STORAGE tab padh kar wahi records banao (Code.gs v3.76+). Boot "busy" par kabhi band na ho.
      if (!/busy|timeout/i.test(String(err && err.message || err))) throw err;
      const t = await this.call('readtab', { spreadsheetId: '', tab: 'APP_STORAGE', maxRows: 200, maxCols: 2000 }, { timeoutMs: 90000, attempts: 2 }).catch(() => null);
      if (!t || !Array.isArray(t.values)) throw err;
      const recs = {};
      t.values.slice(1).forEach((row) => {
        const kind = String(row[0] || '');
        if (!APPS_SCRIPT_KINDS.includes(kind)) return;
        const count = Number(row[3]) || 0, parts = [];
        for (let i = 0; i < count; i++) parts.push(String(row[4 + i] || '').replace(/^~/, ''));
        recs[kind] = { v: String(row[1] || ''), data: parts.join(''), updatedAt: row[2] ? String(row[2]) : '' };
      });
      out = { records: recs, lockFree: true };
      console.warn('APP_STORAGE: lock busy → lock-free readtab se padha');
    }
    const records = out.records || {};
    const present = APPS_SCRIPT_KINDS.filter((k) => records[k]);
    if (!present.length) return null;
    // 🔒 Fail closed: users + settings are the two critical durable records.
    // Never let a missing/corrupt cloud record turn into silently restored defaults.
    if (!records.users) throw new Error('APP_STORAGE has no users row. Refusing to reset accounts or create a default admin.');
    if (!records.settings) throw new Error('APP_STORAGE has no settings row. Refusing to replace saved settings with defaults.');
    const data = {};
    for (const kind of present) {
      try { data[kind] = this.decode(kind, records[kind]); }
      catch (err) {
        // v3.125.66 — settings row adhuri/corrupt (e.g. columns kat gaye) ho to site band na ho: users+sessions safe rakh kar
        // settings defaults se shuru. Users/notify/sessions ke liye abhi bhi fail-closed.
        if (kind !== 'settings') throw err;
        console.error('⚠️ APP_STORAGE settings corrupt/truncated — defaults se start (users safe):', String(err.message || err));
        data.settings = { __settingsRecoveredAt: new Date().toISOString() };
      }
    }
    if (!Array.isArray(data.users) || data.users.length === 0) throw new Error('APP_STORAGE users record is empty/invalid. Refusing to reset accounts.');
    if (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) throw new Error('APP_STORAGE settings record is empty/invalid. Refusing to replace saved settings with defaults.');
    return data;
  }

  /** Queue a save. Nearby saves are batched into ONE Apps Script call. Resolves when confirmed. */
  /** v3.125.842 — `raw` (optional): the record already as a JSON string — saves a full stringify of a multi-MB record. */
  save(kind, value, raw) {
    return new Promise((resolve, reject) => {
      const entry = this.pending.get(kind) || { value: null, waiters: [] };
      entry.value = value; entry.raw = typeof raw === 'string' || Buffer.isBuffer(raw) ? raw : undefined; entry.gz = undefined;
      entry.waiters.push({ resolve, reject });
      this.pending.set(kind, entry);
      this.schedule(this.slowKinds[kind] ?? this.batchDelay);
    });
  }
  schedule(delay) {
    const at = Date.now() + delay;
    if (this.timer && this.timerAt <= at) return;
    clearTimeout(this.timer);
    this.timerAt = at;
    this.timer = setTimeout(() => { this.timer = null; this.flush().catch(() => {}); }, delay);
    if (this.timer.unref && delay > 1000) this.timer.unref();
  }
  async flush() {
    if (this.flushing) { await this.flushing.catch(() => {}); }
    if (!this.pending.size) return;
    const batch = new Map(this.pending);
    this.pending.clear();
    const job = (async () => {
      // gzip each record first (off the main thread); a record that cannot be gzipped goes as before
      for (const entry of batch.values()) { if (entry.gz || this.noGzip) continue; try { const raw0 = Buffer.isBuffer(entry.raw) ? entry.raw : Buffer.from(typeof entry.raw === 'string' ? entry.raw : JSON.stringify(entry.value)); if (raw0.length > 2048) entry.gz = await gzipAsync(raw0); } catch { entry.gz = null; } }
      const wire = this.writeBody(batch); storeBytes.out += wire.length; storeBytes.writes++;
      const out = await this.call('write', {}, { body: wire, timeoutMs: this.writeTimeoutMs, attempts: (this.attempts || 3) >= 3 ? Math.max(5, this.attempts || 3) : this.attempts });   // v3.125.260 — lock busy par save chhoote nahi
      this.lastSavedAt = String(out.savedAt || new Date().toISOString());
      try { if (typeof this.onSaved === 'function') this.onSaved([...batch.keys()]); } catch { /* hook optional */ }
    })();
    this.flushing = job;
    try {
      await job;
      for (const entry of batch.values()) entry.waiters.forEach((w) => w.resolve());
    } catch (err) {
      for (const entry of batch.values()) entry.waiters.forEach((w) => w.reject(err));
      // 🔁 Do not lose the change: re-queue what failed (unless a newer value is already queued) and retry later with backoff.
      let maxTry = 0;
      for (const [kind, entry] of batch) {
        const tries = (entry.retries || 0) + 1;
        if (tries > (this.maxRequeue ?? 60) || this.pending.has(kind)) continue;
        this.pending.set(kind, { value: entry.value, raw: entry.raw, gz: entry.gz, waiters: [], retries: tries });
        maxTry = Math.max(maxTry, tries);
      }
      if (maxTry) this.schedule(Math.min(120000, (this.requeueDelayMs ?? 15000) * maxTry));
      throw err;
    } finally { if (this.flushing === job) this.flushing = null; }
  }
  /** Flush everything now (used on shutdown). */
  async drain() { clearTimeout(this.timer); this.timer = null; await this.flush().catch(() => {}); }
}

export function appsScriptStoreFromEnv() {
  return new AppsScriptStore({ url: (process.env.APPS_SCRIPT_URL || '').trim(), secret: (process.env.APPS_SCRIPT_SECRET || '').trim() });
}
