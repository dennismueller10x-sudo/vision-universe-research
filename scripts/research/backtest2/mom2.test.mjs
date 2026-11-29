/* Forschungsplan 29.11.2026, Signale T1-T3 (scripts/research/backtest2/mom2.mjs). Spielzeugdaten mit bekannter Antwort (TI-1). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ols, resmom, crossSection, pct, monthlyVol, infoDiscreteness, momentum12_1, RESMOM } from './mom2.mjs';
import { allocate, setSecurity, finalize } from './market.mjs';

let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };

test('OLS findet bekannte Koeffizienten', () => {
  const X = [], y = [];
  for (let r = 0; r < 60; r++) { const a = rnd(), b = rnd(), c = rnd(); X.push([1, a, b, c]); y.push(0.01 + 1.2 * a - 0.5 * b + 0.3 * c); }
  const k = ols(y, X);
  [0.01, 1.2, -0.5, 0.3].forEach((v, i) => assert.ok(Math.abs(k[i] - v) < 1e-9, 'Koeffizient ' + i));
});

test('T1 · Residual-Momentum: Titel mit positivem Eigenanteil im Formationsfenster liegt vor reinem Markt-Beta', () => {
  const N = 60, f = Array.from({ length: N }, () => ({ mkt: rnd() * 0.1, smb: rnd() * 0.05, hml: rnd() * 0.05, rf: 0.001 }));
  const i = 48;
  const beta = f.map((x) => x.rf + 1.5 * x.mkt);                                        // nur Markt
  const alpha = f.map((x, j) => x.rf + 1.5 * x.mkt + (j >= i - 11 && j <= i - 1 ? 0.02 : 0) + rnd() * 0.002); // Eigenanteil in t-12..t-2
  const a = resmom(alpha, f, i), b = resmom(beta.map((x) => x + rnd() * 0.002), f, i);
  assert.ok(a > b, 'Residual-Momentum ' + a + ' > ' + b);
  /* der juengste Monat i zaehlt nicht: ein Sprung nur in Monat i aendert nichts */
  const juengst = alpha.slice(); juengst[i] += 0.5;
  assert.equal(resmom(juengst, f, i), a);
  /* ohne 24 Monate kein Wert */
  assert.equal(resmom(alpha.map((x, j) => (j < i - 20 ? null : x)), f, i), null);
  assert.equal(RESMOM.window, 36);
});

test('T1 · kein Blick in die Zukunft: Renditen und Faktoren nach Monat i aendern das Signal nicht', () => {
  const N = 60, f = Array.from({ length: N }, () => ({ mkt: rnd() * 0.1, smb: rnd() * 0.05, hml: rnd() * 0.05, rf: 0.001 }));
  const r = f.map((x) => x.mkt + rnd() * 0.03), i = 40, v = resmom(r, f, i);
  const r2 = r.map((x, j) => (j > i ? x + 1 : x)), f2 = f.map((x, j) => (j > i ? { mkt: 9, smb: 9, hml: 9, rf: 9 } : x));
  assert.equal(resmom(r2, f2, i), v);
});

test('T2 · Conservative: nur die schwankungsaermere Haelfte bekommt einen Wert, darin Ausschuettung und Momentum', () => {
  const rows = [
    { vol: 0.02, npy: 0.06, mom: 0.30 }, { vol: 0.03, npy: 0.01, mom: 0.05 },   // ruhig
    { vol: 0.10, npy: 0.10, mom: 0.90 }, { vol: 0.12, npy: 0.08, mom: 0.80 },   // wild: kein Wert trotz guter Zahlen
  ];
  const { conservative } = crossSection(rows);
  assert.ok(conservative[0] > conservative[1]);
  assert.equal(conservative[2], null); assert.equal(conservative[3], null);
});

