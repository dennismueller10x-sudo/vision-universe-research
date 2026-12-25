'use strict';
// Vorprüfung des KI-Depot-Wochenlaufs (ki-lauf-check.cjs): veraltete Kurse stoppen den Lauf, Entscheidung nur in der
// ersten Woche des Monats, verpasste Monate werden gezählt und nicht nachgeholt.
const test = require('node:test');
const assert = require('node:assert/strict');
const { assess } = require('./ki-lauf-check.cjs');

const data = (spy, close, ecb = null, needEcb = false) => ({
  spySeries: { required: true, last: spy }, publishedClose: { required: true, last: close }, ecb: { required: needEcb, last: ecb },
});

test('KL-1 · Datenstand von main (SPY bis 06.11.) stoppt den Lauf', () => {
  const r = assess({ today: '2026-12-22', data: data('2026-11-06', '2026-12-21'), decided: { A: ['2026-11-05'], B: ['2026-11-05'] } });
  assert.equal(r.ok, false);
  assert.equal(r.data.spySeries.ok, false);
  assert.deepEqual(r.decide, { A: false, B: false });
});

test('KL-2 · aktueller Datenstand am 22.12.: keine Entscheidung (außerhalb der ersten Woche), Dezember ausgefallen', () => {
  const r = assess({ today: '2026-12-22', data: data('2026-12-21', '2026-12-21'), decided: { A: ['2026-11-05'], B: ['2026-11-05'] } });
  assert.equal(r.ok, true);
  assert.equal(r.decisionWindow, false);
  assert.deepEqual(r.decide, { A: false, B: false });
  assert.deepEqual(r.missedMonths.A, ['2026-12']);
});

test('KL-3 · erste Dienstagssitzung im Januar: Entscheidung fällig, Dezember bleibt als ausgefallen gezählt', () => {
  const r = assess({ today: '2027-01-05', data: data('2027-01-04', '2027-01-04'), decided: { A: ['2026-11-05'], B: ['2026-11-05'] } });
  assert.deepEqual(r.decide, { A: true, B: true });
  assert.deepEqual(r.missedMonths.B, ['2026-12']);
});

test('KL-4 · schon entschieden diesen Monat: nichts fällig; EZB-Kurse zählen nur mit Europa (Ergänzung 3)', () => {
  const r = assess({ today: '2027-01-05', data: data('2027-01-04', '2027-01-04', '2026-11-06', false), decided: { A: ['2027-01-04'], B: ['2027-01-04'] } });
  assert.equal(r.ok, true);
  assert.deepEqual(r.decide, { A: false, B: false });
  const eu = assess({ today: '2027-01-05', data: data('2027-01-04', '2027-01-04', '2026-11-06', true), decided: { A: [], B: [] } });
  assert.equal(eu.ok, false);
});
