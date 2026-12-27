/* =========================================================================
   VISION UNIVERSE — assets/vu-analysten-view.js     Darstellung der Analysten-Ratings (Variante D, Owner 23.12.2026)

   Aufbau wie „Aus dem Geschäftsbericht“ (aktie/bericht.js/.css, Owner 27.12.2026: „so in der Art auch für die Analysten-Ratings“):
   Karten zum Wischen im Fenster, Fortschritt oben, Pfeile unten; je Karte Kennzeile mit Nummer, große Zahl, fette Überschrift.
     1 Kursziel (Neon)        mittleres Kursziel sehr groß, Potenzial, Spanne Tief–Hoch mit Kurs und Ziel, Kurs, Banken, Konsens
     2 Kurs und Kursziele     12 Monate: Aktienkurs, mittleres Kursziel, Band tiefstes–höchstes Ziel, einzelne Ziele als Punkte
     3 Stimmung (grau)        Anteil Kaufen groß, Balkenzeilen Kaufen/Halten/Verkaufen
     4 Anteil Kaufen (Neon)   jüngster Anteil groß, Vergleich zum Vorjahr, Monatsbalken
     5 Letzte Meldungen
   Neon nur deckend, keine Verläufe, kein Leuchten. Breit (/analysten/) dieselben Karten im Raster.
   Werte Dritter: „Angabe Dritter“, Quelle, Datum (WORTWAHL.md Z. 21/44). Farbe trägt nie allein: Beschriftung und Legende.
   ========================================================================= */
