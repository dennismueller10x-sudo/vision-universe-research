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

test('Q+I: Final-Phase verweigert, solange das Protokoll nicht eingefroren ist', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qi-'));
  const r = spawnSync(process.execPath, [path.join(__dirname, 'run-labor.cjs'), '--phase', 'qi', '--out-dir', dir], { encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /QI_PROTOCOL_NOT_FROZEN|QI_PROTOCOL_CHANGED|QI_NOT_CONFIRMED/);
});
