/* =========================================================================
   VISION UNIVERSE QUANT — app/page-chartbild.js
   CHARTBILD: technische Lage einer Aktie in Sekunden verstehen

     #/aktie/<T>/chartbild     eine Aktie (Einfach | Profi)
     #/chartlagen              Uebersicht: Reihen technischer Lagen

   Reihenfolge nach Bedeutung, nicht nach Methode:
     1 Ausblick + Lage   2 Zonen (Einstieg, Ziele, Ungueltig)   3 Chart
     4 Szenarien (Haupt, Alternative, Rand)   5 Warum?   6 Historische
     Evidenz   7 Zeitebenen   8 Profi-Ansicht (Wellen, Regeln, Niveaus,
     Methodik, Quellen)
   Die Seite rechnet nicht — sie zeigt die praekomputierte Analyse
   (api/technical-intelligence-workspace.js). Texte aus ti/explain.js.
   Keine Wahrscheinlichkeit, kein Kaufsignal: Szenarien beschreiben
   Bedingungen.
   ========================================================================= */
(function (global) {
  "use strict";
  var X = global.QX, el = X.el, TI = global.VUTechnicalIntelligence, Ex = global.VUTechnical && global.VUTechnical.TIExplain, Chart = global.VUTIChart;
  var VIEW_KEY = "vu-ti-view-v1";

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function fmt(v) { return Ex ? Ex.fmt(v) : String(v); }
  function zoneText(z) { return z ? fmt(z.zoneLow) + "–" + fmt(z.zoneHigh) : "–"; }
  /* Kursmarken der Szenarien mit Einheit: die Wellenanalyse rechnet und zeigt in der Boersenwaehrung
     (USD, wie Kurs im Kopf und Chart dieser Seite); ohne Einheit war das nicht erkennbar. */
  var UNIT = " $";
  /* Europa-Aktien (Owner 20.12.2026): Schluessel ist die securityId (ref_SAP_DE_XETR, scripts/technical/lib/ti-europe.mjs),
     Kurse in Euro, Aktienseite ist die Discover-Seite des Listings (core/stock-context.js#page), Technical unter #/chart/EUROPE/<id>. */
  var EU_ID = /^ref_[A-Z0-9_]+_[A-Z0-9]{4}$/;
  function isEu(t) { return EU_ID.test(String(t || "")); }
  function stockHref(t) { return isEu(t) ? "/discover/#/s/EUROPE/" + encodeURIComponent(t) : X.routes.stock(t); }
  function withUnit(t) { return /[$€]|USD|EUR/.test(String(t)) ? t : t + UNIT; }
  function pct(v) { return isNum(v) ? Math.round(v * 100) + " %" : "–"; }
  function readView() { try { return global.localStorage.getItem(VIEW_KEY) === "pro" ? "pro" : "simple"; } catch (e) { return "simple"; } }
  function writeView(v) { try { global.localStorage.setItem(VIEW_KEY, v); } catch (e) { /* privat */ } }

  var TONE = { BULLISH: "up", BEARISH: "down", NEUTRAL: "flat", MIXED: "mixed" };
  var STATUS = { IN_ENTRY_ZONE: "Kurs in der Zone", APPROACHING: "Kurs nähert sich der Zone", EXTENDED: "Kurs weit über der Zone", BEYOND_ENTRY: "Kurs jenseits der Zone",
                 INVALIDATED: "Szenario ungültig", IN_RANGE: "Kurs innerhalb der Spanne", BREAKING: "Kurs verlässt die Spanne", WATCH: "Beobachten" };
  function statusText(s) {
    if (!s) return "";
    if (s.status === "EXTENDED" && s.direction === "BEARISH") return "Kurs weit unter der Zone – Erholung abwarten";
    return STATUS[s.status] || s.status;
  }
  var FAMILY_ORDER = ["TREND", "MOMENTUM", "STRUCTURE", "HIGHER_TIMEFRAME", "VOLUME", "PATTERN", "ELLIOTT", "WYCKOFF", "VOLATILITY"];

  // ================================================================ Bausteine
  function segmented(label, options, value, onChange) {
    var wrap = el("div", { class: "cb-seg", role: "group", "aria-label": label });
    options.forEach(function (o) {
      var b = el("button", { type: "button", class: "cb-seg-btn", "aria-pressed": o[0] === value ? "true" : "false", text: o[1] });
      b.addEventListener("click", function () { wrap.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", "false"); }); b.setAttribute("aria-pressed", "true"); onChange(o[0]); });
      wrap.append(b);
    });
    return wrap;
  }
  function levelTile(kind, label, value, sub) {
    var icon = { entry: "M3 9h18M3 15h18", target: "M5 21V4M5 4h11l-2 4 2 4H5", invalid: "M3 12h4M10 12h4M17 12h4", range: "M4 7h16M4 17h16" }[kind];
    return el("div", { class: "cb-level cb-level-" + kind, role: "listitem" }, [
      el("span", { class: "cb-level-icon", "aria-hidden": "true" }, [svgIcon(icon)]),
      el("span", { class: "cb-level-label", text: label }),
      el("strong", { class: "cb-level-value num", text: value }),
      sub ? el("span", { class: "cb-level-sub", text: sub }) : null
    ]);
  }
  function svgIcon(d) {
    var NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
    s.setAttribute("viewBox", "0 0 24 24"); p.setAttribute("d", d); s.appendChild(p); return s;
  }
  function check(status, family, statement) {
    var mark = { SUPPORTS: "✓", CONTRADICTS: "✕", NEUTRAL: "○", UNAVAILABLE: "–" }[status] || "○";
    var word = { SUPPORTS: "stützt die Struktur", CONTRADICTS: "widerspricht der Struktur", NEUTRAL: "neutral", UNAVAILABLE: "nicht verfügbar" }[status];
    return el("li", { class: "cb-check cb-check-" + String(status).toLowerCase() }, [
      el("span", { class: "cb-check-mark", "aria-hidden": "true", text: mark }),
      el("span", { class: "cb-check-body" }, [el("b", { text: (Ex ? Ex.FAMILY[family] : family) || family }), el("span", { text: " " + statement }), el("span", { class: "cb-sr", text: " (" + word + ")" })])
    ]);
  }

  // ================================================================ Szenario-Karte
  function scenarioCard(s, a, selected, onSelect) {
    var kindLabel = { PRIMARY: "Hauptszenario", ALTERNATIVE: "Alternative", TAIL: "Randszenario" }[s.kind] || s.kind;
    var dir = s.direction === "BULLISH" ? "aufwärts" : s.direction === "BEARISH" ? "abwärts" : "seitwärts";
    var kids = [
      el("div", { class: "cb-sc-head" }, [el("span", { class: "cb-sc-kind", text: kindLabel }), el("span", { class: "cb-dir cb-dir-" + (TONE[s.direction] || "flat"), text: dir })]),
      el("h3", { text: scenarioTitle(s, s.kind === "PRIMARY" ? s : null) }),
      el("p", { class: "cb-sc-note", text: (Ex && Ex.TEMPLATE[s.template]) || s.template }),
      s.status ? el("p", { class: "cb-sc-status", text: statusText(s) }) : null
    ];
    var dl = el("dl", { class: "cb-sc-dl" });
    function row(k, v) { if (v) dl.append(el("dt", { text: k }), el("dd", { class: "num", text: v === "–" ? v : v + UNIT })); }
    if (s.entryZone) row(s.kind === "TAIL" ? "Zone" : "Zone laut Methode", zoneText(s.entryZone));
    if (s.invalidation) row(s.invalidation.direction === "below" ? "Ungültig laut Methode (unter)" : "Ungültig laut Methode (über)", fmt(s.invalidation.price));
    if (s.range) { row("Untergrenze", zoneText(s.range.support)); row("Obergrenze", zoneText(s.range.resistance)); }
    kids.push(dl);
    if (s.confirmation && isNum(s.confirmation.price)) kids.push(el("p", { class: "cb-sc-note", text: "Bestätigt bei Schluss " + (s.direction === "BEARISH" ? "unter " : "über ") + fmt(s.confirmation.price) + UNIT }));
    if (s.trigger && isNum(s.trigger.price)) kids.push(el("p", { class: "cb-sc-note", text: "Tritt in den Vordergrund, wenn " + fmt(s.trigger.price) + UNIT + " per Schlusskurs " + (s.direction === "BEARISH" ? "unterschritten" : "überschritten") + " wird." }));
    if (s.expectedStructure) kids.push(el("p", { class: "cb-sc-note", text: "Erwartete Struktur: " + s.expectedStructure }));
    if (s.elliottAlternative) kids.push(el("p", { class: "cb-sc-note", text: "Alternative Wellenzählung: " + s.elliottAlternative.pattern + ", Welle " + s.elliottAlternative.wave }));
    if (s.note) kids.push(el("p", { class: "cb-sc-note", text: s.note }));
    var card = el("button", { type: "button", class: "cb-sc" + (selected ? " is-selected" : ""), "aria-pressed": selected ? "true" : "false" }, kids);
    card.addEventListener("click", function () { onSelect(s); });
    return card;
  }

  // ================================================================ Profi (Mission IV §58–§60): Schichten statt Textwand
  /* Aufbau: 1 Elliott-Ueberblick (Kacheln) → 2 Reiter (Regeln, Alternativen, Grad & Kontext, Historie, Evidenz, Quellen),
     immer nur einer offen → 3 weitere Verfahren als kompakte Karten (2–4 Kennzahlen, Details aufklappbar).
     Nichts entfaellt: jede fruehere Angabe steht in einem Reiter oder hinter "Details". */
  var LVL = { HIGH: "hoch", MODERATE: "mittel", LOW: "niedrig", UNKNOWN: "–" };
  var V2NAMES = { IMPULSE: "Impuls", LEADING_DIAGONAL: "Leading Diagonal", ENDING_DIAGONAL: "Ending Diagonal", ZIGZAG: "Zigzag", FLAT: "Flat", TRIANGLE: "Dreieck", WXY: "Doppelte Korrektur", DOUBLE_ZIGZAG: "Doppel-Zigzag", TRIPLE_ZIGZAG: "Dreifach-Zigzag" };
  var COMP = { subdivision: "Unterteilung", anchor: "Ursprung", dominance: "Dominanz des Ursprungs", coverage: "Vollständigkeit", tail: "Anschluss an heute", residual: "Restpfad", separation: "Grad-Trennung", guidelines: "Richtlinien", higherDegree: "höherer Grad", prior: "Musterhäufigkeit", similarity: "Ähnlichkeit" };
  var RCLS = { HARD_RULE: "harte Regel", HARD: "harte Regel", DEFINITION: "Definition", GUIDELINE: "Richtlinie", VU_OPERATIONAL: "VU-Grenzwert" };
  function dec(x, n) { return isNum(x) ? (typeof n === "number" ? x.toFixed(n) : String(x)).replace(".", ",") : "–"; }
  function dirWord(d) { return d === "UP" || d === "BULLISH" || d > 0 ? "aufwärts" : d === "DOWN" || d === "BEARISH" || d < 0 ? "abwärts" : "seitwärts"; }
  function dirArrow(d) { return d === "UP" || d === "BULLISH" || d > 0 ? "↗" : d === "DOWN" || d === "BEARISH" || d < 0 ? "↘" : "→"; }
  function dirTone(d) { return d === "UP" || d === "BULLISH" || d > 0 ? "up" : d === "DOWN" || d === "BEARISH" || d < 0 ? "down" : "flat"; }
  function boundText(b) { return b ? "Schluss " + (b.direction === "below" ? "unter " : "über ") + fmt(b.price) + UNIT : null; }
  function proTile(label, value, sub, tone) {
    return el("div", { class: "cb-pt" + (tone ? " cb-pt-" + tone : "") }, [el("span", { class: "cb-pt-k", text: label }), el("strong", { class: "cb-pt-v", text: value }), sub ? el("span", { class: "cb-pt-s", text: sub }) : null]);
  }
  function kv(rows) { return el("dl", { class: "cb-kv2" }, [].concat.apply([], rows.filter(Boolean).map(function (r) { return [el("dt", { text: r[0] }), el("dd", { class: "num", text: r[1] })]; }))); }
  function markOf(passed) { return passed === true ? ["✓", "erfüllt", "ok"] : passed === false ? ["✕", "verletzt", "bad"] : ["○", "offen", "open"]; }

  /** Reiter nach WAI-ARIA (tablist/tab/tabpanel, Pfeiltasten, Pos1/Ende); Inhalte entstehen erst beim ersten Oeffnen. */
  var tabSeq = 0;
  function tabset(label, items, initial) {
    var uid = "cb-tabs-" + (++tabSeq), list = el("div", { class: "cb-tabs", role: "tablist", "aria-label": label }), box = el("div", { class: "cb-tabset" }, [list]);
    var btns = [], panels = [], built = [];
    function select(i) {
      btns.forEach(function (b, q) { var on = q === i; b.setAttribute("aria-selected", on ? "true" : "false"); b.tabIndex = on ? 0 : -1; panels[q].hidden = !on; });
      if (!built[i]) { built[i] = true; var k = items[i].build(); (Array.isArray(k) ? k : [k]).forEach(function (n) { if (n) panels[i].append(n); }); }
    }
    items.forEach(function (it, i) {
      var b = el("button", { type: "button", role: "tab", class: "cb-tab", id: uid + "-t" + i, "aria-controls": uid + "-p" + i, "aria-selected": "false", tabindex: "-1" },
        [el("span", { text: it.label }), isNum(it.count) ? el("small", { class: "cb-tab-n num", "aria-hidden": "true", text: String(it.count) }) : null]);
      var p = el("div", { role: "tabpanel", class: "cb-tabpanel", id: uid + "-p" + i, "aria-labelledby": b.id, tabindex: "0", hidden: true });
      b.addEventListener("click", function () { select(i); });
      b.addEventListener("keydown", function (e) {
        var n = items.length, j = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
        if (j < 0) return;
        e.preventDefault(); select(j); btns[j].focus();
      });
      btns.push(b); panels.push(p); list.append(b); box.append(p);
    });
    select(Math.max(0, Math.min(items.length - 1, initial || 0)));
    return box;
  }

  /** Eine Regelzeile: Zeichen (✓ ✕ ○) + Aussage, Quelle erst auf Wunsch. */
  function ruleItem(passed, statement, clsLabel, source, value) {
    var m = markOf(passed);
    var head = [el("span", { class: "cb-rule-mark cb-mark-" + m[2], "aria-hidden": "true", text: m[0] }), el("span", { class: "cb-rule-text" }, [el("span", { text: statement }), el("span", { class: "cb-sr", text: " (" + m[1] + ")" })]),
      value ? el("span", { class: "cb-rule-val num", text: value }) : null];
    if (!source) return el("li", { class: "cb-rule" }, [el("div", { class: "cb-rule-head" }, head)]);
    return el("li", { class: "cb-rule" }, [el("details", {}, [el("summary", { class: "cb-rule-head" }, head.concat([el("span", { class: "cb-rule-src-btn", text: "Quelle" })])),
      el("p", { class: "cb-rule-src", text: (clsLabel ? clsLabel + " · " : "") + source })])]);
  }

  /** Zaehl-Karte (Haupt- oder Alternativlesart): Muster, Stand, was sie widerlegt; Wellen und Zonen aufklappbar. */
  function countCard(c, title, primary, rules) {
    var stand = c.complete ? "Muster abgeschlossen · danach nach Lehrbuch Bewegung " + dirWord(c.nextMove) : "Aktuell Welle " + c.currentWave.label + " von " + c.currentWave.of + " (" + (c.currentWave.role === "MOTIVE" ? "Bewegung in Musterrichtung" : "Korrektur") + ")";
    var kill = c.invalidation ? ["Widerlegt bei", boundText(c.invalidation)] : null;
    var killRule = c.invalidation && c.invalidation.ruleId ? ["Regel", ((rules && rules[c.invalidation.ruleId]) || {}).statement || c.invalidation.ruleId] : null;
    var rev = c.revision ? ["Neuzuordnung bei", boundText(c.revision)] : null;
    return el("article", { class: "cb-count" + (primary ? " is-primary" : "") }, [
      el("div", { class: "cb-count-head" }, [el("span", { class: "cb-count-k", text: title }), el("span", { class: "cb-dir cb-dir-" + dirTone(c.direction) }, [el("span", { "aria-hidden": "true", text: dirArrow(c.direction) + " " }), el("span", { text: dirWord(c.direction) })])]),
      el("p", { class: "cb-count-name", text: c.patternName + (c.variant ? " (" + c.variant.toLowerCase() + ")" : "") }),
      el("p", { class: "cb-count-stand", text: stand }),
      el("div", { class: "cb-count-bound" }, [el("span", { class: "cb-bound-icon", "aria-hidden": "true" }), kv([kill, killRule, rev, !kill && !rev ? ["Grenze", "keine harte Grenze in Reichweite"] : null])]),
      X.more("Wellen und Zonen (" + c.waves.length + ")", function () {
        var zones = (c.zones || []).map(function (z) { return el("li", {}, [el("b", { class: "num", text: zoneText(z) + UNIT }), el("span", { text: " · Welle " + z.phase + (z.kind === "COMPLETION" ? " (Abschluss)" : " (Projektion)") + " · " + (z.relations || []).slice(0, 2).join("; ") })]); });
        return [el("ol", { class: "cb-waves" }, c.waves.map(function (x) {
          return el("li", { class: x.status === "DEVELOPING" ? "is-dev" : "" }, [el("b", { text: x.notation || x.label }), el("span", { class: "num", text: " " + X.dateDe(x.fromTime) + " → " + (x.status === "DEVELOPING" ? "läuft" : X.dateDe(x.toTime)) + " · " + fmt(x.fromPrice) + " → " + fmt(x.toPrice) }),
            x.subdivision && x.subdivision.count > 1 ? el("small", { text: " · " + x.subdivision.count + " Unterwellen" + (x.subdivision.pattern ? " (" + x.subdivision.pattern + ")" : "") }) : null]);
        })), zones.length ? el("ul", { class: "cb-zlist" }, zones) : null,
          el("p", { class: "cb-small cb-dim", text: "Rang " + dec(c.rank) + " · Bestandteile: " + Object.keys(c.rankComponents || {}).map(function (k) { return k + " " + c.rankComponents[k]; }).join(", ") })];
      })
    ]);
  }

  /** Elliott in Schichten: Ueberblick-Kacheln, dann Reiter. Immer „Experimentell“; keine Wahrscheinlichkeit. */
  function elliottPro(a, rules, methodEv) {
    var E = a.pro.elliott, T = a.pro.elliottTransparency || {};
    if (!E || !E.primary) return X.card([el("div", { class: "cb-ewp-head" }, [el("h3", { class: "cb-ewp-title", text: "Elliott-Wellen" }), el("span", { class: "cb-badge cb-badge-experimental", text: "Experimentell" })]),
      el("p", { class: "cb-small", text: E && E.detail ? E.detail : "Keine regelkonforme Zählung der jüngsten Swings." })], "cb-ew-panel cb-ewp");
    var c = E.primary, alts = E.alternatives || [], RA = c.ruleAudit, ev = methodEv && methodEv.methods && methodEv.methods.ELLIOTT;
    var AP = E.applicability || T.applicability, abstain = !!(AP && AP.abstain), v3 = E.engineVersion && /^elliott-3/.test(E.engineVersion);
    var developing = T.status ? T.status === "DEVELOPING" : !c.complete;
    var cq = c.countQuality || T.countQuality, deg = T.degree || {}, hist = (T.relabeling && T.relabeling.history) || [];
    var countMain = abstain ? "Keine verlässliche Zählung" : c.patternName + (c.complete ? " · abgeschlossen" : " · " + (developing && AP && AP.level !== "HIGH" ? "mögliche " : "") + "Welle " + c.currentWave.label);
    var countSub = abstain ? "Rechnerisch beste Lesart: " + c.patternName + " – bewusst nicht als Zählung gezeigt" : c.complete ? "Muster " + dirWord(c.direction) + ", danach Bewegung " + dirWord(c.nextMove) : "Welle " + c.currentWave.label + " von " + c.currentWave.of;
    var bound = boundText(c.invalidation), revB = boundText(c.revision);

    var overview = el("div", { class: "cb-ewp-over", role: "group", "aria-label": "Überblick Elliott" }, [
      el("div", { class: "cb-ewp-count" + (abstain ? " is-abstain" : "") }, [el("span", { class: "cb-pt-k", text: "Derzeit bevorzugte Lesart" }), el("strong", { class: "cb-ewp-count-v", text: countMain }), el("span", { class: "cb-pt-s", text: countSub })]),
      el("div", { class: "cb-pt-grid" }, [
        proTile("Grad", v3 ? "Hauptgrad" : String(deg.analysis || "–"), (deg.analysis ? "Skala " + deg.analysis : "") + (E.higherDegree ? " · darüber " + (E.higherDegree.patternName || E.higherDegree.pattern) : deg.higher ? " · höherer Grad " + deg.higher : "")),
        proTile("Status", developing ? "Entwickelnd" : "Abgeschlossen", developing ? "laufende Welle, Ende offen" : "letzte Welle bestätigt"),
        proTile("Strukturklarheit", ({ HIGH: "Hoch", MODERATE: "Mittel", LOW: "Niedrig" }[E.clarityLevel] || "–"), "Eindeutigkeit der Zählung · keine Wahrscheinlichkeit", E.clarityLevel === "LOW" ? "warn" : null),
        proTile("Anwendbarkeit", AP ? (abstain ? "Keine verlässliche Zählung" : (LVL[AP.level] || "–").replace(/^./, function (m) { return m.toUpperCase(); })) : "–", AP && AP.reasons && AP.reasons.length ? AP.reasons[0] : null, abstain ? "warn" : null),
        proTile("Modellstatus", "Experimentell", (E.engineVersion || "–") + " · Prognosevorteil nicht belegt", "exp")
      ]),
      bound || revB ? el("p", { class: "cb-ewp-bound" }, [el("span", { class: "cb-bound-icon", "aria-hidden": "true" }), el("span", {}, [el("b", { text: bound ? "Widerlegt bei " : "Neuzuordnung der Wellen bei " }), el("span", { class: "num", text: bound || revB }), bound && revB ? el("span", { class: "cb-dim", text: " · Neuzuordnung bei " + revB }) : null])]) : null,
      el("p", { class: "cb-small cb-dim", text: "Hauptlesart = derzeit bevorzugte Interpretation, nicht „die richtige Zählung“. Strukturklarheit beschreibt die Eindeutigkeit des Charts, nicht die Wahrscheinlichkeit eines Ergebnisses." })
    ]);

    // ---- Regeln
    function buildRules() {
      var out = [];
      if (RA) out.push(el("div", { class: "cb-pt-row" }, [
        proTile("Regel-Audit", RA.validity === "VALID" ? "gültig" : "UNGÜLTIG", null, RA.validity === "VALID" ? "ok" : "bad"),
        proTile("Harte Regeln", RA.hardRules.satisfied + "/" + RA.hardRules.total, (RA.hardRules.open ? RA.hardRules.open + " offen · " : "") + (RA.hardRules.violated ? RA.hardRules.violated + " verletzt" : "keine verletzt")),
        proTile("Definitionen", RA.definitions.satisfied + "/" + RA.definitions.total, (RA.definitions.open ? RA.definitions.open + " offen" : "erfüllt") + (RA.vuOperational && RA.vuOperational.total ? " · VU-Grenzen " + RA.vuOperational.satisfied + "/" + RA.vuOperational.total : "")),
        proTile("Richtlinien", RA.guidelines.matched + "/" + RA.guidelines.total, "erfüllt (Wert ≥ 0,7) · nur Rang"),
        cq ? proTile("Count Quality", (LVL[cq.level] || "–") + " · " + dec(cq.score), "Regeltreue, keine Trefferquote") : null
      ]));
      else out.push(el("div", { class: "cb-pt-row" }, [proTile("Regelverletzungen", String(T.ruleViolations || 0), T.openRules ? T.openRules + " offen" : null), isNum(T.guidelineFit) ? proTile("Richtlinienpassung", dec(T.guidelineFit), "0–1 · nur Rang") : null, cq ? proTile("Count Quality", (LVL[cq.level] || "–") + " · " + dec(cq.score), "Regeltreue, keine Trefferquote") : null]));
      var list = RA ? RA.rules.map(function (x) { return { passed: x.passed, statement: x.statement || x.id, cls: x.class, source: (x.source || "") + (x.locator ? " " + x.locator : "") }; })
        : (c.rules || []).map(function (r) { var cat = (rules && rules[r.id]) || {}; return { passed: r.passed, statement: cat.statement || r.id, cls: r.cls === "HARD" ? "HARD_RULE" : "DEFINITION", source: cat.source || "" }; });
      var hard = list.filter(function (x) { return x.cls === "HARD_RULE"; }), defs = list.filter(function (x) { return x.cls !== "HARD_RULE"; });
      var li = function (x) { return ruleItem(x.passed, x.statement, RCLS[x.cls] || x.cls, x.source.trim() || null); };
      out.push(el("div", { class: "cb-rule-cols" }, [
        el("div", {}, [el("h4", { class: "cb-rule-h", text: "Harte Regeln" }), hard.length ? el("ul", { class: "cb-rules" }, hard.map(li)) : el("p", { class: "cb-small", text: "Keine harte Regel für dieses Muster geprüft." }),
          defs.length ? el("h4", { class: "cb-rule-h", text: "Definitionen und VU-Grenzwerte" }) : null, defs.length ? el("ul", { class: "cb-rules" }, defs.map(li)) : null]),
        el("div", {}, [el("h4", { class: "cb-rule-h", text: "Richtlinien – beeinflussen nur den Rang" }),
          RA ? el("ul", { class: "cb-rules" }, RA.guidelines.items.map(function (x) { return ruleItem(x.matched ? true : null, x.statement || x.id, "Richtlinie", ((x.source || "") + " " + (x.locator || "")).trim() || null, dec(x.value)); }))
            : el("ul", { class: "cb-rules" }, Object.keys(c.guidelines || {}).map(function (k) { return ruleItem(c.guidelines[k] >= 0.7 ? true : null, k, "Richtlinie", null, dec(c.guidelines[k])); }))])
      ]));
      out.push(el("p", { class: "cb-legend-marks" }, [el("span", { text: "✓ erfüllt" }), el("span", { text: "✕ verletzt" }), el("span", { text: "○ offen bzw. nicht erfüllt (Richtlinie)" })]));
      if (RA) {
        var dm = RA.dimensions || {}, d3 = function (x) { return x && isNum(x.value) ? dec(x.value) : "–"; };
        out.push(X.more("Audit-Dimensionen (0–1)", function () {
          return [kv([["Fibonacci-Passung", d3(dm.fibonacci)], ["Proportion Zeit / Preis", d3(dm.timeProportion) + " / " + d3(dm.priceProportion)],
            ["Alternation · Kanal · Extension", d3(dm.alternation) + " · " + d3(dm.channel) + " · " + d3(dm.extension)], ["Unterteilung", d3(dm.subdivision)],
            ["Momentum · Volumen", d3(dm.momentum) + " · " + (dm.volume && dm.volume.note ? "nicht verfügbar" : d3(dm.volume))], ["Richtlinienpassung", dec(T.guidelineFit)],
            ["Regelverletzungen", String(T.ruleViolations || 0) + (T.openRules ? " · " + T.openRules + " offen" : "")]])];
        }));
      }
      out.push(el("p", { class: "cb-small cb-dim", text: "Count Quality beschreibt, wie sauber der Chart den Elliott-Regeln entspricht – keine Trefferwahrscheinlichkeit." }));
      return out;
    }

    // ---- Alternativen
    function buildAlts() {
      var amb = E.ambiguity ? ({ NONE: "keine materiell andere Lesart", DEGREE: "nur Grad (dieselbe Struktur, andere Ebene)", LABEL: "nur Etikett (gleiche Wellenenden)", STRUCTURE: "strukturell (andere Wellenenden)" }[E.ambiguity.kind] || E.ambiguity.kind) : null;
      var tree = (E.candidateTree || T.candidateTree || []).map(function (b) { return el("li", { text: ({ PRIMARY: "Hauptweg", EXTENSION: "Ausdehnung", ALTERNATIVE_1: "Alternative 1", ALTERNATIVE_2: "Alternative 2" }[b.branch] || b.branch) + ": " + b.text + (isNum(b.invalidation) ? " · ungültig bei " + fmt(b.invalidation) : "") }); });
      return [
        abstain ? el("p", { class: "cb-unclear" }, [el("b", { text: "Keine verlässliche Zählung. " }), el("span", { text: "Die Lesarten unten sind rechnerisch regelkonform, aber nicht deutlich genug, um sie als Zählung zu zeigen – nur zur Transparenz." })]) : null,
        el("div", { class: "cb-count-grid" }, [countCard(c, "Hauptlesart · derzeit bevorzugt", true, rules)].concat(alts.map(function (x, q) { return countCard(x, "Alternative " + (q + 1), false, rules); }))),
        !alts.length ? el("p", { class: "cb-small", text: "Keine materiell andere Lesart gefunden." }) : null,
        amb ? el("p", { class: "cb-small" }, [el("b", { text: "Mehrdeutigkeit: " }), el("span", { text: amb + (E.ambiguity.note ? " – " + E.ambiguity.note : "") })]) : null,
        tree.length ? el("h4", { class: "cb-rule-h", text: "Mögliche Entwicklungen aus dem aktuellen Stand" }) : null, tree.length ? el("ul", { class: "cb-list" }, tree) : null,
        E.trace ? X.more("Warum diese Zählung? (" + (E.trace.candidates || 0) + " regelkonforme Lesarten geprüft)", function () {
          var ch = E.trace.chosen && E.trace.chosen.components ? Object.keys(E.trace.chosen.components).filter(function (k) { return COMP[k]; }).map(function (k) { return el("li", { text: COMP[k] + ": " + dec(E.trace.chosen.components[k]) }); }) : [];
          var rej = (E.trace.rejectedTop || []).map(function (r) { return el("li", { text: (V2NAMES[r.pattern] || r.pattern) + (r.complete ? " (abgeschlossen)" : "") + " ab " + X.dateDe(r.from) + " – " + r.why.replace(/\b(\w+)\b/g, function (m) { return COMP[m] || m; }) }); });
          return [el("h4", { text: "Merkmale der gewählten Lesart (0–1)" }), el("ul", { class: "cb-list" }, ch), rej.length ? el("h4", { text: "Nächste verworfene Lesarten" }) : null, rej.length ? el("ul", { class: "cb-list" }, rej) : null,
            el("p", { class: "cb-small cb-dim", text: "Struktur-Rangwert " + dec(E.structuralScore) + " · Abstand zur besten Alternative " + dec(E.clarity) + ". Keine Wahrscheinlichkeit." })];
        }) : null
      ];
    }

    // ---- Grad & Kontext
    function buildDegree() {
      var H = E.higherDegree, agr = T.higherDegreeAgreement;
      var amb = E.ambiguity ? ({ NONE: "Keine", DEGREE: "Nur Grad", LABEL: "Nur Etikett", STRUCTURE: "Strukturell" }[E.ambiguity.kind] || E.ambiguity.kind) : "–";
      return [el("div", { class: "cb-pt-row" }, [
        proTile("Analysegrad", v3 ? "Hauptgrad" : String(deg.analysis || "–"), "Skalennähe " + (deg.analysis || "–")),
        proTile("Höherer Grad", H ? (H.patternName || H.pattern) : deg.higher || "–", H ? "aktuell Welle " + H.current.notation + " · " + dirWord(H.current.direction) : null),
        proTile("Passung zum höheren Grad", isNum(agr) ? (agr >= 0.8 ? "passt" : agr >= 0.5 ? "neutral" : "widerspricht") : "–", isNum(agr) ? "Wert " + dec(agr) : null, isNum(agr) && agr < 0.5 ? "warn" : null),
        proTile("Mehrdeutigkeit", amb, E.ambiguity && E.ambiguity.note ? E.ambiguity.note : null)
      ]),
        kv([["Suche", (deg.engine || "–") + (isNum(deg.poolPivots) ? " · " + deg.poolPivots + " Pivots" : "") + (isNum(deg.candidates) ? " · " + deg.candidates + " Kandidaten" : "") + (deg.searchTruncated ? " · Suche gekürzt" : "")],
          ["Elliott anwendbar", AP ? (AP.abstain ? "keine verlässliche Zählung" : LVL[AP.level]) + (AP.reasons && AP.reasons.length ? " · " + AP.reasons.join("; ") : "") : "–"],
          ["Struktur-Klarheit", ({ HIGH: "hoch", MODERATE: "mittel", LOW: "niedrig (Alternativen liegen nah)" }[E.clarityLevel] || "–") + " · Rangwert " + dec(E.structuralScore) + " · Abstand zur besten Alternative " + dec(E.clarity) + " (keine Wahrscheinlichkeit)"],
          E.historicalMap ? ["Historische Karte", E.historicalMap.patterns.length + " zuletzt bestätigte Muster · Abdeckung " + pct(E.historicalMap.coverage) + " der Swings"] : null]),
        H && H.waves ? X.more("Wellen des höheren Grades (" + H.waves.length + ")", function () {
          return el("ol", { class: "cb-waves" }, H.waves.map(function (x) { return el("li", {}, [el("b", { text: x.notation || x.label }), el("span", { class: "num", text: " " + X.dateDe(x.fromTime) + " → " + X.dateDe(x.toTime) + " · " + fmt(x.fromPrice) + " → " + fmt(x.toPrice) })]); }));
        }) : null,
        el("p", { class: "cb-small cb-dim", text: "Bestätigte Zählungen werden nie rückwirkend umgeschrieben." })];
    }

    // ---- Historie
    function buildHistory() {
      var d = T.detection, R = T.relabeling;
      return [el("div", { class: "cb-pt-row" }, [
        proTile("Neuzuordnungs-Risiko", R ? ({ LOW: "gering", MEDIUM: "mittel", HIGH: "hoch" }[R.risk] || R.risk) : "–", R ? R.relabelsLast26 + " Wechsel in 26 Schritten" : null, R && R.risk === "HIGH" ? "warn" : null),
        R && isNum(R.stableFor) ? proTile("Stabil seit", R.stableFor + " Schritten", isNum(R.resetsLast26) ? R.resetsLast26 + " Neustarts in 26 Schritten" : null) : null,
        d ? proTile("Erkennungsverzug", d.barsToEngine + (d.barsToEngine === 1 ? " Bar" : " Bars"), "Welle " + d.wave + " · frühestens nach " + (isNum(d.barsToEarliest) ? d.barsToEarliest : "–")) : null,
        d && isNum(d.moveAtEngineConfirmPct) ? proTile("Kursweg bis Bestätigung", dec(d.moveAtEngineConfirmPct * 100, 1) + " %", "ab Wellenende " + X.dateDe(d.waveEndTime)) : null
      ]),
        hist.length ? el("ol", { class: "cb-timeline" }, hist.slice().reverse().map(function (h) { return el("li", {}, [el("span", { class: "cb-tl-d num", text: X.dateDe(h.d) }), el("span", { class: "cb-tl-t" }, [el("b", { text: h.to || "keine Zählung" }), el("span", { text: h.why })])]); }))
          : el("p", { class: "cb-small", text: "Keine Zählungswechsel im betrachteten Zeitraum." })];
    }

    // ---- Evidenz
    function buildEvidence() {
      return [el("div", { class: "cb-ev-head" }, [el("span", { class: "cb-badge cb-badge-" + String(ev ? ev.level : "not_established").toLowerCase(), text: ev ? ev.label : "Nicht belegt" }), el("span", { class: "cb-badge cb-badge-experimental", text: ev && ev.methodStatus ? ev.methodStatus.label : "Experimentell" })]),
        el("p", { class: "cb-ev-text", text: ev ? ev.consumer : "Für Elliott-Zählungen ist kein historischer Prognosevorteil belegt." }),
        ev && ev.pro ? kv([["Befund (Profi)", ev.pro], ev.methodStatus && ev.methodStatus.note ? ["Methodenstatus", ev.methodStatus.note] : null]) : null,
        el("p", { class: "cb-small cb-dim", text: "Die Zählung beschreibt Struktur. Sie ist keine Vorhersage und kein Signal." }),
        el("p", {}, [X.link("Methodik und Validierung →", X.routes.method("chartbild"))])];
    }

    // ---- Quellen
    function buildSources() {
      var items = RA ? RA.rules.map(function (x) { return [markOf(x.passed)[0], x.statement || x.id, RCLS[x.class] || x.class, ((x.source || "–") + " " + (x.locator || "")).trim()]; })
        .concat(RA.guidelines.items.map(function (x) { return [x.matched ? "✓" : "○", (x.statement || x.id) + " (" + dec(x.value) + ")", "Richtlinie", ((x.source || "–") + " " + (x.locator || "")).trim()]; }))
        : (c.rules || []).map(function (r) { var cat = (rules && rules[r.id]) || {}; return [markOf(r.passed)[0], cat.statement || r.id, r.cls === "HARD" ? "harte Regel" : "Definition", cat.source || "–"]; });
      return [el("ul", { class: "cb-src" }, items.map(function (x) { return el("li", {}, [el("span", { class: "cb-src-m", "aria-hidden": "true", text: x[0] }), el("span", {}, [el("b", { text: x[1] }), el("small", { text: x[2] + " · " + x[3] })])]); })),
        el("p", { class: "cb-small cb-dim", text: (RA && RA.verification ? "Fundstellen: " + RA.verification + ". " : "") + "Quellen: EWP = Frost & Prechter, Elliott Wave Principle; EWI = Gorman & Kennedy, Visual Guide; VU = Vision-Universe-Festlegung (keine Elliott-Regel)." }),
        kv([["Regelwerk", E.ruleSetVersion || "–"], ["Engine", E.engineVersion || "–"]])];
    }

    var nRules = RA ? RA.rules.length + RA.guidelines.items.length : (c.rules || []).length;
    var tabs = tabset("Elliott-Details", [
      { label: "Regeln", count: nRules, build: buildRules },
      { label: "Alternativen", count: alts.length, build: buildAlts },
      { label: "Grad & Kontext", build: buildDegree },
      { label: "Historie", count: hist.length, build: buildHistory },
      { label: "Evidenz", build: buildEvidence },
      { label: "Quellen", build: buildSources }
    ], 0);
    return el("section", { class: "qx-card cb-ew-panel cb-ewp", "aria-label": "Elliott-Wellen (Profi)" }, [
      el("div", { class: "cb-ewp-head" }, [el("h3", { class: "cb-ewp-title", text: "Elliott-Wellen" }), el("span", { class: "cb-badge cb-badge-experimental", text: "Experimentell" })]),
      overview, tabs]);
  }

  /** Kompakte Verfahrenskarte: Ueberschrift, 2–4 Kennzahlen, Details aufklappbar. */
  function proCard(title, kpis, note, detail) {
    return el("article", { class: "cb-pc" }, [el("h3", { class: "cb-pc-h", text: title }),
      el("div", { class: "cb-pc-kpis" }, kpis.filter(Boolean).map(function (k) { return el("div", { class: "cb-pc-kpi" }, [el("span", { class: "cb-pc-k", text: k[0] }), el("strong", { class: "num" + (k[2] ? " cb-tone-" + k[2] : ""), text: k[1] })]); })),
      note ? el("p", { class: "cb-pc-note", text: note }) : null, detail ? X.more("Details", detail) : null]);
  }
  function proView(a, rules, methodEv, onChart) {
    var P = a.pro, cards = [];
    var tState = function (x) { return x ? dirArrow(x.state) + " " + (x.state === "UP" ? "steigend" : x.state === "DOWN" ? "fallend" : x.state === "MIXED" ? "gemischt" : "unbestimmt") : "–"; };
    var tTone = function (x) { return x && x.state === "UP" ? "up" : x && x.state === "DOWN" ? "down" : null; };
    var t = P.trend, PHASE = { TREND_ADVANCING: "Trend schreitet voran", SECONDARY_REACTION: "Gegenbewegung zum übergeordneten Trend", PULLBACK: "Rücksetzer", NO_PRIMARY_TREND: "kein übergeordneter Trend" };
    cards.push(proCard("Hochs, Tiefs und Trend", [["Übergeordnet", tState(t.primary), tTone(t.primary)], ["Mittelfristig", tState(t.secondary), tTone(t.secondary)], ["Kurzfristig", tState(t.shortTerm), tTone(t.shortTerm)]],
      (PHASE[t.phase] || t.phase) + (t.stage && t.stage.stage ? " · Weinstein-Stufe " + t.stage.stage : ""), function () {
        var lv = function (name, x) { return x && x.flipLevel ? [name + " kippt bei", "Schluss " + (x.state === "UP" ? "unter " : "über ") + fmt(x.flipLevel)] : null; };
        return [kv([lv("Übergeordnet", t.primary), lv("Mittelfristig", t.secondary), lv("Kurzfristig", t.shortTerm)]), el("p", { class: "cb-small cb-dim", text: t.source })];
      }));
    var SR = P.supportResistance, res = SR.resistances || [], sup = SR.supports || [];
    var zli = function (x) { return el("li", {}, [el("b", { class: "num", text: zoneText(x) }), el("span", { text: " · " + x.touches + " Berührungen · Stärke " + x.strength })]); };
    cards.push(proCard("Unterstützungen und Widerstände", [["Nächster Widerstand", res[0] ? zoneText(res[0]) : "–"], ["Nächste Unterstützung", sup[0] ? zoneText(sup[0]) : "–"], ["Zonen oben / unten", res.length + " / " + sup.length]], null, function () {
      return [el("h4", { text: "Widerstände" }), el("ul", { class: "cb-list" }, res.map(zli)), el("h4", { text: "Unterstützungen" }), el("ul", { class: "cb-list" }, sup.map(zli))];
    }));
    var cl = (P.fibonacci && P.fibonacci.clusters) || [], best = cl.slice().sort(function (x, y) { return (y.anchors || 0) - (x.anchors || 0); })[0];
    cards.push(proCard("Fibonacci-Konfluenz", [["Cluster", String(cl.length)], ["Stärkster Cluster", best ? zoneText(best) : "–"], ["Anker im stärksten", best ? String(best.anchors) : "–"]], "Zählt nur, wo mehrere Anker zusammenfallen.", function () {
      return [el("ul", { class: "cb-list" }, cl.map(function (x) { return el("li", {}, [el("b", { class: "num", text: zoneText(x) }), el("span", { text: " · " + x.anchors + " Anker" })]); })),
        el("p", { class: "cb-small cb-dim", text: "Hinweis: In der VU-Studie (über 300.000 Gegenbewegungen) enden Rückläufe an 38,2/50/61,8 % nicht häufiger als knapp daneben. Fibonacci zählt deshalb nur als Konfluenz mehrerer Anker." })];
    }));
    var m = P.momentum, v = P.volatility, vo = P.volume;
    var MS = { POSITIVE: "positiv", NEGATIVE: "negativ", NEUTRAL: "neutral", UNDETERMINED: "unbestimmt" }, VR = { COMPRESSED: "ruhig", NORMAL: "normal", ELEVATED: "erhöht", EXTREME: "extrem", UNDETERMINED: "unbestimmt" };
    cards.push(proCard("Bewegungsstärke, Schwankung, Volumen", [
      ["Momentum", (m.state === "POSITIVE" ? "↗ " : m.state === "NEGATIVE" ? "↘ " : "") + (MS[m.state] || "–"), m.state === "POSITIVE" ? "up" : m.state === "NEGATIVE" ? "down" : null],
      ["RSI 14", isNum(m.rsi14) ? String(Math.round(m.rsi14)) : "–"], ["ATR", pct(v.atrPct) + " · " + (VR[v.regime] || "–")],
      ["Rel. Volumen", vo.status ? "nicht verfügbar" : fmt(vo.relativeVolume)]], m.divergence && (m.divergence.bearish || m.divergence.bullish) ? (m.divergence.bearish ? "Bärische Divergenz: neues Hoch bei schwächerem RSI" : "Bullische Divergenz: neues Tief bei stärkerem RSI") : null, function () {
      return [el("ul", { class: "cb-list" }, [
        el("li", { text: "Momentum: " + MS[m.state] + (m.dynamics ? " · " + ({ ACCELERATING: "beschleunigt", DECELERATING: "lässt nach", STEADY: "stetig" }[m.dynamics]) : "") + (isNum(m.rsi14) ? " · RSI 14: " + Math.round(m.rsi14) : "") }),
        m.divergence && m.divergence.bearish ? el("li", { text: "Bärische Divergenz: neues Hoch bei schwächerem RSI" }) : null,
        m.divergence && m.divergence.bullish ? el("li", { text: "Bullische Divergenz: neues Tief bei stärkerem RSI" }) : null,
        el("li", { text: "Schwankung (ATR): " + fmt(v.atr) + " (" + pct(v.atrPct) + " des Kurses) · Regime " + VR[v.regime] }),
        vo.status ? el("li", { text: "Volumen: nicht verfügbar (" + (vo.detail || "keine Daten") + ")" }) : el("li", { text: "Relatives Volumen " + fmt(vo.relativeVolume) + " · Volumen an steigenden/fallenden Tagen " + fmt(vo.upDownVolumeRatio) + " · " + ({ ACCUMULATION: "Akkumulation", DISTRIBUTION: "Distribution", BALANCED: "ausgeglichen" }[vo.accumulation] || "") }),
        vo.profile ? el("li", { text: "Volumenprofil (6 Monate, tagesbasiert): Schwerpunkt " + fmt(vo.profile.poc) + ", Wertbereich " + fmt(vo.profile.valueAreaLow) + "–" + fmt(vo.profile.valueAreaHigh) }) : null
      ].concat((vo.anchoredVwap || []).map(function (x) { return el("li", { text: "Anchored VWAP seit " + (x.anchor === "MAJOR_LOW" ? "großem Tief" : "großem Hoch") + " " + X.dateDe(x.anchorTime) + ": " + fmt(x.vwap) + (x.priceAbove ? " (Kurs darüber)" : " (Kurs darunter)") }); })))];
    }));
    var pats = P.patterns.patterns || [], w = P.wyckoff;
    var PST = { FORMING: "in Bildung", BREAKOUT: "Ausbruch", BREAKOUT_RETEST: "Ausbruch mit Rücktest", FAILED: "gescheitert", FAILED_BREAKOUT: "Fehlausbruch" };
    var WS = { ACCUMULATION: "Akkumulation", DISTRIBUTION: "Distribution", REACCUMULATION_OR_ACCUMULATION: "Akkumulation oder Re-Akkumulation", REDISTRIBUTION_OR_DISTRIBUTION: "Distribution oder Re-Distribution", UNDETERMINED: "offen" };
    cards.push(proCard("Chartformationen und Wyckoff", [["Aktive Formationen", String(pats.length)], pats[0] ? ["Formation", pats[0].name + " · " + (PST[pats[0].status] || pats[0].status)] : null,
      ["Wyckoff", w.status === "TRADING_RANGE" ? "Spanne · Phase " + w.phase : "keine Spanne"]], "Wyckoff ist beschreibend und fließt nicht in die Richtung ein.", function () {
      return [pats.length ? el("ul", { class: "cb-list" }, pats.map(function (p) { return el("li", {}, [el("b", { text: p.name }), el("span", { text: " · " + (PST[p.status] || p.status) + (p.breakoutLevel ? " · Ausbruchsniveau " + fmt(p.breakoutLevel) : "") + " · Formationsziel " + zoneText(p.target) })]); })) : el("p", { class: "cb-small", text: "Keine aktive Formation." }),
        w.status === "TRADING_RANGE" ? el("p", { class: "cb-small", text: "Wyckoff: Spanne " + fmt(w.range.support) + "–" + fmt(w.range.resistance) + " · " + (WS[w.schematic] || w.schematic) + " · Phase " + w.phase + " · Ereignisse: " + (w.events || []).map(function (e) { return e.event; }).join(", ") }) : el("p", { class: "cb-small", text: "Wyckoff: keine Handelsspanne erkannt." }),
        el("p", { class: "cb-small cb-dim", text: "Wyckoff ist beschreibend und fließt nicht in die Richtung ein (keine belastbare Evidenz; in der VU-Studie lag die Richtungstrefferquote unter 50 %)." })];
    }));
    var cf = a.confluence;
    cards.push(proCard("Konfluenz und Methodik", [["Einigkeit", (cf.agreement > 0 ? "+" : "") + dec(cf.agreement, 2), cf.agreement > 0.1 ? "up" : cf.agreement < -0.1 ? "down" : null], ["Abdeckung", pct(cf.coverage)], ["Verfahren", String(cf.families.length)]],
      "Gewichtete Richtung der Verfahren; Wyckoff ohne Stimmgewicht.", function () {
      return [el("div", { class: "cb-table-wrap", tabindex: "0", role: "region", "aria-label": "Tabelle, waagrecht scrollbar" }, [el("table", { class: "cb-table" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Verfahren" }), el("th", { text: "Richtung" }), el("th", { text: "Gewicht" })])]),
        el("tbody", {}, cf.families.map(function (f) { return el("tr", {}, [el("td", { text: (Ex && Ex.FAMILY[f.family]) || f.family }), el("td", { class: "num", text: (f.direction > 0 ? "+" : "") + f.direction.toFixed(2).replace(".", ",") }), el("td", { class: "num", text: f.weight.toFixed(2).replace(".", ",") })]); }))])]),
        el("p", { class: "cb-small", text: "Einigkeit (gewichtete Richtung): " + (cf.agreement > 0 ? "+" : "") + String(cf.agreement).replace(".", ",") + " · Abdeckung " + pct(cf.coverage) + ". Gewichte aus Evidenzgraden der Literatur; Wyckoff ohne Stimmgewicht." }),
        el("p", { class: "cb-small cb-dim", text: "Alle Werte aus Daten bis " + X.dateDe(a.asOf) + "; nur bestätigte Swings; dieselbe Rechnung wie im Backtest. Methodik: quant/methodology/technical-intelligence-v2.json · Elliott " + ((a.versions && a.versions.elliott) || (a.pro.elliott && a.pro.elliott.engineVersion) || "–") + " · Regelwerk " + ((a.versions && a.versions.ruleSet) || (a.pro.elliott && a.pro.elliott.ruleSetVersion) || "–") + " · Datenstand " + X.dateDe((a.versions && a.versions.dataAsOf) || a.asOf) + "." }),
        el("p", {}, [X.link("Methodik und Quellen →", X.routes.method("chartbild"))])];
    }));
    return [el("h2", { class: "cb-pro-title", text: "Elliott-Profi" }), elliottPro(a, rules, methodEv), projectionPro(a, onChart),
      el("h3", { class: "cb-pro-sub", text: "Weitere Verfahren auf einen Blick" }), el("div", { class: "cb-pro-grid" }, cards)];
  }

  // ================================================================ Seite
  /* Wellen-Bedeutung in Alltagssprache (Wellen-Inspektor). Quelle: Frost & Prechter, Kap. 1–2. */
  var WAVE_MEANING = {
    "1": "Der erste Schub einer neuen Bewegung. Er wird oft noch nicht als Richtungswechsel erkannt.",
    "2": "Der Rücklauf nach Welle 1. Er darf nie unter den Startpunkt von Welle 1 fallen.",
    "3": "Meist der kräftigste Abschnitt eines Trends – schnell und breit getragen.",
    "4": "Eine Verschnaufpause im Trend. Sie darf das Kursgebiet von Welle 1 nicht betreten.",
    "5": "Der letzte Schub des Musters, häufig mit nachlassender Kraft.",
    A: "Die erste Gegenbewegung einer Korrektur.", B: "Eine Zwischenerholung innerhalb der Korrektur – oft trügerisch.",
    C: "Die abschließende Welle einer Korrektur, häufig ähnlich lang wie A.", D: "Vierter Abschnitt eines Dreiecks; die Schwankungen werden enger.",
    E: "Letzter Abschnitt eines Dreiecks, danach folgt meist ein Ausbruch.", W: "Erster Teil einer doppelten Korrektur.", X: "Verbindungswelle zwischen zwei Korrekturen.", Y: "Zweiter Teil einer doppelten Korrektur."
  };
  var CLARITY = { CLEAR: "Klar", MODERATE: "Mittel", AMBIGUOUS: "Unklar" };
  var EVIDENCE = { NOT_ESTABLISHED: "Kein Vorteil belegt", EXPERIMENTAL: "Experimentell", NO_DATA: "Zu wenig Fälle", VALIDATED: "Bestätigt", SUPPORTED: "Gestützt", DESCRIPTIVE: "Beschreibend" };
  var KIND = { PRIMARY: "Hauptszenario", ALTERNATIVE: "Alternative", TAIL: "Randszenario" };
  /** Szenario zuerst in Alltagssprache (§61): Titel aus Richtung, Vorlage und Rolle; "Hauptszenario/Alternative" nur als Zweitlabel,
      Wellen-Fachsprache erst darunter. Die Alternative gegen die Richtung des Hauptszenarios ist eine Trendwende. */
  function scenarioTitle(s, primary) {
    if (!s) return "";
    var up = s.direction === "BULLISH", down = s.direction === "BEARISH";
    if (s.template === "RANGE" || s.range || (!up && !down)) return "Seitwärtsphase hält an";
    if (s.kind === "ALTERNATIVE" && primary && primary !== s && (primary.direction === "BULLISH" || primary.direction === "BEARISH") && primary.direction !== s.direction) return "Größere Trendwende";
    return ({
      CONTINUATION: up ? "Aufwärtstrend setzt sich fort" : "Abwärtstrend setzt sich fort",
      PULLBACK: up ? "Rücksetzer, dann weiter aufwärts" : "Erholung, dann weiter abwärts",
      BREAKOUT_RETEST: up ? "Ausbruch nach oben hält" : "Ausbruch nach unten hält",
      DEEPER_CORRECTION: up ? "Tiefere Korrektur" : "Stärkere Erholung",
      EXTENDED_MOVE: up ? "Ausgedehnter Anstieg" : "Ausgedehnter Rückgang"
    })[s.template] || (up ? "Bewegung aufwärts" : "Bewegung abwärts");
  }
  function scenarioRole(s) { return [el("span", { text: (KIND[s.kind] || s.kind) + " " }), el("span", { "aria-hidden": "true", text: dirArrow(s.direction) }), el("span", { class: "cb-switch-dw", text: " " + dirWord(s.direction) })]; }

  function waveKey(label) { return String(label || "").replace(/^.*·/, "").charAt(0).toUpperCase(); }

  /** Bottom-Sheet (mobil von unten, Desktop als Dialog) — mit Fokusfalle und Escape. */
  function sheet(title, kids) {
    var prev = document.activeElement;
    var close = el("button", { type: "button", class: "cb-sheet-close", "aria-label": "Schließen", text: "×" });
    var box = el("div", { class: "cb-sheet", role: "dialog", "aria-modal": "true", "aria-label": title }, [el("div", { class: "cb-sheet-grip", "aria-hidden": "true" }), el("div", { class: "cb-sheet-head" }, [el("h3", { text: title }), close]), el("div", { class: "cb-sheet-body" }, kids)]);
    var veil = el("div", { class: "cb-veil" }, [box]);
    function done() { veil.remove(); document.removeEventListener("keydown", key); if (prev && prev.focus) prev.focus(); }
    function key(e) { if (e.key === "Escape") done(); }
    close.addEventListener("click", done);
    veil.addEventListener("click", function (e) { if (e.target === veil) done(); });
    document.addEventListener("keydown", key);
    document.body.append(veil);
    close.focus();
    return done;
  }

  /** Wellen-Inspektor (§51): was die Welle bedeutet, warum VU sie so sieht, Regeln, Ruecklauf, Evidenz, Grenze. */
  function waveInspector(a, w, rules, methodEv) {
    var E = a.pro.elliott, c = E && E.primary, T = a.pro.elliottTransparency;
    if (!c) return;
    var k = c.waves.findIndex(function (x) { return x.label === w.label && x.toTime === w.time; });
    var wave = c.waves[k] || w, prevW = k > 0 ? c.waves[k - 1] : null;
    var len = Math.abs(wave.toPrice - wave.fromPrice), plen = prevW ? Math.abs(prevW.toPrice - prevW.fromPrice) : null;
    var retr = prevW && plen ? len / plen : null;
    var seen = {}, hard = (c.rules || []).filter(function (r) { var st = ((rules && rules[r.id]) || {}).statement || r.id; if (r.cls !== "HARD" || seen[st]) return false; seen[st] = 1; return true; });
    var ok = (c.rules || []).filter(function (r) { return r.passed === true; }).length;
    var ev = methodEv && methodEv.methods && methodEv.methods.ELLIOTT;
    sheet("Welle " + (wave.notation || wave.label), [
      el("p", { class: "cb-sheet-kicker", text: c.patternName + (wave.status === "DEVELOPING" ? " · läuft noch" : " · abgeschlossen") }),
      el("dl", { class: "qx-kv cb-insp-kv" }, [].concat.apply([], [
        ["Status", wave.status === "DEVELOPING" ? "läuft (entwickelnd) – Ende noch offen" : "abgeschlossen"],
        retr !== null ? [/^[24BDX]/.test(waveKey(wave.label)) ? "Rücklauf" : "Länge ggü. Vorwelle", Math.round(retr * 100) + " %"] : null,
        c.invalidation ? ["Ungültig, wenn", "Schluss " + (c.invalidation.direction === "below" ? "unter " : "über ") + fmt(c.invalidation.price)] : null,
        ["Höherer Grad", E.higherDegree ? (E.higherDegree.patternName || E.higherDegree.pattern) + ", Welle " + E.higherDegree.current.notation : "nicht bestimmt"],
        ["Alternativen", String((E.alternatives || []).length) + (E.ambiguity && E.ambiguity.kind === "STRUCTURE" ? " · mehrere gültige Lesarten" : "")],
        ["Modell", "Experimentell" + (E.engineVersion ? " · " + E.engineVersion : "")]
      ].filter(Boolean).map(function (r) { return [el("dt", { text: r[0] }), el("dd", { class: "num", text: r[1] })]; }))),
      el("h4", { text: "Was sie bedeutet" }), el("p", { text: WAVE_MEANING[waveKey(wave.label)] || "Teil der aktuellen Wellenstruktur." }),
      el("h4", { text: "Warum Vision Universe sie so sieht" }),
      el("ul", { class: "cb-list" }, [
        el("li", { text: ok + " von " + (c.rules || []).length + " Musterregeln erfüllt, keine verletzt" + ((c.rules || []).some(function (r) { return r.passed === null; }) ? " (einige noch offen, weil die Welle läuft)" : "") }),
        T && isNum(T.guidelineFit) ? el("li", { text: "Typische Proportionen: " + (T.guidelineFit >= 0.7 ? "gut erfüllt" : T.guidelineFit >= 0.5 ? "teilweise erfüllt" : "schwach") }) : null,
        T && isNum(T.higherDegreeAgreement) ? el("li", { text: "Passt zum größeren Bild: " + (T.higherDegreeAgreement >= 0.8 ? "ja" : T.higherDegreeAgreement >= 0.5 ? "teilweise" : "eher nicht") }) : null
      ]),
      hard.length ? el("h4", { text: "Wichtige Regeln" }) : null,
      hard.length ? el("ul", { class: "cb-list" }, hard.map(function (r) { var cat = (rules && rules[r.id]) || {}; return el("li", { text: (r.passed === true ? "✓ " : r.passed === false ? "✕ " : "○ ") + (cat.statement || r.id) }); })) : null,
      el("h4", { text: "Historisches Verhalten" }),
      el("p", { text: ev ? ev.consumer : "Für Elliott-Zählungen ist in der VU-Prüfung kein Prognosevorteil belegt. Die Zählung beschreibt die Struktur." }),
      c.invalidation ? el("h4", { text: "Was sie ungültig macht" }) : null,
      c.invalidation ? el("p", { class: "num", text: "Ein Schlusskurs " + (c.invalidation.direction === "below" ? "unter " : "über ") + fmt(c.invalidation.price) + " widerlegt diese Lesart." }) : null
    ]);
  }

  /** Overlays aus einem Replay-Schnappschuss (gleicher Datenvertrag wie die Live-Analyse). */
  function overlaysFromStep(st) {
    var z = [], inv = [], sc = st.sc;
    if (sc) {
      if (sc.e) z.push({ scenario: "PRIMARY", kind: "ENTRY", low: sc.e[0], high: sc.e[1] });
      [sc.t1, sc.t2].forEach(function (t, q) { if (t) z.push({ scenario: "PRIMARY", kind: "TARGET", order: q + 1, low: t[0], high: t[1] }); });
      if (sc.r) { z.push({ scenario: "PRIMARY", kind: "RANGE_LOW", low: sc.r[0][0], high: sc.r[0][1] }); z.push({ scenario: "PRIMARY", kind: "RANGE_HIGH", low: sc.r[1][0], high: sc.r[1][1] }); }
      if (isNum(sc.inv)) inv.push({ scenario: "PRIMARY", price: sc.inv, direction: sc.dir === "BEARISH" ? "above" : "below" });
    }
    return { zones: z, invalidations: inv, projectedPaths: [] };
  }

  /** Elliott-Kopf: ELLIOTT › Name (Ticker), Rueckweg zur Elliott-Startseite, Sprung zur Quant-Aktienseite, Frage an VU. Nur im Produktkontext /elliott/. */
  /* Elliott-Produkt: schmale Zeile ueber dem Aktienkopf. Die anderen Welten derselben Aktie (auch Quant) stehen im Navigator. */
  function elliottBar(ctx, ticker) {
    return el("nav", { class: "cb-crumbs", "aria-label": "Elliott" }, [
      el("a", { class: "cb-crumb-home", href: "/elliott/#/", text: "← Elliott" }),
      el("a", { class: "cb-crumb-link", href: "/ask/?q=" + encodeURIComponent("Erkläre die aktuelle Elliott-Lesart von " + ticker + " mit ihrer Invalidierung"), text: "Frag VU zu dieser Lesart" })
    ]);
  }

  /* ---------------------------------------------- VU3-Aktienkopf (assets/stock-navigator.js)
     Name als H1, hoechstens EIN Kurs: der Schluss der letzten Bar des Aktienbilds mit ihrem Datum (Wochenschluss bzw. Schlusskurs). Ohne echten Kurs kein Kurs. */
  function shortDate(iso) { return /^\d{4}-\d{2}-\d{2}/.test(iso || "") ? iso.slice(8, 10) + "." + iso.slice(5, 7) + "." : null; }
  function headPrice(a) {
    var last = a && a.price && a.price.close, at = shortDate(a && a.asOf);
    if (!isNum(last) || !at) return null;
    var c = (a.chart && a.chart.close) || [], ts = (a.chart && a.chart.timestamps) || [];
    var prev = c.length > 1 && ts[ts.length - 1] === a.asOf && c[c.length - 1] === last ? c[c.length - 2] : null;
    /* Wochenchart: Schluss der letzten Wochenkerze, kein aktueller Kurs - deshalb ausdruecklich "Wochenschluss". */
    return { value: last, currency: a.europe ? "EUR" : "USD", kind: a.timeframe === "1W" ? "Wochenschluss" : "close", at: at, changePct: isNum(prev) && prev > 0 ? (last / prev - 1) * 100 : null, changeLabel: a.timeframe === "1W" ? "zur Vorwoche" : "zum Vortag" };
  }
  /* VU3-Finalisierung, eine Preiswahrheit im Kopf: Technik und Elliott zeigen denselben veroeffentlichten Tages-
     schlusskurs wie Quant, Fundamental und Supertrader (Dienst getStockIntelligence, s.price). Der Wochenschluss des
     Aktienbilds ist ein Analysekurs; er steht bei der Analyse ("Datenstand") und im Kopf nur, wenn kein Tageskurs
     veroeffentlicht ist. */
  function dailyClose(s) {
    if (!s || !s.price || typeof s.price.value !== "number" || s.price.reason === "DISPLAY_NOT_PERMITTED") return null;
    var bars = s.chart && s.chart.state === "AVAILABLE" ? (s.chart.bars || []) : [];
    var last = bars.length ? bars[bars.length - 1] : null, prev = bars.length > 1 ? bars[bars.length - 2] : null;
    return { value: s.price.value, currency: "USD", kind: "close", at: X.dateDe(s.price.asOf || (last && last.date) || s.asOf),
      changePct: last && prev && prev.close > 0 ? (last.close / prev.close - 1) * 100 : null, changeLabel: "zum Vortag" };
  }
  function stockHead(host, ctx, ticker, current) {
    var name = (ctx && ctx.names && ctx.names[ticker]) || ticker, SN = global.VUStockNavigator, SCX = global.VUCore && global.VUCore.StockContext, sctx = null, api = null;
    try { if (SN && SCX) { sctx = isEu(ticker) ? SCX.fromEurope({ securityId: ticker, ticker: ctx && ctx.euTickers && ctx.euTickers[ticker], name: name }) : SCX.fromUs(ticker, { name: name }); api = SN.head(host, { ctx: sctx, current: current, name: name }); } } catch (e) { api = null; }
    if (!api || !api.el) { host.replaceChildren(el("h1", { class: "qx-h1 cb-name", text: name })); return { setPrice: function () {}, setCurrent: function () {} }; }
    /* Variante G (Owner 12.12.2026): derselbe Kopfkurs wie in allen Welten (vorläufiger Sitzungskurs, core/session-quote.js) und die Box
       Vorbörse/Nachbörse unter dem Kurs (assets/vu-day-chart.js#attachHead). Das Chartbild selbst bleibt, wie es ist. */
    if (!isEu(ticker) && global.VUDayChart && global.VUDayChart.attachHead) global.VUDayChart.attachHead(api, ticker, null, null);
    return {
      setPrice: function (p) { api.setPrice(p); },
      /* Technik und Elliott sind dasselbe Aktienbild (Einfach | Profi): der Navigator folgt der Ansicht. */
      setCurrent: function (cur) { var nav = api.el.querySelector(".vu-shead-nav"); if (nav && cur !== current) { current = cur; try { SN.mount(nav, sctx, cur); } catch (e) { /* Navigator bleibt */ } } }
    };
  }

  /* ================================================================ Elliott auf der Aktie (Konzept EHV, EX03, Screens e-stock / e-none)
     Zaehlbar heisst: die Engine stuft die Wellenzaehlung als anwendbar ein (applicability HIGH oder MODERATE, keine Enthaltung) –
     dieselbe Einstufung wie „Heute anwendbar“ auf der Elliott-Startseite (elliottApplicable im Wellen-Index). */
  var EW_RR = { LOW: "gering", MEDIUM: "mittel", HIGH: "hoch" };
  /* Klarheit A–D (Elliott-Neustart, Owner 22.11.2026): statt „keine Zählung“ zeigt das Produkt die beste regelkonforme Lesart und
     stuft sie ein. Grundlage sind nur die Einstufungen der Engine (Anwendbarkeit, Strukturklarheit); keine neue Rechnung.
     A: Anwendbarkeit hoch und Struktur klar · B: Anwendbarkeit hoch oder mittel bei klarer Struktur · C: Anwendbarkeit mittel · D: sonst. */
  var EW_GRADE = { A: ["strong", "Klarheit A", "sehr klare Struktur"], B: ["strong", "Klarheit B", "klare Struktur"], C: ["mid", "Klarheit C", "mittlere Klarheit"], D: ["weak", "Klarheit D", "unruhiger Chart, Neuzählung wahrscheinlich"] };
  function ewGrade(E) {
    var ap = E && E.applicability, lv = ap && !ap.abstain ? ap.level : "LOW", cl = E && E.clarityLevel;
    return lv === "HIGH" && cl === "HIGH" ? "A" : lv === "HIGH" || (lv === "MODERATE" && cl === "HIGH") ? "B" : lv === "MODERATE" ? "C" : "D";
  }
  /* Zeitraum des Aktienbilds: der kleinste, in dem die erste Welle der Hauptlesart beginnt (mit etwas Vorlauf). */
  function ewRange(a, E) {
    var weekly = a.timeframe === "1W", opts = weekly ? [["1J", 52], ["3J", 156], ["5J", 260]] : [["3M", 63], ["6M", 126], ["1J", 252]];
    var ts = (a.chart && a.chart.timestamps) || [], w = E && E.primary && E.primary.waves && E.primary.waves[0], from = w && w.fromTime;
    if (!from || !ts.length) return opts[0][0];
    var i = ts.findIndex(function (t) { return t >= String(from).slice(0, 10); }), need = i < 0 ? ts.length : Math.ceil((ts.length - i) * 1.15) + 2;
    for (var k = 0; k < opts.length; k++) if (opts[k][1] >= need) return opts[k][0];
    return opts[opts.length - 1][0];
  }
  function ewModel() { return global.VUElliottHome || null; }
  function ewPattern(code, fallback) { var M = ewModel(); return M ? M.patternDe(code) : fallback || code; }
  function ewName(ctx, ticker) { var n = (ctx && ctx.names && ctx.names[ticker]) || ticker, M = ewModel(); return M && M.shortName ? M.shortName(n, ticker) : n; }
  function ewShare() { var A = global.VUElliottApp, M = ewModel(), ap = A && A.state && M && M.applicableOf(A.state.home); return ap && ap.n ? ap : null; }
  /* Direktaufruf einer Aktie: die Startseite hat den Index nicht geladen – dann einmal die kleine Lieferansicht holen. */
  var ewShareP = null;
  function ewShareLoad() {
    var have = ewShare(), M = ewModel();
    if (have || !M) return Promise.resolve(have);
    return ewShareP || (ewShareP = fetch(M.INDEX_PATH, { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (h) { var ap = h && M.validate(h).ok ? M.applicableOf(h) : null; return ap && ap.n ? ap : null; }).catch(function () { ewShareP = null; return null; }));
  }
  function ewPrice(v) { return isNum(v) ? v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + UNIT : "–"; }
  var EW_KIND = { FLAT: "c", ZIGZAG: "c", DOUBLE_ZIGZAG: "x", TRIPLE_ZIGZAG: "x", WXY: "x", TRIANGLE: "t", IMPULSE: "i", ENDING_DIAGONAL: "d", LEADING_DIAGONAL: "d" };
  function ewStructSentence(c, structure) {
    var k = EW_KIND[c.pattern] || "c";
    var what = { c: "Eine Korrektur in drei Teilen", x: "Eine zusammengesetzte Korrektur", t: "Ein Dreieck in fünf Teilen", i: "Ein Impuls in fünf Wellen", d: "Eine Diagonale in fünf Wellen" }[k];
    var st = { UPTREND_ADVANCING: "Der Aufwärtstrend läuft.", CORRECTION_IN_UPTREND: "Im Aufwärtstrend läuft ein Rücksetzer.", RALLY_IN_DOWNTREND: "Im Abwärtstrend läuft eine Erholung.", DOWNTREND_ADVANCING: "Der Abwärtstrend läuft.", NO_CLEAR_TREND: "Einen klaren Trend gibt es nicht.", SIDEWAYS_RANGE: "Der Kurs läuft seitwärts." }[structure] || "";
    return what + (c.complete ? " ist abgeschlossen." : " läuft, gerade Welle " + ((c.currentWave && c.currentWave.label) || "–").replace(/^nach /, "") + ".") + (st ? " " + st : "");
  }
  function ewChapter(n, icon, title, sub, body) {
    var d = el("details", { class: "cb-ep" }, [el("summary", {}, [el("b", { class: "cb-ep-n num", text: String(n) }), el("span", { class: "vu-hud cb-ep-ic", style: "--vu-hud:40px", "aria-hidden": "true" }, [icon]),
      el("span", { class: "cb-ep-t" }, [el("b", { text: title }), el("span", { text: sub })]), el("span", { class: "cb-ep-go", "aria-hidden": "true", text: "›" })])]);
    var filled = false;
    d.addEventListener("toggle", function () { if (d.open && !filled) { filled = true; d.append(el("div", { class: "cb-ep-body" }, [].concat(body()).filter(Boolean))); } });
    return d;
  }
  function ewIcon(path) { var n = document.createElementNS("http://www.w3.org/2000/svg", "svg"); n.setAttribute("viewBox", "0 0 24 24"); n.setAttribute("width", "19"); n.setAttribute("height", "19"); n.setAttribute("fill", "none"); n.setAttribute("stroke", "currentColor"); n.setAttribute("stroke-width", "2"); n.setAttribute("stroke-linecap", "round"); n.setAttribute("stroke-linejoin", "round"); n.innerHTML = path; return n; }
  var EW_IC = { wave: '<path d="M3 17l4-6 3 3 5-8 3 4 3-3"/>', shapes: '<path d="M3 19l6-10 4 6 3-4 5 8z"/>', bars: '<path d="M6 20V12M12 20V6M18 20v-9"/>', target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>', book: '<path d="M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h9"/>', list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>', chart: '<path d="M4 19h16M6 15l4-5 3 3 5-7"/>' };
  function ewVerdict(kind, text) { var U = global.VUUI; if (U) { var t = document.createElement("template"); t.innerHTML = U.verdict(kind, text); return t.content.firstChild; } return el("span", { class: "vu-verdict vu-verdict--" + kind, text: text }); }
  function wavesPage(o) {
    var a = o.a, E = o.E, host = o.host, ticker = o.ticker, name = ewName(o.ctx, o.ticker), share = ewShare();
    if (!(E && E.primary)) {
      var noneP, listSub, shareText = function (sh) { return "Der Chart verläuft zu unruhig für eine belastbare Lesart. Das ist der Normalfall: " + (sh ? "nur " + sh.count.toLocaleString("de-DE") + " von " + sh.n.toLocaleString("de-DE") + " Aktien sind heute zählbar." : "nur wenige Aktien sind heute zählbar."); };
      if (!share) ewShareLoad().then(function (sh) { if (sh && noneP) { noneP.textContent = shareText(sh); listSub.textContent = sh.count.toLocaleString("de-DE") + " heute"; } });
      host.append(el("section", { class: "cb-ew-none", "aria-label": "Elliott " + name }, [
        el("p", { class: "cb-ew-tags" }, [ewVerdict("none", "Keine Zählung"), el("span", { class: "vu-ltag", text: "Elliott · " + name })]),
        el("h2", { class: "vu-mt", text: "Bei " + name + " lassen sich gerade keine Wellen sauber zählen." }),
        noneP = el("p", { class: "cb-ew-none-p", text: shareText(share) })]),
        el("a", { class: "vu-navcard cb-ew-link", href: "/technical/#/chart/" + (isEu(ticker) ? "EUROPE/" : "") + encodeURIComponent(ticker) }, [el("span", { class: "vu-hud", style: "--vu-hud:42px", "aria-hidden": "true" }, [ewIcon(EW_IC.chart)]), el("span", { class: "vu-navcard__text" }, [el("b", { text: "Chart-Lage in Technical ansehen" }), el("span", { text: "Trend, Zonen, Befunde" })]), el("span", { class: "cb-ep-go", "aria-hidden": "true", text: "›" })]),
        el("a", { class: "vu-navcard cb-ew-link", href: "/elliott/#/?zaehlbar=1" }, [el("span", { class: "vu-hud", style: "--vu-hud:42px", "aria-hidden": "true" }, [ewIcon(EW_IC.list)]), el("span", { class: "vu-navcard__text" }, [el("b", { text: "Aktien mit sauberer Zählung" }), listSub = el("span", { text: share ? share.count.toLocaleString("de-DE") + " heute" : "Liste der zählbaren Aktien" })]), el("span", { class: "cb-ep-go", "aria-hidden": "true", text: "›" })]));
      if (o.isPro) host.append(o.proHost);   // ?ansicht=profi: Regeln und Niveaus auch ohne Zaehlung
      return;
    }
    /* Owner 23.11.2026: Richtung und Grenze kommen aus der Zaehlung selbst (VUElliottPlan), nicht aus dem Szenario-Modell. */
    var c = E.primary, plan = global.VUElliottPlan ? global.VUElliottPlan.planOf(a) : null, inv = plan && plan.invalidation;
    var up = plan && plan.dir === "UP", down = plan && plan.dir === "DOWN";
    var weekly = a.timeframe === "1W", cl = E.clarityLevel || "MODERATE", ap = E.applicability.level, rr = o.T && o.T.relabeling ? o.T.relabeling.risk : null;
    var title = ewPattern(c.pattern, c.patternName) + (c.complete ? " abgeschlossen" : " · Welle " + ((c.currentWave && c.currentWave.label) || "–") + " läuft");
    var grade = ewGrade(E), CLV = EW_GRADE[grade], nCand = E.trace && E.trace.candidates, over = !!(plan && plan.overtaken);
    /* Ueberholt: alle Elliott-Projektionszonen dieser Zaehlung sind durchlaufen – die Bewegung passt nicht mehr zur Zaehlung. */
    var overNote = over ? el("p", { class: "vu-alert cb-ew-over", role: "status" }, [el("b", { text: "Zählung überholt. " }), el("span", { text: "Der Kurs ist über alle Zonen dieser Zählung hinausgelaufen; die Bewegung ist größer, als sie annimmt. Neuzählung steht an." })]) : null;
    /* Großes Bild (Owner 23.11.2026): Zaehlung von oben seit Handelsbeginn mit Pfad der Methode (elliott/bigpicture.js), vor der
       kurzfristigen Zaehlung der Engine 3 */
    var big = global.VUElliottBig ? global.VUElliottBig.section(a) : null;
    if (big) host.append(big);
    host.append(el("div", { class: "cb-ew-say" }, [el("div", {}, [el("p", { class: "vu-ltag", text: (big ? "Kurzfristige Zählung · " : "Wellen · ") + o.tfLabel }), el("h2", { class: "vu-mt", text: title })]), over ? ewVerdict("weak", "Zählung überholt") : ewVerdict(CLV[0], CLV[1])]));
    /* Prüfung 29.11.2026: append(null) schreibt den Text „null“; der Hinweis steht nur bei überholter Zählung. */
    [overNote, o.chartCard].forEach(function (n) { if (n) host.append(n); });
    var rows = [
      ["wave", "Struktur", ewStructSentence(c, a.outlook && a.outlook.structure), up ? ewVerdict("strong", c.complete ? "danach nach oben" : "Welle nach oben") : down ? ewVerdict("weak", c.complete ? "danach nach unten" : "Welle nach unten") : ewVerdict("none", "Richtung offen")],
      ["target", "Grenze", inv ? "Die Zählung gilt, solange " + (weekly ? "die Woche" : "der Tag") + " " + (inv.direction === "below" ? "über " : "unter ") + ewPrice(inv.price) + " schließt (Regel der Methode)." : "Für diese Zählung nennt die Methode keine feste Ungültig-Marke.", ewVerdict("mid", "Ungültig-Marke")],
      ["book", "Klarheit", CLV[1] + ": " + CLV[2] + "." + (grade === "D" ? " Diese Lesart ist die derzeit beste" + (nCand > 1 ? " von " + nCand.toLocaleString("de-DE") + " regelkonformen" : "") + "; der Chart lässt mehrere Zählungen zu." : "") + (rr && EW_RR[rr] ? " Gefahr einer Neuzählung " + EW_RR[rr] + "." : ""), ewVerdict(CLV[0], CLV[1])]
    ];
    host.append(el("section", { class: "cb-story", "aria-label": "Die Lesart in drei Sätzen", tabindex: "0" }, [el("p", { class: "vu-ltag", text: "Die Lesart in drei Sätzen" })].concat(rows.map(function (r) {
      return el("div", { class: "cb-story-r" }, [el("span", { class: "vu-hud", style: "--vu-hud:34px", "aria-hidden": "true" }, [ewIcon(EW_IC[r[0]])]), el("div", {}, [el("span", { class: "vu-ltag", text: r[1] }), el("p", { text: r[2] })]), r[3]]);
    }))));
    var ov = a.overlays && a.overlays.waves, waves = (ov && ov.primary) || [];
    var alts = (E.alternatives || []).slice(0, 3), others = [];   // Szenario-Modell gehoert nicht zu den Elliott-Lesarten (Owner 23.11.2026)
    host.append(el("div", { class: "cb-eps" }, [
      ewChapter(1, ewIcon(EW_IC.wave), "Die Wellen im Chart", waves.length ? waves.map(function (w) { return w.label; }).join(" · ") + " mit Datum" : "Wellen der Lesart", function () {
        return [el("ol", { class: "cb-list cb-ew-waves" }, waves.map(function (w) { return el("li", { class: "num" }, [el("b", { text: "Welle " + w.label }), " · " + X.dateDe(w.time) + " · " + ewPrice(w.price) + (w.status === "DEVELOPING" ? " · im Aufbau" : "")]); })),
          ov && ov.alternative && ov.alternative.length ? segmented("Lesart im Chart", [["primary", "Hauptlesart"], ["alt", "Alternative"]], "primary", o.onWaves) : null,
          el("p", { class: "cb-small cb-dim", text: "Eine Wellenmarke im Chart antippen erklärt die Welle." })];
      }),
      ewChapter(2, ewIcon(EW_IC.shapes), "Andere Lesarten", "Alternative Zählungen", function () {
        var li = alts.map(function (x, i) { return el("li", {}, [el("b", { text: (i ? "Weitere Lesart: " : "Alternative Zählung: ") + ewPattern(x.pattern, x.patternName) + (x.complete ? " abgeschlossen" : ", Welle " + ((x.currentWave && x.currentWave.label) || "–")) }),
          x.invalidation ? " · ungültig bei Schluss " + (x.invalidation.direction === "below" ? "unter " : "über ") + ewPrice(x.invalidation.price) : null]); });
        others.forEach(function (x) { li.push(el("li", {}, [el("b", { text: (x.kind === "TAIL" ? "Randszenario" : "Alternative") + ": " + (x.direction === "BULLISH" ? "nach oben" : x.direction === "BEARISH" ? "nach unten" : "seitwärts") }),
          x.invalidation ? " · gilt, solange kein Schluss " + (x.invalidation.direction === "below" ? "unter " : "über ") + ewPrice(x.invalidation.price) + " liegt" : null])); });
        return [li.length ? el("ul", { class: "cb-list" }, li) : el("p", { class: "cb-small", text: "Keine materiell andere Lesart." }),
          el("p", { class: "cb-small cb-dim", text: "Hauptlesart = derzeit bevorzugte Interpretation, nicht „die richtige Zählung“." })];
      }),
      ewChapter(3, ewIcon(EW_IC.bars), "Was früher in ähnlichen Lagen geschah", "Forschung, nicht zertifiziert", function () { return [o.evidence, o.replay]; })
    ]));
    host.append(o.proOpen, o.proHost);
  }

  async function chartbild(main, ctx, ticker, params, opts) {
    var inElliott = !!(opts && opts.product === "elliott");
    /* Im Elliott-Produkt bestimmt die Adresse die Ansicht: /elliott/#/<T> = Technik (Einfach), ?ansicht=profi = Elliott (Profi). */
    var view = params && params.get("ansicht") === "profi" ? "pro" : inElliott ? "simple" : readView();
    var layout = params && /^[abcd]$/.test(params.get("layout") || "") ? params.get("layout") : "d";
    var eu = isEu(ticker);
    UNIT = eu ? " €" : " $";
    /* Europa: Name und Kuerzel vor dem Kopf aus dem Europa-Index der Analyse (auch fuer ausgelassene Titel, mit Grund). */
    var euIx = eu && TI.getEuropeIndex ? await TI.getEuropeIndex().catch(function () { return null; }) : null;
    if (eu && ctx) {
      var euRow = euIx ? (euIx.rows || []).concat(euIx.skipped || []).filter(function (r) { return r.t === ticker; })[0] : null;
      ctx.names = ctx.names || {}; ctx.euTickers = ctx.euTickers || {};
      if (euRow && euRow.n) ctx.names[ticker] = euRow.n;
      if (euRow && euRow.d) ctx.euTickers[ticker] = euRow.d;
    }
    main.append(inElliott ? elliottBar(ctx, eu ? (ctx && ctx.names && ctx.names[ticker]) || ticker : ticker) : el("a", { class: "v2-back qx-back", href: stockHref(ticker), text: "← Zur Aktienanalyse " + ticker }));
    var headHost = el("div", { class: "cb-head" }); main.append(headHost);
    var head = stockHead(headHost, ctx, ticker, view === "pro" ? "elliott" : "technik"), dailySet = false;
    if (!eu && ctx && ctx.api && ctx.api.getStockIntelligence) ctx.api.getStockIntelligence(ticker).then(function (s) { var p = dailyClose(s); if (p) { dailySet = true; head.setPrice(p); } }).catch(function () { /* Kopf ohne Tageskurs */ });
    var host = el("div", { class: "cb cb-layout-" + layout }, [X.loading("Chartbild wird geladen …")]);
    main.append(host);
    var res = await TI.getAnalysis(ticker);
    host.replaceChildren();
    if (res.state !== "AVAILABLE") {
      var label = eu ? (ctx && ctx.euTickers && ctx.euTickers[ticker]) || (ctx && ctx.names && ctx.names[ticker]) || ticker : ticker;
      host.append(el("p", { class: "vu-result cb-none", text: "Für " + label + " liegt noch kein Chartbild vor" }),
        el("p", { class: "vu-empty", text: res.state === "ERROR" ? "Die Daten konnten gerade nicht geladen werden. Bitte später erneut versuchen." : eu && res.text ? res.text : "Für die Analyse braucht es mindestens drei Jahre Kursverlauf. Dieser Titel ist (noch) nicht abgedeckt." }),
        el("div", { class: "qx-actions" }, [X.btn("Zur Aktienanalyse", stockHref(ticker), "secondary")]));
      return;
    }
    var a = res.analysis;
    /* Leitmarkt (Elliott-Neustart Schritt 2): Name und Quelle statt Aktienkopf; kein Tageskurs aus dem Aktiendienst. */
    if (a.market) {
      if (ctx && ctx.names) ctx.names[ticker] = a.market.name;
      main.dataset.market = a.market.id;   // Elliott-Bild ohne Aktien-Verweise (elliott/wellen.css, elliott/aktie.js)
      headHost.replaceChildren(el("h1", { class: "qx-h1 cb-name", text: a.market.name }), el("p", { class: "cb-small cb-dim", text: a.market.via + (a.market.source && a.market.source.attribution ? " · " + (/^Quelle: /.test(a.market.source.attribution) ? a.market.source.attribution : "Daten: lizenzierter Kursdatenanbieter") : "") }));
      head = { setPrice: function () {}, setCurrent: function () {} }; dailySet = true;
    }
    /* Red-Team 2 C1: unveraenderter Schlusskurs ueber mehrere Bars (Uebernahme, Delisting, Aussetzung) – kein Chartbild, kein Kurs im Kopf. */
    if (a.dataQuality && a.dataQuality.stalePriceBars) {
      host.append(el("p", { class: "vu-result cb-none", text: "Für " + ticker + " gibt es kein aktuelles Chartbild" }),
        el("p", { class: "vu-alert", role: "status", text: "Der Schlusskurs ist seit " + a.dataQuality.stalePriceBars + (a.timeframe === "1W" ? " Wochen" : " Handelstagen") + " unverändert – etwa nach einer Übernahme, einem Delisting oder einer Handelsaussetzung. Für eine solche Kursreihe gibt es keine Szenarien." }),
        el("div", { class: "qx-actions" }, [X.btn("Zur Aktienanalyse", stockHref(ticker), "secondary")]));
      return;
    }
    /* Datenstand-Richtlinie (data-freshness-1.0.0): zurueckgehaltene Titel zeigen keine laufende These – nur Zustand, Hinweis und im Profi-Modus die Belege. */
    var fz = a.freshness || null;
    var ageTxt = fz && fz.ageTradingDays != null ? fz.ageTradingDays + (fz.ageTradingDays === 1 ? " Handelstag" : " Handelstage") + " alt" : null;
    if (a.withheld && fz) {
      host.append.apply(host, [el("p", { class: "vu-result cb-none", text: fz.title || "Analyse zurückgehalten" }),
        el("p", { class: "vu-alert", role: "status" }, [el("span", {}, [el("b", { text: (fz.badge || "Zurückgehalten") + ". " }), el("span", { text: (fz.text || "Die Kursreihe ist nicht aktuell genug für eine laufende technische These.") + " Letzter Stand der Kursreihe: " + X.dateDe(fz.lastBar) + "." })])]),
        view === "pro" ? el("dl", { class: "cb-facts" }, [
          el("dt", { text: "Letzte Bar" }), el("dd", { class: "num", text: X.dateDe(fz.lastBar) }),
          el("dt", { text: "Alter" }), el("dd", { class: "num", text: (ageTxt || "–") + " (Bezug " + X.dateDe(fz.reference) + ")" }),
          el("dt", { text: "Einstufung" }), el("dd", { text: fz.state + " · Richtlinie " + fz.version }),
          el("dt", { text: "Grund" }), el("dd", { text: fz.reason ? fz.reason.text + (fz.reason.known ? "" : " (nicht belegt)") : "–" })]) : null,
        el("div", { class: "qx-actions" }, [X.btn("Zur Aktienanalyse", stockHref(ticker), "secondary")])].filter(Boolean));   // null-Kinder wuerden als Text "null" erscheinen
      return;
    }
    if (!dailySet) head.setPrice(headPrice(a));
    var rules = (await TI.getRulesCatalog()).rules, methodEv = await (TI.getMethodEvidence ? TI.getMethodEvidence() : Promise.resolve(null));
    var tfLabel = a.timeframe === "1W" ? "Wochenchart" : "Tageschart";
    var scen = a.scenarios || [], kinds = scen.map(function (s) { return s.kind; });
    var kind = kinds[0] || "PRIMARY", E = a.pro.elliott, T = a.pro.elliottTransparency;
    var clarity = a.clarity || { level: "MODERATE", text: "" }, badge = a.evidenceBadge || { level: "NO_DATA", label: "–", text: "" };
    var abstain = !!(E && E.applicability && E.applicability.abstain);
    var uncertain = clarity.level === "AMBIGUOUS";
    function scenarioOf(k) { return scen.filter(function (s) { return s.kind === k; })[0] || null; }

    // ---------------------------------------------- Ergebnis zuerst: Ausblick gross, Struktur, zwei Statuspunkte
    var outlook = a.outlook.label, tone = TONE[outlook] || "flat";
    var hero = el("header", { class: "cb-hero cb-tone-" + tone }, [
      el("p", { class: "vu-eyebrow cb-kicker", text: "Technischer Ausblick · " + tfLabel }),
      el("p", { class: "cb-outlook" }, [el("span", { class: "cb-dot", "aria-hidden": "true" }), el("span", { text: (Ex && Ex.OUTLOOK[outlook]) || outlook })]),
      el("p", { class: "cb-structure", text: (Ex && Ex.STRUCTURE[a.outlook.structure]) || a.outlook.structure }),
      el("p", { class: "cb-layers" }, [
        el("span", { class: "vu-status cb-layer cb-clarity-" + clarity.level.toLowerCase(), title: clarity.text || null }, [el("span", { class: "cb-layer-k", text: "Chartbild " }), el("b", { text: "Struktur " + String(CLARITY[clarity.level] || "–").toLowerCase() })]),
        el("span", { class: "vu-status cb-layer cb-ev-" + badge.level.toLowerCase(), "data-tone": badge.level === "VALIDATED" || badge.level === "SUPPORTED" ? "good" : "warn", title: badge.text || null }, [el("span", { class: "cb-layer-k", text: "Historie " }), el("b", { text: badge.label })])
      ])
    ]);
    /* Veraltete Kursdaten bleiben eine sichtbare Warnung (mit Alter in Handelstagen). */
    var staleAlert = fz && fz.state === "DELAYED" ? el("p", { class: "vu-alert cb-delayed", role: "status", text: (fz.badge || fz.line) + (ageTxt ? " · " + ageTxt : "") }) : null;

    // ---------------------------------------------- Szenario-Umschalter
    var tabs = el("div", { class: "cb-switch", role: "tablist", "aria-label": "Szenario wählen" });
    var scText = el("p", { class: "cb-sc-text", "aria-live": "polite" });
    function scenarioSentence(s) {
      if (!s) return "";
      var t = (Ex && Ex.TEMPLATE[s.template]) || s.template;
      var role = { PRIMARY: "die derzeit bevorzugte Lesart", ALTERNATIVE: "die Alternative zur bevorzugten Lesart", TAIL: "ein Randszenario" }[s.kind] || "";
      var cond = s.invalidation && !(s.kind === "PRIMARY" && scenarioOf("ALTERNATIVE")) ? " Die Lesart gilt, solange kein Schlusskurs " + (s.invalidation.direction === "below" ? "unter " : "über ") + fmt(s.invalidation.price) + " liegt." : "";
      return scenarioTitle(s, scenarioOf("PRIMARY")) + (role ? " – " + role : "") + "." + cond + (s.note ? " " + s.note + "." : "") + " Fachlich: " + String(t).split(" —")[0] + ".";
    }
    function selectKind(k) {
      kind = k;
      tabs.querySelectorAll("button").forEach(function (b) { var on = b.dataset.kind === k; b.setAttribute("aria-selected", on ? "true" : "false"); b.tabIndex = on ? 0 : -1; });
      scText.textContent = scenarioSentence(scenarioOf(k));
      fillLevels(scenarioOf(k)); draw();
    }
    kinds.forEach(function (k) {
      var sk = scenarioOf(k);
      var b = el("button", { type: "button", role: "tab", class: "cb-switch-btn", dataset: { kind: k }, "aria-label": null }, [el("span", { class: "cb-switch-t", text: scenarioTitle(sk, scenarioOf("PRIMARY")) }),
        el("small", { class: "cb-switch-k" }, sk ? scenarioRole(sk) : [KIND[k] || k])]);
      if (sk) b.append(el("span", { class: "cb-sr", text: ", " + dirWord(sk.direction) }));
      b.addEventListener("click", function () { selectKind(k); });
      b.addEventListener("keydown", function (e) {
        var i = kinds.indexOf(kind), n = kinds.length, j = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
        if (j < 0) return;
        e.preventDefault(); selectKind(kinds[j]); var nb = tabs.querySelector('[data-kind="' + kinds[j] + '"]'); if (nb) nb.focus();
      });
      tabs.append(b);
    });

    // ---------------------------------------------- Schluesselniveaus als Kennzahlen
    /* Barrierefreiheit: eine Liste nur mit Eintraegen (axe aria-required-children; jede Kennzahl ist ein listitem). */
    var levels = el("div", { class: "cb-levels", "aria-label": "Schlüsselniveaus des Szenarios" });
    function fillLevels(s) {
      fillLevelTiles(s);
      if (levels.childElementCount) levels.setAttribute("role", "list"); else levels.removeAttribute("role");
    }
    function fillLevelTiles(s) {
      levels.replaceChildren();
      if (!s) return;
      if (s.range) { levels.append(levelTile("range", "Untergrenze", zoneText(s.range.support)), levelTile("range", "Obergrenze", zoneText(s.range.resistance))); return; }
      if (s.entryZone) levels.append(levelTile("entry", s.kind === "TAIL" ? "Tiefere Zone" : "Schlüsselzone", zoneText(s.entryZone) + UNIT, statusText(s)));
      if (s.invalidation) levels.append(levelTile("invalid", "Ungültig laut Methode", fmt(s.invalidation.price) + UNIT, (s.invalidation.direction === "below" ? "Schluss darunter" : "Schluss darüber")));
    }

    // ---------------------------------------------- Chart
    var chartHost = el("div", { class: "cb-chart", tabindex: "0", role: "region", "aria-label": "Chart mit Zonen und Szenario" });
    /* Elliott-Neustart (Owner 22.11.2026): im Elliott-Produkt stehen die Wellen der Hauptlesart immer im Chart, auch bei niedriger
       Klarheit (dann als Klarheit D gekennzeichnet), und der Zeitraum beginnt vor der ersten Welle der Lesart. */
    var range = a.timeframe === "1W" ? (inElliott ? ewRange(a, E) : "3J") : (inElliott ? ewRange(a, E) : "6M"), mode = inElliott && a.chart && !a.chart.closeOnly ? "candles" : "line", wavesOn = view === "pro" || (inElliott ? !!(E && E.primary) : (!abstain && E && E.primary));
    var ranges = a.timeframe === "1W" ? [["1J", "1 J", 52], ["3J", "3 J", 156], ["5J", "5 J", 260]] : [["3M", "3 M", 63], ["6M", "6 M", 126], ["1J", "1 J", 252]];
    var replayStep = null, waveSet = "primary";
    /* Elliott-Projektion als eigene Chart-Ebene (Szenario | Projektion), Preisachse logarithmisch bei großer Spanne */
    var pjSel = pickProjection(a, view === "pro"), lens = "scenario", pjWhich = "primary", pjLog = null;
    function pjThesis() { var p = pjSel && pjSel.p; if (!p) return null; if (pjWhich === "motive") return pjSel.motive || null;
      if (/^xh:/.test(pjWhich)) return pjSel.exploreH[+pjWhich.slice(3)] || null;
      if (/^xc:/.test(pjWhich)) return pjSel.exploreC[+pjWhich.slice(3)] || null;
      if (!p.consumerVisible && view !== "pro") return pjSel.motive || pjSel.exploreH[0] || null; return pjWhich === "alt" ? pjAlt(p) : p.primary || p.alternative || pjSel.motive || pjSel.exploreH[0] || pjSel.exploreC[0] || null; }
    function pjAutoLog(t) { if (!t || !t.zones.length) return false; var hi = Math.max.apply(null, t.zones.map(function (z) { return z.high; }).concat(a.chart.close)), lo = Math.min.apply(null, t.zones.map(function (z) { return z.low; }).concat(a.chart.close.slice(-260))); return lo > 0 && hi / lo > 4; }
    function barsFor() { var r = ranges.filter(function (x) { return x[0] === range; })[0]; return r ? r[2] : 126; }
    /* VU3-Kurschart: Linie gruen ueber dem Startkurs des gezeigten Zeitraums, rot darunter (nur Darstellung, keine Rechnung). */
    function direction() { var c = a.chart.close || [], n = c.length, f = c[Math.max(0, n - barsFor())], l = c[n - 1]; return !isNum(f) || !isNum(l) || l === f ? "flat" : l > f ? "up" : "down"; }
    function waveMarks() {
      if (replayStep) return replayStep.ew && !replayStep.ew.ab ? replayStep.ew.waves.map(function (w) { return { label: w[2], time: w[0], price: w[1], status: w[3] ? "DEVELOPING" : "CONFIRMED" }; }) : [];
      /* Projektions-Ebene mit These des hoeheren Grades: dessen Wellen (1)…(4) statt der Hauptgrad-Zaehlung */
      var pt = lens === "projection" ? pjThesis() : null;
      if (pt && (pt.degree === "HIGHER" || altSource(pt)) && pt.anchorWaves) return pt.anchorWaves.map(function (w) { return { label: w.label, display: pt.degree === "HIGHER" ? "(" + w.label + ")" : w.label, time: w.toTime, price: w.toPrice, fromPrice: w.fromPrice, status: w.status }; });
      var ov = a.overlays && a.overlays.waves;
      if (!ov || !ov.primary.length || (!ov.consumerVisible && view !== "pro" && !inElliott)) return [];
      var list = waveSet === "alt" && ov.alternative && ov.alternative.length ? ov.alternative : ov.primary;
      return list.map(function (w) { return { label: w.label, display: view === "pro" ? w.notation : w.label, time: w.time, price: w.price, fromPrice: w.fromPrice, status: w.status }; });
    }
    function draw() {
      var width = Math.max(300, Math.min(1100, chartHost.clientWidth || main.clientWidth - 24));
      pjSel = pickProjection(a, view === "pro");
      /* gewaehlte Lesart ist in dieser Ansicht nicht mehr vorhanden (z. B. Candidate Explorer nach Wechsel von Profi zu Einfach) → zurueck zum Szenario */
      if (lens === "projection" && !pjThesis()) { lens = "scenario"; pjWhich = "primary"; if (lensSeg) lensSeg.querySelectorAll("button").forEach(function (b, q) { b.setAttribute("aria-pressed", q === 0 ? "true" : "false"); }); }
      var pjT = !replayStep && lens === "projection" ? pjThesis() : null, pjOnChart = !!(pjT && pjT.zones);
      if (lensSeg) lensSeg.hidden = !pjSel || !(pjSel.p.primary || pjSel.p.alternative || pjSel.motive || pjSel.exploreH.length || pjSel.exploreC.length) || (!pjSel.p.consumerVisible && !pjSel.motive && !pjSel.exploreH.length && view !== "pro");
      if (logSeg) logSeg.hidden = !pjOnChart;
      /* Ebene nicht (mehr) verfuegbar (z. B. Wechsel von Profi zu Einfach bei zurueckgehaltener These) → zurueck zum Szenario */
      if (lens === "projection" && lensSeg && lensSeg.hidden) { lens = "scenario"; lensSeg.querySelectorAll("button").forEach(function (b, q) { b.setAttribute("aria-pressed", q === 0 ? "true" : "false"); }); }
      pjLegend.hidden = !pjOnChart; motiveNote.hidden = !(pjOnChart && pjT.source === "MOTIVE_ALTERNATIVE"); exploreNote.hidden = !(pjOnChart && pjT.role === "EXPLORE_HIGHLIGHT"); candidateNote.hidden = !(pjOnChart && pjT.role === "EXPLORE_CANDIDATE");
      if (waveSeg) waveSeg.querySelectorAll("button").forEach(function (b, q) { b.setAttribute("aria-pressed", (q === 1) === !!wavesOn ? "true" : "false"); }); var scLeg = chartCard && chartCard.querySelector(".cb-legend-sc"); if (scLeg) scLeg.hidden = pjOnChart;
      chartHost.dataset.direction = direction(); chartHost.dataset.mode = mode;
      /* W05: in Elliott ohne belastbare Lesart zeigt der Chart die Marktstruktur (Unterstützung neongrün, Widerstand grau) statt Szenario-Zonen. */
      var ms = inElliott ? null : structureOnly() ? structureOverlay() : null;
      /* Elliott-Plan (Owner 23.11.2026, ersetzt den Szenario-Plan im Elliott-Chart): nur, was aus der Zaehlung folgt – Ungueltig-Marke der
         Zaehlung und, wenn die Engine sie zeigt, die noch offene Zone der Elliott-Projektion. Zonen und Pfad des Szenario-Modells
         (Widerstand, Unterstuetzung) stehen nicht im Elliott-Chart (VUElliottPlan, elliott/engine/plan.js, keine neue Rechnung). */
      var ewPlan = inElliott && global.VUElliottPlan ? global.VUElliottPlan.planOf(a) : null;
      var io = inElliott && !replayStep && !pjOnChart ? { zones: ewPlan && ewPlan.zone ? [{ scenario: "PRIMARY", kind: "ENTRY", low: ewPlan.zone.low, high: ewPlan.zone.high }] : [], invalidations: ewPlan && ewPlan.invalidation ? [{ scenario: "PRIMARY", price: ewPlan.invalidation.price, direction: ewPlan.invalidation.direction, basis: "CLOSE" }] : [], projectedPaths: [] } : null;
      chartHost.classList.toggle("is-ew", !!io); chartHost.classList.toggle("is-ew-weak", !!(ewPlan && (ewPlan.abstain || ewPlan.overtaken)));
      if (scLeg0) scLeg0.hidden = !!ms; if (msLeg) msLeg.hidden = !ms;
      chartHost.replaceChildren(Chart.render({ chart: a.chart, overlays: ms ? ms : io ? io : replayStep ? overlaysFromStep(replayStep) : a.overlays, scenarioKind: ms ? "STRUCTURE" : replayStep || io ? "PRIMARY" : kind, scenario: ms ? null : scenarioOf(kind),
        projection: pjOnChart ? pjChart(pjT, pjT.source === "ALTERNATIVE" || altSource(pjT) ? "alt" : null) : null, logScale: pjOnChart ? (pjLog === null ? pjAutoLog(pjT) : pjLog) : false,
        cutoff: replayStep ? replayStep.d : null, showPath: !replayStep && !ms && !io, uncertain: replayStep ? replayStep.cl === "AMBIGUOUS" : uncertain,
        waves: wavesOn ? waveMarks() : null, waveTone: !replayStep && (waveSet === "alt" || (pjOnChart && altSource(pjT))) ? "alt" : null, onWave: replayStep || waveSet === "alt" || (pjOnChart && (pjT.degree === "HIGHER" || altSource(pjT))) ? null : function (w) { waveInspector(a, w, rules, methodEv); },
        width: width, height: width < 520 ? 380 : 460, bars: barsFor(), mode: mode, title: (a.europe && a.europe.ticker || ticker) + " · Chartbild · " + tfLabel, labels: true }));
      if (replayStep) chartHost.prepend(el("p", { class: "cb-replay-flag", role: "status", text: "Zeitreise · Stand " + X.dateDe(replayStep.d) + " · nur damals verfügbare Daten" }));
      chartCard.classList.toggle("is-replay", !!replayStep);
    }
    function structureOnly() { return inElliott && view !== "pro" && !replayStep && lens !== "projection" && !(pjSel && (pjSel.p.consumerVisible || pjSel.motive || (pjSel.exploreH || []).length)); }
    function structureOverlay() {
      var sr = (a.pro && a.pro.supportResistance) || {}, sp = (sr.supports || [])[0], rs = (sr.resistances || [])[0], zones = [];
      if (sp && rs && isNum(sp.zoneLow) && isNum(rs.zoneLow) && sp.zoneHigh >= rs.zoneLow && rs.zoneHigh >= sp.zoneLow) {
        var lo = Math.min(sp.zoneLow, rs.zoneLow), hi = Math.max(sp.zoneHigh, rs.zoneHigh);
        return { zones: [{ scenario: "STRUCTURE", kind: "RANGE_LOW", low: lo, high: hi, tone: "support", label: "Unterstützung und Widerstand " + zoneText({ zoneLow: lo, zoneHigh: hi }) }], invalidations: [], projectedPaths: [] };
      }
      if (sp && isNum(sp.zoneLow)) zones.push({ scenario: "STRUCTURE", kind: "RANGE_LOW", low: sp.zoneLow, high: sp.zoneHigh, tone: "support", label: "Unterstützung " + zoneText(sp) });
      if (rs && isNum(rs.zoneLow)) zones.push({ scenario: "STRUCTURE", kind: "RANGE_HIGH", low: rs.zoneLow, high: rs.zoneHigh, tone: "resistance", label: "Widerstand " + zoneText(rs) });
      return zones.length ? { zones: zones, invalidations: [], projectedPaths: [] } : null;
    }
    var motiveNote = el("p", { class: "cb-small", hidden: true, text: "Im Chart: Wellen der alternativen Lesart (mögliche Welle 3) – nicht die bevorzugte Zählung, niedrige Strukturklarheit." });
    var exploreNote = el("p", { class: "cb-small", hidden: true, text: "Im Chart: Wellen eines Explore Highlights (explorativ) – regelkonforme alternative Lesart, aber nicht als reguläre Alternative freigegeben." });
    var candidateNote = el("p", { class: "cb-small cb-pj-cnote", hidden: true, text: "Im Chart: technische Lesart aus dem Candidate Explorer – nachrangig, kein Highlight, nicht als reguläre Alternative freigegeben. Zum Nachvollziehen, nicht als Empfehlung." });
    var pjLegend = el("p", { class: "cb-legend cb-legend-pj", hidden: true }, [el("span", { class: "cb-key cb-key-pj-base", text: "Basis" }), el("span", { class: "cb-key cb-key-pj-extended", text: "Erweitert" }), el("span", { class: "cb-key cb-key-pj-extreme", text: "Extrem" }),
      el("span", { class: "cb-key cb-key-pj-conf", text: "Bestätigung" }), el("span", { class: "cb-key cb-key-invalid", text: "Ungültig (Schlusskurs)" }), el("span", { class: "cb-dim", text: "Projektion ≠ Wahrscheinlichkeit · keine Zeitangabe" })]);
    var lensSeg = segmented("Ebene", [["scenario", "Szenario"], ["projection", "Elliott-Projektion"]], lens, function (v) { if (v === "projection") showProjection(pjWhich, true); else { lens = v; draw(); } });
    var logSeg = segmented("Preisachse", [["lin", "Linear"], ["log", "Log"]], "lin", function (v) { pjLog = v === "log"; draw(); });
    function showProjection(which, stay) {
      pjWhich = which; lens = "projection"; if (which === "motive" || /^x[hc]:/.test(which)) wavesOn = true; lensSeg.querySelectorAll("button").forEach(function (b, q) { b.setAttribute("aria-pressed", q === 1 ? "true" : "false"); });
      var t = pjThesis(), lg = pjLog === null ? pjAutoLog(t) : pjLog; logSeg.querySelectorAll("button").forEach(function (b, q) { b.setAttribute("aria-pressed", (q === 1) === lg ? "true" : "false"); });
      draw(); if (!stay) chartCard.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    var waveSeg = E && E.primary ? segmented("Wellen", [["off", "Wellen aus"], ["on", "Wellen an"]], wavesOn ? "on" : "off", function (v) { wavesOn = v === "on"; draw(); }) : null;
    /* Wie der VU3-Kurschart: Zeitraum-Leiste unter dem Chart, Ebenen und Darstellung daneben. */
    var controls = el("div", { class: "cb-controls" }, [
      segmented("Zeitraum", ranges.map(function (x) { return [x[0], x[1]]; }), range, function (v) { range = v; draw(); }),
      a.chart.closeOnly ? null : segmented("Darstellung", [["line", "Linie"], ["candles", "Kerzen"]], mode, function (v) { mode = v; draw(); }),
      waveSeg, lensSeg, logSeg
    ]);
    var msLeg = null, scLeg0 = null;
    var chartCard = el("section", { class: "cb-chart-card", "aria-label": "Chart" }, [chartHost, controls,
      pjLegend, motiveNote, exploreNote, candidateNote,
      msLeg = el("p", { class: "cb-legend cb-legend-ms", hidden: true }, [el("span", { class: "cb-key cb-key-support", text: "Unterstützung" }), el("span", { class: "cb-key cb-key-resistance", text: "Widerstand" }), el("span", { class: "cb-dim", text: "Preisbereiche, an denen der Kurs früher gedreht hat" })]),
      scLeg0 = inElliott ? el("p", { class: "cb-legend cb-legend-sc" }, [el("span", { class: "cb-key cb-key-invalid", text: "Ungültig laut Zählung (Schlusskurs)" }), el("span", { class: "cb-key cb-key-entry", text: "offene Zone der Elliott-Projektion, falls vorhanden" }), el("span", { class: "cb-dim", text: "Offene Wellenmarke = Welle läuft noch" })])
        : el("p", { class: "cb-legend cb-legend-sc" }, [el("span", { class: "cb-key cb-key-entry", text: "Zone laut Methode" }), el("span", { class: "cb-key cb-key-invalid", text: "Ungültig (Schlusskurs)" }), el("span", { class: "cb-key cb-key-path", text: "Szenario-Korridor – keine Zeitangabe" })]),
      wavesOn && (inElliott || !abstain) && E && E.primary ? el("p", { class: "cb-small cb-dim", text: "Tipp: Eine Wellenmarke antippen erklärt die Welle." }) : null]);

    // ---------------------------------------------- Elliott-Bereich (Mission III §41–§47, §57, §98–§100)
    /* Ohne gezeigte Lesart bleibt die Aktie sichtbar, mit ehrlicher, kurzer Aussage an der Stelle der Elliott-Aussage (Enthaltung, Datenlage). */
    var shown = !!(pjSel && (pjSel.p.consumerVisible || pjSel.motive || (pjSel.exploreH || []).length));
    var ewCard = elliottConsumerCard(a, abstain, function (set) { waveSet = set; wavesOn = true; draw(); }, !shown);
    var pjCard = shown ? projectionCard(a, showProjection) : null;

    // ---------------------------------------------- Warum?
    var items = a.evidence.checklist.slice().sort(function (x, y) { var o = { SUPPORTS: 0, CONTRADICTS: 1, NEUTRAL: 2, UNAVAILABLE: 3 }; return o[x.status] - o[y.status] || FAMILY_ORDER.indexOf(x.family) - FAMILY_ORDER.indexOf(y.family); });
    /* Visual First (VU3): Zaehlung vor der Liste - ✓ dafuer, ✕ dagegen, ○ neutral, – nicht verfuegbar; gezaehlt werden dieselben Punkte. */
    var nWhy = { SUPPORTS: 0, CONTRADICTS: 0, NEUTRAL: 0, UNAVAILABLE: 0 };
    items.forEach(function (i) { if (nWhy[i.status] !== undefined) nWhy[i.status]++; });
    var whyTally = el("p", { class: "qx-change-tally cb-why-tally" }, [["SUPPORTS", "✓", "dafür", "good"], ["CONTRADICTS", "✕", "dagegen", "bad"], ["NEUTRAL", "○", "neutral", "neutral"], ["UNAVAILABLE", "–", "nicht verfügbar", "unknown"]]
      .filter(function (t) { return nWhy[t[0]] || t[0] === "SUPPORTS" || t[0] === "CONTRADICTS"; }).map(function (t) {
        return el("span", { class: "tone-" + t[3] + (nWhy[t[0]] ? "" : " is-zero") }, [el("i", { "aria-hidden": "true", text: t[1] }), el("b", { class: "num", text: String(nWhy[t[0]]) }), document.createTextNode(" " + t[2])]);
      }));
    var why = X.section("Warum dieses Bild?", outlook === "MIXED" ? "Die Verfahren widersprechen sich. Beides wird gezeigt, nichts wird gemittelt." : null, [
      whyTally,
      el("ul", { class: "cb-checks" }, items.slice(0, 3).map(function (i) { return check(i.status, i.family, i.statement); })),
      items.length > 3 ? X.more("Alle Punkte (" + items.length + ")", function () { return el("ul", { class: "cb-checks" }, items.slice(3).map(function (i) { return check(i.status, i.family, i.statement); })); }) : null
    ], null, null, "warum", "vu-sec cb-sec");

    // ---------------------------------------------- Evidenz (§53): Zahlen sichtbar, Pruefweg auf Klick
    var ev = a.explain.evidence, evKids = [];
    if (badge.level === "NOT_ESTABLISHED" || badge.level === "EXPERIMENTAL") {
      evKids.push(el("p", { class: "cb-evidence-verdict cb-edge-" + (badge.level === "EXPERIMENTAL" ? "slightly_better_uncertain" : "no_edge"), text: X.say(badge.text) }));
      if (ev && ev.status === "OK") evKids.push(el("div", { class: "cb-stats vu-kpis" }, [
        stat("Zone laut Methode erreicht", pct(ev.hitRate), "vor der Ungültig-Linie"),
        stat("Zufall", pct(ev.baseline), "gleiche Abstände"),
        stat("Unterschied", isNum(ev.hitRate) && isNum(ev.baseline) ? ((ev.hitRate - ev.baseline) * 100 >= 0 ? "+" : "") + ((ev.hitRate - ev.baseline) * 100).toFixed(1).replace(".", ",") + " Pp." : "–", "Prozentpunkte"),
        stat("Ähnliche Lagen", ev.n.toLocaleString("de-DE"), a.timeframe === "1W" ? "Wochencharts" : "Tagescharts")
      ]));
    } else evKids.push(el("p", { class: "vu-empty", text: X.say(badge.text) }));
    evKids.push(X.more("Wie wurde geprüft?", function () { return el("p", { class: "cb-small", text: "Vision Universe trennt, was der Chart zeigt, von dem, was frühere Fälle belegen. Prüfung nur mit Daten bis zum jeweiligen Tag, Einstieg erst danach, Kosten berücksichtigt. Nur heute gelistete Titel (Survivorship-Verzerrung möglich). Keine Gewähr für die Zukunft." }); }));
    if (a.history && a.history.length) evKids.push(X.more("Frühere Fälle bei " + ticker + " (" + a.history.length + ")", function () { return el("ul", { class: "cb-list" }, a.history.map(function (h) { return el("li", { class: "num", text: X.dateDe(h.date) + " · " + ((Ex && Ex.TEMPLATE[h.template]) || h.template).split(" —")[0] + " · " + ({ TARGET1: "Zone laut Methode erreicht", INVALIDATED: "ungültig", TIMEOUT: "ohne Ergebnis abgelaufen", NO_ENTRY: "Zone nicht erreicht" }[h.outcome] || h.outcome) + (isNum(h.barsToT1) ? " nach " + h.barsToT1 + (a.timeframe === "1W" ? " Wochen" : " Tagen") : "") }); })); }));
    var evidence = X.section("Was die Historie nahelegt", null, evKids, null, null, "evidenz", "vu-sec cb-sec");

    // ---------------------------------------------- Zeitreise (Replay)
    var replay = null;
    if (a.replay && a.replay.steps && a.replay.steps.length > 1) {
      var steps = a.replay.steps, slider = el("input", { type: "range", min: "0", max: String(steps.length - 1), value: String(steps.length - 1), step: "1", class: "cb-scrub", "aria-label": "Datum der Zeitreise" });
      var rLabel = el("p", { class: "cb-replay-label", "aria-live": "polite" });
      var changes = 0; for (var q = 1; q < steps.length; q++) if (steps[q].ew && steps[q - 1].ew && steps[q].ew.key !== steps[q - 1].ew.key) changes++;
      var upd = function () {
        var i = +slider.value, st = steps[i], prevSt = steps[i - 1];
        replayStep = i === steps.length - 1 ? null : st;
        var lab = st.ew ? (st.ew.ab ? "keine verlässliche Zählung" : st.ew.p + ", Welle " + st.ew.w) : "keine Zählung";
        var chg = prevSt && st.ew && prevSt.ew && st.ew.key !== prevSt.ew.key ? " · Lesart neu" : "";
        rLabel.textContent = (i === steps.length - 1 ? "Heute" : X.dateDe(st.d)) + ": " + ((Ex && Ex.OUTLOOK[st.o]) || st.o) + " · " + lab + chg;
        draw();
      };
      slider.addEventListener("input", upd);
      replay = X.section("Zeitreise", "Das Chartbild an einem früheren Tag – nur mit den damals verfügbaren Daten.", [
        el("div", { class: "cb-replay" }, [el("div", { class: "cb-scrub-wrap" }, [replayTicks(steps), slider]), el("div", { class: "cb-replay-ends" }, [el("span", { text: X.dateDe(steps[0].d) }), el("span", { text: "Heute" })]), rLabel,
          T && T.relabeling && T.relabeling.history && T.relabeling.history.length ? X.more("Zählungswechsel und Gründe (" + T.relabeling.history.length + ")", function () { return el("ol", { class: "cb-list cb-ew-history" }, T.relabeling.history.slice().reverse().map(function (h) { return el("li", {}, [el("b", { text: X.dateDe(h.d) + ": " }), el("span", { text: (h.to || "keine Zählung") + " — " + h.why })]); })); }) : null]),
        el("p", { class: "cb-small", text: "In den letzten " + steps.length + " " + (a.replay.unit === "Woche" ? "Wochen" : "Schritten") + " wechselte die Wellenlesart " + changes + "-mal." + (T && T.relabeling ? " Neuzuordnungs-Risiko: " + ({ LOW: "gering", MEDIUM: "mittel", HIGH: "hoch" }[T.relabeling.risk]) + "." : "") })
      ], null, null, "zeitreise", "vu-sec cb-sec");
      setTimeout(upd, 0);
    }

    // ---------------------------------------------- Zeitebenen
    var wk = a.timeframes.weekly, tfKids = [];
    if (a.timeframe === "1D") {
      tfKids.push(el("ul", { class: "cb-list" }, [
        el("li", {}, [el("b", { text: "Wochenchart: " }), el("span", { text: wk ? ((Ex && Ex.OUTLOOK[wk.outlook]) || wk.outlook) : "nicht verfügbar" })]),
        el("li", {}, [el("b", { text: "Tageschart: " }), el("span", { text: (Ex && Ex.OUTLOOK[a.outlook.label]) || a.outlook.label })]),
        el("li", {}, [el("b", { text: "Intraday: " }), el("span", { text: "keine Intraday-Historie verfügbar" })])
      ]), el("p", { class: "cb-small", text: { ALIGNED: "Wochen- und Tageschart zeigen in dieselbe Richtung.", COUNTER_TREND: "Achtung: Das Tagesbild läuft gegen den Wochenchart.", MIXED: "Wochen- und Tageschart sind nicht einig.", UNAVAILABLE: "" }[a.timeframes.alignment] || "" }));
    } else tfKids.push(el("p", { class: "cb-small", text: "Für diesen Titel liegt die Analyse auf Wochenbasis vor (Wochenschlusskurse)." }));
    var tfs = X.more("Zeitebenen", function () { return tfKids; });

    // ---------------------------------------------- Technik (Einfach) | Elliott (Profi)
    var proHost = el("section", { class: "cb-pro", "aria-label": "Elliott-Profi" }), proOpen = el("button", { type: "button", class: "cb-pro-open", text: "Elliott-Profi öffnen: Wellen, Regeln, Niveaus" });
    /* Im Elliott-Produkt steht der Profi-Modus in der Adresse (/elliott/#/<T>?ansicht=profi): ohne neuen Verlaufseintrag, ohne hashchange. */
    function syncUrl(v) {
      if (!(opts && opts.host === "elliott")) return;
      try {
        var parts = global.location.hash.split("?"), q = new URLSearchParams(parts[1] || "");
        if (v === "pro") q.set("ansicht", "profi"); else q.delete("ansicht");
        var qs = q.toString();
        global.history.replaceState(global.history.state, "", global.location.pathname + global.location.search + parts[0] + (qs ? "?" + qs : ""));
      } catch (e) { /* nur Adresszeile */ }
    }
    function setView(v) {
      view = v; if (!inElliott) writeView(v); syncUrl(v); head.setCurrent(v === "pro" ? "elliott" : "technik");
      if (v === "pro") wavesOn = true;
      if (v === "pro" && !proHost.firstChild) proView(a, rules, methodEv, showProjection).forEach(function (n) { if (n) proHost.append(n); });
      proHost.hidden = v !== "pro"; proOpen.hidden = v === "pro";
      host.classList.toggle("is-pro", v === "pro");
      draw();
    }
    /* Redesign 2027 (W05): im Elliott-Produkt ein Knopf mit PRO-Marke (C19). */
    if (inElliott) proOpen.replaceChildren("Elliott-Profi: Wellen, Regeln, Niveaus ", el("span", { class: "vu-pro", text: "PRO" }));
    proOpen.addEventListener("click", function () { setView("pro"); proHost.scrollIntoView({ behavior: "smooth", block: "start" }); });

    /* Reihenfolge (VU3, Ergebnis zuerst): Ausblick → Kennzahlen → Szenario-Auswahl → Chart → Szenario-Satz.
       Varianten a–c (Design-Review §63) bleiben zum Vergleich ueber ?layout=. */
    var scDetail = X.more("In Worten", function () { return [el("p", { class: "cb-lead", text: a.explain.summary }), scenarioDifference(scenarioOf("PRIMARY"), scenarioOf("ALTERNATIVE"))]; });
    var tabsBlock = el("section", { class: "cb-scenario", "aria-label": "Szenario" }, [tabs]), textBlock = el("div", { class: "cb-sc-after" }, [scText, scDetail]);
    var order = { a: [hero, chartCard, levels, tabsBlock, textBlock], b: [hero, levels, chartCard, tabsBlock, textBlock], c: [hero, tabsBlock, textBlock, levels, chartCard], d: [hero, levels, tabsBlock, chartCard, textBlock] }[layout];
    var ewKids = [];
    if (!shown) {
      ewKids.push(el("div", { class: "cb-nothesis", role: "note" }, [
        inElliott ? el("p", { class: "cb-nothesis-tag" }, [el("span", { class: "vu-verdict vu-verdict--none", "data-verdict": "none", text: "○ Keine Aussage" }), el("span", { class: "vu-ltag", text: "Elliott-Zählung" })]) : null,
        el("p", { class: "cb-nothesis-h" }, [el("b", { text: "Keine belastbare Elliott-Lesart" })]),
        el("p", { text: "Die Zählung ist derzeit nicht verlässlich genug – Vision Universe zeigt deshalb keine Elliott-Projektion." + (view === "pro" && pjSel && pjSel.p && pjSel.p.reason ? " Grund: " + pjSel.p.reason : "") }),
        inElliott ? el("a", { class: "cb-nothesis-link", href: "/elliott/#/", text: "Aktuelle Elliott-Lesarten ansehen" }) : null
      ]));
    }
    /* Redesign 2027 (W05, Perspektive „Wellen“): zuerst die Elliott-Aussage (oder die ehrliche Absage), dann der eine Chart mit der
       Marktstruktur, danach Ausblick, Warum, Historie; Profi-Tiefe (Zeitreise, Zeitebenen) auf Abruf. */
    if (inElliott) ewKids.push(pjCard, el("h3", { class: "cb-ms-h", text: shown ? "Kurs und Zonen" : "Stattdessen: Marktstruktur" }), chartCard, ewCard);
    else ewKids.push(ewCard, pjCard, proOpen, proHost);
    var ewSec = X.section("Elliott", null, ewKids, null, null, "elliott", "vu-sec cb-sec cb-elliott");
    if (staleAlert) host.append(staleAlert);
    if (inElliott) {
      /* Konzept EHV (EX03): Zwei Faelle. Zaehlbar: Muster und Urteil, Chart mit Ungueltig-Marke, „Die Lesart in drei Saetzen“, Kapitel.
         Nicht zaehlbar: eine Karte „Keine Zaehlung“ mit Anteil, Weg zur Chart-Lage in Technical und zur Zaehlbar-Liste.
         Kein eigener „Technischer Ausblick“ mehr: die Chart-Aussage je Aktie gibt es nur in Technical. */
      wavesPage({ a: a, E: E, T: T, ticker: ticker, ctx: ctx, host: host, tfLabel: tfLabel, chartCard: chartCard, evidence: evidence, replay: replay, proOpen: proOpen, proHost: proHost, isPro: view === "pro", onWaves: function (set) { waveSet = set; wavesOn = true; draw(); } });
    } else {
      order.forEach(function (n) { if (n) host.append(n); });
      [ewSec, why, evidence, replay].forEach(function (n) { if (n) host.append(n); });
      host.append(el("div", { class: "cb-more-end" }, [tfs]));
    }
    /* Daten & Methodik: einmal je Seite, am Ende (Stand, Kursbasis, Hinweis, Methodik). */
    host.append(el("details", { class: "vu-dm cb-foot" }, [el("summary", {}, [el("span", { text: "Daten & Methodik" }), el("small", { text: "Stand " + X.dateDe(a.asOf) })]),
      el("dl", {}, [el("dt", { text: "Analysestand" }), el("dd", { text: X.dateDe(a.asOf) + " · " + tfLabel }),
        fz && fz.line ? el("dt", { text: "Datenstand" }) : null, fz && fz.line ? el("dd", { text: fz.line.replace(/^Datenstand:\s*/, "") + (ageTxt ? " · " + ageTxt : "") }) : null,
        el("dt", { text: "Kursbasis" }), el("dd", { text: "splitbereinigt · " + (a.dataQuality.closeOnly ? "Wochenschlusskurse ohne Volumen (Kerzen und Volumenbefunde nicht verfügbar)" : "Tageskurse mit Volumen") }),
        el("dt", { text: "Strukturklarheit" }), el("dd", { text: (clarity.text ? clarity.text + " " : "") + "Beschreibt die Eindeutigkeit des Charts, nicht die Wahrscheinlichkeit eines Ergebnisses." }),
        el("dt", { text: "Hinweis" }), el("dd", { text: "Szenarien beschreiben Bedingungen – keine Vorhersage, keine Empfehlung, keine Order. Keine Anlageberatung." }),
        el("dt", { text: "Methodik" }), el("dd", {}, [X.link("Wie das Chartbild entsteht", X.routes.method("chartbild"))])].filter(Boolean))]));

    selectKind(kind); setView(view);
    /* Wischen zwischen Szenarien (mobil) */
    var sx = null;
    chartHost.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; }, { passive: true });
    chartHost.addEventListener("touchend", function (e) { if (sx === null) return; var dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 60 && kinds.length > 1) { var i = kinds.indexOf(kind); selectKind(kinds[(i + (dx < 0 ? 1 : -1) + kinds.length) % kinds.length]); } }, { passive: true });
    var rt; global.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { if (chartHost.isConnected) draw(); }, 150); });
  }

  /** Was die Szenarien unterscheidet (§46): Grenzen in einem Satz. */
  function scenarioDifference(p, alt) {
    if (!p || !alt) return null;
    var parts = [];
    if (p.invalidation) parts.push("Die derzeit bevorzugte Lesart (Hauptszenario) gilt, solange der Schlusskurs " + (p.invalidation.direction === "below" ? "über " : "unter ") + fmt(p.invalidation.price) + " bleibt.");
    if (alt.trigger && isNum(alt.trigger.price)) parts.push("Die Alternative rückt in den Vordergrund " + (alt.direction === "BEARISH" ? "unter " : "über ") + fmt(alt.trigger.price) + ".");
    else if (alt.invalidation) parts.push("Die Alternative wäre " + (alt.invalidation.direction === "below" ? "unter " : "über ") + fmt(alt.invalidation.price) + " widerlegt.");
    return parts.length ? el("p", { class: "cb-sc-diff" }, [el("b", { text: "Was die Szenarien unterscheidet: " }), el("span", { text: parts.join(" ") })]) : null;
  }
  /** Markierungen auf der Zeitreise-Leiste: Wochen, in denen die Wellenlesart wechselte (§61). */
  function replayTicks(steps) {
    var box = el("div", { class: "cb-scrub-ticks", "aria-hidden": "true" });
    for (var q = 1; q < steps.length; q++) {
      var a0 = steps[q - 1].ew, b0 = steps[q].ew;
      var kind = !a0 && !b0 ? null : !a0 || !b0 ? "flip" : a0.key !== b0.key ? "change" : null;
      if (kind) box.append(el("span", { class: "cb-tick cb-tick-" + kind, style: "left:" + (100 * q / (steps.length - 1)).toFixed(2) + "%" }));
    }
    return box;
  }
  /** Elliott-Struktur fuer die Einfach-Ansicht: Hauptlesart = derzeit bevorzugt, nicht "richtig"; Grenze zuerst; Alternative
      gleichwertig erreichbar; ohne verlaessliche Zaehlung die Marktstruktur statt einer leeren Stelle (§98–§100). */
  function elliottConsumerCard(a, abstain, onSet, compact) {
    var E = a.pro.elliott, c = E && E.primary, P = a.pro;
    var lvl = { HIGH: "hoch", MODERATE: "mittel", LOW: "niedrig" };
    var head = el("div", { class: "cb-ew-head" }, [el("span", { class: "cb-ew-k", text: "Elliott-Struktur" }), el("span", { class: "cb-badge cb-badge-experimental", text: "Experimentelles Modell" })]);
    if (!c || abstain) {
      /* Richtung mit demselben Zeichen wie in Quant: ▲ steigend, ▼ fallend, ◆ ohne klare Richtung. */
      var t = P.trend, st = function (x) { return x && x.state === "UP" ? "▲ steigend" : x && x.state === "DOWN" ? "▼ fallend" : "◆ ohne klare Richtung"; };
      var sup = (P.supportResistance.supports || [])[0], res = (P.supportResistance.resistances || [])[0];
      /* compact: die Absage steht schon direkt darueber ("Keine belastbare Elliott-Lesart") - hier nur noch die Marktstruktur. */
      return el("section", { class: "cb-ew-card is-abstain" + (compact ? " is-compact" : ""), "aria-label": compact ? "Marktstruktur" : "Elliott-Struktur" }, [compact ? el("p", { class: "cb-ew-k", text: "Stattdessen die Marktstruktur" }) : head,
        compact ? null : el("p", { class: "cb-ew-main", text: "Keine verlässliche Zählung" }),
        compact ? null : el("p", { class: "cb-ew-sub", text: "Die aktuelle Kursstruktur lässt keine verlässliche Elliott-Zählung zu. Stattdessen die Marktstruktur:" }),
        el("dl", { class: "qx-kv cb-ew-kv" }, [].concat.apply([], [
          ["Übergeordneter Trend", st(t && t.primary)], ["Mittelfristig", st(t && t.secondary)],
          sup ? ["Nächste Unterstützung", zoneText(sup)] : null, res ? ["Nächster Widerstand", zoneText(res)] : null
        ].filter(Boolean).map(function (r) { return [el("dt", { text: r[0] }), el("dd", { class: "num", text: r[1] })]; })))]);
    }
    var appl = E.applicability ? E.applicability.level : "LOW", alt = (E.alternatives || [])[0];
    var possible = !c.complete && appl !== "HIGH";
    var main = c.complete ? c.patternName + " abgeschlossen" : (possible ? "Mögliche " : "") + "Welle " + c.currentWave.label + " · " + c.patternName;
    var amb = E.ambiguity ? { STRUCTURE: "Mehrere gültige Lesarten", DEGREE: "Dieselbe Struktur, auf anderer Ebene zählbar", LABEL: "Gleiche Wellen, anderes Muster möglich", NONE: "Keine materiell andere Lesart" }[E.ambiguity.kind] : null;
    var inv = c.invalidation ? "Schlusskurs " + (c.invalidation.direction === "below" ? "unter " : "über ") + fmt(c.invalidation.price) : null;
    var kids = [head, el("p", { class: "cb-ew-main", text: main }),
      el("dl", { class: "qx-kv cb-ew-kv" }, [].concat.apply([], [
        ["Modellstatus", "Experimentell"], ["Strukturklarheit", lvl[appl] || "–"], amb ? ["Lesarten", amb] : null,
        inv ? ["Falsch, wenn", inv] : null
      ].filter(Boolean).map(function (r) { return [el("dt", { text: r[0] }), el("dd", { class: "num", text: r[1] })]; })))];
    if (alt) {
      var altInv = alt.invalidation ? " – falsch bei Schluss " + (alt.invalidation.direction === "below" ? "unter " : "über ") + fmt(alt.invalidation.price) : "";
      var altLine = el("p", { class: "cb-ew-alt", text: "Alternative: " + alt.patternName + (alt.complete ? " abgeschlossen" : ", Welle " + alt.currentWave.label) + altInv });
      kids.push(el("div", { class: "cb-ew-switch" }, [segmented("Lesart im Chart", [["primary", "Hauptlesart"], ["alt", "Alternative"]], "primary", onSet)]), altLine);
    }
    kids.push(el("p", { class: "cb-small cb-dim", text: "Hauptlesart = derzeit bevorzugte Interpretation, nicht „die richtige Zählung“. Keine Wahrscheinlichkeit, kein Signal." }));
    return el("section", { class: "cb-ew-card", "aria-label": "Elliott-Struktur" }, kids);
  }

  // ================================================================ Elliott-Projektion (elliott-projection-1.0.0)
  /* Die Seite rechnet nicht: Zonen, Prozentwerte, Fahrplan und Lebenszyklus stehen im Shard (projection, projectionWeekly).
     Wochen zuerst: Die große These steht auf dem Wochenchart; die Tagesstruktur ist Detail und Timing (Kind der Woche).
     Projektion ≠ Wahrscheinlichkeit: Prozente sind Abstand vom Kurs, keine Trefferquote. */
  var PJ_TIER = { BASE: "Basis-Projektion", EXTENDED: "Erweiterte Projektion", EXTREME: "Extreme Projektion" };
  var PJ_STATUS = { DEVELOPING: "Im Aufbau · noch nicht bestätigt", CONFIRMED: "Strukturell bestätigt", EXHAUSTED: "Projektionszonen bereits erreicht", INVALID: "Ungültig" };
  var PJ_MARK = { MET: ["✓", "erfüllt", "ok"], OPEN: ["○", "offen", "open"], FAILED: ["✕", "verfehlt", "bad"], NA: ["–", "nicht verfügbar", "na"] };
  var PJ_CLASS = { HARD_RULE: "harte Regel", DEFINITION: "Definition", GUIDELINE: "Richtlinie", REVISION: "Wellenzuordnung", VU_OPERATIONAL: "VU-Festlegung", VU_CONFIRMATION: "VU-Bestätigung", PROJECTION_RELATIONSHIP: "Projektionsverhältnis" };
  function pctText(v) {
    if (!isNum(v)) return "–";
    var p = v * 100, a = Math.abs(p), r = a >= 100 ? 1 : a >= 10 ? 0.5 : 0.05;
    if (a < r) return "±0 %";
    var s = (p >= 0 ? "+" : "−") + (a >= 100 ? Math.round(a / (a >= 1000 ? 10 : 1)) * (a >= 1000 ? 10 : 1) : a >= 10 ? Math.round(a) : Math.round(a * 10) / 10).toLocaleString("de-DE");
    return s + " %";
  }
  var PJ_NOT_HL = { STRUCTURE_GATE_FAILED: "Struktur-Leitplanke (Rauschen oder Größe) verfehlt", TOO_MANY_FAILED_GATES: "mehr als eine Deutungs-Leitplanke verfehlt", RANK_BELOW_THRESHOLD: "Rang im Pool unter der Highlight-Schwelle", NO_FAILED_GATE: "keine verfehlte Leitplanke", TYPE_NOT_PROMOTED: "Wellentyp nicht für Highlights vorgesehen", HIGHLIGHT_SLOTS_FULL: "Highlight-Plätze belegt", NOT_DISTINCT_FROM_HIGHLIGHT: "gleiches Szenario wie ein Highlight" };
  function pjZone(z) { return fmt(z.display.low) + "–" + fmt(z.display.high); }
  function pjPct(z) { return pctText(z.pctLow) + " bis " + pctText(z.pctHigh); }
  /** Welche Projektion zeigt die Seite? Wochen-These zuerst, wenn sie für Kunden sichtbar ist. */
  function pickProjection(a, pro) {
    var w = a.projectionWeekly, d = a.projection;
    /* Hauptthese: Woche zuerst, sonst Tag (wie bisher). Motiv-Alternative unabhängig davon: Woche zuerst, sonst Tag. */
    var mo = w && w.motiveAlternative ? w : d && d.motiveAlternative ? d : null;
    /* Explore Highlights und Candidate Explorer (Projection Engine 1.3.0): nur Wochenanalyse. Highlights sind kuratiert (hoechstens 2) und fuer alle sichtbar;
       der Candidate Explorer (technische Zusatzlesarten) wird nur in der Profi-Ansicht gezeigt. */
    var hasX = function (q) { return !!q && ((q.exploreHighlights || []).length || (pro && (q.exploreCandidates || []).length)); };
    var ex = hasX(w) ? w : hasX(d) ? d : null;
    var withMotive = function (x) { x.motive = mo ? mo.motiveAlternative : null; x.motiveP = mo; x.motiveTf = mo ? (mo === w ? "1W" : a.timeframe) : null;
      x.exploreH = ex ? ex.exploreHighlights || [] : []; x.exploreC = ex && pro ? ex.exploreCandidates || [] : []; x.exploreP = ex; return x; };
    if (w && w.consumerVisible) return withMotive({ p: w, tf: "1W", other: d && d.consumerVisible ? d : null });
    if (d && (d.consumerVisible || pro)) return withMotive({ p: d, tf: a.timeframe, other: null });
    if (w && pro) return withMotive({ p: w, tf: "1W", other: null });
    if (mo) return withMotive({ p: mo, tf: mo === w ? "1W" : a.timeframe, other: null });
    if (ex) return withMotive({ p: ex, tf: ex === w ? "1W" : a.timeframe, other: null });
    return d || w ? withMotive({ p: d || w, tf: d ? a.timeframe : "1W", other: null }) : null;
  }
  /** These → Chart-Datenvertrag (die Chart-Komponente kennt keine Engine-Interna). */
  function pjChart(t, tone) {
    if (!t) return null;
    return { zones: t.zones.map(function (z) { return { tier: z.tier, low: z.low, high: z.high, dLow: z.display.low, dHigh: z.display.high, passed: z.state === "PASSED" }; }), invalidation: t.invalidation, confirmation: t.confirmation, direction: t.direction, tone: tone || null };
  }
  function pjAlt(p) { return p.highUpside && p.highUpside.zones ? p.highUpside : p.alternative; }
  /** Lesarten, deren eigene Wellen der Chart in Alternativ-Ton zeigt (nicht die Hauptzählung). */
  function altSource(t) { return !!t && (t.source === "MOTIVE_ALTERNATIVE" || t.source === "EXPLORE"); }
  /** Explore Highlights (Projection Engine 1.3.0): wenige, kuratierte, regelkonforme alternative Lesarten – sichtbar unter Haupt- und Alternativlesart,
      klar als explorativ gekennzeichnet (nie Empfehlung, nie Hauptlesart, nie reguläre Alternative). */
  function highlightSection(list, onChart) {
    if (!list || !list.length) return null;
    return el("section", { class: "cb-pj-hl", "aria-label": "Explore Highlights" }, [
      el("h3", { class: "cb-pj-hl-h" }, [el("span", { text: "Explore Highlights" }), el("small", { class: "cb-dim", text: " · " + list.length + (list.length === 1 ? " Lesart" : " Lesarten") + " · explorativ" })]),
      el("p", { class: "cb-small", text: "Wenige ausgewählte Elliott-Lesarten, die alle Regeln erfüllen und strukturell tragen, die Vision Universe aber nicht als Hauptlesart oder reguläre Alternative freigibt. Zum Nachvollziehen, nicht als Empfehlung." })]
      .concat(list.map(function (t, i) { return highlightCard(t, i, onChart); })));
  }
  function highlightCard(t, i, onChart) {
    var b = el("button", { type: "button", class: "cb-pj-btn cb-pj-btn-alt", text: "Im Chart zeigen" }); b.addEventListener("click", function () { onChart("xh:" + i); });
    return el("article", { class: "cb-pj-xcard cb-pj-hlcard", "aria-label": "Explore Highlight " + (i + 1) }, [
      el("p", { class: "cb-pj-alt-k", text: t.headline || "Explorative Elliott-Chance" }),
      el("div", { class: "cb-pj-title" }, [el("h4", { class: "cb-pj-xh", text: t.label }), el("span", { class: "cb-pj-status cb-pj-st-explore", text: t.exploreStatus ? t.exploreStatus.label : "Explorativ" })]),
      el("p", { class: "cb-pj-sub", text: (t.subline || "Regelkonforme alternative Lesart") + " · " + (t.patternName || "") + " · Richtung " + dirWord(t.direction) + " · " + (PJ_STATUS[t.status] || t.status) }),
      el("p", { class: "cb-pj-rank num", text: t.pool ? t.pool.text + " (Rang im Pool, keine Wahrscheinlichkeit)" : "" }),
      t.curation ? el("p", { class: "cb-small", text: t.curation.text }) : null,
      el("div", { class: "cb-pj-why" }, [el("p", { class: "cb-pj-why-h", text: (t.exploreStatus ? t.exploreStatus.text : "Nicht als reguläre Alternative freigegeben") + ":" }),
        el("ul", { class: "cb-pj-why-l" }, (t.qualityGates ? t.qualityGates.reasons : []).map(function (r) { return el("li", {}, [el("b", { text: r.title }), el("span", { text: " – " + r.text })]); }))]),
      pjLadder(t, null),
      t.invalidation ? el("div", { class: "cb-pj-inv" }, [el("span", { class: "cb-pj-inv-k", text: t.invalidation.direction === "below" ? "Ungültig unter" : "Ungültig über" }), el("strong", { class: "num", text: withUnit(t.invalidation.displayText || fmt(t.invalidation.price)) }), el("span", { class: "cb-pj-inv-t", text: t.invalidation.text })]) : null,
      t.confirmation ? el("p", { class: "cb-pj-conf" }, [el("b", { text: t.confirmation.passed ? "Bestätigt: " : "Noch nicht bestätigt – Bestätigung bei Schluss " + (t.direction === "DOWN" ? "unter " : "über ") + fmt(t.confirmation.price) + ": " }), el("span", { text: t.confirmation.statement })]) : null,
      el("div", { class: "qx-actions" }, [b]),
      X.more("Was diese Lesart stärken würde", function () { return el("div", { class: "cb-pj-roads" }, [el("div", {}, [el("p", { class: "cb-pj-road-h", text: "Elliott-Anforderung" }), pjRoad(t.roadmap.elliott)]), el("div", {}, [el("p", { class: "cb-pj-road-h", text: "VU-Bestätigung (unabhängig)" }), pjRoad(t.roadmap.vu)])]); })
    ]);
  }
  /** Candidate Explorer (nur Profi): weitere technische Lesarten aus dem Kandidatenpool der Engine, eingeklappt, ausdruecklich nachrangig.
      Kein Highlight, keine Empfehlung; hoechstens sechs je Titel, strukturell verschieden. */
  function candidateSection(list, onChart) {
    if (!list || !list.length) return null;
    return el("details", { class: "cb-pj-explore cb-pj-cexp" }, [
      el("summary", { class: "cb-pj-explore-sum" }, [el("span", { text: "Weitere technische Elliott-Lesarten (" + list.length + ")" }), el("small", { class: "cb-dim", text: " · Candidate Explorer · nachrangig" })]),
      el("p", { class: "cb-small", text: "Technische Interpretationen aus dem Kandidatenpool der Elliott-Engine. Jede erfüllt alle harten Elliott-Regeln, wurde aber nicht als Highlight ausgewählt (mindestens eine Struktur- oder Deutungs-Leitplanke verfehlt, oder niedriger Rang). Keine Empfehlung, keine Hauptlesart." })]
      .concat(list.map(function (t, i) { return candidateCard(t, i, onChart); })));
  }
  function candidateCard(t, i, onChart) {
    var b = el("button", { type: "button", class: "cb-pj-btn cb-pj-btn-alt", text: "Im Chart zeigen (nachrangig)" }); b.addEventListener("click", function () { onChart("xc:" + i); });
    var G = t.qualityGates || { failed: [], results: {} }, why = (t.curation && t.curation.notHighlight || []).map(function (c) { return PJ_NOT_HL[c] || c; });
    var zl = t.zones.map(function (z) { return PJ_TIER[z.tier] + " " + pjZone(z) + " (" + pjPct(z) + ")" + (z.state === "PASSED" ? " erreicht" : ""); });
    return el("article", { class: "cb-pj-xcard cb-pj-ccard", "aria-label": "Technische Elliott-Lesart " + (i + 1) }, [
      el("p", { class: "cb-pj-alt-k", text: "Technische Lesart " + (i + 1) + " · nachrangig" }),
      el("div", { class: "cb-pj-title" }, [el("h4", { class: "cb-pj-xh", text: t.label }), el("span", { class: "cb-pj-status cb-pj-st-explore", text: "Explorativ" })]),
      kv([["Muster", (t.patternName || t.pattern) + (t.variant ? " (" + t.variant + ")" : "")], ["Richtung", dirWord(t.direction)], ["Rang im Pool", t.pool ? "Rang " + (t.pool.rank + 1) + " von " + t.pool.size : "–"],
          ["Verfehlte Leitplanken", G.failed.map(function (g) { var r = G.results && G.results[g]; return g + (r && r.value !== null && r.value !== undefined ? " (" + String(r.value).replace(".", ",") + ")" : ""); }).join(", ") || "–"],
          ["Kein Highlight, weil", why.join("; ") || "–"],
          t.invalidation ? ["Ungültig " + (t.invalidation.direction === "below" ? "unter" : "über"), withUnit(t.invalidation.displayText || fmt(t.invalidation.price))] : null,
          t.confirmation ? ["Bestätigung", (t.confirmation.passed ? "erfüllt" : "bei Schluss " + (t.direction === "DOWN" ? "unter " : "über ") + fmt(t.confirmation.price))] : null,
          t.structure ? ["Marktstruktur", t.structure.label] : null]),
      el("ul", { class: "cb-pj-clad num" }, zl.map(function (x) { return el("li", { text: x }); })),
      el("div", { class: "qx-actions" }, [b])
    ]);
  }
  /** Motiv-Alternative (Projection Engine 1.1.0, Produkt-Sichtbarkeit): beste regelkonforme Welle-3-Lesart aus dem Kandidatenpool der
      Engine – nie Hauptlesart, immer als Alternative mit niedriger Strukturklarheit beschriftet. */
  function motiveBlock(m, p, onChart) {
    var b = el("button", { type: "button", class: "cb-pj-btn cb-pj-btn-alt", text: "Alternative im Chart zeigen" }); b.addEventListener("click", function () { onChart("motive"); });
    return el("div", { class: "cb-pj-motive" + (m.highUpside ? " is-high" : "") }, [
      el("p", { class: "cb-pj-alt-k", text: m.highUpside ? "Alternative Lesart mit hohem Aufwärtspotenzial" : "Alternative Lesart" }),
      el("div", { class: "cb-pj-title" }, [el("h3", { class: "cb-pj-h", text: "Mögliche Welle 3 · " + (p.timeframe === "1W" ? "Woche" : "Tag") }), el("span", { class: "cb-pj-status cb-pj-st-" + m.status.toLowerCase(), text: PJ_STATUS[m.status] || m.status })]),
      el("p", { class: "cb-pj-sub", text: (m.patternName || "") + " · Richtung " + dirWord(m.direction) + " · Strukturklarheit: " + (m.clarity ? m.clarity.label : "Niedrig") + " · Experimentell" }),
      m.clarity ? el("p", { class: "cb-small", text: m.clarity.text }) : null,
      pjLadder(m, p.close),
      m.invalidation ? el("div", { class: "cb-pj-inv" }, [el("span", { class: "cb-pj-inv-k", text: m.invalidation.direction === "below" ? "Ungültig unter" : "Ungültig über" }), el("strong", { class: "num", text: withUnit(m.invalidation.displayText || fmt(m.invalidation.price)) }), el("span", { class: "cb-pj-inv-t", text: m.invalidation.text })]) : null,
      m.revision ? el("p", { class: "cb-small" }, [el("b", { text: "Neubewertung: " }), el("span", { text: "Schluss " + (m.revision.direction === "below" ? "unter " : "über ") + fmt(m.revision.price) + " – dann wäre die Vorwelle noch nicht beendet." })]) : null,
      m.confirmation ? el("p", { class: "cb-pj-conf" }, [el("b", { text: m.confirmation.passed ? "Bestätigt: " : "Bestätigung bei Schluss " + (m.direction === "DOWN" ? "unter " : "über ") + fmt(m.confirmation.price) + ": " }), el("span", { text: m.confirmation.statement })]) : null,
      el("div", { class: "qx-actions" }, [b]),
      el("p", { class: "cb-pj-road-h", text: "Was diese Lesart stärken würde" }),
      el("div", { class: "cb-pj-roads" }, [el("div", {}, [el("p", { class: "cb-pj-road-h", text: "Elliott-Anforderung" }), pjRoad(m.roadmap.elliott)]), el("div", {}, [el("p", { class: "cb-pj-road-h", text: "VU-Bestätigung (unabhängig)" }), pjRoad(m.roadmap.vu)])]),
      el("p", { class: "cb-small cb-dim", text: "Nicht die bevorzugte Zählung. Vision Universe zeigt sie, weil die Engine sie regelkonform gefunden hat – nicht, weil sie wahrscheinlicher wäre." })
    ]);
  }
  function pjLadder(t, close) {
    return el("ol", { class: "cb-pj-ladder", "aria-label": "Projektionsleiter" }, t.zones.map(function (z) {
      var st = z.state === "PASSED" ? "bereits erreicht" : z.state === "INSIDE" ? "Kurs in der Zone" : null;
      return el("li", { class: "cb-pj-tier cb-pj-" + z.tier.toLowerCase() + (z.state === "PASSED" ? " is-passed" : "") }, [
        el("span", { class: "cb-pj-tier-k", text: PJ_TIER[z.tier] }),
        el("strong", { class: "cb-pj-tier-v num", text: pjZone(z) }),
        el("span", { class: "cb-pj-tier-p num", text: pjPct(z) }),
        st ? el("span", { class: "cb-pj-chip", text: st }) : null
      ]);
    }).concat(t.zones.length < 3 && t.omittedTiers ? [el("li", { class: "cb-pj-tier is-omitted" }, [el("span", { class: "cb-pj-tier-k", text: "Nicht ausgewiesen" }), el("span", { class: "cb-pj-tier-p", text: omittedText(t) })])] : []));
  }
  /** Entfallene Stufen, gleiche Begruendungen zusammengefasst. */
  function omittedText(t) {
    var by = {};
    (t.omittedTiers || []).filter(function (o) { return t.zones.every(function (z) { return z.tier !== o.tier; }); }).forEach(function (o) { (by[o.text] = by[o.text] || []).push(PJ_TIER[o.tier]); });
    return Object.keys(by).map(function (k) { return by[k].join(" und ") + ": " + k; }).join(" · ");
  }
  function pjRoad(list) {
    return el("ul", { class: "cb-pj-road" }, list.map(function (x) {
      var m = PJ_MARK[x.state] || PJ_MARK.OPEN;
      return el("li", { class: "cb-pj-road-" + m[2] }, [el("span", { class: "cb-pj-road-m", "aria-hidden": "true", text: m[0] }), el("span", {}, [el("span", { text: x.text }), el("small", { class: "cb-pj-road-c", text: " · " + (PJ_CLASS[x.class] || x.class) }), el("span", { class: "cb-sr", text: " (" + m[1] + ")" })])]);
    }));
  }
  function pjContext(p, t) {
    var c = p.context; if (!c) return null;
    var ms = t.roadmap && t.roadmap.structure;
    var tone = function (ok, bad) { return ok ? "up" : bad ? "down" : null; };
    var s = t.direction === "UP" ? 1 : -1;
    return el("div", { class: "cb-pj-ctx", role: "group", "aria-label": "Unabhängige Bestätigungen" }, [
      proTile("Trend", c.trend.label, c.trend.detail, tone(c.trend.state === (s > 0 ? "POSITIVE" : "NEGATIVE"), c.trend.state === (s > 0 ? "NEGATIVE" : "POSITIVE"))),
      proTile("Relative Stärke", c.rs.label, c.rs.detail, tone(c.rs.state === (s > 0 ? "TOP20" : "BOTTOM20"), c.rs.state === (s > 0 ? "BOTTOM20" : "TOP20"))),
      proTile("Marktstruktur", ms ? ms.label : "–", c.structure.detail, tone(ms && ms.state === "CONFIRMED", ms && ms.state === "CONFLICTING"))
    ]);
  }
  /** Konsumenten-Karte: These in Sekunden verstehen (Leiter, Ungültig, nächste Schritte, Bestätigungen, Alternative, Evidenz). */
  function projectionCard(a, onChart) {
    var sel = pickProjection(a, false); if (!sel) return null;
    var p = sel.p, t = p.consumerVisible ? p.primary || p.alternative : null, tfName = sel.tf === "1W" ? "Wochenchart" : "Tageschart", m = sel.motive;
    var head = el("div", { class: "cb-ew-head" }, [el("span", { class: "cb-ew-k", text: "Elliott-Projektion · " + tfName }), el("span", { class: "cb-badge cb-badge-experimental", text: "Experimentelles Strukturmodell" })]);
    if (!t) {
      var why = p.status === "DATA_INVALID" ? p.reason : p.status === "ABSTAIN" ? "Ohne verlässliche Zählung zeigt Vision Universe keine Hauptprojektion." : p.reason || "Die aktuelle Zählung liefert keine Hauptprojektion.";
      if (!m) return el("section", { class: "cb-ew-card cb-pj" + (sel.exploreH.length ? "" : " is-empty"), id: "projektion", "aria-label": "Elliott-Projektion" }, [head, el("p", { class: "cb-ew-main", text: sel.exploreH.length && p.status === "ABSTAIN" ? "Keine verlässliche Hauptzählung" : "Keine Elliott-Projektion" }), el("p", { class: "cb-ew-sub", text: why }),
        highlightSection(sel.exploreH, onChart), sel.exploreH.length ? el("p", { class: "cb-small cb-dim", text: p.disclaimer }) : null]);
      return el("section", { class: "cb-ew-card cb-pj", id: "projektion", "aria-label": "Elliott-Projektion" }, [head, el("p", { class: "cb-ew-main", text: p.status === "ABSTAIN" ? "Keine verlässliche Hauptzählung" : "Keine Hauptprojektion" }), el("p", { class: "cb-ew-sub", text: why }),
        el("div", { class: "cb-pj-now" }, [el("span", { text: "Aktueller Kurs" }), el("strong", { class: "num", text: fmt(p.close) }), el("small", { text: "Stand " + X.dateDe(p.asOf) })]),
        motiveBlock(m, sel.motiveP, onChart), pjContext(sel.motiveP, m),
        el("div", { class: "cb-pj-ev" }, [el("span", { class: "cb-layer-k", text: "Historische Evidenz" }), el("b", { text: p.evidence.label }), el("span", { class: "cb-small", text: p.evidence.text })]),
        m.lifecycle ? el("p", { class: "cb-small cb-dim", text: "These seit " + X.dateDe(m.lifecycle.createdAt) + " · Revision " + m.lifecycle.rev + " · " + m.lifecycle.stateLabel + ". Zonen werden nachträglich nicht verschoben." }) : null,
        highlightSection(sel.exploreH, onChart),
        el("p", { class: "cb-small cb-dim", text: p.disclaimer })]);
    }
    var lc = t.lifecycle, alt = pjAlt(p), kids = [head,
      el("div", { class: "cb-pj-title" }, [el("h2", { class: "cb-pj-h", text: t.label }), el("span", { class: "cb-pj-status cb-pj-st-" + t.status.toLowerCase(), text: PJ_STATUS[t.status] || t.status })]),
      el("p", { class: "cb-pj-sub", text: (t.source === "HIGHER_DEGREE" ? "Höherer Grad: " : "") + (t.patternName || "") + " · Richtung " + dirWord(t.direction) + " · Hauptlesart (derzeit bevorzugt, nicht „die richtige Zählung“)" }),
      el("div", { class: "cb-pj-now" }, [el("span", { text: "Aktueller Kurs" }), el("strong", { class: "num", text: fmt(p.close) }), el("small", { text: "Stand " + X.dateDe(p.asOf) })]),
      pjLadder(t, p.close),
      t.invalidation ? el("div", { class: "cb-pj-inv" }, [el("span", { class: "cb-pj-inv-k", text: t.invalidation.direction === "below" ? "Ungültig unter" : "Ungültig über" }), el("strong", { class: "num", text: withUnit(t.invalidation.displayText || fmt(t.invalidation.price)) }), el("span", { class: "cb-pj-inv-t", text: t.invalidation.text })]) : null,
      t.confirmation ? el("p", { class: "cb-pj-conf" }, [el("b", { text: t.confirmation.passed ? "Bestätigt: " : "Bestätigung bei Schluss " + (t.direction === "DOWN" ? "unter " : "über ") + fmt(t.confirmation.price) + ": " }), el("span", { text: t.confirmation.statement })]) : null,
      el("div", { class: "qx-actions" }, [(function () { var b = el("button", { type: "button", class: "cb-pj-btn", text: "Projektion im Chart zeigen" }); b.addEventListener("click", function () { onChart("primary"); }); return b; })()]),
      el("h3", { class: "cb-pj-h3", text: "Was als Nächstes passieren muss" }),
      el("div", { class: "cb-pj-roads" }, [el("div", {}, [el("p", { class: "cb-pj-road-h", text: "Elliott-Anforderung" }), pjRoad(t.roadmap.elliott)]), el("div", {}, [el("p", { class: "cb-pj-road-h", text: "VU-Bestätigung (unabhängig)" }), pjRoad(t.roadmap.vu)])]),
      el("p", { class: "cb-small cb-dim", text: t.roadmap.note }),
      pjContext(p, t)];
    if (alt) {
      var hu = !!alt.highUpside, lo = alt.zones[0], hi = alt.zones[alt.zones.length - 1];
      var ab = el("button", { type: "button", class: "cb-pj-btn cb-pj-btn-alt", text: "Alternative im Chart zeigen" }); ab.addEventListener("click", function () { onChart("alt"); });
      kids.push(el("div", { class: "cb-pj-alt" + (hu ? " is-high" : "") }, [
        el("p", { class: "cb-pj-alt-k", text: hu ? "Alternative Lesart mit hohem Aufwärtspotenzial" : "Alternative Lesart" }),
        el("strong", { text: alt.label + (alt.patternName ? " · " + alt.patternName : "") }),
        el("p", { class: "num", text: "Zonen " + fmt(lo.display.low) + " bis " + fmt(hi.display.high) + " (" + pctText(lo.pctLow) + " bis " + pctText(hi.pctHigh) + ")" + (alt.invalidation ? " · ungültig " + (alt.invalidation.direction === "below" ? "unter " : "über ") + (alt.invalidation.displayText || fmt(alt.invalidation.price)) : "") }),
        hu ? el("p", { class: "cb-small", text: "Nicht die bevorzugte Zählung, geringe Klarheit. Die Engine hat diese Lesart regelkonform gefunden; sie wird nicht zur Hauptlesart erhoben." }) : null,
        el("div", { class: "qx-actions" }, [ab])]));
    }
    if (m) kids.push(motiveBlock(m, sel.motiveP, onChart));
    var xs = highlightSection(sel.exploreH, onChart); if (xs) kids.push(xs);
    if (sel.other && sel.other.primary) kids.push(el("p", { class: "cb-small" }, [el("b", { text: "Tagesstruktur: " }), el("span", { text: sel.other.primary.label + " (" + PJ_STATUS[sel.other.primary.status] + "). Der Tageschart zeigt Detail und Timing innerhalb der Wochen-These – kein Widerspruch, sondern eine Ebene tiefer." })]));
    kids.push(el("div", { class: "cb-pj-ev" }, [el("span", { class: "cb-layer-k", text: "Historische Evidenz" }), el("b", { text: p.evidence.label }), el("span", { class: "cb-small", text: p.evidence.text })]));
    if (lc) kids.push(el("p", { class: "cb-small cb-dim", text: "These seit " + X.dateDe(lc.createdAt) + " · Revision " + lc.rev + " (eingefroren am " + X.dateDe(lc.frozenAt) + ") · " + lc.stateLabel + ". Zonen werden nachträglich nicht verschoben; ändert sich die Zählung, entsteht eine neue Revision." }));
    (p.guardrails && p.guardrails.flags || []).forEach(function (f) { kids.push(el("p", { class: "cb-small", text: "Hinweis: " + f.text })); });
    kids.push(el("p", { class: "cb-small cb-dim", text: p.disclaimer }));
    return el("section", { class: "cb-ew-card cb-pj", id: "projektion", "aria-label": "Elliott-Projektion" }, kids);
  }
  /** Fachansicht: Formel, Klasse, Quelle je Stufe; Anker, Grenzen, Deckel, Lebenszyklus — auch für zurückgehaltene Thesen. */
  function projectionPro(a, onChart) {
    var sel = pickProjection(a, true); if (!sel) return null;
    var p = sel.p, R = p.relations || {}, kids = [el("div", { class: "cb-ewp-head" }, [el("h3", { class: "cb-ewp-title", text: "Elliott-Projektion · Fachdetails" }), el("span", { class: "cb-badge cb-badge-experimental", text: p.version })])];
    var mot = sel.motive;
    if (!p.primary && !p.alternative && !mot && !(sel.exploreH || []).length && !(sel.exploreC || []).length) { kids.push(el("p", { class: "cb-small", text: p.reason || "Keine Projektion." })); return X.card(kids, "cb-ew-panel cb-ewp"); }
    if (!p.consumerVisible) kids.push(el("p", { class: "cb-unclear" }, [el("b", { text: "Nur Fachansicht. " }), el("span", { text: p.reason || "" })]));
    function block(t, title) {
      if (!t || !t.zones) return null;
      var rows = t.zones.map(function (z) { var r = R[z.relationId] || {}; return el("tr", {}, [el("td", { text: PJ_TIER[z.tier] }), el("td", { class: "num", text: fmt(z.low) + "–" + fmt(z.high) }), el("td", { text: r.formula || z.relationId }), el("td", { text: PJ_CLASS[r.class] || r.class || "–" }), el("td", { text: (r.source || "–") + " " + (r.locator || "") })]); });
      return el("div", { class: "cb-pj-pro" }, [el("h4", { class: "cb-pj-h4", text: title + ": " + t.label + " · " + (t.patternName || t.pattern) + (t.degree === "HIGHER" ? " (höherer Grad)" : "") }),
        kv([["Anker", fmt(t.anchor.price) + " · " + t.anchor.text + (t.anchor.time ? " (" + X.dateDe(t.anchor.time) + ")" : "")], ["Referenz", t.reference.label + " = " + fmt(t.reference.length) + (isNum(t.reference.net13) ? " · Strecke 1–3 = " + fmt(t.reference.net13) : "")],
            t.invalidation ? ["Invalidation", boundText(t.invalidation) + " · " + t.invalidation.ruleId + " (" + (t.invalidation.kind === "HARD_RULE" ? "harte Regel" : "Musterende/Zuordnung") + ")"] : null,
            t.revision ? ["Neuzuordnung", boundText(t.revision) + " · " + t.revision.ruleId] : null,
            t.confirmation ? ["Bestätigung", (t.direction === "DOWN" ? "unter " : "über ") + fmt(t.confirmation.price) + " · " + t.confirmation.ruleId + " (" + (PJ_CLASS[t.confirmation.class] || t.confirmation.class) + ")"] : null,
            t.cap ? ["Deckel", fmt(t.cap.price) + " · " + t.cap.ruleId] : null, t.truncation ? ["Truncation", t.truncation.statement] : null,
            ["Status", PJ_STATUS[t.status] || t.status], t.ruleValidity ? ["Regelprüfung der Zählung", t.ruleValidity === "VALID" ? "alle harten Regeln erfüllt" : t.ruleValidity] : null]),
        el("div", { class: "cb-table-wrap", tabindex: "0", role: "region", "aria-label": "Projektionsformeln" }, [el("table", { class: "cb-table" }, [el("thead", {}, [el("tr", {}, ["Stufe", "Zone", "Formel", "Klasse", "Quelle"].map(function (h) { return el("th", { text: h }); }))]), el("tbody", {}, rows)])]),
        (t.omittedTiers || []).length ? el("p", { class: "cb-small" }, [el("b", { text: "Nicht ausgewiesen: " }), el("span", { text: omittedText(t) })]) : null,
        (t.notes || []).length ? el("p", { class: "cb-small", text: t.notes.join(" ") }) : null,
        t.lifecycle ? X.more("Lebenszyklus (" + t.lifecycle.events.length + " Ereignisse)", function () { return el("ol", { class: "cb-list" }, t.lifecycle.events.map(function (e) { return el("li", { class: "num", text: X.dateDe(e.d) + " · " + (e.type.replace(/_/g, " ").toLowerCase()) + " · Revision " + e.rev + (isNum(e.close) ? " · Schluss " + fmt(e.close) : "") }); })); }) : null]);
    }
    kids.push(block(p.primary, "Hauptlesart"));
    if (p.primary && p.primary.subStructure) kids.push(el("p", { class: "cb-small" }, [el("b", { text: "Kurzfristige Struktur: " }), el("span", { text: p.primary.subStructure.label + " – " + p.primary.subStructure.zones.map(function (z) { return PJ_TIER[z.tier] + " " + pjZone(z); }).join(", ") })]));
    kids.push(block(p.alternative, "Alternative"));
    if (mot) {
      kids.push(block(mot, "Motiv-Alternative (Produkt-Sichtbarkeit" + (sel.motiveTf === "1W" ? ", Woche" : "") + ")"));
      kids.push(el("p", { class: "cb-small" }, [el("b", { text: "Herkunft: " }), el("span", { text: "Regelkonforme Lesart aus der Kandidatensuche der Engine (Rang " + (mot.pool.rank + 1) + " von " + mot.pool.size + "), nicht unter den zwei angezeigten Alternativen. Grammatik, Ranking und Enthaltung der Engine sind unverändert; geändert ist nur, dass diese Lesart sichtbar ist." })]));
    }
    if (p.highUpside && p.highUpside.zones) kids.push(block(p.highUpside, "Alternative mit hohem Aufwärtspotenzial"));
    /* Explore Highlights: Elliott-Regeln und Produkt-Leitplanken strikt getrennt */
    (sel.exploreH || []).forEach(function (t, i) {
      kids.push(block(t, "Explore Highlight " + (i + 1) + " (alternative Lesart" + (sel.exploreP && sel.exploreP.timeframe === "1W" ? ", Woche" : "") + ")"));
      var G = t.qualityGates || { results: {}, failed: [] }, GN = { G2: "Grad-Konsistenz (hierarchy = 1)", G3: "Signal/Rauschen der bestätigten Wellen", G4: "Länge der ersten Welle (Wochen)", G5: "Trendkontext (trendContext)" };
      kids.push(el("div", { class: "cb-pj-gates" }, [
        el("p", { class: "cb-pj-gate-ok" }, [el("b", { text: "ELLIOTT-REGELN: ERFÜLLT" }), el("span", { class: "cb-small", text: " · " + ((t.hardRules && t.hardRules.rules.length) ? t.hardRules.rules.join(", ") : "alle geprüften Regeln") + ((t.hardRules && t.hardRules.open.length) ? " · offen (Welle läuft): " + t.hardRules.open.join(", ") : "") })]),
        el("p", { class: "cb-pj-gate-bad" }, [el("b", { text: "PRODUKT-LEITPLANKEN: VERFEHLT " + G.failed.join(", ") })]),
        el("div", { class: "cb-table-wrap", tabindex: "0", role: "region", "aria-label": "Produkt-Leitplanken" }, [el("table", { class: "cb-table" }, [el("thead", {}, [el("tr", {}, ["Leitplanke", "Ergebnis", "Wert", "Schwelle"].map(function (h) { return el("th", { text: h }); }))]),
          el("tbody", {}, ["G2", "G3", "G4", "G5"].map(function (g) { var r = G.results[g] || {}; return el("tr", {}, [el("td", { text: g + " · " + GN[g] }), el("td", { text: r.passed ? "erfüllt" : "verfehlt" }), el("td", { class: "num", text: r.value === null || r.value === undefined ? "–" : String(r.value).replace(".", ",") }), el("td", { class: "num", text: (g === "G2" ? "= " : "≥ ") + String(r.threshold).replace(".", ",") })]); }))])]),
        el("p", { class: "cb-small" }, [el("b", { text: "Kuratierung: " }), el("span", { text: (t.curation ? t.curation.version + " · Rang " + (t.pool.rank + 1) + " von " + t.pool.size + " (" + String(Math.round(t.curation.rankPct * 1000) / 10).replace(".", ",") + " %) · verfehlt " + t.curation.failedSet + " · Wellentyp-Priorität " + t.curation.typePriority + " · Kontext-Übereinstimmung " + t.curation.contextAgreement + " von 2 (Trend, Marktstruktur; nur Reihenfolge)" : "–") + " · " + (t.patternName || t.pattern) + " · Wellen " + (t.anchorWaves || []).map(function (w) { return w.label + " " + fmt(w.fromPrice) + "→" + fmt(w.toPrice) + " (" + X.dateDe(w.toTime) + ")"; }).join(", ") + " · Sichtbarkeit " + (t.visibility || "–") })])]));
    });
    /* Candidate Explorer: technisch, nachrangig, eingeklappt */
    var cs = candidateSection(sel.exploreC, onChart); if (cs) kids.push(cs);
    kids.push(el("p", { class: "cb-small cb-dim", text: [p.presentation && p.presentation.zones, p.presentation && p.presentation.percent, p.presentation && p.presentation.rounding, "Klassen: harte Regel/Definition/Richtlinie = Elliott (Frost & Prechter); Projektionsverhältnis = Literatur; VU-Festlegung = eigene, offen gekennzeichnete Grenze; VU-Bestätigung = unabhängige Signale ohne Einfluss auf die Formel.", "Engine " + (p.engine.elliott || "–") + " · Regelwerk " + (p.engine.ruleSet || "–") + " · " + p.version].filter(Boolean).join(" ") }));
    return X.card(kids.filter(Boolean), "cb-ew-panel cb-ewp cb-pj-panel");
  }

  function stat(label, value, sub) { return value ? el("div", { class: "cb-stat" }, [el("span", { class: "cb-stat-label", text: label }), el("strong", { class: "num", text: value }), el("span", { class: "cb-stat-sub", text: sub })]) : null; }

  // ================================================================ Uebersicht
  /* ------------------------------------------------ Q06 Technische Lagen (Redesign 2027)
     Lage als Urteil (C08), Kurs neben der Zone, 12 Kacheln mit „Alle zeigen“, Filter als Sheet mit Fragen.
     Dieselben Daten wie die Übersicht davor (discover-rows.json, index.json.gz); ?daten=v1 zeigt die alte Fassung. */
  var LAGE = { UPTREND_ADVANCING: ["strong", "Aufwärtstrend"], CORRECTION_IN_UPTREND: ["mid", "Rücksetzer"], RALLY_IN_DOWNTREND: ["mid", "Erholung"],
    DOWNTREND_ADVANCING: ["weak", "Abwärtstrend"], SIDEWAYS_RANGE: ["none", "Seitwärts"], NO_CLEAR_TREND: ["none", "Kein klarer Trend"] };
  var LAGE_FIRST = 12, OWN_MAX = 48;
  async function overviewV3(main, ctx, params) {
    var U = global.VUUI;
    function html(s) { var t = document.createElement("template"); t.innerHTML = s; return t.content; }
    function de(v, d) { return isNum(v) ? v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }) : "–"; }
    function zone(z) { return z.map(function (v) { return isNum(v) ? v.toLocaleString("de-DE", { maximumFractionDigits: Math.abs(v) < 100 ? 1 : 0 }) : "–"; }).join("–"); }
    var page = el("div", { class: "qv3 qv3-lagen" });
    page.append(html('<header class="qv3-intro"><p class="vu-ltag">Quant</p><h1 class="vu-lt">Wo steht der Chart gerade?</h1><p class="vu-lead">Aktien mit einer klar beschreibbaren Lage im Chart, jeweils mit der Regel, warum sie hier stehen.</p></header>'));
    var host = el("div", {}, [X.loading()]); page.append(host); main.append(page);
    var names = ctx.loadNames ? ctx.loadNames().catch(function () { return null; }) : null;
    var rows = await TI.getDiscoverRows().catch(function () { return null; }), idx = await TI.getIndex().catch(function () { return null; });
    await names;
    host.replaceChildren();
    if (!rows || !idx) { host.append(html(U.blank("Die Lagen konnten gerade nicht geladen werden."))); return; }
    var byT = {}; idx.rows.forEach(function (r) { byT[r.t] = r; });
    function tile(t) {
      var r = byT[t] || { t: t }, l = LAGE[r.structure] || ["none", (Ex && Ex.STRUCTURE[r.structure]) || "Keine Aussage"], nm = (ctx.names && ctx.names[t]) || "";
      return '<a class="vu-box qv3-lage" href="' + U.esc(X.routes.chart(t)) + '"><span class="qv3-lage-h"><b>' + U.esc(t) + '</b><span class="vu-xs vu-mu vu-num">' + (isNum(r.close) ? de(r.close, 2) + " $" : "") + "</span></span>" +
        '<span class="vu-xs vu-mu qv3-lage-n">' + U.esc(nm || "\u00a0") + "</span>" + '<span class="qv3-lage-v">' + U.verdict(l[0], l[1]) + "</span>" +
        (r.entry ? '<span class="vu-sm vu-num qv3-lage-z">Zone ' + zone(r.entry) + " $</span>" : '<span class="vu-sm vu-mu qv3-lage-z">Keine Zone</span>') +
        '<span class="vu-xs vu-mu">' + (r.tf === "1W" ? "Woche" : "Tag") + " · Struktur " + U.esc((CLARITY[r.clarity] || "–").toLowerCase()) + "</span></a>";
    }
    // Reihen als Chips: nur Reihen mit Treffern (die gewählte bleibt sichtbar, auch wenn sie leer ist).
    var all = rows.rows, wanted = params && params.get("reihe");
    var visible = all.filter(function (r) { return r.tickers.length || r.id === wanted; });
    if (!visible.length) { host.append(html(U.blank("Gerade erfüllt keine Aktie eine der Lagen."))); return; }
    var active = visible.some(function (r) { return r.id === wanted; }) ? wanted : visible[0].id, expanded = false;
    var chips = el("div", { class: "vu-chips qv3-lchips", role: "tablist", "aria-label": "Lagen" });
    var rule = el("div"), grid = el("div", { class: "vu-grid qv3-lgrid" }), more = el("button", { type: "button", class: "vu-btn vu-btn--line vu-btn--block qv3-lmore" });
    function paintChips() {
      chips.replaceChildren.apply(chips, visible.map(function (r) {
        var on = r.id === active, b = el("button", { type: "button", role: "tab", class: "vu-chip", dataset: { id: r.id }, "aria-selected": on ? "true" : "false", text: r.title + (on ? " · " + r.tickers.length : "") });
        b.addEventListener("click", function () { active = r.id; expanded = false; paint(); });
        return b;
      }));
    }
    function paint() {
      var row = all.filter(function (r) { return r.id === active; })[0];
      paintChips();
      rule.replaceChildren(html('<div class="vu-box qv3-lrule">' + U.glyph("filter", 16) + '<div><b class="vu-sm">Die Regel</b><p class="vu-xs vu-mu">' + U.esc(row.rule) + "</p></div></div>"),
        html(U.help("Zone: ein Preisbereich, an dem der Kurs früher oft gedreht hat. Eine Lage beschreibt, sie empfiehlt nichts.")));
      var list = row.tickers.slice(0, expanded ? row.tickers.length : LAGE_FIRST);
      grid.replaceChildren(html(list.length ? list.map(tile).join("") : U.blank("Derzeit erfüllt keine Aktie diese Lage.")));
      more.hidden = expanded || row.tickers.length <= LAGE_FIRST;
      more.textContent = "Alle " + row.tickers.length + " zeigen";
      try { var q = new URLSearchParams(location.hash.split("?")[1] || ""); if (q.get("reihe") !== active) { q.set("reihe", active); history.replaceState(null, "", "#/chartlagen?" + q.toString()); } } catch (e) { /* Adresse ist Komfort */ }
    }
    more.addEventListener("click", function () { expanded = true; paint(); });
    host.append(chips, rule, grid, more);

    // Eigene Auswahl: Karte öffnet ein Sheet mit Fragen; Ergebnis erscheint erst nach dem Filtern.
    var F = { trend: "BULLISH", clarity: "CLEAR", universe: "INDEX", near: true, elliott: false };
    var inIndex = function (r) { return !!(r.indexes && r.indexes.length && r.close >= 5); };
    function match(r) {
      if (F.universe === "INDEX" && !inIndex(r)) return false;
      if (F.trend !== "ALL" && r.outlook !== F.trend) return false;
      if (F.clarity === "CLEAR" && r.clarity !== "CLEAR") return false;
      if (F.clarity === "UNCLEAR" && r.clarity === "CLEAR") return false;
      if (F.near && !(isNum(r.distAtr) && r.distAtr <= 1 && r.status !== "INVALIDATED")) return false;
      if (F.elliott && !(r.elliottApplicable === "HIGH" && r.countQuality === "HIGH")) return false;
      return true;
    }
    function result() { return idx.rows.filter(match).sort(function (x, y) { return Math.abs(y.agreement || 0) - Math.abs(x.agreement || 0); }); }
    function label(n) { return n > OWN_MAX ? OWN_MAX + " Aktien mit dem klarsten Bild" : n ? n.toLocaleString("de-DE") + (n === 1 ? " Aktie zeigen" : " Aktien zeigen") : "Keine Aktie passt"; }
    var nIndex = idx.rows.filter(inIndex).length;
    var ownCard = html('<button type="button" class="vu-box vu-box--line qv3-lown"><span class="vu-hud">' + U.glyph("filter", 18) + '</span><span class="qv3-lown-t"><b class="vu-sm">Eigene Auswahl</b><span class="vu-xs vu-mu">Trend, Struktur, Index · ' + nIndex.toLocaleString("de-DE") + " Aktien</span></span>" + U.glyph("next", 16) + "</button>").firstElementChild;
    var ownOut = el("div", { class: "qv3-lownout", "aria-live": "polite" });
    var QS = [["trend", "Wohin zeigt der Trend?", [["ALL", "Alle"], ["BULLISH", "Aufwärts"], ["NEUTRAL", "Seitwärts"], ["BEARISH", "Abwärts"]]],
      ["clarity", "Wie klar ist das Bild?", [["ALL", "Alle"], ["CLEAR", "Struktur klar"], ["UNCLEAR", "Unklar"]]],
      ["universe", "Welche Aktien?", [["INDEX", "S&P 500, Nasdaq-100, Dow"], ["ALL", "Alle US"]]]];
    var sheetEl = html(U.sheet("qv3-lagen-sheet", "Eigene Auswahl", '<p class="vu-sm vu-mu" style="margin:-8px 0 0">Filter in Alltagssprache. Ein Filter ist kein Kaufsignal.</p>' +
      QS.map(function (q) { return '<p class="vu-sm qv3-lq"><b>' + U.esc(q[1]) + '</b></p><div class="vu-chips qv3-lqc" data-k="' + q[0] + '">' + q[2].map(function (o) { return '<button type="button" class="vu-chip" data-v="' + o[0] + '">' + U.esc(o[1]) + "</button>"; }).join("") + "</div>"; }).join("") +
      '<div class="qv3-lsw">' + [["near", "Nahe der Schlüsselzone", ""], ["clear", "Klare Struktur", ""], ["elliott", "Klare Elliott-Zählung", " " + U.pro()]].map(function (w) { return '<label class="qv3-lswr"><b class="vu-sm">' + U.esc(w[1]) + w[2] + '</b><input type="checkbox" role="switch" class="vu-switch" data-sw="' + w[0] + '"></label>'; }).join("") + "</div>" +
      '<button type="button" class="vu-btn vu-btn--ink vu-btn--block" data-go style="margin-top:12px"></button>')).firstElementChild;
    function paintSheet() {
      [].forEach.call(sheetEl.querySelectorAll("[data-k]"), function (g) { [].forEach.call(g.children, function (b) { b.setAttribute("aria-pressed", F[g.dataset.k] === b.dataset.v ? "true" : "false"); }); });
      [].forEach.call(sheetEl.querySelectorAll("[data-sw]"), function (c) { c.checked = c.dataset.sw === "clear" ? F.clarity === "CLEAR" : !!F[c.dataset.sw]; });
      var n = result().length, go = sheetEl.querySelector("[data-go]"); go.textContent = label(n); go.disabled = !n;
    }
    sheetEl.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-v]");
      if (b) { F[b.parentNode.dataset.k] = b.dataset.v; paintSheet(); return; }
      if (e.target.closest && e.target.closest("[data-go]")) { U.closeSheet(sheetEl); showOwn(); }
    });
    sheetEl.addEventListener("change", function (e) {
      var k = e.target.dataset && e.target.dataset.sw; if (!k) return;
      if (k === "clear") F.clarity = e.target.checked ? "CLEAR" : "ALL"; else F[k] = e.target.checked;
      paintSheet();
    });
    function showOwn() {
      var res = result();
      ownOut.replaceChildren(html(U.sect("Deine Auswahl", { level: 2 }) + '<p class="vu-xs vu-mu qv3-lcount">' + res.length.toLocaleString("de-DE") + " Aktien" + (res.length > OWN_MAX ? " · die " + OWN_MAX + " mit dem klarsten Bild" : "") + "</p>" +
        (res.length ? '<div class="vu-grid qv3-lgrid">' + res.slice(0, OWN_MAX).map(function (r) { return tile(r.t); }).join("") + "</div>" : U.blank("Keine Aktie passt zu dieser Auswahl."))));
      var h = ownOut.querySelector("h2"); if (h) { h.tabIndex = -1; h.focus(); }
    }
    ownCard.addEventListener("click", function () { paintSheet(); U.openSheet(sheetEl); });
    host.append(ownCard, ownOut, sheetEl,
      html('<div class="vu-box qv3-lnote">' + U.verdict("none", "Kein Vorteil belegt") + '<span class="vu-xs vu-mu">Für keine Lage ist ein Prognosevorteil belegt. Stand ' + U.esc(X.dateDe(rows.generatedAt)) + ".</span></div>"));
    paint();
  }

  /* ------------------------------------------------ Q09 Perspektive „Chart“ in Quant (Redesign 2027)
     Aktienkopf mit Perspektive „Chart“, die Quant-Leiste bleibt. Urteil, der eine Chart (C06) mit Zone laut Methode
     und gestrichelter Ungültig-Linie (keine Ziele, Konzept 2026-11), drei Kacheln, drei Szenarien, Gründe, Querverweise; darunter
     Historie gegen Zufall, Prüfweg, frühere Fälle und Zeitreise. Werte unverändert aus der Analyse (shards/<XX>.json.gz). */
  var CH_DIR = { BULLISH: "Aufwärts", BEARISH: "Abwärts", NEUTRAL: "Seitwärts", MIXED: "Gemischt" };
  var CH_FAMILY = { TREND: "Trend", MOMENTUM: "Bewegungsstärke", STRUCTURE: "Hochs und Tiefs", HIGHER_TIMEFRAME: "Großes Bild", VOLUME: "Volumen", PATTERN: "Formation", ELLIOTT: "Wellen", WYCKOFF: "Wyckoff", VOLATILITY: "Schwankung" };
  var CH_KIND = { PRIMARY: "Hauptszenario", ALTERNATIVE: "Alternative", TAIL: "Randszenario" };
  var CH_ZONE_NOW = { APPROACHING: "Kurs nähert sich", IN_ZONE: "Kurs in der Zone", EXTENDED: "Kurs darüber", TRIGGERED: "Zone erreicht", INVALIDATED: "Bild gilt nicht mehr", WATCH: "beobachten" };
  function chScenarioTitle(s, primary) {
    var up = s.direction === "BULLISH";
    if (s.template === "EXTENDED_MOVE") return up ? "Ausgedehnter Anstieg" : "Ausgedehnter Rückgang";
    if (s.kind !== "PRIMARY" && primary && s.direction !== primary.direction) return "Größere Trendwende";
    if (s.template === "PULLBACK") return up ? "Rücksetzer, dann weiter aufwärts" : "Erholung, dann weiter abwärts";
    if (s.template === "CONTINUATION") return up ? "Aufwärtstrend läuft weiter" : "Abwärtstrend läuft weiter";
    if (s.template === "BREAKOUT_RETEST") return up ? "Ausbruch, Rücktest, weiter aufwärts" : "Ausbruch nach unten, Rücktest";
    return (Ex && Ex.TEMPLATE && Ex.TEMPLATE[s.template]) || (up ? "Aufwärts" : "Abwärts");
  }
  async function chartV3(main, ctx, ticker, params, chartLib) {
    var U = global.VUUI, N = global.VUStockNavigator, SC = global.VUCore && global.VUCore.StockContext;
    function html(s) { var t = document.createElement("template"); t.innerHTML = s; return t.content; }
    function n0(v) { return isNum(v) ? v.toLocaleString("de-DE", { maximumFractionDigits: Math.abs(v) < 100 ? 2 : 0 }) : "–"; }
    function band(lo, hi) { return n0(lo) + "–" + n0(hi) + " $"; }
    function pctTxt(v) { return isNum(v) ? Math.round(v * 100) + " %" : "–"; }
    var page = el("div", { class: "vu-ui qv3 qv3-chart" }), headHost = el("div");
    page.append(headHost); main.append(page);
    try { if (N && SC) N.head(headHost, { ctx: SC.fromUs(ticker), current: "technical", name: (ctx.names && ctx.names[ticker]) || ticker, back: { href: X.routes.stock(ticker), label: "Zur Aktienanalyse" } }); } catch (e) { /* ohne Kopf weiter */ }
    var host = el("div", {}, [X.loading()]); page.append(host);
    var res = await TI.getAnalysis(ticker);
    host.replaceChildren();
    if (!res || res.state !== "AVAILABLE") { host.append(html(U.blank(res && res.state === "NOT_AVAILABLE" ? "Für " + ticker + " gibt es kein Chartbild. Es entsteht nur für Aktien mit genug Kursgeschichte." : "Das Chartbild konnte gerade nicht geladen werden."))); return; }
    var a = res.analysis, sc = a.scenarios || [], P = sc.filter(function (s) { return s.kind === "PRIMARY"; })[0] || sc[0] || null;
    var tf = a.timeframe === "1W" ? "Wochenchart" : "Tageschart";
    var structure = (Ex && Ex.STRUCTURE[a.outlook.structure]) || "";
    var lage = LAGE[a.outlook.structure] || ["none", structure || "Keine Aussage"];
    var clarity = a.clarity && a.clarity.level ? "Struktur " + (CLARITY[a.clarity.level] || "").toLowerCase() : "";
    host.append(html('<div class="qv3-ch-h"><div><p class="vu-ltag">Chartbild · ' + tf + '</p><h2 class="vu-lt">' + U.esc(CH_DIR[a.outlook.label] || "Keine Aussage") + "</h2></div>" + U.verdict(lage[0], lage[1]) + "</div>" +
      '<p class="vu-sm vu-mu qv3-ch-sub"><b>' + U.esc([structure, clarity].filter(Boolean).join(" · ")) + "</b></p>"));

    // Der eine Chart (C06): Linie aus der Analyse, Zone laut Methode neongrün, Ungültig-Linie gestrichelt (keine Ziele).
    var c = a.chart || {}, pts = (c.timestamps || []).map(function (d, i) { return [d, c.close[i]]; }).filter(function (p) { return isNum(p[1]); });
    var entry = P && P.entryZone, inv = P && P.invalidation && P.invalidation.price;
    var zones = [];
    if (entry) zones.push({ lo: entry.zoneLow, hi: entry.zoneHigh, k: "key", label: "Zone laut Methode " + band(entry.zoneLow, entry.zoneHigh) });
    var chartHost = el("div", { class: "qv3-ch-chart" }); host.append(chartHost);
    if (chartLib && pts.length > 1) {
      var last = pts[pts.length - 1][0], since = function (days) { var lim = new Date(Date.parse(last) - days * 864e5).toISOString().slice(0, 10); return pts.filter(function (p) { return p[0] >= lim; }); };
      var NS = "http://www.w3.org/2000/svg";
      chartLib.mount(chartHost, {
        label: ticker + " " + tf, currency: "USD", height: 200, initial: "1J",
        levels: isNum(inv) ? [{ value: inv, label: "", tone: "" }] : [], /* gestrichelt, ohne Beschriftung: die Kachel „Ungültig laut Methode“ nennt den Wert */
        extent: zones.reduce(function (acc, z) { return acc.concat([z.lo, z.hi]); }, []),
        ranges: [{ id: "1T", disabled: true, reason: "Das Chartbild rechnet mit Tagesschlüssen" }, { id: "1W", points: since(8) }, { id: "1M", points: since(31) }, { id: "1J", points: pts },
          { id: "5J", disabled: true, reason: "Das Chartbild zeigt höchstens ein Jahr" }, { id: "Max", disabled: true, reason: "Das Chartbild zeigt höchstens ein Jahr" }],
        onRange: function (id, g) {
          var svg = chartHost.querySelector("svg[role=img]"); if (!svg || !g) return;
          zones.forEach(function (z) {
            var y1 = g.y(z.hi), y2 = g.y(z.lo), r = document.createElementNS(NS, "rect");
            r.setAttribute("class", "qv3-ch-zone qv3-ch-zone--" + z.k); r.setAttribute("x", 2); r.setAttribute("width", Math.max(0, g.w - g.padR - 2));
            r.setAttribute("y", Math.min(y1, y2).toFixed(1)); r.setAttribute("height", Math.max(2, Math.abs(y2 - y1)).toFixed(1));
            var tx = document.createElementNS(NS, "text"); tx.setAttribute("class", "qv3-ch-zt"); tx.setAttribute("x", 6); tx.setAttribute("y", (Math.min(y1, y2) + 12).toFixed(1)); tx.textContent = z.label;
            svg.insertBefore(r, svg.querySelector(".vu-chart-line")); svg.appendChild(tx);
          });
        }
      });
    } else chartHost.append(html(U.blank("Für das Chartbild liegen zu wenige Kurse vor.")));

    // Drei Kacheln + Erklärung
    if (P) {
      host.append(html('<div class="vu-grid qv3-ch-tiles" style="--vu-cols:2">' +
        U.tile("Zone laut Methode", entry ? band(entry.zoneLow, entry.zoneHigh) : "–", entry ? CH_ZONE_NOW[P.status] || "" : "keine Zone in diesem Bild") +
        U.tile("Ungültig laut Methode", isNum(inv) ? n0(inv) + " $" : "–", isNum(inv) ? (P.invalidation && P.invalidation.closeBasis ? "auf Schlusskurs" : "") : "keine Marke in diesem Bild") + "</div>" +
        '<div class="qv3-ch-help">' + U.help((entry ? "Zone laut Methode: dort hat der Kurs früher oft gedreht. " : "") + (isNum(inv) ? "Fällt er auf Schlusskurs unter " + n0(inv) + " $, gilt dieses Bild nicht mehr." : "")) + "</div>"));
      // Drei Szenarien, Hauptszenario schwarz; Tippen zeigt die Marken des Szenarios.
      host.append(html(U.sect(sc.length === 3 ? "Drei Szenarien" : "Szenarien")));
      var list = el("div", { class: "vu-stack qv3-ch-scen" });
      sc.forEach(function (s) {
        var main0 = s.kind === "PRIMARY", e = s.entryZone, iv = s.invalidation && s.invalidation.price;
        var b = el("button", { type: "button", class: "vu-box qv3-ch-sc" + (main0 ? " vu-box--ink" : ""), "aria-expanded": "false" });
        b.innerHTML = '<span class="qv3-ch-sct"><b class="vu-sm">' + U.esc(chScenarioTitle(s, P)) + '</b><span class="vu-xs">' + U.esc(CH_KIND[s.kind] || "") + "</span></span>" + (main0 ? U.verdict("strong", "Bevorzugt") : U.glyph("next", 16)) +
          '<span class="qv3-ch-scd vu-xs" hidden>' + U.esc([e ? "Zone laut Methode " + band(e.zoneLow, e.zoneHigh) : "", isNum(iv) ? "ungültig laut Methode " + (s.invalidation.direction === "above" ? "über " : "unter ") + n0(iv) + " $" : ""].filter(Boolean).join(" · ")) + "</span>";
        b.addEventListener("click", function () { var d = b.querySelector(".qv3-ch-scd"), open = d.hidden; d.hidden = !open; b.setAttribute("aria-expanded", String(open)); });
        list.append(b);
      });
      host.append(list);
    }

    // Warum dieses Bild? dafür · dagegen · neutral, die drei wichtigsten Gründe, „Alle n“.
    var ck = (a.evidence && a.evidence.checklist) || [];
    if (ck.length) {
      var pro = ck.filter(function (x) { return x.status === "SUPPORTS"; }), con = ck.filter(function (x) { return x.status === "CONTRADICTS"; }), neu = ck.filter(function (x) { return x.status !== "SUPPORTS" && x.status !== "CONTRADICTS"; });
      var ordered = pro.concat(con, neu), showAll = false, why = el("div");
      var arrow = function (x) { return '<span class="qv3-ch-ar qv3-ch-ar--' + (x.status === "SUPPORTS" ? "up" : x.status === "CONTRADICTS" ? "dn" : "flat") + '" aria-label="' + (x.status === "SUPPORTS" ? "dafür" : x.status === "CONTRADICTS" ? "dagegen" : "neutral") + '">' + (x.status === "SUPPORTS" ? "↑" : x.status === "CONTRADICTS" ? "↓" : "–") + "</span>"; };
      var paintWhy = function () { why.replaceChildren(html(ordered.slice(0, showAll ? ordered.length : 3).map(function (x) { return '<div class="qv3-ch-why">' + arrow(x) + '<span class="vu-sm"><b>' + U.esc(CH_FAMILY[x.family] || x.family) + "</b> · " + U.esc(x.statement) + "</span></div>"; }).join(""))); };
      var head = html('<div class="vu-sect"><h2>Warum dieses Bild?</h2><button type="button" class="qv3-ch-all">Alle ' + ck.length + "</button></div>").firstElementChild;
      head.querySelector("button").addEventListener("click", function (e) { showAll = !showAll; e.target.textContent = showAll ? "Weniger" : "Alle " + ck.length; paintWhy(); });
      host.append(head, html('<div class="vu-chips qv3-ch-cnt"><span class="vu-chip vu-chip--lime">' + pro.length + ' dafür</span><span class="vu-chip vu-chip--on">' + con.length + ' dagegen</span><span class="vu-chip">' + neu.length + " neutral</span></div>"), why);
      paintWhy();
    }

    // Querverweise: Wellen (Elliott) und Chart Studio (PRO)
    var el0 = a.pro && a.pro.elliott, abst = a.projection && a.projection.status === "ABSTAIN";
    var waveTxt = (abst || !el0 || el0.status !== "OK" ? "Keine belastbare Elliott-Zählung." : "Elliott-Zählung als Beschreibung, keine Vorhersage.") + " Trend " + (a.outlook.label === "BULLISH" ? "steigend." : a.outlook.label === "BEARISH" ? "fallend." : "ohne klare Richtung.");
    host.append(html('<a class="vu-box qv3-ch-x" href="' + U.esc(X.routes.elliott(ticker)) + '">' + U.hud("elliott", 34, 10) + '<span class="qv3-ch-xt"><b class="vu-sm">Wellen</b><span class="vu-xs vu-mu">' + U.esc(waveTxt) + '</span></span><span class="vu-xs vu-mu"><b>Wellen</b></span>' + U.glyph("next", 12) + "</a>" +
      '<a class="vu-box qv3-ch-x" href="' + U.esc(U.perspectiveHref ? U.perspectiveHref("technical", ticker) : "/technical/#/chart/" + encodeURIComponent(ticker)) + '">' + U.hud("technical", 34, 10) + '<span class="qv3-ch-xt"><b class="vu-sm">Chart Studio</b><span class="vu-xs vu-mu">Kerzen, Linien, Indikatoren</span></span>' + U.pro() + "</a>"));

    // Was die Historie nahelegt (schwarz), Prüfweg, frühere Fälle
    var ev = a.confidence && a.confidence.empirical, badge = a.evidenceBadge || {};
    if (ev && ev.status === "OK" && isNum(ev.t1HitRate) && isNum(ev.baselineRate)) {
      var diff = (ev.t1HitRate - ev.baselineRate) * 100;
      host.append(html(U.sect("Was die Historie nahelegt") + '<div class="vu-box vu-box--ink qv3-ch-hist"><div class="qv3-ch-hh"><span class="vu-ltag">' + ev.n.toLocaleString("de-DE") + " ähnliche Lagen</span>" + U.verdict(badge.level === "NOT_ESTABLISHED" || !(ev.liftCiLow > 0) ? "none" : "mid", badge.label || "Kein Vorteil belegt") + "</div>" +
        '<div class="vu-grid qv3-ch-hv"><div><span class="vu-xs">Marke 1 erreicht</span><b class="vu-num is-lime">' + pctTxt(ev.t1HitRate) + '</b><span class="vu-xs">vor der Ungültig-Linie</span></div><div><span class="vu-xs">Reiner Zufall</span><b class="vu-num">' + pctTxt(ev.baselineRate) + '</b><span class="vu-xs">gleiche Abstände</span></div></div>' +
        '<span class="vu-xs qv3-ch-hd">Unterschied</span>' + U.meter(ev.t1HitRate * 100, { lime: true, label: "Marke 1 erreicht" }) + U.meter(ev.baselineRate * 100, { label: "Reiner Zufall" }) +
        '<b class="vu-num qv3-ch-hp">' + (diff > 0 ? "+" : "−") + Math.abs(diff).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " Prozentpunkte</b></div>" +
        '<div class="qv3-ch-help">' + U.help("Zufall heißt: Wir haben an zufälligen Tagen mit gleichem Abstand zu Marke und Linie gemessen. " + (diff < 0 ? "Das Bild schnitt schlechter ab als der Zufall." : "Ein kleiner Abstand ist noch kein belegter Vorteil.")) + "</div>"));
    }
    var hist = (a.history || []).filter(function (h0) { return h0.outcome && h0.outcome !== "NO_DATA"; });
    var OUT = { TARGET1: "Marke 1 erreicht", TARGET2: "Marke 2 erreicht", INVALIDATED: "Ungültig geworden", NO_ENTRY: "Zone nie erreicht", TIMEOUT: "Ohne Ergebnis ausgelaufen" };
    var links = html('<div class="vu-box qv3-ch-links"><a class="qv3-ch-lk" href="' + U.esc(X.routes.method("chartbild")) + '"><b class="vu-sm">Wie wurde geprüft?</b>' + U.glyph("next", 16) + "</a>" +
      '<button type="button" class="qv3-ch-lk" aria-expanded="false"' + (hist.length ? "" : " disabled") + '><b class="vu-sm">Frühere Fälle bei ' + U.esc((ctx.names && ctx.names[ticker]) || ticker) + '</b><span class="vu-sm vu-mu"><b>' + hist.length + "</b></span>" + U.glyph("next", 16) + "</button>" +
      '<div class="qv3-ch-cases" hidden>' + hist.map(function (h0) { return '<div class="qv3-li"><span class="vu-sm"><b>' + U.esc(X.dateDe(h0.date)) + '</b> · <span class="vu-mu">' + U.esc(chScenarioTitle({ template: h0.template, direction: h0.direction, kind: "PRIMARY" })) + '</span></span><span class="vu-xs"><b>' + U.esc(OUT[h0.outcome] || h0.outcome) + "</b></span></div>"; }).join("") + "</div></div>").firstElementChild;
    var caseBtn = links.querySelector("button");
    caseBtn.addEventListener("click", function () { var box = links.querySelector(".qv3-ch-cases"), open = box.hidden; box.hidden = !open; caseBtn.setAttribute("aria-expanded", String(open)); });
    host.append(links);

    // Zeitreise: das Chartbild an einem früheren Tag, nur mit den damals verfügbaren Daten.
    var steps = (a.replay && a.replay.steps) || [];
    if (steps.length > 1) {
      var rl = a.pro && a.pro.elliottTransparency && a.pro.elliottTransparency.relabeling;
      var slider = el("input", { type: "range", class: "qv3-ch-range", min: "0", max: String(steps.length - 1), value: String(steps.length - 1), "aria-label": "Tag der Zeitreise" });
      var card = el("div", { class: "vu-box qv3-ch-tcard", "aria-live": "polite" });
      var paintStep = function () {
        var i = Number(slider.value), s = steps[i], today = i === steps.length - 1;
        var ew = s.ew && s.ew.ab === false ? s.ew.p + (s.ew.w ? " · Welle " + s.ew.w : "") : "keine verlässliche Zählung";
        var line = (today ? "Heute" : X.dateDe(s.d)) + ": " + (CH_DIR[s.o] || "Keine Aussage") + " · " + ew;
        var sub = today && rl ? "In den letzten " + steps.length + " Schritten wechselte die Lesart " + ((rl.relabelsLast26 || 0) + (rl.resetsLast26 || 0)) + "-mal. Risiko einer Neuzuordnung: " + ({ LOW: "gering", MEDIUM: "mittel", HIGH: "hoch" }[rl.risk] || "unbekannt") + "."
          : (s.sc && s.sc.e ? "Zone " + band(s.sc.e[0], s.sc.e[1]) : "Keine Zone") + (s.sc && isNum(s.sc.inv) ? " · ungültig unter " + n0(s.sc.inv) + " $" : "") + " · Kurs " + n0(s.c) + " $";
        card.replaceChildren(html('<b class="vu-sm">' + U.esc(line) + '</b><p class="vu-xs vu-mu">' + U.esc(sub) + "</p>"));
      };
      slider.addEventListener("input", paintStep);
      host.append(html(U.sect("Zeitreise") + '<p class="vu-xs vu-mu qv3-ch-tl">' + U.esc(a.replay.note || "Das Chartbild an einem früheren Tag, nur mit den damals verfügbaren Daten.") + "</p>"), slider,
        html('<div class="qv3-ch-tdates vu-xs vu-mu"><b>' + U.esc(X.dateDe(steps[0].d)) + "</b><b>Heute</b></div>"), card);
      paintStep();
    }
    host.append(html('<p class="vu-xs vu-mu qv3-ch-foot"><b><a href="' + U.esc(X.routes.method("chartbild")) + '">Daten und Methodik</a> · Stand ' + U.esc(X.dateDe(a.asOf)) + "</b></p>"));
  }

  async function overview(main, ctx, params) {
    if (!(params && params.get && params.get("daten") === "v1") && global.VUUI) return overviewV3(main, ctx, params);
    main.append(el("p", { class: "v2-eyebrow", text: "Chartbild · Übersicht" }), el("h1", { class: "qx-h1", text: "Technische Lagen im Überblick" }),
      el("p", { class: "v2-lead qx-lead", text: "Aktien, deren Chart gerade eine klar beschreibbare Lage zeigt – mit der Regel, warum sie hier stehen. Lagen beschreiben, sie empfehlen nicht." }));
    var host = el("div", {}, [X.loading()]); main.append(host);
    var rows = await TI.getDiscoverRows().catch(function () { return null; }), idx = await TI.getIndex().catch(function () { return null; });
    host.replaceChildren();
    if (!rows || !idx) { host.append(X.notice("Nicht verfügbar", "Die Übersicht konnte nicht geladen werden.")); return; }
    var byT = {}; idx.rows.forEach(function (r) { byT[r.t] = r; });
    function tile(t) {
      var r = byT[t] || {};
      return el("a", { class: "cb-tile cb-tone-" + (TONE[r.outlook] || "flat"), href: X.routes.elliott(t) }, [
        el("span", { class: "cb-tile-t", text: t }), el("span", { class: "cb-tile-o", text: ((Ex && Ex.STRUCTURE[r.structure]) || "") }),
        r.entry ? el("span", { class: "cb-tile-z num", text: "Zone " + fmt(r.entry[0]) + "–" + fmt(r.entry[1]) }) : null,
        el("span", { class: "cb-tile-m", text: (r.tf === "1W" ? "Woche" : "Tag") + " · Struktur " + (CLARITY[r.clarity] || "–").toLowerCase() })]);
    }
    // ---------------------------------------------- Reihen
    var active = params && params.get("reihe") || rows.rows[0].id;
    var chips = el("div", { class: "cb-chips", role: "tablist", "aria-label": "Lagen" });
    var list = el("div", { class: "cb-rowlist" });
    function show(id) {
      active = id;
      chips.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-selected", b.dataset.id === id ? "true" : "false"); });
      var row = rows.rows.filter(function (r) { return r.id === id; })[0];
      list.replaceChildren(el("p", { class: "cb-small" }, [el("span", { class: "cb-badge cb-badge-" + String(row.evidence || "DESCRIPTIVE").toLowerCase(), text: EVIDENCE[row.evidence] || "Beschreibend" }), el("span", { text: " Regel: " + row.rule })]));
      if (!row.tickers.length) { list.append(X.notice("Derzeit keine Titel", "Keine Aktie erfüllt diese Lage gerade.")); return; }
      list.append(el("div", { class: "cb-grid" }, row.tickers.map(tile)));
    }
    rows.rows.forEach(function (r) { var b = el("button", { type: "button", role: "tab", class: "cb-chip-btn", dataset: { id: r.id }, text: r.title + " (" + r.tickers.length + ")" }); b.addEventListener("click", function () { show(r.id); }); chips.append(b); });
    host.append(chips, list, el("p", { class: "cb-small cb-dim", text: "Stand " + X.dateDe(rows.generatedAt) + ". Auswahl: " + (rows.universe || "alle Titel") + ". " + rows.note }));
    show(active);

    // ---------------------------------------------- Eigene Auswahl (§57): Filter in Alltagssprache
    var F = { trend: "ALL", structure: "ALL", near: false, clear: false, elliott: false, universe: "INDEX" };
    var out = el("div", { class: "cb-grid" }), count = el("p", { class: "cb-small", "aria-live": "polite" });
    function apply() {
      var res = idx.rows.filter(function (r) {
        if (F.universe === "INDEX" && !(r.indexes && r.indexes.length && r.close >= 5)) return false;
        if (F.trend !== "ALL" && r.outlook !== F.trend) return false;
        if (F.structure !== "ALL" && r.structure !== F.structure) return false;
        if (F.near && !(r.distAtr !== null && r.distAtr !== undefined && r.distAtr <= 1 && r.status !== "INVALIDATED")) return false;
        if (F.clear && r.clarity !== "CLEAR") return false;
        if (F.elliott && !(r.elliottApplicable === "HIGH" && r.countQuality === "HIGH")) return false;
        return true;
      }).sort(function (x, y) { return Math.abs(y.agreement || 0) - Math.abs(x.agreement || 0); });
      count.textContent = res.length.toLocaleString("de-DE") + " Aktien" + (res.length > 48 ? " · die 48 mit dem klarsten Bild" : "");
      out.replaceChildren.apply(out, res.slice(0, 48).map(function (r) { return tile(r.t); }));
    }
    function toggle(label, key) { var b = el("button", { type: "button", class: "cb-chip-btn", "aria-pressed": "false", text: label }); b.addEventListener("click", function () { F[key] = !F[key]; b.setAttribute("aria-pressed", F[key] ? "true" : "false"); apply(); }); return b; }
    var filters = el("div", { class: "cb-filters" }, [
      el("label", { class: "cb-filter" }, [el("span", { text: "Trend" }), sel([["ALL", "alle"], ["BULLISH", "aufwärts"], ["BEARISH", "abwärts"], ["NEUTRAL", "seitwärts"], ["MIXED", "gemischt"]], function (v) { F.trend = v; apply(); })]),
      el("label", { class: "cb-filter" }, [el("span", { text: "Struktur" }), sel([["ALL", "alle"], ["UPTREND_ADVANCING", "Aufwärtstrend läuft"], ["CORRECTION_IN_UPTREND", "Rücksetzer im Aufwärtstrend"], ["RALLY_IN_DOWNTREND", "Erholung im Abwärtstrend"], ["DOWNTREND_ADVANCING", "Abwärtstrend läuft"], ["SIDEWAYS_RANGE", "Seitwärtsspanne"], ["NO_CLEAR_TREND", "kein klarer Trend"]], function (v) { F.structure = v; apply(); })]),
      el("label", { class: "cb-filter" }, [el("span", { text: "Universum" }), sel([["INDEX", "S&P 500, Nasdaq-100, Dow"], ["ALL", "alle Aktien"]], function (v) { F.universe = v; apply(); })]),
      el("div", { class: "cb-filter-toggles" }, [toggle("Nahe der Schlüsselzone", "near"), toggle("Klare Struktur", "clear"), toggle("Klare Elliott-Zählung (beschreibend)", "elliott")])
    ]);
    function sel(opts, on) { var s0 = el("select", { class: "cb-select" }, opts.map(function (o) { return el("option", { value: o[0], text: o[1] }); })); s0.addEventListener("change", function () { on(s0.value); }); return s0; }
    host.append(X.section("Eigene Auswahl", "Filter in Alltagssprache statt Indikatorwerten. Ein Filter ist kein Kaufsignal; für keine Lage ist ein Prognosevorteil belegt.", [filters, count, out], null, null, "auswahl"));
    apply();
  }

  /* Methodik visuell: annotiertes Chartbild, Ablauf in 6 Symbolen, 3 Elliott-Regeln als Bilder, Prüfung als zwei Balken. */
  function visualMethod(test) {
    var LI = "#c6f432", RE = "#ff5a5f";
    if (!document.getElementById("cbv-css")) { var st = document.createElement("style"); st.id = "cbv-css"; st.textContent =
      ".cbv{display:flex;flex-direction:column;gap:22px;margin:8px 0 18px}.cbv h3{margin:0 0 10px;font-size:17.5px;font-weight:900}" +
      ".cbv-chart{border-radius:18px;background:var(--vu-card,#1c1c1f);padding:10px}.cbv-chart svg{display:block;width:100%;height:auto}" +
      ".cbv-flow{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.cbv-step{display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 6px;border-radius:14px;background:var(--vu-card,#1c1c1f);text-align:center;font-size:13px;font-weight:800;line-height:1.2}" +
      ".cbv-step i{display:flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:12px;background:" + LI + ";color:#000;font-style:normal;font-weight:900}" +
      ".cbv-rules{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.cbv-rule{border-radius:14px;background:var(--vu-card,#1c1c1f);padding:8px;text-align:center;font-size:12.5px;font-weight:800;line-height:1.25}.cbv-rule svg{display:block;width:100%;height:56px;margin-bottom:6px}" +
      ".cbv-bars{border-radius:18px;background:var(--vu-card,#1c1c1f);padding:14px}.cbv-bar{display:grid;grid-template-columns:86px 1fr 48px;align-items:center;gap:8px;font-size:13.5px;font-weight:800}.cbv-bar+.cbv-bar{margin-top:10px}" +
      ".cbv-bar s{display:block;height:16px;border-radius:8px;background:rgba(128,128,128,.22);position:relative;text-decoration:none}.cbv-bar s b{position:absolute;inset:0 auto 0 0;border-radius:8px}" +
      ".cbv-tags{display:flex;flex-wrap:wrap;gap:8px}.cbv-tag{display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border-radius:999px;background:var(--vu-card,#1c1c1f);border:1px solid var(--vu-hair,#2a2a2e);font-size:13.5px;font-weight:800}.cbv-tag svg{color:#c6f432}" +
      ".cbv-verdict{margin-top:12px;font-size:14.5px;font-weight:900}.cbv-deep{margin-top:8px}.cbv-deep>summary{cursor:pointer;font-weight:800;padding:14px 0;list-style:none}.cbv-deep>summary::after{content:\" +\";opacity:.6}";
      document.head.appendChild(st); }
    function frag(h) { var t = document.createElement("template"); t.innerHTML = h; return t.content; }
    var chart = '<svg viewBox="0 0 340 170" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-label="Beispiel: Kurs, Zone, Ziel, Ungültig-Marke">' +
      '<rect x="0" y="24" width="340" height="16" fill="' + LI + '" opacity=".18"/><text x="6" y="36" font-size="11" font-weight="800" fill="' + LI + '">Ziel</text>' +
      '<rect x="0" y="104" width="340" height="18" fill="' + LI + '" opacity=".35"/><text x="6" y="117" font-size="11" font-weight="800" fill="currentColor">Zone laut Methode</text>' +
      '<path d="M0 146H340" stroke="' + RE + '" stroke-width="2" stroke-dasharray="6 5"/><text x="6" y="162" font-size="11" font-weight="800" fill="' + RE + '">Ungültig-Marke</text>' +
      '<path d="M70 130L110 84L140 100L190 50L220 112L270 70L330 30" stroke="currentColor" stroke-width="3"/><circle cx="220" cy="112" r="6" fill="' + LI + '"/></svg>';
    var steps = [["1", "Kurse"], ["2", "Hochs & Tiefs"], ["3", "7 Verfahren"], ["4", "Gewichten"], ["5", "Zonen"], ["6", "Szenario"]];
    var rule = function (path, ok, t) { return '<div class="cbv-rule"><svg viewBox="0 0 100 56" fill="none" stroke-linecap="round" stroke-linejoin="round">' + path + "</svg>" + t + "</div>"; };
    var rules = rule('<path d="M6 48L30 14L46 52" stroke="currentColor" stroke-width="3"/><path d="M4 48H96" stroke="' + RE + '" stroke-width="2" stroke-dasharray="4 4"/><path d="M60 22l14 14M74 22L60 36" stroke="' + RE + '" stroke-width="3"/>', 0, "2 nie unter Start") +
      rule('<rect x="8" y="30" width="18" height="20" rx="3" fill="currentColor" opacity=".5"/><rect x="40" y="6" width="18" height="44" rx="3" fill="' + LI + '"/><rect x="72" y="24" width="18" height="26" rx="3" fill="currentColor" opacity=".5"/>', 0, "3 nie die kürzeste") +
      rule('<path d="M4 50L30 20L44 34L70 6L82 28" stroke="currentColor" stroke-width="3"/><path d="M4 20H96" stroke="' + RE + '" stroke-width="2" stroke-dasharray="4 4"/>', 0, "4 nie im Gebiet von 1");
    var pctv = function (x) { return typeof x === "number" ? Math.round(x * 100) : null; };
    var m = pctv(test.t1HitRate), z = pctv(test.baselineRate), bars = "";
    if (m != null && z != null) {
      var bar = function (lab, v, c) { return '<div class="cbv-bar"><span>' + lab + '</span><s><b style="width:' + v + "%;background:" + c + '"></b></s><span>' + v + " %</span></div>"; };
      var edge = typeof test.liftCiLow === "number" && test.liftCiLow > 0;
      bars = '<section><h3>Ziel erreicht?</h3><div class="cbv-bars">' + bar("Methode", m, LI) + bar("Zufall", z, "currentColor") + '<p class="cbv-verdict">' + (edge ? "Kleiner Vorsprung" : "Kein messbarer Vorsprung") + "</p></div></section>";
    }
    var tags = [["welle", "Elliott-Wellen"], ["zone", "Zone laut Methode"], ["flagge", "Ziel"], ["stop", "Ungültig-Marke"], ["neu", "Täglich"], ["leute", "Alle US-Aktien"]];
    var tagHtml = '<div class="cbv-tags">' + tags.map(function (t) { return '<span class="cbv-tag">' + (global.VUInfo ? global.VUInfo.icon(t[0], 16) : "") + t[1] + "</span>"; }).join("") + "</div>";
    return el("div", { class: "cbv" }, [frag(tagHtml + '<section><h3>So sieht es aus</h3><div class="cbv-chart">' + chart + "</div></section>" +
      '<section><h3>Von Daten zum Bild</h3><div class="cbv-flow">' + steps.map(function (x) { return '<div class="cbv-step"><i>' + x[0] + "</i>" + x[1] + "</div>"; }).join("") + "</div></section>" +
      '<section><h3>Was du bekommst</h3>' + (global.VUInfo ? global.VUInfo.html("chartbild").replace(/<h3[^>]*>.*?<\/h3>/, "") : "") + "</section>")]);
  }

  // ================================================================ Methodik
  async function method(main, ctx, t, topicHead) {
    topicHead(main, t, "Wellen zählen, Zonen finden, Ziele zeigen.");
    var host = el("div", {}, [X.loading()]); main.append(host);
    var ev = await TI.getEvidenceSummary().catch(function () { return null; });
    var mev = TI.getMethodEvidence ? await TI.getMethodEvidence() : null;
    host.replaceChildren();
    function para(text) { return el("p", { class: "qx-small", text: text }); }
    /* Visuell zuerst (Owner 17.12.2026: in 3 Sekunden verstehen): Bild, Ablauf, Regeln, Prüfung; aller Text klappt darunter auf. */
    var stTop = ev && ev.studies && ev.studies.weekly, tTop = stTop && stTop.byPeriod && stTop.byPeriod.TEST || {};
    host.append(visualMethod(tTop));
    var deep = el("details", { class: "cbv-deep" }, [el("summary", { text: "Alle Details für Profis" })]);
    host = deep;   /* Owner 17.12.2026: Kunde braucht keine Herleitung – Detailtext wird nicht mehr angezeigt */
    host.append(el("div", { class: "qx-grid qx-grid-2" }, [
      X.card([el("h3", { class: "qx-h3", text: "Von den Daten zum Szenario" }), el("ol", { class: "cb-list" }, [
        el("li", { text: "Splitbereinigte Kurse, nur Daten bis zum Analysetag." }),
        el("li", { text: "Swings (Hochs/Tiefs) gelten erst, wenn sie bestätigt sind – mit dem Tag der Bestätigung, nie rückwirkend." }),
        el("li", { text: "Verfahren: Trend (Dow), Bewegungsstärke, Hochs und Tiefs, Wochenchart, Volumen, Chartformationen, Elliott-Wellen; Wyckoff und Fibonacci nur beschreibend bzw. als Konfluenz." }),
        el("li", { text: "Die Richtungen werden nach Evidenzgrad gewichtet; Widersprüche bleiben sichtbar (‚Gemischt‘)." }),
        el("li", { text: "Zonen entstehen dort, wo mehrere Verfahren auf denselben Preisbereich zeigen; die Ungültig-Linie ist eine Regel- oder Strukturgrenze." }),
        el("li", { text: "Texte werden aus diesen Daten formuliert – Sprache rechnet nicht." })])]),
      X.card([el("h3", { class: "qx-h3", text: "Elliott-Wellen: Regeln, nicht Bilder" }),
        para("Grundlage: Frost & Prechter, Elliott Wave Principle. Harte Regeln (z. B. Welle 2 nie unter den Ursprung von Welle 1, Welle 3 nie die kürzeste, Welle 4 nie im Gebiet von Welle 1) verwerfen eine Zählung. Definitionen trennen Musterklassen (Flat: B mindestens 90 % von A). Richtlinien (Fibonacci-Verhältnisse, Alternation, Kanal) ordnen nur die Rangfolge."),
        para("Muster: Impuls, Leading/Ending Diagonal, Zigzag, Flat, Dreieck, doppelte Korrekturen. Jede Welle wird auf der nächstfeineren Ebene geprüft (5 oder 3 Unterwellen) und mit dem höheren Grad abgeglichen. Alternativen werden immer gezeigt.")]),
      X.card([el("h3", { class: "qx-h3", text: "Strukturklarheit ist keine Wahrscheinlichkeit" }),
        para("‚Strukturklarheit‘ beschreibt, wie eindeutig und gleichgerichtet das Bild der Verfahren ist – nicht, wie wahrscheinlich eine Marke erreicht wird. Eine Wahrscheinlichkeit wird nur gezeigt, wenn eine Kalibrierung auf ungesehenen Jahren besteht. Das ist derzeit nicht der Fall – deshalb erscheinen keine Prozentwerte für die Zukunft, sondern historische Häufigkeiten mit Vergleich zum Zufall.")]),
      X.card([el("h3", { class: "qx-h3", text: "Wie geprüft wird" }),
        para("Jede historische Lage wird so berechnet, wie sie am damaligen Tag sichtbar war (keine Zukunftsdaten, Test mit ‚vergifteter‘ Zukunft). Einstieg frühestens am Folgetag, Ungültigkeit per Schlusskurs, Kosten 0,1 % je Seite, nur nicht überlappende Signale je Aktie. Vergleich: dieselben Abstände zu Marke und Grenze an zufälligen Tagen. Zeiträume: Entwicklung bis 2018, Prüfung ab 2019 nach dem Einfrieren der Regeln. Nach der Korrektur von Messfehlern wurde der Prüfzeitraum ein zweites Mal gerechnet, nach der vorab registrierten Elliott-Entscheidung (Gewicht 0) ein drittes Mal – jeweils ohne sonstige Regeländerung.")])
    ]));
    var st = ev && ev.studies && ev.studies.weekly;
    if (st) {
      var per = st.byPeriod || {}, test = per.TEST || {};
      var rows = [["Datenbasis", st.universe.symbolsWithEvents.toLocaleString("de-DE") + " Aktien, Wochencharts " + st.universe.dateRange[0].slice(0, 4) + "–" + st.universe.dateRange[1].slice(0, 4)],
        ["Ausgewertete Lagen (gesamt)", (st.overall.n || 0).toLocaleString("de-DE")],
        ["Marke 1 der Methode erreicht (Prüfzeitraum ab 2019)", pct(test.t1HitRate) + " (Zufall gleicher Abstände: " + pct(test.baselineRate) + ")"],
        ["Vorteil gegenüber Zufall (ab 2019)", isNum(test.lift) ? (test.lift * 100).toFixed(1).replace(".", ",") + " Prozentpunkte (95 %-Intervall " + (test.liftCiLow * 100).toFixed(1).replace(".", ",") + " bis " + (test.liftCiHigh * 100).toFixed(1).replace(".", ",") + ")" : "–"],
        ["Durchschnittliches Ergebnis je Lage nach Kosten", isNum(st.overall.meanReturn) ? (st.overall.meanReturn * 100).toFixed(1).replace(".", ",") + " %" : "–"],
        ["Kalibrierung bestanden", st.calibration.passed ? "ja" : "nein – deshalb keine Wahrscheinlichkeiten"]];
      var edgeText = isNum(test.liftCiLow) && test.liftCiLow > 0 ? "Ehrlich: Der Vorteil gegenüber dem Zufall ist klein. Das Chartbild ordnet ein – es ist kein Signalgeber."
        : "Ehrlich: Im Prüfzeitraum erreichen die Szenarien ihre Marke 1 nicht messbar häufiger als zufällig gewählte Tage mit denselben Abständen. Das Chartbild ordnet ein – es ist kein Signalgeber.";
      host.append(X.section("Was die eigene Prüfung zeigt", edgeText, [
        X.card([el("dl", { class: "qx-kv" }, [].concat.apply([], rows.map(function (x) { return [el("dt", { text: x[0] }), el("dd", { class: "num", text: x[1] })]; })))]),
        st.elliott ? X.card([el("h3", { class: "qx-h3", text: "Empirisches Elliott" }), el("ul", { class: "cb-list" }, Object.keys(st.elliott.bySetup).map(function (k) {
          var e = st.elliott.bySetup[k], name = { IMPULSE_W3_AFTER_W2: "Nach Welle 2: Welle 3 überschreitet Welle 1", IMPULSE_W5_AFTER_W4: "Nach Welle 4: Welle 5 überschreitet Welle 3", ZIGZAG_C_AFTER_B: "Zigzag nach B: Welle C überschreitet A", FLAT_C_AFTER_B: "Flat nach B: Welle C überschreitet A" }[k] || k;
          return el("li", { text: name + ": " + pct(e.confirmRate) + " (Zufall gleicher Abstände " + pct(e.baselineRate) + ", n = " + e.n.toLocaleString("de-DE") + ")" });
        })), para("Hohe Quoten entstehen aus der Geometrie (Marke nah, Grenze fern). Gegen den Zufall gemessen trafen die Lehrbuch-Erwartungen " + (Object.keys(st.elliott.bySetup).every(function (k) { return !(st.elliott.bySetup[k].lift > 0); }) ? "in keinem Setup häufiger ein – Elliott-Zählungen sind hier Beschreibung, keine Vorhersage." : "nur teilweise häufiger ein.")) ]) : null,
        ev.elliottValidation && ev.elliottValidation.confirmatory ? elliottValidationCard(ev.elliottValidation.confirmatory) : null,
        mev && mev.methods ? methodEvidenceCard(mev) : null,
        st.fibonacci ? X.card([el("h3", { class: "qx-h3", text: "Fibonacci-Niveaus" }), para("In " + st.fibonacci.n.toLocaleString("de-DE") + " bestätigten Gegenbewegungen endeten Rückläufe an 38,2 %, 50 % und 61,8 % nicht häufiger als knapp daneben (Verhältnis zum Nachbarbereich: " + Object.keys(st.fibonacci.levels).map(function (k) { return (k * 100).toFixed(1).replace(".", ",") + " % → " + String(st.fibonacci.levels[k].ratio).replace(".", ","); }).join(" · ") + "). Fibonacci zählt deshalb nur, wo mehrere Anker zusammenfallen.")]) : null
      ], null, null, "evidenz"));
    }
    host.append(el("div", { class: "qx-actions" }, [X.btn("Technische Lagen ansehen", X.routes.chartlagen(), "secondary"), X.btn("Alle Methodikdateien", "/quant/methodology/", "secondary")]));
  }

  /** Evidenz-Status je Methode (§59): aus den Studien abgeleitet (scripts/technical/derive-method-evidence.mjs). */
  function methodEvidenceCard(mev) {
    var NAME = { TREND: "Trend", MOMENTUM: "Bewegungsstärke", STRUCTURE: "Hochs und Tiefs", CONFLUENCE: "Einigkeit der Verfahren", PATTERN: "Chartformationen", ELLIOTT: "Elliott-Wellen", FIBONACCI: "Fibonacci", TIMING_EARLY: "Früher Einstieg im Rücklauf", WYCKOFF: "Wyckoff", VOLUME: "Volumen" };
    var ROLE = { CORE: "Kern", CONTEXT: "Kontext", EXPERIMENTAL: "experimentell", REMOVE: "entfernt" };
    return X.card([el("h3", { class: "qx-h3", text: "Was jede Methode leisten kann" }),
      el("div", { class: "cb-table-wrap", tabindex: "0", role: "region", "aria-label": "Tabelle, waagrecht scrollbar" }, [el("table", { class: "cb-table" }, [el("thead", {}, [el("tr", {}, [el("th", { text: "Methode" }), el("th", { text: "Evidenz" }), el("th", { text: "Rolle" }), el("th", { text: "In Worten" })])]),
        el("tbody", {}, Object.keys(mev.methods).map(function (k) { var m = mev.methods[k]; return el("tr", {}, [el("td", { text: NAME[k] || k }), el("td", {}, [el("span", { class: "cb-badge cb-badge-" + String(m.level).toLowerCase(), text: m.label })]), el("td", { text: (ROLE[m.role] || m.role) + (m.methodStatus ? " · " + m.methodStatus.label : "") }), el("td", { text: m.consumer })]); }))])]),
      el("p", { class: "cb-small cb-dim", text: "Bestätigt = vorab registrierter Test auf unabhängigen Daten bestanden · Gestützt (schwach) = statistisch messbar, aber nicht vorab registriert bestätigt und wirtschaftlich gering · Kein Vorteil belegt = geprüft, ohne belastbaren Effekt · Beschreibend = ohne Prognoseanspruch." })]);
  }

  /** Ergebnis der vorab registrierten Elliott-Validierung (Bestaetigungsstichprobe) — rein aus den Daten. */
  /* Anzeigenamen der vorab registrierten Hypothesen (PREREGISTRATION.md §3); der Bericht fuehrt sie in ASCII. */
  var HYP = {
    H1: "Elliott-Merkmale verbessern ein Modell ohne Elliott (Log-Loss, außerhalb der Stichprobe)",
    H2: "Gleicher Rücklauf: Mit Fortsetzungs-Lesart wird das Leg-Ende häufiger überschritten als ohne",
    H3: "Die besten 20 % nach Count Quality übertreffen das Basismodell",
    H4: "Mit dem höheren Grad konsistente Zählungen schlagen widersprüchliche",
    H5: "Elliott-Fortsetzungen bei hoher Volatilität schlagen die bei niedriger",
    H6: "Einstieg in der laufenden Gegenbewegung schlägt den Einstieg nach Bestätigung durch die Engine",
    H7: "Fibonacci-Konfluenz (mindestens zwei Niveaus) am Einstieg verbessert das Ergebnis"
  };
  function elliottValidationCard(v) {
    var H = v.hypotheses || {}, ks = Object.keys(H).sort();
    var any = ks.some(function (k) { return H[k].confirmed; });
    var pp = function (x) { return isNum(x) ? (x * 100 >= 0 ? "+" : "") + (x * 100).toFixed(1).replace(".", ",") : "–"; };
    return X.card([el("h3", { class: "qx-h3", text: "Elliott-Validierung (vorab registriert)" }),
      el("p", { class: "qx-small", text: (any ? "Mindestens eine vorab festgelegte Hypothese wurde auf unabhängigen Titeln bestätigt." : "Keine der vorab festgelegten Hypothesen wurde auf unabhängigen Titeln bestätigt.") + " Prüfung auf " + (v.issuers || 0).toLocaleString("de-DE") + " Emittenten, die bei der Entwicklung nicht angesehen wurden; " + (v.events || 0).toLocaleString("de-DE") + " Rückläufe." }),
      el("ul", { class: "cb-list" }, ks.map(function (k) { var h = H[k]; return el("li", { text: k + " · " + (HYP[k] || h.name) + ": " + (h.confirmed ? "bestätigt" : "nicht bestätigt") + " (Schätzer " + (k === "H1" ? String(h.est).replace(".", ",") : pp(h.est) + " Pp.") + ", 95 %-Intervall " + (k === "H1" ? String(h.lo).replace(".", ",") + " bis " + String(h.hi).replace(".", ",") : pp(h.lo) + " bis " + pp(h.hi)) + ")" }); })),
      el("p", { class: "cb-small cb-dim", text: "Elliott bleibt im Chartbild eine Sprache für Struktur und Szenarien. Ein Prognosevorteil wird nur behauptet, wenn er hier bestätigt ist." })]);
  }

  global.QXChartbild = { chartbild: chartbild, overview: overview, method: method, chartV3: chartV3 };
})(typeof window !== "undefined" ? window : globalThis);
