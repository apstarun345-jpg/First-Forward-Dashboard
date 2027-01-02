// 🛟 v3.125.1137 — a safety copy of the data only the Mac has (tag-level archive, chassis/toll, saved reports, month counts)
// in a Google Sheet in the owner's Google Drive. One tab per file: row 1 = what the file is, rows 2… = the file in pieces.
// Only changed files are sent again. Nothing is ever deleted there, so months the Mac has dropped stay in Drive.
// It goes through the same Apps Script the site already uses (sheettest / appendrows / writecells / readrange), so
// Code.gs does not change. The sheet ID is kept in the Mac's own data folder, never in the code.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const CHUNK = 45000;          // characters in one cell (Google allows 50,000)
export const PER_CALL = 30;          // cells in one writecells call (~1.3 MB)
export const MAX_BYTES = 15 * 1048576;
const INDEX_TAB = '_index';

export const tabOf = (rel) => rel.replace(/[\\/]+/g, '__').slice(0, 95);
export const md5 = (buf) => crypto.createHash('md5').update(buf).digest('hex');
/** the file in cell-sized pieces; "b" in front so Google never reads a piece as a number or a formula */
export function piecesOf(buf) { const b = buf.toString('base64'), out = []; for (let i = 0; i < b.length; i += CHUNK) out.push(`b${b.slice(i, i + CHUNK)}`); return out; }
export function fromPieces(cells) { return Buffer.from(cells.map((c) => String(c || '')).filter((c) => c.startsWith('b')).map((c) => c.slice(1)).join(''), 'base64'); }

