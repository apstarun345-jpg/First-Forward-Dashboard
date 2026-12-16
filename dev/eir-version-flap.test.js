/* 🗓️ 16 Dec: "daily data arrived: EIR" every 10 min, the count flipping 99685 ↔ 99684 between the Apps Script
   reading ("2026-12-15 17:30:00", header row counted) and Google's count(A) + max ("Date(2026,11,15)"). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { eirDayKey, eirSigSame, eirRowsFromMeta } from '../daily-sig.js';

test('both date forms give the same day', () => {
  assert.equal(eirDayKey('2026-12-15 17:30:00'), '2026-12-15');
  assert.equal(eirDayKey('Date(2026,11,15)'), '2026-12-15', 'gviz months are 0-based');
  assert.equal(eirDayKey('Date(2026,0,5,6,40,33)'), '2026-01-05');
  assert.equal(eirDayKey('2026-1-5'), '2026-01-05');
  assert.equal(eirDayKey(''), '');
  assert.equal(eirDayKey('15/12/2026'), '');
});

test('Apps Script row count leaves out the header row', () => {
  assert.equal(eirRowsFromMeta({ lastRow: 99685, totalRows: 99685 }, 1), 99684);
  assert.equal(eirRowsFromMeta({ lastRow: 99685, totalRows: 99690 }, 1), 99684, 'last filled key row, not trailing blank rows');
  assert.equal(eirRowsFromMeta({ lastRow: 0 }, 1), 0);
});

test('the two readings of one version are the same version; real new data is not', () => {
  assert.equal(eirSigSame('99685|2026-12-15 17:30:00', '99684|Date(2026,11,15)'), true, 'the logged flip');
  assert.equal(eirSigSame('99684|Date(2026,11,15)', '99685|2026-12-15 17:30:00'), true);
  assert.equal(eirSigSame('99684|2026-12-15 17:30:00', '99684|Date(2026,11,15)'), true, 'same count');
  assert.equal(eirSigSame('99684|Date(2026,11,15)', '103210|2026-12-16 09:10:00'), false, 'next day import');
  assert.equal(eirSigSame('99684|Date(2026,11,15)', '99685|2026-12-16 09:10:00'), false, 'new day');
  assert.equal(eirSigSame('99684|Date(2026,11,15)', '99690|Date(2026,11,15)'), false, 'more rows');
  assert.equal(eirSigSame('', '99684|x'), false);
});

test('server uses them for the version check and for a saved copy', () => {
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /import \{ eirSigSame, eirRowsFromMeta \} from '\.\/daily-sig\.js'/);
  assert.match(src, /vals = \[String\(eirRowsFromMeta\(tt, 1\)\), metaLatest\]/);
  assert.doesNotMatch(src, /String\(tt\.totalRows \|\| tt\.lastRow\)/);
  assert.match(src, /t\.label === 'EIR' && eirSigSame\(prev\.sig, sig\)/);
  assert.match(src, /label === 'EIR' && eirSigSame\(r\.obj\.sig, sig\)/);
  assert.match(src, /m\.restore\(\{ \.\.\.copy, sig \}, 'saved copy after restart'\)/);
});
