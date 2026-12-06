/* =========================================================================
   VISION UNIVERSE QUANT — app/page-moves.js
   Stufenwechsel der Quant-Eigenschaften im ganzen Markt (Quant -> Start „Stufenwechsel“, #/aktien/wechsel)

   Liest /core/data/factor-moves-v1/feed.json (Erzeuger: products/aktie/producer/build-factor-moves.mjs, im Release gebaut).
   Ein Wechsel zählt, wenn eine Aktie drei Tagesstände in Folge in einer anderen Stufe liegt (wie „Stufen im Verlauf“ auf
   /aktie/); der Feed nennt nur Wechsel in die Stufen Stark/Sehr stark hinein oder aus ihnen heraus. Nichts wird im Browser
   berechnet; die Seite filtert und gruppiert nur. Wortwahl nach docs/legal/WORTWAHL.md: Beschreibung, keine Empfehlung.
   ========================================================================= */
(function (global) {
  "use strict";
  var X = global.QX, el = X.el, VM = global.VUQuantViewModel;
  var URL = "/core/data/factor-moves-v1/feed.json", SCHEMA = "factor-moves-1.0.0";
  var BAND = { VERY_STRONG: "Sehr stark", STRONG: "Stark", NEUTRAL: "Durchschnittlich", WEAK: "Schwach", VERY_WEAK: "Sehr schwach" };
  var TOP = { STRONG: 1, VERY_STRONG: 1 };
  var RULE = "Ein Wechsel zählt, wenn eine Aktie drei Tagesstände in Folge in einer anderen Stufe liegt; kurzes Pendeln an einer Grenze zählt nicht. Datum = erster Tag in der neuen Stufe. Stufe nach dem Rang unter den bewerteten US-Aktien (Stark ab 75 %, Sehr stark ab 90 %). Beschreibung, keine Empfehlung.";
  var feedP = null;

  function U() { return global.VUUI; }
  function esc(s) { return U() ? U().esc(s) : String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function factorName(id) { return VM && VM.FACTORS && VM.FACTORS[id] ? VM.FACTORS[id].name : id; }
  function day(iso) { return iso ? iso.slice(8, 10) + "." + iso.slice(5, 7) + "." : ""; }

  /** Feed laden und prüfen; null, wenn er fehlt oder nicht zum Vertrag passt. */
  function load() {
    if (!feedP) feedP = fetch(URL, { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (f) {
      if (!f || f.schemaVersion !== SCHEMA || !Array.isArray(f.rows)) return null;
      var rows = f.rows.map(function (r) { return { day: r[0], ticker: r[1], factor: r[2], from: r[3], to: r[4], up: !!TOP[r[4]] }; })
        .filter(function (r) { return /^\d{4}-\d{2}-\d{2}$/.test(r.day) && r.ticker && BAND[r.from] && BAND[r.to]; });
      rows.sort(function (a, b) { return a.day < b.day ? 1 : a.day > b.day ? -1 : (b.up - a.up) || (a.ticker < b.ticker ? -1 : 1); });
      return { asOf: f.asOf, from: f.from, rows: rows };
    }).catch(function () { feedP = null; return null; });
    return feedP;
  }

  function rowHtml(r, o) {
    return '<a class="qp-row" href="' + esc(X.routes.aktie(r.ticker)) + '" data-vu-stock="' + esc(r.ticker) + '" data-vu-stock-name="' + esc(o.name(r.ticker)) + '">' + (U() ? U().logo(r.ticker) : "") +
      '<span class="qp-f1"><b class="qp-b8">' + esc(o.name(r.ticker)) + '</b><span class="qp-xs qp-mut">' + esc(factorName(r.factor)) + ": " + esc(BAND[r.from]) + " → " + esc(BAND[r.to]) + "</span></span>" +
      '<span class="qp-pill' + (r.up ? "" : " qp-pill--dk") + '">' + (r.up ? "neu " : "nicht mehr ") + esc(r.up ? BAND[r.to] : BAND[r.from]) + "</span></a>";
  }

  /** Block auf dem Quant-Start: Wechsel des jüngsten Tages, zuerst hinein, dann heraus. o: { sh, name, more }. */
  function home(host, o) {
    return load().then(function (f) {
      if (!f || !f.rows.length) { host.replaceChildren(); return; }
      var last = f.rows[0].day, today = f.rows.filter(function (r) { return r.day === last; });
      var inN = today.filter(function (r) { return r.up; }).length, outN = today.length - inN;
      var list = today.filter(function (r) { return r.up; }).slice(0, 4).concat(today.filter(function (r) { return !r.up; }).slice(0, 2));
      host.innerHTML = o.sh("Stufenwechsel", "Alle " + f.rows.length.toLocaleString("de-DE"), o.more) +
        '<p class="qp-px qp-sub qp-sm qp-mut">Am ' + esc(day(last)) + " " + inN.toLocaleString("de-DE") + " Aktien neu in Stark oder Sehr stark, " + outN.toLocaleString("de-DE") + " nicht mehr – bei einer der sechs Eigenschaften, bestätigt über drei Tagesstände.</p>" +
        '<div class="qp-px"><div class="qp-tile qp-list">' + list.map(function (r) { return rowHtml(r, o); }).join("") + "</div></div>";
    });
  }

  /** Ganze Seite #/aktien/wechsel: Filter nach Richtung und Eigenschaft, gruppiert nach Tag. */
  async function render(main, ctx) {
    var name = function (t) { var n = ctx.names && ctx.names[t]; return (n && String(n).trim()) || t; };
    var page = el("div", { class: "vu-ui qv3 qk qk2 qp qp-wechsel-page" });
    main.append(page);
    page.append(el("header", { class: "qp-px", style: "padding-top:12px" }, [el("a", { class: "v2-back qx-back", href: "#/", text: "← Quant" }),
      el("p", { class: "vu-ltag", text: "Quant · Was hat sich verändert?" }),
      el("h1", { class: "qx-h1", text: "Stufenwechsel im Markt" }),
      el("p", { class: "v2-lead qx-lead", text: "Welche Aktien bei einer der sechs Eigenschaften neu in die Stufen Stark oder Sehr stark gekommen sind – und welche sie verlassen haben." })]));
    var host = el("div", {}, [X.loading()]); page.append(host);
    var f = await load();
    host.replaceChildren();
    if (!f) { host.append(X.notice("Noch keine Stufenwechsel veröffentlicht", "Die Wechsel entstehen mit dem nächsten Release aus der Historie der Quant-Eigenschaften.")); return; }
    var state = { dir: "all", factor: "" };
    var factors = {}; f.rows.forEach(function (r) { factors[r.factor] = (factors[r.factor] || 0) + 1; });
    var chips = el("div", { class: "qp-chips", role: "group", "aria-label": "Richtung" });
    [["all", "Alle"], ["in", "Neu in Stark/Sehr stark"], ["out", "Nicht mehr Stark"]].forEach(function (c) {
      var b = el("button", { type: "button", class: "qp-tab" + (c[0] === state.dir ? " is-on" : ""), "aria-pressed": String(c[0] === state.dir), text: c[1] });
      b.addEventListener("click", function () { state.dir = c[0]; chips.querySelectorAll(".qp-tab").forEach(function (x) { var on = x === b; x.classList.toggle("is-on", on); x.setAttribute("aria-pressed", String(on)); }); draw(); });
      chips.append(b);
    });
    var select = el("select", { class: "qx-select", "aria-label": "Eigenschaft filtern" }, [el("option", { value: "", text: "Alle Eigenschaften" })].concat(
      Object.keys(factors).sort(function (a, b) { return factorName(a).localeCompare(factorName(b), "de"); }).map(function (id) { return el("option", { value: id, text: factorName(id) + " (" + factors[id].toLocaleString("de-DE") + ")" }); })));
    select.addEventListener("change", function () { state.factor = select.value; draw(); });
    var meta = el("p", { class: "qp-px qp-sm qp-mut" }), list = el("div", {});
    host.append(el("div", { class: "qp-px" }, [chips, el("div", { style: "margin-top:10px" }, [el("label", { class: "qx-small" }, ["Eigenschaft: ", select])])]), meta, list,
      el("p", { class: "qp-px qp-xs qp-mut", text: "Zeitraum " + day(f.from) + " bis " + day(f.asOf) + (f.asOf ? f.asOf.slice(0, 4) : "") + ". " + RULE }));
    function draw() {
      var rows = f.rows.filter(function (r) { return (state.dir === "all" || (state.dir === "in") === r.up) && (!state.factor || r.factor === state.factor); });
      meta.textContent = rows.length.toLocaleString("de-DE") + " Wechsel";
      var by = {}, days = [];
      rows.forEach(function (r) { if (!by[r.day]) { by[r.day] = []; days.push(r.day); } by[r.day].push(r); });
      list.innerHTML = days.length ? days.map(function (d) {
        return '<div class="qp-sh"><h2>' + esc(day(d)) + '</h2><span class="qp-xs qp-mut">' + by[d].length.toLocaleString("de-DE") + " Wechsel</span></div>" +
          '<div class="qp-px"><div class="qp-tile qp-list">' + by[d].map(function (r) { return rowHtml(r, { name: name }); }).join("") + "</div></div>";
      }).join("") : '<p class="qp-px qp-sm qp-mut">Keine Wechsel für diese Auswahl.</p>';
    }
    draw();
  }

  global.QXMoves = { load: load, home: home, render: render, BAND: BAND, RULE: RULE };
})(window);
