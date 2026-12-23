/* =========================================================================
   VISION UNIVERSE — aktie/analysten.js     Knopf „Analysten“ und Fenster auf der Aktienseite

   Daten: assets/vu-analysten.js (Konto-API, nur angemeldet). Werte Dritter (Benzinga): Einstufungen und Kursziele mit
   „Angabe Dritter“, Quelle und Datum (docs/legal/WORTWAHL.md Z. 21/44); deshalb nicht in aktie/app.js (Test AK-11).
   Die Spanne rechnet der Konto-Worker aus den Einzelmeldungen (je Bank die jüngste Meldung der letzten 12 Monate).
   Bausteine K aus aktie/app.js: esc, money, pct, dateDe, mhead, icon.
   ========================================================================= */
(function (root) {
  "use strict";
  var A = function () { return root.VUAnalysten; };
  function noCents(s) { return String(s).replace(/[,.]00(?=\D|$)/, ""); }

  function button(v, st, K) {
    if (!st || st.status === "off" || st.status === "error" || st.status === "empty") return "";
    var cur = v.price && v.price.currency || "USD", d = st.data, sub, pill;
    if (st.status === "loading") { sub = "Einstufungen und Kursziele (Angabe Dritter)"; pill = ""; }
    else if (st.status === "signed-out") { sub = A().SIGN_IN_TEXT; pill = '<span class="k-pill dk" style="font-size:11px">Anmelden</span>'; }
    else {
      sub = d.firms + (d.firms === 1 ? " Bank" : " Banken") + (d.target ? " · Kursziel " + K.esc(noCents(K.money(d.target.low, cur)).replace(/\s*\$$/, "").replace(/^\$\s*/, "")) + "–" + K.esc(noCents(K.money(d.target.high, cur))) : "") + " (Angabe Dritter)";
      pill = '<span class="k-pill">' + d.ratings + "</span>";
    }
    return '<div class="k-px k-mt8" id="ak-an"><button type="button" class="k-tile k-tap k-fl k-g10" data-ak-sheet="analysten" aria-haspopup="dialog" style="padding:12px 14px;text-align:left"><div class="k-hud" style="width:30px;height:30px;border-radius:9px">' + K.icon("analysten", 17) +
      '</div><div class="k-f1" style="min-width:0"><b class="k-sm">Analysten</b><div class="k-xs k-mut" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + sub + "</div></div>" + pill + "</button></div>";
  }

  function signedOut(v, K) {
    return K.mhead(v, "analysten", "Analysten", "", "plain") +
      '<p class="k-md k-sec k-mt12">Einstufungen, Kursziele und die letzten Änderungen der Banken (Angabe Dritter) siehst du nach der Anmeldung.</p>' +
      '<a class="k-btn k-mt16 k-tap" style="width:100%" href="' + K.esc(A().signInHref()) + '">' + A().SIGN_IN_TEXT + "</a>";
  }

  /* Fenster: Variante B „Tacho“ (Owner 23.12.2026), Darstellung aus assets/vu-analysten-view.js; Kurslinie aus den
     Tagesschlusskursen der Seite (K.daily). */
  function sheet(v, st, K) {
    if (!st || st.status !== "ok") return signedOut(v, K);
    var d = st.data;
    return K.mhead(v, "analysten", "Analysten", d.ratings + " Meldungen", "plain") + '<div class="k-mt12"></div>' +
      root.VUAnalystenView.render(d, { price: v.price && v.price.value, daily: K.daily || [], wide: false }) +
      '<a class="k-btn k-mt16 k-tap" style="width:100%" href="/analysten/#' + encodeURIComponent(v.ticker) + '">Im Modul Analysten öffnen</a>';
  }

  root.VUAktieAnalysten = { button: button, sheet: sheet };
})(typeof window !== "undefined" ? window : globalThis);
