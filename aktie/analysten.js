/* =========================================================================
   VISION UNIVERSE — aktie/analysten.js     Kachel „Analysten-Rating“ und Fenster auf der Aktienseite

   Daten: assets/vu-analysten.js (Konto-API, nur angemeldet). Werte Dritter (Benzinga): Einstufungen und Kursziele mit
   „Angabe Dritter“, Quelle und Datum (docs/legal/WORTWAHL.md Z. 21/44); deshalb nicht in aktie/app.js (Test AK-11).
   Die Spanne rechnet der Konto-Worker aus den Einzelmeldungen (je Bank die jüngste Meldung der letzten 12 Monate).
   Bausteine K aus aktie/app.js: esc, money, pct, dateDe, mhead, icon, mtile, tonePill. Karte: Klassen aus aktie/bericht.css.
   ========================================================================= */
(function (root) {
  "use strict";
  var A = function () { return root.VUAnalysten; };

  /* Karte „Analysten-Rating“ (Owner 27.12.2026: „wie der Geschäftsbericht“): breite Neon-Karte direkt unter der Karte
     „Geschäftsbericht“, Bausteine aus aktie/bericht.css (gb-te, gb-t1…t3, gb-ch, gb-za, gb-mb). Für jede Aktie des Universums:
     angemeldet mit Meldungen das Potenzial zum mittleren Kursziel groß, Konsens als Chip, Kaufen/Halten/Verkaufen als drei Balken;
     ohne Meldungen (auch Europa, Benzinga nur US-Börsen) „Keine Meldungen“; abgemeldet „Anmelden“, keine Werte. Öffnet das Fenster. */
  function card(chip, main, bars, foot) {
    return '<div class="k-px an-slot" id="ak-rat"><button type="button" class="gb-te k-tap" data-ak-sheet="analysten" aria-haspopup="dialog"><span class="gb-t1"><span class="k-eb">Analysten-Rating</span>' +
      (chip ? '<span class="gb-ch">' + chip + "</span>" : "") + '</span><span class="gb-t2"><span class="gb-tl">' + main + "</span>" + bars + '</span><span class="gb-t3"><span>' + foot + '</span><b aria-hidden="true">›</b></span></button></div>';
  }
  /* Drei Balken Kaufen/Halten/Verkaufen: deckend, Kaufen schwarz, die anderen weiß (keine Transparenz auf Neon). */
  function bars3(c) {
    var max = Math.max(c.buy, c.hold, c.sell) || 1;
    return '<span class="gb-mb an-mb" role="img" aria-label="Kaufen ' + c.buy + ", Halten " + c.hold + ", Verkaufen " + c.sell + '">' +
      ["buy", "hold", "sell"].map(function (k) { return '<i class="' + k + '" style="height:' + Math.max(6, c[k] / max * 100).toFixed(0) + '%"></i>'; }).join("") + "</span>";
  }
  function tile(v, st, K) {
    var d = st && st.data;
    if (!st || st.status === "off") return "";
    if (st.status === "loading") return card("", '<span class="gb-tg">Einstufungen und Kursziele der Banken</span>', "", "Lädt …");
    if (st.status === "signed-out") return card("", '<span class="gb-tg">Einstufungen und Kursziele nach der Anmeldung</span>', "", "Anmelden");
    if (st.status === "empty") return card("Keine Meldungen", '<span class="gb-tg">' + (st.eu ? "Einzelmeldungen der Banken gibt es bisher nur für Aktien an US-Börsen." : "In den letzten 12 Monaten keine Einzelmeldungen von Banken.") + "</span>", "", st.eu ? "Nur US-Börsen" : "Letzte 12 Monate");
    if (st.status !== "ok") return card("Nicht verfügbar", '<span class="gb-tg">Die Einstufungen sind gerade nicht erreichbar.</span>', "", "Später noch einmal versuchen");
    var c = d.counts || { buy: 0, hold: 0, sell: 0 }, w = root.VUAnalystenView.consensusWord(c), p = v.price && v.price.value, t = d.target;
    var pot = t && p > 0 && (!d.currency || !v.price.currency || d.currency === v.price.currency) ? (t.mean / p - 1) * 100 : null;
    var chip = w ? "Konsens " + A().word(w) : d.firms + (d.firms === 1 ? " Bank" : " Banken");
    var main = pot != null
      ? '<span class="gb-za">' + K.esc(K.pct(pot, 0).replace(/\s*%$/, "")) + '<small>%</small></span><span class="gb-tt">Potenzial zum mittleren Kursziel ' + K.esc(Math.round(t.mean).toLocaleString("de-DE") + (d.currency === "EUR" ? " €" : " $")) + "<br>" + d.firms + (d.firms === 1 ? " Bank" : " Banken") + " · Angabe Dritter</span>"
      : '<span class="gb-za">' + d.firms + '</span><span class="gb-tt">' + (d.firms === 1 ? "Bank" : "Banken") + " mit Einstufung · Angabe Dritter</span>";
    return card(K.esc(chip), main, c.buy + c.hold + c.sell ? bars3(c) : "", "Kaufen " + c.buy + " · Halten " + c.hold + " · Verkaufen " + c.sell);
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
