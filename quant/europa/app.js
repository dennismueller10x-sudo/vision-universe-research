/* =========================================================================
   VISION UNIVERSE QUANT — Europa (/quant/europa/)

   Zeigt das Artefakt quant/data/product/europe-quant-v1.json
   (Erzeuger scripts/quant/build-europe-quant.mjs, Engine
   quant/engines/europe-quant.js). Nur Darstellung: keine Rechnung, keine
   Sortierung nach einem Wert, den der Erzeuger nicht schreibt.

   #/                 Liste: alle europäischen Titel, bewertete zuerst
   #/<securityId>     eine Aktie: Quant Score (oder warum keiner entsteht),
                      die sieben Faktoren mit Bausteinen, oder der Grund,
                      warum sie (noch) nicht bewertet wird
   ========================================================================= */
(function (global) {
  "use strict";
  var Q = global.QuantShell, K2 = global.QuantPageK2, el = Q.el;
  var FILE = Q.BASE + "data/product/europe-quant-v1.json";
  var FACTOR_ORDER = ["momentum", "profitability", "quality", "revisions", "growth", "value", "risk"];
  var FACTOR_LABEL = { momentum: "Momentum", risk: "Risiko", quality: "Qualität", growth: "Wachstum", value: "Bewertung", profitability: "Profitabilität", revisions: "Erwartungstrend" };
  var FACTOR_NOTE = {
    momentum: "Kursstärke über 3, 6 und 12 Monate (ohne den letzten Monat), Nähe zum Jahreshoch und zur 200-Tage-Linie.",
    risk: "Je ruhiger der Kurs, desto höher der Wert: Schwankung, Schwankung an Verlusttagen, größter Rückgang im Jahr und Beta zum DAX.",
    quality: "Bilanz und Gewinnqualität: Abstand zwischen Gewinn und Zahlungsfluss, Verschuldung, Eigenkapitalquote, Jahre mit positivem freiem Zahlungsfluss, Einbrüche der Marge.",
    growth: "Wachstum von Umsatz, Gewinn je Aktie und freiem Zahlungsfluss über drei Jahre, Margenausweitung und Tempo des Umsatzwachstums.",
    value: "Preis im Verhältnis zu Gewinn, Zahlungsfluss, Umsatz und Eigenkapital. Braucht einen Börsenwert aus der ausstehenden Aktienzahl.",
    profitability: "Rendite auf das eingesetzte Kapital, Rohertrag je Bilanzsumme, operative Marge, Marge des freien Zahlungsflusses, Rendite auf die Bilanzsumme.",
    revisions: "Veränderung der Analystenschätzungen. Dafür liegen weder für US- noch für europäische Aktien Daten vor."
  };
  var TEMPLATE_LABEL = { BALANCE_SHEET_FINANCIAL: "Vorlage Banken und Finanzdienstleister", INSURANCE_CARRIER: "Vorlage Versicherer", REAL_ESTATE_TRUST: "Vorlage Immobilien" };
  var MISSING_TEXT = {
    INPUT_NOT_MATERIALIZED: "fehlt in den Geschäftszahlen",
    NO_PIT_SHARE_COUNT: "ohne Börsenwert (keine ausstehende Aktienzahl)",
    POPULATION_TOO_SMALL: "zu wenige Vergleichswerte (unter 200)",
    FUNDAMENTALS_UNAVAILABLE: "keine Geschäftszahlen"
  };
  var FACTOR_STATE_TEXT = {
    INSUFFICIENT_WEIGHTED_COVERAGE: "Zu wenige Bausteine belegt (nötig sind 60 % des Gewichts).",
    INSUFFICIENT_COMPONENTS: "Zu wenige Bausteine belegt (nötig sind drei).",
    MANDATORY_COMPONENT_MISSING: "Ein Pflichtbaustein fehlt.",
    FUNDAMENTALS_UNAVAILABLE: "Für diese Aktie liegen keine Geschäftszahlen vor.",
    BLOCKED_EXTERNAL: "Keine Analystendaten angebunden – wie bei den US-Aktien.",
    INPUT_NOT_MATERIALIZED: "Kein Baustein belegt."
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
    beta252d: "Marktsensitivität (Beta zum DAX)",
    accrualRatio: "Abstand zwischen Gewinn und Zahlungsfluss",
    netDebtToAssets: "Nettoverschuldung zu Bilanzsumme",
    equityToAssets: "Eigenkapitalquote",
    positiveFcfYears: "Jahre mit positivem freien Zahlungsfluss (von 5)",
    operatingMarginDrawdown: "Größter Einbruch der operativen Marge",
    revenueCagr3y: "Umsatzwachstum pro Jahr, 3 Jahre",
    epsCagr3y: "Gewinn je Aktie, Wachstum pro Jahr, 3 Jahre",
    fcfCagr3y: "Freier Zahlungsfluss, Wachstum pro Jahr, 3 Jahre",
    revenueGrowthTtmYoy: "Umsatzwachstum der letzten 12 Monate",
    operatingMarginExpansion3y: "Ausweitung der operativen Marge, 3 Jahre",
    revenueGrowthAcceleration: "Veränderung des Umsatztempos",
    fcfYield: "Freier Zahlungsfluss je Börsenwert",
    earningsYield: "Gewinn je Börsenwert",
    ebitdaYield: "EBITDA je Unternehmenswert",
    salesYield: "Umsatz je Unternehmenswert",
    bookToMarket: "Eigenkapital je Börsenwert",
    roicTtm: "Rendite auf das eingesetzte Kapital",
    roicMedian3y: "Rendite auf das eingesetzte Kapital, Median 3 Jahre",
    grossProfitabilityTtm: "Rohertrag je Bilanzsumme",
    operatingMarginTtm: "Operative Marge",
    fcfMarginTtm: "Marge des freien Zahlungsflusses",
    roaTtm: "Rendite auf die Bilanzsumme",
    roaStability5y: "Schwankung der Rendite auf die Bilanzsumme",
    positiveEarningsYears: "Jahre mit Gewinn (von 5)",
    dividendCoverageByOcf: "Ausschüttung gedeckt vom operativen Zahlungsfluss",
    roeTtm: "Rendite auf das Eigenkapital",
    roaMedian3y: "Rendite auf die Bilanzsumme, Median 3 Jahre",
    pretaxRoaTtm: "Rendite auf die Bilanzsumme vor Steuern",
    netMarginTtm: "Ergebnis je Umsatz",
    cashReturnOnAssets: "Operativer Zahlungsfluss je Bilanzsumme",
    ocfMarginTtm: "Operativer Zahlungsfluss je Umsatz",
    pretaxEarningsYield: "Vorsteuerergebnis je Börsenwert",
    dividendYield: "Ausschüttung je Börsenwert",
    cashFlowYield: "Operativer Zahlungsfluss je Börsenwert"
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
    if (id === "positiveFcfYears" || id === "positiveEarningsYears") return num(v, 0);
    if (id === "dividendCoverageByOcf") return typeof v === "number" ? num(v, 1) + "-fach" : "–";
    if (/Cagr|Growth|Expansion|Acceleration/.test(id)) return pct(v, true);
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

  var ASSUMPTION = "Annahme: Geschäftszahlen gelten 60 Tage nach Quartalsende bzw. 120 Tage nach Geschäftsjahresende als veröffentlicht (Fiscal.ai liefert kein Veröffentlichungsdatum).";
  function assumption() { return (data.methodology && data.methodology.fundamentals && data.methodology.fundamentals.assumption) || ASSUMPTION; }

  function summary() {
    var c = data.counts, b = data.benchmark;
    var tiles = [
      ["Bewertet", c.eligible + " von " + c.universe, "europäische Aktien mit genug geprüften Kursen"],
      ["Quant Score", (c.quantScore || 0) + " von " + c.universe, "mit mindestens 60 % belegtem Gewicht; Geschäftszahlen für " + (c.withFundamentals || 0) + " Aktien"],
      ["DAX", b.state === "AVAILABLE" ? "verbunden" : "noch nicht", b.state === "AVAILABLE" ? "Beta gegen den DAX (" + (b.proxy || "EXS1") + ")" : "Beta erscheint, sobald die DAX-Reihe vorliegt"]
    ];
    return el("section", { class: "qe-tiles", "aria-label": "Stand" }, tiles.map(function (t) {
      return el("div", { class: "qe-tile" }, [el("span", { class: "qe-tile__k", text: t[0] }), el("b", { class: "qe-tile__v", text: t[1] }), el("span", { class: "qe-tile__s", text: t[2] })]);
    }));
  }

  function scoreChip(r) {
    var q = r.quantScore;
    return q ? el("span", { class: "qe-score" }, [el("b", { text: num(q.value, 0) }), el("span", { text: "Platz " + q.place })])
      : el("span", { class: "qe-score qe-score--none", title: r.quantScoreText || "" }, [el("b", { text: "–" }), el("span", { text: "kein Score" })]);
  }

  function rowLink(r) {
    var m = r.factors && r.factors.momentum, k = r.factors && r.factors.risk;
    return el("a", { class: "qe-row" + (r.eligible ? "" : " qe-row--off"), href: "#/" + encodeURIComponent(r.securityId) }, [
      el("span", { class: "qe-row__name" }, [el("b", { text: r.name || r.ticker }), el("span", { text: (r.ticker || "") + " · " + exchange(r.mic) })]),
      r.eligible
        ? el("span", { class: "qe-row__f" }, [el("span", { class: "qe-row__k", text: "Momentum" }), badge(m), el("span", { class: "qe-row__k", text: "Risiko" }), badge(k)])
        : el("span", { class: "qe-row__why", text: r.reasons[0] ? r.reasons[0].text : "Nicht bewertet" }),
      scoreChip(r)
    ]);
  }

  function list(root) {
    var input = el("input", { type: "search", class: "qe-search", placeholder: "Name oder Kürzel, z. B. SAP oder Allianz", "aria-label": "Europäische Aktie suchen" });
    var box = el("div", { class: "qe-list" });
    var rows = data.rows.slice().sort(function (a, b) {
      var sa = a.quantScore ? a.quantScore.place : null, sb = b.quantScore ? b.quantScore.place : null;
      if ((sa === null) !== (sb === null)) return sa === null ? 1 : -1;
      if (sa !== sb) return sa - sb;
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
    var c = data.counts;
    Q.mount(root, [
      head("Quant für europäische Aktien: dieselben sieben Faktoren und Gewichte wie bei den US-Aktien, verglichen nur mit europäischen Aktien. Steht bei einer Aktie kein Wert, steht dort der Grund.", "Europa"),
      summary(),
      el("p", { class: "q-note qe-note", text: c.quantScore ? "Quant Score für " + c.quantScore + " Aktien. Der Score entsteht erst ab 60 % belegtem Gewicht; fehlt ein Faktor, steht der Grund an der Aktie." :
        "Noch keine europäische Aktie erreicht 60 % belegtes Gewicht: Profitabilität und Bewertung fehlen, weil die Geschäftszahlen kein operatives Ergebnis der letzten zwölf Monate und keine ausstehende Aktienzahl enthalten. Momentum, Risiko, Qualität und Wachstum stehen an jeder Aktie." }),
      el("p", { class: "q-note qe-note", text: assumption() }),
      el("h2", { class: "q-h2", text: "Aktien" }),
      input, box,
      el("p", { class: "q-note", text: "Sortiert nach Quant Score, dann nach der Momentum-Stufe. Kursstand " + day(data.asOf) + ". Kurse: Schlusskurse der Heimatbörse (Marketstack, einzelne fehlende Tage aus Fiscal.ai ergänzt). Geschäftszahlen: Fiscal.ai." }),
      Q.disclaimer()
    ]);
    draw();
  }

  function partNote(cid, c) {
    if (c[1] != null) return "Perzentil " + num(c[1], 0);
    if (cid === "beta252d" && c[0] == null) return "erscheint mit der DAX-Reihe";
    return MISSING_TEXT[c[2]] || "nicht verfügbar";
  }

  function factorCard(id, f) {
    if (!f) return null;
    var parts = Object.keys(f.components || {}).map(function (cid) {
      var c = f.components[cid];
      return el("li", { class: "qe-part" }, [el("span", { class: "qe-part__l", text: COMPONENT_LABEL[cid] || cid }),
        el("b", { class: "qe-part__v", text: raw(cid, c[0]) }), el("span", { class: "qe-part__p", text: partNote(cid, c) })]);
    });
    var top = f.state
      ? el("p", { class: "qe-card__state", text: "Nicht verfügbar" + (FACTOR_STATE_TEXT[f.reason] ? ": " + FACTOR_STATE_TEXT[f.reason] : "") + (f.availableWeight ? " Belegt: " + num(f.availableWeight * 100, 0) + " %." : "") })
      : el("div", { class: "qe-card__top" }, [el("b", { class: "qe-card__score", text: num(f.score, 0) }), badge(f), el("span", { class: "qe-card__pos", text: "höher als " + num(f.position, 0) + " % der bewerteten europäischen Aktien" })]);
    return el("section", { class: "qe-card" + (f.state ? " qe-card--muted" : "") }, [
      el("h2", { class: "qe-card__h", text: FACTOR_LABEL[id] }), top,
      f.template ? el("p", { class: "qe-sub", text: TEMPLATE_LABEL[f.template] || f.template }) : null,
      el("p", { class: "q-note", text: FACTOR_NOTE[id] }),
      parts.length ? el("ul", { class: "qe-parts", "aria-label": "Bausteine" }, parts) : null
    ]);
  }

  function scoreCard(r) {
    var q = r.quantScore, w = data.methodology && data.methodology.factorWeights;
    var weights = w ? FACTOR_ORDER.filter(function (id) { return w[id]; }).map(function (id) { return FACTOR_LABEL[id] + " " + String(Math.round(w[id] * 10000) / 100).replace(".", ",") + " %"; }).join(" · ") : "";
    var body = q
      ? [el("div", { class: "qe-card__top" }, [el("b", { class: "qe-card__score qe-card__score--big", text: num(q.value, 0) }), q.band ? badge(q) : null,
          el("span", { class: "qe-card__pos", text: "Platz " + q.place + " von " + q.of + " europäischen Aktien mit Quant Score · belegt " + num(q.weight * 100, 0) + " % des Gewichts" })])]
      : [el("p", { class: "qe-card__state", text: r.quantScoreText || "Quant Score nicht verfügbar." })];
    return el("section", { class: "qe-card" + (q ? "" : " qe-card--muted"), "data-quant-score": "" }, [el("h2", { class: "qe-card__h", text: "Quant Score" })].concat(body, [
      el("p", { class: "q-note", text: "Gewichteter Durchschnitt der vorhandenen Faktorwerte mit den Gewichten der US-Methodik (" + weights + "); er entsteht erst ab 60 % belegtem Gewicht. Er beschreibt das Profil im Vergleich zu europäischen Aktien und sagt nichts über künftige Kurse. Keine Anlageempfehlung." })
    ]));
  }

  function detail(root, id) {
    var r = data.rows.find(function (x) { return x.securityId === id; });
    if (!r) { Q.mount(root, [head("Diese Aktie gehört nicht zum europäischen Universum.", "Nicht gefunden", "#/"), Q.disclaimer()]); return; }
    var m = r.metrics || {}, fu = r.fundamentals;
    var facts = el("dl", { class: "qe-facts" }, [
      ["Börse", exchange(r.mic) + " · " + (r.currency || "")],
      ["Letzter Schluss", day(r.asOf)],
      ["Handelstage im letzten Jahr", m.windowSessions ? (m.windowObserved + " von " + m.windowSessions) : "–"],
      ["Davon ergänzt (Fiscal.ai)", m.filledInWindow != null ? String(m.filledInWindow) : "–"],
      ["Längste Lücke", m.longestGap != null ? m.longestGap + " Handelstage" : "–"],
      ["Geschäftszahlen bis", fu && fu.asOf ? day(fu.asOf) : "keine"],
      ["Gelten als veröffentlicht ab", fu && fu.knownFrom ? day(fu.knownFrom) : "–"]
    ].reduce(function (a, p) { a.push(el("dt", { text: p[0] }), el("dd", { text: p[1] })); return a; }, []));
    var factors = r.factors || {};
    var cards = FACTOR_ORDER.map(function (fid) {
      if ((fid === "momentum" || fid === "risk") && !r.eligible) return null;
      return factorCard(fid, factors[fid]);
    });
    var gate = r.eligible ? [] : [el("section", { class: "qe-card qe-card--muted" }, [el("h2", { class: "qe-card__h", text: "Momentum und Risiko nicht verfügbar" }),
      el("ul", { class: "qe-reasons" }, r.reasons.map(function (x) { return el("li", { text: x.text }); })),
      el("p", { class: "q-note", text: "Quant bewertet die Kurse einer europäischen Aktie erst, wenn mindestens 253 Handelstage vorliegen, im letzten Jahr höchstens 5 % der Handelstage fehlen, keine Lücke länger als 5 Tage ist und kein Kurssprung ungeklärt ist." })])];
    Q.mount(root, [head("Quant Score und Faktoren, gemessen unter den europäischen Aktien.", r.name || r.ticker, "#/")].concat(
      [el("p", { class: "qe-sub", text: (r.ticker || "") + " · " + exchange(r.mic) }), facts, scoreCard(r)], gate, cards,
      [el("p", { class: "q-note", text: assumption() }),
        el("p", { class: "q-note", text: "Gerechnet auf splitbereinigten Schlusskursen in " + (r.currency || "Börsenwährung") + ". Das 52-Wochen-Hoch ist das höchste Schlusskursniveau (Europa liefert keine Tageshochs). Geschäftszahlen: Fiscal.ai, Formeln und Gewichte wie bei den US-Aktien (quant-v2)." }),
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
      Q.mount(root, [head("Quant für europäische Aktien.", "Europa"),
        Q.stateBox("Noch kein Stand", "Der europäische Quant-Stand wird nach dem nächsten Europa-Kurslauf erzeugt.", "empty"), Q.disclaimer()]);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})(window);
