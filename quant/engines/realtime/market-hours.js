/* =========================================================================
   VISION UNIVERSE — realtime/market-hours.js

   Laeuft gerade Handel?

   Die Frage klingt nebensaechlich und entscheidet ueber den haeufigsten
   Fehlalarm eines Live-Charts: Samstag um zehn bewegt sich kein Kurs, und
   ein System ohne Kalender haelt das fuer einen abgerissenen Stream. Es
   zeigt dann eine Stoerung, wo nur Wochenende ist - und schult den Nutzer
   darauf, Warnungen zu ignorieren.

   Umgekehrt genauso wichtig: um 15:30 an einem Dienstag ist ein zwanzig
   Minuten alter Kurs sehr wohl ein Problem, und dieselbe Anzeige muss das
   dann auch sagen.

   ZEITZONEN

   Boersenzeiten sind Ortszeiten. "09:30" ist im Januar 14:30 UTC und im
   Juli 13:30 UTC - dieselbe Boersenzeit, eine Stunde Unterschied. Wer
   feste UTC-Offsets einbaut, hat zweimal im Jahr fuer ein paar Wochen
   einen Chart, der eine Stunde zu frueh oder zu spaet aufmacht.

   Deshalb rechnet dieses Modul ausschliesslich ueber Intl mit einer
   benannten Zeitzone. Die Umstellung ist damit kein Sonderfall, sondern
   der Normalfall, den die Bibliothek ohnehin kennt.
   ========================================================================= */
