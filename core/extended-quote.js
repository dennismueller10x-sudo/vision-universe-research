/* =========================================================================
   VISION UNIVERSE — core/extended-quote.js

   Kurs ausserhalb der Hauptsitzung fuer die Anzeige (Owner-Auftrag
   08.12.2026, Tiingo 24x5): vorboerslich, nachboerslich, Nachthandel.

   Quelle: GET https://live.visionuniverse.de/quote?symbols=<T>
   (worker/src/extended-quote.mjs; 24x5, Rueckfall IEX). Abgefragt wird
   nur, wenn die Phase (market-hours.js#extendedPhaseAt) Handel ausserhalb
   der Hauptsitzung meldet, hoechstens einmal je Minute, nicht in einem
   verborgenen Tab, und nur solange der Anzeigeknoten im Dokument steht.
   In der Hauptsitzung fuehrt der bestehende Live-Strom (live-hub,
   live-relay-client) - dieser Baustein schweigt dann.

   NUR ANZEIGE (ADR-002): Der Wert geht in keinen Schluss, keine Reihe,
   keinen Score. Er steht beschriftet neben dem Schlusskurs.
   ========================================================================= */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var MH = isNode ? require("../quant/engines/realtime/market-hours.js") : (global.VURealtime && global.VURealtime.MarketHours);

  var ENDPOINT = "https://live.visionuniverse.de/quote";
  var POLL_MS = 60000;
  var FRESH_MS = 15 * 60000;            /* aelter: kein Etikett "laufend", nur der Stand */
  var EXTENDED = { PRE_MARKET: 1, AFTER_HOURS: 1, OVERNIGHT: 1 };

  function phaseNow(now, calendar) {
    return MH ? MH.extendedPhaseAt(now, calendar ? { calendar: calendar } : {}) : null;
  }
  function isNum(v) { return typeof v === "number" && isFinite(v); }

  /** Uhrzeit HH:MM in New York zu einem ISO-Zeitpunkt. */
  function nyTime(iso) {
    var d = new Date(iso);
    if (!isFinite(d)) return null;
    try {
      return new Intl.DateTimeFormat("de-DE", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" }).format(d);
    } catch (e) { return null; }
  }

  /** Uhrzeit HH:MM in deutscher Zeit (Europe/Berlin) mit Zonenkuerzel MEZ/MESZ - nur Formatierung (Owner 10.12.2026:
      deutsche Kunden); Handelstag und Phase rechnen weiter in New York. */
  function berlinTime(iso) {
    var d = new Date(iso);
    if (!isFinite(d)) return null;
    try {
      var hm = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(d);
      /* Sommerzeit erkennen ohne Zonennamen (nicht jede Laufzeit kennt "MESZ"): Abstand Berlin - UTC in Stunden. */
      var h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", hourCycle: "h23" }).format(d));
      var diff = ((h - d.getUTCHours()) % 24 + 24) % 24;
      return { time: hm, zone: diff === 2 ? "MESZ" : "MEZ", text: hm + " Uhr " + (diff === 2 ? "MESZ" : "MEZ") };
    } catch (e) { return null; }
  }

  /**
   * Anzeigezustand aus Antwort, Phase und Bezugskurs (letzter Schluss).
   * @returns {null|object} {phase, label, price, changePct, at, timeNy, timeDe, fresh, source}
   */
  /* Bezug fuer die Prozentangabe: nur der Schluss der passenden Sitzung. Nachboerse: Schluss desselben Tages;
     Vorboerse und Nachthandel: der Schluss, den der Anbieter selbst als Vortag nennt (prevDate). Passt das Datum
     der veroeffentlichten Reihe nicht (Abendlauf noch nicht durch), bleibt die Prozentangabe leer statt falsch. */
  function bezug(item, referenz, calendar) {
    if (!referenz || typeof referenz !== "object" || !isNum(referenz.price) || referenz.price <= 0 || typeof referenz.date !== "string") return null;
    var soll = null;
    if (item.phase === "AFTER_HOURS") { var ph = phaseNow(Date.parse(item.at), calendar); soll = ph && ph.sessionDate; }
    else soll = typeof item.prevDate === "string" ? item.prevDate.slice(0, 10) : null;
    return soll && referenz.date.slice(0, 10) === soll ? referenz.price : null;
  }

  function view(item, phase, referenz, now, calendar) {
    if (!item || !isNum(item.price) || !phase || !EXTENDED[phase.phase]) return null;
    var at = Date.parse(item.at);
    if (!isFinite(at)) return null;
    var alter = (now || Date.now()) - at;
    /* Nur ein Stand AUS einer erweiterten Phase wird gezeigt, mit seinem eigenen Etikett (Nachboerse 19:58 bleibt
       "Nachbörslich", auch wenn schon Nachthandel ist). Ein Stand aus der Hauptsitzung ist der Schluss - der steht schon da. */
    var p = item.phase && EXTENDED[item.phase] ? item.phase : null;
    if (!p) return null;
    return {
      phase: p,
      label: (MH && MH.EXTENDED_LABELS[p]) || p,
      price: item.price,
      changePct: (function (r) { return isNum(r) ? (item.price / r - 1) * 100 : null; })(bezug(item, referenz, calendar)),
      at: item.at,
      timeNy: nyTime(item.at),
      timeDe: (function (b) { return b ? b.text : null; })(berlinTime(item.at)),
      fresh: alter >= -60000 && alter <= FRESH_MS,
      source: item.source || null
    };
  }

  /**
   * Beobachtet einen Titel. cb(view|null) bei jeder Aenderung.
   * opts: {calendar, reference: () => {price, date}|null, isAlive: () => bool, fetchImpl, now, timers, endpoint}
   * @returns {function} stop
   */
  /* Der Worker beantwortet nur diese Herkuenfte (worker/src/index.mjs ORIGINS);
     von anderswo (Vorschau, lokale QA) wuerde der Abruf nur an CORS scheitern. */
  var ORIGINS = ["https://research.visionuniverse.de", "https://visionuniverse.de", "https://www.visionuniverse.de"];
  function herkunftFreigegeben() {
    try { return !!(global.location && ORIGINS.indexOf(global.location.origin) !== -1); } catch (e) { return false; }
  }

  function watch(symbol, cb, opts) {
    opts = opts || {};
    var f = opts.fetchImpl || (typeof fetch === "function" && herkunftFreigegeben() ? fetch.bind(global) : null);
    // Eigene Huellen: WebKit verlangt setTimeout mit window als this.
    var timers = opts.timers || {
      setTimeout: function (fn, ms) { return setTimeout(fn, ms); },
      clearTimeout: function (id) { clearTimeout(id); }
    };
    var uhr = opts.now || function () { return Date.now(); };
    var lebt = opts.isAlive || function () { return true; };
    var aus = false, timer = null, letzte = null;
    var sym = String(symbol || "").toUpperCase();
    if (!f || !/^[A-Z][A-Z0-9.\-]{0,9}$/.test(sym)) return function () {};

    function melde(v) {
      var key = v ? [v.phase, v.price, v.at, v.fresh].join("|") : "";
      if (key === letzte) return;
      letzte = key;
      try { cb(v); } catch (e) { /* Anzeige darf den Takt nicht beenden */ }
    }
    function plane() { if (!aus) timer = timers.setTimeout(runde, POLL_MS); }
    function runde() {
      if (aus) return;
      if (!lebt()) { stop(); return; }
      var ph = phaseNow(uhr(), opts.calendar);
      if (!ph || !EXTENDED[ph.phase]) { melde(null); plane(); return; }
      if (typeof document !== "undefined" && document.hidden) { plane(); return; }
      f((opts.endpoint || ENDPOINT) + "?symbols=" + encodeURIComponent(sym), { credentials: "omit" })
        .then(function (r) { return r && r.ok ? r.json() : null; })
        .then(function (d) {
          if (aus) return;
          var item = d && d.schemaVersion === "vu-extended-quote-1.0.0" && Array.isArray(d.items)
            ? d.items.filter(function (x) { return x && x.symbol === sym; })[0] : null;
          melde(item ? view(item, ph, opts.reference ? opts.reference() : null, uhr(), opts.calendar) : null);
        }, function () { /* Netzfehler: Anzeige bleibt beim letzten Stand */ })
        .then(plane, plane);
    }
    function stop() { aus = true; if (timer) timers.clearTimeout(timer); }
    /* Erster Takt erst nach dem laufenden Aufbau: der Aufrufer haengt seinen Knoten oft danach ein. */
    timer = timers.setTimeout(runde, 0);
    return stop;
  }

  /* ------------------------------------------------------------------
     Verlauf ausserhalb der Hauptsitzung (Owner-Auftrag 10.12.2026, Schritt 3):
     GET /quote/bars?symbol=<T> (worker/src/extended-bars.mjs) liefert 5-Minuten-
     Punkte seit dem letzten Schluss der Hauptsitzung (Nachboerse, Nachthandel,
     Vorboerse). Die Seite zeichnet sie als eigenen, gestrichelten Teil unter dem
     1T-Chart. NUR ANZEIGE (ADR-002): nie in Reihen, Schluesse, Renditen, Scores.
     ------------------------------------------------------------------ */
  var BARS_ENDPOINT = "https://live.visionuniverse.de/quote/bars";

  /**
   * Anzeigezustand des Verlaufs. referenz {price, date} zaehlt nur, wenn date der Sitzung entspricht,
   * nach deren Schluss der Verlauf beginnt (afterSession) - sonst keine Prozentangabe.
   * @returns {null|{points:Array<{t:string,v:number,phase:string}>, segments:Array<{phase:string,label:string,index:number}>,
   *   last:number, changePct:number|null, base:number|null, fromDe:string|null, toDe:string|null, afterSession:string}}
   */
  function barsView(d, referenz) {
    if (!d || d.schemaVersion !== "vu-extended-bars-1.0.0" || d.usage !== "DISPLAY_ONLY" || !Array.isArray(d.points)) return null;
    var pts = d.points.filter(function (p) { return Array.isArray(p) && isNum(p[1]) && isFinite(Date.parse(p[0])) && EXTENDED[p[2]]; })
      .map(function (p) { return { t: p[0], v: p[1], phase: p[2] }; });
    if (pts.length < 2) return null;
    var segments = [];
    pts.forEach(function (p, i) {
      if (!i || pts[i - 1].phase !== p.phase) segments.push({ phase: p.phase, label: (MH && MH.EXTENDED_LABELS[p.phase]) || p.phase, index: i });
    });
    var base = referenz && isNum(referenz.price) && referenz.price > 0 && typeof referenz.date === "string" &&
      d.afterSession && referenz.date.slice(0, 10) === d.afterSession ? referenz.price : null;
    var last = pts[pts.length - 1].v, von = berlinTime(pts[0].t), bis = berlinTime(pts[pts.length - 1].t);
    return { points: pts, segments: segments, last: last, base: base, changePct: base ? (last / base - 1) * 100 : null,
      fromDe: von ? von.time : null, toDe: bis ? bis.text : null, afterSession: d.afterSession || null };
  }

  /** Einmal abrufen; Promise auf die Antwort oder null (fremde Herkunft, Netzfehler). */
  function loadBars(symbol, opts) {
    opts = opts || {};
    var f = opts.fetchImpl || (typeof fetch === "function" && herkunftFreigegeben() ? fetch.bind(global) : null);
    var sym = String(symbol || "").toUpperCase();
    if (!f || !/^[A-Z][A-Z0-9.\-]{0,9}$/.test(sym)) return Promise.resolve(null);
    return f((opts.endpoint || BARS_ENDPOINT) + "?symbol=" + encodeURIComponent(sym), { credentials: "omit" })
      .then(function (r) { return r && r.ok ? r.json() : null; })
      .then(function (d) { return d && d.symbol === sym ? d : null; }, function () { return null; });
  }

  /** Aktuelle Phase ausserhalb der Hauptsitzung? (fuer den Takt der Aufrufer) */
  function isExtendedNow(now, calendar) { var ph = phaseNow(now || Date.now(), calendar); return !!(ph && EXTENDED[ph.phase]); }

  /* ------------------------------------------------------------------
     Der gemeinsame Anzeigeteil "Vor-/Nachbörse, Nachthandel" (Owner 10.12.2026: in JEDER 1T-Ansicht): eine eigene,
     gestrichelt umrandete Flaeche DIREKT NACH einem Anker (dem 1T-Chart), nie im Chart. Genutzt von Aktienseite
     (assets/vu-stock-sheet.js), Discover (discover/ui/detail.js), Technical und Supertrader. Abfrage hoechstens
     einmal je Minute, nur ausserhalb der Hauptsitzung, nur bei sichtbarem Tab; endet, wenn der Anker verschwindet.
     ------------------------------------------------------------------ */
  var EXT_POLL_MS = 60000, STIL_ID = "vu-ext-stil";
  var STIL = ".vu-ext{margin:10px 0 0;padding:10px 12px 8px;border:1px dashed var(--vu-ext-rand,rgba(128,128,128,.45));border-radius:14px;color:inherit}" +
    ".vu-ext-head{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;justify-content:space-between;font-size:12px;opacity:.95}" +
    ".vu-ext-head b{font-weight:800}.vu-ext-head span{font-variant-numeric:tabular-nums;font-weight:700;opacity:.8}" +
    ".vu-ext-head i{font-style:normal}.vu-ext-up{color:var(--vu-ext-up,#8fbf1f)}" +
    ".vu-ext svg{display:block;max-width:100%;height:auto;margin-top:6px;overflow:visible}" +
    ".vu-ext-line{fill:none;stroke:currentColor;opacity:.75;stroke-width:2;stroke-dasharray:5 4;stroke-linejoin:round;stroke-linecap:round}" +
    ".vu-ext-base{stroke:currentColor;opacity:.3;stroke-width:1;stroke-dasharray:2 4}.vu-ext-sep{stroke:currentColor;opacity:.25;stroke-width:1}" +
    ".vu-ext-seg{fill:currentColor;opacity:.7;font:700 10.5px/1 Inter,-apple-system,sans-serif}" +
    ".vu-ext-note{margin:6px 0 0;font-size:10.5px;line-height:1.35;opacity:.7}";
  function stil(doc) {
    if (doc.getElementById(STIL_ID)) return;
    var st = doc.createElement("style"); st.id = STIL_ID; st.textContent = STIL; (doc.head || doc.documentElement).appendChild(st);
  }
  function escHtml(x) { return String(x == null ? "" : x).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function zahlDe(v, d) { return v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function geldDe(v, cur) { var z = { USD: "$", EUR: "€" }[cur || "USD"] || cur || "$"; return zahlDe(v, Math.abs(v) >= 1000 ? 0 : 2) + " " + z; }
  function prozentDe(v) { return (v > 0 ? "+" : v < 0 ? "−" : "") + zahlDe(Math.abs(v), 2) + " %"; }

  /** SVG-Markup und Kopf des Teils aus barsView(). width in px. */
  function partHtml(v, width, cur) {
    var W = Math.max(260, Math.round(width || 600)), H = 96, pt = 8, pb = 22;
    var vals = v.points.map(function (p) { return p.v; }).concat(v.base ? [v.base] : []);
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), span = hi - lo || hi * 0.002 || 1;
    var t0 = Date.parse(v.points[0].t), ts = Math.max(1, Date.parse(v.points[v.points.length - 1].t) - t0);
    var X = function (t) { return 2 + (Date.parse(t) - t0) / ts * (W - 4); }, Y = function (x) { return pt + (hi - x) / span * (H - pt - pb); };
    var d = v.points.map(function (p, i) { return (i ? "L" : "M") + X(p.t).toFixed(1) + " " + Y(p.v).toFixed(1); }).join(" ");
    var marks = v.segments.map(function (sg, i) {
      var x = X(v.points[sg.index].t), anchor = i === 0 ? "start" : x > W - 70 ? "end" : "start";
      return (i ? '<line class="vu-ext-sep" x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + pt + '" y2="' + (H - pb) + '"/>' : "") +
        '<text class="vu-ext-seg" x="' + (i ? x + 3 : x).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + anchor + '">' + escHtml(sg.label) + "</text>";
    }).join("");
    var basis = v.base ? '<line class="vu-ext-base" x1="0" x2="' + W + '" y1="' + Y(v.base).toFixed(1) + '" y2="' + Y(v.base).toFixed(1) + '"/>' : "";
    var cls = v.changePct == null ? "" : v.changePct > 0 ? "vu-ext-up" : "";
    var zeit = (v.fromDe || "") + "–" + (v.toDe || "");
    return '<div class="vu-ext-head"><b>Vor-/Nachbörse, Nachthandel</b><span>' + escHtml(geldDe(v.last, cur)) +
      (v.changePct != null ? ' <i class="' + cls + '">' + escHtml(prozentDe(v.changePct)) + "</i>" : "") + " · " + escHtml(zeit) + "</span></div>" +
      '<svg viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Kursverlauf außerhalb der Hauptsitzung ' + escHtml(zeit) + ', nur zur Anzeige">' +
      basis + '<path class="vu-ext-line" d="' + d + '"/>' + marks + "</svg>" +
      '<p class="vu-ext-note">Kurse aus dem 24-Stunden-Handel (Tiingo, konsolidiert), nur zur Anzeige. Der Chart darüber, Kurs und Tagesveränderung beruhen auf der Hauptsitzung.' +
      (v.base ? "" : " Ohne Prozentangabe: Der passende Schlusskurs ist noch nicht veröffentlicht.") + "</p>";
  }

  /**
   * Teil nach `anchor` einhaengen. opts: {reference: () => {price,date}|null, className, currency, width: () => px}.
   * @returns {{show:function(boolean), dispose:function, el:Element}|null}
   */
  function mountPart(anchor, symbol, opts) {
    opts = opts || {};
    var doc = anchor && anchor.ownerDocument;
    if (!doc || !anchor.parentNode || !herkunftFreigegeben() && !opts.fetchImpl) return null;
    stil(doc);
    var box = doc.createElement("div");
    box.className = "vu-ext" + (opts.className ? " " + opts.className : ""); box.hidden = true;
    box.setAttribute("data-vu-extended", String(symbol || "").toUpperCase());
    anchor.parentNode.insertBefore(box, anchor.nextSibling);
    var an = false, timer = null, aus = false, war = false, verpasst = 0;
    function draw(v) {
      if (!v) { box.hidden = true; box.innerHTML = ""; return; }
      var w = opts.width ? opts.width() : (anchor.clientWidth || 600) - 24;
      box.innerHTML = partHtml(v, w, opts.currency);
      box.hidden = !an;
    }
    function runde() {
      timer = null;
      if (aus || !an) return;
      /* Der Aufrufer haengt seinen Chart oft erst nach dem Aufbau ein: erst nach dem ersten Anhaengen zaehlt ein Abhaengen als Ende. */
      if (!box.isConnected || !anchor.isConnected) {
        if (war || ++verpasst > 3) { stop(); return; }
        timer = setTimeout(runde, 500); return;
      }
      war = true;
      if (!doc.hidden) loadBars(symbol, opts).then(function (d) { if (!aus) draw(barsView(d, opts.reference ? opts.reference() : null)); });
      if (isExtendedNow()) timer = setTimeout(runde, EXT_POLL_MS);
    }
    function stop() { aus = true; if (timer) clearTimeout(timer); timer = null; if (box.parentNode) box.parentNode.removeChild(box); }
    return {
      el: box,
      show: function (on) {
        an = !!on;
        if (!an) { box.hidden = true; if (timer) clearTimeout(timer); timer = null; return; }
        if (box.innerHTML) box.hidden = false;
        if (!timer) timer = setTimeout(runde, 0);
      },
      dispose: stop
    };
  }

  var api = { ENDPOINT: ENDPOINT, BARS_ENDPOINT: BARS_ENDPOINT, barsView: barsView, loadBars: loadBars, isExtendedNow: isExtendedNow,
    partHtml: partHtml, mountPart: mountPart, POLL_MS: POLL_MS, FRESH_MS: FRESH_MS, view: view, watch: watch, nyTime: nyTime, berlinTime: berlinTime };
  if (isNode) module.exports = api;
  else global.VUExtendedQuote = api;
})(typeof window !== "undefined" ? window : globalThis);
