/* =========================================================================
   VISION UNIVERSE QUANT — app/chart.js                   (quant-chart-1.5.0)

   EIN CHART. ALLE ZEITRAEUME. DERSELBE WIE IN DISCOVER.

   VU3 (quant-chart-1.2.0): gezeichnet wird mit dem gemeinsamen Kurschart
   assets/vu-chart.js (VUChart.render) - ohne Rahmen, ohne zweiten Kurs
   ueber dem Bild. Datenquellen und Zeitraeume unten sind unveraendert.

   Vorher zeigte die Aktienseite oben einen Chart, der fuer 1T "nicht
   verfuegbar" sagte, und weiter unten einen zweiten Tagesverlauf. Zwei
   Charts derselben Aktie mit zwei Aussagen ueber dieselben Daten.

   Jetzt gibt es genau einen Chart. Er zeichnet mit den Komponenten, die
   Discover in Produktion benutzt - unveraendert und nur gelesen:

     VUDiscover.MicroChart.renderRange     Zeitraum-Chart (Tagesschluss)
     VUDiscover.MicroChart.renderIntraday  Tagesverlauf (5-Minuten-Kurse)
     VUDiscover.LiveHub.subscribe          veroeffentlichter Tagesverlauf (Snapshot)
     VULiveRelayClient                     Live-Strom, nur bestaetigte Trades
     VURealtime.SourceState.bestimme       Etikett und Fussnote des Tages

   1T nimmt den veroeffentlichten Intraday-Snapshot; ist die Boerse offen
   und der Live-Strom verfuegbar, schreibt jeder neue Kurs DENSELBEN Chart
   fort. Kein zweiter Chart, kein zweiter Weg.

   Den Live-Kurs liefert Quants eigener Relay-Client (chartMovement
   TRADE_EVENTS_ONLY), nicht der Strom des Discover-Hubs: der Hub uebernimmt
   jeden Preis einer Nachricht, auch ein Kursangebot (QUOTE). Gemessen am
   01.10.2026 bei offenem Handelstag: ein QUOTE setzte den Kurs im Kopf von
   354,67 $ auf 9.999,00 $. Den Kurs bewegt nur ein bestaetigter Trade.

   5T: aufbewahrt werden nur zwei Intraday-Sitzungen - fuenf Tage
   5-Minuten-Kurse gibt es nicht. 5T zeigt deshalb die Tagesschlusskurse
   der letzten Handelstage und sagt das in der Bildunterschrift.

   Historische Zeitraeume: die kanonische, splitbereinigte Tagesreihe der
   Product Services (Return Contract: SPLIT_ADJUSTED_PRICE). Fuer 3J, 5J,
   10J und Max wird, wo vorhanden, die lange Wochenreihe vorangestellt.

   Ein Zeitraum gilt nur, wenn die Reihe ihn abdeckt (VUCore.ChartHistory,
   dieselbe 95-%-Regel wie Discover). Vorher reichte "zwei Punkte im
   Fenster": 3J lud nur die 1-Jahres-Tagesreihe, und PLTR zeigte am
   13.10.2026 "+22,75 % in 3 Jahren" ueber 16.09.2025 - 12.10.2026 statt
   rund +1.104 % ueber drei Jahre. Ein Zeitraum, den die Reihe nicht
   abdeckt, wird abgeschaltet und nennt keine Rendite; waehrend die lange
   Reihe laedt, steht nicht die kurze unter dem langen Etikett.
   ========================================================================= */
