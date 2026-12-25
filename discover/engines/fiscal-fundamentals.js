/* =========================================================================
   VISION UNIVERSE DISCOVER — fiscal-fundamentals.js

   Fiscal.ai (ueber Firecrawl Alexandria) -> Consumer-Bundle der
   Fundamentals-Engine. Die drei standardisierten Abschluesse von Fiscal.ai
   (financials/income-statement, balance-sheet, cash-flow-statement; Kennzahl-
   Ids wie income_statement_total_revenues) werden auf dieselben normierten
   Kennzahlen abgebildet, die die SEC-Pipeline liefert
   (scripts/quant/sec/consumer.py, Schema vu-consumer-fundamentals-1.0.0).
   Danach rechnen fuer Europa dieselben Bausteine wie fuer die USA:
   discover/engines/fundamentals.js (compare, journey, story, health,
   latest, signals) und discover/engines/fundamental-projection.js
   (Bewertung, Hook, Kennzahlen f_*).

   Regeln wie in der SEC-Pipeline:
     annual     nur Geschaeftsjahre mit 12 Monaten
     quarterly  nur alleinstehende Quartale (3 Monate), juengstes zuletzt
     ttm        Summe der vier juengsten aufeinanderfolgenden Quartale,
                Bestandsgroessen aus der juengsten Bilanz; nur wenn das
                juengste Quartal nicht vor dem juengsten Geschaeftsjahr endet
     abgeleitet free_cash_flow = operating_cash_flow - capital_expenditures,
                net_debt = total_debt - cash_and_equivalents,
                ebitda = operating_income + depreciation_and_amortization
   Werte sind Fiscal.ai-Stand "latest on file" (restated), nicht point-in-
   time. Fehlt ein Wert, fehlt die Zeile - nie eine Null als Platzhalter.

   Lizenz (core/rights/fiscal-display.json): das Bundle ist ein Zwischen-
   ergebnis im Lauf. Es wird nie committet und nie hochgeladen; committet
   wird nur die Anzeige-Projektion (scripts/firecrawl/europe-fundamentals.mjs).
   ========================================================================= */
