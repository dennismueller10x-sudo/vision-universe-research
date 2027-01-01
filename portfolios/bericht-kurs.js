/* Musterdepot „Bilanz-Depot“ auf /portfolios/#/bericht (Owner-Freigabe 28.12.2026, Beträge in Euro).
   Nur Darstellung von portfolios/data/bericht-kurs-v1.json (Erzeuger products/portfolios/producer/build-bericht-kurs.mjs);
   Regel und Prüfungen: scripts/research/gross/PROTOKOLL.md. Rückrechnung und Live-Teil stehen getrennt. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUBerichtKurs = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"], ZEILEN = 6;
  function valid(d) {
    return !!(d && /^bericht-kurs-1\./.test(d.schemaVersion || "") && d.label === "Rechenmodell, kein echtes Geld" && d.recommendation === false && d.waehrung === "EUR" && d.rueckrechnung &&
      d.rueckrechnung.depot.length === d.rueckrechnung.tage.length && d.rueckrechnung.sp500.length === d.rueckrechnung.tage.length && Array.isArray(d.bestand) && d.bestand.length && Array.isArray(d.wechsel));
  }
  function monat(s) { var p = String(s).split("-"); return MONATE[+p[1] - 1] + " " + p[0]; }
  function euro(v) { return Math.round(v).toString().replace(/\B(?=(\d{3})+$)/g, ".") + " €"; }
  function proz(v, st) { return (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(st === undefined ? 1 : st).replace(".", ",") + " %"; }
  /** Eintrag für die gemeinsame Liste der Musterdepots (Übersicht, Datenstand). */
  function depot(d) {
    var n = d.bestand.length;
    return { group: "bericht", id: "bericht-plus-kurs", key: "BERICHT_PLUS_KURS", name: "Bilanz-Depot", short: "Bilanz-Depot", method: "Starke Geschäftsberichte, die der Kurs bestätigt. Einmal im Monat nach fester Regel.", by: "Vision Universe",
      liveSince: d.liveAb, asOf: d.asOf, stops: false, seats: null, noPrices: true, perf: null, cashPct: 0, doc: d,
      positions: d.bestand.map(function (x) { return { ticker: x[0], weight: 1 / n, since: x[2], score: x[1], entryPrice: null, lastPrice: null, changePct: null }; }),
      protocol: d.wechsel.reduce(function (a, w) { return a.concat(w.rein.map(function (x) { return { date: w.datum, action: "REIN", ticker: x[0] }; }), w.raus.map(function (x) { return { date: w.datum, action: "RAUS", ticker: x[0] }; })); }, []) };
  }
  function verlauf(d, h) {
    var R = d.rueckrechnung, n = R.tage.length - 1, mx = Math.max.apply(null, R.depot.concat(R.sp500)) * 1.04, W = 340, H = 150;
    var X = function (i) { return i * W / n; }, Y = function (v) { return H - v / mx * (H - 6); }, P = function (a) { return a.map(function (v, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); }).join(""); };
    var jahre = [0, 1, 2, 3].map(function (i) { return R.tage[Math.round(i * n / 3)].slice(0, 4); });
    return '<svg class="pfb-v" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="' + h.esc("Verlauf von " + euro(d.startwert) + ": Musterdepot " + euro(R.depot[n]) + ", S&P 500 " + euro(R.sp500[n])) + '"><path class="fl" d="' + P(R.depot) + "L" + W + " " + H + "L0 " + H + 'Z"/><path class="sp" d="' + P(R.sp500) + '"/><path class="md" d="' + P(R.depot) + '"/></svg>' +
      '<div class="pfb-x">' + jahre.map(function (y) { return "<span>" + y + "</span>"; }).join("") + '</div><div class="pfb-lg"><span><i></i>Musterdepot</span><span><i class="sp"></i>S&amp;P 500</span></div>';
  }
  /** Drei Linien auf gleicher Zeitachse; gleiche Höhe = gleiche Prozentveränderung, sonst wären die ersten Jahre unsichtbar. */
  function verlauf3(d, h) {
    var R = d.rueckrechnung, Z = d.zehn.depot, n = R.tage.length - 1, alle = R.depot.concat(R.sp500, Z), lo = Math.log(Math.min.apply(null, alle) * 0.94), hi = Math.log(Math.max.apply(null, alle) * 1.05), W = 340, H = 190;
    var X = function (i) { return i * W / n; }, Y = function (v) { return H - (Math.log(v) - lo) / (hi - lo) * H; }, P = function (a) { return a.map(function (v, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); }).join(""); };
    var linien = [30000, 100000, 300000].filter(function (v) { return Math.log(v) > lo && Math.log(v) < hi; });
    return '<div class="pfb-w"><svg class="pfb-v pfb-v3" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="' + h.esc("Verlauf von " + euro(d.startwert) + ": die 10 besten " + euro(Z[n]) + ", Musterdepot " + euro(R.depot[n]) + ", S&P 500 " + euro(R.sp500[n])) + '">' +
      linien.map(function (v) { return '<path class="gl" d="M0 ' + Y(v).toFixed(1) + "H" + W + '"/>'; }).join("") + '<path class="sp" d="' + P(R.sp500) + '"/><path class="md" d="' + P(R.depot) + '"/><path class="ze" d="' + P(Z) + '"/></svg>' + linien.map(function (v) { return '<span style="top:' + (Y(v) / H * 100).toFixed(1) + '%">' + euro(v) + "</span>"; }).join("") + "</div>" +
      '<div class="pfb-x">' + [0, 1, 2, 3].map(function (i) { return "<span>" + R.tage[Math.round(i * n / 3)].slice(0, 4) + "</span>"; }).join("") + '</div><div class="pfb-lg pfb-lg3"><span><i class="ze"></i>Die 10 besten</span><span><i class="md"></i>Alle starken</span><span><i class="sp"></i>S&amp;P 500</span></div>';
  }
  /* Kachel auf der Übersicht. */
  function teaser(d, h) {
    var R = d.rueckrechnung, n = R.depot.length - 1;
    return '<div class="pfp-px"><a class="pfb-hero pfb-hero--k" href="#/bericht"><span class="pfb-eb">Bilanz-Depot</span><b class="pfb-z">' + euro(R.depot[n]) + "</b><span>wurden aus " + euro(d.startwert) + ". S&amp;P 500: " + euro(R.sp500[n]) + '.</span><span class="pfb-kl">Rückrechnung ' + h.esc(monat(R.von)) + " bis " + h.esc(monat(R.bis)) + ", kein echtes Geld ›</span></a></div>";
  }
  function zeile(h, t, unten, rechts) {
    var p = { ticker: t };
    return '<li class="pfp-li"><a class="pfp-row"' + h.stockAttrs(p) + ">" + h.U.logo(t) + '<span class="pfp-f1 pfp-col"><b class="pfp-b8 pfp-ell">' + h.esc(h.nameOf(p)) + '</b><span class="pfp-xs pfp-mut">' + h.esc(unten) + "</span></span>" + (rechts === null ? "" : '<b class="pfb-s">' + rechts + "</b>") + "</a></li>";
  }
  function liste(h, id, titel, zeilen, leer) {
    if (!zeilen.length) return h.sh(titel) + '<div class="pfp-px">' + h.U.blank(leer, { verdict: false }) + "</div>";
    var viele = zeilen.length > ZEILEN;
    return h.sh(titel, viele ? { pop: id, link: "Alle " + zeilen.length, popTitle: titel + " · alle " + zeilen.length } : null) + '<div class="pfp-px"><div class="pfp-tile pfp-list"><ul class="pfp-rows">' + zeilen.slice(0, ZEILEN).join("") + "</ul></div></div>" +
      (viele ? '<template id="' + id + '"><div class="pfp-sheet"><div class="pfp-card pfp-list"><ul class="pfp-rows">' + zeilen.join("") + "</ul></div></div></template>" : "");
  }
  function proz1(v) { return Math.abs(v).toFixed(1).replace(".", ",") + " %"; }
  /** Die zehn höchsten Scores aus derselben Regel: Verlauf, Zahlen, heutiger Bestand. */
  function zehnTeil(d, h) {
    var z = d.zehn; if (!z) return "";
    var R = d.rueckrechnung, n = R.depot.length - 1, k = z.kennzahlen, S = R.kennzahlen, sp = ((d.tests && d.tests.gruppen || [])[0] || { zeilen: [] }).zeilen.filter(function (x) { return /einen Monat später/.test(x[0]); })[0], spaet = sp ? "Wer dieselben Aktien erst einen Monat später aufnimmt, kommt nur auf " + euro(sp[1]) + ". " : "", kachel = function (a, b) { return "<div><b>" + a + "</b><span>" + b + "</span></div>"; };
    return '<section class="pfp-px pfp-mt8" id="pfb-zehn"><div class="pfb-ten"><div class="pfp-fl pfp-sb pfp-g8"><span class="pfb-eb">Konzentriert</span><span class="pfb-pi">Rechenmodell</span></div><h2 class="pfb-h1">Nur die 10 besten</h2><p>Aus ' + euro(d.startwert) + ' wurden</p><b class="pfb-z">' + euro(z.depot[n]) + "</b><p>Alle starken: " + euro(R.depot[n]) + ". S&amp;P 500: " + euro(R.sp500[n]) + ".</p>" + verlauf3(d, h) +
      '<div class="pfb-tk">' + kachel(proz1(k.jahr), "im Jahr<br>alle starken " + proz1(S.depot.jahr)) + kachel("−" + proz1(k.rueck), "größter Rückgang<br>alle starken −" + proz1(S.depot.rueck)) + kachel(z.jahreVorn + " von " + S.jahre, "Jahren über dem S&amp;P 500") + "</div>" +
      '<p class="pfb-warn"><b>Der Preis dafür:</b> Zwischendurch lag dieses Depot ' + proz1(k.rueck) + " unter seinem Höchststand. Es wechselt rund " + z.aufnahmenJeJahr + "-mal im Jahr eine Aktie. " + spaet + "Die strenge Prüfung hat es nicht bestanden, ein Teil des Vorsprungs kann Zufall sein. Schon kleine Korrekturen an den Daten verschieben den Endwert um Zehntausende Euro.</p>" +
      '<p class="pfb-kl">Rückrechnung, ' + h.esc(monat(R.von)) + " bis " + h.esc(monat(R.bis)) + ". Jeden Monat die 10 höchsten Bilanz-Scores, bei denen der Kurs mitzieht. Nach Handelskosten, vor Steuern. Forschung, nicht zertifiziert.</p></div></section>" +
      h.sh("Die 10 heute") + '<div class="pfp-px"><div class="pfp-tile pfp-list"><ul class="pfp-rows">' + z.bestand.map(function (x) { return zeile(h, x[0], "in den besten 10 seit " + monat(x[2]), x[1]); }).join("") + "</ul></div>" + (z.live === null ? "" : '<p class="pfp-xs pfp-mut pf-cap">Live seit Januar 2027: ' + proz(z.live) + ".</p>") + "</div>";
  }
  /** Alle Tests, beste zuerst je Gruppe; auch was schlechter lief. */
  function testsTeil(d, h) {
    var t = d.tests; if (!t || !t.gruppen) return "";
    var zahl = t.gruppen.reduce(function (n, g) { return n + g.zeilen.length; }, 0), vorn = t.gruppen.reduce(function (n, g) { return n + g.zeilen.filter(function (z) { return z[1] > t.grundregel.endwert; }).length; }, 0), mx = Math.max.apply(null, t.gruppen.map(function (g) { return Math.max.apply(null, g.zeilen.map(function (z) { return z[1]; })); }));
    var tz = function (z, a) { return '<div class="pfb-tz' + (a ? " " + a : "") + '"><div><span>' + h.esc(z[0]) + "</span><b>" + euro(z[1]) + '</b></div><i style="width:' + Math.max(2, z[1] / mx * 100).toFixed(1) + '%"></i><p>' + proz1(z[2]) + " im Jahr, größter Rückgang −" + proz1(z[3]) + (z[4] ? "*" : "") + "</p></div>"; };
    var basis = [["Musterdepot: alle starken", t.grundregel.endwert, t.grundregel.jahr, t.grundregel.rueck], ["S&P 500", t.sp500.endwert, t.sp500.jahr, t.sp500.rueck]];
    return h.sh("Alle Tests offen") + '<div class="pfp-px"><div class="pfp-tile"><p class="pfp-sm pfp-sec">Wir haben ' + zahl + " Varianten der Regel durchgerechnet. " + vorn + " brachten mehr als das Musterdepot, " + (zahl - vorn) + " weniger. Hier stehen alle.</p>" + basis.map(function (z, i) { return tz(z, i ? "sp" : "md"); }).join("") + "</div>" +
      t.gruppen.map(function (g, i) { return '<details class="pfp-tile pfb-gr"' + (i ? "" : " open") + "><summary><b>" + h.esc(g.titel) + "</b><span>" + g.zeilen.length + " Tests</span></summary>" + g.zeilen.slice().sort(function (a, b) { return b[1] - a[1]; }).map(function (z) { return tz(z); }).join("") + "</details>"; }).join("") +
      '<p class="pfp-xs pfp-mut pf-cap">Aus ' + euro(t.startwert) + ", " + h.esc(monat(t.von)) + " bis " + h.esc(monat(t.bis)) + ", in Euro, nach Handelskosten. Rückgang mit * in Dollar gerechnet. <b>Keine dieser Varianten hat die strenge Prüfung bestanden.</b> Wer so viele Varianten rechnet, findet immer welche, die nur zufällig gut aussehen. Forschung, nicht zertifiziert.</p></div>";
  }
  var GRUND = { bericht: "Bilanz-Score unter 50", kurs: "Kurs zu schwach", ohne: "nicht mehr bewertet" };
  function zeiten(x, h) {
    var a = x.zeiten, l = a[a.length - 1];
    if (!a.length) return "Bisher nie im Depot.";
    return (a.length > 1 ? a.length + "-mal aufgenommen, zuletzt " : "Aufgenommen ") + h.esc(monat(l[0])) + (l[1] ? ", abgegeben " + h.esc(monat(l[1])) + ". Heute nicht im Depot." : ". Heute im Depot.");
  }
  function seite(d, h) {
    var R = d.rueckrechnung, n = R.depot.length - 1, k = R.kennzahlen, w = d.wechsel[0], esc = h.esc, kz = function (v) { return Math.abs(v).toFixed(1).replace(".", ",") + " %"; };
    var hero = '<section class="pfp-px"><div class="pfb-hero"><div class="pfp-fl pfp-sb pfp-g8"><span class="pfb-eb">Musterdepot</span><span class="pfb-pi">Rechenmodell</span></div><h1 class="pfb-h1">Bilanz-Depot</h1><p>Aus ' + euro(d.startwert) + ' wurden</p><b class="pfb-z">' + euro(R.depot[n]) + "</b><p><b>S&amp;P 500: " + euro(R.sp500[n]) + "</b></p>" + verlauf(d, h) +
      '<p class="pfb-kl">Rückrechnung, ' + esc(monat(R.von)) + " bis " + esc(monat(R.bis)) + ". Nach Handelskosten, vor Steuern. Forschung, nicht zertifiziert.</p></div></section>";
    var zahlen = '<div class="pfp-px pfb-k"><div class="pfp-tile"><b>' + kz(k.depot.jahr) + "</b><span>im Jahr<br>S&amp;P " + kz(k.sp500.jahr) + '</span></div><div class="pfp-tile"><b>−' + kz(k.depot.rueck) + "</b><span>größter Rückgang<br>S&amp;P −" + kz(k.sp500.rueck) + '</span></div><div class="pfp-tile"><b>' + k.jahreVorn + " von " + k.jahre + "</b><span>Jahren über dem S&amp;P 500</span></div></div>";
    var live = h.sh(d.live ? "Live seit Januar 2027" : "Live ab Januar 2027") + '<div class="pfp-px"><div class="pfp-tile"><p class="pfp-sm pfp-sec">' + (d.live ? "Bis " + esc(monat(d.live.bis)) + ": Musterdepot <b>" + proz(d.live.depot) + "</b>, S&amp;P 500 <b>" + proz(d.live.sp500) + "</b>. In Euro, nach Handelskosten." : "Ab hier zählt nur noch, was vorher festgehalten wurde. Die ersten Werte erscheinen im Februar 2027, ein erstes Urteil nach zwölf Monaten.") + "</p></div></div>";
    var regel = h.sh("So arbeitet die Regel") + '<div class="pfp-px pfb-r"><div class="pfp-tile"><b>Rein</b><p>Bilanz-Score ab 80, und der Kurs lief über 3 und 6 Monate besser als die Hälfte der 2.000 meistgehandelten US-Aktien. Aufgenommen wird nur unter den 1.000 größten nach Handel.</p></div><div class="pfp-tile"><b>Raus</b><p>Score unter 50, oder der Kurs gehört über 6 Monate zu den schwächsten 30 %. Auch raus: Aktien, die kaum noch gehandelt werden.</p></div><div class="pfp-tile"><b>Gleich verteilt</b><p>Jede Aktie zählt gleich viel. Im Schnitt ' + k.titel + " Aktien und " + k.aufnahmenJeJahr + " Aufnahmen im Jahr.</p></div></div>";
    var stand = " am " + h.dDe(w.datum);
    var rein = liste(h, "pfb-t-rein", "Neu dabei", w.rein.map(function (x) { return zeile(h, x[0], "aufgenommen" + stand, x[1]); }), "Beim letzten Stichtag kam keine Aktie dazu.");
    var raus = liste(h, "pfb-t-raus", "Nicht mehr dabei", w.raus.map(function (x) { return zeile(h, x[0], GRUND[x[2]] || "", x[1] === null ? null : x[1]); }), "Beim letzten Stichtag ging keine Aktie raus.");
    var top = d.zehn ? d.zehn.bestand.map(function (x) { return x[0]; }) : [];
    var best = liste(h, "pfb-t-best", "Alle starken: " + d.bestand.length + " Aktien", d.bestand.map(function (x) { return zeile(h, x[0], (top.indexOf(x[0]) >= 0 ? "Top 10, " : "") + "seit " + monat(x[2]), x[1]); }), "Das Depot hält heute keine Aktie.");
    var dreh = function (r) { return d.gedreht.filter(function (x) { return x[2] === r; }).map(function (x) { return zeile(h, x[0], "gedreht im " + monat(x[1]), x[3]); }); };
    var gedreht = liste(h, "pfb-t-auf", "Bericht dreht nach oben", dreh(1), "In den letzten drei Monaten kein Bericht.") + liste(h, "pfb-t-ab", "Bericht dreht nach unten", dreh(-1), "In den letzten drei Monaten kein Bericht.") +
      '<p class="pfp-px pfp-xs pfp-mut pf-cap">Letzte drei Monate, rechts der Bilanz-Score heute. Ein gedrehter Bericht sagt etwas über das Geschäft, für sich allein kaum etwas über den Kurs.</p>';
    var jahre = h.sh("Jahr für Jahr") + '<div class="pfp-px"><div class="pfp-tile"><table class="pfb-j"><thead><tr><th scope="col">Jahr</th><th scope="col">Musterdepot</th><th scope="col">S&amp;P 500</th></tr></thead><tbody>' + R.jahre.slice().reverse().map(function (j) { var a = "<td>" + (j[1] > j[2] ? "<b>" + proz(j[1], 0) + "</b>" : proz(j[1], 0)) + "</td>", b = "<td>" + (j[2] > j[1] ? "<b>" + proz(j[2], 0) + "</b>" : proz(j[2], 0)) + "</td>"; return '<tr><th scope="row">' + j[0] + "</th>" + a + b + "</tr>"; }).join("") + '</tbody></table></div><p class="pfp-xs pfp-mut pf-cap">In Euro. ' + R.bis.slice(0, 4) + " bis Ende " + esc(monat(R.bis).split(" ")[0]) + ". Hervorgehoben ist der höhere Wert.</p></div>";
    var namen = d.namen.length ? h.sh("Drei bekannte Namen") + '<div class="pfp-px pfb-r">' + d.namen.map(function (x) { return '<a class="pfp-tile pfp-tap"' + h.stockAttrs({ ticker: x.ticker }) + "><b>" + esc(h.nameOf({ ticker: x.ticker })) + "</b><p>" + (x.stark ? "Score erstmals ab 80 im " + esc(monat(x.stark)) + ". " : "") + zeiten(x, h) + " Score heute " + x.score + ".</p></a>"; }).join("") + '</div><p class="pfp-px pfp-xs pfp-mut pf-cap">Im Nachhinein ausgewählt. Wer die drei durchgehend hielt, lag weit über dem Musterdepot.</p>' : "";
    var facts = { "Zeitraum": h.dDe(R.von) + " bis " + h.dDe(R.bis) + ", " + R.monate + " Monate", "Kosten je Trade": "0,08 % je Aufnahme und je Abgabe, bei wenig gehandelten Aktien mehr; Steuern nicht abgezogen", "Vergleichsmaßstab (z. B. S&P 500 Gesamtrendite)": "S&P 500 mit Dividenden, gemessen am Fonds SPY; beides mit dem EZB-Kurs in Euro umgerechnet, ein Teil des Zuwachses kommt vom stärkeren Dollar",
      "Enthält delistete Titel: ja/nein": "ja", "Anzahl getesteter Varianten": "alle Varianten dieser Reihe stehen oben unter „Alle Tests offen“, nur diese bestand alle Prüfungen; davor Milliarden Kombinationen auf denselben Jahren", "größter Verlust (max. Drawdown)": "−" + kz(k.depot.rueck) + ", S&P 500 −" + kz(k.sp500.rueck) };
    var pflicht = h.sh("Das gehört dazu") + '<div class="pfp-px"><div class="pfp-tile"><p class="pfp-sm pfp-sec"><b>Der Abstand zum S&amp;P 500 ist statistisch nicht gesichert.</b> Er kann Zufall sein. In ' + (k.jahre - k.jahreVorn) + " von " + k.jahre + " Jahren lag das Musterdepot dahinter.</p></div></div>" + '<div class="pfp-px pfp-mt8 pfp-legal">' + (h.U.legal("backtest", { facts: facts }) || "") + "</div>";
    return hero + zahlen + zehnTeil(d, h) + live + best + rein + raus + gedreht + regel + jahre + testsTeil(d, h) + namen + pflicht;
  }
  return { valid: valid, depot: depot, teaser: teaser, seite: seite, euro: euro, monat: monat };
});
