/* =========================================================================
   VISION UNIVERSE TECHNICAL — engine/europe.js
   Europäische Aktien im Chart (#/chart/EUROPE/<securityId>), Owner 20.12.2026.

   Datenweg (nur lesend, keine neue Preisableitung):
     /discover/data/europe/manifest.json      Bindung je Aktie {url, sha256} (Erzeuger europe-discover-publication.mjs)
     /discover/data/europe/series-long/<id>   Tagesschlüsse seit 2010 (Prüfsumme wie Discover, europe-bootstrap.js#read)
     /discover/data/search/GLOBAL.json        Name, Kürzel, Börse (dieselbe Suche wie Discover)
     manifest.benchmark (wenn vorhanden)      DAX über den ETF EXS1 als Vergleich (statt S&P 500)
   Analyse-Eingang: core/europe-analysis-input.js (Splits, H/L, Kalender, Sprung, Sperrgründe).
   Euro: Börsenwährung → Euro nur über den zentralen FX-Layer (VUFx.Bootstrap.regionSeries, wie Discover).
   Die Rechnung im Chart ist dieselbe wie bei US-Aktien: technical-analysis.js#analyze und
   product-materialization.js#project erzeugen dasselbe Instrument-Dokument, das die Seite sonst aus
   technical-signals-v1 liest.
   ========================================================================= */
