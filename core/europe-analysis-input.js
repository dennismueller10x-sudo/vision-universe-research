/* =========================================================================
   VISION UNIVERSE CORE — europe-analysis-input.js

   EUROPA ALS EINGANG FUER TECHNICAL UND ELLIOTT (Owner 20.12.2026: Marketstack
   und Fiscal duerfen fuer diese Analysen genutzt werden, core/rights/derived-
   analytics.json).

   Liest genau die veroeffentlichte Europa-Reihe (discover/data/europe/series*,
   Erzeuger scripts/marketstack/europe-discover-publication.mjs) und macht aus
   ihr einen ehrlichen Analyse-Eingang. Keine eigene Preisableitung:
     - Splits nur ueber core/europe-price-adjustment.js#adjust (Faktoren aus
       quant/engines/return-series.js#splitFactors, ADR-002). Fehlt das Modul
       oder der Beleg (series.corporateActions), bleibt die Reihe, wie sie
       veroeffentlicht ist; ein dann sichtbarer Sprung sperrt die Analyse.
     - Eroeffnung, Hoch und Tief nur aus series.ohlc.rows ([Datum, O, H, L],
       europe-ohlc-1). Gefuellte Tage (provenance.fill.dates) tragen nur einen
       Schluss. Fehlt H/L an einem Tag des Fensters, rechnet die Analyse auf
       Schlusskursen (O = H = L = C, meta.closeOnly, wie die US-Wochenreihen);
       Kennzahlen, die Hoch und Tief brauchen, kennzeichnet die Seite.
     - Fehlende Handelstage: gezaehlt gegen den Regelkalender je MIC
       (core/europe-exchange-calendar.js#sessions). Es entsteht nie ein Balken
       fuer einen fehlenden Tag; zu viele Luecken sperren die Analyse.
     - Kurssprung: dieselbe Regel wie Technical (quant/engines/technical/
       price-jumps.js#latest). Ein ungeklaerter Sprung im Fenster sperrt; eine
       am Ersatzplatz bestaetigte Bewegung (provenance.priceJumps,
       CONFIRMED_MARKET_MOVE) ist kein Datenfehler und sperrt nicht.
     - Kein Handel (provenance.noTrade, Nebenwert an keinem Platz gehandelt):
       zaehlt nicht als fehlender Tag; der letzte Schluss gilt fort.
   Gesperrt heisst: status NOT_AVAILABLE mit Grund (reason) und deutschem Text
   (REASON_TEXT); die Seiten zeigen dann ihren bestehenden Zustand „nicht
   verfuegbar“ mit diesem Grund statt falscher Signale.

   UMD: Browser (globalThis.VUCore.EuropeAnalysisInput), Node (require).
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var node = typeof module === "object" && module.exports;
  var deps = node ? {
    jumps: function () { return require("../quant/engines/technical/price-jumps.js"); },
    adjust: function () { try { return require("./europe-price-adjustment.js"); } catch (e) { return null; } },
    calendar: function () { return require("./europe-exchange-calendar.js"); }
  } : {
    jumps: function () { return root.VUTechnical && root.VUTechnical.PriceJumps || null; },
    adjust: function () { return root.VUCore && root.VUCore.EuropePriceAdjustment || null; },
    calendar: function () { return root.VUCore && root.VUCore.EuropeExchangeCalendar || null; }
  };
  var api = factory(deps);
  if (node) module.exports = api;
  root.VUCore = root.VUCore || {};
  root.VUCore.EuropeAnalysisInput = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (deps) {
  "use strict";
  var VERSION = "vu-europe-analysis-input-1";
  /* Schwellen (Entscheidung 20.12.2026, docs/technical/TECHNICAL_WORLD_PROGRESS.md):
     Tag: hoechstens 520 Sitzungen (2 Jahre: 200-Tage-Linie eingeschwungen ueber das Anzeigejahr), mindestens 300 wie die
     US-Materialisierung (product-materialization.js#project); hoechstens 3 fehlende Sitzungen in den letzten 260.
     Woche: mindestens 160 Wochen wie die US-Wochenanalyse (build-technical-intelligence.mjs#runUnit); hoechstens 3 Wochen
     ohne Wochenschluss in den letzten 160. Sprungpruefung ueber das ganze genutzte Fenster. */
  var RULES = Object.freeze({ dailyBars: 520, dailyMinBars: 300, gapWindow: 260, maxMissingSessions: 3,
    weeklyMinWeeks: 160, weeklyGapWindow: 160, maxMissingWeeks: 3 });
  var REASON_TEXT = Object.freeze({
    PUBLICATION_BLOCKED: "Für diese Aktie liegen derzeit keine geprüften aktuellen Kurse vor.",
    SERIES_UNAVAILABLE: "Die geprüfte Kursreihe dieser Aktie konnte nicht geladen werden.",
    SERIES_INVALID: "Die Kursreihe hat die Prüfung nicht bestanden (Datum, Reihenfolge oder Kurs ungültig).",
    INSUFFICIENT_HISTORY: "Die geprüfte Kursreihe ist für diese Analyse zu kurz.",
    SESSIONS_MISSING: "In der Kursreihe fehlen zu viele Handelstage; fehlende Tage werden nie erfunden.",
    UNRESOLVED_PRICE_JUMP: "Ungeklärter Kurssprung in der Kursreihe (möglicherweise ein nicht bereinigter Split). Die Analyse erscheint erst nach geprüfter Klärung.",
    FX_UNAVAILABLE: "Die Umrechnung in Euro ist für diese Aktie gerade nicht möglich.",
    CALENDAR_UNAVAILABLE: "Für diese Börse liegt kein geprüfter Handelskalender vor."
  });
  var MIC = /_([A-Z0-9]{4})$/;

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  var DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/, MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  function day(v) {
    var m = typeof v === "string" && DAY_RE.exec(v);
    if (!m) return false;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > MONTH_DAYS[mo - 1]) return false;
    return !(mo === 2 && d === 29 && !((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0));
  }
  function no(reason, detail) { return { status: "NOT_AVAILABLE", reason: reason, detail: detail || null, text: REASON_TEXT[reason] || null }; }
  function micOf(securityId) { var m = MIC.exec(String(securityId || "")); return m ? m[1] : null; }

  /** Sperrgrund der Veroeffentlichung (manifest.publication.blocked) oder null. */
  function blockedReason(manifest, securityId) {
    var list = manifest && manifest.publication && Array.isArray(manifest.publication.blocked) ? manifest.publication.blocked : [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].securityId === securityId) return list[i].reasonClass || "BLOCKED";
    return null;
  }

  /** Gepruefte Punkte der Reihe; null bei jeder Unstimmigkeit. */
  function validPoints(points) {
    if (!Array.isArray(points) || !points.length) return null;
    for (var i = 0; i < points.length; i++) {
      var p = points[i];
      if (!Array.isArray(p) || !day(p[0]) || !isNum(p[1]) || p[1] <= 0 || (i && points[i - 1][0] >= p[0])) return null;
    }
    return points;
  }

  /** Splitbereinigung ausschliesslich ueber europe-price-adjustment.js (ADR-002). */
  function adjusted(series) {
    var A = deps.adjust(), pts = series.points;
    if (!A || typeof A.adjust !== "function" || !series.corporateActions) return { points: pts, splits: 0 };
    var r = A.adjust(pts, null, series.corporateActions);
    return { points: r && Array.isArray(r.points) ? r.points : pts, splits: r && r.splits || 0 };
  }

  /** Sitzungen des Regelkalenders je MIC; null ohne Kalender. Zwischengespeichert je MIC und Zeitraum
      (viele Reihen teilen Anfang und Ende; der Kalender rechnet je Sitzung die Schlusszeit in der Ortszeit). */
  var sessionCache = new Map();
  function sessionsOf(mic, from, to) {
    var C = deps.calendar();
    if (!C || typeof C.sessions !== "function" || !C.RULES || !C.RULES[mic]) return null;
    var key = mic + "|" + from + "|" + to, hit = sessionCache.get(key);
    if (hit) return hit;
    var list = C.sessions(mic, from, to).map(function (s) { return s.date || s; });
    if (sessionCache.size > 256) sessionCache.clear();
    sessionCache.set(key, list);
    return list;
  }
  /** Erster Tag fuer die Lueckenpruefung: 400 Kalendertage vor dem Ende enthalten sicher mehr als RULES.gapWindow Sitzungen. */
  function gapFrom(first, last) {
    var d = new Date(Date.parse(last + "T00:00:00Z") - 400 * 864e5).toISOString().slice(0, 10);
    return d > first ? d : first;
  }

  /** Ungeklaerter Sprung im Fenster (price-jumps.js, ohne Bestaetigungsregister: Europa hat keines). */
  function jumpIn(dates, close, window) {
    var PJ = deps.jumps();
    if (!PJ || typeof PJ.latest !== "function") return null;
    return PJ.latest({ timestamps: dates, close: close, volume: null }, [], window);
  }

  /** Eroeffnung/Hoch/Tief je Tag aus series.ohlc.rows; nur stimmige Zeilen. */
  function ohlcMap(series) {
    var rows = series && series.ohlc && Array.isArray(series.ohlc.rows) ? series.ohlc.rows : [], out = new Map();
    rows.forEach(function (r) {
      if (Array.isArray(r) && day(r[0]) && isNum(r[1]) && isNum(r[2]) && isNum(r[3]) && r[1] > 0 && r[3] > 0 && r[2] >= r[3]) out.set(r[0], [r[1], r[2], r[3]]);
    });
    return out;
  }

  /** Tage ohne Handel (provenance.noTrade.dates, scripts/marketstack/europe-gap-venue-fill.mjs): an der Heimatlinie und
      an jedem geprueften Ersatzplatz kein Umsatz, kein marktweiter Ausfall, Nebenwert. Sie zaehlen nicht als fehlend;
      der letzte Schluss gilt fort (wie die uebliche Praxis bei Nebenwerten). Es entsteht kein Balken. */
  function noTradeSet(series) {
    var nt = series && series.provenance && series.provenance.noTrade;
    return new Set(nt && nt.kind === "NO_TRADE_ANY_VENUE" && Array.isArray(nt.dates) ? nt.dates.filter(day) : []);
  }
  /** Am Ersatzplatz bestaetigte Kursbewegungen (provenance.priceJumps, verdict CONFIRMED_MARKET_MOVE): kein Datenfehler.
      Dazu zaehlen von Hand gepruefte Spruenge mit oeffentlichem Beleg (providers/marketstack/europe-price-jump-reviews.json,
      geschrieben von scripts/marketstack/europe-price-jump-review.mjs; Ereignis mit review.sources statt venue). */
  function confirmedMoves(series) {
    var pj = series && series.provenance && series.provenance.priceJumps;
    return new Set(pj && Array.isArray(pj.events) ? pj.events.filter(function (e) { return e && e.verdict === "CONFIRMED_MARKET_MOVE"; }).map(function (e) { return e.date; }) : []);
  }
  /** Dieselben Regeln als sortierte Listen fuer andere Leser der Reihe (Quant Europa, quant/engines/europe-quant.js#assess):
      eine Regel, kein zweiter Nachbau. */
  function noTradeDates(series) { return Array.from(noTradeSet(series)).sort(); }
  function confirmedMoveDates(series) { return Array.from(confirmedMoves(series)).filter(day).sort(); }
  /** Juengster ungeklaerter Sprung im Fenster ohne die bestaetigten Bewegungen. */
  function openJump(dates, close, window, confirmed) {
    if (!confirmed || !confirmed.size) return jumpIn(dates, close, window);
    var PJ = deps.jumps();
    if (!PJ || typeof PJ.all !== "function") return jumpIn(dates, close, window);
    var from = Math.max(0, dates.length - (window || dates.length)), list = PJ.all({ timestamps: dates.slice(from), close: close.slice(from), volume: null }, []);
    for (var i = list.length - 1; i >= 0; i--) if (!confirmed.has(list[i].date)) return list[i];
    return null;
  }

  /**
   * Tagesbalken fuer Technical.
   * @param series  veroeffentlichte Reihe (points, provenance.fill.dates, optional ohlc, corporateActions); Punkte ggf. schon in Euro
   * @param opts    { securityId, blocked?: reasonClass|null }
   * @returns {{status, reason?, text?, detail?, rows?, closeOnly?, missingSessions?, fillDays?, splits?, from?, to?}}
   */
  function daily(series, opts) {
    var o = opts || {};
    if (o.blocked) return no("PUBLICATION_BLOCKED", o.blocked);
    if (!series || !validPoints(series.points)) return no("SERIES_INVALID");
    var adj = adjusted(series), all = adj.points;
    if (!validPoints(all)) return no("SERIES_INVALID");
    var win = all.slice(-RULES.dailyBars);
    if (win.length < RULES.dailyMinBars) return no("INSUFFICIENT_HISTORY", { bars: win.length, min: RULES.dailyMinBars });
    var dates = win.map(function (p) { return p[0]; }), close = win.map(function (p) { return p[1]; });
    var mic = micOf(o.securityId || series.securityId);
    var expected = mic ? sessionsOf(mic, gapFrom(dates[0], dates[dates.length - 1]), dates[dates.length - 1]) : null;
    if (!expected) return no("CALENDAR_UNAVAILABLE", mic);
    var have = new Set(dates), noTrade = noTradeSet(series), recent = expected.slice(-RULES.gapWindow);
    var missing = recent.filter(function (d) { return !have.has(d) && !noTrade.has(d); });
    if (missing.length > RULES.maxMissingSessions) return no("SESSIONS_MISSING", { missing: missing.length, window: recent.length, max: RULES.maxMissingSessions, dates: missing.slice(-5) });
    var jump = openJump(dates, close, dates.length, confirmedMoves(series));
    if (jump) return no("UNRESOLVED_PRICE_JUMP", jump);
    var fill = new Set(series.provenance && series.provenance.fill && Array.isArray(series.provenance.fill.dates) ? series.provenance.fill.dates : []);
    var hl = ohlcMap(series), ratio = adj.splits ? new Map(series.points.map(function (p) { return [p[0], p[1]]; })) : null;
    /* H/L nur, wenn JEDER Tag des Fensters einen echten, zum Schluss passenden Balken hat (kein gefuellter Tag). */
    var rows = win.map(function (p) {
      var x = !fill.has(p[0]) && hl.get(p[0]), k = 1;
      if (x && ratio) { var raw = ratio.get(p[0]); k = raw > 0 ? p[1] / raw : NaN; }
      if (x && isNum(k)) { var op = x[0] * k, hi = x[1] * k, lo = x[2] * k; if (hi >= Math.max(op, p[1]) * 0.9999 && lo <= Math.min(op, p[1]) * 1.0001) return { date: p[0], open: op, high: Math.max(hi, op, p[1]), low: Math.min(lo, op, p[1]), close: p[1], volume: null, hl: true }; }
      return { date: p[0], open: p[1], high: p[1], low: p[1], close: p[1], volume: null, hl: false };
    });
    var closeOnly = rows.some(function (r) { return !r.hl; });
    if (closeOnly) rows = rows.map(function (r) { return { date: r.date, open: r.close, high: r.close, low: r.close, close: r.close, volume: null }; });
    else rows = rows.map(function (r) { return { date: r.date, open: r.open, high: r.high, low: r.low, close: r.close, volume: null }; });
    return { status: "READY", rows: rows, closeOnly: closeOnly, missingSessions: missing.length, gapWindow: recent.length,
      noTradeSessions: recent.filter(function (d) { return noTrade.has(d); }).length,
      fillDays: dates.filter(function (d) { return fill.has(d); }).length, splits: adj.splits, from: dates[0], to: dates[dates.length - 1] };
  }

  function isoWeek(date) {
    var d = new Date(date + "T00:00:00Z"), wd = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - wd + 3);
    var y = d.getUTCFullYear(), first = new Date(Date.UTC(y, 0, 4));
    return y + "-W" + String(1 + Math.round(((d - first) / 864e5 - 3 + ((first.getUTCDay() + 6) % 7)) / 7)).padStart(2, "0");
  }

  /**
   * Wochenschluesse fuer Elliott (wie die US-Wochenreihe discover-series-long: Schluss des letzten Handelstags je ISO-Woche).
   * Eine Woche, deren letzte Kalendersitzung fehlt, hat keinen echten Wochenschluss und wird nicht gebildet.
   * @returns {{status, reason?, text?, detail?, points?, missingWeeks?, splits?}}
   */
  function weekly(series, opts) {
    var o = opts || {};
    if (o.blocked) return no("PUBLICATION_BLOCKED", o.blocked);
    if (!series || !validPoints(series.points)) return no("SERIES_INVALID");
    var adj = adjusted(series), all = adj.points;
    if (!validPoints(all)) return no("SERIES_INVALID");
    var mic = micOf(o.securityId || series.securityId);
    var expected = mic ? sessionsOf(mic, all[0][0], all[all.length - 1][0]) : null;
    if (!expected) return no("CALENDAR_UNAVAILABLE", mic);
    var lastSession = new Map();
    expected.forEach(function (d) { lastSession.set(isoWeek(d), d); });
    var byWeek = new Map(), noTrade = noTradeSet(series), have = new Set(all.map(function (p) { return p[0]; }));
    all.forEach(function (p) { byWeek.set(isoWeek(p[0]), p); });
    /* Eine Woche ist vollstaendig, wenn ihre letzte Kalendersitzung einen Schluss hat oder - bei einem Nebenwert - an
       keinem Platz gehandelt wurde und alle Sitzungen der Woche nach dem letzten Schluss kein Handel waren (der letzte
       Schluss der Woche bzw. der Vorwoche gilt fort). */
    var sessionsByWeek = new Map();
    expected.forEach(function (d) { var w = isoWeek(d); (sessionsByWeek.get(w) || sessionsByWeek.set(w, []).get(w)).push(d); });
    var weeks = Array.from(lastSession.keys()), points = [], missingRecent = [], lastPoint = null;
    var recentFrom = weeks.length - RULES.weeklyGapWindow;
    weeks.forEach(function (w, i) {
      var p = byWeek.get(w), complete = p && p[0] === lastSession.get(w);
      if (!complete && noTrade.size) {
        var after = (sessionsByWeek.get(w) || []).filter(function (d) { return !p || d > p[0]; });
        var carried = p || lastPoint;
        if (carried && after.length && after.every(function (d) { return noTrade.has(d) && !have.has(d); })) { points.push([lastSession.get(w), carried[1]]); lastPoint = carried; return; }
      }
      if (p) lastPoint = p;
      if (complete) points.push([p[0], p[1]]);
      else if (i >= recentFrom) missingRecent.push(w);
    });
    if (points.length < RULES.weeklyMinWeeks) return no("INSUFFICIENT_HISTORY", { weeks: points.length, min: RULES.weeklyMinWeeks });
    if (missingRecent.length > RULES.maxMissingWeeks) return no("SESSIONS_MISSING", { missingWeeks: missingRecent.length, window: RULES.weeklyGapWindow, max: RULES.maxMissingWeeks, weeks: missingRecent.slice(-5) });
    /* Sprungpruefung auf den Tagesschluessen des genutzten Zeitraums (ein Wochenschluss verdeckt sonst den Sprungtag). */
    var jump = openJump(all.map(function (p) { return p[0]; }), all.map(function (p) { return p[1]; }), all.length, confirmedMoves(series));
    if (jump) return no("UNRESOLVED_PRICE_JUMP", jump);
    return { status: "READY", points: points, missingWeeks: missingRecent.length, splits: adj.splits, from: points[0][0], to: points[points.length - 1][0] };
  }

  /** Eroeffnung/Hoch/Tief einer in Euro umgerechneten Reihe mit demselben Tagesfaktor wie der Schluss (wie europe-product.js#series). */
  function convertOhlc(series, eurPoints) {
    if (!series || !series.ohlc || !Array.isArray(series.ohlc.rows) || !Array.isArray(eurPoints)) return series && series.ohlc || null;
    var orig = new Map(series.points.map(function (p) { return [p[0], p[1]]; })), conv = new Map(eurPoints.map(function (p) { return [p[0], p[1]]; }));
    var rows = series.ohlc.rows.filter(function (r) { return orig.get(r[0]) > 0 && conv.get(r[0]) > 0; }).map(function (r) {
      var k = conv.get(r[0]) / orig.get(r[0]); return [r[0], r[1] * k, r[2] * k, r[3] * k];
    });
    return rows.length ? Object.assign({}, series.ohlc, { rows: rows }) : null;
  }

  /** Klartext eines Grundes mit Einzelheit (Anzeige im Zustand „nicht verfügbar“). */
  function explain(r, dateDe) {
    if (!r || r.status === "READY") return null;
    var d = r.detail || {}, f = dateDe || function (x) { return x; }, base = r.text || REASON_TEXT.SERIES_INVALID;
    if (r.reason === "INSUFFICIENT_HISTORY" && d.min) return base + " Vorhanden: " + (d.bars != null ? d.bars + " Handelstage" : d.weeks + " Wochen") + ", nötig: " + d.min + (d.bars != null ? " Handelstage." : " Wochen.");
    if (r.reason === "SESSIONS_MISSING" && d.max != null) return base + (d.missing != null ? " Es fehlen " + d.missing + " von " + d.window + " Handelstagen (zulässig: " + d.max + ")." : " Es fehlen " + d.missingWeeks + " Wochenschlüsse in " + d.window + " Wochen (zulässig: " + d.max + ").");
    if (r.reason === "UNRESOLVED_PRICE_JUMP" && d.date) return base + " Sprung am " + f(d.date) + " (Faktor " + String(d.factor).replace(".", ",") + ").";
    return base;
  }

  return Object.freeze({ VERSION: VERSION, RULES: RULES, REASON_TEXT: REASON_TEXT, blockedReason: blockedReason, micOf: micOf,
    daily: daily, weekly: weekly, convertOhlc: convertOhlc, explain: explain, isoWeek: isoWeek,
    noTradeDates: noTradeDates, confirmedMoveDates: confirmedMoveDates });
});
