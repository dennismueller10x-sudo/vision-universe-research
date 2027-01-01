/* Produktbereich Reels (/reels/, Owner 07.12.2026): Beispiele aus den recherchierten Inhaltsdateien
   (aktie/reel-content/<T>.json), Zähler und Suche aus den Verzeichnissen (aktie/reel-content/index.json, europa/index.json), Firmennamen aus Discover.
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
  /* Kürzel im Verzeichnis: Europa mit Börsensuffix (SAP.DE), US-Aktien mit Bindestrich (BRK-B). */
  function finden(q, index) { var t = String(q || "").trim().toUpperCase(); return index[t] ? t : index[kuerzel(q)] ? kuerzel(q) : null; }
  function norm(s) { return String(s || "").toLowerCase().replace(/ß/g, "ss").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
  /* Firmenname: nur Aktien mit Reel; Namensanfang vor Wortanfang, kurze Namen zuerst. entries: discover/data/search/GLOBAL.json. */
  function nachName(q, entries, index) {
    var n = norm(q);
    if (n.length < 2) return [];
    return (entries || []).map(function (e) {
      var name = norm(e.n), t = index[e.s] ? e.s : index[e.ticker] ? e.ticker : null;
      return t && (" " + name).indexOf(" " + n) >= 0 ? { t: t, n: e.n, r: name.indexOf(n) === 0 ? 0 : 1, l: name.length } : null;
    }).filter(Boolean).sort(function (a, b) { return a.r - b.r || a.l - b.l || (a.t < b.t ? -1 : 1); })
      .filter(function (x, i, a) { return a.findIndex(function (y) { return y.t === x.t; }) === i; }).slice(0, 6);
  }

  /* Karte eines Beispiels: Titelbild des Reels (Kürzel, Name, Hook) und die Geldquellen als Balken. */
  function card(c, name) {
    var R = root.VUReel, q = c.geldquellen && c.geldquellen.items ? c.geldquellen.items.slice().sort(function (a, b) { return b.anteil - a.anteil; }) : [];
    var bar = q.map(function (s, i) { return '<i class="rl-s' + Math.min(i, 3) + '" style="flex:' + s.anteil + '"></i>'; }).join("");
    var legend = q.slice(0, 3).map(function (s, i) {
      return '<li><span class="rl-dot rl-s' + i + '"></span>' + (R ? R.svg(s.icon, 16) : "") + esc(s.name) + " <b>" + s.anteil + " %</b></li>";
    }).join("");
    return '<a class="rl-card" href="' + href(c.ticker) + '">' +
      '<span class="rl-top"><span class="rl-tk">' + esc(c.ticker) + '</span><span class="rl-play" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5l11 7-11 7z"/></svg></span></span>' +
      '<span class="rl-kind">Reel</span><b class="rl-name">' + esc(name) + "</b>" +
      '<span class="rl-hook">' + mark(c.hook) + "</span>" +
      (q.length ? '<span class="rl-geld"><span class="rl-gl">Woher das Geld kommt' + (c.geldquellen.gj ? " · GJ " + esc(c.geldquellen.gj) : "") + '</span><span class="rl-bar">' + bar + '</span><ul>' + legend + "</ul></span>" : "") +
      '<span class="rl-go">Reel abspielen</span></a>';
  }

  function start(doc) {
    var names = {}, lauf = 0;
    Array.prototype.forEach.call(doc.querySelectorAll("#rl-cards .rl-card"), function (a, i) { names[BEISPIELE[i]] = a.querySelector("b").textContent; });
    function laden(p) { return fetch(p).then(function (r) { if (!r.ok) throw new Error("HTTP_" + r.status); return r.json(); }); }
    var index = null, namen = null;
    /* US-Aktien und Europa liegen in zwei Verzeichnissen; fehlt Europa, bleibt die Suche für US-Aktien. */
    var bereit = Promise.all([laden(BASE + "index.json"), laden(BASE + "europa/index.json").catch(function () { return {}; })]).then(function (ix) {
      index = Object.assign({}, ix[1].tickers, ix[0].tickers);
      doc.getElementById("rl-count").textContent = zahl(Object.keys(index).length) + " Aktien mit recherchiertem Reel";
    }).catch(function () {});
    function alleNamen() {
      if (!namen) namen = laden("/discover/data/search/GLOBAL.json").then(function (d) { return d.entries || []; }, function () { namen = null; return []; });
      return namen;
    }
    Promise.all(BEISPIELE.map(function (t) { return fetch(BASE + t + ".json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }))
      .then(function (list) {
        var ok = list.filter(Boolean);
        if (ok.length === BEISPIELE.length) doc.getElementById("rl-cards").innerHTML = ok.map(function (c) { return card(c, names[c.ticker] || c.ticker); }).join("");
      });
    doc.getElementById("rl-search").addEventListener("submit", function (e) {
      e.preventDefault();
      var q = doc.getElementById("rl-q").value.trim(), msg = doc.getElementById("rl-msg"), seq = ++lauf;
      if (!q) { msg.textContent = "Bitte ein Börsenkürzel oder einen Firmennamen eingeben, zum Beispiel MSFT."; return; }
      bereit.then(function () {
        if (seq !== lauf) return;
        /* Verzeichnis nicht ladbar: Kürzel wie bisher direkt öffnen. */
        var t = index ? finden(q, index) : kuerzel(q);
        if (t) { root.location.href = href(t); return; }
        if (!index) { msg.textContent = "Die Suche ist gerade nicht verfügbar. Bitte ein Börsenkürzel eingeben, zum Beispiel MSFT."; return; }
        msg.textContent = "Suche …";
        alleNamen().then(function (entries) {
          if (seq !== lauf) return;
          var hits = nachName(q, entries, index);
          if (hits.length === 1 || (hits.length && norm(hits[0].n) === norm(q))) { root.location.href = href(hits[0].t); return; }
          msg.innerHTML = hits.length
            ? "Meinst du " + hits.map(function (x) { return '<a href="' + href(x.t) + '">' + esc(x.n) + " (" + esc(x.t) + ")</a>"; }).join(", ") + "?"
            : "Zu „" + esc(q) + '“ gibt es noch kein Reel. <a href="/discover/#/suche">In allen Aktien suchen</a>';
        });
      });
    });
  }

  return { BEISPIELE: BEISPIELE, card: card, kuerzel: kuerzel, finden: finden, nachName: nachName, href: href, start: start };
});
