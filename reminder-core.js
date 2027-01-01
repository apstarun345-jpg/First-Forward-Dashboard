// v3.125.1106 — reminders: when one is due, what the next time is, and what Done / later do to it. Pure rules, no storage and no clock of its own.
// r: { id, user, text, at, rep: once | day | week | month, dom, via: [screen, robot, phone, tg], link, snooze, snoozed, done, doneAt, gone, made, up }
//  at      the next time that has not been answered yet; of a repeating one it may lie some turns back
//  snooze  asked to be told later; `snoozed` is when that was asked
const DAY = 864e5, IST = 330 * 60e3;
export const REPEATS = ['once', 'day', 'week', 'month'], WAYS = ['screen', 'robot', 'phone', 'tg'];
const istParts = (t) => { const d = new Date(t + IST); return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()]; };
export const domOf = (t) => istParts(t)[2];
/** The turn after t. A month without the day (30, 31) uses its last day. */
function step(t, rep, dom) {
  if (rep === 'day') return t + DAY;
  if (rep === 'week') return t + 7 * DAY;
  const [y, m] = istParts(t), clock = (t + IST) % DAY, last = new Date(Date.UTC(y, m + 2, 0)).getUTCDate();
  return Date.UTC(y, m + 1, Math.min(dom || domOf(t), last)) + clock - IST;
}
/** First turn after `after`. */
export function nextAt(r, after) {
  if (!REPEATS.includes(r.rep) || r.rep === 'once') return r.at;
  let t = r.at; if (r.rep !== 'month' && t <= after) t += Math.floor((after - t) / (r.rep === 'day' ? DAY : 7 * DAY)) * (r.rep === 'day' ? DAY : 7 * DAY);
  for (let i = 0; t <= after && i < 1200; i++) t = step(t, r.rep, r.dom);
  return t;
}
/** The time this reminder is waiting for (future), or has been waiting since (past). */
export function dueAt(r, now) {
  let t = r.at;
  if (r.rep !== 'once' && t <= now) for (let n = nextAt({ ...r }, t), i = 0; n <= now && i < 4000; i++) { t = n; n = step(n, r.rep, r.dom); }
  if (r.snooze && !(t <= now && t > (r.snoozed || 0))) return r.snooze;
  return t;
}
export const isOpen = (r) => !!r && !r.done && !r.gone;
/** What the site shows: `due` as above, `next` the coming turn of a repeating one. */
export function view(r, now) {
  const due = dueAt(r, now);
  return { id: r.id, text: r.text, at: r.at, rep: r.rep, via: r.via, link: r.link || '', due, next: r.rep === 'once' ? 0 : nextAt(r, Math.max(now, r.at)), done: !!r.done, doneAt: r.doneAt || 0, snoozed: !!r.snooze };
}
/** Checks what came from the form or the robot. → the clean fields, or an Error with words for the person. */
export function clean(b, now) {
  const text = String((b && b.text) || '').replace(/\s+/g, ' ').trim().slice(0, 300), at = Math.round(Number(b && b.at) || 0), rep = REPEATS.includes(b && b.rep) ? b.rep : 'once';
  if (!text) throw new Error('Write what to remind you about.');
  if (!at || at < now - 60e3) throw new Error('Choose a time that is still to come.');
  if (at > now + 3 * 366 * DAY) throw new Error('Choose a time within three years.');
  let via = WAYS.filter((w) => Array.isArray(b.via) && b.via.includes(w)); if (!via.length) via = ['screen'];
  const link = /^#\/[\w?&=%.,~+\-/]{0,400}$/.test(String(b.link || '')) ? String(b.link) : '';
  return { text, at, rep, via, link, dom: domOf(at) };
}
/**
 * act: done | undo | later | tomorrow | delete. `due`: the turn the person answered; when that turn was answered elsewhere already, nothing changes.
 * → true when r was changed
 */
export function act(r, what, { now, due = 0, min = 10 } = {}) {
  if (!r || r.gone) return false;
  if (what === 'delete') { r.gone = 1; r.doneAt = now; r.up = now; return true; }
  if (what === 'undo') { if (!r.done) return false; delete r.done; delete r.doneAt; r.up = now; return true; }
  if (r.done) return false;
  const d = dueAt(r, now); if (due && due !== d) return false;
  if (what === 'done') {
    if (r.rep === 'once') { r.done = 1; r.doneAt = now; } else r.at = nextAt(r, Math.max(now, r.at));
    delete r.snooze; delete r.snoozed;
  } else if (what === 'later') { r.snooze = now + Math.min(1440, Math.max(1, Math.round(Number(min) || 10))) * 60e3; r.snoozed = now; } else if (what === 'tomorrow') {
    let t = d; while (t <= now) t += DAY; r.snooze = t; r.snoozed = now;
  } else return false;
  r.up = now; return true;
}
/** Answered and deleted ones are kept for 30 days, so that the other site hears of it too. */
export function trim(M, now) { let n = 0; for (const [k, r] of Object.entries(M)) if (!r || ((r.done || r.gone) && now - (r.doneAt || 0) > 30 * DAY)) { delete M[k]; n++; } return n; }
export const clock = (t) => new Date(t).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
/** More than ten minutes late: the site was closed or asleep at that time. */
export const missed = (due, now) => now - due > 10 * 60e3;
/** Telegram page with its buttons: rm:<id>:<turn>:<d | minutes> */
export function tgPage(r, due, now) {
  const late = missed(due, now), day = new Date(due).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }), k = `rm:${r.id}:${due.toString(36)}`;
  return { text: `*${late ? 'Missed reminder' : 'Reminder'}*, ${late ? `${day} ` : ''}${clock(due)}\n${r.text.replace(/[*_]/g, ' ')}`, buttons: [[{ text: 'Done', callback_data: `${k}:d` }, { text: 'In 10 min', callback_data: `${k}:10` }, { text: 'In 1 hour', callback_data: `${k}:60` }]] };
}
export function tgPress(data) { const m = /^rm:([\w-]{4,40}):([0-9a-z]{6,10}):(d|10|60)$/.exec(String(data || '')); return m ? { id: m[1], due: parseInt(m[2], 36), what: m[3] === 'd' ? 'done' : 'later', min: Number(m[3]) || 0 } : null; }
