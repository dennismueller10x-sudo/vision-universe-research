/* Produktbereich Reels (/reels/, Owner 07.12.2026): Musterbeispiele aus den recherchierten Inhaltsdateien
   (aktie/reel-content/<T>.json), Zähler und Kürzelsuche aus dem Verzeichnis (aktie/reel-content/index.json).
   Die Seite rechnet nichts und bewertet nichts; abgespielt wird auf der Aktienseite /aktie/#/<T>/reel. */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUReels = api;
  if (root.document && root.document.getElementById("rl-main")) api.start(root.document);
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";
  var BEISPIELE = ["AMZN", "TSLA", "NVDA", "AAPL"];
  var BASE = "/aktie/reel-content/";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function mark(t) { return esc(t).replace(/\*([^*]{2,40})\*/g, "<mark>$1</mark>"); }
  function zahl(n) { return Number(n).toLocaleString("de-DE"); }
  function href(t) { return "/aktie/#/" + encodeURIComponent(t) + "/reel"; }
  function kuerzel(q) { var t = String(q || "").trim().toUpperCase().replace(/\./g, "-"); return /^[A-Z][A-Z0-9-]{0,9}$/.test(t) ? t : null; }

  /* Karte eines Musterbeispiels: Titelbild des Reels (Kürzel, Name, Hook) und die Geldquellen als Balken. */
  function card(c, name) {
    var R = root.VUReel, q = c.geldquellen && c.geldquellen.items ? c.geldquellen.items.slice().sort(function (a, b) { return b.anteil - a.anteil; }) : [];
    var bar = q.map(function (s, i) { return '<i class="rl-s' + Math.min(i, 3) + '" style="flex:' + s.anteil + '"></i>'; }).join("");
    var legend = q.slice(0, 3).map(function (s, i) {
      return '<li><span class="rl-dot rl-s' + i + '"></span>' + (R ? R.svg(s.icon, 16) : "") + esc(s.name) + " <b>" + s.anteil + " %</b></li>";
    }).join("");
    return '<a class="rl-card" href="' + href(c.ticker) + '" aria-label="Reel ' + esc(name) + ' abspielen">' +
      '<span class="rl-top"><span class="rl-tk">' + esc(c.ticker) + '</span><span class="rl-play" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5l11 7-11 7z"/></svg></span></span>' +
      '<span class="rl-kind">Tiefenanalyse · Reel</span><b class="rl-name">' + esc(name) + "</b>" +
      '<span class="rl-hook">' + mark(c.hook) + "</span>" +
      (q.length ? '<span class="rl-geld"><span class="rl-gl">Woher das Geld kommt' + (c.geldquellen.gj ? " · GJ " + esc(c.geldquellen.gj) : "") + '</span><span class="rl-bar">' + bar + '</span><ul>' + legend + "</ul></span>" : "") +
      '<span class="rl-go">Reel abspielen</span></a>';
  }

  function start(doc) {
    var names = {};
    Array.prototype.forEach.call(doc.querySelectorAll("#rl-cards .rl-card"), function (a, i) { names[BEISPIELE[i]] = a.querySelector("b").textContent; });
    var index = null;
    fetch(BASE + "index.json").then(function (r) { return r.json(); }).then(function (ix) {
      index = ix.tickers || {};
      doc.getElementById("rl-count").textContent = zahl(Object.keys(index).length) + " Aktien mit recherchiertem Reel";
    }).catch(function () {});
    Promise.all(BEISPIELE.map(function (t) { return fetch(BASE + t + ".json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }))
      .then(function (list) {
        var ok = list.filter(Boolean);
        if (ok.length === BEISPIELE.length) doc.getElementById("rl-cards").innerHTML = ok.map(function (c) { return card(c, names[c.ticker] || c.ticker); }).join("");
      });
    doc.getElementById("rl-search").addEventListener("submit", function (e) {
      e.preventDefault();
      var t = kuerzel(doc.getElementById("rl-q").value), msg = doc.getElementById("rl-msg");
      if (!t) { msg.textContent = "Bitte ein Börsenkürzel eingeben, zum Beispiel MSFT."; return; }
      root.location.href = href(t);
    });
  }

  return { BEISPIELE: BEISPIELE, card: card, kuerzel: kuerzel, href: href, start: start };
});
