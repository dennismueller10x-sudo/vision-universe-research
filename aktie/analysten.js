/* =========================================================================
   VISION UNIVERSE — aktie/analysten.js     Kachel „Analysten-Rating“ und Fenster auf der Aktienseite

   Daten: assets/vu-analysten.js (Konto-API, nur angemeldet). Werte Dritter (Benzinga): Einstufungen und Kursziele mit
   „Angabe Dritter“, Quelle und Datum (docs/legal/WORTWAHL.md Z. 21/44); deshalb nicht in aktie/app.js (Test AK-11).
   Die Spanne rechnet der Konto-Worker aus den Einzelmeldungen (je Bank die jüngste Meldung der letzten 12 Monate).
   Bausteine K aus aktie/app.js: esc, money, pct, dateDe, mhead, icon, mtile, tonePill.
   ========================================================================= */
(function (root) {
  "use strict";
  var A = function () { return root.VUAnalysten; };

  /* Kachel „Analysten-Rating“ im Modul-Raster (Owner 24.12.2026), gebaut mit K.mtile wie Fundamental, Technical usw.
     Für jede Aktie des Universums: angemeldet mit Meldungen Potenzial zum mittleren Kursziel und Kaufen/Halten/Verkaufen
     als Balken; ohne Meldungen (auch Europa, Benzinga nur US-Börsen) „Keine Meldungen“; abgemeldet „Anmelden“, keine Werte. */
  var TONE = { buy: "strong", hold: "mid", sell: "weak" };
  function seg3(c) {
    var n = c.buy + c.hold + c.sell || 1;
    return '<div class="k-fl" style="height:8px;border-radius:9px;overflow:hidden;gap:2px;width:100%" role="img" aria-label="Kaufen ' + c.buy + ", Halten " + c.hold + ", Verkaufen " + c.sell + '">' +
      [["buy", "var(--k-lime)"], ["hold", "var(--k-line)"], ["sell", "var(--k-hi)"]].map(function (x) { return c[x[0]] ? '<i style="display:block;height:100%;width:' + (c[x[0]] / n * 100).toFixed(1) + "%;background:" + x[1] + '"></i>' : ""; }).join("") + "</div>";
  }
  function muted(text) { return '<div style="text-align:center;width:100%"><svg width="64" height="40" viewBox="0 0 64 40" aria-hidden="true" fill="none" stroke="var(--k-line)" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="3 5"><path d="M6 34V24M20 34V16M34 34V20"/><circle cx="50" cy="14" r="9"/></svg><div class="k-xs k-mut k-b7 k-mt4">' + text + "</div></div>"; }
  function tile(v, st, K) {
    var pill, g, d = st && st.data;
    if (!st || st.status === "off") return "";
    if (st.status === "loading") { pill = K.tonePill("Lädt", "none"); g = muted("Einstufungen der Banken"); }
    else if (st.status === "signed-out") { pill = K.tonePill("Anmelden", "none"); g = muted("Nur nach Anmeldung"); }
    else if (st.status === "ok") {
      var c = d.counts || { buy: 0, hold: 0, sell: 0 }, w = root.VUAnalystenView.consensusWord(c), p = v.price && v.price.value, t = d.target;
      var pot = t && p > 0 && (!d.currency || !v.price.currency || d.currency === v.price.currency) ? (t.mean / p - 1) * 100 : null;
      pill = w ? K.tonePill(A().word(w), TONE[w]) : K.tonePill(d.firms + (d.firms === 1 ? " Bank" : " Banken"), "none");
      g = '<div style="width:100%">' + (pot != null
        ? '<div class="k-num' + (pot >= 0 ? " k-lc" : "") + '" style="font-size:34px">' + K.esc(K.pct(pot, 0)) + '</div><div class="k-xs k-mut k-b7">Potenzial · Angabe Dritter</div>'
        : '<div class="k-num" style="font-size:34px">' + d.firms + '</div><div class="k-xs k-mut k-b7">' + (d.firms === 1 ? "Bank" : "Banken") + " (Angabe Dritter)</div>") +
        '<div class="k-mt8">' + seg3(c) + "</div></div>";
    }
    else if (st.status === "empty") { pill = K.tonePill("Keine Meldungen", "none"); g = muted(st.eu ? "Nur US-Börsen" : "Letzte 12 Monate"); }
    else { pill = K.tonePill("Nicht verfügbar", "none"); g = muted("Gerade nicht erreichbar"); }
    return K.mtile("analysten", "Analysten-Rating", pill, g).replace("<button ", '<button id="ak-rat" ');
  }

  function signedOut(v, K) {
    return K.mhead(v, "analysten", "Analysten-Rating", "", "plain") +
      '<p class="k-md k-sec k-mt12">Einstufungen, Kursziele und die letzten Änderungen der Banken (Angabe Dritter) siehst du nach der Anmeldung.</p>' +
      '<a class="k-btn k-mt16 k-tap" style="width:100%" href="' + K.esc(A().signInHref()) + '">' + A().SIGN_IN_TEXT + "</a>";
  }

  /* Fenster: Variante B „Tacho“ (Owner 23.12.2026), Darstellung aus assets/vu-analysten-view.js; Kurslinie aus den
     Tagesschlusskursen der Seite (K.daily). */
  function sheet(v, st, K) {
    if (st && (st.status === "empty" || st.status === "error")) return K.mhead(v, "analysten", "Analysten-Rating", "", "plain") +
      '<p class="k-md k-sec k-mt12">' + (st.status === "error" ? "Die Einstufungen der Banken sind gerade nicht erreichbar. Bitte später noch einmal versuchen."
        : st.eu ? "Einzelmeldungen der Banken (Quelle Benzinga, Angabe Dritter) gibt es bisher nur für Aktien an US-Börsen. Für " + K.esc(v.short || v.name || v.ticker) + " liegen keine vor."
        : "Für " + K.esc(v.short || v.ticker) + " gibt es in den letzten 12 Monaten keine Einzelmeldungen von Banken (Quelle Benzinga, Angabe Dritter).") + "</p>";
    if (!st || st.status !== "ok") return signedOut(v, K);
    var d = st.data;
    return K.mhead(v, "analysten", "Analysten-Rating", "", "plain") + '<p class="k-xs k-mut k-b7 k-mt4">' + d.ratings + (d.ratings === 1 ? " Meldung" : " Meldungen") + ' der Banken</p><div class="k-mt12"></div>' +
      root.VUAnalystenView.render(d, { price: v.price && v.price.value, daily: K.daily || [], wide: false }) +
      '<a class="k-btn k-mt16 k-tap" style="width:100%" href="/analysten/#' + encodeURIComponent(v.ticker) + '">Im Modul Analysten öffnen</a>';
  }

  root.VUAktieAnalysten = { tile: tile, sheet: sheet };
})(typeof window !== "undefined" ? window : globalThis);
