/* =========================================================================
   VISION UNIVERSE SCREENER — engine/adapters.js

   DATENADAPTER (austauschbar)

   Die Oberflaeche spricht ausschliesslich mit einem ScreenerAdapter:

     adapter.info()                          -> { id, mode, asOf, universe, count }
     adapter.load()                          -> Promise<void>
     adapter.loadMeta()                      -> Promise<info()-Form | null>
         nur Kopfdaten (ohne Spalten) fuer die Startansicht, bevor das
         ganze Universum geladen ist; ersetzt load() nie.
     adapter.screen(query, { offset, limit })-> Promise<ScreenResult>
         ScreenResult = { total, universe, funnel, perFilter,
                          rows: [{ i, symbol }], order: [i...] }
     adapter.dataset()                       -> spaltenbasiertes Dataset (lokal) oder null
     adapter.research(symbol)                -> Promise<StockResearch | null>
     adapter.series(symbol)                  -> Promise<[[date, close]] | null>

   StaticUniverseAdapter  - heute produktiv: statisches JSON-Artefakt,
                            Auswertung im Browser (5.400 Titel < 10 ms).
   RemoteScreenerAdapter  - vorbereitet: dieselbe Query als JSON an eine
                            Server-API (server-side screening, Index,
                            Pagination, Caching). Nicht aktiv, solange kein
                            Endpunkt konfiguriert ist.

   PROVIDER_FIELD_MAP dokumentiert, aus welcher Quelle ein externer
   Anbieter (FMP, Twelve Data, Massive) ein Feld liefern wuerde. Es gibt
   hier KEINE Aufrufe an diese Anbieter und keine Schluessel.
   ========================================================================= */
