/* =========================================================================
   VISION UNIVERSE — assets/vu-tagesspanne.js     1T für Aktien ohne Kurse im Tagesverlauf (Europa)

   Owner 22.12.2026: Der einzelne Tagesbalken auf 1T sah bei deutschen und europäischen Aktien „kacke“ aus. Für Börsen
   ohne Intraday zeigt 1T stattdessen die Tagesspanne: ein waagrechter Balken von Tief bis Hoch, darauf Eröffnung (Strich),
   Schluss (Punkt in Akzentfarbe) und Vortagesschluss (dünne gestrichelte Linie); der Abschnitt Eröffnung → Schluss ist
   grün bei Plus, rot bei Minus. Tief und Hoch stehen an den Enden, darunter klein dieselbe Zeile wie bisher
   (Eröffnung · Hoch · Tief · Schluss · Vortag). Die Höhe ist die des Charts (size.h), damit beim Wechsel nichts springt.
   Ohne echten Tagesbalken (nur Schluss, z. B. ergänzter Schlusskurs) spannt der Balken Vortag → Schluss; Eröffnung,
   Hoch und Tief werden dann nie erfunden.

   US-Aktien mit Intraday zeichnen 1T weiter über assets/vu-day-chart.js; diese Datei wird nur für Europa gerufen:
   aktie/europa.js#drawDay (/aktie/) und discover/ui/detail.js#tagesSpanne (Discover-Detailseite). Eingang t: discover/engines/europe-detail.js#lastSession (date, open, high, low, close, previousClose, ohlc, fill).

   UMD: Browser (globalThis.VUAktieTagesspanne), Node (Tests: layout ohne DOM).
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUAktieTagesspanne = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var UP = "#c8f531", DOWN = "#c4281c";
  var TRACK_H = 12, ROW = 36, NOTE_FS = 12;

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  /* Geschätzte Textbreite (Inter/System, Ziffern); reicht für Kollisionen und das Umbrechen des Hinweises. */
  function textW(s, fs, bold) { return String(s).length * fs * (bold ? 0.62 : 0.56); }

  function deDate(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); return m ? m[3] + "." + m[2] + "." : ""; }
  function deNum(v) { return isNum(v) ? v.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".") : "–"; }

  /**
   * Geometrie ohne DOM (testbar). t: letzter Handelstag, w/h: Größe des Charts.
   * @returns {null|{w,h,x0,x1,trackY,dir,color,fill:{from,to},markers:Array,labels:Array,note:Array<string>,noteY:Array<number>}}
   */
  function layout(t, w, h, fmt, opt) {
    if (!t || !isNum(t.close)) return null;
    var num = fmt && fmt.num ? function (v) { return fmt.num(v, 2); } : deNum;
    var money = opt && opt.money ? opt.money : function (v) { return num(v) + " €"; };
    var ohlc = !!t.ohlc && isNum(t.open) && isNum(t.high) && isNum(t.low);
    var prev = isNum(t.previousClose) ? t.previousClose : null;
    var lo = ohlc ? t.low : Math.min(t.close, prev == null ? t.close : prev);
    var hi = ohlc ? t.high : Math.max(t.close, prev == null ? t.close : prev);
    /* Skala: Spanne plus Vortag (kann bei einer Kurslücke außerhalb liegen), mindestens 0,5 % des Kurses, damit ein
       ruhiger Tag nicht zu einem Strich wird und ein Tag ohne Bewegung nicht durch null teilt. */
    var dLo = Math.min(lo, prev == null ? lo : prev), dHi = Math.max(hi, prev == null ? hi : prev);
    var minSpan = t.close * 0.005;
    if (dHi - dLo < minSpan) { var mid = (dHi + dLo) / 2; dLo = mid - minSpan / 2; dHi = mid + minSpan / 2; }
    var padX = Math.max(30, Math.min(56, w * 0.08)), X = function (v) { return padX + (v - dLo) / (dHi - dLo) * (w - 2 * padX); };

    /* Hinweis unten, eine oder zwei Zeilen je nach Breite. */
    var datum = deDate(t.date) || (fmt && fmt.dateShort ? fmt.dateShort(t.date) : "");
    var head = (ohlc ? "Tagesspanne am " : "Schlusskurs am ") + datum, tail = "Kurse im Tagesverlauf gibt es für diese Börse nicht";
    var one = head + " · " + tail;
    var note = textW(one, NOTE_FS) <= w - 4 ? [one] : [head, tail];
    var noteY = note.length === 1 ? [h - 6] : [h - 22, h - 6];
    var noteTop = noteY[0] - NOTE_FS - 6;
    var dir = ohlc ? (t.close >= t.open ? "up" : "down") : (prev != null && t.close < prev ? "down" : "up");
    var from = ohlc ? t.open : (prev == null ? t.close : prev);
    var markers = [];
    if (ohlc) markers.push({ kind: "open", x: X(t.open), v: t.open });
    if (prev != null) markers.push({ kind: "prev", x: X(prev), v: prev });
    markers.push({ kind: "close", x: X(t.close), v: t.close });

    /* Beschriftungen: zweizeilig (Name klein, Wert), oben Schluss und Vortag, unten Tief, Eröffnung, Hoch.
       Überdeckt eine Beschriftung eine frühere derselben Seite, rückt sie eine Zeile weiter nach außen. */
    var want = [{ id: "close", side: "top", name: "Schluss", value: money(t.close), x: X(t.close), strong: true }];
    if (prev != null) want.push({ id: "prev", side: "top", name: "Vortag", value: money(prev), x: X(prev) });
    if (ohlc) {
      want.push({ id: "low", side: "bottom", name: "Tief", value: money(t.low), x: X(t.low), align: "start" });
      want.push({ id: "high", side: "bottom", name: "Hoch", value: money(t.high), x: X(t.high), align: "end" });
      want.push({ id: "open", side: "bottom", name: "Eröffnung", value: money(t.open), x: X(t.open) });
    }
    /* Gleiche Werte auf derselben Seite werden eine Beschriftung („Tief · Eröffnung“), statt sich zu überdecken. */
    var merged = [];
    want.forEach(function (l) {
      var same = merged.filter(function (m) { return m.side === l.side && m.value === l.value; })[0];
      if (same) { same.name += " · " + l.name; if (!same.align) same.align = l.align; } else merged.push(Object.assign({}, l));
    });
    var placed = [];
    merged.forEach(function (l) {
      var lw = Math.max(textW(l.name, 11), textW(l.value, 13, true)) + 8;
      var want0 = l.align === "start" ? l.x - 4 : l.align === "end" ? l.x - lw + 4 : l.x - lw / 2;
      want0 = Math.max(0, Math.min(w - lw, want0));
      /* Je Zeile die freie Lage, die der Marke am nächsten liegt; Zeile 0, solange sie höchstens 24 px verschiebt. */
      function spot(row) {
        var busy = placed.filter(function (p) { return p.side === l.side && p.row === row; });
        var cands = [want0];
        busy.forEach(function (p) { cands.push(p.left - lw - 2, p.left + p.width + 2); });
        var best = null;
        cands.forEach(function (c) {
          if (c < 0 || c + lw > w) return;
          if (busy.some(function (p) { return c < p.left + p.width && p.left < c + lw; })) return;
          if (best === null || Math.abs(c - want0) < Math.abs(best - want0)) best = c;
        });
        return best;
      }
      var s0 = spot(0), s1 = spot(1), row = 0, left = s0;
      if (s0 === null || Math.abs(s0 - want0) > 24) {
        if (s1 !== null && (s0 === null || Math.abs(s1 - want0) <= Math.abs(s0 - want0))) { row = 1; left = s1; }
        else if (s0 === null) { row = 1; left = want0; }
      }
      /* Textanker: Tief linksbündig, Hoch rechtsbündig, sonst mittig, am Rand bündig. */
      var anchor = "middle", ax = left + lw / 2;
      if (left <= 0 || (l.align === "start" && left === want0)) { anchor = "start"; ax = left + 4; }
      else if (left + lw >= w || (l.align === "end" && left === want0)) { anchor = "end"; ax = left + lw - 4; }
      placed.push({ id: l.id, side: l.side, row: row, left: left, width: lw, name: l.name, value: l.value, x: l.x, strong: !!l.strong, anchor: anchor, ax: ax });
    });
    /* Balken senkrecht mittig: der Block aus belegten Zeilen oben, Spur und belegten Zeilen unten steht mittig über dem Hinweis. */
    var rows = function (side) { return placed.filter(function (p) { return p.side === side; }).reduce(function (m, p) { return Math.max(m, p.row + 1); }, 0); };
    var upR = rows("top"), downR = rows("bottom"), block = (upR + downR) * ROW + TRACK_H;
    var noteTop = noteY[0] - NOTE_FS - 6, top0 = 8 + Math.max(0, (noteTop - 8 - block) / 2);
    var trackY = Math.round(top0 + upR * ROW + TRACK_H / 2);
    placed.forEach(function (l) {
      var off = (l.row + 1) * ROW;
      l.nameY = l.side === "top" ? trackY - TRACK_H / 2 - off + 12 : trackY + TRACK_H / 2 + off - 20;
      l.valueY = l.side === "top" ? trackY - TRACK_H / 2 - off + 28 : trackY + TRACK_H / 2 + off - 4;
    });
    return { w: w, h: h, x0: X(lo), x1: X(hi), trackY: trackY, dir: dir, color: dir === "down" ? (opt && opt.down) || DOWN : UP, ohlc: ohlc,
      fill: { from: Math.min(X(from), X(t.close)), to: Math.max(X(from), X(t.close)) }, markers: markers, labels: placed, note: note, noteY: noteY };
  }

  /**
   * Zeichnet die Tagesspanne in el. F: VUStockSheet.fmt (num, money, dateShort, pct).
   * opt: {money(v) -> Text (z. B. Discover in der Anzeigewährung), facts: false ohne die Faktenzeile, className fürs SVG}.
   * @returns {{dispose:function, svg}}
   */
  function draw(el, t, size, F, opt) {
    var o = opt || {};
    var doc = el.ownerDocument || root.document, ns = "http://www.w3.org/2000/svg";
    var w = Math.max(200, (size && size.w) || el.clientWidth || 360), h = Math.max(160, (size && size.h) || 220);
    var L = layout(t, w, h, F, o);
    var mk = function (name, attrs, text) { var n = doc.createElementNS(ns, name); Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); }); if (text != null) n.textContent = text; return n; };
    var f2 = function (v) { return (Math.round(v * 10) / 10).toString(); };
    var money = o.money || function (v) { return F && F.money ? F.money(v, "EUR") : deNum(v) + " €"; };
    var label = L ? (L.ohlc ? "Tagesspanne am " + deDate(t.date) + ": Tief " + money(t.low) + ", Hoch " + money(t.high) + ", Eröffnung " + money(t.open) + ", Schluss " + money(t.close)
      : "Schlusskurs am " + deDate(t.date) + ": " + money(t.close)) + (isNum(t.previousClose) ? ", Vortag " + money(t.previousClose) : "") + ". Kurse im Tagesverlauf gibt es für diese Börse nicht." : "Kein Schlusskurs";
    var svg = mk("svg", { viewBox: "0 0 " + w + " " + h, width: "100%", height: h, role: "img", "aria-label": label, "data-range": "1T", "data-view": "tagesspanne", class: "ak-tsp" + (o.className ? " " + o.className : "") });
    if (L) {
      svg.setAttribute("data-direction", L.dir);
      var ty = L.trackY, top = ty - TRACK_H / 2;
      /* Spur: die ganze Spanne Tief → Hoch, neutral. */
      svg.appendChild(mk("rect", { class: "ak-tsp-track", x: f2(L.x0 - TRACK_H / 2), y: f2(top), width: f2(Math.max(TRACK_H, L.x1 - L.x0 + TRACK_H)), height: TRACK_H, rx: TRACK_H / 2,
        fill: "currentColor", "fill-opacity": "0.12" }));
      /* Eröffnung → Schluss (bzw. Vortag → Schluss) in Grün/Rot. */
      svg.appendChild(mk("rect", { class: "ak-tsp-move", x: f2(L.fill.from), y: f2(top), width: f2(Math.max(3, L.fill.to - L.fill.from)), height: TRACK_H, rx: 3, fill: L.color }));
      /* Hilfslinien von der Beschriftung zur Marke. */
      L.labels.forEach(function (l) {
        var y1 = l.side === "top" ? l.valueY + 5 : l.nameY - 12, y2 = l.side === "top" ? top - 3 : top + TRACK_H + 3;
        if (Math.abs(y1 - y2) > 6 && l.x >= l.left && l.x <= l.left + l.width) svg.appendChild(mk("line", { class: "ak-tsp-lead", x1: f2(l.x), x2: f2(l.x), y1: f2(y1), y2: f2(y2), stroke: "currentColor", "stroke-opacity": "0.22", "stroke-width": 1 }));
      });
      L.markers.forEach(function (m) {
        if (m.kind === "prev") svg.appendChild(mk("line", { class: "ak-tsp-prev", x1: f2(m.x), x2: f2(m.x), y1: f2(top - 12), y2: f2(top + TRACK_H + 12), stroke: "currentColor", "stroke-opacity": "0.6", "stroke-width": 1.5, "stroke-dasharray": "3 3" }));
        if (m.kind === "open") svg.appendChild(mk("rect", { class: "ak-tsp-open", x: f2(m.x - 1.5), y: f2(top - 5), width: 3, height: TRACK_H + 10, rx: 1.5, fill: "currentColor", "fill-opacity": "0.85" }));
      });
      var c = L.markers.filter(function (m) { return m.kind === "close"; })[0];
      svg.appendChild(mk("circle", { class: "ak-tsp-close", cx: f2(c.x), cy: f2(ty), r: 8, fill: L.color, stroke: "currentColor", "stroke-width": 2.4 }));
      /* Text mit Hof in Seitenfarbe: eine Hilfslinie, die eine andere Beschriftung kreuzt, verschwindet hinter dem Text. */
      var halo = "paint-order:stroke;stroke:var(--k-bg,var(--vu-bg,#fff));stroke-width:4px;stroke-linejoin:round";
      L.labels.forEach(function (l) {
        svg.appendChild(mk("text", { class: "ak-tsp-name", x: f2(l.ax), y: f2(l.nameY), "text-anchor": l.anchor, "font-size": 11, fill: "currentColor", "fill-opacity": "0.6", style: halo }, l.name));
        svg.appendChild(mk("text", { class: "ak-tsp-value num", x: f2(l.ax), y: f2(l.valueY), "text-anchor": l.anchor, "font-size": 13, "font-weight": l.strong ? 800 : 600, fill: "currentColor", style: halo }, l.value));
      });
      L.note.forEach(function (s, i) { svg.appendChild(mk("text", { class: "ak-tsp-note", x: 2, y: L.noteY[i], "font-size": NOTE_FS, fill: "currentColor", "fill-opacity": "0.6" }, s)); });
    }
    el.appendChild(svg);
    /* Darunter klein: dieselbe Zeile wie bisher (Discover zeigt eigene Kacheln: facts: false). */
    var dl = null;
    if (o.facts !== false) {
      var facts = (L && L.ohlc ? [["Eröffnung", t.open], ["Hoch", t.high], ["Tief", t.low]] : []).concat(L ? [["Schluss", t.close]] : []).concat(L && isNum(t.previousClose) ? [["Vortag", t.previousClose]] : []);
      dl = doc.createElement("div"); dl.className = "k-fl k-g8 k-xs k-b7 k-mt4"; dl.style.flexWrap = "wrap";
      facts.forEach(function (f) { var sp = doc.createElement("span"); sp.className = "k-mut"; sp.textContent = f[0] + " " + money(f[1]); dl.appendChild(sp); });
      el.appendChild(dl);
    }
    return { svg: svg, dispose: function () { if (svg.parentNode) svg.parentNode.removeChild(svg); if (dl && dl.parentNode) dl.parentNode.removeChild(dl); } };
  }

  return Object.freeze({ layout: layout, draw: draw, COLORS: Object.freeze({ up: UP, down: DOWN }) });
});
