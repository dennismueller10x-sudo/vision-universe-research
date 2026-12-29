/* =========================================================================
   VISION UNIVERSE QUANT — app/stock-europe-source.js
   Quelle der Aktienseite (app/page-stock.js) für europäische Titel
   (#/aktie/<securityId>, z. B. #/aktie/ref_SAP_DE_XETR).

   Owner 22.12.2026: eine europäische Aktie wird behandelt wie eine neue
   US-Aktie – dieselbe Seite, dieselben Karten, kein eigenes Design. Diese
   Datei zeichnet nichts. Sie liest die veröffentlichten Europa-Dateien und
   gibt sie in der Form zurück, die die Aktienseite für US-Aktien bekommt:

     quant/data/product/europe-quant-v1.json   Faktoren, Quant Score, Kurs
                                               (scripts/quant/build-europe-quant.mjs)
     discover/data/europe/classification.json  Branche und Sektor (SIC wie US)
     discover/data/europe/series-long/<id>.json Tagesschlüsse für den Kurschart

   Kein Wert wird hier gerechnet: Faktorwerte, Positionen, Stufen und der
   Quant Score kommen fertig aus dem Erzeuger. Was die Europa-Dateien nicht
   führen (Setup, Anlagestil, Historie, Radar, Revisionen), bleibt leer –
   so, wie die Aktienseite es bei jeder US-Aktie ohne diese Daten zeigt.
   ========================================================================= */