(function (global) {
  'use strict';
  var Engine = global.VUScreenerEngine || (typeof require === 'function' ? require('./engine.js') : null);
  /* Eine Identitaetsregel fuer alle Produkte (core/identity.js, ADR-001). */
  var Identity = (global.VUCore && global.VUCore.Identity) || (typeof require === 'function' ? require('../../core/identity.js') : null);
  var Fields = global.VUScreenerFields || (typeof require === 'function' ? require('./fields.js') : null);

  function fetchJson(url, opts) {
    return fetch(url, Object.assign({ cache: 'default' }, opts || {})).then(function (r) {
      if (!r.ok) { var e = new Error('HTTP_' + r.status); e.status = r.status; throw e; }
      return r.json();
    });
  }

  // ---------------------------------------------------------------- Europa
  /* Europa im Haupt-Screener (Owner 20.12.2026: „Screener … genauso wie bei US-Aktien“): die Zeilen des Europa-Universums
     (products/screener/producer/build-europe.mjs, vu-screener-europe-1, Kurse in Euro) haengen sich an die US-Tabelle an.
     Gefuellt werden nur die Spalten, die Europa belegt: Name, Kuerzel, Boerse, Boersenland, Index, Kurs, Tagesveraenderung,
     1M/3M/6M/1J, Abstand zum 52W-Hoch und zur 50-Tage-Linie (Prozent -> Verhaeltnis wie die US-Spalten). Alles andere bleibt
     null (keine SEC-Zahlen, kein Supertrader fuer Europa; Quant, Technik und Chartbild seit 21.12.2026, siehe unten). Neue Spalten nur fuer die Darstellung: rg (Region),
     eu (securityId), ei (instrumentId), cur (Anzeigewaehrung), ou (Boersenwaehrung vor der Umrechnung); bei US-Zeilen null.
     Fehlt die Datei oder passt das Schema nicht, bleibt der Screener beim US-Universum. */
  var EUROPE_SCHEMA = 'vu-screener-europe-1';
  var EU_SECURITY_ID = /^ref_[A-Z0-9_]+_[A-Z0-9]{4}$/;
  function ratio(v) { return typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 10000 : null; }
  /* Fundamentalspalten, die eine Europa-Zeile tragen darf (Namen wie im US-Universum; divYld nur Europa). */
  var FUND_COLS = {};
  ['mcap', 'ev', 'revGrowth', 'revCagr3', 'revCagr10', 'epsGrowth', 'epsCagr3', 'niGrowthTtm', 'fcfGrowth', 'marginExp3y', 'grossMargin', 'opMargin',
    'netMargin', 'fcfMargin', 'roe', 'roa', 'roic', 'cashConversion', 'curRatio', 'intCov', 'altZ', 'pioF', 'divGr', 'divYrs', 'payout', 'debtToEquity',
    'netDebtEbitda', 'cash', 'totalDebt', 'netCash', 'revenue', 'fcf', 'eps', 'pe', 'peg', 'ps', 'pb', 'evSales', 'evEbitda', 'pFcf', 'fcfYield', 'divYld']
    .forEach(function (k) { FUND_COLS[k] = true; });
  /* Quant- und Technik-Spalten einer Europa-Zeile (Namen wie im US-Universum, products/screener/producer/build-universe.mjs#COLUMNS). */
  var EU_COLS = {};
  ['fQuality', 'fGrowth', 'fMomentum', 'fValue', 'fProfitability', 'fRevisions', 'fRisk', 'fAvail', 'rsi14', 'macdHist', 'sma50vs200', 'distEma21', 'bollB',
    'perf1w', 'perfYtd', 'distSma200'].forEach(function (k) { EU_COLS[k] = true; });
  function mergeEurope(a, e) {
    if (!a || !a.cols || !e || e.schema !== EUROPE_SCHEMA || !Array.isArray(e.rows)) return 0;
    var cols = a.cols, n = cols.s.length, extra = ['rg', 'eu', 'ei', 'cur', 'ou', 'rc', 'fr', 'divYld'], seen = {};
    extra.forEach(function (k) { if (!cols[k]) { cols[k] = new Array(n); for (var j = 0; j < n; j++) cols[k][j] = null; } });
    cols.s.forEach(function (s) { seen[s] = true; });
    var keys = Object.keys(cols), added = 0;
    e.rows.forEach(function (r) {
      if (!r || !EU_SECURITY_ID.test(r.securityId || '') || !r.ticker || seen[r.ticker] || !(r.price > 0)) return;
      seen[r.ticker] = true;
      var v = { s: r.ticker, n: r.name || r.ticker, ex: r.exchange || r.mic || null, co: r.exchangeCountry || null, cls: 'EQUITY_COMMON',
        idx: Array.isArray(r.indexes) && r.indexes.length ? r.indexes.slice() : null, sec: r.sector || r.sec || null, sic2: r.sic2 || null, th: Array.isArray(r.themes) && r.themes.length ? r.themes.slice() : null, thx: Array.isArray(r.themes) && r.themes.length ? r.themes.slice() : null, price: r.price, chg1d: ratio(r.r1d), perf1m: ratio(r.r1m), perf3m: ratio(r.r3m),
        perf6m: ratio(r.r6m), perf1y: ratio(r.r1y), dist52wH: ratio(r.fromHigh52w), distSma50: ratio(r.vsSma50),
        rg: 'EUROPE', eu: r.securityId, ei: r.instrumentId || null, cur: r.currency || null, ou: r.originalCurrency || null };
      /* Quant Europa, Technik auf Schlusskursen, Chartbild und relative Staerke gegen den DAX (Owner 21.12.2026: Quant-,
         Technik- und Elliott-Filter gelten auch fuer Europa; products/screener/producer/build-europe.mjs). Spaltennamen wie US. */
      if (r.quant && typeof r.quant === 'object') Object.keys(r.quant).forEach(function (k) { if (EU_COLS[k] && typeof r.quant[k] === 'number' && isFinite(r.quant[k])) v[k] = r.quant[k]; });
      if (r.tech && typeof r.tech === 'object') Object.keys(r.tech).forEach(function (k) { if (EU_COLS[k] && typeof r.tech[k] === 'number' && isFinite(r.tech[k])) v[k] = r.tech[k]; });
      ['tiOut', 'tiStr', 'tiEw'].forEach(function (k) { if (typeof r[k] === 'string' && r[k]) v[k] = r[k]; });
      if (typeof r.rsPct === 'number' && isFinite(r.rsPct)) v.rsPct = r.rsPct;
      /* Geschaeftszahlen (Fiscal.ai, products/screener/producer/europe-fundamentals.mjs): dieselben Spalten wie die
         US-Zeilen, Betraege in Euro; rc = Berichtswaehrung, fr = Gruende leerer Bewertungsspalten. */
      if (r.fund && typeof r.fund === 'object') {
        Object.keys(r.fund).forEach(function (k) { if (FUND_COLS[k] && typeof r.fund[k] === 'number' && isFinite(r.fund[k])) v[k] = r.fund[k]; });
        v.rc = r.reportingCurrency || null;
        v.fr = r.fundReasons || null;
      }
      keys.forEach(function (k) { var x = v[k]; cols[k].push(x === undefined ? null : x); });
      added++;
    });
    a.count = cols.s.length;
    /* Vergleichskurs der Geldfilter (products/screener/producer/build-europe.mjs, currency.compare): Euro -> US-Dollar, nur fuer den
       Vergleich (engine.js#compareColumn); fehlt er, nehmen Europa-Zeilen an Geldfiltern nicht teil. */
    var cmp = e.currency && e.currency.compare;
    a.europe = { schema: e.schema, asOf: e.asOf || null, count: added, currency: e.currency || null,
      compare: cmp && cmp.currency === 'USD' && cmp.perUnit && cmp.perUnit.EUR > 0 ? { currency: 'USD', perUnit: { EUR: cmp.perUnit.EUR }, asOf: cmp.asOf || null, source: cmp.source || null } : null,
      fundamentals: e.fundamentals ? { withData: e.fundamentals.withData, convertedFromOther: e.fundamentals.convertedFromOther, source: e.fundamentals.source || null } : null };
    return added;
  }

  // ---------------------------------------------------------------- Static
  function StaticUniverseAdapter(opts) {
    opts = opts || {};
    var url = opts.url || '/screener/data/universe-US_REAL.json';
    /* Europa-Universum (optional): opts.europeUrl === null schaltet es ab. */
    var europeUrl = opts.europeUrl === undefined ? '/screener/data/universe-EUROPE.json' : opts.europeUrl;
    /* Kopfdatei = dasselbe Artefakt ohne `cols` (products/screener/producer/build-universe.mjs). */
    var metaUrl = opts.metaUrl || url.replace(/\.json$/, '.meta.json');
    var researchBase = opts.researchBase || '/discover/data/stocks/US_REAL/';
    var ds = null, loading = null;
    var researchCache = Object.create(null), seriesCache = Object.create(null);
    function infoOf(m, count) {
      return { id: self.id, mode: 'real', asOf: m.asOf, fundamentalsAsOf: m.fundamentalsAsOf, universe: m.universeId, universeLabel: m.universeLabel, count: count, sources: m.sources, factorPublication: m.factorPublication, formulas: m.formulas, rule: m.universeRule };
    }
    var self = {
      id: 'static-json',
      load: function () {
        if (ds) return Promise.resolve();
        if (!loading) loading = Promise.all([(opts.fetchJson || fetchJson)(url), europeUrl ? Promise.resolve().then(function () { return (opts.fetchJson || fetchJson)(europeUrl); }).then(null, function () { return null; }) : null]).then(function (both) {
          var a = both[0];
          if (!a || a.schema !== 'vu-screener-universe-1.0.0') throw Error('SCHEMA_MISMATCH');
          mergeEurope(a, both[1]);
          // Z5: Namen der Supertrader-Methoden und -Stufen aus dem Kandidatenstand in das Woerterbuch der Oberflaeche.
          var stc = a.supertrader && a.supertrader.criteria;
          if (stc) {
            a.dict = Object.assign({}, a.dict || {});
            a.dict.stMethods = {}; (stc.methods || []).forEach(function (m) { a.dict.stMethods[m.id] = m.name + (m.v1 ? '' : ' (in Forschung)'); });
            a.dict.stStages = {}; (stc.stages || []).forEach(function (x) { a.dict.stStages[x.id] = x.name; });
          }
          ds = Engine.createDataset(a);
          if (Fields.setDictionary) Fields.setDictionary(a.dict || null);
        }).catch(function (e) { loading = null; throw e; });
        return loading;
      },
      /** Kopfdaten fuer die Startansicht. Fehlt die Datei oder passt sie
          nicht, liefert das Promise null - die Oberflaeche wartet dann wie
          bisher auf load(). Ist das Universum schon geladen, gilt dessen info(). */
      loadMeta: function () {
        if (ds) return Promise.resolve(self.info());
        return (opts.fetchJson || fetchJson)(metaUrl).then(function (m) {
          if (!m || m.schema !== 'vu-screener-universe-1.0.0' || m.cols || typeof m.count !== 'number') return null;
          return infoOf(m, m.count);
        }).catch(function () { return null; });
      },
      dataset: function () { return ds; },
      info: function () {
        if (!ds) return null;
        /* count bleibt die Zahl der US-Aktien (wie die Kopfdatei); Europa steht daneben (europe.count). */
        var eu = ds.meta.europe || null, info = infoOf(ds.meta, ds.size - (eu ? eu.count : 0));
        if (eu && eu.count) info.europe = eu;
        return info;
      },
      /** Wertet lokal aus. Pagination ueber offset/limit wie beim Server. */
      screen: function (query, page) {
        page = page || {};
        return self.load().then(function () { return self.screenSync(query, page); });
      },
      screenSync: function (query, page) {
        page = page || {};
        var r = Engine.evaluate(ds, query);
        var order = Engine.sortIndices(ds, query, r.indices);
        var offset = page.offset || 0, limit = page.limit || order.length;
        return { total: r.count, universe: r.universe, funnel: r.funnel, perFilter: r.perFilter, groups: r.groups, order: order,
          rows: order.slice(offset, offset + limit).map(function (i) { return { i: i, symbol: ds.symbol(i) }; }) };
      },
      research: function (symbol) {
        if (!/^[A-Z0-9.\-]{1,12}$/.test(symbol)) return Promise.resolve(null);
        if (!researchCache[symbol]) researchCache[symbol] = (opts.fetchJson || fetchJson)(researchBase + encodeURIComponent(symbol) + '.json').catch(function (e) { delete researchCache[symbol]; throw e; });
        return researchCache[symbol];
      },
      /** securityId einer Europa-Zeile (mergeEurope), sonst null. */
      europeId: function (symbol) {
        var i = ds && ds.cols.rg ? ds.indexOf(symbol) : -1;
        return i >= 0 && ds.cols.rg[i] === 'EUROPE' ? ds.cols.eu[i] : null;
      },
      series: function (symbol) {
        if (seriesCache[symbol]) return seriesCache[symbol];
        var eu = self.europeId(symbol);
        /* Europa: Tagesschlüsse im Handelsplatz-Format (Discover Europa, Verlauf; Kurve, keine Kursangabe in Euro). */
        if (eu) {
          seriesCache[symbol] = (opts.fetchJson || fetchJson)('/discover/data/europe/series/' + encodeURIComponent(eu) + '.json')
            .then(function (s) { return s && Array.isArray(s.points) ? s.points : null; }).catch(function () { delete seriesCache[symbol]; return null; });
          return seriesCache[symbol];
        }
        seriesCache[symbol] = self.research(symbol).then(function (d) {
          var p = d && d.priceSeries && d.priceSeries.path;
          if (!p || !/^\/quant\/data\/market\/discover-series\/[A-Za-z0-9_.-]+\.json$/.test(p)) return null;
          return (opts.fetchJson || fetchJson)(p).then(function (s) { return s && Array.isArray(s.points) ? s.points : null; });
        }).catch(function () { delete seriesCache[symbol]; return null; });
        return seriesCache[symbol];
      },
      /** Leichter Kurspfad fuer Mini-Charts, ohne die 50-KB-Aktiendatei zu laden. */
      sparkSeries: function (symbol) {
        var key = 'spark:' + symbol;
        if (seriesCache[key]) return seriesCache[key];
        var eu = self.europeId(symbol);
        if (eu) return self.series(symbol);
        var id;
        try { id = Identity.securityIdForTicker(symbol); } catch (e) { return self.series(symbol); }
        seriesCache[key] = (opts.fetchJson || fetchJson)('/quant/data/market/discover-series/' + id + '.json')
          .then(function (s) { return s && Array.isArray(s.points) ? s.points : null; })
          .catch(function () { return self.series(symbol); });
        return seriesCache[key];
      }
    };
    return self;
  }

  // ---------------------------------------------------------------- Remote
  /**
   * Vorbereitet fuer server-side screening. Vertrag:
   *   POST {endpoint}/screen   body: { query, offset, limit }
   *   200 { total, universe, funnel, perFilter, rows:[{symbol, values:{fieldId:raw}}], asOf }
   * Der Server nutzt dieselbe Feld-Registry (fields.js) und dieselbe Engine
   * oder einen gleichwertigen indizierten Query-Planer.
   */
  function RemoteScreenerAdapter(opts) {
    opts = opts || {};
    var endpoint = opts.endpoint || null;
    var inflight = null;
    return {
      id: 'remote-api',
      configured: !!endpoint,
      load: function () { return endpoint ? Promise.resolve() : Promise.reject(Error('REMOTE_NOT_CONFIGURED')); },
      dataset: function () { return null; },
      info: function () { return { id: 'remote-api', mode: endpoint ? 'remote' : 'unconfigured' }; },
      screen: function (query, page) {
        if (!endpoint) return Promise.reject(Error('REMOTE_NOT_CONFIGURED'));
        if (inflight && inflight.abort) inflight.abort();
        inflight = typeof AbortController !== 'undefined' ? new AbortController() : null;
        return fetchJson(endpoint + '/screen', { method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store',
          body: JSON.stringify({ query: query, offset: (page || {}).offset || 0, limit: (page || {}).limit || 50 }), signal: inflight && inflight.signal });
      },
      research: function () { return Promise.resolve(null); },
      series: function () { return Promise.resolve(null); }
    };
  }

  // ---------------------------------------------------------------- Provider
  var PROVIDER_FIELD_MAP = {
    fmp: { label: 'Financial Modeling Prep', status: 'NOT_CONNECTED', fields: {
      forwardPe: 'analyst-estimates -> estimatedEpsAvg', forwardRevenueGrowth: 'analyst-estimates -> estimatedRevenueAvg',
      forwardEpsGrowth: 'analyst-estimates -> estimatedEpsAvg', priceTargetUpside: 'price-target-consensus -> targetConsensus',
      analystConsensus: 'grades-consensus -> consensus', interestCoverage: 'ratios -> interestCoverageRatio', currentRatio: 'ratios -> currentRatio' } },
    twelvedata: { label: 'Twelve Data', status: 'NOT_CONNECTED', fields: {
      atr: 'time_series/atr (high/low/close)', rsi: 'rsi', macd: 'macd', bollinger: 'bbands' } },
    massive: { label: 'Massive (vormals Polygon)', status: 'NOT_CONNECTED', fields: {
      atr: 'aggregates (OHLC) -> ATR', relativeVolume: 'aggregates -> volume' } },
    internal: { label: 'Vision Universe (intern)', status: 'ACTIVE', fields: 'alle Felder mit available:true in fields.js' }
  };

  function create(opts) {
    opts = opts || {};
    if (opts.scope === 'EUROPE') {
      var Europe = global.VUScreenerEuropeReadiness || (typeof require === 'function' ? require('../europe-readiness.js') : null);
      if (!Europe) throw Error('EUROPE_SCREENER_CONSUMER_NOT_LOADED');
      return Europe.create(opts.europe || {});
    }
    if (opts.endpoint) return RemoteScreenerAdapter(opts);
    return StaticUniverseAdapter(opts);
  }

  var API = { VERSION: 'vu-screener-adapters-1.1.0', mergeEurope: mergeEurope, StaticUniverseAdapter: StaticUniverseAdapter, RemoteScreenerAdapter: RemoteScreenerAdapter, PROVIDER_FIELD_MAP: PROVIDER_FIELD_MAP, create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.VUScreenerAdapters = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