(function (global) {
  "use strict";

  var isNode = (typeof module !== "undefined" && module.exports);
  var VERSION = "fiscal-fundamentals-1.3.0";
  var SCHEMA = "vu-consumer-fundamentals-1.0.0";
  var SOURCE = "fiscal_ai:firecrawl_alexandria";
  var COLUMNS = ["fy", "fp", "end", "v", "filed", "accn", "derived"];

  var IS = "income_statement_", BS = "balance_sheet_", CF = "cash_flow_statement_";

  /* Normierte Kennzahl -> Fiscal-Ids in Vorrang-Reihenfolge. kind: flow (Zeitraum) oder instant (Stichtag);
     abs: Betrag (Zahlungen, die Fiscal.ai mit Vorzeichen fuehrt, zaehlt die SEC-Pipeline positiv). */
  var MAP = {
    revenue: { ids: [IS + "total_revenues", IS + "total_revenues_before_provision_for_credit_losses"], kind: "flow" },
    cost_of_revenue: { ids: [IS + "cost_of_sales", IS + "cost_of_revenues", IS + "cost_of_goods_sold"], kind: "flow", abs: true },
    gross_profit: { ids: [IS + "gross_profit"], kind: "flow" },
    operating_income: { ids: [IS + "operating_profit", IS + "operating_income"], kind: "flow" },
    net_income: { ids: [IS + "net_income_attributable_to_common_shareholders", IS + "consolidated_net_income", IS + "net_income"], kind: "flow" },
    eps_diluted: { ids: [IS + "diluted_eps", IS + "basic_eps"], kind: "flow", perShare: true },
    diluted_weighted_average_shares: { ids: [IS + "diluted_weighted_average_shares_outstanding", IS + "basic_weighted_average_shares_outstanding"], kind: "flow", shares: true, average: true },
    shares_outstanding: { ids: [IS + "shares_outstanding", BS + "shares_outstanding"], kind: "instant", shares: true },
    research_and_development: { ids: [IS + "research_and_development_expenses"], kind: "flow", abs: true },
    sga_expense: { ids: [IS + "selling_general_and_administrative_expenses"], kind: "flow", abs: true },
    pretax_income: { ids: [IS + "income_before_provision_for_income_taxes"], kind: "flow" },
    income_tax_expense: { ids: [IS + "provision_for_income_taxes"], kind: "flow" },
    interest_expense: { ids: [IS + "interest_expense"], kind: "flow", abs: true },
    cash_and_equivalents: { ids: [BS + "cash_and_cash_equivalents", BS + "total_cash_and_cash_equivalents"], kind: "instant" },
    short_term_investments: { ids: [BS + "short_term_investments"], kind: "instant" },
    receivables: { ids: [BS + "total_trade_receivables", BS + "accounts_receivable"], kind: "instant" },
    inventory: { ids: [BS + "inventory", BS + "inventories", BS + "total_inventory"], kind: "instant" },
    current_assets: { ids: [BS + "total_current_assets"], kind: "instant" },
    current_liabilities: { ids: [BS + "total_current_liabilities"], kind: "instant" },
    goodwill: { ids: [BS + "goodwill"], kind: "instant" },
    intangible_assets: { ids: [BS + "net_intangible_assets"], kind: "instant" },
    total_assets: { ids: [BS + "total_assets"], kind: "instant" },
    total_liabilities: { ids: [BS + "total_liabilities"], kind: "instant" },
    stockholders_equity: { ids: [BS + "total_common_shareholders_equity", BS + "total_shareholders_equity"], kind: "instant" },
    retained_earnings: { ids: [BS + "retained_earnings"], kind: "instant" },
    long_term_debt: { ids: [BS + "long_term_debt"], kind: "instant" },
    total_debt: { ids: [BS + "total_debt"], kind: "instant",
                  parts: [BS + "short_term_debt", BS + "short_term_borrowings", BS + "current_portion_of_long_term_debt", BS + "long_term_debt"] },
    operating_cash_flow: { ids: [CF + "cash_from_operating_activities"], kind: "flow" },
    capital_expenditures: { ids: [CF + "purchases_of_property_plant_and_equipment"], kind: "flow", abs: true },
    depreciation_and_amortization: { ids: [CF + "depreciation_and_amortization"], kind: "flow", abs: true },
    stock_based_compensation: { ids: [CF + "share_based_compensation_expense"], kind: "flow" },
    dividends_paid: { ids: [CF + "common_share_dividends_paid"], kind: "flow", abs: true },
    share_repurchases: { ids: [CF + "repurchases_of_common_shares"], kind: "flow", abs: true }
  };
  var DERIVED = {
    free_cash_flow: { inputs: ["operating_cash_flow", "capital_expenditures"], kind: "flow", f: function (a, b) { return a - b; } },
    net_debt: { inputs: ["total_debt", "cash_and_equivalents"], kind: "instant", f: function (a, b) { return a - b; } },
    ebitda: { inputs: ["operating_income", "depreciation_and_amortization"], kind: "flow", f: function (a, b) { return a + b; } }
  };
  /* Zaehlt die SEC-Pipeline zu "quarterly" (consumer.py QUARTERLY_METRICS). */
  var QUARTERLY = ["revenue", "gross_profit", "net_income", "eps_diluted", "operating_cash_flow", "capital_expenditures",
                   "cash_and_equivalents", "total_assets", "shares_outstanding", "depreciation_and_amortization", "pretax_income",
                   "income_tax_expense", "free_cash_flow", "ebitda", "total_debt", "dividends_paid"];
  var TTM_FLOWS = ["revenue", "gross_profit", "net_income", "eps_diluted", "operating_cash_flow", "capital_expenditures",
                   "depreciation_and_amortization", "pretax_income", "income_tax_expense", "dividends_paid"];
  var TTM_INSTANTS = ["cash_and_equivalents", "total_debt", "shares_outstanding", "total_assets"];

  /* Einheit eines Fiscal-Werts. Fiscal liefert ganze Einheiten; "unit" ist nur der Anzeige-Hinweis (K, M, B).
     Beleg DAX-Lauf 19.12.2026: SAP "M" mit Wert 3,68e10 (Umsatz 36,8 Mrd. EUR), GEA "K" mit 5,5e9; ein Skalieren
     machte die Werte 1e3 bis 1e6 zu gross, waehrend KGV und Marktwert (aus EPS und Aktien) stimmten.
     Bekannte Hinweise -> Faktor 1; unbekannt: null (Wert wird nicht verwendet). */
  var UNIT_HINTS = ["", "units", "unit", "none", "actual", "ones", "raw", "shares", "number", "undefined", "null",
                    "thousand", "thousands", "k", "million", "millions", "m", "mm", "mn", "billion", "billions", "b", "bn"];
  function scaleOf(unit) {
    if (unit === null || unit === undefined) return 1;
    return UNIT_HINTS.indexOf(String(unit).trim().toLowerCase()) >= 0 ? 1 : null;
  }

  function isNum(x) { return typeof x === "number" && isFinite(x); }
  function iso(d) { return d && /^\d{4}-\d{2}-\d{2}/.test(String(d)) ? String(d).slice(0, 10) : null; }

  /* Ein Wert aus metricsValues: Zahl oder Objekt {value, unit, currency}. */
  function readValue(mv, id, unitsSeen) {
    if (!mv) return null;
    var x = Array.isArray(mv) ? null : mv[id];
    if (Array.isArray(mv)) for (var i = 0; i < mv.length; i++) if (mv[i] && (mv[i].standardizedMetricId === id || mv[i].metricId === id)) x = mv[i];
    if (x === null || x === undefined) return null;
    if (isNum(x)) return { v: x, currency: null };
    if (typeof x !== "object" || !isNum(x.value)) return null;
    var s = scaleOf(x.unit);
    if (unitsSeen) unitsSeen[String(x.unit)] = (unitsSeen[String(x.unit)] || 0) + 1;
    if (s === null) return null;
    return { v: x.value * s, currency: x.currency || null };
  }

  function periodKind(p) {
    var t = String(p.periodType || "").toLowerCase(), d = String(p.periodDuration || "").toLowerCase();
    if (/^annual|^fy$|^year/.test(t) && (!d || /^12/.test(d))) return "annual";
    if (/^quarter/.test(t) && (!d || /^3 /.test(d))) return "quarterly";
    return null;
  }

  /* Alle Perioden der drei Abschluesse zu einer Zeile je (Art, Jahr, Quartal) zusammenfuehren. */
  function mergePeriods(statements, unitsSeen) {
    var rows = {};
    ["income", "balance", "cashflow"].forEach(function (name) {
      var body = statements && statements[name];
      var data = body && Array.isArray(body.data) ? body.data : [];
      data.forEach(function (p) {
        var kind = p && periodKind(p);
        var fy = p && Number(p.fiscalYear);
        if (!kind || !(fy > 1900)) return;
        var fq = kind === "quarterly" ? Number(p.fiscalQuarter) : 0;
        if (kind === "quarterly" && !(fq >= 1 && fq <= 4)) return;
        var end = iso(p.reportDate) || iso(p.periodEndDate) || iso(p.periodEnd);
        if (!end) return;
        var key = kind + "|" + fy + "|" + fq;
        var r = rows[key] || (rows[key] = { kind: kind, fy: fy, fq: fq, end: end, filed: null, values: {} });
        if (end > r.end) r.end = end;
        var filed = iso(p.lastSourceFilingDate) || iso(p.earningsDate);
        if (filed && (!r.filed || filed > r.filed)) r.filed = filed;
        r.values[name] = p.metricsValues || null;
      });
    });
    return Object.keys(rows).map(function (k) { return rows[k]; });
  }

  function pick(row, def, unitsSeen) {
    var out = null;
    var sources = [row.values.income, row.values.balance, row.values.cashflow];
    for (var i = 0; i < def.ids.length && !out; i++) {
      for (var j = 0; j < sources.length && !out; j++) out = readValue(sources[j], def.ids[i], unitsSeen);
    }
    if (!out && def.parts) {
      var sum = 0, n = 0, cur = null;
      def.parts.forEach(function (id) {
        for (var j = 0; j < sources.length; j++) { var x = readValue(sources[j], id, unitsSeen); if (x) { sum += x.v; n++; cur = cur || x.currency; return; } }
      });
      if (n) out = { v: sum, currency: cur, derived: true };
    }
    if (out && def.abs) out.v = Math.abs(out.v);
    return out;
  }

  /* FORTGEFUEHRTE GESCHAEFTE (fiscal-fundamentals-1.2.0, 20.12.2026).

     Fiscal.ai fuehrt als Nettogewinn den Gewinn der Aktionaere EINSCHLIESSLICH aufgegebener Geschaeftsbereiche. Lonza
     (Verkauf der Kapsel-Sparte, GJ 2025): Vorsteuergewinn 1,10 Mrd. CHF, Steuern 0,19 Mrd., Nettogewinn -0,28 Mrd. CHF,
     daraus "Verlust 119 Mio." in den Geschaeftszahlen und ein negatives KGV. Ein Einmalergebnis aus einem verkauften
     Bereich beschreibt nicht das Geschaeft, das man mit der Aktie kauft. Deshalb, je Periode:
       1. Fuehrt Fiscal eine Zeile "aufgegebene Geschaeftsbereiche" (Kennzahl-Id mit discontinued_operations), gilt
          Nettogewinn minus diese Zeile - ausser der Nettogewinn ist nachweislich schon fortgefuehrt (Regel unten);
          Gewinn je Aktie aus der Zeile "fortgefuehrt, verwaessert", sonst Gewinn / Aktien.
       2. Ohne diese Zeile nur im eindeutigen Fall: der Nettogewinn hat ein anderes Vorzeichen als der Gewinn nach
          Steuern (Vorsteuergewinn -/+ Steuern, beide Vorzeichen-Konventionen) und weicht um mehr als 10 % des Umsatzes
          ab. Dann gilt der Gewinn nach Steuern (Vorsteuergewinn - |Steuern|), als abgeleitet markiert.
     Alles andere bleibt, wie Fiscal es liefert. Gezaehlt in bundle.adjustments.

     NACHWEIS (fiscal-fundamentals-1.3.0, 25.12.2026). Fiscal liefert den Nettogewinn nicht einheitlich. Friwo (CEA.DE, 2025):
     Nettogewinn -5,06 Mio. = Vorsteuer - Steuern, also schon fortgefuehrt; Zeile +19,0 Mio.; Gewinn je Aktie 1,63 x Aktien =
     13,9 Mio. = Gesamtergebnis. 1.2.0 zog noch einmal ab: -24,1 Mio. statt -5,1. DSM-Firmenich (2025): Nettogewinn -2.488,
     Zeile -1.381, Gewinn je Aktie x Aktien -1.107: Fiscal selbst hat die Zeile doppelt eingerechnet. Deshalb, mit
     G = Gewinn je Aktie x Aktien (Gesamtergebnis) und S = Vorsteuer - |Steuern| (fortgefuehrt):
       Nettogewinn = S (1 %), Zeile > 10 %  -> schon fortgefuehrt, bleibt
       Nettogewinn = G                      -> enthaelt die Zeile, abziehen
       Nettogewinn + Zeile = G              -> schon fortgefuehrt, bleibt
       Nettogewinn - Zeile = G              -> doppelt enthalten, zweimal abziehen
       G - Zeile = S                        -> zwei Belege gegen den Nettogewinn: S-Lesart, G - Zeile
       Nettogewinn - Zeile = S              -> enthaelt die Zeile, abziehen
       sonst                                -> abziehen wie bisher, gezaehlt als "unverified".
     Der letzte Fall ist die Regelform von Fiscal: in 23 von 25 amtlich belegten Faellen enthaelt der Nettogewinn die Zeile. Der
     Abgleich scheitert dort nur an Ausschuettungen auf Hybridkapital oder Vorzugsaktien (Telefonica, Santander, Orange, Veolia);
     nicht abzuziehen machte diese amtlich stimmigen Werte falsch.
     Zeilen "einschliesslich/ohne aufgegebene Bereiche" sind Summen, nicht der aufgegebene Bereich. */
  var DISC_RE = /discontinued_operations/;
  var DISC_SKIP_RE = /including|excluding|before_disc|per_share|_eps|eps_|before_tax|pre_tax|pretax|tax_on|assets|liabilities/;
  var CONT_EPS_RE = /continuing_operations/;
  function incomeIds(mv) {
    if (!mv) return [];
    if (Array.isArray(mv)) return mv.map(function (x) { return x && (x.standardizedMetricId || x.metricId); }).filter(Boolean);
    return Object.keys(mv);
  }
  function discontinuedLine(row, unitsSeen) {
    var mv = row.values.income;
    var ids = incomeIds(mv).filter(function (id) { return DISC_RE.test(id) && !DISC_SKIP_RE.test(id); })
      .sort(function (a, b) { return (/attributable/.test(b) ? 1 : 0) - (/attributable/.test(a) ? 1 : 0) || a.localeCompare(b); });
    for (var i = 0; i < ids.length; i++) { var x = readValue(mv, ids[i], unitsSeen); if (x && isNum(x.v)) return x; }
    return null;
  }
  function continuingEps(row, unitsSeen) {
    var mv = row.values.income;
    var ids = incomeIds(mv).filter(function (id) { return CONT_EPS_RE.test(id) && /eps|per_share/.test(id) && !/discontinued/.test(id); })
      .sort(function (a, b) { return (/diluted/.test(b) ? 1 : 0) - (/diluted/.test(a) ? 1 : 0) || a.localeCompare(b); });
    for (var i = 0; i < ids.length; i++) { var x = readValue(mv, ids[i], unitsSeen); if (x && isNum(x.v)) return x; }
    return null;
  }
  function sign(x) { return x > 0 ? 1 : x < 0 ? -1 : 0; }
  /* Enthaelt der gelieferte Nettogewinn die aufgegebenen Bereiche? Rueckgabe { v: fortgefuehrter Gewinn, kept } oder null. */
  function containsDiscontinued(ni, d, vals) {
    var num = function (m) { return vals[m] && isNum(vals[m].v) ? vals[m].v : null; };
    var e = num("eps_diluted"), sh = num("diluted_weighted_average_shares"), p = num("pretax_income"), t = num("income_tax_expense");
    var S = p !== null && t !== null ? p - Math.abs(t) : null, G = e !== null && sh > 0 ? e * sh : null;
    var isS = function (x) { return S !== null && Math.abs(x - S) <= 0.01 * Math.abs(S); };
    /* G ist auf den halben Cent je Aktie genau; Vorzugs- und Hybridausschuettungen kommen dazu (hoechstens ein Viertel der Zeile). */
    var isG = function (x) { return G !== null && Math.abs(x - G) <= Math.min(Math.max(0.0051 * sh, 0.02 * Math.abs(G)), 0.25 * Math.abs(d)); };
    if (isS(ni) && !isS(ni - d) && Math.abs(d) > 0.1 * Math.abs(ni)) return { v: ni, kept: true };
    if (isG(ni)) return { v: ni - d };
    if (isG(ni + d)) return { v: ni, kept: true };
    if (isG(ni - d)) return { v: ni - 2 * d };
    if (G !== null && isS(G - d)) return { v: G - d };
    if (isS(ni - d)) return { v: ni - d };
    return null;
  }
  function continuingOperations(row, vals, unitsSeen, adj) {
    var ni = vals.net_income;
    if (!ni || !isNum(ni.v)) return;
    var cont = null, how = null;
    var disc = discontinuedLine(row, unitsSeen);
    if (disc && disc.v !== 0) {
      var proof = containsDiscontinued(ni.v, disc.v, vals);
      if (proof === null) { proof = { v: ni.v - disc.v }; adj.unverified = (adj.unverified || 0) + 1; }
      if (proof.kept) adj.already = (adj.already || 0) + 1;
      cont = proof.v; how = proof.kept ? null : "explicit";
    }
    else {
      var p = vals.pretax_income, t = vals.income_tax_expense, r = vals.revenue;
      if (p && t && r && isNum(p.v) && isNum(t.v) && isNum(r.v) && r.v !== 0) {
        var a = p.v - t.v, b = p.v + t.v;
        if (sign(a) === sign(b) && sign(a) !== 0 && sign(ni.v) !== sign(a) &&
            Math.min(Math.abs(ni.v - a), Math.abs(ni.v - b)) > 0.1 * Math.abs(r.v)) { cont = p.v - Math.abs(t.v); how = "estimated"; }
      }
    }
    if (cont === null) return;
    vals.net_income = { v: cont, currency: ni.currency, derived: true };
    if (how) adj[how] = (adj[how] || 0) + 1;
    var ce = continuingEps(row, unitsSeen), sh = vals.diluted_weighted_average_shares;
    if (ce) vals.eps_diluted = { v: ce.v, currency: ce.currency };
    else if (sh && isNum(sh.v) && sh.v > 0) vals.eps_diluted = { v: cont / sh.v, currency: ni.currency, derived: true };
    else delete vals.eps_diluted;
  }

  /**
   * statements: { income, balance, cashflow } - die Antwort-Koerper (data.alexandria[0].data) der drei Abschluesse.
   * opts: { name, companyKey, securityId, ticker, asOf (YYYY-MM-DD), generatedAt }
   * Rueckgabe: Consumer-Bundle (vu-consumer-fundamentals-1.0.0) oder null, wenn keine Periode lesbar ist.
   */
  function toConsumerBundle(statements, opts) {
    opts = opts || {};
    var unitsSeen = {};
    var rows = mergePeriods(statements, unitsSeen).sort(function (a, b) { return a.end.localeCompare(b.end) || a.fq - b.fq; });
    if (!rows.length) return null;
    var annual = {}, quarterly = {}, currencies = {}, units = {}, adj = {};
    function put(block, metric, row, val, derived) {
      (block[metric] || (block[metric] = [])).push([row.fy, row.kind === "annual" ? "FY" : "Q" + row.fq, row.end, val, row.filed, null, derived ? 1 : 0]);
    }
    rows.forEach(function (row) {
      var vals = {};
      Object.keys(MAP).forEach(function (m) {
        var x = pick(row, MAP[m], unitsSeen);
        if (!x || !isNum(x.v)) return;
        vals[m] = x;
        if (x.currency && !MAP[m].shares && !MAP[m].perShare) currencies[x.currency] = (currencies[x.currency] || 0) + 1;
      });
      continuingOperations(row, vals, unitsSeen, adj);
      Object.keys(DERIVED).forEach(function (m) {
        var d = DERIVED[m], a = vals[d.inputs[0]], b = vals[d.inputs[1]];
        if (a && b) vals[m] = { v: d.f(a.v, b.v), currency: a.currency, derived: true };
      });
      var block = row.kind === "annual" ? annual : quarterly;
      Object.keys(vals).forEach(function (m) {
        if (row.kind === "quarterly" && QUARTERLY.indexOf(m) === -1) return;
        put(block, m, row, vals[m].v, !!vals[m].derived);
      });
    });
    /* Je Geschaeftsjahr eine Zeile (die juengste), aufsteigend. */
    function dedupe(block) {
      Object.keys(block).forEach(function (m) {
        var by = {};
        block[m].forEach(function (r) { var k = r[0] + "|" + r[1]; if (!by[k] || r[2] > by[k][2]) by[k] = r; });
        block[m] = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return a[2].localeCompare(b[2]); });
      });
    }
    dedupe(annual); dedupe(quarterly);
    var currency = Object.keys(currencies).sort(function (a, b) { return currencies[b] - currencies[a]; })[0] || null;
    Object.keys(MAP).concat(Object.keys(DERIVED)).forEach(function (m) {
      var def = MAP[m] || DERIVED[m];
      units[m] = def.shares ? "shares" : def.perShare ? (currency || "EUR") + "/shares" : (currency || null);
    });
    var ttm = buildTtm(annual, quarterly, units);
    var years = (annual.revenue || []).map(function (r) { return r[0]; });
    var latestFy = years.length ? years[years.length - 1] : null;
    var horizons = { "3y": latestFy !== null && years.indexOf(latestFy - 3) !== -1, "5y": latestFy !== null && years.indexOf(latestFy - 5) !== -1,
                     "10y": latestFy !== null && years.indexOf(latestFy - 10) !== -1, latest: latestFy, first: years.length ? years[0] : null, count: years.length };
    var lastA = (annual.revenue || annual.net_income || []).slice(-1)[0] || null;
    var lastQ = (quarterly.revenue || quarterly.net_income || []).slice(-1)[0] || null;
    var annualMetrics = {}, quarterlyMetrics = {};
    Object.keys(annual).forEach(function (m) { annualMetrics[m] = annual[m].length; });
    Object.keys(quarterly).forEach(function (m) { quarterlyMetrics[m] = quarterly[m].length; });
    return {
      schema: SCHEMA,
      generatedAtUtc: opts.generatedAt || null,
      versions: { mapping: VERSION },
      dataSource: { provider: "fiscal_ai", via: "firecrawl_alexandria", dataset: "standardized financial statements", policy: "latest_on_file (restated)" },
      cik: null, name: opts.name || null, tickers: opts.ticker ? [opts.ticker] : [], securityIds: opts.securityId ? [opts.securityId] : [],
      companyKey: opts.companyKey || null,
      asOf: opts.asOf || null,
      policy: "latest_on_file",
      columns: COLUMNS,
      units: units,
      currency: currency,
      unitsSeen: unitsSeen,
      adjustments: { continuingOperations: { explicit: adj.explicit || 0, estimated: adj.estimated || 0, already: adj.already || 0, unverified: adj.unverified || 0 } },
      coverage: { annualYears: years, annualMetrics: annualMetrics, quarterlyMetrics: quarterlyMetrics, ttmMetrics: Object.keys(ttm).sort(),
                  ttmThrough: ttm.revenue ? ttm.revenue.through : null, horizons: horizons,
                  latestAnnual: lastA ? { fy: lastA[0], end: lastA[2], filed: lastA[4] } : null,
                  latestQuarter: lastQ ? { fy: lastQ[0], fp: lastQ[1], end: lastQ[2], filed: lastQ[4] } : null },
      annual: annual, quarterly: quarterly, ttm: ttm
    };
  }

  function qIndex(r) { return r[0] * 4 + (Number(String(r[1]).slice(1)) - 1); }

  function buildTtm(annual, quarterly, units) {
    var out = {};
    var rev = quarterly.revenue || quarterly.net_income || [];
    if (rev.length < 4) return out;
    var last = rev[rev.length - 1];
    var lastAnnual = (annual.revenue || annual.net_income || []).slice(-1)[0];
    if (lastAnnual && last[2] < lastAnnual[2]) return out;
    var want = [qIndex(last) - 3, qIndex(last) - 2, qIndex(last) - 1, qIndex(last)];
    var through = "FY" + last[0] + last[1];
    TTM_FLOWS.forEach(function (m) {
      var list = quarterly[m] || [], by = {};
      list.forEach(function (r) { by[qIndex(r)] = r; });
      if (!want.every(function (i) { return by[i] && isNum(by[i][3]); })) return;
      var lastRow = by[want[3]];
      out[m] = { fp: "TTM", end: lastRow[2], v: want.reduce(function (s, i) { return s + by[i][3]; }, 0), filed: lastRow[4],
                 through: through, kind: "TTM", unit: units[m] };
    });
    if (out.operating_cash_flow && out.capital_expenditures) {
      out.free_cash_flow = { fp: "TTM", end: out.operating_cash_flow.end, unit: units.free_cash_flow, through: through, kind: "TTM",
                             v: out.operating_cash_flow.v - out.capital_expenditures.v, derived: true, inputs: ["operating_cash_flow", "capital_expenditures"] };
    }
    TTM_INSTANTS.forEach(function (m) {
      var list = quarterly[m] || [];
      var r = list[list.length - 1];
      if (r && isNum(r[3])) out[m] = { fp: r[1], end: r[2], v: r[3], filed: r[4], kind: "INSTANT", unit: units[m] };
    });
    return out;
  }

  /* Wann ist der naechste Bericht faellig? Quartalsberichter: Quartalsende + 3 Monate + 60 Tage Frist;
     sonst Geschaeftsjahresende + 12 Monate + 100 Tage (Jahresfinanzbericht, Halbjahr wird nicht gelesen). */
  function nextReportDue(bundle) {
    if (!bundle || !bundle.coverage) return null;
    var c = bundle.coverage, q = c.latestQuarter, a = c.latestAnnual;
    function plus(d, days) { var t = Date.parse(d + "T00:00:00Z"); return isNaN(t) ? null : new Date(t + days * 864e5).toISOString().slice(0, 10); }
    if (q && (!a || q.end >= a.end)) return plus(q.end, 91 + 60);
    if (q && a && Date.parse(a.end) - Date.parse(q.end) < 200 * 864e5) return plus(a.end, 91 + 60);
    if (a) return plus(a.end, 365 + 100);
    return null;
  }

  /* Braucht eine Projektion der Abbildung 1.1.0 einen neuen Abruf? Nur wenn ihr Nettogewinn (GJ oder TTM) um mehr als
     10 % des Umsatzes von Vorsteuergewinn -/+ Steuern abweicht (Kandidat fuer aufgegebene Bereiche). Alle anderen ziehen
     die neue Abbildung mit ihrem naechsten faelligen Bericht nach - ein Vollabruf aller Titel kostete ~1 650 Credits. */
  function netIncomeSuspect(latest) {
    var blocks = latest ? [latest.annual, latest.ttm] : [];
    return blocks.some(function (b) {
      if (!b) return false;
      var g = function (k) { return b[k] && isNum(b[k].v) ? b[k].v : null; };
      var ni = g("net_income"), p = g("pretax_income"), t = g("income_tax_expense"), r = g("revenue");
      if (ni === null || p === null || t === null || r === null || r === 0) return false;
      return Math.min(Math.abs(ni - (p - t)), Math.abs(ni - (p + t))) > 0.1 * Math.abs(r);
    });
  }

  /* Stand aus 1.2.0, bei dem der Bereich doppelt abgezogen sein kann: der Gewinn je Aktie ist aus dem Nettogewinn gerechnet (dort lief
     die Regel), und der Nettogewinn passt nicht zu Vorsteuer minus Steuern. Solche Titel holt der Lauf einmal neu. */
  function doubleDeductionSuspect(latest) {
    var a = latest && latest.annual, g = function (k) { return a && a[k] && isNum(a[k].v) ? a[k].v : null; };
    var ni = g("net_income"), e = g("eps_diluted"), sh = g("diluted_weighted_average_shares"), p = g("pretax_income"), t = g("income_tax_expense");
    if (ni === null || e === null || !(sh > 0) || Math.abs(ni / sh - e) > 2e-6) return false;
    if (p === null || t === null) return true;
    var S = p - Math.abs(t);
    return Math.abs(ni - S) > 0.25 * Math.abs(S);
  }

  var api = { VERSION: VERSION, SCHEMA: SCHEMA, SOURCE: SOURCE, MAP: MAP, DERIVED: DERIVED, scaleOf: scaleOf, netIncomeSuspect: netIncomeSuspect, doubleDeductionSuspect: doubleDeductionSuspect,
              mergePeriods: mergePeriods, toConsumerBundle: toConsumerBundle, nextReportDue: nextReportDue };
  if (isNode) module.exports = api;
  else {
    global.VUDiscover = global.VUDiscover || {};
    global.VUDiscover.FiscalFundamentals = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
