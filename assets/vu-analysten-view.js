/* =========================================================================
   VISION UNIVERSE — assets/vu-analysten-view.js     Darstellung der Analysten-Ratings (Variante D, Owner 23.12.2026)

   Im Look der Aktienseite (assets/vu-stock-sheet.css, Bereich .vsk: Schrift, k-eb, k-num, k-row, Seitenfarben),
   moderner: Karten, kleine Animationen beim Öffnen (prefers-reduced-motion aus).
     Hero      mittleres Kursziel und Potenzial zum Kurs groß; darunter Spanne Tief–Hoch mit Kurs und Ziel, Kurs, Banken, Konsens
     Stimmung  Ring Kaufen/Halten/Verkaufen und „Anteil Kaufen“ über 12 Monate als Fläche (ersetzt die Monatsbalken)
     Chart     12 Monate: Aktienkurs, mittleres Kursziel, Band tiefstes–höchstes Ziel, einzelne Ziele als Punkte
     Liste     letzte Meldungen
   Farben (Owner 27.12.2026: „an unseren Aktien-Stories orientieren“): Farbwelt von aktie/reel.css, siehe Kommentar an CSS.
   Neon nur deckend, keine Verläufe, kein Leuchten. Halten grau, Verkaufen Vordergrund (schwarz/weiß) wie die Kachel.
   Werte Dritter: „Angabe Dritter“, Quelle, Datum (WORTWAHL.md Z. 21/44). Farbe trägt nie allein: Beschriftung und Legende.
   ========================================================================= */
