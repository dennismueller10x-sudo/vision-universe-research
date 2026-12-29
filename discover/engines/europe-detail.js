/* =========================================================================
   VISION UNIVERSE DISCOVER — europe-detail.js

   Die europaeische Aktienseite in derselben Form wie die US-Seite.

   Die US-Aktiendatei (discover/data/stocks/US_REAL/<T>.json) traegt
   Kennzahlen (metrics), 52-Wochen-Lage (high52w), Klartext (plain,
   zeitachse, jahresspanne), Verlaufspfad (performancePath), Indizes
   (indexMemberships) und Fundamentaldaten (fundamentals, hook,
   geschaeftszahlen). Fuer Europa entsteht dieselbe Form hier aus den
   Daten, die die Europa-Seite ohnehin laedt: der freigegebenen
   Tagesschlussreihe (1 Jahr) und den Indexmitgliedschaften des Katalogs.
   Die Saetze kommen aus denselben Engines wie bei US (klartext.js,
   high52w.js); hier wird nichts neu formuliert.

   REGELN (Europa-Tagesschlussreihe, unbereinigt, mit Luecken)

   - Rendite ueber 1/3/6/12 Monate: letzter Schluss gegen den echten
     Schluss am Stichtag (Kalendermonat zurueck). Liegt am Stichtag kein
     Schluss vor, zaehlt der naechstgelegene innerhalb von 7 Kalendertagen;
     sonst bleibt der Wert leer. Nichts wird interpoliert.
   - Jahreshoch und -tief: hoechster und tiefster Schluss der letzten
     365 Kalendertage (Schlusskurse, keine Tageshochs). Nur, wenn die Reihe
     das Jahr abdeckt (erster Schluss hoechstens 14 Tage nach dem Beginn
     des Fensters) und mindestens 100 Schluesse traegt.
   - Luecken: Die Veraenderung zwischen zwei echten Schluessen ueber eine
     Datenluecke (mehr als 5 Kalendertage ohne Schluss) gilt als
     vergleichbar, weil jede freigegebene Aktie die Kurssprung-Pruefung der
     Freigabe bestanden hat (core/europe-publication-isolation.js) und der
     Kurs ueber keine Luecke um mehr als 25 % springt. Springt er, bleibt
     jede Rendite ueber diese Luecke und die Jahresspanne leer; der
     Chart-Kopf prueft den gezeichneten Zeitraum mit derselben Regel
     (gapJumps).
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var isNode = typeof module === "object" && module.exports;
  var api = factory(root, isNode ? function (name) { return require("./" + name + ".js"); } : null);
  if (isNode) module.exports = api;
  else { root.VUDiscover = root.VUDiscover || {}; root.VUDiscover.EuropeDetail = api; }
})(typeof globalThis !== "undefined" ? globalThis : this, function (root, load) {
  "use strict";
  var VERSION = "discover-europe-detail-1.0.0";
  var DAY = 86400000, GAP_DAYS = 5, GAP_JUMP = 0.25, TOLERANCE_DAYS = 7, YEAR_DAYS = 365, YEAR_COVER_DAYS = 14, YEAR_MIN_CLOSES = 100;
  var HORIZONS = [["return1M", 1], ["return3M", 3], ["return6M", 6], ["return12M", 12]];
  /* Kurz- und Langname je Index des Europa-Katalogs (core/europe-market-data.js, Feld indexes[].index). */
  var INDEX_NAMES = {
    "DAX": ["DAX", "DAX"], "MDAX": ["MDAX", "MDAX"], "SDAX": ["SDAX", "SDAX"], "TecDAX": ["TecDAX", "TecDAX"],
    "CAC 40": ["CAC 40", "CAC 40"], "AEX": ["AEX", "AEX"], "SMI": ["SMI", "Swiss Market Index"], "FTSEMIB": ["FTSE MIB", "FTSE MIB"],
    "EURO STOXX 50": ["EURO STOXX 50", "EURO STOXX 50"], "FTSE 100": ["FTSE 100", "FTSE 100"], "IBEX 35": ["IBEX 35", "IBEX 35"],
    "BEL 20": ["BEL 20", "BEL 20"], "ATX": ["ATX", "Austrian Traded Index"], "OMXS30": ["OMXS30", "OMX Stockholm 30"],
    "OMXC25": ["OMXC25", "OMX Copenhagen 25"], "OMXH25": ["OMXH25", "OMX Helsinki 25"], "OBX": ["OBX", "OBX Index (Oslo)"],
    "PSI": ["PSI", "PSI (Lissabon)"], "ISEQ 20": ["ISEQ 20", "ISEQ 20"]
  };
  var INDEX_ORDER = ["DAX", "EURO STOXX 50", "CAC 40", "FTSE 100", "AEX", "SMI", "FTSEMIB", "IBEX 35", "BEL 20", "ATX", "OMXS30", "OMXC25", "OMXH25", "OBX", "PSI", "ISEQ 20", "MDAX", "TecDAX", "SDAX"];

  function engine(name, key) {
    if (load) return load(name);
    var D = root.VUDiscover || {};
    return D[key] || null;
  }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function round(v, d) { var f = Math.pow(10, d); return Math.round(v * f) / f; }
  function iso(t) { return new Date(t).toISOString().slice(0, 10); }
  function monthsBack(date, n) {
    var d = new Date(date + "T00:00:00Z"), day = d.getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - n);
    var last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return iso(d.getTime());
  }
  function clean(points) {
    return (Array.isArray(points) ? points : []).filter(function (p) {
      return Array.isArray(p) && /^\d{4}-\d{2}-\d{2}$/.test(String(p[0]).slice(0, 10)) && isNum(p[1]) && p[1] > 0;
    }).map(function (p) { return [String(p[0]).slice(0, 10), p[1]]; });
  }
  /** Echter Schluss am Stichtag oder der naechstgelegene innerhalb der Toleranz (bei Gleichstand der fruehere). */
  function closeNear(points, target) {
    var t = Date.parse(target), best = null, bestGap = Infinity;
    for (var i = 0; i < points.length; i++) {
      var gap = Math.abs(Date.parse(points[i][0]) - t) / DAY;
      if (gap < bestGap) { best = points[i]; bestGap = gap; }
    }
    return best && bestGap <= TOLERANCE_DAYS ? best : null;
  }

  /** Erster Tag nach einer Luecke, ueber die der Kurs um mehr als 25 % springt (ungeklaert, z. B. Kapitalmassnahme). */
  function gapJumps(points) {
    var out = [];
    for (var i = 1; i < points.length; i++) {
      var gap = (Date.parse(points[i][0]) - Date.parse(points[i - 1][0])) / DAY;
      if (gap > GAP_DAYS && Math.abs(points[i][1] / points[i - 1][1] - 1) > GAP_JUMP) out.push(points[i][0]);
    }
    return out;
  }
  /**
   * Kennzahlen aus der Tagesschlussreihe (Feldnamen wie die US-Kennzahlen).
   * @param {Array<[string,number]>} points aufsteigend
   * @returns {{metrics:Object, metricStatus:Object, asOf:string|null, high:number|null, low:number|null}}
   */
  function metricsFromCloses(points) {
    var p = clean(points), metrics = {}, status = {};
    HORIZONS.forEach(function (h) { metrics[h[0]] = null; status[h[0]] = "INSUFFICIENT_HISTORY"; });
    metrics.distanceTo52wHigh = null; metrics.distanceTo52wLow = null;
    status.distanceTo52wHigh = status.distanceTo52wLow = "INSUFFICIENT_HISTORY";
    if (p.length < 2) return { metrics: metrics, metricStatus: status, asOf: null, high: null, low: null, gapJumps: [] };
    var last = p[p.length - 1], asOf = last[0], px = last[1], jumps = gapJumps(p);
    var crosses = function (fromDate) { return jumps.some(function (d) { return d > fromDate; }); };
    HORIZONS.forEach(function (h) {
      var target = monthsBack(asOf, h[1]), start = closeNear(p.slice(0, -1), target);
      if (start && crosses(start[0])) status[h[0]] = "UNEXPLAINED_GAP_JUMP";
      else if (start) { metrics[h[0]] = round(px / start[1] - 1, 6); status[h[0]] = "CALCULATED"; }
    });
    var from = iso(Date.parse(asOf) - YEAR_DAYS * DAY), year = p.filter(function (q) { return q[0] >= from; });
    var covered = year.length >= YEAR_MIN_CLOSES && (Date.parse(year[0][0]) - Date.parse(from)) / DAY <= YEAR_COVER_DAYS;
    var high = null, low = null;
    if (covered && crosses(year[0][0])) status.distanceTo52wHigh = status.distanceTo52wLow = "UNEXPLAINED_GAP_JUMP";
    else if (covered) {
      high = Math.max.apply(null, year.map(function (q) { return q[1]; }));
      low = Math.min.apply(null, year.map(function (q) { return q[1]; }));
      metrics.distanceTo52wHigh = round(px / high - 1, 6); status.distanceTo52wHigh = "CALCULATED";
      metrics.distanceTo52wLow = round(px / low - 1, 6); status.distanceTo52wLow = "CALCULATED";
    }
    return { metrics: metrics, metricStatus: status, asOf: asOf, high: high, low: low, gapJumps: jumps };
  }

  /**
   * Vergleich mit dem DAX (Owner 20.12.2026, ETF-Proxy EXS1, discover/data/europe/benchmark/dax.json).
   * Relative Staerke wie die US-Engine (quant/engines/technical/relative-strength-engine.js): Differenz der
   * Log-Renditen ueber denselben Zeitraum; Stichtage nach derselben Regel wie die Renditen (closeNear) in beiden
   * Reihen. Beta: taegliche Log-Renditen an gemeinsamen aufeinanderfolgenden Schluessen der letzten 365 Tage
   * (mindestens BETA_MIN_PAIRS Paare), Kovarianz / Varianz des DAX. Kein Wert ueber einen ungeklaerten Sprung.
   */
  var BETA_MIN_PAIRS = 120;
  function benchmarkComparison(points, benchmarkPoints) {
    var p = clean(points), b = clean(benchmarkPoints), out = { metrics: {}, status: {} };
    HORIZONS.forEach(function (h) { var k = h[0].replace("return", "relativeStrength"); out.metrics[k] = null; out.status[k] = "INSUFFICIENT_HISTORY"; });
    out.metrics.beta1Y = null; out.status.beta1Y = "INSUFFICIENT_HISTORY";
    if (p.length < 2 || b.length < 2) return out;
    var last = p[p.length - 1], bLast = closeNear(b, last[0]), jumps = gapJumps(p);
    if (!bLast) return out;
    HORIZONS.forEach(function (h) {
      var k = h[0].replace("return", "relativeStrength"), target = monthsBack(last[0], h[1]);
      var s0 = closeNear(p.slice(0, -1), target), b0 = closeNear(b, target);
      if (!s0 || !b0) return;
      if (jumps.some(function (d) { return d > s0[0]; })) { out.status[k] = "UNEXPLAINED_GAP_JUMP"; return; }
      out.metrics[k] = round(Math.log(last[1] / s0[1]) - Math.log(bLast[1] / b0[1]), 6); out.status[k] = "CALCULATED";
    });
    var from = iso(Date.parse(last[0]) - YEAR_DAYS * DAY), bm = new Map(b.map(function (q) { return [q[0], q[1]]; })), xs = [], ys = [];
    var yp = p.filter(function (q) { return q[0] >= from; });
    if (jumps.some(function (d) { return yp.length && d > yp[0][0]; })) { out.status.beta1Y = "UNEXPLAINED_GAP_JUMP"; return out; }
    for (var i = 1; i < yp.length; i++) {
      var b1 = bm.get(yp[i - 1][0]), b2 = bm.get(yp[i][0]);
      if (!isNum(b1) || !isNum(b2)) continue;
      xs.push(Math.log(b2 / b1)); ys.push(Math.log(yp[i][1] / yp[i - 1][1]));
    }
    if (xs.length >= BETA_MIN_PAIRS) {
      var mx = xs.reduce(function (a, v) { return a + v; }, 0) / xs.length, my = ys.reduce(function (a, v) { return a + v; }, 0) / ys.length, cov = 0, vx = 0;
      for (var j = 0; j < xs.length; j++) { cov += (xs[j] - mx) * (ys[j] - my); vx += (xs[j] - mx) * (xs[j] - mx); }
      if (vx > 0) { out.metrics.beta1Y = round(cov / vx, 4); out.status.beta1Y = "CALCULATED"; }
    }
    return out;
  }

  /** Verlaufspfad wie die US-Karte (P(-12M)/P(heute) = 1/(1+r12), normiert auf 100); null, wenn ein Wert fehlt. */
  function performancePath(m) {
    var out = [];
    for (var i = HORIZONS.length - 1; i >= 0; i--) {
      var r = m[HORIZONS[i][0]];
      if (!isNum(r) || r <= -0.999) return null;
      out.push({ label: HORIZONS[i][0].replace("return", ""), value: round(100 / (1 + r), 3) });
    }
    out.push({ label: "heute", value: 100 });
    return out;
  }

  /** Indexmitgliedschaften des Katalogs in der Form der US-Aktiendatei (ohne Gewicht: der Katalog fuehrt keins). */
  function indexMemberships(indexes) {
    var seen = {};
    return (Array.isArray(indexes) ? indexes : []).filter(function (x) {
      var k = x && x.index; if (!k || seen[k]) return false; seen[k] = true; return true;
    }).sort(function (a, b) {
      var ia = INDEX_ORDER.indexOf(a.index), ib = INDEX_ORDER.indexOf(b.index);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    }).map(function (x) {
      var n = INDEX_NAMES[x.index] || [x.index, x.index];
      return { indexId: x.index, indexName: n[1], shortLabel: n[0], asOf: x.asOf || null, weight: null, proxy: null, source: "EUROPE_CATALOG_INDEX_MEMBERSHIP" };
    });
  }

  /**
   * Fundamentaldaten je Aktie (discover/data/europe/fundamentals/<securityId>.json), Form wie in der US-Aktiendatei:
   * fundamentals, hook, geschaeftszahlen; optional was/description/sector. Gehoert die Datei zu einer anderen Aktie
   * oder fehlt sie, bleibt alles leer (die Abschnitte der Seite fallen dann weg).
   */
  function fundamentalsFrom(doc, securityId) {
    var src = doc && typeof doc === "object" ? (doc.data && typeof doc.data === "object" ? doc.data : doc) : null;
    if (!src || (src.securityId && src.securityId !== securityId) || (doc.securityId && doc.securityId !== securityId)) return null;
    var out = {};
    if (src.fundamentals && typeof src.fundamentals === "object") out.fundamentals = src.fundamentals;
    if (src.hook && typeof src.hook === "object") out.hook = src.hook;
    if (src.geschaeftszahlen && typeof src.geschaeftszahlen === "object") out.geschaeftszahlen = src.geschaeftszahlen;
    ["was", "description", "sector", "industry"].forEach(function (k) { if (typeof src[k] === "string" && src[k].trim()) out[k] = src[k].trim(); });
    return Object.keys(out).length ? out : null;
  }

  /**
   * Sektor und Branche aus discover/data/europe/classification.json (scripts/discover/build-europe-classification.mjs): dieselbe
   * Taxonomie wie die US-Aktien (SEC-SIC, Sektor sic.mjs#sectorFromSic, Branche = SIC-Hauptgruppe). Setzt sectorLabel, industry,
   * classificationSource, sicSector und sic4 wie die US-Aktiendatei (build-discover-data.mjs#classificationFor), wenn die Seite
   * sie noch nicht trägt; `sector` (kuratiert, Ranglisten) bleibt unberührt. Ohne Eintrag bleibt die Aktie unverändert.
   */
  function applyClassification(stock, doc) {
    var map = doc && doc.schema === "vu-europe-classification-1" && doc.securities && typeof doc.securities === "object" ? doc.securities : null;
    var c = map && stock && stock.securityId ? map[stock.securityId] : null;
    if (!c || typeof c.sectorLabel !== "string" || typeof c.industry !== "string") return stock;
    var s = Object.assign({}, stock);
    if (!s.sectorLabel) s.sectorLabel = c.sectorLabel;
    if (!s.industry) s.industry = c.industry;
    if (!s.classificationSource) s.classificationSource = c.classificationSource || "VU_SIC_ASSIGNED";
    s.sicSector = c.sector || null;
    s.sic4 = c.sic4 || null;
    return s;
  }

  /* Ergänzte Schlusskurse (europe-close-fill-1): nur Schlusskurs, ohne Hoch und Tief. Gezählt werden nur Tage, die in der Reihe stehen. */
  function closeFill(provenance, points) {
    var f = provenance && provenance.fill;
    if (!f || f.closeOnly !== true || !Array.isArray(f.dates) || !f.dates.length) return null;
    var have = {};
    (Array.isArray(points) ? points : []).forEach(function (p) { var d = Array.isArray(p) ? p[0] : p && p.date; if (d) have[d] = true; });
    var dates = f.dates.filter(function (d) { return have[d]; }).sort();
    return dates.length ? { closeOnly: true, count: dates.length, dates: dates } : null;
  }

  /* 1T und 1W ohne Intraday (Owner 20.12.2026: „Ja, dann setzt das so um für einen Tag, das finde ich gut.“).
     Für Europa gibt es keinen Tagesverlauf (Marketstack-Intraday nur US). 1T zeigt deshalb den letzten Handelstag aus der
     Tagesschlussreihe: Schluss und Veränderung zum Vortagesschluss; Eröffnung, Hoch und Tief nur, wenn ein echter Tagesbalken
     desselben Tages vorliegt (bar) und der Tag kein ergänzter Schlusskurs ist. Nie eine erfundene Linie im Tag.
     1W: die letzten fünf Handelstage als echte Tagesschlüsse, mit dem Schluss davor als Ausgangspunkt. */
  var WEEK_SESSIONS = 5, WEEK_MAX_DAYS = 14;
  function validBar(bar, date) {
    if (!bar || typeof bar !== "object" || String(bar.date || "").slice(0, 10) !== date) return false;
    var o = bar.open, h = bar.high, l = bar.low, c = bar.close;
    return [o, h, l, c].every(function (v) { return isNum(v) && v > 0; }) && h >= Math.max(o, c, l) && l <= Math.min(o, c, h);
  }
  /**
   * Der letzte Handelstag aus der Tagesschlussreihe.
   * @param {Array<[string,number]>} points aufsteigend
   * @param {{fillDates?:string[], bar?:{date,open,high,low,close}}} [opt]
   * @returns {null|{date,close,previousDate,previousClose,change,changePct,open,high,low,ohlc:boolean,fill:boolean}}
   */
  function lastSession(points, opt) {
    var p = clean(points), o = opt || {};
    if (!p.length) return null;
    var last = p[p.length - 1], prev = p.length > 1 ? p[p.length - 2] : null;
    var fill = Array.isArray(o.fillDates) && o.fillDates.indexOf(last[0]) >= 0;
    var ohlc = !fill && validBar(o.bar, last[0]) && o.bar.close === last[1];
    var change = prev ? round(last[1] - prev[1], 6) : null;
    return {
      date: last[0], close: last[1], previousDate: prev ? prev[0] : null, previousClose: prev ? prev[1] : null,
      change: change, changePct: prev && prev[1] > 0 ? (last[1] / prev[1] - 1) * 100 : null,
      open: ohlc ? o.bar.open : null, high: ohlc ? o.bar.high : null, low: ohlc ? o.bar.low : null, ohlc: ohlc, fill: fill
    };
  }
  /**
   * 1W: die letzten fünf Handelstage (echte Schlüsse) und der Schluss davor als Ausgangspunkt (sechs Punkte).
   * Nicht verfügbar, wenn die Reihe zu kurz ist oder die sechs Schlüsse mehr als 14 Kalendertage umspannen (Lücke).
   * @returns {{available:boolean, points:Array, from:string|null, to:string|null, sessions:number, message:string}}
   */
  function lastWeek(points) {
    var p = clean(points), none = function (m) { return { available: false, points: [], from: null, to: null, sessions: 0, message: m }; };
    if (p.length < WEEK_SESSIONS + 1) return none("Die Kursreihe hat noch keine fünf Handelstage.");
    var w = p.slice(-(WEEK_SESSIONS + 1));
    if ((Date.parse(w[w.length - 1][0]) - Date.parse(w[0][0])) / DAY > WEEK_MAX_DAYS) return none("In den letzten Handelstagen fehlen Schlusskurse.");
    return { available: true, points: w, from: w[0][0], to: w[w.length - 1][0], sessions: WEEK_SESSIONS, message: "" };
  }

  /* Bewertung zum aktuellen Schluss (Owner 19.12.2026): Die Datei friert KGV, KUV und Börsenwert am Abruftag ein (price.value).
     Liegt ein späterer Schluss in derselben Währung vor, werden die Kennzahlen mit diesem Kurs neu gerechnet; Gewinn, Umsatz
     und Aktienzahl bleiben die der Datei. Stufe nach valuation.context.rule (> 1,5 × Median hoch, < 0,67 × Median niedrig). */
  var STUFE_LABEL = { hoch: "Deutlich höher bewertet als der europäische Markt", niedrig: "Günstiger bewertet als der europäische Markt", mittel: "Im Bereich des europäischen Markts" };
  function repriceValuation(fundamentals, fetchPrice, close) {
    var v = fundamentals && fundamentals.valuation;
    if (!v || v.available === false || !fetchPrice || !isNum(fetchPrice.value) || fetchPrice.value <= 0 || !close || !isNum(close.value) || close.value <= 0) return fundamentals;
    if (!close.date || !fetchPrice.date || close.date <= fetchPrice.date) return fundamentals;
    if (fetchPrice.currency && close.currency && fetchPrice.currency !== close.currency) return fundamentals;
    var k = close.value / fetchPrice.value, w = JSON.parse(JSON.stringify(v));
    w.price = close.value;
    w.priceDate = close.date;
    /* Nur das Verhaeltnis der Schluesse (k) zaehlt: der Boersenwert steht in der Waehrung (GBP), der Schluss in der
       Notierungseinheit (GBX, Pence) - Aktien x Schluss waere das Hundertfache. KGV und Gewinn je Aktie stehen bei einem
       umgerechneten Bericht (valuation.fx) in einer anderen Waehrung als der Schluss. */
    if (w.marketCap && isNum(w.marketCap.value)) w.marketCap.value = Math.round(w.marketCap.value * k);
    if (w.ps && isNum(w.ps.value)) w.ps.value = w.ps.value * k;
    if (w.fcfYield && isNum(w.fcfYield.value)) w.fcfYield.value = w.fcfYield.value / k;
    if (w.pe && isNum(w.pe.value)) w.pe.value = w.pe.value * close.value / fetchPrice.value;
    var med = w.relative && w.relative.peMedian;
    if (w.relative && isNum(med) && med > 0 && w.pe && isNum(w.pe.value) && w.pe.value > 0) {
      var q = w.pe.value / med, stufe = q > 1.5 ? "hoch" : q < 0.67 ? "niedrig" : "mittel";
      w.relative.peVsMedian = q;
      w.relative.stufe = stufe;
      w.relative.label = STUFE_LABEL[stufe];
    }
    return Object.assign({}, fundamentals, { valuation: w });
  }
  function lastClose(points) {
    var p = Array.isArray(points) && points.length ? points[points.length - 1] : null;
    var d = Array.isArray(p) ? p[0] : p && p.date, c = Array.isArray(p) ? p[1] : p && (p.close != null ? p.close : p.value);
    return d && isNum(c) ? { date: d, value: c } : null;
  }

  /**
   * Die Europa-Projektion um die Felder der US-Aktiendatei ergaenzen.
   * @param {Object} stock Projektion aus europe-product.js
   * @param {{points?:Array, indexes?:Array, fundamentalsDoc?:Object}} input
   */
  function enrich(stock, input) {
    var o = input || {}, s = Object.assign({}, stock);
    var K = engine("klartext", "Klartext"), H = engine("high52w", "High52w");
    var r = metricsFromCloses(o.points || (s.priceSeries && s.priceSeries.points));
    s.metrics = Object.assign({}, s.metrics || {}, r.metrics);
    s.metricStatus = Object.assign({}, s.metricStatus || {}, r.metricStatus);
    s.rawValues = Object.assign({}, s.rawValues || {}, { high52w: r.high, low52w: r.low, basis: "close" });
    s.signals = Object.assign({}, s.signals || {});
    if (H && H.fromDistance && isNum(s.metrics.distanceTo52wHigh)) {
      s.high52w = H.fromDistance(s.metrics.distanceTo52wHigh, s.metrics.distanceTo52wLow, { priceSeriesType: s.priceBasis || "RAW_UNADJUSTED" });
      s.signals.new52WeekHigh = s.high52w.isNew52WeekHigh === true;
      s.signals.nearHigh = !s.signals.new52WeekHigh && (s.high52w.state === "nearHigh" || s.high52w.state === "watch");
    } else s.high52w = null;
    s.performancePath = performancePath(s.metrics);
    s.performancePathStatus = s.performancePath ? "CALCULATED" : "INSUFFICIENT_HISTORY";
    if (K) {
      s.plain = K.karte(s, {});
      s.zeitachse = K.zeitachse(s);
      s.jahresspanne = K.jahresspanne(s);
    }
    if (Array.isArray(o.benchmark) && o.benchmark.length) {
      var cmp = benchmarkComparison(o.points || (s.priceSeries && s.priceSeries.points), o.benchmark);
      Object.assign(s.metrics, cmp.metrics); Object.assign(s.metricStatus, cmp.status);
      s.benchmark = { id: "DAX", label: "DAX", proxy: "iShares Core DAX UCITS ETF (EXS1)", kind: "ETF_PROXY" };
    }
    if (o.provenance !== undefined) s.closeFill = closeFill(o.provenance, o.points || (s.priceSeries && s.priceSeries.points));
    if (o.indexes) s.indexMemberships = indexMemberships(o.indexes);
    var f = fundamentalsFrom(o.fundamentalsDoc, s.securityId);
    if (f) {
      Object.keys(f).forEach(function (k) { s[k] = f[k]; });
      /* Bewertung in der Börsenwährung: ist die Anzeige in Euro umgerechnet (europe-product.js, originalCurrency), zählt der
         Schluss in der Börsenwährung (nativeClose), denn Gewinn je Aktie und Aktienzahl der Datei stehen in ihr. */
      var src = o.fundamentalsDoc && (o.fundamentalsDoc.data || o.fundamentalsDoc), c = s.originalCurrency && s.nativeClose && isNum(s.nativeClose.value)
        ? { date: s.nativeClose.date, value: s.nativeClose.value, currency: s.nativeClose.currency || null }
        : lastClose(o.points || (s.priceSeries && s.priceSeries.points));
      if (c && !c.currency) c.currency = s.currency || (s.priceSeries && s.priceSeries.currency) || null;
      s.fundamentals = repriceValuation(s.fundamentals, src && src.price, c);
      if (s.fundamentals && s.fundamentals.available !== false && K) s.plain = K.karte(s, {});
    }
    /* Die Seite rechnet Veränderungen über Lücken nur, wenn der gezeichnete Zeitraum keinen ungeklärten Sprung enthält (gapJumps). */
    s.performanceAcrossGaps = true;
    s.europeDetailVersion = VERSION;
    return s;
  }

  return { VERSION: VERSION, metricsFromCloses: metricsFromCloses, benchmarkComparison: benchmarkComparison, performancePath: performancePath, indexMemberships: indexMemberships,
    fundamentalsFrom: fundamentalsFrom, applyClassification: applyClassification, closeFill: closeFill, repriceValuation: repriceValuation, enrich: enrich, gapJumps: gapJumps, lastSession: lastSession, lastWeek: lastWeek, monthsBack: monthsBack, TOLERANCE_DAYS: TOLERANCE_DAYS };
});
