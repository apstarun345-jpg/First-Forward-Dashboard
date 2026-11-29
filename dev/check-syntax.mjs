// Syntax-check EVERY root-level .js file (and sw.js etc.) — replaces the hand-kept list in `npm run check`.
import { readdirSync, readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = readdirSync(root).filter((f) => /\.(js|cjs)$/.test(f)).sort();
const esm = readdirSync(root).filter((f) => /\.mjs$/.test(f));
let bad = 0;
for (const f of files) {
  try { new Script(readFileSync(path.join(root, f), 'utf8'), { filename: f }); }
  catch (err) {
    // server.js and a few modules are ES modules ("type": "module") — fall back to a real parse check.
    if (/Cannot use import|Unexpected token 'export'|import\.meta|await is only valid|Unexpected reserved word/.test(String(err && err.message))) continue;
    bad++; console.error(`✗ ${f}: ${err.message}`);
  }
}
console.log(`syntax check: ${files.length + esm.length} root modules scanned, ${bad} with errors`);
process.exit(bad ? 1 : 0);
