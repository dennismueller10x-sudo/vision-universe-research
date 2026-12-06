// Konzentrierte Depots (Stufe 14): Gegentests auf künstlichen Daten. Schreibt nichts ins Repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, setSecurity, finalize } from './market.mjs';
import { monthEnds, FEATURES } from './merkmale.mjs';
import { crossSections } from './faktor-wf.mjs';
import { patternFlags } from './trader-wf.mjs';
import { decode, localId, PER_SCORE, DIMS, prepare, adaptive, scoreSets } from './grosssuche.mjs';
import { slotIdxOf, evaluate, report, R, RULES } from './konzentriert.mjs';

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
const fi = (k) => FEATURES.findIndex((f) => f[0] === k);

test('Vorab fest: Schwellen, sechs Regeln, Depotgröße lässt sich aus der Kennung lesen', () => {
  assert.equal(R.pPass, 0.02); assert.equal(R.pNotable, 0.10); assert.equal(R.persistenceN, 200); assert.equal(R.small, 5); assert.deepEqual([...RULES], ['A1', 'A2', 'A3', 'A4', 'A5', 'A6']);
  const sets = scoreSets();
  for (const id of [0, 77 * PER_SCORE + localId(3, 2, 4, 1, 2), 1792 * PER_SCORE + localId(9, 4, 0, 0, 1), 5 * PER_SCORE + localId(0, 0, 4, 1, 2)]) assert.equal(slotIdxOf(id), decode(id, sets).slots);
});

test('Auswahl bleibt in der Größe: ein besseres Depot außerhalb der Maske wird nie gewählt; A6 mischt die fünf besten', () => {
  const D = { years: [2016, 2017, 2018], yIdx: Int16Array.from([0, 1, 2]), E: 3 }, Y = 3, nCfg = 8, yl = new Float32Array(nCfg * Y);
  for (let i = 0; i < nCfg; i++) yl.set([0.01 * (i + 1), 0.01 * (i + 1), 0], i * Y);   /* Depot 7 ist das beste */
  const mask = Uint8Array.from([1, 1, 1, 1, 1, 1, 0, 0]);
  const picks = adaptive({ yl, nCfg, Y }, D, new Float64Array(3), { mask, ruleList: RULES });
  assert.equal(picks.A1[0].ids[0], 5); assert.deepEqual(picks.A6[0].ids, [5, 4, 3, 2, 1]);
  assert.ok(picks.A4[0].ids.every((i) => mask[i])); assert.equal(picks.A4[0].ids.length, 6);
});

test('Durchlauf im Kleinen: fünf Größen, je sechs Regeln, Bericht ohne Lücken', () => {
  let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const q = Array.from({ length: 80 }, () => rnd()), paths = q.map((x) => { let p = 20; return Array.from({ length: 3300 }, () => (p *= Math.exp(0.0002 + 0.0009 * x + 0.012 * (rnd() - 0.5)))); }), m = market(paths);
  const xs = crossSections(m, (s) => bundle(q[s]), { from: 2014, universe: { maxRank: 1000, minPrice: 1 } });
  const endsT = monthEnds(m.dates), ends = endsT.map((t) => m.dates[t]), nextT = xs.map((x) => endsT[ends.indexOf(x.date) + 1]);
  const D = prepare(m, xs, patternFlags(m, xs), nextT), sets = [[fi('momentum12_1')], [fi('gpa')]];
  const res = evaluate(D, sets, D.months.map(() => 0.008), { draws: 99 });
  assert.deepEqual(res.groups.map((g) => g.slots), [...DIMS.slots]);
  assert.ok(res.groups.every((g) => g.dist.n === 2 * PER_SCORE / 5 && g.adaptive.length === 6 && g.best.length === 3 && g.persistence.n === 200));
  assert.ok(res.groups.every((g) => g.adaptive.every((a) => a.chosen[0].year === 2018 && (!a.pass || a.notable))));
  assert.ok(res.groups.every((g) => g.adaptive.every((a) => a.chosen.every((c) => c.label.includes(`${g.slots} Titel`)))));
  const md = report({ result: res, dataFingerprint: 'x', smoke: true });
  assert.ok(md.includes('RAUCHTEST') && md.includes('Forschung, nicht zertifiziert') && !md.includes('undefined') && !md.includes('NaN'));
});
