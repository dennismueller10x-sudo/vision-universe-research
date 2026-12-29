/* =========================================================================
   VISION UNIVERSE QUANT — app/page-stock.js              Die Aktienanalyse

   Owner-Mockup "Quant – Optimiertes UI Konzept" (23.10.2026), auf VU3
   (docs/design/VU3_UI_SYSTEM.md): Ergebnis zuerst, Details auf Klick.
   Sechs kompakte Bereiche derselben Seite:

     1 Ueberblick   VUStockNavigator.head (Kurs, Analysewelten), der eine
                    Kurschart, Quant-Ergebnis mit drei Kennzahlen
     2 einordnung   Die Quant-Eigenschaften bis zu den Rohdaten
     3 dafuer       Staerken & Risiken
     4 veraenderung Aktuelle Veraenderungen (Filter) und Radar-Ereignisse
     5 setup        Setup & Strategie (mit strategie und technik)
     6 historie     Historischer Vergleich (Ueberblick, A/B/C dahinter)
     danach zahlen, Unternehmen (zugeklappt), grenzen (Was fehlt,
     Daten & Methodik). Mobil werden 2-6 nebeneinander gewischt (deck).

   Jede Aussage kommt aus dem View Model (app/view-model.js), das nur
   veroeffentlichte Vertraege liest. Wo Daten fehlen, steht warum - mit
   Zahl, wo es eine gibt. Die qx-Klassen sind Anker fuer Tests, keine
   Gestaltung.
   ========================================================================= */
