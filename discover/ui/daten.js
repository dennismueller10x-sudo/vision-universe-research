/* =========================================================================
   VISION UNIVERSE DISCOVER — ui/daten.js

   DATEN & QUELLEN (V4 §11)

   Auf den Karten steht kein Anbietername mehr - dort steht, WAS man
   sieht (Tagesschluss, 5-Minuten-Kurse, Geschaeftsjahr) und WIE ALT es
   ist. Woher es kommt, steht hier: Marktdaten, Tagesverlauf,
   Geschaeftszahlen, Index-Mitgliedschaft, Aktualisierung, Verzoegerung,
   Methoden, Lizenzgrundlage. Alles auf dieser Seite kommt aus den
   Metadaten des Builds (discover/data/meta.json) und aus der Konfiguration
   - nichts hier ist eine zweite Wahrheit.
   ========================================================================= */
(function (global) {
  "use strict";

  var S = global.QuantShell;
  var D = global.VUDiscover;
  var el = S.el;

  function abschnitt(id, titel, kinder) {
    return el("section", { class: "dx-daten-abschnitt", id: "daten-" + id }, [el("h2", { text: titel })].concat(kinder));
  }
  function absatz(text) { return el("p", { text: text }); }
  function zeile(label, wert) {
    return el("div", { class: "dx-daten-zeile" }, [el("b", { text: label }), el("span", { text: wert })]);
  }

  function render(input) {
    var meta = input.meta || {}, u = input.universe || {};
    var rt = meta.realtime || {}, intr = rt.intraday || {};
    var idx = meta.indexes || [];
    var qual = meta.qualification && meta.qualification.rule ? meta.qualification.rule : null;
    var C = D.Cards;
    var stand = u.asOf ? C.dateShort(u.asOf) : "unbekannt";
    var pc = u.productComposition && u.productComposition.labels ? u.productComposition : null;

    /* Steckbrief (Owner 19.12.2026); vu-info.js lädt nur auf dieser Seite (Discover-Budget). Die Quellenangaben bleiben darunter. */
    var steckSlot = el("div", { class: "dx-daten-steck" });
    var STECK = { tags: [["amt", "SEC-Meldungen"], ["trend", "Tagesschluss"], ["uhr", "5-Minuten-Kurse"], ["leute", "Alle US-Aktien"]],
      ablauf: { h: "Jeden Tag", steps: ["Kurse holen", "Prüfen", "Sammlungen bauen"] },
      features: { h: "Was du bekommst", items: [["doc", "Offene Quelle", "Jede Zahl mit Herkunft"], ["kal", "Mit Datum", "Wie alt jede Zahl ist"], ["pruef", "Nichts geraten", "Fehlt etwas, steht es da"], ["neu", "Täglich neu", "Nach US-Handelsschluss"]] } };
    function fill() { steckSlot.innerHTML = global.VUInfo.steckbrief(STECK); }
    if (global.VUInfo && global.VUInfo.steckbrief) fill();
    else if (typeof document !== "undefined") { var sc = document.createElement("script"); sc.src = "/assets/vu-info.js"; sc.onload = function () { if (global.VUInfo) fill(); }; document.head.appendChild(sc); }
    var seite = el("main", { class: "dx-page dx-daten" }, [
      el("a", { class: "dx-back", href: "#/", text: "← Discover" }),
      el("h1", { text: "Daten & Quellen" }),
      el("p", { class: "dx-daten-lead", text: "Belegte Quellen. Nichts geschätzt." }),
      steckSlot,

      abschnitt("markt", "Marktdaten (Tagesschlusskurse)", [
        absatz("Kursreihen, Renditen, Jahreshochs und Scores beruhen auf Tagesschlusskursen des Produktuniversums (" +
               (u.securities || "–") + " US-Aktien mit Karte). Die Kurse sind split-bereinigt; Dividenden werden nicht eingerechnet. " +
               "Kursdaten aus lizenziertem Marktdatenpaket (Quellen: /infos/#quellen; Erklärung des Eigentümers vom 13.09.2026)."),
        zeile("Zusammensetzung", pc ? pc.labels.commonStock + "; " + pc.labels.productScope : "wird mit dem nächsten Lauf ergänzt"),
        zeile("Stand der Tagesreihen", stand),
        zeile("Aktualisierung", "täglich nach dem US-Handelsschluss (Abendlauf 22:30 UTC), danach Neuberechnung aller Reihen und Sammlungen"),
        zeile("Zeitraum auf der Aktienseite", "1 Woche bis 1 Jahr aus der Tagesreihe; 5 Jahre und Max aus einer Wochenreihe (Schlusskurs des letzten Handelstags jeder Woche) — nichts wird interpoliert")
      ]),

      abschnitt("intraday", "Tagesverlauf (5-Minuten-Kurse)", [
        absatz(rt.available
          ? "Der Tagesverlauf auf Karten und Aktienseiten besteht aus 5-Minuten-Kursen der laufenden oder der letzten abgeschlossenen regulären Sitzung " +
            "(15:30–22:00 deutscher Zeit, 09:30–16:00 New York). Die Kurse stammen aus dem IEX-Datenbestand (nur an der IEX gehandeltes Volumen; die Kursart nennt der Anbieter nicht). " +
            "Ein Workflow holt sie während der Sitzung im Takt von " + (intr.refreshMinutes || 5) + " Minuten; ein Lauf dauert rund fünf Minuten, die Auslieferung ein bis zwei. " +
            "„Markt geöffnet · Live“ heißt deshalb: laufende Sitzung, jüngster Stand höchstens rund zehn Minuten alt — die genaue Uhrzeit steht am Chart („Stand HH:MM“, deutsche Zeit). Sekundengenau ist das nicht, und es wird nicht behauptet. " +
            "Außerhalb der Hauptsitzung (Vorbörse, Nachbörse, Nachthandel von Sonntag 20:00 bis Freitag 20:00 New Yorker Zeit) zeigen Aktienseite und Discover eine eigene, beschriftete Zeile mit dem jüngsten Kurs aus dem Feed „24x5 Consolidated“ unseres Kursdatenanbieters samt Uhrzeit in deutscher Zeit (MEZ/MESZ); " +
            "das ist nur Anzeige: Tagesverlauf, Schlusskurse, Renditen und alle Modelle bleiben auf der regulären Sitzung (09:30–16:00 New York, 15:30–22:00 deutscher Zeit)."
          : "Für dieses Universum wird kein Tagesverlauf ausgeliefert."),
        zeile("Verzögerung", "in der Regel fünf bis acht Minuten (Lauf plus Auslieferung), im Zeitplan alle " + (intr.refreshMinutes || 5) + " Minuten"),
        zeile("Zeitzone", "Uhrzeiten auf der Seite sind deutsche Zeit (MEZ, im Sommer MESZ); Handelstag und Sitzung richten sich nach New York"),
        zeile("Aktualität", "Jeder Verlauf trägt einen Frische-Zustand: aktuell (laufende Sitzung), letzter Handelstag, nicht aktuell (älter als der letzte Handelstag) oder nicht verfügbar. " +
              "Ein Stand, der nicht der letzte Handelstag ist, wird nie als solcher beschriftet; er heißt „nicht aktuell“. Karenz nach Sitzungsbeginn und -schluss: " +
              ((intr.freshness && intr.freshness.graceMinutes) || 30) + " Minuten; für Tagesschlusskurse " + ((intr.freshness && intr.freshness.graceHours) || 6) + " Stunden.")
      ]),

      abschnitt("fundamentals", "Geschäftszahlen", [
        absatz("Umsatz, Gewinn, Cashflow, Margen und Bilanz kommen aus den bei der US-Börsenaufsicht eingereichten Jahres- und Quartalsberichten (EDGAR, XBRL-Companyfacts). " +
               "Jede Zahl trägt Geschäftsjahr, Einreichung und Accession-Nummer; Jahres-, Quartals- und Zwölfmonatswerte (TTM) werden nicht gemischt."),
        zeile("Aktualisierung", "täglich (neue Einreichungen), wöchentlich vollständig"),
        /* vu-currency: C - Schwellenwert im Methodiktext (50 Mio. USD Umsatz), kein angezeigter Betrag */
        zeile("Plausibilität", "Margen erst ab 50 Mio. $ Umsatz; Margen über 150 % oder Gewinne über dem 1,5-fachen Umsatz gelten als Zähler-/Nennerfehler und werden nicht gezeigt; " +
              "für Banken, Versicherer und andere Bilanzgeschäfte gibt es keine Free-Cashflow-Marge; ein Geschäftsjahr älter als zwei Jahre gilt als veraltet. " +
              "Fehlt eine Zahl aus einem dieser Gründe, nennt die Aktienseite den Grund.")
      ]),

      abschnitt("index", "Index-Mitgliedschaft", idx.length ? [
        absatz("Ob eine Aktie im S&P 500, im NASDAQ-100 oder im Dow Jones steht, liest Discover aus dem veröffentlichten Tagesbestand des jeweils abbildenden Fonds. " +
               "Das ist eine Mitgliedschaft mit Stichtag und Quelle, keine Schätzung aus Größe oder Börse. Indexnamen sind Marken ihrer Eigentümer.")
      ].concat(idx.map(function (i) {
        return zeile(i.indexName, i.memberCount + " Titel laut " + (i.proxy && i.proxy.etf ? i.proxy.etf + " (" + i.proxy.issuer + ")" : "Fondsbestand") +
                     ", Stichtag " + C.dateShort(i.asOf) + (i.stale ? " — Abruf zuletzt fehlgeschlagen, älterer Stand" : ""));
      })) : [
        absatz("Die Index-Reihen (S&P 500, NASDAQ-100, Dow Jones) erscheinen erst, wenn die Mitgliedschaftsdaten aus den veröffentlichten Fondsbeständen vorliegen. Bis dahin wird nichts geraten.")
      ]),

      abschnitt("methoden", "Methoden", [
        absatz("Die Sammlungen sind Regeln über gerechnete Kennzahlen, keine Meinungen. „Die stärksten Aktien“ heißt: Qualifikation zuerst (" +
               (qual ? "Score-Abdeckung ≥ " + Math.round(qual.minCoverage * 100) + " %, mindestens " + qual.minBars + " Handelstage Historie, Kurs über " + qual.minPrice +
                       /* vu-currency: C - Schwellenwert im Methodiktext, kein angezeigter Betrag. Die Grenze ist in USD definiert und bleibt es, auch wenn der Nutzer EUR sieht */
                       " $, mindestens " + Math.round(qual.minAvgDollarVolume20d / 1e6) + " Mio. $ Tagesumsatz" : "Liquidität, Historie, Kurs") +
               "), dann Rang nach Kursstärke über drei bis zwölf Monate, relativer Stärke zum Markt, Trendqualität und Abstand zum Jahreshoch. " +
               "Alle Fenster enden am letzten Handelstag — kein Blick in die Zukunft. Jede Karte trägt ihre Begründung maschinenlesbar (rankingReason)."),
        zeile("Bekannte Namen", "Die Bekanntheit ist redaktionell (" + ((meta.editorial && meta.editorial.recognition && meta.editorial.recognition.entries) || 0) +
              " Einträge). Sie entscheidet nie, ob ein Titel in einer Sammlung steht — nur, wie weit vorn ein qualifizierter Titel gezeigt wird."),
        zeile("Version", "Discover " + (meta.moduleVersion || "") + " · Methodik " + (meta.methodologyVersion || "") + " · Contract " + (meta.contractVersion || ""))
      ]),

      abschnitt("lizenz", "Lizenzen und Quellenangaben", [
        absatz("Marktdaten und Tagesverlauf: externer Kursdatenanbieter (Quellen: /infos/#quellen) (Tageskurse; Intraday aus dem IEX-Datenbestand). Nutzung auf Grundlage der Freigabe des Eigentümers " +
               "für die öffentliche Anzeige (13.09.2026); der Vertragstext liegt nicht im Repository. Geschäftszahlen: U.S. Securities and Exchange Commission (EDGAR), gemeinfrei. " +
               "Index-Mitgliedschaft: öffentliche Bestandsveröffentlichungen der Fondsgesellschaften (BlackRock/iShares, Invesco, State Street/SPDR). " +
               "S&P 500 ist eine Marke von S&P Dow Jones Indices, NASDAQ-100 von Nasdaq, Inc., Dow Jones Industrial Average von S&P Dow Jones Indices."),
        absatz("Firmenlogos: zuerst Wikimedia Commons, nur Dateien mit freier Lizenz (gemeinfrei, CC0, CC BY, CC BY-SA, Apache 2.0, MIT); wo es dort keins gibt, " +
               "das Icon von der offiziellen Website des Unternehmens, sonst das Logo aus seinen Pflichtmeldungen. Logos werden unverändert, nur verkleinert und einheitlich eingepasst gezeigt; die Quelle steht auf der " +
               "jeweiligen Aktienseite. Logos und Firmennamen sind Marken ihrer jeweiligen Inhaber; sie dienen hier allein der Identifizierung des " +
               "Unternehmens und bedeuten keine Verbindung zu Vision Universe. Auf Wunsch eines Rechteinhabers wird ein Logo entfernt."),
        absatz(meta.disclaimer || "Discover zeigt Kursverhalten, keine Anlageempfehlung.")
      ])
    ]);
    /* Quellen, Lizenz und Regeln bleiben vollständig, aber zugeklappt (Owner 19.12.2026). */
    if (typeof document !== "undefined") {
      var deep = el("details", { class: "dx-daten-deep", style: "margin-top:24px" }, [el("summary", { text: "Alle Angaben im Detail +", style: "cursor:pointer;font-size:16.5px;font-weight:800;padding:14px 0;list-style:none" })]);
      Array.prototype.slice.call(seite.querySelectorAll(".dx-daten-abschnitt")).forEach(function (n) { deep.appendChild(n); });
      seite.appendChild(deep);
    }
    return seite;
  }

  global.VUDiscover = global.VUDiscover || {};
  global.VUDiscover.Daten = { render: render };
})(window);