(function (global) {
  "use strict";

  var VERSION = "quant-chart-1.5.0";
  /* Reihenfolge und Beschriftung nach dem Chartstandard (core/chart-standard.js,
     docs/charts/CHART_STANDARD.md): Hauptleiste 1T 1W 1M 1J 5J MAX, die weiteren
     Zeitraeume dieser Welt dahinter. Die Beschriftung IST die kanonische Kennung;
     die Kennungen (id) bleiben. */
  var RANGES = [
    { id: "1D", label: "1T", word: "heute" },
    { id: "5D", label: "1W", days: 7, word: "in 1 Woche" },
    { id: "1M", label: "1M", days: 31, word: "in 1 Monat" },
    { id: "6M", label: "6M", days: 183, word: "in 6 Monaten" },
    { id: "1Y", label: "1J", days: 366, word: "in 1 Jahr" },
    { id: "3Y", label: "3J", days: 1096, word: "in 3 Jahren", long: true },
    { id: "5Y", label: "5J", days: 1827, word: "in 5 Jahren", long: true },
    { id: "MAX", label: "MAX", all: true, word: "seit Beginn der Reihe", long: true },
    { id: "3M", label: "3M", days: 92, word: "in 3 Monaten" },
    { id: "YTD", label: "YTD", ytd: true, word: "seit Jahresbeginn" },
    { id: "10Y", label: "10J", days: 3653, word: "in 10 Jahren", long: true }
  ];
  /* Gemerkte Wahl des Nutzers, ein Schluessel fuer alle Welten (core/chart-history.js#rangeKey,
     derselbe wie ChartStandard.RANGE_KEY). Sie wird gelesen, bevor der Chartstandard nachgeladen
     ist; die Beschriftung ist die kanonische Kennung, daher keine eigene Uebersetzung. */
  function memo(v) {
    try { var H = global.VUCore.ChartHistory, k = H.rangeKey; if (v) global.localStorage.setItem(k, v); else v = global.localStorage.getItem(k); } catch (e) { return null; }
    return RANGES.filter(function (r) { return r.label === v || r.label === String(v).toUpperCase(); })[0] || null;
  }
  /* Anzeigewaehrung (Vorgabe USD) ueber den Chartstandard und die FX-Schicht. Im Release
     bringt EIN Paket beides (globalThis.VUFxPack, scripts/vu2/build-release.mjs), sonst
     laedt der Chartstandard die Schicht selbst. Ohne Schicht bleibt die Boersenwaehrung. */
  var displayReady = null;
  function display() {
    if (displayReady) return displayReady;
    var doc = global.document, std = function () { return global.VUCore && global.VUCore.ChartStandard; };
    if (!doc || !doc.head) return Promise.resolve(null); /* ohne Browser (Tests): Boersenwaehrung */
    displayReady = new Promise(function (ok) {
      if (std()) return ok();
      var s = doc.createElement("script"); s.src = global.VUFxPack || "/core/chart-standard.js"; s.onload = s.onerror = ok; doc.head.appendChild(s);
    }).then(function () { var CS = std(); return CS ? CS.ensureDisplay().then(function () { return CS; }) : null; }).catch(function () { return null; });
    return displayReady;
  }

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  /* Eigenes el(): der Chart haengt weder an der Quant-Shell noch an QX, damit jede Welt (Technical, Discover) ihn laden kann. */
  function el(tag, attrs, kids) {
    var node = global.document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k.slice(0, 2) === "on" && typeof v === "function") node.addEventListener(k.slice(2), v);
      else if (k === "dataset") Object.keys(v).forEach(function (d) { node.dataset[d] = v[d]; });
      else node.setAttribute(k, v === true ? "" : String(v));
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) node.append(c); });
    return node;
  }
  /* Geld: in Quant der zentrale Formatierer (X.money -> VUFx.Format); ohne ihn (Technical, Discover) der des gemeinsamen Charts. */
  function showPrice(v, cur) { return global.QX && global.QX.money ? global.QX.money(v, cur) : global.VUChart && global.VUChart.money ? global.VUChart.money(v, cur) : v.toFixed(2) + " " + (cur || ""); }
  /* Geld wird an EINER Stelle formatiert: QX.money -> VUFx.Format. */
  function signedPct(v) {
    if (!isNum(v)) return "";
    return (v > 0 ? "+" : v < 0 ? "−" : "±") + Math.abs(v).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " %";
  }
  function dateDe(iso) {
    if (!iso) return "";
    var p = String(iso).slice(0, 10).split("-");
    return p.length === 3 ? p[2] + "." + p[1] + "." + p[0] : iso;
  }
  function minusDays(iso, days) {
    var d = new Date(String(iso).slice(0, 10) + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() - days);
    return d.toISOString().slice(0, 10);
  }
  function slice(points, r) {
    if (!points.length) return [];
    var to = points[points.length - 1][0];
    if (r.all) return points.slice();
    var from = r.ytd ? to.slice(0, 4) + "-01-01" : minusDays(to, r.days);
    return points.filter(function (p) { return p[0] >= from && p[0] <= to; });
  }
  /* Deckt die Reihe den ganzen Zeitraum ab? Fuer die gemeinsamen Zeitraeume
     entscheidet VUCore.ChartHistory (Discover nutzt dieselbe Regel); 5T und
     YTD kennt sie nicht und bekommen dieselbe 95-%-Spanne. Max ist die
     Reihe selbst. */
  function spanDays(points) {
    return (Date.parse(points[points.length - 1][0]) - Date.parse(points[0][0])) / 86400000;
  }
  function covered(points, r) {
    if (!points || points.length < 2) return false;
    if (r.all) return true;
    var CH = global.VUCore && global.VUCore.ChartHistory;
    if (CH && CH.days && Object.prototype.hasOwnProperty.call(CH.days, r.id)) return CH.available(points, r.id);
    var to = points[points.length - 1][0];
    var need = r.ytd ? (Date.parse(to) - Date.parse(to.slice(0, 4) + "-01-01")) / 86400000 : r.days;
    return spanDays(points) >= need * 0.95;
  }
  function ortszeit(ms, zone) {
    try {
      var t = new Date(ms).toLocaleTimeString("de-DE", { timeZone: zone || "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false });
      return /^\d\d:\d\d$/.test(t) ? t : null;
    } catch (e) { return null; }
  }
  /* Dieselbe Regel wie discover/ui/detail.js mitLaufendemKurs: der letzte
     Punkt wird ersetzt oder ein neuer angehaengt - nichts interpoliert. */
  function withLive(p, live, today) {
    var snap = p && p.snapshot;
    if (!snap || !live || !live.fresh || !isNum(live.price) || snap.regularComplete) return snap;
    /* Ein Snapshot vom Vortag bekommt keinen Kurs von heute angehaengt: den Tag fuehrt dann der Strom (core/chart-standard.js#intradayView). */
    if (today && snap.sessionDate && snap.sessionDate < today) return snap;
    var zeit = ortszeit(live.at, snap.timezone);
    if (!zeit) return snap;
    var pts = (snap.points || []).slice(), last = pts.length ? pts[pts.length - 1] : null;
    if (last && String(last[0]) > zeit) return snap;
    if (last && String(last[0]) === zeit) pts[pts.length - 1] = [zeit, live.price]; else pts.push([zeit, live.price]);
    var copy = {};
    Object.keys(snap).forEach(function (k) { copy[k] = snap[k]; });
    copy.points = pts; copy.asOf = live.at; copy.asOfLocal = zeit; copy.streaming = true;
    return copy;
  }

  /* Vortagesschluss aus der Tagesreihe, sobald sie die Sitzung enthaelt
     (Splits dieser Sitzung sind dann eingerechnet). Der Snapshot haelt den
     Wert beim Abholen fest; ein spaeter veroeffentlichter Split machte ihn
     falsch (BGM 01.10.2026: +3.928 %). Dieselbe Regel wie
     discover/ui/detail.js#vortagAusReihe (ADR-002). */
  function vortagAusReihe(snap, punkte) {
    if (!snap || !snap.sessionDate || !punkte || !punkte.length) return snap;
    /* Verlauf aus dem Strom: die Tagesreihe endet am Vortag - genau der Vortagesschluss (hoechstens ein langes Wochenende zurueck). */
    var vortagGenuegt = snap.fromStream && punkte[punkte.length - 1][0] < snap.sessionDate &&
      (Date.parse(snap.sessionDate) - Date.parse(punkte[punkte.length - 1][0])) / 86400000 <= 4;
    if (punkte[punkte.length - 1][0] < snap.sessionDate && !vortagGenuegt) return snap;
    var vor = null;
    for (var i = 0; i < punkte.length && punkte[i][0] < snap.sessionDate; i++) vor = punkte[i][1];
    if (!isNum(vor) || !(vor > 0) || vor === snap.previousClose) return snap;
    var kopie = {};
    Object.keys(snap).forEach(function (k) { kopie[k] = snap[k]; });
    kopie.previousClose = vor;
    kopie.previousCloseSource = "DAILY_SERIES";
    return kopie;
  }

  /**
   * @param {object} o {ticker, eod:[[date,close]], currency, adjusted, splitEvents,
   *                    longPath, loadJSON, onPrice(fn), zoom, fx, overview}
   *   fx: false zeigt immer die Boersenwaehrung und blendet den Waehrungsumschalter aus (nur Technical, Owner 18.11.2026).
   *   fixedCurrency: true (europaeische Aktie, Owner 22.12.2026: „Europa wird in EUR gezeigt, der USD-Schalter laesst
   *   Europa in EUR.“): die Reihe kommt schon in o.currency (EUR) und wird nie in die Anzeigewaehrung umgerechnet;
   *   o.nativeCurrency nennt die Boersenwaehrung, aus der sie umgerechnet wurde (fuer die Zeile unter dem Chart).
   *   zoom: true schaltet Fingerzoom ein (nur Technical, Owner 18.11.2026): zwei Finger zoomen, ein Finger verschiebt
   *   den gezoomten Ausschnitt, Doppeltipp und „Zurücksetzen“ zeigen wieder den ganzen Zeitraum; Knöpfe − und +,
   *   am Rechner Trackpad-Zoom (Strg + Rad). Der Ausschnitt wird neu gezeichnet (Reihe, Skala und Ebenen scharf),
   *   die Reihe selbst bleibt unverändert. Ohne zoom verhält sich der Chart wie bisher.
   */
  function create(o) {
    var MC = global.VUDiscover && global.VUDiscover.MicroChart;
    var Hub = global.VUDiscover && global.VUDiscover.LiveHub;
    var SS = global.VURealtime && global.VURealtime.SourceState;
    var eod = (o.eod || []).filter(function (p) { return p && typeof p[0] === "string" && isNum(p[1]); });
    var st = { std: null, cs: null, cur: o.currency || "USD", range: null, intraday: null, long: null, longLoading: false, longPromise: null, longDone: false, longFailed: false, touched: false, disposed: false, unsub: null, relay: null, trade: null, stream: null };

    /* VU3 (docs/design/VU3_UI_SYSTEM.md, Kurschart): das Bild zeichnet
       assets/vu-chart.js (VUChart.render) - dieselbe Linie, Startlinie,
       Kursachse und Fingerspur wie der gemeinsame Kurschart, ohne Rahmen,
       ohne Flaeche, ohne Gitter. Datenquellen, Zeitraeume und ihre Regeln
       bleiben die dieser Datei. Ueber dem Bild steht KEIN zweiter Kurs:
       der Kurs steht einmal im Kopf der Seite. Hier stehen nur die
       Veraenderung im Zeitraum und ihr Zeitbezug; der Kurs an einer Stelle
       erscheint beim Tippen in der Fingerspur (qc-price). */
    var headPrice = el("div", { class: "vu-chart-tip qc-price", "aria-hidden": "true" });
    headPrice.hidden = true;
    var headDelta = el("b", { class: "num qc-delta" });
    var headWord = el("span", { class: "qc-word" });
    var headMeta = el("span", { class: "qc-meta" });
    var headNode = el("p", { class: "qc-head" }, [headDelta, headWord, headMeta]);
    var plot = el("div", { class: "qc-plot", "aria-live": "off" });
    var box = el("div", { class: "vu-chart vu-chart--bleed qc-box" }, [plot]);
    var zoomBar = null, zoomReset = null;
    if (o.zoom) {
      zoomReset = el("button", { type: "button", class: "qc-zoom-btn qc-zoom-reset", text: "Zurücksetzen", "aria-label": "Ganzen Zeitraum zeigen", onclick: function () { st.zoom = null; zoomRedraw(); } });
      zoomBar = el("div", { class: "qc-zoom", role: "group", "aria-label": "Zoom" }, [
        el("button", { type: "button", class: "qc-zoom-btn", text: "−", "aria-label": "Herauszoomen", onclick: function () { zoomBy(0.66, 0.5); } }),
        el("button", { type: "button", class: "qc-zoom-btn", text: "+", "aria-label": "Hineinzoomen", onclick: function () { zoomBy(1.5, 0.5); } }), zoomReset,
        el("span", { class: "qc-zoom-hint", text: "Mit zwei Fingern zoomen" })]);
    }
    var bar = el("div", { class: "vu-ranges qc-ranges", role: "group", "aria-label": "Zeitraum des Charts", tabindex: "0" }); /* scrollbar auf schmalen Schirmen */
    var note = el("p", { class: "qc-note" });
    var ext = el("div", { class: "qc-ext", hidden: "" }); /* Vor-/Nach-/Nachtboerse: eigene Anzeige, siehe drawExtended */
    /* Anzeigewaehrung waehlen: der vorhandene Umschalter der FX-Schicht (VUFx.Switch, wie in Discover). */
    var fxHost = el("p", { class: "qc-fx" });
    var node = el("section", { class: "qc-chart", "aria-label": "Kursverlauf " + o.ticker }, [
      el("h2", { class: "qx-sr", text: "Kursverlauf" }), headNode, box, ext, zoomBar, bar,
      el("details", { class: "vu-more qc-about" }, [el("summary", { text: "Über diesen Chart" }), el("div", { class: "vu-more-body qv-more-body" }, [fxHost, note])])
    ]);

    /* Hauptleiste fest 1T 1W 1M 6M 1J 3J 5J Max (assets/vu-chart.js, Chartstandard, Owner 18.11.2026); 3M, YTD, 10J hinter "Mehr". */
    var PRIMARY_IDS = ["1D", "5D", "1M", "6M", "1Y", "3Y", "5Y", "MAX"], buttons = {}, moreBtn = null, extraBtns = [];
    function showMore(open) { if (moreBtn) moreBtn.setAttribute("aria-expanded", String(open)); extraBtns.forEach(function (b) { b.hidden = !open; }); }
    function rangeButton(r, primary) {
      var b = el("button", { type: "button", class: "qc-range" + (primary ? "" : " qc-range-extra"), text: r.id === "MAX" ? "Max" : r.label, "aria-pressed": "false",
        dataset: { range: r.id }, onclick: function () { st.touched = true; st.zoom = null; memo(r.label); draw(r.id); } });
      if (!primary) { b.hidden = true; extraBtns.push(b); }
      buttons[r.id] = b; bar.append(b);
    }
    RANGES.forEach(function (r) { if (PRIMARY_IDS.indexOf(r.id) >= 0) rangeButton(r, true); });
    moreBtn = el("button", { type: "button", class: "qc-range qc-range-more", text: "Mehr", "aria-expanded": "false", onclick: function () { showMore(moreBtn.getAttribute("aria-expanded") !== "true"); } });
    bar.append(moreBtn);
    RANGES.forEach(function (r) { if (PRIMARY_IDS.indexOf(r.id) < 0) rangeButton(r, false); });

    function available(id) {
      if (id === "1D") {
        if (!(st.intraday && st.intraday.snapshot && Array.isArray(st.intraday.snapshot.points))) return false;
        var v = view(withLive(st.intraday, st.trade, heute()));
        return v ? v.available : st.intraday.snapshot.points.length >= 2;
      }
      var r = RANGES.filter(function (x) { return x.id === id; })[0];
      var pts = source(r);
      return slice(pts, r).length >= 2 && covered(pts, r);
    }
    /* Deckt die Tagesreihe den Zeitraum schon ab (die Golden-Titel haben
       Tageskurse seit 2015), bleibt es bei Tageskursen - die zusammengesetzte
       lange Reihe ist Wochenraster. Sonst, und fuer Max immer, die lange. */
    function needsLong(r) { return !!r.long && (r.all || !covered(eod, r)); }
    function source(r) { return needsLong(r) && st.long ? st.long : eod; }
    /* Die lange Reihe ist angekuendigt, aber noch nicht geladen: der Knopf
       bleibt bedienbar, bis sie da ist oder ihr Laden scheitert. */
    function longPending(r) { return !!(needsLong(r) && !st.long && o.longPath && o.loadJSON && !st.longDone && !st.longFailed); }
    function syncButtons() {
      if (moreBtn && PRIMARY_IDS.indexOf(st.range) < 0 && st.range && moreBtn.getAttribute("aria-expanded") !== "true") showMore(true);
      RANGES.forEach(function (r) {
        var ok = available(r.id) || longPending(r);
        buttons[r.id].disabled = !ok;
        buttons[r.id].title = ok ? "" : (r.id === "1D" ? "Für diesen Titel liegt kein Tagesverlauf vor." : "Die Kursreihe reicht nicht so weit zurück.");
        buttons[r.id].setAttribute("aria-pressed", r.id === st.range ? "true" : "false");
        buttons[r.id].classList.toggle("is-active", r.id === st.range);
      });
    }
    /* Masse des gemeinsamen Kurscharts: volle Inhaltsbreite; die Hoehe folgt der Bildschirmhoehe (App-Konzept 2, Owner
       14.11.2026: grosse Charts, den Platz nutzen). Die Regel steht einmal in assets/vu-chart.js (VUChart.stockHeight):
       mobil 180 bis 300 px (390x844 -> 300), breit 300 px und auf voller Inhaltsbreite bis 400 px; ohne den Baustein die
       frueheren 180/300 px. Nur Darstellung: Reihe, Zeitraum und Skala bleiben, wie sie sind. */
    var mobile = function () { return global.innerWidth < 760; };
    function realWidth() { return Math.max(280, Math.round(box.getBoundingClientRect().width || node.getBoundingClientRect().width || (mobile() ? global.innerWidth - 24 : 1100))); }
    /* o.overview (nur Technical, Owner 19.12.2026): auf dem Telefon die Desktop-Form statt Hochformat. Gezeichnet wird auf
       der o.overview-fachen Breite und verkleinert angezeigt (ganzer Zeitraum wie am Rechner, Seitenverhaeltnis 0,52);
       nach dem Fingerzoom in voller Schriftgroesse. Ohne Option (Quant, Discover) unveraendert. */
    function scale() { return o.overview > 1 && mobile() && !st.zoom ? o.overview : 1; }
    function width() { return realWidth() * scale(); }
    function shown() { return o.overview > 1 && mobile() ? Math.max(170, Math.round(realWidth() * 0.52)) : null; }
    /* Auf dem Telefon aendert sich innerHeight beim Rollen (Adressleiste faehrt ein und aus) und loest "resize" aus. Die Hoehe
       gilt deshalb je Bildschirmbreite: sie wird erst mit einer neuen Breite (Drehen, anderes Fenster) neu bestimmt. */
    var sized = null;
    /* reserve: die Flaeche vor dem ersten Zeichnen. Der Knoten haengt dann noch nicht im Dokument; auf breiten Schirmen gilt
       bis zum Zeichnen die Grundhoehe, beim Zeichnen die Breite, mit der auch das Bild gerechnet wird (width()). */
    function height(reserve) {
      var VC = global.VUChart, w = global.innerWidth;
      if (shown()) return shown() * scale();
      if (!VC || !VC.stockHeight) return mobile() ? 180 : 300;
      if (!mobile()) return VC.stockHeight(w, global.innerHeight, reserve ? undefined : width());
      if (!sized || sized.w !== w) sized = { w: w, h: VC.stockHeight(w, global.innerHeight) };
      return sized.h;
    }
    /* Die Flaeche bleibt bis zum ersten Zeichnen leer (Tagesverlauf bis zu 3 s). Ohne
       reservierte Hoehe schob das spaetere SVG alles darunter weg (CLS 0,25 auf NVDA). */
    plot.style.minHeight = (shown() || height(true)) + "px";

    /* Zeichnen: der gemeinsame Kurschart (VUChart.render). Fehlt er (Tests
       ohne Browser), zeichnet Discovers Komponente dieselben Punkte. */
    function paint(pts, opt) {
      var VC = global.VUChart, CS = st.std;
      /* Tagesverlauf: alle Punkte und der Vortagesschluss mit dem Kurs der Sitzung. */
      if (CS && !o.fixedCurrency && opt.intraday && opt.snap) {
        var ds = CS.displaySnapshot(opt.snap, o.currency || "USD");
        st.cur = ds.currency;
        if (ds.converted) { pts = pts.map(function (p) { return [p[0], p[1] * ds.rate]; }); opt = Object.assign({}, opt, { base: isNum(opt.base) ? opt.base * ds.rate : opt.base }); }
      }
      if (VC && VC.render) return VC.render(pts, { width: width(), height: height(), base: opt.base, sessionEnd: opt.sessionEnd, label: o.ticker });
      if (!MC) return null;
      if (opt.intraday) return MC.renderIntraday ? MC.renderIntraday(opt.snap, { width: width(), height: height(), axis: true, symbol: o.ticker, label: opt.label }) : null;
      return MC.renderRange(pts, { width: width(), height: height(), symbol: o.ticker, range: opt.range, label: opt.label, grain: opt.grain });
    }
    function place(svg) {
      plot.replaceChildren(svg, headPrice);
      /* Ebenen der Welt (Technical: Zonen, Trendlinie; Quant: Marken) zeichnet der Aufrufer auf dasselbe Bild. */
      if (o.onPaint) { try { o.onPaint(svg, svg.__vuGeometry, st.range, st.cur); } catch (e) { /* eine Ebene stoert den Kurs nicht */ } }
      headPrice.hidden = true;
      var dir = svg.getAttribute && svg.getAttribute("data-direction");
      if (dir) box.dataset.direction = dir; else delete box.dataset.direction;
    }

    /* Fingerspur wie im gemeinsamen Kurschart: Tippen oder Zeigen zeigt Kurs
       und Zeitpunkt an dieser Stelle; die Zeile darueber nennt die
       Veraenderung bis dorthin. Loslassen stellt den Zeitraum wieder her. */
    function scrub(svg, base, fmtWhen) {
      var g = svg && svg.__vuGeometry;
      if (!g || !g.pts || g.pts.length < 2 || !svg.addEventListener) return;
      var ns = "http://www.w3.org/2000/svg";
      var cross = document.createElementNS(ns, "line");
      cross.setAttribute("class", "vu-chart-cross qc-cursor"); cross.setAttribute("y1", 0); cross.setAttribute("y2", g.h - g.padBottom);
      cross.setAttribute("x1", 0); cross.setAttribute("x2", 0); cross.style.display = "none";
      svg.appendChild(cross);
      var resting = { delta: headDelta.textContent, deltaClass: headDelta.className, word: headWord.textContent };
      var on = false;
      function show(evt) {
        var rect = svg.getBoundingClientRect(), x = (evt.clientX - rect.left) * g.w / Math.max(1, rect.width), best = g.pts[0];
        for (var i = 0; i < g.pts.length; i++) if (Math.abs(g.pts[i].x - x) < Math.abs(best.x - x)) best = g.pts[i];
        on = true; node.classList.add("is-scrub");
        cross.setAttribute("x1", best.x.toFixed(1)); cross.setAttribute("x2", best.x.toFixed(1)); cross.style.display = "";
        headPrice.hidden = false;
        headPrice.textContent = showPrice(best.v, st.cur) + " · " + fmtWhen(best.t);
        headPrice.style.left = Math.min(rect.width - 70, Math.max(70, best.x * rect.width / g.w)) + "px";
        var b = isNum(g.base) ? g.base : base;
        var d = isNum(b) && b > 0 ? (best.v / b - 1) * 100 : null;
        headDelta.textContent = arrow(d) + signedPct(d);
        headDelta.className = "num qc-delta " + dirClass(d);
        headWord.textContent = " bis " + fmtWhen(best.t);
      }
      function rest() {
        if (!on) return;
        on = false; node.classList.remove("is-scrub");
        cross.style.display = "none";
        headPrice.hidden = true;
        headDelta.textContent = resting.delta; headDelta.className = resting.deltaClass; headWord.textContent = resting.word;
      }
      svg.addEventListener("pointerdown", function (e) { if (st.gesture || (e.pointerType === "mouse" && e.button !== 0)) return; show(e); });
      svg.addEventListener("pointermove", function (e) { if (st.gesture) { rest(); return; } if (on || e.pointerType === "mouse") show(e); });
      svg.addEventListener("pointerleave", rest);
      svg.addEventListener("pointerup", function (e) { if (e.pointerType !== "mouse") rest(); });
      svg.addEventListener("pointercancel", rest);
    }

    /* Richtung nie nur ueber Farbe: Pfeil plus Vorzeichen. */
    function arrow(d) { return isNum(d) && d > 0 ? "▲ " : isNum(d) && d < 0 ? "▼ " : ""; }
    function dirClass(d) { return d > 0 ? "up vu-up" : d < 0 ? "down vu-down" : ""; }
    /* Owner 18.11.2026: die Pille neben dem Kurs im Seitenkopf folgt dem Zeitraum (o.onRange -> VUStockNavigator.setRange). */
    var LONGN = { "1D": "1 Tag", "5D": "1 Woche", "1M": "1 Monat", "3M": "3 Monate", "6M": "6 Monate", "YTD": "seit Jahresbeginn", "1Y": "1 Jahr", "3Y": "3 Jahre", "5Y": "5 Jahre", "10Y": "10 Jahre", "MAX": "Maximum" };
    function reportRange(delta, sinceIso) {
      if (!o.onRange) return;
      try { o.onRange({ id: st.range, pct: isNum(delta) ? delta : null, label: (LONGN[st.range] || st.range) + (st.range === "1D" ? " · zum Vortag" : sinceIso ? " · seit " + dateDe(sinceIso) : "") }); } catch (e) { /* Kopf der Seite stoert den Chart nicht */ }
    }
    function head(price, delta, word, meta) {
      void price;   /* der Kurs steht im Kopf der Seite, nicht ein zweites Mal ueber dem Chart */
      headDelta.textContent = arrow(delta) + signedPct(delta);
      headDelta.className = "num qc-delta " + dirClass(delta);
      headWord.textContent = word ? " " + word : "";
      headMeta.textContent = meta || "";
    }
    function empty(title, text) {
      plot.replaceChildren(el("div", { class: "vu-chart-empty qc-empty" }, [el("b", { text: title }), text ? el("span", { text: " " + text }) : null]));
      delete box.dataset.direction;
    }

    /* Die 1T-Regel steht in core/chart-standard.js#intradayView (eine Funktion fuer Discover, Quant und Technical). */
    function heute() {
      var res = Hub && Hub.resolution ? Hub.resolution() : null;
      return res && ((res.displaySession && res.displaySession.sessionDate) || res.localDate) || null;
    }
    function view(snap) {
      var CS = st.cs || (global.VUCore && global.VUCore.ChartStandard);
      if (!CS || !CS.intradayView || !snap) return null;
      var day = heute();
      return CS.intradayView(snap, { today: day, stream: st.stream && st.stream.day === day ? st.stream.pts : null });
    }
    /* Anzeigezeit (Owner 10.12.2026): Uhrzeiten in deutscher Zeit (MEZ/MESZ), je Datum ueber core/chart-standard.js#berlinFromNy.
       Nur Darstellung: Handelstag, Sitzung, Relay und Snapshot bleiben New York. Ohne den Standard bleibt die Angabe New York. */
    function stdCS() { return st.cs || (global.VUCore && global.VUCore.ChartStandard); }
    function uhr(day, hm) {
      var CS = stdCS(), t = hm ? String(hm).slice(0, 5) : "", b = CS && CS.berlinFromNy && t ? CS.berlinFromNy(String(day || "").slice(0, 10), t) : null;
      return b ? b.text : (t ? t + " Uhr New York" : "");
    }
    /* Vor-, Nach- und Nachtboerse (Tiingo 24x5): eigene gestrichelte Anzeige unter dem Chart, getrennt von Linie, Kopfkurs und Kennzahlen.
       Quelle ist GET /quote/bars (core/extended-quote.js#loadBars), keine zweite Abfrage; ohne Daten erscheint nichts. */
    function drawExtended(d) {
      var CS = stdCS(), v = CS && CS.extendedView ? CS.extendedView(d) : null, ns = "http://www.w3.org/2000/svg";
      ext.replaceChildren();
      if (!v) { ext.hidden = true; return; }
      var all = []; v.segments.forEach(function (sg) { sg.points.forEach(function (p) { all.push(p); }); });
      var lo = Math.min.apply(null, all.map(function (p) { return p[1]; })), hi = Math.max.apply(null, all.map(function (p) { return p[1]; }));
      var t0 = Date.parse(all[0][0]), t1 = Date.parse(all[all.length - 1][0]), W = 600, H = 48, span = Math.max(1, t1 - t0), rng = hi - lo || 1;
      var svg = document.createElementNS(ns, "svg");
      svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("class", "qc-ext-svg"); svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", v.last.label);
      v.segments.forEach(function (sg) {
        var pl = document.createElementNS(ns, "polyline");
        pl.setAttribute("fill", "none"); pl.setAttribute("stroke", "currentColor"); pl.setAttribute("stroke-width", "1.5");
        pl.setAttribute("stroke-dasharray", "4 3"); pl.setAttribute("data-phase", sg.phase);
        pl.setAttribute("points", sg.points.map(function (p) { return (2 + (Date.parse(p[0]) - t0) / span * (W - 4)).toFixed(1) + "," + (H - 3 - (p[1] - lo) / rng * (H - 6)).toFixed(1); }).join(" "));
        svg.appendChild(pl);
      });
      ext.appendChild(svg);
      ext.appendChild(el("p", { class: "qc-ext-label", text: v.last.label + " · Anzeige, nicht in Linie und Kennzahlen" }));
      ext.hidden = false;
    }
    function loadExtended() {
      var EQ = global.VUExtendedQuote, doc = global.document;
      /* Der Baustein wird beim ersten 1T nachgeladen (wie der Chartstandard); ohne ihn oder ohne loadBars bleibt es still. */
      if (!EQ && doc && doc.head && !st.extScript) {
        st.extScript = true;
        var sc = doc.createElement("script"); sc.src = "/core/extended-quote.js"; sc.onload = function () { st.extAt = 0; if (!st.disposed && st.range === "1D") loadExtended(); };
        doc.head.appendChild(sc);
        return;
      }
      if (!EQ || !EQ.loadBars || !EQ.isExtendedNow || !EQ.isExtendedNow() || st.disposed || (st.extAt && Date.now() - st.extAt < 60000)) return;
      st.extAt = Date.now();
      EQ.loadBars(o.ticker).then(function (d) { if (!st.disposed && st.range === "1D") drawExtended(d); }, function () { /* ohne Daten kein Teil */ });
    }
    /* Der Tagesstand (letzter Kurs, Bezug, Quelle) - fuer den 1T-Chart und fuer den Kurs im Kopf der Seite, auch
       wenn ein anderer Zeitraum gezeigt wird (Start 1J, UI-Konzept 23.10.2026). */
    function intradayFacts() {
      var p = st.intraday, snap = withLive(p, st.trade, heute());
      var tv = view(snap); if (tv && tv.available) snap = tv.snap;
      snap = vortagAusReihe(snap, o.adjusted ? eod : null);
      var pts = (snap.points || []).filter(function (x) { return x && isNum(x[1]); });
      var last = pts.length ? pts[pts.length - 1][1] : null;
      var base = isNum(snap.previousClose) ? snap.previousClose : (pts.length ? pts[0][1] : null);
      var delta = isNum(last) && isNum(base) && base > 0 ? (last / base - 1) * 100 : null;
      var q = SS ? SS.bestimme({ resolution: Hub && Hub.resolution ? Hub.resolution() : null, snapshot: p.snapshot, live: st.trade, now: new Date() }) : null;
      var frozen = !!(q && q.isFrozen) || snap.regularComplete === true;
      return { view: tv, p: p, snap: snap, pts: pts, last: last, base: base, delta: delta, q: q, frozen: frozen };
    }
    /* Nur ein LAUFENDER Tag aktualisiert den Kurs im Kopf der Seite. Nach
       Schluss gilt der offizielle Schlusskurs der Tagesreihe - der letzte
       5-Minuten-Kurs ist kein Schlusskurs. */
    function reportPrice(f) {
      if (!o.onPrice || !f || !f.pts.length) return;
      var snap = f.snap, q = f.q, frozen = f.frozen, time = snap.asOfLocal ? String(snap.asOfLocal).slice(0, 5) : null;
      o.onPrice({ price: f.last, delta: f.delta, when: frozen ? "Letzter 5-Minuten-Kurs am " + dateDe(snap.sessionDate) : "Stand " + dateDe(snap.sessionDate) + (time ? ", " + uhr(snap.sessionDate, time) : ""), live: !frozen && !(q && q.state === "STALE"),
        kind: q && q.state === "REALTIME" ? "live" : "delayed", at: dateDe(snap.sessionDate) + (time ? ", " + uhr(snap.sessionDate, time) : "") });
    }
    function reportIntraday() { if (st.intraday && st.intraday.snapshot && !st.disposed) reportPrice(intradayFacts()); }

    /* 1T „Variante G“ (Owner 12.12.2026): der gemeinsame 1-Tages-Chart aus assets/vu-day-chart.js (Regel core/day-view.js),
       in allen Welten gleich - Achse 07:30-23:00 Uhr deutsche Zeit, eine Linie, Vortagsschluss gestrichelt, Punkt live.
       Bausteine werden beim ersten 1T nachgeladen; bis dahin (und ohne sie) bleibt der bisherige Tagesverlauf. Der
       gestrichelte Kasten Vor-/Nachboerse entfaellt; die Box steht unter dem Kurs im Kopf der Seite. Nur Anzeige (ADR-002). */
    function dayScripts() {
      var doc = global.document;
      if (global.VUDayChart || st.dayLoading || !doc || !doc.head) return;
      st.dayLoading = true;
      ["/quant/engines/realtime/market-hours.js", "/core/day-view.js", "/assets/vu-day-chart.js"].forEach(function (src, i, all) {
        if (src === all[0] && global.VURealtime && global.VURealtime.MarketHours) return;
        if (doc.querySelector('script[src="' + src + '"]')) return;
        var sc = doc.createElement("script"); sc.src = src; sc.async = false;
        if (i === all.length - 1) sc.onload = function () { if (!st.disposed && st.range === "1D") draw("1D"); };
        doc.head.appendChild(sc);
      });
    }
    function drawDay(f) {
      var DC = global.VUDayChart;
      if (!DC || !DC.mount) { dayScripts(); return false; }
      head(null, null, "", "");
      /* Pille im 1T = Veraenderung des Kopfkurses zum Vortag, eine Vortags-Wahrheit (ADR-002): liegt der veroeffentlichte Schluss dieser
         Sitzung vor (Tagesreihe), zaehlt er gegen den vorigen veroeffentlichten Schluss - nicht der letzte 5-Minuten-Punkt (NVDA 11.12.:
         127,53 gegen 125,57 = +1,56 %, nicht 127,40). Laeuft die Sitzung noch, die Veraenderung des Tagesverlaufs. */
      var dayDelta = isNum(f.snap.previousClose) ? f.delta : null, sd = f.snap && f.snap.sessionDate;
      if (eod.length >= 2 && sd && String(eod[eod.length - 1][0]).slice(0, 10) >= sd && eod[eod.length - 2][1] > 0) dayDelta = (eod[eod.length - 1][1] / eod[eod.length - 2][1] - 1) * 100;
      reportRange(dayDelta, null);
      ext.hidden = true;
      if (!st.day || !st.day.el.isConnected || st.day.el.parentNode !== st.dayHolder || st.dayHolder.parentNode !== plot) {
        if (st.day) st.day.dispose();
        st.dayHolder = el("div", { class: "qc-day" });
        plot.className = "qc-plot"; plot.replaceChildren(st.dayHolder, headPrice); headPrice.hidden = true;
        delete box.dataset.direction;
        st.day = DC.mount(st.dayHolder, { symbol: o.ticker, currency: "USD", official: o.official ? o.official() : null,
          loadSnapshot: function (day) { var s = st.intraday && st.intraday.snapshot; return s && s.sessionDate === day ? s : null; } });
      }
      plot.style.minHeight = DC.HEIGHT + "px";
      if (st.day && st.trade && st.trade.fresh) st.day.tick(st.trade.price, Date.parse(st.trade.at));
      note.textContent = "Uhrzeiten deutsche Zeit · Vor- und Nachbörse nur zur Anzeige.";
      reportPrice(f);
      return true;
    }

    function drawIntraday() {
      var f0 = intradayFacts();
      if (drawDay(f0)) return;
      var f = f0, p = f.p, snap = f.snap, pts = f.pts, last = f.last, base = f.base, delta = f.delta, q = f.q, frozen = f.frozen;
      /* Ein Stand, der nicht live ist (STALE: Schluss fehlt, Takt steht),
         heisst nicht "heute" - er traegt sein Datum und seine Uhrzeit. */
      var datiert = frozen || !!(q && q.state === "STALE") || !!(f.view && f.view.mode === "last");
      /* Eine Zeile: Veraenderung, Bezug, Zeitpunkt. Ein Stand, der nicht live ist, nennt Datum und Uhrzeit. */
      var bis = snap.lastRegularLocal || snap.asOfLocal;
      reportRange(isNum(snap.previousClose) ? delta : null, null);
      head(last, delta, isNum(snap.previousClose) ? "seit Vortagesschluss" : "seit dem ersten Kurs des Tages",
        (datiert ? (f.view && f.view.mode === "last" ? f.view.label + ", " : "") + dateDe(snap.sessionDate).slice(0, 6) + (bis ? ", bis " + uhr(snap.sessionDate, bis) : "") : "heute" + (bis ? ", " + uhr(snap.sessionDate, bis) : "")) +
        (q && q.state === "STALE" ? " · nicht aktuell" : q && q.state === "FINAL_SESSION" ? " · Sitzung beendet" : ""));
      /* Uhrzeiten in deutscher Zeit (je Datum umgerechnet, nie +6 Stunden) als Zeitpunkte; die Achse reicht bis zum umgerechneten Handelsschluss. */
      var day = String(snap.sessionDate || "").slice(0, 10), iso = function (hm) { return day + "T" + String(hm).slice(0, 5) + ":00"; };
      var CSb = stdCS(), bs = CSb && CSb.berlinSession ? CSb.berlinSession(snap) : null, zone = bs ? bs.zone : "New York";
      var svg = paint(bs ? bs.points : pts.map(function (x) { return [iso(x[0]), x[1]]; }), { intraday: true, snap: snap, base: isNum(snap.previousClose) ? snap.previousClose : undefined,
        sessionEnd: bs ? bs.close.iso : (day && (snap.sessionCloseLocal || snap.closeLocal) ? iso(snap.sessionCloseLocal || snap.closeLocal) : undefined), label: q && q.label });
      if (!svg) { empty("Kein Tagesverlauf", "Der Tagesverlauf dieses Titels ist unvollständig."); return; }
      svg.classList.add("qc-svg");
      plot.className = "qc-plot";
      place(svg);
      plot.dataset.sourceState = q ? q.state : "";
      plot.dataset.live = frozen ? "complete" : (snap.streaming ? "streaming" : "running");
      scrub(svg, base, function (t) { return String(t).slice(11, 16) + " " + zone; });
      var satz = { REALTIME: "Der Kurs läuft mit; die letzte Zahl ist eine Kursreferenz aus einem Teilmarkt, kein Abschluss.",
        SNAPSHOT: "Die Sitzung läuft; der Verlauf wächst mit dem nächsten Stand.",
        FINAL_SESSION: "Die Sitzung ist abgeschlossen; dieser Verlauf bleibt so stehen." };
      note.textContent = (q && q.label ? q.label + ". " : "") + ((q && q.sourceText) || "5-Minuten-Kurse") + " · " + (bs ? bs.zoneNote : "Uhrzeiten New York") + " · Startlinie: " +
        (isNum(snap.previousClose) ? "Vortagesschluss" : "erster Kurs des Tages") + ". " + ((q && satz[q.state]) || "");
      reportPrice(f);
      loadExtended();
    }

    function drawRange(r) {
      var src = source(r);
      var pts = slice(src, r);
      if (pts.length < 2 || !covered(src, r)) {
        /* Keine Rendite ueber einen gekuerzten Zeitraum: der Kopf zeigt den
           letzten Kurs ohne Veraenderung und sagt, wo die Reihe beginnt. */
        head(eod.length ? eod[eod.length - 1][1] : null, null, "", src.length ? "Kursreihe ab " + dateDe(src[0][0]) : "");
        reportRange(null, null);
        empty("Zeitraum nicht verfügbar", "Die Kursreihe reicht nicht so weit zurück" + (src.length ? " (sie beginnt am " + dateDe(src[0][0]) + ")." : "."));
        delete plot.dataset.range; delete plot.dataset.grain;
        note.textContent = ""; return;
      }
      /* Anzeigewaehrung (Vorgabe USD): jeder Punkt mit dem EZB-Kurs seines Tages; die
         Veraenderung kommt aus DIESER Reihe, wie in Discover (detail.js, §41). */
      var zoomed = false;
      if (o.zoom) {
        st.zoomFull = pts.length;
        if (st.zoom && st.zoom.range === r.id && st.zoom.i1 < pts.length) { pts = pts.slice(st.zoom.i0, st.zoom.i1 + 1); zoomed = true; } else st.zoom = null;
        syncZoom();
      }
      /* Die Pille im Seitenkopf steht neben dem Kurs in Börsenwährung: ihre Veränderung kommt aus der nicht umgerechneten Reihe. */
      var nat = pts, natDelta = nat[0][1] > 0 ? (nat[nat.length - 1][1] / nat[0][1] - 1) * 100 : null;
      if (st.std && !o.fixedCurrency) { var shown = st.std.displaySeries(pts, o.currency || "USD"); pts = shown.points; st.cur = shown.currency; }
      else st.cur = o.currency || "USD";
      var first = pts[0][1], last = pts[pts.length - 1][1];
      var delta = first > 0 ? (last / first - 1) * 100 : null;
      /* Die zusammengesetzte lange Reihe ist durchgehend Wochenraster
         (SeriesSampling.mergeWeeklyWithDaily), nur ihr letzter Punkt ist der
         juengste Tagesschluss. */
      var weekly = src === st.long;
      head(last, delta, zoomed ? "im Ausschnitt" : r.word, dateDe(pts[0][0]) + " – " + dateDe(pts[pts.length - 1][0]));
      reportRange(natDelta, nat[0][0]);
      var svg = paint(pts, { range: r.id === "1Y" ? "1Y" : r.id, label: r.word, grain: weekly ? "weekly" : "daily" });
      if (!svg) { empty("Zeitraum nicht verfügbar", "Zu wenige Kurse im Zeitraum."); return; }
      svg.classList.add("qc-svg");
      plot.className = "qc-plot";
      plot.dataset.range = r.id; plot.dataset.grain = weekly ? "weekly" : "daily";
      place(svg);
      delete plot.dataset.sourceState; delete plot.dataset.live;
      scrub(svg, first, function (t) { return dateDe(t); });
      var capt = [];
      capt.push(r.id === "5D" ? "Tagesschlusskurse der letzten Handelstage (5-Minuten-Kurse werden nur für den aktuellen Tag aufbewahrt)"
        : weekly ? "Wochenschlusskurse, letzter Punkt Tagesschluss vom " + dateDe(pts[pts.length - 1][0]) : "Tagesschlusskurse");
      capt.push(o.adjusted ? "splitbereinigt" + (o.splitEvents ? " (" + o.splitEvents + (o.splitEvents === 1 ? " Split" : " Splits") + " herausgerechnet)" : "") : "nicht splitbereinigt – Splits können als Kurssprung erscheinen");
      capt.push(st.std ? st.std.currencyNote(st.cur, o.nativeCurrency || o.currency || "USD", false) : st.cur);
      if (svg.getAttribute("data-scale") === "log") capt.push("logarithmische Kursachse");
      capt.push("ohne Dividenden");
      note.textContent = capt.join(" · ") + ".";
    }


    /* Ein Ladevorgang, auf den jeder wartet: wer waehrend des Ladens einen
       anderen langen Zeitraum waehlt, zeichnet, sobald die Reihe da ist. */
    function loadLong() {
      if (st.longPromise) return st.longPromise;
      if (st.long || !o.longPath || !o.loadJSON) return Promise.resolve();
      st.longLoading = true;
      st.longPromise = o.loadJSON(o.longPath).then(function (payload) {
        var weekly = (payload && payload.points) || [];
        var SSmp = global.VUQuant && global.VUQuant.SeriesSampling;
        st.long = SSmp && SSmp.mergeWeeklyWithDaily ? SSmp.mergeWeeklyWithDaily(weekly, eod) : eod;
        if (!st.long.length || st.long[0][0] >= eod[0][0]) st.long = null;
        st.longDone = true;
      }).catch(function () { st.longFailed = true; }).then(function () { st.longLoading = false; syncButtons(); });
      return st.longPromise;
    }

    /* Fingerzoom (nur mit o.zoom): Ausschnitt [i0, i1] der Punkte des gewaehlten Zeitraums, mindestens ZOOM_MIN Punkte. */
    var ZOOM_MIN = 8, zoomRaf = 0;
    function zoomRedraw() { if (zoomRaf || st.disposed) return; zoomRaf = (global.requestAnimationFrame || global.setTimeout)(function () { zoomRaf = 0; if (st.range) draw(st.range); }); }
    function zoomWin() { var n = st.zoomFull || 0, z = st.zoom && st.zoom.range === st.range ? st.zoom : { i0: 0, i1: n - 1 }; return { i0: z.i0, i1: z.i1, n: n }; }
    function setZoom(i0, len) {
      var n = st.zoomFull || 0; if (n < ZOOM_MIN + 2) return;
      len = Math.round(Math.max(ZOOM_MIN, Math.min(n - 1, len)));
      if (len >= n - 1) st.zoom = null;
      else { i0 = Math.max(0, Math.min(n - 1 - len, Math.round(i0))); st.zoom = { range: st.range, i0: i0, i1: i0 + len }; }
      zoomRedraw();
    }
    function zoomBy(f, at) { var w = zoomWin(), len = w.i1 - w.i0, nl = len / f; setZoom(w.i0 + len * at - nl * at, nl); }
    function syncZoom() {
      if (!zoomBar) return;
      zoomBar.hidden = !(st.zoomFull > ZOOM_MIN + 2);
      zoomReset.hidden = !st.zoom;
      node.classList.toggle("is-zoomed", !!st.zoom);
    }
    if (o.zoom) {
      var ptrs = {}, gest = null;
      plot.style.touchAction = "pan-y";
      var frac = function (cx) { var rc = plot.getBoundingClientRect(); return Math.max(0, Math.min(1, (cx - rc.left) / Math.max(1, rc.width))); };
      plot.addEventListener("pointerdown", function (e) {
        if (!st.zoomFull) return;
        ptrs[e.pointerId] = e.clientX;
        var ids = Object.keys(ptrs);
        if (ids.length === 2) {
          st.gesture = true;
          ids.forEach(function (id) { try { plot.setPointerCapture(Number(id)); } catch (x) { /* Zeiger schon weg */ } });
          gest = { mode: "pinch", d: Math.max(1, Math.abs(ptrs[ids[0]] - ptrs[ids[1]])), w: zoomWin(), at: frac((ptrs[ids[0]] + ptrs[ids[1]]) / 2) };
        } else if (ids.length === 1 && st.zoom && e.pointerType !== "mouse") gest = { mode: "maybe", x: e.clientX, w: zoomWin(), id: e.pointerId };
        else if (ids.length === 1 && st.zoom && e.pointerType === "mouse" && e.button === 0) gest = { mode: "maybe", x: e.clientX, w: zoomWin(), id: e.pointerId };
      });
      plot.addEventListener("pointermove", function (e) {
        if (!(e.pointerId in ptrs) || !gest) return;
        ptrs[e.pointerId] = e.clientX;
        var ids = Object.keys(ptrs), len = gest.w.i1 - gest.w.i0;
        if (gest.mode === "pinch" && ids.length === 2) {
          var f = Math.max(1, Math.abs(ptrs[ids[0]] - ptrs[ids[1]])) / gest.d, nl = len / f, anchor = gest.w.i0 + len * gest.at;
          setZoom(anchor - nl * gest.at, nl);
        } else if (gest.mode !== "pinch" && ids.length === 1) {
          var dx = e.clientX - gest.x;
          if (gest.mode === "maybe" && Math.abs(dx) > 8) { gest.mode = "pan"; st.gesture = true; try { plot.setPointerCapture(gest.id); } catch (x) { /* Zeiger schon weg */ } }
          if (gest.mode === "pan") setZoom(gest.w.i0 - dx / Math.max(1, plot.getBoundingClientRect().width) * len, len);
        }
      });
      var zoomUp = function (e) {
        delete ptrs[e.pointerId];
        if (!Object.keys(ptrs).length) { gest = null; global.setTimeout(function () { st.gesture = false; }, 0); }
        else if (gest && gest.mode === "pinch") gest = null;
      };
      plot.addEventListener("pointerup", zoomUp); plot.addEventListener("pointercancel", zoomUp);
      plot.addEventListener("dblclick", function () { if (st.zoom) { st.zoom = null; zoomRedraw(); } });
      /* Trackpad-Zoom am Rechner (Strg + Rad); normales Rad scrollt die Seite weiter. */
      plot.addEventListener("wheel", function (e) { if (!e.ctrlKey || !st.zoomFull) return; e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.2 : 1 / 1.2, frac(e.clientX)); }, { passive: false });
    }

    function draw(id) {
      if (st.disposed) return;
      plot.style.minHeight = (shown() || height()) + "px";
      var r = RANGES.filter(function (x) { return x.id === id; })[0] || RANGES[6];
      st.range = r.id;
      node.dataset.range = r.id;
      if (r.id !== "1D") ext.hidden = true;
      syncButtons();
      if (r.id === "1D") {
        if (o.zoom) { st.zoom = null; st.zoomFull = 0; syncZoom(); }
        if (!available("1D")) { empty("Kein Tagesverlauf", "Für diesen Titel liegt kein veröffentlichter Tagesverlauf vor."); note.textContent = ""; return; }
        drawIntraday(); return;
      }
      if (longPending(r)) {
        /* Nicht die kurze Reihe unter dem langen Etikett zeichnen. */
        head(eod.length ? eod[eod.length - 1][1] : null, null, "", "");
        empty("Lange Kursreihe wird geladen", "");
        delete plot.dataset.range; delete plot.dataset.grain;
        note.textContent = "";
        loadLong().then(function () { if (st.range === r.id) drawRange(r); });
        return;
      }
      drawRange(r);
    }

    /* Ohne Tagesverlauf beginnt der Chart bei 1J. Reicht die Reihe dafuer
       nicht (junge Titel), beim laengsten abgedeckten kuerzeren Zeitraum,
       sonst bei der ganzen Reihe. */
    function startRange() {
      var mine = memo(); if (mine && (available(mine.id) || longPending(mine))) return mine.id;
      var order = ["1Y", "6M", "3M", "1M"];
      for (var i = 0; i < order.length; i++) if (available(order[i])) return order[i];
      return "MAX";
    }
    /* Start: 1J (UI-Konzept 23.10.2026; vorher 1T, wenn es einen Tagesverlauf gab). Der Hub
       antwortet sofort aus dem Cache oder nach einem Abruf; wer nicht
       antwortet, haelt den Chart nicht auf. */
    function start() {
      if (!st.disposed) plot.style.minHeight = (shown() || height()) + "px"; /* jetzt mit der Breite, mit der gezeichnet wird: die reservierte Flaeche ist die Endhoehe */
      if (!(global.VUChart && global.VUChart.render) && !(MC && MC.renderRange)) { empty("Chart nicht verfügbar", "Die Chart-Komponente konnte nicht geladen werden."); return; }
      if (eod.length < 2 && !(Hub && Hub.enabled && Hub.enabled())) {
        empty("Keine Kursreihe", "Für diesen Titel liegt keine veröffentlichte Kursreihe vor."); syncButtons(); return;
      }
      /* 1J steht sofort aus der Tagesreihe; der Tagesverlauf (Hub) liefert nur den Kurs im Kopf und schaltet 1T frei. */
      if (eod.length >= 2) draw(startRange());
      var first = eod.length < 2;
      if (Hub && Hub.enabled && Hub.enabled()) {
        st.unsub = Hub.subscribe(o.ticker, function (p) {
          st.intraday = p && p.snapshot ? p : null;
          if (st.intraday && (!st.intraday.snapshot.regularComplete || (heute() && st.intraday.snapshot.sessionDate < heute()))) startRelay();
          if (first) { first = false; if (!st.touched) draw(available("1D") && eod.length < 2 ? "1D" : startRange()); reportIntraday(); return; }
          if (st.range === "1D") draw("1D"); else { syncButtons(); reportIntraday(); }
        });
        if (first) global.setTimeout(function () { if (first) { first = false; if (!st.touched) draw(startRange()); } }, 3000);
      }
    }

    /* Live nur bei offener Boerse und laufendem Tag, eine Verbindung je
       Seite, nur fuer diesen Titel. Der Client laesst ausschliesslich
       bestaetigte Trades durch; ein Kursangebot bewegt nichts. */
    /* Heutige Ticks im Minutenraster (wie discover/ui/live-hub.js#reiheFuehren): nur bestaetigte Trades, nur der Sitzungstag. */
    function streamFuehren(t) {
      if (!t || !isNum(t.price) || !(t.price > 0)) return;
      var day = heute(), zeit = ortszeit(t.at, "America/New_York");
      if (!day || !zeit) return;
      var r = st.stream && st.stream.day === day ? st.stream : (st.stream = { day: day, pts: [] });
      var l = r.pts.length ? r.pts[r.pts.length - 1] : null;
      if (l && l[0] === zeit) l[1] = t.price; else if (!l || l[0] < zeit) r.pts.push([zeit, t.price]);
    }
    function startRelay() {
      var RC = global.VULiveRelayClient;
      if (st.relay || st.disposed || !RC || !o.realtime || typeof global.WebSocket !== "function") return;
      var r = Hub && Hub.resolution ? Hub.resolution() : null;
      if (!r || r.marketState !== "OPEN") return;
      st.relay = { pending: true };
      Promise.resolve(o.realtime()).then(function (cap) {
        if (st.disposed || !cap || cap.state !== "AVAILABLE") { st.relay = null; return; }
        var client = RC.create({ capability: cap, connect: function (url) { return new global.WebSocket(url); },
          onChange: function (snap) {
            var last = snap && snap.isLive && snap.last;
            st.trade = last ? { fresh: true, price: last.price, at: new Date(last.timestamp).toISOString(), priceType: "TRADE" } : null;
            streamFuehren(st.trade);
            if (st.range === "1D" && !st.disposed) draw("1D"); else reportIntraday();
          } });
        st.relay = client;
        client.start();
      }).catch(function () { st.relay = null; });
    }

    var resizeTimer = null;
    function onResize() { global.clearTimeout(resizeTimer); resizeTimer = global.setTimeout(function () { if (st.range) draw(st.range); }, 150); }
    global.addEventListener("resize", onResize);
    head(eod.length ? eod[eod.length - 1][1] : null, null, "", "");
    empty("Chart wird geladen", "");
    global.setTimeout(start, 0);
    function redraw() { if (!st.disposed && st.range) draw(st.range); }
    /* fx: false (Technical, Owner 18.11.2026): immer Boersenwaehrung, kein Umschalter im Chart. Analyse-Ebenen (Zonen,
       Linien, Baender) rechnen in der Boersenwaehrung; eine umgerechnete Kurslinie laege neben ihnen. Die
       Anzeigewaehrung bleibt die zentrale Einstellung (Konto, Menue) fuer alle anderen Charts. */
    if (o.fx === false) display().then(function (CS) { if (CS && !st.disposed) { st.cs = CS; if (st.range === "1D") redraw(); } });
    if (o.fx !== false) display().then(function (CS) { if (CS && !st.disposed) { st.std = CS; st.cs = CS; redraw(); st.unfx = CS.currencyControl(fxHost, redraw); } });

    return {
      node: node,
      range: function () { return st.range; },
      draw: draw,
      dispose: function () {
        st.disposed = true;
        if (st.unfx) { st.unfx(); st.unfx = null; }
        global.removeEventListener("resize", onResize);
        if (st.unsub) { try { st.unsub(); } catch (e) { /* bereits gekuendigt */ } st.unsub = null; }
        if (st.relay && st.relay.stop) { try { st.relay.stop("PAGE_LEFT"); } catch (e) { /* bereits zu */ } }
        st.relay = null; st.trade = null;
      }
    };
  }

  global.VUQuantChart = { VERSION: VERSION, RANGES: RANGES, create: create, withLive: withLive, slice: slice, covered: covered, display: display };
})(window);
