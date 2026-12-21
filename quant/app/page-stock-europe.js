/* =========================================================================
   VISION UNIVERSE QUANT — app/page-stock-europe.js
   Aktienseite für europäische Titel in der bestehenden Quant-App
   (#/aktie/<securityId>, z. B. #/aktie/ref_SAP_DE_XETR).

   Owner 21.12.2026: keine eigene Europa-Ansicht („sonst haben wir wieder
   verschiedene Ansichten“). Diese Seite nutzt den gemeinsamen Aktienkopf
   (VUStockNavigator), das Profil und die Faktorzeilen der Aktienseite.
   Nur Darstellung: Werte, Plätze und Gründe kommen fertig aus
   quant/data/product/europe-quant-v1.json (scripts/quant/build-europe-quant.mjs).
   Die Werte sind innerhalb der Region EUROPE gerechnet, nicht gegen US-Aktien. Ausnahme (europe-quant-1.2.0): die
   Bausteine der Branchenvorlagen (Banken, Versicherer, Immobilien) im Vergleich mit den Vorlagentiteln aus USA und
   Europa; der Faktor sagt das an (templateText).
   ========================================================================= */
(function (global) {
  "use strict";
  var X = global.QX, el = X.el;
  var FILE = "/quant/data/product/europe-quant-v1.json";
  var EU_ID = /^ref_[A-Z0-9_]+_[A-Z0-9]{4}$/;
  var ASSUMPTION = "Annahme: Geschäftszahlen gelten 60 Tage nach Quartalsende bzw. 120 Tage nach Geschäftsjahresende als veröffentlicht; nennt Fiscal.ai für ein Geschäftsjahr ein Veröffentlichungsdatum, gilt dieses. Fehlt ein Wert der letzten zwölf Monate, rechnet Quant mit dem letzten veröffentlichten Geschäftsjahr (Geschäftsjahr statt letzte zwölf Monate).";
  var REGION_NOTE = "Scores sind innerhalb der Region berechnet (USA bzw. Europa).";
  var ORDER = ["profitability", "growth", "quality", "momentum", "value", "risk", "revisions"];
  var ASK = { growth: "Ist die Firma gewachsen?", profitability: "Verdient sie gut?", risk: "Wie ruhig ist der Kurs?", momentum: "Lief der Kurs gut?", value: "Wie ist der Preis?", quality: "Sind Bilanz und Gewinn solide?", revisions: "Heben Analysten Schätzungen an?" };
  var NAME = { momentum: "Momentum", risk: "Risiko", quality: "Qualität", growth: "Wachstum", value: "Bewertung", profitability: "Profitabilität", revisions: "Erwartungstrend" };
  var NOTE = {
    momentum: "Kursstärke über 3, 6 und 12 Monate (ohne den letzten Monat), Nähe zum Jahreshoch und zur 200-Tage-Linie.",
    risk: "Je ruhiger der Kurs, desto höher der Wert: Schwankung, Schwankung an Verlusttagen, größter Rückgang im Jahr und Beta zum DAX.",
    quality: "Bilanz und Gewinnqualität: Abstand zwischen Gewinn und Zahlungsfluss, Verschuldung, Eigenkapitalquote, Jahre mit positivem freiem Zahlungsfluss, Einbrüche der Marge.",
    growth: "Wachstum von Umsatz, Gewinn je Aktie und freiem Zahlungsfluss über drei Jahre, Margenausweitung und Tempo des Umsatzwachstums.",
    value: "Preis im Verhältnis zu Gewinn, Zahlungsfluss, Umsatz und Eigenkapital. Braucht einen Börsenwert: letzter Schluss × verwässerte Aktienzahl des letzten Geschäftsjahres.",
    profitability: "Rendite auf das eingesetzte Kapital, Rohertrag je Bilanzsumme, operative Marge, Marge des freien Zahlungsflusses, Rendite auf die Bilanzsumme.",
    revisions: "Veränderung der Analystenschätzungen. Dafür liegen weder für US- noch für europäische Aktien Daten vor."
  };
  var TEMPLATE = { BALANCE_SHEET_FINANCIAL: "Vorlage Banken und Finanzdienstleister", INSURANCE_CARRIER: "Vorlage Versicherer", REAL_ESTATE_TRUST: "Vorlage Immobilien" };
  /* europe-quant-1.2.0: Vorlagenkomponenten gegen die Vorlagentitel aus USA und Europa (Kohorte INDUSTRY_US_EUROPE). */
  var PEERS = { BALANCE_SHEET_FINANCIAL: "Banken und Finanzdienstleistern", INSURANCE_CARRIER: "Versicherern", REAL_ESTATE_TRUST: "Immobilienfirmen" };
  function templateText(f) {
    var base = TEMPLATE[f.template] || f.template;
    if (f.cohort !== "INDUSTRY_US_EUROPE") return base;
    return base + ": Vergleich mit " + (PEERS[f.template] || "Branchenwerten") + " aus USA und Europa. Weil es in Europa zu wenige Vergleichswerte gibt (unter 200), " +
      "stuft Quant die Bausteine dieser Vorlage gemeinsam mit den Banken, Versicherern und Immobilienfirmen der USA ein – dieselben Formeln, Quoten ohne Währung.";
  }
  var MISSING = { INPUT_NOT_MATERIALIZED: "fehlt in den Geschäftszahlen", NO_PIT_SHARE_COUNT: "ohne Börsenwert (keine ausstehende Aktienzahl)",
    NO_SHARE_COUNT: "ohne Börsenwert (keine Aktienzahl im Geschäftsjahr)", NO_PRICE: "ohne Börsenwert (kein Schlusskurs)",
    FX_UNAVAILABLE: "ohne Börsenwert (kein Wechselkurs der EZB)", NO_REPORTING_CURRENCY: "ohne Börsenwert (Berichtswährung unbekannt)",
    REPORTING_CURRENCY_MISMATCH: "ohne Börsenwert (Bericht in US-Dollar, Aktienzahl kann sich auf ADS beziehen)",
    POPULATION_TOO_SMALL: "zu wenige Vergleichswerte (unter 200)", FUNDAMENTALS_UNAVAILABLE: "keine Geschäftszahlen" };
  var FY_LABEL = "Geschäftsjahr statt letzte zwölf Monate";
  var STATE = { INSUFFICIENT_WEIGHTED_COVERAGE: "Zu wenige Bausteine belegt (nötig sind 60 % des Gewichts).", INSUFFICIENT_COMPONENTS: "Zu wenige Bausteine belegt (nötig sind drei).",
    MANDATORY_COMPONENT_MISSING: "Ein Pflichtbaustein fehlt.", FUNDAMENTALS_UNAVAILABLE: "Für diese Aktie liegen keine Geschäftszahlen vor.",
    BLOCKED_EXTERNAL: "Keine Analystendaten angebunden – wie bei den US-Aktien.", INPUT_NOT_MATERIALIZED: "Kein Baustein belegt." };
  var PART = {
    priceReturn12m1m: "Kursentwicklung 12 Monate ohne letzten Monat", priceReturn6m: "Kursentwicklung 6 Monate", priceReturn3m: "Kursentwicklung 3 Monate",
    distanceTo52wHigh: "Abstand zum 52-Wochen-Hoch (Schlusskurse)", distanceToSma200: "Abstand zur 200-Tage-Linie", realizedVolatility252d: "Schwankungsbreite 1 Jahr",
    downsideVolatility252d: "Schwankungsbreite der Verlusttage", maxDrawdown252d: "Größter Rückgang im Jahr", beta252d: "Marktsensitivität (Beta zum DAX)",
    accrualRatio: "Abstand zwischen Gewinn und Zahlungsfluss", netDebtToAssets: "Nettoverschuldung zu Bilanzsumme", equityToAssets: "Eigenkapitalquote",
    positiveFcfYears: "Jahre mit positivem freien Zahlungsfluss (von 5)", operatingMarginDrawdown: "Größter Einbruch der operativen Marge",
    revenueCagr3y: "Umsatzwachstum pro Jahr, 3 Jahre", epsCagr3y: "Gewinn je Aktie, Wachstum pro Jahr, 3 Jahre", fcfCagr3y: "Freier Zahlungsfluss, Wachstum pro Jahr, 3 Jahre",
    revenueGrowthTtmYoy: "Umsatzwachstum der letzten 12 Monate", operatingMarginExpansion3y: "Ausweitung der operativen Marge, 3 Jahre", revenueGrowthAcceleration: "Veränderung des Umsatztempos",
    fcfYield: "Freier Zahlungsfluss je Börsenwert", earningsYield: "Gewinn je Börsenwert", ebitdaYield: "EBITDA je Unternehmenswert", salesYield: "Umsatz je Unternehmenswert",
    bookToMarket: "Eigenkapital je Börsenwert", roicTtm: "Rendite auf das eingesetzte Kapital", roicMedian3y: "Rendite auf das eingesetzte Kapital, Median 3 Jahre",
    grossProfitabilityTtm: "Rohertrag je Bilanzsumme", operatingMarginTtm: "Operative Marge", fcfMarginTtm: "Marge des freien Zahlungsflusses", roaTtm: "Rendite auf die Bilanzsumme",
    roaStability5y: "Schwankung der Rendite auf die Bilanzsumme", positiveEarningsYears: "Jahre mit Gewinn (von 5)", dividendCoverageByOcf: "Ausschüttung gedeckt vom operativen Zahlungsfluss",
    roeTtm: "Rendite auf das Eigenkapital", roaMedian3y: "Rendite auf die Bilanzsumme, Median 3 Jahre", pretaxRoaTtm: "Rendite auf die Bilanzsumme vor Steuern",
    netMarginTtm: "Ergebnis je Umsatz", cashReturnOnAssets: "Operativer Zahlungsfluss je Bilanzsumme", ocfMarginTtm: "Operativer Zahlungsfluss je Umsatz",
    pretaxEarningsYield: "Vorsteuerergebnis je Börsenwert", dividendYield: "Ausschüttung je Börsenwert", cashFlowYield: "Operativer Zahlungsfluss je Börsenwert"
  };
  var VENUE = { XETR: "Xetra", XLON: "London", XPAR: "Paris", XMIL: "Mailand", XMAD: "Madrid", XSTO: "Stockholm", XCSE: "Kopenhagen",
    XAMS: "Amsterdam", XHEL: "Helsinki", XOSL: "Oslo", XWBO: "Wien", XBRU: "Brüssel", XSWX: "Zürich (SIX)", XLIS: "Lissabon" };

  var cache = null;
  function load() {
    if (!cache) cache = fetch(FILE).then(function (r) { if (!r.ok) throw Error("EUROPE_QUANT_MISSING"); return r.json(); }).then(function (d) {
      if (!d || d.schema !== "vu-europe-quant-1" || !Array.isArray(d.rows)) throw Error("EUROPE_QUANT_INVALID");
      return d;
    }).catch(function (e) { cache = null; throw e; });
    return cache;
  }

  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function num(v, d) { return typeof v === "number" && isFinite(v) ? v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }) : "–"; }
  function pct(v, signed) { if (typeof v !== "number" || !isFinite(v)) return "–"; var s = num(v * 100, 1) + " %"; return signed && v > 0 ? "+" + s : s; }
  function day(d) { return d ? String(d).slice(0, 10).split("-").reverse().join(".") : "–"; }
  function raw(id, v) {
    if (id === "beta252d") return num(v, 2);
    if (id === "positiveFcfYears" || id === "positiveEarningsYears") return num(v, 0);
    if (id === "dividendCoverageByOcf") return typeof v === "number" ? num(v, 1) + "-fach" : "–";
    if (/Cagr|Growth|Expansion|Acceleration|^priceReturn|^distanceToSma/.test(id)) return pct(v, true);
    if (id === "distanceTo52wHigh") return typeof v === "number" ? pct(-v, true) : "–";
    return pct(v);
  }
  function tone(f) { return !f || f.state ? "unknown" : f.score >= 75 ? "good" : f.score < 45 ? "bad" : "neutral"; }
  function mark(f) { var t = tone(f); return t === "good" ? "▲" : t === "bad" ? "▼" : t === "neutral" ? "●" : "○"; }
  function partNote(cid, c, fy) {
    if (c[1] != null) return "Perzentil " + num(c[1], 0) + (fy ? " · " + FY_LABEL : "");
    if (cid === "beta252d" && c[0] == null) return "erscheint mit der DAX-Reihe";
    return MISSING[c[2]] || "nicht verfügbar";
  }
  /* Euro über den zentralen FX-Layer, im Erzeuger gerechnet (row.price.eur); ohne verwendbaren Kurs die Börsenwährung mit Hinweis. */
  function priceFor(r) {
    var p = r.price;
    if (!p || typeof p.close !== "number") return null;
    if (typeof p.eur === "number") return { value: p.eur, currency: "EUR", kind: "close", at: p.date };
    return { value: p.currency === "GBX" ? p.close / 100 : p.close, currency: p.currency === "GBX" ? "GBP" : p.currency, kind: "close", at: p.date };
  }
  function priceText(r) {
    var p = r.price;
    if (!p) return "kein veröffentlichter Kurs";
    if (typeof p.eur === "number") return num(p.eur, 2) + " € (" + day(p.date) + (p.currency !== "EUR" ? ", umgerechnet aus " + p.currency : "") + ")";
    return num(p.currency === "GBX" ? p.close / 100 : p.close, 2) + " " + (p.currency === "GBX" ? "GBP" : p.currency) + " (" + day(p.date) + ") · in Euro nicht umrechenbar: kein aktueller EZB-Kurs";
  }

  function scoreBlock(r, data) {
    var q = r.quantScore, w = data.methodology && data.methodology.factorWeights || {};
    var weights = ORDER.filter(function (id) { return w[id]; }).map(function (id) { return NAME[id] + " " + String(Math.round(w[id] * 10000) / 100).replace(".", ",") + " %"; }).join(" · ");
    var box = el("section", { class: "qk-story qk-block", "data-quant-score": "" });
    box.append(el("div", { class: "qk-sh" }, [el("h2", { text: "Quant Score" }), el("span", { text: "Region Europa" })]));
    var tile = el("div", { class: "qk-tile kr-chart" });
    if (q) tile.append(el("p", { class: "kr-big" }, [el("em", { text: num(q.value, 0) }), document.createTextNode(" von 100")]),
      el("p", { class: "kr-sub", text: "Platz " + q.place + " von " + q.of + " europäischen Aktien mit Quant Score · belegt " + num(q.weight * 100, 0) + " % des Gewichts" + (q.bandLabel ? " · " + q.bandLabel : "") }));
    else tile.append(el("p", { class: "kr-sub", text: r.quantScoreText || "Quant Score nicht verfügbar." }));
    tile.append(el("p", { class: "qx-small", text: "Gewichteter Durchschnitt der vorhandenen Faktorwerte mit den Gewichten der US-Methodik (" + weights + "); er entsteht erst ab 60 % belegtem Gewicht. " + REGION_NOTE + " Er beschreibt das Profil und sagt nichts über künftige Kurse. Keine Anlageempfehlung." }));
    box.append(tile);
    return box;
  }

  function profileBlock(r) {
    var U = global.VUUI, f = r.factors || {}, keys = ORDER.filter(function (k) { return k !== "revisions"; });
    var val = function (k) { var x = f[k]; return x && !x.state && typeof x.score === "number" ? Math.max(0, Math.min(100, Math.round(x.score))) : null; };
    var card = el("div", { class: "qv3-profile qk-profile" });
    /* Europa wird ohne Branchenvergleich gerechnet (nur Grundgesamtheit EUROPE): Preis und Ruhe ohne „Branche“ benennen. */
    var OWN = { value: "Preis", risk: "Ruhiger Kurs" };
    var label = function (k) { return OWN[k] || (U && U.PROFILE ? U.PROFILE.label[k] : NAME[k]); };
    card.innerHTML = '<div class="qk-sh qv3-profile-h"><h2>Das Profil</h2><span>0–100 · Rang in Europa</span></div><div class="qk-tile qk-prof"><div class="qk-prof-top">' +
      (U && U.radar ? U.radar(keys.map(val), { size: 150, names: keys.map(label), label: "Das Profil von " + (r.name || r.ticker) }) : "") +
      '<div class="qk-pbars" role="list">' + keys.map(function (k) {
        var v = val(k);
        return '<div class="qk-pbar' + (v == null ? " is-na" : "") + '" role="listitem" data-key="' + k + '"><span class="qk-pbar-l"><span>' + esc(label(k)) + '</span><b class="vu-num">' + (v == null ? "–" : v) + '</b></span><span class="qk-bar' + (v != null && v >= 75 ? " is-hi" : "") + '" aria-hidden="true"><i style="width:' + (v == null ? 0 : v) + '%"></i></span></div>';
      }).join("") + "</div></div></div>";
    return card;
  }

  function factorRow(id, f, fyParts) {
    var available = f && !f.state, t = tone(f);
    var d = el("details", { class: "qx-factor dx-zahlen-karte tone-" + t, id: "faktor-" + id, dataset: { factor: id } });
    d.append(el("summary", { class: "qx-frow" }, [
      el("span", { class: "qx-fr-name" }, [el("span", { class: "qx-fr-label", text: ASK[id] }),
        el("small", { class: "qx-fr-rank", text: NAME[id] + (available ? " · höher als " + num(f.position, 0) + " % der europäischen Aktien" : "") }),
        X.pill((available ? mark(f) + " " + (f.bandLabel || "") : "Nicht bewertbar"), t)]),
      el("b", { class: "qx-fr-value num", text: available ? String(Math.round(f.score)) : "–" }),
      available ? el("span", { class: "vu-bar qv2-fbar", "aria-hidden": "true", style: "--v:" + Math.max(2, Math.min(100, f.score)).toFixed(0) }, [el("i")])
        : el("span", { class: "qx-fr-sub", text: f ? (STATE[f.reason] || "Nicht verfügbar.") + (f.availableWeight ? " Belegt: " + num(f.availableWeight * 100, 0) + " %." : "") : "Nicht verfügbar." }),
      el("i", { class: "qv2-chev", "aria-hidden": "true" })
    ]));
    var body = el("div", { class: "qx-factor-body" }, [el("p", { class: "dx-bewertung-erklaerung", text: NOTE[id] }),
      f && f.template ? el("p", { class: "qx-small", dataset: { cohort: f.cohort || "EUROPE" }, text: templateText(f) }) : null]);
    var parts = f ? Object.keys(f.components || {}) : [];
    if (parts.length) {
      body.append(el("h3", { class: "qx-sub", text: "Woraus der Wert besteht" }));
      body.append(el("div", { class: "dx-firma" }, parts.map(function (cid) {
        var c = f.components[cid];
        return el("div", {}, [el("span", { text: PART[cid] || cid }), el("b", { text: raw(cid, c[0]) + " · " + partNote(cid, c, c[0] != null && fyParts.indexOf(cid) >= 0) })]);
      })));
    }
    d.append(body);
    return d;
  }

  async function render(main, id, ctx) {
    if (global.QXLoadStockCss) await global.QXLoadStockCss();
    var root = el("div", { class: "qx-stock qv-stock qk" });
    main.append(root);
    var data = null;
    try { data = await load(); } catch (e) { data = null; }
    var r = data && EU_ID.test(id) ? data.rows.find(function (x) { return x.securityId === id; }) : null;
    if (!r) {
      root.append(el("section", { class: "v2-message" }, [el("h1", { class: "qx-h1", text: "Aktie nicht gefunden" }),
        X.notice("Nicht im europäischen Universum", "Diese Adresse nennt keine europäische Aktie, die Quant führt."), X.actions([X.btn("Zur Rangliste", "#/aktien/rangliste?region=europa")])]));
      return null;
    }
    var hero = el("div", { class: "qx-stock-hero qv-head" }), headApi = null;
    root.append(hero);
    var SN = global.VUStockNavigator, SCX = global.VUCore && global.VUCore.StockContext;
    try {
      if (SN && SN.head && SCX) headApi = SN.head(hero, { ctx: SCX.fromEurope({ securityId: r.securityId, ticker: r.ticker, name: r.name }), current: "quant", name: r.name || r.ticker,
        price: priceFor(r), back: { href: "#/aktien/rangliste?region=europa", label: "Rangliste" } });
    } catch (e) { headApi = null; }
    if (!headApi) hero.append(el("h1", { class: "qx-h1", text: r.name || r.ticker }));
    var fu = r.fundamentals, m = r.metrics || {};
    root.append(el("p", { class: "qx-small" }, [el("b", { text: r.ticker || "" }), document.createTextNode(" · " + (VENUE[r.mic] || r.mic || "–") + " · Region Europa · " + priceText(r))]));
    root.append(scoreBlock(r, data));
    if (r.eligible) root.append(profileBlock(r));
    else root.append(X.notice("Kurse noch nicht bewertbar", (r.reasons || []).map(function (x) { return x.text; }).join(" ") +
      " Quant bewertet die Kurse einer europäischen Aktie erst, wenn mindestens 253 Handelstage vorliegen, im letzten Jahr höchstens 5 % der Handelstage fehlen, keine Lücke länger als 5 Tage ist und kein Kurssprung ungeklärt ist."));
    var f = r.factors || {}, fyb = fu && fu.fiscalYearBasis, fyParts = fyb && fyb.components ? fyb.components : [], mc = fu && fu.marketCap;
    root.append(el("section", { class: "qk-chaps" }, [el("div", { class: "qk-sh" }, [el("h2", { text: "Die Eigenschaften" }), el("span", { text: "Region Europa" })]),
      el("div", { class: "qx-factors qv-frows" }, ORDER.filter(function (id) { return r.eligible || (id !== "momentum" && id !== "risk"); }).map(function (id) { return factorRow(id, f[id], fyParts); }))]));
    root.append(el("p", { class: "qx-small" }, [
      ["Geschäftszahlen bis", fu && fu.asOf ? day(fu.asOf) : "keine"],
      ["gelten als veröffentlicht ab", fu && fu.knownFrom ? day(fu.knownFrom) : "–"],
      ["letzter Schluss", day(r.asOf)],
      ["Handelstage im letzten Jahr", m.windowSessions ? m.windowObserved + " von " + m.windowSessions : "–"],
      ["Börsenwert", mc ? num(mc.value / 1e9, 1) + " Mrd. " + (mc.currency === "EUR" ? "€" : mc.currency) + " (letzter Schluss × verwässerte Aktienzahl Geschäftsjahr " + mc.sharesFy + ")"
        : fu && fu.marketCapReason ? (MISSING[fu.marketCapReason] || "nicht verfügbar").replace(/^ohne Börsenwert \((.*)\)$/, "nicht verfügbar: $1") : "–"]
    ].reduce(function (a, p, i) { if (i) a.push(document.createTextNode(" · ")); a.push(document.createTextNode(p[0] + " "), el("b", { text: p[1] })); return a; }, [])));
    var tplFactor = ["quality", "value", "profitability"].map(function (k) { return f[k]; }).filter(function (x) { return x && x.cohort === "INDUSTRY_US_EUROPE"; })[0];
    if (tplFactor) root.append(el("p", { class: "qx-small qx-template-cohort", text: "Vergleich mit " + (PEERS[tplFactor.template] || "Branchenwerten") +
      " aus USA und Europa: Qualität, Bewertung und Profitabilität dieser Aktie sind mit der " + (TEMPLATE[tplFactor.template] || "Branchenvorlage") +
      " gerechnet und gegen die Titel derselben Vorlagen aus USA und Europa eingestuft (in Europa allein zu wenige Vergleichswerte). Wachstum, Momentum und Risiko sowie Platz und Quant Score bleiben innerhalb Europas." }));
    if (fyParts.length) root.append(el("p", { class: "qx-small", text: FY_LABEL + ": " + fyParts.map(function (cid) { return PART[cid] || cid; }).join(", ") +
      " aus dem Geschäftsjahr bis " + day(fyb.fiscalYearEnd) + " – für diese Werte fehlen Zahlen der letzten zwölf Monate." }));
    root.append(el("p", { class: "qx-small", text: ASSUMPTION }),
      el("p", { class: "qx-small", text: REGION_NOTE + " Gerechnet auf splitbereinigten Schlusskursen in Börsenwährung; das 52-Wochen-Hoch ist das höchste Schlusskursniveau. Geschäftszahlen: Fiscal.ai, Formeln und Gewichte wie bei den US-Aktien (quant-v2). Keine Anlageempfehlung." }));
    return headApi && headApi.dispose ? headApi.dispose : null;
  }

  global.QXStockEurope = { render: render, load: load, isEuropeId: function (id) { return EU_ID.test(String(id || "")); }, ASSUMPTION: ASSUMPTION, REGION_NOTE: REGION_NOTE };
})(window);
