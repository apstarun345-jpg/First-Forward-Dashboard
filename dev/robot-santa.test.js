import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const js = await fs.readFile(new URL('../mascot.js', import.meta.url), 'utf8');
const css = await fs.readFile(new URL('../styles.css', import.meta.url), 'utf8');

test('Chhotu is gone', () => {
  assert.ok(!/ch+hotu/i.test(js + css));
  assert.ok(!/chotuSay|chChat/.test(js));
});
test('nothing is told twice', () => {
  const show = js.slice(js.indexOf('async function show('), js.indexOf('AUDIT_TXT'));
  assert.ok(!show.includes('showBubble('), 'the bubble must not repeat the board');
  const twin = new RegExp(js.match(/AUD_TWIN = \/(.+?)\/;/)[1]);
  assert.ok(twin.test('tag_request_created') && twin.test('tag_request_public_created') && !twin.test('tag_request_deleted'));
  assert.match(js, /toldOnce\(p\)/);
  const body = js.slice(js.indexOf('  const plain = '), js.indexOf('  // a notification / audit line'));
  const said = new Function('histLoad', `${body}; return topicSaid;`)(() => [{ title: '📦 Low stock', rows: [{ name: 'Rahul' }], at: Date.now() - 6e4 }, { title: 'Run rate', at: Date.now() - 2 * 3600e3 }]);
  assert.equal(said({ title: 'Low stock', rows: [{ name: 'RAHUL' }], head: 'other numbers' }), true);
  assert.equal(said({ title: 'Low stock', rows: [{ name: 'Amit' }] }), false);
  assert.equal(said({ title: 'Run rate' }), false);
});
test('Santa suit only at Christmas', () => {
  assert.match(js, /\['xmas'.+md >= '12-20' && md <= '12-26'/);
  for (const k of ['sx-sack', 'sx-coat', 'sx-sleeve', 'sx-beard', 'sx-hat', 'sx-sled', 'sx-gift']) assert.ok(js.includes(k), k);
});
test('Santa Tarun: eyes and lips move, and he can be switched off', async () => {
  for (const k of ['me-head', 'me-eye', 'me-pup', 'me-open', 'me-shut', 'data-mc="santame"']) assert.ok(js.includes(k), k);
  assert.match(css, /\.me-eye \{[^}]*animation: meBlink/);
  assert.match(css, /\.me-open \{ opacity: 1; animation: meTalk/);
  for (const f of ['santa-beard.webp', 'santa-top.webp']) assert.ok((await fs.stat(new URL('../' + f, import.meta.url))).size > 5000);
});
test('Santa voice: Indian Hindi by default, English on choice, off after Christmas', () => {
  const a = js.indexOf('  const santaVoice = '), b = js.indexOf('  /** Click / test: the laugh alone */');
  const g = { name: 'Google हिन्दी', lang: 'hi-IN' }, voices = [{ name: 'Lekha', lang: 'hi-IN' }, g, { name: 'Grandpa (English (United States))', lang: 'en-US' }];
  const make = (fest, cfg, list) => new Function('festival', 'cfg', 'window', 'voiceList', 'plain', 'chunks', 'toSpeech', `${js.slice(a, b)}; return santaSpeech;`)(
    () => fest, cfg, { speechSynthesis: { getVoices: () => voices } }, () => list || [{ v: g, name: g.name, gender: 'female', nat: 3 }, { v: voices[0], name: 'Lekha', gender: 'female', nat: 4 }], (s) => String(s || '').toLowerCase(), (t) => (t ? [t] : []), (t) => t);
  const it = { key: 'rr', mood: 'happy', title: 'Run rate ▲ 12%', head: '372 tags · VC4', view: 'list', rows: [{ name: 'UMESH', val: '+20' }] };
  const say = make({ id: 'xmas' }, {}), r = say('आज 372 टैग्स लगे।', it);
  assert.equal(r.plan.name, 'Google हिन्दी'); assert.match(r.parts[0], /^\S.*, आज 372 टैग्स लगे।$/); assert.equal(r.ho, 'हो, हो, हो!');
  assert.equal(say('स्टॉक ख़त्म।', { key: 'x', mood: 'alert' }).parts[0], 'स्टॉक ख़त्म।');
  assert.match(say('1,240 new rows', { key: 'n', mood: 'alert', grp: 'data-arrival', rows: [{ name: 'EIR', val: '+1,240' }] }).parts[0], /नया डेटा आ गया है। EIR में 1,240 नई एंट्री/);
  const man = { v: {}, name: 'Microsoft Madhur Online (Natural)', gender: 'male', nat: 0 };
  assert.equal(make({ id: 'xmas' }, {}, [man])('x', it).plan.name, man.name);
  const e = make({ id: 'xmas' }, { santaVoice: 'en' })('x', it);
  assert.match(e.plan.name, /^Grandpa/); assert.equal(e.parts[0], 'Run rate up 12 percent. 372 tags, V C 4. Umesh, plus 20.');
  assert.equal(make(null, {})('x', it), null);
});