(function (global) {
  "use strict";
  var FILE = "/quant/data/product/europe-quant-v1.json";
  var CLASS = "/discover/data/europe/classification.json";
  /* Gewicht, Formel, Zeitraum und Richtung je Kennzahl: dieselbe veröffentlichte Methodik wie bei den US-Aktien (quant-v2). */
  var METHOD = "/quant/methodology/quant-v2.json";
  var EU_ID = /^ref_[A-Z0-9_]+_[A-Z0-9]{4}$/;
  var FY_LABEL = "Geschäftsjahr statt letzte zwölf Monate";
  /* Wortgleich mit der Rangliste (page-ranking.js), Test EQ-12. */
  var ASSUMPTION = "Annahme: Geschäftszahlen gelten 60 Tage nach Quartalsende bzw. 120 Tage nach Geschäftsjahresende als veröffentlicht; nennt der Datenanbieter für ein Geschäftsjahr ein Veröffentlichungsdatum, gilt dieses. Fehlt ein Wert der letzten zwölf Monate, rechnet Quant mit dem letzten veröffentlichten Geschäftsjahr (Geschäftsjahr statt letzte zwölf Monate).";
  var REGION_NOTE = "Eingestuft im Vergleich zu US-Aktien derselben Branche";
  /* Namen der Kennzahlen (US-Artefakte tragen sie im Feld label; die Europa-Datei führt nur die Kennung). */
  var PART = {
    priceReturn12m1m: "Kursentwicklung 12 Monate ohne letzten Monat", priceReturn6m: "Kursentwicklung 6 Monate", priceReturn3m: "Kursentwicklung 3 Monate",
    distanceTo52wHigh: "Abstand zum 52-Wochen-Hoch", distanceToSma200: "Abstand zur 200-Tage-Linie", realizedVolatility252d: "Schwankungsbreite 1 Jahr",
    downsideVolatility252d: "Schwankungsbreite der Verlusttage", maxDrawdown252d: "Größter Rückgang im Jahr", beta252d: "Marktsensitivität (Beta)",
    accrualRatio: "Abstand zwischen Gewinn und Zahlungsfluss", netDebtToAssets: "Nettoverschuldung zu Bilanzsumme", equityToAssets: "Eigenkapitalquote",
    positiveFcfYears: "Jahre mit positivem freien Zahlungsfluss", operatingMarginDrawdown: "Größter Einbruch der operativen Marge",
    revenueCagr3y: "Umsatzwachstum pro Jahr, 3 Jahre", epsCagr3y: "Gewinn je Aktie, Wachstum pro Jahr, 3 Jahre", fcfCagr3y: "Freier Zahlungsfluss, Wachstum pro Jahr, 3 Jahre",
    revenueGrowthTtmYoy: "Umsatzwachstum der letzten 12 Monate", operatingMarginExpansion3y: "Ausweitung der operativen Marge, 3 Jahre", revenueGrowthAcceleration: "Veränderung des Umsatztempos",
    fcfYield: "Freier Zahlungsfluss je Börsenwert", earningsYield: "Gewinn je Börsenwert", ebitdaYield: "EBITDA je Unternehmenswert", salesYield: "Umsatz je Unternehmenswert",
    bookToMarket: "Eigenkapital je Börsenwert", roicTtm: "Rendite auf das eingesetzte Kapital", roicMedian3y: "Rendite auf das eingesetzte Kapital, Median 3 Jahre",
    grossProfitabilityTtm: "Rohertrag je Bilanzsumme", operatingMarginTtm: "Operative Marge", fcfMarginTtm: "Marge des freien Zahlungsflusses", roaTtm: "Rendite auf die Bilanzsumme",
    roaStability5y: "Schwankung der Rendite auf die Bilanzsumme", positiveEarningsYears: "Jahre mit Gewinn", dividendCoverageByOcf: "Ausschüttung gedeckt vom operativen Zahlungsfluss",
    roeTtm: "Rendite auf das Eigenkapital", roaMedian3y: "Rendite auf die Bilanzsumme, Median 3 Jahre", pretaxRoaTtm: "Rendite auf die Bilanzsumme vor Steuern",
    netMarginTtm: "Ergebnis je Umsatz", cashReturnOnAssets: "Operativer Zahlungsfluss je Bilanzsumme", ocfMarginTtm: "Operativer Zahlungsfluss je Umsatz",
    pretaxEarningsYield: "Vorsteuerergebnis je Börsenwert", dividendYield: "Ausschüttung je Börsenwert", cashFlowYield: "Operativer Zahlungsfluss je Börsenwert"
  };
  var COUNT = { positiveFcfYears: 1, positiveEarningsYears: 1 };
  /* Gründe der Europa-Datei, die das View Model (VM.reasonText) nicht kennt – in derselben Sprache. */
  var STATE = { INSUFFICIENT_WEIGHTED_COVERAGE: "Es liegen zu wenige der benötigten Kennzahlen vor (nötig sind 60 % des Gewichts), um den Faktor belastbar zu bilden.",
    INSUFFICIENT_COMPONENTS: "Es liegen zu wenige der benötigten Kennzahlen vor (nötig sind drei), um den Faktor belastbar zu bilden.",
    MANDATORY_COMPONENT_MISSING: "Eine Pflichtkennzahl dieses Faktors fehlt." };
  var TEMPLATES = { BALANCE_SHEET_FINANCIAL: 1, INSURANCE_CARRIER: 1, REAL_ESTATE_TRUST: 1 };

  function getJSON(url) { return global.fetch(url).then(function (r) { if (!r.ok) throw Error("HTTP_" + r.status); return r.json(); }); }
  var cache = null;
  function load() {
    if (!cache) cache = Promise.all([getJSON(FILE), getJSON(CLASS).catch(function () { return null; }), getJSON(METHOD).catch(function () { return null; })]).then(function (all) {
      var d = all[0];
      if (!d || d.schema !== "vu-europe-quant-1" || !Array.isArray(d.rows)) throw Error("EUROPE_QUANT_INVALID");
      return { data: d, classification: all[1] && all[1].securities ? all[1].securities : {}, method: all[2] || null };
    }).catch(function (e) { cache = null; throw e; });
    return cache;
  }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function isEuropeId(id) { return EU_ID.test(String(id || "")); }
  /* Seit europe-quant-2.0.0 stehen Faktorwerte, Stufen und Quant Score auf dem Maßstab der US-Aktien derselben Branche. */
  function usScale(d) { var m = /^europe-quant-(\d+)\./.exec(String(d && d.version || "")); return !!(m && Number(m[1]) >= 2); }

  /* Eintrag der Methodik: Branchenvorlage vor generischer Formel (wie FactorEvidence.hydrate bei den US-Aktien). */
  function specOf(method, template, fid, cid) {
    var pick = function (f) { return f && Array.isArray(f.components) ? f.components.filter(function (x) { return x && x.id === cid; })[0] || null : null; };
    var t = method && template && method.industryTemplates && method.industryTemplates[template];
    return pick(t && t.factors && t.factors[fid]) || pick(method && method.factors && method.factors[fid]) || {};
  }
  function component(cid, c, fyParts, spec) {
    c = Array.isArray(c) ? c : [];
    var fy = isNum(c[0]) && fyParts.indexOf(cid) >= 0;
    var out = { id: cid, label: PART[cid] || cid, state: isNum(c[1]) ? "AVAILABLE" : "UNAVAILABLE", raw: isNum(c[0]) ? c[0] : null, score: isNum(c[1]) ? c[1] : null,
      unit: cid === "dividendCoverageByOcf" ? "x" : COUNT[cid] ? "count" : "ratio", reason: isNum(c[1]) ? null : (c[2] || "INPUT_NOT_MATERIALIZED"),
      weight: isNum(spec.weight) ? spec.weight : null, input: spec.input || null, direction: spec.direction || null,
      /* Geschäftsjahr statt letzte zwölf Monate: der Zeitraum der Formel gilt dann nicht – er steht im Hinweis. */
      window: fy ? null : spec.window || null };
    var notes = [];
    if (cid === "beta252d") notes.push("gemessen gegen den DAX");
    if (fy) notes.push(FY_LABEL);
    if (notes.length) out.note = notes.join(" · ");
    return out;
  }
  /* Faktorzeile der Europa-Datei -> Faktor in der Form des Faktor-Artefakts (factor-evidence-v1), das VM.stock liest. */
  function factor(id, f, fyParts, universe, method, template) {
    f = f || { state: "UNAVAILABLE", reason: "INPUT_NOT_MATERIALIZED", components: {} };
    var ok = !f.state && isNum(f.score);
    return { id: id, state: ok ? "AVAILABLE" : "UNAVAILABLE", score: ok ? f.score : null, position: ok && isNum(f.position) ? f.position : null, positionUniverse: ok && isNum(universe) ? universe : null,
      reason: ok ? null : (f.reason || "INPUT_NOT_MATERIALIZED"), reasonText: ok ? null : STATE[f.reason] || null,
      components: Object.keys(f.components || {}).map(function (cid) { return component(cid, f.components[cid], fyParts, specOf(method, f.template || template, id, cid)); }) };
  }

  /**
   * Die Quellen der Aktienseite für einen europäischen Titel.
   * @returns {Promise<{stock, factors, row, usScale, assumption, regionNote}|null>} null: nicht im Europa-Universum
   */
  function stock(id) {
    if (!isEuropeId(id)) return Promise.resolve(null);
    return load().then(function (all) {
      var d = all.data, r = d.rows.filter(function (x) { return x.securityId === id; })[0];
      if (!r) return null;
      var cls = all.classification[id] || {}, fu = r.fundamentals || {}, p = r.price || null, q = r.quantScore;
      var fyParts = fu.fiscalYearBasis && Array.isArray(fu.fiscalYearBasis.components) ? fu.fiscalYearBasis.components : [];
      /* Revisionen: wie bei den US-Aktien geschlossen, solange kein Titel einen Wert hat (VM.isOpen). Ein schon von den
         US-Daten gesetzter Wert bleibt stehen. */
      /* Position gezählt unter den europäischen Titeln (bis europe-quant-1.x) bzw. unter den US-Aktien (ab 2.0.0, Nenner dann aus der
         US-Verteilung wie bei jeder US-Aktie). */
      var cov = d.counts && d.counts.factors, scaleUs = usScale(d);
      if (cov && typeof cov === "object") {
        var known = global.VUFactorCoverage || {}, add = {};
        Object.keys(cov).forEach(function (k) { if (cov[k] === 0 && !Object.prototype.hasOwnProperty.call(known, k)) add[k] = 0; });
        if (Object.keys(add).length) global.VUFactorCoverage = Object.assign({}, known, add);
      }
      var eur = p && isNum(p.eur), gbx = p && p.currency === "GBX";
      var s = { state: "AVAILABLE", identityState: "AVAILABLE", region: "EUROPE", securityId: id, ticker: r.ticker || id, name: r.name || cls.name || null, mic: r.mic || null,
        industry: cls.industry || null, sector: cls.sectorLabel || null, sic4: cls.sic4 || null,
        price: p && isNum(p.close) ? { value: eur ? p.eur : gbx ? p.close / 100 : p.close, currency: eur ? "EUR" : gbx ? "GBP" : p.currency, asOf: p.date } : null,
        chart: { state: "UNAVAILABLE", reason: "SOURCE_MISSING", bars: [] }, quant: null };
      var factors = { state: "AVAILABLE", ticker: s.ticker, asOf: r.asOf || d.asOf, fundamentalsAsOf: fu.asOf || null, fundamentalsAvailableAt: fu.knownFrom || null,
        factors: (d.methodology && d.methodology.factors || ["quality", "growth", "momentum", "value", "profitability", "revisions", "risk"]).map(function (fid) { return factor(fid, r.factors && r.factors[fid], fyParts, scaleUs ? null : cov && cov[fid], all.method, fu.template); }),
        weighted: q && isNum(q.value) ? { state: "AVAILABLE", value: q.value, place: q.place, of: q.of, band: q.band || null } : { state: "UNAVAILABLE", reason: r.quantScoreReason || null },
        template: fu.template && TEMPLATES[fu.template] ? { id: fu.template } : null };
      /* Kurschart immer in Euro (Owner 22.12.2026: „Europa wird in EUR gezeigt, der USD-Schalter lässt Europa in EUR.“):
         Euro-Titel unverändert, andere Börsenwährungen (auch Pence) über die FX-Schicht wie /aktie/ (aktie/europa.js toEuro,
         VUFx.Bootstrap.regionSeries „EUROPE“). Ohne Umrechnung kein Chart statt einer Achse in fremder Währung. */
      var series = getJSON("/discover/data/europe/series-long/" + encodeURIComponent(id) + ".json").then(function (x) {
        var pts = x && Array.isArray(x.points) ? x.points.filter(function (pt) { return pt && isNum(pt[1]); }) : [];
        if (!pts.length || !/^[A-Z]{3}$/.test(x.currency || "")) return;
        return toEuro(pts, x.quoteUnit || x.currency).then(function (conv) {
          if (!conv) return;
          s.chart = { state: "AVAILABLE", adjustmentStatus: x.basis === "SPLIT_ADJUSTED" ? "SPLIT_ADJUSTED" : x.basis || null, currency: "EUR", nativeCurrency: conv.from,
            bars: conv.points.map(function (pt) { return { date: pt[0], close: pt[1] }; }) };
          var end = conv.points[conv.points.length - 1];
          if (s.price && s.price.currency !== "EUR" && end && isNum(end[1])) s.price = { value: end[1], currency: "EUR", asOf: end[0] };
        });
      }).catch(function () { /* ohne Reihe kein Chart, wie bei jeder Aktie ohne veröffentlichte Reihe */ });
      return series.then(function () {
        return { stock: s, factors: factors, row: r, usScale: scaleUs, assumption: ASSUMPTION, regionNote: scaleUs ? REGION_NOTE : null };
      });
    });
  }

  /** Tagesschlüsse in Euro: [[datum, kurs]] und die Börsenwährung, aus der umgerechnet wurde (Euro: null); ohne Umrechnung null. */
  function toEuro(pts, quote) {
    if (quote === "EUR") return Promise.resolve({ points: pts, from: null });
    var Q = global.VUQuantChart;
    return Promise.resolve(Q && Q.display ? Q.display() : null).then(function () {
      var B = global.VUFx && global.VUFx.Bootstrap;
      if (!B || typeof B.regionSeries !== "function") return null;
      return B.regionSeries(pts, quote, "EUROPE").then(function (r) {
        if (!r || r.available !== true || !Array.isArray(r.points) || r.points.length !== pts.length) return null;
        return { points: r.points.map(function (p) { return [p[0], p[1]]; }), from: quote === "GBX" ? "GBP" : quote };
      });
    }).catch(function () { return null; });
  }

  global.QXEuropeStock = { stock: stock, load: load, isEuropeId: isEuropeId, PART: PART, ASSUMPTION: ASSUMPTION, REGION_NOTE: REGION_NOTE };
})(window);
