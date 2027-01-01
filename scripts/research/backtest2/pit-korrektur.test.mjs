/* Forschungsplan 29.11.2026, PR "backtest2-pit-korrektur": Pipeline ohne Blick in die Zukunft.
   D1  DQ-K5: ein spaeterer Datensprung aendert Mitgliedschaft und Renditen VOR dem Sprungtag nicht; die Reihe endet am
       Sprungtag (Endpunkt = letzter gueltiger Tag davor, Endwertquote 1).
   D2  Handel zur Eroeffnung nach dem Signal: eine Luecke zwischen Signalschluss und naechster Eroeffnung geht nicht als
       Rendite in die Studie ein.
   Spielzeugdaten (TI-1). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, setSecurity, setTerminal, finalize } from './market.mjs';
import { forwardReturn, monthEnds } from './merkmale.mjs';
import { dqAbSprung, dqCut, dqJumpAt } from './data.mjs';
import { sideBps, setCostBase, costBase, FEE_BPS, SLIPPAGE_BPS } from './engine.mjs';

const cols = (c, o = c) => ({ o: Float64Array.from(o), h: Float64Array.from(c), l: Float64Array.from(c), c: Float64Array.from(c), rc: Float64Array.from(c), v: new Float64Array(c.length).fill(1e6) });
function calendar(T, start) { const out = []; let d = new Date(start + 'T00:00:00Z'); while (out.length < T) { const w = d.getUTCDay(); if (w && w < 6) out.push(d.toISOString().slice(0, 10)); d = new Date(d.getTime() + 864e5); } return out; }
function market(series) {
  const T = series[0].c.length, m = allocate(calendar(T, '2009-01-02'), series.map((_, s) => 'S' + s));
  series.forEach((x, s) => setSecurity(m, s, x));
  return finalize(m, Float64Array.from({ length: T }, (_, t) => 100 + t * 0.01));
}

test('D1 · spaeterer Sprung: Reihe endet am Sprungtag, davor bleibt alles gleich', () => {
  const T = 300, base = Array.from({ length: T }, (_, t) => 10 + t * 0.05);
  const mitSprung = base.map((x, t) => (t >= 250 ? x * 10 : x));          // Faktor 10 am Tag 250 (z. B. fehlender Split)
  const a = cols(base), b = cols(mitSprung);
  assert.equal(dqJumpAt(b), 250);
  assert.equal(dqCut(a), -1);
  const ende = dqCut(b);
  assert.equal(ende, 249, 'Endpunkt ist der letzte gueltige Tag vor dem Sprung');
  for (let t = 0; t < 250; t++) assert.equal(b.c[t], a.c[t], 'vor dem Sprung unveraendert');
  for (let t = 250; t < T; t++) assert.ok(Number.isNaN(b.c[t]), 'ab dem Sprung keine Balken');
  const m = market([a, b]); setTerminal(m, 1, ende, 1);
  const ends = monthEnds(m.dates, 2009), early = ends.filter((t) => t + 25 < 249);
  for (let i = 0; i + 1 < early.length; i++) {
    assert.equal(forwardReturn(m, 1, early[i], early[i + 1]), forwardReturn(m, 0, early[i], early[i + 1]), 'Renditen vor dem Sprung gleich');
  }
  /* frueher (dqJump) waere Titel 1 ganz herausgefallen - auch fuer Stichtage lange vor dem Sprung */
});

test('D1 · Sprung am zweiten Balken: nur der erste Balken bleibt, er ist der Endpunkt', () => {
  const x = cols([10, 100, 101, 102]);
  assert.equal(dqCut(x), 0);
  assert.deepEqual(Array.from(x.c).map((v) => (Number.isNaN(v) ? null : v)), [10, null, null, null]);
});

test('D2 · Einstieg zur Eroeffnung nach dem Signal: Uebernacht-Luecke zaehlt nicht', () => {
  const T = 120, c = Array.from({ length: T }, () => 10), o = c.slice();
  const m0 = market([cols(c, o)]), ends = monthEnds(m0.dates, 2009), t = ends[0], tn = ends[1];
  const o2 = o.slice(); o2[t + 1] = 12;                                     // Eroeffnung nach dem Signal 20 % hoeher
  const c2 = c.map((x, k) => (k > t ? 12 : x));                            // Kurs bleibt danach bei 12
  const o3 = o2.map((x, k) => (k > t + 1 ? 12 : x));
  const m = market([cols(c2, o3)]);
  const r = forwardReturn(m, 0, t, tn);
  assert.ok(Math.abs(r) < 1e-6, 'Rendite von Eroeffnung zu Eroeffnung ist 0, nicht +20 % ab dem Signalschluss (war ' + r + ')');
});

test('D9 · Grundkosten je Lauf einstellbar, Standard unveraendert 1 + 5 bp', () => {
  assert.equal(costBase(), FEE_BPS + SLIPPAGE_BPS);
  const vorher = sideBps(5e7);
  setCostBase(15);
  assert.ok(Math.abs(sideBps(5e7) - vorher - 9) < 1e-9, 'Basisfall: 9 bp mehr je Seite als bisher');
  setCostBase(30);
  assert.ok(Math.abs(sideBps(5e7) - vorher - 24) < 1e-9, 'Stressfall');
  assert.throws(() => setCostBase(101));
  setCostBase(FEE_BPS + SLIPPAGE_BPS);
  assert.equal(sideBps(5e7), vorher);
});

test('Nachtrag Y: fuer die breite Tafel gilt der letzte lange Abschnitt zwischen zwei Spruengen', () => {
  const mk = (c) => Object.fromEntries(['o', 'h', 'l', 'c', 'rc', 'v'].map((k) => [k, Float64Array.from(c)])), n = (k, v) => Array(k).fill(v), da = (x) => [x.c.findIndex((v) => v > 0), x.c.findLastIndex((v) => v > 0)];
  const alt = mk([...n(300, 1), ...n(260, 10)]); assert.equal(dqAbSprung(alt), -1); assert.deepEqual(da(alt), [300, 559]); assert.ok(Number.isNaN(alt.v[299]));
  /* frischer Einbruch (EyePoint): Reihe endet davor, wie bei dqCut */
  const neu = mk([...n(300, 10), NaN, ...n(30, 0.5)]), wie = mk([...n(300, 10), NaN, ...n(30, 0.5)]); assert.equal(dqAbSprung(neu), 299); assert.equal(dqCut(wie), 299); assert.deepEqual(da(neu), da(wie));
  /* alter Sprung und frischer Einbruch: der lange Abschnitt dazwischen */
  const mitte = mk([...n(300, 1), ...n(253, 10), ...n(30, 0.5)]); assert.equal(dqAbSprung(mitte), 552); assert.deepEqual(da(mitte), [300, 552]);
  /* Abspaltung (Corteva): ueber 1 Dollar zaehlt schon der kurze Abschnitt danach */
  const ab = mk([...n(300, 80), ...n(30, 12)]); assert.equal(dqAbSprung(ab), -1); assert.deepEqual(da(ab), [300, 329]);
  const kurz = mk([...n(5, 1), ...n(4, 10)]); assert.equal(dqAbSprung(kurz), 4); assert.deepEqual(da(kurz), [0, 4]);
  const y = mk([5, 6, 7]); assert.equal(dqAbSprung(y), -1); assert.deepEqual([...y.c], [5, 6, 7]);
});
