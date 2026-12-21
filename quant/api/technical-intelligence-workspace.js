/* =========================================================================
   VISION UNIVERSE QUANT — api/technical-intelligence-workspace.js
   Lesezugriff auf die praekomputierte Technical-Intelligence-API (v3)

   Die Seite rechnet nicht. Sie liest, was scripts/technical/
   build-technical-intelligence.mjs geschrieben hat:

     /quant/data/technical-intelligence/v3/meta.json
     /quant/data/technical-intelligence/v3/index.json.gz
     /quant/data/technical-intelligence/v3/shards/<XX>.json.gz
     /quant/data/technical-intelligence/v3/discover-rows.json
     /quant/data/technical-intelligence/v3/rules-catalog.json

   Nur diese Pfade sind erlaubt (Whitelist), gzip wird im Browser entpackt
   (DecompressionStream) — dieselbe Technik wie product-services.js.
   ========================================================================= */
(function (global) {
  "use strict";
  var BASE = "/quant/data/technical-intelligence/v3/";
  var ALLOWED = /^\/quant\/data\/technical-intelligence\/v3\/(meta\.json|index\.json\.gz|discover-rows\.json|rules-catalog\.json|alerts\.json|evidence-summary\.json|method-evidence\.json|shards\/[A-Z0-9._-]{2}\.json\.gz|markets\/(index\.json|[A-Z0-9]{2,8}\.json\.gz)|europe\/(index\.json|ref_[A-Z0-9_]+_[A-Z0-9]{4}\.json\.gz))$/;
  /* Europa-Aktien (Owner 20.12.2026): eigene Ablage v3/europe/<securityId>.json.gz, Schluessel ist die securityId
     (scripts/technical/lib/ti-europe.mjs). Ein Europa-Kuerzel ist nie eindeutig gegen ein US-Kuerzel (SAP, MRK). */
  var EU_ID = /^ref_[A-Z0-9_]+_[A-Z0-9]{4}$/;
  /* Leitmaerkte (Elliott-Neustart Schritt 2): eigene Ablage v3/markets/<ID>.json.gz, gleiche Form wie ein Shard.
     Dieselbe Liste wie scripts/technical/lib/ti-markets.mjs#MARKETS (Test ti-markets prueft die Gleichheit). */
  var MARKETS = ["SPY", "QQQ", "DIA", "IWM", "FEZ", "URTH", "EEM", "BTCUSD", "ETHUSD", "SOLUSD", "XRPUSD", "XAUUSD", "XAGUSD", "USOIL", "UKOIL", "NATGAS"];
  var cache = {};

  function shardKey(ticker) { return (String(ticker).toUpperCase() + "_").slice(0, 2).replace(/[^A-Z0-9._-]/g, "_"); }

  function fetchBytes(path) {
    if (!ALLOWED.test(path)) return Promise.reject(new Error("INVALID_PATH"));
    return fetch(path, { credentials: "omit" }).then(function (res) {
      if (!res.ok) { var e = new Error("SOURCE_MISSING"); e.status = res.status; throw e; }
      return res.arrayBuffer();
    });
  }
  function gunzip(buf) {
    var input = new Uint8Array(buf);
    if (input[0] !== 31 || input[1] !== 139) return Promise.resolve(JSON.parse(new TextDecoder().decode(input)));   // Server hat bereits entpackt
    if (typeof DecompressionStream !== "function") return Promise.reject(new Error("DECOMPRESSION_UNSUPPORTED"));
    return new Response(new Blob([input]).stream().pipeThrough(new DecompressionStream("gzip"))).text().then(JSON.parse);
  }
  function load(path) {
    if (cache[path]) return cache[path];
    var p = fetchBytes(path).then(function (buf) { return /\.gz$/.test(path) ? gunzip(buf) : JSON.parse(new TextDecoder().decode(new Uint8Array(buf))); });
    cache[path] = p.catch(function (e) { delete cache[path]; throw e; });
    return cache[path];
  }

  /** Analyse eines Titels: { state, analysis, meta } — state AVAILABLE | NOT_AVAILABLE | ERROR. */
  function getAnalysis(ticker) {
    if (EU_ID.test(String(ticker || ""))) return getEurope(String(ticker));
    var t = String(ticker || "").toUpperCase();
    if (!/^[A-Z0-9.-]{1,12}$/.test(t)) return Promise.resolve({ state: "NOT_AVAILABLE", reason: "INVALID_TICKER" });
    var file = MARKETS.indexOf(t) >= 0 ? "markets/" + t + ".json.gz" : "shards/" + shardKey(t) + ".json.gz";
    return Promise.all([load(BASE + file), load(BASE + "meta.json").catch(function () { return null; })])
      .then(function (r) {
        var a = r[0] && r[0].instruments ? r[0].instruments[t] : null;
        return a ? { state: "AVAILABLE", analysis: a, meta: r[1] } : { state: "NOT_AVAILABLE", reason: "NOT_COVERED", meta: r[1] };
      })
      .catch(function (e) { return { state: e && e.status === 404 ? "NOT_AVAILABLE" : "ERROR", reason: e && e.message }; });
  }
  /** Europa-Aktie: Analyse oder NOT_AVAILABLE mit dem Grund aus v3/europe/index.json (skipped). */
  function getEurope(id) {
    var meta = load(BASE + "meta.json").catch(function () { return null; });
    return Promise.all([load(BASE + "europe/" + id + ".json.gz"), meta]).then(function (r) {
      var a = r[0] && r[0].instruments ? r[0].instruments[id] : null;
      return a ? { state: "AVAILABLE", analysis: a, meta: r[1] } : { state: "NOT_AVAILABLE", reason: "NOT_COVERED", meta: r[1] };
    }).catch(function (e) {
      if (!e || e.status !== 404) return { state: "ERROR", reason: e && e.message };
      return getEuropeIndex().then(function (ix) {
        var s = (ix && ix.skipped || []).filter(function (x) { return x.t === id; })[0];
        return { state: "NOT_AVAILABLE", reason: s ? s.reason : "NOT_COVERED", text: s ? s.text : null, region: "EUROPE" };
      }, function () { return { state: "NOT_AVAILABLE", reason: "NOT_COVERED", region: "EUROPE" }; });
    });
  }
  function getEuropeIndex() { return load(BASE + "europe/index.json"); }
  function getIndex() { return load(BASE + "index.json.gz"); }
  function getMarkets() { return load(BASE + "markets/index.json"); }
  function getDiscoverRows() { return load(BASE + "discover-rows.json"); }
  function getRulesCatalog() { return load(BASE + "rules-catalog.json").catch(function () { return { rules: {} }; }); }
  function getMeta() { return load(BASE + "meta.json"); }
  function getEvidenceSummary() { return load(BASE + "evidence-summary.json"); }
  function getAlerts() { return load(BASE + "alerts.json"); }
  /* Chartbild-Ereignisse fuer die Merkliste (in der App, kein Push, keine
     E-Mail). Neutrale Beschreibung dessen, was der Kurs getan hat - keine
     Handlungsaufforderung. Unbekannte Typen werden nicht gezeigt. */
  var ALERT_TEXT = {
    ENTRY_ZONE_REACHED: "Kurs hat die Einstiegszone des Hauptszenarios erreicht",
    BREAKOUT_CONFIRMED: "Kurs hat das Bestätigungsniveau des Hauptszenarios per Schlusskurs überwunden",
    TARGET_REACHED: "Kurs hat Zielzone 1 des Hauptszenarios erreicht",
    INVALIDATED: "Hauptszenario ist per Schlusskurs ungültig geworden",
    SCENARIO_CHANGED: "Hauptszenario hat die Richtung gewechselt",
    CONFIDENCE_CHANGED: "Einigkeit der Verfahren hat sich deutlich verändert"
  };
  /**
   * alerts.json + Merkliste -> { state, events }. Ereignisse nur aus einem
   * sauberen Lauf: voriger Index vorhanden UND suppressed ausdruecklich null.
   * BASELINE, METHODOLOGY_CHANGED oder eine Datei ohne diese Angabe (z. B.
   * nach einer Engine-Migration) ergeben nichts Neues - nie Migrationsartefakte.
   * state: AVAILABLE | NONE | SUPPRESSED | UNAVAILABLE
   */
  function watchlistAlerts(doc, tickers) {
    if (!doc || !Array.isArray(doc.events)) return { state: "UNAVAILABLE", events: [] };
    if (doc.previousIndex !== true || doc.suppressed !== null) return { state: "SUPPRESSED", reason: doc.suppressed || "UNVERIFIED_RUN", events: [] };
    var want = {}; (tickers || []).forEach(function (t) { want[String(t).toUpperCase()] = true; });
    var events = doc.events.filter(function (e) { return e && want[e.symbol] && ALERT_TEXT[e.type]; }).map(function (e) {
      return { symbol: e.symbol, type: e.type, asOf: e.asOf || null, text: ALERT_TEXT[e.type] };
    });
    return { state: events.length ? "AVAILABLE" : "NONE", generatedAt: doc.generatedAt || null, events: events };
  }
  function getWatchlistAlerts(tickers) {
    return getAlerts().then(function (d) { return watchlistAlerts(d, tickers); }, function () { return { state: "UNAVAILABLE", events: [] }; });
  }
  /** Evidenz-Status je Methode (Validierungsstudie): fehlt die Datei, zeigt die Seite neutrale Standardtexte. */
  function getMethodEvidence() { return load(BASE + "method-evidence.json").catch(function () { return null; }); }

  global.VUTechnicalIntelligence = { BASE: BASE, shardKey: shardKey, getAnalysis: getAnalysis, getEuropeIndex: getEuropeIndex, isEuropeId: function (x) { return EU_ID.test(String(x || "")); }, getIndex: getIndex, getMarkets: getMarkets, MARKETS: MARKETS, getDiscoverRows: getDiscoverRows, getRulesCatalog: getRulesCatalog, getMeta: getMeta, getEvidenceSummary: getEvidenceSummary, getAlerts: getAlerts, getWatchlistAlerts: getWatchlistAlerts, watchlistAlerts: watchlistAlerts, ALERT_TEXT: ALERT_TEXT, getMethodEvidence: getMethodEvidence, ALLOWED: ALLOWED };
})(typeof window !== "undefined" ? window : globalThis);