(function (root) {
  "use strict";
  var W = { buy: "Kaufen", hold: "Halten", sell: "Verkaufen" };
  var MON = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
  var COL = { buy: "var(--a-buy)", hold: "var(--a-hold)", sell: "var(--a-sell)" };
  var uid = 0;
  var CSS =
    /* Farbwelt der Aktien-Stories (aktie/reel.css): Szenen dunkel, neongrün, weiß. Kopf als neongrüne Szene (#c8f531, Schrift #000),
       übrige Karten als Story-Kachel (dunkel #262626 mit Mittelton #34343a, hell #f1f1f1 mit #e3e3e3); Akzent dunkel Neon, hell Schwarz
       (wie --acc der weißen Szene); Minus #ff5a4f wie der Tiefpunkt der Zeitreise, kleiner roter Text hell #c4281c. Nur deckende Farben. */
    ".vsk .vua{--a-buy:#c8f531;--a-hold:#55595f;--a-sell:#fff;--a-acc:#c8f531;--a-accfg:#000;--a-up:#c8f531;--a-dn:#ff5a4f;--a-px:#fff;--a-card:#262626;--a-mid:#34343a;--a-band:#34343a;--a-dot:#8b9097;--a-track:#34343a}" +
    ":root:not([data-theme=dark]) .vsk .vua{--a-hold:#c9c9c9;--a-sell:#000;--a-acc:#000;--a-accfg:#c8f531;--a-up:#000;--a-dn:#c4281c;--a-px:#8b9097;--a-card:#f1f1f1;--a-mid:#e3e3e3;--a-band:#e3e3e3;--a-dot:#8b9097;--a-track:#e3e3e3}" +
    ".vsk .vua{display:grid;gap:12px}.vsk .vua.wide{grid-template-columns:1.25fr 1fr}.vsk .vua.wide .vua-full{grid-column:1/-1}" +
    ".vsk .vua-card{position:relative;background:var(--a-card);border-radius:24px;padding:18px;overflow:hidden}" +
    /* Kopf: neongrüne Story-Szene in beiden Schemata, alles in Schwarz. */
    ".vsk .vua-hero{padding:20px 18px 18px;background:#c8f531;color:#000}.vsk .vua-hero .k-eb,.vsk .vua-hero .vua-cap,.vsk .vua-hero .k-num{color:#000}" +
    ".vsk .vua-big{display:flex;align-items:flex-end;gap:10px 22px;flex-wrap:wrap;position:relative}.vsk .vua-big .k-num{line-height:.92;letter-spacing:-.06em}" +
    ".vsk .vua-cap{font:800 11px/1.2 Inter,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--k-mut);margin-top:6px}" +
    ".vsk .vua-rng{position:relative;height:64px;margin:20px 4px 0}.vsk .vua-rng .t{position:absolute;left:0;right:0;top:28px;height:10px;border-radius:10px;background:#fff}" +
    ".vsk .vua-rng .f{position:absolute;top:28px;height:10px;border-radius:10px;background:#000}" +
    ".vsk .vua-rng .p{position:absolute;top:23px;width:20px;height:20px;margin-left:-10px;border-radius:50%;background:#fff;border:4px solid #000}" +
    ".vsk .vua-rng .m{position:absolute;top:19px;width:5px;height:28px;margin-left:-2.5px;border-radius:3px;background:#000}" +
    ".vsk .vua-rng .lb{position:absolute;transform:translateX(-50%);white-space:nowrap;font:900 12.5px Inter,system-ui,sans-serif;color:#000}.vsk .vua-rng .lb.top{top:0}.vsk .vua-rng .lb.bot{top:48px}" +
    ".vsk .vua-rng .e{position:absolute;top:48px;font:700 11px Inter,system-ui,sans-serif;color:#000}" +
    ".vsk .vua-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:14px;position:relative}.vsk .vua-chip{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:rgba(0,0,0,.1);font:700 12.5px Inter,system-ui,sans-serif;color:#000}" +
    ".vsk .vua-chip b{color:#000;font-weight:900}.vsk .vua-chip.c{color:#c8f531;background:#000;font-weight:800}.vsk .vua-chip.c.hold{background:#fff;color:#000}.vsk .vua-chip.c.sell{background:#000;color:#fff}" +
    ".vsk .vua-svg{display:block;overflow:visible}.vsk .vua-svg text{fill:var(--k-mut);font:600 11px Inter,system-ui,sans-serif}.vsk .vua-svg .i{fill:var(--k-ink);font-weight:800}.vsk .vua-svg .h{fill:var(--k-hi);font-weight:900;letter-spacing:-.06em}" +
    /* Stimmung: Ring und Zeilen als Story-Blöcke (wie die Geldkarte: Akzent, Vordergrund, Mittelton). */
    ".vsk .vua-mood{display:flex;align-items:center;gap:14px}.vsk .vua-lg{display:grid;gap:6px;flex:1;min-width:0}.vsk .vua-lg>div{display:grid;grid-template-columns:1fr auto 3em;gap:6px;align-items:center;border-radius:16px;padding:7px 12px;background:var(--a-mid);color:var(--k-ink)}" +
    ".vsk .vua-lg>div.buy{background:#c8f531;color:#000}.vsk .vua-lg>div.sell{background:var(--k-hi);color:var(--k-on-hi)}.vsk .vua-lg>div .k-mut{color:inherit}.vsk .vua-lg i{display:none}" +
    ".vsk .vua-sw{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}" +
    ".vsk .vua-key{display:flex;gap:4px 14px;flex-wrap:wrap}.vsk .vua-up{color:var(--a-up)}.vsk .vua-dn{color:var(--a-dn)}" +
    ".vsk .vua-ic{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-size:11px;background:var(--a-mid);color:var(--k-ink)}.vsk .vua-ic.up{background:var(--a-acc);color:var(--a-accfg)}.vsk .vua-ic.dn{background:#ff5a4f;color:#000}" +
    /* Animationen beim Öffnen. */
    "@keyframes vua-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}@keyframes vua-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}@keyframes vua-fade{from{opacity:0}}@keyframes vua-grow{from{transform:scaleX(0)}}" +
    ".vsk .vua-card{animation:vua-in .5s cubic-bezier(.2,.7,.2,1) both}.vsk .vua-card:nth-child(2){animation-delay:.06s}.vsk .vua-card:nth-child(3){animation-delay:.12s}.vsk .vua-card:nth-child(4){animation-delay:.18s}" +
    ".vsk .vua-draw{stroke-dasharray:1;animation:vua-draw 1.2s .15s cubic-bezier(.3,.6,.2,1) both}.vsk .vua-fade{animation:vua-fade .9s .35s both}.vsk .vua-rng .f{transform-origin:left;animation:vua-grow .9s .2s cubic-bezier(.2,.7,.2,1) both}.vsk .vua-rng .f.dn{transform-origin:right}" +
    "@media (prefers-reduced-motion:reduce){.vsk .vua *,.vsk .vua-card{animation:none!important}}";
  function style(doc) {
    if (!doc || !doc.getElementById) return;
    var s = doc.getElementById("vua-css");
    if (!s) { s = doc.createElement("style"); s.id = "vua-css"; (doc.head || doc.documentElement).appendChild(s); }
    if (s.textContent !== CSS) s.textContent = CSS;
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function sym(cur) { return cur === "EUR" ? "€" : "$"; }
  function money(v, cur) { if (v == null || !isFinite(v)) return "–"; var r = Math.abs(v) >= 100 || v === Math.round(v) ? Math.round(v).toLocaleString("de-DE") : v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return r + " " + sym(cur); }
  function money2(v, cur) { return v == null ? "–" : v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " " + sym(cur); }
  function pct1(v) { return (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " %"; }
  function de(s) { return s ? s.slice(8, 10) + "." + s.slice(5, 7) + "." + s.slice(0, 4) : "–"; }
  function ms(s) { return Date.parse(s + "T00:00:00Z"); }
  function svg(w, h, label, body) { return '<svg class="vua-svg" width="100%" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="' + esc(label) + '">' + body + "</svg>"; }
  /** Zahl, die beim Öffnen hochzählt (data-vua-n: Zielwert, data-vua-f: Format). */
  function count(v, fmt, text) { return '<tspan data-vua-n="' + v + '" data-vua-f="' + fmt + '">' + esc(text) + "</tspan>"; }
  function countH(v, fmt, text) { return '<span data-vua-n="' + v + '" data-vua-f="' + fmt + '">' + esc(text) + "</span>"; }
  function consensusWord(c) { var n = c.buy + c.hold + c.sell; if (!n) return null; return c.buy / n >= 0.6 ? "buy" : c.sell / n >= 0.4 ? "sell" : "hold"; }

  /* Hero: mittleres Kursziel und Potenzial groß, darunter Spanne mit Kurs und Ziel. */
  function hero(d, price, cur, wide) {
    var t = d.target, c = d.counts || { buy: 0, hold: 0, sell: 0 }, up = price ? (t.mean / price - 1) * 100 : null, dn = up != null && up < 0, word = consensusWord(c);
    var lo = Math.min(t.low, price || t.low), hi = Math.max(t.high, price || t.high), span = hi - lo || 1, at = function (v) { return Math.max(0, Math.min(100, (v - lo) / span * 100)); };
    var fs = wide ? 64 : 48, rng = "";
    if (price) {
      var a = at(price), b = at(t.mean), near = Math.abs(a - b) < 24;
      rng = '<div class="vua-rng" role="img" aria-label="' + esc("Kurs " + money2(price, cur) + ", mittleres Kursziel " + money(t.mean, cur) + ", Spanne " + money(t.low, cur) + " bis " + money(t.high, cur)) + '">' +
        '<div class="t"></div><div class="f' + (dn ? " dn" : "") + '" style="left:' + Math.min(a, b).toFixed(1) + "%;width:" + Math.abs(b - a).toFixed(1) + '%"></div>' +
        '<div class="m" style="left:' + b.toFixed(1) + '%"></div><div class="p" style="left:' + a.toFixed(1) + '%"></div>' +
        '<span class="lb top" style="left:' + Math.max(10, Math.min(90, b)).toFixed(1) + '%">Ziel ' + esc(money(t.mean, cur)) + "</span>" +
        '<span class="lb ' + (near ? "bot" : "top") + '" style="left:' + Math.max(10, Math.min(90, a)).toFixed(1) + '%">Kurs ' + esc(money(price, cur)) + "</span>" +
        (near && a < 30 ? "" : '<span class="e" style="left:0">Tief ' + esc(money(t.low, cur)) + "</span>") + (near && a > 70 ? "" : '<span class="e" style="right:0">Hoch ' + esc(money(t.high, cur)) + "</span>") + "</div>";
    }
    return '<div class="vua-card vua-hero' + (dn ? " dn" : "") + (wide ? " vua-full" : "") + '"><div class="k-eb" style="position:relative">Kursziel der Banken · Angabe Dritter</div>' +
      '<div class="vua-big k-mt8"><div><div class="k-num" style="font-size:' + fs + 'px">' + countH(t.mean, "m:" + cur, money(t.mean, cur)) + '</div><div class="vua-cap">mittleres Kursziel</div></div>' +
      (up != null ? '<div><div class="k-num vua-pot' + (dn ? " dn" : "") + '" style="font-size:' + fs + 'px">' + countH(up, "p", pct1(up)) + '</div><div class="vua-cap">Potenzial zum Kurs</div></div>' : "") + "</div>" +
      rng +
      '<div class="vua-chips">' + (price ? '<span class="vua-chip">Kurs <b>' + esc(money2(price, cur)) + "</b></span>" : "") +
      '<span class="vua-chip">Spanne <b>' + esc(money(t.low, cur)) + " – " + esc(money(t.high, cur)) + "</b></span>" +
      '<span class="vua-chip"><b>' + t.count + "</b> Banken</span>" + (word ? '<span class="vua-chip c ' + word + '">Konsens ' + W[word] + "</span>" : "") + "</div></div>";
  }
  /* Ring: drei Abschnitte mit Lücke, Kaufen leuchtet, zeichnet sich beim Öffnen. */
  function donut(c, size, stroke) {
    var n = c.buy + c.hold + c.sell; if (!n) return "";
    var r = (size - stroke) / 2, cx = size / 2, L = 2 * Math.PI * r, off = 0, segs = "", gap = n > 1 ? 4 : 0;
    ["buy", "hold", "sell"].forEach(function (k) {
      if (!c[k]) return; var len = c[k] / n * L;
      segs += '<circle cx="' + cx + '" cy="' + cx + '" r="' + r + '" fill="none" stroke="' + COL[k] + '" stroke-width="' + stroke + '" stroke-linecap="round" stroke-dasharray="' + Math.max(0.5, len - gap - stroke * 0.6).toFixed(1) + " " + L.toFixed(1) + '" stroke-dashoffset="' + (-(off + stroke * 0.3)).toFixed(1) + '" transform="rotate(-90 ' + cx + " " + cx + ')"' + "" + "><title>" + W[k] + ": " + c[k] + " von " + n + " Banken</title></circle>";
      off += len;
    });
    var id = "vua-m" + (++uid), p = Math.round(c.buy / n * 100);
    return '<svg class="vua-svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + " " + size + '" role="img" aria-label="Einstufungen: ' + c.buy + " Kaufen, " + c.hold + " Halten, " + c.sell + ' Verkaufen" style="flex:none">' +
      '<mask id="' + id + '"><circle class="vua-draw" pathLength="1" cx="' + cx + '" cy="' + cx + '" r="' + r + '" fill="none" stroke="#fff" stroke-width="' + (stroke + 12) + '" transform="rotate(-90 ' + cx + " " + cx + ')"/></mask>' +
      '<circle cx="' + cx + '" cy="' + cx + '" r="' + r + '" fill="none" stroke="var(--a-track)" stroke-width="' + stroke + '"/><g mask="url(#' + id + ')">' + segs + "</g>" +
      '<text x="50%" y="50%" text-anchor="middle" class="h" style="font-size:' + Math.round(size / 4.2) + 'px">' + count(p, "i", p) + '<tspan style="font-size:.5em"> %</tspan></text><text x="50%" y="65%" text-anchor="middle">Kaufen</text></svg>';
  }
  function legend(c) {
    var n = c.buy + c.hold + c.sell || 1;
    return '<div class="vua-lg">' + ["buy", "hold", "sell"].map(function (k) { return '<div class="k-sm ' + k + '"><i style="background:' + COL[k] + '"></i><span class="k-b8">' + W[k] + '</span><b class="k-num" style="font-size:22px">' + c[k] + '</b><span class="k-mut k-b7" style="text-align:right">' + Math.round(c[k] / n * 100) + " %</span></div>"; }).join("") + "</div>";
  }
  /* Anteil Kaufen je Monatsende als Fläche mit Verlauf (0–100 %). */
  function trend(d, w, h) {
    var M = (d.consensus || []).filter(function (m) { return m.buy + m.hold + m.sell > 0; });
    if (M.length < 2) return null;
    var v = M.map(function (m) { return m.buy / (m.buy + m.hold + m.sell) * 100; }), T = 18, B = 18, L = 4, R = 4;
    var X = function (i) { return L + i / (M.length - 1) * (w - L - R); }, Y = function (p) { return T + (1 - p / 100) * (h - T - B); };
    var line = v.map(function (p, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(p).toFixed(1); }).join(" "), id = "vua-g" + (++uid);
    var body = "" +
      [0, 50, 100].map(function (g) { return '<line x1="' + L + '" x2="' + (w - R) + '" y1="' + Y(g).toFixed(1) + '" y2="' + Y(g).toFixed(1) + '" stroke="var(--k-hair)"' + (g === 50 ? ' stroke-dasharray="3 4"' : "") + "/>"; }).join("") +
      '<path class="vua-fade" d="' + line + " L" + X(M.length - 1).toFixed(1) + " " + Y(0).toFixed(1) + " L" + X(0).toFixed(1) + " " + Y(0).toFixed(1) + 'Z" fill="var(--a-mid)"/>' +
      '<path class="vua-draw" pathLength="1" d="' + line + '" fill="none" stroke="var(--a-acc)" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle cx="' + X(0).toFixed(1) + '" cy="' + Y(v[0]).toFixed(1) + '" r="3.5" fill="var(--a-card)" stroke="var(--a-acc)" stroke-width="2"/><circle cx="' + X(M.length - 1).toFixed(1) + '" cy="' + Y(v[v.length - 1]).toFixed(1) + '" r="6" fill="var(--a-acc)" stroke="var(--a-card)" stroke-width="2.5"/>' +
      '<text x="' + X(0).toFixed(1) + '" y="' + (Y(v[0]) - 9).toFixed(1) + '" class="i">' + Math.round(v[0]) + ' %</text><text x="' + X(M.length - 1).toFixed(1) + '" y="' + (Y(v[v.length - 1]) - 10).toFixed(1) + '" text-anchor="end" class="i">' + Math.round(v[v.length - 1]) + " %</text>" +
      '<text x="' + X(0).toFixed(1) + '" y="' + (h - 3) + '">' + MON[+M[0].month.slice(5, 7) - 1] + " " + M[0].month.slice(2, 4) + '</text><text x="' + X(M.length - 1).toFixed(1) + '" y="' + (h - 3) + '" text-anchor="end">' + MON[+M[M.length - 1].month.slice(5, 7) - 1] + " " + M[M.length - 1].month.slice(2, 4) + "</text>" +
      M.map(function (m, i) { var n = m.buy + m.hold + m.sell; return '<rect x="' + (X(i) - 8).toFixed(1) + '" y="' + T + '" width="16" height="' + (h - T - B) + '" fill="transparent"><title>' + esc(MON[+m.month.slice(5, 7) - 1] + " " + m.month.slice(0, 4) + ": Kaufen " + m.buy + ", Halten " + m.hold + ", Verkaufen " + m.sell + " von " + n + " Banken") + "</title></rect>"; }).join("");
    var a = Math.round(v[0]), z = Math.round(v[v.length - 1]), dl = z - a;
    return { from: a, to: z, delta: dl, word: dl >= 5 ? "optimistischer" : dl <= -5 ? "skeptischer" : "etwa gleich gestimmt", html: svg(w, h, "Anteil Kaufen je Monat von " + a + " auf " + z + " Prozent", body) };
  }
  /* Kurs und Kursziele: Band mit Verlauf, mittleres Ziel leuchtet, Kurs in k-hi, zeichnet sich beim Öffnen. */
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
    var L = 34, R = wide ? 100 : 8, T = 12, B = 22, id = "vua-b" + (++uid);
    var X = function (s) { return L + (ms(s) - t0) / (tEnd - t0) * (w - L - R); }, Y = function (v) { return T + (1 - (v - y0) / (y1 - y0)) * (h - T - B); };
    var g = "";
    for (var i = 0; i <= 3; i++) { var v = y0 + (y1 - y0) * i / 3; g += '<line x1="' + L + '" x2="' + (w - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="var(--k-hair)"/><text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + Math.round(v) + "</text>"; }
    (d.consensus || []).forEach(function (m, k) { if (k % (wide ? 2 : 3) !== 1) return; var s = m.month + "-01"; if (ms(s) > t0) g += '<text x="' + X(s).toFixed(1) + '" y="' + (h - 5) + '" text-anchor="middle">' + MON[+m.month.slice(5, 7) - 1] + "</text>"; });
    var edge = function (key) { return weeks.map(function (x, k) { return (k ? "L" : "M") + X(x.date).toFixed(1) + " " + Y(x[key]).toFixed(1); }).join(" "); };
    var band = weeks.length > 1 ? '<path class="vua-fade" d="' + edge("high") + " L" + weeks.slice().reverse().map(function (x) { return X(x.date).toFixed(1) + " " + Y(x.low).toFixed(1); }).join(" L") + 'Z" fill="var(--a-band)"/>' +
      '<path class="vua-fade" d="' + edge("high") + '" fill="none" stroke="var(--a-band)" stroke-width="1"/><path class="vua-fade" d="' + edge("low") + '" fill="none" stroke="var(--a-band)" stroke-width="1"/>' : "";
    var path = function (arr, gx, gy) { return arr.map(function (x, k) { return (k ? "L" : "M") + X(gx(x)).toFixed(1) + " " + Y(gy(x)).toFixed(1); }).join(" "); };
    var dots = pts.filter(function (p) { return p.pt >= y0 && p.pt <= y1; }).map(function (p) { return '<circle class="vua-fade" cx="' + X(p.date).toFixed(1) + '" cy="' + Y(p.pt).toFixed(1) + '" r="2.4" fill="var(--a-dot)"><title>' + esc(de(p.date) + " · Kursziel " + money(p.pt, cur)) + "</title></circle>"; }).join("");
    var lw = weeks[weeks.length - 1], lp = px[px.length - 1];
    var hov = weeks.map(function (x) { return '<rect x="' + (X(x.date) - 4).toFixed(1) + '" y="' + T + '" width="8" height="' + (h - T - B) + '" fill="transparent"><title>' + esc("Woche ab " + de(x.date) + ": Mittel " + money(x.mean, cur) + ", Spanne " + money(x.low, cur) + " bis " + money(x.high, cur)) + "</title></rect>"; }).join("");
    function labels() {
      if (!wide) return "";
      var Ls = [];
      if (lw) Ls.push([Y(lw.high), "Hoch " + money(lw.high, cur), ""], [Y(lw.mean), "Ziel " + money(lw.mean, cur), "i"], [Y(lw.low), "Tief " + money(lw.low, cur), ""]);
      if (lp) Ls.push([Y(lp[1]), "Kurs " + money(lp[1], cur), "i"]);
      Ls.sort(function (p, q) { return p[0] - q[0]; });
      for (var k = 1; k < Ls.length; k++) if (Ls[k][0] - Ls[k - 1][0] < 15) Ls[k][0] = Ls[k - 1][0] + 15;
      return Ls.map(function (l) { return '<text x="' + (w - R + 10) + '" y="' + (l[0] + 4).toFixed(1) + '" class="' + l[2] + '">' + esc(l[1]) + "</text>"; }).join("");
    }
    var body = g + band + dots +
      (weeks.length > 1 ? '<path class="vua-draw" pathLength="1" d="' + path(weeks, function (x) { return x.date; }, function (x) { return x.mean; }) + '" fill="none" stroke="var(--a-acc)" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>' : "") +
      (px.length > 1 ? '<path class="vua-draw" pathLength="1" d="' + path(px, function (p) { return p[0]; }, function (p) { return p[1]; }) + '" fill="none" stroke="var(--a-px)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle class="vua-fade" cx="' + X(lp[0]).toFixed(1) + '" cy="' + Y(lp[1]).toFixed(1) + '" r="5" fill="var(--a-px)" stroke="var(--a-card)" stroke-width="2.5"/>' : "") +
      labels() + hov;
    return svg(w, h, "Kurs, mittleres Kursziel und Kurszielspanne über 12 Monate", body) +
      '<div class="vua-key k-xs k-mut k-b7 k-mt8">' + (px.length > 1 ? '<span><svg width="16" height="6" aria-hidden="true"><line x1="0" x2="16" y1="3" y2="3" stroke="var(--a-px)" stroke-width="2"/></svg> Aktienkurs</span>' : "") +
      '<span><svg width="16" height="6" aria-hidden="true"><line x1="0" x2="16" y1="3" y2="3" stroke="var(--a-acc)" stroke-width="3.5"/></svg> mittleres Kursziel</span>' +
      '<span><span class="vua-sw" style="background:var(--a-band)"></span>Spanne tiefstes bis höchstes Ziel</span><span><svg width="6" height="6" aria-hidden="true"><circle cx="3" cy="3" r="2.4" fill="var(--a-dot)"/></svg> einzelnes Kursziel</span></div>';
  }
  function list(d, k, cur) {
    return (d.changes || []).slice(0, k).map(function (ch) {
      var up = /hoch|angehoben|neu/i.test(ch.action), dn = /abgestuft|gesenkt/i.test(ch.action);
      return '<div class="k-row" style="align-items:center;gap:12px"><span class="vua-ic' + (up ? " up" : dn ? " dn" : "") + '" aria-hidden="true">' + (up ? "▲" : dn ? "▼" : "●") + '</span><div class="k-f1" style="min-width:0"><b class="k-sm">' + esc(ch.firm || "–") + '</b><div class="k-xs k-mut"><span class="k-b7' + (up ? " vua-up" : dn ? " vua-dn" : "") + '">' + esc(ch.action) + "</span>" +
        (ch.rating ? " · " + (ch.ratingPrior && ch.ratingPrior !== ch.rating ? W[ch.ratingPrior] + " → " : "") + W[ch.rating] : "") + "</div></div>" +
        '<div style="text-align:right;flex:none"><div class="k-sm k-b8">' + (ch.ptPrior && ch.ptPrior !== ch.pt ? '<span class="k-mut" style="text-decoration:line-through;font-weight:600">' + esc(money(ch.ptPrior, cur)) + "</span> " : "") + (ch.pt ? esc(money(ch.pt, cur)) : "") + '</div><div class="k-xs k-mut">' + de(ch.date) + "</div></div></div>";
    }).join("");
  }
  /** Zahlen hochzählen (nach dem Einfügen); ohne Bewegung bei prefers-reduced-motion. */
  function animate(el) {
    var w = root, nodes = el && el.querySelectorAll ? el.querySelectorAll("[data-vua-n]") : [];
    if (!nodes.length || !w.requestAnimationFrame || (w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    var t0 = null, dur = 900, items = Array.prototype.map.call(nodes, function (n) { return { n: n, v: +n.getAttribute("data-vua-n"), f: n.getAttribute("data-vua-f"), end: n.textContent }; });
    var fmt = function (it, x) { return it.f === "p" ? pct1(x) : it.f === "i" ? String(Math.round(x)) : money(Math.round(x), it.f.slice(2)); };
    var step = function (ts) {
      if (t0 == null) t0 = ts; var k = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      items.forEach(function (it) { it.n.textContent = k < 1 ? fmt(it, it.v * e) : it.end; });
      if (k < 1) w.requestAnimationFrame(step);
    };
    w.requestAnimationFrame(step);
  }
  /** HTML der Darstellung (innerhalb von .vsk). opts: {price, daily:[[Datum,Kurs]…], wide, doc}. */
  function render(d, opts) {
    opts = opts || {}; var doc = opts.doc || root.document; style(doc);
    var cur = d.currency || "USD", wide = !!opts.wide, c = d.counts || { buy: 0, hold: 0, sell: 0 }, n = c.buy + c.hold + c.sell, t = d.target, price = opts.price, parts = [], my = "vua-" + (++uid);
    var card = function (title, inner, cls) { return '<div class="vua-card ' + (cls || "") + '"><div class="k-eb">' + title + "</div>" + inner + "</div>"; };
    if (t) parts.push(hero(d, price, cur, wide));
    var ch = chart(d, opts.daily, wide ? 1060 : 340, wide ? 300 : 220, cur, wide);
    if (ch) parts.push(card("Kurs und Kursziele · 12 Monate", '<div class="k-mt12">' + ch + "</div>", "vua-full"));
    if (n) {
      var tr = trend(d, wide ? 900 : 320, wide ? 160 : 120);
      parts.push(card("Stimmung · " + n + " Banken", '<div class="vua-mood k-mt12">' + donut(c, wide ? 150 : 124, wide ? 16 : 14) + legend(c) + "</div>" +
        (tr ? '<div class="k-eb k-mt16">Anteil Kaufen · 12 Monate</div><p class="k-sm k-sec k-b7 k-mt4">' + tr.from + " % → " + tr.to + " %: die Banken sind " + (tr.delta >= 5 ? '<b class="vua-up">' : tr.delta <= -5 ? '<b class="vua-dn">' : "<b>") + tr.word + "</b> als vor zwölf Monaten.</p>" + '<div class="k-mt8">' + tr.html + "</div>" : "")));
    }
    if ((d.changes || []).length) parts.push(card("Letzte Meldungen", '<div class="k-mt4">' + list(d, wide ? 7 : 5, cur) + "</div>"));
    var note = '<p class="k-xs k-mut k-mt12">Angabe Dritter: Einstufungen und Kursziele von Analystenhäusern, Quelle Benzinga, letzte Meldung ' + de(d.asOf) +
      ". Spanne, Mittel und Verteilung aus der jüngsten Meldung je Bank der letzten 12 Monate" + (t ? " (" + t.count + " Banken)" : "") + ". Keine Empfehlung, keine Anlageberatung.</p>";
    if (doc && doc.getElementById && root.setTimeout) root.setTimeout(function () { animate(doc.getElementById(my)); }, 0);
    return '<div class="vua' + (wide ? " wide" : "") + '" id="' + my + '">' + parts.join("") + "</div>" + note;
  }
  root.VUAnalystenView = { render: render, animate: animate, consensusWord: consensusWord, CSS: CSS };
})(typeof window !== "undefined" ? window : globalThis);
