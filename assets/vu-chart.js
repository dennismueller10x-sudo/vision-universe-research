/* =========================================================================
   VISION UNIVERSE — assets/vu-chart.js            Kurschart (VU3 UI-System)

   Ein Kurschart fuer alle Welten. Vorbild ist der Verbraucher-Chart der
   Discover-Aktienseite (discover/ui/microchart.js#renderRange): eine
   durchgehende Linie ueber echte Kurse, Startlinie beim ersten Kurs
   (gestrichelt), Kursachse rechts (Hoch, Tief, letzter Kurs), Datum
   unten, Punkt am letzten Kurs. Seit dem Redesign (C06): schwarze Linie,
   neongruene Flaeche, neongruener Punkt mit Rand; Richtung steht in
   data-direction und in der Kursbewegung, nicht in der Linienfarbe.

   Dazu: Zeitraum-Leiste (.vu-ranges) und Fingerspur (Tippen/Ziehen zeigt
   Kurs und Datum). Daten kommen immer vom Aufrufer; der Chart rechnet
   nichts um und erfindet keinen Punkt.

   Browser: globalThis.VUChart; Node (Tests): module.exports.
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUChart = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var VERSION = "vu-chart-2.5.0";
  /* C06: gleiche Zeitleiste in allen Welten (Folie A3, Regel 2). */
  var RANGES = Object.freeze(["1T", "1W", "1M", "6M", "1J", "3J", "5J", "Max"]); /* Owner 18.11.2026: 1T 1W 1M 6M 1J 3J 5J Max überall */
  /* Hauptleiste fest in dieser Reihenfolge und mit diesen Beschriftungen (Chartstandard, core/chart-standard.js#PRIMARY);
     alles andere (3M, YTD, 10J, 5T ...) steht hinter "Mehr". Alte Kennungen werden auf die kanonischen abgebildet. */
  var ALIAS = { "1D": "1T", "5D": "1W", "5T": "1W", "1Y": "1J", "3Y": "3J", "5Y": "5J", "MAX": "Max", "ALL": "Max" };
  var EXTRA_ORDER = ["3M", "YTD", "10J", "10Y"];
  function canonRange(id) { var s = String(id || ""); return ALIAS[s.toUpperCase()] || ALIAS[s] || s; }
  /** Rang einer Kennung: Hauptleiste 0-7, weitere dahinter. */
  function rangeRank(id) {
    var c = canonRange(id), p = RANGES.indexOf(c);
    if (p >= 0) return p;
    var e = EXTRA_ORDER.indexOf(c);
    return RANGES.length + (e >= 0 ? e : EXTRA_ORDER.length);
  }
  function isPrimaryRange(id) { return RANGES.indexOf(canonRange(id)) >= 0; }
  var fillSeq = 0;
  var NS = "http://www.w3.org/2000/svg";
  var CUR = { USD: "$", EUR: "€", GBP: "£", CHF: "CHF" };

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function clean(points) {
    return (points || []).filter(function (p) { return p && typeof p[0] === "string" && isNum(p[1]) && isFinite(Date.parse(p[0])); });
  }
  function fmt(v) { return v >= 1000 ? Math.round(v).toLocaleString("de-DE") : v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function money(v, cur) { var c = CUR[cur] || cur || ""; return fmt(v) + (c ? " " + c : ""); }
  function isIntraday(p) { return p.length > 1 && p[0][0].length > 10 && p[0][0].slice(0, 10) === p[p.length - 1][0].slice(0, 10); }
  function dateLabel(iso, intraday) {
    if (intraday && iso.length > 10) return iso.slice(11, 16);
    return iso.slice(8, 10) + "." + iso.slice(5, 7) + "." + iso.slice(2, 4);
  }
  /* Beschriftung der Zeitachse nach Spanne (Owner 18.11.2026: „unten das Jahr“): ab zwei Jahren das Jahr, ab drei Monaten
     Monat und Jahr, darunter Tag und Monat; Intraday die Uhrzeit. Tooltip und Vorlesetext behalten das volle Datum. */
  var MON = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
  function tickLabel(iso, intraday, spanDays) {
    if (intraday && iso.length > 10) return iso.slice(11, 16);
    if (spanDays >= 730) return iso.slice(0, 4);
    if (spanDays >= 90) return MON[Number(iso.slice(5, 7)) - 1] + " " + iso.slice(2, 4);
    return iso.slice(8, 10) + "." + iso.slice(5, 7) + ".";
  }
  /* Langer Name eines Zeitraums für die Zeile unter dem Kurs („3 Jahre · seit 17.11.2023“). */
  var LONG = { "1T": "1 Tag", "1W": "1 Woche", "1M": "1 Monat", "3M": "3 Monate", "6M": "6 Monate", "YTD": "seit Jahresbeginn", "1J": "1 Jahr", "3J": "3 Jahre", "5J": "5 Jahre", "10J": "10 Jahre", "Max": "Maximum" };
  /**
   * Veränderung im gezeigten Zeitraum (Owner 18.11.2026: die Zahl neben dem Kurs folgt dem Zeitraum).
   * Erster gegen letzten Punkt des Fensters; bei 1T gegen den Bezug (Vortagesschluss), wenn die Geometrie einen trägt.
   * @returns {{pct:number|null, label:string, since:string}} label: „3 Jahre · seit 17.11.2023“, bei 1T „1 Tag · zum Vortag“.
   */
  function rangeChange(id, g) {
    var c = canonRange(id), name = LONG[c] || String(id || "");
    if (!g || !isNum(g.last)) return { pct: null, label: name, since: "" };
    var from = c === "1T" && isNum(g.base) ? g.base : g.first;
    var pct = isNum(from) && from > 0 ? (g.last / from - 1) * 100 : null;
    var t0 = g.pts && g.pts[0] ? g.pts[0].t : "";
    var since = c === "1T" ? "zum Vortag" : t0 ? "seit " + t0.slice(8, 10) + "." + t0.slice(5, 7) + "." + t0.slice(0, 4) : "";
    return { pct: pct, label: [name, since].filter(Boolean).join(" · "), since: since };
  }

  /* x-Marken: Anfang, Mitte, Ende; eine Marke, die der vorigen naeher als ~44 px kommt (Intraday kurz nach der Eroeffnung:
     09:30, 10:00, 10:40), entfaellt. Die letzte bleibt, die mittlere weicht zuerst. */
  function xTicks(p, X, right) {
    var idx = [0, Math.floor((p.length - 1) / 2), p.length - 1], T = idx.map(function (i) { return { x: X(p[i][0]), t: p[i][0] }; });
    var min = 44;
    if (T[1].x - T[0].x < min || T[2].x - T[1].x < min) T.splice(1, 1);
    if (T.length === 2 && T[1].x - T[0].x < min) T.splice(1, 1);
    return T;
  }

  /** Geometrie ohne DOM (fuer Tests und den Zeichner): Pfad, Achsen, Richtung. */
  function geometry(points, opt) {
    var p = clean(points), o = opt || {};
    if (p.length < 2) return null;
    var w = o.width || 640, h = o.height || 260;
    var padTop = 14, padBottom = 26, padL = 2, padR = o.axis === false ? 2 : o.axis === "x" ? 12 : 58; /* "x" (Bühne der Aktienseite): nur die Zeitachse, die Linie läuft über die volle Breite */
    var vals = p.map(function (x) { return x[1]; });
    var base = isNum(o.base) ? o.base : vals[0];
    /* Kursmarken (Einstieg, Stop, Ziel) liegen im Bild, damit keine Linie am Rand klebt. */
    var levels = (o.levels || []).filter(function (l) { return l && isNum(l.value); });
    /* extent: Werte, die im Bild liegen sollen, ohne gezeichnet zu werden (Marken, die der Aufrufer selbst zeichnet). */
    var extra = (isNum(o.base) ? [base] : []).concat(levels.map(function (l) { return l.value; }), (o.extent || []).filter(isNum));
    var lo = Math.min.apply(null, vals.concat(extra)), hi = Math.max.apply(null, vals.concat(extra));
    if (lo === hi) { lo -= 1; hi += 1; }
    var log = o.log === true || (o.log !== false && lo > 0 && hi / lo > 15);
    var tr = log ? Math.log : function (v) { return v; };
    var span = tr(hi) - tr(lo), yLo = tr(lo) - span * 0.06, yHi = tr(hi) + span * 0.06;
    var t0 = Date.parse(p[0][0]), t1 = Date.parse(p[p.length - 1][0]), ts = Math.max(1, t1 - t0);
    /* Intraday: die x-Achse darf die ganze Sitzung zeigen (sessionEnd), damit ein halber Tag nicht gestreckt wirkt. */
    if (o.sessionEnd && isFinite(Date.parse(o.sessionEnd))) ts = Math.max(ts, Date.parse(o.sessionEnd) - t0);
    var X = function (iso) { return padL + ((Date.parse(iso) - t0) / ts) * (w - padL - padR); };
    var Y = function (v) { return h - padBottom - ((tr(v) - yLo) / (yHi - yLo)) * (h - padTop - padBottom); };
    var d = "", pts = [];
    p.forEach(function (pt, i) { var x = X(pt[0]), y = Y(pt[1]); pts.push({ x: x, y: y, t: pt[0], v: pt[1] }); d += (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1) + " "; });
    var last = vals[vals.length - 1];
    return {
      w: w, h: h, padR: padR, padBottom: padBottom, log: log, d: d.trim(), pts: pts, base: base, baseY: Y(base),
      direction: last > base ? "up" : last < base ? "down" : "flat", first: vals[0], last: last, hi: hi, lo: lo,
      yTicks: [hi, lo].map(function (v) { return { v: v, y: Y(v) }; }).concat([{ v: last, y: Y(last), last: true }]),
      xTicks: xTicks(p, X, w - padR), spanDays: (t1 - t0) / 864e5,
      intraday: isIntraday(p), y: Y,
      levels: levels.map(function (l) { return { value: l.value, label: l.label || "", tone: l.tone || "", y: Y(l.value) }; })
    };
  }

  /** Hoehe des Aktiencharts in px: EINE Regel fuer alle Welten (quant/app/chart.js fuer Quant und Technical; Discover kann sie
   *  uebernehmen). Nur Darstellung - Reihe, Skala und Marken rechnet geometry() unveraendert auf diese Hoehe.
   *  Telefon (unter 760 px Breite): 35,5 % der Bildschirmhoehe, mindestens 180 px (Wert bis 14.11.2026), hoechstens 300 px
   *  (390x844 -> 300, 390x664 -> 236, 320x568 -> 202): Chart und Zeitraumleiste passen zwischen Kopf und Dock.
   *  Breit: 300 px (Wert bis 14.11.2026); ist die Chartflaeche selbst mindestens 900 px breit (plotWidth, volle Inhaltsbreite),
   *  40 % der Bildschirmhoehe, mindestens 300 px, hoechstens 400 px. In einer Spalte bleibt es bei 300 px.
   *  Ohne bekannte Bildschirmhoehe (Tests ohne Browser) gelten die bisherigen 180/300 px. */
  function stockHeight(vw, vh, plotWidth) {
    var phone = isNum(vw) && vw < 760, min = phone ? 180 : 300;
    if (!isNum(vh) || vh <= 0 || (!phone && !(isNum(plotWidth) && plotWidth >= 900))) return min;
    return Math.max(min, Math.min(phone ? 300 : 400, Math.round(vh * (phone ? 0.355 : 0.4))));
  }

  function el(name, attrs) { var n = root.document.createElementNS(NS, name); for (var k in attrs) n.setAttribute(k, attrs[k]); return n; }

  /** SVG-Knoten des Charts oder null (zu wenig echte Punkte). */
  function render(points, opt) {
    var o = opt || {}, g = geometry(points, o);
    if (!g) return null;
    var label = (o.label ? o.label + ": " : "") + "Kursverlauf von " + dateLabel(g.pts[0].t, g.intraday) + " bis " + dateLabel(g.pts[g.pts.length - 1].t, g.intraday) +
      ", " + fmt(g.first) + " auf " + fmt(g.last) + (g.log ? ", logarithmische Kursachse" : "");
    var svg = el("svg", { viewBox: "0 0 " + g.w + " " + g.h, role: "img", "aria-label": label, "data-direction": g.direction, "data-scale": g.log ? "log" : "linear" });
    /* C06 (Redesign 11/2026): schwarze Linie, darunter eine neongrüne Fläche, die nach unten ausläuft. */
    var gid = "vu-chart-fill-" + (++fillSeq), defs = el("defs", {}), grad = el("linearGradient", { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 });
    grad.appendChild(el("stop", { offset: 0, "stop-color": "#c8f531", "stop-opacity": ".55" }));
    grad.appendChild(el("stop", { offset: 1, "stop-color": "#c8f531", "stop-opacity": "0" }));
    defs.appendChild(grad); svg.appendChild(defs);
    var fp = g.pts[0], lpx = g.pts[g.pts.length - 1], floor = (g.h - g.padBottom).toFixed(1);
    svg.appendChild(el("path", { class: "vu-chart-area", d: g.d + " L" + lpx.x.toFixed(1) + " " + floor + " L" + fp.x.toFixed(1) + " " + floor + "Z", fill: "url(#" + gid + ")" }));
    svg.appendChild(el("line", { class: "vu-chart-base", x1: 2, x2: g.w - g.padR, y1: g.baseY.toFixed(1), y2: g.baseY.toFixed(1) }));
    svg.appendChild(el("path", { class: "vu-chart-line", d: g.d, "vector-effect": "non-scaling-stroke" }));
    g.levels.forEach(function (l) {
      var gl = el("g", { class: "vu-chart-level", "data-tone": l.tone });
      gl.appendChild(el("line", { x1: 2, x2: g.w - g.padR, y1: l.y.toFixed(1), y2: l.y.toFixed(1) }));
      if (l.label) { var lt = el("text", { x: 4, y: (l.y - 5).toFixed(1) }); lt.textContent = l.label + " " + fmt(l.value); gl.appendChild(lt); }
      svg.appendChild(gl);
    });
    var lp = g.pts[g.pts.length - 1];
    svg.appendChild(el("circle", { class: "vu-chart-dot", cx: lp.x.toFixed(1), cy: lp.y.toFixed(1), r: 5 }));
    if (o.axis !== false) {
      /* Der letzte Kurs zuerst; Hoch oder Tief, die naeher als 14 px daneben laegen, entfallen (keine uebereinander gedruckten Zahlen). */
      var used = [];
      if (o.axis !== "x") g.yTicks.slice().sort(function (a, b) { return (b.last ? 1 : 0) - (a.last ? 1 : 0); }).forEach(function (t) {
        if (used.some(function (u) { return Math.abs(u - t.y) < 14; })) return;
        used.push(t.y);
        var tx = el("text", { class: "vu-chart-axis", x: g.w - g.padR + 8, y: (t.y + 4).toFixed(1) });
        if (t.last) tx.setAttribute("font-weight", "800");
        tx.textContent = fmt(t.v); svg.appendChild(tx);
      });
      g.xTicks.forEach(function (t, i) {
        var tx = el("text", { class: "vu-chart-axis", x: (o.axis !== "x" ? t.x : Math.max(18, Math.min(g.w - 18, t.x))).toFixed(1), y: g.h - 6, "text-anchor": i === 0 ? "start" : i === g.xTicks.length - 1 ? "end" : "middle" });
        tx.textContent = tickLabel(t.t, g.intraday, g.spanDays); svg.appendChild(tx);
      });
    }
    svg.__vuGeometry = g;
    return svg;
  }

  /**
   * Chart mit Zeitraum-Leiste in host.
   * o.ranges: [{id, label, points?: [[iso, v]], load?: () => Promise<points>, base?, sessionEnd?, disabled?, reason?}]
   * o.initial: id; o.currency; o.label; o.height (Standard: 300 Desktop, 220 mobil); o.onRange(id, geometry)
   * o.extent: Werte, die im Bild bleiben (eigene Marken des Aufrufers); spaeter ueber api.setExtent(werte).
   * r.custom(el, {w,h}) -> {dispose}: der Zeitraum zeichnet sich selbst in el (Variante G: 1T aus assets/vu-day-chart.js); onRange(id, null).
   * o.onSelect(id): nur bei einer Wahl des Nutzers (Chartstandard: gemerkter Zeitraum, core/chart-standard.js).
   * o.axis: "x" nur Zeitachse; o.onScrub(punkt|null, geometry): der Aufrufer zeigt den berührten Kurs selbst (dann ohne Hinweisfeld).
   * Ein Zeitraum mit `disabled` bleibt an seinem Platz sichtbar und abgeschaltet, `reason` steht im Titel.
   */
  function mount(host, o) {
    if (!host) return { dispose: function () {} };
    var doc = host.ownerDocument, alive = true;
    /* Feste Reihenfolge (stabil: gleiche Rangzahl behaelt die Reihenfolge des Aufrufers) und einheitliche Beschriftung. */
    var given = (o && o.ranges || []).filter(Boolean);
    /* o.fullBar (Owner 18.11.2026): jede Hauptkennung steht an ihrem Platz; was die Seite nicht zeichnen kann, bleibt grau mit Grund. */
    if (o && o.fullBar) RANGES.forEach(function (id) {
      if (given.some(function (r) { return canonRange(r.id) === id; })) return;
      given.push({ id: id, disabled: true, reason: id === "1T" ? "Für diese Aktie liegt kein Tagesverlauf vor." : "Für diesen Zeitraum liegen keine Kurse vor." });
    });
    var ranges = given.map(function (r, i) { return { r: r, i: i }; })
      .sort(function (a, b) { return rangeRank(a.r.id) - rangeRank(b.r.id) || a.i - b.i; }).map(function (x) { return x.r; });
    var extras = ranges.filter(function (r) { return !isPrimaryRange(r.id); });
    var box = doc.createElement("div"); box.className = "vu-chart" + (o.bleed === false ? "" : " vu-chart--bleed");
    var plot = doc.createElement("div"); plot.className = "vu-chart-plot"; plot.style.position = "relative";
    var tip = doc.createElement("div"); tip.className = "vu-chart-tip"; tip.hidden = true;
    var bar = doc.createElement("div"); bar.className = "vu-ranges"; bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Zeitraum"); bar.tabIndex = 0; /* waagrecht scrollbar auf schmalen Schirmen: per Tastatur erreichbar */
    box.appendChild(plot); plot.appendChild(tip);
    if (ranges.length > 1) box.appendChild(bar);
    host.replaceChildren(box);
    var current = null, cache = {}, svg = null, cross = null;
    ranges.forEach(function (r) {
      var b = doc.createElement("button"); b.type = "button"; b.textContent = isPrimaryRange(r.id) ? canonRange(r.id) : (r.label || r.id); b.dataset.range = r.id;
      if (!isPrimaryRange(r.id)) { b.hidden = true; b.className = "vu-ranges-extra"; }
      b.setAttribute("aria-pressed", "false");
      if (r.disabled) { b.disabled = true; if (r.reason) b.title = r.reason; }
      b.addEventListener("click", function () { if (r.disabled) return; show(r.id); if (o.onSelect) o.onSelect(r.id); });
      bar.appendChild(b);
    });
    var more = null;
    if (extras.length) {
      more = doc.createElement("button"); more.type = "button"; more.textContent = "Mehr"; more.className = "vu-ranges-more"; more.setAttribute("aria-expanded", "false");
      more.addEventListener("click", function () { var open = more.getAttribute("aria-expanded") !== "true"; more.setAttribute("aria-expanded", String(open)); [].forEach.call(bar.querySelectorAll(".vu-ranges-extra"), function (b) { b.hidden = !open; }); });
      bar.appendChild(more);
    }
    function size() { var w = Math.max(280, Math.round(plot.clientWidth || host.clientWidth || 640)); return { w: w, h: o.height || (w < 560 ? 220 : 300) }; }
    var customView = null;
    function draw(r, pts) {
      var s = size();
      if (customView) { try { customView.dispose(); } catch (e) { /* weiter */ } customView = null; }
      /* Variante G (Owner 12.12.2026): ein Zeitraum mit `custom` zeichnet sich selbst (1T: assets/vu-day-chart.js). */
      if (r.custom) {
        if (svg) svg.remove();
        tip.hidden = true;
        svg = doc.createElement("div"); svg.className = "vu-chart-custom"; plot.insertBefore(svg, tip);
        customView = r.custom(svg, s) || null; box.dataset.direction = "flat";
        if (o.onRange) o.onRange(r.id, null);
        return;
      }
      var node = render(pts, { width: s.w, height: s.h, base: r.base, sessionEnd: r.sessionEnd, label: o.label, log: r.log, levels: r.levels || o.levels, extent: o.extent, axis: o.axis });
      if (svg) svg.remove();
      tip.hidden = true;
      if (!node) { svg = doc.createElement("div"); svg.className = "vu-chart-empty"; svg.textContent = "Für diesen Zeitraum liegen keine Kurse vor."; plot.appendChild(svg); box.dataset.direction = "flat"; return; }
      svg = node; plot.insertBefore(svg, tip);
      box.dataset.direction = node.getAttribute("data-direction");
      cross = el("line", { class: "vu-chart-cross", y1: 0, y2: s.h - 26, x1: 0, x2: 0, visibility: "hidden" });
      svg.appendChild(cross);
      if (o.onRange) o.onRange(r.id, node.__vuGeometry);
    }
    function show(id) {
      var usable = ranges.filter(function (x) { return !x.disabled; });
      var r = usable.filter(function (x) { return x.id === id; })[0] || usable[0];
      if (!r) return;
      current = r.id;
      if (more && !isPrimaryRange(r.id) && more.getAttribute("aria-expanded") !== "true") more.click();
      [].forEach.call(bar.children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.range === current)); });
      if (r.custom) { draw(r, null); return; }
      var got = r.points ? Promise.resolve(r.points) : cache[r.id] || (cache[r.id] = Promise.resolve(r.load ? r.load() : []).catch(function () { return []; }));
      got.then(function (pts) { if (alive && current === r.id) { r.points = pts; draw(r, pts); } });
    }
    function scrub(e) {
      if (!svg || !svg.__vuGeometry) return;
      var g = svg.__vuGeometry, rect = svg.getBoundingClientRect(), cx = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
      var x = cx * g.w / rect.width, best = g.pts[0];
      g.pts.forEach(function (p) { if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p; });
      cross.setAttribute("x1", best.x.toFixed(1)); cross.setAttribute("x2", best.x.toFixed(1)); cross.setAttribute("visibility", "visible");
      if (o.onScrub) { o.onScrub(best, g); return; }
      tip.hidden = false; tip.textContent = money(best.v, o.currency) + " · " + dateLabel(best.t, g.intraday);
      tip.style.left = Math.min(rect.width - 60, Math.max(60, best.x * rect.width / g.w)) + "px";
    }
    function leave() { tip.hidden = true; if (cross) cross.setAttribute("visibility", "hidden"); if (o.onScrub && svg && svg.__vuGeometry) o.onScrub(null, svg.__vuGeometry); }
    plot.addEventListener("pointermove", scrub);
    plot.addEventListener("pointerdown", scrub);
    plot.addEventListener("pointerleave", leave);
    if (o.onScrub) { plot.addEventListener("pointerup", function (e) { if (e.pointerType !== "mouse") leave(); }); plot.addEventListener("pointercancel", leave); }
    var ro = root.ResizeObserver ? new root.ResizeObserver(function () { var r = ranges.filter(function (x) { return x.id === current; })[0]; if (r && r.points && svg && svg.__vuGeometry && Math.abs(size().w - svg.__vuGeometry.w) > 4) draw(r, r.points); }) : null;
    if (ro) ro.observe(plot);
    show(o.initial || (ranges[0] && ranges[0].id));
    function setExtent(values) {
      o.extent = values || [];
      var r = ranges.filter(function (x) { return x.id === current; })[0];
      if (r && r.points && !r.custom) draw(r, r.points);
    }
    return { show: show, setExtent: setExtent, el: box, current: function () { return current; },
      dispose: function () { alive = false; if (ro) ro.disconnect(); if (customView) customView.dispose(); box.remove(); } };
  }


  /**
   * C06 im Kleinformat (Aktienzeile C10): dieselbe Zeichnung ohne Achse, Gitter und Startlinie.
   * Rein als Text (kein DOM), damit Listen sie ohne Zusatzarbeit einsetzen koennen. Werte kommen vom
   * Aufrufer; weniger als zwei echte Werte ergeben "" (kein erfundener Verlauf).
   */
  function sparkline(values, opt) {
    var o = opt || {}, v = (values || []).filter(isNum);
    if (v.length < 2) return "";
    var w = o.width || 74, h = o.height || 32, pad = 3;
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v);
    if (lo === hi) { lo -= 1; hi += 1; }
    var X = function (i) { return i * (w - 6) / (v.length - 1); };
    var Y = function (x) { return pad + (h - 2 * pad) * (1 - (x - lo) / (hi - lo)); };
    var d = v.map(function (x, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(x).toFixed(1); }).join(" ");
    var id = "vu-spark-" + (++fillSeq), lx = X(v.length - 1).toFixed(1), ly = Y(v[v.length - 1]).toFixed(1);
    return '<svg class="vu-spark" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true" focusable="false" style="overflow:visible">' +
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8f531" stop-opacity=".55"/><stop offset="1" stop-color="#c8f531" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + d + " L" + lx + " " + h + " L0 " + h + 'Z" fill="url(#' + id + ')"/>' +
      '<path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle cx="' + lx + '" cy="' + ly + '" r="3.5" fill="#c8f531" stroke="currentColor" stroke-width="2"/></svg>';
  }

  return Object.freeze({ VERSION: VERSION, RANGES: RANGES, canonRange: canonRange, rangeRank: rangeRank, rangeChange: rangeChange, tickLabel: tickLabel, geometry: geometry, render: render, mount: mount, money: money, sparkline: sparkline, stockHeight: stockHeight });
});