(function (global) {
  "use strict";

  var isNode = (typeof module !== "undefined" && module.exports);

  var DEFAULT_EXCHANGE = "XNYS";

  /* Die Sitzungsphasen. NONE steht fuer "kein Handel" und traegt den
     Grund als eigenes Feld - Wochenende und Feiertag sind fuer den Nutzer
     verschiedene Auskuenfte. */
  var PHASES = ["PRE", "REGULAR", "AFTER", "CLOSED"];

  /* Der Fallback-Kalender. Er wird nur benutzt, wenn kein Kalender
     uebergeben wurde, und er sagt das dann auch: calendarCoverage ist
     false, und keine Aussage aus ihm gilt als gesichert. */
  var BUILTIN = {
    calendarId: "builtin-fallback",
    coverage: { from: null, to: null },
    exchanges: {
      XNYS: {
        timezone: "America/New_York",
        sessions: {
          PRE: { start: "04:00", end: "09:30" },
          REGULAR: { start: "09:30", end: "16:00" },
          AFTER: { start: "16:00", end: "20:00" }
        },
        weekdays: [1, 2, 3, 4, 5],
        holidays: [],
        earlyCloses: {}
      }
    }
  };

  function minutesOf(hhmm) {
    var p = String(hhmm || "").split(":");
    return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
  }

  /* Wandelt einen Zeitpunkt in die Ortszeit der Boerse.
     Intl liefert die Bestandteile bereits umgestellt; hier wird nichts
     addiert und nichts angenommen. */
  var partsCache = Object.create(null);
  function formatterFor(timezone) {
    if (!partsCache[timezone]) {
      partsCache[timezone] = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone, hour12: false,
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit",
        weekday: "short"
      });
    }
    return partsCache[timezone];
  }

  var WEEKDAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

  function localParts(when, timezone) {
    var d = when instanceof Date ? when : new Date(when);
    if (isNaN(d.getTime())) return null;
    var parts = formatterFor(timezone).formatToParts(d);
    var out = {};
    parts.forEach(function (p) { if (p.type !== "literal") out[p.type] = p.value; });
    /* "24" statt "00" ist eine bekannte Eigenheit von hour12:false. */
    var hour = parseInt(out.hour, 10) % 24;
    return {
      date: out.year + "-" + out.month + "-" + out.day,
      hour: hour,
      minute: parseInt(out.minute, 10),
      second: parseInt(out.second, 10),
      weekday: WEEKDAY_INDEX[out.weekday],
      minutesOfDay: hour * 60 + parseInt(out.minute, 10),
      clock: pad2(hour) + ":" + out.minute + ":" + out.second
    };
  }

  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  /* Eine Boerse kann ihre eigene Abdeckung tragen (Multi-Asset Core):
     `coverage: null` heisst "fuer diese Boerse kein gepruefter
     Feiertagskalender" und ueberstimmt die Abdeckung der Datei. Fehlt
     das Feld, gilt wie bisher die Abdeckung des Kalenders. */
  function coverageOf(calendar, ex) {
    if (ex && Object.prototype.hasOwnProperty.call(ex, "coverage")) return { coverage: ex.coverage };
    return calendar;
  }

  function withinCoverage(calendar, isoDate) {
    var c = calendar && calendar.coverage;
    if (!c || !c.from || !c.to) return false;
    return isoDate >= c.from && isoDate <= c.to;
  }

  /**
   * Der Sitzungsbefund zu einem Zeitpunkt.
   *
   * @param {Date|number|string} when
   * @param {object} opts {calendar, exchange, includeExtended}
   * @returns {object}
   *   phase            "PRE" | "REGULAR" | "AFTER" | "CLOSED"
   *   isOpen           laeuft regulaerer Handel?
   *   isTradingDay     ist heute ueberhaupt ein Handelstag?
   *   closedReason     "weekend" | "holiday" | "outsideSession" | null
   *   localDate/localTime  Ortszeit der Boerse
   *   earlyClose       Uhrzeit eines verkuerzten Schlusses oder null
   *   calendarCoverage deckt der Kalender diesen Tag ab?
   */
  function sessionAt(when, opts) {
    opts = opts || {};
    var calendar = opts.calendar || BUILTIN;
    var exchangeId = opts.exchange || DEFAULT_EXCHANGE;
    var ex = (calendar.exchanges && calendar.exchanges[exchangeId]) ||
             BUILTIN.exchanges[DEFAULT_EXCHANGE];
    var tz = ex.timezone || "America/New_York";

    var lp = localParts(when, tz);
    if (!lp) {
      return {
        phase: "CLOSED", isOpen: false, isTradingDay: false,
        closedReason: "invalidTimestamp", exchange: exchangeId, timezone: tz,
        localDate: null, localTime: null, earlyClose: null,
        calendarCoverage: false, calendarId: calendar.calendarId || null
      };
    }

    var coverage = withinCoverage(coverageOf(calendar, ex), lp.date);
    var weekdays = ex.weekdays || [1, 2, 3, 4, 5];
    var holidays = ex.holidays || [];
    var earlyCloses = ex.earlyCloses || {};

    var base = {
      exchange: exchangeId, timezone: tz,
      localDate: lp.date, localTime: lp.clock, localWeekday: lp.weekday,
      earlyClose: earlyCloses[lp.date] || null,
      calendarCoverage: coverage,
      calendarId: calendar.calendarId || null
    };

    if (weekdays.indexOf(lp.weekday) === -1) {
      return assign(base, { phase: "CLOSED", isOpen: false, isTradingDay: false,
                            closedReason: "weekend" });
    }
    /* Ein Feiertag ausserhalb der Abdeckung ist kein Feiertag, den wir
       kennen - die Liste ist dort schlicht leer. Der Befund sagt das
       ueber calendarCoverage, statt eine Vollstaendigkeit zu behaupten. */
    if (holidays.indexOf(lp.date) !== -1) {
      return assign(base, { phase: "CLOSED", isOpen: false, isTradingDay: false,
                            closedReason: "holiday" });
    }

    var sessions = ex.sessions || BUILTIN.exchanges.XNYS.sessions;
    var regularStart = minutesOf(sessions.REGULAR.start);
    var regularEnd = base.earlyClose ? minutesOf(base.earlyClose)
                                     : minutesOf(sessions.REGULAR.end);
    var m = lp.minutesOfDay;

    if (m >= regularStart && m < regularEnd) {
      return assign(base, { phase: "REGULAR", isOpen: true, isTradingDay: true,
                            closedReason: null });
    }
    if (sessions.PRE && m >= minutesOf(sessions.PRE.start) && m < regularStart) {
      return assign(base, { phase: "PRE", isOpen: false, isTradingDay: true,
                            closedReason: null });
    }
    if (sessions.AFTER && m >= regularEnd && m < minutesOf(sessions.AFTER.end)) {
      return assign(base, { phase: "AFTER", isOpen: false, isTradingDay: true,
                            closedReason: null });
    }
    return assign(base, { phase: "CLOSED", isOpen: false, isTradingDay: true,
                          closedReason: "outsideSession" });
  }

  function assign(a, b) {
    var out = {};
    Object.keys(a).forEach(function (k) { out[k] = a[k]; });
    Object.keys(b).forEach(function (k) { out[k] = b[k]; });
    return out;
  }

  /**
   * Zaehlt die Klasse einer Sitzung fuer die Staleness-Bewertung.
   *
   * REGULAR erwartet Bewegung. PRE und AFTER erwarten sie nur, wenn der
   * Zugang erweiterte Zeiten ueberhaupt liefert - und CLOSED erwartet
   * keine. Deshalb ist "nichts passiert" nur in einem dieser Faelle ein
   * Befund und in den anderen der Normalzustand.
   */
  function expectsUpdates(session, includeExtended) {
    if (!session) return false;
    if (session.phase === "REGULAR") return true;
    if (includeExtended === true && (session.phase === "PRE" || session.phase === "AFTER")) return true;
    return false;
  }

  /* ---------------------------------------------------------------------
     HANDELSPHASE RUND UM DIE UHR (Owner-Auftrag 08.12.2026, 24x5)

     sessionAt() bleibt die Wahrheit fuer alles, was rechnet: Schluss-
     kurse, Tagesreihen, Modelle und Frische sehen nur PRE/REGULAR/AFTER/
     CLOSED. Diese Funktion beantwortet eine reine ANZEIGEFRAGE: in
     welcher Phase steht der Handel gerade, und gibt es ueberhaupt Kurse?

       PRE_MARKET   04:00-09:30 ET   "Vorbörslich"
       REGULAR      09:30-16:00 ET   "Hauptsitzung"
       AFTER_HOURS  16:00-20:00 ET   "Nachbörslich"
       OVERNIGHT    20:00-04:00 ET   "Nachthandel" (gehoert zum NAECHSTEN
                                     Handelstag: So 20:00 -> Mo, Fr 20:00
                                     endet die Woche)
       CLOSED       Wochenende, Feiertag, Nacht vor einem Feiertag

     Gemessen (Tiingo 24x5, maintenance Teil tiingo-24x5, 08.12.2026):
     1-Min-Kerzen liegen lueckenlos von So 20:00 ET bis 04:00 ET und
     von 04:00 bis 20:00 ET vor - auch zwischen 20 und 21 Uhr ET. Die
     Nasdaq-Pause 20-21 Uhr ist im konsolidierten Feed nicht sichtbar;
     wer sie braucht, setzt sessions.OVERNIGHT.start auf "21:00" (dann
     heisst die Stunde PAUSE). Ein verkuerzter Handelstag beendet die
     Nachboerse um 17:00 ET.
     --------------------------------------------------------------------- */
  var EXTENDED_PHASES = ["PRE_MARKET", "REGULAR", "AFTER_HOURS", "OVERNIGHT", "PAUSE", "CLOSED"];
  var EXTENDED_LABELS = {
    PRE_MARKET: "Vorbörslich", REGULAR: "Hauptsitzung", AFTER_HOURS: "Nachbörslich",
    OVERNIGHT: "Nachthandel", PAUSE: "Handelspause", CLOSED: "Geschlossen"
  };
  var OVERNIGHT_DEFAULT = { start: "20:00", end: "04:00" };
  var PAUSE_START_DEFAULT = "20:00";

  function isoAddDays(isoDate, n) {
    var t = Date.UTC(+isoDate.slice(0, 4), +isoDate.slice(5, 7) - 1, +isoDate.slice(8, 10)) + n * 86400000;
    return new Date(t).toISOString().slice(0, 10);
  }
  function isoWeekday(isoDate) {
    return new Date(Date.UTC(+isoDate.slice(0, 4), +isoDate.slice(5, 7) - 1, +isoDate.slice(8, 10))).getUTCDay();
  }

  /**
   * Anzeigephase zu einem Zeitpunkt (nie Eingang in Modelle, ADR-002).
   * @returns {object} {phase, label, sessionDate, isTrading, closedReason,
   *   localDate, localTime, timezone, exchange, calendarCoverage}
   *   sessionDate: der Handelstag, zu dem die Phase gehoert (Nacht ->
   *   naechster Handelstag), sonst null.
   */
  function extendedPhaseAt(when, opts) {
    opts = opts || {};
    var calendar = opts.calendar || BUILTIN;
    var exchangeId = opts.exchange || DEFAULT_EXCHANGE;
    var ex = (calendar.exchanges && calendar.exchanges[exchangeId]) || BUILTIN.exchanges[DEFAULT_EXCHANGE];
    var tz = ex.timezone || "America/New_York";
    var lp = localParts(when, tz);
    var base = { exchange: exchangeId, timezone: tz, localDate: lp ? lp.date : null,
                 localTime: lp ? lp.clock : null, calendarId: calendar.calendarId || null };
    function out(phase, sessionDate, closedReason) {
      return assign(base, { phase: phase, label: EXTENDED_LABELS[phase], sessionDate: sessionDate || null,
                            isTrading: phase !== "CLOSED" && phase !== "PAUSE", closedReason: closedReason || null,
                            calendarCoverage: sessionDate ? withinCoverage(coverageOf(calendar, ex), sessionDate)
                                                          : (lp ? withinCoverage(coverageOf(calendar, ex), lp.date) : false) });
    }
    if (!lp) return out("CLOSED", null, "invalidTimestamp");

    var weekdays = ex.weekdays || [1, 2, 3, 4, 5];
    var holidays = ex.holidays || [];
    var earlyCloses = ex.earlyCloses || {};
    function tradingDay(d) { return weekdays.indexOf(isoWeekday(d)) !== -1 && holidays.indexOf(d) === -1; }
    var sessions = ex.sessions || BUILTIN.exchanges.XNYS.sessions;
    var night = sessions.OVERNIGHT || OVERNIGHT_DEFAULT;
    var nightStart = minutesOf(night.start), nightEnd = minutesOf(night.end);
    var pauseStart = minutesOf(sessions.OVERNIGHT && sessions.OVERNIGHT.pauseStart || PAUSE_START_DEFAULT);
    var m = lp.minutesOfDay;

    /* Abend-Teil der Nacht: gehoert zum naechsten Kalendertag, wenn der ein Handelstag ist. */
    if (m >= pauseStart || m >= nightStart) {
      var morgen = isoAddDays(lp.date, 1);
      if (!tradingDay(morgen)) {
        return out("CLOSED", null, weekdays.indexOf(isoWeekday(morgen)) === -1 ? "weekend" : "holiday");
      }
      if (m >= nightStart) return out("OVERNIGHT", morgen, null);
      /* zwischen Ende der Nachboerse und Beginn der Nacht */
      return out("PAUSE", morgen, "dailyPause");
    }
    if (!tradingDay(lp.date)) {
      return out("CLOSED", null, weekdays.indexOf(lp.weekday) === -1 ? "weekend" : "holiday");
    }
    if (m < nightEnd) return out("OVERNIGHT", lp.date, null);

    var regularStart = minutesOf(sessions.REGULAR.start);
    var early = earlyCloses[lp.date] || null;
    var regularEnd = early ? minutesOf(early) : minutesOf(sessions.REGULAR.end);
    var preStart = sessions.PRE ? minutesOf(sessions.PRE.start) : regularStart;
    var afterEnd = sessions.AFTER ? minutesOf(sessions.AFTER.end) : regularEnd;
    if (early) afterEnd = Math.min(afterEnd, regularEnd + 240);
    if (m >= regularStart && m < regularEnd) return out("REGULAR", lp.date, null);
    if (m >= preStart && m < regularStart) return out("PRE_MARKET", lp.date, null);
    if (m >= regularEnd && m < afterEnd) return out("AFTER_HOURS", lp.date, null);
    /* Verkuerzter Tag: nach der Nachboerse bis zur Nacht Pause - oder geschlossen, wenn morgen kein Handel ist. */
    var naechster = isoAddDays(lp.date, 1);
    if (!tradingDay(naechster)) return out("CLOSED", null, weekdays.indexOf(isoWeekday(naechster)) === -1 ? "weekend" : "holiday");
    return out("PAUSE", naechster, "dailyPause");
  }

  var api = {
    EXTENDED_PHASES: EXTENDED_PHASES,
    EXTENDED_LABELS: EXTENDED_LABELS,
    extendedPhaseAt: extendedPhaseAt,
    PHASES: PHASES,
    DEFAULT_EXCHANGE: DEFAULT_EXCHANGE,
    BUILTIN_CALENDAR: BUILTIN,
    coverageOf: coverageOf,
    localParts: localParts,
    sessionAt: sessionAt,
    expectsUpdates: expectsUpdates
  };

  if (isNode) module.exports = api;
  else {
    global.VURealtime = global.VURealtime || {};
    global.VURealtime.MarketHours = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
