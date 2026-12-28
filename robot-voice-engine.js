// v3.125.1041 — the robot's natural Hindi voice (Kokoro-82M, voice "hf_beta", Apache 2.0). Runs as its own small process that robot-voice.js
// starts on the Mac copy when something is to be said, and that ends by itself after a quiet while, so the site never carries its memory.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RATE = 24000;
const PUNCT = /(?:\s*(?:[;:!?¡¿—…"«»“”(){}\[\]]|[.,](?!\d))+\s*)+/g;
/** Cuts a line at its marks: the marks are kept, only the words go to the phoneme step. */
export function pieces(text) {
  const t = String(text || '').trim(), out = []; let i = 0;
  for (const m of t.matchAll(PUNCT)) { const a = t.slice(i, m.index).trim(); if (a) out.push({ say: a }); out.push({ mark: m[0] }); i = m.index + m[0].length; }
  const rest = t.slice(i).trim(); if (rest) out.push({ say: rest });
  return out;
}
/** Silence off both ends, rumble below 70 Hz out, one loudness for every line, soft edges. */
export function polish(x) {
  let a = 0, b = x.length - 1;
  while (a < b && Math.abs(x[a]) <= 0.01) a++;
  while (b > a && Math.abs(x[b]) <= 0.01) b--;
  if (b - a < 200) return new Float32Array(0);
  const y = Float32Array.from(x.subarray(Math.max(0, a - 600), Math.min(x.length, b + 1500)));
  const w = 2 * Math.PI * 70 / RATE, al = Math.sin(w) / Math.SQRT2, c = Math.cos(w), a0 = 1 + al;
  const b0 = (1 + c) / 2 / a0, b1 = -(1 + c) / a0, a1 = -2 * c / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, peak = 0;
  for (let i = 0; i < y.length; i++) { const v = y[i], o = b0 * v + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o; }
  const F = 480, loud = [];
  for (let i = 0; i + F <= y.length; i += F) { let s = 0; for (let k = i; k < i + F; k++) s += y[k] * y[k]; loud.push(Math.sqrt(s / F)); }
  const top = Math.max(...loud, 1e-6), voiced = loud.filter((v) => v > top * 0.1), rms = Math.sqrt(voiced.reduce((s, v) => s + v * v, 0) / Math.max(1, voiced.length)) || 1;
  for (const v of y) peak = Math.max(peak, Math.abs(v));
  const gain = Math.min(0.14 / rms, 0.84 / Math.max(peak, 1e-6)), edge = 120;
  for (let i = 0; i < y.length; i++) y[i] *= gain * Math.min(1, i / edge, (y.length - 1 - i) / edge);
  return y;
}
export function wav(x) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2);
  return b;
}
/** dir = the folder robot-voice.js filled: engine/onnxruntime-node, engine/onnxruntime-common, espeak/, model.onnx */
export async function openEngine(dir, dataDir) {
  const vocab = JSON.parse(fs.readFileSync(path.join(dataDir, 'kokoro-vocab.json'), 'utf8'));
  const raw = zlib.gunzipSync(fs.readFileSync(path.join(dataDir, 'hf_beta.f32.gz'))), style = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), rows = style.length / 256;
  const ort = createRequire(path.join(dir, 'node_modules', 'x.js'))('onnxruntime-node');
  const es = path.join(dir, 'node_modules', 'espeak-ng', 'dist'), Espeak = (await import(pathToFileURL(path.join(es, 'espeak-ng.js')).href)).default;
  const mod = await WebAssembly.compile(fs.readFileSync(path.join(es, 'espeak-ng.wasm')));
  const cpus = os.cpus().length, sess = await ort.InferenceSession.create(path.join(dir, 'model.onnx'), { intraOpNumThreads: cpus >= 8 ? 4 : Math.max(1, Math.min(2, cpus)), logSeverityLevel: 3 });
  const phonemes = async (words) => {
    const e = await Espeak({ print() {}, printErr() {}, instantiateWasm: (im, ok) => { WebAssembly.instantiate(mod, im).then((i) => ok(i, mod)); return {}; }, arguments: ['--phonout', 'g', '-q', '-b', '1', '--ipa', '-v', 'hi', words] });
    return e.FS.readFile('g', { encoding: 'utf8' }).replace(/\([a-z-]{2,8}\)/g, '').trim().split(/\s*\n\s*/).join(' ');
  };
  /** Letters joined by "·" (यू·एस) are said one by one: long vowels and a small stop between them. Read as words they run together ("yusk"). */
  const words = async (say) => {
    let out = ''; for (const part of say.split(/(\S+(?:·\S+)+)/)) { if (!part.trim()) continue; if (!part.includes('·')) { out += `${out ? ' ' : ''}${await phonemes(part.trim())}`; continue; } const L = []; for (const c of part.split('·')) L.push((await phonemes(c)).replace(/i$/, 'iː').replace(/ː/g, 'ːːː')); out += `${out ? ', ' : ''}${L.join(', ')},`; }
    return out;
  };
  const toPhonemes = async (text) => { let out = ''; for (const p of pieces(text)) out += p.mark || await words(p.say); return [...out.replace(/\s+/g, ' ')].filter((c) => c in vocab).join('').trim(); };
  return {
    toPhonemes,
    async speak(text, speed = 0.96) {
      const ids = [...await toPhonemes(text)].map((c) => vocab[c]).slice(0, 500); if (!ids.length) throw new Error('nothing to say');
      const row = Math.min(ids.length, rows) - 1;
      const out = await sess.run({
        tokens: new ort.Tensor('int64', BigInt64Array.from([0, ...ids, 0].map(BigInt)), [1, ids.length + 2]),
        style: new ort.Tensor('float32', style.slice(row * 256, row * 256 + 256), [1, 256]),
        speed: new ort.Tensor('float32', Float32Array.of(speed), [1])
      });
      const x = polish(out[sess.outputNames[0]].data); if (!x.length) throw new Error('no sound');
      return x;
    }
  };
}

if (process.send && process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir, dataDir, idleMs] = process.argv.slice(2);
  let quit = 0, line = Promise.resolve();
  const rest = () => { clearTimeout(quit); quit = setTimeout(() => process.exit(0), Number(idleMs) || 10 * 60e3); };
  process.on('disconnect', () => process.exit(0));
  openEngine(dir, dataDir).then((eng) => {
    process.send({ ready: true }); rest();
    process.on('message', (m) => {
      clearTimeout(quit);
      line = line.then(async () => {
        try { fs.writeFileSync(m.file, wav(await eng.speak(m.text, m.speed))); process.send({ id: m.id, ok: true }); }
        catch (e) { process.send({ id: m.id, error: String((e && e.message) || e).slice(0, 200) }); }
        rest();
      });
    });
  }).catch((e) => { process.send({ fatal: String((e && e.message) || e).slice(0, 300) }, () => process.exit(1)); });
}
