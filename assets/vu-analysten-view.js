/* =========================================================================
   VISION UNIVERSE — assets/vu-analysten-view.js     Darstellung der Analysten-Ratings (Variante C, Owner 23.12.2026)

   Im Look der Aktienseite (assets/vu-stock-sheet.css, Präfix k-, Bereich .vsk): Kacheln k-tile, Überschriften k-eb,
   große Zahlen k-num, Pillen k-pill, Zeilen k-row; Farben aus den Seitenvariablen (--k-lime, --k-hi, --k-grey,
   --k-track) und das Rot der Tagesbewegung (#c4281c, k-move--down). Inhalt:
     Tacho     wo der Kurs in der Spanne tiefstes–höchstes Kursziel steht, Potenzial zum mittleren Kursziel groß
     Ring      Kaufen/Halten/Verkaufen (jüngste Meldung je Bank), Anteil Kaufen in der Mitte (wie k-ring)
     Chart     12 Monate: Aktienkurs, mittleres Kursziel, Band tiefstes–höchstes Kursziel, einzelne Ziele als Punkte
     Konsens   je Monat ein 100-%-Balken Kaufen/Halten/Verkaufen: werden die Banken optimistischer oder skeptischer?
     Liste     letzte Meldungen
   Schmal (Fenster der Aktienseite): eine Spalte ohne Kacheln wie die anderen Fenster. Breit (/analysten/): Kacheln im Raster.
   Werte Dritter: „Angabe Dritter“, Quelle, Datum (WORTWAHL.md Z. 21/44). Farbe trägt nie allein: Legende mit Zahlen,
   Beschriftung an den Linien, Tooltip (<title>) an jeder Marke.
   ========================================================================= */
