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
     3. Branchenstufe wie in den USA: SIC-Klassifikation der europaeischen
        Titel aus discover/data/europe/classification.json (sic4, sicDivision,
        dieselbe SIC-Logik wie die US-Aktien). Erst die vierstellige Branche
        (mindestens 20 gueltige US-Titel), sonst der SIC-Bereich (mindestens
        40), sonst Universum allein. Gruppengrenzen und Perzentil aus den
        universumsgekappten US-Werten der Gruppe; Mischung 70 % Gruppe,
        30 % Universum (blend). Fehlt die Klassifikation, gilt hilfsweise
        DIVISION_BY_TEMPLATE (Fiscal-Vorlage -> SIC-Bereich).
     4. Branchenvorlagen (Banken, Versicherer, Immobilien) wie in den USA nach
        SIC (templateForSic, Tore aus build-factor-evidence.mjs): Kohorte
        INDUSTRY der USA, also alle rangierbaren US-Titel im Branchentor.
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
    var noWinsor = o.noWinsor || [], minU = o.minimumUniverse || 200, minS = o.minimumSector || 40, minI = o.minimumIndustry || 20;
    var byKey = {};
    usRecords.forEach(function (r) {
      Object.keys(r.values || {}).forEach(function (key) {
        var v = r.values[key];
        if (!finite(v)) return;
        (byKey[key] || (byKey[key] = [])).push({ v: v, division: r.division || null, industry: r.industry != null ? String(r.industry) : null });
      });
    });
    var ref = { version: VERSION, minimumUniverse: minU, minimumSector: minS, minimumIndustry: minI, keys: {} };
    Object.keys(byKey).sort().forEach(function (key) {
      var entries = byKey[key], id = key.split(":").pop();
      var bounds = noWinsor.indexOf(id) >= 0 ? null : FactorEvidence.winsorBounds(entries.map(function (e) { return e.v; }));
      var clamped = entries.map(function (e) { return { v: FactorEvidence.clamp(e.v, bounds), division: e.division, industry: e.industry }; });
      function grouped(field, minimum) {
        var groups = {}, outG = {};
        clamped.forEach(function (e) { if (e[field]) (groups[e[field]] || (groups[e[field]] = [])).push(e.v); });
        Object.keys(groups).sort().forEach(function (d) {
          var g = groups[d];
          if (g.length < minimum) return;
          var gb = noWinsor.indexOf(id) >= 0 ? null : FactorEvidence.winsorBounds(g);
          outG[d] = { bounds: gb, sorted: g.map(function (v) { return FactorEvidence.clamp(v, gb); }).sort(function (a, b) { return a - b; }) };
        });
        return outG;
      }
      ref.keys[key] = { bounds: bounds, sorted: clamped.map(function (e) { return e.v; }).sort(function (a, b) { return a - b; }),
        divisions: grouped("division", minS), industries: grouped("industry", minI) };
    });
    return ref;
  }

  /**
   * Komponente platzieren. key wie in buildReference, raw: europaeischer Rohwert, division: SIC-Bereich oder null,
   * industry: SIC-4-Branche oder null (hat Vorrang, wenn die US-Gruppe gross genug ist).
   * Rueckgabe {score, universePercentile, peerPercentile, peerLevel, peerSize, universeSize} oder null (ohne Referenz).
   */
  function place(ref, key, raw, direction, division, industry) {
    var k = ref && ref.keys[key];
    if (!k || !finite(raw) || k.sorted.length < ref.minimumUniverse) return null;
    var xu = FactorEvidence.clamp(raw, k.bounds);
    var pu = insertedPercentile(k.sorted, xu, direction);
    var gi = industry != null && k.industries ? k.industries[String(industry)] : null;
    var g = gi || (division ? k.divisions[division] : null), pp = null, level = "universe";
    if (g) { pp = insertedPercentile(g.sorted, FactorEvidence.clamp(xu, g.bounds), direction); level = gi ? "sic4_industry" : "sic_division"; }
    return { score: FactorEvidence.blend(pp, pu, level), universePercentile: pu, peerPercentile: pp, peerLevel: level,
      peerSize: g ? g.sorted.length : null, universeSize: k.sorted.length };
  }

  function divisionFor(reportingTemplate) { return DIVISION_BY_TEMPLATE[reportingTemplate] || null; }
  /* Branchentore wie scripts/quant/build-factor-evidence.mjs (isBank, isInsurer, isReit); EQ-10 prueft die Abschrift. */
  function templateForSic(sic4) {
    var n = Number(sic4);
    if (!Number.isFinite(n)) return null;
    if (n >= 6020 && n <= 6220) return "BALANCE_SHEET_FINANCIAL";
    if (n >= 6300 && n <= 6399) return "INSURANCE_CARRIER";
    if (n === 6798) return "REAL_ESTATE_TRUST";
    return null;
  }

  var api = { VERSION: VERSION, TEMPLATE_PREFIX: TEMPLATE_PREFIX, DIVISION_BY_TEMPLATE: DIVISION_BY_TEMPLATE, DIVISION_LABEL: DIVISION_LABEL,
    insertedPercentile: insertedPercentile, insertedPosition: insertedPosition, buildReference: buildReference, place: place, divisionFor: divisionFor, templateForSic: templateForSic };
  if (isNode) module.exports = api;
  else global.VUEuropeUsScale = api;
})(typeof window !== "undefined" ? window : globalThis);
