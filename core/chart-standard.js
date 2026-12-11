/* =========================================================================
   VISION UNIVERSE CORE — chart-standard.js            (chart-standard-1.2.0)

   EIN CHARTSTANDARD FUER ALLE PRODUKTWELTEN: ZEITRAEUME, START, WAEHRUNG.

   Spezifikation: docs/charts/CHART_STANDARD.md (Owner-Entscheidungen
   23.10.2026). Jede Welt zeichnet weiter mit ihrem eigenen Chart; was sie
   hier bekommt, ist nur die gemeinsame Antwort auf drei Fragen:

   1. ZEITRAEUME. Hauptleiste 1T · 1W · 1M · 1J · 5J · MAX in dieser
      Reihenfolge; vorhandene weitere Zeitraeume (3M, 6M, YTD, 3J, 10J)
      bleiben und stehen dahinter. Fenster in Kalendertagen ab dem letzten
      Datenpunkt, Abdeckung nach core/chart-history.js (95-%-Regel). 1W
      ist ein Betrachtungszeitraum aus Tagesschluessen, keine Wochenkerze.

   2. START. 1T beim ersten Oeffnen; ausserhalb der Handelszeit zeigt 1T
      die letzte Sitzung (der Snapshot traegt Datum und Uhrzeit). Hat der
      Nutzer einen Zeitraum gewaehlt, gilt dieser auch in der naechsten
      Welt (ein Schluessel, kein Produkt). Fehlt der Tagesverlauf ganz,
      startet der laengste abgedeckte Zeitraum bis 1J - 1T bleibt sichtbar,
      aber abgeschaltet. Nie ein aus Tagesschluessen gebauter Tagesverlauf.

   3. WAEHRUNG. Anzeige ueber die vorhandene FX-Schicht (quant/engines/fx,
      VUFx.layer; Praeferenz vu-currency-preference-v1, Vorgabe seit 13.11.2026 USD, siehe DEFAULT_DISPLAY). Hier
      wird NICHT gerechnet, nur dieselbe Regel fuer alle aufgerufen:
        Reihe     jeder Punkt mit dem EZB-Kurs seines Tages (layer.series)
        1T        alle Punkte und der Vortagesschluss mit dem Kurs der Sitzung
        Linie     Trigger, Stop, Zone: mit dem juengsten Kurs, Original daneben
      Ohne gueltigen Kurs bleibt die Boersenwaehrung - und das wird gesagt.
      Rechnende Modelle (Quant, Supertrader, Elliott) sehen nie EUR.

   UMD: globalThis.VUCore.ChartStandard
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUCore = root.VUCore || {};
  root.VUCore.ChartStandard = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var VERSION = "chart-standard-1.9.0";

  /* Kanonische Kennungen und Fenster (Kalendertage). */
  var PRIMARY = ["1T", "1W", "1M", "6M", "1J", "3J", "5J", "MAX"]; /* Owner 18.11.2026: eine Leiste überall, 6M und 3J in der Hauptleiste */
  var EXTRA = ["3M", "YTD", "10J"];
  var DEFAULT_RANGE = "1J"; /* Redesign 2027 (C06, D09): Standard 1J; 1T bleibt in der Leiste. */
  var DAYS = { "1W": 7, "1M": 31, "3M": 92, "6M": 183, "1J": 366, "3J": 1096, "5J": 1827, "10J": 3653 };
  /* Die Kennungen, die die Welten heute benutzen, auf die kanonischen. */
  var ALIAS = { "1D": "1T", "5D": "1W", "5T": "1W", "1Y": "1J", "3Y": "3J", "5Y": "5J", "10Y": "10J", "Max": "MAX", "ALL": "MAX" };
  /* Ohne Tagesverlauf: der laengste abgedeckte Zeitraum bis 1J. */
  var FALLBACK = ["1J", "6M", "3M", "1M", "1W", "MAX"];
  var RANGE_KEY = "vu-chart-range-v1";
  /* EINE zentrale Einstellung fuer alle Welten (Achse UND Kopf): die Vorgabe der Anzeigewaehrung. Steuerung 13.11.2026 nach
     #1758/#1645: Dollar in Kopf und Achse, EUR nur als Zusatz; ersetzt die EUR-Vorgabe vom 23.10.2026. Die Wahl des
     Nutzers (Umschalter, vu-currency-preference-v1) geht vor. Wer die Vorgabe aendert, aendert sie hier und nur hier. */
  var DEFAULT_DISPLAY = "USD";

  function canonical(id) {
    var s = String(id || "");
    return ALIAS[s] || s.toUpperCase();
  }

  /** Reihenfolge fuer die Kennungen einer Welt: Hauptleiste zuerst, dann ihre weiteren. */
  function order(ids) {
    var rank = function (id) {
      var c = canonical(id), p = PRIMARY.indexOf(c), e = EXTRA.indexOf(c);
      return p >= 0 ? p : e >= 0 ? PRIMARY.length + e : PRIMARY.length + EXTRA.length;
    };
    return (ids || []).map(function (id, i) { return { id: id, i: i }; })
      .sort(function (a, b) { return rank(a.id) - rank(b.id) || a.i - b.i; })
      .map(function (x) { return x.id; });
  }

  function storage(explicit) {
    if (explicit !== undefined) return explicit;
    try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (e) { return null; }
  }
  function rememberedRange(store) {
    var s = storage(store);
    try { var v = s && s.getItem(RANGE_KEY); return v ? canonical(v) : null; } catch (e) { return null; }
  }
  function rememberRange(id, store) {
    var s = storage(store);
    try { if (s) s.setItem(RANGE_KEY, canonical(id)); } catch (e) { /* ohne Gedaechtnis weiter */ }
  }

  /**
   * Startzeitraum. `isAvailable(kanonischeId)` sagt, ob die Welt ihn zeichnen kann;
   * `offered` sind die kanonischen Kennungen ihrer Leiste.
   */
  function startRange(isAvailable, offered, store) {
    var has = function (id) { return (!offered || offered.indexOf(id) >= 0) && isAvailable(id); };
    var chosen = rememberedRange(store);
    if (chosen && has(chosen)) return chosen;
    if (has(DEFAULT_RANGE)) return DEFAULT_RANGE;
    for (var i = 0; i < FALLBACK.length; i++) if (has(FALLBACK[i])) return FALLBACK[i];
    return null;
  }

  /**
   * Snapshot-Pfad eines Titels im Intraday-Verzeichnis
   * (quant/data/market/intraday/index.json): zuerst der Live-Umfang
   * (entries), sonst die juengste Sitzung in `available`. Dieselbe Regel
   * wie discover/ui/live-hub.js#resolveEntry, hier fuer alle Welten.
   */
  function intradayEntry(index, symbol) {
    if (!index || !symbol) return null;
    var e = index.entries && index.entries[symbol];
    if (e && e.path) return { path: e.path, sessionDate: e.sessionDate || null, derived: false };
    if (!index.available) return null;
    var dates = Object.keys(index.available).sort();
    for (var i = dates.length - 1; i >= 0; i--) {
      var list = index.available[dates[i]];
      if (!list || list.indexOf(symbol) === -1) continue;
      var id = (index.idExceptions && index.idExceptions[symbol]) || String(index.idPattern || "ref_<symbol>").replace("<symbol>", symbol);
      var path = String(index.pathPattern || "/quant/data/market/intraday/<sessionDate>/<securityId>.json")
        .replace("<sessionDate>", dates[i]).replace("<securityId>", id);
      return { path: path, sessionDate: dates[i], derived: true };
    }
    return null;
  }

  /* ------------------------------------------------------------ Fenster */

  var DAY_MS = 86400000;
  function cutoffOf(points, c) {
    var last = points[points.length - 1][0], t = Date.parse(String(last).slice(0, 10));
    if (c === "MAX") return -Infinity;
    if (c === "YTD") return Date.parse(String(last).slice(0, 4) + "-01-01");
    return DAYS[c] ? t - DAYS[c] * DAY_MS : null;
  }

  /**
   * Deckt eine Tagesreihe [[datum, kurs]] den Zeitraum ab? Dieselbe 95-%-Regel wie
   * core/chart-history.js, hier fuer alle kanonischen Kennungen (auch 1W und YTD).
   * 1T ist kein Fenster ueber Tagesschluesse und deckt nie ab.
   */
  function covers(points, id) {
    var c = canonical(id);
    if (!Array.isArray(points) || points.length < 2 || c === "1T") return false;
    if (c === "MAX" || c === "YTD") return true;
    if (!DAYS[c]) return false;
    var span = (Date.parse(String(points[points.length - 1][0]).slice(0, 10)) - Date.parse(String(points[0][0]).slice(0, 10))) / DAY_MS;
    return span >= DAYS[c] * 0.95;
  }

  /** Fenster eines Zeitraums: alle Punkte ab (letzter Tag - Kalendertage), wie core/chart-history.js#sliceRange. */
  function slice(points, id) {
    var c = canonical(id);
    if (!Array.isArray(points) || !points.length) return [];
    var cut = cutoffOf(points, c);
    if (cut === null) return [];
    return points.filter(function (p) { return Date.parse(String(p[0]).slice(0, 10)) >= cut; });
  }


  /* ------------------------------------------------------------ 1T */

  function hm(t) { return String(t).slice(0, 5); }
  function regularPts(pts, snap) {
    var open = hm((snap && snap.sessionOpenLocal) || "09:30"), close = hm((snap && (snap.sessionCloseLocal || snap.closeLocal)) || "16:00");
    return (pts || []).filter(function (p) { return Array.isArray(p) && isNum(p[1]) && hm(p[0]) >= open && hm(p[0]) < close; });
  }
  /** Heutige Sitzung aus den Ticks des Stroms (mindestens zwei Minutenpunkte nach der Eroeffnung), sonst null. Der Bezug (Vortagesschluss) bleibt leer. */
  function fromStream(snap, stream, today) {
    if (!today || !Array.isArray(stream)) return { n: 0, snap: null };
    var pts = regularPts(stream, snap);
    if (pts.length < 2) return { n: pts.length, snap: null };
    var copy = {}; Object.keys(snap || {}).forEach(function (k) { copy[k] = snap[k]; });
    copy.points = pts; copy.pointCount = pts.length; copy.sessionDate = today; copy.previousClose = null;
    copy.regularComplete = false; copy.isComplete = false; copy.fromStream = true; copy.fromStreamSince = pts[0][0];
    return { n: pts.length, snap: copy };
  }
  function dayDe(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || "")); return m ? m[3] + "." + m[2] + "." + m[1] : ""; }

  /**
   * DIE 1T-REGEL, EINE FUNKTION FUER ALLE WELTEN (Steuerung 18.11.2026).
   * Boerse offen und heute schon gehandelt: 1T = heutige Sitzung ab Eroeffnung, live fortgeschrieben.
   * Vor Eroeffnung bzw. heute noch kein Handel: 1T = letzte volle Sitzung mit dem Etikett "letzte Sitzung (Datum)".
   * Nie eine leere Kurve hinter einem freien Knopf: mit weniger als zwei Punkten ist 1T nicht verfuegbar.
   *
   * @param {object} snap Intraday-Snapshot (points [[HH:MM, kurs]], sessionDate, sessionOpenLocal, sessionCloseLocal)
   * @param {object} [opt] today: Sitzungstag heute (YYYY-MM-DD, Ortszeit der Boerse); prev: Snapshot der letzten vollen Sitzung,
   *                       falls der heutige noch zu wenig Punkte hat; stream: heutige Ticks [[HH:MM, kurs]] (Minutenraster, dieselbe
   *                       Reihe wie discover/ui/live-hub.js), wenn der Tages-Snapshot hinter der laufenden Sitzung zurueckliegt
   *                       (Eroeffnung bis zum ersten heutigen Snapshot): dann ist 1T die heutige Sitzung aus dem Strom - in allen Welten gleich
   * @returns {{available:boolean, mode:"today"|"last"|"none", snap:object|null, points:Array, sessionDate:string|null, label:string, reason:string}}
   */
  function intradayView(snap, opt) {
    var o = opt || {}, none = { available: false, mode: "none", snap: null, points: [], sessionDate: null, label: "", reason: "Für diese Aktie liegt kein Tagesverlauf vor." };
    function withPts(sn) {
      if (!sn || !Array.isArray(sn.points) || !sn.sessionDate) return null;
      var copy = {}; Object.keys(sn).forEach(function (k) { copy[k] = sn[k]; });
      copy.points = regularPts(sn.points, sn);
      return copy;
    }
    var today = o.today || null, cur = withPts(snap), prev = withPts(o.prev);
    if (prev && prev.points.length < 2) prev = null;
    function today_(sn) { return { available: true, mode: "today", snap: sn, points: sn.points, sessionDate: sn.sessionDate, label: "heute", reason: "" }; }
    function last_(sn) {
      return { available: true, mode: "last", snap: sn, points: sn.points, sessionDate: sn.sessionDate,
        label: "letzte Sitzung (" + dayDe(sn.sessionDate).slice(0, 6) + ")", reason: "" };
    }
    /* Genau ein heutiger Punkt: die Linie braucht den zweiten, der Kopf bleibt live (kein Rueckfall auf den alten Schluss). */
    function thin_(sn) { return { available: false, mode: "thin", snap: sn, points: sn.points, sessionDate: sn.sessionDate, label: "heute", reason: "Der Verlauf beginnt gleich." }; }
    if (cur && (!today || cur.sessionDate >= today)) {
      if (cur.points.length >= 2) return today_(cur);
      if (cur.points.length === 1) return thin_(cur);
      return prev ? last_(prev) : none;
    }
    var st = fromStream(snap, o.stream, today);
    if (st.snap) return today_(st.snap);
    if (st.n === 1) return thin_(cur || { points: [], sessionDate: today });
    var last = cur && cur.points.length >= 2 && today && cur.sessionDate < today ? cur : prev;
    if (last) return last_(last);
    return none;
  }

  /* ------------------------------------------------------------ Anzeigezeit Berlin */

  /* Owner 10.12.2026: alle 1T-Ansichten zeigen Uhrzeiten in deutscher Zeit (Europe/Berlin, MEZ/MESZ). Das ist NUR Darstellung:
     Handelstag, Sitzungen, Relay und Snapshots bleiben New York. Je Datum ueber Intl, nie ein fester Aufschlag (in den Wochen
     mit unterschiedlichem US-/EU-Wechsel liegen nur 5 Stunden dazwischen, sonst 6). */
  var ZONE_NY = "America/New_York", ZONE_BERLIN = "Europe/Berlin";
  var fmtCache = {};
  function zoneParts(ms, zone) {
    var f = fmtCache[zone] || (fmtCache[zone] = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    var o = {};
    f.formatToParts(new Date(ms)).forEach(function (p) { if (p.type !== "literal") o[p.type] = Number(p.value); });
    return o;
  }
  /** Abstand der Zone zu UTC in Millisekunden zum Zeitpunkt ms. */
  function zoneOffset(ms, zone) {
    var p = zoneParts(ms, zone);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
  }
  /** Wandzeit einer Zone (YYYY-MM-DD, HH:MM) -> Zeitpunkt in ms; zwei Durchgaenge fuer die Umstellungsstunde. */
  function zonedToMs(day, time, zone) {
    var d = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day || "")), t = /^(\d{1,2}):(\d{2})/.exec(String(time || ""));
    if (!d || !t) return NaN;
    var naive = Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +t[2]);
    var o1 = zoneOffset(naive, zone), ms = naive - o1, o2 = zoneOffset(ms, zone);
    return o2 === o1 ? ms : naive - o2;
  }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  /** Zeitpunkt (ms) -> Anzeige in Berlin: {date, time, iso, zone MEZ|MESZ, text "HH:MM Uhr MEZ", ms}. */
  function berlinAt(ms) {
    if (!isNum(ms)) return null;
    var p = zoneParts(ms, ZONE_BERLIN), hrs = zoneOffset(ms, ZONE_BERLIN) / 36e5, date = p.year + "-" + pad2(p.month) + "-" + pad2(p.day);
    var time = pad2(p.hour % 24) + ":" + pad2(p.minute), zone = hrs === 2 ? "MESZ" : "MEZ";
    return { ms: ms, date: date, time: time, iso: date + "T" + time + ":00", zone: zone, text: time + " Uhr " + zone };
  }
  /** Eine New-Yorker Wandzeit (Handelstag + HH:MM) in Berlin. dayShift = Tage Abstand zum New-Yorker Datum (Nachthandel: 1). */
  function berlinFromNy(day, time) {
    var ms = zonedToMs(day, time, ZONE_NY);
    var b = berlinAt(ms);
    if (!b) return null;
    b.dayShift = Math.round((Date.parse(b.date) - Date.parse(String(day).slice(0, 10))) / 864e5);
    return b;
  }
  /** Ein Zeitpunkt (ISO mit Zone, z. B. Tiingo-Balken in UTC) in Berlin. */
  function berlinFromIso(iso) { var ms = Date.parse(iso); return isFinite(ms) ? berlinAt(ms) : null; }

  /**
   * Der 1T-Snapshot einer Sitzung in Berliner Anzeigezeit: je Punkt Datum und Uhrzeit, Achsenenden aus Eroeffnung und Schluss
   * der Sitzung umgerechnet (nicht +6 Stunden). Der Snapshot selbst bleibt unveraendert (New York).
   * @returns {{points:Array<[string,number]>, open:object, close:object, zone:string, zoneNote:string}|null}
   *   points: [[ISO ohne Zone in Berliner Wandzeit, Kurs]]; open/close: berlinFromNy der Sitzungsgrenzen.
   */
  function berlinSession(snap) {
    if (!snap || !snap.sessionDate) return null;
    var day = String(snap.sessionDate).slice(0, 10);
    var open = berlinFromNy(day, hm(snap.sessionOpenLocal || "09:30")), close = berlinFromNy(day, hm(snap.sessionCloseLocal || snap.closeLocal || "16:00"));
    if (!open || !close) return null;
    var points = [];
    (snap.points || []).forEach(function (p) {
      if (!Array.isArray(p) || !isNum(p[1])) return;
      var b = berlinFromNy(day, hm(p[0]));
      if (b) points.push([b.iso, p[1]]);
    });
    return { points: points, open: open, close: close, zone: close.zone,
      zoneNote: "Uhrzeiten deutsche Zeit (" + close.zone + "); Handelstag und Sitzung New York" };
  }

  /**
   * Vor-, Nach- und Nachtboerse (Tiingo 24x5) als EIGENE Anzeige neben der regulaeren Sitzung - nie in Linie, Kopfkurs,
   * Kennzahlen oder Modellen (ADR-002). Eingang: Antwort von GET /quote/bars (schemaVersion vu-extended-bars-1.0.0,
   * points [[ISO UTC, Kurs, Phase]]). Reguelaere Phasen werden verworfen.
   * @returns {null|{segments:Array<{phase:string,label:string,points:Array<[string,number]>}>, last:{price:number,phase:string,berlin:object,label:string}}}
   */
  var EXT_LABELS = { PRE_MARKET: "Vorbörse", AFTER_HOURS: "Nachbörse", OVERNIGHT: "Nachthandel" };
  function extendedView(d) {
    if (!d || d.usage !== "DISPLAY_ONLY" || !Array.isArray(d.points)) return null;
    var segs = [], lastP = null;
    d.points.forEach(function (p) {
      if (!Array.isArray(p) || !isNum(p[1]) || !EXT_LABELS[p[2]]) return;
      var b = berlinFromIso(p[0]);
      if (!b) return;
      var s = segs[segs.length - 1];
      if (!s || s.phase !== p[2]) { s = { phase: p[2], label: EXT_LABELS[p[2]], points: [] }; segs.push(s); }
      s.points.push([b.iso, p[1]]);
      lastP = { price: p[1], phase: p[2], berlin: b, label: EXT_LABELS[p[2]] + " " + b.text };
    });
    return segs.length && lastP ? { segments: segs, last: lastP } : null;
  }

  /* ------------------------------------------------------------ Waehrung */

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function layerOf(layer) {
    if (layer) return layer;
    var g = typeof globalThis !== "undefined" ? globalThis : null;
    return g && g.VUFx && g.VUFx.layer ? g.VUFx.layer : null;
  }

  /** Gewaehlte Anzeigewaehrung (Vorgabe der FX-Schicht: EUR), ohne Schicht die Boersenwaehrung. */
  function displayCurrency(nativeCurrency, layer) {
    var L = layerOf(layer);
    return L && L.preference ? L.preference.get() : nativeCurrency;
  }

  /**
   * Reihe [[datum, kurs]] in der Anzeigewaehrung, jeder Punkt mit dem Kurs seines Tages.
   * Punkte ohne gueltigen Kurs fallen weg (`truncated`); bleibt zu wenig, die Boersenwaehrung.
   */
  function displaySeries(points, nativeCurrency, layer) {
    var L = layerOf(layer), pts = points || [];
    var same = { points: pts, currency: nativeCurrency, converted: false, truncated: false, fxAsOf: null };
    if (!L || !L.series || pts.length < 2) return same;
    var r = L.series(pts, nativeCurrency);
    if (!r || !r.available || r.displayCurrency === r.nativeCurrency || !r.points || r.points.length < 2) return same;
    var out = r.points.map(function (p) { return [p.date, p.display]; });
    var last = r.points[r.points.length - 1];
    return { points: out, currency: r.displayCurrency, converted: true, truncated: out.length < pts.length, fxAsOf: last.fxAsOf || null };
  }

  /**
   * Intraday-Snapshot in der Anzeigewaehrung: alle Punkte und der Vortagesschluss mit dem
   * Kurs der Sitzung (die Prozentveraenderung bleibt die der Boersenwaehrung).
   */
  function displaySnapshot(snap, nativeCurrency, layer) {
    var L = layerOf(layer), same = { snap: snap, currency: nativeCurrency, converted: false, rate: null, fxAsOf: null };
    if (!L || !L.money || !snap || !Array.isArray(snap.points) || !snap.points.length) return same;
    var day = snap.sessionDate || null;
    var probe = L.money(snap.points[snap.points.length - 1][1], nativeCurrency, day, day ? "MARKET_PRICE" : "CURRENT_VALUE");
    if (!probe || !probe.conversionAvailable || probe.display.currency === probe.native.currency) return same;
    var rate = probe.fx && isNum(probe.fx.rate) ? probe.fx.rate : null;
    if (!isNum(rate)) return same;
    var copy = {};
    Object.keys(snap).forEach(function (k) { copy[k] = snap[k]; });
    copy.points = snap.points.map(function (p) { return Array.isArray(p) ? [p[0], p[1] * rate] : p; });
    if (isNum(snap.previousClose)) copy.previousClose = snap.previousClose * rate;
    return { snap: copy, currency: probe.display.currency, converted: true, rate: rate, fxAsOf: probe.fx.asOf || null };
  }

  /**
   * Eine Kursmarke (Trigger, Stop, Zonengrenze) fuer die Anzeige: mit dem juengsten Kurs,
   * der Originalwert reist mit. Modelle rechnen weiter mit `original.value`.
   */
  function displayLevel(value, nativeCurrency, layer) {
    var L = layerOf(layer), orig = { value: value, currency: nativeCurrency };
    if (!L || !L.money || !isNum(value)) return { value: value, currency: nativeCurrency, converted: false, original: orig };
    var m = L.money(value, nativeCurrency, null, "CURRENT_VALUE");
    if (!m || !m.conversionAvailable || m.display.currency === nativeCurrency) return { value: value, currency: nativeCurrency, converted: false, original: orig };
    return { value: m.display.value, currency: m.display.currency, converted: true, original: orig, fxAsOf: m.fx && m.fx.asOf || null };
  }

  /* Die FX-Schicht in der Reihenfolge, in der Discover sie einbindet (discover/index.html). */
  var FX_BASE = "/quant/engines/fx/";
  var FX_SCRIPTS = ["fx-provider-registry", "fx-rates", "fx-freshness", "currency-registry", "currency-class",
    "currency-engine", "money-format", "currency-preference", "currency-contract", "bootstrap", "currency-switch"];
  var displayReady = null;

  /**
   * Browser: stellt die FX-Schicht bereit und startet sie einmal (VUFx.Bootstrap.boot,
   * idempotent). Was die Seite schon geladen hat, wird nicht noch einmal geholt;
   * `extra` sind weitere Skripte der Welt (z. B. series-sampling.js). Liefert den
   * Vertrag oder null - ohne ihn bleibt jede Anzeige in der Boersenwaehrung.
   * Hat ein FX-Paket die Schicht schon mitgebracht (VUFx.PACK: Lizenz und Reihen,
   * scripts/vu2/build-release.mjs), wird nichts nachgeladen und mit dem Paket gestartet.
   */
  function ensureDisplay(extra) {
    if (displayReady) return displayReady;
    var g = typeof globalThis !== "undefined" ? globalThis : null, doc = g && g.document;
    if (!doc) return Promise.resolve(layerOf(null));
    var fx = g.VUFx || {}, packed = !!(fx.Bootstrap && fx.Contract && fx.Rates);
    var want = (extra || []).concat(packed ? [] : FX_SCRIPTS.map(function (n) { return FX_BASE + n + ".js"; }))
      .filter(function (src) { return !doc.querySelector('script[src="' + src + '"]'); });
    displayReady = Promise.all(want.map(function (src) {
      return new Promise(function (ok) {
        var s = doc.createElement("script"); s.src = src; s.async = false; /* Reihenfolge wie im HTML */
        s.onload = ok; s.onerror = ok; (doc.head || doc.documentElement).appendChild(s);
      });
    })).then(function () {
      var B = g.VUFx && g.VUFx.Bootstrap, pack = g.VUFx && g.VUFx.PACK;
      var opts = pack ? { license: pack.license || undefined, preload: pack.series || [] } : {};
      opts.defaultCurrency = DEFAULT_DISPLAY;
      /* Charts reichen ueber Jahre zurueck: hat eine Seite die Schicht mit der kurzen Startreihe gebootet (Discover,
         boot({recent:true}), Ladezeit 11.12.2026), wartet der Chart hier auf die ganze USD-Reihe. */
      return B ? B.boot(opts).then(function (l) { return B.ensureCurrency ? B.ensureCurrency("USD").then(function () { return l; }) : l; }).catch(function () { return null; }) : null;
    }).then(function () { return layerOf(null); });
    return displayReady;
  }

  /**
   * Kurs im Kopf einer Aktienseite (VUStockNavigator.setPrice-Objekt) in der Anzeigewaehrung.
   * Schlusskurs (`prev` = [datum, kurs] des Vortags, `day`): mit dem EZB-Kurs seines Tages, die
   * Veraenderung zum Vortag aus den umgerechneten Werten. Laufender Kurs (ohne `day`): mit dem
   * juengsten Kurs (waehrend der Sitzung der Kurs der Sitzung). Ohne Umrechnung das Original.
   */
  function displayHead(price, prev, day, layer) {
    if (!price || !isNum(price.value)) return price;
    var nat = price.currency || "USD", out = {};
    Object.keys(price).forEach(function (k) { out[k] = price[k]; });
    if (!day) {
      var l = displayLevel(price.value, nat, layer);
      if (l.converted) { out.value = l.value; out.currency = l.currency; }
      return out;
    }
    var two = prev ? [[prev[0], prev[1]], [day, price.value]] : [[day, price.value], [day, price.value]];
    var d = displaySeries(two, nat, layer);
    if (!d.converted || d.points.length !== 2) return price;
    out.value = d.points[1][1]; out.currency = d.currency;
    out.changePct = prev && d.points[0][1] > 0 ? (d.points[1][1] / d.points[0][1] - 1) * 100 : null;
    return out;
  }

  /** Den vorhandenen Umschalter (VUFx.Switch) in `host` setzen; `fn` bei jedem Wechsel. Liefert die Abmeldung. */
  function currencyControl(host, fn, layer) {
    var g = typeof globalThis !== "undefined" ? globalThis : null, L = layerOf(layer), S = g && g.VUFx && g.VUFx.Switch;
    if (host && S && L && host.ownerDocument) {
      var sw = S.create({ layer: L });
      if (sw) host.replaceChildren(host.ownerDocument.createTextNode("Anzeigewährung "), sw);
    }
    return L && L.onDisplayCurrencyChange && fn ? L.onDisplayCurrencyChange(fn) : function () {};
  }

  /** Bildunterschrift der Waehrung, fuer alle Welten gleich. */
  function currencyNote(currency, nativeCurrency, intraday) {
    if (!currency || currency === nativeCurrency) return "Börsenwährung " + nativeCurrency;
    return intraday ? "in " + currency + " zum EZB-Referenzkurs der Sitzung" : "in " + currency + " zum EZB-Referenzkurs des jeweiligen Tages";
  }

  return {
    VERSION: VERSION, DEFAULT_DISPLAY: DEFAULT_DISPLAY, PRIMARY: PRIMARY, EXTRA: EXTRA, DEFAULT_RANGE: DEFAULT_RANGE, DAYS: DAYS, RANGE_KEY: RANGE_KEY,
    canonical: canonical, order: order, startRange: startRange, rememberedRange: rememberedRange, rememberRange: rememberRange,
    intradayEntry: intradayEntry, intradayView: intradayView,
    berlinFromNy: berlinFromNy, berlinFromIso: berlinFromIso, berlinSession: berlinSession, extendedView: extendedView, covers: covers, slice: slice,
    displayCurrency: displayCurrency, displaySeries: displaySeries, displaySnapshot: displaySnapshot,
    displayLevel: displayLevel, displayHead: displayHead, currencyControl: currencyControl,
    currencyNote: currencyNote, ensureDisplay: ensureDisplay
  };
});
