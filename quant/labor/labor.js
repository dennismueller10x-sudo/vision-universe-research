/* =========================================================================
   VISION UNIVERSE QUANT — labor/labor.js               Strategie-Labor (/quant/labor/)

   1  Faktor-Mischer: acht Faktoren per Regler gewichten, Rangliste sofort. Liest /quant/data/product/strategy-lab-v1.json
      (Ränge von heute, keine Rendite; Erzeuger scripts/quant/portfolio/build-strategy-lab-panel.cjs --current).
   2  Backtest der eigenen Regel: nur intern (Konto mit Rolle backtest_reviewer). Das Panel kommt aus dem Konto-Dienst,
      gerechnet wird hier mit quant/engines/strategy-lab.js. Ohne diesen Zugang nennt die Seite keine Rendite und
      keinen Hinweis darauf (Owner-Linie: Backtest-Renditen nicht öffentlich).
   3  Meine Strategien: gespeichert auf dem Gerät mit dem Stand beim Speichern; zeigt, was die Regel seitdem ändert.
   4  Depot-Röntgen: eigene Aktienliste (eingetippt, Watchlist oder aktuelle Regel) gegen dieselben Ränge: Faktoren, Branchen,
      Klumpen. Beschreibt, bewertet nicht; gerechnet im Browser, nichts wird gespeichert oder gesendet.
   Wortwahl: docs/legal/WORTWAHL.md (Regel-Ergebnis, nie Aufforderung).
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUQuantLabor = api;
  if (root.document && root.document.getElementById("sl-main")) api.start(root.document);
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";
  var U = root.VUUI, L = root.VUStrategyLab;
  var DATA = "/quant/data/product/strategy-lab-v1.json", PANEL = "/v1/admin/backtests/panel", KEY = "vu.quant.labor.v1", WATCH = "vu-discover-watchlist-v1", MAX = 30, STEP = 10;
  var FACTORS = [
    ["momentum", "Momentum", "Kurs der letzten zwölf Monate ohne den letzten Monat"],
    ["quality", "Qualität", "Bruttomarge, Eigenkapitalquote und freier Cashflow je Umsatz"],
    ["profitability", "Profitabilität", "Netto- und Cashflow-Marge"],
    ["value", "Bewertung", "Gewinn, Cashflow und Buchwert im Verhältnis zum Börsenwert"],
    ["growth", "Wachstum", "Umsatz in einem und in drei Jahren"],
    ["risk", "Ruhiger Kurs", "Geringe Schwankung im letzten Jahr"],
    ["dividend", "Dividende", "Gezahlte Dividende im Verhältnis zum Börsenwert"],
    ["size", "Kleinere Firmen", "Je kleiner der Börsenwert, desto höher der Rang"]
  ];
  var PRESETS = [
    ["Ausgewogen", { momentum: 5, quality: 5, profitability: 5, value: 5, growth: 5, risk: 5 }],
    ["Momentum und Qualität", { momentum: 8, quality: 5, profitability: 3 }],
    ["Günstig und solide", { value: 8, quality: 5, risk: 3 }],
    ["Dividende", { dividend: 8, quality: 4, risk: 4 }]
  ];
  /* Unsere fünf Quant-Profile als feste Vorlagen: dieselben Faktorfamilien, gleich gewichtet, 25 Aktien, monatlich,
     höchstens 25 % je Branche, ruhigere Aktien höher gewichtet (scripts/quant/portfolio/model-depots.cjs#PROFILES; Test SL14 vergleicht). */
  var HOUSE = [
    ["quality-compounder", "Quality Compounder", ["quality", "profitability", "risk", "growth"]],
    ["momentum-leader", "Momentum Leader", ["momentum", "growth", "risk"]],
    ["garp", "GARP", ["growth", "value", "quality"]],
    ["defensive-quality", "Defensive Quality", ["risk", "quality", "profitability", "momentum"]],
    ["value-momentum", "Value Momentum", ["value", "momentum", "quality"]]
  ].map(function (h) { var w = {}; h[2].forEach(function (f) { w[f] = 5; }); return { id: h[0], name: h[1], config: { weights: w, n: 25, every: 1, universe: 1500, maxSector: 25, weighting: "risk" } }; });
  var EVERY = { 1: "monatlich", 3: "alle 3 Monate", 6: "alle 6 Monate", 12: "jährlich" };
  function esc(s) { return U ? U.esc(s) : String(s == null ? "" : s); }
  function dDe(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || "")); return m ? m[3] + "." + m[2] + "." + m[1] : "–"; }
  function pct(v, sign) { if (typeof v !== "number" || !isFinite(v)) return "–"; var x = v * 100; return (x < -0.049 ? "−" : sign && x > 0.049 ? "+" : "") + Math.abs(x).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " %"; }

  /* ---------------------------------------------------------------- Modell (rein, testbar) */
  function fresh() { return { weights: Object.assign({}, PRESETS[0][1]), n: 20, every: 3, universe: 1000, neutral: 0, maxSector: 25, weighting: "equal" }; }
  function clean(c) {
    var d = fresh(), w = {}; c = c || {};
    FACTORS.forEach(function (f) { var v = Math.round(Number(c.weights && c.weights[f[0]])); if (v > 0) w[f[0]] = Math.min(STEP, v); });
    return { weights: w, n: L.SIZES.indexOf(c.n) >= 0 ? c.n : d.n, every: L.EVERY.indexOf(c.every) >= 0 ? c.every : d.every, universe: L.UNIVERSES.indexOf(c.universe) >= 0 ? c.universe : d.universe,
      neutral: c.neutral ? 1 : 0, maxSector: L.CAPS.indexOf(c.maxSector) >= 0 ? c.maxSector : 0, weighting: L.WEIGHTINGS.indexOf(c.weighting) >= 0 ? c.weighting : "equal", from: /^(19|20)\d\d-01-01$/.test(c.from || "") ? c.from : null };
  }
  /* Übergabe aus dem Screener: #f=momentum.value&von=screener. Nur bekannte Faktoren, gleich gewichtet. */
  function fromHash(hash) {
    var m = /(?:^#|&)f=([a-z.]+)/.exec(hash || ""), w = {}; if (!m) return null;
    m[1].split(".").forEach(function (f) { if (FACTORS.some(function (x) { return x[0] === f; })) w[f] = 5; });
    return Object.keys(w).length ? clean({ weights: w }) : null;
  }
  function shares(weights) { return L.normalize(weights, FACTORS.map(function (f) { return f[0]; })) || {}; }
  function rank(doc, c) {
    var w = L.normalize(c.weights, doc.factors), out = [];
    if (!w) return out;
    var at = {}; doc.factors.forEach(function (f, i) { at[f] = i; });
    doc.rows.slice(0, c.universe).forEach(function (r, i) { var s = L.score(w, function (f) { return r[3][at[f]]; }); if (s !== null) out.push({ ticker: r[0], name: r[1], score: s, order: i, ranks: r[3], cap: r[2], sector: r[4] || 0, vol: r[5] || null }); });
    return out;
  }
  /* Branche und Schwankung stehen erst ab dem Datenlauf mit Strategie-Labor 1.2 in der Datei. */
  function extras(doc) { return Array.isArray(doc.sectors); }
  /* Die n Aktien der Regel mit Gewicht, in der Reihenfolge der Regel. */
  function choose(doc, c) {
    var x = extras(doc) ? c : Object.assign({}, c, { neutral: 0, maxSector: 0, weighting: "equal" }), list = L.choose(rank(doc, x), x), w = L.weigh(list, x.weighting);
    return list.map(function (r, i) { r.weight = w[i]; return r; });
  }
  function bySector(list) { var o = {}; list.forEach(function (r) { o[r.sector] = (o[r.sector] || 0) + r.weight; }); return Object.keys(o).map(function (k) { return [L.SECTORS[k][1], o[k]]; }).sort(function (a, b) { return b[1] - a[1]; }); }
  function addMonths(d, n) { var y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)) - 1 + n, last; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return y + "-" + String(m + 1).padStart(2, "0") + "-" + String(Math.min(last, Number(d.slice(8, 10)))).padStart(2, "0"); }
  /* Was die Regel seit dem gespeicherten Stand ändert. due = der gewählte Abstand ist um. */
  function follow(s, doc) {
    var now = choose(doc, clean(s.config)).map(function (r) { return r.ticker; }), next = addMonths(s.stand.asOf, s.config.every);
    return { next: next, due: doc.asOf >= next, inn: now.filter(function (t) { return s.stand.tickers.indexOf(t) < 0; }), out: s.stand.tickers.filter(function (t) { return now.indexOf(t) < 0; }), now: now };
  }
  function validate(doc) { return doc && doc.schemaVersion === "strategy-lab-current-1.0.0" && doc.recommendation === false && Array.isArray(doc.rows) && doc.rows.length ? null : "SCHEMA"; }
  function store(storage) {
    function ls() { try { return storage || root.localStorage || null; } catch (e) { return null; } }
    function read() { try { var v = JSON.parse(ls().getItem(KEY) || "[]"); return Array.isArray(v) ? v.filter(function (x) { return x && x.id && x.name && x.config && x.stand && Array.isArray(x.stand.tickers); }) : []; } catch (e) { return []; } }
    function write(v) { try { ls().setItem(KEY, JSON.stringify(v)); return true; } catch (e) { return false; } }
    return { list: read,
      add: function (name, config, doc) {
        var v = read(); if (v.length >= MAX) return null;
        var s = { id: "s" + Date.now().toString(36) + v.length, name: String(name).trim().slice(0, 60) || "Meine Strategie", config: clean(config), since: doc.asOf, log: [] };
        s.stand = { asOf: doc.asOf, tickers: choose(doc, s.config).map(function (r) { return r.ticker; }) };
        v.unshift(s); return write(v) ? s : null;
      },
      advance: function (id, doc) {
        var v = read(); v.forEach(function (s) { if (s.id !== id) return; var f = follow(s, doc); s.log = [{ date: doc.asOf, inn: f.inn, out: f.out }].concat(s.log || []).slice(0, 12); s.stand = { asOf: doc.asOf, tickers: f.now }; }); return write(v);
      },
      remove: function (id) { return write(read().filter(function (s) { return s.id !== id; })); } };
  }
  /* Depot-Röntgen. Eingabe: je Aktie ein Kürzel, dahinter wahlweise ein Anteil („AAPL 30, MSFT 20,5“ oder je Zeile).
     Ohne Anteil zählt die Aktie mit dem mittleren der genannten Anteile, ohne jeden Anteil sind alle gleich. */
  function parse(text) {
    var out = [], seen = {}, re = /([A-Za-z][A-Za-z0-9.\-]{0,9})(?:[ \t:=]+(\d{1,9}(?:[.,]\d{1,4})?)[ \t]*%?)?/g, m;
    while ((m = re.exec(String(text || ""))) && out.length < 200) { var t = m[1].toUpperCase(), v = m[2] ? Number(m[2].replace(",", ".")) : null; if (v === 0) continue; if (seen[t]) { if (v) seen[t].w = (seen[t].w || 0) + v; continue; } out.push(seen[t] = { ticker: t, w: v }); }
    var given = out.filter(function (x) { return x.w; }).map(function (x) { return x.w; }).sort(function (a, b) { return a - b; }), mid = given.length ? given[given.length >> 1] : 1, sum = 0;
    out.forEach(function (x) { if (!x.w) x.w = mid; sum += x.w; }); out.forEach(function (x) { x.w /= sum; });
    return out;
  }
  function xray(doc, list) {
    var by = {}; doc.rows.forEach(function (r) { by[r[0]] = r; });
    var rows = list.map(function (x) { return { ticker: x.ticker, w: x.w, r: by[x.ticker] || by[x.ticker.replace(".", "-")] || null }; }), known = rows.filter(function (x) { return x.r; }), covered = known.reduce(function (a, x) { return a + x.w; }, 0);
    var factors = FACTORS.map(function (f) { var i = doc.factors.indexOf(f[0]), a = 0, b = 0; known.forEach(function (x) { var v = x.r[3][i]; if (v !== null && v !== undefined) { a += x.w * v; b += x.w; } }); return { id: f[0], name: f[1], value: b > 0 && b >= 0.5 * covered ? a / b : null }; });
    var sq = list.reduce(function (a, x) { return a + x.w * x.w; }, 0), top = rows.slice().sort(function (a, b) { return b.w - a.w; });
    return { count: list.length, covered: covered, missing: rows.filter(function (x) { return !x.r; }).map(function (x) { return x.ticker; }), factors: factors, effective: sq ? 1 / sq : 0, top: top[0] ? { ticker: top[0].ticker, name: top[0].r ? top[0].r[1] : top[0].ticker, w: top[0].w } : null,
      sectors: extras(doc) && covered > 0 ? bySector(known.map(function (x) { return { sector: x.r[4] || 0, weight: x.w / covered }; })) : [] };
  }
  /* Ehrlichkeits-Check: dieselbe Regel, je eine Annahme geändert. */
  function honesty(p, c) {
    function r(over) { var x = L.run(p, Object.assign({}, c, over)); return x.state === "RUN" ? L.summarize(x).portfolio : null; }
    var list = [["Ohne Kosten", "Gebühren, Spread und Slippage weggelassen", { costs: false }]];
    if (p.head.includesDelisted) list.push(["Nur Aktien, die es heute noch gibt", "So rechnen viele Werkzeuge: Pleiten und Übernahmen fehlen", { survivorsOnly: true }]);
    [5, 50].forEach(function (n) { if (n !== c.n) list.push(["Mit " + n + " Aktien", n < c.n ? "Weniger Aktien: einzelne Treffer und Ausfälle zählen mehr" : "Mehr Aktien: einzelne Treffer zählen weniger", { n: n }]); });
    if (p.extras) list.push(c.neutral ? ["Ohne Branchen-Ausgleich", "Rang im ganzen Markt statt in der eigenen Branche", { neutral: 0 }] : ["Mit Branchen-Ausgleich", "Jede Aktie misst sich zuerst mit ihrer eigenen Branche", { neutral: 1 }]);
    if (c.weighting && c.weighting !== "equal") list.push(["Alle Aktien gleich gewichtet", "Zeigt, was die Gewichtung beiträgt", { weighting: "equal" }]);
    list.push([c.every === 1 ? "Jährlich statt monatlich umschichten" : "Monatlich umschichten", "Zeigt, ob das Ergebnis am Rhythmus hängt", { every: c.every === 1 ? 12 : 1 }]);
    return list.map(function (x) { var s = r(x[2]); return { title: x[0], why: x[1], cagr: s && s.cagr, maxDrawdown: s && s.maxDrawdown }; });
  }
  async function unpack(pkg) {
    if (!pkg || pkg.schemaVersion !== "strategy-lab-package-1.0.0") throw new Error("PACKAGE_SCHEMA");
    var raw = atob(pkg.gzip), b = new Uint8Array(raw.length), i; for (i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
    return L.decode(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  }

  /* ---------------------------------------------------------------- Ansicht */
  function seg(name, items, active, label) { return '<div class="sl-f"><span class="vu-sm">' + esc(label) + "</span>" + '<div class="vu-seg" role="group" aria-label="' + esc(label) + '">' + items.map(function (x) { return '<button type="button" data-set="' + name + '" data-v="' + x[0] + '" aria-pressed="' + (x[0] === active) + '">' + esc(x[1]) + "</button>"; }).join("") + "</div></div>"; }
  function mixer(c, more) {
    var sh = shares(c.weights);
    return '<section class="sl-sec vu-box"><div class="sl-pre" role="group" aria-label="Vorlagen">' + PRESETS.map(function (p, i) { return '<button type="button" class="vu-chip" data-preset="' + i + '">' + esc(p[0]) + "</button>"; }).join("") + '</div><p class="vu-sm sl-ph"><b>Unsere Quant-Profile</b></p><div class="sl-pre" role="group" aria-label="Unsere Quant-Profile">' + HOUSE.map(function (h) { return '<button type="button" class="vu-chip" data-house="' + h.id + '">' + esc(h.name) + "</button>"; }).join("") + "</div>" +
      FACTORS.map(function (f) { var v = c.weights[f[0]] || 0; return '<div class="sl-s"><label for="sl-' + f[0] + '"><b>' + esc(f[1]) + '</b><output id="sl-o-' + f[0] + '" for="sl-' + f[0] + '">' + Math.round((sh[f[0]] || 0) * 100) + ' %</output><span class="vu-xs vu-mu">' + esc(f[2]) + '</span></label><input type="range" id="sl-' + f[0] + '" data-f="' + f[0] + '" min="0" max="' + STEP + '" step="1" value="' + v + '" aria-valuetext="' + v + ' von 10"></div>'; }).join("") +
      seg("universe", L.UNIVERSES.map(function (n) { return [n, n.toLocaleString("de-DE")]; }), c.universe, "Auswahl aus den größten US-Firmen") +
      seg("n", L.SIZES.map(function (n) { return [n, String(n)]; }), c.n, "Anzahl Aktien") +
      seg("every", L.EVERY.map(function (n) { return [n, { 1: "Monat", 3: "3 Monate", 6: "6 Monate", 12: "Jahr" }[n]]; }), c.every, "Neu sortieren nach") +
      (more ? '<div class="sl-more"><h3>Branchen und Gewichtung</h3>' +
        seg("neutral", [[0, "Ganzer Markt"], [1, "Eigene Branche"]], c.neutral, "Womit sich eine Aktie misst") +
        '<p class="vu-xs vu-mu">„Eigene Branche“ verhindert, dass eine einzelne Branche die Liste füllt, nur weil sie insgesamt günstiger oder ruhiger ist.</p>' +
        seg("maxSector", [[0, "Ohne Grenze"], [40, "40 %"], [25, "25 %"]], c.maxSector, "Höchstanteil der Aktien je Branche") +
        seg("weighting", [["equal", "Gleich"], ["size", "Firmengröße"], ["risk", "Ruhige höher"]], c.weighting, "Gewicht im Rechenmodell") +
        '<p class="vu-xs vu-mu">Bei „Firmengröße“ und „Ruhige höher“ bekommt eine Aktie höchstens 10 %, bei weniger als 20 Aktien höchstens das Doppelte des gleichen Anteils.</p></div>' : "") + "</section>";
  }
  /* Aufteilung der Auswahl nach Branchen (Gewicht). */
  function split(top) { return bars(bySector(top)); }
  function bars(b) {
    var max = b.length ? b[0][1] : 1;
    return '<div class="sl-q" role="group" aria-label="Aufteilung nach Branchen">' + b.map(function (x) { return '<div class="sl-q__r"><span>' + esc(x[0]) + '</span><i style="width:' + Math.max(1, Math.round(x[1] / max * 100)) + '%"></i><b class="vu-num">' + Math.round(x[1] * 100) + " %</b></div>"; }).join("") + "</div>";
  }
  function listing(doc, c) {
    var all = rank(doc, c), top = choose(doc, c), more = extras(doc), neutral = more && c.neutral, sh = shares(c.weights), names = FACTORS.filter(function (f) { return sh[f[0]]; });
    if (!names.length) return U.blank("Stelle mindestens einen Regler über null.", { verdict: false });
    return '<div class="vu-sect"><h2>Rang nach deiner Regel</h2><span class="vu-xs vu-mu">' + top.length + " von " + all.length.toLocaleString("de-DE") + '</span></div>' + (more ? split(top) : "") + '<ol class="sl-list">' + top.map(function (r, i) {
      var parts = names.map(function (f) { var v = r.ranks[doc.factors.indexOf(f[0])]; return f[1] + " " + (v === null ? "–" : Math.round(v)); }).join(" · ");
      return '<li><a class="sl-r" href="/aktie/#/' + encodeURIComponent(r.ticker) + '" data-vu-stock="' + esc(r.ticker) + '" data-vu-stock-name="' + esc(r.name) + '"><span class="sl-r__n">' + (i + 1) + "</span>" + U.logo(r.ticker) + '<span class="sl-r__t"><b>' + esc(r.name) + '</b><span class="vu-xs vu-mu">' + esc((more ? L.SECTORS[r.sector][1] + " · " + (c.weighting !== "equal" ? pct(r.weight) + " Gewicht · " : "") : "") + parts) + '</span></span><b class="sl-r__s vu-num">' + Math.round(r.eff) + "</b></a></li>";
    }).join("") + "</ol>" + '<p class="vu-xs vu-mu">Rang 0 bis 100 im Vergleich ' + (neutral ? "mit der eigenen Branche (Branchen mit unter " + L.MIN_SECTOR + " Firmen: mit allen ausgewählten Firmen)" : "aller ausgewählten Firmen") + '; 100 heißt: am meisten von dem, was du gewichtet hast. Fehlt ein Wert, zählen die übrigen Faktoren, solange sie mindestens 60 % des Gewichts tragen.</p>' + (U.legal("ranking") || "");
  }
  function xrayBox() {
    return '<section class="sl-sec vu-box" id="sl-xray"><h2 class="sl-h">Depot-Röntgen</h2><p class="vu-sm vu-mu">Worauf setzt eine Aktienliste wirklich? Kürzel eingeben, dahinter wahlweise den Anteil.</p><form data-xray><label class="sl-vh" for="sl-x">Aktien und Anteile</label><textarea id="sl-x" rows="3" spellcheck="false" autocapitalize="characters" autocomplete="off" placeholder="z. B. AAPL 30, MSFT 20, JNJ 10"></textarea><div class="sl-act"><button class="vu-btn vu-btn--sm" type="submit">Röntgen</button><button class="vu-btn vu-btn--sm vu-btn--line" type="button" data-x="watch">Meine Watchlist</button><button class="vu-btn vu-btn--sm vu-btn--line" type="button" data-x="rule">Liste meiner Regel</button></div></form><p class="vu-xs vu-mu">Gerechnet in deinem Browser. Nichts wird gespeichert oder gesendet.</p><div id="sl-xo" aria-live="polite"></div></section>';
  }
  function xrayView(doc, list) {
    if (!list.length) return '<p class="vu-sm">Keine Aktie erkannt. Gib mindestens ein Kürzel ein, z. B. AAPL.</p>';
    var x = xray(doc, list); if (!x.covered) return '<p class="vu-sm">Keine dieser Aktien gehört zu den ' + doc.rows.length.toLocaleString("de-DE") + " größten US-Firmen im Labor.</p>";
    var f = x.factors.filter(function (q) { return q.value !== null; }).sort(function (a, b) { return b.value - a.value; }), high = f.filter(function (q) { return Math.round(q.value) >= 65; }), low = f.filter(function (q) { return Math.round(q.value) <= 35; }), and = function (l) { return l.map(function (q) { return q.name; }).join(", "); };
    return '<div class="sl-two2"><div><h3 class="sl-xh">Faktoren</h3><p class="vu-xs vu-mu">Rang 0 bis 100, der Strich bei 50 ist die Mitte. Hohe Bewertung heißt: günstig.</p><div class="sl-q sl-q--mid">' + f.map(function (q) { return '<div class="sl-q__r"><span>' + esc(q.name) + '</span><i><u style="width:' + Math.max(1, Math.round(q.value)) + '%"></u></i><b class="vu-num">' + Math.round(q.value) + "</b></div>"; }).join("") + "</div></div>" +
      (x.sectors.length ? '<div><h3 class="sl-xh">Branchen</h3><p class="vu-xs vu-mu">Anteil am Gewicht der gefundenen Aktien.</p>' + bars(x.sectors) + "</div>" : "") + "</div>" +
      '<p class="vu-sm"><b>' + (high.length ? "Deutlich über der Mitte: " + esc(and(high)) + "." : "Kein Faktor liegt deutlich über der Mitte.") + "</b>" + (low.length ? " Deutlich darunter: " + esc(and(low)) + "." : "") + "</p>" +
      '<p class="vu-sm">' + x.count + (x.count === 1 ? " Aktie" : " Aktien") + ", verteilt wie " + num(x.effective, 1) + " gleich große. Größte Position: " + esc(x.top.name) + " mit " + pct(x.top.w) + ".</p>" +
      (x.missing.length ? '<p class="vu-sm vu-mu">Nicht im Labor: ' + esc(x.missing.slice(0, 12).join(", ")) + (x.missing.length > 12 ? " und " + (x.missing.length - 12) + " weitere" : "") + ". Gerechnet auf " + pct(x.covered) + " des Gewichts.</p>" : "") +
      '<p class="vu-xs vu-mu">Beschreibt die Liste, bewertet sie nicht. Datenstand ' + dDe(doc.asOf) + ".</p>";
  }
  function saveBox(msg) { return '<section class="sl-sec vu-box"><h2 class="sl-h">Strategie speichern</h2><p class="vu-sm vu-mu">Wir merken uns deine Regel und die heutige Liste. Später siehst du hier, was die Regel ändert.</p><form class="sl-save" data-save><label class="sl-vh" for="sl-name">Name der Strategie</label><input id="sl-name" maxlength="60" placeholder="Name, z. B. Ruhige Dividende" autocomplete="off"><button class="vu-btn vu-btn--sm" type="submit">Speichern</button></form><p class="vu-xs vu-mu" role="status">' + esc(msg || "Gespeichert wird auf diesem Gerät.") + "</p></section>"; }
  function ticks(list, sign, names) { return list.map(function (t) { return '<a class="vu-chip" href="/aktie/#/' + encodeURIComponent(t) + '">' + sign + " " + esc(names[t] || t) + "</a>"; }).join(""); }
  function mine(list, doc) {
    if (!list.length) return "";
    var names = {}; doc.rows.forEach(function (r) { names[r[0]] = r[1]; });
    return '<section class="sl-sec"><div class="vu-sect"><h2>Meine Strategien</h2></div><div class="vu-stack">' + list.map(function (s) {
      var f = follow(s, doc), n = f.inn.length + f.out.length, sh = shares(s.config.weights);
      var mix = FACTORS.filter(function (x) { return sh[x[0]]; }).map(function (x) { return x[1] + " " + Math.round(sh[x[0]] * 100) + " %"; }).join(" · ");
      return '<article class="vu-box sl-m" data-id="' + esc(s.id) + '"><div class="sl-m__h"><h3>' + esc(s.name) + "</h3>" + (f.due ? '<span class="sl-due">Neu sortieren fällig</span>' : "") + '</div><p class="vu-xs vu-mu">' + esc(mix) + '</p><p class="vu-sm">' + s.config.n + " Aktien, " + EVERY[s.config.every] + ". Stand " + dDe(s.stand.asOf) + ", nächster Termin " + dDe(f.next) + ".</p>" +
        (n ? '<p class="vu-sm"><b>Die Regel ordnet heute ' + f.inn.length + " neu ein, " + f.out.length + ' fallen heraus.</b></p><div class="sl-chips">' + ticks(f.inn, "+", names) + ticks(f.out, "−", names) + "</div>" : '<p class="vu-sm">Seit dem Stand unverändert.</p>') +
        ((s.log || []).length ? '<details class="vu-sm"><summary>Verlauf</summary>' + s.log.map(function (l) { return "<p>" + dDe(l.date) + ": " + l.inn.length + " neu, " + l.out.length + " heraus</p>"; }).join("") + "</details>" : "") +
        '<div class="sl-act"><button type="button" class="vu-btn vu-btn--sm vu-btn--line" data-load>Regler laden</button>' + (n ? '<button type="button" class="vu-btn vu-btn--sm vu-btn--line" data-advance>Neuen Stand merken</button>' : "") + '<button type="button" class="vu-btn vu-btn--sm vu-btn--line" data-remove>Löschen</button></div></article>';
    }).join("") + '</div><p class="vu-xs vu-mu">Ergebnis deiner eigenen Regel, kein Hinweis zum Handeln.</p></section>';
  }

  /* ---------------------------------------------------------------- Backtest (nur intern) */
  function curve(M) {
    var W = 720, H = 260, l = 44, b = 22, all = [1], n = M.length; M.forEach(function (m) { all.push(m.nav, m.benchNav); });
    var lo = Math.log(Math.min.apply(null, all)), hi = Math.log(Math.max.apply(null, all)), span = hi - lo || 1;
    function x(i) { return l + (W - l - 6) * i / n; } function y(v) { return 8 + (H - b - 8) * (1 - (Math.log(v) - lo) / span); }
    function path(k) { return "M" + x(0).toFixed(1) + "," + y(1).toFixed(1) + M.map(function (m, i) { return "L" + x(i + 1).toFixed(1) + "," + y(m[k]).toFixed(1); }).join(""); }
    var grid = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64].filter(function (v) { return Math.log(v) >= lo - 0.01 && Math.log(v) <= hi + 0.01; }).map(function (v) { return '<line class="sl-g" x1="' + l + '" x2="' + W + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/><text x="0" y="' + (y(v) + 4).toFixed(1) + '">' + (v * 100).toLocaleString("de-DE") + "</text>"; }).join("");
    var years = M.map(function (m, i) { return [m.month, i]; }).filter(function (q) { return q[0].slice(5) === "01" && Number(q[0].slice(0, 4)) % (n > 120 ? 3 : 1) === 0; }).map(function (q) { return '<text text-anchor="middle" x="' + x(q[1]).toFixed(1) + '" y="' + (H - 4) + '">' + q[0].slice(0, 4) + "</text>"; }).join("");
    return '<figure class="sl-c"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Verlauf aus 100: eigene Regel gegen S&amp;P 500">' + grid + years + '<path class="sl-b" d="' + path("benchNav") + '"/><path class="sl-p" d="' + path("nav") + '"/></svg><figcaption class="vu-xs"><span class="sl-k sl-k--p">Deine Regel</span><span class="sl-k sl-k--b">S&amp;P 500</span><span class="vu-mu">Start = 100, logarithmisch</span></figcaption></figure>';
  }
  function table(head, rows, cap) { return '<div class="sl-tw" tabindex="0" role="region" aria-label="' + esc(cap) + '"><table class="sl-t"><thead><tr>' + head.map(function (h) { return '<th scope="col">' + esc(h) + "</th>"; }).join("") + "</tr></thead><tbody>" + rows.map(function (r) { return "<tr>" + r.map(function (v, i) { return i ? "<td>" + v + "</td>" : '<th scope="row">' + v + "</th>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>"; }
  /* Startjahre: erst das letzte mit mindestens zwölf fertigen Monaten. */
  function period(p, c) {
    var P = p.head.periods.filter(function (x) { return !x.open; }), a = Number(P[0].from.slice(0, 4)) + 1, z = Number(P[Math.max(0, P.length - 12)].from.slice(0, 4)), o = ['<option value="">Gesamter Zeitraum ab ' + P[0].from.slice(0, 4) + "</option>"];
    for (; a <= z; a++) o.push('<option value="' + a + '-01-01"' + (c.from === a + "-01-01" ? " selected" : "") + ">Ab " + a + "</option>");
    return '<label class="sl-per vu-sm"><b>Zeitraum</b><select id="sl-from">' + o.join("") + "</select></label>";
  }
  function num(v, d) { return typeof v === "number" && isFinite(v) ? (v < 0 ? "−" : "") + Math.abs(v).toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }) : "–"; }
  /* Kennzahlen für Profis und Fünftel-Test; Deutung nur aus den gemessenen Werten. */
  function pro(p, c, r) {
    var x = L.relative(r), q = L.layers(p, c), out = "";
    if (q) {
      var max = Math.max.apply(null, q.cagr.map(Math.abs).concat([0.001])), sure = q.icT !== null && Math.abs(q.icT) >= 2;
      out += '<div class="vu-sect"><h3>Trennt die Regel gute von schwachen Aktien?</h3></div><p class="vu-sm vu-mu">Jeden Monat teilen wir alle bewerteten Aktien nach deiner Regel in fünf gleich große Gruppen. Rendite pro Jahr, gleich gewichtet, ohne Kosten.</p><div class="sl-q">' +
        q.cagr.map(function (v, i) { return '<div class="sl-q__r"><span>' + ["Bestes Fünftel", "2. Fünftel", "3. Fünftel", "4. Fünftel", "Schwächstes Fünftel"][i] + '</span><i class="' + (v < 0 ? "is-dn" : "") + '" style="width:' + Math.max(1, Math.round(Math.abs(v) / max * 100)) + '%"></i><b class="vu-num">' + pct(v) + "</b></div>"; }).join("") + "</div>" +
        '<p class="vu-sm"><b>' + (!sure ? "Kein gesicherter Zusammenhang." : q.ic > 0 ? "Höherer Rang ging mit höherer Rendite einher." : "Höherer Rang ging mit niedrigerer Rendite einher.") + "</b> Das beste Fünftel lag in " + q.topAhead + " von " + q.months + " Monaten vor dem schwächsten. Informationskoeffizient " + num(q.ic, 3) + ", t-Wert " + num(q.icT, 1) + " (ab 2 gilt es als statistisch auffällig).</p>";
    }
    if (x) out += '<div class="vu-sect"><h3>Kennzahlen für Profis</h3></div>' + table(["Kennzahl", "Wert"], [
      ["Tracking Error" + '<small class="vu-mu">Schwankung des Abstands zum S&amp;P 500 pro Jahr</small>', pct(x.trackingError)],
      ["Information Ratio" + '<small class="vu-mu">Abstand zum S&amp;P 500 je Einheit Tracking Error</small>', num(x.informationRatio, 2)],
      ["Beta" + '<small class="vu-mu">1 heißt: bewegt sich so stark wie der S&amp;P 500</small>', num(x.beta, 2)],
      ["Monate über dem S&amp;P 500", x.monthsAhead + " von " + x.months],
      ["Schlechteste zwölf Monate" + '<small class="vu-mu">bis ' + dDe(x.worstYear.to) + "</small>", pct(x.worstYear.value)],
      ["Längste Zeit unter dem alten Hoch", x.longestUnderwater + " Monate"]], "Kennzahlen für Profis");
    return out;
  }
  /* Woher die Rendite kam; die vier Teile ergeben zusammen genau den Abstand zum S&P 500 pro Jahr. */
  function origin(p, c) {
    var a = L.attribute(L.run(p, Object.assign({}, c, { detail: true }))); if (!a) return "";
    var pts = function (v) { return pct(v, true).replace(" %", " Pkt."); }, q = [["Auswahlkreis", a.parts.pool, "alle Aktien der Auswahl, gleich gewichtet, gegen den S&P 500"], ["Branchen", a.parts.sectors, "welche Branchen die Regel höher oder niedriger gewichtet hat"], ["Aktienauswahl", a.parts.stocks, "die gewählten Aktien gegen ihre eigene Branche"], ["Kosten", a.parts.costs, "Gebühren und halber Spread"]], max = Math.max.apply(null, q.map(function (x) { return Math.abs(x[1]); }).concat([0.001])), t = a.titles;
    var name = function (x) { var n = p.head.titles[x.title]; return n && n[0] ? esc(n[0]) : "nicht mehr börsennotiert"; };
    return '<div class="vu-sect"><h3>Woher kam die Rendite?</h3></div><p class="vu-sm vu-mu">Abstand zum S&amp;P 500 pro Jahr: <b>' + pct(a.excess, true).replace(" %", " Prozentpunkte") + "</b>. Die vier Teile, ebenfalls in Prozentpunkten, ergeben zusammen genau diesen Abstand.</p>" + '<div class="sl-q">' + q.map(function (x) { return '<div class="sl-q__r"><span>' + esc(x[0]) + '</span><i class="' + (x[1] < 0 ? "is-dn" : "") + '" style="width:' + Math.max(1, Math.round(Math.abs(x[1]) / max * 100)) + '%"></i><b class="vu-num">' + pct(x[1], true).replace(" %", "") + "</b></div>"; }).join("") + '</div><p class="vu-xs vu-mu">' + q.map(function (x) { return esc(x[0] + ": " + x[2]); }).join(". ") + ".</p>" +
      '<p class="vu-sm"><b>' + t.winners + " von " + t.count + " Aktien trugen positiv bei.</b> Vor Kosten waren es " + pct(t.gross) + " pro Jahr. Hätten die zehn stärksten Aktien nichts verdient, wären es " + pct(t.withoutTop) + " gewesen. Die stärksten: " + t.top.slice(0, 5).map(name).join(", ") + ".</p>" +
      '<details class="sl-d"><summary>Branche für Branche</summary>' + table(["Branche", "Gewicht", "Alle Aktien", "Branchen", "Aktienauswahl"], a.sectors.map(function (z) { return [esc((L.SECTORS[z.sector] || L.SECTORS[0])[1]), pct(z.weight), pct(z.base), pts(z.allocation), pts(z.selection)]; }), "Beitrag je Branche") + "</details>";
  }
  function backtest(p, c, variants) {
    if (!L.normalize(c.weights, p.head.factors)) return "";
    if (L.needsExtras(c) && !p.extras) return '<section class="sl-sec" id="sl-bt">' + U.blank("Für Branchen und Gewichtung fehlen die historischen Daten noch. Sie kommen mit dem nächsten Datenlauf.", { verdict: false }) + "</section>";
    var r = L.run(p, c); if (r.state !== "RUN") return "";
    var s = L.summarize(r), P = s.portfolio, B = s.benchmark, h = honesty(p, c), nn = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
    var facts = {}; (U.legalNotice && U.legalNotice("backtest") ? U.legalNotice("backtest").required : []).forEach(function (q) {
      facts[q] = /Zeitraum/.test(q) ? dDe(s.from) + " bis " + dDe(s.to) : /Kosten/.test(q) ? "je Seite 0,06 % plus halber Spread (0,02 bis 0,5 % nach Handelsumsatz), zusammen " + pct(r.costPerYear) + " pro Jahr" : /Vergleich/.test(q) ? p.head.benchmark : /delistete/.test(q) ? (p.head.includesDelisted ? "ja, " + r.distinctDelisted + " davon zeitweise im Bestand" : "nein, Ergebnis zu günstig") : /Varianten/.test(q) ? String(variants) + " in dieser Sitzung" : /Verlust/.test(q) ? pct(P.maxDrawdown) : "–"; });
    return '<section class="sl-sec" id="sl-bt"><div class="vu-sect"><h2>Backtest deiner Regel</h2>' + U.research() + '</div><p class="vu-xs vu-mu">Interne Ansicht, nicht öffentlich.</p>' + period(p, c) + '<div class="vu-grid sl-tiles">' +
      U.tile("Deine Regel pro Jahr", pct(P.cagr), "S&P 500: " + pct(B.cagr)) + U.tile("Größter Rückgang", pct(P.maxDrawdown), "S&P 500: " + pct(B.maxDrawdown)) + U.tile("Alle Aktien der Auswahl", pct(s.equal.cagr), "pro Jahr, gleich gewichtet, ohne Kosten") + U.tile("Umschlag pro Jahr", Math.round(r.turnoverPerYear * 100) + " %", "Kosten " + pct(r.costPerYear)) + "</div>" + curve(r.months) +
      (s.fiveYear.windows ? '<p class="vu-sm">In ' + s.fiveYear.ahead + " von " + s.fiveYear.windows + " Fünfjahres-Zeiträumen lag die Regel im Backtest über dem Vergleichsmaßstab.</p>" : "") +
      origin(p, c) + pro(p, c, r) +
      '<div class="vu-sect"><h3>Ehrlichkeits-Check</h3></div><p class="vu-sm vu-mu">Dieselbe Regel, je eine Annahme geändert. Große Abstände heißen: Das Ergebnis hängt an dieser Annahme.</p>' + table(["Annahme", "pro Jahr", "Unterschied", "Größter Rückgang"], [["<b>Deine Regel</b>", pct(P.cagr), "", pct(P.maxDrawdown)]].concat(h.map(function (x) { return [esc(x.title) + '<small class="vu-mu">' + esc(x.why) + "</small>", pct(x.cagr), pct(x.cagr - P.cagr, true).replace(" %", " Pkt."), pct(x.maxDrawdown)]; })), "Ehrlichkeits-Check") +
      '<div class="vu-sect"><h3>Kalenderjahre</h3></div>' + table(["Jahr", "Regel", "S&P 500", "Abstand"], s.years.slice().reverse().map(function (y) { return [y.year + (y.partial ? "*" : ""), pct(y.portfolio, true), pct(y.benchmark, true), pct(y.portfolio - y.benchmark, true).replace(" %", " Pkt.")]; }), "Kalenderjahre") +
      '<details class="sl-d"><summary>Monat für Monat</summary>' + table(["Jahr"].concat(nn), s.years.slice().reverse().map(function (y) { return [y.year].concat(nn.map(function (_, i) { var v = y.months[i + 1]; return v === undefined ? "" : '<span class="' + (v < 0 ? "sl-dn" : "sl-up") + '">' + pct(v).replace(" %", "") + "</span>"; })); }), "Monatsergebnisse in Prozent") + "</details>" +
      '<p class="vu-xs vu-mu">* unvollständiges Jahr. Auswahl am vorletzten Wochenschluss des Monats, Ausführung am letzten; ein Monat läuft deshalb von Wochenschluss zu Wochenschluss. Der Rückgang ist nur an diesen Terminen gemessen; dazwischen kann er tiefer gewesen sein. Auch der Termin zählt: An anderen Tagen umgeschichtet, kann dieselbe Regel mehrere Punkte pro Jahr besser oder schlechter abschneiden. ' + ({ size: "Gewichtet nach Firmengröße", risk: "Ruhigere Aktien höher gewichtet" }[c.weighting] || "Gleiche Gewichte") + ", keine Steuern." + (p.head.basis === "TOTAL_RETURN" ? " Mit Dividenden." : " Ohne Dividenden.") + "</p>" + (U.legal("backtest", { facts: facts }) || "") + "</section>";
  }

  function start(d) {
    var main = d.getElementById("sl-main"), st = store(), doc = null, panel = null, variants = new Set(), msg = "", timer = null, c = fresh(), given = fromHash(root.location && root.location.hash);
    try { var saved = JSON.parse(root.sessionStorage.getItem(KEY + ".now") || "null"); if (saved) c = clean(saved); } catch (e) { /* Privatmodus */ }
    if (given) c = given;
    function keep() { try { root.sessionStorage.setItem(KEY + ".now", JSON.stringify(c)); } catch (e) { /* Privatmodus */ } }
    function results() {
      d.getElementById("sl-list").innerHTML = listing(doc, c);
      if (panel) { variants.add(JSON.stringify(c)); d.getElementById("sl-back").innerHTML = backtest(panel, c, variants.size); }
    }
    function outputs() { var sh = shares(c.weights); FACTORS.forEach(function (f) { d.getElementById("sl-o-" + f[0]).textContent = Math.round((sh[f[0]] || 0) * 100) + " %"; }); }
    function drawMine() { d.getElementById("sl-mine").innerHTML = mine(st.list(), doc); }
    function draw() {
      main.innerHTML = '<header class="sl-head vu-night"><p class="vu-ltag">Quant · Strategie-Labor</p><h1>Was ist dir wichtig?</h1><p>Gewichte acht Faktoren selbst. Die Rangliste rechnet sofort mit, ganz ohne fertigen Score.</p><p class="sl-label">' + U.glyph("check", 14) + "<span>Rechenmodell, keine Empfehlung</span></p></header>" +
        (given ? '<p class="vu-box vu-sm sl-von" role="status">Aus deiner Suche übernommen: ' + esc(FACTORS.filter(function (f) { return given.weights[f[0]]; }).map(function (f) { return f[1]; }).join(", ")) + '. Das Labor gewichtet diese Themen. Die genauen Grenzen deiner Filter rechnet es nicht mit.</p>' : "") +
        '<div id="sl-mine"></div><div class="sl-two"><div id="sl-mix">' + mixer(c, extras(doc)) + "</div>" + '<section class="sl-sec" id="sl-list"></section></div><div id="sl-save">' + saveBox(msg) + "</div>" + xrayBox() + '<div id="sl-back"></div>' +
        '<p class="sl-foot">Datenstand ' + dDe(doc.asOf) + ". Die " + doc.rows.length.toLocaleString("de-DE") + " größten US-Firmen, die in US-Dollar berichten; ausländische Firmen mit Hinterlegungsscheinen fehlen. Kurse: letzte Wochenschlüsse, Zahlen aus den Geschäftsberichten (SEC).</p>";
      drawMine(); results();
    }
    /* Eigene Änderung: die Übergabe aus dem Screener ist erledigt, sonst käme sie nach dem Neuladen wieder. */
    function settle() { if (!given) return; given = null; var n = d.querySelector(".sl-von"); if (n) n.remove(); try { root.history.replaceState(null, "", root.location.pathname); } catch (e) { /* egal */ } }
    function change() { settle(); keep(); outputs(); clearTimeout(timer); timer = setTimeout(results, 60); }
    main.addEventListener("input", function (e) { var f = e.target.getAttribute && e.target.getAttribute("data-f"); if (!f) return; var v = Number(e.target.value); if (v) c.weights[f] = v; else delete c.weights[f]; e.target.setAttribute("aria-valuetext", v + " von 10"); change(); });
    main.addEventListener("change", function (e) { if (e.target.id !== "sl-from") return; c.from = e.target.value || null; keep(); results(); var s = d.getElementById("sl-from"); if (s) s.focus(); });
    function shine(list) { d.getElementById("sl-x").value = list.map(function (x) { return x.raw ? x.ticker : x.ticker + " " + num(x.w * 100, 1); }).join(", "); d.getElementById("sl-xo").innerHTML = xrayView(doc, parse(d.getElementById("sl-x").value)); }
    main.addEventListener("submit", function (e) { if (!e.target.hasAttribute("data-xray")) return; e.preventDefault(); d.getElementById("sl-xo").innerHTML = xrayView(doc, parse(d.getElementById("sl-x").value)); });
    main.addEventListener("submit", function (e) { if (!e.target.hasAttribute("data-save")) return; e.preventDefault(); var ok = Object.keys(shares(c.weights)).length && st.add(d.getElementById("sl-name").value, c, doc); msg = ok ? "„" + ok.name + "“ gespeichert, auf diesem Gerät." : "Nicht gespeichert: höchstens " + MAX + " Strategien, und der Browser muss Speichern erlauben."; d.getElementById("sl-save").innerHTML = saveBox(msg); drawMine(); });
    main.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.hasAttribute("data-x")) {
        var w = []; if (b.getAttribute("data-x") === "rule") w = choose(doc, c).map(function (r) { return { ticker: r.ticker, w: r.weight }; });
        else { try { w = JSON.parse(root.localStorage.getItem(WATCH) || "[]").map(function (t) { return { ticker: String(t && t.ticker || t), raw: true }; }); } catch (x) { w = []; } }
        if (w.length) shine(w); else d.getElementById("sl-xo").innerHTML = '<p class="vu-sm">' + (b.getAttribute("data-x") === "rule" ? "Stelle zuerst mindestens einen Regler über null." : "Auf diesem Gerät ist noch keine Aktie gemerkt.") + "</p>"; return;
      }
      if (b.hasAttribute("data-preset")) { c.weights = Object.assign({}, PRESETS[Number(b.getAttribute("data-preset"))][1]); d.getElementById("sl-mix").innerHTML = mixer(c, extras(doc)); change(); return; }
      if (b.hasAttribute("data-house")) { var h = HOUSE.filter(function (x) { return x.id === b.getAttribute("data-house"); })[0]; c = clean(Object.assign({}, h.config, { from: c.from })); d.getElementById("sl-mix").innerHTML = mixer(c, extras(doc)); change(); return; }
      if (b.hasAttribute("data-set")) { var v = b.getAttribute("data-v"); c[b.getAttribute("data-set")] = /^\d+$/.test(v) ? Number(v) : v; Array.prototype.forEach.call(b.parentNode.children, function (x) { x.setAttribute("aria-pressed", String(x === b)); }); change(); return; }
      var card = b.closest("[data-id]"); if (!card) return; var id = card.getAttribute("data-id");
      if (b.hasAttribute("data-load")) { c = clean(st.list().filter(function (s) { return s.id === id; })[0].config); d.getElementById("sl-mix").innerHTML = mixer(c, extras(doc)); change(); d.getElementById("sl-mix").scrollIntoView({ block: "start" }); }
      if (b.hasAttribute("data-advance")) { st.advance(id, doc); drawMine(); }
      if (b.hasAttribute("data-remove") && root.confirm("Strategie löschen?")) { st.remove(id); drawMine(); }
    });
    root.fetch(DATA, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("HTTP_" + r.status); return r.json(); }).then(function (x) {
      if (validate(x)) throw new Error("SCHEMA"); doc = x; draw();
      /* Backtest: nur mit Anmeldung fragen; jede Ablehnung bleibt still (kein Hinweis für Konten ohne Rolle). */
      var S = root.VUSavedSearches; if (!S || !S.account) return;
      return S.account().then(function (A) { return A ? A.get(PANEL, { timeoutMs: 60000 }) : null; }).then(function (r) { return r && r.ok ? unpack(r.data) : null; }).then(function (p) { if (p) { panel = p; results(); } }).catch(function () { /* still */ });
    }).catch(function () { main.innerHTML = U.blank("Das Strategie-Labor ist gerade nicht erreichbar. Bitte später noch einmal laden."); });
  }
  return { DATA: DATA, PANEL: PANEL, FACTORS: FACTORS, PRESETS: PRESETS, HOUSE: HOUSE, fromHash: fromHash, period: period, clean: clean, rank: rank, choose: choose, bySector: bySector, parse: parse, xray: xray, xrayView: xrayView, follow: follow, addMonths: addMonths, validate: validate, store: store, honesty: honesty, unpack: unpack, listing: listing, mixer: mixer, mine: mine, backtest: backtest, start: start };
});