test('T3 · FIP: bei gleichem Momentum 12-1 liegt der stetige Verlauf vor dem einen Sprung', () => {
  const T = 300, dates = []; let d = new Date('2009-01-02T00:00:00Z');
  while (dates.length < T) { const w = d.getUTCDay(); if (w && w < 6) dates.push(d.toISOString().slice(0, 10)); d = new Date(d.getTime() + 864e5); }
  const t = T - 1, Z = 1.3;                                       // +30 % im Fenster t-252 .. t-21 (231 Tagesrenditen)
  const daily = (jump) => {                                       // Tagesrenditen; Fenstertage k mit t-251 <= k <= t-21
    const r = new Array(T).fill(0);
    for (let k = t - 251; k <= t - 21; k++) r[k] = jump ? -0.001 : Math.pow(Z, 1 / 231) - 1;
    if (jump) r[t - 100] = Z / Math.pow(0.999, 230) - 1;          // ein einziger Sprungtag, gleicher Endstand
    const c = [10]; for (let k = 1; k < T; k++) c.push(c[k - 1] * (1 + r[k])); return Float64Array.from(c);
  };
  const m = allocate(dates, ['STETIG', 'SPRUNG']);
  [daily(false), daily(true)].forEach((c, s) => setSecurity(m, s, { o: c, h: c, l: c, c, rc: c, v: new Float64Array(T).fill(1e6) }));
  finalize(m, Float64Array.from({ length: T }, (_, k) => 100 + k));
  const mS = momentum12_1(m, 0, t), mJ = momentum12_1(m, 1, t);
  assert.ok(Math.abs(mS - mJ) < 1e-6 && Math.abs(mS - 0.3) < 1e-6, 'gleiches Momentum 12-1 (' + mS + ', ' + mJ + ')');
  const idS = infoDiscreteness(m, 0, t), idJ = infoDiscreteness(m, 1, t);
  assert.ok(Math.abs(idS + 1) < 1e-9, 'stetig: nur positive Tage, ID = -1 (' + idS + ')');
  assert.ok(idJ > 0.9, 'Sprung: fast nur negative Tage, ID nahe +1 (' + idJ + ')');
  const { fip } = crossSection([{ mom: mS, id: idS }, { mom: mJ, id: idJ }]);
  assert.ok(fip[0] > fip[1]);
});

test('Hilfsfunktionen: Perzentile mit Gleichstand, Volatilitaet erst ab 24 Monaten', () => {
  assert.deepEqual(pct([1, 2, 2, null, 3]), [0.25, 0.625, 0.625, null, 1]);
  assert.equal(monthlyVol(Array.from({ length: 40 }, (_, j) => (j > 20 ? 0.01 * j : null)), 39), null);
  assert.ok(monthlyVol(Array.from({ length: 40 }, (_, j) => 0.01 * (j % 3)), 39) > 0);
});

import { neweyWestT, pFromT, blockBootstrapP, holm, deflatedSharpeFrozen } from './mom2.mjs';
test('Statistik: Holm, Newey-West, Block-Bootstrap und DSR verhalten sich wie erwartet', () => {
  assert.deepEqual(holm([0.01, 0.04, 0.03]), [0.03, 0.06, 0.06]);
  const null0 = Array.from({ length: 200 }, () => rnd() * 0.02), plus = null0.map((x) => x + 0.01);
  assert.ok(pFromT(neweyWestT(plus)) < 0.01 && pFromT(neweyWestT(null0)) > 0.01);
  assert.ok(blockBootstrapP(plus) < 0.01);
  const p0 = blockBootstrapP(null0); assert.ok(p0 > 0.01 && p0 < 1);
  const d = deflatedSharpeFrozen(plus, 0.1);
  assert.ok(d.dsr > 0.95 && deflatedSharpeFrozen(plus, 5).dsr < 0.05, 'eine hohe eingefrorene Schwelle drueckt die DSR');
  assert.equal(deflatedSharpeFrozen(plus.slice(0, 10), 0.1), null);
});
