/* =========================================================================
   VISION UNIVERSE DISCOVER — ui/live-hub.js

   EIN STROM JE TITEL - UND NUR FUER DAS, WAS MAN SIEHT

   Die Eingangsflaeche, die Karten und die Aktienseite zeigen denselben
   Tagesverlauf. Sie holen ihn nicht dreimal: dieser Hub haelt je Titel
   und Sitzung genau einen Snapshot (quant/data/market/intraday/), teilt
   ihn an alle Abonnenten aus und erneuert ihn, solange die Boerse offen
   ist und die Seite sichtbar.

   Was "live" auf GitHub Pages heisst: kein WebSocket, kein Server, kein
   Schluessel im Browser (docs/TIINGO_LIVE_ARCHITECTURE.md). Ein Workflow
   holt die Snapshots im Sitzungstakt (development-preview.json,
   intraday.refreshMinutes); der Hub fragt in demselben Takt nach, ob es
   einen neueren Stand gibt - erst das Verzeichnis (eine kleine Datei),
   dann nur die Snapshots, deren Stand sich geaendert hat. Die Karte
   nennt den Stand mit Uhrzeit. Nichts wird animiert, nichts
   fortgeschrieben, nichts interpoliert.

   Abonnements haengen an der Sichtbarkeit: eine Karte abonniert, wenn sie
   in den Bildschirm kommt, und kuendigt, wenn sie ihn verlaesst. Ohne
   Abonnenten laeuft kein Timer; ein verstecktes Fenster haelt an.
   Das ist die Antwort auf "keine 7.000 Streams": es gibt nie mehr
   Abonnements als Karten im Bild.

   ZUSATZ V1: EIN STROM, WENN EINE AKTIENSEITE OFFEN IST

   Seit Zero-Cost Realtime V1 gibt es einen zweiten, freiwilligen Weg:
   live(symbol, cb). Er ist eine ERGAENZUNG, kein Ersatz.

     - Er beginnt mit demselben Snapshot wie subscribe(). Der Chart ist
       nie leer, auch wenn kein Strom zustande kommt.
     - Erst danach oeffnet er einen WebSocket zum Vision-Universe-Worker
       (EINER, fuer alle betrachteten Titel zusammen) und schreibt die
       laufende Kerze fort.
     - Faellt der Worker aus, ist abgeschaltet, nicht erreichbar oder das
       kostenlose Kontingent erschoepft, bleibt genau der Zustand
       zurueck, den es vorher gab: der Snapshot-Pfad mit seiner
       Beschriftung. Nichts wird schlechter, nichts wird stiller.

   Die Karten und der Feed benutzen ihn NICHT. Sie bleiben auf dem
   Snapshot-Pfad - hundert sichtbare Karten waeren hundert abonnierte
   Titel, und genau das ist die Rechnung, die dieses Produkt nicht
   aufmachen will.

   Was der Strom NICHT darf: behaupten, er sei ein Abschluss. Tiingos
   Stufe 6 liefert eine Kursreferenz aus einem Teilmarkt; sie heisst hier
   REALTIME_REFERENCE und nirgends "Last Trade". Und "Markt geoeffnet ·
   Live" steht nur dann, wenn der letzte Tick wirklich frisch ist -
   sonst gilt weiter die Beschriftung des Snapshots.
   ========================================================================= */
