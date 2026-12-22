// Weltprobe Teil 2: kein Blick in die Zukunft, Kosten und Kalender auf erfundenen Daten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signals, run } from './timing.mjs';
const days = Array.from({ length: 600 }, (_, i) => new Date(Date.UTC(2001, 0, 1 + i)).toISOString().slice(0, 10).replaceAll('-', ''));
const mkt = days.map((_, i) => 0.001 + 0.01 * Math.sin(i * 1.7));
test('Signale des Tages i hängen nicht von den Renditen ab Tag i-1 ab', () => {
  const a = signals(mkt, days), b = signals(mkt.map((x, i) => (i >= 499 ? -0.2 : x)), days);
  assert.equal(a.trend[500], b.trend[500]); assert.equal(a.v[500], b.v[500]); assert.notEqual(a.v[501], b.v[501]);
});
test('Monatswechsel: letzter und erste drei Tage des Monats', () => {
  const { tom } = signals(mkt, days), at = (d) => tom[days.indexOf(d)];
  assert.deepEqual(['20010130', '20010131', '20010201', '20010203', '20010204'].map(at), [0, 1, 1, 1, 0]);
});
test('Neutrale Regel ist der Markt; Monatswechsel kostet Handel und Kreditaufschlag', () => {
  const s = signals(mkt, days), rf = mkt.map(() => 0), n = run(mkt, rf, s, { a: 0, lo: 1, k: 1, m: 0 });
  assert.equal(n.handel, 0); assert.ok(n.r.every((x, i) => x === null || x === mkt[i]));
  const i = days.indexOf('20020131'), m = run(mkt, rf, s, { a: 0, lo: 1, k: 1, m: 1 }); assert.ok(Math.abs(m.r[i] - (2 * mkt[i] - 0.015 / 252 - 5e-4)) < 1e-12);
});
