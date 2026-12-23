/* =========================================================================
   VISION UNIVERSE — portfolios/rueckblick/rueckblick.js    Rückblick: Regeln gegen den S&P 500

   Zeigt Verlaufskurven fester Faktor-Regeln (Rückrechnung) als Chart. Liest genau ein Artefakt
   (portfolio-rueckblick-1.0.0, Erzeuger scripts/portfolios/rueckblick-export.mjs aus dem Forschungslauf
   docs/research/backtest2/PROTOKOLL.md §4ae). Öffentliche Renditeaussage: Zahlen erscheinen nur mit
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
  var DATA = "/portfolios/data/rueckblick-v1.json", SCHEMA = "portfolio-rueckblick-1.0.0", START = 10000, YEAR = 365.25 * 864e5;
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
    if (!d || d.schema !== SCHEMA || !Array.isArray(d.depots) || !d.depots.length || !d.vergleich) return "SCHEMA";
    return d.depots.concat(d.vergleich).every(function (s) { return s.points.length === d.vergleich.points.length && s.points.every(function (p, i) { return p[0] === d.vergleich.points[i][0] && p[1] > 0; }); }) ? null : "PUNKTE";
  }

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
  function compare(d, id) {
    var ref = cagr(d.vergleich.points), rows = d.depots.map(function (s) { return { s: s, c: cagr(s.points), l: maxLoss(s.points) }; }).sort(function (a, b) { return b.c - a.c; });
    var max = Math.max(ref, rows[0].c), w = function (v) { return Math.max(0, v / max * 100).toFixed(1); };
    return rows.map(function (r) { return '<button type="button" data-id="' + esc(r.s.id) + '" aria-pressed="' + (r.s.id === id) + '"><b>' + esc(r.s.name) + '</b><span class="rb-v">' + pct(r.c) + ' <small>· größter Verlust ' + pct(r.l, 0) + '</small></span><span class="rb-w"><i style="width:' + w(r.c) + '%"></i><u style="left:' + w(ref) + '%"></u></span></button>'; }).join("") +
      '<div class="rb-row is-ref"><b>S&amp;P 500</b><span class="rb-v">' + pct(ref) + " <small>· größter Verlust " + pct(maxLoss(d.vergleich.points), 0) + '</small></span><span class="rb-w"><i style="width:' + w(ref) + '%"></i></span></div>';
  }
  function view(d, st) {
    var s = d.depots.find(function (x) { return x.id === st.id; }) || d.depots[0], full = summary(s.points, d.vergleich.points), a = d.vergleich.points[0][0], z = d.vergleich.points[d.vergleich.points.length - 1][0];
    var yr = years(d.vergleich.points), best = full.years.reduce(function (m, x) { return x[1] > m[1] ? x : m; }), worst = full.years.reduce(function (m, x) { return x[1] < m[1] ? x : m; });
    return '<header><p class="rb-tag">' + esc(d.label) + (d.state === "PUBLISHED" ? "" : " · interne Vorschau") + '</p><h1>Was wäre aus 10.000 $ geworden?</h1><p class="rb-lead">Einfache Regeln, zurückgerechnet von ' + dDe(a) + " bis " + dDe(z) + " und verglichen mit dem S&amp;P 500 samt Dividenden.</p></header>" +
      '<div class="rb-chips" role="group" aria-label="Regel">' + d.depots.map(function (x) { return '<button type="button" data-id="' + esc(x.id) + '" aria-pressed="' + (x === s) + '">' + esc(x.name) + "</button>"; }).join("") + "</div>" +
      '<section class="rb-tile" aria-label="Verlauf"><p class="rb-lead" style="margin:0 0 14px!important">' + esc(s.rule) + '</p><div class="rb-fig" id="rb-fig"></div><div class="rb-bar">' + seg("Darstellung", [["Wertentwicklung", "wert", "mode"], ["Relativ zum S&amp;P 500", "relativ", "mode"]], st.mode) + seg("Zeitraum", RANGES.map(function (r) { return [r[0], String(r[1]), "range"]; }), String(st.range)) +
      '</div><div class="rb-plot"><svg id="rb-c1" tabindex="0" role="img" aria-label="Verlauf ' + esc(s.name) + ' gegen S&amp;P 500, Pfeiltasten zeigen Werte"></svg><div class="rb-tip" id="rb-t1" hidden></div></div></section>' +
      '<div class="rb-stats">' + [["Rendite pro Jahr", pct(full.cagr), "S&P 500: " + pct(cagr(d.vergleich.points))], ["Größter Verlust", pct(full.loss, 0), "S&P 500: " + pct(maxLoss(d.vergleich.points), 0)], ["Jahre vor dem S&P 500", full.ahead + " von " + yr.length, yr[0][0] + " bis " + yr[yr.length - 1][0]], ["Bestes und schlechtestes Jahr", pct(best[1], 0, true), worst[0] + ": " + pct(worst[1], 0, true)]].map(function (x) { return '<div class="rb-tile"><span>' + esc(x[0]) + "</span><strong>" + esc(x[1]) + "</strong><span>" + esc(x[2]) + "</span></div>"; }).join("") + "</div>" +
      '<section class="rb-tile"><h2>So weit lag das Depot im Minus</h2><p class="rb-lead">Abstand zum letzten Höchststand. Null heißt: neuer Höchststand.</p><div class="rb-plot"><svg id="rb-c2" tabindex="0" role="img" aria-label="Rückgang vom Höchststand ' + esc(s.name) + '"></svg><div class="rb-tip" id="rb-t2" hidden></div></div></section>' +
      '<section class="rb-tile"><h2>Alle Regeln im Vergleich</h2><p class="rb-lead">Rendite pro Jahr über den ganzen Zeitraum. Der Strich zeigt den S&amp;P 500.</p><div class="rb-cmp">' + compare(d, s.id) + "</div></section>" +
      '<section class="rb-tile"><h2>Jahr für Jahr</h2><table><thead><tr><th scope="col">Jahr</th><th scope="col">' + esc(s.name) + '</th><th scope="col">S&amp;P 500</th><th scope="col">Abstand</th></tr></thead><tbody>' + full.years.slice().reverse().map(function (x, i) { var r = yr[yr.length - 1 - i][1], c = function (v) { return '<td class="' + (v < 0 ? "rb-neg" : "") + '">' + pct(v, 0, true) + "</td>"; }; return "<tr><td>" + x[0] + "</td>" + c(x[1]) + c(r) + c(x[1] - r) + "</tr>"; }).join("") + "</tbody></table></section>" +
      '<section class="rb-tile"><h2>So ist gerechnet</h2><ul>' + d.regeln.map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("") + '</ul></section><p class="rb-foot">' + esc(d.hinweis) + "</p>";
  }
  function draw(doc, d, st) {
    var s = d.depots.find(function (x) { return x.id === st.id; }) || d.depots[0], $ = function (i) { return doc.getElementById(i); }, p = rebase(window_(s.points, st.range)), r = rebase(window_(d.vergleich.points, st.range)), rel = relative(p, r), n = p.length - 1, isRel = st.mode === "relativ";
    $("rb-fig").innerHTML = isRel ? '<div><span class="rb-key"><i></i>Abstand zum S&amp;P 500, insgesamt</span><span class="rb-num">' + pct(rel[n][1] - 1, 0, true) + "</span></div>"
      : '<div><span class="rb-key"><i></i>' + esc(s.name) + '</span><span class="rb-num">' + money(p[n][1] * START) + '</span></div><div><span class="rb-key is-ref"><i></i>S&amp;P 500</span><span class="rb-num is-ref">' + money(r[n][1] * START) + "</span></div>";
    var one = p.map(function (x) { return [x[0], 1]; });
    chart($("rb-c1"), $("rb-t1"), isRel ? rel : p, isRel ? one : r, { h: 330, right: 72, log: true, base: isRel ? 1 : null,
      ticks: function (lo, hi) { var t = logTicks(lo * START, hi * START).map(function (v) { return v / START; }); if (t.length < 3) { t = []; for (var k = 1; k < 40; k++) { var v = k * 0.2; if (v >= lo && v <= hi) t.push(v); } } return t; },
      fmt: function (v) { return isRel ? pct(v - 1, 0, true) : num(v * START) + " $"; },
      tip: function (i) { return "<b>" + dDe(p[i][0]) + "</b><br>" + (isRel ? "Abstand " + pct(rel[i][1] - 1, 0, true) : esc(s.name) + " <b>" + money(p[i][1] * START) + "</b><br>S&amp;P 500 <b>" + money(r[i][1] * START) + "</b>"); } });
    var a = drawdown(p), b = drawdown(r);
    chart($("rb-c2"), $("rb-t2"), a, b, { h: 210, right: 52, log: false, base: 0, ticks: function (lo) { var o = []; for (var v = 0; v >= lo; v -= 0.1) o.push(v); return o.length > 5 ? o.filter(function (_, i) { return i % 2 === 0; }) : o; }, fmt: function (v) { return pct(v, 0); }, tip: function (i) { return "<b>" + dDe(p[i][0]) + "</b><br>" + esc(s.name) + " <b>" + pct(a[i][1], 0) + "</b><br>S&amp;P 500 <b>" + pct(b[i][1], 0) + "</b>"; } });
  }
  function mount(doc, d) {
    var el = doc.getElementById("rb-main"), st = { id: d.depots[0].id, mode: "wert", range: 0 };
    function render(focus) {
      var rail = el.querySelector(".rb-chips"), left = rail ? rail.scrollLeft : 0; el.innerHTML = view(d, st); el.querySelector(".rb-chips").scrollLeft = left; draw(doc, d, st);
      if (focus) { var f = el.querySelector(focus); if (f) f.focus({ preventScroll: true }); }
    }
    el.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return; var x = b.dataset;
      if (x.id) { var low = !!b.closest(".rb-cmp"); st.id = x.id; render('.rb-chips [data-id="' + x.id + '"]'); if (low) el.querySelector(".rb-tile").scrollIntoView({ block: "center" }); }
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
