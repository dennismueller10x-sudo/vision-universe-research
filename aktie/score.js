/* Bilanz-Score: eigene Kachel und eigene Seite auf der Aktienseite (Owner 28.12.2026), Adresse /aktie/#/<T>/score.
   Oben das Ergebnis der Regel des Musterdepots (Rein, Beobachten, Raus) mit ihren zwei Teilen Bericht und Kurs, dann der Score auf der
   Skala, Score und Kurs übereinander mit den Aufnahmen und Abgaben der Regel, dann jeder Bericht zum Aufklappen: welche Themen den Score bewegt haben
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
  /** Ergebnis der Regel des Bilanz-Depots: Farbe, Wort, Satz und ihre zwei Teile. x.kurs: 1 zieht mit, 0 dazwischen, -1 zu schwach, fehlt = nicht bewertet. */
  function regel(x) {
    var s = now(x), k = x.kurs, dabei = !!(x.depot && !x.depot[1]);
    var b = s >= 80 ? 1 : s >= 50 ? 0 : -1, f = b < 0 || k === -1 ? "raus" : (b > 0 && k === 1) || dabei ? "rein" : "warten";
    var satz = f === "rein" ? (b > 0 && k === 1 ? "Der Bericht ist stark, und der Kurs zieht mit." : "Im Bilanz-Depot. Bericht und Kurs sind noch stark genug.")
      : f === "raus" ? (b < 0 && k === -1 ? "Bericht und Kurs sind zu schwach." : b < 0 ? "Der Bericht ist zu schwach." : b > 0 ? "Der Bericht ist stark, aber der Kurs ist zu schwach." : "Der Kurs ist zu schwach.")
      : b > 0 ? (k === 0 ? "Der Bericht ist stark. Der Kurs zieht noch nicht mit." : "Der Bericht ist stark. Der Kurs ist hier nicht bewertet.") : "Der Bericht liegt im Mittelfeld. Für Rein braucht er 80 Punkte.";
    return { dabei: dabei, farbe: f, wort: f === "rein" ? "Rein" : f === "raus" ? "Raus" : "Beobachten", satz: satz, bericht: b, kurs: k };
  }
  function abstand(s) { return s >= 80 ? (s === 80 ? "Genau an der Grenze zu Grün." : (s - 80) + (s === 81 ? " Punkt" : " Punkte") + " über der Grenze zu Grün.") : "Bis Grün " + (s === 79 ? "fehlt 1 Punkt." : "fehlen " + (80 - s) + " Punkte."); }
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
        fakten: F.map(function (k, q) { return [k, b[3][q]]; }).filter(function (f) { return FAKT[f[0]] && typeof f[1] === "number"; }), jahr: B.length > 1 && B.every(function (c, m) { return !m || Date.parse(c[0]) - Date.parse(B[m - 1][0]) > 250 * 864e5; }), kurs: von > 0 && bis > 0 ? bis / von - 1 : null, laufend: !B[n + 1],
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
      (z.fakten.length ? '<div class="bs-f"><h4>Im Bericht, gegen das Vorjahr</h4>' + z.fakten.map(function (f) { var a = FAKT[f[0]]; return "<div><span>" + (z.jahr && f[0] === "umsatz" ? "Umsatz im Jahr" : a[0]) + "</span><b>" + vorzeichen(Math.round(f[1] * 1000) / 10, 1, a[1] === "%" ? " %" : " Punkte") + "</b></div>"; }).join("") + "</div>" : "") +
      (z.kurs === null ? "" : '<div class="bs-k"><span>Kurs ' + (z.laufend ? "seit dem Bericht" : "bis zum nächsten Bericht") + "</span><b>" + vorzeichen(Math.round(z.kurs * 1000) / 10, 1, " %") + "</b></div>") + "</div></details>";
  }
  /** Letzter Schluss bis zum Tag. */
  function kursAm(k, d) { var r = null; for (var i = 0; i < k.length && k[i][0] <= d; i++) r = k[i][1]; return r; }
  /** Zeiten im Musterdepot, neueste zuerst, mit dem Kurs in dieser Zeit. Auch die Fehlgriffe. */
  function zeitenListe(x, kurse) {
    var l = x.zeiten || [], K = kurse && kurse.points || []; if (!l.length) return "";
    return '<section class="bs-ka"><h3>Was die Regel hier gemacht hat</h3><p class="bs-hint">Jede Zeit im Bilanz-Depot, auch die schlechten.</p><div class="bs-zt">' + l.slice().reverse().map(function (z) {
      var a = K.length && K[0][0] <= z[0] ? kursAm(K, z[0]) : null, b = K.length ? (z[1] ? kursAm(K, z[1]) : K[K.length - 1][1]) : null, v = a > 0 && b > 0 ? Math.round((b / a - 1) * 100) : null;
      return "<div><span>" + monat(z[0]) + " bis " + (z[1] ? monat(z[1]) : "heute") + "</span>" + (v === null ? "" : '<b class="' + (v >= 0 ? "p" : "m") + '">' + vorzeichen(v, 0, " %") + "</b>") + "</div>";
    }).join("") + '</div><p class="bs-kl">Kurs von der Aufnahme bis zur Abgabe, ohne Kosten und Dividenden. Bis Dezember 2026 zurückgerechnet. Forschung, nicht zertifiziert.</p></section>';
  }
  /** Zwei Bilder auf derselben Zeitachse: oben der Kurs (gleiche Höhe = gleiche Prozentveränderung), unten der Score. */
  function bild(x, kurse, jahre) {
    var n = x.score.length, i0 = jahre ? Math.max(0, n - jahre * 12 - 1) : 0, a = x.ab.split("-").map(Number), t0 = Date.UTC(a[0], a[1] - 1 + i0 + 1, 0), t1 = Date.UTC(a[0], a[1] - 1 + n, 0), W = 340, HK = 130, HS = 96;
    var K = (kurse && kurse.points || []).filter(function (p) { var t = Date.parse(p[0]); return t >= t0 && p[1] > 0; }), te = K.length ? Math.max(t1, Date.parse(K[K.length - 1][0])) : t1, X = function (t) { return ((t - t0) / Math.max(1, te - t0) * (W - 8) + 4).toFixed(1); }, mt = function (i) { return Date.UTC(a[0], a[1] - 1 + i + 1, 0); };
    var w = x.wenden.map(function (z) { return [index(x, z[0]), z[1]]; }).filter(function (z) { return z[0] >= i0 && x.score[z[0]] != null; }), Y = function (v) { return (4 + (100 - v) * (HS - 8) / 100).toFixed(1); }, d = "", auf = false;
    for (var i = i0; i < n; i++) { if (x.score[i] === null) { auf = false; continue; } d += (auf ? "L" : "M") + X(mt(i)) + " " + Y(x.score[i]); auf = true; }
    var tz = function (d) { return Date.parse(d); }, zt = (x.zeiten || []).reduce(function (l, z) { l.push([z[0], 1]); if (z[1]) l.push([z[1], -1]); return l; }, []).filter(function (z) { return tz(z[0]) >= t0 && tz(z[0]) <= te; });
    var lin = function (h) { return w.map(function (z) { return '<path class="v" d="M' + X(mt(z[0])) + " 0V" + h + '"/>'; }).join(""); }, oben = "";
    if (K.length > 10) {
      var lo = Math.min.apply(null, K.map(function (p) { return p[1]; })), hi = Math.max.apply(null, K.map(function (p) { return p[1]; })), YK = function (v) { return (6 + (Math.log(hi) - Math.log(v)) / Math.max(1e-9, Math.log(hi) - Math.log(lo)) * (HK - 12)).toFixed(1); };
      var drin = (x.zeiten || []).map(function (z) { var a = Math.max(t0, tz(z[0])), b = z[1] ? tz(z[1]) : te; return b > a ? '<rect class="dr" x="' + X(a) + '" y="0" width="' + (X(b) - X(a)).toFixed(1) + '" height="' + HK + '"/>' : ""; }).join("");
      oben = '<div class="bs-h"><b>Kurs</b><span>' + vorzeichen(Math.round((K[K.length - 1][1] / K[0][1] - 1) * 100), 0, " %") + ' in diesem Zeitraum</span></div><div class="bs-sw"><svg class="bs-kurs" viewBox="0 0 ' + W + " " + HK + '" preserveAspectRatio="none" role="img" aria-label="Kursverlauf">' + drin + '<path class="k" d="' + K.map(function (p, j) { return (j ? "L" : "M") + X(Date.parse(p[0])) + " " + YK(p[1]); }).join("") + '"/></svg>' +
        zt.map(function (z) { var v = kursAm(K, z[0]); return v ? '<i class="' + (z[1] > 0 ? "rein" : "raus") + '" style="left:' + (X(tz(z[0])) / W * 100).toFixed(1) + "%;top:" + (YK(v) / HK * 100).toFixed(1) + '%"></i>' : ""; }).join("") + "</div>" + (zt.length || drin ? '<div class="bs-lg"><span><i class="rein"></i>Rein</span><span><i class="raus"></i>Raus</span><span><u></u>im Musterdepot</span></div>' : "");
    }
    return oben + '<div class="bs-h"><b>Bilanz-Score</b><span>grün ab 80, rot unter 50</span></div><div class="bs-sw"><svg class="bs-score" viewBox="0 0 ' + W + " " + HS + '" preserveAspectRatio="none" role="img" aria-label="Verlauf des Bilanz-Scores"><rect class="zg" x="0" y="0" width="' + W + '" height="' + Y(80) + '"/><rect class="zw" x="0" y="' + Y(80) + '" width="' + W + '" height="' + (Y(50) - Y(80)).toFixed(1) + '"/><rect class="zr" x="0" y="' + Y(50) + '" width="' + W + '" height="' + (HS - Y(50)).toFixed(1) + '"/>' + lin(HS) + '<path class="s" d="' + d + '"/></svg>' +
      w.map(function (z) { return '<i class="' + (z[1] > 0 ? "auf" : "ab") + '" style="left:' + (X(mt(z[0])) / W * 100).toFixed(1) + "%;top:" + (Y(x.score[z[0]]) / HS * 100).toFixed(1) + '%"></i>'; }).join("") + '</div><div class="bs-x"><span>' + new Date(t0).getUTCFullYear() + "</span><span>" + new Date(te).getUTCFullYear() + '</span></div><div class="bs-lg"><span><i class="auf"></i>dreht nach oben</span><span><i class="ab"></i>dreht nach unten</span></div>';
  }
  /* Kachel auf der Aktienseite: volle Breite, Score groß, Verlauf rechts. */
  function tile(x) {
    var n = Math.min(61, x.score.length), s = x.score.slice(-n), d = "", auf = false;
    s.forEach(function (v, i) { if (v === null) { auf = false; return; } d += (auf ? "L" : "M") + (n > 1 ? 4 + i * 142 / (n - 1) : 75).toFixed(1) + " " + (6 + (100 - v) * .8).toFixed(1); auf = true; });
    var r = regel(x);
    return '<button type="button" class="bs-te k-tap bs-' + r.farbe + '" data-ak-score aria-haspopup="dialog"><span class="bs-tl"><b class="bs-th">Bilanz-Score</b><b class="bs-tz">' + now(x) + "<small>von 100</small></b><i>" + r.wort + '</i></span><svg aria-hidden="true" viewBox="0 0 150 92" fill="none"><path d="' + d + '" stroke="#101318" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg><em aria-hidden="true">›</em></button>';
  }
  function liste(Z, alle) {
    if (!Z.length) return "";
    return '<h3 class="bs-h3">Bericht für Bericht</h3><p class="bs-hint">Tippe auf einen Bericht. Rechts der Score danach und die Veränderung.</p>' + Z.slice(0, alle ? Z.length : ERST).map(function (z, i) { return eintrag(z, i === 0); }).join("") + (!alle && Z.length > ERST ? '<button type="button" class="bs-mehr" data-bs="alle">Alle ' + Z.length + " Berichte zeigen</button>" : "");
  }
  function haken(ok, titel, text) { return '<li class="' + (ok > 0 ? "ja" : ok < 0 ? "nein" : "offen") + '"><i aria-hidden="true">' + (ok > 0 ? "✓" : ok < 0 ? "✕" : "–") + "</i><span><b>" + titel + "</b>" + text + "</span></li>"; }
  function seite(x, name, verlauf, kurse, alle) {
    var l = x.wenden[x.wenden.length - 1], Z = zeilen(x, verlauf, kurse), lang = x.score.length > 66, s = now(x), r = regel(x), dep = Array.isArray(x.depot) ? x.depot : null;
    return '<div class="bs-stage"><div class="bs-oh"><h2>' + esc(name) + '</h2><button type="button" class="gb-zu" data-bs="zu" aria-label="Schließen">✕</button></div>' +
      '<section class="bs-hero bs-' + r.farbe + '"><span>Das sagt unsere Regel</span><b class="bs-wort">' + r.wort + "</b><p>" + r.satz + '</p><ul class="bs-hk">' +
        haken(r.bericht, "Bericht", s + " von 100 Punkten") + haken(r.kurs === undefined ? 0 : r.kurs === 0 && r.dabei ? 1 : r.kurs, "Kurs", r.kurs === 0 && r.dabei ? "noch stark genug" : r.kurs === 1 ? "zieht mit" : r.kurs === 0 ? "noch nicht stark genug" : r.kurs === -1 ? "zu schwach" : "nicht bewertet") + "</ul></section>" +
      '<a class="bs-md" href="/portfolios/#/bericht"><span>Zum Bilanz-Depot<b>' + (!dep ? "Diese Aktie war noch nicht dabei" : dep[1] ? "Nicht dabei, zuletzt bis " + monat(dep[1]) : "Dabei seit " + monat(dep[0])) + '</b></span><em aria-hidden="true">›</em></a>' +
      '<section class="bs-ka"><div class="bs-oh2"><h3>Bilanz-Score</h3><b class="bs-gr">' + s + '<small>von 100</small></b></div><div class="bs-sk" role="img" aria-label="' + s + ' von 100 Punkten, grün ab 80, gelb ab 50"><i class="r"></i><i class="w"></i><i class="g"></i><em style="left:' + s + '%"></em></div><div class="bs-skx"><span>0</span><span style="left:50%">50</span><span style="left:80%">80</span><span>100</span></div><p class="bs-ab"><b>' + abstand(s) + "</b> " + (l ? "Zuletzt nach " + (l[1] > 0 ? "oben" : "unten") + " gedreht im " + monat(l[0]) + "." : "Seit " + monat(x.ab) + " nicht deutlich gedreht.") + "</p></section>" +
      '<section class="bs-ka"><div class="bs-oh2"><h3>Kurs und Score</h3>' + (lang ? '<div class="bs-ch" role="group" aria-label="Zeitraum"><button type="button" data-bs-j="5" aria-pressed="true">5 Jahre</button><button type="button" data-bs-j="0" aria-pressed="false">Alles</button></div>' : "") + '</div><div class="bs-bild">' + bild(x, kurse, lang ? 5 : 0) + "</div></section>" +
      '<div class="bs-zl">' + zeitenListe(x, kurse) + "</div>" +
      '<section class="bs-ka bs-er"><h3>In drei Schritten</h3><video class="bs-vi" controls playsinline preload="none" poster="/assets/stories/score-v2.jpg" src="/assets/stories/score-v2.mp4" aria-label="Bilanz-Score kurz erklärt"></video><ol><li><b>Bericht lesen</b>Aus jedem neuen Geschäftsbericht wird eine Zahl von 0 bis 100: Wie stark wächst das Geschäft?</li><li><b>Kurs prüfen</b>Lief die Aktie in den letzten 3 und 6 Monaten besser als die Hälfte der großen US-Aktien?</li><li><b>Beides zusammen</b>Grün heißt: Score ab 80, und der Kurs zieht mit. Rot heißt: Score unter 50, oder der Kurs gehört zu den schwächsten 30 Prozent.</li></ol><p>Die Farbe beschreibt die Regel unseres Musterdepots. Kursprognose oder Empfehlung ist das nicht.</p>' +
        '<details><summary>Mehr zur Berechnung</summary><p>Der Score schätzt aus Geschäftsberichten und gemeldeten Zahlen, wie stark das Geschäft im nächsten Jahr wächst. Er ist der Platz unter den 1.000 meistgehandelten US-Aktien: 100 ist der höchste. Der Kurs zählt im Score nicht mit.</p><p>Für sich allein sagte der Score in der Vergangenheit kaum etwas über den Kurs. Erst Bericht und Kurs zusammen ergeben die Regel.</p><p>Das Bilanz-Depot wählt nur unter den 1.000 meistgehandelten US-Aktien. Bei kleineren Aktien zeigt die Farbe, was dieselbe Regel sagen würde.</p><p>Die Punkte je Thema sind gerechnet, nicht geschätzt: Jedes Thema wird einzeln auf den Stand vor dem Bericht zurückgesetzt. Weil sich auch andere Firmen verändern, ergeben sie zusammen nicht immer genau die ganze Veränderung.</p><p>Stand ' + esc(tag(x.stand)) + ", die Regel rechnet einmal im Monat.</p></details></section>" +
      '<section class="bs-li">' + (verlauf === undefined ? '<p class="bs-hint">Berichte werden geladen …</p>' : liste(Z, alle)) + "</section></div>";
  }
  var current = null;
  function isOpen() { return !!current; }
  function close(still) { if (current) current(still); }
  function open(ticker, x, name, opts) {
    var doc = root.document; if (!doc) return null; close(true);
    var prev = doc.activeElement, over = doc.documentElement.style.overflow, el = doc.createElement("div"), verlauf, kurse = null, jahre = x.score.length > 66 ? 5 : 0, alle = false;
    el.className = "bs-ov vsk"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Bilanz-Score " + name);
    el.innerHTML = seite(x, name, undefined, null);
    current = function (still) { current = null; el.remove(); doc.documentElement.style.overflow = over; if (prev && prev.isConnected && prev.focus) prev.focus({ preventScroll: true }); if (!still && opts && opts.onClose) opts.onClose(); };
    function neu() { el.querySelector(".bs-bild").innerHTML = bild(x, kurse, jahre); el.querySelector(".bs-zl").innerHTML = zeitenListe(x, kurse); }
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
  return { valid: valid, tile: tile, seite: seite, zeilen: zeilen, regel: regel, bild: bild, open: open, close: close, isOpen: isOpen, now: now };
});
