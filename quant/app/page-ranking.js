/* =========================================================================
   VISION UNIVERSE QUANT — app/page-ranking.js
   Quant-Rangliste (Quant -> Aktien -> Rangliste, #/aktien/rangliste)

   Liest quant-score/ranking.json.gz (Quant Score, vu-quant-score-1.0.0, Owner-Freigabe
   19.12.2026 fuer die Rangliste); fehlt das Artefakt noch, profile-mean/ranking.json.gz
   (Gesamtwert, vu-profile-mean-1.0.0). Erzeuger: scripts/quant/build-factor-evidence.mjs.
   Nichts wird im Browser berechnet: Wert und Platz kommen fertig aus dem Artefakt; die
   Seite sortiert, sucht und filtert nur.
   Das Schaubild „Hoher Wert, mehr Rendite?“ liest quant/config/quant-score-bands-v1.json
   bzw. profile-mean-bands-v1.json (Forschungslauf, Protokoll §4ab) und erscheint nur,
   wenn die Datei „PUBLISHED“ meldet.
   Aufbau wie die Aktienseite (Kacheln, Schiene, aufklappbare Zeilen; Stile in stock.css).
   Wortwahl nach docs/legal/WORTWAHL.md: Reihenfolge nach Regel, kein "beste Aktien".
   ========================================================================= */
