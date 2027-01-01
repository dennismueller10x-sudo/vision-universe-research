/* =========================================================================
   MARKTBRIEFING – SEITE AUF WWW.VISIONUNIVERSE.DE (/marktbriefing/)

   Erzeugt aus einem Briefing (engine.js) die öffentliche Seite als fertiges
   HTML: jede Szene, jede Zahl und die Kurzfassung stehen im Dokument (Google,
   KI-Suche, ohne JavaScript lesbar). landing/marktbriefing/mb.js ergänzt nur
   Bewegung, den abfahrbaren Kursverlauf und die Karten-Ansicht.

   CSP der Website: kein Inline-Skript, kein Inline-Stil-Block. Daten für das
   Skript stehen als <script type="application/json"> (wird nicht ausgeführt),
   Stile in mb.css; Stil-Attribute sind erlaubt (style-src-attr).

   Kopf, Menü und Fuß kommen aus landing/news/index.html (eine Quelle für die
   Navigation). Farben nach dem Design-System: Weiß, Schwarz, Neongrün, Grau;
   Plus = neongrüne Pille, Minus = schwarze Pille, kein Rot.
   ========================================================================= */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var Render = isNode ? require("./render.js") : global.VUMarketBriefingRender;

  var SITE = "https://www.visionuniverse.de";
  /* Wie landing/news/index.html: Research-Navigation im Quelltext, der Website-Build (landing/scripts/build.mjs) entfernt sie. */
  var NAV_HEAD = '<link rel="stylesheet" href="/assets/site-navigation.css">';
  var NAV_BODY = '<vu-navigation></vu-navigation><script src="/assets/site-navigation.js"></script>';
  var WD = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
  var MO = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  var MS = ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sep.", "Okt.", "Nov.", "Dez."];

  function esc(s) { return String(s == null ? "" : s).replace(/(\d) %/g, "$1 %").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function num(x, d) { return Math.abs(x).toFixed(d == null ? 1 : d).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
  function sg(x) { return x > 0 ? "+" : x < 0 ? "−" : ""; }
  function pct(x, d) { var n = num(x, d); return (/[1-9]/.test(n) ? sg(x) : "") + n + " %"; }
  function pill(x, d) { return '<span class="mb-pill ' + (x < 0 ? "dn" : x > 0 ? "up" : "nt") + '">' + (x < 0 ? "▼ " : x > 0 ? "▲ " : "") + num(x, d) + " %</span>"; }
  function dmy(iso) { return iso.slice(8, 10) + "." + iso.slice(5, 7) + "."; }
  function longDate(iso) { var d = new Date(iso + "T12:00:00Z"); return WD[d.getUTCDay()] + ", " + d.getUTCDate() + ". " + MO[d.getUTCMonth()] + " " + d.getUTCFullYear(); }
  function tag(t, i) { return '<span class="mb-tag">' + (i ? ic(i, "mb-ti") : "") + esc(t) + "</span>"; }
  /* Icons aus render.js (eine Quelle für Karten und Seite). */
  function ic(name, cls) { return '<svg class="' + (cls || "mb-i") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (Render.ICONS[name] || "") + "</svg>"; }
  function eye(name, t) { return '<p class="mb-eye mb-ei">' + ic(name) + esc(t) + "</p>"; }

  /* Angaben Dritter je Art eine eigene Szene (Recherche-Lauf, Owner 25.11.2026): Zitat (Bank, Researchhaus, X),
     Linie (Makro-Reihe), Balken, große Zahlen; ohne Grafik eine Nachricht. Quelle steht im Etikett. */
  /* Owner 28.11.2026: kein „Angabe Dritter“ im Etikett, die Quelle selbst kennzeichnet die fremde Angabe (WORTWAHL Regel 5). */
  function srcLabel(c) { return "Quelle: " + (c.publisher === "X" && c.source ? c.source.replace(/^X · /, "X · ").split(",")[0] : c.publisher); }
  function richThird(c) { return !!(c.quote || c.line || c.bars || c.stats || c.compare); }
  function compareSvg(cp) {
    var all = cp.series[0].points.concat(cp.series[1].points).map(function (p) { return p[1]; });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all); if (hi === lo) hi = lo + 1;
    var W = 600, H = 260, n = Math.max(cp.series[0].points.length, cp.series[1].points.length);
    var line = function (pts) { return pts.map(function (p, i) { return (14 + i / (pts.length - 1) * (W - 40)).toFixed(1) + "," + (H - 14 - (p[1] - lo) / (hi - lo) * (H - 28)).toFixed(1); }).join(" "); };
    var f = function (x) { return num(x, cp.digits) + (cp.unit ? " " + cp.unit : ""); }, last = function (r) { return r.points[r.points.length - 1][1]; };
    var dt = function (t) { return String(t).slice(0, 10).split("-").reverse().join("."); };
    return '<figure class="mb-line mb-cmp"><svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<polyline points="' + line(cp.series[1].points) + '" fill="none" stroke="#f4f5f1" stroke-width="4" stroke-dasharray="10 8" vector-effect="non-scaling-stroke"/>' +
      '<polyline points="' + line(cp.series[0].points) + '" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>' +
      '<figcaption><span>' + esc(dt(cp.series[0].points[0][0])) + (cp.rebase ? " = 100" : "") + "</span><b>" + esc(dt(cp.series[0].points[cp.series[0].points.length - 1][0])) + "</b></figcaption>" +
      '<p class="mb-leg"><span><i class="a"></i>' + esc(cp.series[0].label) + " · " + esc(f(last(cp.series[0]))) + '</span><span><i class="b"></i>' + esc(cp.series[1].label) + " · " + esc(f(last(cp.series[1]))) + "</span></p></figure>";
  }
  function lineSvg(pts, unit, digits) {
    var v = pts.map(function (p) { return p[1]; }), lo = Math.min.apply(null, v), hi = Math.max.apply(null, v); if (hi === lo) hi = lo + 1;
    var W = 600, H = 240, xy = pts.map(function (p, i) { return [(14 + i / (pts.length - 1) * (W - 40)).toFixed(1), (H - 12 - (p[1] - lo) / (hi - lo) * (H - 24)).toFixed(1)]; });
    var d = (digits == null ? 1 : digits), f = function (x) { return (x < 0 ? "−" : "") + num(x, d) + (unit ? " " + unit : ""); };
    var dt = function (t) { return String(t).slice(0, 10).split("-").reverse().join("."); };
    var zero = lo < 0 && hi > 0 ? '<line x1="0" x2="' + W + '" y1="' + (H - 12 - (0 - lo) / (hi - lo) * (H - 24)).toFixed(1) + '" y2="' + (H - 12 - (0 - lo) / (hi - lo) * (H - 24)).toFixed(1) + '" stroke="#5b5d57" stroke-width="2" stroke-dasharray="8 8" vector-effect="non-scaling-stroke"/>' : "";
    var lastP = xy[xy.length - 1];
    return '<figure class="mb-line"><svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" aria-hidden="true">' + zero + '<polyline points="' + xy.map(function (q) { return q.join(","); }).join(" ") +
      '" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>' +
      '<line x1="' + lastP[0] + '" x2="' + lastP[0] + '" y1="' + lastP[1] + '" y2="' + lastP[1] + '" stroke="currentColor" stroke-width="16" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>' +
      '<figcaption><span>' + esc(dt(pts[0][0])) + " · " + esc(f(pts[0][1])) + "</span><b>" + esc(dt(pts[pts.length - 1][0])) + " · " + esc(f(pts[pts.length - 1][1])) + "</b></figcaption></figure>";
  }
  function thirdScene(f, id) {
    var head = tag(srcLabel(f), f.quote ? "bank" : (f.line || f.compare) ? "gauge" : "news"), body = "", bg = "w";
    if (f.quote) {
      bg = "k";
      body = '<blockquote class="mb-quote">„' + esc(f.quote) + "“</blockquote>" + (f.speaker ? '<p class="mb-who">' + esc(f.speaker) + "</p>" : "") +
        '<h2 class="mb-claim mb-m">' + esc(f.title) + "</h2>" + (f.sub ? '<p class="mb-say">' + esc(f.sub) + "</p>" : "");
    } else if (f.compare) {
      body = '<h2 class="mb-claim mb-m">' + esc(f.title) + "</h2>" + (f.sub ? '<p class="mb-say">' + esc(f.sub) + "</p>" : "") +
        (f.compare.label ? '<p class="mb-sub">' + esc(f.compare.label) + "</p>" : "") + compareSvg(f.compare);
    } else if (f.line) {
      body = '<h2 class="mb-claim mb-m">' + esc(f.title) + "</h2>" + (f.sub ? '<p class="mb-say">' + esc(f.sub) + "</p>" : "") +
        (f.line.label ? '<p class="mb-sub">' + esc(f.line.label) + "</p>" : "") + lineSvg(f.line.points, f.line.unit, f.line.digits);
    } else if (f.bars) {
      var rows = f.bars.rows, mx = Math.max.apply(null, rows.map(function (r) { return Math.abs(r.value); })) || 1, u = f.bars.unit || "%";
      var fv = function (x) { return u === "%" ? pct(x) : sg(x) + num(x, 1) + " " + u; };
      body = '<h2 class="mb-claim mb-m">' + esc(f.title) + "</h2>" + (f.sub ? '<p class="mb-say">' + esc(f.sub) + "</p>" : "") + '<div class="mb-xbars">' +
        rows.map(function (r) { return '<div class="mb-st"><b>' + esc(r.label) + '</b><div class="mb-tr"><i data-w="' + (Math.abs(r.value) / mx * 100).toFixed(1) + '"' + (r.value > 0 ? ' class="up"' : "") + '></i></div><span class="mb-v">' + fv(r.value) + "</span></div>"; }).join("") + "</div>";
    } else if (f.stats) {
      bg = "l";
      body = '<h2 class="mb-claim mb-m">' + esc(f.title) + "</h2>" + (f.sub ? '<p class="mb-say">' + esc(f.sub) + "</p>" : "") + '<div class="mb-facts">' +
        f.stats.map(function (x) { return "<div><b>" + esc(x.text != null ? x.text : (x.unit === "%" ? pct(x.value) : num(x.value, x.digits == null ? 1 : x.digits) + (x.unit ? " " + x.unit : ""))) + "</b>" + esc(x.label) + (x.sub ? ", " + esc(x.sub) : "") + "</div>"; }).join("") + "</div>";
    } else {
      body = '<h2 class="mb-claim mb-m">' + esc(f.title) + "</h2>" + (f.sub ? '<p class="mb-say">' + esc(f.sub) + "</p>" : "");
    }
    return { id: id, bg: bg, toc: f.title, html: '<div class="mb-in">' + head + body + "</div>" };
  }  /* Kurzfassung: Icon je Satz nach Inhalt. */
  function sumIcon(t, i, b) {
    if (/^Als Nächstes/.test(t)) return "markt";
    if (/Schwergewicht/.test(t)) return "heavy";
    if (/US-Aktien schlossen/.test(t)) return "dots";
    if (/Rendite/.test(t)) return "rate";
    if (/Tage|Woche|seit/.test(t)) return "clock";
    if (i === 0) return /verloren/.test(t) ? "down" : "up";
    return "news";
  }
  var WK = { Montag: "Mo", Dienstag: "Di", Mittwoch: "Mi", Donnerstag: "Do", Freitag: "Fr" };
  function uniqSrc(list) { var seen = {}; return list.filter(function (x) { if (seen[x.url]) return false; seen[x.url] = 1; return true; }); }
  function ldTag(o) { return '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, "\\u003c") + "</script>"; }

  /* Szenen: eine Aussage je Bildschirm. Gibt [{id, bg, toc, html}] zurück. */
  function scenes(b, o) {
    var C = {}; b.cards.forEach(function (c) { C[c.id] = c; });
    var IX = {}; (C.indices ? C.indices.bars.rows : []).forEach(function (r) { IX[r.label] = r.value; });
    var MC = {}; (C.megacaps ? C.megacaps.bars.rows : []).forEach(function (r) { MC[r.label] = r.value; });
    var third = b.cards.filter(function (c) { return c.type === "THIRD"; });
    var S = [], ov = C.overview, day = longDate(b.session);
    var pdf = o.pdf ? '<a class="mb-btn mb-soft" href="' + esc(o.pdf) + '" download>PDF herunterladen</a>' : "";
    var play = '<button class="mb-btn" type="button" data-mb-play>▶ Als Karten ansehen</button>';

    var lead = [["Nasdaq 100", IX["Nasdaq 100"]], ["S&P 500", IX["S&P 500"]], ["Dow Jones", IX["Dow Jones"]]].filter(function (x) { return x[1] != null; });
    var topMc = C.megacaps && C.megacaps.bars.rows[0];
    if (topMc) lead.push([topMc.label, topMc.value]);
    S.push({ id: "start", bg: "l", toc: ov.title, html:
      '<div class="mb-in"><p class="mb-eye">Marktbriefing · Börsenschluss ' + esc(day) + '</p><h1 class="mb-claim mb-h1">' + esc(ov.title) + "</h1>" +
      (ov.sub ? '<p class="mb-say">' + esc(ov.sub) + "</p>" : "") +
      '<div class="mb-chips">' + lead.map(function (x) { return '<div class="mb-chip">' + esc(x[0]) + '<b data-to="' + x[1] + '">' + pct(x[1]) + "</b></div>"; }).join("") + "</div>" +
      '<div class="mb-acts">' + play + pdf + '</div></div><p class="mb-hint" aria-hidden="true">↓ <span>Wischen für den ganzen Tag</span></p>' });

    S.push({ id: "kurz", bg: "w", toc: "Das Wichtigste in Kürze", html:
      '<div class="mb-in">' + eye("news", "Das Wichtigste in Kürze") + '<ol class="mb-sum">' + (b.summary || []).map(function (t, i) { return "<li>" + ic(sumIcon(t, i, b), "mb-si") + "<span>" + esc(t) + "</span></li>"; }).join("") + "</ol></div>" });
    third.filter(function (c) { return c.lead && !c.columns; }).forEach(function (f, n) { S.push(thirdScene(f, "vorn-" + (n + 1))); });

    if (ov.chart) {
      var q = IX["Nasdaq 100"];
      S.push({ id: "verlauf", bg: "w", toc: "Der Tag im Verlauf", html:
        '<div class="mb-in"><div class="mb-row"><div><p class="mb-eye" data-mb-who>Nasdaq 100 · Tagesverlauf</p><div class="mb-huge mb-num" data-mb-num>' + pct(q, 2) + '</div><p class="mb-eye" data-mb-when>Schluss · ' + esc(day) + "</p></div>" +
        '<div class="mb-ctl"><div class="mb-seg" role="group" aria-label="Index"><button type="button" data-k="QQQ" aria-pressed="true">Nasdaq</button><button type="button" data-k="SPY" aria-pressed="false">S&amp;P 500</button></div>' +
        '<div class="mb-seg" role="group" aria-label="Zeitraum"><button type="button" data-r="1d" aria-pressed="true">1 Tag</button><button type="button" data-r="1m" aria-pressed="false">1 Monat</button></div></div></div>' +
        '<div class="mb-fig" data-mb-tape><svg role="img" aria-label="Nasdaq 100 im Tagesverlauf gegen den Vortagesschluss"></svg></div><p class="mb-note">Finger oder Maus über die Kurve führen. Verlauf gegen Vortagesschluss, verzögert.</p></div>' });
    }

    if (C.indices) {
      var rows = C.indices.bars.rows, dn = rows.filter(function (r) { return r.value < 0; }).length, up = rows.length - dn;
      var claim = dn === rows.length ? "Alle " + rows.length + " Indizes im Minus." : up === rows.length ? "Alle " + rows.length + " Indizes im Plus." : dn + " von " + rows.length + " Indizes im Minus.";
      var mx = Math.max.apply(null, rows.map(function (r) { return Math.abs(r.value); })) || 1;
      S.push({ id: "indizes", bg: "k", toc: claim.replace(".", ""), html:
        '<div class="mb-in">' + eye("globe", "Weltweit") + '<h2 class="mb-claim">' + esc(claim) + '</h2><div class="mb-stack">' +
        rows.slice().sort(function (a, c) { return a.value - c.value; }).map(function (r) {
          return '<div class="mb-st"><b>' + esc(r.label) + '</b><div class="mb-tr"><i data-w="' + (Math.abs(r.value) / mx * 100).toFixed(1) + '"' + (r.value > 0 ? ' class="up"' : "") + '></i></div><span class="mb-v">' + pct(r.value) + "</span></div>"; }).join("") + "</div></div>" });
    }

    var sec = third.filter(function (c) { return !c.columns && !richThird(c) && !c.lead; })[0];
    if (topMc) {
      S.push({ id: "schwergewichte", bg: "w", toc: topMc.label + " " + pct(topMc.value, 0), html:
        '<div class="mb-in">' + (sec ? tag(srcLabel(sec), "news") : tag("Die Schwergewichte", "heavy")) + '<div class="mb-huge" data-to="' + topMc.value + '" data-d="0">' + pct(topMc.value, 0) + "</div>" +
        '<h2 class="mb-claim mb-m">' + esc(sec ? sec.title : C.megacaps.title) + "</h2>" + (sec && sec.sub ? '<p class="mb-say">' + esc(sec.sub) + "</p>" : "") +
        '<div class="mb-pills">' + C.megacaps.bars.rows.slice(1).map(function (r) { return '<span class="mb-pair"><b>' + esc(r.label) + "</b>" + pill(r.value) + "</span>"; }).join("") + "</div></div>" });
    }

    if (C.valuation) {
      var val = C.valuation, vn = val.columns.rows[0], vmax = Math.max.apply(null, val.columns.rows.map(function (r) { return Math.max(r.values[0], r.values[1]); })) * 1.08;
      S.push({ id: "bewertung", bg: "l", toc: "Bewertung: " + val.title.replace(/^\w+: /, ""), html:
        '<div class="mb-in mb-duo"><div class="mb-col">' + tag("Eigene Auswertung", "scale") + '<p class="mb-eye">Bewertung ' + esc(vn.label) + ' · Kurs geteilt durch Gewinn</p><div class="mb-huge">' + num(vn.values[0], 0) + '<span class="mb-arrow"> → </span>' + num(vn.values[1], 0) + "</div>" +
        '<p class="mb-say">' + esc(val.title) + ". Grundlage sind die Gewinne der letzten vier gemeldeten Quartale.</p></div>" +
        '<div class="mb-db">' + val.columns.rows.map(function (r) { var a = r.values[0], c = r.values[1];
          return '<div class="mb-dbr"><b>' + esc(r.label) + '</b><div class="mb-trk"><i style="left:' + (Math.min(a, c) / vmax * 100).toFixed(1) + "%;width:" + (Math.abs(a - c) / vmax * 100).toFixed(1) + '%"></i><s style="left:' + (a / vmax * 100).toFixed(1) + '%"></s><u data-l="' + (c / vmax * 100).toFixed(1) + '" style="left:' + (a / vmax * 100).toFixed(1) + '%"></u></div><span>' + num(c) + "</span></div>"; }).join("") +
        '<div class="mb-leg"><span class="w">am 12-Monats-Hoch</span><span class="k">am ' + dmy(b.session) + "</span></div></div></div>" });
    }

    if (C.breadth) {
      var br = C.breadth, ad = br.pairs[0], hl = br.pairs[1], tot = ad.total || ad.a + ad.b, dnP = Math.round(ad.b / tot * 100), upP = Math.round(ad.a / tot * 100), dots = "";
      for (var k = 0; k < 100; k++) dots += '<i class="' + (k < upP ? "up" : k < 100 - dnP ? "fl" : "") + '" style="transition-delay:' + k * 9 + 'ms"></i>';
      S.push({ id: "marktbreite", bg: "k", toc: dnP + " % der Aktien im Minus", html:
        '<div class="mb-in mb-duo"><div class="mb-col">' + tag("Eigene Auswertung", "dots") + '<div class="mb-huge" data-to="' + dnP + '" data-d="0" data-plain="1">' + dnP + ' %</div><h2 class="mb-claim mb-m">der ' + num(tot, 0) + " US-Aktien schlossen im Minus.</h2>" +
        '<div class="mb-facts"><div><b>' + num(ad.a, 0) + "</b>gestiegen</div><div><b>" + num(ad.b, 0) + "</b>gefallen</div><div><b>" + hl.b + "</b>Schluss auf 52-Wochen-Tief, " + esc(hl.sub) + "</div></div></div>" +
        '<div class="mb-col"><div class="mb-dots" role="img" aria-label="' + upP + " von 100 Punkten gestiegen, " + dnP + ' gefallen">' + dots + '</div><div class="mb-leg"><span class="l">gestiegen</span><span class="g">unverändert</span><span class="w">gefallen</span><span>1 Punkt = 1 %</span></div></div></div>' });
    }

    if (C.context) {
      var cx = C.context, eps = cx.timeline.episodes || [];
      S.push({ id: "einordnung", bg: "w", toc: cx.title, html:
        '<div class="mb-in">' + tag("Eigene Auswertung", "clock") + '<h2 class="mb-claim">' + esc(cx.title) + '.</h2><p class="mb-say">' + esc(cx.sub) + " Jeder Punkt ist ein Handelstag, gruppiert nach Phasen.</p>" +
        '<div class="mb-eps">' + eps.map(function (e, i) {
          return '<div class="mb-ep' + (e.current ? " now" : "") + '"><b>' + MS[+e.from.slice(5, 7) - 1] + " " + e.from.slice(0, 4) + '</b><div class="mb-pts">' + e.days.map(function (d, j) { return '<i title="' + d[0].split("-").reverse().join(".") + ": " + pct(d[1]) + '" style="transition-delay:' + (i * 80 + j * 60) + 'ms"></i>'; }).join("") + "</div><span>" + pct(e.extreme) + "</span></div>"; }).join("") + "</div>" +
        '<div class="mb-facts">' + (cx.stats || []).map(function (s) { return "<div><b>" + pct(s.value) + "</b>" + esc(s.label) + ", " + esc(s.sub) + "</div>"; }).join("") + "</div></div>" });
    }

    /* Wechselnde Themen (topics.js): eine Szene je Thema, Liste mit Kürzel, Name und Wert. */
    var TI = { ueberverkauft: "down", ueberkauft: "up", momentum: "up", "neue-tiefs": "down", kreuzungen: "rate", "linie-200": "movers", volumen: "dots" }, tbg = ["k", "w", "l"];
    b.cards.filter(function (c) { return c.topic; }).forEach(function (t, n) {
      var groups = t.groups || [{ label: null, rows: t.bars.rows }], unit = t.groups ? "%" : t.bars.unit;
      var val = function (v) { return unit === "%" ? pill(v) : '<span class="mb-pill nt">' + (unit === "x" ? num(v, 1) + "×" : num(v, 0)) + "</span>"; };
      S.push({ id: t.id, bg: tbg[n % tbg.length], toc: t.title, html:
        '<div class="mb-in mb-duo mb-top"><div class="mb-col">' + tag("Eigene Auswertung", TI[t.topic] || "news") + eye(TI[t.topic] || "news", t.kicker.replace(/^Thema · /, "Thema · ")) +
        '<h2 class="mb-claim mb-m">' + esc(t.title) + '.</h2><p class="mb-say">' + esc(t.sub) + '</p></div><div class="mb-list">' +
        groups.map(function (g) { return (g.label ? '<p class="mb-sub">' + esc(g.label) + "</p>" : "") + g.rows.map(function (r) {
          return '<div class="mb-lr"><span class="mb-lg">' + esc(r.label.slice(0, 4)) + '</span><span class="mb-t">' + esc(r.label) + "<small>" + esc(r.sub) + "</small></span>" + val(r.value) + "</div>"; }).join(""); }).join("") +
        "</div></div>" });
    });

    third.filter(function (c) { return c.columns; }).forEach(function (f, n) {
      var r = f.columns.rows, last = r[r.length - 1].values[0];
      S.push({ id: "dritte-" + (n + 1), bg: "l", toc: f.title, html:
        '<div class="mb-in mb-duo"><div class="mb-col">' + tag(srcLabel(f), "bank") + '<div class="mb-huge" data-to="' + last + '" data-d="0" data-plain="1">' + num(last, 0) + ' %</div><h2 class="mb-claim mb-m">' + esc(f.title) + ".</h2>" + (f.sub ? '<p class="mb-say">' + esc(f.sub) + "</p>" : "") + "</div>" +
        '<div class="mb-colb">' + r.map(function (x) { return '<div><span>' + num(x.values[0], 0) + ' %</span><i class="' + (x.highlight ? "on" : "") + '" data-h="' + x.values[0] + '"></i><small>' + esc(x.label) + "</small></div>"; }).join("") + "</div></div>" });
    });

    third.filter(function (c) { return !c.columns && !c.lead && c !== sec; }).forEach(function (f, n) { S.push(thirdScene(f, "extern-" + (n + 1))); });

    if (C.movers) {
      S.push({ id: "bewegungen", bg: "w", toc: "Größte Bewegungen", html:
        '<div class="mb-in mb-duo mb-top"><div class="mb-col">' + eye("movers", "Einzelwerte") + '<h2 class="mb-claim">Die größten Bewegungen des Tages.</h2><p class="mb-say">Größte Anstiege und Rückgänge liquider US-Aktien am ' + dmy(b.session) + '.</p></div><div class="mb-list">' +
        C.movers.groups.map(function (g) { return '<p class="mb-sub">' + esc(g.label) + "</p>" + g.rows.map(function (r) { return '<div class="mb-lr"><span class="mb-lg">' + esc(r.label.slice(0, 4)) + '</span><span class="mb-t">' + esc(r.label) + "<small>" + esc(r.sub) + "</small></span>" + pill(r.value) + "</div>"; }).join(""); }).join("") + "</div></div>" });
    }

    if (C.rates) {
      var rt = C.rates;
      S.push({ id: "zinsen", bg: "k", toc: rt.title, html:
        '<div class="mb-in">' + eye("rate", "Zinsen und Sachwerte") + '<h2 class="mb-claim">' + esc(rt.title) + '.</h2><div class="mb-stack">' +
        rt.bars.rows.map(function (r) { return '<div class="mb-st"><b>' + esc(r.label) + '</b><div class="mb-tr"><i class="up" data-w="' + Math.min(100, Math.abs(r.value) / 16 * 100).toFixed(1) + '"></i></div><span class="mb-v">' + sg(r.value) + num(r.value, 0) + " bp</span></div>"; }).join("") +
        (rt.bars2 ? rt.bars2.rows.map(function (r) { return '<div class="mb-st"><b>' + esc(r.label) + '</b><div class="mb-tr"><i data-w="' + Math.min(100, Math.abs(r.value) / 6 * 100).toFixed(1) + '"></i></div><span class="mb-v">' + pct(r.value) + "</span></div>"; }).join("") : "") +
        '</div><p class="mb-note">Renditen in Basispunkten (neongrün): Fallende Renditen bedeuten steigende Anleihekurse.</p></div>' });
    }

    if (C.picture) {
      var pic = C.picture, a50 = pic.textStats.filter(function (s) { return s.label === "Marktbreite"; })[0];
      var ring = function (s, big) {
        var t = Math.max(0, Math.min(1, (s.value - s.min) / (s.max - s.min))), L = 2 * Math.PI * 46;
        var txt = s.unit === "COUNT" ? s.value + "/" + s.max : (s.min < 0 ? sg(s.value) : "") + num(s.value, 0) + "%";
        return '<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="46" fill="none" stroke="currentColor" stroke-opacity=".15" stroke-width="12"/>' +
          (t > 0 ? '<circle class="mb-ar" cx="60" cy="60" r="46" fill="none" stroke="#c8f531" stroke-width="12" stroke-linecap="round" data-d="' + (L * t).toFixed(1) + " " + L.toFixed(1) + '" stroke-dasharray="' + (L * t).toFixed(1) + " " + L.toFixed(1) + '" transform="rotate(-90 60 60)"/>' : "") +
          '<text x="60" y="69" text-anchor="middle" font-size="' + (big ? 26 : 24) + '" font-weight="900" fill="currentColor">' + txt + "</text></svg>"; };
      S.push({ id: "marktbild", bg: "w", toc: "Unser Marktbild", html:
        '<div class="mb-in">' + tag("Eigene Auswertung", "gauge") + (a50 ? '<div class="mb-gauge">' + ring(a50, true) + '<div class="mb-col"><span class="mb-pill dn">Vorsichtig</span><h2 class="mb-claim mb-m">Nur ' + Math.round(a50.value) + " von 100 Aktien über der 50-Tage-Linie.</h2><p class=\"mb-say\">Vortag " + num(a50.previous, 0) + " %. " + esc(pic.title) + ".</p></div></div>" : "") +
        '<div class="mb-rings">' + pic.textStats.filter(function (s) { return s !== a50; }).map(function (s) { return '<div class="mb-rg">' + ring(s) + "<b>" + esc(s.label) + "</b><small>" + esc(s.text) + "</small></div>"; }).join("") + '</div><p class="mb-note">' + esc(pic.note) + "</p></div>" });
    }

    if (C.agenda) {
      var ag = C.agenda.agenda, cnt = ag.counts || {}, KL = { zahlen: "Quartalszahlen", daten: "Wirtschaftsdaten", notenbank: "Notenbank", dividende: "Dividenden", markt: "Börsenkalender" };
      S.push({ id: "ausblick", bg: "w", toc: "Ausblick: die nächsten Tage", html:
        '<div class="mb-in">' + eye("markt", "Ausblick") + '<h2 class="mb-claim">' + esc(C.agenda.title) + '.</h2><div class="mb-kinds">' +
        Object.keys(KL).filter(function (k) { return cnt[k]; }).map(function (k) { return '<span class="mb-kind k-' + k + '">' + ic(k) + "<b>" + cnt[k] + "</b>" + (cnt[k] === 1 && k === "dividende" ? "Dividende" : KL[k]) + "</span>"; }).join("") + '</div><div class="mb-ag">' +
        ag.days.map(function (d) {
          return '<div class="mb-agd"><p class="mb-agh"><b>' + (WK[d.weekday] || d.weekday.slice(0, 2)) + "</b><span>" + dmy(d.date) + '</span></p><ul>' + d.items.map(function (x) {
            return '<li class="k-' + x.kind + '">' + ic(x.kind, "mb-ai") + '<div><span class="mb-vh">' + esc(x.kindLabel) + ": </span><b>" + esc(x.label) + "</b>" + (x.time ? "<small>" + esc(x.time) + "</small>" : "") + (x.sub ? "<em>" + esc(x.sub) + "</em>" : "") + "</div></li>"; }).join("") + "</ul></div>"; }).join("") +
        '</div><p class="mb-note">Termine laut Unternehmen und Behörden, Uhrzeiten deutscher Zeit. Termine können sich verschieben.</p></div>' });
    }

    S.push({ id: "ende", bg: "l", toc: "Karten, PDF und Quellen", html:
      '<div class="mb-in"><p class="mb-eye">Das war der Börsentag</p><h2 class="mb-claim mb-h1">' + b.cards.length + ' Karten zum Teilen.</h2><p class="mb-say">Dieselben Grafiken als Story, als PDF und in der App.</p><div class="mb-acts">' + play + pdf + "</div>" +
      (o.archive && o.archive.length > 1 ? '<nav class="mb-arch" aria-label="Frühere Ausgaben"><p class="mb-sub">Frühere Ausgaben</p>' + o.archive.slice(0, 15).map(function (d) { return '<a href="' + o.base + "marktbriefing/" + d + "/" + '"' + (d === b.session ? ' aria-current="page"' : "") + ">" + dmy(d) + d.slice(0, 4) + "</a>"; }).join("") + "</nav>" : "") +
      '<details class="mb-src"><summary>Quellen und Hinweise</summary><ul>' + b.cards.map(function (c) { return "<li>" + esc(c.title) + ": " + esc(c.source) + (c.url ? ' · <a href="' + esc(c.url) + '" rel="noopener">Originalquelle</a>' : "") +
        (c.sources ? " · " + uniqSrc(c.sources).map(function (x) { return '<a href="' + esc(x.url) + '" rel="noopener">' + esc(x.source) + "</a>"; }).join(", ") : "") + "</li>"; }).join("") + "</ul>" +
      "<p>Marktbriefing zum US-Handelstag " + esc(day) + ". Indizes über ETF-Proxies, Kurse zum Tagesschluss und im Tagesverlauf verzögert. Renditen: US Treasury und Bundesbank. Fundamentaldaten: SEC EDGAR. Marktbreite, Einordnung, Bewertung und Marktbild: eigene Auswertungen von Vision Universe. Angaben aus externen Quellen geben die jeweils genannte Quelle wieder.</p>" +
      "<p>Redaktionelle Einordnung, keine Anlageberatung und keine Kauf- oder Verkaufsempfehlung. " + esc(b.notes.forecast) + "</p></details></div>" });
    return S;
  }

  /* Seite. o: { chrome: {top, bottom} aus landing/news/index.html (Pfade für Tiefe 1), latest, archive, depth (1|2), pdf, image } */
  function page(b, o) {
    o = o || {};
    var depth = o.depth || 1, base = depth === 2 ? "../../" : "../";
    var S = scenes(b, { pdf: o.pdf, archive: o.archive, latest: o.latest, base: base });
    var C = {}; b.cards.forEach(function (c) { C[c.id] = c; });
    var path = "/marktbriefing/" + b.session + "/";
    var url = SITE + path, day = longDate(b.session);
    var title = "Börse am " + dmy(b.session) + b.session.slice(0, 4) + ": " + C.overview.title + " | Marktbriefing";
    var desc = (b.summary || []).slice(0, 2).join(" ").slice(0, 300);
    var img = o.image ? SITE + o.image : SITE + "/assets/share/news.jpg";
    var tape = C.overview.chart ? { QQQ: C.overview.chart.points, SPY: C.overview.chart.spy, month: C.overview.chart.month, close: { QQQ: (C.indices.bars.rows.filter(function (r) { return r.label === "Nasdaq 100"; })[0] || {}).value, SPY: (C.indices.bars.rows.filter(function (r) { return r.label === "S&P 500"; })[0] || {}).value }, day: day } : null;
    var ld = { "@context": "https://schema.org", "@type": "NewsArticle", headline: C.overview.title, description: desc, inLanguage: "de-DE",
      datePublished: b.generatedAt, dateModified: b.generatedAt, mainEntityOfPage: url, url: url, image: [img], articleSection: "Marktbriefing",
      author: { "@type": "Organization", name: "Vision Universe", url: SITE + "/" },
      publisher: { "@type": "Organization", name: "Vision Universe", logo: { "@type": "ImageObject", url: SITE + "/assets/vision-universe-logo-web.png" } },
      about: (C.megacaps ? C.megacaps.bars.rows.slice(0, 3) : []).map(function (r) { return { "@type": "Corporation", tickerSymbol: r.label }; }),
      isAccessibleForFree: true };
    var crumbs = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Vision Universe", item: SITE + "/" },
      { "@type": "ListItem", position: 2, name: "Marktbriefing", item: SITE + "/marktbriefing/" }].concat([{ "@type": "ListItem", position: 3, name: "Börsenschluss " + dmy(b.session) + b.session.slice(0, 4), item: url }]) };
    var shift = function (h) { return depth === 2 ? h.replace(/(["'(])\.\.\//g, "$1../../") : h; };
    var chrome = o.chrome || { top: "", bottom: "" };
    var cards = b.cards.map(function (c, i) { return '<template data-mb-card="' + i + '">' + Render.cardSvg(c, i, b.cards.length, b.session) + "</template>"; }).join("");
    return "<!doctype html>\n<html lang=\"de\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
      "<title>" + esc(title) + "</title>\n<meta name=\"description\" content=\"" + esc(desc) + "\">\n<meta name=\"robots\" content=\"noindex, nofollow\">\n" +
      '<link rel="canonical" href="' + url + '">\n<meta property="og:type" content="article">\n<meta property="og:site_name" content="Vision Universe">\n<meta property="og:locale" content="de_DE">\n' +
      '<meta property="og:url" content="' + url + '">\n<meta property="og:title" content="' + esc(C.overview.title + " · Marktbriefing") + '">\n<meta property="og:description" content="' + esc(desc) + '">\n<meta property="og:image" content="' + img + '">\n' + (o.imageSize ? '<meta property="og:image:width" content="' + o.imageSize[0] + '">\n<meta property="og:image:height" content="' + o.imageSize[1] + '">\n' : "") + '<meta property="og:image:alt" content="' + esc("Marktbriefing: " + C.overview.title) + '">\n<meta name="twitter:image" content="' + img + '">\n' +
      '<meta name="twitter:card" content="summary_large_image">\n<meta property="article:published_time" content="' + esc(b.generatedAt) + '">\n' +
      '<meta name="theme-color" content="#ffffff">\n<link rel="icon" href="' + base + 'assets/icon-192.png" type="image/png">\n<link rel="apple-touch-icon" href="' + base + 'assets/apple-touch-icon.png">\n<link rel="preload" href="' + base + 'assets/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>\n<link rel="stylesheet" href="' + base + 'web/site.css">\n<link rel="stylesheet" href="' + base + 'marktbriefing/mb.css">\n' +
      '<script src="' + base + 'web/site.js" defer></script>\n<script src="' + base + 'web/consent.js" defer></script>\n<script src="' + base + 'marktbriefing/mb.js" defer></script>\n<meta name="vu-ga" content="">\n' +
      ldTag(ld) + "\n" + ldTag(crumbs) + "\n" + NAV_HEAD + "</head>\n<body>" + NAV_BODY + "\n" + shift(chrome.top) + "\n" +
      '<main id="inhalt" class="mb" data-session="' + b.session + '">\n<div class="mb-bars" aria-hidden="true">' + S.map(function () { return "<i></i>"; }).join("") + "</div>\n" +
      '<aside class="mb-nav" aria-label="Kapitel"><a class="mb-back" href="../#archiv">← Alle Ausgaben</a><p class="mb-brand"><span class="mb-logo" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="#c8f531" stroke-width="2.2" stroke-linejoin="round"><path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 13 9 5 9-5"/></svg></span>Marktbriefing</p><p class="mb-stamp"><i></i>Börsenschluss ' + dmy(b.session) + '</p><ol class="mb-toc">' +
      S.map(function (s, i) { return '<li><a href="#' + s.id + '" data-go="' + i + '"><b>' + (i < 9 ? "0" : "") + (i + 1) + "</b><span>" + esc(s.toc) + "</span></a></li>"; }).join("") + '</ol><div class="mb-navfoot"><button class="mb-btn" type="button" data-mb-play>▶ Als Karten ansehen</button>' + (o.pdf ? '<a class="mb-btn mb-soft" href="' + esc(o.pdf) + '" download>PDF herunterladen</a>' : "") + "</div></aside>\n" +
      '<div class="mb-scenes">' + S.map(function (s, i) { return '<section class="mb-sc ' + s.bg + '" id="' + s.id + '" data-i="' + i + '" aria-label="' + esc(s.toc) + '">' + s.html + "</section>"; }).join("\n") + "</div>\n" +
      '<div class="mb-story" role="dialog" aria-modal="true" aria-label="Karten ansehen" hidden><div class="mb-stage"><div class="mb-prog"></div><button class="mb-x" type="button" aria-label="Schließen">✕</button><div class="mb-slide"></div><button class="mb-hit l" type="button" aria-label="Zurück"></button><button class="mb-hit r" type="button" aria-label="Weiter"></button></div></div>\n' +
      cards + "\n" + (tape ? '<script type="application/json" id="mb-tape">' + JSON.stringify(tape).replace(/</g, "\\u003c") + "</script>\n" : "") +
      "</main>\n" + shift(chrome.bottom) + "\n</body>\n</html>\n";
  }

  /* Kopf und Fuß aus landing/news/index.html: alles zwischen <body> und <main>, alles nach </main>. News-Markierung wird zum Marktbriefing. */
  function chromeFrom(newsHtml) {
    var bodyStart = newsHtml.indexOf(">", newsHtml.indexOf("<body")) + 1;
    var top = newsHtml.slice(bodyStart, newsHtml.indexOf("<main"));
    var bottom = newsHtml.slice(newsHtml.indexOf("</main>") + 7, newsHtml.lastIndexOf("</body>"));
    top = top.replace(/<vu-navigation><\/vu-navigation><script src="\/assets\/site-navigation\.js"><\/script>/g, "")
      .replace(/ aria-current="page"/g, "").replace(/href="\.\.\/marktbriefing\/"/g, 'href="../marktbriefing/" aria-current="page"');
    return { top: top.trim(), bottom: bottom.trim() };
  }

  /* Produktseite /marktbriefing/ wie Magazin und Aktienreport (Bausteine pvhero, m3, pvabout, pvpeek, pvtoc, pvend aus
     landing/web/site.css). o: { chrome, parts: {dot, stores} (ohne „Bald in der App verfügbar“: das Marktbriefing läuft schon im Browser, Owner 22.11.2026) aus landing/report/index.html, archive, pdf, img } */
  /* Archiv: Kacheln mit Teilen-Bild, Datum und Schlagzeile, nach Monat gruppiert (Owner 23.11.2026). Ohne ausgabe.json
     bleibt der Datums-Link. */
  function archiveBlock(o, b) {
    var list = (o.issues && o.issues.length ? o.issues : (o.archive || [b.session]).map(function (d) { return { session: d }; })).slice(0, 120), groups = [], cur = null;
    list.forEach(function (x) { var m = MO[+x.session.slice(5, 7) - 1] + " " + x.session.slice(0, 4); if (!cur || cur.m !== m) { cur = { m: m, items: [] }; groups.push(cur); } cur.items.push(x); });
    return '<section class="full mbarchiv" id="archiv"><div class="mbhead"><h2>Archiv</h2><span>' + list.length + (list.length === 1 ? " Ausgabe" : " Ausgaben") + "</span></div>" +
      groups.map(function (g) {
        return '<p class="mbarch-m">' + esc(g.m) + '</p><div class="mbarch-g">' + g.items.map(function (x) {
          var d = new Date(x.session + "T12:00:00Z");
          return '<a class="mbarch-c" href="' + x.session + '/">' + (x.thumb ? '<img src="' + x.session + "/" + x.thumb + '" alt="" loading="lazy" width="1200" height="630">' : '<span class="mbarch-ph"></span>') +
            '<span class="mbarch-t"><small>' + WD[d.getUTCDay()].slice(0, 2) + ", " + dmy(x.session) + x.session.slice(0, 4) + "</small><b>" + esc(x.title || "Marktbriefing") + "</b></span></a>";
        }).join("") + "</div>";
      }).join("") + "</section>";
  }
  function productPage(b, o) {
    var C = {}; b.cards.forEach(function (c) { C[c.id] = c; });
    var chrome = o.chrome || { top: "", bottom: "" }, P = o.parts || {}, ed = b.session + "/", img = o.img || {};
    var title = "Das Marktbriefing: der Börsentag in Szenen | Vision Universe";
    var desc = "Der Börsentag als Story zum Durchwischen, in der App und im Browser, und als PDF: aus über 6 Millionen Kursdaten, Bilanzen, Notenbanken, Nachrichtenagenturen und dem Research großer Banken.";
    var cta = function (href, text) { return '<a class="btn" href="' + href + '"><span>' + esc(text) + "</span>" + (P.dot || "") + "</a>"; };
    var peek = (img.cards || []).map(function (c) { return '<figure class="pvp mbp"><a href="' + ed + "#" + c.anchor + '"><img src="' + ed + c.file + '" alt="' + esc(c.title) + '" loading="lazy"></a><figcaption>' + esc(c.kicker) + "</figcaption></figure>"; }).join("");
    var ld = { "@context": "https://schema.org", "@type": "CollectionPage", name: "Marktbriefing", url: SITE + "/marktbriefing/", description: desc, inLanguage: "de-DE",
      publisher: { "@type": "Organization", name: "Vision Universe", url: SITE + "/" },
      hasPart: (o.archive || [b.session]).slice(0, 20).map(function (d) { return { "@type": "NewsArticle", url: SITE + "/marktbriefing/" + d + "/", datePublished: d }; }) };
    /* Owner 22.11.2026: visuell statt Text, App und PDF zusammen, allgemein gehalten. Von der Ausgabe kommen nur Bilder,
       PDF und der Link „Neueste Ausgabe“; alles wechselt mit jeder Veröffentlichung. */
    var cardsAll = (img.cards || []);
    /* Owner 22.11.2026: kein dunkles Handy-Mockup, sondern echte Bildschirme der Ausgabe (screens.mjs) in hellen Blöcken
       wie der PDF-Block. Ohne Bildschirme (kein Playwright) bleiben die Karten als Ersatz. */
    var scr = (img.screens || []).slice(0, 4);
    var shots = scr.length ? scr.slice(1).concat(scr.slice(0, 1)) : [img.story0].concat(cardsAll.slice(0, 3).map(function (c) { return c.file; })).filter(Boolean).slice(0, 4);
    var stack = scr.length >= 3 ? '<div class="mbstack" aria-hidden="true"><img class="b1" src="' + ed + scr[1] + '" alt=""><img class="b2" src="' + ed + scr[scr.length - 1] + '" alt=""><img class="f" src="' + ed + scr[0] + '" alt=""></div>' : "";
    var screen = '<div class="mbscr" aria-hidden="true">' + shots.map(function (f, i) { return '<img class="mbshot s' + i + '" src="' + ed + f + '" alt="">'; }).join("") + "</div>" +
      '<div class="mbbars" aria-hidden="true">' + shots.map(function () { return "<i></i>"; }).join("") + "</div>";
    var storyBlock = '<section class="full mbpdf mbstory"><div class="mbpdf-txt"><p class="mbkick">' + I(Render.ICONS.movers) + "Zum Durchwischen</p><h2>Der Börsentag als <mark>Story.</mark></h2>" +
      '<ul class="mbpdf-list"><li>' + I('<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/>') + "Eine Aussage je Bildschirm</li><li>" + I('<path d="M9 11V5a2 2 0 0 1 4 0v6M13 10a2 2 0 0 1 4 0v4a6 6 0 0 1-6 6h-1a5 5 0 0 1-4-2l-2.5-3.5a1.6 1.6 0 0 1 2.4-2L7 14V9"/>') +
      "Antippen: Kurven und Punkte erkunden</li><li>" + I(Render.ICONS.globe) + "Im Browser, am Handy und bald in der App</li><li>" + I('<path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M12 3v12M7 8l5-5 5 5"/>') + "Jede Szene als Karte zum Teilen</li></ul>" +
      cta(ed, "Neueste Ausgabe ansehen") + '</div><div class="mbpdf-art mbstory-art"><a href="' + ed + '" aria-label="Neueste Ausgabe ansehen">' + screen + "</a></div></section>";
    var stage = stack ? '<div class="mbstage">' + stack + "</div>" : '<div class="mbstage"><div class="mbphone" aria-hidden="true"><div class="mbscreen">' + shots.map(function (f, i) { return '<img class="mbshot s' + i + '" src="' + ed + f + '" alt="">'; }).join("") + "</div></div></div>";
    /* PDF als eigener Block: aufklappendes Heft wie Magazin und Aktienreport (.m3 aus landing/web/site.css). */
    var pages = (img.pages || []).slice(0, 3);
    var fan = img.cover ? '<div class="m3 pvm mbfan" aria-hidden="true">' + pages.slice().reverse().map(function (f, i) { return '<span class="pg p' + (i + 1) + '"><img src="' + ed + f + '" alt=""></span>'; }).join("") +
      '<span class="cv"><img src="' + ed + img.cover + '" alt=""><i class="shine"></i></span></div>' : "";
    var pdfBlock = fan ? '<section class="full mbpdf"><div class="mbpdf-art"><a href="' + (o.pdf ? ed + esc(o.pdf) : ed) + '" aria-label="Marktbriefing als PDF"' + (o.pdf ? " download" : "") + ">" + fan + '</a></div><div class="mbpdf-txt">' +
      '<p class="mbkick">' + I('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>') + "Zum Mitnehmen</p><h2>Das Marktbriefing als <mark>PDF.</mark></h2>" +
      '<ul class="mbpdf-list"><li>' + I('<path d="M4 4h16v16H4z"/><path d="M4 9h16"/>') + "Titelblatt und der Tag in Zahlen</li><li>" + I('<path d="M5 6h14M5 12h14M5 18h9"/>') + "Das Wichtigste in Kürze</li><li>" +
      I('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 15l3-3 2 2 3-4"/>') + "Jede Grafik als ganze Seite</li><li>" + I('<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>') + "Zum Drucken, Ablegen und Weitergeben</li></ul>" +
      (o.pdf ? '<a class="mbpdfbtn" href="' + ed + esc(o.pdf) + '" download><b>PDF</b> neueste Ausgabe laden</a>' : "") + "</div></section>" : "";
    function I(d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>"; }
    var CH = [["Der Tag im Verlauf", '<path d="M3 17l5-5 4 3 8-9"/><path d="M3 21h18"/>'], ["Indizes weltweit", '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'],
      ["Schwergewichte", '<rect x="4" y="10" width="4" height="10" rx="1"/><rect x="10" y="5" width="4" height="15" rx="1"/><rect x="16" y="13" width="4" height="7" rx="1"/>'],
      ["Einordnung", '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'], ["Marktbreite", '<circle cx="6" cy="6" r="1.6"/><circle cx="12" cy="6" r="1.6"/><circle cx="18" cy="6" r="1.6"/><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/><circle cx="6" cy="18" r="1.6"/><circle cx="12" cy="18" r="1.6"/><circle cx="18" cy="18" r="1.6"/>'],
      ["Bewertung", '<path d="M12 4v16M5 8h14M7 8l-3 7h6zM17 8l-3 7h6z"/>'], ["Zinsen und Sachwerte", '<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>'],
      ["Größte Bewegungen", '<path d="M7 20V5M3 9l4-4 4 4M17 4v15M13 15l4 4 4-4"/>'], ["Unser Marktbild", '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/>'],
      ["Thema des Tages", '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h10M7 13h6"/>'], ["Ausblick und Termine", Render.ICONS.markt], ["Wechselnde Themen", Render.ICONS.dots]];
    var STATS = [["6 Mio.", "Kursdaten ausgewertet"], ["5.200+", "US-Aktien je Börsentag"], ["5.277", "Firmenbilanzen (SEC)"], ["119", "Hedgefonds (13F-Meldungen)"]];
    var SRC = ["Notenbanken", "Börsenaufsicht SEC", "Nachrichtenagenturen", "Research großer Banken", "Hedgefonds-Meldungen", "Statistikämter", "Eigene Modelle"];
    var rail = cardsAll.length ? '<section class="full mbrailsec"><div class="mbhead"><h2>Ein Blick hinein</h2><span>Neueste Ausgabe · ' + dmy(b.session) + b.session.slice(0, 4) + '</span></div><div class="mbrail">' +
      [{ file: img.story0, anchor: "start", kicker: "Überblick" }].concat(cardsAll).filter(function (c) { return c.file; }).map(function (c) { return '<a class="mbcard" href="' + ed + "#" + c.anchor + '"><img src="' + ed + c.file + '" alt="' + esc(c.kicker) + '" loading="lazy"><span>' + esc(c.kicker) + "</span></a>"; }).join("") + "</div></section>" : "";
    /* Produktfilm (zeitlos, 40 s): liegt fest unter /marktbriefing/film/, unabhaengig von der Ausgabe. */
    var filmBlock = o.film ? '<section class="full mbpdf mbfilm"><div class="mbpdf-txt"><p class="mbkick">' + I('<rect x="3" y="5" width="14" height="14" rx="3"/><path d="M17 10l4-2v8l-4-2"/>') + "Kurz erklärt</p><h2>Das Marktbriefing in <mark>40 Sekunden.</mark></h2>" +
      '<p class="t">Was drinsteht, wie es aussieht und wo du es findest: als Story, als PDF und bald in der App.</p></div>' +
      '<div class="mbpdf-art mbfilm-art"><video class="mbvid" controls playsinline preload="none" poster="' + esc(o.film.poster) + '" aria-label="Das Marktbriefing in 40 Sekunden"><source src="' + esc(o.film.src) + '" type="video/mp4"></video></div></section>' : "";
    var main = '<main id="inhalt" class="w"><section class="ahero pvhero mbhero" data-hero><div>' +
      "<h1>Das <mark>Marktbriefing.</mark></h1>" +
      '<p class="t mblead">Der Börsentag als Story. Zum Durchwischen in App und Browser, als PDF zum Mitnehmen.</p>' +
      '<div class="pvcta mbctas">' + cta(ed, "Neueste Ausgabe ansehen") + (o.pdf ? '<a class="mbpdfbtn" href="' + ed + esc(o.pdf) + '" download><b>PDF</b> laden</a>' : "") + "</div>" +
      '<p class="mbnew"><span>Neueste Ausgabe · ' + dmy(b.session) + b.session.slice(0, 4) + '</span><a href="' + ed + '">' + esc(C.overview.title) + "</a></p>" +
      '</div><div class="pvcover"><a class="mbcov" href="' + ed + '" aria-label="Neueste Ausgabe ansehen">' + stage + "</a></div></section>" +
      filmBlock + storyBlock + pdfBlock +
      '<section class="mbband"><div class="mbband-in"><h2>Aus Millionen Datenpunkten.<br><mark>Weltweit.</mark></h2><div class="mbstats">' +
      STATS.map(function (x) { return "<div><b>" + x[0] + "</b><span>" + x[1] + "</span></div>"; }).join("") + '</div><ul class="mbsrc">' + SRC.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ul></div></section>" +
      rail +
      '<section class="full"><div class="mbhead"><h2>Das steht drin</h2></div><div class="mbchap">' + CH.map(function (c) { return "<div>" + I(c[1]) + "<span>" + esc(c[0]) + "</span></div>"; }).join("") + "</div></section>" +
      archiveBlock(o, b) +
      '<section class="full pvend"><div class="pvbox"><h2>Bald auch in der App.</h2><p class="t">Trag dich ein, dann sagen wir dir Bescheid, sobald die App da ist.</p>' +
      '<div class="pvcta">' + cta("../#newsletter", "Zum Start benachrichtigen") + "</div>" + (P.stores || "") + "</div></section></main>";
    return "<!doctype html>\n<html lang=\"de\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>" + esc(title) + "</title>\n<meta name=\"description\" content=\"" + esc(desc) + "\">\n" +
      '<meta name="robots" content="noindex, nofollow">\n<link rel="canonical" href="' + SITE + '/marktbriefing/">\n<meta property="og:type" content="website">\n<meta property="og:site_name" content="Vision Universe">\n<meta property="og:locale" content="de_DE">\n' +
      '<meta property="og:url" content="' + SITE + '/marktbriefing/">\n<meta property="og:title" content="Das Marktbriefing · Vision Universe">\n<meta property="og:description" content="' + esc(desc) + '">\n' +
      (img.share ? '<meta property="og:image" content="' + SITE + "/marktbriefing/" + ed + img.share + '">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:image" content="' + SITE + "/marktbriefing/" + ed + img.share + '">\n' :
        img.story0 ? '<meta property="og:image" content="' + SITE + "/marktbriefing/" + ed + img.story0 + '">\n' : "") + '<meta name="twitter:card" content="summary_large_image">\n<meta name="theme-color" content="#ffffff">\n' +
      '<link rel="icon" href="../assets/icon-192.png" type="image/png">\n<link rel="apple-touch-icon" href="../assets/apple-touch-icon.png">\n<link rel="preload" href="../assets/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>\n' +
      '<link rel="stylesheet" href="../web/site.css">\n<link rel="stylesheet" href="../marktbriefing/mb.css">\n<script src="../web/site.js" defer></script>\n<script src="../web/consent.js" defer></script>\n<meta name="vu-ga" content="">\n' +
      ldTag(ld) + "\n" + NAV_HEAD + "</head>\n<body>" + NAV_BODY + "\n" + chrome.top + "\n" + main + "\n" + chrome.bottom + "\n</body>\n</html>\n";
  }

  /* Bausteine aus landing/report/index.html: Pfeil im Knopf, „Bald in der App“, Store-Abzeichen (eine Quelle für das Aussehen). */
  function partsFrom(reportHtml) {
    var pick = function (re) { var m = reportHtml.match(re); return m ? m[0] : ""; };
    return { dot: pick(/<span class="dot">[\s\S]*?<\/svg><\/span>/), soon: pick(/<p class="soon">[\s\S]*?<\/p>/), stores: pick(/<div class="stores">[\s\S]*?<\/p><\/div>/) };
  }

  /* App-Story (willkommen/config/marktbriefing.json): Titel, Datum, Link zur Ausgabe, PDF und alle Szenen als Bilder. */
  function appStory(b, o) {
    var C = {}; b.cards.forEach(function (c) { C[c.id] = c; });
    return { schema: "vu-marktbriefing-app-1", session: b.session, title: C.overview.title, label: "Briefing", url: o.url, pdf: o.pdf || null,
      screens: (o.screens || []).map(function (x) { return { id: x.id, title: x.toc, image: x.image }; }) };
  }
  /* Teaser für die Startseite (Region <!--MB:teaser--> in landing/index.html; Owner 22.11.2026: „Karten zum Wischen“).
     Schlagzeile, Knopf zur Produktseite und eine Reihe mit Titelblatt und den ersten Karten der Ausgabe; jede Karte
     führt an ihre Stelle im Briefing. Die Startseite teasert nur an, alles Weitere steht auf /marktbriefing/. */
  var RAIL = 5;
  /* Teilen-Bild (screens.mjs#writeShare): Titel, Datum und drei Index-Chips. */
  function shareTitle(b) { var C = {}; b.cards.forEach(function (c) { C[c.id] = c; }); return C.overview.title; }
  function shareDate(b) { return "Börsenschluss " + longDate(b.session); }
  function shareChips(b) {
    var C = {}; b.cards.forEach(function (c) { C[c.id] = c; });
    var IX = {}; (C.indices ? C.indices.bars.rows : []).forEach(function (r) { IX[r.label] = r.value; });
    return ["Nasdaq 100", "S&P 500", "Dow Jones"].filter(function (n) { return IX[n] != null; }).map(function (n) { return [n, pct(IX[n])]; });
  }
  function teaser(b, href, img) {
    var C = {}; b.cards.forEach(function (c) { C[c.id] = c; });
    var ed = href + b.session + "/", cards = (img && img.cards) || [], n = cards.length + (img && img.cover ? 1 : 0);
    var items = (img && img.cover ? '<a class="mbt-card mbt-cover" href="' + ed + '"><img src="' + ed + img.cover + '" alt="Titelblatt des Marktbriefings: ' + esc(C.overview.title) + '" loading="lazy" width="1112" height="1572"><span>Neu</span></a>' : "") +
      cards.slice(0, RAIL).map(function (c) { return '<a class="mbt-card" href="' + ed + "#" + c.anchor + '"><img src="' + ed + c.file + '" alt="' + esc(c.title) + '" loading="lazy" width="1080" height="1350"></a>'; }).join("") +
      (n ? '<a class="mbt-card mbt-all" href="' + ed + '"><b>Alle ' + n + " Karten</b><span>im Briefing ansehen →</span></a>" : "");
    return '<div class="mbt"><div class="mbt-head"><p class="mbt-k"><i aria-hidden="true"></i>Marktbriefing · Börsenschluss ' + dmy(b.session) + b.session.slice(0, 4) + '</p>' +
      '<b class="mbt-h">' + esc(C.overview.title) + '</b><a class="mbt-go" href="' + href + '">Briefing ansehen <span aria-hidden="true">→</span></a></div>' +
      (items ? '<div class="mbt-rail">' + items + "</div>" : "") + "</div>";
  }
  function withTeaser(indexHtml, b, img) {
    var a = "<!--MB:teaser-->", z = "<!--/MB:teaser-->", i = indexHtml.indexOf(a), j = indexHtml.indexOf(z);
    if (i < 0 || j < i) return indexHtml;
    return indexHtml.slice(0, i + a.length) + teaser(b, "./marktbriefing/", img) + indexHtml.slice(j);
  }

  var api = { page: page, scenes: scenes, appStory: appStory, shareTitle: shareTitle, shareDate: shareDate, shareChips: shareChips, chromeFrom: chromeFrom, productPage: productPage, partsFrom: partsFrom, teaser: teaser, withTeaser: withTeaser, SITE: SITE };
  if (isNode) module.exports = api;
  else global.VUMarketBriefingWww = api;
})(typeof window !== "undefined" ? window : globalThis);
