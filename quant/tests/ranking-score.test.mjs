/* Quant Score der Rangliste (quant/engines/ranking-score.js, vu-quant-score-1.0.0, Owner-Freigabe 19.12.2026).
   QS-1 Rechnung; QS-2 Schwelle 60 % Gewicht; QS-3 Plaetze; QS-4 Erzeuger schreibt eigenes Feld und Artefakt,
   composite bleibt WITHHELD; QS-5 Seite und Schaubild-Regel. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const QS = require("../engines/ranking-score.js");
const contract = require("../methodology/quant-v2.json");
const W = contract.factorWeights;
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("QS-1 · gewichtetes Mittel der belegten Bereiche mit den Gewichten des Vertrags", () => {
  assert.equal(QS.VERSION, "vu-quant-score-1.0.0");
  const all = { quality: 50, growth: 50, momentum: 50, value: 50, profitability: 50, revisions: 50, risk: 50 };
  assert.deepEqual(QS.score(all, W), { state: "AVAILABLE", reason: null, score: 50, weight: 1, count: 7 });
  /* ohne Erwartungstrend zaehlen die uebrigen im Verhaeltnis ihrer Gewichte */
  const s = QS.score({ quality: 40, growth: 60, momentum: 90, value: 20, profitability: 80, revisions: null, risk: 50 }, W);
  const expect = (0.085 * 40 + 0.0425 * 60 + 0.3825 * 90 + 0.0425 * 20 + 0.255 * 80 + 0.0425 * 50) / 0.85;
  assert.equal(s.state, "AVAILABLE");
  assert.equal(s.score, Math.round(expect * 100) / 100);
  assert.equal(s.weight, 0.85);
  assert.equal(s.count, 6);
  /* Momentum zaehlt mehr als Bewertung: derselbe Tausch aendert den Score in Richtung des schwereren Bereichs */
  assert.ok(QS.score({ ...all, momentum: 90, value: 10 }, W).score > 50);
});
test("QS-2 · unter 60 % belegtem Gewicht gibt es keinen Score", () => {
  const noProfit = QS.score({ quality: 80, growth: 80, momentum: 80, value: 80, profitability: null, revisions: null, risk: 80 }, W);
  assert.equal(noProfit.state, "UNAVAILABLE");
  assert.equal(noProfit.reason, "INSUFFICIENT_DATA");
  assert.equal(noProfit.score, null);
  const two = QS.score({ momentum: 70, profitability: 60 }, W);
  assert.equal(two.state, "AVAILABLE");
  assert.equal(two.weight, 0.64);
  assert.equal(QS.score({}, W).state, "UNAVAILABLE");
  assert.equal(QS.score({ momentum: 70 }, {}).state, "UNAVAILABLE");
});
test("QS-3 · Platz 1 ist der hoechste Score, gleiche Werte teilen den Platz", () => {
  const p = QS.places({ A: 80, B: 90, C: 80, D: null });
  assert.deepEqual(p, { places: { B: 1, A: 2, C: 2 }, total: 3 });
});
test("QS-4 · Erzeuger: eigenes Feld und eigenes Artefakt, der vollstaendige composite bleibt WITHHELD", () => {
  const src = read("../../scripts/quant/build-factor-evidence.mjs");
  assert.match(src, /rec\.weighted = \{ version: QuantScore\.VERSION/);
  assert.match(src, /QuantScore\.score\(values, contract\.factorWeights\)/);
  assert.match(src, /join\(OUT_DIR, "quant-score", "ranking\.json\.gz"\)/);
  assert.match(src, /composite: \{ state: "WITHHELD", reason: "QUANT_V2_NOT_ACTIVE" \}/);
  assert.match(src, /compositeAllowed: false, rankingAllowed: false/);
  const api = read("../api/product-services.js");
  assert.match(api, /quant-score-ranking-1\.0\.0/);
  assert.equal(QS.SCHEMA, "quant-score-ranking-1.0.0");
});
test("QS-5 · Seite: Quant Score zuerst, Gesamtwert als Rueckfall; Schaubild nur geordnet und ueber dem Vergleich", () => {
  const src = read("../app/page-ranking.js");
  assert.match(src, /getQuantRanking/);
  assert.match(src, /getProfileRanking/);
  assert.match(src, /nicht über dem S&P 500/);
  const bands = JSON.parse(read("../config/quant-score-bands-v1.json"));
  assert.equal(bands.schemaVersion, "quant-score-bands-1.0.0");
  assert.equal(bands.bands.length, 5);
  const ordered = bands.bands.every((v, i) => i === 0 || v <= bands.bands[i - 1]);
  if (!ordered || bands.bands[0] <= bands.benchmark) assert.equal(bands.state, "WITHHELD");
  /* der Satz der Seite stimmt nur, solange das oberste Fuenftel nicht ueber dem Vergleich liegt */
  assert.ok(bands.bands[0] <= bands.benchmark);
});
