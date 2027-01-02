/* =========================================================================
   VISION UNIVERSE — assets/vu-day-chart.js      1-Tages-Chart „Variante G“

   Owner-Entscheidung 12.12.2026: EIN 1T für alle Welten (Aktienseite,
   Vorschau, Quant, Technical, Discover, Supertrader, Modulköpfe). Die Regel
   steht in core/day-view.js; hier wird gezeichnet und live nachgeführt.

     Chart  Achse 07:30–23:00 Uhr deutsche Zeit, eine durchgehende Linie,
            Hauptsitzung zart hinterlegt, gestrichelt der Vortagsschluss mit
            Wert rechts, grüner pulsierender Punkt mit Wert rechts, solange
            der Tag läuft. Keine Phasen-Beschriftung im Chart.
     Box    genau eine Box direkt unter dem Kurs: „Vorbörse“ bzw.
            „Nachbörse“, rechts Kurs und Prozent; in der Hauptsitzung keine.
     Kopf   data-vu-day-mode="sitzung" (farbiges Prozentfeld) bzw. "ruhe"
            (Prozent grau, ohne Hintergrund); die Zeile „… · zum Vortag“
            unter dem Kurs entfällt im 1T.

   Quellen (alle nur Anzeige, ADR-002): reguläre Sitzung aus dem 5-Minuten-
   Tagesverlauf (quant/data/market/intraday), Live-Punkte aus dem Strom der
   Seite (tick) und aus GET live.visionuniverse.de/quote (alle 30 s),
   Vor-/Nach-/Nachtbörse aus GET /quote/bars?day= (alle 5 min). Ein Feed je
   Kürzel, Chart und Box teilen ihn. Kein Abruf in verborgenen Tabs.

   Browser: globalThis.VUDayChart; Node (Tests): module.exports.
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUDayChart = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var VERSION = "vu-day-chart-1.0.0";
  var DV = root.VUCore && root.VUCore.DayView;
  if (!DV && typeof require === "function") { try { DV = require("../core/day-view.js"); } catch (e) { DV = null; } }
  function dv() { return DV || (root.VUCore && root.VUCore.DayView) || null; }

  var QUOTE_URL = "https://live.visionuniverse.de/quote", BARS_URL = "https://live.visionuniverse.de/quote/bars";
  var ORIGINS = ["https://research.visionuniverse.de", "https://visionuniverse.de", "https://www.visionuniverse.de"];
  var CAL_URL = "/quant/config/market-calendar.json";
  var HEIGHT = 190, LIVE = "#d4f53c";
  var conf = { fetch: null, now: null };

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function esc(x) { return String(x == null ? "" : x).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function num(v, d) { return v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function fmt(v) { return Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("de-DE") : num(v, 2); }
  var CUR = { USD: "$", EUR: "€", GBP: "£", CHF: "CHF" };
  function money(v, cur) { var c = CUR[cur || "USD"] || cur || ""; return fmt(v) + (c ? " " + c : ""); }
  function pct(v) { return (v > 0 ? "+" : v < 0 ? "−" : "") + num(Math.abs(v), 2) + " %"; }
  function now() { return conf.now ? conf.now() : Date.now(); }

  /* ------------------------------------------------------------ Zeichnung (ohne DOM) */

  /**
   * SVG-Markup des 1T. model: {st (DayView.state), points [[ms,v]], base, live, currency}; opt: {width, height, stage}.
   * stage (Bühne der Aktienseite): volle Breite, Fläche unter der Linie, keine Werte rechts (sie stehen im Kopf).
   * @returns {{svg:string, geometry:object}}
   */
  function svg(model, opt) {
    var D = dv(), o = opt || {}, st = model.st, W = Math.max(260, Math.round(o.width || 640)), H = o.height || HEIGHT;
    var padT = 12, padB = 22, padL = o.stage ? 0 : 2, padR = o.stage ? 12 : 62, pw = W - padL - padR, ph = H - padT - padB;
    var pts = (model.points || []).filter(function (p) { return isNum(p[0]) && isNum(p[1]); });
    var vals = pts.map(function (p) { return p[1]; }).concat(isNum(model.base) ? [model.base] : []);
    var lo = vals.length ? Math.min.apply(null, vals) : 0, hi = vals.length ? Math.max.apply(null, vals) : 1;
    if (lo === hi) { lo -= Math.abs(lo) * 0.002 || 1; hi += Math.abs(hi) * 0.002 || 1; }
    var span = hi - lo; lo -= span * 0.08; hi += span * 0.08;
    var t0 = st.axis.from, ts = st.axis.to - st.axis.from;
    var X = function (ms) { return padL + Math.max(0, Math.min(1, (ms - t0) / ts)) * pw; };
    var Y = function (v) { return padT + (hi - v) / (hi - lo) * ph; };
    var out = [];
    out.push('<svg class="vu-day-svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' +
      esc("Tagesverlauf " + D.AXIS_FROM + " bis " + D.AXIS_TO + " Uhr deutsche Zeit" + (pts.length ? ", zuletzt " + fmt(pts[pts.length - 1][1]) : "")) + '">');
    /* Hauptsitzung: nur zart hinterlegt, ohne Beschriftung. */
    var sx = X(st.session.open), ex = X(st.session.close);
    out.push('<rect class="vu-day-session" x="' + sx.toFixed(1) + '" y="' + padT + '" width="' + Math.max(0, ex - sx).toFixed(1) + '" height="' + ph + '"/>');
    var labels = [];
    if (isNum(model.base)) {
      var by = Y(model.base);
      out.push('<line class="vu-day-base" x1="' + padL + '" x2="' + (W - padR).toFixed(1) + '" y1="' + by.toFixed(1) + '" y2="' + by.toFixed(1) + '"/>');
      labels.push({ y: by, text: fmt(model.base), cls: "vu-day-label vu-day-label-base" });
    }
    var last = pts[pts.length - 1], lx = null, ly = null;
    if (pts.length) {
      var d = pts.map(function (p, i) { return (i ? "L" : "M") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1); }).join(" ");
      if (pts.length > 1 && o.stage) out.push('<defs><linearGradient id="vu-day-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0"/><stop offset="1"/></linearGradient></defs><path class="vu-day-area" fill="url(#vu-day-fill)" d="' + d + " L" + X(last[0]).toFixed(1) + " " + (H - padB) + " L" + X(pts[0][0]).toFixed(1) + " " + (H - padB) + 'Z"/>');
      if (pts.length > 1) out.push('<path class="vu-day-line" d="' + d + '"/>');
      lx = X(last[0]); ly = Y(last[1]);
      out.push('<g class="vu-day-dot' + (model.live ? " is-live" : "") + '" transform="translate(' + lx.toFixed(1) + " " + ly.toFixed(1) + ')">' +
        (model.live ? '<circle class="vu-day-pulse" r="5"/>' : "") + '<circle class="vu-day-point" r="4.5"/></g>');
      labels.unshift({ y: ly, text: fmt(last[1]), cls: "vu-day-label" + (model.live ? " vu-day-label-live" : " vu-day-label-last") });
    }
    /* Werte rechts: der aktuelle zuerst, der Vortagsschluss weicht nur, wenn er näher als 14 px läge. */
    var used = [];
    if (!o.stage) labels.forEach(function (l) {
      var y = l.y;
      if (used.some(function (u) { return Math.abs(u - y) < 14; })) y = used[0] + (y >= used[0] ? 14 : -14);
      y = Math.max(padT + 4, Math.min(H - padB - 2, y)); used.push(y);
      out.push('<text class="' + l.cls + '" x="' + (W - padR + 8) + '" y="' + (y + 4).toFixed(1) + '">' + esc(l.text) + "</text>");
    });
    D.axisTicks(st).forEach(function (t, i, all) {
      var x = o.stage ? Math.max(18, Math.min(W - 18, t.at * pw)) : padL + t.at * pw, anchor = i === 0 ? "start" : i === all.length - 1 ? "end" : "middle";
      out.push('<text class="vu-day-tick" x="' + x.toFixed(1) + '" y="' + (H - 5) + '" text-anchor="' + anchor + '">' + t.label + "</text>");
    });
    out.push("</svg>");
    return { svg: out.join(""), geometry: { w: W, h: H, padR: padR, x: X, y: Y, lastX: lx, lastY: ly, lo: lo, hi: hi, count: pts.length } };
  }

  /* ------------------------------------------------------------ Stil */
  var STIL_ID = "vu-day-stil";
  var STIL =
    ".vu-day{position:relative;color:#fff;--vu-day-live:" + LIVE + "}:root:not([data-theme=dark]) .vu-day{color:#000}" +
    ".vu-day-svg{display:block;width:100%;height:auto;overflow:visible;-webkit-user-select:none;user-select:none;touch-action:pan-y}" +
    ".vu-day-session{fill:currentColor;opacity:.045}" +
    ".vu-day-line{fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}" +
    ".vu-day-base{stroke:currentColor;opacity:.45;stroke-width:1;stroke-dasharray:3 4}" +
    ".vu-day-point{fill:var(--vu-day-live);stroke:none}.vu-day-dot:not(.is-live) .vu-day-point{fill:currentColor}" +
    ".vu-day-pulse{fill:var(--vu-day-live);opacity:.5;transform-box:fill-box;transform-origin:center;animation:vu-day-puls 1.6s ease-out infinite}" +
    "@keyframes vu-day-puls{0%{transform:scale(1);opacity:.55}100%{transform:scale(3.2);opacity:0}}" +
    "@media (prefers-reduced-motion:reduce){.vu-day-pulse{animation:none;opacity:.25}}" +
    ".vu-day-label{font:800 11px/1 Inter,-apple-system,sans-serif;fill:currentColor;font-variant-numeric:tabular-nums}" +
    ".vu-day-label-base{font-weight:650;opacity:.6}.vu-day-label-live{fill:var(--vu-day-live)}" +
    ".vu-day-tick{font:650 10.5px/1 Inter,-apple-system,sans-serif;fill:currentColor;opacity:.55;font-variant-numeric:tabular-nums}" +
    ".vu-day-tip{position:absolute;top:0;transform:translateX(-50%);padding:3px 7px;border-radius:8px;background:rgba(20,20,20,.92);color:#fff;font:700 11px/1.2 Inter,-apple-system,sans-serif;white-space:nowrap;pointer-events:none}" +
    ".vu-day-cross{stroke:currentColor;opacity:.35;stroke-width:1}" +
    ".vu-day-empty{margin:0;padding:24px 0;font-size:13px;opacity:.7;text-align:center}" +
    /* Box unter dem Kurs (Referenzbild Steuerung 12.12.2026). */
    ".vu-day-box{display:flex;align-items:baseline;justify-content:flex-start;gap:10px;white-space:nowrap;overflow:hidden;margin:10px 0 0;padding:10px 14px;border-radius:14px;background:var(--vu-day-box,#141414);font-variant-numeric:tabular-nums;box-sizing:border-box;width:100%;flex:1 1 100%;max-width:520px}" +
    ".vu-day-box[hidden]{display:none}.vu-day-box{min-height:42px}.vu-day-box[data-pending] .vu-day-box-v b{opacity:.45}" +
    ".vu-day-box-k{flex:none;font-size:13px;font-weight:650;color:var(--vu-day-box-k,#9a9da3)}" +
    ".vu-day-box-v{display:inline-flex;gap:8px;align-items:baseline;min-width:0;font-size:14px;font-weight:800;color:var(--vu-day-box-v,#fff)}" +
    ".vu-day-box-t{font-size:11.5px;font-weight:600;color:var(--vu-day-box-k,#9a9da3);overflow:hidden;text-overflow:ellipsis}" +
    ".vu-day-box-p{font-weight:800}.vu-day-box-p[data-dir=up]{color:var(--vu-day-live)}.vu-day-box-p[data-dir=down]{color:#ff5a4e}.vu-day-box-p[data-dir=flat]{color:var(--vu-day-box-k,#9a9da3)}" +
    ":root:not([data-theme=dark]) .vu-day-box{--vu-day-box:rgba(0,0,0,.055);--vu-day-box-v:#000;--vu-day-box-k:#5d636b;--vu-day-live:#4d7300}" +
    ":root:not([data-theme=dark]) .vu-day{--vu-day-live:#4d7300}:root:not([data-theme=dark]) .vu-day-point,:root:not([data-theme=dark]) .vu-day-pulse{fill:" + LIVE + "}" +
    ":root:not([data-theme=dark]) .vu-day-dot.is-live .vu-day-point{stroke:#000;stroke-width:1.5}" +
    /* Kopf: außerhalb der Hauptsitzung Prozent grau ohne Hintergrund; im 1T ohne Zeile darunter. */
    "[data-vu-day-mode=ruhe] .vu-shead-change{background:none!important;color:var(--vu-mute,#8a8f98)!important;padding-left:0;padding-right:0}" +
    "[data-vu-day-mode=ruhe] .k-move,[data-vu-day-mode=ruhe] .dx-chart-hero-preis>span.num,[data-vu-day-mode=ruhe].dx-price>span,[data-vu-day-mode=ruhe] .vu-day-pill{background:none!important;color:var(--vu-mute,#8a8f98)!important;padding-left:0!important;padding-right:0!important}" +
    "[data-vu-day-1t] .vu-shead-when,[data-vu-day-1t] [data-vu-day-line]{display:none!important}";
  function stil(doc) {
    if (!doc || doc.getElementById(STIL_ID)) return;
    var s = doc.createElement("style"); s.id = STIL_ID; s.textContent = STIL; (doc.head || doc.documentElement).appendChild(s);
  }

  /* ------------------------------------------------------------ Laden */
  function fetcher(external) {
    if (conf.fetch) return conf.fetch;
    if (typeof root.fetch !== "function") return null;
    if (external) { try { if (!root.location || ORIGINS.indexOf(root.location.origin) < 0) return null; } catch (e) { return null; } }
    return root.fetch.bind(root);
  }
  function getJSON(url, external) {
    var f = fetcher(external);
    if (!f) return Promise.resolve(null);
    return Promise.resolve().then(function () { return f(url, { credentials: "omit" }); })
      .then(function (r) { return r && r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  var calP = null;
  function calendar() {
    /* Den Kalender hat die Quant-Seite meist schon (QuantShell.loadJSON, zwischengespeichert): kein zweiter Abruf (Anfrage-Budget „stock“). */
    var S = root.QuantShell;
    if (!calP) calP = (S && S.loadJSON && !conf.fetch ? Promise.resolve(S.loadJSON(CAL_URL)).catch(function () { return null; }) : getJSON(CAL_URL, false))
      .then(function (c) { return c && c.exchanges ? c : null; });
    return calP;
  }
  /* Regel (core/day-view.js) und Phasen (market-hours.js) nachladen, wo die Seite sie nicht selbst einbindet. */
  var ensureP = null;
  function loadScript(src) {
    return new Promise(function (ok) {
      var doc = root.document;
      if (!doc || doc.querySelector('script[src="' + src + '"],script[src^="' + src + '?"]')) return ok();
      var s = doc.createElement("script"); s.src = src; s.async = false; s.onload = s.onerror = function () { ok(); };
      (doc.head || doc.documentElement).appendChild(s);
    });
  }
  function ensure() {
    if (dv() && root.VURealtime && root.VURealtime.MarketHours && root.VUCore.SessionQuote) return Promise.resolve(dv());
    if (!ensureP) ensureP = Promise.all([
      root.VURealtime && root.VURealtime.MarketHours ? null : loadScript("/quant/engines/realtime/market-hours.js"),
      dv() ? null : loadScript("/core/day-view.js"),
      root.VUCore && root.VUCore.SessionQuote ? null : loadScript("/core/session-quote.js")
    ]).then(function () { return dv(); });
    return ensureP;
  }
  /* Tagesverlauf eines Handelstags: über core/session-quote.js#loadSnapshot (dieselbe Quelle wie der Kopfkurs: die angemeldete
     Quelle der Seite oder nur Dateien, die das Verzeichnis nennt - nie ein blinder Abruf, der 404 ergäbe). Gefragt wird die
     jüngste Sitzung nach dem Vortag von `day`; passt ihr Datum nicht, gibt es für diesen Tag (noch) keinen Verlauf. */
  function loadSnap(symbol, day) {
    var SQ = root.VUCore && root.VUCore.SessionQuote;
    if (!SQ || !SQ.loadSnapshot) return Promise.resolve(null);
    var before = new Date(Date.parse(day + "T12:00:00Z") - 864e5).toISOString().slice(0, 10);
    /* Quant: auf die Quelle der Seite warten (Tagesverlauf-Hub meldet sich mit dem Aktienpaket an), statt selbst zu laden (Anfrage-Budget „stock“). */
    return Promise.resolve(SQ.loadSnapshot(symbol, before, { now: now(), waitSource: root.QuantShell ? 4000 : 0 })).catch(function () { return null; })
      .then(function (s) { return s && s.sessionDate === day && Array.isArray(s.points) ? s : null; });
  }

  /* ------------------------------------------------------------ Feed je Kürzel */
  var feeds = {};
  function feed(symbol) {
    var sym = String(symbol || "").toUpperCase();
    if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(sym)) return null;
    if (feeds[sym]) return feeds[sym];
    var F = { symbol: sym, cal: null, st: null, snaps: {}, bars: {}, quote: null, ticks: [], official: null, subs: [], timer: null, charts: 0,
      loadSnapshot: null, lastQuote: 0, lastBars: {}, lastSnap: {} };
    function emit() { F.subs.slice().forEach(function (fn) { try { fn(F); } catch (e) { /* eine Ansicht darf den Takt nicht beenden */ } }); }
    function snapFor(day, force) {
      var t = now();
      if (!force && F.lastSnap[day] && t - F.lastSnap[day] < 300000) return Promise.resolve(F.snaps[day]);
      F.lastSnap[day] = t;
      /* Die Seite kann ihren Tagesverlauf mitgeben (Quant/Technical: Hub); passt er nicht zum Tag, lädt der Feed selbst. */
      var p = (F.loadSnapshot ? Promise.resolve(F.loadSnapshot(day)).catch(function () { return null; }) : Promise.resolve(null))
        .then(function (s) { return s && s.sessionDate === day ? s : loadSnap(sym, day); });
      return p.then(function (s) { if (s && s.sessionDate === day) F.snaps[day] = s; return F.snaps[day] || null; });
    }
    function barsFor(day, force) {
      var t = now();
      if (!force && F.lastBars[day] && t - F.lastBars[day] < dv().BARS_MS) return Promise.resolve(F.bars[day]);
      F.lastBars[day] = t;
      return getJSON(BARS_URL + "?symbol=" + encodeURIComponent(sym) + "&day=" + day, true).then(function (d) {
        if (d && d.symbol === sym && d.usage === "DISPLAY_ONLY") F.bars[day] = d;
        return F.bars[day] || null;
      });
    }
    function quoteNow() {
      F.lastQuote = now();
      return getJSON(QUOTE_URL + "?symbols=" + encodeURIComponent(sym), true).then(function (d) {
        var it = d && d.schemaVersion === "vu-extended-quote-1.0.0" && Array.isArray(d.items) ? d.items.filter(function (x) { return x && x.symbol === sym; })[0] : null;
        if (it && isNum(it.price)) {
          F.quote = it;
          var at = Date.parse(it.at);
          if (isFinite(at)) F.ticks.push([at, it.price]);
        }
      });
    }
    function round(first) {
      F.timer = null;
      if (!F.subs.length) return;
      var hidden = root.document && root.document.hidden;
      var st = dv().state(now(), F.cal), dayChanged = !F.st || F.st.day !== st.day;
      F.st = st;
      if (dayChanged) F.ticks = [];
      var jobs = [];
      if (!hidden || first) {
        var rolling = st.live, charts = F.charts > 0, t = now();
        /* Tagesverlauf des gezeigten Tags nur für einen Chart und erst ab der Eröffnung (vorher gibt es keine Datei). */
        if (charts && t >= st.session.open) jobs.push(snapFor(st.day, first || dayChanged));
        /* Bezug der Box: der amtliche Schluss, wenn er zur Bezugssitzung gehört; sonst ihr Tagesverlauf. */
        /* Nur wenn der amtliche Schluss genau eine Sitzung zurückliegt (Abendlauf noch nicht durch); ist der Datenstand älter, gibt es
           für die Bezugssitzung keinen veröffentlichten Verlauf - dann bleibt die Prozentzahl der Box leer, ohne Abruf ins Leere. */
        var offDay = F.official && F.official.date, prevRef = dv().previousTradingDay ? dv().previousTradingDay(st.refSession, F.cal) : null;
        var needRef = st.box && offDay !== st.refSession && (!prevRef || offDay === prevRef) && !(charts && st.refSession === st.day && t >= st.session.open);
        if (needRef) jobs.push(snapFor(st.refSession, first || dayChanged));
        if (charts && (first || dayChanged || rolling)) jobs.push(barsFor(st.day, first || dayChanged));
        if (st.box && (!charts || st.refSession !== st.day)) jobs.push(barsFor(st.refSession, first || dayChanged));
        if (first || ((rolling || st.box) && t - F.lastQuote >= dv().QUOTE_MS - 500)) jobs.push(quoteNow());
      }
      emit();
      Promise.all(jobs).then(function () { F.ready = true; }, function () { F.ready = true; }).then(emit).then(function () {
        if (F.subs.length && !F.timer) F.timer = setTimeout(function () { round(false); }, dv().POINT_MS);
      });
    }
    /* Ein Chart meldet sich an, nachdem der Kopf den Feed schon gestartet hat: sofort laden, was der Chart braucht (Tagesverlauf, Balken). */
    F.kick = function () {
      if (!F.st || F.starting) return;
      if (F.timer) { clearTimeout(F.timer); F.timer = null; }
      round(true);
    };
    F.start = function () {
      if (F.timer || F.starting) return;
      F.starting = true;
      Promise.all([calendar(), ensure()]).then(function (r) { F.cal = r[0]; F.starting = false; if (dv()) round(true); });
    };
    F.sub = function (fn) {
      F.subs.push(fn);
      if (F.st) fn(F);
      F.start();
      return function () { F.subs = F.subs.filter(function (x) { return x !== fn; }); if (!F.subs.length && F.timer) { clearTimeout(F.timer); F.timer = null; } };
    };
    /** Live-Kurs aus dem Strom der Seite (reguläre Sitzung; nur Anzeige). */
    F.tick = function (price, at) {
      if (!isNum(price) || price <= 0) return;
      var t = isNum(at) ? at : now();
      F.ticks.push([t, price]);
      if (F.ticks.length > 4000) F.ticks = F.ticks.slice(-2000);
      if (F.st && F.st.live) emit();
    };
    F.setOfficial = function (o) {
      if (o && isNum(o.value) && /^\d{4}-\d{2}-\d{2}$/.test(String(o.date || ""))) { F.official = { value: o.value, date: String(o.date) }; emit(); }
    };
    /** Modell für den Chart: Linie, Vortagsschluss, live. */
    F.model = function () {
      var st = F.st;
      if (!st) return null;
      var snap = F.snaps[st.day] || null;
      /* Nichts aus der Zukunft (ein Verlauf kann bis zum Abruf weiterlaufen): erst zuschneiden, dann hängen Live-Punkte hinten an. */
      var t = now(), bisJetzt = function (p) { return p[0] <= t + 60000; };
      var regular = dv().snapshotPoints(snap).filter(bisJetzt), bars = dv().barsPoints(F.bars[st.day]).filter(bisJetzt);
      var ticks = F.ticks.filter(function (p) { return p[0] >= st.axis.from && p[0] <= st.axis.to; }).filter(bisJetzt);
      var points = dv().mergeLine(st, regular, bars, st.live ? ticks : []);
      var base = snap && isNum(snap.previousClose) ? snap.previousClose : null;
      if (!isNum(base) && F.official && F.official.date < st.day) base = F.official.value;
      return { st: st, points: points, base: base, live: st.live && points.length > 0 };
    };
    /** Inhalt der Box. */
    F.box = function () {
      var st = F.st;
      if (!st || !st.box) return null;
      var ext = dv().barsPoints(F.bars[st.refSession]).concat(dv().barsPoints(F.bars[st.day]));
      return dv().boxView(st, F.quote, ext, dv().refClose(st, F.official, F.snaps[st.refSession]));
    };
    feeds[sym] = F;
    return F;
  }

  /* ------------------------------------------------------------ Chart */
  /**
   * 1T-Chart in host. opts: {symbol, official:{value,date}, currency, height, loadSnapshot(day) -> Promise<snap>,
   * onUpdate(model)}. Liefert {dispose, tick(price, ms), feed, el}.
   */
  function mount(host, opts) {
    var o = opts || {}, doc = host && host.ownerDocument, F = feed(o.symbol);
    if (!doc || !F) return null;
    stil(doc);
    if (o.loadSnapshot) F.loadSnapshot = o.loadSnapshot;
    if (o.official) F.setOfficial(o.official);
    var box = doc.createElement("div"); box.className = "vu-day"; box.setAttribute("data-vu-day", F.symbol);
    var tip = doc.createElement("div"); tip.className = "vu-day-tip"; tip.hidden = true;
    host.replaceChildren(box);
    var geo = null, model = null, alive = true;
    function width() { return Math.max(260, Math.round(box.clientWidth || host.clientWidth || 640)); }
    function draw() {
      if (!alive) return;
      if (!box.isConnected && box.__seen) { dispose(); return; }
      if (box.isConnected) box.__seen = true;
      model = F.model();
      if (!model) return;
      model.currency = o.currency;
      var r = svg(model, { width: width(), height: o.height || HEIGHT, stage: o.stage });
      geo = r.geometry;
      box.innerHTML = r.svg; box.appendChild(tip);
      box.setAttribute("data-live", model.live ? "true" : "false");
      box.setAttribute("data-day", model.st.day);
      box.setAttribute("data-points", String(model.points.length));
      if (model.points.length) box.setAttribute("data-last", String(model.points[model.points.length - 1][1]));
      if (o.onUpdate) o.onUpdate(model);
    }
    F.charts++;
    var unsub = F.sub(draw);
    F.kick();
    function scrub(e) {
      if (!geo || !model || !model.points.length) return;
      var s = box.querySelector("svg"), rect = s.getBoundingClientRect(), cx = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) * geo.w / rect.width;
      var best = model.points[0];
      model.points.forEach(function (p) { if (Math.abs(geo.x(p[0]) - cx) < Math.abs(geo.x(best[0]) - cx)) best = p; });
      if (o.onScrub) { o.onScrub({ x: geo.x(best[0]), y: geo.y(best[1]), v: best[1], label: dv().berlinHm(best[0]) + " Uhr" }, geo, model); return; }
      tip.hidden = false; tip.textContent = money(best[1], o.currency) + " · " + dv().berlinHm(best[0]) + " Uhr";
      tip.style.left = Math.min(rect.width - 50, Math.max(50, geo.x(best[0]) * rect.width / geo.w)) + "px";
    }
    function leave() { tip.hidden = true; if (o.onScrub && geo && model) o.onScrub(null, geo, model); }
    box.addEventListener("pointermove", scrub); box.addEventListener("pointerdown", scrub); box.addEventListener("pointerleave", leave);
    if (o.onScrub) { box.addEventListener("pointerup", function (e) { if (e.pointerType !== "mouse") leave(); }); box.addEventListener("pointercancel", leave); }
    var ro = root.ResizeObserver ? new root.ResizeObserver(function () { if (geo && Math.abs(width() - geo.w) > 4) draw(); }) : null;
    if (ro) ro.observe(box);
    function dispose() { if (!alive) return; alive = false; F.charts--; unsub(); if (ro) ro.disconnect(); }
    return { el: box, feed: F, tick: F.tick, dispose: dispose, redraw: draw, model: function () { return model; } };
  }

  /* ------------------------------------------------------------ Box und Kopf */
  /* Werte direkt hinter dem Etikett, dahinter die Zeit des Kurses (deutsche Zeit, an einem anderen Tag mit Wochentag). */
  function boxHtml(v, cur, nowMs) {
    var dir = v.changePct == null ? "flat" : v.changePct > 0 ? "up" : v.changePct < 0 ? "down" : "flat";
    var t = v.at != null && dv() && dv().stamp ? dv().stamp(v.at, nowMs == null ? now() : nowMs) : "";
    return '<span class="vu-day-box-k">' + esc(v.label) + '</span><span class="vu-day-box-v"><b>' + esc(money(v.price, cur)) + "</b>" +
      (v.changePct == null ? "" : '<span class="vu-day-box-p" data-dir="' + dir + '">' + esc(pct(v.changePct)) + "</span>") +
      (t ? '<span class="vu-day-box-t">· ' + esc(t) + "</span>" : "") + "</span>";
  }

  /**
   * Box „Vorbörse“/„Nachbörse“ direkt nach `after` (oder am Ende von `into`) und Kopf-Modus an `head`.
   * opts: {symbol, official:{value,date}, currency, after: Element, into: Element, head: Element (bekommt data-vu-day-mode,
   * data-vu-day-1t), onState(st)}. Liefert {el, dispose, setOfficial, setRange(id)}.
   */
  function headBox(opts) {
    var o = opts || {}, F = feed(o.symbol), anchor = o.after || o.into, doc = anchor && anchor.ownerDocument;
    if (!doc || !F) return null;
    stil(doc);
    if (o.official) F.setOfficial(o.official);
    var el = doc.querySelector('.vu-day-box[data-vu-day-box="' + F.symbol + '"]');
    if (el && o.head && !o.head.contains(el)) el = null;
    if (!el) { el = doc.createElement("div"); el.className = "vu-day-box"; el.hidden = true; el.setAttribute("data-vu-day-box", F.symbol); el.setAttribute("role", "status"); }
    el.removeAttribute("style");   /* Platzhalter des frühen Kopfs (quant/app/stock-boot.js) trägt seine Maße inline, bis dieser Stil da ist */
    if (o.after && o.after.parentNode && el.previousSibling !== o.after) o.after.parentNode.insertBefore(el, o.after.nextSibling); else if (!o.after && o.into) o.into.appendChild(el);
    /* o.range: Zeitraum zu Beginn. Seiten mit Chart (Quant, Technical) übergeben null - die Zeile unter dem Kurs bleibt, bis der Chart
       seinen Zeitraum meldet (sonst verschwände sie kurz und käme bei 1J wieder: Layout-Verschiebung, Ladezeit-Monitor 13.12.2026). */
    var range = o.range === undefined ? "1T" : o.range, alive = true;
    function mark(st) {
      if (o.head) {
        o.head.setAttribute("data-vu-day-mode", dv().headMode(st));
        if (range === "1T") o.head.setAttribute("data-vu-day-1t", ""); else o.head.removeAttribute("data-vu-day-1t");
      }
    }
    function placeholder(st) {
      el.innerHTML = '<span class="vu-day-box-k">' + (st.box === "pre" ? "Vorbörse" : "Nachbörse") + '</span><span class="vu-day-box-v"><b>–</b></span>';
      el.hidden = false; el.setAttribute("data-kind", st.box); el.setAttribute("data-pending", "");
    }
    function draw() {
      if (!alive) return;
      if (!el.isConnected && el.__seen) { dispose(); return; }
      if (el.isConnected) el.__seen = true;
      var st = F.st;
      if (!st) return;
      mark(st);
      var v = F.box();
      /* Bis der erste Abruf durch ist, hält die Box ihren Platz (Platzhalter), statt später den Inhalt nach unten zu schieben. */
      if (!v && st.box && !F.ready && fetcher(true)) placeholder(st);
      else if (!v) { el.hidden = true; el.innerHTML = ""; el.removeAttribute("data-kind"); el.removeAttribute("data-pending"); }
      else { el.innerHTML = boxHtml(v, o.currency); el.hidden = false; el.setAttribute("data-kind", v.kind); el.removeAttribute("data-pending"); el.setAttribute("aria-label", v.label + " " + money(v.price, o.currency) + (v.changePct == null ? "" : " " + pct(v.changePct)) + (v.at != null && dv().stamp ? ", " + dv().stamp(v.at, now()) : "")); }
      if (o.onState) o.onState(st, v);
    }
    /* Sofort (ohne Feiertagskalender) Platz und Kopf-Modus setzen; der Feed bestätigt oder korrigiert gleich danach. */
    /* Platzhalter nur, wo die Kurse auch kommen können (freigegebene Herkunft; lokal und in der Vorschau nicht). */
    if (dv() && !F.st) { var st0 = dv().state(now(), null); mark(st0); if (st0.box && fetcher(true)) placeholder(st0); }
    var unsub = F.sub(draw);
    function dispose() { alive = false; unsub(); if (el.parentNode) el.parentNode.removeChild(el); }
    return { el: el, feed: F, dispose: dispose, setOfficial: F.setOfficial, range: function () { return range; },
      setRange: function (id) { range = String(id || "") === "1D" ? "1T" : String(id || ""); if (F.st) mark(F.st); } };
  }

  /**
   * Gemeinsamer Aktienkopf (assets/stock-navigator.js#head) für Variante G, eine Zeile je Seite. opts.range: "1T" für Köpfe ohne
   * Chart (Fundamental, Hedgefonds, Supertrader); sonst setzt der Chart den Zeitraum über head.setRange.
   *  - Kurs: vorläufiger Hauptsitzungskurs, solange der amtliche Schluss der Sitzung fehlt (core/session-quote.js#attach),
   *  - Box „Vorbörse“/„Nachbörse“ direkt unter dem Kurs, Kopf-Modus sitzung/ruhe,
   *  - im 1T (Zeitraum des Charts über head.setRange) keine Zeile unter dem Kurs.
   * official: {value, date} (veröffentlichter Schluss, Bezug der Box); initial: Kurs, mit dem die Seite den Kopf gesetzt hat.
   */
  function attachHead(head, ticker, official, initial, opts) {
    if (!head || !head.el || head.__vuDayHead) return null;
    head.__vuDayHead = true;
    var SQ = root.VUCore && root.VUCore.SessionQuote;
    if (SQ && SQ.attach) { try { SQ.attach(head, ticker, initial || null, root.QuantShell ? { waitSource: 4000 } : undefined); } catch (e) { /* Kopf bleibt beim amtlichen Schluss */ } }
    var pb = head.el.querySelector(".vu-shead-pricebox");
    var hb = headBox({ symbol: ticker, after: pb, head: head.el, currency: "USD", official: official,
      range: opts && opts.range !== undefined ? opts.range : null });
    if (!hb) return null;
    if (typeof head.setRange === "function") {
      var sr = head.setRange;
      head.setRange = function (r) { hb.setRange(r && r.id ? r.id : "1T"); sr.call(head, r); dropWhen(); };
    }
    /* Im 1T gibt es die Zeile „Schlusskurs … · 1 Tag · zum Vortag“ nicht (Variante G): nicht nur verborgen, sondern entfernt,
       auch wenn der Kopf sich später neu zeichnet (vorläufiger Kurs, Live-Kurs). */
    function dropWhen() { if (hb.range() === "1T") [].forEach.call(head.el.querySelectorAll(".vu-shead-when"), function (n) { n.parentNode.removeChild(n); }); }
    if (pb && root.MutationObserver) new root.MutationObserver(dropWhen).observe(pb, { childList: true, subtree: true });
    dropWhen();
    var setPrice = head.setPrice;
    /* Spätere amtliche Schlüsse (Seite lädt nach) werden Bezug der Box. */
    head.setPrice = function (p) {
      setPrice.call(head, p);
      if (p && p.kind === "close" && typeof p.value === "number" && (p.currency || "USD") === "USD") {
        var d = /^\d{4}-\d{2}-\d{2}$/.test(String(p.date || "")) ? p.date : (function (m) { return m ? m[3] + "-" + m[2] + "-" + m[1] : null; })(/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(p.at || "")));
        if (d) hb.setOfficial({ value: p.value, date: d });
      }
    };
    var dispose = head.dispose;
    head.dispose = function () { hb.dispose(); if (dispose) dispose.apply(head, arguments); };
    return hb;
  }

  /** Kopf-Modus ohne Feed-Abruf: "sitzung" in der Hauptsitzung, sonst "ruhe". */
  function headMode(t, calendarObj) { var D = dv(); return D ? D.headMode(D.state(isNum(t) ? t : now(), calendarObj || null)) : "ruhe"; }

  /** Tests/QA: Abruf und Uhr ersetzen ({fetch, now}). */
  function configure(c) { if (c && "fetch" in c) conf.fetch = c.fetch; if (c && "now" in c) conf.now = c.now; return conf; }
  function reset() { Object.keys(feeds).forEach(function (k) { if (feeds[k].timer) clearTimeout(feeds[k].timer); delete feeds[k]; }); calP = null; }

  return { VERSION: VERSION, HEIGHT: HEIGHT, ensure: ensure, svg: svg, mount: mount, headBox: headBox, attachHead: attachHead, headMode: headMode, feed: feed, boxHtml: boxHtml,
    configure: configure, reset: reset, money: money };
});
