/* =========================================================================
   VISION UNIVERSE — aktie/europa.js       Europäische Aktien auf /aktie/

   Europa-Phase 2 (Owner 21.12.2026: „Europa so integriert wie US-Aktien, Referenz ist das NVIDIA-Design“):
   /aktie/#/SAP.DE und /aktie/#/ref_SAP_DE_XETR zeigen eine europäische Aktie im Aufbau der Aktienseite:
   Kopf, Kurs in Euro, Chart über die volle Breite, „In drei Sätzen“, „Analyse aus N Modulen“ (Fundamental, Quant,
   Technical, Elliott; Tipp öffnet das Fenster), „Das Geschäft“, „Im Vergleich zum DAX“, „Mehr wie …“.
   /aktie/#/<Kürzel>/<modul> öffnet das Fenster des Moduls (quant, technical, fundamental, elliott).

   Nur veröffentlichte Daten, keine neue Ableitung:
     /discover/data/europe/series-long/<id>.json   Tagesschlüsse (Erzeuger europe-discover-publication.mjs)
     /discover/data/europe/benchmark/dax.json      DAX über den ETF EXS1 (scripts/marketstack/europe-benchmark.mjs)
     /discover/data/europe/fundamentals/<id>.json  Geschäftszahlen (Fiscal.ai, gleiche Form wie die US-Aktiendatei)
     /quant/data/product/europe-quant-v1.json      Quant Score und Eigenschaften (build-europe-quant.mjs)
     /quant/data/technical-intelligence/v3/europe/index.json  Elliott-Lesart je Aktie (ti-europe.mjs)
   Euro: Börsenwährung -> Euro nur über den zentralen FX-Layer (VUFx.Bootstrap.regionSeries, wie Technical und Discover);
   der Dollar-Schalter rechnet Europa nicht um. Technical-Urteil: dieselbe Regel wie das Modul (Kurs über/unter der 50- und
   200-Tage-Linie, VUStockSheet.model.chartSummary) auf dem geprüften Analyse-Eingang (core/europe-analysis-input.js#daily);
   sperrt der Eingang (Lücken, Sprung), steht der Grund im Fenster. Elliott: „zählbar“ wie der Wellen-Index (elliottApplicable
   HIGH oder MODERATE, scripts/technical/elliott-home/home.mjs#applicableOf). Supertrader (Schattenbetrieb), Hedgefonds (13F),
   Geldfluss, Insider und Analysten gibt es für Europa nicht: die Seite sagt das in einem Satz, statt leere Kacheln zu zeigen.

   UMD: Browser (globalThis.VUAktieEuropa; die Seite hängt sich an aktie/app.js), Node (Tests: das Modell).
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUAktieEuropa = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var VERSION = "aktie-europa-1.0.0";
  /* Kürzel-Endung -> Börse (MIC), 1:1 wie im Europa-Katalog (scripts/marketstack: SAP.DE an XETR, VOD.L an XLON). */
  var SUFFIX_MIC = Object.freeze({ DE: "XETR", L: "XLON", PA: "XPAR", MI: "XMIL", MC: "XMAD", ST: "XSTO", CO: "XCSE", AS: "XAMS", HE: "XHEL", OL: "XOSL", VI: "XWBO", BR: "XBRU", SW: "XSWX", LS: "XLIS" });
  var VENUE = Object.freeze({ XETR: "Xetra", XLON: "London", XPAR: "Paris", XMIL: "Mailand", XMAD: "Madrid", XSTO: "Stockholm", XCSE: "Kopenhagen", XAMS: "Amsterdam", XHEL: "Helsinki", XOSL: "Oslo", XWBO: "Wien", XBRU: "Brüssel", XSWX: "Zürich", XLIS: "Lissabon" });
  var COUNTRY = Object.freeze({ DE: "Deutschland", GB: "Großbritannien", FR: "Frankreich", IT: "Italien", ES: "Spanien", NL: "Niederlande", SE: "Schweden", DK: "Dänemark", FI: "Finnland", CH: "Schweiz", AT: "Österreich", NO: "Norwegen", BE: "Belgien", PT: "Portugal", LU: "Luxemburg", JE: "Jersey", IE: "Irland" });
  var EU_TICKER = /^([A-Z0-9][A-Z0-9-]{0,15})\.([A-Z]{1,2})$/;
  var EU_ID = /^ref_[A-Z0-9_]+_([A-Z0-9]{4})$/;
  var MODS = ["fundamental", "quant", "technical", "elliott"];
  var PATHS = Object.freeze({
    quant: "/quant/data/product/europe-quant-v1.json",
    ti: "/quant/data/technical-intelligence/v3/europe/index.json",
    dax: "/discover/data/europe/benchmark/dax.json",
    series: function (id) { return "/discover/data/europe/series-long/" + encodeURIComponent(id) + ".json"; },
    fundamentals: function (id) { return "/discover/data/europe/fundamentals/" + encodeURIComponent(id) + ".json"; }
  });
  /* Für Europa nicht geführt (StockContext.ROUTABLE): ein Satz statt leerer Kacheln. */
  var ABSENT = "Zu dieser Aktie liegen keine Daten zu Geldfluss, Insidern, Hedgefonds (13F) und Analysten vor; Supertrader prüft sie erst im Schattenbetrieb.";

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
    return { securityId: "ref_" + t.replace(/[^A-Z0-9]/g, "_") + "_" + SUFFIX_MIC[m[2]], ticker: t };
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
  var APPLICABLE = ["HIGH", "MODERATE"];
  function ewDocOf(ti, id) {
    var rows = ti && Array.isArray(ti.rows) ? ti.rows : null;
    if (!rows) return null;
    var pick = rows.filter(function (r) { return r && APPLICABLE.indexOf(r.elliottApplicable) >= 0; });
    var mine = rows.filter(function (r) { return r && r.t === id; })[0] || null;
    var map = function (r) { return { t: r.t, n: r.n || r.t, cur: "€", tf: r.tf || null, asOf: r.asOf || null, close: isNum(r.close) ? r.close : null, el: r.elliott || null, st: r.structure || null, dir: r.direction || null, inv: isNum(r.invalidation) ? r.invalidation : null, app: r.elliottApplicable, cl: r.elliottClarity || null, rr: r.relabelRisk || null }; };
    return { known: !!mine, skipped: !mine && Array.isArray(ti.skipped) ? ti.skipped.filter(function (s) { return s && s.t === id; })[0] || null : null,
      applicable: { n: rows.length, count: pick.length, asOf: ti.reference || null, rows: mine && APPLICABLE.indexOf(mine.elliottApplicable) >= 0 ? [map(mine)] : [] } };
  }

  /** „Mehr wie …“: ähnliche Börsenwert-Größe (Abstand im Logarithmus), ohne Ländertrennung (Owner 21.12.2026), sonst Kürzel; höchstens n. */
  function peersOf(rows, me, n) {
    if (!me || !Array.isArray(rows)) return [];
    var cap = function (r) { var m = r && r.fundamentals && r.fundamentals.marketCap; return m && isNum(m.value) && m.value > 0 ? m.value : null; };
    var mine = cap(me);
    return rows.filter(function (r) { return r && r.securityId !== me.securityId && r.ticker && r.eligible !== false; })
      .map(function (r) { var c = cap(r); return { r: r, d: mine && c ? Math.abs(Math.log(c / mine)) : 99 }; })
      .sort(function (a, b) { return a.d - b.d || (a.r.ticker < b.r.ticker ? -1 : 1); }).slice(0, n || 8)
      .map(function (x) { return { securityId: x.r.securityId, ticker: x.r.ticker, name: x.r.name || x.r.ticker }; });
  }

  /** Vergleich mit dem DAX über ein Fenster (Kalendertage): beide Reihen ab dem gemeinsamen ersten Tag, Start = 100. */
  function daxCompare(points, dax, days) {
    if (!Array.isArray(points) || points.length < 2 || !Array.isArray(dax) || dax.length < 2) return null;
    var end = points[points.length - 1][0], from = new Date(Date.parse(end) - (days || 365) * 864e5).toISOString().slice(0, 10);
    var map = new Map(dax.map(function (p) { return [p[0], p[1]]; }));
    var both = points.filter(function (p) { return p[0] >= from && map.has(p[0]) && p[1] > 0 && map.get(p[0]) > 0; });
    if (both.length < 20 || (Date.parse(both[both.length - 1][0]) - Date.parse(both[0][0])) / 864e5 < (days || 365) * 0.9) return null;
    var a0 = both[0][1], b0 = map.get(both[0][0]);
    var stock = both.map(function (p) { return p[1] / a0 * 100; }), bench = both.map(function (p) { return map.get(p[0]) / b0 * 100; });
    return { from: both[0][0], to: both[both.length - 1][0], stock: stock, dax: bench, stockPct: r1(stock[stock.length - 1] - 100), daxPct: r1(bench[bench.length - 1] - 100) };
  }

  /** Umsatz, Gewinn, Free Cashflow je Geschäftsjahr aus der Europa-Aktiendatei (letzte zehn Jahre). */
  var TRACKS = [["revenue", "Umsatz"], ["net_income", "Gewinn"], ["free_cash_flow", "Cashflow"]];
  function tracksOf(fdoc) {
    var f = fdoc && fdoc.fundamentals, j = f && f.journey, units = (f && f.units) || {};
    if (!j || !j.available || !j.tracks) return [];
    return TRACKS.map(function (tr) {
      var p = (j.tracks[tr[0]] || []).filter(function (x) { return x && isNum(x.v); }).slice(-10);
      if (p.length < 2) return null;
      var a = p[p.length - 2], b = p[p.length - 1];
      return { id: tr[0], label: tr[1], currency: units[tr[0]] || "EUR", value: b.v, fy: b.fy, from: p[0].fy, growthPct: a.v > 0 ? (b.v / a.v - 1) * 100 : null, points: p.map(function (x) { return { fy: x.fy, v: x.v }; }) };
    }).filter(Boolean);
  }

  var model = Object.freeze({ resolve: resolve, euShort: euShort, isEuropeRoute: isEuropeRoute, sma: sma, techOf: techOf, quantOf: quantOf, ewDocOf: ewDocOf, peersOf: peersOf, daxCompare: daxCompare, tracksOf: tracksOf,
    SUFFIX_MIC: SUFFIX_MIC, VENUE: VENUE, COUNTRY: COUNTRY, MODS: MODS, PATHS: PATHS, ABSENT: ABSENT });

  var doc = root.document, S = root.VUStockSheet;
  if (!doc || !S) return Object.freeze({ VERSION: VERSION, model: model });

  /* ------------------------------------------------------------------- Seite */
  var D = S.draw, F = S.fmt, esc = F.esc, num = F.num;
  var state = null;
  var MARK = { strong: "▲", weak: "▼", mid: "●" };
  function tonePill(word, tone, extra) { return '<span class="k-pill ' + (tone === "strong" || tone === "plain" ? "" : tone === "weak" ? "wh" : tone === "mid" ? "dk" : "ol") + '" style="align-self:flex-start' + (extra || "") + '">' + (MARK[tone] ? MARK[tone] + "\u00a0" : "") + esc(word) + "</span>"; }
  function chg(v, digits) { return isNum(v) ? '<span class="k-pill ' + (v < 0 ? "wh" : "") + '">' + (v < 0 ? "▼" : "▲") + " " + esc(F.pct(v, digits == null ? 0 : digits)) + "</span>" : ""; }
  function sh(title, sub) { return '<div class="k-sh"><h2>' + esc(title) + "</h2>" + (sub ? "<span>" + esc(sub) + "</span>" : "") + "</div>"; }
  function dateDe(iso) { return iso ? F.dateShort(iso) + String(iso).slice(0, 4) : ""; }
  function eur(v) { return F.money(v, "EUR"); }
  var SC = function () { return root.VUCore && root.VUCore.StockContext; };
  function ctxOf(st) { try { return SC().fromEurope({ securityId: st.id, ticker: st.ticker || null }); } catch (e) { try { return SC().fromEurope({ securityId: st.id }); } catch (e2) { return null; } } }
  function modHref(st, product) { var c = ctxOf(st); try { return c ? SC().href(c, product) : null; } catch (e) { return null; } }
  function selfHash(st, mod) { return "#/" + encodeURIComponent(st.ticker || st.id) + (mod ? "/" + mod : ""); }
  function script(src) { return S.data.script(src); }
  function getJSON(p) { return S.data.getJSON(p); }

  var ANALYSIS = ["/core/europe-exchange-calendar.js", "/quant/engines/return-series.js", "/core/europe-price-adjustment.js", "/quant/engines/technical/price-jumps.js", "/core/europe-analysis-input.js"];
  var FX = ["/quant/engines/fx/fx-provider-registry.js", "/quant/engines/fx/fx-rates.js", "/quant/engines/fx/fx-freshness.js", "/quant/engines/fx/currency-registry.js", "/quant/engines/fx/currency-class.js",
    "/quant/engines/fx/currency-engine.js", "/quant/engines/fx/money-format.js", "/quant/engines/fx/currency-preference.js", "/quant/engines/fx/currency-contract.js", "/quant/engines/fx/bootstrap.js"];
  function scripts(list) { return list.reduce(function (p, src) { return p.then(function () { return script(src); }); }, Promise.resolve()); }

  /** Reihe in Euro: Euro-Titel unverändert, sonst über den FX-Layer; ohne Umrechnung null (die Seite nennt dann die Börsenwährung). */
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

  /* ------------------------------------------------------------ Kacheln */
  function mtile(id, name, pill, graphic) {
    return '<button type="button" class="k-tile k-tap" data-eu-sheet="' + id + '" aria-haspopup="dialog" style="padding:13px;min-height:158px;display:flex;flex-direction:column"><div class="k-fl k-g8"><div class="k-hud" style="width:30px;height:30px;border-radius:9px">' + D.icon(id, 17) + '</div><b class="k-sm">' + name + '</b></div><div class="k-f1 k-fl" style="justify-content:center;padding:6px 0">' + graphic + "</div>" + pill + "</button>";
  }
  function modules(st) {
    var m = st.mods, t = [], P = S.model.PROFILE_KEYS;
    if (m.fundamental) t.push(mtile("fundamental", "Fundamental", tonePill(m.fundamental.word, m.fundamental.tone), m.fundamental.series.length > 1 ? D.bars(m.fundamental.series, 130, 62) : '<div class="k-num" style="font-size:28px">' + esc(m.fundamental.big || "–") + "</div>"));
    if (m.quant) t.push(mtile("quant", "Quant", tonePill(m.quant.score ? "Score " + num(m.quant.score.value, 0) : m.quant.word, "mid"), D.radar(P.map(function (k) { return m.quant.profile[k]; }), 96)));
    if (m.technical) t.push(mtile("technical", "Technical", tonePill(m.technical.word, m.technical.tone),
      st.closes && st.closes.length > 1 ? D.line(st.closes.slice(-253), 130, 62, { sw: 2.2 }) : ""));
    if (m.elliott) t.push(mtile("elliott", "Elliott", tonePill(m.elliott.word, m.elliott.countable ? "mid" : "none"),
      m.elliott.countable ? '<div style="text-align:center"><div class="k-num k-lc" style="font-size:40px">' + esc(m.elliott.wave || "✓") + '</div><div class="k-xs k-mut k-b7 k-mt4">' + esc(m.elliott.pattern) + "</div></div>"
        : '<svg width="120" height="54" aria-hidden="true"><path class="ak-ew-none" d="M4 44 28 20 44 32 70 8 86 24 116 14" fill="none" stroke-width="2.2" stroke-dasharray="4 5" stroke-linejoin="round"/></svg>'));
    return t.join("");
  }
  function moduleNote(st) {
    var tones = ["fundamental", "technical"].map(function (k) { return st.mods[k] ? st.mods[k].tone : null; });
    var s = tones.filter(function (x) { return x === "strong"; }).length, w = tones.filter(function (x) { return x === "weak"; }).length;
    return [s ? s + " stark" : "", w ? w + " schwach" : ""].filter(Boolean).join(" · ");
  }

  /* ------------------------------------------------------------- Fenster */
  var XICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  function xbtn() { return '<button type="button" class="k-rnd k-x k-tap" data-eu-close aria-label="Schließen">' + XICON + "</button>"; }
  function mhead(st, id, name, word, tone) {
    return '<div class="k-fl k-g10"><div class="k-hud">' + D.icon(id, 22) + '</div><div style="flex:none"><div class="k-xs k-mut k-b7">' + esc(st.short) + ' in</div><h2 style="font-size:24px;white-space:nowrap">' + name + "</h2></div>" +
      (word ? tonePill(word, tone, ";align-self:center;flex:0 1 auto;margin-left:auto;min-width:0;white-space:normal;height:auto;min-height:26px;padding-block:4px;line-height:1.15") : "") + xbtn() + "</div>";
  }
  function mfoot(href, name) { return href ? '<a class="k-btn k-mt16 k-tap" style="width:100%" href="' + esc(href) + '">Im Modul ' + name + " öffnen</a>" : ""; }
  var SHEETS = {
    fundamental: function (st) {
      var m = st.mods.fundamental, tr = st.tracks[0];
      return mhead(st, "fundamental", "Fundamental", m.word, m.tone) +
        (m.text ? '<p class="k-md k-b8 k-mt12">' + esc(m.text) + ".</p>" : '<p class="k-md k-sec k-mt12">Für ' + esc(st.short) + " fehlen Wachstum oder Marge über mehrere Jahre. Die Zahlen gelten trotzdem.</p>") +
        (tr ? '<div class="k-fl k-g10 k-mt8" style="align-items:flex-end;flex-wrap:wrap"><span class="k-num" style="font-size:40px">' + esc(F.compact(tr.value, tr.currency)) + "</span>" + chg(tr.growthPct, 1) + '</div><div class="k-xs k-mut k-b7">Umsatz GJ ' + tr.fy + '</div><div class="k-mt8 ak-bars">' + D.bars(tr.points.map(function (p) { return p.v; }), 358, 110) + "</div>" : "") +
        st.facts.map(function (f) { return '<div class="k-fl k-g8 k-mt8"><span class="k-sm k-f1">' + esc(f.label) + '</span><b class="k-sm" style="text-align:right">' + esc(f.value) + "</b>" + (f.grade ? '<span class="k-pill sm ' + (f.tone === "strong" ? "" : f.tone === "weak" ? "wh" : "dk") + '" style="text-transform:none;letter-spacing:0">' + esc(f.grade) + "</span>" : "") + "</div>"; }).join("") +
        '<p class="k-xs k-mut k-mt8">' + (tr ? "Umsatz je Geschäftsjahr " + tr.from + " bis " + tr.fy + ". " : "") + "Urteil wie im Modul: die schwächere Stufe aus Umsatzwachstum und Nettomarge. Bewertung gegen den Median der europäischen Aktien. Quelle: Geschäftsberichte über Fiscal.ai" + (st.fundAsOf ? ", Stand " + dateDe(st.fundAsOf) : "") + ".</p>" + mfoot(modHref(st, "fundamental"), "Fundamental");
    },
    quant: function (st) {
      var m = st.mods.quant, K = S.model.PROFILE_KEYS, L = S.model.PROFILE_LABEL, q = m.score;
      var rows = K.filter(function (k) { return m.profile[k] != null; }).sort(function (a, b) { return m.profile[b] - m.profile[a]; });
      return mhead(st, "quant", "Quant", q ? q.bandLabel || "Quant Score" : m.word, "mid") +
        (q ? '<div class="k-card k-mt12" style="border-radius:18px"><div class="k-fl k-g12" style="align-items:center"><span class="k-num k-lc" style="font-size:44px">' + num(q.value, 0) + '</span><div class="k-f1"><b class="k-sm">Quant Score</b><div class="k-xs k-mut k-b7 k-mt4">Platz ' + num(q.place, 0) + " von " + num(q.of, 0) + " europäischen Aktien mit Quant Score · belegt " + num(q.weight * 100, 0) + " % des Gewichts</div></div></div></div>"
          : '<div class="k-card k-mt12" style="border-radius:18px"><b class="k-sm">Quant Score</b><p class="k-sm k-sec k-mt4">' + esc(m.reason) + "</p></div>") +
        '<div class="k-fl k-g12 k-mt12">' + D.radar(K.map(function (k) { return m.profile[k]; }), 140) + '<div class="k-f1" style="min-width:0">' + rows.map(function (k) {
          var x = m.profile[k];
          return '<div class="k-mt4"><div class="k-fl k-sb k-xs k-b7 k-g6"><span>' + esc(L[k]) + "</span><span>" + x + '</span></div><div class="k-bar ' + (m.strongKeys[k] ? "l" : "") + '" style="height:6px;margin-top:2px"><i style="width:' + x + '%"></i></div></div>';
        }).join("") + "</div></div>" +
        '<p class="k-xs k-mut k-mt12">Werte 0–100 je Eigenschaft, gerechnet wie bei US-Aktien, verglichen mit den europäischen Aktien (eigene Region). Stark heißt: höher als ' + S.model.STRONG + " % der bewerteten europäischen Aktien bei dieser Eigenschaft." + (m.asOf ? " Stand " + dateDe(m.asOf) + "." : "") + "</p>" + mfoot(modHref(st, "quant"), "Quant");
    },
    technical: function (st) {
      var m = st.mods.technical, rows = [];
      if (m.blocked) return mhead(st, "technical", "Technical", "Keine Aussage", "none") + '<p class="k-md k-sec k-mt12">' + esc(m.blocked) + "</p>" + mfoot(modHref(st, "technical"), "Technical");
      var w = Math.round((doc.querySelector("#vsk-m .vu-sheet-ui") || doc.getElementById("ak-main")).clientWidth || 390);
      if (isNum(m.dist200)) rows.push(["Trend", num(Math.abs(m.dist200) * 100, 1) + " % " + (m.dist200 >= 0 ? "über" : "unter") + " der 200-Tage-Linie"]);
      if (isNum(m.dist50)) rows.push(["Kurzfristig", num(Math.abs(m.dist50) * 100, 1) + " % " + (m.dist50 >= 0 ? "über" : "unter") + " der 50-Tage-Linie"]);
      if (isNum(m.distHigh)) rows.push(["Jahreshoch", m.distHigh >= -0.005 ? "Kurs am Jahreshoch" : num(Math.abs(m.distHigh) * 100, 0) + " % unter dem Hoch von " + eur(m.high52)]);
      return mhead(st, "technical", "Technical", m.word, m.tone) +
        (st.closes && st.closes.length > 1 ? '<div class="k-bleed" style="margin-top:12px;position:relative">' + D.line(st.closes.slice(-253), w, 170, { sw: 2.2, fit: true }) + "</div>" : "") +
        rows.map(function (r) { return '<div class="k-row"><b style="width:104px">' + r[0] + '</b><span class="k-sm k-sec k-f1">' + esc(r[1]) + "</span></div>"; }).join("") +
        '<p class="k-xs k-mut k-mt8">Urteil wie im Modul: Kurs über oder unter der 50- und der 200-Tage-Linie, in Euro' + (st.original ? " (umgerechnet aus " + esc(st.original === "GBX" ? "GBP" : st.original) + ")" : "") + (m.asOf ? ", Stand " + dateDe(m.asOf) : "") + ". Keine Prognose.</p>" + mfoot(modHref(st, "technical"), "Technical");
    },
    elliott: function (st) {
      var m = st.mods.elliott, DIR = { UP: "nach oben", DOWN: "nach unten" }, a = m.share;
      return mhead(st, "elliott", "Elliott", m.word, m.countable ? "mid" : "none") +
        (m.countable ? '<p class="k-md k-sec k-mt12">Das Modell zählt bei ' + esc(st.short) + " gerade eine Struktur" + (DIR[m.direction] ? " " + DIR[m.direction] : "") + '.</p><div class="k-card k-mt12 k-fl k-g12" style="border-radius:18px"><span class="k-num k-lc" style="font-size:44px">' + esc(m.wave || "✓") + '</span><b class="k-sm">' + esc(m.line) + ". Experimentelles Strukturmodell.</b></div>" +
            (m.invalid ? '<p class="k-sm k-sec k-mt8">Die Lesart ist ' + esc(m.invalid) + " (Wochenschluss).</p>" : "")
          : '<p class="k-md k-sec k-mt12">' + (m.skipped ? esc(m.skipped) : "Bei " + esc(st.short) + " lassen sich gerade keine Wellen sauber zählen. Der Chart verläuft zu unruhig für eine belastbare Lesart.") + "</p>" +
            (a && isNum(a.count) && isNum(a.n) ? '<div class="k-card k-mt12 k-fl k-g12" style="border-radius:18px"><span class="k-num k-lc" style="font-size:44px">' + num(a.count, 0) + '</span><b class="k-sm">von ' + num(a.n, 0) + " europäischen Aktien sind heute zählbar. Das ist der Normalfall.</b></div>" : "")) +
        '<p class="k-xs k-mut k-mt8">Wochenschlüsse in Euro, ohne Volumen und ohne Hoch/Tief.</p>' + mfoot(m.skipped ? null : modHref(st, "elliott"), "Elliott");
    }
  };
  function openSheet(id) {
    var st = state;
    if (!st || !SHEETS[id] || !st.mods[id]) return null;
    var el = S.ui.popup("vsk-m", "");
    if (!el) return null;
    el.setAttribute("data-ak-open", id);
    el.querySelector(".vsk").innerHTML = SHEETS[id](st);
    el.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("[data-eu-close]") && root.VUUI) root.VUUI.closeSheet(el); });
    el.addEventListener("vu-sheet-close", function () { if (state === st && root.history && root.history.replaceState && /\/[a-z]+\/?$/.test(root.location.hash)) root.history.replaceState(root.history.state, "", root.location.pathname + root.location.search + selfHash(st)); });
    return el;
  }
  function openPending() {
    var st = state;
    if (!st || !st.pending) return;
    if (st.mods[st.pending]) { var p = st.pending; st.pending = null; openSheet(p); }
    else if (st.settled) { st.pending = null; if (root.history && root.history.replaceState) root.history.replaceState(root.history.state, "", root.location.pathname + root.location.search + selfHash(st)); }
  }

  /* ------------------------------------------------------------- Markup */
  function nameSize(name) {
    var longest = String(name || "").split(/\s+/).reduce(function (m, w) { return Math.max(m, w.length); }, 0);
    return longest < 8 ? "34px" : "clamp(20px,calc((100vw - 174px) / " + (0.6 * longest).toFixed(2) + "),34px)";
  }
  function storyHtml(st) {
    var t = [];
    if (st.business) t.push('<div class="k-tile' + (st.business.tone === "strong" ? " ak-lime" : "") + '" style="width:250px"><div class="k-eb">Geschäft</div><div class="k-num k-mt4" style="font-size:30px">' + esc(st.business.word) + '</div><div class="k-mt8">' + D.bars(st.business.series, 220, 64) + '</div><p class="k-sm k-b7 k-mt8">' + esc(st.business.sentence) + "</p></div>");
    if (st.mods.technical && !st.mods.technical.blocked) {
      var m = st.mods.technical;
      t.push('<div class="k-tile" style="width:250px"><div class="k-eb">Kurs</div><div class="k-num k-mt4" style="font-size:' + (m.word.length > 14 ? 24 : 30) + 'px">' + esc(m.word) + '</div><div class="k-mt8">' + D.line(st.closes.slice(-253), 220, 64, { sw: 2.2 }) + '</div><p class="k-sm k-sec k-b7 k-mt8">' + esc(isNum(m.distHigh) ? (m.distHigh >= -0.005 ? "Am Hoch der letzten zwölf Monate." : num(Math.abs(m.distHigh) * 100, 0) + " % unter dem Jahreshoch.") : "") + "</p></div>");
    }
    if (st.valuation) {
      var v = st.valuation, mx = Math.max(v.pe, v.median || 0) || 1, row = function (label, x, me) {
        return '<div class="k-fl k-g8 k-sm k-b8' + (me ? "" : " k-mt8") + '"><span style="width:60px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"' + (me ? "" : ' class="k-mut"') + ">" + esc(label) + '</span><div class="k-bar ' + (me ? "l " : "") + 'k-f1" style="height:14px"><i style="width:' + Math.max(3, Math.round(x / mx * 100)) + "%" + (me ? "" : ";background:#55595f") + '"></i></div><span' + (me ? "" : ' class="k-mut"') + ">" + num(x, 1) + "</span></div>";
      };
      t.push('<div class="k-tile" style="width:250px"><div class="k-eb">Bewertung</div><div class="k-num k-mt4" style="font-size:30px">' + esc(v.word.replace(" als der Markt", "")) + '</div><div class="k-mt12">' + row(st.ticker || st.short, v.pe, true) + (v.median != null ? row("Europa", v.median, false) : "") + '</div><p class="k-sm k-sec k-b7 k-mt8">' + esc(v.sentence) + "</p></div>");
    }
    return t.length ? sh("In " + (t.length === 3 ? "drei" : t.length === 2 ? "zwei" : "einem") + (t.length === 1 ? " Satz" : " Sätzen")) + '<div class="k-rail" role="group" tabindex="0" aria-label="Kennzahlen in Sätzen">' + t.join("") + "</div>" : "";
  }
  function businessHtml(st) {
    if (!st.tracks.length) return "";
    return sh("Das Geschäft") + '<div class="k-px"><div class="k-tile" id="ak-biz"><div class="k-fl k-g6">' + st.tracks.map(function (tr, i) {
      return '<button type="button" class="k-tab" data-eu-track="' + tr.id + '" aria-pressed="' + (i === 0) + '" style="height:32px' + (i ? ";background:var(--k-dk)" : "") + '">' + tr.label + "</button>";
    }).join("") + "</div>" + st.tracks.map(function (tr, i) {
      var p = tr.points, mid = p[Math.floor((p.length - 1) / 3)], mid2 = p[Math.floor((p.length - 1) * 2 / 3)];
      return '<div data-eu-pane="' + tr.id + '"' + (i ? " hidden" : "") + '><div class="k-fl k-g10 k-mt12" style="align-items:flex-end"><span class="k-num" style="font-size:38px">' + esc(F.compact(tr.value, tr.currency)) + "</span>" + chg(tr.growthPct) + '</div><div class="k-mt12 ak-bars">' + D.bars(p.map(function (x) { return x.v; }), 374, 130) + '</div><div class="k-fl k-sb k-xs k-mut k-b7 k-mt4"><span>' + p[0].fy + "</span>" + (p.length > 3 ? "<span>" + mid.fy + "</span><span>" + mid2.fy + "</span>" : "") + "<span>" + p[p.length - 1].fy + "</span></div></div>";
    }).join("") + '<p class="k-xs k-mut k-mt8">Je Geschäftsjahr, in Berichtswährung. Veränderung zum Vorjahr.</p></div></div>';
  }
  function daxHtml(st) {
    var c = st.dax;
    if (!c) return "";
    var w = Math.min(Math.round((doc.getElementById("ak-main") || {}).clientWidth || 390) - 40, 640);
    var all = c.stock.concat(c.dax), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), h = 140, pad = 6;
    var path = function (vals) { return vals.map(function (v, i) { return (i ? "L" : "M") + (i / (vals.length - 1) * w).toFixed(1) + " " + (pad + (hi - v) / (hi - lo || 1) * (h - 2 * pad)).toFixed(1); }).join(" "); };
    return sh("Im Vergleich zum DAX", "12 Monate") + '<div class="k-px"><div class="k-tile" style="padding:16px"><svg width="100%" viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" role="img" aria-label="' + esc(st.short) + " " + F.pct(c.stockPct, 1) + ", DAX " + F.pct(c.daxPct, 1) + ' über zwölf Monate">' +
      '<path d="' + path(c.dax) + '" fill="none" stroke="#8b8f96" stroke-width="2" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/><path d="' + path(c.stock) + '" fill="none" stroke="var(--k-lime,#c8f531)" stroke-width="2.4" vector-effect="non-scaling-stroke"/></svg>' +
      '<div class="k-fl k-g12 k-mt12"><div class="k-f1"><div class="k-xs k-mut k-b7">' + esc(st.short) + '</div><div class="k-num" style="font-size:26px">' + esc(F.pct(c.stockPct, 1)) + '</div></div><div class="k-f1"><div class="k-xs k-mut k-b7">DAX</div><div class="k-num k-mut" style="font-size:26px">' + esc(F.pct(c.daxPct, 1)) + "</div></div></div>" +
      '<p class="k-xs k-mut k-mt8">' + esc(dateDe(c.from)) + " bis " + esc(dateDe(c.to)) + ", Schlusskurse in Euro, Start = 100. DAX über den ETF iShares Core DAX (EXS1). Vergangenheit, keine Prognose und keine Empfehlung.</p></div></div>";
  }
  function poster(p) {
    return '<a class="k-tile k-tap" style="width:128px;padding:12px" href="/aktie/#/' + encodeURIComponent(p.ticker) + '">' + D.logo(p.ticker) + '<div class="k-b8 k-mt8" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(euShort(p.name, S.model.shortName)) + '</div><div class="k-mt8" style="height:38px" data-eu-spark="' + esc(p.securityId) + '"></div><div class="k-xs k-mut k-b7">' + esc(p.ticker) + "</div></a>";
  }
  function pageHtml(st) {
    var n = Object.keys(st.mods).length, note = moduleNote(st), sub = [st.ticker, VENUE[st.mic] || st.mic, COUNTRY[st.country] || ""].filter(Boolean).join(" · ");
    return '<header class="k-px k-fl k-g12" data-eu-security="' + esc(st.id) + '">' + D.logo(st.logoKey || st.ticker || st.short, "x") + '<div class="k-f1" style="min-width:0"><h1 style="margin:0;font-size:' + nameSize(st.short) + ';line-height:1.02;overflow-wrap:break-word">' + esc(st.short) + '</h1><div class="k-sm k-mut k-mt4">' + esc(sub) + "</div>" +
      (st.name && st.name !== st.short ? '<div class="k-sm k-mut k-mt4">' + esc(st.name) + "</div>" : "") + "</div>" +
      '<button type="button" class="k-rnd k-tap k-heart" data-eu-heart aria-pressed="false" style="width:46px;height:46px">' + D.HEART + "</button></header>" +
      (st.price ? '<div class="k-px k-fl k-g10 k-mt12" style="align-items:flex-end;flex-wrap:wrap"><span class="k-num" style="font-size:52px" id="ak-price">' + esc(F.money(st.price.value, st.price.currency)) + '</span><div style="padding-bottom:4px" id="ak-move"></div></div>' +
        '<div class="k-px k-xs k-b7 k-mut k-mt4" id="ak-since">' + esc("Schluss " + dateDe(st.price.date) + (st.original ? " · umgerechnet aus " + (st.original === "GBX" ? "GBP" : st.original) : st.price.currency !== "EUR" ? " · in " + st.price.currency + ", Umrechnung in Euro gerade nicht möglich" : "")) + "</div>" : "") +
      '<div id="ak-chart" class="k-px" style="margin-top:6px;position:relative;min-height:230px"></div><span id="ak-chart-note" class="ak-sr" aria-live="polite"></span>' +
      storyHtml(st) +
      (n ? sh("Analyse aus " + n + " Modulen").replace("<h2>", '<h2 id="ak-mods-h">').replace("</h2>", "</h2>" + (note ? "<span>" + esc(note) + "</span>" : "")) + '<div class="k-px" id="ak-mods" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' + modules(st) + "</div>" : "") +
      '<p class="k-px k-xs k-mut k-mt8" id="ak-eu-absent">' + esc(ABSENT) + "</p>" +
      businessHtml(st) + daxHtml(st) +
      (st.peers.length ? sh("Mehr wie " + st.short, "Ähnlich groß") + '<div class="k-rail">' + st.peers.map(poster).join("") + "</div>" : "") +
      '<p class="k-px k-xs k-mut" style="margin-top:22px">Schlusskurse von ' + esc(VENUE[st.mic] || st.mic) + (st.price && st.price.currency !== "EUR" ? " in " + esc(st.price.currency) : " in Euro") + ", ohne Tagesverlauf. Angaben ohne Gewähr, keine Empfehlung.</p>";
  }

  /* ------------------------------------------------------------- Ablauf */
  function paintMove(r) {
    var st = state, mv = doc.getElementById("ak-move"), since = doc.getElementById("ak-since");
    if (!st || !r || !mv) return;
    if (isNum(r.pct)) mv.innerHTML = D.move(r.pct, true);
    if (since) since.textContent = r.label + " · Schluss " + dateDe(st.price.date) + (st.original ? " · umgerechnet aus " + (st.original === "GBX" ? "GBP" : st.original) : "");
    var note = doc.getElementById("ak-chart-note");
    if (note && isNum(r.pct)) note.textContent = F.pct(r.pct, 1) + " · " + r.label;
  }
  var DAYS = { "1W": 7, "1M": 31, "6M": 183, "1J": 366, "3J": 1096, "5J": 1827 };
  function windowOf(points, days) {
    if (!days || !points.length) return points;
    var from = new Date(Date.parse(points[points.length - 1][0]) - days * 864e5).toISOString().slice(0, 10);
    return points.filter(function (p) { return p[0] >= from; });
  }
  function drawChart(st) {
    var host = doc.getElementById("ak-chart");
    if (!host || !st.points || st.points.length < 2) return;
    Promise.resolve(root.VUChart ? true : script("/assets/vu-chart.js")).then(function () {
      var C = root.VUChart;
      if (!C || state !== st || !host.isConnected) return;
      var pts = st.points, ranges = [];
      ["1W", "1M", "6M", "1J", "3J", "5J"].forEach(function (id) { ranges.push({ id: id, load: function () { return Promise.resolve(windowOf(pts, DAYS[id])); } }); });
      ranges.push({ id: "Max", load: function () { return Promise.resolve(pts); } });
      if (st.chart) st.chart.dispose();
      st.chart = C.mount(host, { ranges: ranges, initial: "1J", fullBar: true, currency: st.price ? st.price.currency : "EUR", label: st.short,
        onRange: function (id, g) { if (state === st) paintMove(Object.assign({ id: id }, C.rangeChange(id, g))); } });
    });
  }
  function sparks(st) {
    Array.prototype.forEach.call(doc.querySelectorAll("[data-eu-spark]"), function (host) {
      getJSON("/discover/data/europe/series/" + encodeURIComponent(host.getAttribute("data-eu-spark")) + ".json").then(function (s) {
        var p = s && Array.isArray(s.points) ? s.points.filter(function (x) { return x && isNum(x[1]); }) : [];
        if (state === st && host.isConnected && p.length > 1) host.innerHTML = D.line(p.map(function (x) { return x[1]; }), 104, 38, { dot: false, sw: 2, fill: p[p.length - 1][1] >= p[0][1] });
      });
    });
  }
  /* Merken: lokale Europa-Liste wie Discover und Screener (vu.core.europe.watchlist.v1, securityIds); angemeldet zugleich die Konto-
     Watchlist über die instrumentId der globalen Suche (assets/watchlist-button.js#followListing). */
  var EU_WATCH = "vu.core.europe.watchlist.v1";
  function euIds() { try { var v = JSON.parse(root.localStorage.getItem(EU_WATCH) || "null"); return v && v.region === "EUROPE" && Array.isArray(v.securityIds) ? v.securityIds.slice() : []; } catch (e) { return []; } }
  function heart(st) {
    var b = main().querySelector("[data-eu-heart]"), W = root.VUWatchButton;
    if (!b) return;
    var saved = function () { return euIds().indexOf(st.id) >= 0 || !!(W && W.inAccount && st.instrumentId && W.inAccount(st.instrumentId)); };
    var paint = function () { var on = saved(); b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", (st.ticker || st.short) + (on ? " von der Watchlist entfernen" : " auf die Watchlist")); };
    b.addEventListener("click", function () {
      var want = !saved(), list = euIds().filter(function (x) { return x !== st.id; });
      if (want) list.unshift(st.id);
      try { root.localStorage.setItem(EU_WATCH, JSON.stringify({ version: "core-europe-contract-1.0.0", region: "EUROPE", securityIds: list.slice(0, 500) })); } catch (e) { /* nur diese Sitzung */ }
      if (W && W.followListing && st.instrumentId) W.followListing({ instrumentId: st.instrumentId, ticker: st.ticker }, want).then(function () { if (b.isConnected) paint(); });
      paint(); S.ui.toast(want ? "Auf der Watchlist" : "Entfernt");
    });
    paint();
    ["vu-watchlist-ready", "vu-watchlist-change"].forEach(function (e) { root.addEventListener(e, function () { if (b.isConnected) paint(); }); });
  }
  function main() { return doc.getElementById("ak-main"); }
  function fill(st) {
    if (state !== st) return;
    var el = main(), y = root.scrollY;
    if (st.chart) { st.chart.dispose(); st.chart = null; }
    el.innerHTML = pageHtml(st);
    el.setAttribute("aria-busy", "false");
    doc.title = st.name + " (" + (st.ticker || st.id) + ") · Aktie — Vision Universe®";
    drawChart(st); sparks(st); heart(st);
    if (y) root.scrollTo(0, y);
  }
  function blank(title, text) {
    var el = main();
    el.setAttribute("aria-busy", "false");
    el.innerHTML = '<div class="k-px" style="padding-top:40px"><h1 style="font-size:28px">' + esc(title) + '</h1><p class="k-md k-mut k-mt8">' + esc(text) + '</p><a class="k-btn k-mt16 k-tap" href="/discover/#/suche">Aktie suchen</a></div>';
  }

  /** Eine europäische Aktie zeigen. raw: Kürzel oder securityId aus der Adresse; mod: Fenster, das nach dem Laden öffnet. */
  function show(raw, mod) {
    var r = resolve(raw);
    if (!r) return false;
    if (state && state.id === r.securityId && state.view) {
      if (mod && MODS.indexOf(mod) >= 0) { state.pending = mod; openPending(); }
      return true;
    }
    if (state && state.chart) state.chart.dispose();
    var st = state = { id: r.securityId, ticker: r.ticker, mic: EU_ID.exec(r.securityId)[1], mods: {}, tracks: [], facts: [], peers: [], pending: MODS.indexOf(mod) >= 0 ? mod : null, settled: false, view: false };
    var el = main();
    el.setAttribute("aria-busy", "true");
    root.scrollTo(0, 0);
    var M = S.model;
    var quantP = getJSON(PATHS.quant), fundP = getJSON(PATHS.fundamentals(st.id)), seriesP = getJSON(PATHS.series(st.id));
    var analysisP = scripts(ANALYSIS);
    Promise.all([quantP, fundP, seriesP]).then(function (x) {
      if (state !== st) return;
      var q = x[0], fd = x[1], series = x[2];
      var row = q && Array.isArray(q.rows) ? q.rows.filter(function (y) { return y && y.securityId === st.id; })[0] : null;
      if (!row && !fd && !(series && series.securityId === st.id)) { blank("Keine Daten zu " + (st.ticker || st.id), "Für dieses Kürzel liegt keine europäische Aktie vor."); st.settled = true; return; }
      st.ticker = st.ticker || (row && row.ticker) || (fd && fd.ticker) || null;
      /* Kanonische Adresse: das Kürzel (SAP.DE), auch wenn die securityId kam. */
      if (st.ticker && root.history && root.history.replaceState) root.history.replaceState(root.history.state, "", root.location.pathname + root.location.search + selfHash(st, st.pending));
      st.name = (row && row.name) || (fd && fd.name) || st.ticker || st.id; st.short = euShort(st.name, M.shortName); st.country = (row && row.country) || null; st.logoKey = st.ticker;
      /* Fundamental: Urteil, Sätze und Kennzahlen aus derselben Aktiendatei wie das Modul. */
      var f = fd && fd.fundamentals, bz = fd ? M.businessVerdict(fd) : null, g = (fd && fd.geschaeftszahlen) || {};
      st.tracks = tracksOf(fd); st.fundAsOf = f && f.asOf || null;
      var rev = st.tracks.filter(function (t) { return t.id === "revenue"; })[0], revSeries = rev ? rev.points.map(function (p) { return p.v; }) : [];
      if (bz) st.business = { word: bz.label, tone: bz.kind, series: revSeries, sentence: bz.text + "." + (isNum(g.umsatzWachstum) ? " Umsatz " + F.pct(g.umsatzWachstum * 100, 0) + " in zwölf Monaten." : "") };
      if (bz || (f && f.health && f.health.available) || revSeries.length) st.mods.fundamental = { word: bz ? bz.label : "Kein Urteil", tone: bz ? bz.kind : "none", text: bz ? bz.text : null, series: revSeries.slice(-10) };
      var vw = f && M.valuationWord(f.valuation);
      if (vw && f.valuation.pe && isNum(f.valuation.pe.value)) {
        var med = f.valuation.relative && f.valuation.relative.peMedian;
        st.valuation = { word: vw[0], tone: vw[1], pe: f.valuation.pe.value, median: isNum(med) ? med : null, sentence: "KGV " + num(f.valuation.pe.value, 1) + (isNum(med) ? ", Europa " + num(med, 1) + "." : ".") };
      }
      if (g.status === "CALCULATED" && isNum(g.umsatzTTM) && /^[a-z]{3}_m$/.test(g.einheit || "")) st.facts.push({ label: "Umsatz 12 Monate", value: F.compact(g.umsatzTTM * 1e6, g.einheit.slice(0, 3).toUpperCase()), grade: "", tone: "mid" });
      ((f && f.health && f.health.available && f.health.categories) || []).forEach(function (c) {
        var yrs = f.health.horizon && f.health.horizon.years, label = { growth: "Umsatzwachstum pro Jahr" + (yrs ? " (" + yrs + " Jahre)" : ""), profitability: "Nettomarge", cashflow: "Free-Cashflow-Marge", balance: "Bilanz" }[c.id] || c.label;
        st.facts.push({ label: label, value: isNum(c.value) && c.id !== "balance" ? (c.id === "growth" ? F.pct(c.value * 100, 1) : num(c.value * 100, 1) + " %") : "", grade: c.grade, tone: M.F_GRADE[c.grade] || M.GRADE[c.grade] || "mid" });
      });
      if (st.valuation) st.facts.push({ label: "KGV", value: num(st.valuation.pe, 1), grade: st.valuation.word, tone: st.valuation.tone });
      if (f && f.valuation && f.valuation.ps && isNum(f.valuation.ps.value)) st.facts.push({ label: "KUV", value: num(f.valuation.ps.value, 1), grade: "", tone: "mid" });
      /* Quant */
      var qv = quantOf(row, M.PROFILE_KEYS, M.STRONG_BANDS);
      if (qv) st.mods.quant = qv;
      st.peers = q ? peersOf(q.rows, row, 8) : [];
      /* Kurs: erst die veröffentlichte Reihe (Euro-Titel sofort), Umrechnung und Analyse-Eingang danach. */
      var raw = series && series.securityId === st.id && Array.isArray(series.points) ? series : null;
      var ready = raw ? toEuro(raw) : Promise.resolve(null);
      return Promise.all([ready, analysisP, getJSON(PATHS.dax)]).then(function (y) {
        if (state !== st) return;
        var conv = y[0], s = conv ? conv.series : raw;
        st.original = conv ? conv.original : null;
        if (s) {
          /* Chart wie der Analyse-Eingang: Splits nur über core/europe-price-adjustment.js (ADR-002), sonst die veröffentlichte Reihe. */
          var A = root.VUCore && root.VUCore.EuropePriceAdjustment, adj = A && s.corporateActions ? A.adjust(s.points, null, s.corporateActions) : null;
          st.points = (adj && Array.isArray(adj.points) ? adj.points : s.points).filter(function (p) { return Array.isArray(p) && isNum(p[1]) && p[1] > 0; });
          var last = st.points[st.points.length - 1];
          if (last) st.price = { value: last[1], currency: conv ? "EUR" : s.currency || "EUR", date: last[0] };
          var EAI = root.VUCore && root.VUCore.EuropeAnalysisInput;
          if (conv && EAI) {
            var inp = EAI.daily(s, { securityId: st.id });
            if (inp.status === "READY") {
              st.closes = inp.rows.map(function (rr) { return rr.close; });
              var tv = techOf(inp.rows.map(function (rr) { return [rr.date, rr.close]; }), M.chartSummary);
              if (tv) st.mods.technical = tv;
            } else {
              st.closes = st.points.slice(-253).map(function (p) { return p[1]; });
              st.mods.technical = { word: "Keine Aussage", tone: "none", blocked: EAI.explain(inp, dateDe) || "Für diese Aktie liegt gerade keine geprüfte Kursreihe für die Analyse vor." };
            }
          }
          var dx = y[2];
          if (conv && dx && Array.isArray(dx.points)) st.dax = daxCompare(st.points, dx.points, 366);
        }
        st.view = true;
        fill(st);
        openPending();
        /* Elliott und die Kennung für die Konto-Watchlist kommen nach (größere Dateien). */
        return Promise.all([getJSON(PATHS.ti), root.VUElliottHome ? true : script("/elliott/engine/home-model.js")]).then(function (z) {
          if (state !== st) return;
          var ew = ewDocOf(z[0], st.id);
          if (ew && (ew.known || ew.skipped)) {
            var ev = M.elliottOf(ew, st.id, root.VUElliottHome);
            if (ev) { if (ew.skipped) { ev.skipped = ew.skipped.text || null; ev.word = "Keine Zählung"; } st.mods.elliott = ev; }
            var host = doc.getElementById("ak-mods"), h2 = doc.getElementById("ak-mods-h");
            if (host) host.innerHTML = modules(st); else fill(st);
            if (h2) h2.textContent = "Analyse aus " + Object.keys(st.mods).length + " Modulen";
          }
        });
      }).then(function () { if (state !== st) return; st.settled = true; openPending(); loadInstrument(st); });
    }).catch(function () { if (state === st) { st.settled = true; if (!st.view) blank("Aktie gerade nicht verfügbar", "Die Daten dieser europäischen Aktie konnten nicht geladen werden."); } });
    return true;
  }
  function loadInstrument(st) {
    getJSON("/discover/data/search/GLOBAL.json").then(function (g) {
      if (state !== st || !g || !Array.isArray(g.entries)) return;
      var e = g.entries.filter(function (x) { return x && x.region === "EUROPE" && x.securityId === st.id; })[0];
      if (!e) return;
      st.instrumentId = e.i || null;
      if (e.logoKey && e.logoKey !== st.logoKey) st.logoKey = e.logoKey;
      var b = main().querySelector("[data-eu-heart]");
      if (b) { b.replaceWith(b.cloneNode(true)); heart(st); }
    });
  }
  function active() { return !!state; }
  function leave() { if (state && state.chart) state.chart.dispose(); state = null; }

  /* Klicks auf der Europa-Seite: Fenster, Geschäfts-Reiter. aktie/app.js leitet nur weiter, wenn eine Europa-Aktie steht. */
  function click(e) {
    var st = state;
    if (!st || !st.view) return false;
    var n = e.target.closest && e.target.closest("[data-eu-sheet],[data-eu-track]");
    if (!n) return false;
    if (n.hasAttribute("data-eu-sheet")) { openSheet(n.getAttribute("data-eu-sheet")); return true; }
    var id = n.getAttribute("data-eu-track"), box = doc.getElementById("ak-biz");
    Array.prototype.forEach.call(box.querySelectorAll("[data-eu-track]"), function (b) { var on = b === n; b.setAttribute("aria-pressed", String(on)); b.style.background = on ? "" : "var(--k-dk)"; });
    Array.prototype.forEach.call(box.querySelectorAll("[data-eu-pane]"), function (p) { p.hidden = p.getAttribute("data-eu-pane") !== id; });
    return true;
  }

  return Object.freeze({ VERSION: VERSION, model: model, show: show, click: click, active: active, leave: leave, isEuropeRoute: isEuropeRoute });
});
