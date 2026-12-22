import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const nearestRef = new Function(`${/function nearestRef\(refs\) \{[\s\S]*?\n\}/.exec(src)[0]}; return nearestRef;`)();
test('nearestRef picks the same neighbour as comparing with every one', () => {
  for (let k = 0; k < 200; k++) {
    const refs = Array.from({ length: 1 + (k % 40) }, (_, i) => ({ bc: String(1000 + Math.floor(Math.random() * 90)), i }));
    const near = nearestRef(refs);
    for (let n = 990n; n < 1100n; n++) {
      let best = null, bd = 0n;
      for (const x of refs) { const v = BigInt(x.bc), d = v > n ? v - n : n - v; if (!best || d < bd) { best = x; bd = d; } }
      assert.equal(near(n), best);
    }
  }
});