(function (global) {
  "use strict";
  var X = global.QX, el = X.el, VM = global.VUQuantViewModel;

  /* Discovers Signalfarben fuer die Faktor-Chips im Kopf. */
  var SIG = { good: "strength", neutral: "quality", bad: "breakout", unknown: "muted" };

  function foot(text) { return el("p", { class: "dx-kapitel-fuss", text: text }); }
  /* Ein Abschnitt als Karte (qv2-card) bzw. als Teil einer Karte (qv2-sub). */
  function card(node) { node.classList.add("qv2-card"); return node; }
  function sub(node) { node.classList.add("qv2-sub"); return node; }

  /* UI-Konzept 23.10.2026 (Owner-Mockup "Quant – Optimiertes UI Konzept"): Symbole als Linienzeichnung, Farbe nur
     zusaetzlich zur Stufe in Worten und Zeichen. */
  var ICO = {
    quality: "M12 3l8 3v6c0 4.6-3.4 7.9-8 9-4.6-1.1-8-4.4-8-9V6z M9 12l2 2 4-4",
    growth: "M3 17l6-6 4 4 8-8 M15 7h6v6",
    momentum: "M13 2L4 14h7l-1 8 9-12h-7z",
    value: "M3 12V3h9l9 9-9 9z M7.5 7.5h.01",
    profitability: "M12 2v20 M17 6H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6",
    revisions: "M4 19h16 M7 15v-4 M12 15V7 M17 15v-6",
    risk: "M12 3l10 18H2z M12 10v5 M12 18h.01",
    up: "M12 19V5 M5 12l7-7 7 7", down: "M12 5v14 M19 12l-7 7-7-7", flat: "M5 12h14",
    check: "M5 12.5l4.5 4.5L19 7", clock: "M12 7v5l3 2 M12 3a9 9 0 100 18 9 9 0 000-18z",
    info: "M12 11v6 M12 7h.01 M12 3a9 9 0 100 18 9 9 0 000-18z", alert: "M12 8v5 M12 16.5h.01 M12 3a9 9 0 100 18 9 9 0 000-18z"
  };
  function ico(id, cls) {
    var ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); if (cls) svg.setAttribute("class", cls);
    String(ICO[id] || ICO.info).split(" M").forEach(function (d, i) { var p = document.createElementNS(ns, "path"); p.setAttribute("d", (i ? "M" : "") + d); svg.append(p); });
    return svg;
  }
  function factorIcon(id, tone) { return el("span", { class: "qv2-ico tone-" + (tone || "unknown"), "aria-hidden": "true" }, [ico(id)]); }

  /* VU3: Erklaertext hinter einer Aufklappzeile (vu-more) statt sichtbar. */
  function moreText(title, text) {
    return el("details", { class: "vu-more qv-more" }, [el("summary", { text: title }), el("div", { class: "vu-more-body qv-more-body" }, [el("p", { text: text })])]);
  }

  /* ------------------------------------------------ 01 Faktor-Karte
     Eine Karte in Discovers Zahlen-Raster (dx-zahlen-karte). Antippen
     klappt sie ueber die ganze Breite auf: Komponenten, Rohwerte,
     Gewichte, Stufe, Referenz, Stichtag, Methodik. */
  /* Stufenzeichen: stark / Mittelfeld / schwach / nicht bewertbar. */
  var TONE_GLYPH = { good: "▲", neutral: "◆", bad: "▼", unknown: "–" };
  function glyphPill(pill, tone) { pill.prepend(el("i", { class: "qx-glyph", "aria-hidden": "true", text: TONE_GLYPH[tone] || "–" })); return pill; }
  /* Redesign 2027 (Q07): jede Eigenschaft als Alltagsfrage, Fachname und Rang darunter. */
  var ASK = { growth: "Ist die Firma gewachsen?", profitability: "Verdient sie gut?", risk: "Wie ruhig ist der Kurs für die Branche?", momentum: "Lief der Kurs gut?", value: "Wie ist der Preis im Branchenvergleich?", quality: "Sind Bilanz und Gewinn solide?", revisions: "Heben Analysten Schätzungen an?" };
  function rankText(f) {
    if (f.state !== "AVAILABLE" || typeof f.position !== "number") return f.name;
    var p = Math.round(f.position);
    return f.name + " · " + (p >= 99 ? "unter den besten 1 %" : "besser als " + p + " % der Aktien");
  }
  function factorCard(f, ticker) {
    var d = el("details", { class: "qx-factor dx-zahlen-karte tone-" + f.tone, id: "faktor-" + f.id, dataset: { factor: f.id } });
    var available = f.state === "AVAILABLE";
    /* Visual First (VU3): Name und Wert in einer Zeile, Stufe mit Zeichen (Bedeutung nie nur ueber Farbe),
       Balken, Position im Markt mit Feldgroesse. Der Begruendungssatz steht in den Details; fehlt die
       Bewertung, bleibt der Grund sichtbar. */
    /* VU3: eine flache Zeile - Name, Stufe mit Zeichen, Wert. Der Balken 0-100 steht oben in der Einordnung
       (factorBars); hier oeffnet die Zeile die Belege bis zu den Rohdaten. */
    /* UI-Konzept 23.10.2026: Symbol, Name mit Stufe, Balken 0-100 und Wert in einer Zeile; der Pfeil sagt "mehr". */
    d.append(el("summary", { class: "qx-frow" }, [
      factorIcon(f.id, available ? f.tone : "unknown"),
      el("span", { class: "qx-fr-name" }, [el("span", { class: "qx-fr-label", text: ASK[f.id] || f.name }), el("small", { class: "qx-fr-rank", text: rankText(f) }),
        glyphPill(X.pill(available ? (f.word || f.label) : "Nicht bewertbar", f.tone), available ? f.tone : "unknown")]),
      el("b", { class: "qx-fr-value num", text: available ? String(Math.round(f.score)) : "–" }),
      available ? el("span", { class: "vu-bar qv2-fbar", "aria-hidden": "true", style: "--v:" + Math.max(2, Math.min(100, f.score)).toFixed(0) }, [el("i")])
        : el("span", { class: "qx-fr-sub", text: f.missingText }),
      el("i", { class: "qv2-chev", "aria-hidden": "true" })
    ]));
    var body = el("div", { class: "qx-factor-body" }, [available && f.why ? el("p", { class: "dx-zahlen-satz qx-fr-why", text: f.why }) : null]);
    d.append(body);
    var built = false;
    d.addEventListener("toggle", function () {
      if (!d.open || built) return; built = true;
      body.append(el("p", { class: "dx-bewertung-erklaerung" }, [el("b", { text: f.question + " " }), document.createTextNode(f.measures + (f.notMeasures ? " " + f.notMeasures : ""))]));
      if (available) {
        body.append(el("div", { class: "dx-firma" }, [
          el("div", {}, [el("span", { text: "Einordnung" }), el("b", { text: f.label })]),
          f.rankText ? el("div", {}, [el("span", { text: "Position im Markt" }), el("b", { text: f.rankText.replace(/\.$/, "") })]) : null,
          el("div", {}, [el("span", { text: "Datenabdeckung" }), el("b", { text: f.coverageText || "–" })]),
          f.confidence ? el("div", {}, [el("span", { text: "Belastbarkeit" }), el("b", { text: f.confidence })]) : null
        ]));
      }
      if (f.components.length) {
        body.append(el("h3", { class: "qx-sub", text: "Woraus der Wert besteht" }));
        f.components.forEach(function (c) {
          var ok = c.state === "AVAILABLE";
          body.append(el("div", { class: "dx-bewertung-zeile qx-comp" + (ok ? "" : " is-missing"), dataset: { component: c.id } }, [
            el("span", { class: "dx-bewertung-name", text: c.label }),
            el("span", { class: "dx-bewertung-balken", "aria-hidden": "true" }, [ok ? el("i", { style: "width:" + Math.max(2, Math.min(100, c.score)).toFixed(1) + "%" }) : null]),
            el("b", { class: "num", text: ok ? (c.value || "–") : "fehlt" }),
            el("small", { text: ok ? "Punkte " + c.scoreText + " · Gewicht " + (c.weightText || "–") + " · " + (c.direction || "") +
              (c.peer ? " · " + c.peer.level + (c.peer.size ? " (" + c.peer.size + " Unternehmen)" : "") : "") + (c.window ? " · Zeitraum: " + c.window : "")
              : c.missing + " Gewicht " + (c.weightText || "–") + " – der Faktor wird aus den übrigen Kennzahlen gebildet." })
          ]));
        });
      }
      /* NVDA-Audit: wer "schwach" liest, soll hier lesen, was der Faktor
         NICHT misst - dort, wo die Frage entsteht. */
      if (f.id === "quality" && available && f.tone === "bad") {
        body.append(el("p", { class: "dx-bewertung-lesart", text: "Wichtig: Dieser Faktor bewertet Bilanz und die Deckung der Gewinne durch Zahlungsfluss – nicht, wie profitabel oder erfolgreich das Geschäft ist. Ein Unternehmen kann hier schwach und in der Profitabilität sehr stark sein." }));
      }
      body.append(X.more("Rohdaten und Berechnung", function () {
        var kids = [el("p", { class: "qx-small", text: f.reference }),
          el("p", { class: "qx-small", text: "Jede Kennzahl wird im Vergleich eingeordnet (Rangplatz 0–100, extreme Werte an den Rändern gekappt), der Faktorwert ist das gewichtete Mittel der vorhandenen Kennzahlen. Fehlende Kennzahlen werden nicht ersetzt; ihr Gewicht fällt heraus." })];
        f.components.forEach(function (c) {
          kids.push(el("pre", { class: "qx-code", text: c.label + "\n  Formel: " + (c.input || "–") + "\n  Rohwert: " + (c.value || "–") +
            "\n  Punkte: " + (c.score === null ? "–" : c.score) + (c.peer ? " (Vergleichsgruppe " + c.peer.percentile + ", Gesamtmarkt " + c.universePercentile + ")" : "") +
            "\n  Gewicht: " + (c.weightText || "–") + (c.note ? "\n  Hinweis: " + c.note : "") + (c.reason ? "\n  Status: fehlt" : "") }));
        });
        kids.push(el("p", { class: "dx-kapitel-fuss dx-kapitel-fuss--link" }, [X.link("Methodik dieses Faktors", X.routes.method("faktoren") + "?faktor=" + f.id)]));
        return kids;
      }));
    });
    return d;
  }

  /* Bedingungen als Liste in Discovers Waage-Form (Marke + Satz + Beleg). */
  function conditions(list, emptyText) {
    if (!list || !list.length) return el("p", { class: "qx-small", text: emptyText });
    return el("ul", { class: "qx-conds" }, list.map(function (c) {
      var tone = c.state === "MET" ? "good" : c.state === "NOT_MET" ? "bad" : "unknown";
      return el("li", { class: "tone-" + tone }, [
        el("i", { class: "dx-waage-marke", "aria-hidden": "true", text: c.state === "MET" ? "✓" : c.state === "NOT_MET" ? "✗" : "–" }),
        el("div", {}, [el("b", { text: c.label + (c.state === "OPEN" ? " – nicht messbar" : "") }),
          el("span", { text: ([c.demand, c.value || c.value2].filter(function (x) { return x && typeof x === "string"; }).join(" · ") || c.text || "") + (c.state === "OPEN" ? " · zählt weder als erfüllt noch als verletzt" : "") })])
      ]);
    }));
  }

  /* Visual First (VU3): Regel-Checkliste. Oben die Zaehlung mit Zeichen (✓ erfuellt, ✗ nicht erfuellt, – nicht messbar) und
     ein Feld je Bedingung, darunter "Bedingungen ansehen" mit der bisherigen Liste (verlangt · aktuell). Ohne Bedingungen: der Satz. */
  function condCheck(list, emptyText, detail) {
    if (!list || !list.length) return conditions(list, emptyText);
    var n = { MET: 0, NOT_MET: 0, OPEN: 0 };
    list.forEach(function (c) { n[c.state === "MET" ? "MET" : c.state === "NOT_MET" ? "NOT_MET" : "OPEN"]++; });
    var WORD = { MET: ["✓", "erfüllt", "good"], NOT_MET: ["✗", "nicht erfüllt", "bad"], OPEN: ["–", "nicht messbar", "unknown"] };
    return el("div", { class: "q-check" }, [
      el("p", { class: "q-check-count" }, [el("b", { class: "num", text: n.MET + " von " + list.length }), el("span", { text: " erfüllt" })].concat(
        ["NOT_MET", "OPEN"].filter(function (k) { return n[k]; }).map(function (k) { return el("span", { class: "q-check-more tone-" + WORD[k][2], text: " · " + WORD[k][0] + " " + n[k] + " " + WORD[k][1] }); }))),
      el("ol", { class: "q-check-cells", "aria-hidden": "true" }, list.map(function (c) {
        var k = c.state === "MET" ? "MET" : c.state === "NOT_MET" ? "NOT_MET" : "OPEN";
        return el("li", { class: "tone-" + WORD[k][2], title: c.label + ": " + WORD[k][1], text: WORD[k][0] });
      })),
      el("details", { class: "q-check-details" }, [el("summary", { text: "Bedingungen ansehen" }), detail || conditions(list, emptyText)])]);
  }

  /* ------------------------------------------------ Die Einordnung
     Die Antwort auf "Wie steht die Aktie da?" in Discovers Form ("Der
     Blick auf die Aktie"): ein Satz, die sieben Eigenschaften als Chips,
     die Kursstaerke auf der Zeitachse - und darunter die Waage (spricht
     dafuer / dagegen). Sie steht direkt hinter dem einen Chart, wie in
     Discover; gemessen wird ihre Lage (M40) im Production-Smoke. */
  /* UI-Konzept 23.10.2026 - Ansicht 1 "Ueberblick & Ergebnis": das Quant-Ergebnis als getoente Karte (Satz der
     Engine, Zaehlung), drei Kennzahlen und der Weg in die Analyse. Die sieben Balken stehen jetzt im Abschnitt
     "Die Quant-Eigenschaften"; Setup, Veraenderungen und Anlagestil stehen in ihren Abschnitten - keine
     Doppelnennung. Keine neue Zahl: jede Kennzahl ist ein Faktorwert mit Beleg weiter unten. */
  var STRIP_WORD = { good: "stark", neutral: "Mittelfeld", bad: "schwach", unknown: "nicht bewertbar" };
  /* Die drei Kennzahlen: staerkste und schwaechste gemessene Eigenschaft, dazu das Risiko (sonst die
     zweitstaerkste) - der schnellste Blick auf das, was traegt und was bremst. */
  function keyFactors(vm) {
    var rated = vm.factors.filter(function (f) { return f.state === "AVAILABLE"; });
    if (!rated.length) return [];
    var bySc = rated.slice().sort(function (a, b) { return b.score - a.score; });
    var pick = [bySc[0]];
    if (bySc.length > 1) pick.push(bySc[bySc.length - 1]);
    var risk = rated.filter(function (f) { return f.id === "risk"; })[0];
    var third = risk && pick.indexOf(risk) < 0 ? risk : bySc.filter(function (f) { return pick.indexOf(f) < 0; })[0];
    if (third) pick.push(third);
    return vm.factors.filter(function (f) { return pick.indexOf(f) >= 0; });
  }
  /* Redesign 2027 (Q07): Kacheln mit Alltagswort statt Fachname. */
  var KEY_SHORT = { profitability: "Verdient gut", risk: "Ruhig für die Branche", quality: "Solide Bilanz & Gewinne", growth: "Ist gewachsen", momentum: "Kurs lief gut", value: "Preis im Branchenvergleich", revisions: "Schätzungen" };
  function capitalWord(w) { return w ? w.charAt(0).toUpperCase() + w.slice(1) : w; }
  /* Profil groß (VUUI.profileFull): „Das Profil von {Name}“, Rang-Hinweis, Legende der Stufen. */
  /* Gesamtwert (vu-profile-mean-1.0.0): klein unter den Einzelwerten, kein Hero. Ehrlicher Satz zur Rückwärtsprüfung. */
  /* Klickentwurf Modul-Aktienseiten (Owner 17.11.2026, #modul-quant): Abschnittskopf „Titel … rechts grau“ wie im Entwurf. */
  function shead(title, right, id) {
    return el("div", { class: "qk-sh", id: id || null }, [el("h2", { text: title }), right ? (right.nodeType ? right : el("span", { text: right })) : null]);
  }
  /* Stufe je Eigenschaft – EINE Quelle für Profil, Liste, Sätze und Zähler (Owner 30.11.2026): die Stufe der Engine
     (quant/engines/factor-evidence.js BANDS, factor-band-2.0.0; im View-Model f.band/f.tone), gezählt aus dem RANG des Werts unter
     den bewerteten Aktien derselben Eigenschaft – die Skala der Methodik-Seite (25 · 45 · 75 · 90). Bis dahin lagen im Profil
     dieselben Grenzen auf dem Profilwert selbst: „74 Mittel“ im Profil stand neben „stark“ in der Liste. Die Werte sind je
     Eigenschaft anders verteilt; eine Stufe aus dem Wert wäre eine zweite Skala. Ohne Rang (zu wenige Vergleichswerte) gibt es
     keine Stufe. Zeichen: ▲ stark, ● Mittelfeld, ▼ schwach, ○ ohne Stufe. */
  function stageKind(f) { return !f || f.state !== "AVAILABLE" ? "none" : f.tone === "good" ? "strong" : f.tone === "bad" ? "weak" : f.tone === "neutral" ? "mid" : "none"; }
  function stageMark(f) { var k = stageKind(f); return k === "strong" ? "▲" : k === "weak" ? "▼" : k === "mid" ? "●" : "○"; }
  function stageTone(f) { var k = stageKind(f); return k === "strong" ? "hi" : k === "weak" ? "lo" : "mid"; }
  /* Das Wort der Stufe (Sehr schwach … Sehr stark) kommt aus VUUI.PROFILE.stage, gelesen an der unteren Grenze der Engine-Stufe. */
  function stageWord(f) { var U = global.VUUI; return f && f.band && typeof VM.BAND_MIN[f.band] === "number" ? U.PROFILE.stage(VM.BAND_MIN[f.band]) : "Ohne Stufe"; }
  function stageRule() { return "höher als " + VM.BAND_MIN.STRONG + " % der bewerteten Aktien bei dieser Eigenschaft, schwach: unter " + VM.BAND_MIN.NEUTRAL + " %"; }
  /* Gesamtwert (vu-profile-mean-1.0.0) als eigene Karte mit Ring wie im Entwurf; der ehrliche Satz zur Rückwärtsprüfung steht darunter. */
  function profileMeanBlock(vm, perFactor) {
    var U = global.VUUI, m = vm.profileMean, w = vm.weighted;
    if (!m && !w) return "";
    /* Quant Score (vu-quant-score-1.0.0, Owner 19.12.2026) wie in der Rangliste; ohne Quant Score der Gesamtwert (Durchschnitt). */
    var label = w ? "Quant Score" : "Gesamtwert (Durchschnitt)", x = w ? { score: w.value, place: w.place, of: w.of } : m;
    var score = Math.round(x.score), place = x.place && x.of;
    /* Erklärung nur im Hilfe-Knopf (Owner 19.12.2026: kein Fließtext unter der Kachel). */
    var text = w
      ? "Der Quant Score ist der gewichtete Durchschnitt der Profilwerte (0–100). Am stärksten zählen „Kurs lief gut“ und „Verdient gut“." + (place ? " Der Platz zählt die " + x.of.toLocaleString("de-DE") + (vm.rankHref ? " europäischen" : " US-") + (vm.rankHref ? " Aktien" : "Aktien") + " mit Quant Score, dieselbe Reihenfolge wie in der Rangliste dieser Region." : "") + " Rückwärts geprüft: Aktien mit hohem Quant Score lagen früher nicht über dem S&P 500 – er beschreibt das Profil, er sagt nichts über künftige Kurse. Keine Anlageempfehlung."
      : "Durchschnitt der Profilwerte" + (place ? ", Platz unter den " + m.of.toLocaleString("de-DE") + " Aktien mit genug gemessenen Eigenschaften für einen Durchschnitt" + (perFactor ? " (der Rang je Eigenschaft im Profil zählt dagegen jede Aktie mit diesem einen Wert, bis zu " + perFactor.toLocaleString("de-DE") + ")" : "") : "") + ". Für einen Quant Score fehlen dieser Aktie zu viele Bereiche. Rückwärts geprüft: Aktien mit hohem Gesamtwert lagen früher nicht besser als der Markt – er beschreibt das Profil, er sagt nichts über künftige Kurse.";
    var help = U.q && U.bindHelp ? U.q(text, w ? "Was der Quant Score sagt" : "Was der Gesamtwert sagt") : "";
    return '<div class="qk-mean" data-profile-mean><div class="qk-mean-tile">' + U.ring(score, { size: 86, stroke: 10, label: w ? "Quant Score" : "Gesamtwert", text: String(score) }) +
      '<div class="qk-mean-t"><span class="vu-ltag">' + label + "</span>" +
      (place ? '<a class="qk-mean-place" href="' + U.esc(vm.rankHref || "#/aktien/rangliste?region=usa") + '"><b class="vu-num">Platz ' + x.place.toLocaleString("de-DE") + '</b><span>von ' + x.of.toLocaleString("de-DE") + "</span></a>" : '<b class="vu-num qk-mean-place">' + U.esc(String(score)) + "</b>") + "</div>" +
      (help ? '<span class="qk-mean-q">' + help + "</span>" : "") + "</div>" + (help ? "" : '<p class="qk-mean-note">' + U.esc(text) + "</p>") + "</div>";
  }
  /* Das Profil (Entwurf): Netz und Balken nebeneinander (Balken nach Wert absteigend), darunter die Stufen als Pillen und die Erklärung. */
  /* Profil-Hilfetext: als Hilfe-Knopf (Text steht nur im Knopf, bis er geöffnet wird); ohne Sheet-Unterstützung wie bisher sichtbar. */
  function profileHelp(U, industry) {
    var text = "Jede Zahl vergleicht vor allem mit Firmen derselben Branche" + (industry ? " (" + industry + ", 70 %)" : " (70 %)") + " und dem Gesamtmarkt (30 %). 0 bis 100, höher heißt besser als die Vergleichsfirmen. Die Stufe zählt den Rang, nicht den Wert selbst: ▲ stark = höher als " + VM.BAND_MIN.STRONG + " % der bewerteten Aktien bei dieser Eigenschaft · ● Mittelfeld · ▼ schwach = unter " + VM.BAND_MIN.NEUTRAL + " %. Die Werte sind je Eigenschaft anders verteilt; derselbe Wert kann deshalb bei einer Eigenschaft stark und bei einer anderen Mittelfeld sein.";
    if (!(U.q && U.bindHelp)) return U.help(text);
    return '<span class="qv3-profile-help-l">Profil lesen</span>' + U.q(text, "Wie das Profil gelesen wird");
  }
  /* Ladezeit (Owner-Freigabe 29.12.2026, docs/quality/ui-protection-revisions/profil-frueh-quant-app-page-stock-js.json): Die
     Profil-Karte steht, sobald die Faktordaten der Aktie geladen sind, statt auf Kursdaten, Signale, Muster und Fälle zu warten.
     Dieselbe Karte (profileCard) aus denselben Faktordaten: VM.stock liest für Profil, Stufen und Quant Score nur die Faktoren
     (und die Universumsverteilung, wenn ein älterer Shard keinen Nenner trägt - dann bleibt es beim bisherigen Weg). Sie ersetzt den
     Platzhalter des Frühstarts (stock-boot.js, .qx-boot-profile); die vollständige Seite zeichnet sie danach unverändert neu.
     Europa (Regionszusatz, eigene Rangliste) bleibt beim bisherigen Weg. */
  function earlyProfile(early, api, ticker, cssReady) {
    var rec = early.record;
    if (!rec || !rec.profile || !early.article) return;
    Promise.all([api.getFactorEvidence(ticker), cssReady]).then(function (r) {
      var fx = r[0];
      if (!r[1] || !fx || fx.state !== "AVAILABLE" || !Array.isArray(fx.factors)) return;
      if (fx.factors.some(function (f) { return f.state === "AVAILABLE" && typeof f.position === "number" && isFinite(f.position) && !(typeof f.positionUniverse === "number" && isFinite(f.positionUniverse)); })) return;
      var vm = VM.stock({ ticker: ticker, factors: fx });
      if (vm.factorState !== "AVAILABLE" || !vm.overall || vm.overall.rated < 3) return;
      var slot = early.article.querySelector(".qx-boot-profile");
      if (!slot || !slot.isConnected || !slot.parentNode) return;
      slot.parentNode.replaceWith(profileCard(vm, ticker, rec.name || null, rec.industry || null));
    }).catch(function () { /* der bisherige Weg zeichnet die Karte */ });
  }
  function profileCard(vm, ticker, displayName, industry) {
    var U = global.VUUI, rated = vm.factors.filter(function (f) { return f.state === "AVAILABLE"; });
    var total = Math.max.apply(null, [0].concat(rated.map(function (f) { return f.rank && f.rank.total; }).filter(function (n) { return typeof n === "number"; }))) || null;
    var why = {}, by = {}; vm.factors.forEach(function (f) { by[f.id] = f; if (f.state !== "AVAILABLE") why[f.id] = f.missingText || ""; });
    var values = VM.profileValues(vm.factors), keys = U.PROFILE.keys.filter(U.PROFILE.open);
    var val = function (k) { var v = values[k]; return typeof v === "number" && isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : null; };
    var sorted = keys.slice().sort(function (a, b) { var x = val(a), y = val(b); return (y == null ? -1 : y) - (x == null ? -1 : x); });
    var name = String(displayName || ticker).replace(/,?\s+(Inc\.?|Corp(oration)?\.?|Ltd\.?|plc|Co\.?)$/i, "");
    var card = el("div", { class: "qv3-profile qk-profile" });
    card.innerHTML = '<div class="qk-sh qv3-profile-h"><h2>Das Profil</h2><span>0–100' + (total ? " · Stufe nach Rang unter bis zu " + total.toLocaleString("de-DE") : "") + (vm.regionNote ? " · " + U.esc(vm.regionNote) : "") + "</span></div>" +
      '<div class="qk-tile qk-prof"><div class="qk-prof-top">' +
      U.radar(keys.map(val), { size: 150, names: keys.map(function (k) { return U.PROFILE.label[k]; }), label: "Das Profil von " + name }) +
      '<div class="qk-pbars" role="list">' + sorted.map(function (k) {
        var v = val(k);
        return '<div class="qk-pbar' + (v == null ? " is-na" : "") + '" role="listitem" data-key="' + k + '"' + (v == null && why[k] ? ' title="' + U.esc(why[k]) + '"' : "") + '><span class="qk-pbar-l"><span>' + U.esc(U.PROFILE.label[k]) + '</span><b class="vu-num">' + (v == null ? "–" : v) + '</b></span><span class="qk-bar' + (v != null && stageKind(by[k]) === "strong" ? " is-hi" : "") + '" aria-hidden="true"><i style="width:' + (v == null ? 0 : v) + '%"></i></span>' +
          '<span class="vu-visually-hidden"> ' + U.esc(v == null ? U.PROFILE.stage(null) : stageWord(by[k])) + "</span></div>";
      }).join("") + "</div></div>" +
      '<div class="qk-pills" aria-label="Stufen">' + sorted.filter(function (k) { return val(k) != null; }).map(function (k) {
        var v = val(k);
        return '<span class="qk-pill qk-pill--' + stageTone(by[k]) + '" data-stage="' + stageKind(by[k]) + '" title="' + U.esc(stageWord(by[k])) + '"><span aria-hidden="true">' + stageMark(by[k]) + "</span> " + U.esc(U.PROFILE.label[k]) + "</span>";
      }).join("") + "</div>" +
      '<div class="qv3-profile-help">' + profileHelp(U, industry) + "</div></div>" + profileMeanBlock(vm, total);
    /* Der Hilfetext ist zugeklappt (Owner 28.11.2026, Ladezeit Quant): erst der Hilfe-Knopf öffnet ihn im gemeinsamen Sheet. */
    if (U.q && U.bindHelp) U.bindHelp(card);
    return card;
  }
  /* Stärken und Schwächen (Entwurf): eine Karte, Zahl groß links, „Eigenschaft: Wort“ und die Rohwerte darunter; Mittelfeld als
     Pillen. Dieselben Punkte wie Kapitel 2 (balanceSection, dort mit „Aber“-Sätzen und Weg zur Eigenschaft) – keine neue Zahl. */
  function strengthsCard(vm) {
    var U = global.VUUI, pc = vm.proCon;
    if (!U || !pc || vm.factorState !== "AVAILABLE" || vm.overall.rated < 3) return null;
    var lab = function (i) { return (U.PROFILE.label[i.factorId] || String(i.title).replace(/: [^:]+$/, "")) + (/: /.test(i.title) ? ": " + String(i.title).split(": ").pop() : ""); };
    var row = function (i, hi) {
      return el("a", { class: "qk-sw-row", href: "#faktor-" + i.factorId }, [el("b", { class: "vu-num qk-sw-n" + (hi ? " is-hi" : ""), text: String(Math.round(i.score)) }),
        el("span", { class: "qk-sw-t" }, [el("b", { text: lab(i) }), i.text ? el("small", { text: i.text }) : null])]);
    };
    var pro = pc.pro.slice().sort(function (a, b) { return b.score - a.score; }), con = pc.con.slice().sort(function (a, b) { return a.score - b.score; });
    var mid = pc.middle.slice().sort(function (a, b) { return a.score - b.score; });
    var tile = el("div", { class: "qk-tile qk-sw" }, [
      el("p", { class: "vu-ltag qk-lime", text: "Stärken laut Kennzahlen" }), pro.length ? el("div", {}, pro.map(function (i) { return row(i, true); })) : el("p", { class: "qk-sw-none", text: "Keine der gemessenen Eigenschaften ist stark." }),
      el("p", { class: "vu-ltag", text: "Schwächen laut Kennzahlen" }), con.length ? el("div", {}, con.map(function (i) { return row(i, false); })) : el("p", { class: "qk-sw-none", text: "Keine der gemessenen Eigenschaften ist schwach." }),
      mid.length ? el("p", { class: "vu-ltag", text: "Im Mittelfeld" }) : null,
      mid.length ? el("div", { class: "qk-pills" }, mid.map(function (i) { return el("span", { class: "qk-pill qk-pill--mid", text: (U.PROFILE.label[i.factorId] || i.title) + " · " + Math.round(i.score) }); })) : null,
      el("p", { class: "qk-sw-foot", text: "Stark heißt hier: " + stageRule() + " (Rang, nicht der Wert selbst)." })]);
    return el("section", { class: "qk-block qk-sw-block", "aria-label": "Stärken und Schwächen" }, [shead("Stärken und Schwächen", pro.length + " · " + con.length + " · " + mid.length), tile]);
  }
  function keyTiles(vm) {
    var list = keyFactors(vm);
    return list.length ? el("ul", { class: "qv2-keys", "aria-label": "Wichtigste Kennzahlen, Wert 0 bis 100" }, list.map(function (f) {
      var description = "qv2-key-description-" + f.id;
      return el("li", { class: "tone-" + f.tone }, [el("a", { href: "#faktor-" + f.id, "aria-describedby": description }, [
        el("span", { class: "qv2-key-n", text: KEY_SHORT[f.id] || f.name }),
        el("b", { class: "qv2-key-v num", text: String(Math.round(f.score)) }),
        el("small", { class: "qv2-key-w qx-pill " + (f.tone === "good" ? "up" : f.tone === "bad" ? "down" : "warm"), text: TONE_GLYPH[f.tone] + " " + capitalWord(f.word || STRIP_WORD[f.tone]) })]),
        el("span", { class: "qx-sr", id: description, text: f.name + ". Skala von 0 bis 100." })]);
    })) : null;
  }
  function verdictCard(vm, factorsReason, missingNote, earlyQuestion, ticker, displayName, industry) {
    var o = vm.overall;
    /* qx-verdict-card nur, wo es eine Aussage gibt - ein ETF oder ein Titel
       ohne Faktorzeile traegt keine. */
    var node = el("section", { class: "qx-glance qv-glance qv2-glance" + (vm.factorState === "AVAILABLE" ? " qx-verdict-card" : " qx-verdict-none"), id: "einordnung-kurz" });
    if (vm.factorState === "AVAILABLE" && o.rated >= 3) {
      /* Konzept Quant 2026-11 (Entscheidung 2): das große Profil statt Zählkarte und Kacheln; Klickentwurf 17.11.2026: Netz, Balken, Pillen, Gesamtwert als Ring. */
      node.append(profileCard(vm, ticker, displayName, industry));
    } else if (vm.factorState === "AVAILABLE") {
      node.append(el("div", { class: "qx-verdict-top qv2-result", dataset: { tone: o.tone } }, [
        el("span", { class: "qv2-result-ico", "aria-hidden": "true" }, [ico(o.tone === "good" ? "up" : o.tone === "bad" ? "down" : "flat")]),
        el("div", {}, [el("h2", { class: "qv2-result-k", text: "Was sagt Quant insgesamt?" }),
          el("p", { class: "vu-result qv-result" }, [el("span", { text: o.count })]),
          el("p", { class: "qv-sub", text: o.sub })])]), keyTiles(vm) || el("span"));
      if (o.rated < 3) node.append(el("ul", { class: "dx-kann qx-open" }, vm.gaps.map(function (g) {
        return el("li", { class: "nein" }, [el("b", { text: g.names.join(", ") }), el("span", { text: " – " + g.text })]);
      })));
    } else {
      node.append(el("div", { class: "qx-verdict-top qv2-result", dataset: { tone: "unknown" } }, [
        el("span", { class: "qv2-result-ico", "aria-hidden": "true" }, [ico("info")]),
        el("div", {}, [el("h2", { class: "qv2-result-k", text: "Quant-Ergebnis" }),
          el("p", { class: "vu-result qv-result", text: factorsReason === "NOT_AN_EQUITY_LISTING" ? "Keine Unternehmensanalyse für diesen Titel" : "Noch keine Einordnung möglich" }),
          el("p", { class: "qv-sub", text: VM.reasonText(factorsReason, "Für diesen Titel ist keine Faktoranalyse veröffentlicht.") + " " + missingNote })])]));
    }
    if (vm.factorState === "AVAILABLE" && o.rated > 0 && o.rated < 3) node.append(el("a", { class: "qv2-cta", href: "#einordnung" }, [el("span", { text: "Zur Analyse" }), el("i", { class: "qv2-chev", "aria-hidden": "true" })]));
    node.append(el("p", { class: "qv-limit", text: (vm.factorState === "AVAILABLE" ? "Einordnung im Vergleich zu allen bewerteten US-Aktien – " : "") + "keine Anlageempfehlung, keine Prognose." }));
    return node;
  }
  /* Kursentwicklung (Kursstaerke und Anlegerrendite) - steht im Abschnitt der Eigenschaften, bei der Kursstaerke. */
  function returnsBlock(vm) {
    /* Die Kursentwicklung zeigt der Chart (Zeitraum waehlbar) - hier nur der Unterschied Kursstaerke/Anlegerrendite,
       aufklappbar. Keine zweite Zahlenreihe neben dem Chart. */
    if (!vm.returns || vm.returns.state !== "AVAILABLE") return [];
    return [moreText("Kursstärke und Anlegerrendite", vm.returns.rows.map(function (r) { return r.label.replace("12 Monate ohne den letzten", "12 Monate*") + ": Kursstärke " + r.price + ", Anlegerrendite " + r.investor; }).join(" · ") + "." +
        (vm.returns.rows.some(function (r) { return /ohne den letzten/.test(r.label); }) ? " *12 Monate ohne den letzten Monat." : "") + " Kursstärke misst nur den Kurs, die Anlegerrendite rechnet Ausschüttungen mit ein. " + vm.returns.text)];
  }

  /* ------------------------------------------------ Die Waage
     Spricht dafuer / dagegen wie Discovers "Was dafür spricht — und was
     dagegen" (dx-waage). Drei Punkte je Seite offen, der Rest dahinter;
     und was NICHT bewertet wurde, steht dabei. */
  function balanceSection(vm) {
    var o = vm.overall, pc = vm.proCon;
    var ART = { good: "pro", bad: "contra" };
    /* UI-Konzept 23.10.2026: je Punkt Symbol, Titel mit Wert, ein Satz und der Pfeil zur Eigenschaft. */
    function punkt(i, art) {
      return el("li", {}, [el("a", { href: "#faktor-" + i.factorId, class: "qx-waage-link qv2-pt" }, [
        el("i", { class: "dx-waage-marke", "aria-hidden": "true", text: art === "pro" ? "+" : art === "contra" ? "−" : "◆" }),
        el("span", { class: "qv2-pt-ico", "aria-hidden": "true" }, [ico(i.factorId)]),
        el("span", { class: "qv2-pt-main" }, [el("b", { text: i.title + " (" + Math.round(i.score) + ")" }),
          el("span", { text: i.text + (i.caveat ? " " + i.caveat : "") })]),
        el("i", { class: "qv2-chev", "aria-hidden": "true" })])]);
    }
    function col(title, tone, items, empty, sub) {
      var art = ART[tone];
      /* Staerkste Staerke bzw. groesstes Risiko zuerst. */
      items = items.slice().sort(function (a, b) { return tone === "bad" ? a.score - b.score : b.score - a.score; });
      var host = el("div", { class: "dx-waage-spalte dx-waage-spalte--" + art + " qx-pc-col qv2-panel tone-" + tone }, [
        el("div", { class: "qv2-panel-h" }, [el("span", { class: "qv2-panel-ico", "aria-hidden": "true" }, [ico(tone === "good" ? "up" : "alert")]),
          el("h3", { text: title }), el("small", { text: sub })])]);
      if (!items.length) { host.append(el("p", { class: "qx-pc-empty", text: empty })); return host; }
      /* Die drei staerksten Punkte je Seite sichtbar, weitere dahinter. */
      host.append(el("ul", {}, items.slice(0, 3).map(function (i) { return punkt(i, art); })));
      if (items.length > 3) host.append(el("details", { class: "dx-weitere dx-waage-weitere qx-more" }, [el("summary", { text: "Weitere Punkte (" + (items.length - 3) + ")" }),
        el("ul", {}, items.slice(3).map(function (i) { return punkt(i, art); }))]));
      return host;
    }
    var kids = [el("div", { class: "dx-waage qv2-waage" }, [
      col("Stärken laut Kennzahlen", "good", pc.pro, "Keine der gemessenen Eigenschaften ist stark.", pc.pro.length ? "Top " + Math.min(3, pc.pro.length) + " Stärken" : "Stärken"),
      col("Schwächen laut Kennzahlen", "bad", pc.con, "Keine der gemessenen Eigenschaften ist schwach.", "Größte Schwächen")
    ])];
    if (pc.middle.length) kids.push(el("div", { class: "qx-middle qv2-panel tone-neutral" }, [el("div", { class: "qv2-panel-h" }, [el("span", { class: "qv2-panel-ico", "aria-hidden": "true" }, [ico("flat")]),
      el("h3", { text: "Im Mittelfeld" })]), el("ul", {}, pc.middle.map(function (m) { return punkt({ factorId: m.factorId, title: m.title.replace(/: [^:]+$/, ""), score: m.score, text: String(m.label || "durchschnittlich").replace(/\s*\(\d+\)$/, "") + " – weder Stärke noch Schwäche" }, "middle"); }))]));
    if (pc.open.length) kids.push(el("details", { class: "dx-weitere qx-more" }, [el("summary", { text: "Noch nicht bewertbar (" + pc.open.length + ")" }),
      el("ul", { class: "dx-kann" }, pc.open.map(function (i) { return el("li", { class: "nein" }, [el("b", { text: i.title }), el("span", { text: " – " + i.text })]); }))]));
    kids.push(foot("Der Quant Score fasst die Profilwerte gewichtet zusammen. Zielkonflikte, etwa hohe Qualität bei hoher Bewertung, zeigt nur das Profil. Keine Empfehlung."));
    return kids;
  }

  /* ------------------------------------------------ 03 Setup */
  function setupSection(vm) {
    var s = vm.setup;
    if (s.state === "UNAVAILABLE") return [el("p", { class: "dx-chapter-lead", text: s.text })];
    var kids = [el("p", { class: "dv2-valuation-question", text: s.label })];
    kids.push(el("ol", { class: "qx-ladder", "aria-label": "Stufen eines Setups" }, s.stages.map(function (st, i) {
      return el("li", { class: i === s.stageIndex ? "is-now" : i < s.stageIndex ? "is-past" : null, "aria-current": i === s.stageIndex ? "step" : null, text: st.label });
    })));
    kids.push(el("dl", { class: "qx-qa" }, [
      el("div", { class: "dx-bewertung-satz" }, [el("dt", { text: "Wo steht die Aktie?" }), el("dd", { text: s.label + (s.stageIndex < 0 ? "" : " – " + (s.stages[s.stageIndex] || {}).short) + "." })]),
      s.why ? el("div", { class: "dx-bewertung-satz" }, [el("dt", { text: "Warum?" }), el("dd", { text: s.why })]) : null,
      s.next ? el("div", { class: "dv2-valuation-card" }, [el("dt", { text: "Was müsste als Nächstes passieren?" }), el("dd", {}, [el("p", { text: s.next.text }), conditions(s.next.conditions, "")])]) : null,
      s.invalidation ? el("div", { class: "dv2-valuation-card" }, [el("dt", { text: "Was würde das Setup ungültig machen?" }), el("dd", {}, [
        el("p", { text: s.invalidation.text + (s.invalidation.price ? " Die beschriebene Invalidierungsmarke liegt bei " + X.money(s.invalidation.price) + "." : "") }),
        conditions(s.invalidation.conditions, "")])]) : null
    ]));
    kids.push(X.more("Alle geprüften Bedingungen", function () { return [conditions(s.conditions, "Keine Bedingungen veröffentlicht."), el("p", { class: "dx-kapitel-fuss dx-kapitel-fuss--link" }, [X.link("Wie Setups entstehen", X.routes.method("setups"))])]; }));
    kids.push(foot("Datenstand des Laufs " + X.dateDe(s.asOf) + " – das ist der Stand der technischen Auswertung, nicht dem täglichen Kursstand gleichzusetzen" +
      (s.previous && s.previous.label && s.previous.asOf && s.asOf && s.previous.asOf < s.asOf ? " · vorher: " + s.previous.label + " (" + X.dateDe(s.previous.asOf) + ")" : "") +
      ". Ein Setup beschreibt, was am Stichtag im Kursbild beobachtbar ist – kein Kursziel, keine Einstiegsregel und keine Aussage darüber, ob es eintritt."));
    return kids;
  }

  /* Redesign 2027 (Q07-b, Schritt 5/6): Setup als Karte mit Fortschritt, knapp verfehlte Stile mit Regel-Haken,
     Rückblick als schwarze Karte. Die bisherigen Inhalte stehen vollständig darunter (eager, damit Nachladen greift). */
  /* Nur für feste VUUI-Bausteine (Urteil, Glyphe) ohne Daten im Markup; el() setzt bewusst kein innerHTML. */
  function vuHtml(tag, cls, markup) { var n = document.createElement(tag); if (cls) n.className = cls; n.innerHTML = markup; return n; }
  function keepBelow(title, node) {
    return el("details", { class: "qx-more qv3-more" }, [el("summary", {}, [el("span", { text: title })]), el("div", { class: "qx-more-body" }, [node])]);
  }
  function askOf(label) {
    var F = VM.FACTORS || {}, id = Object.keys(F).filter(function (k) { return F[k] && F[k].name === label; })[0];
    return id && ASK[id] ? ASK[id] : label;
  }
  function styleV3(vm) {
    var U = global.VUUI, s = vm.setup, st = vm.strategy, kids = [];
    if (s.state !== "UNAVAILABLE") {
      var n = s.stages.length, at = Math.max(0, s.stageIndex + 1);
      var since = (s.asOf ? "Stand " + X.dateDe(s.asOf).replace(/\.\d{4}$/, ".") : "") + (s.previous && s.previous.label && s.previous.label !== s.label ? " (vorher: " + s.previous.label + ")." : "") + (s.asOf ? " " : "");
      kids.push(el("div", { class: "vu-box qv3-setup" }, [
        el("div", { class: "qv3-setup-h" }, [el("b", { text: "Setup im Chart" }), el("span", { class: "vu-chip qv3-chip-o", text: "○ " + (s.label || "Kein Setup") })]),
        el("p", { class: "vu-xs vu-mu", text: since + (s.next && s.next.text ? s.next.text : "") }),
        el("div", { class: "qv3-prog", role: "img", "aria-label": "Stufe " + at + " von " + n }, [el("i", { style: "width:" + Math.round(100 * at / n) + "%" })])]));
    }
    if (st.state === "AVAILABLE") {
      var all = [{ id: st.best.id, label: st.best.label, conditions: st.best.met.concat(st.best.notMet, st.best.open), fits: st.best.fits }].concat(st.others.map(function (o) {
        return { id: o.id, label: o.label, conditions: o.conditions, fits: o.conditions.every(function (c) { return c.state === "MET"; }) };
      }));
      /* Konzept Quant 2026-11 (QX05, Screen q-stock-ch): je Stil der deutsche Name, die Bedingungen „{Eigenschaft} ab {Schwelle}“
         mit Haken und Wert, darunter „Es fehlen N Punkte bei …“ für die knappste verfehlte Bedingung. */
      all.slice(0, 2).forEach(function (p) {
        var miss = p.conditions.filter(function (c) { return c.state === "NOT_MET" && c.value != null && c.threshold != null; })
          .map(function (c) { return { c: c, gap: Math.abs(Number(c.threshold) - c.value) }; }).sort(function (a, b) { return a.gap - b.gap; })[0];
        var fewOpen = p.conditions.filter(function (c) { return c.state !== "MET"; }).length;
        kids.push(el("a", { class: "vu-box qv3-strat-card", href: X.routes.strategy(p.id) }, [
          el("div", { class: "qv3-setup-h" }, [el("span", {}, [el("span", { class: "vu-ltag", text: String(p.label || p.id).split(" · ")[0] }), el("b", { text: VM.styleName(p.id, p.label) })]),
            vuHtml("span", null, U.verdict(p.fits ? "strong" : fewOpen === 1 ? "mid" : "none", p.fits ? "Passt" : fewOpen === 1 ? "Knapp verfehlt" : "Verfehlt"))]),
          el("ul", { class: "qv3-rules" }, p.conditions.map(function (c) {
            var k = c.state === "MET" ? "check" : c.state === "NOT_MET" ? "x" : null;
            return el("li", { class: "is-" + (c.state === "MET" ? "met" : c.state === "NOT_MET" ? "miss" : "open") }, [
              k ? vuHtml("i", null, U.glyph(k, 13)) : el("i", { text: "–" }),
              el("span", { text: c.label + (c.threshold != null ? " " + (c.operator === "lte" ? "bis " : "ab ") + c.threshold : "") }),
              el("b", { class: "num", text: c.value != null ? String(c.value) : "–" })]);
          })),
          miss ? el("p", { class: "qk-miss", text: "Es fehlen " + Math.ceil(miss.gap) + (Math.ceil(miss.gap) === 1 ? " Punkt" : " Punkte") + " bei „" + miss.c.label + "“." }) : null]));
      });
      var fitN = all.filter(function (p) { return p.fits; }).length;
      kids.push(el("p", { class: "vu-xs vu-mu", text: "Erfüllt heute " + fitN + " von " + all.length + " Stilen." }));
    } else kids.push(el("p", { class: "qx-small", text: st.text }));
    return kids;
  }
  function historyV3(vm) {
    var r = vm.replay, same = (r && r.levels || []).filter(function (lv) { return lv.id === "SAME_STOCK"; })[0];
    if (!same || same.state !== "AVAILABLE") return [el("p", { class: "qx-small", text: same ? same.text : "Für diese Aktie liegt kein Rückblick vor." })];
    var main = (same.horizons || []).filter(function (h) { return h.id === "m6" && h.sufficient; })[0] || (same.horizons || []).filter(function (h) { return h.sufficient; }).slice(-1)[0] || null;
    var nach = function (label) { return "nach " + String(label || "").replace(/Monate$/, "Monaten"); };
    return [el("div", { class: "vu-box vu-box--ink qv3-replay" }, [
      el("p", { class: "qv3-replay-k", text: "Rückblick seit " + String(same.from).slice(0, 4) + " · diese Aktie" }),
      el("p", { class: "qv3-replay-big" }, [el("b", { class: "num", text: same.episodes + "×" }), el("span", { text: " ähnliche Situation" + (same.episodes === 1 ? "" : "en") })]),
      main ? el("p", { class: "qv3-replay-s", text: (main.positivePct || "–") + " der Fälle lagen " + nach(main.label) + " höher · typisch " + (main.median || "–") }) : null]),
      el("div", { class: "qv3-evid" }, [el("span", { class: "vu-chip qv3-chip-o", text: main ? "● Evidenz beobachtet" : "○ Evidenz dünn" }),
        el("span", { class: "vu-xs vu-mu", text: main ? "Beobachtet, nicht getestet: nur die Vergangenheit dieser Aktie." : same.episodes + " vergleichbare Fälle. Zu wenig für eine belastbare Aussage." })])];
  }

  /* ------------------------------------------------ 04 Anlagestil */
  function strategySection(vm, change) {
    var s = vm.strategy, changeText = VM.assignmentChangeText(change);
    if (s.state !== "AVAILABLE") return [el("p", { class: "dx-chapter-lead", text: s.text }), changeText ? foot(changeText) : null];
    var b = s.best;
    /* VU3: Satz, Regel-Checkliste, ein Link zum Stil - ohne Bildkarte. Risiko, Evidenzstand und die anderen Stile
       stehen hinter "Mehr". */
    /* UI-Konzept 23.10.2026: eine Zeile - Satz, Zaehlung, Weg zum Stil; die Regel-Checkliste steht im Aufklapper. */
    var kids = [el("a", { class: "qv-link qx-strategy-link qv2-strat", href: X.routes.strategy(b.id) }, [el("span", { class: "qv2-ico tone-" + (s.fits ? "good" : "unknown"), "aria-hidden": "true" }, [ico(s.fits ? "check" : "flat")]),
      el("span", {}, [el("strong", { class: "qx-strategy-sentence", text: s.sentence }), el("small", { text: b.countText })]), el("i", { class: "qv2-chev", "aria-hidden": "true" })])];
    /* Visual First (VU3): die Bedingungen als Regel-Checkliste (✓ ✗ –); die Waage Erfuellt / Offen / Nicht erfuellt steht unveraendert dahinter. */
    var check = (condCheck(b.met.concat(b.notMet, b.open), "Keine Bedingungen veröffentlicht.", el("div", { class: "dx-waage qx-waage-3" }, [
      el("div", { class: "dx-waage-spalte dx-waage-spalte--pro qx-pc-col tone-good" }, [el("h3", { text: "Erfüllt" }), conditions(b.met, "Keine Bedingung erfüllt.")]),
      el("div", { class: "dx-waage-spalte qx-pc-col qx-open-col tone-unknown" }, [el("h3", { text: "Offen" }), conditions(b.open, "Alle Bedingungen sind messbar.")]),
      el("div", { class: "dx-waage-spalte dx-waage-spalte--contra qx-pc-col tone-bad" }, [el("h3", { text: "Nicht erfüllt" }), conditions(b.notMet, "Keine Bedingung verletzt.")])
    ])));
    /* VU3-Finalisierung: ein Zuordnungswechsel ist eine Nachricht und bleibt sichtbar; "nichts geaendert" steht mit
       Bedeutung des Stils und den anderen Stilen in EINEM Aufklapper. */
    var changed = change && change.state === "CHANGED";
    if (changeText && changed) kids.push(el("p", { class: "qx-small", text: changeText }));
    kids.push(X.more("Bedingungen, Bedeutung und andere Anlagestile", function () {
      return [check, changeText && !changed ? el("p", { class: "qx-small", text: changeText }) : null, el("p", { class: "qx-small", text: b.plain }),
        s.fits ? null : el("p", { class: "qx-small", text: "Das beschreibt die Nähe zu einem Bedingungssatz und keine Prognose." }),
        b.risk ? el("p", { class: "qx-small", text: "Typisches Risiko dieses Stils: " + b.risk }) : null,
        /* Anlagestil heisst "welche Art von Investment passt" - nicht "getestete Strategie". */
        el("p", { class: "q-setup-evidence" }, [el("span", { class: "q-ev-tier tier-tested is-off", text: "Historische Strategieperformance" }),
          el("span", { text: " " + (s.fits ? "Der Anlagestil passt aktuell. " : "") + "Wie sich dieser Stil historisch entwickelt hat, ist noch nicht getestet und nicht zertifiziert – dafür fehlen die historische Index-Zugehörigkeit und eine längere Faktorhistorie." })]),
        el("h4", { class: "qx-sub-h", text: "Weitere Anlagestile im Vergleich" }),
        el("div", { class: "qx-list" }, s.others.map(function (o) {
        return el("a", { class: "qx-row", href: X.routes.strategy(o.id) }, [
          el("div", { class: "qx-row-main" }, [el("div", { class: "qx-row-title" }, [el("span", { class: "qx-row-name", text: o.label })]), el("div", { class: "qx-row-why", text: o.countText })]),
          el("div", { class: "qx-row-side" }, [o.bandLabel ? el("small", { text: o.bandLabel }) : null])]);
      })), el("p", { class: "qx-small", text: "Gezählt werden erfüllte Bedingungen – keine Trefferquote und keine historische Erfolgsaussage." })];
    }));
    return kids;
  }

  function bucketLabel(d) {
    function p(v) { return (v > 0 ? "+" : "") + Math.round(v * 100); }
    if (d.from === null) return "unter " + p(d.to) + " %";
    if (d.to === null) return "über " + p(d.from) + " %";
    return p(d.from) + " bis " + p(d.to) + " %";
  }
  /* ------------------------------------------------ 05 Rueckblick */
  /* ------------------------------------------------ Was geschah frueher?
     Drei Evidenzstufen, sichtbar getrennt (evidence-language-1.0.0):
       A Historisch beobachtet - diese Aktie in aehnlicher Lage (Replay)
       B Historisch getestet   - marktweit getestetes Signal, mit Base Rate
       C Zertifiziert          - nur mit Status CERTIFIED
     Jede Quote mit Bedeutungssatz; Rueckgang zuerst als Satz. */
  /* Visual First (VU3): Ueberblick der drei Evidenzstufen vor den Einzelheiten - je Stufe Zeichen, Hauptwert und Bezug
     (Stichprobe, Abstand zum Markt, Evidenzstand), ein Tipp springt zur Stufe. Nur Werte, die die Stufen darunter zeigen.
     Die marktweite Stufe kommt mit der Radar-Karte; bis dahin steht sie als "wird geladen" da. */
  /* VU3-Finalisierung: zuerst drei Saetze in Alltagssprache - was frueher bei dieser Aktie geschah, was marktweit
     getestet ist und wie belastbar das ist. Fachbegriffe (beobachtet, getestet, zertifiziert, Point-in-Time) und die
     Pruefbedingungen stehen in "Einzelheiten und Methodik". Nur Werte, die die Einzelheiten belegen; keine Prognose. */
  /* UI-Konzept 23.10.2026 - Ansicht 6: ein Umschalter "Diese Aktie frueher" / "Gesamter Markt", die Hauptzahl gross,
     darunter das typische Ergebnis je Zeitfenster als Balken (nur Fenster mit genug Faellen) und die Aussagekraft als
     eigene Karte. Dieselben Werte wie in "Einzelheiten und Methodik"; nichts davon ist eine Prognose. */
  function evidenceOverview(vm) {
    var E = global.QXEvidence, same = vm.replay.levels.filter(function (lv) { return lv.id === "SAME_STOCK"; })[0];
    var main = same && same.state === "AVAILABLE" ? (same.horizons || []).filter(function (h) { return h.id === "m6" && h.sufficient; })[0] || (same.horizons || []).filter(function (h) { return h.sufficient; }).slice(-1)[0] : null;
    var span = function (label) { return String(label || "").replace(/^(\d+) Monate$/, "$1 Monate"); };
    var nach = function (label) { return "nach " + String(label || "").replace(/Monate$/, "Monaten").replace(/Monat$/, "Monat"); };
    function row(id, label, kids, off) {
      var t = el("div", { class: "q-evo-t" }, kids);
      var li = el("div", { class: "q-evo-row qv2-evpane" + (off ? " is-off" : ""), id: "qv2-ev-" + id, role: "tabpanel" }, [el("span", { class: "q-evo-k", text: label }), t,
        el("a", { class: "q-evo-more", href: "#" + id, "aria-label": label + ": Einzelheiten", text: "Einzelheiten" })]);
      li.qText = t;
      return li;
    }
    function bars(hs) {
      var ok = hs.filter(function (h) { return h.sufficient && typeof h.medianRaw === "number"; });
      if (ok.length < 2) return null;
      var top = Math.max.apply(null, ok.map(function (h) { return Math.abs(h.medianRaw); })) || 1;
      return el("div", { class: "qv2-hbars", role: "img", "aria-label": "Typisches Ergebnis je Zeitfenster: " + ok.map(function (h) { return h.label + " " + h.median; }).join(", ") }, [
        el("div", { class: "qv2-hbar is-start" }, [el("b", { text: "" }), el("i", { style: "--h:2%" }), el("small", { text: "Heute" })])].concat(ok.map(function (h) {
        return el("div", { class: "qv2-hbar " + (h.medianRaw < 0 ? "down" : "up") + (h === main ? " is-main" : "") }, [el("b", { class: "num", text: h.median }),
          el("i", { style: "--h:" + Math.max(4, Math.round(Math.abs(h.medianRaw) / top * 100)) + "%" }), el("small", { text: "+" + String(h.label).replace(/ Monate?$/, " M") })]);
      })));
    }
    var share = main && typeof main.positiveRaw === "number" ? main.positiveRaw : main && main.positivePct ? parseFloat(String(main.positivePct).replace(",", ".")) / 100 : null;
    var stock = main
      ? row("ev-a", "Diese Aktie früher", [el("p", { class: "qv2-ev-big" }, [el("b", { class: "num", text: (main.positivePct || "–") + " höher" })]),
          el("p", { class: "qv2-ev-sub", text: "In " + main.completed + " ähnlichen Lagen stand der Kurs " + span(main.label) + " später in " + (main.positivePct || "–") + " der Fälle höher." + (main.median ? " Typisches Ergebnis " + nach(main.label) + ": " + main.median + "." : "") }),
          bars(same.horizons || []) || (typeof share === "number" && isFinite(share) ? el("span", { class: "vu-bar q-evo-bar", "aria-hidden": "true", style: "--v:" + Math.max(2, Math.min(100, share * 100)).toFixed(0) }, [el("i")]) : null)])
      : row("ev-a", "Diese Aktie früher", [el("p", { class: "qv2-ev-sub", text: same && same.state === "INSUFFICIENT"
          ? "Zu wenige ähnliche Lagen für einen Rückblick (" + (same.episodes || 0) + " Fälle, nötig " + (same.minEpisodes || 10) + ")."
          : "Kein Rückblick möglich – die Kurshistorie reicht nicht aus." })], true);
    var tested = row("ev-b", "Im ganzen Markt", [el("p", { class: "qv2-ev-sub", text: "wird geladen …" })], true);
    tested.hidden = true;
    var tabA = el("button", { type: "button", role: "tab", "aria-selected": "true", "aria-controls": "qv2-ev-ev-a", text: "Diese Aktie früher" + (main ? " (" + main.completed + ")" : "") });
    var tabB = el("button", { type: "button", role: "tab", "aria-selected": "false", "aria-controls": "qv2-ev-ev-b", text: "Gesamter Markt" });
    function pick(a) { tabA.setAttribute("aria-selected", a ? "true" : "false"); tabB.setAttribute("aria-selected", a ? "false" : "true"); stock.hidden = !a; tested.hidden = a; }
    tabA.addEventListener("click", function () { pick(true); }); tabB.addEventListener("click", function () { pick(false); });
    var why = el("span", { class: "q-evo-why", text: (main ? (main.completed < 30 ? "wenige Fälle dieser Aktie · " : "") : "kein Rückblick dieser Aktie · ") + "noch kein zertifizierter Backtest" });
    var strength = el("p", { class: "q-evo-strength qv2-warn" }, [el("span", { class: "qv2-warn-ico", "aria-hidden": "true" }, [ico("alert")]),
      el("span", {}, [el("span", { class: "vu-status q-evo-pill", dataset: { tone: "warn" }, text: "Aussagekraft begrenzt" }), why])]);
    var node = el("div", { class: "q-evo qv2-evo", role: "group", "aria-label": "Rückblick in Kürze" }, [el("div", { class: "qv2-seg", role: "tablist", "aria-label": "Vergleich" }, [tabA, tabB]),
      el("div", { class: "q-evo-rows" }, [stock, tested]), strength]);
    return { node: node, setTested: function (card) {
      var ev = ((card && card.events) || []).filter(function (e) { return e.backtest && e.backtest.state === "AVAILABLE"; })[0];
      var t = tested.qText;
      if (ev && E) {
        var b = ev.backtest, edge = E.edgeOf(b), word = E.EDGE_SHORT[edge.id];
        tested.classList.remove("is-off");
        var d = b.deltaPositiveShare, hasD = typeof d === "number" && isFinite(d);
        t.replaceChildren(el("p", { class: "qv2-ev-big" }, [el("b", { class: "num", text: E.share1(b.positiveShare) + " höher" })]),
          el("p", { class: "qv2-ev-sub" }, [document.createTextNode("Aktien mit demselben getesteten Regelereignis lagen nach 6 Monaten "),
          el("b", { class: "num", text: hasD ? (d === 0 ? "genauso oft" : E.pp(Math.abs(d)).replace(/^[+±]/, "").replace(" Pp", " Prozentpunkte")) : E.share1(b.positiveShare) }),
          document.createTextNode(hasD ? (d === 0 ? " im Plus wie der Markt" : (d > 0 ? " häufiger" : " seltener") + " im Plus als der Markt") + (word ? " – " + word : "") + "." : " der Fälle im Plus.")]));
        if (b.trust !== "USABLE" && b.trust !== "ROBUST") why.textContent = why.textContent.replace("noch kein", "marktweite Belege " + (E.TRUST_SHORT[b.trust] || "nicht bereit") + " · noch kein");
      } else t.replaceChildren(el("p", { class: "qv2-ev-sub", text: "Derzeit löst bei dieser Aktie kein marktweit getestetes Regelereignis aus." }));
    } };
  }
  function replaySection(vm, conditionWords, evidence, signalHost, overview) {
    var r = vm.replay, E = global.QXEvidence, kids = [];
    var nach = function (label) { return "nach " + String(label || "").replace(/Monate$/, "Monaten"); };
    var same = r.levels.filter(function (lv) { return lv.id === "SAME_STOCK"; })[0];
    var wide = r.levels.filter(function (lv) { return lv.id === "MARKET_WIDE"; })[0];

    /* A */
    var a = [el("p", { class: "q-ev-level-title", text: "A · Diese Aktie selbst" })];
    if (same && same.state === "AVAILABLE") {
      var main = (same.horizons || []).filter(function (h) { return h.id === "m6" && h.sufficient; })[0] ||
        (same.horizons || []).filter(function (h) { return h.sufficient; }).slice(-1)[0] || null;
      var box = [el("p", { class: "q-ev-head" }, [el("span", { class: "q-ev-tier tier-observed", text: "Historisch beobachtet" }), el("b", { text: same.episodes + " ähnliche Situationen seit " + String(same.from).slice(0, 4) })])];

      if (main) {
        box.push(el("p", { class: "q-ev-big" }, [el("b", { class: "num", text: main.positivePct || "–" }), el("span", { text: " der Fälle lagen " + nach(main.label) + " höher" })]));
        box.push(el("div", { class: "q-ev-stats" }, [
          el("div", { class: "q-ev-stat" }, [el("b", { class: "num " + (main.medianRaw > 0 ? "up" : main.medianRaw < 0 ? "down" : ""), text: main.median || "–" }), el("span", { text: "typisches Ergebnis (Median) " + nach(main.label) })]),
          el("div", { class: "q-ev-stat" }, [el("b", { class: "num down", text: main.drawdown || "–" }), el("span", { text: "typischer Rückgang zwischendurch" })]),
          el("div", { class: "q-ev-stat" }, [el("b", { class: "num", text: String(main.completed) }), el("span", { text: "abgeschlossene Fälle" })])]));
        var dd = E ? E.drawdownSentence(main.drawdownRaw, main.worstDrawdownRaw) : null;
        if (dd) box.push(el("p", { class: "q-ev-note", text: dd }));
      } else box.push(el("p", { text: same.text }));
      box.push(moreText("Was „ähnlich“ heißt – und was das nicht ist", (same.conditions && same.conditions.length ? "Ähnlich heißt: " + same.conditions.map(function (id) { return conditionWords[id] || id.replace(/-/g, " "); }).join(" · ") + ". " : "") +
        "Beobachtet, nicht getestet: Das beschreibt nur die Vergangenheit dieser Aktie. Es gibt keine Vergleichsrate mit dem Markt, die Fälle überlappen sich zeitlich, und Dividenden sind nicht enthalten."));
      box.push(X.more("Alle Zeitfenster und die Verteilung", function () { return sameStockDetails(same, main); }));
      a.push(el("div", { class: "q-ev-observed" }, box));
    } else a.push(el("p", { class: "qx-muted", text: same ? same.text : "Für diese Aktie liegt kein Rückblick vor." }));

    /* B */
    var bHost = signalHost || el("div", {});
    var b = [el("p", { class: "q-ev-level-title", text: "B · Marktweit getestetes Regelereignis" }), bHost];
    if (wide && wide.state === "AVAILABLE") b.push(X.more("Ähnliche Lagen im ganzen Markt (Musterforschung)", function () { return marketWideDetails(wide); }));
    else if (wide && !(same && same.text === wide.text)) b.push.apply(b, marketWideDetails(wide));

    /* C */
    var c = [el("p", { class: "q-ev-level-title", text: "C · Zertifizierter Backtest" }), E ? E.certifiedLine(null) : null];
    var closed = evidence && evidence.state === "AVAILABLE" ? evidence.kinds.filter(function (k) { return k.state === "WITHHELD"; }) : [];
    if (closed.length) c.push(el("ul", { class: "q-ev-closed" }, closed.map(function (k) { return el("li", { text: closedKindSentence(k) }); })));

    if (overview) kids.push(overview.node);
    /* VU3: der Ueberblick oben traegt die Hauptwerte; die Stufen A und B im Einzelnen stehen hinter "Mehr".
       C (Zertifizierung) bleibt sichtbar - es sagt, was noch fehlt. Ein Tipp auf eine Kachel oeffnet die Einzelheiten. */
    /* VU3-Finalisierung: Stufen A, B und C (Zertifizierung mit den offenen Pruefbedingungen) stehen zusammen in
       "Einzelheiten und Methodik"; die Kurzfassung oben nennt die begrenzte Aussagekraft bereits. */
    var detail = el("details", { class: "vu-more qv-ev-more" }, [el("summary", { text: "Einzelheiten und Methodik" }),
      el("div", { class: "vu-more-body q-ev-levels" }, [el("div", { id: "ev-a" }, a), el("div", { id: "ev-b" }, b), el("div", { class: "is-wide", id: "ev-c" }, c)])]);
    if (overview) overview.node.addEventListener("click", function (e) { var t = e.target.closest && e.target.closest("a[href='#ev-a'],a[href='#ev-b']"); if (t) detail.open = true; });
    kids.push(detail);
    kids.push(foot(r.isNot));
    kids.push(el("p", { class: "dx-kapitel-fuss dx-kapitel-fuss--link" }, [X.link("Wie der Rückblick rechnet", X.routes.method("historie")), el("span", { text: " · " }), X.link("Alle getesteten Regelereignisse", X.routes.backtest())]));
    return [el("div", { class: "qx-replay" }, kids)];
  }
  /* Ein geschlossener Backtest in einem Satz statt einer Fachliste. */
  function closedKindSentence(k) {
    var fail = (k.checks || []).filter(function (ch) { return ch.state === "FAIL"; });
    var first = fail[0];
    return k.label + ": noch keine Zahlen." + (first ? " Es fehlt unter anderem: " + first.label + " (nötig " + first.required + ", heute " + first.measured + ")." : "") +
      (fail.length > 1 ? " Dazu " + (fail.length - 1) + " weitere Bedingung" + (fail.length > 2 ? "en" : "") + "." : "");
  }
  function sameStockDetails(lv, main) {
    var nach = function (label) { return "nach " + String(label || "").replace(/Monate$/, "Monaten"); };
    var out = [el("ol", { class: "q-timeline", "aria-label": "Ausgang nach Zeitfenster" }, [el("li", { class: "is-now" }, [el("b", { text: "Heute" }), el("small", { text: "Ausgangslage" })])].concat((lv.horizons || []).map(function (h) {
      return el("li", { class: h.sufficient ? (h.medianRaw > 0 ? "up" : h.medianRaw < 0 ? "down" : "") : "is-off" }, [el("b", { class: "num", text: h.sufficient ? h.median : "–" }),
        el("small", { text: h.label + (h.sufficient ? " · " + h.positivePct + " höher · typ. Rückgang " + (h.drawdown || "–") : " · zu wenige Fälle") })]);
    })))];
    var dist = main && main.distribution;
    if (dist) {
      var most = Math.max.apply(null, dist.map(function (d) { return d.count; })) || 1;
      out.push(el("div", { class: "q-dist", role: "img", "aria-label": "Verteilung der Ausgänge " + nach(main.label) + ": " + dist.map(function (d) { return bucketLabel(d) + " " + d.count; }).join(", ") }, dist.map(function (d) {
        return el("div", { class: "q-dist-bar " + (d.to !== null && d.to <= 0 ? "down" : "up") }, [el("i", { style: "--h:" + Math.round(d.count / most * 100) + "%" }), el("b", { class: "num", text: String(d.count) }), el("small", { text: bucketLabel(d) })]);
      })), el("p", { class: "qx-small", text: "Verteilung der " + main.completed + " abgeschlossenen Fälle " + nach(main.label) + " (Kursveränderung)." }));
    }
    if (main && main.chanceRisk !== null && main.chanceRisk !== undefined) out.push(el("p", { class: "qx-small", text: "Typischer größter Anstieg geteilt durch typischen größten Rückgang: " + main.chanceRisk.toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " (über 1 heißt: der typische Anstieg war größer als der typische Rückgang)." }));
    var lastCase = (lv.horizons || []).map(function (h) { return h.lastCase; }).filter(Boolean).sort().pop();
    out.push(el("p", { class: "qx-small", text: "Zeitraum " + String(lv.from).slice(0, 4) + "–" + String(lv.to).slice(0, 4) + ", nur Kursbedingungen im Wochenraster." + (lastCase ? " Letzter abgeschlossener Fall: " + X.dateDe(lastCase) + "." : "") + " Gezeigt werden immer alle Fälle zusammen, nie ein einzelner herausgegriffener." }));
    if (lv.limits && lv.limits.length) out.push(el("ul", { class: "qx-small" }, lv.limits.map(function (l) { return el("li", { text: l }); })));
    return out;
  }
  function marketWideDetails(lv) {
    var c = [];
    /* Kein Treffer ist eine Aussage, kein leerer Kasten. */
    if (lv.state !== "AVAILABLE") { c.push(el("p", { class: "qx-muted", text: lv.text })); return c; }
    c.push(el("p", { class: "dx-bewertung-lesart", text: lv.text }));
    var up = lv.upside, down = lv.downside;
    var widest = Math.max(up ? up.conditional || 0 : 0, up ? up.base || 0 : 0, down ? down.conditional || 0 : 0, down ? down.base || 0 : 0, 0.0001);
    function bar(label, value, base, tone) {
      return el("div", { class: "dx-bewertung-zeile" + (base !== null ? " dx-bewertung-zeile--eigen" : "") + " tone-" + tone }, [el("span", { class: "dx-bewertung-name", text: label }),
        el("span", { class: "dx-bewertung-balken", "aria-hidden": "true" }, [el("i", { style: "width:" + Math.max(2, (value || 0) / widest * 100).toFixed(1) + "%" })]),
        el("b", { class: "num", text: VM.pct(value, 1) })]);
    }
    if (up && down) {
      c.push(el("div", { class: "qx-bars2 dx-bewertung-bild", role: "img", "aria-label": up.sentence + " " + down.sentence }, [
        bar("Starker Gewinn", up.conditional, up.base, "good"), bar("… im Markt", up.base, null, "unknown"),
        bar("Deutlicher Verlust", down.conditional, down.base, "bad"), bar("… im Markt", down.base, null, "unknown")]));
      c.push(el("p", { class: "dx-bewertung-erklaerung", text: up.sentence + " " + down.sentence + " Zeitraum: " + lv.horizonMonths + " Monate." }));
    }
    c.push(el("p", { class: "qx-small", text: [lv.sample, lv.robust, lv.coverageText, "Historisch beobachtet: eine Häufigkeitsauswertung, kein Test einer Handelsregel."].filter(Boolean).join(" ") }));
    return c;
  }
  /* Ebene 1 der Backtest-Forschung („Was die Geschichte zu diesem Signal sagt“): erst in Sichtweite, und nur wenn der
     Schalter quant/methodology/backtest-research-display.json mit Owner-Satz oeffentlich steht. Vorher kein Abruf der Forschung. */
  function historyWhenVisible(host, card, ctx) {
    if (typeof global.fetch !== "function" || !ctx || !ctx.api || !ctx.api.getBacktest || !ctx.loadBacktest) return;
    var go = function () {
      global.fetch("/quant/methodology/backtest-research-display.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (sw) {
        if (!sw || sw.public !== true || !sw.approval || sw.approval.text !== sw.approvalPhrase) return null;
        return Promise.all([ctx.api.getBacktest("research"), ctx.loadBacktest()]).then(function (all) {
          var node = global.QXBacktest && global.QXBacktest.historyCard ? global.QXBacktest.historyCard(all[0], card) : null;
          if (node && host.isConnected) host.replaceChildren(node);
        });
      }).catch(function () {});
    };
    if (!global.IntersectionObserver) return go();
    var spy = new global.IntersectionObserver(function (entries) { if (entries.some(function (e) { return e.isIntersecting; })) { spy.disconnect(); go(); } }, { rootMargin: "200px" });
    spy.observe(host);
  }
  /* B: die marktweit getesteten Signale, die bei dieser Aktie gerade ausloesen. */
  function signalEvidenceFor(card) {
    var E = global.QXEvidence, T = global.VUQuantRadar ? global.VUQuantRadar.TYPE : {};
    var evs = ((card && card.events) || []).filter(function (e) { return e.backtest && e.backtest.state === "AVAILABLE"; }).slice(0, 2);
    if (!evs.length) return [el("p", { class: "qx-muted", text: "Zurzeit löst bei dieser Aktie kein marktweit getestetes Regelereignis aus. Welche Regelereignisse getestet sind und wie sie abschnitten, steht im Backtesting." })];
    return evs.map(function (e) {
      return E.signalEvidence(e.backtest, { label: "„" + ((T[e.eventType] || {}).label || e.eventType) + "“ am " + X.dateDe(e.occurredAt) });
    });
  }

  /* ------------------------------------------------ 06 Kursstruktur */
  function technicalSection(t, ticker) {
    if (!t || t.state !== "AVAILABLE") {
      var why = t && VM.technicalReasonText(t.unavailability);
      return [X.notice("Keine Kursstruktur-Auswertung", why || "Für diesen Titel ist keine technische Auswertung veröffentlicht.")];
    }
    var lag = VM.analysisLagText(t.lag);
    /* Keine Elliott-Kachel mehr: t.elliott stammt aus der V1-Engine (technical-signals-v1, "Validierte Zaehlung",
       "Method Fit") und widersprach dem Chartbild (Elliott 3.2.2, das sich meist enthaelt). Elliott steht nur im Chartbild. */
    return [X.stats([["Trend", t.trend], ["Kursdynamik", t.momentum], ["Schwankung", t.volatility]].map(function (p) {
        return X.stat(p[0], (p[1] && p[1].label) || "–");
      })),
      foot("Analyse bis " + X.dateDe(t.asOf) + ". " + (lag || "") + (t.fullWorkspace ? " Szenarien, Zonen und die experimentelle Elliott-Struktur stehen im Chartbild." : "")),
      t.fullWorkspace ? X.actions([X.btn("Chartbild öffnen", X.routes.chart(ticker), "secondary")])
        : el("p", { class: "qx-small", text: (VM.technicalReasonText(t.unavailability) || "Eine vollständige technische Auswertung ist für diesen Titel noch nicht veröffentlicht.") })];
  }

  /* ------------------------------------------------ 07 Unternehmenszahlen */
  function figuresSection(s, ticker) {
    if (!s.quant || s.quant.state !== "AVAILABLE") return [X.notice("Keine Unternehmenszahlen", "Für diesen Titel liegen keine auswertbaren Geschäftszahlen aus Pflichtmeldungen vor.")];
    var wanted = { quality: ["operatingMargin", "fcfMargin", "netMargin"], growth: ["revenueGrowth", "epsGrowth"], value: ["priceEarnings", "priceSales", "earningsYield", "priceToFcf", "fcfYield"], risk: ["volatility", "maxDrawdown"] };
    var stats = [], withheld = {}, pct = {}, afterGrowth = -1;
    s.quant.families.forEach(function (fam) {
      (fam.metrics || []).forEach(function (m) {
        if (m.state === "AVAILABLE" && typeof m.value === "number" && m.unit === "pct") pct[m.metricId] = m.value;
        if (!wanted[fam.id] || wanted[fam.id].indexOf(m.metricId) < 0) return;
        /* Bewusst zurueckgehalten ist nicht dasselbe wie fehlend: der Wert
           steht als "bewusst nicht genannt" da, der Grund darunter. */
        if (m.reason === "SHARE_COUNT_NOT_ATTRIBUTABLE_TO_LISTING" || m.reason === "SHARE_COUNT_NOT_OUTSTANDING" || m.reason === "REPORTING_CURRENCY_NOT_LISTING_CURRENCY" || m.reason === "DISPLAY_NOT_PERMITTED") {
          withheld[m.reason] = true; stats.push(X.stat(m.label, "Bewusst nicht genannt")); return;
        }
        if (m.state !== "AVAILABLE" || typeof m.value !== "number") return;
        var v = m.value.toLocaleString("de-DE", { maximumFractionDigits: 1 }) + (m.unit === "pct" ? " %" : m.unit === "x" ? " ×" : m.metricId === "marginExpansion" ? " Pp." : "");
        var node = X.stat(m.label, v); if (m.description) node.title = m.description; stats.push(node);
        if (fam.id === "growth") afterGrowth = stats.length;
      });
    });
    /* Rule of 40 (Owner 22.11.2026): Umsatzwachstum TTM + Free-Cashflow-Marge, beide aus den gezeigten Geschaeftszahlen;
       reine Anzeige, fliesst in keinen Score ein. Ab 40 % gilt die Regel als erfuellt. */
    if (typeof pct.revenueGrowth === "number" && typeof pct.fcfMargin === "number") {
      var r40 = pct.revenueGrowth + pct.fcfMargin;
      var r40node = X.stat("Rule of 40", r40.toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " %" + (r40 >= 40 ? " · erfüllt" : " · nicht erfüllt"));
      r40node.title = "Umsatzwachstum zum Vorjahr plus Free-Cashflow-Marge. Ab 40 % gilt die Regel als erfüllt: schnelles Wachstum, ohne dauerhaft Geld zu verbrennen. Vor allem bei Software- und Technologiewerten gebräuchlich.";
      stats.splice(afterGrowth >= 0 ? afterGrowth : stats.length, 0, r40node);
    }
    if (!stats.length) return [X.notice("Keine Unternehmenszahlen", "Die Geschäftszahlen dieses Titels erfüllen die Anforderungen der Methodik nicht.")];
    return [X.stats(stats.slice(0, 10)),
      Object.keys(withheld).length ? el("p", { class: "qx-small", text: Object.keys(withheld).map(function (r) { return VM.reasonText(r); }).join(" ") }) : null,
      el("p", { class: "qx-small", text: "Bewertungen sind kein Urteil über einen fairen Preis." }),
      X.actions([X.btn("Entwicklung über die Jahre", X.routes.fundamentals(ticker), "secondary")])];
  }

  /* ------------------------------------------------ Setup-Karte
     Zone und Ungueltig-Marke laut Methode - als gekennzeichnetes
     Szenario der technischen Auswertung, nie als Empfehlung. Was die
     Auswertung fuer einen Titel nicht rechnet, steht als "nicht berechnet"
     da, mit Grund. */
  var ENTRY_WORDS = { AWAITING_PULLBACK: "Kurs liegt über der Zone – wartet auf Rücksetzer", ENTRY_ZONE: "Kurs liegt in der Zone", IN_LINE: "Kurs liegt in der Zone",
    EXTENDED: "Kurs ist weit über die Zone gelaufen", BELOW_ZONE: "Kurs liegt unter der Zone", AWAITING_TRIGGER: "wartet auf Bestätigung" };
  function usd(n) { return typeof n === "number" && isFinite(n) ? n.toLocaleString("de-DE", { maximumFractionDigits: 2 }) + " $" : "–"; }
  function zone(z) { return z ? (z.zoneLow === z.zoneHigh ? usd(z.zoneLow) : usd(z.zoneLow).replace(" $", "") + "–" + usd(z.zoneHigh)) : null; }
  function ratio(a, b) { function f(n) { return n.toLocaleString("de-DE", { maximumFractionDigits: 2 }); } return typeof a === "number" ? (typeof b === "number" && b !== a ? f(a) + "–" + f(b) : f(a)) : null; }
  /* Die vier Stufen eines Setups als Leiste (Owner-Mockup): erreicht, aktuell, offen. Spaete Stufen (Trend laeuft,
     Risiko steigt ...) liegen hinter "bestaetigt" - die Leiste steht dann ganz erreicht, der Status nennt die Stufe. */
  function setupStepper(st) {
    var cur = st.state === "UNAVAILABLE" ? 0 : st.stageIndex < 0 ? st.stages.length : st.stageIndex;
    return el("ol", { class: "qv2-steps", "aria-label": "Stufen eines Setups" }, st.stages.map(function (x, i) {
      var now = i === cur, past = i < cur;
      return el("li", { class: now ? "is-now" : past ? "is-past" : null, "aria-current": now ? "step" : null }, [
        el("span", { class: "qv2-step-dot", "aria-hidden": "true" }, [ico(past || (now && i === st.stages.length - 1) ? "check" : "flat")]), el("span", { text: x.label })]);
    }));
  }
  function renderSetupCard(host, vm, ws, technical, ticker, lifecycleNote) {
    var st = vm.setup, sc = null, ts = ws && ws.state === "AVAILABLE" ? ws.tradeSetup : null;
    if (ws && ws.state === "AVAILABLE" && ws.scenarios && ws.scenarios.length) {
      sc = ws.scenarios.filter(function (x) { return ts && x.id === ts.scenarioId; })[0] || ws.scenarios.filter(function (x) { return x.kind === "PRIMARY"; })[0] || null;
    }
    var invPrice = sc && sc.invalidation && typeof sc.invalidation.price === "number" ? sc.invalidation.price : st.invalidation && st.invalidation.price;
    function cell(cls, label, value, note) {
      return el("div", { class: cls + (value ? "" : " is-missing") }, [el("span", { text: label }), el("b", { class: "num", text: value || "nicht berechnet" }), note ? el("small", { text: note }) : null]);
    }
    var on = st.state === "CONFIRMED", status = st.state === "UNAVAILABLE" ? "Kein Setup beobachtet" : st.label;
    /* Ein Abwaertsszenario hat seine Invalidierung UEBER dem Kurs. "Ungueltig
       unter" und eine Zone waeren dort falsch - die Karte sagt dann,
       was das Szenario ist, und zeigt keinen Einstieg (Setups der Setup-
       Engine sind Aufwaerts-Situationen). */
    var bear = !!(sc && sc.direction && sc.direction !== "BULLISH");
    if (bear) {
      host.replaceChildren(el("div", { class: "q-setup" }, [el("div", { class: "q-setup-head" }, [el("h2", {}, [el("strong", { text: "Setup" })]),
          el("span", { class: "q-status " + (on ? "is-on" : st.state === "UNAVAILABLE" ? "" : "is-wait"), text: status })]),
        lifecycleNote || null,
        el("div", { class: "q-levels is-bear", role: "group", "aria-label": "Szenario-Marken" }, [
          cell("is-entry", "Basisszenario", sc.direction === "BEARISH" ? "Abwärts" : "Ohne klare Richtung", "kein Einstieg ausgewiesen"),
          cell("is-inv", "Ungültig laut Methode", typeof invPrice === "number" ? usd(invPrice) : null, typeof invPrice === "number" ? "Schluss darüber: Abwärtsszenario ungültig" : null)]),
        el("p", { class: "q-scenario-note", text: "Das technische Basisszenario vom " + X.dateDe(ws.asOf) + " zeigt " + (sc.direction === "BEARISH" ? "abwärts" : "keine klare Richtung") + ". Quant weist dafür keinen Einstieg aus – ein Setup ist hier eine Aufwärts-Situation. Keine Empfehlung." })]));
      return;
    }
    /* UI-Konzept 23.10.2026 - Ansicht 5: Stufenleiste (Kein Setup bis Setup bestaetigt), Status mit Zaehlung der
       Bedingungen, darunter die Marken als Zeilen (Wert rechts). Die Bedingungen im Einzelnen, der
       Ausloeser, der Verlauf und die Herkunft der Marken stehen in EINEM Aufklapper. */
    var conds = st.conditions || [], met = conds.filter(function (c) { return c.state === "MET"; }).length;
    var statusSub = st.state === "UNAVAILABLE" ? "Für diese Aktie liegt keine Setup-Beobachtung vor."
      : conds.length ? (met === conds.length ? "Alle " + conds.length + " Bedingungen erfüllt." : met + " von " + conds.length + " Bedingungen erfüllt.") : (st.where || "");
    var kids = [el("div", { class: "q-setup-head" }, [el("h2", {}, [el("strong", { text: "Setup" })]),
        el("span", { class: "q-status " + (on ? "is-on" : st.state === "UNAVAILABLE" ? "" : "is-wait"), text: status })]),
      setupStepper(st),
      el("div", { class: "qv2-status tone-" + (on ? "good" : st.state === "UNAVAILABLE" ? "unknown" : "neutral") }, [
        el("span", { class: "qv2-status-ico", "aria-hidden": "true" }, [ico(on ? "check" : st.state === "UNAVAILABLE" ? "flat" : "clock")]),
        el("span", {}, [el("b", { text: status }), el("small", { text: statusSub })])]),
      /* Wortwahl (docs/legal/WORTWAHL.md, Konzept 2026-11 Entscheidung 5): Zone und Ungültig-Marke laut Methode,
         keine Ziele und kein Abstandsverhältnis in der Oberfläche; die Daten bleiben unberührt. */
      el("div", { class: "q-levels qv2-levels", role: "group", "aria-label": "Marken laut Methode" }, [
        cell("is-entry", "Zone laut Methode", sc && sc.entry ? zone(sc.entry) : null, sc && sc.entry ? ENTRY_WORDS[sc.entryStatus] || "Zone laut Szenario" : null),
        cell("is-inv", "Ungültig-Marke laut Methode", typeof invPrice === "number" ? usd(invPrice) : null, typeof invPrice === "number" ? "Schluss darunter: Szenario ungültig" : null)])];
    var deep = [];
    /* "Bestaetigt wenn": der Ausloeser des Szenarios (Satz der Szenario-
       Engine) und die offenen Bedingungen der naechsten Setup-Stufe. Dazu,
       was den Zustand verbessert und was ihn verschlechtert - beides aus
       der Setup-Kaskade, nichts hinzugedacht. */
    var nx = st.next, inv = st.invalidation;
    var trigger = sc && sc.confirmation ? sc.confirmation : null;
    var better = nx && nx.conditions ? nx.conditions : [], worse = inv && inv.conditions ? inv.conditions : [];
    if (better.length || worse.length) deep.push(el("div", { class: "q-moves" }, [
      el("div", { class: "is-up" }, [el("b", { text: "Was müsste als Nächstes passieren?" }), condCheck(better, "Keine offene Bedingung für eine höhere Stufe.")]),
      el("div", { class: "is-down" }, [el("b", { text: "Was würde das Setup ungültig machen?" }), condCheck(worse, "Keine tragende Bedingung veröffentlicht.")])]));
    if (trigger || (nx && nx.text)) deep.push(el("div", { class: "q-trigger" }, [el("span", { text: "Bestätigt wenn" }),
      trigger ? el("p", { text: trigger }) : null, nx && nx.text ? el("p", { class: "qx-small", text: nx.text }) : null]));
    if (lifecycleNote) deep.push(lifecycleNote);
    deep.push(el("p", { class: "qx-small", text: sc
      ? "Szenario der technischen Auswertung vom " + X.dateDe(ws.asOf) + " (" + sc.label + ", " + sc.status + "). Die Marken zeigen, wo das Szenario laut Methode ansetzt und ungültig wird – keine Empfehlung, keine Order."
      : technical && technical.state === "AVAILABLE" && technical.fullWorkspace && !ws ? "Die Szenario-Marken werden geladen …"
      : "Zone und Ungültig-Marke laut Methode rechnet Quant nur für Titel mit vollständiger technischer Auswertung – für diesen Titel liegt sie nicht vor. " + (typeof invPrice === "number" ? "Die Invalidation stammt aus der Setup-Beobachtung." : "Quant setzt keine Ersatzwerte.") }));
    /* "Chartbild öffnen" steht einmal - in der Kursstruktur (#technik) direkt darunter. */
    kids.push(el("details", { class: "vu-more q-setup-more" }, [el("summary", { text: conds.length ? "Alle " + conds.length + " Bedingungen und wie die Marken entstehen" : "Bedingungen und wie die Marken entstehen" }), el("div", { class: "vu-more-body q-setup-body" }, deep)]));
    host.replaceChildren(el("div", { class: "q-setup" }, kids));
  }

  /* Die sieben Eigenschaften als Kacheln (Kopf des Faktor-Kapitels). */
  function factorTiles(vm) {
    return el("div", { class: "q-factor-tiles" }, vm.factors.map(function (f) {
      var ok = f.state === "AVAILABLE";
      return el("a", { class: "q-ftile tone-" + f.tone, href: "#faktor-" + f.id, "aria-label": f.name + ": " + (ok ? Math.round(f.score) + " von 100, " + (f.word || f.label) : "nicht bewertbar") }, [
        el("span", { text: f.name }), el("b", { class: "num", text: ok ? String(Math.round(f.score)) : "–" }),
        ok ? el("i", { style: "--v:" + Math.max(2, Math.min(100, f.score)) + "%", "aria-hidden": "true" }) : null,
        el("small", { text: ok ? (f.word || f.label) : "nicht bewertbar" })]);
    }));
  }

  /* "Was ist jetzt wichtig?" - die Radar-Ereignisse dieser Aktie, ihr
     naechster Schritt und die historische Evidenz in einer Zeile. */
  var Radar = global.VUQuantRadar;
  function eventLine(e) {
    var t = Radar && Radar.TYPE[e.eventType];
    return el("li", { class: "q-ev tone-" + (e.direction || (t && t.tone) || "info") }, [
      el("b", { text: t ? t.label : e.eventType }), el("span", { text: e.explanation }), el("small", { text: X.dateDe(e.occurredAt) })]);
  }
  function nowContent(ticker, radar, lc) {
    var out = [];
    var card = radar && radar.state === "AVAILABLE" ? radar.card : null;
    if (card && card.events.length) {
      out.push(el("ul", { class: "q-events" }, card.events.map(eventLine)));
    } else if (radar && radar.state === "AVAILABLE") {
      out.push(el("p", { class: "q-now-none", text: "Zum letzten Stand (" + X.dateDe(radar.radarAsOf) + ") meldet Quant für diese Aktie keine neue Veränderung." }));
    }
    if (card && card.next && card.next.open && card.next.open.length) {
      out.push(el("p", { class: "q-now-line" }, [el("b", { text: "Nächster Schritt: " }), el("span", { text: "Für „" + lifecycleLabel(card.next.state) + "“ " + (card.next.open.length === 1 ? "fehlt noch eine von " : "fehlen noch " + card.next.open.length + " von ") + card.next.total + " Bedingungen." })]));
    }
    /* UI-Konzept 23.10.2026: Setup-Stufe und Rueckblick (getestet mit Markt, beobachtet ohne Markt) stehen in ihren
       Bereichen "Setup & Strategie" und "Historischer Vergleich" - hier keine Doppelnennung. */
    void lc;
    return out.length ? out : [el("p", { class: "qx-small", text: "Für diese Aktie liegt kein Radar-Stand vor." })];
  }
  function lifecycleLabel(id) {
    var l = Radar ? Radar.LIFECYCLE.filter(function (x) { return x.id === id; })[0] : null;
    return l ? l.label : id;
  }
  /* Der Lebenszyklus als Leiste: entscheidbare Stufen und - gedimmt - die
     Verlaufsstufen, die noch nicht freigeschaltet sind. */
  function lifecycleView(lc) {
    if (!lc || lc.state !== "AVAILABLE" || !Radar) return null;
    /* entscheidbare Stufen in Reihenfolge: was vor der aktuellen liegt, ist erreicht (is-past) */
    var steps = Radar.LIFECYCLE.filter(function (x) { return x.id !== "NO_SETUP" && x.tier !== "PATH_DEPENDENT"; }).map(function (x) { return x.id; });
    return el("div", { class: "q-lifecycle" }, [
      /* VU3-Finalisierung: sichtbar sind die entscheidbaren Stufen; die noch nicht freigeschalteten stehen im Aufklapper. */
      el("ol", { "aria-label": "Lebenszyklus eines Setups" }, Radar.LIFECYCLE.filter(function (x) { return x.id !== "NO_SETUP" && (x.tier !== "PATH_DEPENDENT" || x.id === lc.current); }).map(function (x) {
        var now = x.id === lc.current, past = steps.indexOf(x.id) >= 0 && steps.indexOf(x.id) < steps.indexOf(lc.current);
        return el("li", { class: (now ? "is-now " : past ? "is-past " : "") + (x.tier === "PATH_DEPENDENT" ? "is-closed" : ""), "aria-current": now ? "step" : null }, [el("span", { text: x.label })]);
      })),
      el("p", { class: "qx-small", text: (lc.current === "NO_SETUP" ? "Derzeit kein Setup" : lifecycleLabel(lc.current) + " " + (lc.sinceIsLowerBound ? "mindestens seit " : "seit ") + X.dateDe(lc.since)) +
        (lc.previous ? " · vorher " + lifecycleLabel(lc.previous) + " (" + X.dateDe(lc.previousAsOf) + ")" : "") +
        "." }), moreText("Weitere Stufen, noch nicht freigeschaltet", "Die Stufen " + Radar.LIFECYCLE.filter(function (x) { return x.tier === "PATH_DEPENDENT" && x.id !== lc.current; }).map(function (x) { return "„" + x.label + "“"; }).join(", ") + " brauchen eine längere Beobachtungsreihe und sind noch nicht freigeschaltet (" + (lc.snapshots || []).length + " veröffentlichte Stichtage).")]);
  }

  /* Daten & Grenzen: ohne eigene Ueberschrift - was fehlt, steht sichtbar; Quellen und Stand in "Daten & Methodik". */
  function limitsSection(kids, id) { return el("section", { class: "qx-section qx-limits qv-limits", id: id }, kids); }

  /* UI-Konzept 23.10.2026, iPhone: die Bereiche 2-6 liegen wie im Mockup nebeneinander und werden gewischt (eine Seite,
     keine Unterseiten). Die Pillenleiste darueber springt zum Bereich; die Hoehe folgt dem sichtbaren Bereich, damit
     unter einem kurzen Bereich kein Leerraum steht. Breit (ab 760 px) bleibt das Raster - dort tut diese Funktion nichts. */
  function deck(grid, onSelect) {
    var mq = global.matchMedia ? global.matchMedia("(max-width: 759px)") : null, active = null, raf = 0;
    var ro = global.ResizeObserver ? new global.ResizeObserver(function () { fit(); }) : null;
    /* Redesign 2027 (Folie Q07): eine lange Seite mit Sprung-Chips statt seitlich wischbarer Karten. */
    function on() { return false; }
    function cards() { return Array.prototype.filter.call(grid.children, function (n) { return n.tagName === "SECTION"; }); }
    function fit() { grid.style.height = on() && active ? active.offsetHeight + "px" : ""; }
    function pick() {
      raf = 0;
      if (!on()) { if (active && ro) ro.unobserve(active); active = null; fit(); return; }
      var x = grid.scrollLeft, best = null, d = Infinity;
      cards().forEach(function (c) { var dd = Math.abs(c.offsetLeft - x); if (dd < d) { d = dd; best = c; } });
      if (best && best !== active) {
        if (active && ro) ro.unobserve(active);
        active = best; if (ro) ro.observe(active);
        onSelect(best.id);
      }
      fit();
    }
    function later() { if (!raf) raf = (global.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(pick); }
    grid.addEventListener("scroll", later, { passive: true });
    if (mq && mq.addEventListener) mq.addEventListener("change", later);
    setTimeout(pick, 0);
    return { on: on, refresh: later, current: function () { return active ? active.id : null; }, dispose: function () { if (ro) ro.disconnect(); if (mq && mq.removeEventListener) mq.removeEventListener("change", later); } };
  }

  /* ------------------------------------------------ Konzept Quant 2026-11 (QX05): drei Sätze, Kapitel, ähnliches Profil */
  /* Plausibilitätsprüfung 13.11.2026: Die Werte mischen Branche (70 %) und Gesamtmarkt (30 %); kein Satz behauptet einen Rang unter allen US-Aktien. */
  var STRONG_SAY = { profitability: "Verdient besser als die meisten vergleichbaren Firmen", growth: "Ist stärker gewachsen als die meisten vergleichbaren Firmen", quality: "Bilanz und Gewinn sind solider als bei den meisten vergleichbaren Firmen",
    momentum: "Der Kurs lief besser als bei den meisten vergleichbaren Firmen", value: "Preis ist niedriger als bei den meisten vergleichbaren Firmen", risk: "Der Kurs ist ruhiger als bei den meisten vergleichbaren Firmen" };
  var WEAK_SAY = { profitability: "Verdient weniger als die meisten vergleichbaren Firmen", growth: "Ist langsamer gewachsen als die meisten vergleichbaren Firmen", quality: "Bilanz oder Gewinn sind weniger solide", momentum: "Der Kurs lief schwächer als bei den meisten vergleichbaren Firmen",
    value: "Preis ist höher als bei den meisten vergleichbaren Firmen", risk: "Der Kurs schwankt stärker als bei den meisten vergleichbaren Firmen" };
  var LOWER = { profitability: "verdient gut", growth: "ist stark gewachsen", quality: "hat einen gedeckten, stabilen Gewinn", momentum: "der Kurs lief gut", value: "hat einen niedrigen Preis im Branchenvergleich", risk: "hat einen für die Branche ruhigen Kurs" };
  /* Mittelfeld: weder „besser“ noch „schwächer als die meisten“ – der Satz nennt Wert und Lage (Befund 29.11.2026: „Schwäche ● Mittel:
     Der Kurs lief schwächer als bei den meisten …“ bei Rang 55). */
  function midSay(f) { return f.name + " (" + Math.round(f.score) + "): im Mittelfeld der bewerteten Aktien, weder Stärke noch Schwäche."; }
  function rankOf(f) { return typeof f.position === "number" ? f.position : f.score; }
  /* Quant in drei Sätzen: Stärke, Schwäche, Zuletzt – aus den vorhandenen Faktor- und Veränderungsdaten, keine neue Rechnung. */
  function storyCard(vm) {
    var U = global.VUUI;
    if (!U || vm.factorState !== "AVAILABLE") return null;
    var rated = vm.factors.filter(function (f) { return f.state === "AVAILABLE" && f.id !== "revisions"; }).sort(function (a, b) { return rankOf(b) - rankOf(a) || b.score - a.score; });   /* nach Rang: nur er ist zwischen Eigenschaften vergleichbar (wie quant/engines/plain-verdict.js) */
    if (rated.length < 2) return null;
    var rows = [], top = rated[0], low = rated[rated.length - 1], second = rated[1];
    var pct = top.rank && typeof top.rank.share === "number" ? Math.min(99, Math.floor(top.rank.share * 100)) : null;
    var topKind = stageKind(top), lowKind = stageKind(low);
    var strong = topKind === "strong" ? (pct != null && STRONG_SAY[top.id] ? STRONG_SAY[top.id].replace("{p}", pct) : top.name + " " + Math.round(top.score)) +
      (second && stageKind(second) === "strong" ? ", " + LOWER[second.id] + " (" + Math.round(second.score) + ")" : "") + "."
      : topKind === "weak" ? (WEAK_SAY[top.id] || top.name) + " (" + Math.round(top.score) + ")."
        : topKind === "mid" ? midSay(top) : top.name + " " + Math.round(top.score) + ".";
    /* Klickentwurf 17.11.2026: drei Karten zum Wischen – Etikett, Wort groß (Stufe mit Zeichen), Satz; die erste neongrün. */
    /* „Stärke“ und „Schwäche“ heißen die Karten nur, wenn die Stufe es trägt; sonst nennt die Karte den höchsten bzw. niedrigsten Rang. */
    rows.push([topKind === "strong" ? "Stärke" : "Höchster Rang", stageMark(top) + " " + stageWord(top), strong, topKind === "none" ? "mid" : topKind]);
    var weakWhy = low.why && (String(low.why).match(/Schwach: ([^.]+)/) || [])[1];
    if (lowKind === "weak") rows.push(["Schwäche", stageMark(low) + " " + stageWord(low), (WEAK_SAY[low.id] || low.name) + " (" + Math.round(low.score) + ")" + (weakWhy ? ": " + weakWhy + "." : "."), "weak"]);
    else if (lowKind === "mid") rows.push(["Niedrigster Rang", stageMark(low) + " " + stageWord(low), midSay(low), "mid"]);
    var ch = vm.change && vm.change.state === "AVAILABLE" ? vm.change.items : [];
    var moved = ch.filter(function (i) { return i.tone === "bad"; })[0] || ch.filter(function (i) { return i.tone === "good"; })[0];
    if (moved) {
      var nb = ch.filter(function (i) { return i.tone === "bad"; }).length, ng = ch.filter(function (i) { return i.tone === "good"; }).length;
      rows.push(["Zuletzt", nb >= ng ? nb + " von " + ch.length + " schlechter" : ng + " von " + ch.length + " besser", moved.text + (/[.!?]$/.test(moved.text) ? "" : "."), nb >= ng ? "weak" : "strong"]);
    }
    var box = el("section", { class: "qk-story qk-block", "aria-label": "Quant in drei Sätzen" });
    box.innerHTML = '<div class="qk-sh"><h2>Quant in drei Sätzen</h2></div><div class="qk-rail" role="list" tabindex="0" aria-label="Quant in drei Sätzen">' + rows.map(function (r, i) {
      return '<div role="listitem" class="qk-story-r' + (i === 0 ? " is-lime" : "") + '" data-kind="' + r[3] + '"><span class="vu-ltag">' + U.esc(r[0]) + '</span><b class="vu-num qk-story-w">' + U.esc(r[1]) + "</b><p>" + U.esc(r[2]) + "</p></div>";
    }).join("") + "</div>";
    return box;
  }
  var CHAP_KEY = "vu.quant.kapitel.v1";
  function chapOpen() { try { var v = JSON.parse(global.localStorage.getItem(CHAP_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function chapRemember(id, open) { try { var l = chapOpen().filter(function (x) { return x !== id; }); if (open) l.push(id); global.localStorage.setItem(CHAP_KEY, JSON.stringify(l)); } catch (e) { /* privat oder voll */ } }
  /* Sechs Kapitel, standardmäßig zugeklappt; offene merkt sich das Gerät (gleiches Muster wie Discover). Die Inhalte der
     bisherigen Abschnitte wandern unverändert hinein. */
  function chapterize(grid, vm, ticker, displayName, s) {
    var U = global.VUUI;
    if (!U) return null;
    var pc = vm.proCon || { pro: [], con: [], middle: [] };
    var ch = vm.change && vm.change.state === "AVAILABLE" ? vm.change.items : [];
    var st = vm.strategy, styleN = st && st.state === "AVAILABLE" ? 1 + st.others.length : 0;
    var fit = st && st.state === "AVAILABLE" ? [st.best].concat(st.others).filter(function (p) { var cs = p.conditions || (p.met || []).concat(p.notMet || [], p.open || []); return cs.length && cs.every(function (c) { return c.state === "MET"; }); }).length : 0;
    var near = st && st.state === "AVAILABLE" ? [{ conditions: (st.best.met || []).concat(st.best.notMet || [], st.best.open || []) }].concat(st.others).filter(function (p) { return p.conditions.filter(function (c) { return c.state !== "MET"; }).length === 1; }).length : 0;
    var same = vm.replay && (vm.replay.levels || []).filter(function (l) { return l.id === "SAME_STOCK"; })[0];
    var name = String(displayName || ticker).replace(/,?\s+(Inc\.?|Corp(oration)?\.?|Ltd\.?|plc|Co\.?)$/i, "");
    var plural = function (n, a, b) { return n + " " + (n === 1 ? a : b); };
    var CH = [
      ["einordnung", "Die " + VM.nWord() + " Eigenschaften im Detail", "Belege bis zu den Rohdaten", "grid"],
      ["dafuer", "Stärken und Schwächen laut Kennzahlen", plural(pc.pro.length, "Stärke", "Stärken") + " · " + plural(pc.con.length, "Schwäche", "Schwächen") + " · " + pc.middle.length + " im Mittelfeld", "pie"],
      ["veraenderung", "Was hat sich bewegt?", ch.length ? ch.filter(function (i) { return i.tone === "good"; }).length + " besser · " + ch.filter(function (i) { return i.tone === "bad"; }).length + " schlechter" : "Zuletzt keine gemessene Veränderung", "pulse"],
      ["setup", "Anlagestile und Setup", styleN ? fit + " von " + styleN + " Stilen erfüllt" + (near ? " · " + near + " knapp verfehlt" : "") : "Setup und Anlagestile", "target"],
      ["historie", "Früher bei " + name, same && same.state === "AVAILABLE" ? same.episodes + " ähnliche Lagen · Forschung" : "Rückblick · Forschung", "book"],
      ["zahlen", "Geschäftszahlen", "Umsatz, Marge, Bewertung · Zahlen", "bars"]];
    var opened = chapOpen(), host = el("div", { class: "qk-chaps qk-block", id: "kapitel" }), n = 0;
    /* Klickentwurf 17.11.2026: „Kapitel“ mit Anzahl rechts, die Kapitel als Zeilen einer Karte (Nummer im Kreis, Titel, Satz, Pfeil). */
    host.innerHTML = '<div class="qk-sh"><h2>Kapitel</h2><button type="button" class="qk-all"><span class="qk-all-n"></span> ' + U.glyph("next", 13) + '<span class="vu-visually-hidden"> Kapitel: alle öffnen oder schließen</span></button></div><div class="qk-tile qk-chap-list"></div>';
    var allBtn = host.querySelector(".qk-all"), list = host.querySelector(".qk-chap-list");
    if (allBtn) allBtn.addEventListener("click", function () { var all = host.querySelectorAll("details.qk-chap"), open = Array.prototype.some.call(all, function (d) { return !d.open; }); all.forEach(function (d) { d.open = open; }); });
    CH.forEach(function (c) {
      var sec = grid.querySelector("#" + c[0]) || host.querySelector("#" + c[0]);
      if (!sec) return;
      n++;
      var d = el("details", { class: "qk-chap qv3-more", dataset: { chap: c[0] } });
      if (opened.indexOf(c[0]) >= 0) d.open = true;
      var sum = el("summary", {});
      sum.innerHTML = '<span class="qk-chap-n">' + n + '</span><span class="qk-chap-t"><b>' + U.esc(c[1]) + "</b><span>" + U.esc(c[2]) + "</span></span>" + U.glyph("next", 16);
      var body = el("div", { class: "qk-chap-b" });
      /* Ein Abschnitt, der in einer anderen Karte steckt (Geschäftszahlen in den Eigenschaften), zieht allein um. */
      body.append(sec);
      d.append(sum, body);
      d.addEventListener("toggle", function () { chapRemember(c[0], d.open); });
      list.append(d);
    });
    host.querySelector(".qk-all-n").textContent = String(n);
    return n ? host : null;
  }
  /* Ähnliches Profil: kleinster Abstand über die sechs Eigenschaften, nur Aktien mit vollständigem Profil. */
  function similarProfiles(host, vm, ticker, displayName, ctx) {
    var U = global.VUUI;
    if (!U || vm.factorState !== "AVAILABLE") return;
    var K = U.PROFILE.keys.slice(0, 6), me = VM.profileValues(vm.factors);
    if (K.some(function (k) { return me[k] == null; })) return;
    Promise.all([ctx.api.getFactorEvidenceScreening().catch(function () { return null; }), ctx.loadNames ? ctx.loadNames().catch(function () { return null; }) : null]).then(function (r) {
      var scr = r[0]; if (!scr || scr.state !== "AVAILABLE" || !host.isConnected) return;
      var near = scr.rows.filter(function (row) { return row.ticker !== ticker; }).map(function (row) {
        var v = VM.profileValues(row), d = 0;
        for (var i = 0; i < K.length; i++) { if (v[K[i]] == null) return null; d += Math.pow(v[K[i]] - me[K[i]], 2); }
        return { t: row.ticker, v: v, d: d };
      }).filter(Boolean).sort(function (a, b) { return a.d - b.d; }).slice(0, 5);
      if (!near.length) return;
      var nm = function (t) { return String((ctx.names && ctx.names[t]) || t).replace(/,?\s+(Inc\.?|Corp(oration)?\.?|Ltd\.?|plc|Co\.?)$/i, ""); };
      var best = function (v) { var k = K.slice().sort(function (a, b) { return v[b] - v[a]; })[0]; return U.PROFILE.label[k] + " " + Math.round(v[k]); };
      host.innerHTML = '<div class="qk-sh"><h2>Ähnliches Profil</h2></div><p class="qk-sub">Aktien, deren ' + VM.nWord() + ' Eigenschaften ' + U.esc(String(displayName || ticker).replace(/,?\s+(Inc\.?|Corp(oration)?\.?|Ltd\.?|plc|Co\.?)$/i, "")) + " am nächsten liegen.</p>" +
        '<div class="qk-rail" role="list" tabindex="0" aria-label="Ähnliches Profil">' + near.map(function (x) {
          return '<div role="listitem"><a class="qk-pc" href="' + U.esc(X.routes.aktie(x.t)) + '"' + X.stockAttrs(x.t, nm(x.t)) + '>' + U.logo(x.t) + '<b class="qk-pc-n">' + U.esc(nm(x.t)) + '</b><span class="qk-pc-t">' + U.esc(x.t) + '</span><span class="qk-pc-p">' + U.profileMini(x.v, { width: 110, height: 34 }) + '</span><span class="qk-pc-c">' + U.esc(best(x.v)) + "</span></a></div>";
        }).join("") + "</div>" + '<p class="vu-xs vu-mu qk-foot">Rang im Vergleich zu allen bewerteten US-Aktien, Stand ' + U.esc(X.dateDe(scr.asOf || "")) + ". Keine Anlageempfehlung.</p>";
    });
  }

  /* Europäische Titel (Owner 22.12.2026: „wie eine neue US-Aktie“, kein eigenes Design): dieselben Dienste, nur die Quellen je
     Titel kommen aus app/stock-europe-source.js in der Form der US-Quellen. Was dort nicht geführt wird (Setup, Anlagestil,
     Historie, Radar, Kursstruktur), antwortet leer – die Seite zeigt es so wie bei jeder Aktie ohne diese Daten. */
  function europeApi(api, src, id) {
    var out = Object.create(api), eu = src.stock(id).catch(function () { return null; }), none = function () { return Promise.resolve(null); };
    ["getUniverseEntry", "getIntelligenceBrief", "getSetupObservation", "getStrategyMatch", "getAssignmentChange", "getTechnicalIntelligence", "getPatternMatch",
      "getHistoricalCases", "getRadarCard", "getSetupLifecycle", "getSignalTracking", "getTechnicalWorkspace", "getRealtimeCapability"].forEach(function (k) { out[k] = none; });
    out.europe = eu;
    out.getStockIntelligence = function () { return eu.then(function (x) { return x ? x.stock : { state: "UNAVAILABLE", identityState: "UNAVAILABLE", reason: "INVALID_IDENTITY" }; }); };
    out.getFactorEvidence = function () { return eu.then(function (x) { return x ? x.factors : null; }); };
    return out;
  }

  /**
   * @param {HTMLElement} main
   * @param {string} ticker
   * @param {object} ctx {api, distribution(): Promise, patternWords(): Promise}
   * @returns {function} dispose
   */
  async function render(main, ticker, ctx) {
    var api = ctx.api, disposers = [];
    var EU = global.QXEuropeStock && global.QXEuropeStock.isEuropeId(ticker) ? global.QXEuropeStock : null;
    if (EU) api = europeApi(api, EU, ticker);
    /* Stile der Aktienseite laden parallel zu den Daten (app.js#QXLoadStockCss); gezeichnet wird erst mit ihnen. */
    var cssReady = global.QXLoadStockCss ? global.QXLoadStockCss() : Promise.resolve(true);
    var early = global.VUQuantBoot && global.VUQuantBoot.get(ticker, main);
    if (early && !EU) earlyProfile(early, api, ticker, cssReady);
    var page = early ? early.article : el("article", { class: "qx-stock q-stock qv-stock" });
    page.classList.add("qk");
    if (!early) main.append(page);
    /* Klickentwurf 17.11.2026: auf der Modul-Aktienseite keine Reiterzeile des Rahmens (Anlagestile, Aktien, Meldungen …). Nur diese
       Route: wer sie verlässt, bekommt die Reiter zurück (die Startseite setzt ihren eigenen Modus danach, pages.js#qpTabsMode). */
    var H = document.documentElement, stockRoute = /^#\/aktie\/[^/?]+(?:\?|$)/;
    if (H && H.setAttribute && global.addEventListener) {
      H.setAttribute("data-vu-tabs", "inhalt");
      var tabsBack = function () { if (!stockRoute.test(global.location.hash || "")) { if (H.getAttribute("data-vu-tabs") === "inhalt") H.removeAttribute("data-vu-tabs"); global.removeEventListener("hashchange", tabsBack); } };
      global.addEventListener("hashchange", tabsBack);
    }
    var heroHost = early ? early.heroHost : el("div", { class: "qx-hero-host" }), bodyHost = early ? early.bodyHost : el("div", { class: "qx-body-host" }, [X.loading("Analyse wird geladen …")]);
    if (!early) { heroHost.setAttribute("aria-busy", "true"); if (global.VUUI && global.VUUI.skeleton) heroHost.innerHTML = global.VUUI.skeleton("head"); page.append(heroHost, bodyHost); }

    var entryP = api.getUniverseEntry(ticker).catch(function () { return null; });
    var s = await Promise.resolve(ctx.takePrefetched && ctx.takePrefetched(ticker)).catch(function () { return null; });
    if (!s) s = await api.getStockIntelligence(ticker).catch(function () { return null; });
    if (early) early.authoritative = true;
    /* Europa: das Kürzel der Börse (SAP.DE) steht, wo bei US-Aktien das Kürzel steht; Schlüssel der Seite bleibt die securityId. */
    var eu = EU ? await api.europe : null, sym = eu ? eu.stock.ticker : ticker;
    if (!s) { heroHost.replaceChildren(); heroHost.setAttribute("aria-busy", "false"); X.recent.add(ticker); bodyHost.replaceChildren(X.notice("Daten derzeit nicht verfügbar", "Die Daten dieses Titels konnten gerade nicht geladen werden. Bitte versuche es später erneut.")); return function () {}; }
    /* Variante B (05.11.2026): ein belegtes Nicht-Aktien-Papier (ETF, Fonds, Anleihe) ist im Verzeichnis, aber nicht
       im Aktien-Produktuniversum. Absage mit Name und Papierart statt "nicht gefunden" - keine Kurse, keine Aktienaussage. */
    if (s.reason === "OUTSIDE_EQUITY_UNIVERSE" && s.instrument) {
      var inst = s.instrument, ART = { ETF: "ETF", ETN: "ETN", FUND: "Fonds", CEF: "geschlossener Fonds", DEBT: "Anleihe", WARRANT: "Optionsschein", RIGHT: "Bezugsrecht", UNIT: "Unit", PREFERRED: "Vorzugsaktie" };
      var art = ART[inst.securityClass] || "keine Stammaktie";
      document.title = (inst.name ? inst.name + " (" + ticker + ")" : ticker) + " – keine Aktie · Vision Universe®";
      heroHost.replaceChildren(); heroHost.setAttribute("aria-busy", "false");
      heroHost.append(el("section", { class: "v2-message" }, [
        el("h1", { class: "qx-h1", text: inst.name || ticker }),
        el("p", { class: "qx-sub", text: ticker + (inst.exchange ? " · " + inst.exchange : "") }),
        el("span", { class: "dx-index-badge qx-tag", text: art })]));
      bodyHost.replaceChildren(X.notice("„" + ticker + "“ ist ein " + art + ", keine Aktie",
        "Vision Universe analysiert in Quant US-Aktien mit belegten Kurs- und Geschäftszahlen. " + (inst.name || ticker) + " ist laut Wertpapierstamm ein " + art +
        " und gehört deshalb nicht zum Analyseuniversum: keine Faktoren, keine Kennzahlen und keine Aktienaussage. Das Papier bleibt in der Suche auffindbar, damit klar ist, warum es hier fehlt."),
        X.actions([X.btn("Aktie suchen", X.routes.stocks())]));
      return function () {};
    }
    if (s.identityState === "UNAVAILABLE" || (s.state !== "AVAILABLE" && s.reason === "INVALID_IDENTITY")) {
      heroHost.replaceChildren(); heroHost.setAttribute("aria-busy", "false");
      heroHost.append(el("section", { class: "v2-message" }, [el("h1", { class: "qx-h1", text: "Aktie nicht gefunden" })]));
      bodyHost.replaceChildren(X.notice("„" + ticker + "“ ist nicht im Analyseuniversum", "Quant analysiert US-Aktien mit belegten Kurs- und Geschäftszahlen. Fonds und ETFs wie SPY oder QQQ gehören nicht dazu – ihre Kurse findest du in Discover. Prüfe sonst das Kürzel oder suche nach dem Namen."),
        X.actions([X.btn("Aktie suchen", X.routes.stocks())]));
      return function () {};
    }
    X.recent.add(ticker);
    document.title = (s.name && s.name !== sym ? s.name + " (" + sym + ")" : sym) + " – Quant-Analyse · Vision Universe®";
    var displayName = X.companyName(s) === "Firmenname nicht veröffentlicht" ? null : s.name;

    /* ---------------------------------------------------------- Kopf
       VU3: der einheitliche Aktienkopf (VUStockNavigator.head, assets/stock-navigator.js) - Logo, Name, Kuerzel,
       EIN Kurs mit Art und Datum, darunter der Navigator der sieben Analysewelten. Der Kurs ist der
       veroeffentlichte Schlusskurs der Quant-Auswertung (s.price, Tagesreihe). Nur ein LAUFENDER Handelstag
       ersetzt ihn - dann mit "Live" bzw. "Verzögert" und Uhrzeit (onPrice des Charts). Der Chart darunter zeigt
       den Verlauf, aber keinen zweiten Kurs. Ohne Navigator-Skripte (Tests, Ausfall) zeichnet die Seite
       denselben Kopf ohne Navigator. */
    /* Klickentwurf 17.11.2026: „Beobachten“ als runder Herz-Knopf rechts neben dem Namen (wie der gemeinsame Kopf); dieselbe Liste
       QX.watch, Zustand über aria-pressed, Wort im Namen des Knopfs. */
    function watchText(on) { return on ? sym + " beobachtet – nicht mehr beobachten" : sym + " beobachten"; }
    var watchBtn = el("button", { type: "button", class: "vu-shead-heart v2-watch-button qx-watch", "aria-pressed": X.watch.has(ticker) ? "true" : "false",
      "aria-label": watchText(X.watch.has(ticker)), title: X.watch.has(ticker) ? "Beobachtet" : "Beobachten" });
    watchBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.3-9.4C1.4 8 3.6 4.5 7 4.5c2 0 3.7 1.1 5 3 1.3-1.9 3-3 5-3 3.4 0 5.6 3.5 4.3 7.1C19.5 16.4 12 21 12 21z"/></svg>';
    watchBtn.addEventListener("click", function () { var on = X.watch.toggle(ticker); watchBtn.setAttribute("aria-pressed", on ? "true" : "false"); watchBtn.setAttribute("aria-label", watchText(on)); watchBtn.title = on ? "Beobachtet" : "Beobachten"; });
    var eodBars = s.chart && s.chart.state === "AVAILABLE" ? (s.chart.bars || []) : [];
    var eod = eodBars.map(function (b) { return [b.date, b.close]; });
    var last = eod.length ? eod[eod.length - 1] : null, prev = eod.length > 1 ? eod[eod.length - 2] : null;
    /* Der Kurs im Kopf ist der veroeffentlichte Kurs des Dienstes - ohne
       zweiten Weg zur Zahl. Ist die Anzeige nicht freigegeben, bleibt sie es,
       auch wenn eine Reihe geladen waere. */
    var priceAllowed = !(s.price && s.price.reason === "DISPLAY_NOT_PERMITTED");
    if (!priceAllowed) { eod = []; last = null; prev = null; }
    var hasDailyPrice = priceAllowed && s.price && typeof s.price.value === "number";
    var closePrice = hasDailyPrice ? { value: s.price.value, currency: eu ? s.price.currency : "USD", changePct: last && prev && prev[1] > 0 ? (last[1] / prev[1] - 1) * 100 : null,
      changeLabel: "zum Vortag", kind: "close", at: X.dateDe(s.price.asOf || (last && last[0]) || s.asOf) } : null;
    var noPrice = [el("b", { class: "qx-quote-none", text: priceAllowed ? "Kein Kurs veröffentlicht" : "Kurs nicht freigegeben" }),
      el("small", { text: priceAllowed ? "Für diesen Titel liegt kein veröffentlichter Kurs vor." : VM.reasonText("DISPLAY_NOT_PERMITTED") })];
    /* Art und Gattungszahl aus dem Eintrag DIESES Titels (Ausschnitt der Liste, bereits fuer den Dienst geladen) -
       nicht aus der ganzen Liste (126 KB), die diese Seite sonst nur dafuer lud. */
    var entry = (await entryP) || {};
    await cssReady;
    var kind = s.securityType || entry.t || null;
    var KIND = { ETF: "ETF", PREFERRED: "Vorzugsaktie", ADR: "ADR (Hinterlegungsschein)" };
    var tags = [kind && kind !== "COMMON_STOCK" ? el("span", { class: "dx-index-badge qx-tag", text: KIND[kind] || "keine Stammaktie" }) : null,
      entry.il > 1 ? el("span", { class: "dx-index-badge qx-tag", text: "eine von " + entry.il + " Aktiengattungen" }) : null].filter(Boolean);
    var idLine = [el("b", { text: sym }), s.industry ? el("span", { text: s.industry }) : null].concat(tags).filter(Boolean);
    var hero = early ? early.hero : el("div", { class: "qx-stock-hero qv-head" });
    if (!early) heroHost.replaceChildren(hero); heroHost.setAttribute("aria-busy", "false");
    var SN = global.VUStockNavigator, SCX = global.VUCore && global.VUCore.StockContext, headApi = null, quote = null;
    try {
      if (early && early.headApi) { headApi = early.headApi; headApi.setPrice(closePrice); headApi.el.querySelector(".vu-shead-actions").replaceChildren(watchBtn); }
      else if (SN && SN.head && SCX) headApi = SN.head(hero, { ctx: eu ? SCX.fromEurope({ securityId: ticker, ticker: sym, name: s.name }) : SCX.fromUs(ticker, { name: s.name }), current: "quant", name: displayName || "Aktienanalyse",
        price: closePrice, back: { href: X.routes.stocks(), label: "Aktien" }, actions: watchBtn });
    } catch (e) { headApi = null; /* Kuerzel ausserhalb des Kontexts: Kopf ohne Navigator */ }
    if (headApi && headApi.el) {
      disposers.push(headApi.dispose);
      /* 1T „Variante G“ (Owner 12.12.2026): vorläufiger Sitzungskurs wie in allen Welten (core/session-quote.js), Box
         Vorbörse/Nachbörse unter dem Kurs, im 1T keine Zeile darunter (assets/vu-day-chart.js#attachHead). Nur Anzeige. */
      if (global.VUDayChart && closePrice && s.price && !eu) global.VUDayChart.attachHead(headApi, ticker,
        { value: s.price.value, date: String(s.price.asOf || (last && last[0]) || "").slice(0, 10) }, closePrice);
      var meta = headApi.el.querySelector(".vu-shead-meta");
      /* Klickentwurf 17.11.2026: Zeile unter dem Namen wie im gemeinsamen Kopf (Rest des Namens · Kürzel · Börse, VUStockNavigator.subLine);
         das Kürzel bleibt <b> (Anker der Release-Prüfung), Branche und Papierart folgen. Quant führt keine Börse. */
      if (meta) {
        var full = s.name || displayName || ticker, rest = SN && SN.subLine && SN.shortName ? SN.subLine(full, SN.shortName(full), "", null)[0] : null, parts = [];
        [rest ? el("span", { text: rest }) : null, idLine[0]].concat(idLine.slice(1)).filter(Boolean).forEach(function (n, i) { if (i) parts.push(document.createTextNode(" · ")); parts.push(n); });
        meta.classList.add("qx-stock-id"); meta.replaceChildren.apply(meta, parts.concat(displayName ? [] : [document.createTextNode(" · "), el("span", { text: "Firmenname nicht veröffentlicht" })]));
      }
      quote = headApi.el.querySelector(".vu-shead-pricebox");
      /* q-stock-price: Anker der Direktlink- und Release-Pruefungen (scripts/vu2/direct-link-lib.mjs) fuer den sichtbaren Kurs. */
      if (quote) { quote.classList.add("qx-quote", "q-stock-price"); quote.setAttribute("aria-live", "polite"); if (!closePrice) quote.replaceChildren.apply(quote, noPrice); }
    } else {
      quote = el("div", { class: "qx-quote q-stock-price vu-shead-pricebox", "aria-live": "polite" }, closePrice ? [el("b", { class: "num", text: X.money(closePrice.value, closePrice.currency) }),
        el("small", { text: "Schlusskurs · " + closePrice.at })] : noPrice);
      hero.append(el("header", { class: "vu-shead qv-shead" }, [
        el("a", { class: "vu-shead-back qv-shead-back", href: X.routes.stocks(), text: "← Aktien" }),
        el("div", { class: "vu-shead-id qv-shead-id" }, [X.logo(sym, displayName || sym, "lg", { onlyLogo: true }), el("div", { class: "vu-shead-names qv-shead-names" }, [
          el("h1", { class: "vu-shead-name qv-shead-name", text: displayName || "Aktienanalyse" }),
          displayName ? null : el("p", { class: "qx-small", text: "Firmenname nicht veröffentlicht" }),
          el("p", { class: "vu-shead-meta qx-stock-id" }, idLine)]), el("div", { class: "vu-shead-actions qv-shead-actions" }, [watchBtn])]),
        quote]));
    }
    /* Laufender Handelstag: der Chart meldet den letzten Kurs. Der Kopf wechselt dann von "Schlusskurs" auf
       "Live"/"Verzögert" mit Uhrzeit - es bleibt EIN Kurs. */
    /* Anzeigewaehrung (Chartstandard, Vorgabe EUR) ueber die FX-Schicht des Charts (VUQuantChart.display):
       ChartStandard.displayHead - Schluss mit dem Kurs seines Tages, laufender Kurs mit dem juengsten. */
    /* Konzept Quant 2026-11, Entscheidung 7: der Kopf zeigt den Kurs in Dollar und die Tagesbewegung in Dollar (ADR-002,
       derselbe Wert wie in Discover); die Anzeigewaehrung (Vorgabe Euro) steht klein daneben. */
    function withEuro(usd, shown) {
      var out = {}; Object.keys(usd).forEach(function (k) { out[k] = usd[k]; });
      if (shown && shown.currency && shown.currency !== usd.currency && typeof shown.value === "number" && SN && SN.money) out.alt = SN.money(shown.value, shown.currency);
      return out;
    }
    var liveShown = null;
    function inAnzeige(fn) { var Q = global.VUQuantChart; if (Q && Q.display) Q.display().then(function (CS) { if (CS) fn(CS); }); }
    function setLive(p) {
      liveShown = p;
      var next = { value: p.price, currency: "USD", changePct: typeof p.delta === "number" ? p.delta : null, changeLabel: "heute", kind: p.kind || "delayed", at: p.at || p.when };
      if (headApi && headApi.setPrice) { headApi.setPrice(next); inAnzeige(function (CS) { headApi.setPrice(withEuro(next, CS.displayHead(next))); }); }
      else if (quote) quote.replaceChildren(el("b", { class: "num", text: X.money(p.price, "USD") }), el("small", { text: p.when + " · USD" }));
    }
    function showClose() {
      var day = s.price && (s.price.asOf || (last && last[0]));
      if (closePrice && headApi && headApi.setPrice && day) inAnzeige(function (CS) { if (!liveShown) headApi.setPrice(withEuro(closePrice, CS.displayHead(closePrice, prev, day))); });
    }
    /* Europa (Owner 22.12.2026: „Europa wird in EUR gezeigt, der USD-Schalter lässt Europa in EUR.“): Kurs in Euro, ohne „≈ $“. */
    if (!eu) {
      showClose();
      inAnzeige(function (CS) { disposers.push(CS.currencyControl(null, function () { if (liveShown) setLive(liveShown); else showClose(); })); });
    }
    var idn = VM.identityNote(s);
    if (idn) heroHost.append(el("div", { class: "vu-alert qx-notice qv-alert", role: "note", dataset: { conflict: idn.kind || "" } }, [
      el("div", {}, [el("b", { text: idn.title }), el("p", { text: idn.shown }), el("p", { class: "qx-small", text: idn.why })])]));

    /* Paint the already validated head while the independent evidence is loading. */
    if (typeof global.requestAnimationFrame === "function") await new Promise(function (resolve) { global.requestAnimationFrame(function () { setTimeout(resolve, 0); }); });
    var brief = await api.getIntelligenceBrief(ticker).catch(function () { return null; }), src = (brief && brief.sources) || {};
    /* ---------------------------------------------------------- Daten */
    var results = await Promise.all([
      src.factors || api.getFactorEvidence(ticker).catch(function () { return null; }),
      src.setup || api.getSetupObservation(ticker).catch(function () { return null; }),
      src.match || api.getStrategyMatch(ticker).catch(function () { return null; }),
      api.getAssignmentChange(ticker).catch(function () { return null; }),
      src.technical || api.getTechnicalIntelligence(ticker).catch(function () { return null; }),
      src.patterns || api.getPatternMatch(ticker).catch(function () { return null; }),
      api.getHistoricalCases(ticker).catch(function () { return null; }),
      ctx.patternWords().catch(function () { return {}; }),
      ctx.hubReady().catch(function () { return false; })
    ]);
    var factors = results[0], setup = results[1], match = results[2], assignment = results[3], technical = results[4], patterns = results[5], cases = results[6], words = results[7] || {};
    /* Aktuelle Shards tragen Position UND Nenner. Die Universumsverteilung
       ist nur der bestehende Rueckfall fuer aeltere Positionsangaben;
       Aehnliche Profile laden ihre Tabelle weiterhin bei Sichtbarkeit. */
    var needsDistribution = factors && factors.state === "AVAILABLE" && factors.factors.some(function (f) {
      return f.state === "AVAILABLE" && typeof f.position === "number" && isFinite(f.position) && !(typeof f.positionUniverse === "number" && isFinite(f.positionUniverse));
    });
    var dist = needsDistribution ? await ctx.distribution().catch(function () { return null; }) : null;
    var vm = VM.stock({ ticker: ticker, factors: factors, brief: brief, setup: setup, match: match, cases: cases, patterns: patterns, technical: technical, distribution: dist });
    /* Europa: dezenter Zusatz, gegen wen eingestuft wird (europe-quant-2.0.0: US-Aktien derselben Branche). */
    if (eu && eu.regionNote) vm.regionNote = eu.regionNote;
    /* Europa: „Platz x von y“ zählt die europäischen Aktien mit Quant Score – der Weg führt in deren Rangliste. */
    if (eu) vm.rankHref = "#/aktien/rangliste?region=europa";
    await cssReady;
    bodyHost.replaceChildren();

    /* ---------------------------------------------------------- Chart */
    var chart = !priceAllowed ? { node: el("section", { class: "qc-chart qv-chart-off", id: "kurs" }, [el("p", { class: "vu-alert qv-alert", text: "Kursverlauf nicht freigegeben. " + VM.reasonText("DISPLAY_NOT_PERMITTED") })]), dispose: function () {} }
      : global.VUQuantChart.create({ ticker: sym, eod: eod, currency: eu ? "EUR" : "USD", fixedCurrency: !!eu, nativeCurrency: eu ? s.chart.nativeCurrency || undefined : undefined,
      /* Zwei Schreibweisen derselben Aussage: "splitAdjusted" (Golden-Rekonstruktion)
         und "SPLIT_ADJUSTED" (veroeffentlichte Reihe, alle anderen Titel). Nur die
         erste zu pruefen hiess: "nicht splitbereinigt" unter fast jedem Chart. */
      adjusted: !!(s.chart && /^(splitAdjusted|SPLIT_ADJUSTED)$/.test(s.chart.adjustmentStatus || "")), splitEvents: s.chart && s.chart.splitEvents,
      longPath: s.masterMemberId && /^[A-Za-z0-9_-]+$/.test(s.masterMemberId) ? "/quant/data/market/discover-series-long/" + s.masterMemberId + ".json" : null,
      loadJSON: global.QuantShell.loadJSON,
      realtime: function () { return api.getRealtimeCapability(ticker); },
      onPrice: function (p) { if (typeof p.price === "number" && (p.live || !hasDailyPrice)) setLive(p); },
      /* Owner 18.11.2026: die Pille neben dem Kurs folgt dem Zeitraum des Charts. */
      onRange: function (r) { if (headApi && headApi.setRange) headApi.setRange(r); } });
    disposers.push(chart.dispose);

    /* Aufbau nach dem Owner-Mockup "Quant – Optimiertes UI Konzept" (23.10.2026): sechs kompakte Bereiche derselben
       Seite, Ergebnis zuerst, Details auf Klick.
         1 Ueberblick & Ergebnis   Kopf mit Kurs und Analysewelten · der eine Chart · Quant-Ergebnis mit drei Kennzahlen
         2 Die Quant-Eigenschaften (#einordnung) - je Eigenschaft Balken 0-100, antippen bis zu den Rohdaten
         3 Staerken & Risiken      (#dafuer) - Spricht dafuer / dagegen / Mittelfeld
         4 Aktuelle Veraenderungen (#veraenderung) - Filter besser/schlechter, dazu was jetzt wichtig ist (Radar)
         5 Setup & Strategie       (#setup mit #strategie und #technik)
         6 Historischer Vergleich  (#historie)
       danach Unternehmenszahlen (#zahlen), Unternehmen & Meldungen (zugeklappt) und Daten & Methodik (#grenzen). */
    var hasFactors = vm.factorState === "AVAILABLE";
    var o = vm.overall;
    /* Die sechs Ansichten als nummerierte Pillen (wie im Mockup); der aktive Bereich ist Lime. */
    var TABS = [["ueberblick", "Überblick"], ["einordnung", !hasFactors || o.rated > 0 ? "Eigenschaften" : null], ["dafuer", hasFactors && o.rated >= 3 ? "Stärken & Schwächen" : null], ["veraenderung", "Veränderungen"],
      ["setup", "Setup & Strategie"], ["historie", "Historie"]]
      .filter(function (t) { return t[1]; });
    var tabs = el("nav", { class: "q-tabs qx-toc qv-toc qv2-toc", "aria-label": "Die Ansichten der Analyse" }, TABS.map(function (t, i) {
      return el("a", { href: "#" + t[0], "aria-current": i ? "false" : "true", dataset: { target: t[0] } }, [el("span", { class: "qv2-toc-n", "aria-hidden": "true", text: String(i + 1) }), document.createTextNode(t[1])]);
    }));
    function setCurrent(id) {
      var hit = null;
      tabs.querySelectorAll("a").forEach(function (a) { var on = a.dataset.target === id; a.setAttribute("aria-current", on ? "true" : "false"); if (on) hit = a; });
      if (hit && tabs.scrollWidth > tabs.clientWidth && tabs.scrollTo) tabs.scrollTo({ left: hit.offsetLeft - 16, behavior: "smooth" });
    }
    /* Desktop: ein Klick markiert die gewaehlte Pille; solange die Seite dorthin scrollt (bis 150 ms nach dem letzten
       Scroll-Ereignis), schweigt das Band. Gemessen auf der Ereignis-Uhr (timeStamp, entry.time, Frame-Zeit), nicht mit Date. */
    var hold = 0;
    tabs.onclick = function (e) { var a = e.target.closest("a"); if (a && !swipe.on()) { hold = e.timeStamp + 1500; setCurrent(a.dataset.target); } };
    if (global.IntersectionObserver) {
      var spy = new global.IntersectionObserver(function (entries) {
        var id, top = -Infinity;
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          /* Mobil liegen 2-6 nebeneinander: dort entscheidet das Wischen (deck), oben nur der Ueberblick. */
          if (swipe.on()) setCurrent(e.target.id === "ueberblick" ? "ueberblick" : swipe.current());
          /* Liegen zwei Abschnitte zugleich im Band (Ende des vorigen, Anfang des naechsten), gilt der, der im Band
             beginnt - der mit dem tiefsten oberen Rand. Zwei Karten einer Zeile (Desktop-Raster) beginnen gleich hoch:
             dann gilt die erste, die linke. */
          else if (e.boundingClientRect.top > top + 1) { top = e.boundingClientRect.top; id = e.target.id; }
        });
        if (id && entries[0].time > hold) setCurrent(id);
      }, { rootMargin: "-30% 0px -60% 0px" });
      disposers.push(function () { spy.disconnect(); });
      /* Ganz oben (Kurs, Chart, Ergebnis) ist der Ueberblick aktiv - auch dort, wo das Beobachtungsband ihn nicht trifft. */
      var topRaf = 0, onTop = function (t) {
        topRaf = 0;
        if (t < hold) return;
        if (!layout.isConnected) return;
        if (layout.getBoundingClientRect().bottom > global.innerHeight * 0.45) setCurrent("ueberblick");
        /* Am Seitenende erreicht der letzte Abschnitt das Band nicht mehr: dann gilt er. */
        else if (!swipe.on() && global.innerHeight + global.scrollY >= document.documentElement.scrollHeight - 2) { var last = tabs.querySelector("a[data-target]:last-of-type"); if (last) setCurrent(last.dataset.target); }
        else if (swipe.on() && tabs.querySelector("a[aria-current=true][data-target=ueberblick]")) setCurrent(swipe.current());
      };
      var onScroll = function (e) { if (hold > e.timeStamp) hold = e.timeStamp + 150; if (!topRaf) topRaf = (global.requestAnimationFrame || setTimeout)(onTop); };
      global.addEventListener("scroll", onScroll, { passive: true });
      disposers.push(function () { global.removeEventListener("scroll", onScroll); });
      /* Abschnitte entstehen teils erst nach dem Laden (Schritt 6 wartet auf die Evidenz): neu angehaengte Ziele werden nachbeobachtet. */
      var watched = {}, watch = function () { TABS.forEach(function (t) { var n = document.getElementById(t[0]); if (n && watched[t[0]] !== n) { watched[t[0]] = n; spy.observe(n); } }); };
      setTimeout(watch, 0);
      var moRoot = document.getElementById("qx-main");
      if (global.MutationObserver && moRoot) { var mo = new global.MutationObserver(watch); mo.observe(moRoot, { childList: true, subtree: true }); disposers.push(function () { mo.disconnect(); }); }
    }

    /* 1: Chart und daneben das Quant-Ergebnis. */
    var layout = el("div", { class: "qx-stock-layout" });
    layout.id = "ueberblick"; layout.classList.add("qv2-overview");
    /* Konzept Quant 2026-11 (QX05, Screen q-stock): Profil groß, „Quant in drei Sätzen“, Kapitel, Kurs, „Ähnliches Profil“.
       Keine zweite Schritt-Leiste unter der Perspektiven-Leiste (Entscheidung 7): die Pillen entstehen weiter für die
       Markierung, stehen aber nicht auf der Seite. */
    layout.append(verdictCard(vm, factors && factors.reason, "Quant bildet keine Ersatzwerte. Was vorhanden ist, steht weiter unten; was fehlt, steht unter „Daten & Methodik“.", early && early.question, ticker, displayName, s.industry || null));
    var story = storyCard(vm);
    if (story) layout.append(story);
    var strengths = strengthsCard(vm);
    if (strengths) layout.append(strengths);
    bodyHost.append(layout);
    var grid = el("div", { class: "qv2-grid" });
    bodyHost.append(grid);
    var swipe = deck(grid, setCurrent);
    disposers.push(swipe.dispose);

    /* 2: Die sieben Eigenschaften bis zu den Rohdaten - eine Zeile je Eigenschaft. */
    if (hasFactors && o.rated > 0) {
      grid.append(card(X.section("Was macht diese Aktie stark oder schwach?", "Jede Eigenschaft von 0 bis 100 – antippen zeigt die Belege bis zu den Rohdaten.",
        [el("div", { class: "qx-factors qv-frows" }, VM.byProfile(vm.factors, "id").map(function (f) { return factorCard(f, ticker); }))].concat(returnsBlock(vm), [
          moreText("Was bedeuten die Eigenschaften?", "Wert 0–100: gewichtetes Mittel der Rangplätze der einzelnen Kennzahlen, 50 ist die Mitte. Die Stufe ist die Position unter allen bewerteten Aktien (stärkste 10 % sehr stark, bis 75 % stark, ab 45 % durchschnittlich, ab 25 % schwach) – eine relative Einordnung, kein absolutes Urteil.")]),
        { href: X.routes.method("faktoren"), label: "Methodik" }, "Die Quant-Eigenschaften", "einordnung")));
    } else if (!hasFactors) {
      grid.append(card(X.section("Eigenschaften", null, [X.notice("Keine Faktoren", VM.reasonText(factors && factors.reason, "Für diesen Titel ist keine Faktoranalyse veröffentlicht."))], null, "Die Quant-Eigenschaften", "einordnung")));
    }

    /* Unternehmenszahlen gehoeren zu den Eigenschaften (Profitabilitaet, Wachstum, Bewertung, Risiko in Rohwerten):
       ein Teil derselben Karte, die Kennzahlen als wischbare Reihe - keine eigene lange Seite danach. */
    var figures = s.quant && s.quant.state === "AVAILABLE" ? figuresSection(s, ticker) : null;
    var einCard = grid.querySelector("#einordnung");
    if (figures && !(figures.length === 1 && figures[0].classList && figures[0].classList.contains("qx-notice"))) {
      var zahlen = X.section("Wie verdient das Unternehmen – und wie teuer ist die Aktie?", null, figures, null, "Unternehmenszahlen", "zahlen");
      /* Die Kennzahlen sind eine seitlich wischbare Reihe - per Tastatur erreichbar und benannt (axe scrollable-region-focusable). */
      var row = zahlen.querySelector(".q-stats");
      if (row) { row.setAttribute("tabindex", "0"); row.setAttribute("role", "group"); row.setAttribute("aria-label", "Unternehmenszahlen – seitlich wischen oder mit den Pfeiltasten blättern"); }
      if (einCard) einCard.append(sub(zahlen)); else grid.append(card(zahlen));
    }

    /* 3: Staerken & Risiken. */
    if (hasFactors && o.rated >= 3) grid.append(card(X.section("Stärken und Schwächen laut Kennzahlen", null, balanceSection(vm), null, "Stärken & Schwächen", "dafuer")));

    /* 4: Aktuelle Veraenderungen - gemessene Veraenderungen mit Filter, darunter die Radar-Ereignisse ("Was ist jetzt
       wichtig?"), die nachladen. */
    var nowHost = el("div", { class: "q-now", "aria-live": "polite" }, [el("p", { class: "qx-small", text: "Was sich bei dieser Aktie zuletzt verändert hat, wird geladen …" })]);
    var changeKids = [];
    if (vm.change.state === "AVAILABLE") {
      var moving = vm.change.items.filter(function (i) { return i.tone !== "neutral"; });
      var still = vm.change.items.filter(function (i) { return i.tone === "neutral"; });
      /* Richtung als Zeichen (▲ besser, ▼ schlechter, ◆ unveraendert); Verschlechterungen stehen zuerst. */
      moving = moving.filter(function (i) { return i.tone === "bad"; }).concat(moving.filter(function (i) { return i.tone !== "bad"; }));
      var changeItem = function (i) {
        return el("li", { class: "qx-change tone-" + i.tone, dataset: { tone: i.tone } }, [el("span", { class: "qv2-ico tone-" + i.tone, "aria-hidden": "true" }, [ico(i.tone === "good" ? "up" : i.tone === "bad" ? "down" : "flat")]),
          el("i", { class: "qx-change-glyph", "aria-hidden": "true", text: TONE_GLYPH[i.tone] || "–" }),
          el("span", { class: "qv2-ch-main" }, [el("span", { class: "qv2-ch-t", text: i.text }), el("small", { text: i.group + " · " + (i.window || "") + (i.to ? " · " + i.to : "") })])]);
      };
      var nGood = vm.change.items.filter(function (i) { return i.tone === "good"; }).length, nBad = vm.change.items.filter(function (i) { return i.tone === "bad"; }).length;
      var SHOW = 4, list = moving.length ? el("ul", { class: "qx-changes" }, moving.map(changeItem)) : null;
      var applyFilter = function (f) {
        if (!list) return;
        var shown = 0;
        Array.prototype.forEach.call(list.children, function (li) { var ok = f === "all" || li.dataset.tone === f; li.hidden = !ok || shown >= SHOW; if (ok) shown++; });
      };
      /* Die Zaehlung als Filter: Alle / Besser / Schlechter (gezaehlt wird dasselbe wie im Satz der Messung). */
      var chips = el("div", { class: "qx-change-tally qv2-chips", role: "group", "aria-label": "Veränderungen filtern" }, [["all", "Alle", moving.length], ["good", "Besser", nGood], ["bad", "Schlechter", nBad]].map(function (c) {
        var b = el("button", { type: "button", class: "tone-" + (c[0] === "all" ? "all" : c[0]) + (c[2] ? "" : " is-zero"), "aria-pressed": c[0] === "all" ? "true" : "false", dataset: { f: c[0] } }, [
          c[0] === "all" ? null : el("i", { "aria-hidden": "true", text: TONE_GLYPH[c[0]] }), document.createTextNode(c[1] + " "), el("b", { class: "num", text: String(c[2]) })]);
        b.addEventListener("click", function () { chips.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); applyFilter(c[0]); });
        return b;
      }));
      applyFilter("all");
      /* Redesign 2027 (Q07, Schritt 4): zwei Kacheln „Besser / Schlechter geworden … von …“ vor der Liste. */
      var total = vm.change.items.length, names = function (t) { return vm.change.items.filter(function (i) { return i.tone === t; }).map(function (i) { return i.group; }).filter(function (g, k, a) { return g && a.indexOf(g) === k; }).slice(0, 3).join(", "); };
      changeKids.push(el("div", { class: "qv3-tally" }, [
        el("div", { class: "qv3-tally-c" }, [el("small", { text: "Besser geworden" }), el("b", { class: "num", text: nGood + " von " + total }), el("span", { text: names("good") })]),
        el("div", { class: "qv3-tally-c" }, [el("small", { text: "Schlechter geworden" }), el("b", { class: "num", text: nBad + " von " + total }), el("span", { text: names("bad") })])]));
      changeKids.push(chips, list || el("p", { class: "qx-small", text: "Keine deutliche Veränderung." }));
      /* Alle Punkte (auch unveraenderte und nicht messbare) und die Messweise in EINEM Aufklapper. */
      changeKids.push(X.more("Alle Veränderungen und wie sie gemessen werden", function () {
        var out = [];
        if (moving.length) out.push(el("h4", { class: "qx-sub-h", text: "Besser oder schlechter (" + moving.length + ")" }), el("ul", { class: "qx-changes" }, moving.map(changeItem)));
        if (still.length) out.push(el("h4", { class: "qx-sub-h", text: "Unverändert (" + still.length + ")" }), el("ul", { class: "qx-changes" }, still.map(changeItem)));
        if (vm.change.open.length) out.push(el("h4", { class: "qx-sub-h", text: "Nicht messbar (" + vm.change.open.length + ")" })), out.push.apply(out, vm.change.open.map(function (x) { return el("p", { class: "qx-small" }, [el("b", { text: x.label + ": " }), el("span", { text: x.text })]); }));
        out.push(el("h4", { class: "qx-sub-h", text: "Wie die Veränderung gemessen wird" }), el("p", { class: "qx-small", text: vm.change.text + " Stand " + X.dateDe(vm.change.asOf) + "." }));
        return out.concat(vm.change.items.map(function (i) { return el("p", { class: "qx-small" }, [el("b", { text: i.label + ": " }), el("span", { text: (i.how || "") + (i.from && i.to ? " (" + i.from + " → " + i.to + ")" : "") })]); }));
      }));
    } else changeKids.push(el("p", { class: "qx-small", text: vm.change.text }));
    changeKids.push(el("div", { class: "qv-now qv2-now" }, [el("h3", { class: "qv-now-h", text: "Was ist jetzt wichtig?" }), nowHost]));
    grid.append(card(global.VUUI ? X.section("Was hat sich zuletzt bewegt?", null, changeKids, null, "Veränderungen", "veraenderung") : X.section("Was verändert sich gerade?", null, changeKids, null, "Aktuelle Veränderungen", "veraenderung")));
    var lifecycleBox = el("div", { class: "q-lifecycle-host" });
    var cardPromise = api.getRadarCard ? api.getRadarCard(ticker).catch(function () { return null; }) : Promise.resolve(null);
    Promise.all([cardPromise,
      api.getSetupLifecycle ? api.getSetupLifecycle(ticker).catch(function () { return null; }) : null]).then(function (rl) {
      if (!nowHost.isConnected) return;
      nowHost.replaceChildren.apply(nowHost, nowContent(ticker, rl[0], rl[1]));
      var lc = lifecycleView(rl[1]);
      if (lc) lifecycleBox.replaceChildren(lc);
    });

    /* 5: Setup & Strategie. Einstieg, Stop und Ziele aus der technischen
       Auswertung (Owner-Entscheid 30.09.2026), darunter Anlagestil und Kursstruktur. */
    var setupCard = el("div", { class: "q-setup-wrap" });
    renderSetupCard(setupCard, vm, null, technical, ticker, lifecycleBox);
    if (technical && technical.state === "AVAILABLE" && technical.fullWorkspace && api.getTechnicalWorkspace) {
      api.getTechnicalWorkspace(ticker).then(function (ws) { if (setupCard.isConnected) renderSetupCard(setupCard, vm, ws, technical, ticker, lifecycleBox); }).catch(function () { return null; });
    }
    var evidenceP = api.getEvidenceStatus ? api.getEvidenceStatus().catch(function () { return null; }) : Promise.resolve(null);
    /* Setup und Evidenz direkt verbunden - aber nie mit Signal-Backtests vermischt. */
    var setupEvidence = el("p", { class: "q-setup-evidence" });
    evidenceP.then(function (ev) {
      var k = ev && ev.state === "AVAILABLE" ? ev.kinds.filter(function (x) { return x.id === "SETUP_BACKTEST" || /Setup/.test(x.label || ""); })[0] : null;
      if (!setupEvidence.isConnected || vm.setup.state === "UNAVAILABLE") return;
      setupEvidence.replaceChildren(el("span", { class: "q-ev-tier tier-tested is-off", text: "Historische Evidenz zu Setups" }),
        el("span", { text: k && k.state !== "WITHHELD" ? " Setup-Ergebnisse siehe Backtesting." : " Zu wenige echte Setup-Fälle für eine Aussage. " + (k ? closedKindSentence(k) : "") + " Setup-Ergebnisse werden nicht mit den marktweiten Signal-Backtests vermischt." }));
    });
    var setupSec = card(X.section("Wie weit ist die Aktie im Setup?", null,
      [setupCard].concat(vm.setup.state !== "UNAVAILABLE" ? [X.more("Die Setup-Stufen im Detail", function () { return [setupEvidence].concat(setupSection(vm)); })] : [setupEvidence]), null, global.VUUI ? null : "Setup & Strategie", global.VUUI ? null : "setup"));
    if (global.VUUI) grid.append(card(X.section("Passt die Aktie gerade zu einem Stil?", null, styleV3(vm).concat([keepBelow("Zone, Ungültig-Marke laut Methode und alle Bedingungen", setupSec)]), null, "Setup & Strategie", "setup")));
    else grid.append(setupSec);
    var setupKids = [sub(X.section("Welche Strategie passt?", null, strategySection(vm, assignment), { href: X.routes.strategies(), label: "Alle Strategien" }, null, "strategie"))];
    /* Absagen stehen EINMAL, gesammelt unter "Daten & Methodik" - nicht als
       Stapel von Hinweisen quer ueber die Seite. Der technische Ausblick
       (Chartbild-Teaser) steht im Technik-Abschnitt. */
    var cbHost = global.VUTechnicalIntelligence ? el("div", { class: "cb-teaser-host", style: "min-height:1px" }) : null;
    if (technical && technical.state === "AVAILABLE") setupKids.push(sub(X.section("Kursstruktur", null, (cbHost ? [cbHost] : []).concat(technicalSection(technical, ticker)), null, null, "technik")));
    else if (cbHost) setupKids.push(cbHost);
    setupKids.forEach(function (k) { setupSec.append(k); });

    /* 6: Historischer Vergleich. Beobachtet (diese Aktie), getestet
       (marktweites Signal mit Base Rate), zertifiziert. Dazu der Radar-Status
       (Verlauf, Benachrichtigung) hinter einer Aufklappzeile. */
    var evidence = await evidenceP;
    var evOverview = evidenceOverview(vm);
    var signalHost = el("div", { class: "q-ev-signal-host", "aria-live": "polite" }, [el("p", { class: "qx-small", text: "Getestete Regelereignisse werden geladen …" })]);
    /* Ohne VUUI steht die Karte im alten Abschnitt; mit VUUI zieht sie unten in den sichtbaren Abschnitt um. */
    var historyHost = el("div", { class: "q-ev-history-host" });
    var trackHost = el("div", { class: "q-track-host", "aria-live": "polite" }, [el("p", { class: "qx-small", text: "Radar-Status wird geladen …" })]);
    var alertHost = global.QXEvidence && global.QXEvidence.alertPanel ? global.QXEvidence.alertPanel(ticker) : null;
    var radarMore = el("details", { class: "vu-more qv-more", id: "radar-status" }, [el("summary", { text: "Radar-Status: was Quant für diese Aktie verfolgt" }), el("div", { class: "vu-more-body qv-more-body" }, [trackHost, alertHost].filter(Boolean))]);
    var histOld = card(X.section("Was geschah früher in ähnlichen Situationen?", null, replaySection(vm, words, evidence, signalHost, evOverview).concat([historyHost, radarMore]), { href: X.routes.method("historie"), label: "Methodik" }, global.VUUI ? null : "Historischer Vergleich", global.VUUI ? null : "historie"));
    if (global.VUUI) grid.append(card(X.section("Was geschah früher bei " + (displayName || ticker) + "?", null, historyV3(vm).concat([historyHost, keepBelow("Alle Belege: diese Aktie, marktweit, Zertifizierung, Radar", histOld)]), { href: X.routes.method("historie"), label: "Methodik" }, "Historie", "historie")));
    else grid.append(histOld);
    cardPromise.then(function (rc) {
      if (!signalHost.isConnected) return;
      var card = rc && rc.state === "AVAILABLE" ? rc.card : null;
      signalHost.replaceChildren.apply(signalHost, signalEvidenceFor(card));
      evOverview.setTested(card);
      /* Ohne ausloesendes Signal spricht die Zertifizierungszeile von der Aktie, nicht von "diesem Signal". */
      var tested = ((card && card.events) || []).some(function (e) { return e.backtest && e.backtest.state === "AVAILABLE"; });
      var certHost = signalHost.closest ? signalHost.closest(".qx-replay") : null, certLine = certHost ? certHost.querySelector(".q-ev-cert") : null;
      if (!tested && certLine && global.QXEvidence) certLine.replaceWith(global.QXEvidence.certifiedLine(null, { subject: "diese Aktie" }));
      historyWhenVisible(historyHost, card, ctx);
    });
    (api.getSignalTracking ? api.getSignalTracking(ticker).catch(function () { return null; }) : Promise.resolve(null)).then(function (tr) {
      if (!trackHost.isConnected) return;
      var kids = global.QXEvidence ? global.QXEvidence.trackingSection(tr, ctx) : null;
      trackHost.replaceChildren.apply(trackHost, kids || [el("p", { class: "qx-small", text: tr && tr.reason === "NOT_IN_SETUP_UNIVERSE" ? "Diese Aktie gehört nicht zum Setup-Universum; der Radar verfolgt sie nicht." : "Für diese Aktie liegt kein Radar-Status vor." })]);
    });

    /* Chartbild-Teaser: Ausblick in einem Satz, Weg zur ganzen Seite. Laedt unabhaengig und erst in Sichtweite
       (wie die Bilder oben): Shard und Stile kosten rund 180 KB, das Ressourcenbudget der Aktienseite gilt dem
       ersten Bild. */
    if (cbHost) {
      var cbLoad = function () { global.VUTechnicalIntelligence.getAnalysis(ticker).then(function (r) {
        if (!cbHost.isConnected || r.state !== "AVAILABLE") return;
        if (global.QXChartbildCss) global.QXChartbildCss();   // Stile der Teaser-Karte (lazy, siehe app.js)
        var a = r.analysis, Ex = global.VUTechnical && global.VUTechnical.TIExplain, p = a.scenarios[0];
        /* Datenstand-Richtlinie: zurueckgehaltene Titel zeigen statt des Ausblicks nur den Hinweis */
        if (a.withheld) {
          cbHost.append(el("a", { class: "cb-teaser cb-tone-flat", href: X.routes.chart(ticker) }, [
            el("span", { class: "cb-teaser-k", text: "Technischer Ausblick" }),
            el("b", { class: "cb-teaser-o" }, [el("span", { text: (a.freshness && a.freshness.title) || "Analyse zurückgehalten" })]),
            el("span", { class: "cb-small cb-dim", text: (a.freshness && a.freshness.text) || "" })]));
          return;
        }
        /* §55: kompakte Karte — Ausblick, Schluesselzone, Ungueltig-Linie, Strukturklarheit. */
        var tone = { BULLISH: "up", BEARISH: "down", MIXED: "mixed" }[a.outlook.label] || "flat";
        var cl = a.clarity ? { CLEAR: "klar", MODERATE: "mittel", AMBIGUOUS: "unklar" }[a.clarity.level] : null;
        cbHost.append(el("a", { class: "cb-teaser cb-tone-" + tone, href: X.routes.chart(ticker) }, [
          el("span", { class: "cb-teaser-k", text: "Technischer Ausblick" }),
          el("b", { class: "cb-teaser-o" }, [el("span", { class: "cb-dot", "aria-hidden": "true" }), el("span", { text: (Ex && Ex.STRUCTURE[a.outlook.structure]) || ((Ex && Ex.OUTLOOK[a.outlook.label]) || a.outlook.label) })]),
          el("span", { class: "cb-teaser-grid" }, [
            p && p.entryZone ? el("span", {}, [el("small", { text: "Schlüsselzone" }), el("strong", { class: "num", text: Ex.fmt(p.entryZone.zoneLow) + "–" + Ex.fmt(p.entryZone.zoneHigh) })]) : null,
            p && p.invalidation ? el("span", {}, [el("small", { text: p.invalidation.direction === "below" ? "Ungültig unter" : "Ungültig über" }), el("strong", { class: "num", text: Ex.fmt(p.invalidation.price) })]) : null,
            cl ? el("span", {}, [el("small", { text: "Struktur" }), el("strong", { text: cl })]) : null
          ]),
          a.freshness && a.freshness.state === "DELAYED" ? el("span", { class: "cb-small cb-dim", role: "status", text: a.freshness.line }) : null,
          el("span", { class: "cb-teaser-go", text: "Technische Analyse öffnen →" })].filter(Boolean)));
      }).catch(function () { return null; }); };
      if (!global.IntersectionObserver) cbLoad();
      else {
        /* Erst laden, wenn das Teaser-Feld spuerbar im Bild steht (80 px), nicht
           schon, wenn seine Oberkante den Rand beruehrt (Ressourcenbudget der Aktienseite). */
        var cbSpy = new global.IntersectionObserver(function (entries) {
          if (entries.some(function (e) { return e.isIntersecting; })) { cbSpy.disconnect(); cbLoad(); }
        }, { rootMargin: "0px 0px -80px 0px" });
        cbSpy.observe(cbHost);
      }
    }
    /* Unternehmen und Meldungen (Company Intelligence) stehen seit 13.12.2026 in der Aktienanalyse (/aktie/#/<T>/analyse). */
    var chapHost = chapterize(grid, vm, ticker, displayName, s);
    /* Der Kursverlauf bleibt auf der Seite (eine Preiswahrheit, ADR-002) – unter den Kapiteln, wie Discover ihn in der Übersicht trägt. */
    var chartSec = el("section", { class: "qk-chart", id: "kurs-verlauf", "aria-label": "Kursverlauf" }, [el("h2", { class: "qk-h2", text: "Kursverlauf" }), chart.node]);
    var simHost = el("div", { class: "qk-sim" });
    /* Klickentwurf 17.11.2026 (#modul-quant): Profil, Gesamtwert, drei Sätze, Stärken und Schwächen, Kursverlauf, Kapitel. */
    if (grid.before && grid.after) { grid.before(chartSec); if (chapHost) grid.before(chapHost); grid.after(simHost); }
    else bodyHost.append(chartSec, chapHost, simHost);
    /* Erst in Sichtweite laden: die Screening-Datei (alle Profile) gehört nicht zum ersten Bild (Ressourcenbudget der Aktienseite). */
    if (global.IntersectionObserver && simHost.getBoundingClientRect) {
      var simSpy = new global.IntersectionObserver(function (entries) { if (entries.some(function (e) { return e.isIntersecting; })) { simSpy.disconnect(); similarProfiles(simHost, vm, ticker, displayName, ctx); } }, { rootMargin: "0px 0px 200px 0px" });
      simSpy.observe(simHost); disposers.push(function () { simSpy.disconnect(); });
    } else similarProfiles(simHost, vm, ticker, displayName, ctx);
    swipe.refresh();

    /* ------------------------------------------------- Daten & Methodik */
    /* Was fehlt, bildet der Vertrag (quant/engines/journey-shape.js) - dieselbe
       Regel wie die Messung, keine zweite Fassung in der Seite. Was fehlt, bleibt
       sichtbar; Quellen, Datenstaende und Methodik stehen EINMAL in "Daten & Methodik". */
    var Shape = global.VUJourneyShape;
    /* Europa: Setup, Marktmuster und Kursstruktur werden für europäische Titel nicht erzeugt – keine Station, keine Absage mit Code. */
    var shape = Shape ? Shape.assess(Shape.stationsFrom(eu ? { stock: s, factors: factors } : { stock: s, factors: factors, setup: setup, patterns: patterns, technical: technical })) : { groups: [] };
    var gapNodes = (shape.groups || []).map(function (g) {
      return el("li", { class: "nein qx-open", dataset: { cause: g.causeId || "" } }, [el("b", { text: g.headline }), el("span", { text: " – " + g.explanation + (g.outlook ? " " + g.outlook : "") + (g.areas && g.areas.length ? " Betrifft: " + g.areas.join(" · ") + "." : "") })]);
    });
    /* Die konkreten Gruende mit Zahl, dort wo ein Leser nach ihnen sucht. */
    if (technical && technical.state !== "AVAILABLE") { var tr = VM.technicalReasonText(technical.unavailability); if (tr) gapNodes.push(el("li", { class: "nein" }, [el("b", { text: "Kursstruktur" }), el("span", { text: " – " + tr })])); }
    if (patterns && patterns.state !== "AVAILABLE") { var pr = VM.patternReasonText(patterns.unavailability); if (pr) gapNodes.push(el("li", { class: "nein" }, [el("b", { text: "Marktmuster" }), el("span", { text: " – " + pr })])); }
    if (entry.v === "SHARE_COUNT_NOT_ATTRIBUTABLE_TO_LISTING") gapNodes.push(el("li", { class: "nein" }, [el("b", { text: "Börsenwert" }), el("span", { text: " – " + VM.reasonText("SHARE_COUNT_NOT_ATTRIBUTABLE_TO_LISTING") + (entry.il > 1 ? " Das Unternehmen hat " + entry.il + " börsennotierte Aktiengattungen." : "") })]));
    var creditHost = el("div", { class: "qx-logo-credit" });
    var dm = el("details", { class: "vu-dm qv-dm" }, [
      el("summary", {}, [document.createTextNode("Daten & Methodik"), el("small", { text: last ? "Kurs bis " + X.dateDe(last[0]) : "" })]),
      el("dl", {}, [
        el("dt", { text: "Kurs" }), el("dd", { text: last ? "Tagesschluss bis " + X.dateDe(last[0]) + (eu ? " in Börsenwährung" : "; Tagesverlauf aus veröffentlichten 5-Minuten-Kursen") : eu && s.price ? "Schlusskurs vom " + X.dateDe(s.price.asOf) : "keine veröffentlichte Tagesreihe" }),
        el("dt", { text: "Geschäftszahlen" }), el("dd", { text: vm.asOf && vm.asOf.fundamentals ? "Geschäftsberichte bis " + X.dateDe(vm.asOf.fundamentals) + (vm.asOf.fundamentalsKnown ? " (bekannt seit " + X.dateDe(vm.asOf.fundamentalsKnown) + ")" : "") : "keine" }),
        el("dt", { text: "Kennzahlen" }), el("dd", { text: s.quant && s.quant.asOf ? "marktbezogen bis " + X.dateDe(s.quant.asOf) : "–" }),
        el("dt", { text: "Faktoren" }), el("dd", { text: vm.asOf ? "Stand " + X.dateDe(vm.asOf.factors) : "keine" }),
        el("dt", { text: "Setup" }), el("dd", { text: vm.setup.asOf ? "Stand " + X.dateDe(vm.setup.asOf) + " (technische Auswertung, nicht der tägliche Kursstand)" : "keins" }),
        el("dt", { text: "Nachrichten" }), el("dd", {}, [el("span", { text: "in Quant nicht angebunden – " }), X.link("Vision Universe News", "/news/")])
      ].concat(eu ? [el("dt", { text: "Annahme" }), el("dd", { text: eu.assumption.replace(/^Annahme: /, "") })] : [])),
      el("p", { text: vm.isNot }),
      el("p", { class: "qv-dm-links" }, [X.link("Methodik", X.routes.method()), el("span", { text: " · " }), X.link("Daten prüfen", "/quant/data-inspector/"), el("span", { text: " · " }),
        eu ? null : X.link("Vergleichen", X.routes.compare([ticker])), eu ? null : el("span", { text: " · " }), X.link("In Discover ansehen", eu ? "/discover/#/s/EUROPE/" + encodeURIComponent(ticker) : "/discover/#/s/US_REAL/" + encodeURIComponent(ticker))]),
      creditHost]);
    bodyHost.append(limitsSection([
      /* Nach den sechs Ansichten EIN kurzer Abschluss: was fehlt (nur wo etwas fehlt), Unternehmen & Meldungen und
         Daten & Methodik - beides zugeklappt. */
      gapNodes.length ? el("div", { class: "qv-gaps", dataset: { journeyShape: shape.shape || "" } }, [el("h2", { class: "qv-gaps-h", text: "Was fehlt – und warum" }), el("ul", { class: "dx-kann" }, gapNodes)]) : null,
      dm], "grenzen"));
    /* Urheber und Lizenz des Logos stehen in "Daten & Methodik". Das Verzeichnis
       dahinter ist 1,7 MB gross - es wird erst geladen, wenn der Bereich geoeffnet wird. */
    var L = global.VUDiscover && global.VUDiscover.Logos;
    if (L && L.creditLine) dm.addEventListener("toggle", function () { if (dm.open && !creditHost.childNodes.length) creditHost.append(L.creditLine(ticker)); });

    return function () { disposers.forEach(function (d) { try { d(); } catch (e) { /* bereits beendet */ } }); };
  }

  global.QXStock = { render: render, factorCard: factorCard };
})(window);
