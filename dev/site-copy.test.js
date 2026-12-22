import test from 'node:test';
import assert from 'node:assert/strict';
import { signCopy, verifyCopy, toSend, forLive } from '../site-copy.js';
const S = 'a-long-shared-secret-123';
test('only a fresh, untouched message with the right secret is accepted', () => {
  const t = String(Date.now()), b = '{"requests":[]}', g = signCopy(S, t, b);
  assert.equal(verifyCopy(S, t, b, g), true);
  assert.equal(verifyCopy(S, t, b + ' ', g), false);
  assert.equal(verifyCopy('another-long-secret-456', t, b, g), false);
  assert.equal(verifyCopy('', t, b, signCopy('', t, b)), false);
  const old = String(Date.now() - 11 * 60e3); assert.equal(verifyCopy(S, old, b, signCopy(S, old, b)), false);
  for (const x of [undefined, '', 'zz', g.slice(1)]) assert.equal(verifyCopy(S, t, b, x), false);
});
test('only new requests of the copy are sent, once, without private fields', () => {
  const at = new Date().toISOString();
  assert.deepEqual(toSend([{ id: '12345', at, status: 'pending' }, { id: '1234', at }, { id: '12346', at, sentToLiveAt: at }, { id: '12347', at, status: 'rejected' }]).map((r) => r.id), ['12345']);
  assert.deepEqual(forLive({ id: '12345', ip: '1.2.3.4', submissionId: 'x', status: 'approved', note: 'n' }), { id: '12345', note: 'n' });
});
