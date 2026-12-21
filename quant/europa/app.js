/* =========================================================================
   VISION UNIVERSE QUANT — Europa (/quant/europa/)

   Zeigt das Artefakt quant/data/product/europe-quant-v1.json
   (Erzeuger scripts/quant/build-europe-quant.mjs, Engine
   quant/engines/europe-quant.js). Nur Darstellung: keine Rechnung, keine
   Sortierung nach einem Wert, den der Erzeuger nicht schreibt.

   #/                 Liste: alle europäischen Titel, bewertete zuerst
   #/<securityId>     eine Aktie: Momentum und Risiko mit Bausteinen, oder
                      der Grund, warum sie (noch) nicht bewertet wird
   ========================================================================= */
(function (global) {
  "use strict";
  var Q = global.QuantShell, K2 = global.QuantPageK2, el = Q.el;
  var FILE = Q.BASE + "data/product/europe-quant-v1.json";
  var FACTOR_LABEL = { momentum: "Momentum", risk: "Risiko" };
  var FACTOR_NOTE = {
    momentum: "Kursstärke über 3, 6 und 12 Monate (ohne den letzten Monat), Nähe zum Jahreshoch und zur 200-Tage-Linie.",
    risk: "Je ruhiger der Kurs, desto höher der Wert: Schwankung, Schwankung an Verlusttagen, größter Rückgang im Jahr und Beta zum DAX."
  };
  var COMPONENT_LABEL = {
    priceReturn12m1m: "Kursentwicklung 12 Monate ohne letzten Monat",
    priceReturn6m: "Kursentwicklung 6 Monate",
    priceReturn3m: "Kursentwicklung 3 Monate",
    distanceTo52wHigh: "Abstand zum 52-Wochen-Hoch (Schlusskurse)",
    distanceToSma200: "Abstand zur 200-Tage-Linie",
    realizedVolatility252d: "Schwankungsbreite 1 Jahr",
    downsideVolatility252d: "Schwankungsbreite der Verlusttage",
    maxDrawdown252d: "Größter Rückgang im Jahr",
    beta252d: "Marktsensitivität (Beta zum DAX)"
  };
  var data = null;

  function pct(v, signed) {
    if (typeof v !== "number" || !isFinite(v)) return "–";
    var s = (v * 100).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " %";
    return signed && v > 0 ? "+" + s : s;
  }
  function num(v, d) { return typeof v === "number" && isFinite(v) ? v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }) : "–"; }
  function day(d) { return d ? String(d).split("-").reverse().join(".") : "–"; }
  function raw(id, v) {
    if (id === "beta252d") return num(v, 2);
    if (/^priceReturn|^distanceToSma/.test(id)) return pct(v, true);
    if (id === "distanceTo52wHigh") return typeof v === "number" ? pct(-v, true) : "–";
    return pct(v);
  }
  /* Nur Anzeige: deutscher Name des Handelsplatzes (MIC aus dem Katalog). */
  var VENUE = { XETR: "Xetra", XLON: "London", XPAR: "Paris", XMIL: "Mailand", XMAD: "Madrid", XSTO: "Stockholm", XCSE: "Kopenhagen",
    XAMS: "Amsterdam", XHEL: "Helsinki", XOSL: "Oslo", XWBO: "Wien", XBRU: "Brüssel", XSWX: "Zürich (SIX)", XLIS: "Lissabon" };
  function exchange(mic) { return VENUE[mic] || mic || "–"; }

  function badge(f) {
    if (!f || f.state) return el("span", { class: "qe-band qe-band--none", text: "–" });
    return el("span", { class: "qe-band qe-band--" + String(f.band || "").toLowerCase(), text: f.bandLabel || "–" });
  }

  function head(lead, title, back) {
    return K2.head({ kicker: "Quant · Europa", title: title, lead: lead, backHref: back || Q.BASE + "#/", backLabel: back ? "Zurück zur Europa-Liste" : "Zurück zu Quant" });
  }

  function summary() {
    var c = data.counts, b = data.benchmark;
    var tiles = [
      ["Bewertet", c.eligible + " von " + c.universe, "europäische Aktien mit genug geprüften Kursen"],
      ["Vergleich", "unter " + c.factors.momentum, "Rang nur unter europäischen Aktien, nicht mit US-Rängen vergleichbar"],
      ["DAX", b.state === "AVAILABLE" ? "verbunden" : "noch nicht", b.state === "AVAILABLE" ? "Beta gegen den DAX (" + (b.proxy || "EXS1") + ")" : "Beta erscheint, sobald die DAX-Reihe vorliegt"]
    ];
    return el("section", { class: "qe-tiles", "aria-label": "Stand" }, tiles.map(function (t) {
      return el("div", { class: "qe-tile" }, [el("span", { class: "qe-tile__k", text: t[0] }), el("b", { class: "qe-tile__v", text: t[1] }), el("span", { class: "qe-tile__s", text: t[2] })]);
    }));
  }

  function rowLink(r) {
    var m = r.factors && r.factors.momentum, k = r.factors && r.factors.risk;
    return el("a", { class: "qe-row" + (r.eligible ? "" : " qe-row--off"), href: "#/" + encodeURIComponent(r.securityId) }, [
      el("span", { class: "qe-row__name" }, [el("b", { text: r.name || r.ticker }), el("span", { text: (r.ticker || "") + " · " + exchange(r.mic) })]),
      r.eligible
        ? el("span", { class: "qe-row__f" }, [el("span", { class: "qe-row__k", text: "Momentum" }), badge(m), el("span", { class: "qe-row__k", text: "Risiko" }), badge(k)])
        : el("span", { class: "qe-row__why", text: r.reasons[0] ? r.reasons[0].text : "Nicht bewertet" })
    ]);
  }

  function list(root) {
    var input = el("input", { type: "search", class: "qe-search", placeholder: "Name oder Kürzel, z. B. SAP oder Allianz", "aria-label": "Europäische Aktie suchen" });
    var box = el("div", { class: "qe-list" });
    var rows = data.rows.slice().sort(function (a, b) {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      var pa = a.factors && a.factors.momentum && a.factors.momentum.position, pb = b.factors && b.factors.momentum && b.factors.momentum.position;
      if (pa !== pb) return (pb == null ? -1 : pb) - (pa == null ? -1 : pa);
      return String(a.name).localeCompare(String(b.name), "de");
    });
    function draw() {
      var q = input.value.trim().toLowerCase();
      var hits = rows.filter(function (r) { return !q || String(r.name).toLowerCase().indexOf(q) >= 0 || String(r.ticker).toLowerCase().indexOf(q) >= 0; });
      Q.mount(box, hits.slice(0, q ? 60 : 120).map(rowLink).concat(hits.length > (q ? 60 : 120) ? [el("p", { class: "q-note", text: (hits.length - (q ? 60 : 120)) + " weitere – bitte die Suche eingrenzen." })] : []));
    }
    input.addEventListener("input", draw);
    Q.mount(root, [
      head("Momentum und Risiko für europäische Aktien, berechnet wie bei den US-Aktien und verglichen nur mit europäischen Aktien. Steht bei einer Aktie kein Wert, steht dort der Grund.", "Europa"),
      summary(),
      el("p", { class: "q-note qe-note", text: data.scoreAvailability.text || "" }),
      el("h2", { class: "q-h2", text: "Aktien" }),
      input, box,
      el("p", { class: "q-note", text: "Sortiert nach der Momentum-Stufe. Datenstand " + day(data.asOf) + ". Kurse: Schlusskurse der Heimatbörse (Marketstack, einzelne fehlende Tage aus Fiscal.ai ergänzt)." }),
      Q.disclaimer()
    ]);
    draw();
  }

  function factorCard(id, f) {
    if (!f) return null;
    var parts = Object.keys(f.components || {}).map(function (cid) {
      var c = f.components[cid];
      return el("li", { class: "qe-part" }, [el("span", { class: "qe-part__l", text: COMPONENT_LABEL[cid] || cid }),
        el("b", { class: "qe-part__v", text: raw(cid, c[0]) }), el("span", { class: "qe-part__p", text: c[1] == null ? (cid === "beta252d" && c[0] == null ? "erscheint mit der DAX-Reihe" : "nicht verfügbar") : "Perzentil " + num(c[1], 0) })]);
    });
    var top = f.state
      ? el("p", { class: "qe-card__state", text: "Nicht verfügbar" })
      : el("div", { class: "qe-card__top" }, [badge(f), el("span", { class: "qe-card__pos", text: "höher als " + num(f.position, 0) + " % der bewerteten europäischen Aktien" })]);
    return el("section", { class: "qe-card" }, [
      el("h2", { class: "qe-card__h", text: FACTOR_LABEL[id] }), top,
      el("p", { class: "q-note", text: FACTOR_NOTE[id] }),
      el("ul", { class: "qe-parts", "aria-label": "Bausteine" }, parts)
    ]);
  }

  function detail(root, id) {
    var r = data.rows.find(function (x) { return x.securityId === id; });
    if (!r) { Q.mount(root, [head("Diese Aktie gehört nicht zum europäischen Universum.", "Nicht gefunden", "#/"), Q.disclaimer()]); return; }
    var m = r.metrics || {};
    var facts = el("dl", { class: "qe-facts" }, [
      ["Börse", exchange(r.mic) + " · " + (r.currency || "")],
      ["Letzter Schluss", day(r.asOf)],
      ["Handelstage im letzten Jahr", m.windowSessions ? (m.windowObserved + " von " + m.windowSessions) : "–"],
      ["Davon ergänzt (Fiscal.ai)", m.filledInWindow != null ? String(m.filledInWindow) : "–"],
      ["Längste Lücke", m.longestGap != null ? m.longestGap + " Handelstage" : "–"]
    ].reduce(function (a, p) { a.push(el("dt", { text: p[0] }), el("dd", { text: p[1] })); return a; }, []));
    var body = r.eligible
      ? [factorCard("momentum", r.factors.momentum), factorCard("risk", r.factors.risk),
        el("section", { class: "qe-card qe-card--muted" }, [el("h2", { class: "qe-card__h", text: "Quant Score" }), el("p", { class: "q-note", text: data.scoreAvailability.text || "" })])]
      : [el("section", { class: "qe-card qe-card--muted" }, [el("h2", { class: "qe-card__h", text: "Nicht verfügbar" }),
          el("ul", { class: "qe-reasons" }, r.reasons.map(function (x) { return el("li", { text: x.text }); })),
          el("p", { class: "q-note", text: "Quant bewertet eine europäische Aktie erst, wenn mindestens 253 Handelstage vorliegen, im letzten Jahr höchstens 5 % der Handelstage fehlen, keine Lücke länger als 5 Tage ist und kein Kurssprung ungeklärt ist." })])];
    Q.mount(root, [head("Momentum und Risiko, gemessen unter den europäischen Aktien.", r.name || r.ticker, "#/")].concat(
      [el("p", { class: "qe-sub", text: (r.ticker || "") + " · " + exchange(r.mic) }), facts], body,
      [el("p", { class: "q-note", text: "Gerechnet auf splitbereinigten Schlusskursen in " + (r.currency || "Börsenwährung") + ". Das 52-Wochen-Hoch ist das höchste Schlusskursniveau (Europa liefert keine Tageshochs)." }),
        el("p", { class: "q-note" }, [el("a", { href: "/discover/#/s/EUROPE/" + encodeURIComponent(r.securityId), text: "Kurs und Geschäftszahlen in Discover" })]),
        Q.disclaimer()]));
  }

  function route() {
    var root = document.getElementById("q-main");
    var id = decodeURIComponent((location.hash || "").replace(/^#\/?/, ""));
    if (id) detail(root, id); else list(root);
    global.scrollTo(0, 0);
  }

  function start() {
    var root = document.getElementById("q-main");
    Q.loadJSON(FILE, { attempts: 2 }).then(function (payload) {
      if (!payload || payload.schema !== "vu-europe-quant-1" || !Array.isArray(payload.rows)) throw new Error("Europa-Stand nicht lesbar");
      data = payload;
      global.addEventListener("hashchange", route);
      route();
    }).catch(function () {
      Q.mount(root, [head("Momentum und Risiko für europäische Aktien.", "Europa"),
        Q.stateBox("Noch kein Stand", "Der europäische Quant-Stand wird nach dem nächsten Europa-Kurslauf erzeugt.", "empty"), Q.disclaimer()]);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})(window);