export function createDriveBackup({ dataDir, call, queue = (fn) => fn(), log = () => {}, dirs, files, envId = '' }) {
  const stateF = path.join(dataDir, 'drive-backup.json');
  const S = { running: false, lastRun: 0, lastOk: 0, err: '', sent: 0, files: 0, bytes: 0 };
  let state = null;
  async function load() {
    if (state) return state;
    try { state = JSON.parse(await fs.readFile(stateF, 'utf8')); } catch { state = {}; }
    if (!state.files || typeof state.files !== 'object') state.files = {};
    return state;
  }
  async function keep() { const t = `${stateF}.tmp`; await fs.writeFile(t, JSON.stringify(state)); await fs.rename(t, stateF); }
  const sheetId = () => String(envId || (state && state.sheetId) || '').trim();

  async function list() {
    const out = [];
    for (const d of dirs) {
      let names = []; try { names = await fs.readdir(path.join(dataDir, d)); } catch { names = []; }
      for (const n of names.sort()) if (!/\.tmp$|^\./.test(n)) out.push(`${d}/${n}`);
    }
    for (const f of files) { try { await fs.access(path.join(dataDir, f)); out.push(f); } catch { /* not made yet */ } }
    return out;
  }
  async function ensureTab(id, tab) {
    const t = await call('sheettest', { spreadsheetId: id, tab }, { timeoutMs: 30e3, attempts: 2 });
    if (t && t.exists) return;
    await call('appendrows', { spreadsheetId: id, tab, header: ['backup'], rows: [] }, { timeoutMs: 40e3, attempts: 2 });
  }
  async function writeCol(id, tab, first, values) {
    for (let i = 0; i < values.length; i += PER_CALL) {
      await call('writecells', { spreadsheetId: id, tab, column: 'A', writes: values.slice(i, i + PER_CALL).map((value, j) => ({ row: first + i + j, value })) }, { timeoutMs: 90e3, attempts: 3 });
    }
  }
  async function sendOne(id, rel, buf, sum) {
    const tab = tabOf(rel), parts = piecesOf(buf), old = state.files[rel];
    await ensureTab(id, tab);
    await writeCol(id, tab, 1, ['']);                      // row 1 empty while the pieces change: a half-written file never looks whole
    const tail = []; for (let k = parts.length; k < ((old && old.n) || 0); k++) tail.push('');
    await writeCol(id, tab, 2, [...parts, ...tail]);
    const meta = { rel, md5: sum, n: parts.length, bytes: buf.length, at: Date.now() };
    await writeCol(id, tab, 1, [JSON.stringify(meta)]);
    state.files[rel] = meta;
  }
  async function writeIndex(id) {
    await ensureTab(id, INDEX_TAB);
    const rows = Object.values(state.files).sort((a, b) => (a.rel < b.rel ? -1 : 1)).map((m) => JSON.stringify(m));
    const tail = []; for (let k = rows.length; k < (state.indexN || 0); k++) tail.push('');
    await writeCol(id, INDEX_TAB, 1, [JSON.stringify({ at: Date.now(), n: rows.length }), ...rows, ...tail]);
    state.indexN = rows.length;
  }

  async function run() {
    if (S.running) return S;
    S.running = true; S.err = ''; S.lastRun = Date.now();
    let sent = 0;
    try {
      await load(); const id = sheetId();
      if (!id) { S.err = 'No backup sheet is set.'; return S; }
      for (const rel of await list()) {
        let buf; try { buf = await fs.readFile(path.join(dataDir, rel)); } catch { continue; }
        if (buf.length > MAX_BYTES) { log(`drive backup: ${rel} is ${Math.round(buf.length / 1048576)} MB, too large, left out`); continue; }
        const sum = md5(buf), old = state.files[rel];
        if (old && old.md5 === sum) continue;
        await queue(() => sendOne(id, rel, buf, sum));
        sent += 1; await keep();
      }
      if (sent || !state.indexN) { await queue(() => writeIndex(id)); await keep(); }
      S.lastOk = Date.now(); state.lastOk = S.lastOk; await keep();
      if (sent) log(`drive backup: ${sent} file${sent > 1 ? 's' : ''} copied`);
    } catch (e) {
      S.err = String((e && e.message) || e).slice(0, 200); log(`drive backup: ${S.err}`);
    } finally {
      S.running = false; S.sent = sent;
      const all = Object.values((state && state.files) || {}); S.files = all.length; S.bytes = all.reduce((s, m) => s + (m.bytes || 0), 0);
    }
    return S;
  }

  /** bring back files from the sheet: the ones missing here (or every one with all=true); each is checked against its md5 */
  async function restore({ all = false } = {}) {
    await load(); const id = sheetId(); if (!id) throw new Error('No backup sheet is set.');
    const idx = await call('readrange', { spreadsheetId: id, tab: INDEX_TAB, startRow: 2, columns: ['A'] }, { timeoutMs: 60e3, attempts: 3 });
    const metas = (idx.rows || []).map((r) => { try { return JSON.parse(r[0]); } catch { return null; } }).filter((m) => m && m.rel && !/\.\.|^\//.test(m.rel));
    const done = [], bad = [];
    for (const m of metas) {
      const f = path.join(dataDir, m.rel);
      if (!all) { try { await fs.access(f); continue; } catch { /* missing: bring it back */ } }
      const got = await call('readrange', { spreadsheetId: id, tab: tabOf(m.rel), startRow: 2, columns: ['A'] }, { timeoutMs: 90e3, attempts: 3 });
      const buf = fromPieces((got.rows || []).slice(0, m.n).map((r) => r[0]));
      if (md5(buf) !== m.md5) { bad.push(m.rel); continue; }
      await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(`${f}.tmp`, buf); await fs.rename(`${f}.tmp`, f);
      state.files[m.rel] = m; done.push(m.rel);
    }
    await keep();
    return { restored: done, broken: bad };
  }

  async function status() {
    await load();
    const all = Object.values(state.files);
    return { on: !!sheetId(), running: S.running, lastOk: S.lastOk || state.lastOk || 0, err: S.err, files: all.length, bytes: all.reduce((s, m) => s + (m.bytes || 0), 0), url: sheetId() ? `https://docs.google.com/spreadsheets/d/${sheetId()}/edit` : '' };
  }
  return { run, restore, status, _state: () => state };
}
