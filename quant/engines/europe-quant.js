/* =========================================================================
   Quant Europa: Eignung je Titel und Kursfaktoren (Momentum, Risiko) in
   einer eigenen Grundgesamtheit mit dem DAX als Vergleichsindex.

   Owner 20.12.2026: Marketstack- und Fiscal-Daten duerfen fuer Quant und
   Supertrader genutzt werden (core/rights/derived-analytics.json).

   WAS GLEICH BLEIBT WIE IN DEN USA
   - Die Faktorzeile rechnet market-factors.js#computeFactors mit
     module "quantV2Momentum" (splitbereinigte Basis, ADR-002: Faktoren nur
     ueber return-series.js#splitFactors).
   - Komponenten, Gewichte, Richtungen, Mindestanforderungen und Pflicht-
     komponenten kommen aus quant/methodology/quant-v2.json; Winsorisierung,
     Mittelrang-Perzentile, Faktor-Zusammenbau, Position und Stufe aus
     factor-evidence.js. Hier steht keine zweite Formel.

   WAS ANDERS IST (und deshalb benannt)
   - Eigene Grundgesamtheit EUROPE: kein europaeischer Titel aendert einen
     US-Rang, kein US-Titel einen europaeischen. Ohne SIC-Klassifikation gibt
     es keine Branchenstufe; normiert wird ueber das Universum (wie in den USA
     der Rueckfall, wenn eine Branche zu klein ist).
   - Gerechnet wird in der Boersenwaehrung des Titels, wie die US-Seite in
     Dollar: Renditen, Schwankung und Rueckgang sind Verhaeltnisse und brauchen
     keine Umrechnung; ein Tageskurs der EZB fehlt sonst bei jedem
     Nicht-Euro-Titel am Rand der FX-Reihe. Euro ist eine Frage der Anzeige
     (zentraler FX-Layer). Das Beta gegen den DAX (Euro) enthaelt bei
     Nicht-Euro-Titeln deshalb die Waehrungsbewegung.
   - Europa liefert nur Schlusskurse: Hoch und Tief der Faktorzeile sind der
     Schluss (52-Wochen-Hoch auf Schlussbasis). highLowBasis sagt das an.
   - Die Fundamentalfaktoren sind noch nicht angebunden. Ohne sie fehlen 57,5 %
     des Gewichts, der Quant Score (ab 60 % belegtem Gewicht) entsteht nicht;
     das steht als Grund am Titel, statt einen Wert zu erfinden.

   EIGNUNG (vor jeder Rechnung, je Titel)
   - Kurshistorie: mindestens MIN_OBSERVATIONS Schluesse (12-1-Monatsfenster).
   - Luecken: im Fenster der letzten WINDOW_SESSIONS Sitzungen des Boersen-
     kalenders fehlen hoechstens 5 % (quant-v2 minimumValidObservationRatio
     0,95) und nie mehr als MAX_GAP_RUN Sitzungen am Stueck. Gefuellte
     Schluesse (Fiscal, provenance.fill) zaehlen als beobachtet und werden
     gezaehlt.
   - Kein ungeklaerter Kurssprung: ein Tagesverhaeltnis ueber JUMP_RATIO (oder
     unter 1/JUMP_RATIO) im Fenster nach der Splitbereinigung sperrt den Titel,
     weil er fast immer eine nicht verbuchte Kapitalmassnahme ist.
   - Aktualitaet: hoechstens MAX_LAG_SESSIONS Sitzungen hinter dem Kalender.
   ========================================================================= */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var MarketFactors = isNode ? require("./market-factors.js") : global.VUMarketFactors;
  var FactorEvidence = isNode ? require("./factor-evidence.js") : global.VUFactorEvidence;
  var Series = isNode ? require("./return-series.js") : global.VUReturnSeries;

  var VERSION = "europe-quant-1.0.0";
  var POPULATION = "EUROPE";
  var FACTORS = ["momentum", "risk"];
  var RULES = Object.freeze({
    MIN_OBSERVATIONS: 253,
    WINDOW_SESSIONS: 253,
    MIN_OBSERVATION_RATIO: 0.95,
    MAX_GAP_RUN: 5,
    JUMP_RATIO: 1.8,
    MAX_LAG_SESSIONS: 3,
    MIN_POPULATION: 200
  });

  var REASONS = {
    SERIES_UNAVAILABLE: "Keine geprüfte Kursreihe",
    INSUFFICIENT_HISTORY: "Zu kurze Kurshistorie",
    TOO_MANY_GAPS: "Zu viele fehlende Handelstage",
    GAP_TOO_LONG: "Zu lange Kurslücke",
    UNRESOLVED_PRICE_JUMP: "Ungeklärter Kurssprung",
    STALE_PRICES: "Kurse nicht aktuell",
    FACTOR_ROW_UNAVAILABLE: "Faktorzeile nicht berechenbar",
    POPULATION_TOO_SMALL: "Zu wenige geeignete Titel für einen Vergleich"
  };

  function finite(v) { return typeof v === "number" && Number.isFinite(v); }
  function round(v, d) { if (!finite(v)) return null; var f = Math.pow(10, d); return Math.round(v * f) / f; }
  function german(date) { return String(date).split("-").reverse().join("."); }
  function percent(v) { return String(Math.round(v * 1000) / 10).replace(".", ","); }

  /* Komponenten aus dem Vertrag, gelesen aus der Faktorzeile wie in
     scripts/quant/build-factor-evidence.mjs (PRICE_COMPONENTS). */
  var READERS = {
    priceReturn12m1m: function (v) { return v.return12M1M; },
    priceReturn6m: function (v) { return v.returns && v.returns["6M"]; },
    priceReturn3m: function (v) { return v.returns && v.returns["3M"]; },
    distanceTo52wHigh: function (v) { return finite(v.distanceTo52wHigh) ? -v.distanceTo52wHigh : null; },
    distanceToSma200: function (v) { return v.distanceToSMA200; },
    realizedVolatility252d: function (v) { return v.volatility252d; },
    downsideVolatility252d: function (v) { return v.downsideVolatility252d; },
    maxDrawdown252d: function (v) { return finite(v.maxDrawdown252d) ? Math.abs(v.maxDrawdown252d) : null; },
    beta252d: function (v) { return v.beta252d; }
  };

  /* Splitfaktor je Tag aus den abgeleiteten Kapitalmassnahmen
     (core/europe-price-adjustment.js schreibt corporateActions). Ist die
     Reihe schon bereinigt geliefert (europe-market-data nach #3099:
     splitAdjusted), bleibt der Faktor 1. */
  function splitFactorByDate(corporateActions, alreadyAdjusted) {
    var out = Object.create(null);
    if (alreadyAdjusted || !corporateActions) return out;
    var events = Array.isArray(corporateActions) ? corporateActions : corporateActions.events || [];
    events.forEach(function (e) {
      if (e && e.kind === "SPLIT" && typeof e.date === "string" && finite(e.splitFactor) && e.splitFactor > 0 && e.splitFactor !== 1) out[e.date] = e.splitFactor;
    });
    return out;
  }

  /* Tagesbalken fuer market-factors: nur Schluss, Hoch und Tief = Schluss. */
  function barsFrom(points, corporateActions, alreadyAdjusted) {
    var sf = splitFactorByDate(corporateActions, alreadyAdjusted);
    return points.map(function (p) {
      return { date: p[0], close: p[1], high: p[1], low: p[1], splitFactor: sf[p[0]] || 1 };
    });
  }

  /**
   * Eignung eines Titels. input: {points [[date, close]] (Boersenwaehrung, sortiert),
   * sessions [date] (abgeschlossene Sitzungen des Handelsplatzes bis zum Stichtag, sortiert),
   * fillDates [date], corporateActions, alreadyAdjusted}.
   */
  function assess(input) {
    var reasons = [], points = (input && input.points) || [], sessions = (input && input.sessions) || [];
    var metrics = { observations: points.length, windowSessions: 0, windowObserved: 0, missing: 0, missingShare: null,
      longestGap: 0, filledInWindow: 0, lagSessions: null, jumps: [] };
    if (!points.length || !sessions.length) {
      return { eligible: false, reasons: [{ code: "SERIES_UNAVAILABLE", text: REASONS.SERIES_UNAVAILABLE }], metrics: metrics };
    }
    var have = Object.create(null), fill = Object.create(null);
    points.forEach(function (p) { have[p[0]] = true; });
    (input.fillDates || []).forEach(function (d) { fill[d] = true; });
    var last = points[points.length - 1][0];
    metrics.lagSessions = sessions.filter(function (d) { return d > last; }).length;
    var window = sessions.filter(function (d) { return d <= last; }).slice(-RULES.WINDOW_SESSIONS);
    metrics.windowSessions = window.length;
    var run = 0;
    window.forEach(function (d) {
      if (have[d]) { metrics.windowObserved++; run = 0; if (fill[d]) metrics.filledInWindow++; }
      else { metrics.missing++; run++; if (run > metrics.longestGap) metrics.longestGap = run; }
    });
    metrics.missingShare = window.length ? round(metrics.missing / window.length, 4) : null;

    if (points.length < RULES.MIN_OBSERVATIONS || window.length < RULES.WINDOW_SESSIONS) {
      reasons.push({ code: "INSUFFICIENT_HISTORY", text: REASONS.INSUFFICIENT_HISTORY + ": " + points.length + " von " + RULES.MIN_OBSERVATIONS + " Handelstagen" });
    }
    if (window.length && metrics.missing / window.length > 1 - RULES.MIN_OBSERVATION_RATIO + 1e-12) {
      reasons.push({ code: "TOO_MANY_GAPS", text: REASONS.TOO_MANY_GAPS + ": " + percent(metrics.missing / window.length) + " % im letzten Jahr (erlaubt 5 %)" });
    }
    if (metrics.longestGap > RULES.MAX_GAP_RUN) {
      reasons.push({ code: "GAP_TOO_LONG", text: REASONS.GAP_TOO_LONG + ": " + metrics.longestGap + " Handelstage am Stück (erlaubt " + RULES.MAX_GAP_RUN + ")" });
    }
    /* Spruenge auf der splitbereinigten Reihe, nur im Fenster. */
    var bars = barsFrom(points, input.corporateActions, input.alreadyAdjusted);
    var adjusted = Series.splitAdjustedColumn(bars, "close"), from = window.length ? window[0] : last;
    for (var i = 1; i < bars.length; i++) {
      if (bars[i].date < from) continue;
      var a = adjusted[i - 1], b = adjusted[i];
      if (finite(a) && finite(b) && a > 0 && b > 0 && (b / a > RULES.JUMP_RATIO || a / b > RULES.JUMP_RATIO)) metrics.jumps.push(bars[i].date);
    }
    if (metrics.jumps.length) {
      reasons.push({ code: "UNRESOLVED_PRICE_JUMP", text: REASONS.UNRESOLVED_PRICE_JUMP + " am " + german(metrics.jumps[0]) + " (vermutlich eine nicht verbuchte Kapitalmaßnahme)" });
    }
    if (metrics.lagSessions > RULES.MAX_LAG_SESSIONS) {
      reasons.push({ code: "STALE_PRICES", text: REASONS.STALE_PRICES + ": letzter Schluss " + german(last) + ", " + metrics.lagSessions + " Handelstage zurück" });
    }
    return { eligible: reasons.length === 0, reasons: reasons, metrics: metrics };
  }

  /* Faktorzeile eines geeigneten Titels (Punkte in Boersenwaehrung). benchmark: {dates, closes} des DAX oder null. */
  function factorRow(points, corporateActions, alreadyAdjusted, benchmark) {
    var bars = barsFrom(points, corporateActions, alreadyAdjusted);
    var f = MarketFactors.computeFactors({ bars: bars }, { module: "quantV2Momentum", benchmark: benchmark || null });
    if (!f || f.status !== "OK") return null;
    return { asOf: f.asOf, values: f.values, fieldStatus: f.fieldStatus, benchmarkStale: !!f.benchmarkStale };
  }

  function mandatoryMet(spec, components) {
    return (spec.mandatory || []).every(function (id) {
      return components.some(function (c) { return c.id === id && c.state === "AVAILABLE"; });
    });
  }

  /**
   * Rangfolge in der Grundgesamtheit EUROPE. rows: [{securityId, factorRow}], contract: quant-v2.json.
   * Ergebnis je Zeile: factors {momentum, risk} mit Komponenten (raw, score), Position und Stufe.
   */
  function rankPopulation(rows, contract) {
    var out = rows.map(function () { return { factors: {} }; });
    var fallback = contract.normalization.peerFallback;
    var minimum = fallback[fallback.length - 1].minimumValidIssuers;
    FACTORS.forEach(function (factorId) {
      var spec = contract.factors[factorId];
      var perComponent = spec.components.map(function (component) {
        var read = READERS[component.id];
        var raws = rows.map(function (row) {
          var v = read && row.factorRow ? read(row.factorRow.values) : null;
          return finite(v) ? v : null;
        });
        var valid = raws.filter(finite).length;
        var bounds = FactorEvidence.winsorBounds(raws);
        var clamped = raws.map(function (v) { return v === null ? null : FactorEvidence.clamp(v, bounds); });
        var pct = valid >= minimum ? FactorEvidence.midrankPercentiles(clamped, component.direction) : raws.map(function () { return null; });
        return { component: component, raws: raws, pct: pct };
      });
      var scores = rows.map(function (row, index) {
        var components = perComponent.map(function (pc) {
          var raw = pc.raws[index], score = pc.pct[index];
          return { id: pc.component.id, weight: pc.component.weight, direction: pc.component.direction,
            state: finite(score) ? "AVAILABLE" : "UNAVAILABLE",
            reason: finite(score) ? null : (raw === null ? "INPUT_NOT_MATERIALIZED" : "POPULATION_TOO_SMALL"),
            raw: round(raw, 6), score: round(score, 2) };
        });
        var assembled = FactorEvidence.assembleFactor(spec, components);
        if (assembled.state === "AVAILABLE" && !mandatoryMet(spec, components)) {
          assembled = { state: "UNAVAILABLE", reason: "MANDATORY_COMPONENT_MISSING", score: null, availableWeight: assembled.availableWeight };
        }
        out[index].factors[factorId] = { state: assembled.state, reason: assembled.reason, score: round(assembled.score, 2),
          availableWeight: round(assembled.availableWeight, 4), components: components };
        return assembled.state === "AVAILABLE" ? assembled.score : null;
      });
      /* Stufe aus der Position unter den bewerteten Titeln (factor-band-2.0.0, positionOf wie die US-Seite). */
      var sorted = scores.filter(finite).sort(function (a, b) { return a - b; });
      out.forEach(function (o, index) {
        var f = o.factors[factorId];
        if (f.state !== "AVAILABLE") return;
        f.position = FactorEvidence.positionOf(sorted, scores[index]);
        var band = FactorEvidence.bandForPosition(f.position);
        f.band = band ? band.id : null;
        f.bandLabel = band ? band.label : null;
      });
    });
    return out;
  }

  /* Gewicht, das ohne Fundamentalfaktoren belegt sein kann, gegen die 60-%-Regel des Quant Score. */
  function scoreAvailability(contract) {
    var weights = contract.factorWeights || {};
    var priceWeight = FACTORS.reduce(function (s, id) { return s + (weights[id] || 0); }, 0);
    var ok = priceWeight >= 0.6;
    return { priceWeight: round(priceWeight, 4), requiredWeight: 0.6, available: ok,
      reason: ok ? null : "FUNDAMENTAL_FACTORS_NOT_CONNECTED",
      text: ok ? null : "Quant Score nicht verfügbar: Für Europa sind bisher nur Momentum und Risiko berechnet (" +
        percent(priceWeight) + " % des Gewichts, nötig sind 60 %). Die Geschäftszahlen sind noch nicht angebunden." };
  }

  var api = {
    VERSION: VERSION, POPULATION: POPULATION, FACTORS: FACTORS, RULES: RULES, REASONS: REASONS, READERS: READERS,
    barsFrom: barsFrom, assess: assess, factorRow: factorRow, rankPopulation: rankPopulation, scoreAvailability: scoreAvailability
  };
  if (isNode) module.exports = api;
  else global.VUEuropeQuant = api;
})(typeof window !== "undefined" ? window : globalThis);
