/** Kapitalmassnahmen Europa (core/europe-price-adjustment.js): Ableitung aus dem Marketstack/Fiscal-Verhaeltnis,
 *  Anwendung nur ueber return-series.js#splitFactors (ADR-002). Synthetische Reihen, keine Anbieterdaten. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Adjust = require('../europe-price-adjustment.js');
const RS = require('../../quant/engines/return-series.js');

/** Werktage ab 2026-01-05; Rohkurs mit kleinem Rauschen, Ereignisse als {at, split|dividend}. */
function fixture(n, events, noise = 0.001) {
  const dates = [], raw = [];
  let t = Date.parse('2026-01-05T00:00:00Z'), px = 100, seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  while (dates.length < n) { const w = new Date(t).getUTCDay(); if (w && w < 6) dates.push(new Date(t).toISOString().slice(0, 10)); t += 864e5; }
  for (let i = 0; i < n; i++) {
    px *= 1 + rnd() * 0.02;
    const e = events.find((x) => x.at === i);
    if (e && e.split) px /= e.split;
    if (e && e.dividend) px -= e.dividend;
    raw.push(px);
  }
  // Fiscal: bereinigt rueckwaerts (Split und Dividende), normiert auf den letzten Tag; Rauschen je Tag.
  const adj = raw.slice();
  for (const e of events) for (let i = 0; i < e.at; i++) adj[i] = e.split ? adj[i] / e.split : adj[i] * (1 - e.dividend / raw[e.at - 1]);
  const fiscal = new Map(dates.map((d, i) => [d, adj[i] * (1 + rnd() * noise)]));
  return { points: dates.map((d, i) => [d, Number(raw[i].toFixed(4))]), fiscal, dates };
}

test('Split 1:10 (Zusammenlegung) und 2:1 werden als rationale Faktoren am Ex-Tag erkannt', () => {
  const f = fixture(120, [{ at: 40, split: 0.1 }, { at: 90, split: 2 }]);
  const r = Adjust.derive({ points: f.points, fiscal: f.fiscal });
  assert.equal(r.status, 'CHECKED');
  const splits = r.events.filter((e) => e.kind === 'SPLIT');
  assert.deepEqual(splits.map((e) => [e.date, e.splitFactor, e.ratio]), [[f.dates[40], 0.1, '1:10'], [f.dates[90], 2, '2:1']]);
});

test('Dividende: kleiner stabiler Schritt am Ex-Tag ergibt divCash; Rauschen ergibt nichts', () => {
  const f = fixture(120, [{ at: 60, dividend: 2.5 }]);
  const r = Adjust.derive({ points: f.points, fiscal: f.fiscal });
  const d = r.events.filter((e) => e.kind === 'DIVIDEND');
  assert.equal(d.length, 1); assert.equal(d[0].date, f.dates[60]);
  assert.ok(Math.abs(d[0].divCash - 2.5) / 2.5 < 0.1, String(d[0].divCash));
  assert.deepEqual(Adjust.derive({ points: fixture(120, []).points, fiscal: fixture(120, []).fiscal }).events, []);
});

test('Verworfen: unruhiges Verhaeltnis, nicht rationaler Grossschritt, Einheit am Ende passt nicht, Luecke vor dem Ex-Tag', () => {
  const noisy = fixture(120, [{ at: 60, split: 2 }], 0.03);
  assert.equal(Adjust.derive({ points: noisy.points, fiscal: noisy.fiscal }).events.filter((e) => e.kind === 'SPLIT').length, 0);
  const odd = fixture(120, [{ at: 60, split: 1.937 }]);
  const r = Adjust.derive({ points: odd.points, fiscal: odd.fiscal });
  assert.equal(r.events.filter((e) => e.kind === 'SPLIT').length, 0); assert.equal(r.rejected.SPLIT_NOT_RATIONAL, 1);
  const unit = fixture(60, []); for (const [d, v] of unit.fiscal) unit.fiscal.set(d, v / 100);
  assert.equal(Adjust.derive({ points: unit.points, fiscal: unit.fiscal }).status, 'BASE_MISMATCH');
  // Veroeffentlichter Schluss ohne Fiscal-Wert direkt vor dem Ex-Tag: Seite unklar.
  const gap = fixture(120, [{ at: 60, split: 2 }]); gap.fiscal.delete(gap.dates[59]);
  const g = Adjust.derive({ points: gap.points, fiscal: gap.fiscal });
  assert.equal(g.events.filter((e) => e.kind === 'SPLIT').length, 0); assert.equal(g.rejected.DATE_AMBIGUOUS, 1);
});

test('Gefuellte Tage werden nicht gemessen', () => {
  const f = fixture(120, [{ at: 60, split: 2 }]);
  const r = Adjust.derive({ points: f.points, fiscal: f.fiscal, excluded: new Set([f.dates[59]]) });
  assert.equal(r.rejected.DATE_AMBIGUOUS, 1);
});

test('Anwendung nur ueber splitFactors: Sprung verschwindet, letzter Schluss und Originalpunkte bleiben', () => {
  const f = fixture(120, [{ at: 40, split: 0.1 }, { at: 70, dividend: 1 }]);
  const actions = Adjust.record(Adjust.derive({ points: f.points, fiscal: f.fiscal }), '2026-12-20T00:00:00Z');
  assert.ok(Adjust.valid(actions));
  const before = JSON.stringify(f.points);
  const segments = [f.points.slice(0, 50), f.points.slice(50)];
  const out = Adjust.adjust(f.points, segments, actions);
  assert.equal(JSON.stringify(f.points), before, 'Original unveraendert');
  assert.equal(out.splits, 1);
  assert.deepEqual(out.points.at(-1), f.points.at(-1));
  const factors = RS.splitFactors(Adjust.bars(f.points, actions));
  assert.equal(factors[39], 0.1); assert.equal(factors[40], 1);
  assert.ok(Math.abs(out.points[40][1] / out.points[39][1] - 1) < 0.05, 'kein Scheinsprung');
  assert.deepEqual(out.segments.flat(), out.points);
  // Dividenden bleiben in der splitbereinigten Reihe stehen (Vertrag SPLIT_ADJUSTED_PRICE).
  assert.equal(out.points[69][1], f.points[69][1] / 1);
  // Ohne Ereignisse: dieselbe Referenz, nichts gerechnet.
  const none = Adjust.adjust(f.points, segments, null);
  assert.equal(none.points, f.points); assert.equal(none.splits, 0);
});
