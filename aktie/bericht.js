/* =========================================================================
   „Aus dem Geschäftsbericht“ der Aktienseite (/aktie/#/<T>, Owner 27.12.2026).
   Daten: aktie/berichte/<T>.json (Erzeuger products/aktie/producer/build-berichte.mjs), Verzeichnis berichte/index.json.
   Zwei Sätze, drei Hauptpunkte (Balken nur bei geprüften Vergleichszahlen), der Rest zum Aufklappen; jeder Punkt trägt
   das wörtliche Zitat und den Link zum Bericht bei der SEC. Beschreibt nur, wertet nicht, empfiehlt nichts.
   UMD: globalThis.VUGeschaeftsbericht und module.exports (Tests: products/aktie/tests/berichte.test.mjs).
   ========================================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUGeschaeftsbericht = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var DIR = "/aktie/berichte/", SCHEMA = "vu-geschaeftsbericht-1";
  var BEREICH = { finanzlage: "Finanzlage", kunde: "Kunden", lieferant: "Lieferanten", wettbewerber: "Wettbewerb", risiko_neu: "Risiken", risiko_weg: "Risiko entfallen", gewinnqualitaet: "Gewinn und Marge", klage: "Rechtsstreit", ankuendigung: "Vorhaben", abhaengigkeit: "Abhängigkeit", zeitstrahl: "Führung und Kontrolle" };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function date(iso) { var p = String(iso || "").split("-"); return p.length === 3 ? +p[2] + "." + +p[1] + "." + p[0] : ""; }
  /** Zahl eines Anzeigewerts („1.234,5 Mio. $“). */
  function num(s) { var m = /\d[\d.]*(?:,\d+)?/.exec(String(s || "")); return m ? Number(m[0].replace(/\./g, "").replace(",", ".")) : NaN; }

  function bars(b) {
    if (!b) return "";
    var max = Math.max.apply(null, b.werte.map(function (w) { return num(w[1]); }));
    if (!(max > 0)) return "";
    return '<div class="gb-was">' + esc(b.was) + '</div><div class="gb-bal">' + b.werte.map(function (w, i) {
      return "<div><span>" + esc(w[0]) + '</span><i aria-hidden="true"' + (i === b.werte.length - 1 ? ' class="jetzt"' : "") + ' style="width:' + (num(w[1]) / max * 100).toFixed(1) + '%"></i><b>' + esc(w[1]) + "</b></div>";
    }).join("") + "</div>";
  }
  function quotes(p, docs) {
    var z = p.zitate || [];
    return z.length ? '<details class="gb-q"><summary>' + (z.length === 1 ? "Originalzitat" : z.length + " Originalzitate") + "</summary><div>" + z.map(function (q) {
      var d = docs[q[0]];
      return '<blockquote lang="en">„' + esc(q[1]) + '“</blockquote><a href="' + esc(d.url) + '" target="_blank" rel="noopener">' + (d.form === "10-Q" ? "Quartalsbericht" : "Jahresbericht") + " vom " + esc(date(d.eingereicht)) + ", SEC</a>";
    }).join("") + "</div></details>" : "";
  }
  function point(p, docs, big) {
    return '<article class="' + (big ? "k-card gb-gr" : "gb-kl") + '"><div class="k-eb">' + esc(BEREICH[p.bereich] || "Bericht") + "</div><h3>" + esc(p.titel) + "</h3>" + bars(p.balken) + "<p>" + esc(p.text) + "</p>" + quotes(p, docs) + "</article>";
  }
  function valid(r, ticker) {
    return !!(r && r.schema === SCHEMA && r.ticker === ticker && r.kurz && Array.isArray(r.punkte) && r.punkte.length && r.berichte && r.punkte.every(function (p) {
      return p.titel && p.text && (p.zitate || []).every(function (q) { var d = r.berichte[q[0]]; return d && /^https:\/\/www\.sec\.gov\//.test(d.url); });
    }));
  }
  function html(r) {
    var top = r.punkte.slice(0, 3), rest = r.punkte.slice(3), n = r.punkte.length;
    return '<section class="gb" aria-label="Aus dem Geschäftsbericht"><div class="k-sh"><h2>Aus dem Geschäftsbericht</h2></div><div class="k-px"><p class="gb-lead">' + esc(r.kurz) + '</p><p class="gb-st k-mut">' + esc(r.stand) + "</p>" +
      top.map(function (p) { return point(p, r.berichte, true); }).join("") +
      (rest.length ? '<details class="gb-mehr"><summary><span class="auf">Alle ' + n + ' Punkte zeigen</span><span class="zu">Weniger zeigen</span></summary><div class="k-card">' + rest.map(function (p) { return point(p, r.berichte, false); }).join("") + "</div></details>" : "") +
      '<p class="gb-hin k-mut">Zusammengefasst und übersetzt mit KI aus den Berichten der Firma an die US-Börsenaufsicht SEC. Die Zitate sind wörtlich. Keine Empfehlung.</p></div></section>';
  }
  function load(ticker, getJSON) {
    return getJSON(DIR + "index.json").then(function (ix) {
      return ix && ix.schema === SCHEMA && Array.isArray(ix.ticker) && ix.ticker.indexOf(ticker) >= 0 ? getJSON(DIR + encodeURIComponent(ticker) + ".json") : null;
    }).then(function (r) { return valid(r, ticker) ? r : null; }, function () { return null; });
  }
  return { SCHEMA: SCHEMA, BEREICH: BEREICH, num: num, valid: valid, html: html, load: load };
});
