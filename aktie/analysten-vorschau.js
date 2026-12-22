/* =========================================================================
   VISION UNIVERSE — aktie/analysten-vorschau.js     PROTOTYP, nur mit ?analysten=beispiel

   Knopf „Analysten“ auf der Aktienseite und Fenster mit Kursziel-Spanne, Verteilung Kaufen/Halten/Verkaufen und den
   letzten Änderungen je Bank (Entwurf 22.12.2026 für ein späteres Modul mit Benzinga-Ratings über Firecrawl).

   BEISPIELDATEN: Alle Banken, Aktionen, Daten und Kursziele unten sind ERFUNDEN. Kursziele stehen als Faktor zum
   aktuellen Kurs, damit sie zu jeder Aktie passen. Es sind keine Benzinga-Daten. Echte Ratings dürfen laut Benzinga
   Schedule C-1.1.0 nur im eingeloggten Bereich erscheinen; sie kämen später über die Konto-API (konto.visionuniverse.de),
   nie als Datei im öffentlichen Repository.
   ========================================================================= */
(function (root) {
  "use strict";
  var on = /[?&]analysten=beispiel\b/.test((root.location && root.location.search) || "");
  var FIXTURE = {
    beispiel: true,
    window: "12 Monate",
    counts: { kaufen: 24, halten: 6, verkaufen: 2 },
    target: { low: 0.78, mean: 1.27, high: 1.62 },
    changes: [
      { bank: "Beispielbank Nord", action: "Kursziel angehoben", rating: "Kaufen", prior: 1.18, current: 1.35, date: "2026-12-18" },
      { bank: "Musterhaus Research", action: "Hochgestuft", rating: "Kaufen", ratingPrior: "Halten", prior: 1.02, current: 1.30, date: "2026-12-11" },
      { bank: "Testkapital Partners", action: "Bestätigt", rating: "Halten", prior: 1.05, current: 1.05, date: "2026-12-04" },
      { bank: "Exempla Securities", action: "Neu aufgenommen", rating: "Kaufen", prior: null, current: 1.40, date: "2026-11-27" },
      { bank: "Fiktiv & Co.", action: "Abgestuft", rating: "Verkaufen", ratingPrior: "Halten", prior: 0.95, current: 0.78, date: "2026-11-20" },
      { bank: "Platzhalter Capital", action: "Kursziel gesenkt", rating: "Kaufen", prior: 1.55, current: 1.48, date: "2026-11-13" }
    ]
  };
  function view(price) {
    if (!on || !(price > 0)) return null;
    var r = function (f) { return f == null ? null : Math.round(price * f / 5) * 5; };
    var c = FIXTURE.counts, n = c.kaufen + c.halten + c.verkaufen;
    return { beispiel: true, window: FIXTURE.window, n: n, counts: c,
      low: r(FIXTURE.target.low), mean: r(FIXTURE.target.mean), high: r(FIXTURE.target.high), price: price,
      changes: FIXTURE.changes.map(function (x) { return { bank: x.bank, action: x.action, rating: x.rating, ratingPrior: x.ratingPrior || null, prior: r(x.prior), current: r(x.current), date: x.date }; }) };
  }
  /* Knopf auf der Aktienseite und Fenster (Bausteine K aus aktie/app.js: esc, money, pct, dateDe, mhead, mfoot, icon). */
  function button(v, a, K) {
    if (!a) return "";
    var cur = v.price && v.price.currency || "USD";
    return '<div class="k-px k-mt8"><button type="button" class="k-tile k-tap k-fl k-g10" data-ak-sheet="analysten" aria-haspopup="dialog" style="padding:12px 14px;text-align:left"><div class="k-hud" style="width:30px;height:30px;border-radius:9px">' + K.icon("analysten", 17) +
      '</div><div class="k-f1" style="min-width:0"><b class="k-sm">Analysten</b><div class="k-xs k-mut" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + a.n + " Ratings · Kursziel " + K.esc(K.money(a.low, cur).replace(/[,.]00(?=\D|$)/, "").replace(/\s*\$$/, "").replace(/^\$\s*/, "")) + "–" + K.esc(K.money(a.high, cur).replace(/[,.]00(?=\D|$)/, "")) + " (Angabe Dritter)</div></div>" +
      (a.beispiel ? '<span class="k-pill dk" style="font-size:11px">Beispiel</span>' : '<span class="k-pill">' + a.n + "</span>") + "</button></div>";
  }
  function sheet(v, a, K) {
    var cur = v.price && v.price.currency || "USD", m = function (x) { return x == null ? "–" : K.esc(K.money(x, cur).replace(/[,.]00(?=\D|$)/, "")); };
    var lo = Math.min(a.low, a.price) * 0.94, hi = Math.max(a.high, a.price) * 1.06, x = function (val) { return ((val - lo) / (hi - lo) * 100).toFixed(1); };
    var up = a.mean / a.price - 1, c = a.counts, n = a.n;
    var seg = [["Kaufen", c.kaufen, "var(--k-lime)"], ["Halten", c.halten, "var(--k-line)"], ["Verkaufen", c.verkaufen, "#f5f5f5"]];
    return K.mhead(v, "analysten", "Analysten", a.beispiel ? "Beispieldaten" : n + " Ratings", a.beispiel ? "mid" : "plain") +
      (a.beispiel ? '<div class="k-card k-mt12" style="border-radius:14px;border:1px dashed var(--k-line);padding:10px 12px"><b class="k-xs">BEISPIELDATEN</b><div class="k-xs k-mut">Erfundene Banken und Kursziele für den Entwurf. Keine echten Ratings.</div></div>' : "") +
      '<div class="k-eb k-mt16">Kursziele der Analysten · ' + K.esc(a.window) + ' · Angabe Dritter</div>' +
      '<div class="k-fl k-sb k-mt8" style="align-items:flex-end"><div><div class="k-xs k-mut k-b7">Tief</div><div class="k-num" style="font-size:22px">' + m(a.low) + '</div></div><div style="text-align:center"><div class="k-xs k-mut k-b7">Mittel</div><div class="k-num k-lc" style="font-size:30px">' + m(a.mean) + '</div></div><div style="text-align:right"><div class="k-xs k-mut k-b7">Hoch</div><div class="k-num" style="font-size:22px">' + m(a.high) + "</div></div></div>" +
      '<div style="position:relative;height:44px;margin-top:10px" role="img" aria-label="Kursziele von ' + m(a.low) + " bis " + m(a.high) + ", Mittel " + m(a.mean) + ", Kurs " + m(a.price) + '">' +
        '<div style="position:absolute;left:0;right:0;top:12px;height:8px;border-radius:9px;background:var(--k-track)"></div>' +
        '<div style="position:absolute;left:' + x(a.low) + "%;width:" + (x(a.high) - x(a.low)).toFixed(1) + '%;top:12px;height:8px;border-radius:9px;background:var(--k-lime);opacity:.55"></div>' +
        '<div title="Mittel" style="position:absolute;left:calc(' + x(a.mean) + '% - 2px);top:6px;width:4px;height:20px;border-radius:3px;background:var(--k-lime)"></div>' +
        '<div title="Kurs" style="position:absolute;left:calc(' + x(a.price) + '% - 8px);top:8px;width:16px;height:16px;border-radius:50%;background:#fff;border:3px solid #08080a"></div>' +
        '<div class="k-xs k-b7" style="position:absolute;top:28px;left:' + x(a.price) + '%;transform:translateX(-50%);white-space:nowrap">Kurs ' + m(a.price) + "</div></div>" +
      '<p class="k-sm k-sec k-mt8">Das mittlere Kursziel liegt ' + K.esc(K.pct(Math.abs(up * 100), 0)).replace(/^[+-]/, "") + (up >= 0 ? " über" : " unter") + " dem aktuellen Kurs.</p>" +
      '<div class="k-eb k-mt16">Einstufungen · ' + n + " Banken · Angabe Dritter</div>" +
      '<div class="k-fl k-mt8" style="gap:3px;height:12px">' + seg.map(function (s) { return s[1] ? '<div style="height:12px;flex:' + s[1] + ";background:" + s[2] + ';border-radius:9px"></div>' : ""; }).join("") + "</div>" +
      '<div class="k-fl k-sb k-sm k-b8 k-mt8">' + seg.map(function (s, i) { return '<span' + (i === 0 ? ' class="k-lc"' : "") + ">" + s[1] + " " + s[0] + "</span>"; }).join("") + "</div>" +
      '<div class="k-eb k-mt16">Letzte Änderungen · Angabe Dritter</div>' +
      a.changes.map(function (ch) {
        var tone = /hoch|angehoben|neu/i.test(ch.action) ? "k-lc" : "";
        return '<div class="k-row" style="gap:10px;align-items:flex-start"><div class="k-f1" style="min-width:0"><b class="k-sm">' + K.esc(ch.bank) + '</b><div class="k-xs k-mut">' + '<span class="' + tone + ' k-b7">' + K.esc(ch.action) + "</span> · " + (ch.ratingPrior ? K.esc(ch.ratingPrior) + " → " : "") + K.esc(ch.rating) + "</div></div>" +
          '<div style="text-align:right;flex:none"><div class="k-sm k-b8">' + (ch.prior != null && ch.prior !== ch.current ? '<span class="k-mut" style="text-decoration:line-through">' + m(ch.prior) + "</span> " : "") + m(ch.current) + '</div><div class="k-xs k-mut">' + K.esc(K.dateDe(ch.date)) + "</div></div></div>";
      }).join("") +
      '<p class="k-xs k-mut k-mt12">Angabe Dritter: Einstufungen und Kursziele von Analystenhäusern' + (a.beispiel ? '' : ', Quelle Benzinga, Stand ' + K.esc(K.dateDe(a.asOf))) + '. Keine Empfehlung, keine Anlageberatung. Sichtbar nur nach Anmeldung.</p>' + K.mfoot("/analysten/#/" + encodeURIComponent(v.ticker), "Analysten");
  }
  root.VUAnalystenVorschau = { active: on, view: view, button: button, sheet: sheet };
})(typeof window !== "undefined" ? window : globalThis);