(function (global) {
  "use strict";

  var MODULE_VERSION = "discover-live-hub-1.4.0";
  var MIN_POLL_MS = 60000;
  var MAX_TIMEOUT_MS = 2147483647;

  /* Wie jung ein Tick sein muss, damit er die Beschriftung bestimmen
     darf. Ein illiquider Titel handelt minutenlang nicht - das ist kein
     Ausfall, und der Snapshot bleibt dann die Auskunft. */
  var LIVE_FRESH_MS = 90000;
  /* Wiederanlauf nach einem Abriss. Verdoppelnd, gedeckelt, und nur
     solange ueberhaupt jemand zusieht und die Boerse offen ist. */
  var LIVE_RETRY_BASE_MS = 1000;
  var LIVE_RETRY_MAX_MS = 30000;
  var LIVE_PING_MS = 25000;

  function fresh() {
    return {
      enabled: false, meta: null, calendar: null, now: function () { return new Date(); },
      index: null, indexPromise: null,
      snapshots: Object.create(null), inflight: Object.create(null), subs: Object.create(null),
      timer: null, rollover: null, visible: true, bound: false,
      stats: { indexLoads: 0, snapshotRequests: 0, snapshotHits: 0, refreshes: 0, notifications: 0,
               subscriptions: 0, unsubscriptions: 0, failures: 0, rollovers: 0 }
    };
  }
  var st = fresh();

  /* Der Strom hat seinen eigenen Zustand. Getrennt gefuehrt, damit ein
     reset() des Snapshot-Pfads ihn nicht halb stehen laesst - und damit
     man in einem Test beides einzeln ansehen kann. */
  function frischLive() {
    return {
      cfg: null, socket: null, state: "IDLE", reason: null, seit: null,
      subs: Object.create(null),        /* SYMBOL -> [cb] */
      werte: Object.create(null),       /* SYMBOL -> {price, at, o,h,l,c, receivedAt} */
      reihe: Object.create(null),       /* SYMBOL -> {tag, punkte: [[HH:MM, Kurs]]} der Strom-Ticks im Minutentakt */
      abgelehnt: Object.create(null),   /* SYMBOL -> Grund */
      angemeldet: Object.create(null),  /* was der Worker bestaetigt hat */
      hello: null, versuche: 0, retry: null, ping: null, verfall: null,
      stats: { opens: 0, closes: 0, errors: 0, messages: 0, ticks: 0, denied: 0,
               retries: 0, subscribes: 0, unsubscribes: 0, notifications: 0,
               lastMessageAt: null, lastTickAt: null }
    };
  }
  var lv = frischLive();

  function TS() { return global.VURealtime && global.VURealtime.TradingSession; }
  function Snap() { return global.VURealtime && global.VURealtime.IntradaySnapshot; }
  function FR() { return global.VURealtime && global.VURealtime.Freshness; }

  function laden(path, frisch) {
    var f = st.fetch || global.fetch;
    return f(path, { cache: frisch ? "no-cache" : "default" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status + " " + path);
      return r.json();
    });
  }

  /**
   * @param {object} opts {realtime: meta.realtime, calendar, now, fetch}
   */
  function init(opts) {
    opts = opts || {};
    st.meta = opts.realtime || null;
    st.calendar = opts.calendar || null;
    if (opts.now) st.now = opts.now;
    if (opts.fetch) st.fetch = opts.fetch;
    st.enabled = !!(st.meta && st.meta.available === true && st.meta.intraday && st.meta.intraday.index && TS() && Snap());
    /* Der Strom ist ein eigenes Tor. Er ist aus, solange die Auslieferung
       ihn nicht ausdruecklich einschaltet (meta.realtime.stream.available)
       - eine nicht ausgerollte Adresse waere sonst ein Verbindungsversuch
       auf jeder Aktienseite. */
    lv.cfg = (st.meta && st.meta.stream) || null;
    if (opts.socketFactory) lv.factory = opts.socketFactory;
    bind();
    return api;
  }

  function bind() {
    if (st.bound || !global.document || !global.document.addEventListener) return;
    st.bound = true;
    global.document.addEventListener("visibilitychange", function () {
      st.visible = global.document.visibilityState !== "hidden";
      if (st.visible) { if (anySubs()) { tick(); startPolling(); } }
      else stopPolling();
      /* Ein verstecktes Fenster streamt nicht. Das ist nicht nur hoeflich:
         jede Nachricht in den Hintergrund kostet aus dem kostenlosen
         Kontingent, das jemand anderes gerade sehen will. */
      stromPflegen();
    });
    global.addEventListener("pagehide", function () { stopPolling(); stromSchliessen("pagehide"); });
  }

  function resolution() { return TS().resolve(st.now(), { calendar: st.calendar }); }
  function anySubs() {
    var keys = Object.keys(st.subs);
    for (var i = 0; i < keys.length; i++) if (st.subs[keys[i]].length) return true;
    return false;
  }
  function subscriberCount() {
    return Object.keys(st.subs).reduce(function (n, k) { return n + st.subs[k].length; }, 0);
  }

  /* Startverzeichnis (Ladezeit 10.12.2026, meta.realtime.intraday.startIndex, Schema intraday-index-start-1.0.0, Erzeuger
     scripts/market/lib/intraday-start-index.mjs): nur die Eintraege des Discover-Umfangs, ohne available und ohne die Felder, die
     sich ableiten lassen (~10 KB statt ~40 KB uebertragen). expandStart setzt securityId, sessionDate und path wieder ein; danach sieht
     jeder Eintrag aus wie im vollen Verzeichnis. Braucht eine Seite einen Titel ausserhalb des Umfangs, laedt entryAsync das volle. */
  var START_SCHEMA = "intraday-index-start-1.0.0";
  function expandStart(x) {
    var ds = x.defaultSession, ex = x.idExceptions || {}, entries = {}, out = {}, k;
    var pat = String(x.pathPattern || "/quant/data/market/intraday/<sessionDate>/<securityId>.json"), idp = String(x.idPattern || "ref_<symbol>");
    Object.keys(x.entries || {}).forEach(function (sym) {
      var c = x.entries[sym], e = {}, d = c.sessionDate || ds, id = ex[sym] || idp.replace("<symbol>", sym), f;
      for (f in c) e[f] = c[f];
      e.securityId = id; e.sessionDate = d; e.path = pat.replace("<sessionDate>", d).replace("<securityId>", id);
      entries[sym] = e;
    });
    for (k in x) if (k !== "entries") out[k] = x[k];
    out.entries = entries; out.start = true;
    return out;
  }

  /** Das Verzeichnis: welche Titel haben fuer welche Sitzung einen Snapshot. voll: das ganze Verzeichnis (mit available). */
  function loadIndex(frisch, voll) {
    if (!st.enabled) return Promise.resolve(null);
    var startUrl = st.meta.intraday.startIndex || null;
    var wantFull = !!voll || st.needFull || !startUrl || !!(st.index && !st.index.start && !st.index.missing);
    if (st.index && !frisch && (!wantFull || !st.index.start)) return Promise.resolve(st.index);
    if (st.indexPromise) {
      if (!wantFull || st.indexKind === "full") return st.indexPromise;
      return st.indexPromise.then(function () { return loadIndex(frisch, true); });
    }
    st.stats.indexLoads++;
    st.indexKind = wantFull ? "full" : "start";
    st.indexPromise = laden(wantFull ? st.meta.intraday.index : startUrl, !!frisch).then(function (idx) {
      if (!wantFull) {
        if (!idx || idx.schemaVersion !== START_SCHEMA || !idx.entries) throw new Error("Startverzeichnis ungueltig");
        idx = expandStart(idx);
      }
      st.index = idx && idx.entries ? idx : { entries: {}, sessions: {}, missing: true };
      st.indexPromise = null;
      return st.index;
    }).catch(function () {
      st.indexPromise = null;
      /* Fehlt das Startverzeichnis (aelterer Datenstand) oder ist es kaputt: das volle, wie bisher. */
      if (!wantFull) { st.needFull = true; return loadIndex(frisch, true); }
      st.stats.failures++;
      /* Ohne Verzeichnis gibt es keine Snapshots - und keinen Fehler auf
         der Karte: sie zeigt dann die Tagesreihe. */
      if (!st.index) st.index = { entries: {}, sessions: {}, missing: true };
      return st.index;
    });
    return st.indexPromise;
  }

  /** Eintrag eines Titels; steht er nicht im Startverzeichnis, erst das volle Verzeichnis laden (Aktienseite, Kategorie). */
  function entryAsync(symbol) {
    var e = resolveEntry(symbol);
    if (e || !st.index || !st.index.start) return Promise.resolve(e);
    st.needFull = true;
    return loadIndex(false, true).then(function () { return resolveEntry(symbol); });
  }

  function entryFor(symbol) {
    return st.index && st.index.entries ? (st.index.entries[symbol] || null) : null;
  }

  /* Titel ausserhalb des Discover-Umfangs (Aktienseite, Kategorie): das
     Verzeichnis fuehrt sie nur als Kuerzel je Sitzung; der Eintrag wird
     aus Sitzung, Muster und Ausnahmen gebaut - ohne Abruf, ohne 404. */
  function resolveEntry(symbol) {
    var e = entryFor(symbol);
    if (e || !st.index || !st.index.available) return e;
    var dates = Object.keys(st.index.available).sort();
    for (var i = dates.length - 1; i >= 0; i--) {
      var liste = st.index.available[dates[i]];
      if (liste && liste.indexOf(symbol) !== -1) {
        var id = (st.index.idExceptions && st.index.idExceptions[symbol]) ||
                 String(st.index.idPattern || "ref_<symbol>").replace("<symbol>", symbol);
        var path = String(st.index.pathPattern || "/quant/data/market/intraday/<sessionDate>/<securityId>.json")
          .replace("<sessionDate>", dates[i]).replace("<securityId>", id);
        return { securityId: id, sessionDate: dates[i], asOf: null, asOfLocal: null, points: null,
                 regularComplete: null, path: path, derived: true };
      }
    }
    return null;
  }

  function loadSnapshot(path, frisch) {
    if (st.snapshots[path] && !frisch) { st.stats.snapshotHits++; return Promise.resolve(st.snapshots[path]); }
    if (st.inflight[path]) return st.inflight[path];
    st.stats.snapshotRequests++;
    st.inflight[path] = laden(path, !!frisch).then(function (snap) {
      delete st.inflight[path];
      var v = Snap().validate(snap);
      if (!v.ok) throw new Error("Snapshot abgelehnt: " + v.findings[0]);
      var prev = st.snapshots[path];
      var m = prev ? Snap().merge(prev, snap) : { chosen: snap };
      st.snapshots[path] = m.chosen;
      return m.chosen;
    }).catch(function (err) {
      delete st.inflight[path];
      st.stats.failures++;
      throw err;
    });
    return st.inflight[path];
  }

  /* Der Freshness-Vertrag (quant/engines/realtime/freshness.js) entscheidet,
     ob ein Snapshot der Stand ist, den er behauptet: LIVE, LAST_SESSION,
     STALE oder UNAVAILABLE - und liefert die Beschriftung. Ein Snapshot vom
     Freitag heisst am Dienstag "Stand Fr., 11.09. · nicht aktuell", nicht
     "Letzter Handelstag · Freitag". Ohne den Vertrag (aeltere Seite) bleibt
     die Beschriftung des Resolvers. */
  function freshness(snap, r) {
    if (!FR()) return null;
    var cfg = st.meta && st.meta.intraday ? st.meta.intraday : {};
    var f = cfg.freshness || {};
    return FR().assess({ resolution: r, series: snap || null, kind: "intraday", now: st.now(), calendar: st.calendar,
                         options: { refreshMinutes: cfg.refreshMinutes || 10, graceMinutes: f.graceMinutes, graceHours: f.graceHours } });
  }

  function payload(symbol, snap) {
    var r = resolution();
    var fr = freshness(snap, r);
    var label = fr ? fr.label : (snap ? TS().describe(r, snap) : TS().describe(r, null));
    if (fr && label && !label.timezoneNote) label.timezoneNote = "Uhrzeiten in New Yorker Zeit";
    return { symbol: symbol, snapshot: snap || null, resolution: r, freshness: fr,
             label: label, entry: resolveEntry(symbol) };
  }

  function deliver(symbol, cb) {
    entryAsync(symbol).then(function (e) {
      if (!e) { cb(payload(symbol, null)); return; }
      loadSnapshot(e.path, false).then(function (s) {
        st.stats.notifications++;
        cb(payload(symbol, s));
      }).catch(function () { cb(payload(symbol, null)); });
    });
  }

  /**
   * Abonniert den Tagesverlauf eines Titels. Der Rueckruf bekommt sofort,
   * was da ist (oder null), und danach jede Aenderung.
   * @returns {function} kuendigen
   */
  function subscribe(symbol, cb) {
    if (!st.enabled) { cb({ symbol: symbol, snapshot: null, resolution: null, label: null, entry: null }); return function () {}; }
    st.stats.subscriptions++;
    (st.subs[symbol] = st.subs[symbol] || []).push(cb);
    loadIndex(false).then(function () {
      if (st.subs[symbol] && st.subs[symbol].indexOf(cb) !== -1) deliver(symbol, cb);
    });
    startPolling();
    return function () {
      var l = st.subs[symbol];
      if (!l) return;
      var i = l.indexOf(cb);
      if (i !== -1) { l.splice(i, 1); st.stats.unsubscriptions++; }
      if (!l.length) delete st.subs[symbol];
      if (!anySubs()) stopPolling();
    };
  }

  /**
   * Abonnement, das nur lebt, solange der Knoten im Bild ist (IntersectionObserver, 80 px Rand oben und unten):
   * ausserhalb des Bildes - auch wenn der Knoten aus dem Dokument genommen wird (Routenwechsel, Abbau der
   * Startseite) - wird sofort gekuendigt, beim Wiedereintritt neu abonniert (der Snapshot liegt im Zwischenspeicher).
   * Beobachtet wird, was der Aufrufer uebergibt: bei einem Karussell der Abschnitt, nicht die einzelne Folie (der Scrollbereich
   * schneidet seitliche Folien fuer den IntersectionObserver ab, auch mit weitem Rand).
   * Liefert die endgueltige Kuendigung. Ohne IntersectionObserver: wie subscribe.
   */
  function subscribeVisible(node, symbol, cb) {
    var IO = global.IntersectionObserver, abo = null, io = null, fertig = false;
    function an() { if (!abo && !fertig) abo = subscribe(symbol, cb); }
    function aus() { if (abo) { abo(); abo = null; } }
    if (!IO || !node) { an(); return function () { fertig = true; aus(); }; }
    io = new IO(function (eintraege) {
      eintraege.forEach(function (e) { if (e.isIntersecting) an(); else aus(); });
    }, { rootMargin: "80px 0px" });
    io.observe(node);
    return function () { fertig = true; aus(); io.disconnect(); };
  }

  /** Vorladen ohne Abonnement: die naechste Karte beim Wischen. */
  function prefetch(symbol) {
    if (!st.enabled) return;
    loadIndex(false).then(function () { return entryAsync(symbol); }).then(function (e) {
      if (e && !st.snapshots[e.path] && !st.inflight[e.path]) loadSnapshot(e.path, false).catch(function () {});
    });
  }

  function peek(symbol) {
    var e = resolveEntry(symbol);
    return e && st.snapshots[e.path] ? st.snapshots[e.path] : null;
  }

  /* Wann lohnt sich Nachfragen? Nur bei offener Boerse - oder wenn das
     Verzeichnis dem Kalender hinterherhinkt (die Sitzung ist gerade
     gewechselt oder eben zu Ende gegangen, der Workflow holt noch auf). */
  function shouldPoll() {
    if (!st.enabled || !st.visible || !anySubs()) return false;
    var r = resolution();
    if (r.marketState === "OPEN") return true;
    var ds = r.displaySession, idx = st.index && st.index.displaySession;
    if (ds && idx && idx.sessionDate) {
      if (idx.sessionDate < ds.sessionDate) return true;
      if (idx.sessionDate === ds.sessionDate && !idx.isComplete && ds.isComplete) return true;
    }
    /* Das Verzeichnis kennt die letzte abgeschlossene Sitzung nicht (der
       Workflow holt nach, oder er ist ausgefallen): nachfragen, damit die
       Seite den Nachzug ohne Neuladen bekommt. */
    var last = r.lastCompletedSession, idxLast = st.index && st.index.lastCompletedSession;
    if (last && idxLast && idxLast.sessionDate && idxLast.sessionDate < last.sessionDate) return true;
    return false;
  }

  function tick() {
    if (!shouldPoll()) { stopInterval(); return Promise.resolve(false); }
    st.stats.refreshes++;
    return loadIndex(true).then(function () {
      var jobs = [];
      Object.keys(st.subs).forEach(function (sym) {
        var e = resolveEntry(sym);
        if (!e) return;
        var cached = st.snapshots[e.path];
        /* Abgeleitete Eintraege tragen keinen Stand: nachgefragt wird dort
           nur, wenn der Pfad noch nicht geladen ist. */
        if (cached && (e.derived || (cached.asOf === e.asOf && cached.regularComplete === !!e.regularComplete))) return;
        jobs.push(loadSnapshot(e.path, true).then(function (s) {
          (st.subs[sym] || []).slice().forEach(function (cb) { st.stats.notifications++; cb(payload(sym, s)); });
        }).catch(function () {}));
      });
      return Promise.all(jobs).then(function () { return true; });
    });
  }

  /* Der Sitzungswechsel um 09:30 (und der Schluss um 16:00) aendern die
     Beschriftung, auch wenn kein neuer Snapshot kommt: "Letzter
     Handelstag · Freitag" wird zu "Heute". Ein Zeitgeber auf die
     naechste Grenze, neu gestellt nach jedem Wechsel. */
  function scheduleRollover() {
    if (st.rollover) { global.clearTimeout(st.rollover); st.rollover = null; }
    if (!st.enabled || !anySubs()) return;
    var r = resolution();
    if (!r.nextChangeAt) return;
    var ms = Math.min(MAX_TIMEOUT_MS, Math.max(1000, Date.parse(r.nextChangeAt) - st.now().getTime() + 1000));
    st.rollover = global.setTimeout(function () {
      st.rollover = null;
      st.stats.rollovers++;
      Object.keys(st.subs).forEach(function (sym) {
        var snap = peek(sym);
        (st.subs[sym] || []).slice().forEach(function (cb) { st.stats.notifications++; cb(payload(sym, snap)); });
      });
      tick();
      startPolling();
    }, ms);
  }

  /* Der Takt laeuft nur, wenn Nachfragen etwas bringen kann (shouldPoll);
     sonst gibt es keinen Timer - bei geschlossener Boerse fragt niemand
     alle zehn Minuten nach einem Stand, der sich nicht aendert. Der
     Sitzungswechsel (scheduleRollover) startet ihn wieder. */
  function startPolling() {
    if (!st.enabled) return;
    scheduleRollover();
    if (st.timer || !shouldPoll()) return;
    /* V4.1 §4: bei offener Boerse alle drei Minuten nachfragen (die
       Auslieferung kommt alle ~6 Minuten; wer die Seite offen hat, sieht
       den neuen Stand innerhalb weniger Minuten statt erst nach zehn).
       Das Verzeichnis ist ein Abruf mit Revalidierung, kein Datenstrom. */
    var minuten = st.meta.intraday.refreshMinutes || 10;
    var r = resolution();
    if (r && r.marketState === "OPEN") minuten = Math.min(minuten, 3);
    var ms = Math.max(MIN_POLL_MS, minuten * 60000);
    st.timer = global.setInterval(function () { tick(); }, ms);
  }
  function stopInterval() {
    if (st.timer) { global.clearInterval(st.timer); st.timer = null; }
  }
  function stopPolling() {
    stopInterval();
    if (st.rollover) { global.clearTimeout(st.rollover); st.rollover = null; }
  }


  /* =======================================================================
     DER STROM (Zero-Cost Realtime V1, Variante C)

     Eine Verbindung je Browserfenster, nicht je Titel. Sie traegt alle
     Titel, die gerade offen sind - in der Regel einen.
     ======================================================================= */

  /* Die Ortszeit der Boerse zu einem Zeitstempel, in der Form, in der
     der Freshness-Vertrag sie erwartet ("13:42"). */
  function ortszeit(ms, zone) {
    try {
      return new Intl.DateTimeFormat("de-DE", { timeZone: zone || "America/New_York",
                                                hour: "2-digit", minute: "2-digit", hour12: false })
        .format(new Date(ms));
    } catch (err) { return null; }
  }

  function stromKonfig() { return lv.cfg || {}; }
  function frischMs() { return stromKonfig().freshSeconds ? stromKonfig().freshSeconds * 1000 : LIVE_FRESH_MS; }
  function stromFabrik() { return lv.factory || global.WebSocket || null; }

  /** Ist der Strom ueberhaupt vorgesehen? (Konfiguration, nicht Lage.) */
  function stromVerfuegbar() {
    var c = stromKonfig();
    return !!(st.enabled && c.available === true && c.url && stromFabrik());
  }

  function marktOffen() {
    if (!st.enabled || !TS()) return false;
    var r = resolution();
    return !!(r && r.marketState === "OPEN");
  }

  function stromSymbole() { return Object.keys(lv.subs).filter(function (k) { return lv.subs[k].length; }); }

  /**
   * Soll gerade eine Verbindung bestehen?
   *
   * Vier Bedingungen, und jede einzelne ist ein Grund, es zu lassen:
   * niemand sieht zu, das Fenster ist versteckt, die Boerse ist zu, oder
   * der Strom ist gar nicht eingerichtet. Nur wenn alle vier dafuer
   * sprechen, wird verbunden.
   */
  function stromGewuenscht() {
    return stromVerfuegbar() && st.visible && marktOffen() && stromSymbole().length > 0;
  }

  function setzeStrom(zustand, grund) {
    if (lv.state === zustand && lv.reason === (grund || null)) return;
    lv.state = zustand;
    lv.reason = grund || null;
    if (zustand === "OPEN") lv.seit = st.now().toISOString();
    stromSymbole().forEach(meldeStrom);
  }

  function stromPflegen() {
    if (!stromGewuenscht()) {
      if (lv.socket || lv.retry) stromSchliessen(marktOffen() ? "idle" : "marketClosed");
      return;
    }
    if (!lv.socket && !lv.retry) stromOeffnen();
    else if (lv.state === "OPEN") stromAbgleichen();
  }

  function stromOeffnen() {
    var Sock = stromFabrik();
    if (!Sock) return;
    setzeStrom("CONNECTING", null);
    var ws;
    try { ws = new Sock(stromKonfig().url); }
    catch (err) { lv.stats.errors++; stromWiederholen("connectFailed"); return; }
    lv.socket = ws;
    lv.angemeldet = Object.create(null);

    ws.onopen = function () {
      lv.stats.opens++;
      lv.versuche = 0;
      setzeStrom("OPEN", null);
      stromAbgleichen();
      stromPing();
    };
    ws.onmessage = function (ev) {
      lv.stats.messages++;
      lv.stats.lastMessageAt = st.now().toISOString();
      var n = null;
      try { n = JSON.parse(typeof ev.data === "string" ? ev.data : ""); } catch (e) { return; }
      if (n) stromNachricht(n);
    };
    ws.onerror = function () { lv.stats.errors++; };
    ws.onclose = function (ev) {
      lv.stats.closes++;
      lv.socket = null;
      stromPingAus();
      /* Ein Abriss ist kein Fehler des Nutzers und keine Meldung wert -
         aber er darf nicht als "live" durchgehen. Der Snapshot-Pfad
         laeuft ohnehin weiter; er wird jetzt wieder die Auskunft. */
      if (stromGewuenscht()) stromWiederholen((ev && ev.code === 1000) ? "closed" : "disconnected");
      else setzeStrom("IDLE", lv.reason);
    };
  }

  function stromWiederholen(grund) {
    setzeStrom("RECONNECTING", grund);
    if (lv.retry) return;
    var ms = Math.min(LIVE_RETRY_MAX_MS, LIVE_RETRY_BASE_MS * Math.pow(2, lv.versuche));
    lv.versuche++;
    lv.stats.retries++;
    lv.retry = global.setTimeout(function () {
      lv.retry = null;
      if (stromGewuenscht()) stromOeffnen();
      else setzeStrom("IDLE", null);
    }, ms);
  }

  function stromSchliessen(grund) {
    if (lv.retry) { global.clearTimeout(lv.retry); lv.retry = null; }
    if (lv.verfall) { global.clearTimeout(lv.verfall); lv.verfall = null; }
    stromPingAus();
    var ws = lv.socket;
    lv.socket = null;
    lv.angemeldet = Object.create(null);
    if (ws) { try { ws.close(1000, "vu"); } catch (e) { /* schon zu */ } }
    setzeStrom("IDLE", grund || null);
  }

  function stromPing() {
    stromPingAus();
    lv.ping = global.setInterval(function () {
      if (lv.socket && lv.state === "OPEN") stromSenden({ op: "ping" });
    }, LIVE_PING_MS);
  }
  function stromPingAus() { if (lv.ping) { global.clearInterval(lv.ping); lv.ping = null; } }

  function stromSenden(objekt) {
    if (!lv.socket) return false;
    try { lv.socket.send(JSON.stringify(objekt)); return true; }
    catch (err) { lv.stats.errors++; return false; }
  }

  /** Was fehlt, nachmelden; was niemand mehr ansieht, abmelden. */
  function stromAbgleichen() {
    if (lv.state !== "OPEN") return;
    var will = stromSymbole();
    var neu = will.filter(function (s2) { return !lv.angemeldet[s2]; });
    var weg = Object.keys(lv.angemeldet).filter(function (s2) { return will.indexOf(s2) === -1; });
    if (neu.length) { stromSenden({ op: "subscribe", symbols: neu }); neu.forEach(function (s2) { lv.angemeldet[s2] = true; }); }
    if (weg.length) { stromSenden({ op: "unsubscribe", symbols: weg }); weg.forEach(function (s2) { delete lv.angemeldet[s2]; }); }
  }

  /* DER VERLAUF AUS DEM STROM (13.11.2026)
     Bis der erste Datenlauf des Tages ausgeliefert ist (am 12.11. rund 20 Minuten nach der Eroeffnung), gibt es keinen Snapshot
     der laufenden Sitzung; die Seite zeigte den Vortag mit "heutige Kurse fehlen", obwohl der Strom Kurse lieferte. Jeder Tick
     faellt deshalb auch in einen Minuten-Faecher (Ortszeit New York, letzter Kurs je Minute). Daraus
     entsteht - nur solange kein Snapshot der laufenden Sitzung da ist - ein ehrlich beschrifteter Verlauf ab dem ersten Tick. */
  function faecherZeit(ms) {
    var z = ortszeit(ms, "America/New_York");
    return z && /^\d{2}:\d{2}$/.test(z) ? z : null;
  }
  function ortsTag(ms) {
    try { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(ms)); }
    catch (err) { return null; }
  }
  function reiheFuehren(sym, w) {
    if (!w || typeof w.price !== "number" || !(w.price > 0)) return;
    var tag = ortsTag(w.at), zeit = faecherZeit(w.at);
    if (!tag || !zeit || zeit < "09:30" || zeit >= "16:00") return;
    var r = lv.reihe[sym];
    if (!r || r.tag !== tag) r = lv.reihe[sym] = { tag: tag, punkte: [] };
    var l = r.punkte.length ? r.punkte[r.punkte.length - 1] : null;
    if (l && l[0] === zeit) l[1] = w.price;
    else if (!l || l[0] < zeit) r.punkte.push([zeit, w.price]);
    /* ein Nachzuegler aus einem frueheren Faecher aendert nichts */
    if (r.punkte.length > 400) r.punkte.shift();
  }
  /* Der Verlauf aus dem Strom, wenn er die Luecke fuellen darf: Boerse offen, frischer Tick, und der Snapshot ist nicht von der
     laufenden Sitzung (fehlt oder ist von einem frueheren Tag). Das Original bleibt Original: p.snapshotVorStrom. */
  function verlaufAusStrom(p, sym) {
    var r = lv.reihe[sym], w = lv.werte[sym];
    if (!r || r.punkte.length < 1 || !w || !p.resolution || p.resolution.marketState !== "OPEN") return false;
    var heute = (p.resolution.displaySession && p.resolution.displaySession.sessionDate) || p.resolution.localDate;
    if (!heute || r.tag !== heute) return false;
    if (p.snapshot && p.snapshot.sessionDate && p.snapshot.sessionDate >= heute) return false;
    var asOf = new Date(w.at).toISOString();
    p.snapshotVorStrom = p.snapshot || null;
    p.snapshot = {
      schemaVersion: "intraday-snapshot-1.0.0", sessionDate: heute, timezone: "America/New_York", symbol: sym,
      sessionOpenLocal: "09:30", sessionCloseLocal: "16:00", interval: "1min",
      publishBasis: "Live-Strom: Kursreferenz aus einem Teilmarkt, Verlauf aus den Ticks dieser Sitzung",
      points: r.punkte.map(function (x) { return [x[0], x[1]]; }), pointCount: r.punkte.length,
      previousClose: null, regularComplete: false, isComplete: false,
      asOf: asOf, lastBarTimestamp: asOf, asOfLocal: ortszeit(w.at, "America/New_York"),
      isLive: false, isDelayed: false, dataMode: "real", provider: "tiingo",
      fromStream: true, fromStreamSince: r.punkte[0][0]
    };
    return true;
  }

  /* Mit Semantik (Schema 1.1.0) zaehlt nur ein TRADE wie in quant/api/live-relay-client.js#decode; ebenso ein IEX-Rahmen ohne Typfeld (UNSPECIFIED/iexNoTypeField, so sendet der Worker seit 30.11.); ein QUOTE nie; ohne Semantik (aelterer Worker) wie bisher. */
  function zeileZaehlt(n, i) {
    if (!Array.isArray(n.semantics)) return true;
    var sem = n.semantics[i];
    return n.schemaVersion === "vu-live-update-1.1.0" && !!sem &&
      ((sem.priceType === "TRADE" && sem.messageForm === "iexTyped") || (sem.priceType === "UNSPECIFIED" && sem.messageForm === "iexNoTypeField"));
  }

  function stromNachricht(n) {
    if (n.op === "u" && Array.isArray(n.v)) {
      var jetzt = st.now().getTime();
      var betroffen = [];
      n.v.forEach(function (z, i) {
        if (!Array.isArray(z) || z.length < 2) return;
        var sym = String(z[0]).toUpperCase();
        if (!zeileZaehlt(n, i)) { lv.stats.angebote = (lv.stats.angebote || 0) + 1; return; }
        lv.werte[sym] = { price: z[1], at: z[2] || jetzt, open: z[3], high: z[4], low: z[5], close: z[6],
                          /* Wann der Anbieter den Kurs gesehen hat. Damit
                             laesst sich die Strecke auseinandernehmen:
                             Anbieter -> Cloudflare -> Browser. */
                          providerAt: typeof z[7] === "number" ? z[7] : null,
                          receivedAt: jetzt };
        delete lv.abgelehnt[sym];
        reiheFuehren(sym, lv.werte[sym]);
        lv.stats.ticks++;
        betroffen.push(sym);
      });
      lv.stats.lastTickAt = new Date(jetzt).toISOString();
      betroffen.forEach(meldeStrom);
      planeVerfall();
      return;
    }
    if (n.op === "hello") { lv.hello = n; return; }
    if (n.op === "denied") {
      lv.stats.denied++;
      var sym2 = String(n.symbol || "").toUpperCase();
      lv.abgelehnt[sym2] = n.reason || "denied";
      delete lv.angemeldet[sym2];
      meldeStrom(sym2);
      return;
    }
    if (n.op === "budget") {
      /* Das Kontingent ist der Grund, warum dieses Produkt nichts
         kostet. Ist die Schutzschwelle erreicht, wird zurueckgefallen -
         nicht weitergestreamt und nicht abgerechnet.

         PROTECT und nicht erst EXHAUSTED: zwischen 85 und 100 Prozent
         waere der Strom zwar noch moeglich, aber sein Ende dann ein
         Abbruch mitten im Handel statt eines geordneten Rueckfalls. */
      if (n.verdict === "PROTECT" || n.verdict === "EXHAUSTED") {
        stromSchliessen(n.verdict === "PROTECT" ? "budgetProtect" : "budgetExhausted");
      }
      return;
    }
    if (n.op === "session") {
      if (n.session !== "REGULAR") stromSchliessen("marketClosed");
      else stromPflegen();
      return;
    }
    if (n.op === "status") {
      if (n.state && n.state !== "LIVE") setzeStrom(lv.socket ? "DEGRADED" : "IDLE", n.reason || null);
      else if (lv.socket) setzeStrom("OPEN", null);
      return;
    }
    if (n.op === "subscribed" && Array.isArray(n.symbols)) {
      lv.angemeldet = Object.create(null);
      n.symbols.forEach(function (s2) { lv.angemeldet[String(s2).toUpperCase()] = true; });
    }
  }

  /**
   * Der Befund zum Strom fuer genau einen Titel - und, wenn er frisch
   * genug ist, die daraus abgeleitete Beschriftung.
   *
   * Der Snapshot wird dabei NICHT angefasst. Beurteilt wird eine
   * abgeleitete Sicht, deren Stand der Tick ist; das Original bleibt das
   * Original, und wer beides vergleichen will, findet die urspruengliche
   * Bewertung unter snapshotFreshness.
   */
  function anreichern(p, sym) {
    var w = lv.werte[sym] || null;
    var alter = w ? (st.now().getTime() - w.receivedAt) : null;
    var offen = !!(p.resolution && p.resolution.marketState === "OPEN");
    var frisch = !!(w && offen && alter !== null && alter <= frischMs());
    p.live = {
      available: stromVerfuegbar(),
      state: lv.state,
      reason: lv.abgelehnt[sym] || lv.reason || null,
      fresh: frisch,
      price: w ? w.price : null,
      at: w ? new Date(w.at).toISOString() : null,
      ageMs: alter,
      open: w ? w.open : null, high: w ? w.high : null, low: w ? w.low : null, close: w ? w.close : null,
      /* Die Kette, in Millisekunden und ohne Schoenrechnung. */
      providerAt: w && w.providerAt ? new Date(w.providerAt).toISOString() : null,
      providerLagMs: w && w.providerAt ? (w.at - w.providerAt) : null,
      clientLagMs: w ? (w.receivedAt - w.at) : null,
      /* Stufe 6 von Tiingo ist eine Kursreferenz aus einem Teilmarkt.
         Kein Abschluss, kein offizieller Schlusskurs - und hier steht
         es, damit es niemand woanders erfinden muss. */
      priceType: "REALTIME_REFERENCE",
      source: "TIINGO_IEX_LEVEL6",
      /* Ohne Anbieternamen: die gehoeren auf "Daten & Quellen" und
         nirgendwo sonst (§14). Was die Zahl IST, steht trotzdem hier -
         das ist keine Herkunftsangabe, sondern eine Einschraenkung. */
      note: "Kursreferenz aus einem Teilmarkt. Kein offizieller Abschluss."
    };
    if (frisch) verlaufAusStrom(p, sym);
    if (p.live && p.snapshot && p.snapshot.fromStream) p.live.fromStream = true;
    if (frisch && p.snapshot) {
      var sicht = {};
      Object.keys(p.snapshot).forEach(function (k) { sicht[k] = p.snapshot[k]; });
      sicht.asOf = p.live.at;
      sicht.lastBarTimestamp = p.live.at;
      /* Die Ortszeit des Ticks, nicht die des Snapshots. Ohne diese
         Zeile stand am Chart die Uhrzeit des letzten Snapshots, waehrend
         fortlaufend Kurse hereinkamen - gemessen am 17.09.2026: "Heute ·
         Stand 13:20" bei 38 Ticks in sechzig Sekunden. */
      sicht.asOfLocal = ortszeit(w.at, p.snapshot.timezone);
      /* UND DAS IST DIE ZUSAGE: es laeuft wirklich ein Strom.

         Der Ingest schreibt in jeden Snapshot isLive: false, weil ein
         Snapshot kein Strom ist. Hier steht true, und nur hier - nach
         der Pruefung oben, dass die Boerse offen und der juengste Tick
         juenger als frischMs ist. Der Freshness-Vertrag macht daraus
         "Markt geoeffnet · Live". */
      sicht.isLive = true;
      sicht.isDelayed = false;
      var fr = freshness(sicht, p.resolution);
      if (fr) {
        p.snapshotFreshness = p.freshness;
        p.freshness = fr;
        if (fr.label) {
          p.label = fr.label;
          if (!p.label.timezoneNote) p.label.timezoneNote = "Uhrzeiten in New Yorker Zeit";
        }
      }
    }
    return p;
  }

  /**
   * Ein Etikett, das "Live" sagt, muss sich selbst widerrufen koennen.
   *
   * Ohne das bliebe "Markt geoeffnet · Live" stehen, bis der
   * Snapshot-Pfad das naechste Mal nachfragt - bei einem abgerissenen
   * Strom also minutenlang. Der Zeitgeber laeuft genau bis zu dem
   * Moment, in dem der juengste Tick zu alt wird, und meldet dann neu.
   */
  function planeVerfall() {
    if (lv.verfall) { global.clearTimeout(lv.verfall); lv.verfall = null; }
    var syms = stromSymbole();
    if (!syms.length) return;
    var juengster = 0;
    syms.forEach(function (s2) {
      var w = lv.werte[s2];
      if (w && w.receivedAt > juengster) juengster = w.receivedAt;
    });
    if (!juengster) return;
    var rest = juengster + frischMs() - st.now().getTime();
    lv.verfall = global.setTimeout(function () {
      lv.verfall = null;
      stromSymbole().forEach(meldeStrom);
      planeVerfall();
    }, Math.max(250, rest + 250));
  }

  function meldeStrom(sym) {
    var liste = lv.subs[sym];
    if (!liste || !liste.length) return;
    /* Solange weder Snapshot noch Tick vorliegen, gibt es nichts zu
       sagen - und eine Meldung mit leerem Snapshot waere genau der
       leere Chart, den V1 ausschliesst. Der Snapshot-Pfad meldet sich
       von selbst, sobald er da ist. */
    if (!peek(sym) && !lv.werte[sym]) return;
    var p = anreichern(payload(sym, peek(sym)), sym);
    liste.slice().forEach(function (cb) { lv.stats.notifications++; cb(p); });
  }

  /**
   * Abonniert einen Titel MIT Strom - fuer die Aktienseite.
   *
   * Der Rueckruf bekommt zuerst den Snapshot (wie subscribe()), danach
   * jede Aenderung: neuer Snapshot, neuer Tick, neue Lage des Stroms.
   * Kommt kein Strom zustande, verhaelt sich das hier wie subscribe() -
   * dieselben Daten, dieselbe Beschriftung, nur ein zusaetzliches Feld
   * live, das die Lage benennt.
   *
   * @returns {function} kuendigen
   */
  function live(symbol, cb) {
    var sym = String(symbol || "").trim().toUpperCase();
    if (!sym) return function () {};
    var liste = lv.subs[sym] || (lv.subs[sym] = []);
    liste.push(cb);
    lv.stats.subscribes++;

    /* Der Boden zuerst: derselbe Snapshot-Pfad wie ueberall sonst. */
    var abSnapshot = subscribe(sym, function (p) { cb(anreichern(p, sym)); });
    stromPflegen();

    return function () {
      abSnapshot();
      var i = liste.indexOf(cb);
      if (i !== -1) { liste.splice(i, 1); lv.stats.unsubscribes++; }
      if (!liste.length) {
        delete lv.subs[sym];
        delete lv.werte[sym];
        delete lv.reihe[sym];
        delete lv.abgelehnt[sym];
        if (lv.state === "OPEN") stromAbgleichen();
      }
      stromPflegen();
    };
  }

  var api = {
    MODULE_VERSION: MODULE_VERSION,
    init: init,
    enabled: function () { return st.enabled; },
    subscribe: subscribe, subscribeVisible: subscribeVisible, prefetch: prefetch, peek: peek, entryFor: entryFor, resolveEntry: resolveEntry,
    /* Der Strom. Alles darunter ist Auskunft, nichts davon Steuerung -
       ausser liveClose(), das ein Test oder ein Seitenwechsel braucht. */
    live: live,
    liveAvailable: stromVerfuegbar,
    liveWanted: stromGewuenscht,
    liveState: function () {
      return { state: lv.state, reason: lv.reason, since: lv.seit, url: (lv.cfg && lv.cfg.url) || null,
               symbols: stromSymbole(), subscribed: Object.keys(lv.angemeldet),
               hello: lv.hello, connected: !!lv.socket };
    },
    liveValue: function (symbol) { return lv.werte[String(symbol || "").toUpperCase()] || null; },
    liveClose: stromSchliessen,
    liveStats: function () {
      var out = {};
      Object.keys(lv.stats).forEach(function (k) { out[k] = lv.stats[k]; });
      out.state = lv.state; out.reason = lv.reason;
      out.symbols = stromSymbole().length;
      out.connected = !!lv.socket;
      return out;
    },
    loadIndex: loadIndex, resolution: function () { return st.enabled ? resolution() : null; },
    describe: function (snap) {
      if (!TS()) return null;
      var r = resolution(), fr = freshness(snap || null, r);
      return fr ? fr.label : TS().describe(r, snap || null);
    },
    freshness: function (snap) { return st.enabled ? freshness(snap || null, resolution()) : null; },
    index: function () { return st.index; },
    tick: tick, shouldPoll: shouldPoll,
    stats: function () {
      var out = {};
      Object.keys(st.stats).forEach(function (k) { out[k] = st.stats[k]; });
      out.polling = !!st.timer; out.subscribers = subscriberCount();
      out.subscribedSymbols = Object.keys(st.subs).length;
      out.cachedSnapshots = Object.keys(st.snapshots).length;
      return out;
    },
    reset: function () {
      stopPolling();
      stromSchliessen("reset");
      var fabrik = lv.factory;
      lv = frischLive();
      lv.factory = fabrik;
      st = fresh();
    }
  };

  global.VUDiscover = global.VUDiscover || {};
  global.VUDiscover.LiveHub = api;
  /* Vorläufiger Tageskurs im Kopf (core/session-quote.js): der Kopf liest den Snapshot dieses Hubs mit, statt ihn ein
     zweites Mal zu laden (Quant-Aktienseite, Anfrage-Budget). Ein Abruf: abonnieren, erste Antwort nehmen, kündigen. */
  var SQ = global.VUCore && global.VUCore.SessionQuote;
  if (SQ && SQ.registerSource) SQ.registerSource(function (symbol) {
    if (!st.enabled) return Promise.resolve(null);
    return new Promise(function (done) {
      var off = null, fertig = false;
      off = subscribe(symbol, function (p) {
        if (fertig) return; fertig = true; done(p && p.snapshot || null);
        global.setTimeout(function () { if (off) off(); }, 0);
      });
    });
  });
})(window);