(function (global) {
  "use strict";
  var MANIFEST = "/discover/data/europe/manifest.json", SEARCH = "/discover/data/search/GLOBAL.json";
  var EU_ID = /^ref_[A-Z0-9_]+_[A-Z0-9]{4}$/;
  var LONG_KEY = "europe-weekly:";
  function isEuropeId(x) { return EU_ID.test(String(x || "")); }
  function isNum(v) { return typeof v === "number" && isFinite(v); }

  function hex(buf) { return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join(""); }

  /** deps: { fetch(url) -> Response, fx(points, quote) -> Promise<{available, points}> | null, EAI } */
  function create(deps) {
    var d = deps || {}, manifestP = null, searchP = null, loads = {};
    function getJSON(url) {
      return Promise.resolve(d.fetch(url)).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
    }
    function manifest() {
      if (!manifestP) manifestP = getJSON(MANIFEST).then(function (m) {
        if (!m || m.publicationAllowed !== true || !m.series) throw new Error("EUROPE_MANIFEST_INVALID");
        return m;
      }).catch(function (e) { manifestP = null; throw e; });
      return manifestP;
    }
    /* Wie discover/engines/europe-bootstrap.js#read: nur lokale Europa-Pfade, Prüfsumme über die Rohbytes. */
    function readBound(binding) {
      if (!binding || typeof binding.url !== "string" || binding.url.indexOf("/discover/data/europe/") !== 0 || /\.\.|%2e|%2f/i.test(binding.url) || !/^[a-f0-9]{64}$/.test(binding.sha256 || ""))
        return Promise.reject(new Error("EUROPE_BINDING_INVALID"));
      return Promise.resolve(d.fetch(binding.url)).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.arrayBuffer();
      }).then(function (bytes) {
        var subtle = global.crypto && global.crypto.subtle;
        if (!subtle) throw new Error("EUROPE_INTEGRITY_UNAVAILABLE");
        return subtle.digest("SHA-256", bytes).then(function (h) {
          if (hex(h) !== binding.sha256) throw new Error("EUROPE_SERIES_HASH_MISMATCH");
          return JSON.parse(new TextDecoder().decode(bytes));
        });
      });
    }
    /** Europa-Einträge der globalen Suche: { s: securityId, n: Name, d: Kürzel, a: MIC, c: Währung }. */
    function entries() {
      if (!searchP) searchP = getJSON(SEARCH).then(function (g) {
        return (g && Array.isArray(g.entries) ? g.entries : []).filter(function (e) { return e && e.region === "EUROPE" && isEuropeId(e.securityId); })
          .map(function (e) { return { s: e.securityId, n: e.n || e.name || null, d: e.displaySymbol || e.ticker || e.securityId, a: e.mic || null, c: e.currency || null, isin: e.isin || null, companyId: e.companyId || null, region: "EUROPE" }; });
      }).catch(function (e) { searchP = null; throw e; });
      return searchP;
    }
    /* deps.entry(id): kennt der Aufrufer Name und Kürzel schon (Aktienseite), entfällt der Suchindex (2 MB). */
    function entry(id) { if (typeof d.entry === "function") return Promise.resolve(d.entry(id)); return entries().then(function (list) { return list.filter(function (e) { return e.s === id; })[0] || null; }).catch(function () { return null; }); }
    function euro(series) {
      var cur = series.currency;
      if (cur === "EUR") return Promise.resolve({ series: series, original: null });
      if (typeof d.fx !== "function") return Promise.resolve(null);
      return Promise.resolve(d.fx(series.points, series.quoteUnit || cur)).then(function (r) {
        if (!r || r.available !== true || !Array.isArray(r.points) || r.points.length !== series.points.length ||
            r.points.some(function (p, i) { return !p || p[0] !== series.points[i][0] || !(p[1] > 0); })) return null;
        var pts = r.points.map(function (p) { return [p[0], p[1]]; });
        var out = Object.assign({}, series, { points: pts, currency: "EUR", quoteUnit: "EUR", ohlc: d.EAI.convertOhlc(series, pts) });
        return { series: out, original: series.quoteUnit || cur };
      }).catch(function () { return null; });
    }
    function benchmark(m) {
      var b = m && m.benchmark;
      if (!b || !b.url) return Promise.resolve(null);
      return readBound(b).then(function (doc) {
        var pts = doc && Array.isArray(doc.points) ? doc.points.filter(function (p) { return p && typeof p[0] === "string" && isNum(p[1]) && p[1] > 0; }) : [];
        return pts.length ? { id: "DAX", name: "DAX", via: "ETF EXS1 (iShares Core DAX)", points: pts } : null;
      }).catch(function () { return null; });
    }
    /**
     * Eine Aktie laden: { state: READY | NOT_AVAILABLE | ERROR, reason, text, entry, input, daily, weekly, original, benchmark, asOf }.
     */
    function load(id) {
      if (!isEuropeId(id)) return Promise.resolve({ state: "NOT_AVAILABLE", reason: "INVALID_ID", text: "Unbekannte europäische Aktie." });
      if (loads[id]) return loads[id];
      var EAI = d.EAI;
      loads[id] = Promise.all([manifest(), entry(id)]).then(function (r) {
        var m = r[0], e = r[1], binding = m.history && m.history[id] && m.history[id].MAX || m.series[id];
        var blocked = EAI.blockedReason(m, id);
        if (!binding && !blocked) return { state: "NOT_AVAILABLE", reason: "SERIES_UNAVAILABLE", text: EAI.REASON_TEXT.SERIES_UNAVAILABLE, entry: e };
        if (blocked) { var nb = EAI.daily(null, { blocked: blocked }); return { state: "NOT_AVAILABLE", reason: nb.reason, text: EAI.explain(nb), entry: e, blocked: blocked }; }
        return Promise.all([readBound(binding), benchmark(m)]).then(function (x) {
          var series = x[0];
          if (!series || series.securityId !== id || !Array.isArray(series.points)) return { state: "NOT_AVAILABLE", reason: "SERIES_INVALID", text: EAI.REASON_TEXT.SERIES_INVALID, entry: e };
          return euro(series).then(function (conv) {
            if (!conv) return { state: "NOT_AVAILABLE", reason: "FX_UNAVAILABLE", text: EAI.REASON_TEXT.FX_UNAVAILABLE, entry: e };
            var s = conv.series, input = EAI.daily(s, { securityId: id });
            if (input.status !== "READY") return { state: "NOT_AVAILABLE", reason: input.reason, text: EAI.explain(input, d.dateDe), detail: input.detail, entry: e };
            var wk = EAI.weekly(s, { securityId: id });
            return { state: "READY", entry: e, input: input, series: s, weekly: wk.status === "READY" ? wk.points : null, original: conv.original,
              benchmark: x[1], asOf: input.to, ticker: series.listingId ? String(series.listingId).split(":").pop() : (e && e.d) || id };
          });
        });
      }).catch(function (err) { delete loads[id]; return { state: "ERROR", reason: String(err && err.message || err) }; });
      return loads[id];
    }
    return { load: load, entries: entries, entry: entry, manifest: manifest };
  }

  /** Kanonische Reihe, Analyse-Bündel und Instrument-Dokument wie in materialize-product-intelligence.mjs (dieselben Engines). */
  function instrument(loaded, VT) {
    var inp = loaded.input, ticker = loaded.ticker;
    var series = VT.CanonicalBars.fromRows(inp.rows, { instrumentId: ticker, exchange: (loaded.entry && loaded.entry.a) || "EUROPE", currency: "EUR", timeframe: "1D",
      priceSeriesType: "SPLIT_ADJUSTED", source: "marketstack", sourceRevision: "europe-" + inp.to, meta: { closeOnly: !!inp.closeOnly } });
    var bench = null;
    if (loaded.benchmark && loaded.benchmark.points.length >= 60) {
      bench = VT.CanonicalBars.fromRows(loaded.benchmark.points.map(function (p) { return { date: p[0], open: p[1], high: p[1], low: p[1], close: p[1], volume: null }; }),
        { instrumentId: "DAX", exchange: "XETR", currency: "EUR", timeframe: "1D", priceSeriesType: "SPLIT_ADJUSTED", source: "marketstack", meta: { closeOnly: true } });
    }
    var bundle = VT.Analysis.analyze({ series: series, benchmarkSeries: bench, options: { elliott: true, annotations: true, includeChartSeries: true, displayWindow: "1Y" } });
    var inst = VT.ProductMaterialization.project({ ticker: ticker, securityId: loaded.entry && loaded.entry.s || null, series: series, bundle: bundle, benchmarkId: bench ? "DAX" : null, provenance: {} });
    inst.region = "EUROPE"; inst.closeOnly = !!inp.closeOnly; inst.currency = "EUR"; inst.originalCurrency = loaded.original || null;
    return inst;
  }

  /* Kennzahlen, die echte Hoch-/Tiefkurse oder Volumen brauchen: bei reinen Schlusskursen leer (keine Scheinwerte). */
  var NEEDS_HL = ["stoch", "keltner", "donchian", "ichimoku", "supertrend", "psar", "adx", "atr", "cci", "williamsR", "aroon", "chandelier", "vortex", "choppiness", "elderImpulse", "ulcerIndex"];
  var NEEDS_VOLUME = ["vwma", "mfi", "obv", "cmf"];

  global.VUTechnical = global.VUTechnical || {};
  global.VUTechnical.Europe = { isEuropeId: isEuropeId, create: create, instrument: instrument, LONG_KEY: LONG_KEY, NEEDS_HL: NEEDS_HL, NEEDS_VOLUME: NEEDS_VOLUME };
  if (typeof module !== "undefined" && module.exports) module.exports = global.VUTechnical.Europe;
})(typeof window !== "undefined" ? window : globalThis);
