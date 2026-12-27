// v3.125.1046 — private talk with the Telegram bot: who is answered, that nothing is taken from another program, and what is said.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createTelegramChat, HOOK_PATH, toHtml, partsOf, readPlan, figuresKnown, oneVc4 } from '../telegram-chat.js';
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
function make(o = {}) {
  const calls = [], w = { owners: o.owners || [] }, asked = []; let hookUrl = o.hook || '', n = 100;
  const fetchIt = async (url, x) => { const m = url.split('/').pop(); if (url.includes('/file/')) return { arrayBuffer: async () => new ArrayBuffer(8) }; const b = x.body instanceof FormData ? x.body : JSON.parse(x.body); calls.push([m, b]); if (m === 'setWebhook') hookUrl = b.url; if (m === 'deleteWebhook') hookUrl = ''; const result = { getMe: { username: 'my_bot' }, getWebhookInfo: { url: hookUrl, pending_update_count: 2 }, getFile: { file_path: 'voice/1.oga' } }[m] || true; return { json: async () => (o.fail && o.fail(m, b) ? { ok: false, description: 'cannot parse entities' } : { ok: true, result }) }; };
  const c = createTelegramChat({ token: '1:abc', base: 'https://site.example', store: () => w, save: () => {}, isAdmin: (u) => u === 'tarun', today: () => '2026-12-27', fetchIt, hear: async () => 'aaj kitne lage', ai: o.ai || (async () => null), ...(o.x || {}), ask: async (q) => { asked.push(q); return o.ask ? o.ask(q) : { ok: true, text: `*Data* for ${q}` }; } });
  const msg = (id, text, x = {}) => c.update({ update_id: n++, message: { message_id: 1, from: { id, first_name: 'T' }, chat: { id, type: 'private' }, text, ...x } }, c._secret);
  return { c, w, calls, asked, msg, sent: () => calls.filter(([m]) => m === 'sendMessage').map(([, b]) => b), hook: () => hookUrl, up: (u, s) => c.update({ update_id: n++, ...u }, s === undefined ? c._secret : s) };
}
test('only a connected admin in his private chat is answered; everybody else gets silence', async () => {
  const t = make({ owners: [{ id: '7', username: 'tarun' }, { id: '8', username: 'left' }] });
  await t.msg(9, 'aaj kitne lage'); await t.msg(8, 'aaj kitne lage'); await t.up({ message: { from: { id: 7 }, chat: { id: -100, type: 'supergroup' }, text: 'stock' } }); await t.up({ message: { from: { id: 9 }, chat: { id: 9, type: 'private' }, text: '/start wrongcode' } });
  assert.equal(t.sent().length, 0); assert.equal(t.asked.length, 0); await t.msg(7, 'aaj kitne lage'); assert.equal(t.sent().length, 1); assert.equal(t.sent()[0].chat_id, '7'); assert.match(t.sent()[0].text, /<b>Data<\/b> for aaj kitne lage/);
  assert.equal(t.up({ message: {} }, 'bad'), null); assert.equal(t.up({ message: {} }, ''), null);
});
test('connecting: a link that works once, for the admin who made it', async () => {
  const t = make(), l = await t.c.link('tarun'), code = l.url.split('start=')[1]; assert.equal(l.bot, 'my_bot'); assert.equal(t.hook(), `https://site.example${HOOK_PATH}`); assert.ok(code.length >= 20);
  await t.msg(7, `/start ${code}`); assert.equal(t.w.owners.length, 1); assert.equal(t.w.owners[0].id, '7'); await t.msg(9, `/start ${code}`); assert.equal(t.w.owners.length, 1); assert.equal(t.sent().filter((m) => m.chat_id === '9').length, 0);
  await t.c.unlink('7'); assert.equal(t.w.owners.length, 0); assert.equal(t.hook(), '');
});
test('nothing is taken from another program, and a start without owners changes nothing', async () => {
  const t = make({ hook: 'https://script.google.com/x' }); await assert.rejects(t.c.link('tarun'), /Nothing was changed/); assert.equal(t.hook(), 'https://script.google.com/x'); assert.equal((await t.c.status()).state, 'taken');
  const s = make(); await s.c.start(); assert.ok(!s.calls.some(([m]) => m === 'setWebhook' || m === 'getUpdates' || m === 'deleteWebhook')); const r = make({ owners: [{ id: '7', username: 'tarun' }] }); await r.c.start(); assert.ok(r.hook());
});
test('a question with a choice gets buttons; the button completes the question', async () => {
  const t = make({ owners: [{ id: '7', username: 'tarun' }], ask: (q) => (/vc4/.test(q) ? { ok: true, text: 'VC4 50' } : { ok: true, text: '📦 Which?\n\n1️⃣ All\n2️⃣ VC4\n\n_Number bhejo (jaise 1)_', ask: { options: [{ label: 'All', add: 'sab class' }, { label: 'VC4', add: 'vc4' }] } }) });
  await t.msg(7, 'raju ka stock'); const k = t.sent()[0].reply_markup.inline_keyboard; assert.equal(k.length, 2); assert.doesNotMatch(t.sent()[0].text, /Number bhejo|1️⃣/);
  await t.up({ callback_query: { id: 'c', from: { id: 7 }, data: k[1][0].callback_data, message: { chat: { id: 7, type: 'private' } } } }); assert.equal(t.asked[1], 'raju ka stock vc4'); await t.up({ callback_query: { id: 'c', from: { id: 9 }, data: k[1][0].callback_data, message: { chat: { id: 9, type: 'private' } } } }); assert.equal(t.asked.length, 2);
});
test('free talk: the AI answers or asks the site; figures that nobody said are not passed on; without the AI the site answers', async () => {
  let out = '{"say":"Sab badhiya! Aap bataiye?"}', seen = ''; const t = make({ owners: [{ id: '7', username: 'tarun' }], ai: async (s, x) => { seen = x; return out; } });
  await t.msg(7, 'kaise ho'); assert.match(t.sent()[0].text, /Sab badhiya/); assert.equal(t.asked.length, 0);
  out = '```json\n{"ask":["Raju agent ka stock sab class","Raju agent ka is mahine ka issuance"]}\n```'; await t.msg(7, 'raju ka hisaab'); assert.equal(t.asked.length, 2); await t.msg(7, 'aur uska'); assert.match(seen, /Raju agent ka stock/);
  out = '{"say":"Aaj 4521 tag lage."}'; await t.msg(7, 'aaj ka batao'); assert.equal(t.asked.at(-1), 'aaj ka batao'); assert.ok(!t.sent().some((m) => /4521/.test(m.text)));
  assert.equal(figuresKnown('kul 1,297 hue', 'VC4 1297'), true); assert.equal(readPlan('nonsense'), null); assert.equal(readPlan('{"ask":[]}'), null);
});
test('voice, files, long texts and characters that Telegram would reject', async () => {
  const t = make({ owners: [{ id: '7', username: 'tarun' }], ask: () => ({ ok: true, text: 'File', file: { name: 'a.csv', mime: 'text/csv', b64: 'YQ==' } }) }); await t.msg(7, undefined, { voice: { file_id: 'v', file_size: 100 } }); assert.equal(t.asked[0], 'aaj kitne lage'); assert.ok(t.calls.some(([m]) => m === 'sendDocument'));
  const f = make({ owners: [{ id: '7', username: 'tarun' }], fail: (m, b) => m === 'sendMessage' && b.parse_mode }); await f.msg(7, 'x y'); assert.ok(f.sent().some((b) => !b.parse_mode));
  assert.equal(toHtml('*A <b>* & _x_ a_b_c'), '<b>A &lt;b&gt;</b> &amp; <i>x</i> a_b_c'); const P = partsOf(Array(300).fill('line of text here').join('\n')); assert.ok(P.length > 1 && P.every((x) => x.length <= 3500));
});
test('the site: a private file, on the live site only, admin only', () => { const s = read('server.js'); assert.ok(s.match(/BLOCKED_FILES = new Set\(\[[^\]]*/)[0].includes("'telegram-chat.js'")); assert.match(s, /telegramChat = SITE_COPY \? null/); assert.match(s, /'\/api\/telegram\/chat'\) \{\n    requireAdmin\(user\)/); });
test('no technical errors in the chat, and several people of one name become buttons', async () => {
  const t = make({ owners: [{ id: '7', username: 'tarun' }], ask: () => ({ ok: true, text: 'Total: 5\n⚠️ FF: Invalid query: NO_COLUMN' }) }); await t.msg(7, 'aaj'); assert.doesNotMatch(t.sent()[0].text, /NO_COLUMN/); assert.match(t.sent()[0].text, /First Forward ka data/);
  assert.match(read('server.js'), /ask: \{ options: hits\.map/);
});
test('stock: VC4 and VC20 are one figure', () => { assert.equal(oneVc4('📦 FF stock: *107* — VC4 50 · VC5 6 · VC20 11'), '📦 FF stock: *107* — VC4/VC20 61 · VC5 6'); assert.equal(oneVc4('Total 5'), 'Total 5'); });

test('a team leader comes in by a link that works once, gets only his team menu, and leaves when removed', async () => {
  const said = [], team = (t) => ({ home: async () => ({ text: `home ${t.tl}`, buttons: [] }), press: async (q) => { said.push([t.tl, q]); return { text: `page ${q}` }; }, words: async (q) => { said.push([t.tl, q]); return q === 'stock' ? { text: 'team stock' } : null; } }), t = make({ owners: [{ id: '7', username: 'tarun' }], x: { teamMenu: team }, ai: async () => { throw new Error('no AI for team leaders'); } });
  const url = await t.c.invite({ src: 'FF', tl: 'KOMAL SINGH', tlId: 'APN1' }, 'tarun'), code = url.split('start=')[1]; assert.ok(!JSON.stringify(t.w).includes(code)); await t.msg(7, `/start ${code}`); assert.equal((t.w.tls || []).length, 0); await t.msg(9, `/start ${code}`); assert.equal(t.w.tls.length, 1); assert.match(t.sent().at(-1).text, /home KOMAL SINGH/); const n = t.sent().length; await t.msg(10, `/start ${code}`); assert.equal(t.sent().length, n);
  await t.msg(9, 'stock'); assert.equal(t.sent().at(-1).text, 'team stock'); await t.msg(9, 'sabka payout bata'); assert.match(t.sent().at(-1).text, /samajh nahi paya/); assert.equal(t.asked.length, 0); await t.up({ callback_query: { id: '1', from: { id: 9 }, data: 'q:is', message: { message_id: 3, chat: { id: 9, type: 'private' } } } }); assert.deepEqual(said.at(-1), ['KOMAL SINGH', 'q:is']);
  assert.equal(await t.c.tell([{ text: 'report' }]), 1); assert.equal(t.sent().at(-1).chat_id, '7'); await t.c.unlink('9'); const k = t.calls.length; await t.msg(9, 'stock'); assert.equal(t.calls.length, k); t.w.invites = [{ h: 'x', till: 0 }];
});
