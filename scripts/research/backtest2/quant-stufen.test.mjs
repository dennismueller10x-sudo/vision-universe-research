// Quant-Score in Stufen (Stufe 15): Gegentests auf künstlichen Daten. Schreibt nichts ins Repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURES } from './merkmale.mjs';
import { SIGNALS } from './faktor-wf.mjs';
import fs from 'node:fs';
import { R, BLOCKS, WEIGHTS_V25, rankIc, weightsFrom, combine, quintileSpread, study, report } from './quant-stufen.mjs';

const K = SIGNALS.length, FI = Object.fromEntries(FEATURES.map((f, i) => [f[0], i])), QCOL = SIGNALS.findIndex((s) => s[0] === 'quantApprox');
/** Künstliche Querschnitte: Merkmal `good` sagt die Rendite voraus, der Quant-Score (Spalte) ist reines Rauschen. */
function fake(E, n, good) {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  return Array.from({ length: E }, (_, e) => {
    const P = new Float32Array(n * K).fill(NaN), r = new Float64Array(n);
    for (let i = 0; i < n; i++) { for (let j = 0; j < FEATURES.length; j++) P[i * K + j] = rnd(); P[i * K + QCOL] = rnd(); r[i] = 0.01 + 0.06 * (P[i * K + FI[good]] - 0.5) + 0.02 * (rnd() - 0.5); }
    const y = 2014 + Math.floor(e / 12), mo = String(e % 12 + 1).padStart(2, '0');
    return { date: `${y}-${mo}-28`, s: Int32Array.from({ length: n }, (_, i) => i), r, adv: new Float64Array(n).fill(5e7), rank: Int32Array.from({ length: n }, (_, i) => i + 1), P, K };
  });
}

test('Vorab fest: Stufen, Lernfrist, Schwelle; sechs Blöcke', () => {
  assert.deepEqual([...R.bands], [0.8, 0.6, 0.4, 0.2, 0]); assert.equal(R.learnMonths, 36); assert.equal(R.pBeat, 0.10); assert.equal(R.horizon, 12); assert.equal(BLOCKS.length, 6);
  /* Q25 trägt die Blockgewichte der geltenden Methodik */
  const fw = JSON.parse(fs.readFileSync(new URL('../../../quant/methodology/quant-v2.json', import.meta.url), 'utf8')).factorWeights;
  for (const b of BLOCKS) assert.equal(WEIGHTS_V25[b], fw[b], b);
});

test('Bausteine: Rangzusammenhang, Gewichte nur aus positivem Zusammenhang, Mindestabdeckung', () => {
  const col = Array.from({ length: 50 }, (_, i) => i / 50);
  assert.ok(Math.abs(rankIc(col, col) - 1) < 1e-9); assert.ok(Math.abs(rankIc(col, col.map((v) => -v)) + 1) < 1e-9); assert.equal(rankIc(col.slice(0, 10), col.slice(0, 10)), null);
  assert.deepEqual(weightsFrom([0.3, -0.2, 0.1], [10, 10, 10]).map((v) => +v.toFixed(2)), [0.75, 0, 0.25]); assert.deepEqual(weightsFrom([-1, -1], [5, 5]), [0.5, 0.5]);
  const c = combine([[0.9, 0.1, null], [0.8, 0.2, 0.5]], [0.5, 0.5]); assert.equal(c[2], null); assert.ok(c[0] > c[1]);
});

test('Ein Merkmal mit echter Wirkung: gelernte Scores finden es, der verrauschte Quant-Score nicht; kein Blick voraus', () => {
  const xs = fake(84, 300, 'gpa'), res = study(xs, xs.map(() => 0.008), { draws: 199 });
  const by = Object.fromEntries(res.rows.map((r) => [r.key, r]));
  assert.equal(res.months, 84 - 36); assert.equal(res.rows.length, 2 + 6 + 2 + 3 + 3);
  assert.ok(by.S2.spread > 0.3 && by.S2.monotone && by.S2.notable, `S2 ${by.S2.spread}`); assert.ok(res.learned.S2.find((w) => w.name.startsWith('Bruttogewinn je Bilanzsumme')).weight > 0.5);
  assert.ok(by.B3F.coverage >= by.B3.coverage); assert.ok(Math.abs(quintileSpread(Array.from({ length: 50 }, (_, i) => i / 50), Array.from({ length: 50 }, (_, i) => i / 100)) - 0.4) < 1e-9);
  assert.ok(Math.abs(by.Q0.spread) < 0.06, `Quant-Spanne ${by.Q0.spread}`); assert.ok(by.Q0.capture > 0.1 && by.Q0.capture < 0.3);
  assert.ok(by.G2.spread > 0.3 && by.G2.monotone, `G2 ${by.G2.spread}`); assert.ok(by.G2.capture > 0.3 && by.G2.capture > by.Q0.capture); assert.ok(by.G2.notable);
  const g2 = res.learned.G2.find((w) => w.name.startsWith('Bruttogewinn je Bilanzsumme')); assert.ok(g2.weight > 0.5, `Gewicht ${g2.weight}`);
  assert.ok(by.profitability.spread > by.value.spread);   /* gpa steckt im Block Profitabilität */
  /* kein Blick voraus: spätere Monate zu ändern lässt die gelernten Scores früherer Monate unberührt */
  const xs2 = fake(84, 300, 'gpa'); for (let e = 60; e < 84; e++) xs2[e].r = xs2[e].r.map((v) => -v);
  const a = study(xs.slice(0, 60), xs.slice(0, 60).map(() => 0.008), { draws: 99 }), b = study(xs2.slice(0, 60), xs2.slice(0, 60).map(() => 0.008), { draws: 99 });
  assert.deepEqual(a.rows.find((r) => r.key === 'G2').bandCagr, b.rows.find((r) => r.key === 'G2').bandCagr);
  const md = report({ result: res, dataFingerprint: 'x', smoke: true });
  assert.ok(md.includes('RAUCHTEST') && md.includes('Forschung, nicht zertifiziert') && !md.includes('undefined') && !md.includes('NaN'));
});
