// Großsuche (Stufe 13): Gegentests auf künstlichen Daten. Schreibt nichts ins Repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, setSecurity, finalize } from './market.mjs';
import { monthEnds, FEATURES } from './merkmale.mjs';
import { crossSections } from './faktor-wf.mjs';
import { patternFlags } from './trader-wf.mjs';
import { drift } from './laufen-lassen.mjs';
import { scoreSets, decode, localId, PER_SCORE, DIMS, prepare, seriesOf, sweep, adaptive, evaluate, report, R } from './grosssuche.mjs';

function calendar(n, start) { const out = []; let d = new Date(start + 'T00:00:00Z'); while (out.length < n) { const w = d.getUTCDay(); if (w && w < 6) out.push(d.toISOString().slice(0, 10)); d = new Date(d.getTime() + 864e5); } return out; }
function market(paths, start = '2011-01-03') {
  const T = paths[0].length, m = allocate(calendar(T, start), paths.map((_, s) => 'ref_S' + s));
  paths.forEach((p, s) => { const c = Float64Array.from(p), o = Float64Array.from(p, (x, t) => (t ? p[t - 1] : x)); setSecurity(m, s, { o, h: c.map((x) => x * 1.001), l: c.map((x) => x * 0.999), c, rc: c, v: new Float64Array(T).fill(1e6) }); });
  return finalize(m, Float64Array.from({ length: T }, (_, t) => 100 * Math.exp(0.0003 * t)));
}
const row = (fy, v) => [fy, 'FY', fy + '-12-31', v, (fy + 1) + '-01-20', 'acc' + fy, 0];
const years = Array.from({ length: 19 }, (_, k) => 2008 + k);
const bundle = (q) => ({ annual: { revenue: years.map((y) => row(y, 100)), gross_profit: years.map((y) => row(y, 100 * q)), total_assets: years.map((y) => row(y, 100)),
  net_income: years.map((y) => row(y, 10)), stockholders_equity: years.map((y) => row(y, 50)), shares_outstanding: years.map((y, k) => row(y, 100 - k * (1 + q))),
  operating_cash_flow: years.map((y) => row(y, 12)), free_cash_flow: years.map((y) => row(y, 8)) } });
function setup(S, T, mk) {
  let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const q = Array.from({ length: S }, () => rnd()), paths = q.map((x, s) => mk(x, s, rnd, T)), m = market(paths);
  const xs = crossSections(m, (s) => bundle(q[s]), { from: 2014, universe: { maxRank: 1000, minPrice: 1 } });
  const endsT = monthEnds(m.dates), ends = endsT.map((t) => m.dates[t]), nextT = xs.map((x) => endsT[ends.indexOf(x.date) + 1]);
  return { m, xs, flags: patternFlags(m, xs), nextT };
}
const fi = (k) => FEATURES.findIndex((f) => f[0] === k);

test('Vorab fest: 1.793 Ränge × 1.500 Einstellungen = 2.689.500 Depots; Kennung lässt sich zurücklesen', () => {
  const sets = scoreSets();
  assert.equal(FEATURES.length, 22); assert.equal(sets.length, 1793); assert.equal(PER_SCORE, 1500); assert.equal(sets.length * PER_SCORE, 2689500);
  assert.equal(new Set(sets.map((s) => s.join(','))).size, 1793);
  const id = 77 * PER_SCORE + localId(3, 2, 4, 1, 2), c = decode(id, sets);
  assert.deepEqual([c.score, c.pattern, c.slots, c.exit, c.universe, c.regime], [77, 3, 2, 4, 1, 2]);
  assert.deepEqual(R.firstTestYear, 2018); assert.equal(R.ensemble, 100);
});

test('Das schnelle Depot rechnet dasselbe wie das Depot aus Stufe 9', () => {
  const { m, xs, flags, nextT } = setup(60, 2500, (x, s, rnd, T) => { let p = 20; return Array.from({ length: T }, (_, t) => (p *= Math.exp((s >= 30 ? -0.0008 : s >= 20 && t > T / 2 ? -0.004 : 0.0006) + 0.004 * (rnd() - 0.5)))); });
  const D = prepare(m, xs, flags, nextT), parts = ['momentum12_1', 'gpa', 'buyback'].map(fi);
  const fast = seriesOf(D, { parts, pattern: 0, slots: DIMS.slots.indexOf(25), exit: 0, universe: 1, regime: 0 });
  const from = xs.findIndex((x) => +x.date.slice(0, 4) >= 2014), slow = drift(m, xs.slice(from), Object.fromEntries(Object.entries(flags).map(([k, v]) => [k, v.slice(from)])), nextT.slice(from), { pattern: 'NONE', score: 'mom_gpa_buyback' });
  assert.equal(fast.length, slow.net.length);
  fast.forEach((r, i) => assert.ok(Math.abs(r - slow.net[i]) < 1e-6, `Monat ${i}: ${r} vs ${slow.net[i]}`));
  /* ein zweiter Lauf liefert dasselbe (kein Zustand bleibt hängen) */
  const again = seriesOf(D, { parts, pattern: 0, slots: DIMS.slots.indexOf(25), exit: 0, universe: 1, regime: 0 });
  assert.deepEqual(again, fast);
});

test('Adaptive Auswahl sieht nur Vorjahre: ein Depot, das erst im Prüfjahr glänzt, wird in diesem Jahr nicht gewählt', () => {
  const D = { years: [2016, 2017, 2018, 2019], yIdx: Int16Array.from([0, 1, 2, 3]), E: 4 }, Y = 4, nCfg = 3, yl = new Float32Array(nCfg * Y);
  yl.set([0.10, 0.10, -0.20, 0.0], 0);   /* Depot 0: gut bis 2017, schlecht 2018 */
  yl.set([0.00, 0.00, 0.90, 0.9], 4);    /* Depot 1: glänzt erst ab 2018 */
  yl.set([0.05, 0.05, 0.05, 0.05], 8);
  const picks = adaptive({ yl, nCfg, Y }, D, new Float64Array(4).fill(0.02));
  assert.deepEqual(picks.A1.map((p) => [p.year, p.ids[0]]), [[2018, 0], [2019, 1]]);
  assert.equal(picks.A3[0].ids[0], 0); assert.equal(picks.A4[0].ids.length, 3);
});

test('Durchlauf im Kleinen: Verteilung, Beständigkeit, adaptive Regeln, Bericht ohne Lücken', () => {
  const { m, xs, flags, nextT } = setup(80, 3300, (x, s, rnd, T) => { let p = 20; return Array.from({ length: T }, () => (p *= Math.exp(0.0002 + 0.0009 * x + 0.012 * (rnd() - 0.5)))); });
  const D = prepare(m, xs, flags, nextT), sets = [[fi('momentum12_1')], [fi('gpa')], [fi('momentum12_1'), fi('gpa')]];
  const sw = sweep(D, sets); assert.equal(sw.nCfg, 3 * PER_SCORE);
  const res = evaluate(D, sets, D.months.map(() => 0.008), { draws: 99 });
  assert.equal(res.configs, 4500); assert.equal(res.adaptive.length, 5); assert.equal(res.hindsight.length, 10);
  assert.ok(res.adaptive.every((a) => a.chosen[0].year === 2018 && typeof a.pass === 'boolean'));
  assert.ok(res.dist.max >= res.dist.p99 && res.dist.p99 >= res.dist.median);
  const md = report({ result: res, dataFingerprint: 'x', smoke: true });
  assert.ok(md.includes('RAUCHTEST') && !md.includes('undefined') && !md.includes('NaN'));
});
