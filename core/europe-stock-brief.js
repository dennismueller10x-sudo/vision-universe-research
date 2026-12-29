/* =========================================================================
   VISION UNIVERSE — core/europe-stock-brief.js

   EINE EUROPA-AKTIE IN KURZFORM, für Insights, Reels und die KI
   (Browser und Node, ohne Abhängigkeiten).

   Liest nur, was ohnehin veröffentlicht wird:
   - die Kurszeile des Screener-Europa-Universums (/screener/data/universe-EUROPE.json,
     products/screener/producer/build-europe.mjs: Kurs und Kursspalten in Euro, Punkt für
     Punkt mit dem EZB-Referenzkurs umgerechnet; fehlt ein Kurs, bleibt die Börsenwährung),
   - die Aktiendatei mit den Geschäftszahlen (/discover/data/europe/fundamentals/<securityId>.json,
     Fiscal.ai über discover/engines/fiscal-fundamentals.js und fundamental-projection.js).

   Identität kommt aus den Zeilen (securityId, ticker), nie aus einer eigenen Bildung (ADR-001).
   Vergleichsindex (Owner 20.12.2026, „Vergleichsindex wäre der dax“): der DAX über den ETF-Proxy
   iShares Core DAX (EXS1, discover/data/europe/benchmark/dax.json, scripts/marketstack/europe-benchmark.mjs),
   gerechnet mit derselben Funktion wie die Aktienseite (discover/engines/europe-detail.js#benchmarkComparison,
   Renditen des Proxys mit #metricsFromCloses). Der Screener-Bau legt das Ergebnis je Zeile ab (row.dax,
   daxComparison unten); KI und Insights lesen es von dort, die Aktienseite rechnet es mit derselben
   Funktion auf denselben Euro-Schlüssen – eine Zahl. Nur wenn dax.json fehlt, bleibt der Ersatz:
   Durchschnitt der Kursveränderung aller Werte des nationalen Leitindex im Universum, gleich gewichtet,
   ausdrücklich NICHT der Indexstand und so beschriftet.
   Fehlt etwas, steht es in `missing` und die Oberfläche schreibt „keine Daten“.
   ========================================================================= */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.VUCore = root.VUCore || {};
  root.VUCore.EuropeStockBrief = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var VERSION = 'europe-stock-brief-1.4.0';  /* 1.4.0: Module (Quant, Technical, Elliott) fuer die KI; 1.3.0: daxReturns */
  var DE_INDEXES = ['DAX', 'MDAX', 'SDAX', 'TecDAX'];
  /* Nationale Leitindizes; deutsche Werte (DAX-Familie oder Sitz DE) vergleichen mit dem DAX. */
  var LEADING = ['DAX', 'SMI', 'CAC 40', 'AEX', 'FTSEMIB', 'FTSE 100', 'IBEX 35', 'BEL 20', 'ATX', 'OMXS30', 'OMXC25', 'OMXH25', 'OBX', 'PSI', 'ISEQ 20', 'EURO STOXX 50'];
  /* Einheit des Kompaktblocks = Kurswaehrung in Mio. (discover/engines/unternehmen.js); London seit 20.12.2026 gbp_m
     (Kurs von Pence in Pfund umgerechnet), aeltere Dateien gbx_m. Weitere ISO-Codes ueber unitOf. */
  var UNIT = { eur_m: ['EUR', 1e6], chf_m: ['CHF', 1e6], gbp_m: ['GBP', 1e6], gbx_m: ['GBP', 1e6], sek_m: ['SEK', 1e6], dkk_m: ['DKK', 1e6], nok_m: ['NOK', 1e6], usd_m: ['USD', 1e6] };
  function unitOf(e) { return UNIT[e] || (/^[a-z]{3}_m$/.test(e || '') ? [e.slice(0, 3).toUpperCase(), 1e6] : null); }
  var MISSING_TEXT = 'keine Daten';
  /* Börsenname je MIC für Quellenzeilen (dieselben Namen wie studio/reels/tools/stock_storyboard.mjs). */
  var VENUE = { XETR: 'Xetra', XPAR: 'Euronext Paris', XAMS: 'Euronext Amsterdam', XSWX: 'SIX Swiss Exchange', XMIL: 'Borsa Italiana', XMAD: 'BME', XBRU: 'Euronext Brüssel',
    XCSE: 'Nasdaq Kopenhagen', XWBO: 'Wiener Börse', XSTO: 'Nasdaq Stockholm', XLON: 'London Stock Exchange', XHEL: 'Nasdaq Helsinki', XOSL: 'Oslo Børs', XLIS: 'Euronext Lissabon', XDUB: 'Euronext Dublin' };
  function venue(mic) { return VENUE[mic] || mic || ''; }

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function fold(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/\b(aktiengesellschaft|ag|se|sa|s\.a\.|n\.v\.|nv|plc|kgaa|co\.?|& co\.?|holding|group|gruppe)\b/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }

  /** Index der Zeilen nach Ticker, securityId und Name (für die Auflösung einer Frage). */
  function indexRows(rows) {
    var byTicker = Object.create(null), byId = Object.create(null), list = [];
    (rows || []).forEach(function (r) {
      if (!r || !r.securityId) return;
      byId[r.securityId] = r;
      if (r.ticker) byTicker[String(r.ticker).toUpperCase()] = r;
      list.push({ row: r, name: fold(r.name) });
    });
    return { byTicker: byTicker, byId: byId, list: list, rows: rows || [] };
  }

  /**
   * Eine Europa-Aktie zu einer Eingabe: securityId, Börsenticker mit Suffix (ALV.DE, NESN.SW),
   * Ticker ohne Suffix nur mit `allowBare` (sonst wäre SAP die US-Notierung) und Firmenname.
   * Bei mehreren Treffern gewinnt die Zeile mit Leitindex, dann die deutsche Notierung.
   */
  function resolve(ix, query, opts) {
    if (!ix || query == null) return null;
    var q = String(query).trim();
    if (!q) return null;
    if (ix.byId[q]) return ix.byId[q];
    var up = q.toUpperCase();
    if (ix.byTicker[up]) return ix.byTicker[up];
    var bare = /^[A-Z0-9]{1,8}$/.test(up);
    var candidates = [];
    if (bare && opts && opts.allowBare) ix.rows.forEach(function (r) { if (String(r.ticker || '').toUpperCase().split('.')[0] === up) candidates.push(r); });
    if (!candidates.length && !/^[A-Z0-9]{1,6}\.[A-Z]{1,3}$/.test(up)) {
      var f = fold(q);
      if (f.length >= 3) {
        ix.list.forEach(function (x) { if (x.name === f) candidates.push(x.row); });
        if (!candidates.length) ix.list.forEach(function (x) { if ((' ' + x.name + ' ').indexOf(' ' + f + ' ') >= 0) candidates.push(x.row); });
      }
    }
    if (!candidates.length) return null;
    candidates.sort(function (a, b) { return rank(a) - rank(b); });
    return candidates[0];
  }
  function rank(r) {
    var idx = r.indexes || [];
    var lead = idx.some(function (i) { return LEADING.indexOf(i) >= 0; }) ? 0 : 2;
    return lead + (r.country === 'DE' ? 0 : 1);
  }

  /** Leitindex für den Vergleich: DAX für deutsche Werte, sonst der nationale Leitindex, sonst EURO STOXX 50. */
  function referenceIndex(row) {
    var idx = (row && row.indexes) || [];
    if (row && (row.country === 'DE' || idx.some(function (i) { return DE_INDEXES.indexOf(i) >= 0; }))) return 'DAX';
    for (var i = 0; i < LEADING.length; i++) if (idx.indexOf(LEADING[i]) >= 0) return LEADING[i];
    return null;
  }

  /** Gleich gewichteter Durchschnitt der Kursveränderung der Indexwerte im Universum (kein Indexstand). */
  function reference(rows, index) {
    if (!index) return { index: null, available: false, reason: MISSING_TEXT };
    var members = (rows || []).filter(function (r) { return (r.indexes || []).indexOf(index) >= 0; });
    var out = { index: index, available: members.length >= 5, members: members.length,
      method: 'Durchschnitt der ' + members.length + ' ' + index + '-Werte in Vision Universe, gleich gewichtet (nicht der Indexstand)' };
    ['r1m', 'r3m', 'r6m', 'r1y'].forEach(function (k) {
      var v = members.map(function (r) { return num(r[k]); }).filter(function (x) { return x !== null; });
      out[k] = v.length >= 5 ? Math.round(v.reduce(function (a, b) { return a + b; }, 0) / v.length * 100) / 100 : null;
      out[k + 'Count'] = v.length;
    });
    if (!out.available) out.reason = MISSING_TEXT;
    return out;
  }

  var DAX_PROXY = 'iShares Core DAX UCITS ETF (EXS1)';
  function r2(v) { return num(v) === null ? null : Math.round(v * 100) / 100; }
  /**
   * DAX-Vergleich einer Aktie, genau wie die Aktienseite (discover/engines/europe-product.js -> europe-detail.js#enrich):
   * benchmarkComparison(Schlüsse der Aktie in Euro, Schlüsse des DAX-Proxys). Dazu die Rendite des Proxys bis zum
   * letzten Schluss der Aktie (metricsFromCloses, dieselbe Stichtagsregel). Werte in Prozentpunkten wie die Kursspalten;
   * rel* = exp(relative Stärke) - 1, so wie die Aktienseite „Gegenüber dem DAX … in 12 Monaten“ schreibt.
   * @param {Array} points Schlüsse der Aktie (aufsteigend, Euro), @param {object} daxDoc dax.json, @param {object} Detail VUDiscover.EuropeDetail
   * @returns {object|null} null, wenn Reihe, Proxy oder Rechenfunktion fehlt
   */
  /**
   * Renditen des DAX-Proxys bis einschließlich `last` (JJJJ-MM-TT), in Prozentpunkten: metricsFromCloses auf dax.json, dieselbe
   * Stichtagsregel wie die Aktienseite. Eine Zahl für den Aktienvergleich (daxComparison) und für Reports (Vergleich der Treffer).
   * @returns {object|null} {asOf, r1m, r3m, r6m, r1y} oder null, wenn Proxy oder Rechenfunktion fehlt
   */
  function daxReturns(daxDoc, Detail, last) {
    if (!Detail || typeof Detail.metricsFromCloses !== 'function') return null;
    if (!daxDoc || daxDoc.benchmark !== 'DAX' || !Array.isArray(daxDoc.points) || !daxDoc.points.length) return null;
    var upTo = last ? String(last).slice(0, 10) : null, pts = upTo ? daxDoc.points.filter(function (p) { return p[0] <= upTo; }) : daxDoc.points;
    if (pts.length < 2) return null;
    var own = Detail.metricsFromCloses(pts).metrics;
    var pct = function (k) { return num(own[k]) === null ? null : r2(own[k] * 100); };
    return { asOf: pts[pts.length - 1][0], r1m: pct('return1M'), r3m: pct('return3M'), r6m: pct('return6M'), r1y: pct('return12M') };
  }
  function daxComparison(points, daxDoc, Detail) {
    if (!Detail || typeof Detail.benchmarkComparison !== 'function' || typeof Detail.metricsFromCloses !== 'function') return null;
    if (!daxDoc || daxDoc.benchmark !== 'DAX' || !Array.isArray(daxDoc.points) || !daxDoc.points.length || !Array.isArray(points) || points.length < 2) return null;
    var last = String(points[points.length - 1][0]).slice(0, 10);
    var cmp = Detail.benchmarkComparison(points, daxDoc.points);
    var own = daxReturns(daxDoc, Detail, last) || {};
    var rel = function (k) { return num(cmp.metrics[k]) === null ? null : r2((Math.exp(cmp.metrics[k]) - 1) * 100); };
    var pct = function (k) { return num(own[k]); };
    return { asOf: daxDoc.to || null, r1m: pct('r1m'), r3m: pct('r3m'), r6m: pct('r6m'), r1y: pct('r1y'),
      rel1m: rel('relativeStrength1M'), rel3m: rel('relativeStrength3M'), rel6m: rel('relativeStrength6M'), rel1y: rel('relativeStrength12M'),
      beta1y: num(cmp.metrics.beta1Y) };
  }
  /** Vergleich über den DAX-Proxy aus der Zeile (row.dax, vom Screener-Bau); null, wenn er fehlt. */
  function daxReference(row) {
    var d = row && row.dax;
    if (!d || typeof d !== 'object') return null;
    var out = { index: 'DAX', kind: 'DAX_ETF_PROXY', proxy: DAX_PROXY, asOf: d.asOf || null,
      method: 'DAX über den ETF ' + DAX_PROXY + ', gleiche Rechnung wie die Aktienseite' };
    ['r1m', 'r3m', 'r6m', 'r1y', 'rel1m', 'rel3m', 'rel6m', 'rel1y'].forEach(function (k) { out[k] = num(d[k]); });
    out.beta1y = num(d.beta1y);
    out.available = out.r1y !== null || out.r1m !== null || out.rel1y !== null;
    if (!out.available) out.reason = MISSING_TEXT;
    return out;
  }

  /** Geschäftszahlen aus der Aktiendatei (Form der US-Aktiendatei). Der Datenanbieter wird nicht beim Namen genannt
      (Owner 29.12.2026, docs/legal/WORTWAHL.md Regel 5a); angezeigt wird die Art der Quelle. */
  var SOURCE_LABEL = 'Unternehmensberichte über einen lizenzierten Datenanbieter';
  function fundamentals(doc) {
    var g = doc && doc.geschaeftszahlen, f = doc && doc.fundamentals;
    if (!g || !f || f.available === false) return { available: false, reason: MISSING_TEXT };
    var unit = unitOf(g.einheit), factor = unit ? unit[1] : null;
    var currency = (f.units && f.units.revenue) || (unit && unit[0]) || null;
    var rows = (f.compare && f.compare.rows) || [];
    var rev = rows.filter(function (r) { return r.metric === 'revenue'; })[0];
    var ni = rows.filter(function (r) { return r.metric === 'net_income'; })[0];
    function cmp(r) {
      return r && r.then && r.now && num(r.then.value) !== null && num(r.now.value) !== null
        ? { fromFy: r.then.fy, toFy: r.now.fy, from: r.then.value, to: r.now.value, pct: r.change ? num(r.change.pct) : null, cagr: r.change ? num(r.change.cagr) : null } : null;
    }
    var mc = f.valuation && f.valuation.marketCap;
    /* Boersenwert in der Kurswaehrung (Bewertung, 20.12.2026), nicht in der Berichtswaehrung: AstraZeneca berichtet in USD,
       der Boersenwert ist GBP. Dateien vor dem Reindex tragen keine Waehrung am Boersenwert; dort ist es die Kurswaehrung
       der Einheit. */
    var mcCurrency = mc ? (mc.currency || (unit && unit[0]) || null) : null;
    return {
      available: true, currency: currency, asOf: doc.asOf || f.asOf || null, status: g.status || null,
      source: doc.source && doc.source.provider ? SOURCE_LABEL : null,
      period: g.zeitraum || null, ttmThrough: f.ttmThrough || null,
      revenueTTM: factor && num(g.umsatzTTM) !== null ? g.umsatzTTM * factor : null,
      netIncomeTTM: factor && num(g.gewinnTTM) !== null ? g.gewinnTTM * factor : null,
      revenueGrowth: num(g.umsatzWachstum), netIncomeGrowth: num(g.gewinnWachstum),
      netMargin: num(g.marge), eps: num(g.gewinnJeAktie),
      pe: g.kgvStatus === 'CALCULATED' ? num(g.kgv) : null,
      dividendYield: g.dividendenRenditeStatus === 'CALCULATED' ? num(g.dividendenRendite) : null,
      fcfMargin: doc.metrics ? num(doc.metrics.f_fcfMargin) : null,
      marketCap: mc ? num(mc.value) : null, marketCapCurrency: mcCurrency,
      revenue: cmp(rev), netIncome: cmp(ni),
      hook: doc.hook && doc.hook.text ? doc.hook.text : null,
      stale: !!doc.fundamentalStale || g.status === 'STALE_FUNDAMENTALS'
    };
  }

  /**
   * Kurzform einer Aktie.
   * @param {object} row   Zeile aus universe-EUROPE.json
   * @param {object|null} doc  Aktiendatei mit Geschäftszahlen (oder null)
   * @param {object[]} rows   alle Zeilen (für den Indexvergleich)
   */
  function brief(row, doc, rows) {
    if (!row) return null;
    var refIndex = referenceIndex(row);
    var fund = fundamentals(doc);
    var missing = [];
    if (num(row.price) === null) missing.push('Schlusskurs');
    ['r1m', 'r1y'].forEach(function (k) { if (num(row[k]) === null) missing.push(k === 'r1m' ? 'Kursveränderung 1 Monat' : 'Kursveränderung 1 Jahr'); });
    if (!fund.available) missing.push('Geschäftszahlen');
    var ref = daxReference(row) || reference(rows, refIndex);
    if (!ref.available) missing.push('Indexvergleich');
    return {
      version: VERSION, region: 'EUROPE', securityId: row.securityId, ticker: row.ticker, name: row.name, isin: row.isin || null,
      country: row.country || null, mic: row.mic || null, indexes: row.indexes || [], logoKey: row.logoKey || null,
      href: row.href || null,
      price: num(row.price), currency: row.currency || null, originalCurrency: row.originalCurrency || null,
      converted: row.currency === 'EUR' && !!row.originalCurrency, inEuro: row.currency === 'EUR', asOf: row.asOf || null,
      r1m: num(row.r1m), r3m: num(row.r3m), r6m: num(row.r6m), r1y: num(row.r1y), fromHigh52w: num(row.fromHigh52w),
      reference: ref, fundamentals: fund, missing: missing
    };
  }

  /* ------------------------------------------------------------ Text */
  function de(v, d) { return v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  var SIGN = { EUR: '€', USD: '$', GBP: '£', CHF: 'CHF', SEK: 'SEK', DKK: 'DKK', NOK: 'NOK', GBX: 'GBX' };
  function money(v, cur) {
    if (num(v) === null) return MISSING_TEXT;
    var s = SIGN[cur] || cur || '', a = Math.abs(v), neg = v < 0 ? '−' : '';
    if (a >= 1e12) return neg + de(a / 1e12, 2) + ' Bio. ' + s;
    if (a >= 1e9) return neg + de(a / 1e9, 1) + ' Mrd. ' + s;
    if (a >= 1e6) return neg + de(a / 1e6, 0) + ' Mio. ' + s;
    return neg + de(a, 2) + ' ' + s;
  }
  /** Prozentpunkte der Kursspalten (18,9 = +18,9 %). */
  function pp(v) { return num(v) === null ? MISSING_TEXT : (v > 0 ? '+' : v < 0 ? '−' : '') + de(Math.abs(v), 1) + ' %'; }
  /** Anteile (0,208 = 20,8 %). */
  function share(v) { return num(v) === null ? MISSING_TEXT : (v < 0 ? '−' : '') + de(Math.abs(v * 100), 1) + ' %'; }
  function dateDe(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? m[3] + '.' + m[2] + '.' + m[1] : ''; }
  /** Kurzname für Sätze: Rechtsform weg, GROSSSCHREIBUNG des Katalogs als Eigenname (DEUTSCHE BANK -> Deutsche Bank, Kürzel bis 3 Buchstaben bleiben). */
  function shortName(n) {
    var s = String(n || '').replace(/\s+(SE|AG)\s*&\s*Co\.?\s*KGaA$/i, '').replace(/\s+Kommanditgesellschaft auf Aktien$/i, '').replace(/\s+(Aktiengesellschaft|AG|SE|KGaA|N\.V\.|S\.A\.|SA|plc|ASA|AB|A\/S|Oyj)\.?$/i, '').trim();
    if (s === s.toUpperCase()) s = s.split(' ').map(function (w) { return w.length > 3 ? w.charAt(0) + w.slice(1).toLowerCase() : w; }).join(' ');
    return s;
  }

  /** Antwortsätze (deutsch, beschreibend, keine Empfehlung) für KI und Vorlesen. */
  function sentences(b) {
    if (!b) return [];
    var name = shortName(b.name), out = [];
    var cur = b.inEuro ? '€' : (b.currency || '');
    out.push(b.price !== null
      ? name + ' schloss am ' + dateDe(b.asOf) + ' bei ' + de(b.price, 2) + ' ' + cur + (b.converted ? ' (umgerechnet aus ' + b.originalCurrency + ')' : (!b.inEuro ? ' (Börsenwährung; Umrechnung in Euro derzeit nicht möglich)' : '')) + '.'
      : 'Für ' + name + ' liegt kein geprüfter Schlusskurs vor.');
    if (b.r1m !== null || b.r1y !== null) out.push('Kursveränderung: ' + pp(b.r1m) + ' in einem Monat, ' + pp(b.r1y) + ' in einem Jahr.');
    var r = b.reference;
    if (r && r.available && r.kind === 'DAX_ETF_PROXY') {
      if (r.r1m !== null || r.r1y !== null) out.push('Zum Vergleich der DAX (über den ETF EXS1): ' + pp(r.r1m) + ' in einem Monat, ' + pp(r.r1y) + ' in einem Jahr.');
      if (r.rel1y !== null) out.push('Gegenüber dem DAX ' + pp(r.rel1y) + ' in 12 Monaten' + (r.beta1y !== null ? ', Beta ' + de(r.beta1y, 2) : '') + '.');
    } else if (r && r.available && (r.r1y !== null || r.r1m !== null)) out.push('Zum Vergleich die ' + r.index + '-Werte im Schnitt: ' + pp(r.r1m) + ' in einem Monat, ' + pp(r.r1y) + ' in einem Jahr.');
    else if (r && r.index) out.push('Vergleich mit dem ' + r.index + ': ' + MISSING_TEXT + '.');
    var f = b.fundamentals;
    if (f && f.available) {
      out.push('Umsatz der letzten zwölf Monate: ' + money(f.revenueTTM, f.currency) + (f.revenueGrowth !== null ? ' (' + pp(f.revenueGrowth * 100) + ' zum Vorjahr)' : '') +
        ', Gewinn: ' + money(f.netIncomeTTM, f.currency) + (f.netMargin !== null ? ', Nettomarge ' + share(f.netMargin) : '') + '.');
      if (f.pe !== null) out.push('Kurs-Gewinn-Verhältnis: ' + de(f.pe, 1) + '.');
    } else out.push('Geschäftszahlen: ' + MISSING_TEXT + '.');
    return out;
  }


  /* ------------------------------------------------------------ Module
     Owner 21.12.2026: die KI kennt bei europäischen Aktien dieselben Module wie die Aktienseite /aktie/ (aktie/europa.js):
     Quant (quant/data/product/europe-quant-v1.json, build-europe-quant.mjs), Technical (Regel des Moduls: Kurs über/unter der
     50- und 200-Tage-Linie, auf dem geprüften Analyse-Eingang in Euro) und Elliott (Europa-Index der Technical Intelligence,
     „zählbar“ bei elliottApplicable HIGH oder MODERATE wie der Wellen-Index). Nichts wird hier neu geschätzt. */
  var FACTOR_LABEL = { profitability: 'Profitabilität', growth: 'Wachstum', quality: 'Qualität', momentum: 'Momentum', value: 'Bewertung', risk: 'Risiko' };
  var STRONG_BANDS = ['VERY_STRONG', 'STRONG'], WEAK_BANDS = ['VERY_WEAK', 'WEAK'];
  /** Quant-Zeile → {score|null, reason|null, strong[], weak[], count, asOf} oder null. */
  function quantOf(qRow) {
    if (!qRow || !qRow.factors) return null;
    var have = Object.keys(FACTOR_LABEL).filter(function (k) { var f = qRow.factors[k]; return f && f.state !== 'UNAVAILABLE' && num(f.score) !== null; });
    if (!have.length) return null;
    var pick = function (bands) { return have.filter(function (k) { return bands.indexOf(qRow.factors[k].band) >= 0; }).map(function (k) { return FACTOR_LABEL[k]; }); };
    var q = qRow.quantScore;
    return { score: q && num(q.value) !== null ? { value: Math.round(q.value), place: num(q.place), of: num(q.of), band: q.bandLabel || null } : null,
      reason: q && num(q.value) !== null ? null : (qRow.quantScoreText || 'Quant Score nicht verfügbar.'), strong: pick(STRONG_BANDS), weak: pick(WEAK_BANDS), count: have.length, asOf: qRow.asOf || null };
  }
  /** Technical-Urteil aus Tagesschlüssen in Euro (älteste zuerst): dieselben vier Wörter wie das Modul. Unter 200 Tagen null. */
  function trendOf(closes, asOf) {
    var c = (closes || []).filter(function (v) { return num(v) !== null && v > 0; });
    if (c.length < 200) return null;
    var avg = function (n) { var t = 0; for (var i = c.length - n; i < c.length; i++) t += c[i]; return t / n; };
    var last = c[c.length - 1], s50 = avg(50), s200 = avg(200), a50 = last > s50, a200 = last > s200;
    var word = a200 && a50 ? 'Aufwärtstrend intakt' : a200 ? 'Rücksetzer im Aufwärtstrend' : a50 ? 'Erholung im Abwärtstrend' : 'Abwärtstrend';
    return { word: word, dist200: r2((last / s200 - 1) * 100), asOf: asOf || null };
  }
  var ELLIOTT_OK = ['HIGH', 'MODERATE'], KIND_DE = { IMPULSE: 'Impuls', ZIGZAG: 'Zickzack', FLAT: 'Flache Korrektur', TRIANGLE: 'Dreieck', WXY: 'Doppelte Korrektur', DIAGONAL: 'Diagonale' };
  /** Elliott aus dem Europa-Index → {countable, text} oder null (Aktie nicht im Index). */
  function elliottOf(tiDoc, securityId) {
    var rows = tiDoc && Array.isArray(tiDoc.rows) ? tiDoc.rows : [];
    var r = rows.filter(function (x) { return x && x.t === securityId; })[0];
    if (!r) {
      var sk = tiDoc && Array.isArray(tiDoc.skipped) ? tiDoc.skipped.filter(function (x) { return x && x.t === securityId; })[0] : null;
      return sk ? { countable: false, text: 'Keine Zählung: ' + (sk.text || 'die Kursreihe reicht für das Wellenbild nicht aus.') } : null;
    }
    if (ELLIOTT_OK.indexOf(r.elliottApplicable) < 0) return { countable: false, text: 'Keine Zählung: der Chart verläuft zu unruhig für eine belastbare Lesart.', asOf: r.asOf || null };
    var parts = String(r.elliott || '').split(':'), kind = KIND_DE[parts[0]] || parts[0], wave = parts[1] && parts[1] !== 'done' ? parts[1] : null;
    return { countable: true, text: 'Zählbar: ' + kind + (wave ? ', Welle ' + wave : ', abgeschlossen') + (r.direction === 'BULLISH' ? ', nach oben' : r.direction === 'BEARISH' ? ', nach unten' : '') +
      (num(r.invalidation) !== null ? '; ungültig unter ' + de(r.invalidation, 2) + ' € (Wochenschluss)' : '') + '. Experimentelles Strukturmodell.', asOf: r.asOf || null };
  }
  /** Sätze zu den Modulen (für Antwort und Vorlesen). m: {quant, technical, elliott}; fehlt ein Modul, steht „keine Daten“. */
  function moduleSentences(b, m) {
    var name = shortName(b && b.name), out = [], q = m && m.quant, t = m && m.technical, e = m && m.elliott;
    if (q) out.push(q.score ? 'Quant Score ' + q.score.value + ' von 100' + (q.score.place && q.score.of ? ', Platz ' + q.score.place + ' von ' + q.score.of + ' bewerteten europäischen Aktien' : '') + (q.score.band ? ' (' + q.score.band + ')' : '') + '.'
      : q.reason.replace(/\.?$/, '.'));
    if (q && (q.strong.length || q.weak.length)) out.push('Eigenschaften: ' + [q.strong.length ? 'stark bei ' + q.strong.join(', ') : '', q.weak.length ? 'schwach bei ' + q.weak.join(', ') : ''].filter(Boolean).join('; ') + '.');
    if (!q) out.push('Quant: ' + MISSING_TEXT + '.');
    out.push(t ? 'Technical: ' + t.word + ' (' + pp(t.dist200) + ' zur 200-Tage-Linie).' : 'Technical: ' + MISSING_TEXT + ' für ' + name + '.');
    out.push(e ? 'Elliott: ' + e.text : 'Elliott: ' + MISSING_TEXT + '.');
    return out;
  }

  return { VERSION: VERSION, MISSING_TEXT: MISSING_TEXT, VENUE: VENUE, venue: venue, LEADING: LEADING, fold: fold, indexRows: indexRows, resolve: resolve, referenceIndex: referenceIndex,
    reference: reference, daxReturns: daxReturns, daxComparison: daxComparison, daxReference: daxReference, DAX_PROXY: DAX_PROXY, fundamentals: fundamentals, brief: brief, sentences: sentences, money: money, pp: pp, share: share, dateDe: dateDe, shortName: shortName,
    FACTOR_LABEL: FACTOR_LABEL, quantOf: quantOf, trendOf: trendOf, elliottOf: elliottOf, moduleSentences: moduleSentences };
});
