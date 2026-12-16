/* Logs: a request the 504-guard already answered must not throw ERR_HTTP_HEADERS_SENT from a late setHeader,
   and the issued-register summary line must not carry an empty "error" field (Render filed it as an error). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

test('504-guard turns setHeader into a no-op after its 503', () => {
  const at = src.indexOf("console.warn(`⏱️ 504-guard:");
  const block = src.slice(src.lastIndexOf('res.writeHead(503', at), at);
  assert.match(block, /res\.setHeader = \(\) => res;/);
});

test('issued register line leaves out an empty error', () => {
  assert.match(src, /const logStats = \{ \.\.\.stats \}; if \(!logStats\.error\) delete logStats\.error;/);
  assert.match(src, /issued register \(\$\{reason\}\):`, JSON\.stringify\(logStats\)/);
});
