/* =========================================================================
   VISION UNIVERSE SCREENER — engine/engine.js

   DIE FILTER-ENGINE (rein, ohne DOM; Browser, Worker und Node)

   Eingabe:  ein Dataset (spaltenbasiert, aus dem Universums-Artefakt oder
             von einem Server-Adapter) und ein validiertes Screen-Modell.
   Ausgabe:  Trefferindizes, Filter-Impact (Trichter), Why-Match, Match-
             Score, Sortierung, Verteilungen.

   Fehlende Werte erfuellen KEINE Bedingung. Der Trichter weist aus, wie
   viele Titel ein Filter wegen fehlender Daten verliert - so bleibt
   sichtbar, ob ein Filter den Markt oder die Datenlage einschraenkt.

   Ausgewertet wird mit der gemeinsamen Abfrage-Engine von /screener/ und
   /technical/ (core/query-engine.js). Hier bleibt, was nur der Screener
   kennt: Feldaufloesung ueber fields.js, Trichtertexte, Why-Match,
   Ranking, Karten und Verteilungen.
   ========================================================================= */
(function (global) {
  'use strict';
  var Fields = global.VUScreenerFields || (typeof require === 'function' ? require('./fields.js') : null);
  var Query = global.VUScreenerQuery || (typeof require === 'function' ? require('./query.js') : null);
  var QE = (global.VUCore && global.VUCore.QueryEngine) || (typeof require === 'function' ? require('../../core/query-engine.js') : null);

  // ------------------------------------------------------------ Dataset
  /* Gruende der Spalte nv (products/screener/producer/build-universe.mjs#negativeValues). */
  var NV_HINT = { LOSS: 'Verlust', NEG_EBITDA: 'EBITDA negativ', NEG_FCF: 'FCF negativ', NEG_EQUITY: 'Eigenkapital negativ', EPS_SHRINK: 'Gewinn schrumpft', NO_EPS: 'kein Gewinn je Aktie gemeldet', NO_EPS_GROWTH: 'kein vergleichbarer Gewinn vor 3 Jahren', FIN_NA: 'für Banken und Versicherer nicht definiert', LENDER_NA: 'für Kreditgeber und Broker nicht definiert',
    NO_DEBT_REPORTED: 'keine Schulden gemeldet', NOT_REPORTED: 'nicht in den SEC-Meldungen', NO_SEC_DATA: 'keine SEC-Finanzdaten',
    EST_NO_DEBT: 'geschätzt, keine Schulden gemeldet', EST_EBITDA_DA_QUARTERS: 'EBITDA geschätzt: Abschreibungen aus Quartalen hochgerechnet', EST_EBITDA_EBIT: 'EBITDA geschätzt: EBIT, Abschreibungen nicht gemeldet',
    SMALL_REVENUE: 'Umsatz unter 50 Mio. $', OUT_OF_BAND: 'Extremwert', FINANCIAL: 'Bilanzgeschäft', REVENUE_FRAGMENT: 'Umsatz unvollständig gemeldet', CHECK_FAILED: 'Prüfung nicht bestanden',
    EST_INDUSTRY_MEDIAN: 'geschätzt: Branchenmedian, keine Herstellungskosten gemeldet',
    EST_EBIT_FROM_PRETAX: 'geschätzt: Vorsteuerergebnis + Zinsen', EST_PRETAX_MARGIN: 'geschätzt: Vorsteuermarge' };
  /* Gruende leerer Bewertungsspalten europaeischer Zeilen (core/europe-fundamentals.js#valuation, Spalte fr). */
  var EU_HINT = { LOSS: 'Verlust', NEG_EQUITY: 'Eigenkapital negativ', NEG_EBITDA: 'EBITDA negativ', NEG_FCF: 'FCF negativ', FIN_NA: 'für Banken und Versicherer nicht definiert',
    NO_DEBT_REPORTED: 'keine Schulden gemeldet', NO_DIVIDEND: 'keine Dividende gemeldet', DIVIDEND_PERIOD_STALE: 'jüngste Dividende noch nicht in den Daten', FX_UNAVAILABLE: 'kein EZB-Kurs für die Berichtswährung',
    NO_CURRENT_SHARE_COUNT: 'keine aktuelle Aktienzahl', IMPLAUSIBLE_SHARE_BASIS: 'Aktienzahl nicht plausibel', EPS_BASIS_UNCLEAR: 'Gewinn je Aktie nicht plausibel', NO_EUR_PRICE: 'kein Kurs in Euro' };
  /* Zurueckgehaltene Bewertung (Spalte vq, products/screener/producer/build-universe.mjs#SHARE_BASIS_COLUMNS). */
  var VQ_WITHHELD = ['mcap', 'ev', 'pe', 'peg', 'ps', 'pb', 'evSales', 'evEbitda', 'pFcf', 'fcfYield', 'eps'];
  var VQ_HINT = { FOREIGN_FILER: 'zurückgehalten: ausländischer Emittent', NON_USD_REPORTING: 'zurückgehalten: Meldung nicht in US-Dollar', IMPLAUSIBLE_SHARE_BASIS: 'zurückgehalten: Aktienzahl nicht plausibel' };
  /* Mehrere Gruende sind mit "+" verbunden (z. B. EST_NO_DEBT+NEG_EBITDA); unbekannte Codes -> kein Hinweis. */
  function nvHint(code) { var p = String(code || '').split('+'), out = []; for (var k = 0; k < p.length; k++) { if (!NV_HINT[p[k]]) return null; out.push(NV_HINT[p[k]]); } return out.join('; '); }
  function createDataset(artifact) {
    if (!artifact || !artifact.cols || !Array.isArray(artifact.cols.s)) throw Error('INVALID_DATASET');
    var cols = artifact.cols;
    var derived = {};
    derived.region = cols.co.map(function (c) { return c ? (Fields.REGION_OF[c] || 'OTHER') : null; });
    derived.year = cols.ipo.map(function (d) { var y = d ? Number(String(d).slice(0, 4)) : NaN; return isFinite(y) ? y : null; });
    var ds = QE.createDataset(artifact, function (fieldId) {
      var f = Fields.field(fieldId);
      if (!f || !f.available) return null;
      return f.derive === 'region' ? derived.region : f.derive === 'year' ? derived.year : cols[f.col];
    });
    var n = ds.size, column = ds.column;
    ds.name = function (i) { return cols.n[i]; };
    ds.value = function (fieldId, i) { var c = column(fieldId); return c ? c[i] : null; };
    /* Leere Kennzahl: rechnerischer Wert mit Grund aus der Spalte nv (negativer Nenner,
       geschaetzte Schulden; nur Anzeige, Owner 05.12.2026). Filter und Ranglisten lesen ds.value. */
    ds.alt = function (fieldId, i) {
      var f = Fields.field(fieldId), nv = cols.nv && cols.nv[i];
      if (!f || !f.col || !nv) return null;
      for (var j = 0; j + 2 < nv.length; j += 3) if (nv[j] === f.col && (nv[j + 1] === null || typeof nv[j + 1] === 'number') && nvHint(nv[j + 2])) return { v: nv[j + 1], code: nv[j + 2], hint: nvHint(nv[j + 2]) };
      return null;
    };
    /* Wert; sonst Naeherung mit Grund oder nur der Grund (nie ein Minus oder eine 0 als Ersatz, Owner 05.12.2026);
       ohne bekannten Grund der allgemeine (zurueckgehaltene Bewertung, nicht in den SEC-Meldungen). */
    var noFundamentals = function (i) { return ['revenue', 'cash', 'eps', 'netMargin'].every(function (c) { return !cols[c] || cols[c][i] === null || cols[c][i] === undefined; }); };
    ds.text = function (fieldId, i, opts) {
      var v = ds.value(fieldId, i);
      /* Europa-Zeilen (adapters.js#mergeEurope): Kurs und Geldbetraege der Geschaeftszahlen in der Anzeigewaehrung (Euro);
         leere Kennzahlen mit dem Grund aus der Europa-Rechnung (Spalte fr), ohne SEC-Hinweis. */
      var cur = cols.cur && cols.cur[i], fu = Fields.field(fieldId);
      if (v !== null && v !== undefined) { var t = Fields.format(fieldId, v, opts); return fu && fu.unit === 'usd' && cur && cur !== 'USD' ? t.replace(/\$$/, cur === 'EUR' ? '\u20ac' : cur) : t; }
      if (cols.rg && cols.rg[i] === 'EUROPE') {
        var fr = cols.fr && cols.fr[i], code = fu && fu.col && fr ? fr[fu.col] : null;
        if (code && EU_HINT[code]) return EU_HINT[code];
        if (fu && fu.source === 'fundamentals' && !(cols.rc && cols.rc[i])) return 'keine Geschäftszahlen';
        return Fields.format(fieldId, null);
      }
      var a = ds.alt(fieldId, i);
      if (a) return a.v === null ? a.hint : Fields.format(fieldId, a.v, opts).replace(/^-/, '\u2212') + ' (' + a.hint + ')';
      var f = Fields.field(fieldId), vq = cols.vq && cols.vq[i];
      if (f && vq && vq !== 'OK' && VQ_WITHHELD.indexOf(f.col) >= 0) return VQ_HINT[vq] || 'Bewertung zurückgehalten';
      if (f && f.source === 'fundamentals') return noFundamentals(i) ? 'keine SEC-Fundamentaldaten' : 'nicht in den SEC-Meldungen';
      return Fields.format(fieldId, null);
    };
    ds.coverage = function (fieldId) {
      var c = column(fieldId); if (!c) return 0;
      var k = 0; for (var j = 0; j < n; j++) if (c[j] !== null && c[j] !== undefined) k++; return k;
    };
    /* Geldspalten (unit usd) im Vergleich: US-Zeilen stehen in US-Dollar, Europa-Zeilen in ihrer Anzeigewaehrung (cur, Euro).
       Filter, Sortierung und Verteilung vergleichen in US-Dollar: Europa-Betraege mit dem einen EZB-Kurs des Europa-Universums
       (meta.europe.compare, zentraler FX-Layer); ohne Kurs fuer die Waehrung kein Vergleichswert (null), nie Euro als Dollar.
       Ohne Europa-Zeilen ist es dieselbe Spalte (gleiches Objekt): US-Ergebnisse bleiben byte-gleich. Angezeigt wird ds.value. */
    var cmpCache = {};
    ds.compareColumn = function (fieldId) {
      var c = column(fieldId), f = Fields.field(fieldId), cur = cols.cur;
      if (!c || !f || f.unit !== 'usd' || !cur) return c;
      if (cmpCache[fieldId]) return cmpCache[fieldId];
      var eu = artifact.europe, per = (eu && eu.compare && eu.compare.currency === 'USD' && eu.compare.perUnit) || {}, out = null;
      for (var j = 0; j < n; j++) {
        var k = cur[j];
        if (!k || k === 'USD' || c[j] === null || c[j] === undefined) continue;
        if (!out) out = c.slice();
        out[j] = per[k] > 0 ? c[j] * per[k] : null;
      }
      return (cmpCache[fieldId] = out || c);
    };
    ds._pct = {};
    return ds;
  }

  function isAvailable(ds, fieldId) {
    var f = Fields.field(fieldId);
    if (!f || !f.available) return false;
    var c = ds.column(fieldId);
    if (!c) return false;
    for (var i = 0; i < c.length; i++) if (c[i] !== null && c[i] !== undefined) return true;
    return false;
  }

  // ------------------------------------------------------------ Praedikate
  /** true | false | null (null = kein Wert vorhanden) */
  function compile(ds, filter) {
    var f = Fields.field(filter.field), c = ds.compareColumn ? ds.compareColumn(filter.field) : ds.column(filter.field);
    if (!f || !c) return function () { return null; };
    if (f.kind === 'enum') return QE.predicate(c, filter, { kind: 'enum', listOnly: !!f.multi });
    if (f.kind === 'bool') return QE.predicate(c, filter, { kind: 'bool' });
    return QE.predicate(c, filter, { kind: 'number', eqTol: Math.max(Math.abs(filter.value) * 0.005, f.unit === 'pct' ? 0.0005 : 0.005) });
  }

  /**
   * Wertet einen Screen aus.
   * @returns {{indices:number[], count, universe, funnel, perFilter, groups}}
   */
  function evaluate(ds, q) {
    var n = ds.size, compiled = {}, perFilter = {};
    Query.filters(q).forEach(function (f) { compiled[f.id] = compile(ds, f); });
    Query.filters(q).forEach(function (f) { perFilter[f.id] = QE.tally(n, compiled[f.id]); });
    var r = QE.run(n, q, compiled, {
      filterStep: function (f, g) { return { kind: 'filter', filterId: f.id, groupId: g.id, label: Fields.describeFilter(f) }; },
      groupStep: function (g, gi, standalone) { return { kind: 'group', groupId: g.id, label: (g.name || 'Gruppe ' + (gi + 1)) + (standalone ? ' – allein' : ' (ODER)') }; }
    });
    return { indices: r.indices, count: r.indices.length, universe: n, funnel: r.funnel, perFilter: perFilter, groups: r.groups };
  }

  /** Why Match: jede Bedingung mit gemessenem Wert. */
  function why(ds, q, i) {
    return q.groups.map(function (g, gi) {
      return {
        groupId: g.id, name: g.name || (q.groups.length > 1 ? 'Gruppe ' + (gi + 1) : ''), op: g.op,
        items: g.filters.map(function (f) {
          var def = Fields.field(f.field), raw = ds.value(f.field, i), r = compile(ds, f)(i);
          var shown;
          if (raw === null || raw === undefined) shown = 'Keine Daten';
          else if (def.kind === 'enum') shown = def.multi ? raw.map(function (v) { return Fields.enumLabel(def, v); }).join(', ') : Fields.enumLabel(def, raw);
          /* Europa-Zeilen: Geldbetrag in ihrer Anzeigewaehrung (Euro), wie ds.text; US unveraendert. */
          else shown = def.unit === 'usd' && ds.cols.cur && ds.cols.cur[i] && ds.cols.cur[i] !== 'USD' ? ds.text(f.field, i) : Fields.format(def, raw, { signed: def.unit === 'pct' });
          return { filter: f, field: def, label: Fields.describeFilter(f), value: raw, shown: shown, pass: r };
        })
      };
    }).filter(function (g) { return g.items.length; });
  }

  // ------------------------------------------------------------ Ranking
  /** Komponenten je Familie: [Feld, Richtung]. Offen gelegt in der Oberflaeche. */
  var FAMILY_COMPONENTS = {
    momentum: [['perf6m', 1], ['perf1y', 1], ['relativeStrengthPct', 1], ['distance52wHigh', 1]],
    growth: [['revenueGrowth', 1], ['revenueCagr3', 1], ['epsGrowth', 1]],
    quality: [['grossMargin', 1], ['fcfMargin', 1], ['roe', 1], ['roic', 1]],
    value: [['pe', -1], ['ps', -1], ['evEbitda', -1], ['fcfYield', 1]]
  };
  var FAMILY_LABELS = { momentum: 'Momentum', growth: 'Wachstum', quality: 'Qualität', value: 'Bewertung' };

  /** Perzentil 0-100 je Titel im GESAMTEN Universum (stabil, unabhaengig vom Filter). */
  function percentiles(ds, fieldId, dir) {
    var key = fieldId + ':' + dir;
    if (ds._pct[key]) return ds._pct[key];
    var c = ds.column(fieldId), n = ds.size, out = new Float32Array(n).fill(NaN);
    if (!c) return (ds._pct[key] = out);
    /* Europa-Zeilen (adapters.js#mergeEurope) bilden ihr eigenes Vergleichsfeld: US-Perzentile bleiben exakt die des
       US-Universums, europaeische Titel werden unter europaeischen eingeordnet. */
    var rg = ds.cols && ds.cols.rg, groups = { us: [] };
    for (var i = 0; i < n; i++) {
      var v = c[i];
      if (v === null || v === undefined) continue;
      if (dir < 0 && v <= 0) continue; // negatives KGV etc. ist keine "guenstige" Bewertung
      var g = rg && rg[i] ? rg[i] : 'us';
      (groups[g] || (groups[g] = [])).push(i);
    }
    Object.keys(groups).forEach(function (g) {
      var idx = groups[g];
      idx.sort(function (a, b) { return (c[a] - c[b]) * dir; });
      var m = idx.length;
      for (var r = 0; r < m; r++) out[idx[r]] = m > 1 ? (r / (m - 1)) * 100 : 50;
    });
    return (ds._pct[key] = out);
  }
  function familyScore(ds, family, i) {
    var comps = FAMILY_COMPONENTS[family], sum = 0, k = 0;
    comps.forEach(function (c) { var p = percentiles(ds, c[0], c[1])[i]; if (!isNaN(p)) { sum += p; k++; } });
    return k ? { score: sum / k, used: k, of: comps.length } : null;
  }
  /** Match 0-100 nach Nutzergewichtung. Kein Anlageurteil. */
  function match(ds, q, i) {
    var w = q.ranking.weights, total = 0, acc = 0, parts = {};
    Query.FAMILIES.forEach(function (fam) {
      if (!(w[fam] > 0)) return;
      var s = familyScore(ds, fam, i);
      parts[fam] = s;
      if (s) { acc += s.score * w[fam]; total += w[fam]; }
    });
    var want = Query.FAMILIES.filter(function (f) { return w[f] > 0; }).length;
    var have = Object.keys(parts).filter(function (k) { return parts[k]; }).length;
    if (!total) return { score: null, parts: parts, families: have, of: want };
    return { score: acc / total, parts: parts, families: have, of: want };
  }

  // ------------------------------------------------------------ Sortierung
  function sortIndices(ds, q, indices) {
    var s = q.sort, dir = s.dir === 'asc' ? 1 : -1, arr = indices.slice();
    var key;
    if (s.field === 'match') {
      var cache = {};
      key = function (i) { if (!(i in cache)) { var m = match(ds, q, i).score; cache[i] = m; } return cache[i]; };
    } else if (s.field === 'name') {
      return arr.sort(function (a, b) { return String(ds.name(a)).localeCompare(String(ds.name(b)), 'de') * dir; });
    } else {
      var c = (ds.compareColumn ? ds.compareColumn(s.field) : ds.column(s.field)) || ds.compareColumn('marketCap') || ds.column('marketCap');
      key = function (i) { return c[i]; };
    }
    var mcap = ds.cols.mcap;
    return arr.sort(QE.compareBy(key, dir, function (v) { return v === null || v === undefined || isNaN(v); },
      function (a, b) { return (mcap[b] || 0) - (mcap[a] || 0); }));
  }

  // ------------------------------------------------------------ Adaptive Karten
  var FOCUS_METRICS = {
    momentum: ['perf6m', 'distance52wHigh', 'relativeVolume', 'priceVsSma200'],
    growth: ['revenueGrowth', 'epsGrowth', 'revenueCagr3', 'grossMargin'],
    value: ['pe', 'evEbitda', 'fcfYield', 'ps'],
    quality: ['roic', 'fcfMargin', 'grossMargin', 'debtToEquity'],
    base: ['marketCap', 'revenueGrowth', 'perf6m', 'pe']
  };
  var GROUP_FOCUS = { momentum: 'momentum', technical: 'momentum', growth: 'growth', valuation: 'value', quality: 'quality', balance: 'quality' };
  function focus(q) {
    var score = { momentum: 0, growth: 0, value: 0, quality: 0 };
    Query.filters(q).forEach(function (f) { var g = GROUP_FOCUS[Fields.field(f.field).group]; if (g) score[g] += 1; });
    if (q.ranking && q.ranking.enabled) Query.FAMILIES.forEach(function (k) { score[k] += (q.ranking.weights[k] || 0) / 25; });
    var best = 'base', top = 0;
    Object.keys(score).forEach(function (k) { if (score[k] > top) { top = score[k]; best = k; } });
    return best;
  }
  /** Bis zu `max` Kennzahlen fuer Karten: zuerst gefilterte Zahlen, dann der Fokus. */
  function cardMetrics(q, max) {
    max = max || 4;
    var out = [];
    function push(id) { var f = Fields.field(id); if (f && f.available && f.kind === 'number' && out.indexOf(id) < 0 && out.length < max) out.push(id); }
    if (!q.focus || q.focus === 'auto') Query.filters(q).forEach(function (f) { if (f.field !== 'ipoYear') push(f.field); });
    FOCUS_METRICS[q.focus && q.focus !== 'auto' ? q.focus : focus(q)].forEach(push);
    FOCUS_METRICS.base.forEach(push);
    return out;
  }

  // ------------------------------------------------------------ Verteilungen
  function quantile(sorted, p) { if (!sorted.length) return null; var idx = (sorted.length - 1) * p, lo = Math.floor(idx), hi = Math.ceil(idx); return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo); }
  /** Histogramm einer Kennzahl im Universum (fuer die Filter-Detailansicht). */
  function histogram(ds, fieldId, bins) {
    bins = bins || 28;
    var f = Fields.field(fieldId), c = ds.compareColumn ? ds.compareColumn(fieldId) : ds.column(fieldId);
    if (!f || !c || f.kind !== 'number') return null;
    var vals = [];
    for (var i = 0; i < ds.size; i++) { var v = c[i]; if (v !== null && v !== undefined && isFinite(v)) vals.push(v); }
    if (!vals.length) return { bins: [], total: 0, missing: ds.size, lo: 0, hi: 0, log: false };
    vals.sort(function (a, b) { return a - b; });
    var log = f.scale === 'log' && quantile(vals, 0.01) > 0;
    var lo = f.domain ? f.domain[0] : quantile(vals, 0.02), hi = f.domain ? f.domain[1] : quantile(vals, 0.98);
    if (log) { lo = Math.max(quantile(vals, 0.01), 1e-9); hi = quantile(vals, 0.995); }
    if (!(hi > lo)) hi = lo + 1;
    var tf = log ? Math.log10 : function (x) { return x; };
    var a = tf(lo), b = tf(hi), w = (b - a) / bins, out = [];
    for (var k = 0; k < bins; k++) out.push({ lo: log ? Math.pow(10, a + k * w) : a + k * w, hi: log ? Math.pow(10, a + (k + 1) * w) : a + (k + 1) * w, count: 0 });
    var below = 0, above = 0;
    vals.forEach(function (v) {
      if (log && v <= 0) { below++; return; }
      var t = (tf(v) - a) / w, k = Math.floor(t);
      if (k < 0) { below++; k = 0; } else if (k >= bins) { above++; k = bins - 1; }
      out[k].count++;
    });
    return { bins: out, total: vals.length, missing: ds.size - vals.length, lo: lo, hi: hi, log: log, below: below, above: above,
      median: quantile(vals, 0.5), p10: quantile(vals, 0.1), p90: quantile(vals, 0.9) };
  }
  /** Werte eines Enum-Feldes mit Anzahl im Universum. */
  function enumOptions(ds, fieldId) {
    var f = Fields.field(fieldId), c = ds.column(fieldId);
    if (!f || !c) return [];
    var counts = Object.create(null), missing = 0;
    for (var i = 0; i < ds.size; i++) {
      var v = c[i];
      if (v === null || v === undefined) { missing++; continue; }
      (f.multi ? v : [v]).forEach(function (x) { counts[x] = (counts[x] || 0) + 1; });
    }
    var dict = ds.meta && ds.meta.dict;
    return Object.keys(counts).map(function (k) { return { value: k, label: Fields.enumLabel(f, k, dict), count: counts[k] }; })
      .sort(function (a, b) { return b.count - a.count || a.label.localeCompare(b.label, 'de'); });
  }

  /** Veraenderung zwischen zwei Laeufen eines gespeicherten Screens. */
  function diff(previous, current) {
    var prev = new Set(previous || []), cur = new Set(current || []);
    var added = [], removed = [], unchanged = [];
    cur.forEach(function (s) { (prev.has(s) ? unchanged : added).push(s); });
    prev.forEach(function (s) { if (!cur.has(s)) removed.push(s); });
    return { added: added, removed: removed, unchanged: unchanged };
  }

  var API = {
    VERSION: 'vu-screener-engine-1.0.0',
    createDataset: createDataset, isAvailable: isAvailable, compile: compile, evaluate: evaluate, why: why,
    FAMILY_COMPONENTS: FAMILY_COMPONENTS, FAMILY_LABELS: FAMILY_LABELS, percentiles: percentiles, familyScore: familyScore, match: match,
    sortIndices: sortIndices, focus: focus, cardMetrics: cardMetrics, FOCUS_METRICS: FOCUS_METRICS,
    histogram: histogram, enumOptions: enumOptions, diff: diff
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.VUScreenerEngine = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
