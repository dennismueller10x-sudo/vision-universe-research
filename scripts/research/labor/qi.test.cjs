'use strict';
// Studie Q+I (docs/research/labor/QI_PROTOKOLL.md): genau die vier K6-Varianten; Final gesperrt ohne eingefrorenes Protokoll.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const R = require('./run-labor.cjs');

test('Q+I: genau die vier K6-Varianten (Qualitaet + Insiderkauf 26 Wochen, Filter aus/an, 13/26 Wochen, 25 Titel)', () => {
  const v = R.qiVariants();
  assert.deepEqual(v.map(x => x.id), ['K6-F0-W13-N25', 'K6-F0-W26-N25', 'K6-F1-W13-N25', 'K6-F1-W26-N25']);
  assert.ok(v.every(x => x.score === 'K6' && x.n === 25));
});

test('Q+I: Final-Phase verweigert einen zweiten Lauf (Ergebnis liegt schon vor)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qi-'));
  fs.writeFileSync(path.join(dir, 'qi-public.json'), '{}');
  const r = spawnSync(process.execPath, [path.join(__dirname, 'run-labor.cjs'), '--phase', 'qi', '--out-dir', dir], { encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /QI_ALREADY_RUN/);
});

test('Q+I: Fenster 2012-2015 und eingefrorener Protokoll-Hash', () => {
  const fs2 = require('node:fs'), crypto = require('node:crypto');
  assert.deepEqual([...R.QI_WINDOW], ['2012-01-01', '2015-12-31']);
  const src = fs2.readFileSync(path.join(__dirname, 'run-labor.cjs'), 'utf8'), m = /QI_PROTOCOL_SHA256 = '([0-9a-f]{64})'/.exec(src);
  const h = crypto.createHash('sha256').update(fs2.readFileSync(path.join(__dirname, '../../../docs/research/labor/QI_PROTOKOLL.md'))).digest('hex');
  assert.ok(m && m[1] === h, 'QI_PROTOKOLL.md weicht vom eingefrorenen Hash ab');
});