(function (root) {
  "use strict";
  var W = { buy: "Kaufen", hold: "Halten", sell: "Verkaufen" };
  var MON = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
  var COL = { buy: "var(--k-lime,#c8f531)", hold: "var(--k-grey,#8b9097)", sell: "#c4281c" };
  var CSS = ".vsk .vua-svg text{fill:var(--k-mut);font:600 11px Inter,system-ui,sans-serif}.vsk .vua-svg .i{fill:var(--k-ink)}.vsk .vua-svg .h{fill:var(--k-hi);font-weight:900;letter-spacing:-.045em}" +
    ".vsk .vua-grid{display:grid;gap:10px}.vsk .vua-grid.wide{grid-template-columns:1.35fr 1fr}.vsk .vua-grid.wide .vua-full{grid-column:1/-1}" +
    ".vsk .vua-lg{display:grid;gap:8px;flex:1;min-width:0;width:100%}.vsk .vua-lg>div{display:grid;grid-template-columns:10px 1fr auto 3.4em;gap:8px;align-items:center}" +
    ".vsk .vua-lg i{width:10px;height:10px;border-radius:3px}.vsk .vua-sw{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}" +
    ".vsk .vua-key{display:flex;gap:4px 14px;flex-wrap:wrap}.vsk .vua-up{color:var(--k-lc)}" +
    ":root:not([data-theme=dark]) .vsk path.vua-light-ol,:root:not([data-theme=dark]) .vsk line.vua-light-ol{filter:drop-shadow(0 0 .6px #000)}:root:not([data-theme=dark]) .vsk rect.vua-light-ol{stroke:#000;stroke-width:1}";
  function style(doc) {
    if (!doc || !doc.getElementById || doc.getElementById("vua-css")) return;
    var s = doc.createElement("style"); s.id = "vua-css"; s.textContent = CSS; (doc.head || doc.documentElement).appendChild(s);
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function sym(cur) { return cur === "EUR" ? "€" : "$"; }
  function money(v, cur) { if (v == null || !isFinite(v)) return "–"; var r = Math.abs(v) >= 100 || v === Math.round(v) ? Math.round(v).toLocaleString("de-DE") : v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return r + " " + sym(cur); }
  function money2(v, cur) { return v == null ? "–" : v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " " + sym(cur); }
  function pct(v) { return (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toLocaleString("de-DE", { maximumFractionDigits: 0 }) + " %"; }
  function de(s) { return s ? s.slice(8, 10) + "." + s.slice(5, 7) + "." + s.slice(0, 4) : "–"; }
  function ms(s) { return Date.parse(s + "T00:00:00Z"); }
  function svg(w, h, label, body) { return '<svg class="vua-svg" width="100%" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="' + esc(label) + '" style="display:block">' + body + "</svg>"; }

  /* Tacho: Halbkreis wie k-ring (Spur k-track, Füllung lime bis zum mittleren Ziel), Kurs als Punkt, Mittel als Strich. */
  function gauge(d, price, w, cur) {
    var t = d.target, lo = t.low, hi = t.high, span = hi - lo || 1, sw = 16, r = w / 2 - sw, cx = w / 2, cy = r + sw;
    var a = function (v) { return Math.PI * (1 - (Math.min(hi, Math.max(lo, v)) - lo) / span); };
    var pt = function (v, rr) { return [cx + rr * Math.cos(a(v)), cy - rr * Math.sin(a(v))]; };
    var arc = function (v0, v1, col) { var p = pt(v0, r), q = pt(v1, r); return '<path d="M' + p[0].toFixed(1) + " " + p[1].toFixed(1) + " A" + r + " " + r + " 0 0 1 " + q[0].toFixed(1) + " " + q[1].toFixed(1) + '" fill="none" stroke="' + col + '" stroke-width="' + sw + '" stroke-linecap="round"/>'; };
    var m0 = pt(t.mean, r - sw - 4), m1 = pt(t.mean, r + sw / 2 + 2), body = arc(lo, hi, "var(--k-track)") + arc(lo, t.mean, "var(--k-lime,#c8f531)") +
      '<line x1="' + m0[0].toFixed(1) + '" y1="' + m0[1].toFixed(1) + '" x2="' + m1[0].toFixed(1) + '" y2="' + m1[1].toFixed(1) + '" stroke="var(--k-hi)" stroke-width="3.5" stroke-linecap="round"><title>' + esc("Mittleres Kursziel " + money(t.mean, cur)) + "</title></line>";
    if (price) { var p = pt(price, r); body += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="10" fill="var(--k-hi)" stroke="var(--k-card)" stroke-width="4"><title>' + esc("Kurs heute " + money2(price, cur)) + "</title></circle>"; }
    body += '<text x="' + (cx - r - sw / 2) + '" y="' + (cy + 24) + '">Tief ' + esc(money(lo, cur)) + '</text><text x="' + (cx + r + sw / 2) + '" y="' + (cy + 24) + '" text-anchor="end">Hoch ' + esc(money(hi, cur)) + "</text>" +
      '<text x="' + cx + '" y="' + (cy - 6) + '" text-anchor="middle" class="h" style="font-size:' + Math.round(w / 11) + 'px">' + esc(money(t.mean, cur)) + '</text><text x="' + cx + '" y="' + (cy + 12) + '" text-anchor="middle">mittleres Kursziel</text>';
    return svg(w, cy + 30, "Kurs " + money2(price, cur) + " in der Kurszielspanne " + money(lo, cur) + " bis " + money(hi, cur) + ", Mittel " + money(t.mean, cur), body);
  }
  /* Ring wie k-ring, drei Abschnitte mit 2 px Lücke. */
  function donut(c, size, stroke) {
    var n = c.buy + c.hold + c.sell; if (!n) return "";
    var r = (size - stroke) / 2, cx = size / 2, L = 2 * Math.PI * r, off = 0, segs = "";
    ["buy", "hold", "sell"].forEach(function (k) {
      if (!c[k]) return; var len = c[k] / n * L;
      segs += '<circle cx="' + cx + '" cy="' + cx + '" r="' + r + '" fill="none" stroke="' + COL[k] + '" stroke-width="' + stroke + '" stroke-dasharray="' + Math.max(0.5, len - 3).toFixed(1) + " " + L.toFixed(1) + '" stroke-dashoffset="' + (-off).toFixed(1) + '" transform="rotate(-90 ' + cx + " " + cx + ')"><title>' + W[k] + ": " + c[k] + " von " + n + " Banken</title></circle>";
      off += len;
    });
    return '<svg class="vua-svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + " " + size + '" role="img" aria-label="Einstufungen: ' + c.buy + " Kaufen, " + c.hold + " Halten, " + c.sell + ' Verkaufen" style="flex:none">' +
      '<circle cx="' + cx + '" cy="' + cx + '" r="' + r + '" fill="none" stroke="var(--k-track)" stroke-width="' + stroke + '"/>' + segs +
      '<text x="50%" y="50%" text-anchor="middle" class="h" style="font-size:' + Math.round(size / 4.6) + 'px">' + Math.round(c.buy / n * 100) + '<tspan style="font-size:.55em"> %</tspan></text><text x="50%" y="66%" text-anchor="middle">Kaufen</text></svg>';
  }
  function legend(c) {
    var n = c.buy + c.hold + c.sell || 1;
    return '<div class="vua-lg">' + ["buy", "hold", "sell"].map(function (k) { return '<div class="k-sm"><i style="background:' + COL[k] + '"></i><span class="k-b7">' + W[k] + '</span><b class="k-num" style="font-size:18px">' + c[k] + '</b><span class="k-mut k-b7" style="text-align:right">' + Math.round(c[k] / n * 100) + " %</span></div>"; }).join("") + "</div>";
  }
  /* Kurs und Kursziele: Linie Kurs (k-hi wie k-line), mittleres Ziel lime, Band tief–hoch lime blass, Ziele als Punkte. */
  function chart(d, daily, w, h, cur, wide) {
    var weeks = (d.weeks || []).filter(function (x) { return x.mean != null; }), pts = d.points || [];
    if (!d.weeks || !d.weeks.length || (!weeks.length && !pts.length)) return "";
    var t0 = ms(d.weeks[0].date), t1 = ms(d.weeks[d.weeks.length - 1].date);
    var px = (daily || []).filter(function (p) { var x = ms(p[0]); return x >= t0 && isFinite(p[1]); });
    var vals = [];
    weeks.forEach(function (x) { vals.push(x.low, x.high); }); px.forEach(function (p) { vals.push(p[1]); });
    if (!vals.length) pts.forEach(function (p) { vals.push(p.pt); });
    var y0 = Math.min.apply(null, vals) * 0.94, y1 = Math.max.apply(null, vals) * 1.04;
    var tEnd = Math.max(t1, px.length ? ms(px[px.length - 1][0]) : 0);
    var L = 40, R = wide ? 96 : 8, T = 10, B = 24;
    var X = function (s) { return L + (ms(s) - t0) / (tEnd - t0) * (w - L - R); }, Y = function (v) { return T + (1 - (v - y0) / (y1 - y0)) * (h - T - B); };
    var g = "";
    for (var i = 0; i <= 3; i++) { var v = y0 + (y1 - y0) * i / 3; g += '<line x1="' + L + '" x2="' + (w - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="var(--k-hair)"/><text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + Math.round(v) + "</text>"; }
    (d.consensus || []).forEach(function (m, k) { if (k % (wide ? 2 : 3) !== 1) return; var s = m.month + "-01"; if (ms(s) > t0) g += '<text x="' + X(s).toFixed(1) + '" y="' + (h - 6) + '" text-anchor="middle">' + MON[+m.month.slice(5, 7) - 1] + "</text>"; });
    var band = weeks.length > 1 ? '<path d="M' + weeks.map(function (x) { return X(x.date).toFixed(1) + " " + Y(x.high).toFixed(1); }).join(" L") + " L" + weeks.slice().reverse().map(function (x) { return X(x.date).toFixed(1) + " " + Y(x.low).toFixed(1); }).join(" L") + 'Z" fill="var(--k-lime,#c8f531)" opacity=".16"/>' : "";
    var path = function (arr, gx, gy) { return arr.map(function (x, k) { return (k ? "L" : "M") + X(gx(x)).toFixed(1) + " " + Y(gy(x)).toFixed(1); }).join(" "); };
    var dots = pts.filter(function (p) { return p.pt >= y0 && p.pt <= y1; }).map(function (p) { return '<circle cx="' + X(p.date).toFixed(1) + '" cy="' + Y(p.pt).toFixed(1) + '" r="2.2" fill="var(--k-ink)" opacity=".3"><title>' + esc(de(p.date) + " · Kursziel " + money(p.pt, cur)) + "</title></circle>"; }).join("");
    var lw = weeks[weeks.length - 1], lp = px[px.length - 1];
    var hov = weeks.map(function (x) { return '<rect x="' + (X(x.date) - 4).toFixed(1) + '" y="' + T + '" width="8" height="' + (h - T - B) + '" fill="transparent"><title>' + esc("Woche ab " + de(x.date) + ": Mittel " + money(x.mean, cur) + ", Spanne " + money(x.low, cur) + " bis " + money(x.high, cur)) + "</title></rect>"; }).join("");
    var body = g + band + dots +
      (weeks.length > 1 ? '<path d="' + path(weeks, function (x) { return x.date; }, function (x) { return x.mean; }) + '" fill="none" stroke="var(--k-lime,#c8f531)" stroke-width="2.5" stroke-linejoin="round" class="vua-light-ol"/>' : "") +
      (px.length > 1 ? '<path d="' + path(px, function (p) { return p[0]; }, function (p) { return p[1]; }) + '" fill="none" stroke="var(--k-hi)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="' + X(lp[0]).toFixed(1) + '" cy="' + Y(lp[1]).toFixed(1) + '" r="4" fill="var(--k-lime,#c8f531)" stroke="var(--k-hi)" stroke-width="1.5"/>' : "") +
      labels() + hov;
    /* Beschriftung am rechten Rand ohne Überlappung: nach Höhe sortiert, mindestens 14 px Abstand. */
    function labels() {
      if (!wide) return "";
      var L2 = [];
      if (lw) L2.push([Y(lw.high), "Hoch " + money(lw.high, cur), ""], [Y(lw.mean), "Mittel " + money(lw.mean, cur), "i"], [Y(lw.low), "Tief " + money(lw.low, cur), ""]);
      if (lp) L2.push([Y(lp[1]), "Kurs " + money(lp[1], cur), "i"]);
      L2.sort(function (p, q) { return p[0] - q[0]; });
      for (var k = 1; k < L2.length; k++) if (L2[k][0] - L2[k - 1][0] < 14) L2[k][0] = L2[k - 1][0] + 14;
      var over = L2.length ? L2[L2.length - 1][0] - (h - B) : 0;
      if (over > 0) for (var k2 = L2.length - 1; k2 >= 0; k2--) { L2[k2][0] -= over; if (k2 && L2[k2][0] - L2[k2 - 1][0] >= 14) break; over = 14 - (L2[k2][0] - (k2 ? L2[k2 - 1][0] : -99)); if (over <= 0) break; }
      return L2.map(function (l) { return '<text x="' + (w - R + 8) + '" y="' + (l[0] + 4).toFixed(1) + '" class="' + l[2] + '">' + esc(l[1]) + "</text>"; }).join("");
    }
    return svg(w, h, "Kurs, mittleres Kursziel und Kurszielspanne über 12 Monate", body) +
      '<div class="vua-key k-xs k-mut k-b7 k-mt8">' + (px.length > 1 ? '<span><svg width="16" height="6" aria-hidden="true"><line x1="0" x2="16" y1="3" y2="3" stroke="var(--k-hi)" stroke-width="2"/></svg> Aktienkurs</span>' : "") +
      '<span><svg width="16" height="6" aria-hidden="true"><line x1="0" x2="16" y1="3" y2="3" stroke="var(--k-lime,#c8f531)" stroke-width="2.5" class="vua-light-ol"/></svg> mittleres Kursziel</span>' +
      '<span><span class="vua-sw" style="background:var(--k-lime,#c8f531);opacity:.35"></span>Spanne tiefstes bis höchstes Ziel</span><span><svg width="6" height="6" aria-hidden="true"><circle cx="3" cy="3" r="2.2" fill="var(--k-ink)" opacity=".45"/></svg> einzelnes Kursziel</span></div>';
  }
  /* Konsens im Zeitverlauf: je Monat 100 % = Banken mit Einstufung am Monatsende; Anteil Kaufen über jedem Balken. */
  function consensus(d, w, h, wide) {
    var M = (d.consensus || []).filter(function (m) { return m.buy + m.hold + m.sell > 0; });
    if (M.length < 2) return null;
    var L = 2, T = 18, B = 20, bw = (w - 2 * L) / M.length, bb = Math.min(30, bw * 0.62), H = h - T - B, body = "";
    M.forEach(function (m, i) {
      var n = m.buy + m.hold + m.sell, x = L + i * bw + (bw - bb) / 2, y = T, nm = MON[+m.month.slice(5, 7) - 1] + " " + m.month.slice(0, 4);
      ["buy", "hold", "sell"].forEach(function (k) {
        if (!m[k]) return; var hh = m[k] / n * H;
        body += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bb.toFixed(1) + '" height="' + Math.max(1, hh - 2).toFixed(1) + '" rx="3" fill="' + COL[k] + '"' + (k === "buy" ? ' class="vua-light-ol"' : "") + '><title>' + esc(nm + ": " + W[k] + " " + m[k] + " von " + n + " Banken (" + Math.round(m[k] / n * 100) + " %)") + "</title></rect>";
        y += hh;
      });
      body += '<text x="' + (x + bb / 2).toFixed(1) + '" y="' + (T - 6) + '" text-anchor="middle" class="i">' + Math.round(m.buy / n * 100) + "</text>" +
        '<text x="' + (x + bb / 2).toFixed(1) + '" y="' + (h - 5) + '" text-anchor="middle">' + (wide ? MON[+m.month.slice(5, 7) - 1] : MON[+m.month.slice(5, 7) - 1].slice(0, 1)) + "</text>";
    });
    var a = M[0], z = M[M.length - 1], pa = Math.round(a.buy / (a.buy + a.hold + a.sell) * 100), pz = Math.round(z.buy / (z.buy + z.hold + z.sell) * 100), dlt = pz - pa;
    return { delta: dlt, from: pa, to: pz, word: dlt >= 5 ? "optimistischer" : dlt <= -5 ? "skeptischer" : "etwa gleich gestimmt", html: svg(w, h, "Anteil Kaufen je Monat von " + pa + " auf " + pz + " Prozent", body) +
      '<div class="vua-key k-xs k-mut k-b7 k-mt8">' + ["buy", "hold", "sell"].map(function (k) { return '<span><span class="vua-sw" style="background:' + COL[k] + '"></span>' + W[k] + "</span>"; }).join("") + "<span>Zahl oben: Anteil Kaufen in %</span></div>" };
  }
  function list(d, k, cur) {
    return (d.changes || []).slice(0, k).map(function (ch) {
      var up = /hoch|angehoben|neu/i.test(ch.action), dn = /abgestuft|gesenkt/i.test(ch.action);
      return '<div class="k-row" style="align-items:flex-start;gap:10px"><div class="k-f1" style="min-width:0"><b class="k-sm">' + esc(ch.firm || "–") + '</b><div class="k-xs k-mut"><span class="k-b7' + (up ? " vua-up" : "") + '">' + (up ? "▲ " : dn ? "▼ " : "") + esc(ch.action) + "</span>" +
        (ch.rating ? " · " + (ch.ratingPrior && ch.ratingPrior !== ch.rating ? W[ch.ratingPrior] + " → " : "") + W[ch.rating] : "") + "</div></div>" +
        '<div style="text-align:right;flex:none"><div class="k-sm k-b8">' + (ch.ptPrior && ch.ptPrior !== ch.pt ? '<span class="k-mut" style="text-decoration:line-through">' + esc(money(ch.ptPrior, cur)) + "</span> " : "") + (ch.pt ? esc(money(ch.pt, cur)) : "") + '</div><div class="k-xs k-mut">' + de(ch.date) + "</div></div></div>";
    }).join("");
  }
  /** HTML der Darstellung (innerhalb von .vsk). opts: {price, daily:[[Datum,Kurs]…], wide, doc}. */
  function render(d, opts) {
    opts = opts || {}; style(opts.doc || root.document);
    var cur = d.currency || "USD", wide = !!opts.wide, c = d.counts || { buy: 0, hold: 0, sell: 0 }, n = c.buy + c.hold + c.sell, t = d.target, price = opts.price;
    var up = t && price ? (t.mean / price - 1) * 100 : null, parts = [];
    var sec = function (title, inner, cls) { return wide ? '<div class="k-tile ' + (cls || "") + '" style="padding:16px"><div class="k-eb">' + title + "</div>" + inner + "</div>" : '<div class="k-eb k-mt16">' + title + "</div>" + inner; };
    if (t) parts.push(sec("Kurspotenzial zum mittleren Kursziel · Angabe Dritter",
      (up != null ? '<div class="k-fl k-g10 k-mt8" style="align-items:center"><div class="k-num" style="font-size:' + (wide ? 52 : 44) + 'px">' + pct(up) + '</div><span class="k-pill k-move k-move--' + (up >= 0 ? "up" : "down") + '" style="margin-left:auto">' + (up >= 0 ? "▲ Ziel über Kurs" : "▼ Ziel unter Kurs") + "</span></div>" : "") +
      '<p class="k-sm k-sec k-b7 k-mt4">Median ' + esc(money(t.median, cur)) + (price ? " · Kurs " + esc(money2(price, cur)) : "") + " · " + t.count + " Banken</p>" +
      '<div class="k-mt12" style="max-width:' + (wide ? 380 : 340) + 'px;margin-inline:auto">' + gauge(d, price, wide ? 420 : 320, cur) + "</div>"));
    if (n) parts.push(sec("Einstufungen · " + n + " Banken", '<div class="k-fl k-g12 k-mt12" style="align-items:center' + (wide ? ";flex-direction:column" : "") + '">' + donut(c, wide ? 168 : 116, wide ? 18 : 14) + legend(c) + "</div>"));
    var ch = chart(d, opts.daily, wide ? 1060 : 340, wide ? 280 : 210, cur, wide);
    if (ch) parts.push(sec("Kurs und Kursziele · 12 Monate", '<div class="k-mt12">' + ch + "</div>", "vua-full"));
    var co = consensus(d, wide ? 620 : 340, wide ? 190 : 150, wide);
    if (co) parts.push(sec("Konsens im Zeitverlauf", '<p class="k-sm k-sec k-b7 k-mt4">Anteil Kaufen ' + co.from + " % → " + co.to + " %: die Banken sind " + (co.delta >= 5 ? '<b class="vua-up">' : "<b>") + co.word + "</b> als vor zwölf Monaten.</p>" + '<div class="k-mt12">' + co.html + "</div>"));
    if ((d.changes || []).length) parts.push(sec("Letzte Meldungen", '<div class="k-mt4">' + list(d, wide ? 6 : 5, cur) + "</div>"));
    var note = '<p class="k-xs k-mut k-mt12">Angabe Dritter: Einstufungen und Kursziele von Analystenhäusern, Quelle Benzinga, letzte Meldung ' + de(d.asOf) +
      ". Spanne, Mittel und Verteilung aus der jüngsten Meldung je Bank der letzten 12 Monate" + (t ? " (" + t.count + " Banken)" : "") + ". Keine Empfehlung, keine Anlageberatung.</p>";
    return (wide ? '<div class="vua-grid wide">' + parts.join("") + "</div>" : parts.join("")) + note;
  }
  root.VUAnalystenView = { render: render, CSS: CSS };
})(typeof window !== "undefined" ? window : globalThis);
