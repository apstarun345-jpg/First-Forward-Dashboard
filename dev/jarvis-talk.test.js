// v3.125.1042 — JARVIS talks like a person: asks back, remembers, goes on by himself, says what is wrong and what to do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const FF = {}, read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), sq = read('smartQ.js');
vm.runInNewContext(sq.slice(sq.indexOf('/* 📦 v3.125.1038')), { window: { FF }, Date, Map });
vm.runInNewContext(read('jarvisTalk.js'), { window: { FF }, Date, Map, Set });
const NOW = Date.parse('2026-12-27T07:00:00Z');
const R = (o) => ({ ch: 'FF', tl: '', direct: true, last: 100, cur: 100, vc4: 60, vc20: 20, vc5: 20, stock: 100, st4: 70, rate: 4, growth: 0, ...o });
const rows = [R({ name: 'TARUN KUMAWAT', cur: 80, last: 160, growth: -40, catchUp: 20, stock: 300, st4: 200, rate: 3 }), R({ name: 'RAMESH GURJAR', cur: 50, stock: 0, st4: 0, rate: 2 }), R({ name: 'ONLY FOUR', stock: 90, st4: 90 }),
  R({ name: 'SONU KUMAR', tl: 'VARSHA', direct: false }), R({ name: 'SONU KUMAR', ch: 'GV', cur: 9 }), R({ name: 'SLEEPY MAN', cur: 0, last: 0, stock: 60, st4: 60, rate: 0, growth: null })];
