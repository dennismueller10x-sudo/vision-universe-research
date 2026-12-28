/* =========================================================================
   „Aus dem Geschäftsbericht“ der Aktienseite (/aktie/#/<T>, Owner 27.12.2026).
   Daten: aktie/berichte/<T>.json (Erzeuger products/aktie/producer/build-berichte.mjs), Verzeichnis berichte/index.json.
   Auf der Seite steht nur eine Bildkachel (tile). Sie öffnet ein Fenster (open, Adresse #/<T>/bericht) mit
   Karten zum Wischen: Zusammenfassung, dann ein Punkt je Karte (Balken nur bei geprüften Vergleichszahlen); „Im Original lesen“
   dreht die Karte auf das wörtliche Zitat mit Link zum Bericht bei der SEC. Beschreibt nur, wertet nicht, empfiehlt nichts.
   UMD: globalThis.VUGeschaeftsbericht und module.exports (Tests: products/aktie/tests/berichte.test.mjs).
   ========================================================================= */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUGeschaeftsbericht = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";
  var DIR = "/aktie/berichte/", SCHEMA = "vu-geschaeftsbericht-1";
  var BEREICH = { finanzlage: "Finanzlage", kunde: "Kunden", lieferant: "Lieferanten", wettbewerber: "Wettbewerb", risiko_neu: "Risiken", risiko_weg: "Risiko entfallen", gewinnqualitaet: "Gewinn und Marge", klage: "Rechtsstreit", ankuendigung: "Vorhaben", abhaengigkeit: "Abhängigkeit", zeitstrahl: "Führung und Kontrolle" };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function date(iso) { var p = String(iso || "").split("-"); return p.length === 3 ? +p[2] + "." + +p[1] + "." + p[0] : ""; }
  /** Zahl eines Anzeigewerts („1.234,5 Mio. $“). */
  function num(s) { var m = /\d[\d.]*(?:,\d+)?/.exec(String(s || "")); return m ? Number(m[0].replace(/\./g, "").replace(",", ".")) : NaN; }

  /** Große Zahl der Karte: neuester Balkenwert, sonst die einzige Zahl der Überschrift, wenn sie eine Einheit trägt. */
  function hero(p) {
    if (p.balken) return p.balken.werte[p.balken.werte.length - 1][1];
    var t = String(p.titel), m = /(\d+(?:\.\d{3})*(?:,\d+)?)\s*(Mrd\.|Mio\.)?\s*(Dollar|Prozent|%|\$)/.exec(t);
    if (!m || (t.match(/\d+(?:[.,]\d+)*/g) || []).length !== 1) return "";
    return [m[1], m[2], m[3] === "Dollar" ? "$" : m[3] === "Prozent" ? "%" : m[3]].filter(Boolean).join(" ");
  }
  function number(z) {
    if (!z) return "";
    var m = /^((?:rund )?[\d.,]+)\s*(.*)$/.exec(z), n = m ? m[1].replace("rund ", "") : z, u = m ? m[2] : "", l = n.length;
    return '<span class="gb-za' + (l > 7 ? " s4" : l > 6 ? " s3" : l > 5 ? " s2" : "") + (u.length > 6 ? " lang" : "") + '">' + esc(n) + "<small>" + esc(u) + "</small></span>";
  }
  function bars(b) {
    if (!b) return "";
    var max = Math.max.apply(null, b.werte.map(function (w) { return num(w[1]); }));
    if (!(max > 0)) return "";
    return '<div class="gb-was">' + esc(b.was) + '</div><div class="gb-bal">' + b.werte.map(function (w, i) {
      return "<div" + (i === b.werte.length - 1 ? ' class="j"' : "") + "><span>" + esc(w[0]) + '</span><i aria-hidden="true"><u style="width:' + (num(w[1]) / max * 100).toFixed(1) + '%"></u></i><b>' + esc(w[1]) + "</b></div>";
    }).join("") + "</div>";
  }
  function paper(p, r, name) {
    return (p.zitate || []).map(function (q) {
      var d = r.berichte[q[0]];
      return '<div class="gb-pa"><div class="gb-ph"><span>' + esc(name) + "</span><span>Form " + esc(d.form) + '</span></div><s style="width:96%"></s><s style="width:78%"></s><blockquote lang="en"><mark>' + esc(q[1]) + '</mark></blockquote><s style="width:92%"></s><s style="width:54%"></s><a href="' + esc(d.url) + '" target="_blank" rel="noopener">' + (d.form === "10-Q" ? "Quartalsbericht" : "Jahresbericht") + " vom " + esc(date(d.eingereicht)) + ", SEC</a></div>";
    }).join("");
  }
  function reportName(r) { return String(r.stand).split(" · ")[0]; }
  function valid(r, ticker) {
    return !!(r && r.schema === SCHEMA && r.ticker === ticker && r.kurz && Array.isArray(r.punkte) && r.punkte.length && r.berichte && r.punkte.every(function (p) {
      return p.titel && p.text && (p.zitate || []).every(function (q) { var d = r.berichte[q[0]]; return d && /^https:\/\/www\.sec\.gov\//.test(d.url); });
    }));
  }
  /** Bildkachel auf der Aktienseite: aufgeschlagenes Buch, Name und Zahl der Punkte. Das Bild ist für jede Firma gleich und wertet nicht. */
  var BUCH = '<svg aria-hidden="true" viewBox="0 0 146 112" fill="none"><path d="M73 28C60 16 40 14 20 17v68c20-3 40-1 53 10z" fill="#fff"/><path d="M73 28c13-12 33-14 53-11v68c-20-3-40-1-53 10z" fill="#c8f531"/><path d="M32 34c10-1 20 1 29 6M32 48c10-1 20 1 29 6M32 62c10-1 20 1 29 6" stroke="#b9bdc3" stroke-width="4.5" stroke-linecap="round"/><path d="M88 66V52M101 63V37M114 62V46" stroke="#101318" stroke-width="7" stroke-linecap="round"/></svg>';
  /** Berichts-Score (aktie/berichte-score/, Erzeuger build-berichte-score.mjs): schätzt das Geschäft, nicht den Kurs. */
  var MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  function monat(s) { var p = String(s).split("-"); return MONATE[+p[1] - 1] + " " + p[0]; }
  function stand(s) { return s >= 80 ? "Oberstes Fünftel" : s >= 60 ? "Oberes Mittelfeld" : s >= 40 ? "Mittelfeld" : s >= 20 ? "Unteres Mittelfeld" : "Unterstes Fünftel"; }
  function validScore(x) { return !!(x && /^\d{4}-\d\d$/.test(x.ab) && Array.isArray(x.score) && x.score.length && x.score.every(function (v) { return v === null || (v >= 0 && v <= 100); }) && x.score[x.score.length - 1] !== null && Array.isArray(x.wenden) && Array.isArray(x.neu)); }
  function nowOf(x) { return x.score[x.score.length - 1]; }
  function scoreCard(x) {
    var n = x.score.length, W = 300, H = 104, X = function (i) { return n > 1 ? 6 + i * (W - 12) / (n - 1) : W / 2; }, Y = function (v) { return 6 + (100 - v) * (H - 12) / 100; }, a = x.ab.split("-"), d = "", offen = false, letzte = x.wenden[x.wenden.length - 1];
    x.score.forEach(function (v, i) { if (v === null) { offen = false; return; } d += (offen ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); offen = true; });
    var punkte = x.wenden.map(function (w) { var p = w[0].split("-"), i = (p[0] - a[0]) * 12 + (p[1] - a[1]); return x.score[i] == null ? "" : '<circle class="' + (w[1] > 0 ? "auf" : "ab") + '" cx="' + X(i).toFixed(1) + '" cy="' + Y(x.score[i]).toFixed(1) + '" r="5"/>'; }).join("");
    return '<section class="gb-ka gr" aria-label="Berichts-Score"><div class="gb-in"><div class="gb-ke">Berichts-Score</div><span class="gb-za">' + nowOf(x) + "<small>von 100</small></span><h3>" + stand(nowOf(x)) + "</h3>" +
      (n > 5 ? '<svg class="gb-sc" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Verlauf des Scores seit ' + monat(x.ab) + '"><path class="gr80" d="M0 ' + Y(80) + "H" + W + '"/><path d="' + d + '"/>' + punkte + '</svg><div class="gb-sx"><span>' + a[0] + "</span><span>" + esc(date(x.stand)) + "</span></div>" : "") +
      '<p class="gb-sw">' + (letzte ? "Zuletzt gedreht: <b>nach " + (letzte[1] > 0 ? "oben" : "unten") + "</b> im " + monat(letzte[0]) + "." : "Seit " + monat(x.ab) + " nicht deutlich gedreht.") + "</p>" +
      (x.neu.length ? '<div class="gb-was">Was sich in einem Jahr verändert hat (Platz 0 bis 100)</div><div class="gb-sv">' + x.neu.map(function (z) { return "<div><span>" + esc(z[0]) + "</span><b>" + (z[2] > z[1] ? "▲" : "▼") + " " + Number(z[1]) + " → " + Number(z[2]) + "</b></div>"; }).join("") + "</div>" : "") +
      '<p class="gb-si">Platz unter den 1.000 meistgehandelten US-Aktien, 100 ist der höchste. Schätzt aus Berichten und Zahlen das Wachstum im nächsten Jahr. Der Kurs zählt nicht mit, eine Kursprognose oder Empfehlung ist das nicht.</p></div></section>';
  }
  function tile(r) {
    return '<button type="button" class="gb-te k-tap" data-ak-bericht aria-haspopup="dialog">' + BUCH + '<span class="hs-f"><span><b>Bericht</b><i>' + (r.score ? "Score " + nowOf(r.score) + " · " : "") + r.punkte.length + (r.punkte.length === 1 ? " Punkt" : " Punkte") + '</i></span><em aria-hidden="true">›</em></span></button>';
  }
  function deck(r, name) {
    var n = r.punkte.length, l = r.kurz.length;
    return '<section class="gb-ka du" aria-label="Zusammenfassung"><div class="gb-in"><div class="gb-ke">Zusammenfassung</div><p class="gb-gk' + (l > 340 ? " s3" : l > 250 ? " s2" : "") + '">' + esc(r.kurz) + '</p><div class="gb-fu" aria-hidden="true">Wischen<b>›</b></div></div></section>' + (r.score ? scoreCard(r.score) : "") +
      r.punkte.map(function (p, i) {
        var z = hero(p), nr = "<span>" + (i + 1) + "/" + n + "</span>";
        return '<section class="gb-ka ' + ["li", "du", "gr"][i % 3] + '" aria-label="Punkt ' + (i + 1) + " von " + n + '"><div class="gb-in"><div class="gb-ke">' + esc(BEREICH[p.bereich] || "Bericht") + nr + "</div>" + number(z) + "<h3" + (z ? "" : ' class="xl"') + ">" + esc(p.titel) + "</h3>" + bars(p.balken) + "<p>" + esc(p.text) + '</p><button type="button" class="gb-or" data-gb="dreh">Im Original lesen</button></div>' +
          '<div class="gb-in" hidden><div class="gb-ke">Original' + nr + '</div><div class="gb-ps" tabindex="0" role="group" aria-label="Originalzitate">' + paper(p, r, name) + '</div><button type="button" class="gb-or" data-gb="dreh">Zurück</button></div></section>';
      }).join("");
  }
  function dialog(r, name) {
    return '<div class="gb-stage"><div class="gb-oh"><div><h2>' + esc(name) + "</h2><span>" + esc(reportName(r)) + '</span></div><button type="button" class="gb-zu" data-gb="zu" aria-label="Schließen">✕</button></div>' +
      '<div class="gb-pg" aria-hidden="true">' + "<i></i>".repeat(r.punkte.length + (r.score ? 2 : 1)) + '</div><div class="gb-de" tabindex="0" role="group" aria-label="Karten">' + deck(r, name) + "</div>" +
      '<div class="gb-nv"><button type="button" data-gb="-1" aria-label="Vorherige Karte">‹</button><button type="button" data-gb="1" aria-label="Nächste Karte">›</button></div>' +
      '<p class="gb-hin">Mit KI zusammengefasst und übersetzt aus den Berichten der Firma an die US-Börsenaufsicht SEC. Die Zitate sind wörtlich. Keine Empfehlung.</p></div>';
  }
  var current = null;
  function isOpen() { return !!current; }
  /** Fenster schließen; still = ohne onClose (die Seite hat den Verlauf schon selbst zurückgesetzt). */
  function close(still) { if (current) current(still); }
  function open(r, name, opts) {
    var doc = root.document;
    if (!doc) return null;
    close(true);
    var prev = doc.activeElement, over = doc.documentElement.style.overflow, el = doc.createElement("div"), calm = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.className = "gb-ov vsk"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Geschäftsbericht " + name);
    el.innerHTML = dialog(r, name);
    var de = el.querySelector(".gb-de"), marks = el.querySelectorAll(".gb-pg i"), arrows = el.querySelectorAll(".gb-nv button");
    function at() { var m = de.scrollLeft + de.clientWidth / 2, a = 0; Array.prototype.forEach.call(de.children, function (c, i) { if (c.offsetLeft - de.offsetLeft <= m) a = i; }); return a; }
    function paint() { var a = at(); Array.prototype.forEach.call(marks, function (x, i) { x.className = i <= a ? "an" : ""; }); arrows[0].disabled = a === 0; arrows[1].disabled = a === marks.length - 1; }
    function go(i) { var c = de.children[Math.max(0, Math.min(de.children.length - 1, i))]; de.scrollTo({ left: c.offsetLeft - de.offsetLeft - (de.clientWidth - c.clientWidth) / 2, behavior: calm ? "auto" : "smooth" }); }
    de.addEventListener("scroll", paint, { passive: true });
    current = function (still) {
      current = null; el.remove(); doc.documentElement.style.overflow = over;
      if (prev && prev.isConnected && prev.focus) prev.focus({ preventScroll: true });
      if (!still && opts && opts.onClose) opts.onClose();
    };
    el.addEventListener("click", function (e) {
      if (e.target === el) return close();
      var b = e.target.closest("[data-gb]"), w = b && b.getAttribute("data-gb");
      if (!b) return;
      if (w === "zu") return close();
      if (w !== "dreh") return go(at() + Number(w));
      var sides = b.closest(".gb-ka").children;
      Array.prototype.forEach.call(sides, function (x) { x.hidden = !x.hidden; });
      (sides[0].hidden ? sides[1] : sides[0]).querySelector(".gb-or").focus({ preventScroll: true });
    });
    el.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); return close(); }
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); return go(at() + (e.key === "ArrowRight" ? 1 : -1)); }
      if (e.key !== "Tab") return;
      var f = Array.prototype.filter.call(el.querySelectorAll("button,a[href],[tabindex]"), function (x) { return !x.disabled && x.offsetParent !== null; }), a = f[0], z = f[f.length - 1];
      if (e.shiftKey && doc.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && doc.activeElement === z) { e.preventDefault(); a.focus(); }
    });
    doc.body.appendChild(el); doc.documentElement.style.overflow = "hidden"; paint();
    el.querySelector(".gb-zu").focus({ preventScroll: true });
    return el;
  }
  function load(ticker, getJSON) {
    return getJSON(DIR + "index.json").then(function (ix) {
      return ix && ix.schema === SCHEMA && Array.isArray(ix.ticker) && ix.ticker.indexOf(ticker) >= 0 ? getJSON(DIR + encodeURIComponent(ticker) + ".json") : null;
    }).then(function (r) {
      if (!valid(r, ticker)) return null;
      var I = root.VUCore && root.VUCore.Identity;
      return !I ? r : getJSON("/aktie/berichte-score/" + I.shardKey(ticker) + ".json").then(function (d) {
        var x = d && d.schema === "vu-berichte-score-1" && d.firmen && d.firmen[ticker];
        if (validScore(x)) { x.stand = d.stand; r.score = x; }
        return r;
      }, function () { return r; });
    }, function () { return null; });
  }
  return { SCHEMA: SCHEMA, BEREICH: BEREICH, num: num, hero: hero, valid: valid, tile: tile, dialog: dialog, scoreCard: scoreCard, validScore: validScore, open: open, close: close, isOpen: isOpen, load: load };
});
