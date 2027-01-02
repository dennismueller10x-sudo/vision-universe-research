/* =========================================================================
   VISION UNIVERSE — portfolios/rueckblick/rueckblick.js    Rückblick: Regeln gegen den S&P 500

   Zeigt Verlaufskurven fester Aktien-Regeln (Rückrechnung) je Aktienwelt als Chart, dazu den heutigen Bestand. Liest genau ein Artefakt
   (portfolio-rueckblick-1.2.0, Erzeuger scripts/portfolios/rueckblick-export.mjs aus dem Forschungslauf
   docs/research/backtest2/PROTOKOLL.md §4af). Öffentliche Renditeaussage: Zahlen erscheinen nur mit
   state = PUBLISHED (Owner-Freigabe, CLAUDE.md); vorher und ohne Datei steht nur ein Satz.
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VURueckblick = api;
  if (root.document && root.document.getElementById("rb-main")) api.start(root.document, root.VU_RUECKBLICK_VORSCHAU || null);
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";
  var DATA = "/portfolios/data/rueckblick-v1.json", SCHEMA = "portfolio-rueckblick-1.2.0", START = 10000, YEAR = 365.25 * 864e5;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function num(v, d) { return v.toLocaleString("de-DE", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function pct(v, d, sign) { var t = num(Math.abs(v) * 100, d == null ? 1 : d); return (/^0(,0+)?$/.test(t) ? "" : v < 0 ? "−" : sign ? "+" : "") + t + " %"; }
  function money(v) { return num(v >= 1e4 ? Math.round(v / 100) * 100 : Math.round(v / 10) * 10) + " $"; }
  function dDe(d) { return d.slice(8, 10) + "." + d.slice(5, 7) + "." + d.slice(0, 4); }

  /* ---------------------------------------------------------------- Rechnung (rein, testbar): points = [[Datum, Wert], …] */
  function cagr(p) { var a = p[0], b = p[p.length - 1], y = (Date.parse(b[0]) - Date.parse(a[0])) / YEAR; return y > 0 ? Math.pow(b[1] / a[1], 1 / y) - 1 : 0; }
  function drawdown(p) { var hi = -Infinity; return p.map(function (x) { hi = Math.max(hi, x[1]); return [x[0], x[1] / hi - 1]; }); }
  function maxLoss(p) { return drawdown(p).reduce(function (m, x) { return Math.min(m, x[1]); }, 0); }
  function years(p) {
    var last = {}, order = []; p.forEach(function (x) { var y = x[0].slice(0, 4); if (!(y in last)) order.push(y); last[y] = x[1]; });
    return order.slice(1).map(function (y, i) { return [y, last[y] / last[order[i]] - 1]; });
  }
  function window_(p, n) { if (!n) return p; var end = p[p.length - 1][0], from = (+end.slice(0, 4) - n) + end.slice(4), i = p.findIndex(function (x) { return x[0] >= from; }); return p.slice(Math.max(0, i)); }
  function rebase(p) { return p.map(function (x) { return [x[0], x[1] / p[0][1]]; }); }
  function relative(p, ref) { return p.map(function (x, i) { return [x[0], x[1] / ref[i][1]]; }); }
  function summary(p, ref) {
    var a = years(p), b = years(ref);
    return { cagr: cagr(p), loss: maxLoss(p), end: p[p.length - 1][1] / p[0][1], years: a, ahead: a.filter(function (x, i) { return x[1] > b[i][1]; }).length };
  }
  function logTicks(lo, hi) { var out = [], e = Math.floor(Math.log10(lo)) - 1; for (; e < 9; e++) [1, 2, 5].forEach(function (k) { var v = k * Math.pow(10, e); if (v >= lo && v <= hi) out.push(v); }); return out; }
  function validate(d) {
    if (!d || d.schema !== SCHEMA || !Array.isArray(d.dates) || !Array.isArray(d.welten) || !d.welten.length) return "SCHEMA";
    var n = d.dates.length; return d.welten.every(function (w) { return w.vergleich && w.depots.length && w.depots.concat(w.vergleich).every(function (s) { return s.werte.length === n && s.werte.every(function (v) { return v > 0; }); }); }) ? null : "PUNKTE";
  }
  /** Linie als [[Datum, Wert], …]; einmal gebaut und gemerkt. */
  function points(d, s) { return s.points || (s.points = d.dates.map(function (x, i) { return [x, s.werte[i]]; })); }

  /* ---------------------------------------------------------------- Ansicht */
  var RANGES = [["Max", 0], ["10J", 10], ["5J", 5], ["3J", 3]];
  function chart(svg, tip, main, ref, o) {
    var W = Math.max(280, svg.clientWidth || 340), H = o.h, L = 4, R = o.right, T = 14, B = 24, all = main.concat(ref || []).map(function (x) { return x[1]; });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), f = o.log ? Math.log : function (v) { return v; };
    if (o.log) { lo *= 0.94; hi *= 1.06; } else { hi = 0; lo *= 1.05; }
    var t0 = Date.parse(main[0][0]), t1 = Date.parse(main[main.length - 1][0]);
    var X = function (d) { return L + (Date.parse(d) - t0) / (t1 - t0) * (W - L - R); }, Y = function (v) { return T + (f(hi) - f(v)) / (f(hi) - f(lo)) * (H - T - B); };
    var path = function (p) { return p.map(function (x, i) { return (i ? "L" : "M") + X(x[0]).toFixed(1) + " " + Y(x[1]).toFixed(1); }).join(""); };
    var ticks = o.ticks(lo, hi), g = ticks.map(function (v) { var y = Y(v).toFixed(1); return '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="var(--hair)"/><text x="' + (W - R + 8) + '" y="' + (+y + 4) + '">' + esc(o.fmt(v)) + "</text>"; }).join("");
    var y0 = +main[0][0].slice(0, 4), y1 = +main[main.length - 1][0].slice(0, 4), step = Math.max(1, Math.ceil((y1 - y0) / Math.floor((W - R) / 62)));
    for (var y = y0 + 1; y <= y1; y += step) { var x = X(y + "-01-01"); if (x > L + 14 && x < W - R - 12) g += '<text text-anchor="middle" x="' + x.toFixed(1) + '" y="' + (H - 6) + '">' + y + "</text>"; }
    var base = o.base != null ? Y(o.base) : H - B;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("height", H);
    svg.innerHTML = g + '<path d="' + path(main) + "L" + X(main[main.length - 1][0]).toFixed(1) + " " + base + "L" + L + " " + base + 'Z" fill="var(--fill)"/>' +
      (ref ? '<path d="' + path(ref) + '" fill="none" stroke="var(--ref)" stroke-width="2" stroke-linejoin="round"/>' : "") +
      '<path d="' + path(main) + '" fill="none" stroke="var(--line)" stroke-width="2" stroke-linejoin="round"/><g class="rb-x"></g>';
    var mark = svg.querySelector(".rb-x"), at = main.length - 1;
    function show(i) {
      at = Math.max(0, Math.min(main.length - 1, i)); var x = X(main[at][0]);
      mark.innerHTML = '<line x1="' + x + '" x2="' + x + '" y1="' + T + '" y2="' + (H - B) + '" stroke="var(--mut)"/>' + (ref ? '<circle cx="' + x + '" cy="' + Y(ref[at][1]) + '" r="4" fill="var(--ref)" stroke="var(--t)" stroke-width="2"/>' : "") + '<circle cx="' + x + '" cy="' + Y(main[at][1]) + '" r="5" fill="var(--line)" stroke="var(--t)" stroke-width="2"/>';
      tip.innerHTML = o.tip(at); tip.hidden = false; tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x < W / 2 ? x + 12 : x - tip.offsetWidth - 12)) + "px";
    }
    function hide() { mark.innerHTML = ""; tip.hidden = true; }
    function move(e) { var r = svg.getBoundingClientRect(), t = t0 + (e.clientX - r.left - L) / (W - L - R) * (t1 - t0), a = 0, b = main.length - 1; while (a < b) { var m = (a + b) >> 1; if (Date.parse(main[m][0]) < t) a = m + 1; else b = m; } show(a); }
    svg.onpointermove = move; svg.onpointerdown = move; svg.onpointerleave = hide; svg.onblur = hide;
    svg.onkeydown = function (e) { var d = { ArrowLeft: -4, ArrowRight: 4, Home: -1e6, End: 1e6 }[e.key]; if (d) { e.preventDefault(); show(at + d); } };
  }
  function seg(name, items, on) { return '<div class="rb-seg" role="group" aria-label="' + name + '">' + items.map(function (x) { return '<button type="button" data-' + x[2] + '="' + x[1] + '" aria-pressed="' + (x[1] === on) + '">' + x[0] + "</button>"; }).join("") + "</div>"; }
  function pickWorld(d, st) { return d.welten.find(function (x) { return x.id === st.w; }) || d.welten[0]; }
  function pickDepot(w, st) { return w.depots.find(function (x) { return x.id === st.id; }) || w.depots[0]; }
  function compare(d, w, id, all) {
    var v = points(d, w.vergleich), ref = cagr(v), rows = w.depots.map(function (s) { var p = points(d, s); return { s: s, c: cagr(p), l: maxLoss(p) }; }).sort(function (a, b) { return b.c - a.c; });
    var max = Math.max(ref, rows[0].c), wide = function (x) { return Math.max(0, x / max * 100).toFixed(1); }, show = all ? rows : rows.slice(0, 10), ahead = rows.filter(function (r) { return r.c > ref; }).length;
    return '<p class="rb-lead">' + ahead + " von " + rows.length + " Regeln lagen im Rückblick vor dem " + esc(w.vergleich.name) + ". Der Strich zeigt ihn.</p>" + '<div class="rb-cmp"><div class="rb-row is-ref"><b>' + esc(w.vergleich.name) + '</b><span class="rb-v">' + pct(ref) + " <small>größter Verlust " + pct(maxLoss(v), 0) + '</small></span><span class="rb-w"><i style="width:' + wide(ref) + '%"></i></span></div>' +
      show.map(function (r) { return '<button type="button" data-id="' + esc(r.s.id) + '" aria-pressed="' + (r.s.id === id) + '"><b>' + esc(r.s.name) + '</b><span class="rb-v">' + pct(r.c) + ' <small>größter Verlust ' + pct(r.l, 0) + '</small></span><span class="rb-w"><i style="width:' + wide(r.c) + '%"></i><u style="left:' + wide(ref) + '%"></u></span></button>'; }).join("") + "</div>" +
      (rows.length > 10 ? '<button type="button" class="rb-more" data-all="1" aria-expanded="' + !!all + '">' + (all ? "Weniger zeigen" : "Alle " + rows.length + " Regeln zeigen") + "</button>" : "");
  }
  function probe(d, w) {
    var q = d.probe, r = q && q.welten[w.id], vn = esc(w.vergleich.name); if (!r) return "";
    return '<section class="rb-tile"><h2>Hätte man den Sieger vorher erkannt?</h2><p class="rb-lead">Im Nachhinein ist die beste Regel leicht zu finden. Deshalb die Gegenprobe: jedes Jahr nur die drei Regeln, die bis dahin vorn lagen, zu gleichen Teilen, ab ' + q.ab + '.</p><div class="rb-fig rb-two"><div><span class="rb-key"><i></i>Bisherige Sieger, pro Jahr</span><span class="rb-num">' + pct(r.rendite) + '</span></div><div><span class="rb-key is-ref"><i></i>' + vn + ', pro Jahr</span><span class="rb-num is-ref">' + pct(r.index) + '</span></div></div><p class="rb-lead">Größter Verlust auf Monatsbasis ' + pct(r.verlust, 0) + ". Von " + q.depots + " gerechneten Depots aus allen Aktienwelten " + (q.gesichert ? (q.gesichert === 1 ? "ist eines" : "sind " + q.gesichert) : "ist keines") + " statistisch gegen Zufall gesichert.</p></section>";
  }
  /** Was das gewählte Depot jetzt hält, dazu die Rendite seit dem Start des Mitlaufs (nur echte Monate). */
  function holdings(d, w, s) {
    if (!s.bestand) return ""; var q = s.bestand, etf = !s.live, a = 1, b = 1, sum = q.reduce(function (m, x) { return m + x[1]; }, 0), vn = "S&amp;P 500"; (s.live || []).forEach(function (x) { a *= 1 + x[1]; b *= 1 + x[2]; });
    var same = q.every(function (x) { return Math.abs(x[1] - q[0][1]) < 1e-3; });
    return '<section class="rb-tile"><h2>' + (etf ? "Diese Fonds hält das Depot" : "Diese Aktien hält das Depot") + '</h2><p class="rb-lead">' + (q.length ? q.length + (etf ? " Fonds" : q.length === 1 ? " Aktie" : " Aktien") + (same && q.length > 1 ? " mit je " + pct(q[0][1], q[0][1] * 100 % 1 > 0.05 ? 1 : 0) : "") + ", Stand " + dDe(w.stand) + "." + (sum < 0.995 ? " Der Rest liegt bar." : "") : "Stand " + dDe(w.stand) + ": Die Regel hält gerade nichts, das Geld liegt bar.") + "</p>" +
      (q.length ? '<ul class="rb-hold">' + q.map(function (x) { return "<li><b>" + esc(d.namen[x[0]] || x[0].replace("_", ".")) + "</b><span>" + esc(x[0].replace("_", ".")) + "</span>" + (same ? (x[2] ? "<em>Rein</em>" : "") : "<em>" + pct(x[1], x[1] * 100 % 1 > 0.05 ? 1 : 0) + "</em>") + "</li>"; }).join("") + "</ul>" : "") +
      (etf ? "" : s.live.length ? '<div class="rb-fig rb-two"><div><span class="rb-key"><i></i>Seit ' + dDe(w.start) + ' live</span><span class="rb-num">' + pct(a - 1, 1, true) + '</span></div><div><span class="rb-key is-ref"><i></i>' + vn + '</span><span class="rb-num is-ref">' + pct(b - 1, 1, true) + "</span></div></div>" : '<p class="rb-lead">Das Depot läuft seit ' + dDe(w.start) + " live mit. Die erste echte Rendite steht nach dem nächsten Monatsschluss hier.</p>") + "</section>";
  }
  function view(d, st) {
    var w = pickWorld(d, st), s = pickDepot(w, st), ref = points(d, w.vergleich), vn = esc(w.vergleich.name), full = summary(points(d, s), ref), a = d.dates[0], z = d.dates[d.dates.length - 1], fams = w.depots.map(function (x) { return x.familie; }).filter(function (x, i, l) { return l.indexOf(x) === i; }), fam = st.fam || s.familie;
    var yr = years(ref), best = full.years.reduce(function (m, x) { return x[1] > m[1] ? x : m; }), worst = full.years.reduce(function (m, x) { return x[1] < m[1] ? x : m; });
    return '<header><p class="rb-tag">' + esc(d.label) + (d.state === "PUBLISHED" ? "" : " · interne Vorschau") + '</p><h1>Was wäre aus 10.000 $ geworden?</h1><p class="rb-lead">Einfache Regeln, zurückgerechnet von ' + dDe(a) + " bis " + dDe(z) + " und verglichen mit dem " + vn + " samt Dividenden.</p></header>" +
      '<div class="rb-world">' + seg("Aktienwelt", d.welten.map(function (x) { return [esc(x.kurz), x.id, "world"]; }), w.id) + "</div>" +
      '<div class="rb-chips is-fam" role="group" aria-label="Art der Regel">' + fams.map(function (x) { return '<button type="button" data-fam="' + esc(x) + '" aria-pressed="' + (x === fam) + '">' + esc(x) + "</button>"; }).join("") + "</div>" +
      '<div class="rb-chips is-rule" role="group" aria-label="Regel">' + w.depots.filter(function (x) { return x.familie === fam; }).map(function (x) { return '<button type="button" data-id="' + esc(x.id) + '" aria-pressed="' + (x === s) + '">' + esc(x.name) + "</button>"; }).join("") + "</div>" +
      '<section class="rb-tile" aria-label="Verlauf"><p class="rb-lead" style="margin:0 0 14px!important">' + esc(s.rule) + '</p><div class="rb-fig" id="rb-fig"></div><div class="rb-bar">' + seg("Darstellung", [["Wertentwicklung", "wert", "mode"], ["Relativ zum " + vn, "relativ", "mode"]], st.mode) + seg("Zeitraum", RANGES.map(function (r) { return [r[0], String(r[1]), "range"]; }), String(st.range)) +
      '</div><div class="rb-plot"><svg id="rb-c1" tabindex="0" role="img" aria-label="Verlauf ' + esc(s.name) + ' gegen ' + vn + ', Pfeiltasten zeigen Werte"></svg><div class="rb-tip" id="rb-t1" hidden></div></div></section>' +
      '<div class="rb-stats">' + [["Rendite pro Jahr", pct(full.cagr), w.vergleich.name + ": " + pct(cagr(ref))], ["Größter Verlust", pct(full.loss, 0), w.vergleich.name + ": " + pct(maxLoss(ref), 0)], ["Jahre vor dem " + w.vergleich.name, full.ahead + " von " + yr.length, yr[0][0] + " bis " + yr[yr.length - 1][0]], ["Bestes und schlechtestes Jahr", pct(best[1], 0, true), worst[0] + ": " + pct(worst[1], 0, true)]].map(function (x) { return '<div class="rb-tile"><span>' + esc(x[0]) + "</span><strong>" + esc(x[1]) + "</strong><span>" + esc(x[2]) + "</span></div>"; }).join("") + "</div>" +
      holdings(d, w, s) + '<section class="rb-tile"><h2>So weit lag das Depot im Minus</h2><p class="rb-lead">Abstand zum letzten Höchststand. Null heißt: neuer Höchststand.</p><div class="rb-plot"><svg id="rb-c2" tabindex="0" role="img" aria-label="Rückgang vom Höchststand ' + esc(s.name) + '"></svg><div class="rb-tip" id="rb-t2" hidden></div></div></section>' +
      '<section class="rb-tile"><h2>Alle Regeln im Vergleich</h2>' + compare(d, w, s.id, st.all) + "</section>" + probe(d, w) +
      '<section class="rb-tile"><h2>Jahr für Jahr</h2><table><thead><tr><th scope="col">Jahr</th><th scope="col">' + esc(s.name) + '</th><th scope="col">' + vn + '</th><th scope="col">Abstand</th></tr></thead><tbody>' + full.years.slice().reverse().map(function (x, i) { var r = yr[yr.length - 1 - i][1], c = function (v) { return '<td class="' + (v < 0 ? "rb-neg" : "") + '">' + pct(v, 0, true) + "</td>"; }; return "<tr><td>" + x[0] + "</td>" + c(x[1]) + c(r) + c(x[1] - r) + "</tr>"; }).join("") + "</tbody></table></section>" +
      '<section class="rb-tile"><h2>So ist gerechnet</h2><ul>' + d.regeln.map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("") + '</ul></section><p class="rb-foot">' + esc(d.hinweis) + "</p>";
  }
  function draw(doc, d, st) {
    var w = pickWorld(d, st), s = pickDepot(w, st), vn = esc(w.vergleich.name), $ = function (i) { return doc.getElementById(i); }, p = rebase(window_(points(d, s), st.range)), r = rebase(window_(points(d, w.vergleich), st.range)), rel = relative(p, r), n = p.length - 1, isRel = st.mode === "relativ";
    $("rb-fig").innerHTML = isRel ? '<div><span class="rb-key"><i></i>Abstand zum ' + vn + ', insgesamt</span><span class="rb-num">' + pct(rel[n][1] - 1, 0, true) + "</span></div>"
      : '<div><span class="rb-key"><i></i>' + esc(s.name) + '</span><span class="rb-num">' + money(p[n][1] * START) + '</span></div><div><span class="rb-key is-ref"><i></i>' + vn + '</span><span class="rb-num is-ref">' + money(r[n][1] * START) + "</span></div>";
    var one = p.map(function (x) { return [x[0], 1]; });
    chart($("rb-c1"), $("rb-t1"), isRel ? rel : p, isRel ? one : r, { h: 330, right: 72, log: true, base: isRel ? 1 : null,
      ticks: function (lo, hi) { var t = logTicks(lo * START, hi * START).map(function (v) { return v / START; }); if (t.length < 3) { t = []; for (var k = 1; k < 40; k++) { var v = k * 0.2; if (v >= lo && v <= hi) t.push(v); } } return t; },
      fmt: function (v) { return isRel ? pct(v - 1, 0, true) : num(v * START) + " $"; },
      tip: function (i) { return "<b>" + dDe(p[i][0]) + "</b><br>" + (isRel ? "Abstand " + pct(rel[i][1] - 1, 0, true) : esc(s.name) + " <b>" + money(p[i][1] * START) + "</b><br>" + vn + " <b>" + money(r[i][1] * START) + "</b>"); } });
    var a = drawdown(p), b = drawdown(r);
    chart($("rb-c2"), $("rb-t2"), a, b, { h: 210, right: 52, log: false, base: 0, ticks: function (lo) { var o = []; for (var v = 0; v >= lo; v -= 0.1) o.push(v); return o.length > 5 ? o.filter(function (_, i) { return i % 2 === 0; }) : o; }, fmt: function (v) { return pct(v, 0); }, tip: function (i) { return "<b>" + dDe(p[i][0]) + "</b><br>" + esc(s.name) + " <b>" + pct(a[i][1], 0) + "</b><br>" + vn + " <b>" + pct(b[i][1], 0) + "</b>"; } });
  }
  function mount(doc, d) {
    var el = doc.getElementById("rb-main"), st = { w: d.welten[0].id, id: d.welten[0].depots[0].id, fam: null, mode: "wert", range: 0, all: false };
    function render(focus) {
      var rails = [".is-fam", ".is-rule", ".rb-world"], left = rails.map(function (q) { var x = el.querySelector(q); return x ? x.scrollLeft : 0; }); el.innerHTML = view(d, st); rails.forEach(function (q, i) { el.querySelector(q).scrollLeft = left[i]; }); draw(doc, d, st);
      if (focus) { var f = el.querySelector(focus); if (f) f.focus({ preventScroll: true }); }
    }
    el.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return; var x = b.dataset;
      if (x.id) { var low = !!b.closest(".rb-cmp"); st.id = x.id; st.fam = null; render('.is-rule [data-id="' + x.id + '"]'); var on = el.querySelector(".is-fam [aria-pressed=true]"); if (low && on) on.scrollIntoView({ block: "nearest", inline: "center" }); if (low) el.querySelector(".rb-tile").scrollIntoView({ block: "center" }); }
      else if (x.world) { st.w = x.world; st.fam = null; st.id = pickDepot(pickWorld(d, st), st).id; render('[data-world="' + x.world + '"]'); } else if (x.all) { st.all = !st.all; render("[data-all]"); }
      else if (x.fam) { st.fam = x.fam; st.id = pickWorld(d, st).depots.find(function (q) { return q.familie === x.fam; }).id; render('[data-fam="' + x.fam + '"]'); el.querySelector(".is-rule").scrollLeft = 0; }
      else if (x.mode) { st.mode = x.mode; render('[data-mode="' + x.mode + '"]'); } else if (x.range) { st.range = +x.range; render('[data-range="' + x.range + '"]'); }
    });
    render(); var w = el.clientWidth; if (root.ResizeObserver) { var ro = new root.ResizeObserver(function () { if (Math.abs(el.clientWidth - w) > 1) { w = el.clientWidth; draw(doc, d, st); } }); ro.observe(el); }
  }
  function closed(doc) { doc.getElementById("rb-main").innerHTML = '<header><h1>Rückblick</h1><p class="rb-lead">Dieser Bereich ist noch nicht freigegeben.</p></header>'; }
  function start(doc, preview) {
    if (preview) return validate(preview) ? closed(doc) : mount(doc, preview);
    return root.fetch(DATA).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { if (validate(d) || d.state !== "PUBLISHED") closed(doc); else mount(doc, d); }).catch(function () { closed(doc); });
  }
  return { SCHEMA: SCHEMA, start: start, view: view, validate: validate, cagr: cagr, maxLoss: maxLoss, drawdown: drawdown, years: years, rebase: rebase, relative: relative, range: window_, summary: summary, logTicks: logTicks, pct: pct };
});
