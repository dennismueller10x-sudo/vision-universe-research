/* =========================================================================
   VISION UNIVERSE — vorsorge/ui/etf-reel.js        Das ETF-Reel der ETF-Seite

   Owner 23.12.2026: jeder ETF bekommt ein Reel im Stil der Aktien-Reels
   (gleicher Player aktie/reel.js, gleiche Farben Schwarz, Neongrün, Weiß),
   mit dem, was man auf den ersten Blick nicht sieht: der Weg von 10.000 €
   samt tiefstem Punkt und Erholung, ein Sparplan zum Nachrechnen, wohin
   100 € fließen, was man wissen muss, und ein Quiz mit ETF-Karte.

   Alles entsteht im Browser aus liste.json und der Detaildatei des ETF; kein
   eigenes Datenartefakt, also für jeden ETF. VUEtfReel.compose(...) ist rein
   (Node-Tests: products/vorsorge/tests/etf-reel.test.mjs). Beschreibung,
   keine Empfehlung (docs/legal/WORTWAHL.md).
   ========================================================================= */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUEtfReel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var MON = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  var DUR = { cover: 6, weg: 12, jahre: 11, kosten: 10, risiko: 10, sparplan: 11, guess: 0, hundert: 11, welt: 12, list: 12, kgv: 9, finale: 0 };
  var LAND_KURZ = { "Vereinigte Staaten": "USA", "Vereinigtes Königreich": "Großbritannien" };

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function num(v, d) { return Number(v).toLocaleString("de-DE", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function eur(v) { return num(Math.round(v)) + " €"; }
  function pct(v, d) { return num(v, d == null ? (Math.abs(v) < 10 ? 1 : 0) : d) + " %"; }
  function hash(s) { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  function land(n) { return LAND_KURZ[n] || n; }
  function monat(t) { var d = new Date(t); return MON[d.getUTCMonth()] + " " + d.getUTCFullYear(); }

  var SUFFIX = /\s+(UCITS\s+ETF.*|ETF\b.*|\(?(USD|EUR|GBP|CHF)\)?\s*(Acc|Dist|Accumulating|Distributing).*)$/i;
  function shortName(n) {
    var s = String(n || "").replace(/^(State Street®?\s*)?SPDR®?\s*/i, "SPDR ").replace(/®|™/g, "").replace(SUFFIX, "").replace(/\s{2,}/g, " ").trim();
    return s.length > 3 ? s : String(n || "");
  }
  function firma(n) {
    return String(n || "").replace(/&amp;/g, "&").replace(/\s+(Class [A-C]|CL [A-C]|-?\s?CLASS [A-C])\b.*$/i, "")
      .replace(/\s+(INC|CORP|CORPORATION|CO|LTD|PLC|AG|SA|NV|SE|HOLDINGS?|GROUP)\b\.?.*$/i, "")
      .replace(/\s+(USD|EUR|GBP|CHF|JPY|TWD|KRW|HKD|NPV)[\d.,]*.*$/i, "").trim()
      .replace(/^([A-Z0-9&.\- ]+)$/, function (m) { return m.toLowerCase().replace(/(^|[\s\-&.])([a-z])/g, function (x, a, b) { return a + b.toUpperCase(); }); });
  }

  /** Weg der Wertreihe: Tiefpunkt (groesster Rueckgang vom Hoch) und wie lange es bis zum alten Hoch dauerte. */
  function weg(serie) {
    var w = serie && serie.w; if (!w || w.length < 26) return null;
    var t0 = Date.parse(serie.von), t1 = Date.parse(serie.bis), step = (t1 - t0) / (w.length - 1);
    var peak = 0, best = { dd: 0 }, i;
    for (i = 1; i < w.length; i++) { if (w[i] > w[peak]) peak = i; var dd = w[i] / w[peak] - 1; if (dd < best.dd) best = { dd: dd, peak: peak, tief: i }; }
    var zurueck = null;
    if (best.tief != null) for (i = best.tief; i < w.length; i++) if (w[i] >= w[best.peak]) { zurueck = i; break; }
    return {
      start: 10000, ende: 10000 * w[w.length - 1] / w[0], von: t0, bis: t1, punkte: w,
      tief: best.tief != null && best.dd <= -0.05 ? { pct: best.dd * 100, wann: t0 + best.tief * step, i: best.tief, monate: zurueck == null ? null : Math.max(1, Math.round((zurueck - best.tief) * step / (30.44 * 864e5))) } : null,
      step: step
    };
  }
  /** Sparplan: am ersten Kurs jedes Monats 100 €. */
  function sparplan(serie, rate) {
    var w = serie && serie.w; if (!w || w.length < 52) return null;
    var t0 = Date.parse(serie.von), step = (Date.parse(serie.bis) - t0) / (w.length - 1), anteile = 0, ein = 0, mon = -1;
    for (var i = 0; i < w.length; i++) { var d = new Date(t0 + i * step), m = d.getUTCFullYear() * 12 + d.getUTCMonth(); if (m !== mon) { mon = m; anteile += rate / w[i]; ein += rate; } }
    return { rate: rate, ein: ein, wert: anteile * w[w.length - 1], monate: ein / rate, ab: t0 };
  }

  /** Kalenderjahre: Rendite je vollem Jahr (das angebrochene erste Jahr zählt nicht, das laufende als „bis heute“). */
  function jahre(serie) {
    var w = serie && serie.w; if (!w || w.length < 104) return null;
    var t0 = Date.parse(serie.von), step = (Date.parse(serie.bis) - t0) / (w.length - 1), ende = {}, i, y;
    for (i = 0; i < w.length; i++) ende[new Date(t0 + i * step).getUTCFullYear()] = w[i];
    var ys = Object.keys(ende).map(Number).sort(), out = [];
    for (i = 1; i < ys.length; i++) { y = ys[i]; out.push({ y: y, r: (ende[y] / ende[ys[i - 1]] - 1) * 100 }); }
    if (out.length < 3) return null;
    var lauf = new Date(Date.parse(serie.bis)).getUTCMonth() < 11;
    return { rows: out, lauf: lauf };
  }

  /**
   * r: Zeile aus liste.json (Felder ausgeschrieben), d: Detaildatei, sib: Detail der Bestandsquelle (hsrc), rows: alle Zeilen.
   * Liefert ein Reel fuer VUReel.open oder null, wenn zu wenig da ist.
   */
  function compose(r, d, sib, rows) {
    if (!r) return null;
    d = d || {};
    var short = shortName(r.n), mid = [], S = function (kind, name, o) { o.kind = kind; o.name = name; o.dur = DUR[kind]; mid.push(o); };
    var H = d.h || (sib && sib.h) || null, la = d.la || (sib && sib.la) || [], se = d.se || (sib && sib.se) || [];
    la = la.filter(function (x) { return x[0] !== "Ohne Angabe" && x[0] !== "Liquidität"; });
    se = se.filter(function (x) { return x[0] !== "Ohne Angabe" && !/^Liquidit/.test(x[0]); });
    var top10 = isNum(d.top10) ? d.top10 : sib && isNum(sib.top10) ? sib.top10 : null;
    var W = weg(d.serie), sp = sparplan(d.serie, 100), ohneAus = r.ps === "kurs" && r.ev === "A";

    /* Die Zeitreise: 10.000 € seit Beginn der Reihe */
    if (W) S("weg", "Die Zeitreise", { w: W, ohneAus: ohneAus });

    /* Jahr für Jahr: wie oft im Plus, bestes und schlechtestes Jahr */
    var J = jahre(d.serie);
    if (J) {
      var voll = J.lauf ? J.rows.slice(0, -1) : J.rows, plus = voll.filter(function (x) { return x.r >= 0; }).length;
      var best = voll.slice().sort(function (x, y) { return y.r - x.r; })[0], worst = voll.slice().sort(function (x, y) { return x.r - y.r; })[0];
      if (voll.length >= 3) S("jahre", "Jahr für Jahr", { rows: J.rows.slice(-12), lauf: J.lauf, plus: plus, n: voll.length, best: best, worst: worst, ohneAus: ohneAus });
    }

    /* Der Sparplan zum Nachrechnen */
    if (sp && sp.monate >= 12) S("sparplan", "Der Sparplan", { sp: sp });

    /* Schätz mal: Anteil der zehn größten Firmen */
    var namen = H ? H.slice(0, 3).map(function (h) { return firma(h[0]); }) : [], aktien = r.kl === "Aktien";
    if (isNum(top10) && top10 >= 3 && top10 <= 97 && isNum(r.hn) && r.hn > 10)
      S("guess", "Schätz mal", { frage: "Wie viel Prozent deines Geldes stecken in den 10 größten " + (aktien ? "Firmen" : "Positionen") + " dieses ETF?", antwort: Math.round(top10), anzeige: num(top10, 1), einheit: "%",
        text: (namen.length ? "Ganz vorne: " + namen.join(", ") + ". " : "") + (isNum(r.hn) ? "Insgesamt hält der ETF " + num(r.hn) + " Positionen." : "") });

    /* Von 100 € landen bei */
    if (H && H.length >= 5 && H[0][1] > 0 && H[0][1] <= 10000 && (aktien || r.kl === "Immobilien" || H.length >= 10)) {
      var top = H.slice(0, 5).map(function (h) { return { name: firma(h[0]), eur: h[1] / 100 }; });
      S("hundert", "Wohin 100 € fließen", { title: "Von 100 € landen bei", rows: top, rest: isNum(r.hn) && r.hn > 5 ? r.hn - 5 : null });
    }

    /* Die Welt im ETF: Länder und Branchen */
    if (la.length >= 2 || se.length >= 2) {
      var tracks = [];
      if (la.length >= 2) tracks.push({ label: "Länder", rows: la.slice(0, 6).map(function (x) { return { name: land(x[0]), pct: x[1] }; }) });
      if (se.length >= 2) tracks.push({ label: "Branchen", rows: se.slice(0, 6).map(function (x) { return { name: x[0], pct: x[1] }; }) });
      var t0 = tracks[0].rows[0];
      S("welt", "Die Welt im ETF", { tracks: tracks, title: t0.pct >= 50 ? "Mehr als die Hälfte steckt in " + t0.name : t0.name + " vorne mit " + pct(t0.pct, 0) });
    }

    /* Was der ETF kostet: 10.000 € gegen die Mitte derselben Anlageklasse */
    if (isNum(r.t) && r.t >= 0) {
      var tk = (rows || []).filter(function (x) { return x.vz === 1 && x.kl === r.kl && isNum(x.t); }).map(function (x) { return x.t; }).sort(function (a, b) { return a - b; });
      S("kosten", "Die Kosten", { t: r.t, median: tk.length >= 20 ? tk[Math.floor(tk.length / 2)] : null, min: tk.length >= 20 ? tk[0] : null, kl: r.kl });
    }
    /* Die Risikoklasse 1 bis 7 */
    if (isNum(r.s) && r.s >= 1 && r.s <= 7) {
      var sk = (rows || []).filter(function (x) { return x.vz === 1 && x.kl === r.kl && isNum(x.s); }), gleich = sk.filter(function (x) { return x.s === r.s; }).length;
      S("risiko", "Das Risiko", { s: r.s, est: !!r.sEst, anteil: sk.length >= 20 ? Math.round(gleich / sk.length * 100) : null, kl: r.kl });
    }

    /* Was man wissen sollte (aus den Daten, ohne Wertung) */
    var gw = [], peers = (rows || []).filter(function (x) { return x.vz === 1 && x.ix && x.ix === r.ix && x.i !== r.i && isNum(x.t); });
    if (la[0] && la[0][1] >= 50) gw.push({ icon: "globe", titel: pct(la[0][1], 0) + " in " + land(la[0][0]), kurz: "Ein Land prägt den ETF.", text: "Läuft es dort schlecht, spürst du das deutlich. Das zweitgrößte Land kommt auf " + (la[1] ? pct(la[1][1]) : "deutlich weniger") + "." });
    if (isNum(top10) && top10 >= 30) gw.push({ icon: "star", titel: "Top 10 = " + pct(top10, 0), kurz: "Wenige Firmen bestimmen viel.", text: "Die zehn größten Positionen machen " + pct(top10, 1) + " aus. Ihre Kurse bewegen den ETF stärker als der Rest zusammen." });
    if (se[0] && se[0][1] >= 25) gw.push({ icon: "chip", titel: pct(se[0][1], 0) + " " + se[0][0], kurz: "Eine Branche dominiert.", text: "Die größte Branche ist " + se[0][0] + " mit " + pct(se[0][1], 1) + ". Die zweitgrößte folgt mit " + (se[1] ? pct(se[1][1], 1) : "deutlich weniger") + "." });
    if (W && W.tief) gw.push({ icon: "down", titel: "Bis zu " + pct(Math.abs(W.tief.pct), 0) + " im Minus", kurz: "So tief ging es schon einmal.", text: "Im " + monat(W.tief.wann) + " lag der ETF " + pct(Math.abs(W.tief.pct), 0) + " unter seinem vorherigen Hoch. " + (W.tief.monate ? "Nach " + W.tief.monate + " Monaten war das alte Hoch wieder erreicht." : "Das alte Hoch ist seitdem noch nicht wieder erreicht.") });
    if (peers.length) {
      var billig = peers.slice().sort(function (a, b) { return a.t - b.t; })[0];
      gw.push(billig.t < r.t
        ? { icon: "coin", titel: (peers.length + 1) + " ETFs auf denselben Index", kurz: "Gleicher Index, andere Kosten.", text: "Dieser kostet " + pct(r.t, 2) + " im Jahr, der günstigste " + pct(billig.t, 2) + " (" + shortName(billig.n) + "). Bei 10.000 € sind das " + eur((r.t - billig.t) * 100) + " Unterschied pro Jahr." }
        : { icon: "coin", titel: "Günstigster von " + (peers.length + 1), kurz: "Auf diesen Index gibt es keinen günstigeren.", text: "Kein anderer ETF auf denselben Index kostet weniger als " + pct(r.t, 2) + " im Jahr." });
    }
    if (r.ev) gw.push({ icon: r.ev === "A" ? "wallet" : "loop", titel: r.ev === "A" ? "Schüttet aus" : "Legt Erträge wieder an", kurz: r.ev === "A" ? "Dividenden landen auf deinem Konto." : "Dividenden arbeiten im ETF weiter.", text: r.ev === "A" ? "Die Erträge werden regelmäßig an dich ausgezahlt." : "Die Erträge fließen automatisch zurück in den Fonds, du musst nichts tun." });
    if (/swap|synth/i.test(r.rp || "")) gw.push({ icon: "loop", titel: "Bildet per Swap nach", kurz: "Der Fonds hält nicht die Indexaktien.", text: "Ein Tauschgeschäft mit einer Bank liefert die Wertentwicklung des Index; der Fonds selbst hält einen anderen Aktienkorb." });
    if (isNum(r.v) && r.v >= 1000) gw.push({ icon: "bank", titel: "Fondsgröße " + (r.v >= 1000 ? num(r.v / 1000, 1) + " Mrd. €" : num(r.v) + " Mio. €"), kurz: "Viel Geld ist schon investiert.", text: "Große Fonds werden selten geschlossen und lassen sich meist günstig handeln." });
    else if (isNum(r.v) && r.v < 100) gw.push({ icon: "bank", titel: "Fondsgröße " + num(r.v) + " Mio. €", kurz: "Ein eher kleiner Fonds.", text: "Kleine Fonds werden häufiger geschlossen oder mit anderen zusammengelegt. Dein Geld bleibt dabei erhalten, du bekommst aber Anteile eines anderen Fonds oder den Gegenwert ausgezahlt." });
    if (r.au && /^\d{4}/.test(r.au)) { var alt = new Date().getUTCFullYear() - Number(String(r.au).slice(0, 4)); gw.push({ icon: "cal", titel: alt >= 1 ? "Seit " + alt + " Jahren am Markt" : "Erst seit kurzem am Markt", kurz: "Aufgelegt " + String(r.au).slice(0, 4) + ".", text: alt >= 5 ? "Der ETF hat schon mehrere Börsenphasen erlebt." : "Für junge ETFs gibt es noch wenig Kursgeschichte." }); }
    if (r.w && r.w !== "EUR") gw.push({ icon: "dollar", titel: "Fondswährung " + r.w, kurz: "Gerechnet wird nicht in Euro.", text: "Ob der Fonds in " + r.w + " oder Euro rechnet, ändert dein Wechselkursrisiko nicht; entscheidend ist, in welchen Währungen die Wertpapiere im Fonds notieren." });
    if (/physisch/i.test(r.rp || "") && aktien) gw.push({ icon: "box", titel: "Hält die Wertpapiere selbst", kurz: "Physische Nachbildung.", text: "Der Fonds kauft die Wertpapiere des Index tatsächlich und hält sie für dich." });
    if (gw.length >= 3) S("list", "Gut zu wissen", { kicker: "Gut zu wissen", title: "Was man nicht auf den ersten Blick sieht", items: gw.slice(0, 5) });

    /* KGV des ETF neben der Mitte aller Aktien-ETFs */
    var kg = (rows || []).filter(function (x) { return x.vz === 1 && x.kl === "Aktien" && isNum(x.kgv) && x.kgv > 0 && x.kgv < 200; }).map(function (x) { return x.kgv; }).sort(function (a, b) { return a - b; });
    if (isNum(r.kgv) && r.kgv > 0 && r.kgv < 200 && kg.length >= 50) S("kgv", "Die Bewertung", { kgv: r.kgv, median: kg[Math.floor(kg.length / 2)] });

    if (mid.length < 2) return null;

    /* Quiz: Welches Land hat den größten Anteil? (sonst: Kosten) */
    var quiz = null, h = hash(r.i), order = [[0, 1, 2], [1, 0, 2], [1, 2, 0]][h % 3];
    if (la.length >= 3 && la[0][1] > la[1][1]) { var o = [land(la[0][0]), land(la[1][0]), land(la[2][0])]; quiz = { frage: "Aus welchem Land kommt der größte Anteil dieses ETF?", optionen: order.map(function (i) { return o[i]; }), richtig: order.indexOf(0), text: land(la[0][0]) + " mit " + pct(la[0][1]) + "." }; }
    else if (isNum(r.t)) { var k = [eur(r.t * 100), eur(r.t * 1000), eur(r.t * 10)]; quiz = { frage: "Was kostet dieser ETF im Jahr bei 10.000 € Anlage?", optionen: order.map(function (i) { return k[i]; }), richtig: order.indexOf(0), text: pct(r.t, 2) + " laufende Kosten, also " + eur(r.t * 100) + " im Jahr." }; }

    var fact = isNum(r.pa5) ? { wert: (r.pa5 >= 0 ? "+" : "−") + pct(Math.abs(r.pa5), 1), label: "pro Jahr, 5 Jahre" } : isNum(r.t) ? { wert: pct(r.t, 2), label: "Kosten pro Jahr" } : null;
    var hook = W ? "Aus *10.000 €* wurden " + eur(W.ende) + "." : isNum(r.hn) && r.hn > 20 ? "Mit einer Sparrate an *" + num(r.hn) + " Positionen* beteiligt." : (la[0] ? "Am meisten steckt in *" + land(la[0][0]) + "*." : "");
    var icons = ["globe", "chart", "coin", "star", "loop"];
    var scenes = [{ kind: "cover", name: "Reel startet", dur: DUR.cover, title: short, hook: hook, icons: icons, deep: true }].concat(mid);
    scenes.push({ kind: "finale", name: "Durchblick-Check", dur: 0, quiz: quiz, card: { title: short, sub: [r.el, r.kl, r.av ? "AV-Depot-fähig" : null].filter(Boolean).join(" · "), fact: fact } });
    var n = 0;
    scenes.forEach(function (s, i) { s.theme = i === 0 || i === scenes.length - 1 || s.kind === "weg" || s.kind === "welt" ? "dark" : n++ % 2 ? "white" : "lime"; });

    var stand = d.pstand || null;
    return {
      ticker: r.i, logo: "ETF", name: r.n, short: short, deep: true, kartenName: "ETF-Karte", scenes: scenes,
      fine: "Daten der Anbieter, ESMA und LS Exchange" + (stand ? ", Stand " + stand.split("-").reverse().join(".") : "") + (ohneAus ? "; Kursverlauf ohne Ausschüttungen" : "") + ". Vergangene Wertentwicklung ist kein verlässlicher Hinweis auf die Zukunft. Beschreibung des ETF, keine Anlageberatung und keine Empfehlung."
    };
  }

  /* ----------------------------------------------------- Szenen (Player) */
  function a(delay, cls) { return ' class="vr-a' + (cls ? " " + cls : "") + '" style="--d:' + delay + 's"'; }
  function line(p, w, h) {
    var n = p.length, k = Math.max(1, Math.ceil(n / 140)), pts = [], min = Infinity, max = -Infinity, i;
    for (i = 0; i < n; i += k) pts.push([i, p[i]]); if (pts[pts.length - 1][0] !== n - 1) pts.push([n - 1, p[n - 1]]);
    pts.forEach(function (q) { min = Math.min(min, q[1]); max = Math.max(max, q[1]); });
    var X = function (i) { return (i / (n - 1) * w).toFixed(1); }, Y = function (v) { return (h - 8 - (v - min) / (max - min || 1) * (h - 16)).toFixed(1); };
    return { d: pts.map(function (q, j) { return (j ? "L" : "M") + X(q[0]) + " " + Y(q[1]); }).join(""), X: X, Y: Y };
  }
  var RENDER = {
    weg: function (s) {
      var W = s.w, L = line(W.punkte, 320, 170), up = W.ende >= W.start, t = W.tief;
      var dot = t ? '<circle class="er-dot" cx="' + L.X(t.i) + '" cy="' + L.Y(W.punkte[t.i]) + '" r="6"/>' : "";
      return "<div" + a(0, "vr-kick vr-acc") + ">Die Zeitreise · seit " + esc(monat(W.von)) + "</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:31px">Aus 10.000 € wurden <span class="vr-acc">' + esc(eur(W.ende)) + "</span></p>" +
        '<svg class="er-line" viewBox="0 0 320 170" preserveAspectRatio="none" role="img" aria-label="' + esc("Wert von 10.000 Euro von " + monat(W.von) + " bis " + monat(W.bis)) + '"><path class="er-area" d="' + L.d + 'L320 170L0 170Z"/><path class="er-stroke" pathLength="1" d="' + L.d + '"/>' + dot + "</svg>" +
        '<div class="vr-axis"><span>' + esc(monat(W.von)) + "</span><span>" + esc(monat(W.bis)) + "</span></div>" +
        '<div class="vr-a vr-row2" style="--d:1.6s"><div><div class="vr-num" style="font-size:38px">' + (up ? "+" : "−") + esc(pct(Math.abs((W.ende / W.start - 1) * 100), 0)) + '</div><div class="vr-sub">in ' + esc(num((W.bis - W.von) / (365.25 * 864e5), 1)) + " Jahren</div></div>" +
        (t ? '<div class="er-tief"><b>' + esc(pct(t.pct, 0)) + "</b><span>tiefster Punkt, " + esc(monat(t.wann)) + "</span></div>" : "") + "</div>" +
        (t ? '<p class="vr-a vr-sm" style="--d:2s">' + (t.monate ? "Nach " + t.monate + " Monaten war das alte Hoch wieder erreicht." : "Das alte Hoch ist seitdem noch nicht wieder erreicht.") + "</p>" : "") +
        (s.ohneAus ? '<p class="vr-xs">Kursverlauf ohne Ausschüttungen.</p>' : "");
    },
    jahre: function (s) {
      var max = Math.max.apply(null, s.rows.map(function (x) { return Math.abs(x.r); })) || 1;
      return "<div" + a(0, "vr-kick") + ">Jahr für Jahr</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:31px">In ' + s.plus + " von " + s.n + " Jahren im Plus</p>" +
        '<div class="er-jahre" role="img" aria-label="' + esc("Wertentwicklung je Kalenderjahr") + '">' + s.rows.map(function (x, i) {
          var h = Math.max(3, Math.round(Math.abs(x.r) / max * 100));
          return '<div class="' + (x.r < 0 ? "is-neg" : "") + '"><span class="er-j-up">' + (x.r >= 0 ? '<i style="height:' + h + "%;animation-delay:" + (0.25 + i * 0.07) + 's"></i>' : "") + '</span><span class="er-j-dn">' + (x.r < 0 ? '<i style="height:' + h + "%;animation-delay:" + (0.25 + i * 0.07) + 's"></i>' : "") + "</span><small>" + String(x.y).slice(2) + (s.lauf && i === s.rows.length - 1 ? "*" : "") + "</small></div>";
        }).join("") + "</div>" +
        '<div class="vr-a vr-row2" style="--d:1.3s"><div><div class="vr-num" style="font-size:30px">+' + esc(pct(s.best.r, 0)) + '</div><div class="vr-sub">bestes Jahr, ' + s.best.y + "</div></div>" +
        '<div style="text-align:right"><div class="vr-num" style="font-size:30px">' + (s.worst.r < 0 ? "−" : "+") + esc(pct(Math.abs(s.worst.r), 0)) + '</div><div class="vr-sub">schwächstes Jahr, ' + s.worst.y + "</div></div></div>" +
        (s.lauf ? '<p class="vr-xs">* laufendes Jahr bis heute.</p>' : "");
    },
    kosten: function (s) {
      var e = s.t * 100, max = Math.max(s.t, s.median || 0) || 1, row = function (label, v, me, d) {
        return '<div class="vr-a" style="--d:' + d + 's"><div class="vr-keep"><span>' + esc(label) + '</span><b class="vr-num">' + esc(eur(v * 100)) + '</b></div><div class="vr-meter' + (me ? "" : " is-dim") + '"><i style="width:' + Math.max(3, Math.round(v / max * 100)) + "%;animation-delay:" + (d + 0.2) + 's"></i></div></div>';
      };
      return "<div" + a(0, "vr-kick") + ">Die Kosten</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:30px">Bei 10.000 € zahlst du <span class="er-hl">' + esc(eur(e)) + "</span> im Jahr</p>" +
        row("Dieser ETF (" + pct(s.t, 2) + ")", s.t, true, 0.35) + (s.median != null ? row("Mitte der " + s.kl + "-ETFs (" + pct(s.median, 2) + ")", s.median, false, 0.65) : "") +
        '<div class="vr-a vr-tile" style="--d:1.1s"><div class="vr-row2"><b style="font-size:16px">In 20 Jahren</b><b class="vr-num" style="font-size:26px">' + esc(eur(e * 20)) + '</b></div><p class="vr-sm" style="margin-top:4px">Laufende Kosten bei gleichbleibend 10.000 €. Der Anbieter zieht sie still aus dem Fondsvermögen ab, du siehst keine Rechnung.</p></div>';
    },
    risiko: function (s) {
      var txt = ["schwankt kaum", "schwankt wenig", "schwankt gering bis mäßig", "schwankt mittel", "schwankt deutlich", "schwankt stark", "schwankt sehr stark"][s.s - 1];
      return "<div" + a(0, "vr-kick") + ">Das Risiko</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:31px">Risikoklasse ' + s.s + " von 7: " + esc(txt) + "</p>" +
        '<div class="er-sri">' + [1, 2, 3, 4, 5, 6, 7].map(function (k, i) { return '<span class="vr-pop' + (k === s.s ? " is-on" : k < s.s ? " is-low" : "") + '" style="--d:' + (0.25 + i * 0.08) + 's">' + k + "</span>"; }).join("") + '</div><div class="vr-axis" style="margin-top:6px"><span>ruhig</span><span>wild</span></div>' +
        (s.anteil != null ? '<p class="vr-a vr-sm" style="--d:.9s">' + s.anteil + " % der " + esc(s.kl) + "-ETFs haben dieselbe Klasse.</p>" : "") +
        '<p class="vr-a vr-sm" style="--d:1.1s">Fürs Altersvorsorgedepot sind nach heutigem Gesetzentwurf Klassen bis 5 zugelassen' + (s.s <= 5 ? ", dieser ETF liegt darin." : ", dieser ETF liegt darüber.") + "</p>" +
        (s.est ? '<p class="vr-xs">Klasse aus der Kursschwankung berechnet; im Basisinformationsblatt steht keine.</p>' : "");
    },
    sparplan: function (s) {
      var p = s.sp, gew = p.wert - p.ein, max = Math.max(p.wert, p.ein);
      return "<div" + a(0, "vr-kick") + ">Der Sparplan</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:30px">100 € jeden Monat seit ' + esc(monat(p.ab)) + "</p>" +
        '<div class="er-saeulen">' +
        '<div class="vr-a" style="--d:.4s"><i class="er-s er-s-ein" style="height:' + Math.round(p.ein / max * 100) + '%"></i><b class="vr-num">' + esc(eur(p.ein)) + "</b><span>eingezahlt</span></div>" +
        '<div class="vr-a" style="--d:.8s"><i class="er-s er-s-wert" style="height:' + Math.round(p.wert / max * 100) + '%"></i><b class="vr-num">' + esc(eur(p.wert)) + "</b><span>heute wert</span></div></div>" +
        '<div class="vr-a vr-tile" style="--d:1.3s"><div class="vr-row2"><b style="font-size:17px">' + (gew >= 0 ? "Gewinn" : "Verlust") + '</b><b class="vr-num" style="font-size:26px">' + (gew >= 0 ? "+" : "−") + esc(eur(Math.abs(gew))) + '</b></div><p class="vr-sm" style="margin-top:4px">' + p.monate + " Raten zu je 100 €, gekauft jeweils zum ersten Kurs des Monats, ohne Kaufkosten und Steuern.</p></div>";
    },
    hundert: function (s) {
      var max = s.rows[0].eur || 1;
      return "<div" + a(0, "vr-kick") + ">Wohin 100 € fließen</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:31px">' + esc(s.title) + "</p>" + s.rows.map(function (m, i) {
          return '<div class="vr-a" style="--d:' + (0.3 + i * 0.25) + 's"><div class="vr-keep"><span class="vr-ic">' + (i + 1) + "</span><span>" + esc(m.name) + '</span><b class="vr-num">' + esc(num(m.eur, 2)) + ' €</b></div><div class="vr-meter"><i style="width:' + Math.max(3, Math.round(m.eur / max * 100)) + "%;animation-delay:" + (0.5 + i * 0.25) + 's"></i></div></div>';
        }).join("") + (s.rest ? '<p class="vr-a vr-sm" style="--d:1.8s">Der Rest verteilt sich auf ' + num(s.rest) + " weitere Positionen.</p>" : "");
    },
    welt: function (s, st) {
      var t = s.tracks[st.track] || s.tracks[0], max = t.rows[0].pct || 1;
      return "<div" + a(0, "vr-kick vr-acc") + ">Die Welt im ETF</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:' + (s.title.length > 40 ? 26 : 30) + 'px">' + esc(s.title) + "</p>" +
        (s.tracks.length > 1 ? '<div class="vr-toggle">' + s.tracks.map(function (x, i) { return '<button type="button" data-vr="track:' + i + '" aria-pressed="' + (x === t) + '">' + esc(x.label) + "</button>"; }).join("") + "</div>" : "") +
        t.rows.map(function (m, i) {
          return '<div class="vr-a" style="--d:' + (0.25 + i * 0.15) + 's"><div class="vr-keep"><span>' + esc(m.name) + '</span><b class="vr-num">' + esc(pct(m.pct)) + '</b></div><div class="vr-meter"><i style="width:' + Math.max(3, Math.round(m.pct / max * 100)) + "%;animation-delay:" + (0.35 + i * 0.15) + 's"></i></div></div>';
        }).join("");
    },
    kgv: function (s) {
      var max = Math.max(s.kgv, s.median), row = function (label, v, me, d) {
        return '<div class="vr-a" style="--d:' + d + 's"><div class="vr-keep"><span>' + label + '</span><b class="vr-num">' + num(v, 1) + '</b></div><div class="vr-meter' + (me ? "" : " is-dim") + '"><i style="width:' + Math.max(4, Math.round(v / max * 100)) + "%;animation-delay:" + (d + 0.2) + 's"></i></div></div>';
      };
      var mehr = s.kgv / s.median;
      return "<div" + a(0, "vr-kick") + '>Die Bewertung</div><p class="vr-a vr-big" style="--d:.1s;font-size:29px">So viele Jahresgewinne kosten die Firmen im ETF</p>' +
        row("Dieser ETF (KGV)", s.kgv, true, 0.3) + row("Mitte aller Aktien-ETFs", s.median, false, 0.6) +
        '<p class="vr-a vr-sm" style="--d:1s">' + (mehr >= 1.15 ? "Die Firmen sind teurer bewertet als die Mitte." : mehr <= 0.87 ? "Die Firmen sind günstiger bewertet als die Mitte." : "Etwa so bewertet wie die Mitte.") + " Gewichtetes Kurs-Gewinn-Verhältnis der Aktien mit Geschäftszahlen.</p>";
    }
  };
  function register(R) { if (R && R.RENDER) Object.keys(RENDER).forEach(function (k) { R.RENDER[k] = RENDER[k]; }); }
  register(root.VUReel);

  /** Große Reel-Karte auf der ETF-Seite (wie auf der Aktienseite). */
  function teaser(reel) {
    var R = root.VUReel, card = R && R.cardOf(reel.ticker), n = reel.scenes.length;
    var hook = esc(reel.scenes[0].hook || reel.short).replace(/\*([^*]{2,40})\*/g, "<mark>$1</mark>");
    return '<div class="vsk er-slot"><button type="button" class="ak-rx k-tap" data-er-reel aria-haspopup="dialog">' +
      '<span class="ak-rx-tiles" aria-hidden="true">' + ["globe", "chart", "coin"].map(function (ic, i) { return '<span class="ak-rx-t ak-rx-t' + i + '">' + R.svg(ic, 26) + "</span>"; }).join("") + "</span>" +
      '<span class="ak-rx-kick"><span class="ak-rx-dot"></span>Reel</span><span class="ak-rx-hook">' + hook + "</span>" +
      '<span class="ak-rx-meta">' + esc(reel.short) + " in einer Minute · " + n + " Szenen · Quiz und ETF-Karte</span>" +
      '<span class="ak-rx-row"><span class="ak-rx-play"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5l11 7-11 7z"/></svg></span><span class="ak-rx-cta">Reel starten</span>' +
      (card ? '<span class="ak-rx-badge">✓ Gesammelt · ' + card.p + " Punkte</span>" : "") + "</span></button></div>";
  }

  return { compose: compose, RENDER: RENDER, register: register, teaser: teaser, weg: weg, jahre: jahre, sparplan: sparplan, shortName: shortName, firma: firma };
});
