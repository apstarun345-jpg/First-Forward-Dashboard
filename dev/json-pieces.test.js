import test from 'node:test'; import assert from 'node:assert/strict'; import crypto from 'node:crypto'; import { readFileSync } from 'node:fs';
import { jsonBuffer, jsonHash, pack, packSync, unpack } from '../json-pieces.js'; import { AppsScriptStore } from '../apps-script-storage.js';
const odd = { a: undefined, b: () => 1, c: [undefined, null, () => 1, NaN, 1.5, 'x"\n\u2028', '₹ 😀', '\ud800'], d: new Date(0), e: { toJSON: () => undefined }, f: {}, g: [], h: { i: { j: { k: { l: [1, { m: 'n' }] } } } }, 'k"ey': true, 5: 1, o: Object.create(null), p: Symbol('x'), q: [[[[[[1]]]]]], r: new Map([[1, 2]]), s: Buffer.from('hi'), t: [new Date(1)] };
test('byte for byte the same as JSON.stringify', () => {
  for (const v of [odd, [], {}, null, 'x', 5, [odd, odd], { workspace: { tagRequests: Array.from({ length: 3000 }, (_, i) => ({ id: i, n: 'नाम ₹' + i, o: odd })) } }]) assert.equal(jsonBuffer(v).toString(), JSON.stringify(v));
  assert.equal(jsonHash(odd), jsonHash({ ...odd })); assert.notEqual(jsonHash({ a: 1 }), jsonHash({ a: 2 }));
});
test('packed copy comes back', async () => { const b = jsonBuffer(odd); const p = await pack(b); assert.equal(p.hash, packSync(b).hash); assert.deepEqual(unpack(p), JSON.parse(JSON.stringify(odd))); });
test('write request: right shape, decodes, all sizes', async () => {
  let body; const st = new AppsScriptStore({ url: 'https://script.google.com/macros/s/x/exec', secret: 's'.repeat(20), batchDelay: 1, slowKinds: {}, fetchImpl: async (u, o) => { body = JSON.parse(Buffer.from(o.body).toString()); return new Response(JSON.stringify({ ok: true })); } });
  for (const n of [0, 1, 2, 3, 196608 - 30, 196607, 262144, 700001]) {
    const v = { x: 'é'.repeat(n) }; await Promise.all([st.save('notify', null, jsonBuffer(v)), st.save('users', [{ n }])]);
    assert.equal(body.action, 'write'); assert.equal(body.secret, 's'.repeat(20)); assert.deepEqual(st.decode('notify', body.records.notify), v); assert.deepEqual(st.decode('users', body.records.users), [{ n }]);
  }
});
test('nothing is saved before the stored data is read', () => { const s = readFileSync(new URL('../server.js', import.meta.url), 'utf8'); assert.ok(s.indexOf('storageOpen.notify.open()') > s.indexOf('db.notify = { items: Array.isArray(storedNotify.items)')); assert.match(s, /if \(!gate\.ready\) return gate\.p\.then/); });
