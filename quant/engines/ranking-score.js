/* =========================================================================
   VISION UNIVERSE — ranking-score.js

   Quant Score je Aktie = gewichtetes Mittel der vorhandenen Profilwerte
   (Faktor-Scores 0-100 so, wie sie im Profil stehen) mit den Gewichten der
   Methodik (quant/methodology/quant-v2.json, factorWeights). Fehlt ein
   Bereich, zaehlen die uebrigen im Verhaeltnis ihrer Gewichte; ein Score
   entsteht nur, wenn mindestens 60 % des Gesamtgewichts belegt sind.
   Methodenversion vu-quant-score-1.0.0 (Owner-Freigabe 19.12.2026 fuer die
   Rangliste).

   Abgrenzung: Das ist nicht der vollstaendige Composite Score des
   siebenfaktorigen Vertrags (der verlangt jeden Faktor und bleibt WITHHELD,
   solange der Erwartungstrend keine Daten hat). Die Regel "Gewichte der
   belegten Bereiche, ab 60 %" ist dieselbe, mit der die Rueckrechnung
   (scripts/research/backtest2/quant-stufen.mjs, Score Q25) gemessen wurde.
   UMD: globalThis.VURankingScore (quant-score.js ist die fruehere V1-Engine und bleibt unberuehrt)
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VURankingScore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var VERSION = "vu-quant-score-1.0.0";
  var MIN_WEIGHT = 0.6;
  var SCHEMA = "quant-score-ranking-1.0.0";

  function finite(v) { return typeof v === "number" && isFinite(v); }
  function round2(v) { return Math.round(v * 100) / 100; }

  /* scores: { faktor: Wert|null }, weights: { faktor: Gewicht } (Summe 1). */
  function score(scores, weights) {
    var total = 0, used = 0, sum = 0, count = 0;
    Object.keys(weights || {}).forEach(function (id) {
      var w = weights[id];
      if (!finite(w) || w <= 0) return;
      total += w;
      var v = scores ? scores[id] : null;
      if (!finite(v)) return;
      used += w; sum += w * v; count += 1;
    });
    var share = total > 0 ? used / total : 0;
    /* Rundungsrest der Gewichtssumme darf die Schwelle nicht verschieben. */
    if (!(total > 0) || share < MIN_WEIGHT - 1e-9) return { state: "UNAVAILABLE", reason: "INSUFFICIENT_DATA", score: null, weight: round2(share), count: count };
    return { state: "AVAILABLE", reason: null, score: round2(sum / used), weight: round2(share), count: count };
  }

  /* Platz 1 = hoechster Quant Score; gleiche Werte teilen sich den Platz. */
  function places(scoreByTicker) {
    var list = Object.keys(scoreByTicker).filter(function (t) { return finite(scoreByTicker[t]); })
      .sort(function (a, b) { return scoreByTicker[b] - scoreByTicker[a] || (a < b ? -1 : 1); });
    var out = {}, place = 0, last = null;
    list.forEach(function (t, i) { if (scoreByTicker[t] !== last) { place = i + 1; last = scoreByTicker[t]; } out[t] = place; });
    return { places: out, total: list.length };
  }

  return { VERSION: VERSION, MIN_WEIGHT: MIN_WEIGHT, SCHEMA: SCHEMA, score: score, places: places };
});