(function (root) {
  "use strict";
  var W = { buy: "Kaufen", hold: "Halten", sell: "Verkaufen" };
  var MON = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
  var uid = 0;
  var CSS =
    /* Bausteine wie „Aus dem Geschäftsbericht“ (aktie/bericht.css, Owner 27.12.2026): Karten zum Wischen mit Fortschritt oben,
       Pfeilen unten, Kennzeile mit Nummer, sehr große Zahl, fette Überschrift, Balkenzeilen. Kartenflächen wie dort: li Neon mit
       #101318, du dunkel #101112 (im Dunklen weiß), gr Seitenkarte --k-card. Jede Fläche setzt ihre Farben (--c-*); Neon nur deckend. */
    ".vsk .vua{--c-bg:var(--k-card);--c-fg:var(--k-ink);--c-mut:var(--k-mut);--c-acc:var(--k-lc);--c-on:var(--k-on-hi);--c-px:var(--k-hi);--c-band:var(--k-track);--c-dot:#8b9097;--c-dn:#ff5a4f;--c-hair:var(--k-hair);--c-mid:var(--k-track);position:relative}" +
    ".vsk .vua .li{--c-bg:#c8f531;--c-fg:#101318;--c-mut:#101318;--c-acc:#101318;--c-px:#101318;--c-hair:#101318;--c-mid:#fff}" +
    ".vsk .vua .du{--c-bg:#101112;--c-fg:#fff;--c-mut:#a1a7af;--c-acc:#c8f531;--c-px:#fff;--c-band:#2a2a2d;--c-dot:#8b9097;--c-hair:#2a2a2d;--c-mid:#2a2a2d}" +
    ":root[data-theme=dark] .vsk .vua .du{--c-bg:#fff;--c-fg:#101318;--c-mut:#5f646b;--c-acc:#101318;--c-px:#8b9097;--c-band:#e4e4e4;--c-dot:#8b9097;--c-dn:#c4281c;--c-hair:#dcdcdc;--c-mid:#e4e4e4}" +
    ":root:not([data-theme=dark]) .vsk .vua .gr{--c-dn:#c4281c}" +
    /* Karten und Deck. */
    ".vsk .vua-ka{position:relative;display:flex;flex-direction:column;border-radius:30px;padding:22px 20px 18px;background:var(--c-bg);color:var(--c-fg);overflow:hidden}" +
    ".vsk .vua-ka .k-mut,.vsk .vua-ka .k-sec{color:var(--c-mut)}.vsk .vua-ka .k-row{border-bottom-color:var(--c-hair)}" +
    ".vsk .vua-ke{display:flex;justify-content:space-between;gap:10px;font-size:11.5px;font-weight:800;letter-spacing:.1em;text-transform:uppercase}" +
    ".vsk .vua-ka h3{margin:6px 0 0;font-size:25px;line-height:1.08;font-weight:900;letter-spacing:-.035em;text-wrap:balance}" +
    ".vsk .vua-za{display:block;margin:10px 0 4px;font-size:76px;line-height:.95;font-weight:900;letter-spacing:-.05em;white-space:nowrap;font-variant-numeric:tabular-nums}.vsk .vua-za small{margin-left:.22em;font-size:.42em;letter-spacing:-.02em}" +
    ".vsk .vua-za.s2{font-size:62px}.vsk .vua-za.s3{font-size:52px}" +
    ".vsk .vua-fu{display:flex;justify-content:space-between;margin-top:auto;padding-top:16px;font-size:15px;font-weight:800}" +
    ".vsk .vua-pg{display:flex;gap:4px;margin:0 0 12px}.vsk .vua-pg i{flex:1;height:4px;border-radius:9px;background:var(--k-track)}.vsk .vua-pg i.an{background:var(--k-ink)}" +
    ".vsk .vua-de{display:flex;gap:10px;overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;margin:0 -16px;padding:0 16px;scrollbar-width:none}.vsk .vua-de::-webkit-scrollbar{display:none}" +
    ".vsk .vua-de>.vua-ka{flex:0 0 calc(100% - 22px);scroll-snap-align:center;scroll-snap-stop:always;min-height:min(560px,calc(100dvh - 260px))}" +
    ".vsk .vua-nv{display:flex;justify-content:center;gap:10px;padding:12px 0 0}.vsk .vua-nv button{width:52px;height:44px;border-radius:99px;background:var(--k-card);color:var(--k-ink);font-size:22px;text-align:center}.vsk .vua-nv button:disabled{opacity:.35;cursor:default}" +
    ".vsk .vua.wide{display:grid;grid-template-columns:1fr 1fr;gap:12px}.vsk .vua.wide .vua-full{grid-column:1/-1}" +
    ".vsk .vua :is(button,.vua-de):focus-visible{outline:3px solid var(--k-hi);outline-offset:2px}" +
    /* Spanne auf der Neon-Karte: schwarzer Balken auf weißer Spur. */
    ".vsk .vua-rng{position:relative;height:64px;margin:18px 4px 0}.vsk .vua-rng .t{position:absolute;left:0;right:0;top:28px;height:10px;border-radius:10px;background:var(--c-mid)}" +
    ".vsk .vua-rng .f{position:absolute;top:28px;height:10px;border-radius:10px;background:var(--c-fg)}" +
    ".vsk .vua-rng .p{position:absolute;top:23px;width:20px;height:20px;margin-left:-10px;border-radius:50%;background:var(--c-mid);border:4px solid var(--c-fg)}" +
    ".vsk .vua-rng .m{position:absolute;top:19px;width:5px;height:28px;margin-left:-2.5px;border-radius:3px;background:var(--c-fg)}" +
    ".vsk .vua-rng .lb{position:absolute;transform:translateX(-50%);white-space:nowrap;font:900 12.5px Inter,system-ui,sans-serif}.vsk .vua-rng .lb.top{top:0}.vsk .vua-rng .lb.bot{top:48px}" +
    ".vsk .vua-rng .e{position:absolute;top:48px;font:700 11px Inter,system-ui,sans-serif}" +
    ".vsk .vua-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}.vsk .vua-chip{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:99px;background:var(--c-mid);font-size:12.5px;font-weight:700}" +
    ".vsk .vua-chip b{font-weight:900}.vsk .vua-chip.c{background:#101318;color:#fff;font-weight:800}" +
    /* Balkenzeilen wie gb-bal: Name, Zahl, Balken, Anteil; Kaufen Neon (auf Neon schwarz). */
    ".vsk .vua-bal{display:grid;gap:9px;margin-top:14px}.vsk .vua-bal>div{display:grid;grid-template-columns:76px 30px minmax(0,1fr) 3em;align-items:center;gap:8px;font-size:13.5px;font-weight:700}" +
    ".vsk .vua-bal b{font-size:20px;text-align:right}.vsk .vua-bal u{display:block;height:16px;border-radius:5px;background:var(--k-line)}.vsk .vua-bal .buy u{background:#c8f531}.vsk .vua-bal .sell u{background:var(--k-hi)}.vsk .vua-bal em{font-style:normal;text-align:right;font-variant-numeric:tabular-nums}" +
    /* Monatsbalken „Anteil Kaufen“ wie gb-mb: weiß, der jüngste schwarz. */
    ".vsk .vua-mb{display:flex;align-items:flex-end;gap:4px;height:130px;margin-top:16px}.vsk .vua-mb i{flex:1;min-width:0;border-radius:5px;background:var(--c-mid)}.vsk .vua-mb i:last-child{background:var(--c-fg)}" +
    ".vsk .vua-mbx{display:flex;justify-content:space-between;margin-top:6px;font-size:11.5px;font-weight:800}" +
    ".vsk .vua-svg{display:block;overflow:visible}.vsk .vua-svg text{fill:var(--c-mut);font:600 11px Inter,system-ui,sans-serif}.vsk .vua-svg .i{fill:var(--c-fg);font-weight:800}" +
    ".vsk .vua-sw{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}" +
    ".vsk .vua-key{display:flex;gap:4px 14px;flex-wrap:wrap}.vsk .vua-up{color:var(--c-acc)}.vsk .vua-dn{color:var(--c-dn)}" +
    ".vsk .vua-ic{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-size:11px;background:var(--c-mid);color:var(--c-fg)}.vsk .vua-ic.up{background:#c8f531;color:#101318}.vsk .vua-ic.dn{background:#ff5a4f;color:#101318}" +
    /* Animationen beim Öffnen. */
    "@keyframes vua-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}@keyframes vua-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}@keyframes vua-fade{from{opacity:0}}@keyframes vua-grow{from{transform:scaleX(0)}}" +
    ".vsk .vua-ka{animation:vua-in .5s cubic-bezier(.2,.7,.2,1) both}.vsk .vua-ka:nth-child(2){animation-delay:.06s}.vsk .vua-ka:nth-child(3){animation-delay:.12s}" +
    ".vsk .vua-draw{stroke-dasharray:1;animation:vua-draw 1.2s .15s cubic-bezier(.3,.6,.2,1) both}.vsk .vua-fade{animation:vua-fade .9s .35s both}.vsk .vua-rng .f{transform-origin:left;animation:vua-grow .9s .2s cubic-bezier(.2,.7,.2,1) both}.vsk .vua-rng .f.dn{transform-origin:right}" +
    "@media (prefers-reduced-motion:reduce){.vsk .vua *,.vsk .vua-ka{animation:none!important}}";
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

  /* Karte 1 (Neon): mittleres Kursziel sehr groß, Potenzial als Überschrift, Spanne Tief–Hoch mit Kurs und Ziel, Kennzahlen. */
  function hero(d, price, cur, nr) {
    var t = d.target, c = d.counts || { buy: 0, hold: 0, sell: 0 }, up = price ? (t.mean / price - 1) * 100 : null, word = consensusWord(c);
    var lo = Math.min(t.low, price || t.low), hi = Math.max(t.high, price || t.high), span = hi - lo || 1, at = function (v) { return Math.max(0, Math.min(100, (v - lo) / span * 100)); };
    var rng = "", big = Math.round(t.mean).toLocaleString("de-DE");
    if (price) {
      var a = at(price), b = at(t.mean), near = Math.abs(a - b) < 24;
      rng = '<div class="vua-rng" role="img" aria-label="' + esc("Kurs " + money2(price, cur) + ", mittleres Kursziel " + money(t.mean, cur) + ", Spanne " + money(t.low, cur) + " bis " + money(t.high, cur)) + '">' +
        '<div class="t"></div><div class="f" style="left:' + Math.min(a, b).toFixed(1) + "%;width:" + Math.abs(b - a).toFixed(1) + '%"></div>' +
        '<div class="m" style="left:' + b.toFixed(1) + '%"></div><div class="p" style="left:' + a.toFixed(1) + '%"></div>' +
        '<span class="lb top" style="left:' + Math.max(10, Math.min(90, b)).toFixed(1) + '%">Ziel ' + esc(money(t.mean, cur)) + "</span>" +
        '<span class="lb ' + (near ? "bot" : "top") + '" style="left:' + Math.max(10, Math.min(90, a)).toFixed(1) + '%">Kurs ' + esc(money(price, cur)) + "</span>" +
        (near && a < 30 ? "" : '<span class="e" style="left:0">Tief ' + esc(money(t.low, cur)) + "</span>") + (near && a > 70 ? "" : '<span class="e" style="right:0">Hoch ' + esc(money(t.high, cur)) + "</span>") + "</div>";
    }
    return '<section class="vua-ka li vua-full" aria-label="Kursziel"><div class="vua-ke"><span>Kursziel der Banken · Angabe Dritter</span>' + nr + "</div>" +
      '<span class="vua-za' + (big.length > 6 ? " s3" : big.length > 5 ? " s2" : "") + '">' + countH(t.mean, "i", big) + "<small>" + sym(cur) + '</small></span><div class="k-xs k-b8">mittleres Kursziel</div>' +
      (up != null ? '<h3 class="k-mt12">' + countH(up, "p", pct1(up)) + " Potenzial zum Kurs</h3>" : "") + rng +
      '<div class="vua-chips">' + (price ? '<span class="vua-chip">Kurs <b>' + esc(money2(price, cur)) + "</b></span>" : "") +
      '<span class="vua-chip">Spanne <b>' + esc(money(t.low, cur)) + " – " + esc(money(t.high, cur)) + "</b></span>" +
      '<span class="vua-chip"><b>' + t.count + "</b> Banken</span>" + (word ? '<span class="vua-chip c">Konsens ' + W[word] + "</span>" : "") + "</div>" + "%FU%</section>";
  }
  /* Karte Stimmung: Anteil Kaufen groß, Balkenzeilen Kaufen/Halten/Verkaufen (wie die Vorher/Nachher-Balken des Berichts). */
  function mood(c, nr) {
    var n = c.buy + c.hold + c.sell; if (!n) return "";
    var p = Math.round(c.buy / n * 100), max = Math.max(c.buy, c.hold, c.sell) || 1;
    return '<section class="vua-ka gr" aria-label="Stimmung"><div class="vua-ke"><span>Stimmung · ' + n + " Banken</span>" + nr + "</div>" +
      '<span class="vua-za">' + countH(p, "i", String(p)) + '<small>%</small></span><h3>' + c.buy + " von " + n + (c.buy === 1 ? " Bank sagt" : " Banken sagen") + " Kaufen</h3>" +
      '<div class="vua-bal" role="img" aria-label="Einstufungen: ' + c.buy + " Kaufen, " + c.hold + " Halten, " + c.sell + ' Verkaufen">' + ["buy", "hold", "sell"].map(function (k) {
        return '<div class="' + k + '"><span>' + W[k] + '</span><b class="k-num">' + c[k] + '</b><i aria-hidden="true"><u style="width:' + Math.max(2, c[k] / max * 100).toFixed(1) + '%"></u></i><em>' + Math.round(c[k] / n * 100) + " %</em></div>";
      }).join("") + "</div>%FU%</section>";
  }
  /* Karte „Anteil Kaufen“ (Neon): jüngster Anteil groß, Satz zum Vergleich, Monatsbalken. */
  function trend(d, nr) {
    var M = (d.consensus || []).filter(function (m) { return m.buy + m.hold + m.sell > 0; });
    if (M.length < 2) return "";
    var v = M.map(function (m) { return m.buy / (m.buy + m.hold + m.sell) * 100; }), a = Math.round(v[0]), z = Math.round(v[v.length - 1]), dl = z - a;
    var word = dl >= 5 ? "optimistischer" : dl <= -5 ? "skeptischer" : "etwa gleich gestimmt", lab = function (m) { return MON[+m.month.slice(5, 7) - 1] + " " + m.month.slice(2, 4); };
    return '<section class="vua-ka li" aria-label="Anteil Kaufen"><div class="vua-ke"><span>Anteil Kaufen · 12 Monate</span>' + nr + "</div>" +
      '<span class="vua-za">' + z + "<small>%</small></span><h3>" + a + " % → " + z + " %: die Banken sind " + word + " als vor zwölf Monaten.</h3>" +
      '<div class="vua-mb" role="img" aria-label="' + esc("Anteil Kaufen je Monat von " + a + " auf " + z + " Prozent") + '">' + M.map(function (m, i) {
        var n = m.buy + m.hold + m.sell;
        return '<i style="height:' + Math.max(4, v[i]).toFixed(1) + '%" title="' + esc(MON[+m.month.slice(5, 7) - 1] + " " + m.month.slice(0, 4) + ": Kaufen " + m.buy + ", Halten " + m.hold + ", Verkaufen " + m.sell + " von " + n + " Banken") + '"></i>';
      }).join("") + '</div><div class="vua-mbx"><span>' + lab(M[0]) + "</span><span>" + lab(M[M.length - 1]) + "</span></div>%FU%</section>";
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
    var band = weeks.length > 1 ? '<path class="vua-fade" d="' + edge("high") + " L" + weeks.slice().reverse().map(function (x) { return X(x.date).toFixed(1) + " " + Y(x.low).toFixed(1); }).join(" L") + 'Z" fill="var(--c-band)"/>' +
      '<path class="vua-fade" d="' + edge("high") + '" fill="none" stroke="var(--c-band)" stroke-width="1"/><path class="vua-fade" d="' + edge("low") + '" fill="none" stroke="var(--c-band)" stroke-width="1"/>' : "";
    var path = function (arr, gx, gy) { return arr.map(function (x, k) { return (k ? "L" : "M") + X(gx(x)).toFixed(1) + " " + Y(gy(x)).toFixed(1); }).join(" "); };
    var dots = pts.filter(function (p) { return p.pt >= y0 && p.pt <= y1; }).map(function (p) { return '<circle class="vua-fade" cx="' + X(p.date).toFixed(1) + '" cy="' + Y(p.pt).toFixed(1) + '" r="2.4" fill="var(--c-dot)"><title>' + esc(de(p.date) + " · Kursziel " + money(p.pt, cur)) + "</title></circle>"; }).join("");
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
      (weeks.length > 1 ? '<path class="vua-draw" pathLength="1" d="' + path(weeks, function (x) { return x.date; }, function (x) { return x.mean; }) + '" fill="none" stroke="var(--c-acc)" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>' : "") +
      (px.length > 1 ? '<path class="vua-draw" pathLength="1" d="' + path(px, function (p) { return p[0]; }, function (p) { return p[1]; }) + '" fill="none" stroke="var(--c-px)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle class="vua-fade" cx="' + X(lp[0]).toFixed(1) + '" cy="' + Y(lp[1]).toFixed(1) + '" r="5" fill="var(--c-px)" stroke="var(--c-bg)" stroke-width="2.5"/>' : "") +
      labels() + hov;
    return svg(w, h, "Kurs, mittleres Kursziel und Kurszielspanne über 12 Monate", body) +
      '<div class="vua-key k-xs k-mut k-b7 k-mt8">' + (px.length > 1 ? '<span><svg width="16" height="6" aria-hidden="true"><line x1="0" x2="16" y1="3" y2="3" stroke="var(--c-px)" stroke-width="2"/></svg> Aktienkurs</span>' : "") +
      '<span><svg width="16" height="6" aria-hidden="true"><line x1="0" x2="16" y1="3" y2="3" stroke="var(--c-acc)" stroke-width="3.5"/></svg> mittleres Kursziel</span>' +
      '<span><span class="vua-sw" style="background:var(--c-band)"></span>Spanne tiefstes bis höchstes Ziel</span><span><svg width="6" height="6" aria-hidden="true"><circle cx="3" cy="3" r="2.4" fill="var(--c-dot)"/></svg> einzelnes Kursziel</span></div>';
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
  /** Wischen wie im Geschäftsbericht: Fortschritt, Pfeile, Pfeiltasten; ohne Bewegung bei prefers-reduced-motion. */
  function wire(el) {
    var de = el && el.querySelector ? el.querySelector(".vua-de") : null;
    if (!de || de.getAttribute("data-on")) return;
    de.setAttribute("data-on", "1");
    var w = root, marks = el.querySelectorAll(".vua-pg i"), arrows = el.querySelectorAll(".vua-nv button"), calm = w.matchMedia && w.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function at() { var m = de.scrollLeft + de.clientWidth / 2, a = 0; Array.prototype.forEach.call(de.children, function (c, i) { if (c.offsetLeft - de.offsetLeft <= m) a = i; }); return a; }
    function paint() { var a = at(); Array.prototype.forEach.call(marks, function (x, i) { x.className = i <= a ? "an" : ""; }); if (arrows.length) { arrows[0].disabled = a === 0; arrows[1].disabled = a === de.children.length - 1; } }
    function go(i) { var c = de.children[Math.max(0, Math.min(de.children.length - 1, i))]; if (c) de.scrollTo({ left: c.offsetLeft - de.offsetLeft - (de.clientWidth - c.clientWidth) / 2, behavior: calm ? "auto" : "smooth" }); }
    de.addEventListener("scroll", paint, { passive: true });
    el.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-vua-go]"); if (b) go(at() + Number(b.getAttribute("data-vua-go"))); });
    de.addEventListener("keydown", function (e) { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); go(at() + (e.key === "ArrowRight" ? 1 : -1)); } });
    paint();
  }
  /** HTML der Darstellung (innerhalb von .vsk). opts: {price, daily:[[Datum,Kurs]…], wide, doc}.
      Schmal: Karten zum Wischen wie „Aus dem Geschäftsbericht“; breit (Seite /analysten/): dieselben Karten im Raster. */
  function render(d, opts) {
    opts = opts || {}; var doc = opts.doc || root.document; style(doc);
    var cur = d.currency || "USD", wide = !!opts.wide, c = d.counts || { buy: 0, hold: 0, sell: 0 }, t = d.target, price = opts.price, cards = [], my = "vua-" + (++uid);
    if (t) cards.push(hero(d, price, cur, "%NR%"));
    var ch = chart(d, opts.daily, wide ? 1060 : 340, wide ? 300 : 230, cur, wide);
    if (ch) cards.push('<section class="vua-ka du vua-full" aria-label="Kurs und Kursziele"><div class="vua-ke"><span>Kurs und Kursziele · 12 Monate</span>%NR%</div><h3>Ziele der Banken und Kurs im Vergleich</h3><div class="k-mt12">' + ch + "</div>%FU%</section>");
    cards.push(mood(c, "%NR%"));
    cards.push(trend(d, "%NR%"));
    if ((d.changes || []).length) cards.push('<section class="vua-ka du vua-full" aria-label="Letzte Meldungen"><div class="vua-ke"><span>Letzte Meldungen</span>%NR%</div><div class="k-mt4">' + list(d, wide ? 7 : 5, cur) + "</div>%FU%</section>");
    cards = cards.filter(Boolean);
    var n = cards.length;
    cards = cards.map(function (h, i) { return h.replace("%NR%", "<span>" + (i + 1) + "/" + n + "</span>").replace("%FU%", !wide && i === 0 && n > 1 ? '<div class="vua-fu" aria-hidden="true">Wischen<b>›</b></div>' : ""); });
    var note = '<p class="k-xs k-mut k-mt12">Angabe Dritter: Einstufungen und Kursziele von Analystenhäusern, Quelle Benzinga, letzte Meldung ' + de(d.asOf) +
      ". Spanne, Mittel und Verteilung aus der jüngsten Meldung je Bank der letzten 12 Monate" + (t ? " (" + t.count + " Banken)" : "") + ". Keine Empfehlung, keine Anlageberatung.</p>";
    if (doc && doc.getElementById && root.setTimeout) root.setTimeout(function () { var el = doc.getElementById(my); wire(el); animate(el); }, 0);
    if (wide) return '<div class="vua wide" id="' + my + '">' + cards.join("") + "</div>" + note;
    return '<div class="vua" id="' + my + '"><div class="vua-pg" aria-hidden="true">' + "<i></i>".repeat(n) + '</div><div class="vua-de" tabindex="0" role="group" aria-label="Karten zum Wischen">' + cards.join("") + "</div>" +
      (n > 1 ? '<div class="vua-nv"><button type="button" data-vua-go="-1" aria-label="Vorherige Karte">‹</button><button type="button" data-vua-go="1" aria-label="Nächste Karte">›</button></div>' : "") + "</div>" + note;
  }
  root.VUAnalystenView = { render: render, animate: animate, consensusWord: consensusWord, CSS: CSS };
})(typeof window !== "undefined" ? window : globalThis);
