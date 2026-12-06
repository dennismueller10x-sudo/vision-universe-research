// Monatslauf K5 und MIX: Gegentests auf künstlichen Daten. Schreibt nichts ins Repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, setSecurity, finalize } from './market.mjs';
import { monthEnds, FEATURES, latestFormation } from './merkmale.mjs';
import { crossSections } from './faktor-wf.mjs';
import { patternFlags } from './trader-wf.mjs';
import { prepare, DIMS } from './grosssuche.mjs';
import { evaluate, report, R, DEPOTS } from './monatslauf.mjs';

function calendar(n, start) { const out = []; let d = new Date(start + 'T00:00:00Z'); while (out.length < n) { const w = d.getUTCDay(); if (w && w < 6) out.push(d.toISOString().slice(0, 10)); d = new Date(d.getTime() + 864e5); } return out; }
const row = (fy, v) => [fy, 'FY', fy + '-12-31', v, (fy + 1) + '-01-20', 'acc' + fy, 0];
const years = Array.from({ length: 19 }, (_, k) => 2008 + k);
const bundle = (q) => ({ annual: { revenue: years.map((y) => row(y, 100)), gross_profit: years.map((y) => row(y, 100 * q)), total_assets: years.map((y) => row(y, 100)),
  net_income: years.map((y) => row(y, 10)), stockholders_equity: years.map((y) => row(y, 50)), shares_outstanding: years.map((y, k) => row(y, 100 - k * (1 + q))),
  operating_cash_flow: years.map((y) => row(y, 12)), free_cash_flow: years.map((y) => row(y, 8)) } });
const fi = (k) => FEATURES.findIndex((f) => f[0] === k);

function setup(lastDay) {
  let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const dates = calendar(5000, '2011-01-03').filter((d) => d <= lastDay), T = dates.length, S = 80;
  const q = Array.from({ length: S }, () => rnd()), paths = q.map((x) => { let p = 20; return Array.from({ length: T }, () => (p *= Math.exp(0.0002 + 0.0009 * x + 0.012 * (rnd() - 0.5)))); });
  const m = allocate(dates, paths.map((_, s) => 'ref_S' + s));
  paths.forEach((p, s) => { const c = Float64Array.from(p), o = Float64Array.from(p, (x, t) => (t ? p[t - 1] : x)); setSecurity(m, s, { o, h: c.map((x) => x * 1.001), l: c.map((x) => x * 0.999), c, rc: c, v: new Float64Array(T).fill(1e6) }); });
  finalize(m, Float64Array.from({ length: T }, (_, t) => 100 * Math.exp(0.0003 * t)));
  const xs = crossSections(m, (s) => bundle(q[s]), { from: 2014, universe: { maxRank: 1000, minPrice: 1 }, openLast: true });
  const endsT = monthEnds(m.dates), ends = endsT.map((t) => m.dates[t]), nextT = xs.map((x) => endsT[ends.indexOf(x.date) + 1] ?? x.t);
  return { m, xs, D: prepare(m, xs, patternFlags(m, xs), nextT) };
}

test('Vorab fest: zwei Depots, Zählbeginn; Stichtag ist der letzte Monatsschluss', () => {
  assert.equal(R.officialFrom, '2026-11-30'); assert.equal(R.k5Slots, 5); assert.deepEqual(Object.entries(DEPOTS).map(([k, d]) => [k, d.rule]), [['K5', 'A2'], ['MIX', 'A4']]);
  assert.equal(latestFormation(['2026-10-30', '2026-11-27', '2026-11-30', '2026-12-01', '2026-12-04']), '2026-11-30');   /* Monat läuft noch */
  assert.equal(latestFormation(['2026-11-30', '2026-12-30', '2026-12-31']), '2026-12-31');                              /* Monatsschluss erreicht */
  assert.equal(latestFormation(['2027-01-28', '2027-01-29']), '2027-01-29');                                            /* Freitag, danach nur Wochenende */
});

test('Offener letzter Stichtag: eigener Querschnitt mit Rendite 0; ein Dezember-Stichtag zählt zum Folgejahr', () => {
  const { xs, D } = setup('2026-12-31');
  assert.equal(xs.at(-1).date, '2026-12-31'); assert.ok(xs.at(-1).r.every((r) => r === 0)); assert.equal(xs.at(-2).date, '2026-11-30');
  assert.equal(D.years[D.yIdx[D.E - 1]], 2027); assert.equal(D.years[D.yIdx[D.E - 2]], 2026);
});

test('Durchlauf im Kleinen: Bestand, Gewichte, Mitschrift ab 30.11.2026, Konsole ohne Aktienliste', () => {
  const { D } = setup('2027-02-26'), sets = [[fi('momentum12_1')], [fi('gpa')]];
  const res = evaluate(D, sets, D.months.map(() => 0.008), (s) => 'S' + s);
  assert.equal(res.asOf, '2027-02-26');
  const { K5, MIX } = res.depots;
  assert.equal(K5.depots, 1); assert.equal(MIX.depots, 100); assert.equal(K5.year, 2027); assert.ok(K5.label.includes('5 Titel'));
  assert.ok(K5.titles >= 1 && K5.titles <= 5); assert.ok(MIX.titles > K5.titles);
  for (const d of [K5, MIX]) { const sum = d.cash + d.holdings.reduce((a, h) => a + h.weight, 0); assert.ok(Math.abs(sum - 1) < 0.02, `Summe ${sum}`); assert.match(d.listHash, /^[0-9a-f]{64}$/); assert.ok(Array.isArray(d.added) && Array.isArray(d.removed)); }
  assert.deepEqual(K5.record.map((r) => r.formation), ['2026-11-30', '2026-12-31', '2027-01-29']); assert.equal(MIX.record.length, 3);
  assert.ok(K5.record.every((r) => Number.isFinite(r.net) && r.spy === 0.008));
  const full = report({ result: res, dataFingerprint: 'x', smoke: true }), quiet = report({ result: res, dataFingerprint: 'x', smoke: true }, { tickers: false });
  assert.ok(full.includes(K5.holdings[0].ticker + ' |') && full.includes('Keine Empfehlung') && !full.includes('undefined') && !full.includes('NaN'));
  assert.ok(!/\| S\d+ \|/.test(quiet) && !/: S\d+/.test(quiet) && quiet.includes(K5.listHash));
  void DIMS;
});
