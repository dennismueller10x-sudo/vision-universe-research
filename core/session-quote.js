/* =========================================================================
   VISION UNIVERSE — core/session-quote.js        Vorläufiger Tageskurs im Kopf

   Owner-Lesart 11.12.2026 (Steuerung): Während der Hauptsitzung und danach bis
   zum amtlichen Schluss zeigt jeder Aktienkopf den letzten Kurs der HAUPTSITZUNG
   aus dem 5-Minuten-Tagesverlauf (quant/data/market/intraday), beschriftet
   „vorläufig · Stand HH:MM Uhr MEZ“, Veränderung gegen den Vortagesschluss.
   Sobald der amtliche Schluss für dieses Sitzungsdatum veröffentlicht ist, gilt
   wieder er. Vor-/Nachbörse und Nachthandel kommen nie in den Kopf (ADR-002):
   gelesen werden nur die Punkte der regulären Sitzung (snap.points, nicht
   snap.extended), und nur innerhalb von Eröffnung und Schluss.

   Nur Anzeige: Der Wert geht in keine Reihe, keinen Score und kein Modell.
   Veröffentlichte Schlüsse kommen weiter aus quant/engines/published-close.js
   (über die Daten, die die Seiten schon lesen); diese Datei leitet keinen
   Schluss ab, sie entscheidet nur, ob ein jüngerer Sitzungskurs angezeigt wird.

   Ein Ort für Aktienseite, Vorschau, Modulköpfe (assets/stock-navigator.js),
   Discover und Supertrader. UMD: globalThis.VUCore.SessionQuote, Node require.
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUCore = root.VUCore || {};
  root.VUCore.SessionQuote = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var INDEX = "/quant/data/market/intraday/index.json";
  var PATTERN = "/quant/data/market/intraday/<sessionDate>/<securityId>.json";
  /* Vortagesschluss des Snapshots und veröffentlichter Schluss müssen zusammenpassen; sonst fehlt eine Sitzung
     (veralteter Schluss) oder ein Split liegt dazwischen - dann kein vorläufiger Kurs, es gilt der amtliche. */
  var BASE_TOLERANCE = 0.02;

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function isDay(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function hm(s) { var m = /^(\d{2}):(\d{2})/.exec(String(s || "")); return m ? +m[1] * 60 + +m[2] : null; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  /** Punkte der regulären Sitzung ([HH:MM New York, Kurs]); Vor-/Nachbörse liegen nicht in snap.points, werden aber
   *  zur Sicherheit auch über Eröffnung/Schluss ausgeschlossen. */
  function regularPoints(snap) {
    if (!snap || !Array.isArray(snap.points)) return [];
    var open = hm(snap.sessionOpenLocal || "09:30"), close = hm(snap.closeLocal || snap.sessionCloseLocal || "16:00");
    return snap.points.filter(function (p) {
      var t = Array.isArray(p) ? hm(p[0]) : null;
      return t != null && isNum(p[1]) && p[1] > 0 && t >= open && t < close;
    });
  }

  /** Uhrzeit eines Punkts in deutscher Zeit: {time "HH:MM", zone MEZ|MESZ}. Über die Eröffnung des Snapshots (ISO, UTC)
   *  gerechnet, damit kein fester Versatz New York -> Berlin angenommen wird. */
  function berlinTime(snap, nyTime) {
    var openMs = Date.parse(snap && snap.sessionOpen), o = hm(snap && (snap.sessionOpenLocal || "09:30")), t = hm(nyTime);
    if (!isFinite(openMs) || o == null || t == null) return null;
    var ms = openMs + (t - o) * 60000, d = new Date(ms);
    var parts = {};
    try {
      new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(d).forEach(function (x) { parts[x.type] = x.value; });
    } catch (e) { return null; }
    var h = +parts.hour % 24, m = +parts.minute;
    if (!isFinite(h) || !isFinite(m)) return null;
    var off = ((h * 60 + m) - (d.getUTCHours() * 60 + d.getUTCMinutes()) + 1440) % 1440;
    return { time: pad(h) + ":" + pad(m), zone: off === 120 ? "MESZ" : "MEZ" };
  }

  /**
   * Vorläufiger Sitzungskurs oder null (dann gilt der amtliche Schluss).
   * official: {value, date "YYYY-MM-DD"} - der veröffentlichte Schluss, den die Seite schon zeigt.
   * snap: Intraday-Snapshot (intraday-snapshot-1.x).
   * @returns {{value:number, changePct:number, base:number, sessionDate:string, nyTime:string, time:string, zone:string,
   *   stand:string, label:string}|null}
   */
  function provisional(official, snap) {
    if (!official || !isNum(official.value) || official.value <= 0 || !isDay(official.date)) return null;
    if (!snap || !isDay(snap.sessionDate) || snap.dataMode !== "real" || snap.publishable === false) return null;
    /* Amtlicher Schluss für diese Sitzung (oder jünger) liegt vor: er gilt. */
    if (official.date >= snap.sessionDate) return null;
    var pts = regularPoints(snap);
    if (!pts.length) return null;
    var prev = snap.previousClose;
    if (isNum(prev) && prev > 0 && Math.abs(prev / official.value - 1) > BASE_TOLERANCE) return null;
    var last = pts[pts.length - 1], b = berlinTime(snap, last[0]);
    var time = b ? b.time : String(last[0]).slice(0, 5), zone = b ? b.zone : "ET";
    var stand = "Stand " + time + " Uhr " + zone;
    /* Bezug ist der veröffentlichte Vortagesschluss (eine Preiswahrheit, ADR-002), nicht ein eigener Wert des Anbieters. */
    return { value: last[1], changePct: (last[1] / official.value - 1) * 100, base: official.value, sessionDate: snap.sessionDate,
      nyTime: String(last[0]).slice(0, 5), time: time, zone: zone, stand: stand, label: "vorläufig · " + stand };
  }

  /** Kurs im Format des Aktienkopfs (assets/stock-navigator.js#priceHtml): „vorläufig · Stand 21:55 Uhr MEZ · zum Vortag“. */
  function headPrice(q, currency) {
    return q ? { value: q.value, currency: currency || "USD", changePct: q.changePct, changeLabel: "zum Vortag", kind: q.label, at: "", date: q.sessionDate, provisional: true } : null;
  }

  /** „09.12.2026“ (Kopfdatum der Seiten) -> „2026-12-09“; kurze Formen ohne Jahr gelten nicht (kein geratenes Jahr). */
  function deDay(s) { var m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(s || "").trim()); return m ? m[3] + "-" + m[2] + "-" + m[1] : null; }

  /**
   * Veränderung eines Chart-Zeitraums, solange der Kopf den vorläufigen Kurs q zeigt (Steuerung 11.12.2026: nie gemischt).
   * range: {id, pct} aus dem Chart; die Tagesschluss-Reihe des Charts endet am veröffentlichten Schluss (q.base).
   * 1T/1D: die Veränderung des vorläufigen Kurses zum Vortag; jede andere Spanne: vom ersten Punkt bis zum vorläufigen Kurs,
   * ((1 + pct) · q.value / q.base − 1). Ohne q oder ohne Prozent bleibt range.pct.
   */
  function rangePct(range, q) {
    var pct = range && range.pct;
    if (!q || !isNum(q.value) || !isNum(q.base) || q.base <= 0) return pct;
    var id = range && range.id;
    if (id === "1T" || id === "1D") return q.changePct;
    if (!isNum(pct)) return pct;
    return ((1 + pct / 100) * q.value / q.base - 1) * 100;
  }

  /* ----------------------------------------------------------------- Laden
     Gebraucht wird nur die Sitzung NACH dem veröffentlichten Schluss: die Werktage nach dem Schlussdatum bis heute (New
     York; heute erst ab der Eröffnung), jüngster zuerst, höchstens drei. Liegt kein Werktag dazwischen (amtlicher Schluss
     aktuell, vor der Eröffnung, Wochenende), gibt es keine Anfrage; sonst Verzeichnis und die eine Datei, die es nennt. Meldet die Seite eine eigene Quelle an (registerSource; der Tagesverlauf-Hub
     discover/ui/live-hub.js auf der Quant-Aktienseite), liest der Kopf deren Snapshot mit, statt selbst zu laden. */
  var cache = {};
  function fetchJSON(path) {
    if (!root.fetch) return Promise.resolve(null);
    return root.fetch(path, { credentials: "omit" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  /** New Yorker Datum und Minute des Tages zum Zeitpunkt ms. */
  function nyNow(ms) {
    var parts = {};
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(new Date(ms)).forEach(function (x) { parts[x.type] = x.value; });
    } catch (e) { return null; }
    return { day: parts.year + "-" + parts.month + "-" + parts.day, minute: (+parts.hour % 24) * 60 + +parts.minute };
  }
  /** Mögliche Sitzungen nach after (YYYY-MM-DD) bis heute, jüngste zuerst, Wochenenden ausgelassen. */
  function sessionsAfter(after, ms) {
    var n = nyNow(ms == null ? Date.now() : ms), out = [];
    if (!n || !isDay(after)) return out;
    var d = new Date(n.day + "T12:00:00Z");
    if (n.minute < 9 * 60 + 30) d = new Date(d.getTime() - 864e5);
    for (var i = 0; i < 10 && out.length < 3; i++, d = new Date(d.getTime() - 864e5)) {
      var iso = d.toISOString().slice(0, 10);
      if (iso <= after) break;
      var wd = d.getUTCDay();
      if (wd !== 0 && wd !== 6) out.push(iso);
    }
    return out;
  }
  var source = null;
  /** Quelle der Seite anmelden: fn(ticker) -> Promise<Snapshot|null> (null abmelden). */
  function registerSource(fn) { source = typeof fn === "function" ? fn : null; }
  /**
   * Snapshot der jüngsten Sitzung nach dem Schlussdatum after (oder null), je Kürzel und Datum eine Minute gemerkt.
   * opt: {getJSON(path), identity (core/identity.js), now (ms), waitSource (ms: so lange auf die Quelle der Seite warten)}.
   */
  function loadSnapshot(ticker, after, opt) {
    var o = opt || {}, get = o.getJSON || fetchJSON, t = String(ticker || "").toUpperCase();
    var I = o.identity || (root.VUCore && root.VUCore.Identity);
    var days = sessionsAfter(after, o.now);
    if (!t || !days.length) return Promise.resolve(null);
    var key = t + "|" + after, hit = cache[key];
    if (hit && Date.now() - hit.at < 60000) return hit.p;
    /* Nur Dateien, die das Verzeichnis nennt (index.json: entries = laufender Umfang, available = je Sitzung): ein Titel
       ausserhalb des laufenden Umfangs hat waehrend der Sitzung keine Datei, ein blinder Abruf waere ein 404 (QA, Konsole).
       Das Verzeichnis wird nur geladen, wenn nach dem Schluss eine Sitzung liegen kann (days), und teilt sich den
       Zwischenspeicher mit dem 1T-Chart der Seite (getJSON). */
    function direct() {
      return Promise.resolve(get(INDEX)).then(function (ix) {
        if (!ix) return null;
        var e = ix.entries && ix.entries[t], path = e && e.path && e.sessionDate > after ? e.path : null;
        if (!path && ix.available) {
          var id = (ix.idExceptions && ix.idExceptions[t]) || (I && I.securityIdForTicker ? I.securityIdForTicker(t) : null);
          for (var i = 0; i < days.length && !path && id; i++) if ((ix.available[days[i]] || []).indexOf(t) >= 0)
            path = String(ix.pathPattern || PATTERN).replace("<sessionDate>", days[i]).replace("<securityId>", id);
        }
        return path ? get(path) : null;
      }).catch(function () { return null; });
    }
    var p = new Promise(function (done) {
      var bis = Date.now() + (o.waitSource || 0);
      (function warte() {
        if (source) return done(Promise.resolve(source(t)).catch(function () { return null; }));
        if (Date.now() < bis) return setTimeout(warte, 250);
        done(direct());
      })();
    }).then(function (s) { return s && Array.isArray(s.points) ? s : null; }).catch(function () { return null; });
    cache[key] = { at: Date.now(), p: p };
    return p;
  }

  /** Vorläufigen Kurs für ticker laden: Promise<provisional|null>. */
  function load(ticker, official, opt) {
    if (!official || !isDay(official.date)) return Promise.resolve(null);
    return loadSnapshot(ticker, official.date, opt).then(function (s) { return provisional(official, s); });
  }

  /**
   * Modulkopf (assets/stock-navigator.js#head) anbinden: jeder spätere setPrice mit einem amtlichen Schluss
   * ({kind:"close", date:"YYYY-MM-DD"}) wird durch den vorläufigen Sitzungskurs ersetzt, solange dieser jünger ist.
   * Ohne date oder mit anderem kind (Wochenschluss, live) bleibt der Kopf, wie die Seite ihn setzt.
   * initial: der Kurs, mit dem die Seite den Kopf schon erzeugt hat (head(..., {price})), wird ebenso geprüft.
   */
  function attach(head, ticker, initial, opt) {
    if (!head || typeof head.setPrice !== "function" || head.__vuSessionQuote) return head;
    var set = head.setPrice, setR = typeof head.setRange === "function" ? head.setRange : null, last = null, q = null, range = null;
    head.__vuSessionQuote = true;
    /* Zeitraum-Pille (setRange): zeigt der Kopf den vorläufigen Kurs, rechnet jede Spanne gegen genau diesen Kurs (rangePct). */
    function paintRange() { if (setR) setR.call(head, range && q ? Object.assign({}, range, { pct: rangePct(range, q) }) : range); }
    if (setR) head.setRange = function (r) { range = r; paintRange(); };
    head.setPrice = function (p) {
      last = p; q = null;
      set.call(head, p);
      paintRange();
      var day = p && (isDay(p.date) ? p.date : deDay(p.at));
      if (!p || p.kind !== "close" || !day || p.currency && p.currency !== "USD") return;
      loadSnapshot(ticker, day, opt).then(function (s) {
        if (last !== p) return;
        var x = provisional({ value: p.value, date: day }, s);
        if (!x) return;
        q = x;
        set.call(head, headPrice(q, "USD"));
        paintRange();
      });
    };
    if (initial) head.setPrice(initial);
    return head;
  }

  return { provisional: provisional, headPrice: headPrice, regularPoints: regularPoints, berlinTime: berlinTime,
    rangePct: rangePct, loadSnapshot: loadSnapshot, registerSource: registerSource, sessionsAfter: sessionsAfter, load: load, attach: attach, BASE_TOLERANCE: BASE_TOLERANCE };
});
