// Faktor-Monitor vorwärts: Gegentests auf künstlichen Snapshots. Schreibt nichts ins Repository.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spearman, monthlyIc, rolling, FACTORS, SINGLE } from './faktor-monitor.mjs';
import { evaluate } from './forward.mjs';

test('Spearman: perfekte und umgekehrte Ordnung, zu wenige Werte -> null', () => {
  assert.ok(Math.abs(spearman([1, 2, 3, 4], [5, 6, 7, 9]) - 1) < 1e-12);
  assert.ok(Math.abs(spearman([1, 2, 3, 4], [9, 7, 6, 5]) + 1) < 1e-12);
  assert.equal(spearman([1, 2], [1, 2]), null);
});

test('IC je Monat: ein Faktor, der die Monatsrendite ordnet, hat IC 1; einer, der sie umkehrt, −1', () => {
  const tickers = Array.from({ length: 20 }, (_, i) => 'T' + i);
  const days = ['2026-10-01', '2026-10-02', '2026-11-02', '2026-11-03'];
  const snap = (asOf) => ({ asOf, rows: Object.fromEntries(tickers.map((t, i) => [t, { quality: i, growth: -i, momentum: i, value: null, profitability: i, risk: i }])) });
  const price = (i) => days.map((d, k) => [d, 100 * (k >= 3 ? 1 + i / 100 : 1)]);
  const spy = days.map((d) => [d, 100]);
  const snaps = [snap('2026-10-01'), snap('2026-11-02')];
  const months = monthlyIc(snaps, (t) => price(+t.slice(1)), spy);
  assert.equal(months.length, 1);
  assert.ok(Math.abs(months[0].ic.quality.ic - 1) < 1e-12);
  assert.ok(Math.abs(months[0].ic.growth.ic + 1) < 1e-12);
  assert.equal(months[0].ic.value.ic, null);
  const top = evaluate(snaps, (t) => price(+t.slice(1)), spy, { variants: SINGLE });
  const r = rolling(months, top);
  assert.equal(r.quality.months, 1);
  assert.equal(r.quality.ic12, null); // erst ab 12 Monaten
  assert.deepEqual(Object.keys(r), FACTORS);
});
