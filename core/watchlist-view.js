/* =========================================================================
   VISION UNIVERSE CORE — watchlist-view.js

   Aus der gemeinsamen Watchlist-Uebersicht (core/data/watchlist-summary-v1.json,
   scripts/watchlist/build-summary.mjs) und der persoenlichen Auswahl eines
   Nutzers (instrumentId, Notiz) wird je Zeile eine Ansicht mit ZUSTAENDEN:

     AVAILABLE   belegt und aktuell
     STALE       belegt, aber aelter als die Frist der Datenart (domains.json)
     UNAVAILABLE keine Abdeckung, gesperrt oder zurueckgehalten - mit Grund
     WARN        nur Identitaet: Listing aktiv, aber die Zuordnung ist gesperrt
                 (IDENTITY_QUARANTINED, quant/config/ticker-reuse-quarantine.json)

   Keine eigene Rechnung: Werte, Stufen und Freigaben kommen aus den Artefakten.
   Die Regeln hier entscheiden nur, was AUSGEWIESEN werden darf:
     * kein Quant-Gesamtscore, solange publication.compositeAllowed=false
     * eine Supertrader-Eignung nur fuer freigegebene Strategien
       (released: LIVE, CRITERIA_MET, nicht Forschung); sonst "Forschung"
     * ein neues 52-Wochen-Hoch nur, wenn der Technikstand aktuell ist;
       Annaeherung und Hoch auf Wochen-/Monatsschluss sind eigene Zustaende
     * veraltete Abschnitte zaehlen in keiner Kennzahl der Liste mit
     * ein Listing ohne aktive Notierung (delistet) traegt keine Marktdaten
     * eine gesperrte Identitaet (Ticker-Wiederverwendung) traegt keine Marktdaten
       und keine Verweise in die Produktwelten - unter dem Kuerzel handelt heute
       ein anderes Wertpapier, die Produktseiten meinen noch das alte

   UMD: Browser (globalThis.VUCore.WatchlistView), Node (require).
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var isNode = typeof module === "object" && module.exports;
  var SC = isNode ? require("./stock-context.js") : root.VUCore && root.VUCore.StockContext;
  var Id = isNode ? require("./identity.js") : root.VUCore && root.VUCore.Identity;
  var api = factory(SC, Id);
  if (isNode) module.exports = api;
  root.VUCore = root.VUCore || {};
  root.VUCore.WatchlistView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (SC, Id) {
  "use strict";

  var VERSION = "watchlist-view-1.1.0";  /* 1.1.0: Europa-Module je Titel aus dem Verfuegbarkeits-Manifest */
  var SCHEMA = "vu-watchlist-summary-1.0.0";
  var RULE_VERSION = "watchlist-events-1.5.0";  /* 1.2.0: PRICE_MOVE (Tagesbewegung ab 5 %); 1.3.0: EARNINGS (neuer SEC-Bericht); 1.4.0: FUND_13F (neue Fondsposition); 1.5.0: ELLIOTT_CHANGE */
  var MOVE_THRESHOLD = 0.05;       /* PRICE_MOVE: Tagesbewegung mindestens 5 % (Betrag), splitbereinigt */
  var NEAR_HIGH = -0.05;           /* Discover nearHigh/watch: hoechstens 5 % unter dem 52W-Hoch */
  var ACTIONABLE = ["SETUP", "ENTRY_READY", "TRIGGERED", "ACTIVE"];
  var FACTOR_LABEL = { quality: "Qualität", growth: "Wachstum", momentum: "Momentum", value: "Bewertung",
    profitability: "Profitabilität", revisions: "Revisionen", risk: "Risiko" };
  var REASON = {
    SOURCE_MISSING: "Quelle nicht ausgeliefert", NOT_IN_UNIVERSE: "Nicht im Vision-Universe-Bestand",
    LISTING_INACTIVE: "Listing nicht aktiv (delistet oder ersetzt)", NOT_COVERED: "Keine Abdeckung",
    LISTING_AMBIGUOUS: "Listing nicht eindeutig", CURRENCY_MISMATCH: "Währung passt nicht zum Listing",
    COMPOSITE_WITHHELD: "Gesamtscore nicht freigegeben", STALE: "Datenstand veraltet",
    EUROPE_NOT_COVERED: "Für europäische Aktien noch nicht verfügbar",
    IDENTITY_QUARANTINED: "Unter diesem Kürzel handelt heute ein anderes Wertpapier; die frühere Zuordnung ist gesperrt, bis die Identität geklärt ist."
  };

  /* --------------------------------------------------------------- Laden
     Auslieferung in Teilen (scripts/watchlist/build-summary.mjs#splitSummary): meta.json plus je Ticker-Scherbe
     rows/<shardKey>.json; names.json nur fuer Suche und Uebernahme. Fehlt ein Teil, fehlen seine Zeilen
     (die Ansicht sagt dann "nicht verfuegbar") - es wird nichts ergaenzt. */
  var BASE = "/core/data/watchlist-summary-v1/";
  var PATHS = { meta: BASE + "meta.json", names: BASE + "names.json", rows: function (key) { return BASE + "rows/" + key + ".json"; } };
  function merge(meta, parts) {
    var cols = {};
    meta.fields.forEach(function (f) { cols[f] = []; });
    parts.forEach(function (p) { if (p && p.cols) meta.fields.forEach(function (f) { cols[f] = cols[f].concat(p.cols[f] || []); }); });
    var doc = {}; for (var k in meta) if (k !== "shards") doc[k] = meta[k];
    doc.cols = cols; doc.count = cols.i.length;
    return doc;
  }
  /** keys: Scherben (core/identity.js#shardKey der Ticker). fetchJson(path) -> Promise<json>. */
  function load(fetchJson, keys, meta) {
    return (meta ? Promise.resolve(meta) : fetchJson(PATHS.meta)).then(function (m) {
      if (!m || m.schemaVersion !== SCHEMA || !Array.isArray(m.fields)) throw new Error("WATCHLIST_SUMMARY_INVALID");
      var have = {}; (m.shards || []).forEach(function (k) { have[k] = true; });
      var wanted = (keys || []).filter(function (k, i, a) { return have[k] && a.indexOf(k) === i; });
      return Promise.all(wanted.map(function (k) { return fetchJson(PATHS.rows(k)).then(function (p) { return p && p.shard === k ? p : null; }, function () { return null; }); }))
        .then(function (parts) { return { meta: m, doc: merge(m, parts), loaded: wanted.filter(function (k, i) { return parts[i]; }) }; });
    });
  }

  /* ---------------------------------------------------------------- Index */
  function index(doc) {
    if (!doc || doc.schemaVersion !== SCHEMA || !doc.cols || !Array.isArray(doc.cols.i)) throw new Error("WATCHLIST_SUMMARY_INVALID");
    var pos = {}, c = doc.cols;
    for (var k = 0; k < c.i.length; k++) pos[c.i[k]] = k;
    function get(id) {
      var k = pos[id];
      if (k === undefined) return null;
      var r = {};
      doc.fields.forEach(function (f) { r[f] = c[f][k]; });
      return r;
    }
    /* Suche zum Hinzufuegen: Kuerzel exakt zuerst, dann Anfang, dann Name. Nur aktive Listings. */
    function search(query, limit) {
      var q = String(query || "").trim().toUpperCase(), out = [];
      if (!q) return out;
      var scored = [];
      for (var k = 0; k < c.i.length; k++) {
        if (c.act[k] !== 1) continue;
        var s = c.s[k], n = String(c.n[k] || "").toUpperCase(), score = s === q ? 0 : s.indexOf(q) === 0 ? 1 : n.indexOf(q) === 0 ? 2 : n.indexOf(q) > 0 ? 3 : -1;
        if (score >= 0) scored.push([score, s.length, k]);
      }
      scored.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1] || (c.s[a[2]] < c.s[b[2]] ? -1 : 1); });
      for (var j = 0; j < scored.length && out.length < (limit || 8); j++) {
        var x = scored[j][2];
        out.push({ instrumentId: c.i[x], ticker: c.s[x], name: c.n[x], exchange: c.x[x] });
      }
      return out;
    }
    /* Aktives Europa-Listing zu einer securityId (Uebernahme der Europa-Liste vu.core.europe.watchlist.v1, Spalte eu). */
    function resolveSecurity(securityId) {
      if (!c.eu) return null;
      for (var k = 0; k < c.i.length; k++) if (c.eu[k] === securityId && c.act[k] === 1) return c.i[k];
      return null;
    }
    /* Aktives Listing zu einem Ticker (Uebernahme alter Browser-Watchlists). */
    function resolveTicker(ticker) {
      var t = String(ticker || "").trim().toUpperCase(), hit = [];
      for (var k = 0; k < c.i.length; k++) if (c.s[k] === t && c.act[k] === 1) hit.push(c.i[k]);
      return hit.length === 1 ? hit[0] : null;
    }
    return { doc: doc, get: get, search: search, resolveTicker: resolveTicker, resolveSecurity: resolveSecurity, size: c.i.length };
  }

  /* ----------------------------------------------------------- Aktualitaet */
  /* Ein Handelstag gilt als "faellig", sobald sein Datenlauf ueblicherweise
     veroeffentlicht ist: am Folgetag 06:00 UTC (die Laeufe enden gegen 03:00 UTC). */
  function sessionsDue(sessions, after, now) {
    if (!after) return null;
    var n = 0, t = now.getTime();
    for (var k = 0; k < sessions.length; k++) {
      var s = sessions[k];
      if (s <= after) continue;
      var due = Date.parse(s + "T00:00:00Z") + 30 * 3600 * 1000;
      if (t >= due) n++;
    }
    if (sessions.length && t >= Date.parse(sessions[sessions.length - 1] + "T00:00:00Z") + 30 * 3600 * 1000) return null;
    return n;
  }
  function freshness(doc, sourceId, dateIso, now) {
    var src = doc.sources && doc.sources[sourceId], rule = src && src.freshness;
    if (!src) return { state: "UNAVAILABLE", reason: "SOURCE_MISSING" };
    if (!rule || rule.kind === "none") return { state: "OK", lag: null };
    if (rule.kind === "sessions") {
      var cal = doc.calendar || {}, day = dateIso || src.asOf;
      /* Der Kalender beginnt nach dem aeltesten Quellstand (cal.after). Ein Datum davor (z. B. letzter Schluss einer
         beendeten Reihe) liegt ausserhalb und waere sonst "0 Sitzungen" alt, also aktuell: es zaehlt ueber cal.before
         (10 Sitzungen bis cal.after); noch frueher oder ohne cal.before ist es veraltet. */
      var d10 = day ? String(day).slice(0, 10) : day, lag;
      if (cal.after && d10 && d10 < cal.after) {
        var bef = cal.before || [];
        if (!bef.length || d10 < bef[0]) return { state: "STALE", lag: null, reason: "STALE" };
        var tail = sessionsDue(cal.sessions || [], cal.after, now);
        if (tail === null) return { state: "STALE", lag: null, reason: "STALE" };
        lag = bef.filter(function (s) { return s > d10; }).length + tail;
      } else lag = sessionsDue(cal.sessions || [], day, now);
      if (lag === null) return { state: "STALE", lag: null, reason: "STALE" };
      return { state: lag >= rule.staleAfter ? "STALE" : lag >= rule.warnAfter ? "WARN" : "OK", lag: lag };
    }
    if (rule.kind === "hours") {
      var at = Date.parse(src.generatedAt || src.asOf || "");
      if (!isFinite(at)) return { state: "STALE", reason: "STALE" };
      var h = (now.getTime() - at) / 3600000;
      return { state: h >= rule.staleAfter ? "STALE" : h >= rule.warnAfter ? "WARN" : "OK", ageHours: Math.round(h) };
    }
    return { state: "OK" };
  }

  function unavailable(reason, extra) { var o = { state: "UNAVAILABLE", reason: reason, reasonText: REASON[reason] || reason }; for (var k in extra || {}) o[k] = extra[k]; return o; }
  function why(r, section) { return (r.why && r.why[section]) || "NOT_COVERED"; }

  /* ---------------------------------------------------- Europa-Module
     Welche Produktwelten einen europaeischen Titel fuehren, steht nicht in der Watchlist-Uebersicht, sondern im
     Verfuegbarkeits-Manifest des Release-Baus (scripts/core/stock-availability.mjs -> /core/data/stock-availability/<shard>.json),
     derselben Quelle wie der Aktien-Navigator. Zustand je Modul ueber core/stock-context.js#moduleState: "available" nur mit
     Nachweis (Quant Europa nur fuer bewertete Titel), "unknown" ohne Ausschnitt (kein Verweis, nichts behauptet), Supertrader
     immer "unavailable" (Europa nur im internen Schattenlauf, StockContext.ROUTABLE). */
  var EUROPE_MODULES = ["quant", "technical", "technik", "elliott", "fundamental", "supertrader"];
  function europeContext(securityId, ticker) { try { return SC.fromEurope({ securityId: securityId, ticker: ticker }); } catch (e) { return null; } }
  /** Ausschnitte, die eine Liste von Ansichten braucht: [{key, url}] (nur Europa-Titel; US-Zeilen laden nichts nach). */
  function availabilityShards(views) {
    var seen = {}, out = [];
    (views || []).forEach(function (v) {
      if (!SC || !v || v.region !== "EUROPE" || !v.securityId) return;
      var ctx = europeContext(v.securityId, null);
      if (!ctx) return;
      var key = SC.availabilityShard(ctx);
      if (!seen[key]) { seen[key] = true; out.push({ key: key, url: SC.availabilityUrl(ctx) }); }
    });
    return out;
  }
  function europeModules(securityId, ticker, availability) {
    var ctx = SC ? europeContext(securityId, ticker) : null;
    if (!ctx) return [];
    var manifest = availability ? availability[SC.availabilityShard(ctx)] || null : null;
    return EUROPE_MODULES.map(function (p) {
      var m = SC.moduleState(ctx, p, manifest);
      return { product: p, state: m.state, href: m.state === "available" ? m.href : null, reason: m.reason };
    });
  }

  /* ------------------------------------------------------------- Ansicht */
  /** availability (optional): {<shardKey>: Ausschnitt des Verfuegbarkeits-Manifests}; nur fuer Europa-Zeilen gelesen. */
  function view(ix, item, now, availability) {
    now = now || new Date();
    var doc = ix.doc, r = ix.get(item.instrumentId), src = doc.sources || {};
    var base = { instrumentId: item.instrumentId, tickerAtAdd: item.ticker || null, note: item.note || null, addedAt: item.addedAt || null,
      listId: item.listId || null, alerts: item.alerts || {} };
    if (!r) {
      base.identity = unavailable("NOT_IN_UNIVERSE");
      base.ticker = item.ticker || null; base.name = null;
      ["price", "quant", "high52", "volume", "trend", "supertrader"].forEach(function (s) { base[s] = unavailable("NOT_IN_UNIVERSE"); });
      base.links = []; base.relevance = 0;
      return base;
    }
    var active = r.act === 1, europe = r.rg === "EUROPE";
    base.ticker = r.s; base.name = r.n; base.exchange = r.x; base.currency = r.cu;
    /* Europa (Owner 20.12.2026): Region, securityId des Listings (Katalog, nie aus dem Kuerzel), Logo-Schluessel und
       Aktienseite /discover/#/s/EUROPE/<securityId>. US-Zeilen bekommen keine neuen Felder. */
    if (europe) {
      base.region = "EUROPE"; base.securityId = r.eu || null; base.logoKey = r.lg || null; base.href = null;
      if (SC && r.eu) { try { base.href = SC.page(SC.fromEurope({ securityId: r.eu, ticker: r.s })); } catch (e) { base.href = null; } }
    }
    base.identity = { state: active ? "AVAILABLE" : "UNAVAILABLE", listing: active ? "ACTIVE" : "INACTIVE", delistedAt: r.del || null,
      tickerChanged: !!(item.ticker && item.ticker !== r.s), reason: active ? null : "LISTING_INACTIVE",
      reasonText: active ? null : REASON.LISTING_INACTIVE };
    if (!active) {
      ["price", "quant", "high52", "volume", "trend", "supertrader"].forEach(function (s) { base[s] = unavailable("LISTING_INACTIVE"); });
      base.links = []; base.relevance = 0;
      return base;
    }
    /* Ticker-Wiederverwendung (why.identity aus scripts/watchlist/build-summary.mjs): Listing-Status bleibt, die
       Identitaet ist eine Warnung. Kein Abschnitt, keine Produktwelt - deren Seiten zeigen noch die alte Zuordnung. */
    if (r.why && r.why.identity === "IDENTITY_QUARANTINED") {
      base.identity.state = "WARN";
      base.identity.reason = "IDENTITY_QUARANTINED";
      base.identity.reasonText = REASON.IDENTITY_QUARANTINED;
      ["price", "quant", "high52", "volume", "trend", "supertrader"].forEach(function (s) { base[s] = unavailable("IDENTITY_QUARANTINED"); });
      base.links = []; base.relevance = 0;
      return base;
    }

    // Kurs (Europa: letzter Schluss der Europa-Reihe, fuer die Anzeige in Euro; originalCurrency nennt die Boersenwaehrung)
    if (europe) {
      if (!src.europe) base.price = unavailable("SOURCE_MISSING");
      else if (!(r.c > 0)) base.price = unavailable(why(r, "price"));
      else {
        var ef = freshness(doc, "europe", r.cd, now);
        base.price = { state: ef.state === "STALE" ? "STALE" : "AVAILABLE", close: r.c, currency: r.pu || r.cu, date: r.cd, freshness: ef,
          basis: src.europe.basis || null, kind: "EOD_CLOSE" };
        if (r.ou && r.oc > 0) { base.price.originalCurrency = r.ou; base.price.originalClose = r.oc; }
        if (typeof r.d1 === "number" && isFinite(r.d1) && typeof r.dp === "string") { base.price.change = r.d1; base.price.previousDate = r.dp; }
      }
    }
    else if (!src.price) base.price = unavailable("SOURCE_MISSING");
    else if (!(r.c > 0)) base.price = unavailable(why(r, "price"));
    else {
      var pf = freshness(doc, "price", r.cd, now);
      base.price = { state: pf.state === "STALE" ? "STALE" : "AVAILABLE", close: r.c, currency: r.pu || r.cu, date: r.cd, freshness: pf,
        basis: src.price.basis, kind: "EOD_CLOSE" };
      /* Tagesveraenderung aus der Uebersicht (published-close.js#dayChange); fehlt sie, bleibt das Feld weg. */
      if (typeof r.d1 === "number" && isFinite(r.d1) && typeof r.dp === "string") { base.price.change = r.d1; base.price.previousDate = r.dp; }
    }

    // Letzter Bericht bei der SEC (Consumer-Schicht): Quartal oder Geschaeftsjahr mit Einreichungsdatum
    if (!src.filings) base.filings = unavailable("SOURCE_MISSING");
    else if (!isDate(r.rf)) base.filings = unavailable(why(r, "filings"));
    else base.filings = { state: "AVAILABLE", filed: r.rf, kind: r.rk === "A" ? "ANNUAL" : "QUARTERLY", period: r.rp || null, periodEnd: r.re || null };

    // 13F: neue Positionen grosser Fonds im juengsten gemeldeten Quartal
    if (!src.funds13f) base.funds13f = unavailable("SOURCE_MISSING");
    else if (!isDate(r.fp) || !Array.isArray(r.fn)) base.funds13f = unavailable(why(r, "funds13f"));
    else base.funds13f = { state: "AVAILABLE", period: r.fp, holders: typeof r.fc === "number" ? r.fc : null, newPositions: r.fn.slice() };

    // Elliott (experimentelles Strukturmodell): Hauptlesart des Chartbild-Produkts
    if (!src.elliott) base.elliott = unavailable("SOURCE_MISSING");
    else if (!Array.isArray(r.ew) || !r.ew[1]) base.elliott = unavailable(why(r, "elliott"));
    else base.elliott = { state: "AVAILABLE", status: r.ew[0], pattern: r.ew[1], direction: r.ew[2], complete: r.ew[3] === 1,
      wave: r.ew[4], waveStatus: r.ew[5], asOf: isDate(r.ewd) ? r.ewd : null, model: "EXPERIMENTAL" };

    // Quant: sieben Faktoren mit Stufe, Gesamtscore zurueckgehalten
    var qs = src.quant;
    if (!qs) base.quant = unavailable("SOURCE_MISSING");
    else if (!r.q) base.quant = unavailable(why(r, "quant"));
    else {
      var qf = freshness(doc, "quant", r.qd, now), bands = qs.bands || [];
      var factors = (qs.factorOrder || []).map(function (id, k) {
        var f = r.q[k];
        return f ? { id: id, label: FACTOR_LABEL[id] || id, state: "AVAILABLE", score: f[0], band: f[1] == null ? null : (bands[f[1]] || {}).id || null,
          bandLabel: f[1] == null ? null : (bands[f[1]] || {}).label || null }
          : { id: id, label: FACTOR_LABEL[id] || id, state: "UNAVAILABLE", score: null, band: null, bandLabel: null };
      });
      base.quant = { state: qf.state === "STALE" ? "STALE" : "AVAILABLE", factors: factors, available: factors.filter(function (f) { return f.state === "AVAILABLE"; }).length,
        dataQuality: r.qdq || null, asOf: r.qd || null, marketCap: r.mc, freshness: qf,
        composite: qs.publication && qs.publication.compositeAllowed === true ? { state: "UNAVAILABLE", reason: "NOT_IN_SUMMARY" }
          : { state: "WITHHELD", reason: (qs.publication && qs.publication.reason) || "QUANT_V2_NOT_ACTIVE", reasonText: REASON.COMPOSITE_WITHHELD } };
    }

    // Technik: 52W-Hoch, Volumen, Trend
    var ts = src.technical;
    if (!ts) { base.high52 = base.volume = base.trend = unavailable("SOURCE_MISSING"); }
    else if (!r.td) { base.high52 = base.volume = base.trend = unavailable(why(r, "technical")); }
    else {
      var tf = freshness(doc, "technical", r.td, now);
      /* Der Technikstand des Titels muss der Universumsstand sein (fresh) und die Datei fristgerecht. */
      var stale = tf.state === "STALE" || r.tf !== 1;
      var hs;
      if (stale) hs = { state: "STALE", reason: "STALE", reasonText: REASON.STALE };
      else if (r.h52 === true) hs = { state: "AVAILABLE", signal: "NEW_HIGH", label: "Neues 52-Wochen-Hoch" };
      else if (typeof r.dh === "number" && r.dh >= NEAR_HIGH) hs = { state: "AVAILABLE", signal: "NEAR_HIGH", label: "Nahe 52-Wochen-Hoch" };
      else if (r.h52w === true || r.h52m === true) hs = { state: "AVAILABLE", signal: "RECENT_HIGH", label: r.h52w ? "52W-Hoch auf Wochenschluss" : "52W-Hoch auf Monatsschluss" };
      else if (r.h52 === false) hs = { state: "AVAILABLE", signal: "BELOW", label: "Unter dem 52-Wochen-Hoch" };
      else hs = unavailable("NOT_COVERED");
      if (hs.state !== "UNAVAILABLE") { hs.distance = r.dh; hs.asOf = r.td; hs.freshness = tf; }
      base.high52 = hs;
      base.volume = r.rv == null ? unavailable("NOT_COVERED") : stale ? { state: "STALE", relVol: r.rv, reason: "STALE", reasonText: REASON.STALE }
        : { state: "AVAILABLE", relVol: r.rv, signal: r.vs === true ? "SPIKE" : r.rv >= 1.5 ? "ELEVATED" : "NORMAL",
          label: r.vs === true ? "Volumen ≥ 2× Durchschnitt" : r.rv >= 1.5 ? "Volumen erhöht" : "Volumen normal" };
      base.trend = { state: stale ? "STALE" : "AVAILABLE", structure: r.st || null, aboveSma200: r.a200, rsi14: r.rsi, asOf: r.td };
    }

    // Supertrader: Eignung nur bei freigegebener Strategie
    var ss = src.supertrader;
    if (!ss) base.supertrader = unavailable("SOURCE_MISSING");
    else if (r.sts === null || r.sts === undefined) base.supertrader = unavailable(why(r, "supertrader"));
    else {
      var sf = freshness(doc, "supertrader", ss.asOf, now);
      var entries = r.sts.map(function (e) {
        var meta = ss.strategies[e[0]] || {};
        /* Freigabe gilt nur fuer die freigegebene Regelversion; ein Signal einer anderen Version ist Forschung. */
        var released = meta.released === true && typeof meta.releasedVersion === "string" && e[2] === meta.releasedVersion;
        return { strategyId: e[0], name: meta.name || e[0], state: e[1], stateLabel: (ss.lifecycle || {})[e[1]] || e[1], released: released,
          version: e[2] || null, actionable: ACTIONABLE.indexOf(e[1]) >= 0, level: meta.level || null, levelLabel: meta.levelLabel || null,
          presentationLabel: meta.presentationLabel || null };
      });
      var valid = entries.filter(function (e) { return e.released && e.actionable; });
      var st = sf.state === "STALE" ? "STALE" : "AVAILABLE";
      base.supertrader = { state: st, freshness: sf, entries: entries, asOf: ss.asOf,
        status: st === "STALE" ? "STALE" : valid.length ? "VALID_SIGNAL" : entries.length ? "RESEARCH_ONLY" : "NO_SIGNAL",
        label: st === "STALE" ? "Datenstand veraltet" : valid.length ? "Supertrader: erfüllt die Regel einer Methode" : entries.length ? "Forschung · nicht freigegeben" : "Kein offenes Setup" };
    }

    // Produktwelten (eine Adressregel: core/stock-context.js)
    base.links = [];
    if (europe) {
      if (base.href) base.links.push({ product: "discover", href: base.href });
      base.modules = europeModules(r.eu, r.s, availability);
      base.modules.forEach(function (m) { if (m.href) base.links.push({ product: m.product, href: m.href }); });
    }
    else if (SC) {
      try {
        var ctx = SC.fromUs(r.s);
        ["discover", "quant", "technical", "technik", "supertrader", "fundamental"].forEach(function (p) {
          if (p === "supertrader" && !r.stp) return;
          var h = SC.href(ctx, p);
          if (h) base.links.push({ product: p, href: h });
        });
      } catch (e) { base.links = []; }
    }
    base.relevance = relevance(base);
    return base;
  }

  /* Rangfolge fuer "Relevanz": nur belegte, aktuelle Ereignisse zaehlen. */
  function relevance(v) {
    var n = 0;
    if (v.supertrader && v.supertrader.status === "VALID_SIGNAL") n += 8;
    if (v.high52 && v.high52.signal === "NEW_HIGH") n += 4;
    if (v.volume && v.volume.signal === "SPIKE") n += 2;
    if (v.high52 && v.high52.signal === "NEAR_HIGH") n += 1;
    return n;
  }

  /* ------------------------------------------------------------ Liste */
  function aggregate(views) {
    var out = { total: views.length, validSupertrader: 0, researchSupertrader: 0, newHighs: 0, nearHighs: 0, volumeSpikes: 0,
      stale: 0, unavailable: 0, delisted: 0, quantBands: {} };
    views.forEach(function (v) {
      if (v.identity.listing === "INACTIVE") out.delisted++;
      if (v.supertrader.status === "VALID_SIGNAL") out.validSupertrader++;
      if (v.supertrader.status === "RESEARCH_ONLY") out.researchSupertrader++;
      if (v.high52.signal === "NEW_HIGH") out.newHighs++;
      if (v.high52.signal === "NEAR_HIGH") out.nearHighs++;
      if (v.volume.signal === "SPIKE") out.volumeSpikes++;
      if ([v.price, v.quant, v.high52, v.supertrader].some(function (s) { return s.state === "STALE"; })) out.stale++;
      if (v.price.state === "UNAVAILABLE") out.unavailable++;
      if (v.quant.state === "AVAILABLE") v.quant.factors.forEach(function (f) {
        var b = out.quantBands[f.id] = out.quantBands[f.id] || { VERY_STRONG: 0, STRONG: 0, NEUTRAL: 0, WEAK: 0, VERY_WEAK: 0, NONE: 0 };
        b[f.band || "NONE"]++;
      });
    });
    return out;
  }

  var SORTS = {
    relevance: function (a, b) { return b.relevance - a.relevance || byName(a, b); },
    company: function (a, b) { return byName(a, b); },
    ticker: function (a, b) { return String(a.ticker || "").localeCompare(String(b.ticker || "")); },
    added: function (a, b) { return String(b.addedAt || "").localeCompare(String(a.addedAt || "")); },
    freshness: function (a, b) { return String(b.price.date || "").localeCompare(String(a.price.date || "")) || byName(a, b); },
    signal: function (a, b) { return rankSignal(b) - rankSignal(a) || byName(a, b); }
  };
  function byName(a, b) { return String(a.name || a.ticker || "").localeCompare(String(b.name || b.ticker || ""), "de"); }
  function rankSignal(v) { return v.supertrader.status === "VALID_SIGNAL" ? 3 : v.supertrader.status === "RESEARCH_ONLY" ? 1 : 0; }
  /* Sortierung nach einem Faktor (kein Gesamtscore): fehlende Werte ans Ende. */
  function factorSort(id) {
    function s(v) { var f = v.quant.state === "AVAILABLE" && v.quant.factors.filter(function (x) { return x.id === id; })[0]; return f && f.score != null ? f.score : -1; }
    return function (a, b) { return s(b) - s(a) || byName(a, b); };
  }
  function sort(views, key) {
    var fn = /^factor:/.test(key) ? factorSort(key.slice(7)) : SORTS[key] || SORTS.relevance;
    return views.slice().sort(fn);
  }
  var FILTERS = {
    all: function () { return true; },
    validSupertrader: function (v) { return v.supertrader.status === "VALID_SIGNAL"; },
    newHigh: function (v) { return v.high52.signal === "NEW_HIGH"; },
    nearHigh: function (v) { return v.high52.signal === "NEW_HIGH" || v.high52.signal === "NEAR_HIGH"; },
    volume: function (v) { return v.volume.signal === "SPIKE" || v.volume.signal === "ELEVATED"; },
    /* Europa: Abschnitte, die es fuer Europa noch nicht gibt (EUROPE_NOT_COVERED), sind keine offene Pruefung. */
    attention: function (v) { return [v.identity, v.price, v.quant, v.high52, v.supertrader].some(function (s) { return s.state !== "AVAILABLE" && s.reason !== "EUROPE_NOT_COVERED"; }); }
  };
  function filter(views, opts) {
    var q = String((opts && opts.query) || "").trim().toLowerCase(), f = FILTERS[(opts && opts.filter) || "all"] || FILTERS.all;
    return views.filter(function (v) {
      return f(v) && (!q || String(v.ticker || "").toLowerCase().indexOf(q) >= 0 || String(v.name || "").toLowerCase().indexOf(q) >= 0
        || String(v.note || "").toLowerCase().indexOf(q) >= 0);
    });
  }
  var GROUPS = [
    { id: "validSupertrader", label: "Supertrader: erfüllt die Regel einer Methode", test: FILTERS.validSupertrader },
    { id: "newHigh", label: "Neues 52-Wochen-Hoch", test: FILTERS.newHigh },
    { id: "volume", label: "Volumen auffällig", test: function (v) { return v.volume.signal === "SPIKE"; } },
    { id: "nearHigh", label: "Nahe 52-Wochen-Hoch", test: function (v) { return v.high52.signal === "NEAR_HIGH"; } },
    { id: "research", label: "Supertrader-Forschung", test: function (v) { return v.supertrader.status === "RESEARCH_ONLY"; } },
    { id: "attention", label: "Prüfung offen oder nicht verfügbar", test: function (v) { return v.identity.state !== "AVAILABLE" || v.price.state !== "AVAILABLE"; } },
    { id: "rest", label: "Ohne aktuelles Ereignis", test: function () { return true; } }
  ];
  /* Jede Zeile genau einmal: in der ersten zutreffenden Gruppe. */
  function group(views) {
    var left = views.slice(), out = [];
    GROUPS.forEach(function (g) {
      var hit = left.filter(g.test);
      left = left.filter(function (v) { return hit.indexOf(v) < 0; });
      if (hit.length) out.push({ id: g.id, label: g.label, items: hit });
    });
    return out;
  }

  /* --------------------------------------------- Euro-Anzeige (vorbereitet)
     Massgeblich ist immer der Kurs in der Listing-Waehrung. Auf Wunsch (spaeter: Einstellung display_currency)
     kann daneben ein Euro-Wert stehen - umgerechnet mit dem EZB-Referenzkurs vom Kursdatum oder hoechstens
     5 Kalendertage davor. Fehlt der Kurs, gibt es keinen Euro-Wert (kein Ersatzkurs). */
  var FX_MAX_GAP_DAYS = 5;
  function inEuro(doc, price) {
    if (!price || (price.state !== "AVAILABLE" && price.state !== "STALE") || !(price.close > 0)) return { state: "UNAVAILABLE", reason: "NO_PRICE" };
    if (price.currency === "EUR") return { state: "AVAILABLE", value: price.close, currency: "EUR", rate: 1, rateDate: price.date, original: true };
    var fx = doc.sources && doc.sources.fx, r = fx && fx.rates && fx.rates[price.currency];
    if (!r) return { state: "UNAVAILABLE", reason: "NO_FX_RATE" };
    var gap = (Date.parse(price.date) - Date.parse(r[0])) / 864e5;
    if (!(gap >= 0 && gap <= FX_MAX_GAP_DAYS)) return { state: "UNAVAILABLE", reason: "FX_RATE_NOT_MATCHING_PRICE_DATE" };
    return { state: "AVAILABLE", value: Math.round(price.close / r[1] * 100) / 100, currency: "EUR", rate: r[1], rateDate: r[0], source: fx.attribution, original: false };
  }

  /* ------------------------------------------------- Lokale Listen (Uebernahme)
     Die bisherigen Browser-Watchlists werden nur GELESEN. Die Zusammenfuehrung ist eine Vereinigung ueber die
     instrumentId; lokal wird nichts geloescht oder geaendert (docs/accounts/WATCHLIST.md §5). */
  var LEGACY = [
    { key: "vu-discover-watchlist-v1", product: "Discover", read: function (v) { return Array.isArray(v) ? v : []; } },
    { key: "vu.quant.watchlist.v1", product: "Quant", read: function (v) { return Array.isArray(v) ? v : []; } },
    { key: "vu2.watchlist.selection.v1", product: "Quant-Watchlist", read: function (v) { return v && v.version === "1.0.0" && Array.isArray(v.tickers) ? v.tickers : []; } }
  ];
  /** getItem(key) -> string|null. Liefert [{ticker, sources:[Produkt…]}] ohne Dubletten (max. 500). */
  function legacyTickers(getItem) {
    var out = [], at = {};
    LEGACY.forEach(function (l) {
      var raw = null;
      try { raw = getItem(l.key); } catch (e) { raw = null; }
      if (!raw || raw.length > 20000) return;
      var list = [];
      try { list = l.read(JSON.parse(raw)); } catch (e) { list = []; }
      list.forEach(function (t) {
        if (typeof t !== "string" || !/^[A-Z0-9][A-Z0-9.\-]{0,23}$/.test(t)) return;
        if (at[t] === undefined) { if (out.length >= 500) return; at[t] = out.length; out.push({ ticker: t, sources: [] }); }
        if (out[at[t]].sources.indexOf(l.product) < 0) out[at[t]].sources.push(l.product);
      });
    });
    return out;
  }
  /* Europa-Liste von Discover (vu.core.europe.watchlist.v1, {securityIds}): nur gelesen. Uebernommen wird ein Titel ueber
     seine Katalog-Kennung (names.json, Spalte eu -> instrumentId); Listings ohne geklaerte Identitaet bleiben auf dem Geraet. */
  var EUROPE_KEY = "vu.core.europe.watchlist.v1";
  /** getItem(key) -> string|null. Liefert [{securityId, sources:["Discover Europa"]}] (max. 500). */
  function legacyEurope(getItem) {
    var raw = null, ids = [];
    try { raw = getItem(EUROPE_KEY); } catch (e) { raw = null; }
    if (!raw || raw.length > 40000) return [];
    try { var v = JSON.parse(raw); ids = v && Array.isArray(v.securityIds) ? v.securityIds : []; } catch (e) { ids = []; }
    var seen = {};
    return ids.filter(function (id) { if (typeof id !== "string" || !/^ref_[A-Z0-9_]+_[A-Z0-9]{4}$/.test(id) || seen[id]) return false; seen[id] = true; return true; })
      .slice(0, 500).map(function (id) { return { securityId: id, sources: ["Discover Europa"] }; });
  }
  /** names: index(names.json); existing: instrumentIds der Konto-Watchlist. legacy: [{ticker}] und/oder [{securityId}] (Europa). */
  function planMerge(names, legacy, existing) {
    var have = {}, plan = { add: [], alreadyPresent: [], unresolved: [] };
    (existing || []).forEach(function (id) { have[id] = true; });
    legacy.forEach(function (l) {
      if (l.securityId) {
        var eid = names.resolveSecurity ? names.resolveSecurity(l.securityId) : null, er = eid ? names.get(eid) : null;
        if (!eid || !er) (plan.localOnly = plan.localOnly || []).push(l.securityId);
        else if (have[eid]) plan.alreadyPresent.push(er.s);
        else { have[eid] = true; plan.add.push({ instrumentId: eid, ticker: er.s }); }
        return;
      }
      var id = names.resolveTicker(l.ticker);
      if (!id) plan.unresolved.push(l.ticker);
      else if (have[id]) plan.alreadyPresent.push(l.ticker);
      else { have[id] = true; plan.add.push({ instrumentId: id, ticker: l.ticker }); }
    });
    return plan;
  }

  /* ------------------------------------------------------------ Ereignisse
     Vorbereitung fuer eine spaetere Benachrichtigung (WATCHLIST.md §7, APP_READINESS.md §6):
     Vergleich zweier veroeffentlichter Uebersichten, deterministisch, je
     Instrument EINMAL (nicht je Nutzer). Inhaltliche Ereignisse (Hoch, Volumen,
     Eignung, Faktorstufe, Trend) entstehen nur zwischen zwei belegten, aktuellen
     Staenden; Wechsel des Datenstands sind eigene Ereignisse (DATA_STATE_CHANGE).
     Jede Seite wird zu ihrem eigenen Veroeffentlichungszeitpunkt bewertet
     (generatedAt), damit ein aelterer Stand nicht nachtraeglich "veraltet" wirkt.
     Keine Zustellung: wer welches Ereignis bekommt (watchlist_items.alerts x Tarif),
     entscheidet eine spaetere, freigabepflichtige Stufe.

     eventId = "ev_" + FNV-1a-64 ueber Wertpapier (instrumentId und securityId aus
     core/identity.js), Art, Unterart, Gegenstand (Faktor, Strategie, Abschnitt),
     vorher, nachher und Datenstand. Derselbe Wechsel ergibt bei jedem Lauf dieselbe
     ID; die Regelversion steht in source.ruleVersion, nicht in der ID.
     Format: core/contracts/events.schema.json. */
  var FNV64_OFFSET = BigInt("0xcbf29ce484222325"), FNV64_PRIME = BigInt("0x100000001b3"), MASK64 = BigInt("0xffffffffffffffff");
  function hash64(s) {
    var bytes = new TextEncoder().encode(s), h = FNV64_OFFSET;
    for (var k = 0; k < bytes.length; k++) { h ^= BigInt(bytes[k]); h = (h * FNV64_PRIME) & MASK64; }
    return ("000000000000000" + h.toString(16)).slice(-16);
  }
  function canon(x) {
    if (x === undefined) return "null";
    if (x === null || typeof x !== "object") return JSON.stringify(x);
    if (Array.isArray(x)) return "[" + x.map(canon).join(",") + "]";
    return "{" + Object.keys(x).sort().map(function (k) { return JSON.stringify(k) + ":" + canon(x[k]); }).join(",") + "}";
  }
  function eventIdFor(p) {
    return "ev_" + hash64(canon([p.instrumentId || null, p.securityId || null, p.type, p.subtype || null, p.subject || null, p.before === undefined ? null : p.before,
      p.after === undefined ? null : p.after, p.asOf]));
  }
  var EVENT_SOURCES = ["price", "quant", "technical", "supertrader"];
  var SECTION_OF = { price: "price", quant: "quant", technical: "trend", supertrader: "supertrader" };
  function docTime(doc, fallback) { var t = Date.parse(doc && doc.generatedAt || ""); return isFinite(t) ? new Date(t) : fallback; }
  function sourceState(doc, id, now) { var f = freshness(doc, id, null, now); return f.state === "UNAVAILABLE" ? "UNAVAILABLE" : f.state; }
  function sectionState(s) { return s ? s.state + (s.state === "AVAILABLE" ? "" : ":" + (s.reason || "")) : "UNAVAILABLE:"; }
  function isDate(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }

  function events(prevDoc, nextDoc, opts) {
    opts = opts || {};
    if (!Id || typeof Id.securityIdForTicker !== "function") throw new Error("IDENTITY_MISSING: core/identity.js fehlt");
    var prev = index(prevDoc), next = index(nextDoc), out = [];
    var now = opts.now || docTime(nextDoc, new Date()), nowBefore = opts.nowBefore || docTime(prevDoc, now);
    var list = opts.instrumentIds || nextDoc.cols.i;
    var fallbackDay = (nextDoc.generatedAt || now.toISOString()).slice(0, 10);
    var srcB = nextDoc.sources || {}, srcA = prevDoc.sources || {};
    function sid(ticker) { try { return ticker ? Id.securityIdForTicker(ticker) : null; } catch (e) { return null; } }
    function ev(o) {
      var asOf = isDate(o.asOf) ? o.asOf : fallbackDay, s = o.sourceId && (srcB[o.sourceId] || srcA[o.sourceId]) || {};
      /* Europa: securityId des Katalogs (ref_SAP_DE_XETR), nie aus dem Kuerzel gebildet. */
      var securityId = o.v ? (o.v.region === "EUROPE" ? o.v.securityId || null : sid(o.v.ticker)) : null;
      out.push({ schemaVersion: "vu-event-1.0.0",
        eventId: eventIdFor({ instrumentId: o.v ? o.v.instrumentId : null, securityId: securityId || (o.v ? null : "source:" + o.sourceId), type: o.type, subtype: o.subtype,
          subject: o.subject, before: o.before, after: o.after, asOf: asOf }),
        type: o.type, subtype: o.subtype, instrumentId: o.v ? o.v.instrumentId : null, securityId: securityId, ticker: o.v ? o.v.ticker : null,
        occurredAt: now.toISOString(), asOf: asOf,
        source: { domain: s.domain || o.sourceId, artifact: s.artifact || BASE, ruleVersion: RULE_VERSION },
        evidence: o.evidence, severity: o.severity || "INFO", expiresAt: null });
    }

    /* Datenstand je Quelle (einmal je Lauf, kein Instrument): neuer Stichtag, Wechsel der Frische, fehlende Welt. */
    var changedSource = {};
    EVENT_SOURCES.forEach(function (k) {
      var a = srcA[k], b = srcB[k], sa = sourceState(prevDoc, k, nowBefore), sb = sourceState(nextDoc, k, now);
      if (sa !== sb) {
        changedSource[k] = true;
        ev({ type: "DATA_STATE_CHANGE", subtype: "SOURCE_STATE_CHANGED", sourceId: k, subject: k, before: sa, after: sb, asOf: (b || a || {}).asOf,
          evidence: { source: k, stateBefore: sa, state: sb, asOfBefore: a ? a.asOf || null : null, asOf: b ? b.asOf || null : null },
          severity: sb === "UNAVAILABLE" || sb === "STALE" ? "NOTABLE" : "INFO" });
      }
      if (a && b && isDate(b.asOf) && (!isDate(a.asOf) || b.asOf > a.asOf))
        ev({ type: "DATA_STATE_CHANGE", subtype: "SOURCE_UPDATED", sourceId: k, subject: k, before: a.asOf || null, after: b.asOf, asOf: b.asOf,
          evidence: { source: k, asOfBefore: a.asOf || null, asOf: b.asOf, generatedAtBefore: a.generatedAt || null, generatedAt: b.generatedAt || null } });
    });

    list.forEach(function (id) {
      var a = view(prev, { instrumentId: id }, nowBefore), b = view(next, { instrumentId: id }, now);
      /* Erstbeobachtung, Delisting, gesperrte Identitaet: kein Vergleich, kein Ereignis. */
      if (b.identity.state !== "AVAILABLE" || a.identity.state !== "AVAILABLE") return;

      // Datenstand je Abschnitt - nur, wenn sich nicht die ganze Quelle geaendert hat (dann ein Quellereignis statt tausender)
      EVENT_SOURCES.forEach(function (k) {
        if (changedSource[k]) return;
        var sa = sectionState(a[SECTION_OF[k]]), sb = sectionState(b[SECTION_OF[k]]);
        if (sa === sb) return;
        var bs = b[SECTION_OF[k]];
        ev({ type: "DATA_STATE_CHANGE", subtype: "SECTION_STATE_CHANGED", v: b, sourceId: k, subject: k, before: sa, after: sb,
          asOf: bs.date || bs.asOf || (srcB[k] || {}).asOf,
          evidence: { section: k, stateBefore: a[SECTION_OF[k]].state, reasonBefore: a[SECTION_OF[k]].reason || null, state: bs.state, reason: bs.reason || null },
          severity: bs.state === "AVAILABLE" ? "INFO" : "NOTABLE" });
      });

      // Kurs: Tagesbewegung ab 5 % (Betrag), einmal je neuem Schlusstag; nur mit verfuegbarem, nicht veraltetem Kurs
      if (b.price.state === "AVAILABLE" && typeof b.price.change === "number" && Math.abs(b.price.change) >= MOVE_THRESHOLD
          && a.price.state !== "UNAVAILABLE" && b.price.date && b.price.date !== a.price.date)
        ev({ type: "PRICE_MOVE", subtype: b.price.change > 0 ? "DAILY_UP_5" : "DAILY_DOWN_5", v: b, sourceId: "price",
          before: b.price.previousDate, after: b.price.date, asOf: b.price.date,
          evidence: { change: b.price.change, close: b.price.close, currency: b.price.currency, previousDate: b.price.previousDate, date: b.price.date,
            threshold: MOVE_THRESHOLD, basis: b.price.basis || null }, severity: "NOTABLE" });

      // Bericht: ein neuer Quartals- oder Jahresbericht ist eingereicht (Einreichungsdatum neuer als vorher); Erstbeobachtung still
      if (a.filings && b.filings && a.filings.state === "AVAILABLE" && b.filings.state === "AVAILABLE" && b.filings.filed > a.filings.filed)
        ev({ type: "EARNINGS", subtype: b.filings.kind === "ANNUAL" ? "ANNUAL_REPORT" : "QUARTERLY_REPORT", v: b, sourceId: "filings",
          before: a.filings.filed, after: b.filings.filed, asOf: b.filings.filed,
          evidence: { filed: b.filings.filed, filedBefore: a.filings.filed, period: b.filings.period, periodEnd: b.filings.periodEnd, kind: b.filings.kind, source: "SEC" },
          severity: "NOTABLE" });

      // 13F: ein Fonds meldet eine NEUE Position, die in der vorigen Uebersicht nicht stand; Erstbeobachtung still
      if (a.funds13f && b.funds13f && a.funds13f.state === "AVAILABLE" && b.funds13f.state === "AVAILABLE") {
        var known = {}; a.funds13f.newPositions.forEach(function (x) { known[x] = true; });
        var added = b.funds13f.newPositions.filter(function (x) { return !known[x]; });
        if (added.length)
          ev({ type: "FUND_13F", subtype: "NEW_POSITION", v: b, sourceId: "funds13f", subject: b.funds13f.period, before: a.funds13f.newPositions, after: b.funds13f.newPositions,
            asOf: b.funds13f.period, evidence: { period: b.funds13f.period, funds: added.slice(0, 10), fundNames: added.slice(0, 10).map(function (x) { return (srcB.funds13f && srcB.funds13f.funds || {})[x] || x; }),
              fundsCount: added.length, holders: b.funds13f.holders, source: "SEC 13F" } });
      }

      // Elliott: neue Hauptlesart (Muster oder Richtung) bzw. bestaetigte Welle/abgeschlossenes Muster bei gleicher Lesart
      if (a.elliott && b.elliott && a.elliott.state === "AVAILABLE" && b.elliott.state === "AVAILABLE") {
        var ea = a.elliott, eb = b.elliott, ekey = function (x) { return x.pattern + "/" + (x.direction || ""); };
        if (ekey(ea) !== ekey(eb))
          ev({ type: "ELLIOTT_CHANGE", subtype: "READING_CHANGED", v: b, sourceId: "elliott", before: ekey(ea), after: ekey(eb), asOf: eb.asOf,
            evidence: { patternBefore: ea.pattern, pattern: eb.pattern, directionBefore: ea.direction, direction: eb.direction, status: eb.status, model: "EXPERIMENTAL" } });
        else if ((ea.wave === eb.wave && ea.waveStatus !== "CONFIRMED" && eb.waveStatus === "CONFIRMED") || (!ea.complete && eb.complete))
          ev({ type: "ELLIOTT_CHANGE", subtype: "WAVE_CONFIRMED", v: b, sourceId: "elliott", subject: eb.wave, before: [ea.waveStatus, ea.complete], after: [eb.waveStatus, eb.complete], asOf: eb.asOf,
            evidence: { pattern: eb.pattern, wave: eb.wave, waveStatusBefore: ea.waveStatus, waveStatus: eb.waveStatus, complete: eb.complete, model: "EXPERIMENTAL" } });
      }

      // Kurs und Technik
      if (b.high52.signal === "NEW_HIGH" && a.high52.state === "AVAILABLE" && a.high52.signal !== "NEW_HIGH")
        ev({ type: "PRICE_EVENT", subtype: "NEW_52W_HIGH", v: b, sourceId: "technical", before: a.high52.signal, after: b.high52.signal, asOf: b.high52.asOf,
          evidence: { distanceBefore: a.high52.distance == null ? null : a.high52.distance, distance: b.high52.distance }, severity: "NOTABLE" });
      if (b.volume.signal === "SPIKE" && a.volume.state === "AVAILABLE" && a.volume.signal !== "SPIKE")
        ev({ type: "PRICE_EVENT", subtype: "VOLUME_SPIKE", v: b, sourceId: "technical", before: a.volume.signal, after: b.volume.signal, asOf: b.trend.asOf,
          evidence: { relVolBefore: a.volume.relVol == null ? null : a.volume.relVol, relVol: b.volume.relVol } });
      if (a.trend.state === "AVAILABLE" && b.trend.state === "AVAILABLE") {
        if (a.trend.structure && b.trend.structure && a.trend.structure !== b.trend.structure)
          ev({ type: "TECHNICAL_CHANGE", subtype: "TREND_STRUCTURE_CHANGED", v: b, sourceId: "technical", before: a.trend.structure, after: b.trend.structure, asOf: b.trend.asOf,
            evidence: { structureBefore: a.trend.structure, structure: b.trend.structure } });
        if (typeof a.trend.aboveSma200 === "boolean" && typeof b.trend.aboveSma200 === "boolean" && a.trend.aboveSma200 !== b.trend.aboveSma200)
          ev({ type: "TECHNICAL_CHANGE", subtype: b.trend.aboveSma200 ? "SMA200_CROSS_UP" : "SMA200_CROSS_DOWN", v: b, sourceId: "technical",
            before: a.trend.aboveSma200, after: b.trend.aboveSma200, asOf: b.trend.asOf, evidence: { aboveSma200Before: a.trend.aboveSma200, aboveSma200: b.trend.aboveSma200 } });
      }

      // Supertrader: Eignung nur bei freigegebener Strategie; Zustandswechsel je Strategie mit Freigabe-Kennzeichen
      if (a.supertrader.state === "AVAILABLE" && b.supertrader.state === "AVAILABLE") {
        var validB = b.supertrader.entries.filter(function (e) { return e.released && e.actionable; }).map(function (e) { return [e.strategyId, e.state]; });
        if (b.supertrader.status === "VALID_SIGNAL" && a.supertrader.status !== "VALID_SIGNAL")
          ev({ type: "SUPERTRADER_SIGNAL", subtype: "VALID_SIGNAL", v: b, sourceId: "supertrader", before: a.supertrader.status, after: validB, asOf: b.supertrader.asOf,
            evidence: { entries: validB }, severity: "NOTABLE" });
        if (a.supertrader.status === "VALID_SIGNAL" && b.supertrader.status !== "VALID_SIGNAL")
          ev({ type: "SUPERTRADER_SIGNAL", subtype: "VALID_SIGNAL_ENDED", v: b, sourceId: "supertrader", before: "VALID_SIGNAL", after: b.supertrader.status, asOf: b.supertrader.asOf,
            evidence: { statusBefore: "VALID_SIGNAL", status: b.supertrader.status } });
        var byA = {}, seen = {};
        a.supertrader.entries.forEach(function (e) { byA[e.strategyId] = e; });
        b.supertrader.entries.concat(a.supertrader.entries).forEach(function (e) {
          if (seen[e.strategyId]) return; seen[e.strategyId] = true;
          var x = byA[e.strategyId] || null, y = b.supertrader.entries.filter(function (z) { return z.strategyId === e.strategyId; })[0] || null;
          var sx = x ? x.state : null, sy = y ? y.state : null;
          if (sx === sy) return;
          var released = !!(y ? y.released : x.released);
          ev({ type: "SUPERTRADER_SIGNAL", subtype: "STATE_CHANGED", v: b, sourceId: "supertrader", subject: e.strategyId, before: sx, after: sy, asOf: b.supertrader.asOf,
            evidence: { strategyId: e.strategyId, stateBefore: sx, state: sy, released: released, presentation: released ? "RELEASED" : "RESEARCH", version: (y || x).version },
            severity: released && y && y.actionable ? "NOTABLE" : "INFO" });
        });
      }

      // Quant: deutlicher Faktorwechsel, Datenqualitaet - kein Gesamtscore
      if (b.quant.state === "AVAILABLE" && a.quant.state === "AVAILABLE") {
        /* "Deutlich": Wechsel um mindestens zwei Stufen (factor-band-2.0.0), nicht jede Nachkommastelle. */
        var order = ["VERY_WEAK", "WEAK", "NEUTRAL", "STRONG", "VERY_STRONG"];
        b.quant.factors.forEach(function (f, k) {
          var g = a.quant.factors[k];
          if (!f.band || !g || !g.band || g.id !== f.id) return;
          var d = order.indexOf(f.band) - order.indexOf(g.band);
          if (Math.abs(d) >= 2) ev({ type: "QUANT_CHANGE", subtype: d > 0 ? "FACTOR_BAND_UP" : "FACTOR_BAND_DOWN", v: b, sourceId: "quant", subject: f.id, before: g.band, after: f.band,
            asOf: b.quant.asOf, evidence: { factor: f.id, bandBefore: g.band, band: f.band, scoreBefore: g.score, score: f.score } });
        });
        if (a.quant.dataQuality && b.quant.dataQuality && a.quant.dataQuality !== b.quant.dataQuality)
          ev({ type: "QUANT_CHANGE", subtype: "DATA_QUALITY_CHANGED", v: b, sourceId: "quant", before: a.quant.dataQuality, after: b.quant.dataQuality, asOf: b.quant.asOf,
            evidence: { before: a.quant.dataQuality, after: b.quant.dataQuality } });
      }
    });
    return out;
  }

  return { VERSION: VERSION, SCHEMA: SCHEMA, RULE_VERSION: RULE_VERSION, NEAR_HIGH: NEAR_HIGH, MOVE_THRESHOLD: MOVE_THRESHOLD, FACTOR_LABEL: FACTOR_LABEL, REASON: REASON,
    PATHS: PATHS, EUROPE_MODULES: EUROPE_MODULES.slice(), availabilityShards: availabilityShards, LEGACY_KEYS: LEGACY.map(function (l) { return l.key; }), legacyTickers: legacyTickers, legacyEurope: legacyEurope, planMerge: planMerge, inEuro: inEuro, load: load, merge: merge, index: index, freshness: freshness, view: view, aggregate: aggregate, sort: sort, filter: filter, group: group, events: events,
    EVENT_SOURCES: EVENT_SOURCES.slice(), eventId: eventIdFor,
    GROUPS: GROUPS.map(function (g) { return { id: g.id, label: g.label }; }) };
});