(function (global) {
  "use strict";
  var X = global.QX, el = X.el;
  /* SIC-Abteilungen (Standard Industrial Classification), nicht GICS. */
  var DIVISION = { A: "Land- und Forstwirtschaft, Fischerei", B: "Bergbau", C: "Baugewerbe", D: "Verarbeitendes Gewerbe", E: "Transport, Kommunikation, Versorger",
    F: "Großhandel", G: "Einzelhandel", H: "Finanzen, Versicherung, Immobilien", I: "Dienstleistungen", J: "Öffentliche Verwaltung" };
  var SHORT = { A: "Landwirtschaft", B: "Bergbau", C: "Bau", D: "Industrie", E: "Versorger & Transport", F: "Großhandel", G: "Einzelhandel", H: "Finanzen", I: "Dienstleistungen", J: "Verwaltung" };
  var MODES = {
    score: { key: "score", label: "Quant Score", bands: "/quant/config/quant-score-bands-v1.json", schema: "quant-score-bands-1.0.0" },
    mean: { key: "mean", label: "Gesamtwert", bands: "/quant/config/profile-mean-bands-v1.json", schema: "profile-mean-bands-1.0.0" }
  };
  var FACTOR_COLS = [["profitability", "Verdient gut"], ["growth", "Ist gewachsen"], ["quality", "Solide Bilanz & Gewinne"],
    ["momentum", "Kurs lief gut"], ["value", "Preis im Branchenvergleich"], ["risk", "Ruhig für die Branche"]];
  var FACTORS = FACTOR_COLS, WEIGHT_LABEL = { revisions: "Erwartungstrend" };
  FACTOR_COLS.forEach(function (c) { WEIGHT_LABEL[c[0]] = c[1]; });
  var PAGE = 50, TOP = 5, HIGH = 75;
  var SENTENCE = "Durchschnitt der Profilwerte. Rückwärts geprüft: Aktien mit hohem Gesamtwert lagen früher nicht besser als der Markt – er beschreibt das Profil, er sagt nichts über künftige Kurse.";
  var SCORE_SENTENCE = "Gewichteter Durchschnitt der Profilwerte. Rückwärts geprüft: Aktien mit hohem Quant Score lagen früher nicht über dem S&P 500 – er beschreibt das Profil, er sagt nichts über künftige Kurse.";
  var BAND_LABELS = ["Top 20 %", "20–40 %", "40–60 %", "60–80 %", "80–100 %"];

  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function num(v) { return typeof v === "number" ? String(Math.round(v)) : "–"; }
  function pct(v) { return (Math.round(v * 1000) / 10).toFixed(1).replace(".", ",") + " %"; }
  function de(n) { return Number(n).toLocaleString("de-DE"); }
  function dateDe(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); return m ? m[3] + "." + m[2] + "." + m[1] : String(iso || ""); }
  function logo(t) { var U = global.VUUI; return U && U.logo ? U.logo(t) : '<span class="vu-logo-tile" aria-hidden="true">' + esc(String(t).slice(0, 5)) + "</span>"; }
  function strongest(r, n) { return FACTORS.filter(function (c) { return typeof r[c[0]] === "number"; }).sort(function (a, b) { return r[b[0]] - r[a[0]]; }).slice(0, n); }
  function html(tag, cls, inner) { var n = document.createElement(tag); if (cls) n.className = cls; n.innerHTML = inner; return n; }

  /* Schaubild: nur mit veröffentlichter, geordneter Messung. */
  function validBands(b) {
    return !!b && (b.schemaVersion === MODES.mean.schema || b.schemaVersion === MODES.score.schema) && b.state === "PUBLISHED" && Array.isArray(b.bands) && b.bands.length === 5 &&
      b.bands.every(function (v) { return typeof v === "number" && isFinite(v); }) && typeof b.benchmark === "number" && b.bands[0] > b.bands[4];
  }
  function bandsExplain(b, label) {
    return "„Oben“ ist das Fünftel der Aktien mit dem höchsten " + label + ", „unten“ das Fünftel mit dem niedrigsten. " +
      "Jeden Monat wurde neu sortiert, jede Gruppe einen Monat gehalten, jede Aktie mit gleichem Gewicht. " +
      "Die Säulen zeigen, was jede Gruppe so von " + b.from + " bis " + b.to + " pro Jahr gebracht hätte, " + b.costs + ". Die gestrichelte Linie ist der " + b.benchmarkLabel + " im selben Zeitraum (" + pct(b.benchmark) + "). " +
      "Die Zahl gilt für die ganze Gruppe aus mehreren hundert Aktien, nicht für eine einzelne Aktie, und nicht für Kaufen und Liegenlassen. " + b.universe + " " +
      "Rückrechnung, Forschung, nicht zertifiziert. Vergangenheit, keine Prognose und keine Anlageempfehlung.";
  }
  function chart(b, label) {
    var U = global.VUUI, H = 200, max = Math.max.apply(null, b.bands.concat([b.benchmark, 0.01])) * 1.08;
    var cols = b.bands.map(function (v, i) {
      var h = Math.max(6, Math.round(Math.max(0, v) / max * H)), inside = h >= 46 && i > 0;
      return '<div class="kr-col' + (i === 0 ? " is-hi" : "") + '">' + (inside ? "" : '<b class="vu-num">' + pct(v) + "</b>") + '<i style="height:' + h + 'px">' + (inside ? '<b class="vu-num">' + pct(v) + "</b>" : "") + "</i></div>";
    }).join("");
    var line = '<div class="kr-spx" style="bottom:' + Math.round(b.benchmark / max * H) + 'px"><span>' + esc(b.benchmarkLabel) + " · " + pct(b.benchmark) + "</span></div>";
    var q = U && U.q && U.bindHelp ? U.q(bandsExplain(b, label), "So liest du das Schaubild") : "";
    var box = html("section", "kr-proof", '<div class="qk-sh kr-sh-q"><h2>Hoher Wert, mehr Rendite?</h2>' + q + "</div>" +
      '<div class="qk-tile kr-chart"><p class="kr-big">Oben <em>' + pct(b.bands[0]) + "</em> pro Jahr.<br>Unten " + pct(b.bands[4]) + ".</p>" +
      '<p class="kr-sub">' + esc(b.from + " bis " + b.to + " · " + b.costs + " · jeden Monat neu sortiert") + "</p>" +
      '<div class="kr-cols" role="img" aria-label="' + esc("Rendite pro Jahr je Fünftel nach " + label + ": " + b.bands.map(function (v, i) { return BAND_LABELS[i] + " " + pct(v); }).join(", ") + "; " + b.benchmarkLabel + " " + pct(b.benchmark)) + '">' + cols + line + "</div>" +
      '<div class="kr-x">' + BAND_LABELS.map(function (l) { return "<span>" + l + "</span>"; }).join("") + '</div><p class="kr-xl">Rang nach ' + esc(label) + " · links die höchsten</p>" +
      '<p class="kr-note">Rückrechnung, Forschung, nicht zertifiziert. Keine Prognose.</p></div>' +
      '<details class="vu-more kr-about"><summary>Über dieses Schaubild</summary><div class="vu-more-body"><p>' + esc(bandsExplain(b, label)) + "</p></div></details>");
    if (q) U.bindHelp(box);
    return box;
  }

  async function render(main, ctx) {
    if (global.QXLoadStockCss) await global.QXLoadStockCss();
    var root = el("div", { class: "qx-stock qv-stock qk kr" });
    main.append(root);
    root.append(html("header", "kr-head", '<a class="v2-back qx-back" href="#/aktien">← Aktien</a><h1 class="kr-h1">Quant-Rangliste</h1><p class="kr-lead" data-kr-lead>Alle bewerteten US-Aktien, sortiert nach Quant Score.</p>'));
    var host = el("div", {}, [X.loading()]); root.append(host);
    /* Quant Score, sobald das Artefakt da ist; sonst der Gesamtwert wie bisher. */
    var data = ctx.api.getQuantRanking ? await ctx.api.getQuantRanking().catch(function () { return null; }) : null;
    var mode = data && data.state === "AVAILABLE" ? MODES.score : MODES.mean;
    if (mode === MODES.mean) data = await ctx.api.getProfileRanking().catch(function () { return null; });
    var bands = await fetch(mode.bands).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    host.replaceChildren();
    if (!data || data.state !== "AVAILABLE") {
      host.append(X.notice("Rangliste noch nicht veröffentlicht", "Die Werte werden mit dem nächsten Lauf der Faktordaten berechnet. Bis dahin steht hier keine Rangliste."));
      return;
    }
    var KEY = mode.key, LABEL = mode.label, COLS = [[KEY, LABEL]].concat(FACTOR_COLS);
    var ranked = data.rows.filter(function (r) { return typeof r.place === "number"; });
    var names = ctx.names || {};
    function nameOf(t) { return names[t] || t; }
    root.querySelector("[data-kr-lead]").textContent = de(data.total) + " US-Aktien, sortiert nach " + LABEL + ". Stand " + dateDe(data.asOf) + ".";

    /* 1. Heute ganz oben */
    var top = ranked.slice().sort(function (a, b) { return a.place - b.place || (a.ticker < b.ticker ? -1 : 1); }).slice(0, TOP);
    host.append(html("section", "qk-story kr-top", '<div class="qk-sh"><h2>Heute ganz oben</h2><span>Platz 1 bis ' + TOP + '</span></div><div class="qk-rail" role="list" tabindex="0" aria-label="Die ersten ' + TOP + ' Plätze">' +
      top.map(function (r, i) {
        return '<a role="listitem" class="kr-card' + (i === 0 ? " is-lime" : "") + '" href="' + esc(X.routes.aktie(r.ticker)) + '" data-vu-stock="' + esc(r.ticker) + '" data-vu-stock-name="' + esc(nameOf(r.ticker)) + '">' +
          '<span class="kr-card-h"><span class="vu-ltag">Platz ' + de(r.place) + '</span><b class="vu-num kr-card-s">' + num(r[KEY]) + "</b></span>" +
          '<span class="kr-card-id">' + logo(r.ticker) + "<span><b>" + esc(r.ticker) + "</b><small>" + esc(nameOf(r.ticker)) + "</small></span></span>" +
          '<span class="kr-card-p">' + strongest(r, 2).map(function (c) { return "▲ " + esc(c[1]) + " " + num(r[c[0]]); }).join("<br>") + "</span></a>";
      }).join("") + "</div>"));

    /* 2. Schaubild */
    if (validBands(bands) && bands.schemaVersion === mode.schema) host.append(chart(bands, LABEL));

    /* 3. Alle Aktien */
    var state = { sort: KEY, dir: -1, division: "", query: "", shown: PAGE };
    var divisions = {}; data.rows.forEach(function (r) { if (r.division) divisions[r.division] = (divisions[r.division] || 0) + 1; });
    var count = el("span", { text: de(data.rows.length) });
    var weights = data.factorWeights || {}, used = Object.keys(weights).filter(function (k) { return k !== "revisions" && weights[k] > 0; }), usedSum = used.reduce(function (a, k) { return a + weights[k]; }, 0);
    var method = mode === MODES.score
      ? SCORE_SENTENCE + " Quant Score = gewichteter Durchschnitt der vorhandenen Profilwerte (0–100). So zählen die Bereiche: " +
        used.sort(function (a, b) { return weights[b] - weights[a]; }).map(function (k) { return (WEIGHT_LABEL[k] || k) + " " + Math.round(weights[k] / usedSum * 100) + " %"; }).join(", ") +
        ". Der Bereich Erwartungstrend hat noch keine Daten und zählt nicht mit. Fehlt ein Bereich, zählen die übrigen im selben Verhältnis; ohne mindestens " + Math.round((data.minimumWeight || 0.6) * 100) +
        " % belegtes Gewicht gibt es keinen Quant Score (in der Liste „–“). Die Platzierung zählt alle " + de(data.total) + " Aktien mit Quant Score, Stand " + data.asOf +
        ". Auf der Aktienseite steht daneben der Gesamtwert (einfacher Durchschnitt ohne Gewichtung); er kann abweichen. Branche = Wirtschaftszweig nach SIC (nicht GICS). Methode " + data.methodologyVersion + ". Keine Anlageempfehlung, keine Prognose."
      : SENTENCE + " Gesamtwert = einfacher Durchschnitt der vorhandenen Profilwerte (0–100, mindestens " + data.minimumFactors + " von sechs, keine Gewichtung). Die Platzierung zählt alle " +
        de(data.total) + " Aktien mit Gesamtwert, Stand " + data.asOf + ". Branche = Wirtschaftszweig nach SIC (nicht GICS). Methode " + data.methodologyVersion + ". Keine Anlageempfehlung, keine Prognose.";
    var search = el("input", { type: "search", class: "kr-find-i", placeholder: "Aktie suchen, z. B. NVDA", "aria-label": "Aktie in der Rangliste suchen", autocomplete: "off", enterkeyhint: "search" });
    var chips = el("div", { class: "kr-chips", role: "group", "aria-label": "Branche (Wirtschaftszweig nach SIC) filtern" });
    var sortSel = el("select", { class: "qx-select kr-sort-s", "aria-label": "Sortieren nach" }, COLS.map(function (c) { return el("option", { value: c[0], text: c[1] }); }));
    var list = el("div", { class: "qk-tile qk-chap-list kr-list" });
    var end = el("p", { class: "kr-end", "aria-live": "polite" });
    var more = el("div", { class: "qx-actions" });
    var legal = global.VUUI && global.VUUI.legal ? global.VUUI.legal("ranking") : "";
    var legalBox = el("div", { class: "kr-legal" }); if (legal) legalBox.innerHTML = legal;
    host.append(el("section", { class: "qk-chaps kr-all" }, [
      el("div", { class: "qk-sh" }, [el("h2", { text: "Alle Aktien" }), count]),
      html("label", "kr-find", '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path></svg>'),
      chips, el("label", { class: "kr-sort" }, ["Sortiert nach ", sortSel]), list, end, more, legalBox,
      el("p", { class: "qx-small kr-method", text: method })
    ]));
    host.querySelector(".kr-find").append(search);

    function chip(value, label) {
      var b = el("button", { type: "button", class: "kr-chip", "aria-pressed": String(state.division === value), text: label });
      b.addEventListener("click", function () { state.division = value; state.shown = PAGE; draw(); });
      return b;
    }
    function drawChips() {
      chips.replaceChildren.apply(chips, [chip("", "Alle")].concat(Object.keys(divisions).sort(function (a, b) { return divisions[b] - divisions[a]; }).map(function (d) { return chip(d, SHORT[d] || DIVISION[d] || d); })));
    }
    function rowNode(r) {
      var d = el("details", { class: "qk-chap kr-row" });
      d.append(html("summary", "", '<span class="kr-n vu-num">' + (typeof r.place === "number" ? de(r.place) : "–") + "</span>" + logo(r.ticker) + '<span class="qk-chap-t"><b>' + esc(r.ticker) + "</b><span>" + esc(nameOf(r.ticker)) + "</span></span>" +
        '<span class="kr-s vu-num' + (typeof r[state.sort] === "number" && r[state.sort] >= HIGH ? " is-hi" : "") + '">' + num(r[state.sort]) + "</span>"));
      d.addEventListener("toggle", function () {
        if (!d.open || d.querySelector(".kr-open")) return;
        d.append(html("div", "kr-open", '<div class="qk-pbars" role="list">' + [COLS[0]].concat(strongest(r, 6), mode === MODES.score ? [["mean", "Gesamtwert (Durchschnitt, wie auf der Aktienseite)"]] : []).filter(function (c, i) { return i === 0 || typeof r[c[0]] === "number"; }).map(function (c) {
          var v = r[c[0]]; if (typeof v !== "number") return '<p class="kr-none">Kein ' + esc(c[1]) + ": Für diese Aktie fehlen zu viele Bereiche.</p>"; return '<div class="qk-pbar" role="listitem"><span class="qk-pbar-l"><span>' + esc(c[1]) + '</span><b class="vu-num">' + num(v) + '</b></span><span class="qk-bar' + (v >= HIGH ? " is-hi" : "") + '" aria-hidden="true"><i style="width:' + Math.max(0, Math.min(100, Math.round(v))) + '%"></i></span></div>';
        }).join("") + '</div><a class="kr-go" href="' + esc(X.routes.aktie(r.ticker)) + '" data-vu-stock="' + esc(r.ticker) + '" data-vu-stock-name="' + esc(nameOf(r.ticker)) + '">Zur Aktie ' + esc(r.ticker) + " ›</a>"));
      });
      return d;
    }
    var rows = [], watcher = null;
    function fill() {
      var from = list.children.length, part = rows.slice(from, state.shown).map(rowNode);
      list.append.apply(list, part);
      end.textContent = rows.length ? de(Math.min(state.shown, rows.length)) + " von " + de(rows.length) + (rows.length > state.shown ? " · beim Scrollen lädt die Liste weiter" : "") : "Keine Aktie gefunden.";
      more.replaceChildren();
      if (rows.length > state.shown) {
        var btn = el("button", { type: "button", class: "qx-btn", text: "Weitere " + Math.min(PAGE, rows.length - state.shown) + " anzeigen" });
        btn.addEventListener("click", grow); more.append(btn);
        if (watcher) { watcher.disconnect(); watcher.observe(btn); }
      }
    }
    function grow() { if (rows.length > state.shown) { state.shown += PAGE; fill(); } }
    function draw() {
      var q = state.query.trim().toLowerCase();
      rows = data.rows.filter(function (r) {
        return (!state.division || r.division === state.division) && (!q || r.ticker.toLowerCase().indexOf(q) === 0 || nameOf(r.ticker).toLowerCase().indexOf(q) >= 0);
      });
      rows.sort(function (a, b) {
        var x = a[state.sort], y = b[state.sort];
        if (x == null && y == null) return a.ticker < b.ticker ? -1 : 1;
        if (x == null) return 1; if (y == null) return -1;
        return (x - y) * state.dir || (a.ticker < b.ticker ? -1 : 1);
      });
      count.textContent = de(rows.length);
      drawChips(); list.replaceChildren(); fill();
    }
    if (typeof global.IntersectionObserver === "function") watcher = new global.IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) grow(); }, { rootMargin: "600px 0px" });
    var timer = null;
    search.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(function () { state.query = search.value; state.shown = PAGE; draw(); }, 120); });
    sortSel.addEventListener("change", function () { state.sort = sortSel.value; state.dir = -1; state.shown = PAGE; draw(); });
    draw();
  }

  global.QXRanking = { render: render, SENTENCE: SENTENCE, SCORE_SENTENCE: SCORE_SENTENCE, DIVISION: DIVISION, validBands: validBands, MODES: MODES };
})(window);
