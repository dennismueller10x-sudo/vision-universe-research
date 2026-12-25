/* =========================================================================
   VISION UNIVERSE CORE — europe-plausibility.js

   PLAUSIBILITAET DER EUROPAEISCHEN GESCHAEFTSZAHLEN (25.12.2026)

   Beim Lesen der Geschaeftsberichte fielen Werte auf, die nicht stimmen
   koennen: CANCOM mit 27,9 Mio. EUR Umsatz bei 697 Mio. EUR Rohertrag
   (Bericht: 1.714,7 Mio.), Netfonds mit 92,3 Mrd. EUR Umsatz bei 122 Mio.
   EUR Bilanzsumme, einzelne Jahre um den Faktor 1000 daneben. Diese Datei
   prueft die Anzeige-Projektion (discover/data/europe/fundamentals/<id>.json,
   Schema vu-europe-fundamentals-1) mit allgemeinen Regeln. Verletzt ein Wert
   eine Regel, wird er zurueckgehalten und der Grund genannt. Kein Wert wird
   ersetzt, geschaetzt oder von Hand eingetragen; ein Einzelfall ohne Regel
   bleibt, wie Fiscal.ai ihn liefert.

   Angewendet vom Erzeuger (scripts/firecrawl/europe-fundamentals.mjs, beim
   Abruf und beim Reindex). Alle Leser (Fundamental, Aktienseite, Screener,
   Reports, Quant Europa) bekommen dadurch denselben Stand.

   REGELN (id -> was zurueckgehalten wird)
     UNIT_SCALE           Umsatz ueber dem 20-Fachen der Bilanzsumme und ueber 100 Mio.
                          -> alle Geschaeftszahlen des Titels (Einheiten vermischt)
     REVENUE_COMPONENTS   Rohertrag ueber dem Umsatz oder unter dem negativen Umsatz (Herstellungskosten ab 20 Mio.)
                          -> Umsatz des Jahres und der zwoelf Monate
     GROSS_PROFIT_SIGN    Rohertrag = Umsatz + Herstellungskosten -> nur der Rohertrag
     COSTS_ADDED          dazu ein operatives Ergebnis ueber diesem Rohertrag: die Quelle hat Kosten addiert statt
                          abgezogen, der Fehler laeuft bis zum Gewinn durch -> alle Ergebniszeilen
     RESULT_CONTRADICTION Gewinn und Gewinn je Aktie haben verschiedene Vorzeichen -> alle Ergebniszeilen
     OPERATING_ABOVE_REVENUE  operatives Ergebnis ueber dem 1,5-Fachen des Umsatzes (darunter: sonstige Ertraege; nicht bei Immobilien: Neubewertung)
                          -> operatives Ergebnis und EBITDA
     HISTORY_SCALE        Jahre, die um mindestens das 50-Fache aus der Reihe springen und in sie zurueckkehren
                          -> diese Jahre des Verlaufs
     SHARE_BASIS          Gewinn / Aktien weicht vom Gewinn je Aktie um mehr als das 1,6-Fache ab (mehrere Gattungen,
                          ADS-Zaehlung) -> Aktienzahl und Boersenwert; ueber dem Dreifachen auch alle Ergebniszeilen,
                          weil offen ist, welcher der drei Werte falsch ist
     EPS_ANNUAL           dieselbe Abweichung, aber die zwoelf Monate stimmen (MAPFRE 37 statt 0,37 EUR)
                          -> nur der Gewinn je Aktie des Geschaeftsjahres

   Negative Umsaetze bleiben stehen: Beteiligungsgesellschaften, Versicherer und Immobilienfirmen weisen Bewertungsverluste
   im Ertrag aus (Investor AB 2022, Grand City 2023).
   Ein Jahresabschluss aelter als zwei Jahre bleibt wie bisher ueber
   fundamentalStale (discover/engines/fundamentals.js#staleness) zurueckgehalten.

   UMD: Browser (globalThis.VUCore.EuropePlausibility), Node (require).
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUCore = root.VUCore || {};
  root.VUCore.EuropePlausibility = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var VERSION = "europe-plausibility-1.0.0";
  var LIMITS = Object.freeze({ assetsMultiple: 20, minScaleRevenue: 1e8, minCost: 2e7, operatingMultiple: 1.5, componentTolerance: 0.02, historyJump: 50, historyMin: 1e8, historyReturn: 5, shareRatio: 1.6, epsRatio: 3, epsRounding: 0.0101, minNetIncome: 1e6 });
  var TEXT = Object.freeze({
    UNIT_SCALE: "Der gemeldete Umsatz passt nicht zur Bilanzsumme; die Einheiten der Quelle sind vermischt.",
    REVENUE_COMPONENTS: "Der Umsatz der Quelle passt nicht zu Rohertrag und Herstellungskosten.",
    GROSS_PROFIT_SIGN: "Der Rohertrag der Quelle liegt über dem Umsatz.",
    OPERATING_ABOVE_REVENUE: "Das operative Ergebnis der Quelle liegt über dem Umsatz.",
    HISTORY_SCALE: "Einzelne Jahre der Quelle springen um mehr als das 50-Fache aus der Reihe.",
    COSTS_ADDED: "Die Quelle hat Kosten addiert statt abgezogen.",
    RESULT_CONTRADICTION: "Gewinn und Gewinn je Aktie der Quelle haben verschiedene Vorzeichen.",
    EPS_ANNUAL: "Der Gewinn je Aktie des Geschäftsjahres passt nicht zu Gewinn und Aktienzahl.",
    OFFICIAL_UNCLEAR: "Der amtliche Jahresbericht weist einen anderen Wert aus, der sich keiner Zeile eindeutig zuordnen lässt.",
    REPORT_DEVIATION: "Der Wert der Quelle weicht grob vom Geschäftsbericht des Unternehmens ab.",
    SHARE_BASIS: "Aktienzahl und Gewinn je Aktie der Quelle passen nicht zusammen, zum Beispiel wegen mehrerer Aktiengattungen."
  });
  var LABEL = Object.freeze({ all: "alle Geschäftszahlen", revenue: "Umsatz", gross_profit: "Rohertrag", operating_income: "operatives Ergebnis", ebitda: "EBITDA", eps_diluted: "Gewinn je Aktie", eps_annual: "Gewinn je Aktie des Geschäftsjahres", net_income: "Nettogewinn", result: "Ergebnis", shares: "Aktienzahl und Börsenwert" });
  var MARGIN_OF = { gross_profit: ["gross", "grossMargin"], operating_income: ["operating", "operatingMargin"] };
  var ALL_MARGINS = [["gross", "grossMargin"], ["operating", "operatingMargin"], ["net", "netMargin"], [null, "fcfMargin"]];

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function val(o, m) { return o && o[m] && isNum(o[m].v) ? o[m].v : null; }

  function median(rows) { var a = rows.map(function (x) { return x.v; }).sort(function (x, y) { return x - y; }); return a[Math.floor(a.length / 2)]; }

  /* Jahre, die aus der Reihe springen und zurueckkehren; oder, wenn das juengste Jahr schon als falsch gilt (latestBad),
     alle Jahre seit dem letzten grossen Sprung. */
  function brokenYears(track, latestBad) {
    var r = (track || []).filter(function (x) { return x && isNum(x.v) && x.v > 0; }), out = [], i = 1;
    var jump = function (a, b) { var k = b / a; return Math.max(a, b) >= LIMITS.historyMin && (k >= LIMITS.historyJump ? 1 : k <= 1 / LIMITS.historyJump ? -1 : 0); };
    while (i < r.length) {
      var d = jump(r[i - 1].v, r[i].v);
      if (!d) { i++; continue; }
      var j = i + 1;
      while (j < r.length && jump(r[j - 1].v, r[j].v) !== -d) j++;
      if (j < r.length) {
        var back = r[j].v / r[i - 1].v;
        /* Nur wenn die Reihe danach wieder auf dem alten Niveau steht; ein echter Aufstieg kehrt nicht zurueck. */
        if (back <= LIMITS.historyReturn && back >= 1 / LIMITS.historyReturn) {
          /* Welche Seite falsch ist, sagt das heutige Niveau: MEDICLIN stand 2005 bis 2018 in Tausend, nur 2013 richtig. */
          var now = median(r.slice(-3)), away = function (x) { return jump(x.v, now) !== 0; };
          if (away(r[i - 1]) && !away(r[i])) { for (var m = 0; m < r.length; m++) if (away(r[m])) out.push(r[m].fy); return out; }
          for (var k = i; k < j; k++) out.push(r[k].fy);
          i = j + 1; continue;
        }
      } else if (latestBad) { for (var n = i; n < r.length; n++) out.push(r[n].fy); }
      i++;
    }
    return out;
  }

  /** Befunde einer Projektion: [{rule, metrics, fy?}] - ohne etwas zu aendern. */
  function check(p) {
    var f = p && p.fundamentals, out = [];
    if (!f || f.available === false || !f.latest) return out;
    var a = f.latest.annual || {}, fy = f.latest.fiscalYear || f.latestFiscalYear || null, tracks = (f.journey && f.journey.tracks) || {};
    var add = function (rule, metrics, years) { var x = { rule: rule, metrics: metrics }; if (years) x.fy = years; out.push(x); };
    var R = val(a, "revenue"), gp = val(a, "gross_profit"), c = val(a, "cost_of_revenue"), op = val(a, "operating_income"), assets = val(a, "total_assets");
    if (R !== null && assets > 0 && R > LIMITS.minScaleRevenue && R > LIMITS.assetsMultiple * assets) { add("UNIT_SCALE", ["all"]); return out; }
    var revenueBad = false;
    if (R > 0 && gp !== null && c !== null && gp > R && Math.abs(gp - c - R) <= LIMITS.componentTolerance * R) {
      add("GROSS_PROFIT_SIGN", ["gross_profit"], [fy]);
      if (op !== null && op > gp) add("COSTS_ADDED", ["result", "eps_diluted"], [fy]);
    }
    else if (R > 0 && gp !== null && (gp > R * 1.001 || (c >= LIMITS.minCost && gp < -R))) { revenueBad = true; add("REVENUE_COMPONENTS", ["revenue"], [fy]); }
    var template = p.fetch && p.fetch.reportingTemplate;
    if (!revenueBad && R > 0 && op !== null && op > R * LIMITS.operatingMultiple && !out.some(function (x) { return x.rule === "COSTS_ADDED"; }) && template !== "Real Estate") add("OPERATING_ABOVE_REVENUE", ["operating_income", "ebitda"], [fy]);
    var jumps = brokenYears(tracks.revenue, revenueBad).filter(function (y) { return !(revenueBad && y === fy); });
    if (jumps.length) add("HISTORY_SCALE", ["revenue"], jumps);
    /* Aktienbasis: Gewinn / Aktien gegen Gewinn je Aktie; beide aus demselben Jahresabschluss. */
    var ni = val(a, "net_income"), eps = val(a, "eps_diluted"), sh = val(a, "diluted_weighted_average_shares");
    var v = f.valuation || {};
    if (v.marketCapReason === "IMPLAUSIBLE_SHARE_BASIS") { if (sh !== null || val(a, "shares_outstanding") !== null) add("SHARE_BASIS", ["shares", "eps_diluted"]); }
    else if (ni !== null && eps !== null && eps !== 0 && sh > 0 && Math.abs(ni) >= LIMITS.minNetIncome && Math.abs(ni / sh - eps) > LIMITS.epsRounding) {
      var k = ni / sh / eps;
      var off = k > LIMITS.epsRatio || k < 1 / LIMITS.shareRatio;
      var tn = val(f.latest.ttm, "net_income"), te = val(f.latest.ttm, "eps_diluted"), q = tn !== null && te ? tn / sh / te : null;
      var ttmOk = q !== null && (Math.abs(tn / sh - te) <= LIMITS.epsRounding || (q <= LIMITS.shareRatio && q >= 1 / LIMITS.shareRatio));
      if (k < 0) { if (!out.some(function (x) { return x.rule === "COSTS_ADDED"; })) add("RESULT_CONTRADICTION", ["result", "eps_diluted"], [fy]); }
      else if (off) add(ttmOk ? "EPS_ANNUAL" : "SHARE_BASIS", ttmOk ? ["eps_annual"] : ["shares", "result", "eps_diluted"], [fy]);
      else if (k > LIMITS.shareRatio) add("SHARE_BASIS", ["shares"], [fy]);
    }
    return out;
  }

  function drop(o, k) { if (o && Object.prototype.hasOwnProperty.call(o, k)) delete o[k]; }
  function clearMetric(p, key, status) {
    if (p.metrics && Object.prototype.hasOwnProperty.call(p.metrics, key) && p.metrics[key] !== null) { p.metrics[key] = null; if (p.metricStatus) p.metricStatus[key] = status; }
  }
  /* Saetze, Vergleiche und Kategorien, die auf der Kennzahl stehen, mit entfernen. */
  function dropEvidence(f, names) {
    var hit = function (e) { return !!e && names.indexOf(String(e.metric || "").replace(/_margin$/, "")) >= 0; };
    if (f.compare && Array.isArray(f.compare.rows)) f.compare.rows = f.compare.rows.filter(function (r) { return names.indexOf(r.metric) < 0 && !hit(r.evidence); });
    if (f.story && Array.isArray(f.story.statements)) f.story.statements = f.story.statements.filter(function (s) { return !hit(s.evidence); });
    if (f.health && Array.isArray(f.health.categories)) f.health.categories = f.health.categories.filter(function (x) { return !hit(x.evidence); });
    if (f.priceVsFundamentals) { if (names.indexOf("revenue") >= 0) drop(f.priceVsFundamentals, "revenueChange"); if (names.indexOf("eps_diluted") >= 0) drop(f.priceVsFundamentals, "epsChange"); }
  }

  /** Projektion pruefen und beanstandete Werte zurueckhalten (veraendert p). Rueckgabe: Zahl der neuen Befunde. Idempotent. */
  function apply(p) { return withhold(p, check(p)); }

  /** Befunde anwenden: eigene (check) oder die des Berichtsabgleichs (scripts/firecrawl/europe-official.mjs). */
  function withhold(p, found) {
    if (!found.length || !p.fundamentals || p.fundamentals.available === false) return 0;
    var f = p.fundamentals, g = p.geschaeftszahlen || {}, l = f.latest || {}, a = l.annual || {}, t = l.ttm || {}, d = l.derived || {}, tracks = (f.journey && f.journey.tracks) || {}, margins = tracks.margins || {};
    var fy = l.fiscalYear || f.latestFiscalYear || null, v = f.valuation;
    var inYears = function (list) { return function (r) { return !r || list.indexOf(r.fy) < 0; }; };
    var g0 = function (keys, statusKey) { keys.forEach(function (k) { if (g[k] !== undefined) g[k] = null; }); if (statusKey) g[statusKey] = "WITHHELD_IMPLAUSIBLE"; };
    found.forEach(function (x) {
      if (x.metrics[0] === "all") {
        p.fundamentals = f = { available: false, reason: "WITHHELD_IMPLAUSIBLE", message: TEXT.UNIT_SCALE + " Vision Universe zeigt sie deshalb nicht." };
        p.hook = null;
        p.geschaeftszahlen = g = { engineVersion: g.engineVersion || null, quelle: g.quelle || null, status: "WITHHELD_IMPLAUSIBLE", asOf: g.asOf || null, message: f.message };
        Object.keys(p.metrics || {}).forEach(function (k) { clearMetric(p, k, "WITHHELD_IMPLAUSIBLE"); });
        p.signals = { fundamentals: false };
        return;
      }
      var years = x.fy || [], latest = years.indexOf(fy) >= 0;
      if (x.metrics.indexOf("revenue") >= 0) {
        if (Array.isArray(tracks.revenue)) tracks.revenue = tracks.revenue.filter(inYears(years));
        ALL_MARGINS.forEach(function (m) { if (m[0] && Array.isArray(margins[m[0]])) margins[m[0]] = margins[m[0]].filter(inYears(years)); });
        /* Wachstum, Saetze und Vergleiche ueber einen der Jahre hinweg. */
        if (latest) dropEvidence(f, ["revenue"]);
        var spans = function (e) { return !!e && /^(revenue|.*_margin)$/.test(String(e.metric || "")) && [e.periodStart, e.periodEnd].some(function (q) { return q && years.indexOf(q.fy) >= 0; }); };
        if (f.compare && Array.isArray(f.compare.rows)) f.compare.rows = f.compare.rows.filter(function (r) { return !spans(r.evidence); });
        if (f.story && Array.isArray(f.story.statements)) f.story.statements = f.story.statements.filter(function (s) { return !spans(s.evidence); });
        if (f.health && Array.isArray(f.health.categories)) f.health.categories = f.health.categories.filter(function (c) { return !spans(c.evidence); });
        if (p.hook && (spans({ metric: p.hook.metric, periodStart: { fy: p.hook.from }, periodEnd: { fy: p.hook.to } }) || (latest && /revenue|margin/.test(p.hook.metric || "")))) p.hook = null;
        if (f.priceVsFundamentals && spans((f.priceVsFundamentals.revenueChange || {}).evidence)) drop(f.priceVsFundamentals, "revenueChange");
        if (years.indexOf(fy - 3) >= 0) clearMetric(p, "f_revenueGrowth3y", "WITHHELD_IMPLAUSIBLE");
        if (years.indexOf(fy - 3) >= 0) clearMetric(p, "f_marginExpansion3y", "WITHHELD_IMPLAUSIBLE");
        if (years.indexOf(fy - 10) >= 0) clearMetric(p, "f_revenueGrowth10y", "WITHHELD_IMPLAUSIBLE");
        if (latest) {
          drop(a, "revenue"); drop(t, "revenue"); drop(a, "gross_profit"); drop(t, "gross_profit");
          ALL_MARGINS.forEach(function (m) { drop(d, m[1]); });
          ["f_revenue", "f_revenueGrowth3y", "f_revenueGrowth10y", "f_revenueGrowthTTM", "f_netMargin", "f_fcfMargin", "f_marginExpansion3y", "f_ps"].forEach(function (k) { clearMetric(p, k, "WITHHELD_IMPLAUSIBLE"); });
          if (v) drop(v, "ps");
          g0(["umsatzTTM", "umsatzWachstum", "marge"], "umsatzStatus");
        }
      }
      ["gross_profit", "operating_income"].forEach(function (m) {
        if (x.metrics.indexOf(m) < 0) return;
        drop(a, m); drop(t, m); drop(d, MARGIN_OF[m][1]);
        if (Array.isArray(margins[MARGIN_OF[m][0]])) margins[MARGIN_OF[m][0]] = margins[MARGIN_OF[m][0]].filter(inYears(years));
        dropEvidence(f, [m]);
        if (p.hook && String(p.hook.metric || "").indexOf(m) === 0) p.hook = null;
        if (m === "operating_income") clearMetric(p, "f_marginExpansion3y", "WITHHELD_IMPLAUSIBLE");
      });
      if (x.metrics.indexOf("ebitda") >= 0) { drop(a, "ebitda"); drop(t, "ebitda"); }
      /* Nur der Nettogewinn und der Gewinn je Aktie, der auf ihm steht (operatives Ergebnis und Steuern bleiben). */
      if (x.metrics.indexOf("net_income") >= 0) {
        ["net_income", "eps_diluted"].forEach(function (m) { drop(a, m); drop(t, m); if (Array.isArray(tracks[m])) tracks[m] = tracks[m].filter(inYears(years)); });
        ["netMargin", "roe"].forEach(function (m) { drop(d, m); });
        if (Array.isArray(margins.net)) margins.net = margins.net.filter(inYears(years));
        dropEvidence(f, ["net_income", "eps_diluted", "net", "roe"]);
        if (f.priceVsFundamentals) drop(f.priceVsFundamentals, "netIncomeChange");
        if (p.hook && /net|eps|roe/.test(p.hook.metric || "")) p.hook = null;
        ["f_netMargin", "f_roe", "f_pe"].forEach(function (k) { clearMetric(p, k, "WITHHELD_IMPLAUSIBLE"); });
        if (v) { drop(v, "pe"); drop(v, "relative"); v.peReason = "WITHHELD_IMPLAUSIBLE"; v.available = !!(v.marketCap || v.ps || v.fcfYield); }
        g0(["gewinnTTM", "gewinnWachstum", "marge", "gewinnJeAktie", "kgv"], "gewinnStatus"); if (g.kgvStatus !== undefined) g.kgvStatus = "WITHHELD_IMPLAUSIBLE";
      }
      if (x.metrics.indexOf("result") >= 0) {
        ["operating_income", "ebitda", "pretax_income", "income_tax_expense", "net_income"].forEach(function (m) { drop(a, m); drop(t, m); });
        ["operatingMargin", "netMargin", "roe"].forEach(function (m) { drop(d, m); });
        if (Array.isArray(tracks.net_income)) tracks.net_income = tracks.net_income.filter(inYears(years));
        ["operating", "net"].forEach(function (m) { if (Array.isArray(margins[m])) margins[m] = margins[m].filter(inYears(years)); });
        dropEvidence(f, ["net_income", "operating_income", "net", "operating", "roe"]);
        if (p.hook && /net|operating|eps|roe/.test(p.hook.metric || "")) p.hook = null;
        ["f_netMargin", "f_marginExpansion3y", "f_roe"].forEach(function (k) { clearMetric(p, k, "WITHHELD_IMPLAUSIBLE"); });
        g0(["gewinnTTM", "gewinnWachstum", "marge"], "gewinnStatus");
      }
      if (x.metrics.indexOf("shares") >= 0) {
        ["shares_outstanding", "diluted_weighted_average_shares"].forEach(function (m) { drop(a, m); drop(t, m); });
        /* Der ganze Verlauf: sonst gaelte die Zahl des Vorjahres als Ersatz (core/europe-fundamentals.js#shareBasis). */
        if (Array.isArray(tracks.shares)) tracks.shares = [];
        if (v) { ["marketCap", "ps", "fcfYield"].forEach(function (k) { drop(v, k); }); v.marketCapReason = "IMPLAUSIBLE_SHARE_BASIS"; v.available = !!v.pe; }
        ["f_ps", "f_fcfYield"].forEach(function (k) { clearMetric(p, k, "WITHHELD_IMPLAUSIBLE"); });
        if (g.dividendenRendite !== undefined && g.dividendenRendite !== null) { g.dividendenRendite = null; g.dividendenRenditeStatus = "IMPLAUSIBLE_SHARE_BASIS"; }
      }
      if (x.metrics.indexOf("eps_annual") >= 0) {
        drop(a, "eps_diluted");
        if (Array.isArray(tracks.eps_diluted)) tracks.eps_diluted = tracks.eps_diluted.filter(inYears(years));
        dropEvidence(f, ["eps_diluted"]);
        if (v && v.pe && v.pe.basis === "FY") { drop(v, "pe"); drop(v, "relative"); v.peReason = "EPS_BASIS_UNCLEAR"; clearMetric(p, "f_pe", "WITHHELD_IMPLAUSIBLE"); g0(["gewinnJeAktie", "kgv"]); g.kgvStatus = "EPS_BASIS_UNCLEAR"; }
      }
      if (x.metrics.indexOf("eps_diluted") >= 0) {
        var peWhy = x.metrics.indexOf("shares") >= 0 ? "IMPLAUSIBLE_SHARE_BASIS" : "EPS_BASIS_UNCLEAR";
        drop(a, "eps_diluted"); drop(t, "eps_diluted");
        if (Array.isArray(tracks.eps_diluted)) tracks.eps_diluted = years.length ? tracks.eps_diluted.filter(inYears(years)) : [];
        dropEvidence(f, ["eps_diluted"]);
        if (v) { drop(v, "pe"); drop(v, "relative"); v.peReason = peWhy; v.available = !!(v.marketCap || v.ps || v.fcfYield); }
        clearMetric(p, "f_pe", "WITHHELD_IMPLAUSIBLE");
        g0(["gewinnJeAktie", "kgv"]); if (g.kgvStatus !== undefined) g.kgvStatus = peWhy;
      }
    });
    var prev = p.plausibility && Array.isArray(p.plausibility.withheld) ? p.plausibility.withheld : [];
    p.plausibility = { version: VERSION, withheld: prev.concat(found.map(function (x) { return Object.assign({}, x, { text: TEXT[x.rule] }); })) };
    return found.length;
  }

  /* Amtliche Korrekturen des juengsten Geschaeftsjahres (p.official, scripts/firecrawl/europe-official.mjs). */
  var OFFICIAL_LABEL = { total_assets: "Bilanzsumme", stockholders_equity: "Eigenkapital", operating_cash_flow: "Operativer Cashflow" };
  function officialNote(p) {
    var o = p && p.official, fy = p && p.fundamentals && p.fundamentals.latestFiscalYear, c = o && Array.isArray(o.corrections) ? o.corrections.filter(function (x) { return x.fy === fy; }) : [];
    if (!c.length) return [];
    var names = c.map(function (x, i) { var n = LABEL[x.metric] || OFFICIAL_LABEL[x.metric] || x.metric; return i ? n : n.charAt(0).toUpperCase() + n.slice(1); });
    var d = /^\d{4}-\d{2}-\d{2}/.test(String(o.filed)) ? " vom " + o.filed.slice(8, 10) + "." + o.filed.slice(5, 7) + "." + o.filed.slice(0, 4) : "";
    return [names.join(", ") + " " + fy + " aus dem amtlichen Jahresbericht" + d + "; die Quelle wich davon ab oder führte keinen Wert."];
  }

  /** Ein Satz je Befund fuer die Anzeige: „Umsatz 2025 zurückgehalten: …“. */
  function notes(p) {
    var w = p && p.plausibility && Array.isArray(p.plausibility.withheld) ? p.plausibility.withheld : [];
    return officialNote(p).concat(w.map(function (x) {
      var what = x.metrics.filter(function (m) { return LABEL[m]; }).map(function (m) { return LABEL[m]; }).join(", ");
      var y = x.fy || [], years = y.length > 3 ? y[0] + " bis " + y[y.length - 1] + " (" + y.length + " Jahre)" : y.join(", ");
      return what.charAt(0).toUpperCase() + what.slice(1) + (years ? " " + years : "") + " zurückgehalten: " + (x.text || TEXT[x.rule] || "Wert nicht plausibel.");
    }));
  }

  return Object.freeze({ VERSION: VERSION, LIMITS: LIMITS, TEXT: TEXT, check: check, apply: apply, withhold: withhold, notes: notes, brokenYears: brokenYears });
});
