/* =========================================================================
   „Wer hängt an wem?“ der Aktienseite (/aktie/#/<T>): Kunden, Lieferanten, Beteiligungen und gemeinsame Firmen.
   Daten: aktie/netz/<T>.json (Erzeuger products/aktie/producer/build-netz.mjs), Verzeichnis netz/index.json.
   Auf der Seite steht nur eine Karte (tile). Sie öffnet ein Fenster (open, Adresse #/<T>/netz) mit Netzbild und Listen; ein Tipp auf
   eine Firma zeigt den Beleg (Satz, wörtliches Zitat, Datum, Link), „›“ öffnet das Netz der anderen Firma im selben Fenster.
   Beschreibt nur, wertet nicht, empfiehlt nichts.
   UMD: globalThis.VUFirmennetz und module.exports (Tests: products/aktie/tests/netz.test.mjs).
   ========================================================================= */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUFirmennetz = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";
  var DIR = "/aktie/netz/", SCHEMA = "vu-firmennetz-1";
  /* zu = der Partner verdient an der Firma, ab = die Firma verdient am Partner, bet/geh = beteiligt an/gehalten von, gem = gemeinsame Firma. */
  var FARBE = { zu: "g", ab: "d", bet: "b", geh: "b", gem: "b" };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function date(iso) { var p = String(iso || "").split("-"); return p.length === 3 ? +p[2] + "." + +p[1] + "." + p[0] : "ohne Datum"; }
  function pct(v) { return String(v).replace(".", ","); }
  function basis(z) { return z.b === "Miete" ? "der Miete" : z.b === "Forderungen" ? "der Forderungen" : z.b === "Umsatz" ? "vom Umsatz" : z.b === "US-Umsatz" ? "vom US-Umsatz" : ""; }
  function valid(r, ticker) {
    return !!(r && r.schema === SCHEMA && r.ticker === ticker && r.name && Array.isArray(r.netz) && r.netz.length && r.netz.every(function (z) { return z.n && FARBE[z.g] && z.s && z.z && /^https:\/\//.test(z.u); }));
  }
  function firms(r) { var o = {}; r.netz.forEach(function (z) { o[z.n] = 1; }); return Object.keys(o).length; }
  function count(r) { var n = firms(r); return n + (n === 1 ? " Firma" : " Firmen"); }
  function top(r, own) { return r.netz.filter(function (z) { return z.p && z.b === "Umsatz" && !!z.m === own; })[0]; }
  function headline(r) {
    var o = top(r, false), s = top(r, true);
    if (r.netz.length > 16) return "<mark>" + firms(r) + "</mark> Firmen im Netz von " + esc(r.name);
    if (o && (!s || o.p >= s.p)) return esc(o.n) + " macht <mark>" + pct(o.p) + " %</mark> des Umsatzes mit " + esc(r.name) + ".";
    if (s) return esc(r.name) + " macht <mark>" + pct(s.p) + " %</mark> des Umsatzes mit " + esc(s.n) + ".";
    return esc(r.name) + ": <mark>" + r.netz.length + "</mark> belegte Verbindung" + (r.netz.length === 1 ? "" : "en");
  }
  /** Netzbild: oben, wer an der Firma verdient; Mitte Beteiligungen; unten, woran die Firma verdient. */
  function picture(r) {
    var W = 360, cx = 180, P = [], L = r.netz.map(function (z, i) { return { z: z, i: i }; });
    var part = function (f) { return L.filter(function (x) { return FARBE[x.z.g] === f; }); };
    var g = part("g"), d = part("d"), b = part("b").slice(0, 12);
    g = g.slice(0, d.length < 10 ? 25 : 20); d = d.slice(0, d.length > 20 && g.length < 10 ? 25 : 20);
    function rows(A, y0, s) { for (var i = 0; i < A.length; i += 5) { var R = A.slice(i, i + 5), w = R.length * 70 - 6; R.forEach(function (x, j) { P.push([x, cx - w / 2 + 32 + j * 70, y0 + s * (i / 5) * 42]); }); } }
    var rg = Math.ceil(g.length / 5), rd = Math.ceil(d.length / 5), t = g.length ? 30 + (rg - 1) * 42 : -28, hs = Math.max(40, Math.ceil(b.length / 4) * 40), mc = Math.max(56, t + 58 + hs / 2);
    rows(g, t, -1);
    b.forEach(function (x, i) { P.push([x, [33, 98, 262, 327][b.length < 3 ? 1 + i % 2 : i % 4], mc - hs / 2 + 20 + (i >> 2) * 40]); });
    var y1 = mc + hs / 2 + 58, h = d.length ? y1 + (rd - 1) * 42 + 24 : mc + Math.max(56, hs / 2 + 16), l = "", n = "";
    rows(d, y1, 1);
    var tot = P.length;
    P.forEach(function (q) {
      var z = q[0].z, x = q[1], y = q[2], c = FARBE[z.g];
      l += '<path d="M' + cx + " " + mc + " Q" + x + " " + (c === "b" ? y : mc + (y - mc) * 0.45) + " " + x + " " + y + '" class="' + c + '"' + (z.v ? ' stroke-dasharray="2 5"' : "") + "/>";
      n += '<g class="nw-kn ' + c + '" data-nw-i="' + q[0].i + '" tabindex="0" role="button" aria-label="' + esc(z.n) + '"><rect x="' + (x - 34) + '" y="' + (y - 20) + '" width="68" height="40" fill="transparent"/><rect class="c" x="' + (x - 30.5) + '" y="' + (y - 16) + '" width="61" height="32" rx="16"/><text x="' + x + '" y="' + (y + 3.6) + '">' + esc(z.k || z.n) + "</text></g>";
    });
    var mt = r.name.length < 10 ? r.name : r.kurz || r.ticker;
    return '<svg viewBox="0 0 ' + W + " " + h + '" role="group" aria-label="Netz um ' + esc(r.name) + '">' + l + '<circle class="m" cx="' + cx + '" cy="' + mc + '" r="44"/><text class="mt" x="' + cx + '" y="' + (mc + 5) + '" style="font-size:' + (mt.length > 7 ? 14 : 18) + 'px">' + esc(mt) + "</text>" + n + "</svg>" + (L.length > tot ? '<p class="nw-hi">' + tot + " Verbindungen im Bild, alle " + L.length + " in der Liste.</p>" : "");
  }
  function row(z, i) {
    return '<li class="' + FARBE[z.g] + '"><button type="button" data-nw-i="' + i + '"><span class="na">' + esc(z.n) + '</span><span class="wa">' + (z.p ? "<b>" + pct(z.p) + " %</b> " + basis(z) + (z.j && z.j < 2025 ? " " + z.j : "") : z.v ? "angekündigt" : "Beleg ansehen") + "</span>" + (z.p ? '<i aria-hidden="true"><u style="width:' + Math.min(100, z.p) + '%"></u></i>' : "") + "</button>" +
      (z.t ? '<button type="button" class="wt" data-nw-t="' + esc(z.t) + '" aria-label="Netz von ' + esc(z.n) + ' öffnen">›</button>' : '<span class="wt"></span>') + "</li>";
  }
  function group(r, g, title, sub) {
    var v = [];
    r.netz.forEach(function (z, i) { if (z.g === g) v.push(row(z, i)); });
    if (!v.length) return "";
    return "<section><h3>" + title + "<span>" + v.length + '</span></h3><p class="nw-un">' + sub + "</p><ul>" + v.slice(0, 5).join("") + "</ul>" + (v.length > 5 ? "<details><summary>Alle " + v.length + " zeigen</summary><ul>" + v.slice(5).join("") + "</ul></details>" : "") + "</section>";
  }
  function body(r) {
    var n = esc(r.name), b = r.netz.some(function (z) { return FARBE[z.g] === "b"; }), share = "Gekaufte Aktien, zugesagtes Geld oder Rechte auf Aktien.";
    return '<h2 class="nw-h">' + headline(r) + '</h2><div class="nw-nz">' + picture(r) + '<div class="nw-le"><span class="g">Verdient an ' + n + '</span><span class="d">' + n + " verdient daran</span>" + (b ? '<span class="b">Beteiligung oder gemeinsame Firma</span>' : "") + "</div></div>" +
      group(r, "zu", "Wer an " + n + " verdient", "Diese Firmen verkaufen an " + n + " oder liefern zu. Prozent = Anteil am Geschäft der jeweiligen Firma.") +
      group(r, "ab", "Woran " + n + " verdient", "Diese Firmen kaufen oder mieten bei " + n + ".") +
      group(r, "bet", "Woran " + n + " beteiligt ist", share) + group(r, "geh", "Wer an " + n + " beteiligt ist", share) +
      group(r, "gem", "Gemeinsame Firmen", n + " und diese Partner besitzen zusammen ein Unternehmen.") +
      '<p class="nw-hin">Aus US-Jahresberichten, Pressemitteilungen, SEC-Meldungen und Presse, mit KI ausgewertet. Die Zitate sind wörtlich. Nicht vollständig: Viele Firmen nennen ihre Kunden nicht beim Namen. Keine Empfehlung.</p>';
  }
  function proof(r, z) {
    var n = r.name, t = z.g === "gem" ? n + " + " + z.n : z.g === "zu" || z.g === "geh" ? z.n + " → " + n : n + " → " + z.n;
    return '<div class="nw-bk"><div><span class="k-eb">' + { zu: "Verkauft oder liefert", ab: "Verkauft oder liefert", bet: "Beteiligung", geh: "Beteiligung", gem: "Gemeinsame Firma" }[z.g] + (z.v ? " · angekündigt" : "") + "</span><h3>" + esc(t) + '</h3></div><button type="button" class="nw-zu" data-nw="beleg-zu" aria-label="Beleg schließen">✕</button></div>' +
      (z.p ? '<div class="nw-gz">' + pct(z.p) + "<small>% " + basis(z) + (z.j ? " · " + z.j : "") + "</small></div>" : "") + "<p>" + esc(z.s) + '</p><div class="nw-pa"><div class="nw-ph"><span>' + (z.q ? esc(z.q) : "Bericht von " + esc(z.w)) + "</span><span>" + date(z.d) + '</span></div><blockquote lang="en"><mark>' + esc(z.z) + '</mark></blockquote><a href="' + esc(z.u) + '" target="_blank" rel="noopener">' + (z.q ? "Quelle öffnen" : "Jahresbericht öffnen, SEC") + "</a></div>" +
      (z.t ? '<button type="button" class="k-btn nw-go" data-nw-t="' + esc(z.t) + '">Netz von ' + esc(z.n) + " öffnen</button>" : "");
  }
  /** Karte auf der Aktienseite: Zahl der Firmen, bis zu fünf Namen, kein Bild. */
  /** Bildkachel auf der Aktienseite: gezeichnetes Netz mit dem Kürzel in der Mitte (Schmuck, keine Daten), Name und Zahl der Firmen. */
  function tile(r) {
    var P = [[22, 24, 9, "g"], [56, 12, 6, "g"], [98, 14, 8, "g"], [128, 34, 6, "g"], [14, 64, 6, "b"], [134, 72, 8, "b"], [30, 96, 8, "d"], [66, 102, 6, "d"], [106, 98, 9, "d"]], t = String(r.ticker);
    return '<button type="button" class="nw-te k-tap" data-ak-netz aria-haspopup="dialog"><svg aria-hidden="true" viewBox="0 0 146 112" fill="none">' +
      P.map(function (p) { return '<path class="' + p[3] + '" d="M74 57L' + p[0] + " " + p[1] + '"/>'; }).join("") + P.map(function (p) { return '<circle class="' + p[3] + '" cx="' + p[0] + '" cy="' + p[1] + '" r="' + p[2] + '"/>'; }).join("") +
      '<circle class="m" cx="74" cy="57" r="19"/><text x="74" y="61" text-anchor="middle" font-size="' + (t.length > 5 ? 7 : t.length > 4 ? 8.5 : 10.5) + '" font-weight="900">' + esc(t) + '</text></svg><span class="hs-f"><span><b>Firmennetz</b><i>' + count(r) + '</i></span><em aria-hidden="true">›</em></span></button>';
  }
  var current = null;
  function isOpen() { return !!current; }
  /** Fenster schließen; still = ohne onClose (die Seite hat den Verlauf schon selbst zurückgesetzt). */
  function close(still) { if (current) current(still); }
  function open(r, opts) {
    var doc = root.document;
    if (!doc) return null;
    close(true);
    var prev = doc.activeElement, over = doc.documentElement.style.overflow, el = doc.createElement("div"), way = [], now = r, from = null, getJSON = opts && opts.getJSON;
    el.className = "nw-ov vsk"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Firmennetz " + r.name);
    el.innerHTML = '<div class="nw-stage"><div class="nw-oh"><button type="button" class="nw-zr" data-nw="zurueck" hidden></button><span class="k-eb">Wer hängt an wem?</span><button type="button" class="nw-zu" data-nw="zu" aria-label="Schließen">✕</button></div><div class="nw-in"></div></div><div class="nw-bl" hidden><div class="nw-bx" role="dialog" aria-modal="true" aria-label="Beleg"></div></div>';
    var box = el.querySelector(".nw-in"), veil = el.querySelector(".nw-bl"), sheet = el.querySelector(".nw-bx"), back = el.querySelector(".nw-zr"), stage = el.querySelector(".nw-stage");
    function paint() { box.innerHTML = body(now) + (now === r ? "" : '<a class="k-btn nw-go" href="/aktie/#/' + encodeURIComponent(now.ticker) + '">Zur Aktie von ' + esc(now.name) + "</a>"); back.hidden = !way.length; back.nextElementSibling.hidden = !!way.length; if (way.length) back.textContent = "‹ " + way[way.length - 1].name; el.scrollTop = 0; }
    function hide() { if (veil.hidden) return; veil.hidden = true; stage.inert = false; if (from && from.isConnected) from.focus({ preventScroll: true }); }
    function show(z, node) { from = node; sheet.innerHTML = proof(now, z); veil.hidden = false; stage.inert = true; sheet.scrollTop = 0; sheet.querySelector(".nw-zu").focus({ preventScroll: true }); }
    function go(t) { if (!getJSON) return; load(t, getJSON).then(function (x) { if (!x || !el.isConnected) return; hide(); way.push(now); now = x; paint(); el.querySelector(".nw-oh .nw-zu").focus({ preventScroll: true }); }); }
    current = function (still) {
      current = null; el.remove(); doc.documentElement.style.overflow = over;
      if (prev && prev.isConnected && prev.focus) prev.focus({ preventScroll: true });
      if (!still && opts && opts.onClose) opts.onClose();
    };
    el.addEventListener("click", function (e) {
      if (e.target === el) return close();
      if (e.target === veil) return hide();
      var b = e.target.closest("[data-nw],[data-nw-i],[data-nw-t]"), w = b && b.getAttribute("data-nw");
      if (!b) return;
      if (w === "zu") return close();
      if (w === "beleg-zu") return hide();
      if (w === "zurueck") { now = way.pop(); paint(); return el.querySelector(".nw-oh .nw-zu").focus({ preventScroll: true }); }
      if (b.hasAttribute("data-nw-t")) return go(b.getAttribute("data-nw-t"));
      show(now.netz[+b.getAttribute("data-nw-i")], b);
    });
    el.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); return veil.hidden ? close() : hide(); }
      if ((e.key === "Enter" || e.key === " ") && e.target.matches(".nw-kn")) { e.preventDefault(); return show(now.netz[+e.target.getAttribute("data-nw-i")], e.target); }
      if (e.key !== "Tab") return;
      var f = Array.prototype.filter.call((veil.hidden ? stage : sheet).querySelectorAll("button,a[href],summary,[tabindex]"), function (x) { return x.getClientRects().length > 0; }), a = f[0], z = f[f.length - 1];
      if (e.shiftKey && doc.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && doc.activeElement === z) { e.preventDefault(); a.focus(); }
    });
    doc.body.appendChild(el); doc.documentElement.style.overflow = "hidden"; paint();
    el.querySelector(".nw-oh .nw-zu").focus({ preventScroll: true });
    return el;
  }
  function load(ticker, getJSON) {
    return getJSON(DIR + "index.json").then(function (ix) {
      return ix && ix.schema === SCHEMA && Array.isArray(ix.ticker) && ix.ticker.indexOf(ticker) >= 0 ? getJSON(DIR + encodeURIComponent(ticker) + ".json") : null;
    }).then(function (r) { return valid(r, ticker) ? r : null; }, function () { return null; });
  }
  return { SCHEMA: SCHEMA, valid: valid, tile: tile, body: body, proof: proof, headline: headline, picture: picture, open: open, close: close, isOpen: isOpen, load: load };
});
