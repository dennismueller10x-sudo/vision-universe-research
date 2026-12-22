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

  function sheet(v, st, K) {
    if (!st || st.status !== "ok") return signedOut(v, K);
    var d = st.data, cur = d.currency || (v.price && v.price.currency) || "USD", price = v.price && v.price.value;
    var m = function (x) { return x == null ? "–" : K.esc(noCents(K.money(x, cur))); };
    var t = d.target, c = d.counts, n = c.buy + c.hold + c.sell, out = K.mhead(v, "analysten", "Analysten", d.ratings + " Meldungen", "plain");
    if (t) {
      var lo = Math.min(t.low, price || t.low) * 0.94, hi = Math.max(t.high, price || t.high) * 1.06, x = function (val) { return ((val - lo) / (hi - lo) * 100).toFixed(1); };
      out += '<div class="k-eb k-mt16">Kursziele der Analysten · ' + t.count + " Banken · Angabe Dritter</div>" +
        '<div class="k-fl k-sb k-mt8" style="align-items:flex-end"><div><div class="k-xs k-mut k-b7">Tief</div><div class="k-num" style="font-size:22px">' + m(t.low) + '</div></div><div style="text-align:center"><div class="k-xs k-mut k-b7">Mittel</div><div class="k-num k-lc" style="font-size:30px">' + m(t.mean) + '</div></div><div style="text-align:right"><div class="k-xs k-mut k-b7">Hoch</div><div class="k-num" style="font-size:22px">' + m(t.high) + "</div></div></div>" +
        '<div style="position:relative;height:44px;margin-top:10px" role="img" aria-label="Kursziele von ' + m(t.low) + " bis " + m(t.high) + ", Mittel " + m(t.mean) + (price ? ", Kurs " + m(price) : "") + '">' +
          '<div style="position:absolute;left:0;right:0;top:12px;height:8px;border-radius:9px;background:var(--k-track)"></div>' +
          '<div style="position:absolute;left:' + x(t.low) + "%;width:" + Math.max(0.5, x(t.high) - x(t.low)).toFixed(1) + '%;top:12px;height:8px;border-radius:9px;background:var(--k-lime);opacity:.55"></div>' +
          '<div title="Mittel" style="position:absolute;left:calc(' + x(t.mean) + '% - 2px);top:6px;width:4px;height:20px;border-radius:3px;background:var(--k-lime)"></div>' +
          (price ? '<div title="Kurs" style="position:absolute;left:calc(' + x(price) + '% - 8px);top:8px;width:16px;height:16px;border-radius:50%;background:#fff;border:3px solid #08080a"></div>' +
          '<div class="k-xs k-b7" style="position:absolute;top:28px;left:' + x(price) + '%;transform:translateX(-50%);white-space:nowrap">Kurs ' + m(price) + "</div>" : "") + "</div>" +
        (price ? '<p class="k-sm k-sec k-mt8">Das mittlere Kursziel (Angabe Dritter) liegt ' + K.esc(String(K.pct(Math.abs((t.mean / price - 1) * 100), 0)).replace(/^[+-]/, "")) + (t.mean >= price ? " über" : " unter") + " dem aktuellen Kurs.</p>" : "");
    }
    if (n) {
      var seg = [["buy", c.buy, "var(--k-lime)"], ["hold", c.hold, "var(--k-line)"], ["sell", c.sell, "#f5f5f5"]];
      out += '<div class="k-eb k-mt16">Einstufungen · ' + n + " Banken · Angabe Dritter</div>" +
        '<div class="k-fl k-mt8" style="gap:3px;height:12px">' + seg.map(function (s) { return s[1] ? '<div style="height:12px;flex:' + s[1] + ";background:" + s[2] + ';border-radius:9px"></div>' : ""; }).join("") + "</div>" +
        '<div class="k-fl k-sb k-sm k-b8 k-mt8">' + seg.map(function (s, i) { return "<span" + (i === 0 ? ' class="k-lc"' : "") + ">" + s[1] + " " + A().word(s[0]) + "</span>"; }).join("") + "</div>";
    }
    if (d.changes && d.changes.length) {
      out += '<div class="k-eb k-mt16">Letzte Änderungen · Angabe Dritter</div>' + d.changes.slice(0, 8).map(function (ch) {
        var tone = /hoch|angehoben|neu/i.test(ch.action) ? "k-lc" : "";
        return '<div class="k-row" style="gap:10px;align-items:flex-start"><div class="k-f1" style="min-width:0"><b class="k-sm">' + K.esc(ch.firm || "–") + '</b><div class="k-xs k-mut"><span class="' + tone + ' k-b7">' + K.esc(ch.action) + "</span>" +
          (ch.rating ? " · " + (ch.ratingPrior && ch.ratingPrior !== ch.rating ? A().word(ch.ratingPrior) + " → " : "") + A().word(ch.rating) : "") + "</div></div>" +
          '<div style="text-align:right;flex:none"><div class="k-sm k-b8">' + (ch.ptPrior && ch.ptPrior !== ch.pt ? '<span class="k-mut" style="text-decoration:line-through">' + m(ch.ptPrior) + "</span> " : "") + (ch.pt ? m(ch.pt) : "") + '</div><div class="k-xs k-mut">' + K.esc(K.dateDe(ch.date)) + "</div></div></div>";
      }).join("");
    }
    return out + '<p class="k-xs k-mut k-mt12">Angabe Dritter: Einstufungen und Kursziele von Analystenhäusern, Quelle Benzinga, letzte Meldung ' + K.esc(K.dateDe(d.asOf)) +
      ". Spanne und Verteilung aus der jüngsten Meldung je Bank der letzten 12 Monate. Keine Empfehlung, keine Anlageberatung.</p>" +
      '<a class="k-btn k-mt16 k-tap" style="width:100%" href="/analysten/#' + encodeURIComponent(v.ticker) + '">Im Modul Analysten öffnen</a>';
  }

  root.VUAktieAnalysten = { button: button, sheet: sheet };
})(typeof window !== "undefined" ? window : globalThis);
