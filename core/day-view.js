/* =========================================================================
   VISION UNIVERSE — core/day-view.js            1-Tages-Chart „Variante G“

   Owner-Entscheidung 12.12.2026 (Variante G): Der 1-Tages-Chart (1T) sieht in
   jeder Welt gleich aus und tickt live. Diese Datei ist die REGEL (ohne DOM):
   welcher Tag gezeigt wird, welche Achse, ob die Hauptsitzung läuft, ob unter
   dem Kurs die Box „Vorbörse“ oder „Nachbörse“ steht und gegen welchen Schluss
   ihre Prozentzahl rechnet. Gezeichnet wird in assets/vu-day-chart.js.

   1. Achse fest 07:30 bis 23:00 Uhr deutsche Zeit (Europe/Berlin), je Datum
      über Intl umgerechnet (auch in den Wochen mit versetzter US-Sommerzeit).
      Die Hauptsitzung (09:30–16:00 New York) liegt als zarte Fläche darin.
   2. Gezeigter Tag: ab 07:30 Uhr an einem US-Handelstag dieser Tag (die Linie
      füllt sich von links nach rechts); vor 07:30 Uhr, am Wochenende und an
      Feiertagen der letzte vollständige Handelstag.
   3. Box unter dem Kurs: in der Hauptsitzung keine. Nach dem Schluss bis zum
      Beginn des Nachthandels (20:00 New York, in der Regel 02:00 Uhr deutsche
      Zeit) „Nachbörse“, danach bis zur Eröffnung „Vorbörse“ (mit Nachthandel).
      Wochenende/Feiertag: die letzte Nachbörse. Bezug der Prozentzahl ist in
      beiden Fällen der Schluss der letzten abgeschlossenen Hauptsitzung
      (Vorbörse: der Vortagsschluss; Nachbörse: der heutige Schluss).

   NUR ANZEIGE (ADR-002): Vor-, Nach- und Nachtbörse gehen in keine Reihe,
   keinen Schluss, keinen Score und kein Ranking. Diese Datei leitet keinen
   Schluss ab; sie ordnet nur vorhandene Punkte auf der Zeitachse an.

   UMD: globalThis.VUCore.DayView, Node require.
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUCore = root.VUCore || {};
  root.VUCore.DayView = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var VERSION = "day-view-1.0.0";
  var AXIS_FROM = "07:30", AXIS_TO = "23:00";
  /* Beschriftung der Zeitachse (Owner 12.12.2026, Beispiel 07:30 · 11:30 · 15:30 · 19:15 · 23:00). */
  var TICKS = ["07:30", "11:30", "15:30", "19:15", "23:00"];
  /* Takt (Entscheidung 12.12.2026, CHART_STANDARD.md): ein neuer Punkt höchstens alle 15 s aus dem Strom der Seite,
     der Kurs-Abruf /quote alle 30 s (Kanten-Cache 20 s), der Verlauf /quote/bars alle 5 min (Kanten-Cache 60 s). */
  var POINT_MS = 15000, QUOTE_MS = 30000, BARS_MS = 300000;
  var EXTENDED = { PRE_MARKET: 1, AFTER_HOURS: 1, OVERNIGHT: 1 };

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function isDay(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  /* ------------------------------------------------------------ Zeitzonen */
  var fmt = {};
  function parts(ms, zone) {
    var f = fmt[zone] || (fmt[zone] = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short" }));
    var o = {};
    f.formatToParts(new Date(ms)).forEach(function (p) { if (p.type !== "literal") o[p.type] = p.value; });
    return { year: +o.year, month: +o.month, day: +o.day, hour: +o.hour % 24, minute: +o.minute, second: +o.second,
      date: o.year + "-" + o.month + "-" + o.day, minutes: (+o.hour % 24) * 60 + +o.minute };
  }
  function offset(ms, zone) {
    var p = parts(ms, zone);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
  }
  /** Wandzeit einer Zone (YYYY-MM-DD, HH:MM) -> ms; zwei Durchgänge für die Umstellungsstunde (wie chart-standard). */
  function zoned(day, time, zone) {
    var d = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day || "")), t = /^(\d{1,2}):(\d{2})/.exec(String(time || ""));
    if (!d || !t) return NaN;
    var naive = Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +t[2]);
    var o1 = offset(naive, zone), ms = naive - o1, o2 = offset(ms, zone);
    return o2 === o1 ? ms : naive - o2;
  }
  function berlin(day, time) { return zoned(day, time, "Europe/Berlin"); }
  function ny(day, time) { return zoned(day, time, "America/New_York"); }
  /** "HH:MM" in deutscher Zeit zu ms. */
  function berlinHm(ms) { var p = parts(ms, "Europe/Berlin"); return pad2(p.hour) + ":" + pad2(p.minute); }
  /** Zeit der Box (CHART_STANDARD, Variante G): immer deutsche Zeit; liegt der Kurs nicht am heutigen deutschen Kalendertag,
      steht der Wochentag davor („Sa 01:59 Uhr“). */
  var WT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  function stamp(at, now) {
    if (!isFinite(at)) return "";
    var p = parts(at, "Europe/Berlin"), hm = pad2(p.hour) + ":" + pad2(p.minute) + " Uhr";
    if (isFinite(now) && parts(now, "Europe/Berlin").date === p.date) return hm;
    return WT[new Date(p.date + "T12:00:00Z").getUTCDay()] + " " + hm;
  }
  function addDays(day, n) { var t = Date.parse(day + "T12:00:00Z") + n * 864e5; return new Date(t).toISOString().slice(0, 10); }
  function weekday(day) { return new Date(day + "T12:00:00Z").getUTCDay(); }

  /* ------------------------------------------------------------ Kalender */
  function xnys(calendar) {
    var ex = calendar && calendar.exchanges && calendar.exchanges.XNYS;
    return ex || { weekdays: [1, 2, 3, 4, 5], holidays: [], earlyCloses: {}, sessions: { REGULAR: { start: "09:30", end: "16:00" } } };
  }
  function isTradingDay(day, calendar) {
    var ex = xnys(calendar);
    return (ex.weekdays || [1, 2, 3, 4, 5]).indexOf(weekday(day)) >= 0 && (ex.holidays || []).indexOf(day) < 0;
  }
  /** Hauptsitzung eines Handelstags in ms (Eröffnung, Schluss; verkürzte Tage aus dem Kalender). */
  function session(day, calendar) {
    var ex = xnys(calendar), reg = (ex.sessions && ex.sessions.REGULAR) || { start: "09:30", end: "16:00" };
    var end = (ex.earlyCloses && ex.earlyCloses[day]) || reg.end;
    return { date: day, open: ny(day, reg.start), close: ny(day, end), closeLocal: end };
  }
  /** Letzter Handelstag <= day. */
  function tradingOnOrBefore(day, calendar) {
    for (var i = 0, d = day; i < 15; i++, d = addDays(d, -1)) if (isTradingDay(d, calendar)) return d;
    return day;
  }

  /* ------------------------------------------------------------ Phase (New York) */
  function MH() {
    var g = root.VURealtime && root.VURealtime.MarketHours;
    if (g) return g;
    try { return typeof require === "function" ? require("../quant/engines/realtime/market-hours.js") : null; } catch (e) { return null; }
  }
  /** Phase des erweiterten Handels: PRE_MARKET | REGULAR | AFTER_HOURS | OVERNIGHT | PAUSE | CLOSED. */
  function phaseAt(ms, calendar) {
    var M = MH();
    if (M && M.extendedPhaseAt) return M.extendedPhaseAt(ms, calendar ? { calendar: calendar } : {}).phase;
    /* Ohne market-hours.js: dieselbe Einteilung grob nach Uhrzeit New York. */
    var p = parts(ms, "America/New_York"), m = p.minutes, td = isTradingDay(p.date, calendar);
    if (!td) return "CLOSED";
    if (m < 240) return "OVERNIGHT";
    if (m < 570) return "PRE_MARKET";
    if (m < 960) return "REGULAR";
    if (m < 1200) return "AFTER_HOURS";
    return isTradingDay(addDays(p.date, 1), calendar) ? "OVERNIGHT" : "CLOSED";
  }

  /**
   * Zustand des 1T zu einem Zeitpunkt.
   * @returns {{day:string, today:boolean, live:boolean, phase:string, regular:boolean, axis:{from:number,to:number},
   *   session:{date,open,close}, box:"pre"|"post"|null, refSession:string, refClose:number}}
   *   day: gezeigter US-Handelstag; live: der Tag läuft noch (Punkte kommen hinzu, Punkt pulsiert);
   *   refSession: letzte abgeschlossene Hauptsitzung (Bezug der Box).
   */
  function state(now, calendar) {
    var b = parts(now, "Europe/Berlin"), bd = b.date, axisFromToday = berlin(bd, AXIS_FROM);
    var day, today = false;
    if (now >= axisFromToday && isTradingDay(bd, calendar)) { day = bd; today = true; }
    else day = tradingOnOrBefore(now >= axisFromToday ? addDays(bd, -1) : addDays(bd, -1), calendar);
    /* Der gezeigte Tag liegt am Berliner Kalendertag `day` (07:30 Berlin = 01:30/02:30 New York desselben Datums). */
    var axis = { from: berlin(day, AXIS_FROM), to: berlin(day, AXIS_TO) };
    var ses = session(day, calendar), phase = phaseAt(now, calendar), regular = phase === "REGULAR";
    /* Gezeigter Tag zählt als laufend, solange die Achse noch nicht zu Ende ist und Handel stattfindet. */
    var live = today && now < axis.to && phase !== "CLOSED";
    /* Letzte abgeschlossene Hauptsitzung. */
    var nyDay = parts(now, "America/New_York").date, ref = tradingOnOrBefore(nyDay, calendar);
    if (session(ref, calendar).close > now) ref = tradingOnOrBefore(addDays(ref, -1), calendar);
    var box = null;
    if (!regular) box = phase === "OVERNIGHT" || phase === "PRE_MARKET" ? "pre" : "post";
    return { day: day, today: today, live: live, phase: phase, regular: regular, axis: axis, session: ses, box: box,
      refSession: ref, refClose: session(ref, calendar).close };
  }

  /* ------------------------------------------------------------ Punkte */

  /** Punkte der regulären Sitzung aus einem Intraday-Snapshot ([HH:MM New York, Kurs]) -> [[ms, Kurs]]. */
  function snapshotPoints(snap) {
    if (!snap || !isDay(snap.sessionDate) || !Array.isArray(snap.points)) return [];
    var open = String(snap.sessionOpenLocal || "09:30").slice(0, 5), close = String(snap.closeLocal || snap.sessionCloseLocal || "16:00").slice(0, 5);
    var out = [];
    snap.points.forEach(function (p) {
      if (!Array.isArray(p) || !isNum(p[1]) || p[1] <= 0) return;
      var hm = String(p[0]).slice(0, 5);
      if (hm < open || hm >= close) return;
      var ms = ny(snap.sessionDate, hm);
      if (isFinite(ms)) out.push([ms, p[1]]);
    });
    return out;
  }

  /** Punkte außerhalb der Hauptsitzung aus /quote/bars (points [[ISO UTC, Kurs, Phase]]) -> [[ms, Kurs]]; nur Anzeige. */
  function barsPoints(d) {
    if (!d || d.usage !== "DISPLAY_ONLY" || !Array.isArray(d.points)) return [];
    var out = [];
    d.points.forEach(function (p) {
      if (!Array.isArray(p) || !isNum(p[1]) || p[1] <= 0 || !EXTENDED[p[2]]) return;
      var ms = Date.parse(p[0]);
      if (isFinite(ms)) out.push([ms, p[1]]);
    });
    return out;
  }

  /**
   * Eine Linie für die Achse des Tages: reguläre Punkte innerhalb der Hauptsitzung, erweiterte nur außerhalb,
   * Live-Punkte (ticks) nach dem letzten vorhandenen Punkt, alles innerhalb der Achse. Zeitlich sortiert, doppelte
   * Zeitpunkte zusammengefasst (der spätere Wert gilt).
   * @param {object} st state(); @param {Array} regular [[ms,v]]; @param {Array} extended [[ms,v]]; @param {Array} ticks [[ms,v]]
   */
  function mergeLine(st, regular, extended, ticks) {
    var s = st.session, lo = st.axis.from, hi = st.axis.to, all = [];
    (regular || []).forEach(function (p) { if (p[0] >= s.open && p[0] < s.close) all.push(p); });
    (extended || []).forEach(function (p) { if (p[0] < s.open || p[0] >= s.close) all.push(p); });
    all = all.filter(function (p) { return p[0] >= lo && p[0] <= hi; }).sort(function (a, b) { return a[0] - b[0]; });
    var lastT = all.length ? all[all.length - 1][0] : -Infinity;
    (ticks || []).forEach(function (p) {
      if (!Array.isArray(p) || !isNum(p[0]) || !isNum(p[1]) || p[0] <= lastT || p[0] < lo || p[0] > hi) return;
      /* Ein Punkt je POINT_MS: ein jüngerer Tick im selben Fenster ersetzt den vorigen. */
      var tail = all[all.length - 1];
      if (tail && tail.__tick && p[0] - tail.__t0 < POINT_MS) { tail[0] = p[0]; tail[1] = p[1]; return; }
      var q = [p[0], p[1]]; q.__tick = true; q.__t0 = p[0]; all.push(q); lastT = p[0];
    });
    var out = [];
    all.forEach(function (p) { if (out.length && out[out.length - 1][0] === p[0]) out[out.length - 1] = [p[0], p[1]]; else out.push([p[0], p[1]]); });
    return out;
  }

  /**
   * Bezugsschluss der Box: der veröffentlichte Schluss, wenn sein Datum die letzte abgeschlossene Sitzung ist;
   * sonst der letzte Punkt der Hauptsitzung dieses Tages (vorläufig, wie core/session-quote.js). Sonst null.
   */
  function refClose(st, official, refSnap) {
    if (official && isNum(official.value) && official.value > 0 && official.date === st.refSession) return official.value;
    if (refSnap && refSnap.sessionDate === st.refSession) {
      var pts = snapshotPoints(refSnap);
      if (pts.length) return pts[pts.length - 1][1];
    }
    return null;
  }

  /**
   * Inhalt der Box „Vorbörse“/„Nachbörse“ oder null (Hauptsitzung, kein Kurs).
   * quote: Eintrag aus /quote ({price, at, phase}); extended: [[ms,v]] aus /quote/bars. Gezählt wird nur ein Kurs
   * NACH dem Schluss der Bezugssitzung (Nachbörse 19:58 bleibt der Stand der Box bis zum Nachthandel).
   */
  function boxView(st, quote, extended, ref) {
    if (!st || !st.box) return null;
    var price = null, at = null;
    (extended || []).forEach(function (p) { if (p[0] >= st.refClose && (at === null || p[0] > at)) { price = p[1]; at = p[0]; } });
    var qa = quote && Date.parse(quote.at);
    if (quote && isNum(quote.price) && quote.price > 0 && EXTENDED[quote.phase] && isFinite(qa) && qa >= st.refClose && (at === null || qa >= at)) {
      price = quote.price; at = qa;
    }
    if (!isNum(price)) return null;
    var label = st.box === "pre" ? "Vorbörse" : "Nachbörse";
    /* Wochenende/Feiertag: die letzte Nachbörse. Liegt der jüngste Kurs schon im Nachthandel (Sonntagabend New York),
       ist es die Vorbörse des nächsten Tages. */
    return { kind: st.box, label: label, price: price, at: at, time: berlinHm(at),
      changePct: isNum(ref) && ref > 0 ? (price / ref - 1) * 100 : null, base: isNum(ref) ? ref : null };
  }

  /** Kopf: in der Hauptsitzung farbiges Prozentfeld, sonst grau ohne Hintergrund. */
  function headMode(st) { return st && st.regular ? "sitzung" : "ruhe"; }

  /** Positionen der Achsenbeschriftung als Anteil 0..1. */
  function axisTicks(st) {
    var span = st.axis.to - st.axis.from;
    return TICKS.map(function (t) { return { label: t, at: (berlin(st.day, t) - st.axis.from) / span }; });
  }

  /** Letzter Handelstag vor day. */
  function previousTradingDay(day, calendar) { return tradingOnOrBefore(addDays(day, -1), calendar); }

  return { VERSION: VERSION, previousTradingDay: previousTradingDay, AXIS_FROM: AXIS_FROM, AXIS_TO: AXIS_TO, TICKS: TICKS, POINT_MS: POINT_MS, QUOTE_MS: QUOTE_MS, BARS_MS: BARS_MS,
    state: state, phaseAt: phaseAt, session: session, isTradingDay: isTradingDay, snapshotPoints: snapshotPoints, barsPoints: barsPoints,
    mergeLine: mergeLine, refClose: refClose, boxView: boxView, stamp: stamp, headMode: headMode, axisTicks: axisTicks, berlin: berlin, ny: ny, berlinHm: berlinHm };
});
