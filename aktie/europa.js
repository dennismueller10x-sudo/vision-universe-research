/* =========================================================================
   VISION UNIVERSE — aktie/europa.js       Europäische Aktien auf /aktie/ (Datenteil)

   Owner 21.12.2026: „Eine europäische Aktie ist einfach eine weitere Aktie im bestehenden /aktie/-Modul, so als hätten wir
   eine neue US-Aktie aufgenommen.“ Darum zeichnet diese Datei nichts: sie liest die veröffentlichten Europa-Dateien und baut
   daraus dieselben Quellen, die aktie/app.js für jede Aktie liest (Aktiendatei, Übersicht, Technical-Stand, Wellen-Index),
   und lässt sie durch dasselbe Modell laufen (VUStockSheet.model.summarize). Kopf, Chart, „In drei Sätzen“, „Analyse aus
   N Modulen“, Fenster, „Das Geschäft“ und „Mehr wie …“ sind damit dieselben Bausteine wie bei NVIDIA. Was es für eine Aktie
   nicht gibt (z. B. Hedgefonds, Leerverkäufe), fehlt wie bei jeder US-Aktie ohne diese Daten.

   Nur veröffentlichte Daten, keine neue Ableitung:
     /discover/data/europe/series-long/<id>.json   Tagesschlüsse (Erzeuger europe-discover-publication.mjs)
     /discover/data/europe/series/<id>.json        Jahresreihe für „Mehr wie …“
     /discover/data/europe/fundamentals/<id>.json  Geschäftszahlen (gleiche Form wie die US-Aktiendatei)
     /discover/data/europe/termine.json            nächster Termin für Geschäftszahlen (europe-earnings-calendar.mjs)
     /quant/data/product/europe-quant-v1.json      Eigenschaften (build-europe-quant.mjs)
     /quant/data/technical-intelligence/v3/europe/index.json  Elliott-Lesart je Aktie (ti-europe.mjs)
   Euro: Börsenwährung -> Euro nur über den zentralen FX-Layer (VUFx.Bootstrap.regionSeries); der Dollar-Schalter rechnet
   Europa nicht um. Technical: dieselbe Regel wie das Modul (Kurs über/unter der 50- und 200-Tage-Linie) auf dem geprüften
   Analyse-Eingang (core/europe-analysis-input.js#daily); sperrt der Eingang, gilt „Keine Aussage zum Trend“ wie bei einer
   US-Aktie ohne gültigen Stand. Elliott: „zählbar“ wie der Wellen-Index (elliottApplicable HIGH oder MODERATE).

   UMD: Browser (globalThis.VUAktieEuropa, gelesen von aktie/app.js), Node (Tests: das Modell).
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUAktieEuropa = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var VERSION = "aktie-europa-2.0.0";
  /* Kürzel-Endung -> Börse (MIC), 1:1 wie im Europa-Katalog (scripts/marketstack: SAP.DE an XETR, VOD.L an XLON). */
  var SUFFIX_MIC = Object.freeze({ DE: "XETR", L: "XLON", PA: "XPAR", MI: "XMIL", MC: "XMAD", ST: "XSTO", CO: "XCSE", AS: "XAMS", HE: "XHEL", OL: "XOSL", VI: "XWBO", BR: "XBRU", SW: "XSWX", LS: "XLIS" });
  var VENUE = Object.freeze({ XETR: "Xetra", XLON: "London", XPAR: "Paris", XMIL: "Mailand", XMAD: "Madrid", XSTO: "Stockholm", XCSE: "Kopenhagen", XAMS: "Amsterdam", XHEL: "Helsinki", XOSL: "Oslo", XWBO: "Wien", XBRU: "Brüssel", XSWX: "Zürich", XLIS: "Lissabon" });
  var COUNTRY = Object.freeze({ DE: "Deutschland", GB: "Großbritannien", FR: "Frankreich", IT: "Italien", ES: "Spanien", NL: "Niederlande", SE: "Schweden", DK: "Dänemark", FI: "Finnland", CH: "Schweiz", AT: "Österreich", NO: "Norwegen", BE: "Belgien", PT: "Portugal", LU: "Luxemburg", JE: "Jersey", IE: "Irland" });
  var EU_TICKER = /^([A-Z0-9][A-Z0-9-]{0,15})\.([A-Z]{1,2})$/;
  var EU_ID = /^ref_[A-Z0-9_]+_([A-Z0-9]{4})$/;
  var PATHS = Object.freeze({
    quant: "/quant/data/product/europe-quant-v1.json",
    ti: "/quant/data/technical-intelligence/v3/europe/index.json",
    classification: "/discover/data/europe/classification.json",
    reelIndex: "/aktie/reel-content/europa/index.json",
    reel: function (t) { return "/aktie/reel-content/europa/" + encodeURIComponent(t) + ".json"; },
    spark: function (id) { return "/discover/data/europe/series/" + encodeURIComponent(id) + ".json"; },
    series: function (id) { return "/discover/data/europe/series-long/" + encodeURIComponent(id) + ".json"; },
    fundamentals: function (id) { return "/discover/data/europe/fundamentals/" + encodeURIComponent(id) + ".json"; },
    termine: "/discover/data/europe/termine.json",
    manifest: "/discover/data/europe/manifest.json"
  });

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function r1(v) { return Math.round(v * 10) / 10; }

  /* ------------------------------------------------------------------ Modell */

  /** Adressteil -> {securityId, ticker|null} oder null. SAP.DE, sap.de und ref_SAP_DE_XETR meinen dasselbe Listing.
      US-Kürzel (NVDA, BRK.B, BRK-B) sind keine Europa-Adresse. */
  function resolve(raw) {
    var s = String(raw == null ? "" : raw).trim();
    var id = EU_ID.exec(s);
    if (id) return VENUE[id[1]] ? { securityId: s, ticker: null } : null;
    var m = EU_TICKER.exec(s.toUpperCase());
    if (!m || !SUFFIX_MIC[m[2]]) return null;
    var t = m[1] + "." + m[2];
    /* Europa-Listing-ID (Schema der Europa-Veroeffentlichung, scripts/technical/lib/ti-europe.mjs): Kuerzel und Boerse; core/identity.js
       bildet nur US-IDs aus Kuerzeln. Ob es das Listing gibt, entscheidet load() an den veroeffentlichten Daten. */
    return { securityId: ["ref", t.replace(/[^A-Z0-9]/g, "_"), SUFFIX_MIC[m[2]]].join("_"), ticker: t };
  }
  /** Ist der Adressteil eine Europa-Adresse? (aktie/app.js fragt vor der US-Normalisierung, die SAP.DE sonst zu SAP-DE machte.) */
  function isEuropeRoute(raw) { return !!resolve(raw); }

  /** Kurzname: Rechtsform und Sitz weg, GROSSSCHREIBUNG des Katalogs als Eigenname (wie core/europe-stock-brief.js#shortName),
      danach die Regel der Aktienseite (VUStockSheet.model.shortName). */
  function euShort(name, base) {
    var s = String(name || "").replace(/\s+in\s+[A-ZÄÖÜ][a-zäöüß]+$/, "").replace(/\s*&\s*Co\.?\s*KGaA$/i, "").replace(/\s+(SE|AG)\s*&\s*Co\.?\s*KGaA$/i, "").replace(/\s+Kommanditgesellschaft auf Aktien$/i, "")
      .trim(), prev;
    do { prev = s; s = s.replace(/\s+(Public Limited Company|Aktiengesellschaft|AG|SE|KGaA|N\.V\.|S\.A\.|SA|S\.p\.A\.|SpA|plc|ASA|AB|A\/S|Oyj|Group|Holding|Holdings)\.?$/i, "").trim(); } while (s !== prev && s);
    if (s && s === s.toUpperCase()) s = s.split(" ").map(function (w) { return w.length > 3 ? w.charAt(0) + w.slice(1).toLowerCase() : w; }).join(" ");
    return base ? base(s) || s : s;
  }
  function sma(values, n) {
    if (!Array.isArray(values) || values.length < n) return null;
    var s = 0;
    for (var i = values.length - n; i < values.length; i++) s += values[i];
    return s / n;
  }
  /** Technical-Urteil aus geprüften Tagesschlüssen (EUR): Kurs über/unter SMA 50 und SMA 200, Abstand zum Jahreshoch. */
  function techOf(rows, chartSummary) {
    if (!Array.isArray(rows) || rows.length < 200) return null;
    var c = rows.map(function (r) { return Array.isArray(r) ? r[1] : r.close; }), last = c[c.length - 1];
    var s50 = sma(c, 50), s200 = sma(c, 200), year = c.slice(-253), hi = Math.max.apply(null, year);
    var v = chartSummary(last > s50, last > s200);
    return { word: v[0], tone: v[1], sma50: s50, sma200: s200, last: last, dist200: s200 ? last / s200 - 1 : null, dist50: s50 ? last / s50 - 1 : null,
      high52: hi, distHigh: hi > 0 ? last / hi - 1 : null, asOf: Array.isArray(rows[rows.length - 1]) ? rows[rows.length - 1][0] : rows[rows.length - 1].date };
  }

  /** Quant: Profil (Werte 0–100 je Eigenschaft wie die US-Kachel), Stufen, Quant Score oder sein Grund. */
  function quantOf(row, keys, strongBands) {
    if (!row || !row.factors) return null;
    var profile = {}, strong = {}, have = [];
    keys.forEach(function (k) {
      var f = row.factors[k];
      if (f && f.state !== "UNAVAILABLE" && isNum(f.score)) { profile[k] = Math.round(f.score); strong[k] = strongBands.indexOf(f.band) >= 0; have.push(k); }
      else profile[k] = null;
    });
    if (!have.length) return null;
    var n = have.filter(function (k) { return strong[k]; }).length, q = row.quantScore;
    return { profile: profile, strongKeys: strong, strong: n, of: have.length, word: n + " von " + have.length + " stark",
      score: q && isNum(q.value) ? { value: q.value, place: q.place, of: q.of, band: q.band, bandLabel: q.bandLabel || null, weight: q.weight } : null,
      reason: q ? null : (row.quantScoreText || "Quant Score nicht verfügbar."), asOf: row.asOf || null };
  }

  /** Elliott-Zeile des Europa-Index in der Form des Wellen-Index (applicable.rows), damit VUStockSheet.model.elliottOf gilt. */
  /* direction und invalidation des Index stammen aus dem Szenario-Modell, nicht aus der Zählung (Owner 23.11.2026): sie stehen hier nicht. */
  var APPLICABLE = ["HIGH", "MODERATE"];
  function ewDocOf(ti, id) {
    var rows = ti && Array.isArray(ti.rows) ? ti.rows : null;
    if (!rows) return null;
    var pick = rows.filter(function (r) { return r && APPLICABLE.indexOf(r.elliottApplicable) >= 0; });
    var mine = rows.filter(function (r) { return r && r.t === id; })[0] || null;
    var map = function (r) { return { t: r.t, n: r.n || r.t, cur: "€", tf: r.tf || null, asOf: r.asOf || null, close: isNum(r.close) ? r.close : null, el: r.elliott || null, st: r.structure || null, dir: null, inv: null, app: r.elliottApplicable, cl: r.elliottClarity || null, rr: r.relabelRisk || null }; };
    return { known: !!mine, skipped: !mine && Array.isArray(ti.skipped) ? ti.skipped.filter(function (s) { return s && s.t === id; })[0] || null : null,
      applicable: { n: rows.length, count: pick.length, asOf: ti.reference || null, rows: mine && APPLICABLE.indexOf(mine.elliottApplicable) >= 0 ? [map(mine)] : [] } };
  }

  /** „Mehr wie …“: ähnliche Börsenwert-Größe (Abstand im Logarithmus), ohne Ländertrennung (Owner 21.12.2026), sonst Kürzel; höchstens n. */
  function peersOf(rows, me, n) {
    if (!me || !Array.isArray(rows)) return [];
    var cap = function (r) { var m = r && r.fundamentals && r.fundamentals.marketCap; return m && isNum(m.value) && m.value > 0 ? m.value : null; };
    var mine = cap(me);
    /* Andere Gattung derselben Firma (VOW.DE / VOW3.DE) ist kein Vergleich: gleicher Kurzname zählt nicht. */
    var same = function (r) { return euShort(r.name) === euShort(me.name); };
    return rows.filter(function (r) { return r && r.securityId !== me.securityId && r.ticker && r.eligible !== false && !same(r); })
      .map(function (r) { var c = cap(r); return { r: r, d: mine && c ? Math.abs(Math.log(c / mine)) : 99 }; })
      .sort(function (a, b) { return a.d - b.d || (a.r.ticker < b.r.ticker ? -1 : 1); }).slice(0, n || 8)
      .map(function (x) { return { securityId: x.r.securityId, ticker: x.r.ticker, name: x.r.name || x.r.ticker }; });
  }


  /**
   * Quellen in der Form der US-Aktie (VUStockSheet.data.load): {ticker, detail, watch, tech}. Danach rechnet
   * VUStockSheet.model.summarize die Seite wie bei jeder Aktie.
   * x: {id, ticker, name, venue, fd (Europa-Aktiendatei), row (Quant-Zeile), price {value, date, changePct}, tech (techOf), blocked}
   */
  /* Sektor und Branche: discover/data/europe/classification.json (scripts/discover/build-europe-classification.mjs), dieselbe
     Taxonomie wie die US-Aktiendateien (SEC-SIC, Sektor sic.mjs#sectorFromSic, Branche = SIC-Hauptgruppe; VW: „Zyklischer Konsum ·
     Fahrzeuge und Luftfahrt“). Ohne Eintrag keine Zeile, wie bei US-Aktien ohne Angabe. */
  function sectorOf(doc, id) {
    var map = doc && doc.schema === "vu-europe-classification-1" && doc.securities && typeof doc.securities === "object" ? doc.securities : null;
    var c = map && id ? map[id] : null;
    return c && typeof c.sectorLabel === "string" && c.sectorLabel ? [c.sectorLabel, typeof c.industry === "string" ? c.industry : ""] : null;
  }

  /* Nächster Termin für Geschäftszahlen (discover/data/europe/termine.json, Erzeuger scripts/firecrawl/europe-earnings-calendar.mjs):
     {date, text} für die Zeile „Nächste Zahlen“ der Aktienseite, die jede Aktie mit detail.nextReport zeigt. Vergangene Termine
     und fremde Formen: null (keine Zeile). Status: bestätigt bzw. erwartet laut Fiscal.ai, sonst eigene Schätzung. */
  var REPORT_STATUS = { CONFIRMED: "bestätigt", PROVIDER_ESTIMATE: "erwartet", ESTIMATE: "geschätzt" };
  function nextReportOf(doc, id, today) {
    var e = doc && doc.schema === "vu-europe-earnings-calendar-1" && doc.securities && id ? doc.securities[id] : null;
    if (!e || !/^\d{4}-\d{2}-\d{2}$/.test(String(e.date)) || !REPORT_STATUS[e.status]) return null;
    if (today && e.date < today) return null;
    var p = String(e.period || ""), m = /^GJ (\d{4})$/.exec(p);
    var art = m ? "Jahreszahlen " + m[1] : /^(Q[1-4]|H[12]) \d{4}$/.test(p) ? "Zahlen " + p : "Zahlen";
    return { date: e.date, status: e.status, text: e.date.slice(8, 10) + "." + e.date.slice(5, 7) + "." + e.date.slice(0, 4) + " · " + art + " · " + REPORT_STATUS[e.status] };
  }

  /* Versicherer: Fiscal.ai führt als Umsatz je Titel und Jahr verschiedene Größen (Versicherungsumsatz nach IFRS 17, gebuchte
     Beiträge, dazu das Kapitalanlageergebnis: Allianz 150,5 → 123,1 Mrd. €, Aviva 2022 negativ). Ein Zwölf-Monats-Wachstum daraus
     sagt nichts über das Geschäft und entfällt; der Umsatz selbst bleibt. Beteiligungsfirmen: VUStockSheet.model.recentGrowth. */
  function zahlenOf(x) {
    var g = x.fd && x.fd.geschaeftszahlen ? x.fd.geschaeftszahlen : null, sec = sectorOf(x.classification, x.id);
    if (!g || !sec || sec[1] !== "Versicherungen" || !isNum(g.umsatzWachstum)) return g;
    return Object.assign({}, g, { umsatzWachstum: null });
  }
  function model0() { return root.VUStockSheet && root.VUStockSheet.model; }
  function sourcesOf(x, keys) {
    var fd = x.fd || null, row = x.row || null, t = x.tech || null, p = x.price || null;
    var detail = { symbol: x.ticker, companyName: x.name, shortName: euShort(x.name, model0() && model0().shortName), was: "", exchange: x.venue || "", asOf: p ? p.date : null,
      fundamentals: fd && fd.fundamentals ? fd.fundamentals : null, geschaeftszahlen: zahlenOf(x),
      metrics: { distanceTo52wHigh: t && isNum(t.distHigh) ? t.distHigh : null }, rawValues: { distanceToSMA200: t && isNum(t.dist200) ? t.dist200 : null },
      price: p ? { value: p.value } : null, nextReport: nextReportOf(x.termine, x.id, x.today) };
    var factors = (keys || []).map(function (k) {
      var f = row && row.factors && row.factors[k];
      return f && f.state !== "UNAVAILABLE" && isNum(f.score) ? { id: k, state: "AVAILABLE", score: f.score, band: f.band || null } : { id: k, state: "UNAVAILABLE" };
    });
    var watch = { name: x.name,
      price: p ? { state: "AVAILABLE", close: p.value, currency: "EUR", change: isNum(p.changePct) ? p.changePct / 100 : null, date: p.date } : null,
      quant: factors.some(function (f) { return f.state === "AVAILABLE"; }) ? { state: "AVAILABLE", asOf: row.asOf || null, factors: factors } : null,
      high52: t && isNum(t.distHigh) ? { state: "AVAILABLE", distance: t.distHigh, signal: t.distHigh >= 0 ? "NEW_HIGH" : null } : null };
    /* Technical-Stand wie technical/data/stock: trend[0] = über SMA 50, trend[1] = über SMA 200; gesperrter Eingang = kein gültiger Stand. */
    var tech = t ? { trend: [t.last > t.sma50, t.last > t.sma200], asOf: t.asOf || null } : x.blocked ? { trend: [], frozenSince: "input", asOf: null } : null;
    return { ticker: x.ticker, name: x.name, detail: detail, watch: watch, tech: tech };
  }
  /**
   * Was die US-Datei anders trägt, nachgezogen: Name, Euro, Modul-Adressen, Elliott (Schlüssel securityId), „Mehr wie …“.
   * Keine eigene Darstellung: nur Felder, die aktie/app.js für jede Aktie liest.
   */
  function patchView(v, x, M) {
    v.name = x.name; v.short = euShort(x.name, M && M.shortName); v.rest = ""; v.what = x.karte || "";
    var sec = sectorOf(x.classification, x.id); v.sector = sec ? sec[0] : ""; v.industry = sec ? sec[1] : "";
    v.money = x.money || "EUR";
    v.quantUniverse = "Aktien";
    v.eu = { securityId: x.id, venue: x.venue || null, note: x.original ? "umgerechnet aus " + (x.original === "GBX" ? "GBP" : x.original) : null };
    var mods = v.modules || {}, href = x.href || function () { return null; };
    delete mods.discover; /* Discover-Fenster: Reihen gibt es nur für US-Aktien */
    ["fundamental", "quant", "technical"].forEach(function (k) { if (mods[k]) mods[k].href = href(k); });
    if (mods.quant) { mods.quant.moves = null; if (M && M.applyScore) M.applyScore(mods.quant, M.scoreOf(x.row && x.row.quantScore)); }
    if (x.elliott) { x.elliott.href = href("elliott"); mods.elliott = x.elliott; } else delete mods.elliott;
    var g = x.fd && x.fd.geschaeftszahlen;
    if (g && g.status === "CALCULATED" && isNum(g.umsatzTTM) && /^[a-z]{3}_m$/.test(g.einheit || "") && g.einheit !== "usd_m" && x.compact)
      v.facts.unshift({ label: M && M.revenueLabel ? M.revenueLabel(g) : "Umsatz 12 Monate", value: x.compact(g.umsatzTTM * 1e6, g.einheit.slice(0, 3).toUpperCase()), grade: "", tone: "mid" });
    v.similar = (x.peers || []).map(function (p) { return { ticker: p.ticker, securityId: p.securityId, name: euShort(p.name, M && M.shortName), path: p.path || [], return12M: isNum(p.return12M) ? p.return12M : null, eu: true }; });
    if (x.row && x.row.asOf) v.asOf.quant = x.row.asOf;
    return v;
  }

  /* Freigabe je Aktie (core/europe-publication-isolation.js): eine nicht freigegebene Aktie (manifest.publication.blocked) wird mit
     ihrem Grund gekennzeichnet, nie mit Kurs oder Chart, wie in der Europa-Liste von Discover (discover/engines/europe-product.js,
     gleiche Sätze). Ohne lesbares Verzeichnis gilt keine Aktie als freigegeben (load() lehnt ab). */
  var WITHHELD = "Für diese Aktie liegen derzeit keine geprüften aktuellen Kurse vor.";
  var REASONS = Object.freeze({ PROVIDER_DATA_UNAVAILABLE: "Grund: Die Datenquelle liefert für diese Aktie derzeit keine Kurse.",
    PRICE_DISCONTINUITY_UNRESOLVED: "Grund: Ungeklärter Kurssprung. Kurse erscheinen erst nach geprüfter Klärung.",
    PRICES_NOT_CURRENT: "Grund: Der letzte geprüfte Schlusskurs ist nicht mehr aktuell.",
    ADMISSION_CHECK_FAILED: "Grund: Die Kursdaten haben eine Qualitätsprüfung nicht bestanden.",
    DELISTED: "Grund: Die Aktie wird nach einem Delisting nicht mehr an der Börse gehandelt." });
  /** Sperrvermerk der Aktie id im Europa-Verzeichnis oder null (freigegeben). Unbekannte Grundklasse: Qualitätsprüfung nicht bestanden. */
  function blockedOf(manifest, id) {
    var list = manifest && manifest.publication && Array.isArray(manifest.publication.blocked) ? manifest.publication.blocked : [];
    var b = list.filter(function (x) { return x && x.securityId === id; })[0];
    if (!b) return null;
    var cls = REASONS[b.reasonClass] ? b.reasonClass : "ADMISSION_CHECK_FAILED";
    return { securityId: id, ticker: typeof b.ticker === "string" ? b.ticker : null, reasonClass: cls, message: WITHHELD, reason: REASONS[cls] };
  }

  var model = Object.freeze({ resolve: resolve, blockedOf: blockedOf, WITHHELD: WITHHELD, euShort: euShort, isEuropeRoute: isEuropeRoute, sma: sma, techOf: techOf, quantOf: quantOf, ewDocOf: ewDocOf, peersOf: peersOf,
    sourcesOf: sourcesOf, nextReportOf: nextReportOf, patchView: patchView, sectorOf: sectorOf, SUFFIX_MIC: SUFFIX_MIC, VENUE: VENUE, COUNTRY: COUNTRY, PATHS: PATHS });

  var doc = root.document, S = root.VUStockSheet;
  if (!doc || !S) return Object.freeze({ VERSION: VERSION, model: model });

  function getJSON(p) { return S.data.getJSON(p); }
  function scripts(list) { return list.reduce(function (p, src) { return p.then(function () { return S.data.script(src); }); }, Promise.resolve()); }
  var ANALYSIS = ["/core/europe-exchange-calendar.js", "/quant/engines/return-series.js", "/core/europe-price-adjustment.js", "/quant/engines/technical/price-jumps.js", "/core/europe-analysis-input.js"];
  var FX = ["/quant/engines/fx/fx-provider-registry.js", "/quant/engines/fx/fx-rates.js", "/quant/engines/fx/fx-freshness.js", "/quant/engines/fx/currency-registry.js", "/quant/engines/fx/currency-class.js",
    "/quant/engines/fx/currency-engine.js", "/quant/engines/fx/money-format.js", "/quant/engines/fx/currency-preference.js", "/quant/engines/fx/currency-contract.js", "/quant/engines/fx/bootstrap.js"];
  var SC = function () { return root.VUCore && root.VUCore.StockContext; };
  function hrefOf(id, ticker) {
    return function (product) {
      try { var c = SC().fromEurope({ securityId: id, ticker: ticker || null }); return SC().href(c, product); } catch (e) { return null; }
    };
  }

  /** Reihe in Euro: Euro-Titel unverändert, sonst über den FX-Layer; ohne Umrechnung null. */
  function toEuro(series) {
    if (!series || !Array.isArray(series.points)) return Promise.resolve(null);
    if (series.currency === "EUR") return Promise.resolve({ series: series, original: null });
    return scripts(FX).then(function () {
      var B = root.VUFx && root.VUFx.Bootstrap;
      if (!B || typeof B.regionSeries !== "function") return null;
      return B.regionSeries(series.points, series.quoteUnit || series.currency, "EUROPE").then(function (r) {
        if (!r || r.available !== true || !Array.isArray(r.points) || r.points.length !== series.points.length) return null;
        var pts = r.points.map(function (p) { return [p[0], p[1]]; }), EAI = root.VUCore && root.VUCore.EuropeAnalysisInput;
        return { series: Object.assign({}, series, { points: pts, currency: "EUR", quoteUnit: "EUR", ohlc: EAI ? EAI.convertOhlc(series, pts) : null }), original: series.quoteUnit || series.currency };
      });
    }).catch(function () { return null; });
  }
  function sparkOf(p) {
    return getJSON(PATHS.spark(p.securityId)).then(function (s) {
      var pts = s && Array.isArray(s.points) ? s.points.filter(function (q) { return q && isNum(q[1]) && q[1] > 0; }) : [];
      var span = pts.length > 1 ? (Date.parse(pts[pts.length - 1][0]) - Date.parse(pts[0][0])) / 864e5 : 0;
      p.path = pts.map(function (q) { return q[1]; });
      p.return12M = span >= 350 ? (pts[pts.length - 1][1] / pts[0][1] - 1) * 100 : null;
      return p;
    }, function () { return p; });
  }

  /**
   * 1T und 1W wie die Europa-Seite in Discover (Owner 20.12.2026, discover/engines/europe-detail.js#lastSession/#lastWeek):
   * 1T = der letzte Handelstag (Schluss gegen Vortagesschluss; Eröffnung/Hoch/Tief nur aus einem echten Tagesbalken, nie an
   * einem ergänzten Schlusskurs), 1W = die letzten fünf Handelstage plus der Schluss davor. points: Euro, bereinigt.
   */
  function daysOf(points, raw, year) {
    var E = root.VUDiscover && root.VUDiscover.EuropeDetail;
    if (!E || !E.lastSession || !points.length) return { session: null, week: null };
    var last = points[points.length - 1], rawLast = raw && Array.isArray(raw.points) ? raw.points.filter(function (p) { return p[0] === last[0]; })[0] : null;
    var k = rawLast && rawLast[1] > 0 ? last[1] / rawLast[1] : null;
    var row = year && year.ohlc && Array.isArray(year.ohlc.rows) ? year.ohlc.rows.filter(function (r) { return r[0] === last[0]; })[0] : null;
    var bar = row && k ? { date: row[0], open: row[1] * k, high: row[2] * k, low: row[3] * k, close: last[1] } : null;
    var fill = E.closeFill ? E.closeFill(raw && raw.provenance, points) : null;
    var wk = E.lastWeek ? E.lastWeek(points) : null;
    return { session: E.lastSession(points, { fillDates: fill ? fill.dates : [], bar: bar }), week: wk && wk.available ? wk.points : null };
  }
  /** 1T ohne Kurse im Tagesverlauf: die Tagesspanne (Tief bis Hoch mit Eröffnung, Schluss, Vortag) aus assets/vu-tagesspanne.js
      (Owner 22.12.2026, statt des einzelnen Tagesbalkens). */
  function drawDay(el, t, size) {
    var T = root.VUAktieTagesspanne;
    return T ? T.draw(el, t, size, S.fmt, { down: "#ff3348" }) : { dispose: function () {} };
  }

  /**
   * Eine europäische Aktie laden. raw: Kürzel (SAP.DE) oder securityId aus der Adresse.
   * @returns {Promise<null|{securityId, ticker, src, view, points}|{securityId, ticker, blocked}>}  null: keine Europa-Aktie unter dieser
   *   Adresse; blocked (blockedOf): nicht freigegeben, die Seite zeigt nur Name und Grund, keinen Kurs und keinen Chart.
   */
  function load(raw) {
    var r = resolve(raw), M = S.model;
    if (!r) return Promise.resolve(null);
    var id = r.securityId;
    return getJSON(PATHS.manifest).then(function (mf) {
      if (!mf || !mf.publication) throw new Error("EUROPE_MANIFEST_REQUIRED");
      var stop = blockedOf(mf, id);
      if (!stop) return loadAdmitted(r, id, M);
      return getJSON(PATHS.quant).then(function (q) {
        var row = q && Array.isArray(q.rows) ? q.rows.filter(function (y) { return y && y.securityId === id; })[0] || null : null;
        var ticker = r.ticker || stop.ticker || (row && row.ticker) || null;
        stop.ticker = ticker; stop.name = euShort((row && row.name) || "", M && M.shortName) || ticker || id;
        return { securityId: id, ticker: ticker || id, blocked: stop };
      });
    });
  }
  function loadAdmitted(r, id, M) {
    return Promise.all([getJSON(PATHS.quant), getJSON(PATHS.fundamentals(id)), getJSON(PATHS.series(id)), scripts(ANALYSIS),
      getJSON(PATHS.ti), root.VUElliottHome ? true : S.data.script("/elliott/engine/home-model.js"), getJSON(PATHS.spark(id)),
      root.VUDiscover && root.VUDiscover.EuropeDetail ? true : S.data.script("/discover/engines/europe-detail.js"), getJSON(PATHS.reelIndex), getJSON(PATHS.classification), getJSON(PATHS.termine)]).then(function (a) {
      var q = a[0], fd = a[1], series = a[2] && a[2].securityId === id ? a[2] : null, ti = a[4];
      var row = q && Array.isArray(q.rows) ? q.rows.filter(function (y) { return y && y.securityId === id; })[0] || null : null;
      if (!row && !fd && !series) return null;
      var ticker = r.ticker || (row && row.ticker) || (fd && fd.ticker) || null, mic = EU_ID.exec(id)[1];
      var name = (row && row.name) || (fd && fd.name) || ticker || id;
      var reelP = a[8] && a[8].tickers && ticker && a[8].tickers[ticker] ? getJSON(PATHS.reel(ticker)) : Promise.resolve(null);
      return Promise.all([toEuro(series), reelP]).then(function (cr) {
        var conv = cr[0], reel = cr[1];
        var s = conv ? conv.series : series, points = [], price = null, tech = null, blocked = false;
        if (s && Array.isArray(s.points)) {
          /* Splits nur über core/europe-price-adjustment.js (ADR-002), sonst die veröffentlichte Reihe. */
          var A = root.VUCore && root.VUCore.EuropePriceAdjustment, adj = A && s.corporateActions ? A.adjust(s.points, null, s.corporateActions) : null;
          points = (adj && Array.isArray(adj.points) ? adj.points : s.points).filter(function (p) { return Array.isArray(p) && isNum(p[1]) && p[1] > 0; });
          var last = points[points.length - 1], prev = points[points.length - 2];
          if (last) price = { value: last[1], date: last[0], changePct: prev ? (last[1] / prev[1] - 1) * 100 : null };
          var EAI = root.VUCore && root.VUCore.EuropeAnalysisInput;
          if (conv && EAI) {
            var inp = EAI.daily(s, { securityId: id });
            if (inp.status === "READY") tech = techOf(inp.rows.map(function (rr) { return [rr.date, rr.close]; }), M.chartSummary);
            else blocked = true;
          }
        }
        if (!conv) price = null; /* ohne Euro kein Kurs: die Seite zeigt keine fremde Währung als Euro */
        var day = conv ? daysOf(points, series, a[6]) : { session: null, week: null };
        var ew = ewDocOf(ti, id), elliott = ew && ew.known ? M.elliottOf(ew, id, root.VUElliottHome) : null;
        var peers = q ? peersOf(q.rows, row, 8) : [];
        var x = { id: id, ticker: ticker, name: name, venue: VENUE[mic] || mic, karte: reel && reel.ticker === ticker && typeof reel.karte === "string" ? reel.karte : null, classification: a[9], termine: a[10], today: new Date().toISOString().slice(0, 10), fd: fd, row: row, price: price, tech: tech, blocked: blocked, original: conv && conv.original,
          money: fd && fd.fundamentals && fd.fundamentals.units && fd.fundamentals.units.revenue || "EUR", elliott: elliott, href: hrefOf(id, ticker), compact: S.fmt.compact };
        return Promise.all(peers.map(sparkOf)).then(function (pp) {
          x.peers = pp;
          var src = sourcesOf(x, M.PROFILE_KEYS), view = patchView(M.summarize(src), x, M);
          return { securityId: id, ticker: ticker || id, src: src, view: view, points: conv ? points : [], session: day.session, week: day.week };
        });
      });
    });
  }

  /* Merken: lokale Europa-Liste wie Discover und Screener (vu.core.europe.watchlist.v1, securityIds); angemeldet zugleich die Konto-
     Watchlist über die instrumentId der globalen Suche (assets/watchlist-button.js#followListing). Derselbe Knopf wie bei US-Aktien. */
  var EU_WATCH = "vu.core.europe.watchlist.v1";
  function euIds() { try { var v = JSON.parse(root.localStorage.getItem(EU_WATCH) || "null"); return v && v.region === "EUROPE" && Array.isArray(v.securityIds) ? v.securityIds.slice() : []; } catch (e) { return []; } }
  function bindHeart(b, res) {
    if (!b || b.__vsk) return; b.__vsk = true;
    var W = root.VUWatchButton, st = { id: res.securityId, ticker: res.ticker, instrumentId: null };
    var saved = function () { return euIds().indexOf(st.id) >= 0 || !!(W && W.inAccount && st.instrumentId && W.inAccount(st.instrumentId)); };
    var paint = function () { var on = saved(); b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", st.ticker + (on ? " von der Watchlist entfernen" : " auf die Watchlist")); };
    b.addEventListener("click", function () {
      var want = !saved(), list = euIds().filter(function (y) { return y !== st.id; });
      if (want) list.unshift(st.id);
      try { root.localStorage.setItem(EU_WATCH, JSON.stringify({ version: "core-europe-contract-1.0.0", region: "EUROPE", securityIds: list.slice(0, 500) })); } catch (e) { /* nur diese Sitzung */ }
      if (W && W.followListing && st.instrumentId) W.followListing({ instrumentId: st.instrumentId, ticker: st.ticker }, want).then(function () { if (b.isConnected) paint(); });
      paint(); S.ui.toast(want ? "Auf der Watchlist" : "Entfernt");
    });
    paint();
    ["vu-watchlist-ready", "vu-watchlist-change"].forEach(function (e) { root.addEventListener(e, function () { if (b.isConnected) paint(); }); });
    getJSON("/discover/data/search/GLOBAL.json").then(function (g) {
      var e = g && Array.isArray(g.entries) ? g.entries.filter(function (y) { return y && y.region === "EUROPE" && y.securityId === st.id; })[0] : null;
      if (e) { st.instrumentId = e.i || null; if (b.isConnected) paint(); }
    });
  }

  return Object.freeze({ VERSION: VERSION, model: model, load: load, bindHeart: bindHeart, drawDay: drawDay, isEuropeRoute: isEuropeRoute, resolve: resolve });
});
