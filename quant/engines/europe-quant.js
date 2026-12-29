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
   - Fundamentalfaktoren (seit europe-quant-1.1.0, Owner 21.12.2026): Quality,
     Growth, Value und Profitability aus den Geschaeftszahlen von Fiscal.ai,
     umgesetzt in ein Dokument der Konsumschicht
     (quant/engines/europe-fundamental-doc.js) mit der Annahme, dass eine
     Zahl 60 Tage nach Quartalsende bzw. 120 Tage nach Geschaeftsjahresende
     bekannt ist. Rohwerte aus fundamental-inputs.js#compute, Normierung,
     Pflichtkomponenten und Branchenvorlagen wie in
     scripts/quant/build-factor-evidence.mjs, nur in der Grundgesamtheit
     EUROPE und ohne Branchenstufe. Revisions ist wie in den USA
     BLOCKED_EXTERNAL. Der Quant Score ist ranking-score.js
     (vu-quant-score-1.0.0, ab 60 % belegtem Gewicht), Platz unter den
     europaeischen Titeln. Die US-Rechnung wird weder gelesen noch geaendert.

   EIGNUNG (vor jeder Rechnung, je Titel)
   - Kurshistorie: mindestens MIN_OBSERVATIONS Schluesse (12-1-Monatsfenster).
   - Luecken: im Fenster der letzten WINDOW_SESSIONS Sitzungen des Boersen-
     kalenders fehlen hoechstens 5 % (quant-v2 minimumValidObservationRatio
     0,95) und nie mehr als MAX_GAP_RUN Sitzungen am Stueck. Gefuellte
     Schluesse (Fiscal, provenance.fill) zaehlen als beobachtet und werden
     gezaehlt. Tage ohne Handel an jedem Platz (provenance.noTrade, Nebenwert;
     seit europe-quant-2.1.0) sind keine Luecke: der letzte Schluss gilt fort,
     gezaehlt in noTradeInWindow. Die Regel liest der Erzeuger ueber
     core/europe-analysis-input.js#noTradeDates (dieselbe wie Technical/Elliott).
   - Kein ungeklaerter Kurssprung: ein Tagesverhaeltnis ueber JUMP_RATIO (oder
     unter 1/JUMP_RATIO) im Fenster nach der Splitbereinigung sperrt den Titel,
     weil er fast immer eine nicht verbuchte Kapitalmassnahme ist. Ausnahme
     (seit europe-quant-2.1.0): am Ersatzplatz bestaetigte Kursbewegungen
     (provenance.priceJumps, CONFIRMED_MARKET_MOVE, ueber
     core/europe-analysis-input.js#confirmedMoveDates) sind kein Datenfehler;
     sie stehen in metrics.confirmedMoves statt in metrics.jumps.
   - Aktualitaet: hoechstens MAX_LAG_SESSIONS Sitzungen hinter dem Kalender.
   ========================================================================= */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var MarketFactors = isNode ? require("./market-factors.js") : global.VUMarketFactors;
  var FactorEvidence = isNode ? require("./factor-evidence.js") : global.VUFactorEvidence;
  var Series = isNode ? require("./return-series.js") : global.VUReturnSeries;
  var QuantScore = isNode ? require("./ranking-score.js") : global.VURankingScore;
  var Staleness = isNode ? require("../../core/listing-staleness.js") : global.VUCore && global.VUCore.ListingStaleness;
  var UsScale = isNode ? require("./europe-us-scale.js") : global.VUEuropeUsScale;

  var VERSION = "europe-quant-2.1.0";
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
    NO_RECENT_TRADING: "Kein aktueller Handel",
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
   * fillDates [date], noTradeDates [date] (kein Handel an jedem Platz, keine Luecke), confirmedMoveDates [date]
   * (bestaetigte Kursbewegungen, kein ungeklaerter Sprung), corporateActions, alreadyAdjusted}.
   */
  function assess(input) {
    var reasons = [], points = (input && input.points) || [], sessions = (input && input.sessions) || [];
    var metrics = { observations: points.length, windowSessions: 0, windowObserved: 0, missing: 0, missingShare: null,
      longestGap: 0, filledInWindow: 0, noTradeInWindow: 0, lagSessions: null, jumps: [], confirmedMoves: [] };
    if (!points.length || !sessions.length) {
      return { eligible: false, reasons: [{ code: "SERIES_UNAVAILABLE", text: REASONS.SERIES_UNAVAILABLE }], metrics: metrics };
    }
    var have = Object.create(null), fill = Object.create(null), noTrade = Object.create(null), confirmed = Object.create(null);
    points.forEach(function (p) { have[p[0]] = true; });
    (input.fillDates || []).forEach(function (d) { fill[d] = true; });
    (input.noTradeDates || []).forEach(function (d) { noTrade[d] = true; });
    (input.confirmedMoveDates || []).forEach(function (d) { confirmed[d] = true; });
    var last = points[points.length - 1][0];
    metrics.lagSessions = sessions.filter(function (d) { return d > last; }).length;
    var window = sessions.filter(function (d) { return d <= last; }).slice(-RULES.WINDOW_SESSIONS);
    metrics.windowSessions = window.length;
    var run = 0;
    window.forEach(function (d) {
      if (have[d]) { metrics.windowObserved++; run = 0; if (fill[d]) metrics.filledInWindow++; }
      else if (noTrade[d]) { metrics.windowObserved++; metrics.noTradeInWindow++; run = 0; }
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
      if (finite(a) && finite(b) && a > 0 && b > 0 && (b / a > RULES.JUMP_RATIO || a / b > RULES.JUMP_RATIO)) (confirmed[bars[i].date] ? metrics.confirmedMoves : metrics.jumps).push(bars[i].date);
    }
    if (metrics.jumps.length) {
      reasons.push({ code: "UNRESOLVED_PRICE_JUMP", text: REASONS.UNRESOLVED_PRICE_JUMP + " am " + german(metrics.jumps[0]) + " (vermutlich eine nicht verbuchte Kapitalmaßnahme)" });
    }
    if (metrics.lagSessions > RULES.MAX_LAG_SESSIONS) {
      reasons.push({ code: "STALE_PRICES", text: REASONS.STALE_PRICES + ": letzter Schluss " + german(last) + ", " + metrics.lagSessions + " Handelstage zurück" });
    }
    /* Der Anbieter schreibt nach einem Handelsende den letzten Kurs fort (HHLA seit 25.11.2026): Momentum und Risiko daraus
       waeren erfunden. Dieselbe Regel wie ueberall: core/listing-staleness.js#noRecentTrading. */
    var still = Staleness ? Staleness.noRecentTrading(points, null) : null;
    if (still) reasons.push({ code: "NO_RECENT_TRADING", text: still.text });
    return { eligible: reasons.length === 0, reasons: reasons, metrics: metrics };
  }

  /* Faktorzeile eines geeigneten Titels (Punkte in Boersenwaehrung). benchmark: {dates, closes} des DAX oder null. */
  function factorRow(points, corporateActions, alreadyAdjusted, benchmark) {
    var bars = barsFrom(points, corporateActions, alreadyAdjusted);
    var f = MarketFactors.computeFactors({ bars: bars }, { module: "quantV2Momentum", benchmark: benchmark || null });
    if (!f || f.status !== "OK") return null;
    return { asOf: f.asOf, values: f.values, fieldStatus: f.fieldStatus, benchmarkStale: !!f.benchmarkStale };
  }

  /* US-Massstab (europe-us-scale.js): Komponente in der US-Verteilung platzieren; Position in der US-Verteilung der Faktorwerte. */
  function usComponent(usScale, key, raw, direction, division, industry) {
    var p = UsScale.place(usScale.reference, key, raw, direction, division, industry);
    return p ? { score: p.score, peerLevel: p.peerLevel } : null;
  }
  function setBand(f, position) {
    f.position = position;
    var band = FactorEvidence.bandForPosition(position);
    f.band = band ? band.id : null;
    f.bandLabel = band ? band.label : null;
  }
  function assignPositions(out, pick, scores, usSorted) {
    var sorted = usSorted ? null : scores.filter(finite).sort(function (a, b) { return a - b; });
    out.forEach(function (o, index) {
      var f = pick(o);
      if (f.state !== "AVAILABLE") return;
      setBand(f, usSorted ? UsScale.insertedPosition(usSorted, scores[index]) : FactorEvidence.positionOf(sorted, scores[index]));
    });
  }

  function mandatoryMet(spec, components) {
    return (spec.mandatory || []).every(function (id) {
      return components.some(function (c) { return c.id === id && c.state === "AVAILABLE"; });
    });
  }

  /**
   * Rangfolge in der Grundgesamtheit EUROPE. rows: [{securityId, factorRow}], contract: quant-v2.json.
   * Ergebnis je Zeile: factors {momentum, risk} mit Komponenten (raw, score), Position und Stufe.
   * options.usScale {reference, factorScores}: statt in Europa in der US-Verteilung eingestuft (rows[i].division: SIC-Bereich oder null).
   */
  function rankPopulation(rows, contract, options) {
    var usScale = options && options.usScale;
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
        var pct = usScale ? raws.map(function (v, i) { var c = usComponent(usScale, factorId + ":" + component.id, v, component.direction, rows[i].division || null, rows[i].industry || null); return c ? c.score : null; })
          : valid >= minimum ? FactorEvidence.midrankPercentiles(clamped, component.direction) : raws.map(function () { return null; });
        return { component: component, raws: raws, pct: pct };
      });
      var scores = rows.map(function (row, index) {
        var components = perComponent.map(function (pc) {
          var raw = pc.raws[index], score = pc.pct[index];
          return { id: pc.component.id, weight: pc.component.weight, direction: pc.component.direction,
            state: finite(score) ? "AVAILABLE" : "UNAVAILABLE",
            reason: finite(score) ? null : (raw === null ? "INPUT_NOT_MATERIALIZED" : usScale ? "US_REFERENCE_MISSING" : "POPULATION_TOO_SMALL"),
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
      /* Stufe aus der Position (factor-band-2.0.0): unter den bewerteten Titeln oder, im US-Massstab, in der US-Verteilung. */
      assignPositions(out, function (o) { return o.factors[factorId]; }, scores, usScale ? usScale.factorScores[factorId] : null);
    });
    return out;
  }

  /* =======================================================================
     FUNDAMENTALFAKTOREN (europe-quant-1.1.0)

     Komponenten, Gewichte, Richtungen und Mindestanforderungen aus
     quant-v2.json (generisch: factors, Branchen: industryTemplates). Was der
     Vertrag nicht traegt, steht hier als Abschrift aus
     scripts/quant/build-factor-evidence.mjs, und quant/tests/europe-quant.test.mjs
     (EQ-9) prueft die Abschrift gegen das US-Skript: Zaehlgroessen ohne
     Winsorisierung, Pflichtkomponenten, Richtung der Vorlagenkomponenten,
     Abhaengigkeit vom Boersenwert.
     ======================================================================= */
  var FUNDAMENTAL_FACTORS = ["quality", "growth", "value", "profitability"];
  var FACTOR_ORDER = FactorEvidence.FACTOR_ORDER.slice();
  var NO_WINSOR = ["positiveFcfYears", "positiveEarningsYears"];
  var TEMPLATE_DIRECTION = { roaStability5y: "lower" };
  var MARKET_CAP_DEPENDENT = ["fcfYield", "earningsYield", "bookToMarket", "salesYield", "ebitdaYield", "pretaxEarningsYield", "cashFlowYield", "dividendYield"];
  var TEMPLATE_COHORT = "INDUSTRY";

  function mandatoryUnmet(factorId, components) {
    var has = function (id) { return components.some(function (c) { return c.id === id && c.state === "AVAILABLE"; }); };
    if (factorId === "momentum") return !has("priceReturn12m1m");
    if (factorId === "risk") return !has("realizedVolatility252d");
    if (factorId === "quality") return !(has("accrualRatio") || has("positiveFcfYears")) || !(has("netDebtToAssets") || has("equityToAssets"));
    if (factorId === "growth") return !(has("revenueCagr3y") || has("revenueGrowthTtmYoy"));
    if (factorId === "value") return !(has("fcfYield") || has("earningsYield")) || !(has("salesYield") || has("bookToMarket") || has("ebitdaYield"));
    if (factorId === "profitability") return !(has("roicTtm") || has("roaTtm")) || !(has("operatingMarginTtm") || has("fcfMarginTtm") || has("grossProfitabilityTtm"));
    return false;
  }
  var TEMPLATE_MANDATORY = {
    BALANCE_SHEET_FINANCIAL: {
      quality: function (has) { return has("equityToAssets") && (has("roaStability5y") || has("positiveEarningsYears")); },
      profitability: function (has) { return has("roaTtm") || has("roaMedian3y"); },
      value: function (has) { return has("bookToMarket") || has("earningsYield"); }
    },
    INSURANCE_CARRIER: {
      quality: function (has) { return has("equityToAssets") && (has("roaStability5y") || has("positiveEarningsYears")); },
      profitability: function (has) { return has("roaTtm") || has("roaMedian3y"); },
      value: function (has) { return has("bookToMarket") || has("earningsYield"); }
    },
    REAL_ESTATE_TRUST: {
      quality: function (has) { return has("equityToAssets") && (has("dividendCoverageByOcf") || has("roaStability5y") || has("positiveEarningsYears")); },
      profitability: function (has) { return has("cashReturnOnAssets") || has("roaMedian3y"); },
      value: function (has) { return has("cashFlowYield") || has("bookToMarket"); }
    }
  };

  function componentSpecs(contract, factorId, templateId) {
    if (templateId) {
      var section = contract.industryTemplates && contract.industryTemplates[templateId];
      var tf = section && section.factors && section.factors[factorId];
      if (tf) return { template: true, minimumDataRequirements: tf.minimumDataRequirements,
        components: tf.components.map(function (c) { return { id: c.id, weight: c.weight, direction: TEMPLATE_DIRECTION[c.id] || "higher" }; }) };
    }
    return { template: false, minimumDataRequirements: contract.factors[factorId].minimumDataRequirements,
      components: contract.factors[factorId].components.map(function (c) { return { id: c.id, weight: c.weight, direction: c.direction }; }) };
  }

  /* Perzentile einer Komponente ueber die Grundgesamtheit (nur Universumsstufe: Europa hat keine SIC-Klassifikation).
     Unter dem Vertragsminimum (200 gueltige Titel) entsteht kein Perzentil. */
  function universeScores(raws, componentId, direction, minimum) {
    var bounds = NO_WINSOR.indexOf(componentId) >= 0 ? null : FactorEvidence.winsorBounds(raws);
    var values = raws.map(function (v) { return v === null ? null : FactorEvidence.clamp(v, bounds); });
    var valid = values.filter(function (v) { return v !== null; }).length;
    var pct = valid >= minimum ? FactorEvidence.midrankPercentiles(values, direction) : raws.map(function () { return null; });
    return { pct: pct, valid: valid };
  }

  /**
   * Fundamentalfaktoren in der Grundgesamtheit EUROPE.
   * records: [{securityId, fundamentals: compute()-Ergebnis oder null, template: Vorlagen-Id oder null}]
   * Ergebnis je Record: {quality, growth, value, profitability, revisions} im Format von rankPopulation.
   */
  function rankFundamentals(records, contract, options) {
    var usScale = options && options.usScale;
    var fallback = contract.normalization.peerFallback, minimum = fallback[fallback.length - 1].minimumValidIssuers;
    var cache = {};
    function scoresFor(factorId, component, cohort) {
      var key = cohort + ":" + factorId + ":" + component.id;
      if (cache[key]) return cache[key];
      var raws = records.map(function (r) {
        if (!r.fundamentals) return null;
        if (cohort === TEMPLATE_COHORT) { if (!r.template) return null; }
        else if (r.template && factorId !== "growth") return null;
        var v = r.fundamentals.raws ? r.fundamentals.raws[component.id] : null;
        return finite(v) ? v : null;
      });
      var u = usScale ? { pct: raws.map(function (v, i) {
        var c = usComponent(usScale, (cohort === TEMPLATE_COHORT ? UsScale.TEMPLATE_PREFIX : "") + factorId + ":" + component.id, v, component.direction, records[i].division || null, records[i].industry || null);
        return c ? c.score : null;
      }) } : universeScores(raws, component.id, component.direction, minimum);
      cache[key] = { raws: raws, pct: u.pct };
      return cache[key];
    }
    var out = records.map(function () { return {}; });
    FUNDAMENTAL_FACTORS.forEach(function (factorId) {
      var scores = records.map(function (r, index) {
        var spec = componentSpecs(contract, factorId, r.template && factorId !== "growth" ? r.template : null);
        var cohort = spec.template ? TEMPLATE_COHORT : "GENERIC";
        var components = spec.components.map(function (component) {
          var s = scoresFor(factorId, component, cohort), raw = s.raws[index], score = s.pct[index];
          if (finite(score)) return { id: component.id, weight: component.weight, direction: component.direction, state: "AVAILABLE", reason: null, raw: round(raw, 6), score: round(score, 2) };
          var reason = !r.fundamentals ? "FUNDAMENTALS_UNAVAILABLE"
            : raw !== null ? (usScale ? "US_REFERENCE_MISSING" : "POPULATION_TOO_SMALL")
            : MARKET_CAP_DEPENDENT.indexOf(component.id) >= 0 && !finite(r.fundamentals.marketCap) ? (r.fundamentals.marketCapReason || "NO_PIT_SHARE_COUNT")
            : "INPUT_NOT_MATERIALIZED";
          return { id: component.id, weight: component.weight, direction: component.direction, state: "UNAVAILABLE", reason: reason, raw: round(raw, 6), score: null };
        });
        var assembled = FactorEvidence.assembleFactor({ minimumDataRequirements: spec.minimumDataRequirements }, components);
        if (assembled.state === "AVAILABLE") {
          var has = function (id) { return components.some(function (c) { return c.id === id && c.state === "AVAILABLE"; }); };
          var missing = spec.template ? !TEMPLATE_MANDATORY[r.template][factorId](has) : mandatoryUnmet(factorId, components);
          if (missing) assembled = { state: "UNAVAILABLE", reason: "MANDATORY_COMPONENT_MISSING", score: null, availableWeight: assembled.availableWeight };
        }
        if (!r.fundamentals && assembled.state !== "AVAILABLE") assembled = { state: "UNAVAILABLE", reason: "FUNDAMENTALS_UNAVAILABLE", score: null, availableWeight: 0 };
        out[index][factorId] = { state: assembled.state, reason: assembled.reason, score: round(assembled.score, 2),
          availableWeight: round(assembled.availableWeight, 4), template: spec.template ? r.template : null, components: components };
        return assembled.state === "AVAILABLE" ? assembled.score : null;
      });
      assignPositions(out, function (o) { return o[factorId]; }, scores, usScale ? usScale.factorScores[factorId] : null);
    });
    out.forEach(function (o) {
      o.revisions = { state: "UNAVAILABLE", reason: "BLOCKED_EXTERNAL", score: null, availableWeight: 0, components: [] };
    });
    return out;
  }

  /**
   * Quant Score je Titel (ranking-score.js, vu-quant-score-1.0.0): gewichtetes Mittel der vorhandenen Faktorwerte
   * mit den Gewichten des Vertrags, ab 60 % belegtem Gewicht. Platz X von N unter den europaeischen Titeln mit Score;
   * Position und Stufe unter ihnen oder, mit options.usScale.weighted (US-Verteilung der Quant Scores), in der US-Verteilung.
   * factorsList: [{momentum: {score|state}, ...}] (score nur, wenn verfuegbar).
   */
  function quantScores(factorsList, contract, options) {
    var usWeighted = options && options.usScale ? options.usScale.weighted : null;
    var results = factorsList.map(function (factors) {
      var values = {};
      FACTOR_ORDER.forEach(function (id) {
        var f = factors && factors[id];
        /* Verfuegbar: ohne state (kompakte Form im Artefakt) oder state AVAILABLE, und ein Wert. */
        values[id] = f && (f.state === undefined || f.state === "AVAILABLE") && finite(f.score) ? f.score : null;
      });
      var w = QuantScore.score(values, contract.factorWeights);
      var missing = FACTOR_ORDER.filter(function (id) { return values[id] === null; });
      /* Belegter Anteil ungerundet fuer den Satz: weight ist auf zwei Stellen gerundet (ranking-score.js, wie US) und zeigte
         59,5 % als „60 %“, obwohl die Schwelle (60 %) nicht erreicht ist. Die Regel selbst bleibt unveraendert. */
      var total = 0, used = 0;
      Object.keys(contract.factorWeights || {}).forEach(function (id) {
        var fw = contract.factorWeights[id];
        if (!finite(fw) || fw <= 0) return;
        total += fw;
        if (finite(values[id])) used += fw;
      });
      var share = total > 0 ? Math.round(used / total * 1e4) / 1e4 : 0;
      return { version: QuantScore.VERSION, state: w.state, reason: w.reason, value: w.score, weight: w.weight, share: share, count: w.count, missingFactors: missing };
    });
    var byKey = {};
    results.forEach(function (r, i) { if (r.state === "AVAILABLE") byKey["k" + i] = r.value; });
    var places = QuantScore.places(byKey);
    var sorted = results.filter(function (r) { return r.state === "AVAILABLE"; }).map(function (r) { return r.value; }).sort(function (a, b) { return a - b; });
    results.forEach(function (r, i) {
      if (r.state !== "AVAILABLE") return;
      r.place = places.places["k" + i];
      r.of = places.total;
      setBand(r, usWeighted ? UsScale.insertedPosition(usWeighted, r.value) : FactorEvidence.positionOf(sorted, r.value));
    });
    return results;
  }

  /* Satz zum Quant Score eines Titels ohne Score: welches Gewicht belegt ist und was fehlt. */
  var FACTOR_NAME = { quality: "Qualität", growth: "Wachstum", momentum: "Momentum", value: "Bewertung", profitability: "Profitabilität", revisions: "Erwartungstrend", risk: "Risiko" };
  function scoreText(result) {
    if (!result) return null;
    if (result.state === "AVAILABLE") return null;
    var share = finite(result.share) ? Math.floor(result.share * 100 + 1e-6) / 100 : (result.weight || 0);
    return "Quant Score nicht verfügbar: belegt sind " + percent(share) + " % des Gewichts, nötig sind 60 %. Es fehlen " +
      result.missingFactors.map(function (id) { return FACTOR_NAME[id]; }).join(", ") + ".";
  }

  var api = {
    VERSION: VERSION, POPULATION: POPULATION, FACTORS: FACTORS, RULES: RULES, REASONS: REASONS, READERS: READERS,
    barsFrom: barsFrom, assess: assess, factorRow: factorRow, rankPopulation: rankPopulation,
    FUNDAMENTAL_FACTORS: FUNDAMENTAL_FACTORS, FACTOR_ORDER: FACTOR_ORDER, NO_WINSOR: NO_WINSOR, TEMPLATE_DIRECTION: TEMPLATE_DIRECTION,
    MARKET_CAP_DEPENDENT: MARKET_CAP_DEPENDENT, TEMPLATE_MANDATORY: TEMPLATE_MANDATORY, FACTOR_NAME: FACTOR_NAME,
    mandatoryUnmet: mandatoryUnmet, rankFundamentals: rankFundamentals, quantScores: quantScores, scoreText: scoreText
  };
  if (isNode) module.exports = api;
  else global.VUEuropeQuant = api;
})(typeof window !== "undefined" ? window : globalThis);
