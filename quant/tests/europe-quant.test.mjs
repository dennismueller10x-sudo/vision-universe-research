// Quant Europa (quant/engines/europe-quant.js, scripts/quant/build-europe-quant.mjs): Eignungstor, Faktoren aus dem
// unveraenderten US-Vertrag, eigene Grundgesamtheit. Synthetische Reihen, keine Produktionsdaten.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const EQ = require('../engines/europe-quant.js');
const contract = JSON.parse(readFileSync(new URL('../methodology/quant-v2.json', import.meta.url), 'utf8'));

/* Werktage ab 2025-01-01 als Kalender (ohne Feiertage, reicht fuer die Regeln). */
function weekdays(n, from = '2025-01-01') {
  const out = [];
  for (let d = new Date(from + 'T00:00:00Z'); out.length < n; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() % 6) out.push(d.toISOString().slice(0, 10));
  return out;
}
function series(sessions, seed = 1, drift = 0.0004) {
  let x = 100, s = seed;
  return sessions.map((d) => { s = (s * 16807) % 2147483647; x *= 1 + drift + ((s / 2147483647) - 0.5) * 0.03; return [d, Math.round(x * 100) / 100]; });
}

test('EQ-1 saubere Reihe ist geeignet, Kennzahlen zaehlen Fenster und Fuellungen', () => {
  const sessions = weekdays(300), points = series(sessions);
  const v = EQ.assess({ points, sessions, fillDates: [sessions[290], sessions[10]] });
  assert.equal(v.eligible, true, JSON.stringify(v.reasons));
  assert.equal(v.metrics.windowSessions, 253);
  assert.equal(v.metrics.missing, 0);
  assert.equal(v.metrics.filledInWindow, 1, 'nur Fuellungen im Fenster');
});

test('EQ-2 zu kurze Historie, zu viele Luecken, zu lange Luecke, veraltet: je ein benannter Grund', () => {
  const sessions = weekdays(300);
  assert.equal(EQ.assess({ points: series(sessions.slice(-200)), sessions }).reasons[0].code, 'INSUFFICIENT_HISTORY');
  const gappy = series(sessions).filter((_, i) => i % 15 !== 0); // ~6,7 % fehlen, keine lange Luecke
  const g = EQ.assess({ points: gappy, sessions });
  assert.deepEqual(g.reasons.map((r) => r.code), ['TOO_MANY_GAPS']);
  assert.match(g.reasons[0].text, /% im letzten Jahr \(erlaubt 5 %\)/);
  const hole = series(sessions).filter((_, i) => i < 250 || i > 256);
  assert.ok(EQ.assess({ points: hole, sessions }).reasons.some((r) => r.code === 'GAP_TOO_LONG'));
  const stale = EQ.assess({ points: series(sessions).slice(0, 296), sessions });
  assert.deepEqual(stale.reasons.map((r) => r.code), ['STALE_PRICES']);
  assert.equal(EQ.assess({ points: series(sessions).slice(0, 297), sessions }).eligible, true, 'drei Sitzungen Rueckstand sind erlaubt');
});

test('EQ-3 ungeklaerter Kurssprung sperrt; ein verbuchter Split (corporateActions, splitFactors) loest ihn', () => {
  const sessions = weekdays(300), points = series(sessions).map(([d, c], i) => [d, i >= 280 ? Math.round(c / 10 * 100) / 100 : c]);
  const blocked = EQ.assess({ points, sessions });
  assert.equal(blocked.eligible, false);
  assert.equal(blocked.reasons[0].code, 'UNRESOLVED_PRICE_JUMP');
  assert.deepEqual(blocked.metrics.jumps, [sessions[280]]);
  const actions = { version: 'europe-price-adjustment-1', method: 'X', events: [{ date: sessions[280], kind: 'SPLIT', splitFactor: 10 }, { date: sessions[200], kind: 'DIVIDEND', divCash: 1 }] };
  assert.equal(EQ.assess({ points, sessions, corporateActions: actions }).eligible, true);
  // Schon bereinigt geliefert (europe-market-data nach #3099): Ereignisse werden nicht ein zweites Mal angewendet.
  assert.equal(EQ.barsFrom(points, actions, true)[280].splitFactor, 1);
  assert.equal(EQ.barsFrom(points, actions, false)[280].splitFactor, 10);
  assert.equal(EQ.barsFrom(points, actions, false)[200].splitFactor, 1, 'Dividende ist kein Split');
});

test('EQ-4 Rangfolge: Komponenten, Gewichte, Pflichtkomponente und Stufe aus quant-v2.json', () => {
  const sessions = weekdays(300);
  const rows = Array.from({ length: 220 }, (_, k) => ({ securityId: 'eu' + k, factorRow: EQ.factorRow(series(sessions, k + 3, (k - 110) / 200000), null, false, null) }));
  assert.ok(rows.every((r) => r.factorRow));
  const ranked = EQ.rankPopulation(rows, contract);
  const m = ranked[0].factors.momentum, r = ranked[0].factors.risk;
  assert.equal(m.state, 'AVAILABLE');
  assert.deepEqual(m.components.map((c) => [c.id, c.weight, c.direction]), contract.factors.momentum.components.map((c) => [c.id, c.weight, c.direction]));
  assert.equal(r.components.find((c) => c.id === 'beta252d').state, 'UNAVAILABLE', 'ohne DAX kein Beta');
  assert.equal(r.availableWeight, 0.85);
  const bands = new Set(ranked.map((x) => x.factors.momentum.band));
  assert.ok(bands.has('VERY_STRONG') && bands.has('VERY_WEAK'));
  // Unter 200 gueltigen Titeln (Vertragsminimum Universum) entsteht kein Perzentil.
  assert.equal(EQ.rankPopulation(rows.slice(0, 150), contract)[0].factors.momentum.state, 'UNAVAILABLE');
});

test('EQ-5 Beta gegen den DAX, sobald die Vergleichsreihe vorliegt', () => {
  const sessions = weekdays(300), dax = series(sessions, 99);
  const f = EQ.factorRow(series(sessions, 5), null, false, { dates: dax.map((p) => p[0]), closes: dax.map((p) => p[1]) });
  assert.ok(Number.isFinite(f.values.beta252d));
});

test('EQ-6 Quant Score wird nicht erfunden: ohne Fundamentalfaktoren unter 60 % Gewicht', () => {
  const a = EQ.scoreAvailability(contract);
  assert.equal(a.available, false);
  assert.equal(a.reason, 'FUNDAMENTAL_FACTORS_NOT_CONNECTED');
  assert.match(a.text, /42,5 % des Gewichts/);
});

test('EQ-7 eigene Grundgesamtheit: Erzeuger schreibt nur nach --out und liest keine US-Faktordatei', () => {
  const src = readFileSync(new URL('../../scripts/quant/build-europe-quant.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /factor-evidence-v1|factors-FULL_UNIVERSE|quant\/data\/sec/);
  assert.match(src, /writeFileSync\(target/);
  assert.equal((src.match(/writeFileSync\(/g) || []).length, 1);
  assert.equal(EQ.POPULATION, 'EUROPE');
});