function make(extra) {
  const asked = [];
  const H = { nm: (s) => s, now: () => H.t, t: NOW, random: () => 0, status: (r) => FF.robotStock.status(r, { days: 15, red: 7, orange: 15, now: NOW }),
    find: (t) => { const w = t.trim().split(' ').filter((x) => x.length > 2), L = rows.filter((r) => { const p = r.name.toLowerCase().split(' '); return p.every((x) => w.includes(x)) || (w.includes(p[0]) && p[0] !== 'only'); }); return L.length ? { agents: L } : null; },
    row: (n) => rows.find((r) => r.name === n), team: () => null, mix: (r) => (r.name === 'TARUN KUMAWAT' ? { n: 80, rep: 40, chassis: 5, wrong: 0 } : { n: 50, rep: 5, chassis: 2, wrong: 0 }), gap: (r) => (r.name === 'TARUN KUMAWAT' ? 5 : 0),
    site: () => ({ mix: { n: 1000, rep: 150, chassis: 50, com: 0.3 } }), office: () => [{ cls: 'VC4', n: 25000 }, { cls: 'VC5', n: 500, low: true }], watch: () => [{ id: 'a', hi: 'पहली बात।', en: 'First thing.', more: 'kisko stock bhejna hai' }, { id: 'b', hi: 'दूसरी बात।', en: 'Second thing.' }],
    mobile: () => '9876543210', ask: async (q) => { asked.push(q); return /blah/.test(q) ? { icon: '🤔', say: '' } : { icon: '📋', title: 'List', say: 'ये रहे।', rows: [{ name: 'RAMESH GURJAR' }, { name: 'ONLY FOUR' }] }; }, ...(extra || {}) };
  return { T: FF.jarvisTalk.create(H), H, asked };
}
test('"how much stock" without a name → he asks whose, and a name alone is then enough', async () => {
  const { T, asked } = make(); let a = await T.hear('kitna stock hai'); assert.match(a.hi, /किसका/); assert.match(a.en, /Whose stock/); assert.ok(a.chips.length >= 3);
  a = await T.hear('Tarun Kumawat'); assert.match(a.hi, /कौन सा/); assert.match(a.en, /which stock/);
  a = await T.hear('vc4 wala'); assert.match(a.hi, /200/); assert.match(a.hi, /इश्यूएंस/); assert.equal(asked.length, 0);
  const { T: T2, asked: k2 } = make(); await T2.hear('stock kitna hai'); await T2.hear('poori site ka'); assert.equal(k2[0], 'total stock');
  const { T: T3 } = make(); await T3.hear('stock batao'); assert.match((await T3.hear('office ka')).en, /VC5 500 \(low\)/);
});
test('the whole talk about one agent runs by "yes": stock → issuance → what is wrong → advice, then the site', async () => {
  const { T } = make(); let a = await T.hear('Tarun Kumawat ka stock kitna hai'); assert.match(a.hi, /कौन सा/);
  a = await T.hear('sab'); assert.match(a.hi, /300/); assert.match(a.hi, /200.*100/); assert.match(a.en, /issuance too/);
  a = await T.hear('haan batao'); assert.match(a.hi, /80 टैग.*160.*नीचे.*40 रिप्लेसमेंट/); assert.match(a.en, /something to improve/);
  a = await T.hear('ha ji'); assert.match(a.hi, /5 दिन से/); assert.match(a.hi, /डी ग्रोथ.*20 टैग/); assert.match(a.en, /more points/);
  a = await T.hear('yes'); assert.match(a.hi, /रिप्लेसमेंट ज़्यादा है, 50 प्रतिशत/); assert.match(a.hi, /स्टॉक नहीं भेजना/); assert.match(a.en, /remind you tomorrow/);
  a = await T.hear('kar do'); assert.equal(a.k, 'remind'); assert.match(a.en, /something else on the site/);
  a = await T.hear('haan'); assert.match(a.en, /First thing/); assert.ok(a.offer);
});
test('no stays no: he moves on, and after the second no he only listens', async () => {
  const { T } = make(); await T.hear('Only Four ka stock'); let a = await T.hear('nahi'); assert.match(a.en, /else on the site/); a = await T.hear('nahi rehne do'); assert.equal(a.offer, undefined); assert.match(a.en, /listening/);
});
test('he remembers whom the talk is about; one class of stock needs no question back', async () => {
  const { T, H } = make(); let a = await T.hear('Only Four ka stock kitna hai'); assert.match(a.hi, /90 टैग/); assert.doesNotMatch(a.hi, /कौन सा/);
  a = await T.hear('aur iska issuance'); assert.match(a.en, /ONLY FOUR issued 100/); a = await T.hear('mobile number'); assert.match(a.hi, /9 8 7 6/);
  H.t += 11 * 60e3; assert.match((await T.hear('stock')).en, /Whose stock/);
});
test('two people with one name → he asks which one; number, team or channel answers it', async () => {
  for (const [say, ch] of [['doosra wala', 'GV'], ['varsha wala', 'FF'], ['number 1', 'FF'], ['gv wala', 'GV']]) { const { T } = make(); const a = await T.hear('Sonu Kumar ka issuance'); assert.match(a.hi, /कौन वाले/); assert.equal(a.chips.length, 2); await T.hear(say); assert.equal(T.state.who.ch, ch, say); }
});
test('should stock be sent? no stock → yes, lying stock → no', async () => {
  const { T } = make(); let a = await T.hear('ramesh ko stock bhejna chahiye'); assert.match(a.hi, /हाँ बॉस.*30 टैग/); assert.match(a.en, /Dispatch Planner/); assert.equal((await T.hear('haan')).act.page, 'dispatchPlan');
  a = await T.hear('sleepy man ko stock bheju kya'); assert.match(a.hi, /मत भेजिए/);
});
test('small talk: what are you doing, how are you, thanks, bye, once more', async () => {
  const { T } = make(); let a = await T.hear('kya kar rahe ho'); assert.match(a.hi, /नज़र रखे.*पहली बात/); a = await T.hear('kaise ho'); assert.match(a.hi, /बॉस/); assert.match((await T.hear('thank you')).en, /welcome/);
  await T.hear('Only Four ka stock'); assert.match((await T.hear('phir se bolo')).hi, /90 टैग/); assert.match((await T.hear('tum insaan ho')).hi, /इंसान नहीं/); assert.equal((await T.hear('bye')).end, true);
});
test('other questions go to the answer engine, with a way on; nothing understood → he says so and asks', async () => {
  const { T, asked } = make(); let a = await T.hear('top agents'); assert.equal(asked[0], 'top agents'); assert.match(a.hi, /ये रहे।.*RAMESH/); a = await T.hear('haan'); assert.match(a.hi, /स्टॉक बिल्कुल नहीं/); assert.doesNotMatch(a.en, /stock too|issuance too/);
  a = await T.hear('blah blah blah'); assert.match(a.en, /did not get that/); assert.equal(T.state.want.kind, 'whose');
});
test('silence: he asks once more, then says something himself, then ends', async () => {
  const { T } = make(); await T.hear('Tarun Kumawat ka stock'); let a = await T.quiet(); assert.match(a.hi, /पूरा ही बता.*300/); assert.equal(await T.quiet(), null);
  const { T: U } = make(); await U.hear('Only Four ka stock'); a = await U.quiet(); assert.ok(a.offer); assert.match((await U.hear('haan')).en, /issued/);
});
test('yes and no in many spellings', () => {
  for (const y of ['haan', 'ha ji', 'han batao', 'ok', 'yes please', 'bata do', 'theek hai', 'kar do']) assert.equal(FF.jarvisTalk.isYes(y), true, y);
  for (const y of ['nahi', 'nahin rehne do', 'abhi nahi', 'no']) assert.equal(FF.jarvisTalk.isNo(y), true, y);
  for (const y of ['stock', 'tarun ka stock batao', 'nahi']) assert.equal(FF.jarvisTalk.isYes(y), false, y);
});
test('the site: a JARVIS button in the top bar, shown texts are English, no purple', () => {
  assert.match(read('index.html'), /id="jarvis-btn"/); assert.match(read('lazy.js'), /jarvisButton/);
  const code = read('jarvisTalk.js'); assert.doesNotMatch(code, /\ben: '[^']*[\u0900-\u097f]/); const css = read('mascot.js').match(/const GV_CSS = `[^`]*`/)[0]; assert.doesNotMatch(css, /5b6cff|2b2f8f|3b4bd8/);
});
test('other words for the same thing are understood by likeness (sentences that are not among the examples)', () => {
  vm.runInNewContext(read('jarvisExamples.js'), { window: { FF } });
  for (const [q, l] of [['kaunse agent ka maal kam pad raha hai', 's:kisko stock bhejna hai'], ['kaun dheela pad raha hai aajkal', 's:degrowth agents'], ['mahina khatam hone tak kitne ho jayenge', 's:month end andaza'], ['aaj bahut thakan ho rahi hai', 'c:tired'], ['tum machine ho kya', 'c:human']]) assert.equal(FF.jarvisTalk.guess(FF.jarvisTalk.words(q).w.join(' '), 'sc').label, l, q);
  assert.equal(FF.jarvisTalk.guess('qqq ko maal bhijwana hai kya', 'p').label, 'p:stockSend');
  const learned = FF.jarvisTalk.guess('dhoom dhadaka dikhao', 'sc', { 'dhoom dhadaka': 'top agents' }); assert.equal(learned.label, 's:top agents');
});
test('a tag request is made only after a clear yes, and exactly once', async () => {
  const made = [], { T } = make({ request: async (o) => { made.push(o); return { ok: true, no: '1234' }; } });
  let a = await T.hear('Tarun Kumawat ki request bana do 50 vc4 aur 20 vc5'); assert.match(a.hi, /वी सी 4 के 50.*वी सी 5 के 20/); assert.equal(made.length, 0);
  a = await T.hear('nahi 60 vc4'); assert.equal(made.length, 0); assert.match(a.hi, /वी सी 4 के 60/); a = await T.hear('haan bana do'); assert.equal(made.length, 1); assert.deepEqual(JSON.parse(JSON.stringify(made[0].items)), [{ cls: 'VC4', n: 60 }]); assert.match(a.hi, /1 2 3 4/);
  await T.hear('Tarun Kumawat ki request 10 vc7'); await T.hear('cancel karo'); assert.equal(made.length, 1); await T.quiet(); assert.equal(made.length, 1);
});
test('he learns: a taught name, a taught sentence, the same thing said again in other words', async () => {
  const mind = {}, { T } = make({ mind: () => mind, learn: (s, d) => { Object.assign(mind, s); d.forEach((k) => delete mind[k]); }, strange: (t) => t.trim().split(' ').filter((w) => /^(raju|zumba)$/.test(w)) });
  await T.hear('raju ka stock'); await T.hear('Only Four'); assert.equal(mind['n:raju'].name, 'ONLY FOUR'); assert.match((await T.hear('raju ka issuance')).en, /ONLY FOUR/);
  await T.hear('jab main khazana bolun to total stock samajhna'); assert.equal(mind['s:khazana'].q, 'total stock'); assert.equal((await T.hear('khazana')).k, 'list');
});
test('figures of the AI that are not in the data are never spoken', async () => {
  const say = (o) => make({ think: async () => o, facts: () => 'This month 2647 tags.' }).T; let a = await say({ kind: 'chat', hi: 'बॉस, 9999 टैग हुए।', en: '9999 tags.' }).hear('blah blah blah'); assert.equal(a.k, 'lost');
  a = await say({ kind: 'chat', hi: 'बॉस, 2,647 टैग हुए।', en: '2,647 tags.' }).hear('blah blah blah'); assert.equal(a.k, 'talk'); a = await say({ kind: 'ask', q: 'Only Four ka stock' }).hear('blah blah blah'); assert.equal(a.k, 'stock');
});
