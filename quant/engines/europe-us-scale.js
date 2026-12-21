/* =========================================================================
   Quant Europa im US-Massstab (europe-us-scale-1.0.0, Owner 21.12.2026:
   „Europa wird bei Quant grundsätzlich gegen die US-Werte eingestuft“).

   Jede Komponente eines europaeischen Titels wird in der veroeffentlichten
   US-Verteilung derselben Komponente platziert, mit den Regeln der USA
   (scripts/quant/build-factor-evidence.mjs, quant-v2.json normalization):
     1. Universum: US-Rohwerte der rangierbaren US-Titel, Winsorisierung
        2/98 ueber die US-Werte (Zaehlgroessen ohne), der europaeische Wert
        an denselben Grenzen gekappt.
     2. Mittelrang-Perzentil des europaeischen Werts, als waere er der
        US-Verteilung hinzugefuegt (n US-Werte + 1): Rang = Zahl der
        niedrigeren US-Werte + halbe Zahl der gleichen, geteilt durch n.
        Richtung "lower" wird wie in den USA umgedreht.
     3. Branchenstufe: Wo die USA nach SIC normieren, gilt dasselbe. Europa
        hat keine SIC-Klassifikation; abgebildet wird nur, was belegt ist
        (DIVISION_BY_TEMPLATE: Fiscal-Vorlage -> SIC-Bereich). Die Gruppe
        braucht wie in den USA mindestens 40 gueltige US-Titel (sector);
        Gruppengrenzen und Perzentil aus den universumsgekappten US-Werten
        der Gruppe; Mischung 70 % Gruppe, 30 % Universum (blend).
        Ohne Bereich: Universum allein (US-Regel fuer unbekannte
        Klassifikation, unknownClassificationPolicy).
     4. Branchenvorlagen (Banken, Versicherer, Immobilien): Kohorte INDUSTRY
        der USA, also alle rangierbaren US-Titel im Branchentor, je Kennzahl.
     5. Faktorwert, Pflichtbausteine und Mindestbelegung unveraendert;
        Position eines Faktors und des Quant Score ebenfalls eingefuegt in
        die US-Verteilung (Anteil der US-Werte darunter), Stufe aus der
        Position (factor-band-2.0.0).

   Die US-Verteilung wird nur gelesen. Kein US-Wert, Rang oder Platz aendert
   sich; die US-Ausgaben bleiben bytegleich.
   ========================================================================= */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var FactorEvidence = isNode ? require("./factor-evidence.js") : global.VUFactorEvidence;

  var VERSION = "europe-us-scale-1.0.0";
  var TEMPLATE_PREFIX = "INDUSTRY:";
  /* Zuordnung Fiscal-Vorlage -> SIC-Bereich (SEC SIC Division). Nur belegte Faelle:
     Banken, Versicherer, Immobilien liegen alle in SIC 6000-6799 (Division H, Finance, Insurance, Real Estate);
     Versorger in SIC 4900-4991 (Division E). "Standard" sagt nichts ueber die Branche: keine Zuordnung. */
  var DIVISION_BY_TEMPLATE = Object.freeze({
    "Financials": "H", "Capital Markets": "H", "Insurance": "H", "Real Estate": "H", "Utilities": "E"
  });
  var DIVISION_LABEL = Object.freeze({ H: "Finanzen, Versicherungen, Immobilien (SIC 6000–6799)", E: "Versorger, Verkehr, Kommunikation (SIC 4000–4999)" });

  function finite(v) { return typeof v === "number" && Number.isFinite(v); }
  function lowerBound(sorted, x) { var lo = 0, hi = sorted.length; while (lo < hi) { var m = (lo + hi) >> 1; if (sorted[m] < x) lo = m + 1; else hi = m; } return lo; }
  function upperBound(sorted, x) { var lo = 0, hi = sorted.length; while (lo < hi) { var m = (lo + hi) >> 1; if (sorted[m] <= x) lo = m + 1; else hi = m; } return lo; }

  /* Mittelrang eines eingefuegten Werts in einer aufsteigend sortierten Verteilung (n Werte -> n+1), in [0,100]. */
  function insertedPercentile(sorted, x, direction) {
    if (!sorted.length || !finite(x)) return null;
    var below = lowerBound(sorted, x), equal = upperBound(sorted, x) - below;
    var p = ((below + equal / 2) / sorted.length) * 100;
    return direction === "lower" ? 100 - p : p;
  }

  /* Position: Anteil der US-Werte, die niedriger sind (Gleichstand zaehlt nicht), in Prozent mit einer Nachkommastelle. */
  function insertedPosition(sorted, x) {
    if (!sorted || sorted.length < FactorEvidence.MIN_POSITION_UNIVERSE || !finite(x)) return null;
    return Math.round(1000 * lowerBound(sorted, x) / sorted.length) / 10;
  }

  /**
   * Referenz aus den US-Datensaetzen.
   * usRecords: [{division: "H"|null, values: {"<faktor>:<komponente>" oder "INDUSTRY:<faktor>:<komponente>": Rohwert}}]
   * options: {noWinsor: [komponenten-ids], minimumUniverse: 200, minimumSector: 40}
   */
  function buildReference(usRecords, options) {
    var o = options || {};
    var noWinsor = o.noWinsor || [], minU = o.minimumUniverse || 200, minS = o.minimumSector || 40;
    var byKey = {};
    usRecords.forEach(function (r) {
      Object.keys(r.values || {}).forEach(function (key) {
        var v = r.values[key];
        if (!finite(v)) return;
        (byKey[key] || (byKey[key] = [])).push({ v: v, division: r.division || null });
      });
    });
    var ref = { version: VERSION, minimumUniverse: minU, minimumSector: minS, keys: {} };
    Object.keys(byKey).sort().forEach(function (key) {
      var entries = byKey[key], id = key.split(":").pop();
      var bounds = noWinsor.indexOf(id) >= 0 ? null : FactorEvidence.winsorBounds(entries.map(function (e) { return e.v; }));
      var clamped = entries.map(function (e) { return { v: FactorEvidence.clamp(e.v, bounds), division: e.division }; });
      var groups = {};
      clamped.forEach(function (e) { if (e.division) (groups[e.division] || (groups[e.division] = [])).push(e.v); });
      var divisions = {};
      Object.keys(groups).sort().forEach(function (d) {
        var g = groups[d];
        if (g.length < minS) return;
        var gb = noWinsor.indexOf(id) >= 0 ? null : FactorEvidence.winsorBounds(g);
        divisions[d] = { bounds: gb, sorted: g.map(function (v) { return FactorEvidence.clamp(v, gb); }).sort(function (a, b) { return a - b; }) };
      });
      ref.keys[key] = { bounds: bounds, sorted: clamped.map(function (e) { return e.v; }).sort(function (a, b) { return a - b; }), divisions: divisions };
    });
    return ref;
  }

  /**
   * Komponente platzieren. key wie in buildReference, raw: europaeischer Rohwert, division: SIC-Bereich oder null.
   * Rueckgabe {score, universePercentile, peerPercentile, peerLevel, peerSize, universeSize} oder null (ohne Referenz).
   */
  function place(ref, key, raw, direction, division) {
    var k = ref && ref.keys[key];
    if (!k || !finite(raw) || k.sorted.length < ref.minimumUniverse) return null;
    var xu = FactorEvidence.clamp(raw, k.bounds);
    var pu = insertedPercentile(k.sorted, xu, direction);
    var g = division ? k.divisions[division] : null, pp = null, level = "universe";
    if (g) { pp = insertedPercentile(g.sorted, FactorEvidence.clamp(xu, g.bounds), direction); level = "sic_division"; }
    return { score: FactorEvidence.blend(pp, pu, level), universePercentile: pu, peerPercentile: pp, peerLevel: level,
      peerSize: g ? g.sorted.length : null, universeSize: k.sorted.length };
  }

  function divisionFor(reportingTemplate) { return DIVISION_BY_TEMPLATE[reportingTemplate] || null; }

  var api = { VERSION: VERSION, TEMPLATE_PREFIX: TEMPLATE_PREFIX, DIVISION_BY_TEMPLATE: DIVISION_BY_TEMPLATE, DIVISION_LABEL: DIVISION_LABEL,
    insertedPercentile: insertedPercentile, insertedPosition: insertedPosition, buildReference: buildReference, place: place, divisionFor: divisionFor };
  if (isNode) module.exports = api;
  else global.VUEuropeUsScale = api;
})(typeof window !== "undefined" ? window : globalThis);
