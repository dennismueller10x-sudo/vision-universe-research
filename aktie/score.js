/* Berichts-Score: eigene Kachel und eigene Seite auf der Aktienseite (Owner 28.12.2026), Adresse /aktie/#/<T>/score.
   Oben der Score, darunter Score und Kurs übereinander, dann jeder Bericht zum Aufklappen: welche Themen den Score bewegt haben
   und wie der Kurs bis zum nächsten Bericht lief. Daten: aktie/berichte-score/ (Verlauf je Monat) und aktie/berichte-verlauf/
   (Gründe je Bericht), beide vom Erzeuger products/aktie/producer/build-berichte-score.mjs. Der Kurs zählt im Score nicht mit. */
(function (root, factory) {
  "use strict";
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUBerichtsScore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";
  var MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"], ERST = 6;
  var THEMA = { umsatz: "Umsatz", gewinn: "Gewinn", marge: "Marge", cashflow: "Cashflow", auftraege: "Aufträge", lager: "Lager und Rechnungen", investition: "Investitionen", bilanz: "Bilanz und Aktienzahl", text: "Text im Bericht" };
  /* Werte aus dem Bericht: Bezeichnung und Art (Anteil gegen das Vorjahr oder Prozentpunkte). */
  var FAKT = { umsatz: ["Umsatz im Quartal", "%"], bruttoDelta: ["Bruttomarge", "p"], opDelta: ["Operative Marge", "p"], fcfDelta: ["Cashflow-Marge", "p"], aktienDelta: ["Zahl der Aktien", "%"], vorauszahlung: ["Vorauszahlungen von Kunden", "%"] };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function monat(s) { var p = String(s).split("-"); return MONATE[+p[1] - 1] + " " + p[0]; }
  function tag(s) { var p = String(s).split("-"); return +p[2] + "." + +p[1] + "." + p[0]; }
  function stand(s) { return s >= 80 ? "Oberstes Fünftel" : s >= 60 ? "Oberes Mittelfeld" : s >= 40 ? "Mittelfeld" : s >= 20 ? "Unteres Mittelfeld" : "Unterstes Fünftel"; }
  function valid(x) { return !!(x && /^\d{4}-\d\d$/.test(x.ab) && Array.isArray(x.score) && x.score.length && x.score.every(function (v) { return v === null || (v >= 0 && v <= 100); }) && x.score[x.score.length - 1] !== null && Array.isArray(x.wenden) && Array.isArray(x.neu)); }
  function now(x) { return x.score[x.score.length - 1]; }
  function index(x, m) { var a = x.ab.split("-"), p = m.split("-"); return (p[0] - a[0]) * 12 + (p[1] - a[1]); }
  function vorzeichen(v, st, e) { return (v > 0 ? "+" : v < 0 ? "−" : "±") + Math.abs(v).toFixed(st).replace(".", ",") + e; }
  /** Schluss am letzten Kurspunkt vor dem Tag; ohne Punkt null. */
  function kursVor(k, d) { var r = null; for (var i = 0; i < k.length && k[i][0] < d; i++) r = k[i][1]; return r; }
  /** Berichte neueste zuerst: Score davor und danach, Themen nach Wirkung, Werte, Kurs bis zum nächsten Bericht. */
  function zeilen(x, verlauf, kurse) {
    var B = (verlauf && verlauf.berichte || []).filter(function (b) { var i = index(x, b[1]); return i >= 0 && x.score[i] != null; }), F = verlauf && verlauf.fakten || [], K = kurse && kurse.points || [], ende = K.length ? K[K.length - 1] : null;
    return B.map(function (b, n) {
      var i = index(x, b[1]), v = null, j;
      for (j = i - 1; j >= Math.max(0, i - 3) && v === null; j--) v = x.score[j];
      var von = K.length && K[0][0] < b[0] ? kursVor(K, b[0]) : null, bis = B[n + 1] ? kursVor(K, B[n + 1][0]) : ende && ende[0] > b[0] ? ende[1] : null;
      return { eingereicht: b[0], monat: b[1], score: x.score[i], vorher: v, themen: Object.keys(b[2]).filter(function (k) { return THEMA[k]; }).map(function (k) { return [k, b[2][k]]; }).sort(function (a, c) { return Math.abs(c[1]) - Math.abs(a[1]); }),
        fakten: F.map(function (k, q) { return [k, b[3][q]]; }).filter(function (f) { return FAKT[f[0]] && typeof f[1] === "number"; }), kurs: von > 0 && bis > 0 ? bis / von - 1 : null, laufend: !B[n + 1],
        wende: x.wenden.reduce(function (r, w) { return w[0] === b[1] ? w[1] : r; }, 0) };
    }).reverse();
  }
  function satz(z) {
    var s = z.vorher === null ? 0 : z.score - z.vorher, gut = z.themen.filter(function (t) { return t[1] > 0; }).slice(0, 2), schlecht = z.themen.filter(function (t) { return t[1] < 0; }).slice(0, 2), f = function (l) { return l.map(function (t) { return THEMA[t[0]]; }).join(" und "); };
    if (!z.themen.length) return Math.abs(s) >= 3 ? "Kein einzelnes Thema war ausschlaggebend. Andere Firmen haben sich stärker verändert." : "Der Bericht hat am Score kaum etwas verändert.";
    return (gut.length ? "Nach oben zog: " + f(gut) + ". " : "") + (schlecht.length ? "Nach unten zog: " + f(schlecht) + "." : "");
  }
  function eintrag(z, offen) {
    var s = z.vorher === null ? null : z.score - z.vorher, mx = Math.max.apply(null, [12].concat(z.themen.map(function (t) { return Math.abs(t[1]); })));
    return '<details class="bs-b' + (z.wende ? " w" : "") + '"' + (offen ? " open" : "") + ' data-bs-b="' + esc(z.monat) + '"><summary><span class="bs-l"><b>' + esc(tag(z.eingereicht)) + "</b><i>" + (z.wende ? '<em class="bs-w">Score dreht nach ' + (z.wende > 0 ? "oben" : "unten") + "</em>" : z.themen.length ? z.themen.slice(0, 2).map(function (t) { return esc(THEMA[t[0]]) + " " + (t[1] > 0 ? "▲" : "▼"); }).join(" · ") : "kaum verändert") + '</i></span><span class="bs-r"><b>' + z.score + "</b><i>" + (s === null ? "" : s > 0 ? "▲ " + s : s < 0 ? "▼ " + -s : "gleich") + '</i></span></summary><div class="bs-d"><p>' + esc(satz(z)) + "</p>" +
      (z.themen.length ? '<div class="bs-t"><h4>Was den Score bewegt hat, in Punkten</h4>' + z.themen.map(function (t) { return '<div><span>' + esc(THEMA[t[0]]) + '</span><u class="' + (t[1] > 0 ? "p" : "m") + '"><i style="width:' + Math.round(Math.abs(t[1]) / mx * 50) + '%"></i></u><b>' + vorzeichen(t[1], 0, "") + "</b></div>"; }).join("") + "</div>" : "") +
      (z.fakten.length ? '<div class="bs-f"><h4>Im Bericht, gegen das Vorjahr</h4>' + z.fakten.map(function (f) { var a = FAKT[f[0]]; return "<div><span>" + a[0] + "</span><b>" + vorzeichen(Math.round(f[1] * 1000) / 10, 1, a[1] === "%" ? " %" : " Punkte") + "</b></div>"; }).join("") + "</div>" : "") +
      (z.kurs === null ? "" : '<div class="bs-k"><span>Kurs ' + (z.laufend ? "seit dem Bericht" : "bis zum nächsten Bericht") + "</span><b>" + vorzeichen(Math.round(z.kurs * 1000) / 10, 1, " %") + "</b></div>") + "</div></details>";
  }
  /** Zwei Bilder auf derselben Zeitachse: oben der Kurs (gleiche Höhe = gleiche Prozentveränderung), unten der Score. */
  function bild(x, kurse, jahre) {
    var n = x.score.length, i0 = jahre ? Math.max(0, n - jahre * 12 - 1) : 0, a = x.ab.split("-").map(Number), t0 = Date.UTC(a[0], a[1] - 1 + i0 + 1, 0), t1 = Date.UTC(a[0], a[1] - 1 + n, 0), W = 340, HK = 130, HS = 96;
    var K = (kurse && kurse.points || []).filter(function (p) { var t = Date.parse(p[0]); return t >= t0 && p[1] > 0; }), te = K.length ? Math.max(t1, Date.parse(K[K.length - 1][0])) : t1, X = function (t) { return ((t - t0) / Math.max(1, te - t0) * (W - 8) + 4).toFixed(1); }, mt = function (i) { return Date.UTC(a[0], a[1] - 1 + i + 1, 0); };
    var w = x.wenden.map(function (z) { return [index(x, z[0]), z[1]]; }).filter(function (z) { return z[0] >= i0 && x.score[z[0]] != null; }), Y = function (v) { return (4 + (100 - v) * (HS - 8) / 100).toFixed(1); }, d = "", auf = false;
    for (var i = i0; i < n; i++) { if (x.score[i] === null) { auf = false; continue; } d += (auf ? "L" : "M") + X(mt(i)) + " " + Y(x.score[i]); auf = true; }
    var lin = function (h) { return w.map(function (z) { return '<path class="v" d="M' + X(mt(z[0])) + " 0V" + h + '"/>'; }).join(""); }, oben = "";
    if (K.length > 10) {
      var lo = Math.min.apply(null, K.map(function (p) { return p[1]; })), hi = Math.max.apply(null, K.map(function (p) { return p[1]; })), YK = function (v) { return (6 + (Math.log(hi) - Math.log(v)) / Math.max(1e-9, Math.log(hi) - Math.log(lo)) * (HK - 12)).toFixed(1); };
      oben = '<div class="bs-h"><b>Kurs</b><span>' + vorzeichen(Math.round((K[K.length - 1][1] / K[0][1] - 1) * 100), 0, " %") + ' in diesem Zeitraum</span></div><svg class="bs-kurs" viewBox="0 0 ' + W + " " + HK + '" preserveAspectRatio="none" role="img" aria-label="Kursverlauf">' + lin(HK) + '<path class="k" d="' + K.map(function (p, j) { return (j ? "L" : "M") + X(Date.parse(p[0])) + " " + YK(p[1]); }).join("") + '"/></svg>';
    }
    return oben + '<div class="bs-h"><b>Berichts-Score</b><span>gestrichelt: 80</span></div><div class="bs-sw"><svg class="bs-score" viewBox="0 0 ' + W + " " + HS + '" preserveAspectRatio="none" role="img" aria-label="Verlauf des Berichts-Scores">' + lin(HS) + '<path class="g" d="M0 ' + Y(80) + "H" + W + '"/><path class="s" d="' + d + '"/></svg>' +
      w.map(function (z) { return '<i class="' + (z[1] > 0 ? "auf" : "ab") + '" style="left:' + (X(mt(z[0])) / W * 100).toFixed(1) + "%;top:" + (Y(x.score[z[0]]) / HS * 100).toFixed(1) + '%"></i>'; }).join("") + '</div><div class="bs-x"><span>' + new Date(t0).getUTCFullYear() + "</span><span>" + new Date(te).getUTCFullYear() + '</span></div><div class="bs-lg"><span><i class="auf"></i>dreht nach oben</span><span><i class="ab"></i>dreht nach unten</span></div>';
  }
  /* Kachel auf der Aktienseite: volle Breite, Score groß, Verlauf rechts. */
  function tile(x) {
    var n = Math.min(61, x.score.length), s = x.score.slice(-n), d = "", auf = false;
    s.forEach(function (v, i) { if (v === null) { auf = false; return; } d += (auf ? "L" : "M") + (n > 1 ? 4 + i * 142 / (n - 1) : 75).toFixed(1) + " " + (6 + (100 - v) * .8).toFixed(1); auf = true; });
    return '<button type="button" class="bs-te k-tap" data-ak-score aria-haspopup="dialog"><span class="bs-tl"><b class="bs-th">Berichts-Score</b><b class="bs-tz">' + now(x) + "<small>von 100</small></b><i>" + stand(now(x)) + '</i></span><svg aria-hidden="true" viewBox="0 0 150 92" fill="none"><path d="' + d + '" stroke="#101318" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg><em aria-hidden="true">›</em></button>';
  }
  function liste(Z, alle) {
    if (!Z.length) return "";
    return '<h3 class="bs-h3">Bericht für Bericht</h3><p class="bs-hint">Tippe auf einen Bericht. Rechts der Score danach und die Veränderung.</p>' + Z.slice(0, alle ? Z.length : ERST).map(function (z, i) { return eintrag(z, i === 0); }).join("") + (!alle && Z.length > ERST ? '<button type="button" class="bs-mehr" data-bs="alle">Alle ' + Z.length + " Berichte zeigen</button>" : "");
  }
  function seite(x, name, verlauf, kurse, alle) {
    var l = x.wenden[x.wenden.length - 1], Z = zeilen(x, verlauf, kurse), lang = x.score.length > 66;
    return '<div class="bs-stage"><div class="bs-oh"><h2>' + esc(name) + '</h2><button type="button" class="gb-zu" data-bs="zu" aria-label="Schließen">✕</button></div>' +
      '<section class="bs-hero"><span>Berichts-Score</span><b class="bs-gr">' + now(x) + "<small>von 100</small></b><h3>" + stand(now(x)) + "</h3><p>" + (l ? "Zuletzt nach " + (l[1] > 0 ? "oben" : "unten") + " gedreht im " + monat(l[0]) + "." : "Seit " + monat(x.ab) + " nicht deutlich gedreht.") + " Stand " + esc(tag(x.stand)) + ".</p></section>" +
      '<section class="bs-ka"><div class="bs-oh2"><h3>Score und Kurs</h3>' + (lang ? '<div class="bs-ch" role="group" aria-label="Zeitraum"><button type="button" data-bs-j="5" aria-pressed="true">5 Jahre</button><button type="button" data-bs-j="0" aria-pressed="false">Alles</button></div>' : "") + '</div><div class="bs-bild">' + bild(x, kurse, lang ? 5 : 0) + "</div></section>" +
      '<section class="bs-li">' + (verlauf === undefined ? '<p class="bs-hint">Berichte werden geladen …</p>' : liste(Z, alle)) + "</section>" +
      (Array.isArray(x.depot) ? '<a class="bs-md" href="/portfolios/#/bericht"><span>Musterdepot Bericht plus Kurs<b>' + (x.depot[1] ? "Nicht dabei, zuletzt bis " + monat(x.depot[1]) : "Dabei seit " + monat(x.depot[0])) + '</b></span><em aria-hidden="true">›</em></a>' : "") +
      '<section class="bs-ka bs-er"><h3>So entsteht der Score</h3><p>Er schätzt aus Geschäftsberichten und gemeldeten Zahlen, wie stark das Geschäft im nächsten Jahr wächst. Die Zahl ist der Platz unter den 1.000 meistgehandelten US-Aktien: 100 ist der höchste.</p><p><b>Der Kurs zählt nicht mit.</b> Für sich allein sagte der Score in der Vergangenheit kaum etwas über den Kurs. Eine Kursprognose oder Empfehlung ist das nicht.</p><p>Die Punkte je Thema sind gerechnet, nicht geschätzt: Jedes Thema wird einzeln auf den Stand vor dem Bericht zurückgesetzt. Weil sich auch andere Firmen verändern, ergeben sie zusammen nicht immer genau die ganze Veränderung.</p></section></div>';
  }
  var current = null;
  function isOpen() { return !!current; }
  function close(still) { if (current) current(still); }
  function open(ticker, x, name, opts) {
    var doc = root.document; if (!doc) return null; close(true);
    var prev = doc.activeElement, over = doc.documentElement.style.overflow, el = doc.createElement("div"), verlauf, kurse = null, jahre = x.score.length > 66 ? 5 : 0, alle = false;
    el.className = "bs-ov vsk"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Berichts-Score " + name);
    el.innerHTML = seite(x, name, undefined, null);
    current = function (still) { current = null; el.remove(); doc.documentElement.style.overflow = over; if (prev && prev.isConnected && prev.focus) prev.focus({ preventScroll: true }); if (!still && opts && opts.onClose) opts.onClose(); };
    function neu() { el.querySelector(".bs-bild").innerHTML = bild(x, kurse, jahre); }
    function reihe() { if (verlauf !== undefined) el.querySelector(".bs-li").innerHTML = liste(zeilen(x, verlauf, kurse), alle); }
    el.addEventListener("click", function (e) {
      if (e.target === el) return close();
      var b = e.target.closest("[data-bs],[data-bs-j]"); if (!b) return;
      if (b.getAttribute("data-bs") === "zu") return close();
      if (b.getAttribute("data-bs") === "alle") { alle = true; reihe(); var q = el.querySelectorAll(".bs-b")[ERST]; if (q) q.querySelector("summary").focus({ preventScroll: true }); return; }
      jahre = Number(b.getAttribute("data-bs-j")); Array.prototype.forEach.call(el.querySelectorAll("[data-bs-j]"), function (k) { k.setAttribute("aria-pressed", String(k === b)); }); neu();
    });
    el.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); return close(); }
      if (e.key !== "Tab") return;
      var f = Array.prototype.filter.call(el.querySelectorAll("button,a[href],summary"), function (k) { return k.offsetParent !== null; }), a = f[0], z = f[f.length - 1];
      if (e.shiftKey && doc.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && doc.activeElement === z) { e.preventDefault(); a.focus(); }
    });
    doc.body.appendChild(el); doc.documentElement.style.overflow = "hidden"; el.querySelector("[data-bs=zu]").focus({ preventScroll: true });
    var I = root.VUCore && root.VUCore.Identity;
    (I && opts && opts.getJSON ? opts.getJSON("/aktie/berichte-verlauf/" + I.shardKey(ticker) + ".json") : Promise.reject()).then(function (d) { return d && d.schema === "vu-berichte-verlauf-1" && d.firmen[ticker] ? { fakten: d.fakten, berichte: d.firmen[ticker] } : null; }, function () { return null; }).then(function (v) { verlauf = v; if (el.isConnected) reihe(); });
    if (opts && opts.kurse) opts.kurse.then(function (k) { kurse = k; if (el.isConnected && k) { neu(); reihe(); } }, function () {});
    return el;
  }
  return { valid: valid, tile: tile, seite: seite, zeilen: zeilen, bild: bild, open: open, close: close, isOpen: isOpen, now: now };
});
