// „20 Aktien": Gegentests auf künstlichen Daten mit bekanntem Ergebnis. Schreibt nichts ins Repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, setSecurity, setTerminal, finalize } from './market.mjs';
import { marketCap, zwanzig, summarize, cagr, maxDd, years } from './zwanzig.mjs';

const days = (n) => { const out = []; for (let d = Date.UTC(2008, 0, 1); out.length < n; d += 864e5) { const w = new Date(d).getUTCDay(); if (w && w < 6) out.push(new Date(d).toISOString().slice(0, 10)); } return out; };
const fund = (shares, extra = 1) => { const y = (v) => [2008, 2009, 2010, 2011].map((fy) => [fy, 'FY', `${fy}-12-31`, v, `${fy + 1}-02-20`, 'a' + fy, 0]); return { annual: { revenue: y(100), gross_profit: y(40 * extra), net_income: y(10 * extra), free_cash_flow: y(9 * extra), operating_cash_flow: y(12 * extra), total_assets: y(200), stockholders_equity: y(100), shares_outstanding: y(shares) } }; };
function market(paths, raw = {}) {
  const T = paths[0].length, m = allocate(days(T), paths.map((_, s) => 'S' + s));
  paths.forEach((p, s) => { const c = Float64Array.from(p); setSecurity(m, s, { o: c, h: c, l: c, c, rc: Float64Array.from(raw[s] || p), v: new Float64Array(T).fill(1e6) }); });
  return finalize(m, new Float64Array(T).fill(100));
}

test('Börsenwert: Split nach der Meldung wird nachgezogen, fehlende Aktienzahl ergibt nichts', () => {
  const T = 800, adj = Array(T).fill(10), t = 700, split = 650, m = market([adj], { 0: adj.map((_, i) => (i < split ? 40 : 10)) });
  assert.ok(m.dates[split] > '2010-02-20' && m.dates[t] < '2011-02-20');
  assert.equal(Math.round(marketCap(m, 0, t, fund(5))), 200); // 5 Aktien vor dem Split 4:1 -> 20 Aktien × 10 $
  assert.equal(Math.round(marketCap(m, 0, split - 1, fund(5))), 200);
  assert.equal(marketCap(m, 0, t, null), null);
});

test('Liste von heute schönt: ein späterer Totalausfall fehlt dort, in der damaligen Liste zählt er voll', () => {
  const T = 1000, end = 800, good = Array.from({ length: T }, (_, i) => 20 * 1.0003 ** i), bad = Array.from({ length: T }, (_, i) => (i <= end ? 20 * 1.001 ** i : NaN));
  const m = market([good, good.map((x) => x * 1.1), bad]); setTerminal(m, 2, end, 0);
  const z = zwanzig(m, () => fund(10), { top: 3, sizes: [1] }), rows = summarize(z, m, z.months.map(() => 0)), get = (k) => rows.find((r) => r.key === k);
  assert.equal(z.info.heute, 2); assert.equal(z.info.damals[0], 3); assert.equal(z.info.verschwunden[0], 1);
  assert.equal(Math.min(...z.books['damals|momentum|1'].gross), -1); // Momentum hielt den Ausfall
  assert.ok(get('heute|momentum|1').gesamt > 0.05); assert.ok(get('damals|momentum|1').gesamt <= -0.99);
});

test('Quality wählt die profitablere Firma; Kennzahlen stimmen', () => {
  const T = 900, flat = Array(T).fill(20), up = Array.from({ length: T }, (_, i) => 20 * 1.0005 ** i), m = market([flat, up]);
  const z = zwanzig(m, (s) => fund(10, s ? 2 : 1), { top: 2, sizes: [1] });
  assert.deepEqual([...z.books['damals|quality|1'].contrib.keys()], [1]);
  assert.ok(Math.abs(cagr(Array(12).fill(0.01)) - (1.01 ** 12 - 1)) < 1e-12);
  assert.ok(Math.abs(maxDd([0.1, -0.5, 0.2]) + 0.5) < 1e-12);
});

test('Umschichtungstag verschiebt die Stichtage; Kalenderjahre ordnen den Januar richtig zu', () => {
  const T = 700, m = market([Array(T).fill(20), Array(T).fill(30)]), a = zwanzig(m, () => fund(10), { top: 2, sizes: [1] }), b = zwanzig(m, () => fund(10), { top: 2, sizes: [1], shift: 5 });
  assert.equal(b.ends[0], a.ends[0] + 5);
  assert.deepEqual(years(['2019-12-31', '2020-01-31', '2020-12-31'], [0.1, 0.1, 0.5]), { 2020: 0.21, 2021: 0.5 });
});
