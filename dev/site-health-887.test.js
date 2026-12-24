/* v3.125.887 site health pass: restart cause (10 MB notify save every 3 min), dead boot CSS,
 * no purple or pink, GV API 4xx retry, and no Hindi-English text on the main screens. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

function loadSnapSame() {
  const src = read('server.js');
  const m = src.match(/function entitySnapSame\(prev, snap\) \{[\s\S]*?\n\}/);
  assert.ok(m, 'entitySnapSame exists');
  return new Function(`${m[0]}; return entitySnapSame;`)();
}

test('entity watch skips the save when nothing changed', () => {
  const same = loadSnapSame();
  const a = { ym: '2026-12', src: 'eir', at: 1, e: { x: [1, 2, 3], y: [0, 0, 1] } };
  const b = { ym: '2026-12', src: 'eir', at: 2, e: { x: [1, 2, 3], y: [0, 0, 1] } };
  assert.equal(same(a, b), true, 'only the timestamp differs');
  assert.equal(same(a, { ...b, e: { x: [1, 2, 4], y: [0, 0, 1] } }), false);
  assert.equal(same(a, { ...b, e: { x: [1, 2, 3] } }), false);
  assert.equal(same(a, { ...b, ym: '2027-01' }), false);
  assert.equal(same(null, b), false);
});

test('entity watch runs every 10 minutes and its baseline stays out of the urgent-save signature', () => {
  const src = read('server.js');
  assert.match(src, /if \(entitySnapSame\(prev, snap\)\) return \{ changed: 0/);
  assert.match(src, /setInterval\(\(\) => entityWatchTick\(\)\.catch\(\(\) => \{\}\), 10 \* 60e3\)/);
  assert.match(src, /const notifyImportantSig = [^\n]*entities: undefined/);
  assert.match(src, /if \(out\.length\) persistNotifySoon\(\); else persist\('notify'\)/);
});

test('pwa-premium.css has no literal \\n text (boot exit animation and shimmer work)', () => {
  const css = read('pwa-premium.css');
  assert.ok(!css.includes('\\n'), 'no backslash-n sequences');
  assert.match(css, /@keyframes premiumBootExit/);
});

function hue(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  if (!d) return null;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}

test('no purple or pink colours in the stylesheets (only the VC12 class colours are pink)', () => {
  const VC12 = new Set(['fbcfe0', '831843', 'e0458a', 'f29abf', 'c72f72', 'b0235f', '500724', '9d174d']);
  const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.css') && !f.startsWith('vendor-'));
  const bad = [];
  for (const f of files) {
    const css = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
      let x = m[1]; if (x.length === 3) x = x.split('').map((c) => c + c).join('');
      const c = hue(parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16));
      if (c && c.h >= 262 && c.h <= 345 && c.s > 0.3 && c.l > 0.12 && c.l < 0.97 && !VC12.has(m[1].toLowerCase())) bad.push(`${f}: #${m[1]}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('GV API report stops retrying on a 4xx answer', () => {
  const src = read('gvApiReport.js');
  assert.match(src, /st4 >= 400 && st4 < 500 && st4 !== 408 && st4 !== 429\) break;/);
});

test('main screens show English, not Hindi-English', () => {
  const checks = {
    'gvApiReport.js': ['din peeche', 'GV ki direct API se · ', 'API se load', '>peeche '],
    'tagInHand.js': ['mails padhi', 'Is filter me koi tag nahi'],
    'npciStatus.js': ['⏹ Ruko', 'Pichhli checks', 'Pichhli ${n}', '5000 tak', ' tak.</p>'],
    'mascot.js': ["'Poori site'", 'Robot ke updates', 'Robot se sunao', 'Puri list', 'Aaj ke kaam', 'ke best din', 'ki issuance`'],
    'home.js': ['🎯 Aaj ka focus<', 'Robot ke updates', '8 hafte', 'dono IDs me map'],
    'opsBrain.js': ['shabaashi do', 'Sabse zyada inactive'],
    'app.js': ['Agent ka address', 'Roz ka toll'],
  };
  for (const [f, words] of Object.entries(checks)) {
    const src = read(f);
    for (const w of words) assert.ok(!src.includes(w), `${f} still shows "${w}"`);
  }
});
