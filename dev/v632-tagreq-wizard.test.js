import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(ROOT, f), 'utf8');

test('v632 wizard: 3 steps, step gate, sticky Next bar, draft banner', () => {
  const tr = read('tagRequest.js');
  assert.match(tr, /data-tr-step="1"/); assert.match(tr, /data-tr-step="2"/); assert.match(tr, /data-tr-step="3"/);
  assert.match(tr, /function stepGate\(/); assert.match(tr, /data-tr-act="next"/); assert.match(tr, /tr-draft-banner/);
  assert.match(tr, /tr-qsug/); assert.match(tr, /tr-qstep/);
});
test('v632 success screen + employee push wiring', () => {
  const tr = read('tagRequest.js'), srv = read('server.js');
  assert.match(tr, /tr-done-rid/); assert.match(tr, /enableEmployeePush/);
  assert.match(srv, /\/api\/public\/tag-request\/push-subscribe/);
  assert.match(srv, /notifyEmployeeTagPush\(row\)/);
  assert.match(srv, /function tagRequestWatchdog/);
});
test('v632 agents snapshot is served compressed once with an ETag', () => {
  const srv = read('server.js');
  assert.match(srv, /function sendTagAgentsSnapshot/); assert.match(srv, /ETag: tagAgentsWire\.etag/);
  assert.doesNotMatch(read('app.js'), /\.warmSnapshot\(/, 'admin tabs no longer own snapshot rebuilds');
  assert.match(srv, /bgQ\('tagAgentsNightly', \(\) => tagAgentsNightly\(\)\)/, 'server schedules the nightly rebuild (through the memory queue)');
});
test('v632 no purple or pink in the Tag Request stylesheet', () => {
  assert.doesNotMatch(read('styles-tagRequest.css'), /#7c3aed|#db2777|#6366f1|#ede9fe|#fce7f3/i);
});
test('v635 employee link receives the admin suggestion settings', () => {
  assert.match(read('server.js'), /suggestDays: Math\.min\(90/);
  assert.match(read('publicForm.js'), /f\.suggestDays = Number\(cfg\.suggestDays\)/);
});
test('v637 GV master ID is never shown or used for contact lookup', () => {
  assert.match(read('tagRequest.js'), /const noMaster = /);
  assert.match(read('tagRequest.js'), /agentId: noMaster\(rec\.rawId/);
  assert.match(read('server.js'), /GV master ID = ApnaPayment's own account/);
});
