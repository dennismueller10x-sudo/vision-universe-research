/* =========================================================================
   VISION UNIVERSE CORE — europe-official-check.js

   ABGLEICH DER EUROPAEISCHEN GESCHAEFTSZAHLEN MIT DEN AMTLICHEN JAHRESBERICHTEN
   (25.12.2026, Owner: alle Europa-Geschaeftszahlen komplett pruefen und korrigieren)

   Vergleicht die Anbieterzahlen eines Titels (discover/data/europe/fundamentals/
   <id>.json) mit den Fakten seines amtlichen Konzernabschlusses (iXBRL/ESEF,
   discover/data/europe-esef/official-facts.json, Erzeuger
   scripts/official-filings/europe-official-facts.mjs). Reine Rechnung: diese
   Datei aendert nichts; angewendet wird das Ergebnis von
   scripts/firecrawl/europe-official.mjs.

   VERGLEICHBAR ist nur gleiche Periode (Geschaeftsjahresende hoechstens sieben
   Tage auseinander: 52-Wochen-Jahre) und gleiche Berichtswaehrung.

   ERGEBNIS JE KENNZAHL UND GESCHAEFTSJAHR
     MATCH       Abweichung hoechstens TOLERANCE (1 %; Gewinn je Aktie zusaetzlich 1,5 Cent): Rundung (Berichte
                 taggen in Tausend oder Millionen) und kleine Umgliederungen im Folgejahr.
     DEFINITION  der Anbieterwert entspricht einer anderen belegten Zeile desselben Berichts (READINGS) oder die Kennzahl
                 ist in der Branche nicht einheitlich definiert (Ertraege von Banken und Versicherern): kein Fehler,
                 Kennzeichnung mit dem amtlichen Wert.
     CORRECT     klare Abweichung, und das amtliche Faktum ist eindeutig: der amtliche Wert gilt.
     FILL        der Anbieter fuehrt keinen Wert (oder er war als unplausibel zurueckgehalten): der amtliche Wert gilt.
     WITHHOLD    klare Abweichung, aber der Bericht belegt keinen eindeutigen Ersatz: Anbieterwert zurueckhalten.
     (nichts)    der Bericht fuehrt die Kennzahl nicht: ungeprueft.

   EINDEUTIG heisst: Standardkonzept der IFRS-Taxonomie, ohne Dimension (Konzernsumme), LEI des Emittenten, eine
   Waehrung, ein Zeitraum von zwoelf Monaten, alle Nennungen im Bericht innerhalb ihrer Rundung gleich (Leser).

   UMD: Browser (globalThis.VUCore.EuropeOfficialCheck), Node (require).
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUCore = root.VUCore || {};
  root.VUCore.EuropeOfficialCheck = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var VERSION = "europe-official-check-1.1.0";
  var TOLERANCE = Object.freeze({ relative: 0.01, eps: 0.0151, periodDays: 7, operating: 0.1, operatingToRevenue: 0.02, capitalCoupons: 0.12 });
  var METRICS = ["revenue", "operating_income", "net_income", "eps_diluted", "total_assets", "stockholders_equity", "operating_cash_flow"];
  var FINANCE = { Financials: 1, Insurance: 1, "Capital Markets": 1, Bank: 1, Banks: 1 };
  /* Andere belegte Zeilen desselben Berichts. */
  var READINGS = Object.freeze({
    OTHER_INCOME: "enthält sonstige Erträge",
    CONTRACTS_ONLY: "nur Erlöse aus Verträgen mit Kunden",
    TOTAL_INCOME: "Gesamterträge",
    NET_REVENUE: "nach Abzug durchgeleiteter Kosten",
    BEFORE_REVALUATION: "ohne Bewertungsergebnis der Immobilien",
    CONTINUING: "nur fortgeführte Geschäfte",
    COMMON_ONLY: "nur Stammaktionäre, nach Hybrid- oder Vorzugsausschüttungen",
    BASIC: "unverwässert",
    BEFORE_TAX: "vor Steuern und Zinsen",
    OTHER_LINE: "andere ausgewiesene Zeile des Berichts",
    OPERATING_SCOPE: "andere Abgrenzung des operativen Ergebnisses",
    RESTATED: "Vorjahr im Folgebericht angepasst",
    SHARE_BASIS: "auf die heutige Aktienzahl umgerechnet",
    SECTOR: "in dieser Branche nicht einheitlich definiert"
  });
  var LABEL = Object.freeze({ revenue: "Umsatz", operating_income: "Operatives Ergebnis", net_income: "Nettogewinn", eps_diluted: "Gewinn je Aktie", total_assets: "Bilanzsumme", stockholders_equity: "Eigenkapital", operating_cash_flow: "Operativer Cashflow" });

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function near(metric, a, b) {
    if (!isNum(a) || !isNum(b)) return false;
    var d = Math.abs(a - b);
    return d <= TOLERANCE.relative * Math.abs(b) || (metric === "eps_diluted" && d <= TOLERANCE.eps);
  }
  function first(facts, names) { for (var i = 0; i < names.length; i++) if (isNum(facts[names[i]])) return { v: facts[names[i]], tag: names[i] }; return null; }
  function sum(facts, names) { var s = 0; for (var i = 0; i < names.length; i++) { if (!isNum(facts[names[i]])) return null; s += facts[names[i]]; } return s; }

  /* Andere ausgewiesene Zeilen des Berichts, die eine Kennzahl meinen koennen (auch emittenteneigene Namen). */
  var LINES = {
    revenue: [/Revenue|Sales|Turnover|TotalIncome|OperatingIncome|NetIncome|Excise/i, /Profit|Loss|Cost|Before|Interest|IncomeTax|Commission|Other(?!.*Revenue)|CashFlow|Receipts|(?<!Tax)Expense(?!.*Income)/i],
    operating_income: [/Operat|Ebit|Recurring|Underlying|Adjusted|BeforeInterest|BeforeFinanc|TradingProfit/i, /Revenue|Sales|BeforeTax|BeforeIncomeTax|Ebitda|Depreciation|CashFlow|OtherOperating|Expense|Discontinued/i],
    net_income: [/Profit|Income|Result|Earning/i, /BeforeTax|Before|Operat|Gross|Interest|Revenue|Ebit|Financ|Other|Sales|Discontinued|Total(?!.*Profit)|Fee|Net(?!Income|Profit|Result)/i],
    stockholders_equity: [/Equity|Shareholder/i, /^(?!.*Including).*(Other(?!.*Total)|Instrument)|Liabilit/i]
  };
  /* Bestandteile des Eigenkapitals, die nicht den Stammaktionaeren zustehen. */
  var SENIOR = /Hybrid|Perpetual|OtherEquityI|Tier1|AdditionalTier|CapitalNotes|Subordinated|PreferenceShare|PreferredS|EquityInstruments/i;
  function echo(metric, provider, x) {
    var L = LINES[metric], other = x.other || {}; if (!L) return null;
    for (var n in other) { var name = n.replace(/ContinuingAndDiscontinuedOperations|ContinuingOperations|ContinuingActivities/g, ""); if (L[0].test(name) && !L[1].test(name) && near(metric, provider, other[n])) return n; }
    return null;
  }

  /* Amtlicher Wert und die anderen Lesarten einer Kennzahl. x: Fakten des Jahres. */
  function official(metric, x, template, continuing) {
    var none = { main: null, readings: [], certain: false };
    var alt = [], add = function (reading, v) { if (isNum(v)) alt.push({ reading: reading, v: v }); };
    if (metric === "revenue") {
      var r = first(x, ["Revenue"]), contracts = x.RevenueFromContractsWithCustomers;
      if (r) {
        var other = ["OtherIncome", "OtherOperatingIncome", "OtherRevenue"], own = ["CapitalisedDevelopmentExpenditure", "WorkPerformedByEntityAndCapitalised", "OtherWorkPerformedByEntityAndCapitalised"],
          stock = ["ChangesInInventoriesOfFinishedGoodsAndWorkInProgress", "IncreaseDecreaseInInventoriesOfFinishedGoodsAndWorkInProgress"], none1 = [[]];
        var opt = function (list) { return none1.concat(list.filter(function (n) { return isNum(x[n]); }).map(function (n) { return [n]; })); };
        opt(other).forEach(function (o) { opt(own).forEach(function (w) { opt(stock).forEach(function (s) {
          var names = ["Revenue"].concat(o, w, s); if (names.length > 1) add("OTHER_INCOME", sum(x, names));
        }); }); });
        add("CONTRACTS_ONLY", contracts);
        /* Zahlungsdienstleister weisen den Umsatz nach durchgeleiteten Gebuehren aus (Adyen: Net revenue). */
        add("NET_REVENUE", x.GrossProfit);
      }
      add("TOTAL_INCOME", x.RevenueAndOperatingIncome); add("TOTAL_INCOME", x.InsuranceRevenue);
      if (FINANCE[template]) return { main: r, readings: alt, certain: false, sector: true };
      if (r) return { main: r, readings: alt, certain: true };
      return isNum(contracts) ? { main: { v: contracts, tag: "RevenueFromContractsWithCustomers" }, readings: alt, certain: false } : none;
    }
    if (metric === "operating_income") { var o1 = first(x, ["ProfitLossFromOperatingActivities"]); if (o1 && isNum(x.GainsLossesOnFairValueAdjustmentInvestmentProperty)) add("BEFORE_REVALUATION", o1.v - x.GainsLossesOnFairValueAdjustmentInvestmentProperty); return o1 ? { main: o1, readings: alt, certain: !FINANCE[template], sector: !!FINANCE[template] } : none; }
    if (metric === "net_income") {
      var minor = x.ProfitLossAttributableToNoncontrollingInterests, nci = x.NoncontrollingInterests;
      var n = first(x, ["ProfitLossAttributableToOwnersOfParent"]) || (!minor && !nci ? first(x, ["ProfitLoss"]) : null);
      if (!n) return isNum(x.ProfitLoss) ? { main: { v: x.ProfitLoss, tag: "ProfitLoss" }, readings: [], certain: false } : none;
      add("COMMON_ONLY", x.ProfitLossAttributableToOrdinaryEquityHoldersOfParentEntity);
      add("CONTINUING", x.ProfitLossFromContinuingOperationsAttributableToOwnersOfParent);
      if (isNum(x.ProfitLossFromDiscontinuedOperations) && x.ProfitLossFromDiscontinuedOperations !== 0) { add("CONTINUING", n.v - x.ProfitLossFromDiscontinuedOperations); add("CONTINUING", x.ProfitLossFromContinuingOperations); }
      return { main: n, readings: alt, certain: true };
    }
    if (metric === "eps_diluted") {
      /* Fuehrt die Projektion den Gewinn der fortgefuehrten Geschaefte (fiscal-fundamentals-1.2.0), gehoert dazu derselbe Gewinn je Aktie. */
      var cont = first(x, ["DilutedEarningsLossPerShareFromContinuingOperations", "BasicEarningsLossPerShareFromContinuingOperations"]);
      var e = first(x, ["DilutedEarningsLossPerShare", "BasicAndDilutedEarningsLossPerShare", "BasicEarningsLossPerShare"]);
      if (continuing) return cont ? { main: cont, readings: [], certain: true } : none;
      if (!e) return none;
      add("CONTINUING", x.DilutedEarningsLossPerShareFromContinuingOperations); add("CONTINUING", x.BasicEarningsLossPerShareFromContinuingOperations); add("BASIC", x.BasicEarningsLossPerShare);
      return { main: e, readings: alt, certain: true };
    }
    if (metric === "total_assets") { var a = first(x, ["Assets"]); return a ? { main: a, readings: [], certain: true } : none; }
    if (metric === "stockholders_equity") {
      var q = first(x, ["EquityAttributableToOwnersOfParent"]) || (!x.NoncontrollingInterests ? first(x, ["Equity"]) : null), derived = !q;
      if (!q && isNum(x.Equity) && isNum(x.NoncontrollingInterests)) q = { v: x.Equity - x.NoncontrollingInterests, tag: "Equity minus NoncontrollingInterests" };
      if (!q) return none;
      for (var s1 in x.other || {}) if (SENIOR.test(s1)) add("COMMON_ONLY", q.v - Math.abs(x.other[s1]));
      /* Selbst gerechnet (Eigenkapital minus Minderheiten) statt ausgewiesen: bestaetigt; widerlegt
         nur einen Wert ueber dem gesamten Eigenkapital oder mehr als ein Viertel darunter (Hybridkapital ist sonst moeglich). */
      return { main: q, readings: alt, certain: true, derived: derived, max: x.Equity };
    }
    var c = first(x, ["CashFlowsFromUsedInOperatingActivities"]);
    if (!c) return none;
    add("CONTINUING", x.CashFlowsFromUsedInOperatingActivitiesContinuingOperations); add("BEFORE_TAX", x.CashFlowsFromUsedInOperations);
    return { main: c, readings: alt, certain: true };
  }

  /** Eine Kennzahl eines Jahres. year: { facts, other? }; ctx: { template, shares, continuing }. */
  function compare(metric, provider, year, ctx) {
    ctx = ctx || {};
    var facts = Object.assign({}, year.facts, { other: year.other || {} });
    var o = official(metric, facts, ctx.template, ctx.continuing);
    if (!o.main) return null;
    var out = { metric: metric, provider: isNum(provider) ? provider : null, official: o.main.v, tag: "ifrs-full:" + o.main.tag };
    var as = function (reading, line) { out.status = "DEFINITION"; out.reading = reading; if (line) out.line = line; return out; };
    if (!isNum(provider)) { if (!o.certain) return null; out.status = "FILL"; return out; }
    if (near(metric, provider, o.main.v)) { out.status = "MATCH"; return out; }
    for (var i = 0; i < o.readings.length; i++) if (near(metric, provider, o.readings[i].v)) return as(o.readings[i].reading);
    /* Projektregel (fiscal-fundamentals ab 1.2.0): gefuehrt wird der Gewinn der fortgefuehrten Geschaefte. Hat der Bericht wesentliche
       aufgegebene Bereiche (mehr als 10 % des Gewinns), ist deshalb dieser Wert der Massstab, nicht der Gesamtgewinn. */
    var disc = facts.ProfitLossFromDiscontinuedOperations, owners = facts.ProfitLossFromContinuingOperationsAttributableToOwnersOfParent;
    if (metric === "net_income" && ctx.continuingRule && isNum(disc) && Math.abs(disc) > 0.1 * Math.abs(o.main.v)) {
      var minority = facts.ProfitLossAttributableToNoncontrollingInterests, epsC = first(facts, ["DilutedEarningsLossPerShareFromContinuingOperations", "BasicEarningsLossPerShareFromContinuingOperations"]);
      if (epsC && ctx.shares > 0 && Math.abs(provider / ctx.shares - epsC.v) <= Math.max(0.0051, 0.01 * Math.abs(epsC.v))) return as("CONTINUING");
      if (isNum(owners) || !minority) {
        out.official = isNum(owners) ? owners : o.main.v - disc; out.tag = "ifrs-full:" + (isNum(owners) ? "ProfitLossFromContinuingOperationsAttributableToOwnersOfParent" : isNum(facts.ProfitLossFromContinuingOperations) ? "ProfitLossFromContinuingOperations" : o.main.tag + " minus ProfitLossFromDiscontinuedOperations");
        out.basis = "CONTINUING"; out.status = "CORRECT"; return out;
      }
    }
    if (o.sector) return as("SECTOR");
    if (o.derived && provider <= 1.01 * o.max && provider >= 0.75 * o.main.v) return null;
    var line = echo(metric, provider, facts);
    if (line) return as(/Continuing/.test(line) ? "CONTINUING" : "OTHER_LINE", line);
    /* Gewinn nach Hybrid- oder Vorzugsausschuettung: passt zum amtlichen Gewinn je Aktie, also kein Fehler. */
    if (metric === "net_income" && ctx.shares > 0) {
      var list = [first(facts, ["BasicEarningsLossPerShare", "BasicAndDilutedEarningsLossPerShare"]), first(facts, ["DilutedEarningsLossPerShare"])];
      if (list.some(function (q) { return q && q.v !== 0 && Math.abs(provider / ctx.shares - q.v) <= Math.max(Math.abs(q.v) >= 0.2 ? 0.0051 : 0.0005, 0.01 * Math.abs(q.v)); })) return as("COMMON_ONLY");
    }
    /* Banken und Versicherer: Gewinn nach Ausschuettungen auf Zusatzkapital (AT1/RT1). Der Bericht weist die Zeile oft nur im Anhang
       aus; ein bis zu TOLERANCE.capitalCoupons kleinerer Anbieterwert widerlegt deshalb nichts und bleibt gekennzeichnet. */
    if (metric === "net_income" && FINANCE[ctx.template] && o.main.v > 0 && provider < o.main.v && provider >= (1 - TOLERANCE.capitalCoupons) * o.main.v) return as("COMMON_ONLY");
    /* Operatives Ergebnis: IFRS definierte die Zeile bis zum Geschaeftsjahr 2026 nicht (erst IFRS 18). Anbieter und Bericht
       grenzen Beteiligungsergebnis und Sondereffekte verschieden ab. Als Fehler gilt nur eine grobe Abweichung. */
    if (metric === "operating_income") {
      var d = Math.abs(provider - o.main.v), R = isNum(facts.Revenue) ? Math.abs(facts.Revenue) : null;
      if (d <= TOLERANCE.operating * Math.abs(o.main.v) || (R && d <= TOLERANCE.operatingToRevenue * R)) return as("OPERATING_SCOPE");
    }
    out.status = o.certain ? "CORRECT" : "WITHHOLD";
    return out;
  }

  /** Ganze Projektion gegen den gespeicherten Bericht. entry: Titel aus official-facts.json; exception: Eintrag der Ausnahmeliste.
   *  Rueckgabe { status, source..., fiscalYearEnd, results: [{metric, fy, end, status, ...}] } - reine Rechnung. */
  function checkRecord(p, entry, exception) {
    var pkg = entry && entry.package, f = p && p.fundamentals;
    if (!pkg) return { status: "NO_REPORT" };
    if (!f || f.available === false || !f.latest) return { status: "NO_PROVIDER_DATA" };
    var base = { source: pkg.source, url: pkg.url, page: pkg.page || null, filed: pkg.filed || null, sha256: pkg.sha256 };
    var with_ = function (status, more) { return Object.assign({ status: status }, base, more || {}); };
    if (exception) return with_("OTHER_STATEMENT", { reason: exception.reason });
    var currency = p.fetch && p.fetch.currency;
    if (currency && currency !== pkg.currency) return with_("OTHER_CURRENCY", { currency: pkg.currency });
    var a = f.latest.annual || {}, tracks = (f.journey && f.journey.tracks) || {}, margins = tracks.margins || {};
    var any = a.total_assets || a.stockholders_equity || a.net_income || a.revenue || a.operating_cash_flow, fy = f.latest.fiscalYear || f.latestFiscalYear;
    var close = function (x, y) { return !!x && !!y && Math.abs(Date.parse(x) - Date.parse(y)) <= TOLERANCE.periodDays * 864e5; };
    var ends = Object.keys(pkg.years).sort().reverse(), latest = any && ends.filter(function (e) { return close(e, any.end); })[0];
    if (!latest) return with_("OTHER_PERIOD", { providerEnd: any ? any.end : null, reportEnd: ends[0] || null });
    var template = p.fetch && p.fetch.reportingTemplate, results = [], rule = !/-1\.[01]\.0$/.test(String((p.fetch && p.fetch.mapping) || "-1.0.0"));
    var isCont = function (m) { return m === "eps_diluted" && !!c0.net_income && (c0.net_income.reading === "CONTINUING" || c0.net_income.basis === "CONTINUING"); };
    var at = function (list, end) { return (list || []).filter(function (r) { return close(r.end, end); })[0] || null; };
    var y0 = pkg.years[latest], c0 = {}, prior = ends.filter(function (e) { return e < latest; })[0];
    METRICS.forEach(function (m) {
      var v = a[m] && isNum(a[m].v) ? a[m].v : null;
      var r = compare(m, v, y0, { template: template, shares: a.diluted_weighted_average_shares && a.diluted_weighted_average_shares.v, continuingRule: rule, continuing: isCont(m) });
      if (r) { r.fy = fy; r.end = any.end; c0[m] = r; results.push(r); }
    });
    if (prior) METRICS.forEach(function (m) {
      var row = m === "operating_income" ? null : at(tracks[m], prior);
      if (m === "operating_income") { var om = at(margins.operating, prior), rv = at(tracks.revenue, prior); if (om && rv) row = { fy: om.fy, end: om.end, v: om.v * rv.v }; }
      if (!row || !c0[m]) return;
      var sh = at(tracks.shares, prior);
      var r = compare(m, row.v, pkg.years[prior], { template: template, shares: sh && sh.v, continuingRule: rule, continuing: isCont(m) });
      if (!r) return;
      r.fy = row.fy; r.end = row.end; r.prior = true;
      /* Vorjahr: stimmt das juengste Jahr, ist eine Abweichung die im Folgebericht angepasste Vorjahresspalte (Verkauf eines
         Bereichs, neue Regel) und kein Fehler des Anbieters. */
      if ((r.status === "CORRECT" || r.status === "WITHHOLD") && c0[m].status !== "CORRECT") { r.status = "DEFINITION"; r.reading = c0[m].status === "DEFINITION" ? c0[m].reading : "RESTATED"; }
      results.push(r);
    });
    /* Aktiensplit oder Gratisaktien nach dem Bericht: der Anbieter rechnet den Gewinn je Aktie auf die heutige Aktienzahl um.
       Erkennbar am gleichen Faktor in beiden Jahren, waehrend der Gewinn selbst stimmt. */
    var e = results.filter(function (r) { return r.metric === "eps_diluted" && r.status === "CORRECT"; }), ni = c0.net_income;
    if (e.length && ni && ni.status !== "CORRECT" && ni.status !== "WITHHOLD") {
      var k = e.map(function (r) { return r.provider ? r.official / r.provider : 0; });
      if (e.length === 2 && k[0] > 0 && Math.abs(k[1] / k[0] - 1) <= 0.012 && Math.abs(k[0] - 1) > 0.02) e.forEach(function (r) { r.status = "DEFINITION"; r.reading = "SHARE_BASIS"; });
    }
    return with_("CHECKED", { fiscalYearEnd: any.end, results: results });
  }

  return Object.freeze({ VERSION: VERSION, TOLERANCE: TOLERANCE, METRICS: METRICS, READINGS: READINGS, LABEL: LABEL, official: official, compare: compare, checkRecord: checkRecord, near: near });
});
