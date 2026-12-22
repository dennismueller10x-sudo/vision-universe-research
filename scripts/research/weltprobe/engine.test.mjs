// Weltprobe: Rechenkern auf erfundenen Daten mit bekanntem Ergebnis. Schreibt nichts ins Repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMonthly, sleeve, mix, trendScore, overlay, compare, holm, subsets, nwT, bootP } from './engine.mjs';

test('Parser: Kopfzeile mit Leerzeichen, nur erster Block, -99.99 fehlt', () => {
  const t = parseMonthly('x\r\n  Monthly\r\n ,BIG HiPRIOR,ME4 PRIOR5\r\n199001  ,1.00 ,-99.99\r\n199002  ,2.00 ,4.00\r\n\r\n ,BIG HiPRIOR\r\n199001,9\r\n');
  assert.equal(t.get('BIG HiPRIOR').get('199001'), 0.01); assert.equal(t.get('ME4 PRIOR5').has('199001'), false);
  assert.deepEqual(sleeve('MOM', t, 'ME4-5', ['199001', '199002']), [null, 0.03]);
});
test('Mischung zieht Umschlag mal Kosten ab', () => {
  const r = mix(['MOM'], { MOM: [0.01] }, ['200001'], () => 0.002); assert.ok(Math.abs(r[0] - (0.01 - 0.65 * 0.002)) < 1e-12);
});
test('Trend und Quote sehen den laufenden Monat nicht', () => {
  const up = Array(12).fill(0.01), a = trendScore([...up, -0.5, 0]), b = trendScore([...up, 0.5, 0]);
  assert.equal(a[12], 1); assert.equal(a[12], b[12]); assert.equal(a[13], 0); assert.equal(a[11], null);
});
test('Quote: Hebel 2 zahlt Zins plus Aufschlag, Kasse bringt den Zins', () => {
  const o = (lo, hi, s) => overlay([0.01], [0.002], [s], { lo, hi })[0];
  assert.ok(Math.abs(o(0, 2, 1) - (0.02 - 0.002 - 0.015 / 12)) < 1e-12); assert.equal(o(0, 2, 0), 0.002);
});
test('Vergleich mit sich selbst ist null; klarer Vorsprung ist klar', () => {
  const m = Array.from({ length: 240 }, (_, i) => String(2000 + Math.floor(i / 12)) + String(i % 12 + 1).padStart(2, '0')), rf = m.map(() => 0), mk = m.map((_, i) => 0.03 * Math.sin(i)), r = mk.map((x, i) => x + 0.005 + 0.01 * Math.cos(i * 2));
  assert.equal(compare(mk, mk, rf, m).excess, 0); const c = compare(r, mk, rf, m, { boot: true }); assert.ok(c.p < 0.001 && c.win10y === 1 && c.excess > 0.05);
});
test('Kein Vorsprung ergibt keinen kleinen p-Wert', () => { const d = Array.from({ length: 300 }, (_, i) => (i % 2 ? 0.02 : -0.02)); assert.ok(bootP(d, { reps: 499 }) > 0.3 && Math.abs(nwT(d)) < 0.5); });
test('Holm und Teilmengen', () => { assert.deepEqual(holm([0.01, 0.04, 0.03]), [0.03, 0.06, 0.06]); assert.equal(subsets([1, 2, 3, 4]).length, 15); });
