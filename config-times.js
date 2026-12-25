// v3.125.1029 — a saved setting stays as saved. Every setting, form setting and user carries the time of its last change, kept in the
// same save as the value. After a restart the newer one wins, whichever store it comes from; before, the safety copy (config vault)
// always won, so a change made just before a restart or while Google was slow was put back to the older value (and then sent to the Mac).
import { stable } from './live-sync.js';
export const TIMES = '__savedAt';
const sig = (v) => stable(v);
/** seen: Map id → text of the value. Notes the time of every value that is not as it was. → the ids that changed */
export function noteTimes(seen, entries, setTime, now = Date.now()) {
  const out = [];
  for (const [id, v] of entries) { let s; try { s = sig(v); } catch { continue; } if (seen.get(id) === s) continue; seen.set(id, s); setTime(id, now); out.push(id); }
  return out;
}
export const sameValue = (a, b) => { try { return sig(a) === sig(b); } catch { return false; } };
/** Is the safety copy newer than what the main store has? Without a time on our side the copy wins, as before. */
export const copyIsNewer = (mineAt, copyAt) => !(Number(mineAt) > 0) || Number(copyAt) > Number(mineAt);
/** Users of the main store and of the copy: each person's newer record; nobody is dropped. */
export function newerUsers(mine, copy, copyAt) {
  const key = (u) => String((u && u.username) || '').toLowerCase(), have = new Map((mine || []).map((u) => [key(u), u])), out = []; let changed = false;
  for (const c of copy || []) {
    const m = have.get(key(c)); have.delete(key(c));
    if (!m) { if (Number(copyAt) > 0) { out.push(c); changed = true; } continue; }
    if (sameValue(m, c) || !copyIsNewer(m.savedAt, c.savedAt || copyAt)) { out.push(m); continue; }
    out.push(c); changed = true;
  }
  for (const m of have.values()) out.push(m);
  return { users: changed ? out : mine, changed };
}
