# Fundamental 2.0

> **Einstieg Fundamental.** Aktuelle Arbeitsregeln: [CLAUDE.md](../CLAUDE.md); datierte Entscheidungen: [Neustart-Plan](PLAN_NEUSTART_2026-11.md). Bei Widersprüchen zu historischen Abschnitten gelten diese Quellen. Weitere Seiten sind Fachbelege, keine parallelen Einstiege. [Landkarte](README.md).


Produktwelt `/fundamental/` (Hash-Routen, ohne Abhängigkeiten). Zahlen und Abdeckung: [FUNDAMENTAL_DATA_COVERAGE.md](FUNDAMENTAL_DATA_COVERAGE.md) (erzeugt mit `products/fundamental/producer/coverage-report.mjs`).

## Ansichten

| Route | Ansicht |
|---|---|
| `#/` | Startseite: Hero, sechs Ranglisten-Karten (Name, Kürzel, Wert, Branchenmedian, Mini-Verlauf; auf dem iPhone waagerecht wischbar), Branchen, Discover-Auswahlen |
| `#/entdecken`, `#/suche`, `#/methodik` | Ziele des Produkt-Docks (unverändert) |
| `#/rangliste/<id>`, `#/branche/<SIC2>` | Rangliste einer Kennzahl, Branche nach SIC-Hauptgruppe |
| `#/<T>` | Überblick: Kurs, Kennzahlen, Entwicklung, Umsatz & Gewinn, Branche |
| `#/<T>?ansicht=kennzahlen` | Katalog aller Kennzahlen mit Suche und Kategorien; Kopfzeile: definiert · mit Wert · mit Verlauf |
| `#/<T>?ansicht=kennzahl&k=<id>[&p=q]` | Detail: jährlich/quartalsweise, 3J/5J/10J/Max, Balken oder Linie, Vergleich mit Branchenmedian oder Wettbewerbern, Einordnung, CAGR, Tabelle mit Veränderung und SEC-Quelle; Bewertung mit geprüftem Verlauf zum GJ-Ende |
| `#/<T>?ansicht=kennzahl&k=<id>&plus=<id>.<id>[&d=achsen\|index\|getrennt]` | Dieselbe Detailansicht mit bis zu drei weiteren Kennzahlen im gemeinsamen Verlauf („+ Kennzahl“), siehe „Mehrere Kennzahlen im Verlauf“ |
| `#/<T>?ansicht=vergleich[&t=sektor]` | Branchenvergleich: Branche oder Sektor, Wettbewerber „Größte“ oder „Ähnliche Größe“, Anzahl gültiger Werte, Lage ohne Wertung, Entwicklung zum Branchenmedian |
| `#/<T>?ansicht=finanzen[&t=bilanz\|cashflow][&p=q]` | GuV, Bilanz, Cashflow (5J/10J/Alle bzw. 4Q/8Q/Alle) |
| `#/<T>?ansicht=mehr` und `?ansicht=dividende\|analysten\|bewertung\|aktie\|unternehmen\|quellen` | Weitere Bereiche |

Unteransichten stehen im Query-Teil, damit `core/stock-context.js#parse` die Adresse weiter als Aktie erkennt.

**Darstellung nach App-Konzept 2 (Owner-Freigabe 14.11.2026):** Startseite mit dunkler Kopfkachel, Ranglisten und Branchen als Balkenrennen, Checklisten als Ringe, Kapitel als Kacheln; Tiefe öffnet sich im Fenster (`VUUI.popup`), jede Seite endet mit einer „Weiter“-Karte. Inhalte, Regeln und Adressen sind unverändert; aus dem Prototyp nicht gebaut sind Termine der Quartalszahlen und das Schätz-Spiel (dafür gibt es keine Daten).

## Daten

| Quelle | Pfad (ausgeliefert) | Erzeuger | Inhalt |
|---|---|---|---|
| SEC-Historie | `/fundamental/data/history/<shardKey>.json.gz` | `products/fundamental/producer/build-history.mjs` im Release (`build-release.mjs`), nie committet | Geschäftsjahre, eigenständige Quartale, LTM aller Kennzahlen der SEC-Verbraucherdateien, Meldung je Wert; ältere Geschäftsjahre aus `quant/data/sec/consumer-history` (derselbe Erzeuger), siehe [FUNDAMENTAL_HISTORY_DEPTH.md](FUNDAMENTAL_HISTORY_DEPTH.md) |
| Discover-Aktiendatei | `/discover/data/stocks/US_REAL/<T>.json` | Discover | Kurs, Bewertung (KGV, KUV, Börsenwert, FCF-Rendite), Ersatz-Reihen |
| Screener-Universum | `/screener/data/universe-US_REAL.json` | Screener im Release | Querschnitt: Branche, KBV, EV-Kennzahlen, ROIC … aller US-Aktien |
| Branchenmediane | `/fundamental/data/history/industry/<sic4-NNNN\|sic-NN\|sec-ID>.json` | `build-history.mjs#industryMedians` im Release | Median je Geschäftsjahr und Anzahl Unternehmen (mind. 5) für Quoten, Renditen, Wachstum und geprüfte Bewertung |
| Vergleichsgruppen | `/fundamental/data/history/peers.json` | `build-history.mjs#peerIndex` im Release | SIC-4-Code → Kürzel, SEC-Bezeichnung |
| Wochenreihe | `/quant/data/market/discover-series-long/<securityId>.json` | Markt-Pipeline | Kurs splitbereinigt + Split-Beleg des Anbieters |
| Analysten | `/dashboard/data/analyst_ratings.json` | Dashboard | 11 Titel, Finnhub + FMP |

Die Seite liest die SEC-Historie zuerst. Fehlt sie, nimmt sie den Discover-Block und **zeigt das an**: Hinweis „Volle Historie gerade nicht verfügbar“ und `data-fu-source="discover"` am Hauptelement. Der Release-Smoke (`scripts/vu2/production-smoke.mjs`) prüft, dass `/fundamental/#/NVDA` aus der Historie liest.

Keine Identität außerhalb von `core/identity.js`: Scherben über `shardKey`, Kürzel → CIK aus der Discover-Aktiendatei.

## Regeln (fachlich)

- **Aktienzahl im Börsenwert (Audit 09.12.2026):** Börsenwert, KUV und FCF-Rendite rechnen mit der jüngsten gemeldeten ausstehenden Aktienzahl, auch aus dem 10-Q-Deckblatt (`build-discover-data.mjs#currentShares`); vorher nur mit der Jahreszahl (Stichprobe: 36 von 56 Titeln veraltet, HBAN 22,0 statt 28,3 Mrd. $). Liegt die Quartalszahl unter 60 % der verwässerten Jahreszahl (nach eindeutigen Splits), gilt sie als Teilzahl einer Aktienklasse (Mobileye) und zählt nicht. Neubau 09.12.: 2.498 Titel geändert, 71 erstmals mit Börsenwert, 7 ohne (bestehende Plausibilitätsprüfungen).
- **Kein leeres Feld ohne Erklärung, keine Ersatzzahl (Owner 05.12.2026):** Ist eine Kennzahl nicht aussagekräftig, steht statt der Zahl der Grund, nie ein Minus oder eine 0: KGV „Verlust“, EV/EBITDA „EBITDA negativ“, KBV „Eigenkapital negativ“, Gesamtschulden „keine Schulden gemeldet“, Marge „Extremwert“ oder „Bilanzgeschäft“. Ohne bekannten Grund steht „nicht in den SEC-Meldungen“ (bei zurückgehaltener Bewertung deren Grund). Wo die SEC eine Eingabe nicht liefert und eine positive Näherung möglich ist, steht sie, klar als „geschätzt“ markiert: Unternehmenswert mit nicht gemeldeten Schulden = 0 (EV, EV/Umsatz, EV/EBITDA; nicht bei Banken); Bruttomarge ohne Herstellungskosten als Median der SIC-Hauptgruppe; operative Marge ohne Zeile „operatives Ergebnis“ als (EBITDA − Abschreibungen) ÷ Umsatz, sonst Vorsteuermarge; EBITDA ohne Abschreibungen aus den gemeldeten Quartalen hochgerechnet, sonst das EBIT. Echte Margen bei Umsatz unter 50 Mio. $ stehen mit diesem Hinweis. Quelle ist die Screener-Spalte `nv` (Tripel Spalte, Wert oder null, Grundcode; mehrere Gründe mit „+“; `products/screener/producer/build-universe.mjs#negativeValues`, `#marginValues`, `#grossMarginEstimates`, `#ebitdaEstimate`). Nur die Anzeige liest sie: Filter, Ranglisten, Branchenmediane, Verläufe und Quant-Scores lesen weiter die Spalten selbst. EV/EBITDA bei Banken und Versicherern: „für Banken und Versicherer nicht definiert“.
- Im Verlauf wird nichts geschätzt. Fehlt eine Eingabe, bleibt der Zeitraum leer, mit Grund: in der Tabelle „Bewertung nach jedem Jahresbericht“ trägt jede Lücke einen Fußnotenbuchstaben, der Grund steht unter der Tabelle; jede Kennzahl hat eine Zeile, auch ohne Wert.
- Banken und Versicherer (SIC-Bereiche BANK, INSURER): Unternehmenswert, EV/Umsatz, EV/EBITDA und Nettoschulden/EBITDA sind nicht definiert (Einlagen und Policen sind das Geschäft) und zeigen „für Banken und Versicherer nicht definiert“, aktuell wie im Verlauf; im Screener sind diese Spalten für sie leer.
- **Weitere Kennzahlen (06.12.2026):** Liquiditätsgrad mit und ohne Vorräte, Working Capital, Zinsdeckung, Lagerdauer, Forderungslaufzeit, Goodwill-Anteil, Kapitalumschlag, Aktienrückkäufe, Ausschüttung an Aktionäre zum Free Cashflow, Dividendenwachstum, Jahre mit steigender Dividende, Piotroski F-Score und Altman Z''-Score (Buchwerte). Quelle sind Jahreswerte, die die SEC-Normalisierung schon lieferte und die Verbraucherschicht jetzt mit ausgibt (`scripts/quant/sec/consumer.py#REPORTED_METRICS`, `#INDUSTRY_REPORTED`). Piotroski und Altman sind veröffentlichte Formeln und stehen als Rechengröße mit Quelle, nicht als Einstufung; kein Quant-Score liest sie. Bei Banken und Versicherern zeigen die Kennzahlen des Industriegeschäfts „für Banken und Versicherer nicht definiert“. Dafür gibt es Branchenkennzahlen, nur in ihrer Branche: Banken Zinsüberschuss, Kosten-Ertrags-Quote, Risikovorsorge zu Krediten, Kredite zu Einlagen; Versicherer verdiente Prämien und Schadenquote; REITs FFO und FFO je Aktie, beide als „geschätzt“ markiert (Nettogewinn + Abschreibungen; FFO ist kein SEC-Pflichtwert). Jahre mit steigender Dividende zählen nur Jahre mit SEC-Daten; über einen Split wird das Vorjahr durch das übliche Split-Verhältnis geteilt.
- **Im Screener (07.12.2026):** Zinsdeckung, Liquiditätsgrad, Altman Z'', Piotroski F, Dividendenwachstum, Jahre mit steigender Dividende und Ausschüttung zum Free Cashflow sind filterbar (Gruppe „Dividende & Rückkäufe“ für die drei Dividendenwerte). Der Screener-Erzeuger rechnet sie mit `catalog.current()` aus demselben Kennzahlen-Buch wie diese Seite (`products/screener/producer/build-universe.mjs#catalogColumns`), also dieselbe Zahl hier und dort. Leere Zellen tragen einen Grund: für Banken und Versicherer nicht definiert, nicht in den SEC-Meldungen oder keine SEC-Finanzdaten. Kredite zu Einlagen liest seit Registry 1.11.0 auch den CECL-Ausweis der Banken (letztes Geschäftsjahr 9 → 207 von 298 Banken).
- **Lücken in Bilanz, GuV und Cashflow (11.12.2026):** Jede leere Zelle der Rechenwerk-Tabellen trägt wie die Bewertungstabelle einen Fußnotenbuchstaben mit Grund (Tooltip und Liste unter der Tabelle), z. B. JPMorgan „Kredite zu Einlagen“ 2019: „nicht in den SEC-Meldungen“. Seit 12.12.2026 abgeleitet: Nettokredite der Banken aus brutto minus Risikovorsorge, wenn netto fehlt (Registry 1.12.0, Formel 1.6.0, nur Jahreswerte, nur Banken; JPMorgan 2019: 945,6 − 13,1 = 932,5 Mrd. $). Kein Quant-Score liest die Kennzahl. Gemessen an 61 Banken mit Lücken: 21 Bank-Jahre füllbar, kein bestehender Wert ändert sich. Die CECL-Vorsorgekonzepte taugen nicht als Ersatz, weil spätere 10-K unter dem 31.12.2019 den Bestand nach CECL melden (Bank of America 9,42 → 12,36 Mrd. $). Den Beleg je Brutto-Konzept (≥ 50 Banken, `test_industry_layer`) liefert der Bank-Zensus des SEC-Wochenlaufs (`quant/data/sec/concept-census-banks.json`, SIC 6020–6036); `unmapped-concepts-banks.json` führt nur die 80 häufigsten unbekannten Konzepte. Auffällig dabei: Ameris (CIK 351569) meldet 2016 Nettokredite von 354 Mio. $ bei 6 % der Einlagen, vermutlich ein Teilportfolio.
- **Jahr gegen Quartale:** Ergeben die vier Quartale eines Geschäftsjahres den Jahreswert nicht (±1 %), werden diese Quartale nicht gezeigt (`catalog.js#quarterMismatch`). Gewinn je Aktie ist ausgenommen (Aktienzahl je Quartal).
- **Splits ohne Rückrechnung:** Springt die verwässerte Aktienanzahl zwischen Jahren in Split-Größe (≥ 1,8 oder ≤ 0,55), gibt es über den Sprung keine Raten bei Werten je Aktie.
- **Währung:** Beträge in der Berichtswährung des Unternehmens. Im Querschnitt werden Beträge von Nicht-USD-Berichterstattern nicht mit Dollarwerten verglichen; Quoten schon.
- **Margen** über 150 % des Umsatzes gelten als nicht plausibel.
- **Ranglisten:** Größenuntergrenze und Plausibilitätsgrenzen stehen an jeder Liste (`catalog.js#RANKINGS`).
- **Kein Urteil:** Fundamental zeigt keine Einstufungen („stark“, „solide“) und keinen Score. Die Discover-Einstufungen und -Sätze werden bewusst nicht übernommen.

## Historische Bewertung (nach jedem Jahresbericht)

`catalog.js#historicalValuation`, nur in USD berichtende Unternehmen. Jeder Wert ist gebaut wie der aktuelle (Kurs ÷ zuletzt gemeldete Jahres- bzw. LTM-Zahl), nur zu einem früheren Datum – mit dem **Kurs nach der Veröffentlichung** und nie mit heutigem Kurs (zu später korrigierten Jahreszahlen siehe „Grenze“ unten):

1. **Datum:** Einreichung des Jahresberichts (10-K) bei der SEC. Quelle: SIC-Verlauf der SEC-Pipeline (`quant/data/sec/sic-history`, jedes 10-K/10-Q mit Annahmezeitpunkt), für Berichte nach dessen letztem Lauf das Meldedatum der Jahreswerte selbst (`build-history.mjs#publicationDates`). Ohne Datum kein Wert (`NO_PUBLICATION_DATE`).
2. **Kurs:** erster Wochenschluss **nach** diesem Datum (höchstens 10 Tage danach) aus der splitbereinigten Wochenreihe (ADR-002). Ein Kurs vor der Veröffentlichung würde einen damals unbekannten Gewinn verwenden (Look-ahead) – das KGV „am GJ-Ende“ wurde deshalb ersetzt.
3. **Splits:** Gewinn je Aktie und Aktienzahl wie gemeldet; herausgerechnet werden nur Splits **nach** dem Meldedatum, laut Split-Beleg des Kursanbieters (`corporateActions.splits`, Quelle `PROVIDER_SPLIT_FACTOR`).
4. **KGV:** Kurs ÷ bereinigter verwässerter Gewinn je Aktie des Geschäftsjahres (= LTM am Tag des Jahresberichts). Gegenprobe Nettogewinn ÷ bereinigte verwässerte Aktienzahl ±10 %, kein Sprung der Aktienbasis in Split-Größe (Faktor ≥ 1,8 oder ≤ 0,55). Bei Verlust kein KGV.
5. **Börsenwert:** Kurs × ausstehende Aktien (bereinigt wie oben); Gegenprobe gegen die verwässerte Durchschnittszahl ±10 %.
6. **Unternehmenswert:** Börsenwert + Finanzschulden − Zahlungsmittel aus der Bilanz dieses Geschäftsjahres (wie im Screener). Fehlt eines, kein EV.
7. **Verhältnisse:** KUV, KBV (Eigenkapital > 0), EV/Umsatz, EV/EBITDA (> 0), Free-Cashflow-Rendite (auch negativ), Dividendenrendite – jeweils Werte des Geschäftsjahres.

**Vergleichbarkeit:** Aktuelles KGV (Discover = Screener) = Schlusskurs ÷ verwässerter Gewinn je Aktie der letzten zwölf Monate laut letztem 10-Q/10-K; Querschnittsmedian aus denselben Werten (nur Unternehmen mit Gewinn). Historisches KGV und sein Branchenmedian folgen derselben Rechnung zum Tag des Jahresberichts. Beispiel NVIDIA: aktuell 212,21 $ (22.10.2026) ÷ 7,91 $ = 26,8; GJ 2026 nach dem 10-K vom 25.02.2026: 177,19 $ (27.02.2026) ÷ 4,90 $ = 36,2.

**Grenze (Restatements):** Werte stammen aus der jeweils neuesten Meldung (`as_of_latest` der Verbraucherdaten). Hat ein Unternehmen einen Jahreswert später korrigiert (10-K/A oder Vorjahresspalte des nächsten 10-K), steht im Verlauf der korrigierte Wert – zum Kurs nach dem *ursprünglichen* 10-K. Der Kurs ist damit look-ahead-frei, die Kennzahl im betroffenen Jahr nicht zwingend: sie kann vom am Meldetag sichtbaren Wert abweichen. Die ursprünglich gemeldeten Fassungen liegen in der Auslieferung nicht vor; companyfacts unterscheidet eine unveränderte Wiederholung in einer späteren Meldung nicht von einer Korrektur, deshalb wird kein Jahr als „korrigiert“ markiert. In der Oberfläche steht diese Einschränkung bei jeder historischen Bewertungskennzahl und in der Methodik.

Abdeckung: [FUNDAMENTAL_DATA_COVERAGE.md](FUNDAMENTAL_DATA_COVERAGE.md). **Nicht berechnet:** PEG und Verhältnisse für Berichte in anderer Währung.

## Zeiträume: Geschäftsjahr, Quartal, LTM

- **GJ:** Jahreswert aus dem 10-K (oder Summe von vier eigenständigen Quartalen). Das Jahresdiagramm zeigt nur abgeschlossene Geschäftsjahre.
- **Quartal:** eigenständige Quartale; Q4 ist Jahreswert minus neun Monate („berechnet“). Für Werte je Aktie wird ein so berechnetes Quartal **nicht** gezeigt (andere Aktienzahl je Zeitraum, `DERIVED_PER_SHARE`).
- **LTM:** Summe der letzten vier eigenständigen Quartale. Die Kopfzeile nennt die Quartale und das letzte Geschäftsjahr, z. B. NVIDIA: LTM = Q3 GJ 2026 bis Q2 GJ 2027 (bis 26.07.2026) 302,97 Mrd. $; GJ 2026 (bis 25.01.2026) 215,94 Mrd. $ – beides exakt die Summe der SEC-Quartalswerte.

## Datenstand und Aktualität

- Jede Aktienseite zeigt den neuesten Berichtszeitraum und das Datum der letzten verarbeiteten SEC-Meldung.
- Liegt bei der SEC bereits ein neuerer 10-Q/10-K vor (`quant/data/fundamentals/daily/state.json` der täglichen SEC-Pipeline), steht dort sichtbar, dass er in den verarbeiteten Daten noch fehlt. Zahlen aus Ergebnismitteilungen (Pressemitteilung, 8-K) werden nicht übernommen; maßgeblich sind die eingereichten 10-Q/10-K.
- **Ablauf:** tägliche SEC-Pipeline (`sec-fundamentals-daily.yml`, 06:15 UTC) erkennt neue Meldungen → Wächter `monitor.yml`, Teil `sec-frische` (vormals `fundamental-sec-freshness.yml`; `products/fundamental/producer/sec-freshness.mjs`) vergleicht mit den Verbraucherdateien und stößt bei neuen periodischen Meldungen den bestehenden Erzeuger `sec-consumer-fundamentals.yml` an (höchstens einmal je 18 Stunden; sonst wöchentlich montags) → dieser committet Verbraucher- und Discover-Daten → das Release (`pages-release.yml`, ausgelöst durch den Erzeuger) baut die Fundamental-Historie neu. Kein Code-Merge nötig.
- **Veröffentlichung prüfen:** Nach jedem Lauf des Erzeugers startet der Job `publish` desselben Wächters (Rückfall: täglich 19:50 UTC für den jüngsten Lauf der letzten 26 Stunden).
  - Lauf gescheitert (z. B. in der eigenen Regressionsprüfung des Erzeugers): nichts wurde committet → roter Lauf mit Hinweis, keine Wiederholung.
  - Lauf erfolgreich: wartet auf ein erfolgreiches `pages-release.yml` auf `main`, das danach entstanden ist (es startet per `workflow_run` und werktags ohnehin alle 5 Minuten). Kommt binnen 15 Minuten keines, wird es **einmal** per `workflow_dispatch` mit Standard-Eingaben angestoßen.
  - Danach vergleicht `products/fundamental/producer/verify-publication.mjs` die Auslieferung mit `main`: `status.json` mit demselben `consumerAsOf` wie die Verbraucherdateien, und für bis zu 8 frisch übernommene 10-Q/10-K (laut `state.json`) muss die ausgelieferte Scherbe genau diese Meldung (Accession) enthalten. Bis zu 6 Versuche im Abstand von 2 Minuten (CDN); sonst roter Lauf.
  - Weder der Erzeuger noch `pages-release.yml` werden dafür verändert; der Wächter schreibt nichts ins Repository.
- **Alarm:** Der tägliche Lauf des Wächters wird rot, wenn eine neue 10-Q/10-K seit mehr als 3 Tagen nicht in den Verbraucherdaten steht oder der Erzeuger seit 8 Tagen keinen erfolgreichen Lauf hatte; GitHub meldet gescheiterte Läufe dem Eigentümer. Ein gescheiterter Erzeugerlauf wird am Folgetag einmal neu angestoßen (18-Stunden-Sperre), nicht in einer Schleife.
- **Täglich, auch am Wochenende:** `sec-fundamentals-daily.yml` (06:15 UTC) und der Wächter (nach dem täglichen Lauf, Rückfall 14:40 UTC) laufen jeden Tag; `pages-release.yml` startet nach jedem Erzeugerlauf per `workflow_run`, unabhängig vom Wochentag.
- Meldungen, die ein Verbraucherlauf schon hatte und nicht übernommen hat, werden nur gemeldet (`notAdopted`), nicht täglich neu angestoßen. Ursachen je Meldung (fehlende SEC-Daten, Verarbeitungsgrenze, nicht unterstützt, sonstige): [FUNDAMENTAL_SEC_GAPS.md](FUNDAMENTAL_SEC_GAPS.md).

## Branchenmedian je Geschäftsjahr

`build-history.mjs#industryMedians` rechnet beim Release-Bau mit derselben Logik wie die Seite (`catalog.js`) je SEC-Branche (SIC-Hauptgruppe, Quelle `quant/data/product/sic-peer-taxonomy-v1.json`) und je Sektor (`products/screener/producer/sic.mjs#sectorFromSic`) den Median jeder Quote, Rendite, Wachstumsrate und geprüften Bewertung je Geschäftsjahr. Ein Median braucht mindestens 5 Unternehmen mit Wert; die Anzahl steht an jedem Wert. Keine Beträge (Median sagt nichts, Währungen mischen sich). Geschäftsjahre enden unterschiedlich; verglichen wird je Geschäftsjahr, wie gemeldet.

## Vergleichsgruppen

| Gruppe | Definition | Datei |
|---|---|---|
| **Wettbewerber** (Standard) | gleicher vierstelliger SEC-SIC-Code (z. B. 3674 Halbleiter), mindestens 5 Unternehmen mit Börsenwert | `peers.json`, `industry/sic4-NNNN.json` |
| Branche | gleiche SIC-Hauptgruppe (zwei Stellen; 36 enthält z. B. auch GE mit SIC 3600) | `industry/sic-NN.json` |
| Sektor | sic-sector-1.0.0 | `industry/sec-ID.json` |

Quelle des Codes: `quant/data/product/sic-peer-taxonomy-v1.json` (wie Screener), Bezeichnung: `quant/data/sec/sic-history/sic-codes.json` (SEC, englisch). Median, Lage, Balken, Tabelle und Verlauf zum Median kommen immer aus derselben gewählten Gruppe; die Anzahl der Unternehmen mit gültigem Wert steht dabei. Kennzahl-Detail und Überblick nutzen die engste verfügbare Gruppe. Keine redaktionelle Auswahl: Der Code ist die offizielle, je Unternehmen von der SEC geführte Klassifikation; er kann veraltet sein oder Geschäftsmodelle grob zusammenfassen.

## Mehrere Kennzahlen im Verlauf

In jeder Kennzahl-Detailansicht mit Verlauf (alle außer PEG) blendet „+ Kennzahl“ bis zu drei weitere Kennzahlen desselben Unternehmens ein: Auswahl mit Suche, Kategorien und Vorschlägen. Jede lässt sich einzeln entfernen; die Hauptkennzahl bleibt. Die Auswahl steht in der Adresse (`&plus=`, `&d=`). Dann gibt es keinen Branchen- oder Wettbewerbervergleich und kein Balkendiagramm. Entfernt man alle weiteren Kennzahlen, ist die Ansicht wieder wie vorher, einschließlich Diagrammart und gewählter Vergleichsgruppe.

`fundamental/engine/compare.js` rechnet keine Kennzahl neu. Jede Reihe kommt unverändert aus `catalog.js#seriesOf`; compare.js legt nur fest, was sich zeitlich zusammenführen lässt:
- **Eine Zeitraum-Art je Diagramm:** Geschäftsjahre oder eigenständige Quartale, zusammengeführt über den Schlüssel des Zeitraums (gleiches Unternehmen, gleiche Geschäftsjahre). LTM wird nicht mit Jahren oder Quartalen gemischt.
- **Bewertung nur je Jahresbericht:** Kurs = erster Wochenschluss nach Einreichung des 10-K, mit den Zahlen desselben Geschäftsjahres. Diese Zahlen waren zum Kursdatum veröffentlicht. Liegt ein Kursdatum nicht nach der Veröffentlichung, wird der Wert verworfen (`LOOKAHEAD`). In Quartalsansichten gibt es keine Bewertung (`VALUATION_ANNUAL_ONLY`).
- **Berichtszeitraum und Veröffentlichung getrennt:** Beim Ablesen stehen das Ende des Berichtszeitraums und das Datum des Jahresberichts (Quartale: jüngste SEC-Meldung mit diesem Wert), bei Bewertung dazu Kurs und Kursdatum.
- **Lücken bleiben Lücken:** Es wird nicht interpoliert und keine Linie über eine Lücke gezogen. Eine Kennzahl ohne mindestens zwei Werte in der gewählten Zeitraum-Art steht nicht im Verlauf, mit Grund (z. B. `ANNUAL_ONLY` für ROE quartalsweise).
- **Einheiten:** Verschiedene Einheiten (Betrag, je Aktie, Aktien, Prozent, Faktor) teilen nie eine Achse.
  - Eine Einheit: eine Achse.
  - Zwei Einheiten: links und rechts (Hauptkennzahl links), mit Hinweis, dass Schnittpunkte nichts bedeuten.
  - Mehr Einheiten: „Index 100“ oder „Getrennt“ (ein Diagramm je Kennzahl, gemeinsame Zeitachse und gemeinsames Ablesen).
- **Index 100:** Jeder Wert ÷ Wert im ersten Zeitraum, in dem alle indexierten Kennzahlen positiv sind, × 100. Wachstumsraten werden nicht indexiert.

„Max“ zeigt alle verfügbaren Zeiträume und nennt das erste Jahr je Kennzahl („Max: alle verfügbaren Geschäftsjahre – KGV seit GJ 2009 (17 Jahre) · Umsatz seit GJ 2007 …“); die Achse folgt der längsten Reihe, kürzere haben davor Lücken. „10J“ bleibt fest zehn Jahre.

Farben je Platz der Auswahl (`--fu-m0` … `--fu-m3`, hell und dunkel getrennt gestuft und auf Farbsehschwächen geprüft); eine entfernte Kennzahl färbt die übrigen nicht um. „Alle Werte im Vergleich“ zeigt die Tabelle mit Grund je Lücke; „Vergrößern“ öffnet das Diagramm im Dialog.

## Chart-Baukasten (gebaut 01.01.2027, Stufe 1)

Auftrag des Owners: mehrere Aktien, mehrere Kennzahlen und den Aktienkurs in einem großen Schaubild selbst zusammenstellen (Vorbild Fiscal.ai, aktien.guide). Heute geht entweder eine Firma mit bis zu vier Kennzahlen oder eine Kennzahl mit bis zu vier Firmen; der Kurs lässt sich nicht einblenden. Ein klickbarer Entwurf mit echten Zahlen liegt dem Owner vor.

- **Ort:** `#/baukasten/chart?f=NVDA~AMD&k=revenue.b.k~pe.l&z=10` (zweiteilig, damit der Navigator darin keine Aktie liest). Einstieg über die Startseite von Fundamental, die Aktienseite und jede Kennzahl einer US-Aktie. Noch kein Eintrag im Menü (`assets/site-navigation.js` ist UI-geschützt, braucht die Owner-Freigabe). Die Auswahl steht vollständig in der Adresse.
- **Code:** `fundamental/engine/bench.js` (Zeitachse, Vergleich, Sätze, Story-Szenen, Adresse; Tests `products/fundamental/tests/bench.test.mjs`), `fundamental/bench.js` und `bench.css` (Ansicht). Alles lädt erst mit der Ansicht, der Story-Player `aktie/reel.js` erst beim Start der Story.
- **Speichern:** „Meine Charts“ liegt auf dem Gerät (`localStorage`, höchstens 24); ins Konto kommt es mit Stufe 2.
- **Story-Ende:** Links auf die recherchierten Firmen-Reels (`/aktie/#/<Kürzel>/reel`).
- **Nicht wählbar:** Werte je Aktie, Stückzahlen, Tage und Punkte. Beträge in verschiedenen Berichtswährungen stehen nicht nebeneinander.
- **Umfang:** bis vier Firmen mal bis vier Kennzahlen. Je Kennzahl ein Feld, alle Felder auf einer Zeitachse mit gemeinsamem Ablesen. Der Kurs liegt zuschaltbar hinter jedem Feld oder ist ein eigenes Feld.
- **Ein Schaubild:** alle Reihen als Index ab dem ersten Zeitraum, in dem alle Berichtszahlen positiv sind. Wachstumsraten nehmen nicht teil (wie `compare.js#indexed`).
- **Zeitachse nach Kalender:** Ein Geschäftsjahr steht in dem Kalenderjahr, in dem seine Mitte liegt (NVIDIA GJ 2026 bis 25.01.2026 und Broadcom GJ 2025 bis 02.11.2025 gehören zu 2025). Der heutige Firmenvergleich paart nach GJ-Nummer und stellt damit Zeiträume nebeneinander, die bis zu elf Monate auseinanderliegen. Bewertung steht am Kursdatum nach dem Jahresbericht.
- **Kurs:** Wochenreihe `discover-series-long`. Eine Firma in Dollar, mehrere als Index ab dem ersten gemeinsamen Datum; eigene Skala rechts mit Hinweis.
- **Farbe = Firma** (bleibt beim Entfernen anderer), Form = Art der Zahl. Keine neue Kennzahlenrechnung: alle Werte unverändert aus `catalog.js#seriesOf`.
- **Optik (dritter Entwurf, 01.01.2027, ersetzt das Layout nach Fiscal.ai und die Farbe je Firma):** Aufbau wie Aktienseite und Aktienkarten. Je Aktie eine Karte mit Logo, großer Zahl und Wachstumspille; darunter eine neongrüne Karte mit dem wichtigsten Satz zur ersten Kennzahl und eine schwarze Story-Kachel; dann Kennzahlen als Pillen, Zeitraum und je Kennzahl eine graue Chartkarte. Farben nur aus der Marke: Neongrün, Schwarz, Grau, schraffiert (ein Platz je Aktie, auch bei Linien: die vierte gepunktet), dazu Legende und Endwerte. Eine Aktie allein: schwarze Balken, letzter Wert neongrün. Gestapelt nur ohne negative Werte.
- **Story aus der Auswahl:** Das Muster des Unternehmens-Reels (`aktie/reel.js`, `aktie/reel.css`), aber für mehrere Aktien und ohne Redaktion, rein aus den Chartdaten: Titel mit Logos, Zeitraffer je Geldgröße, Schätzfrage (ab zwei Aktien), je Quote oder Bewertung ein Balkenvergleich, „Aus 10.000 $ wurden“ nur mit eingeblendetem Kurs, Abschlusskarte. Sie gilt für eine bis vier Aktien und entsteht bei jedem Tausch neu: eine Aktie = eigener Verlauf ohne Schätzfrage, zwei = Duell. Verluste erscheinen gestrichelt statt zu entfallen; ohne gemeinsame Wachstumsbasis fragt die Schätzfrage nach dem letzten Stand. Wachstum und Zeitraffer vergleichen nur Zeiträume, für die alle Aktien Werte haben. Im Produkt nutzt sie denselben Player; eine MP4 zum Posten wäre ein eigener Schritt.
- **Stufen:** 1. Ansicht mit Vorlagen und Link (vorhandene Daten genügen). 2. „Meine Charts“ im Konto, Bild-Download, Reports. 3. mehr als 8 Quartale, fortlaufendes KGV, Europa, Index als Vergleichslinie (braucht erweiterte Datenläufe).
- **Zugang:** Chart und Story sind frei; Speichern im Konto (Stufe 2) braucht ein kostenloses Konto.

## Vergleich ohne Wertung

Lage = „höher als x % der Gruppe“ (Anteil mit niedrigerem Wert). Ein höheres KGV oder ein höherer Verschuldungsgrad ist nicht „besser“; deshalb gibt es im Unternehmensvergleich keinen Platz und keine Farbe für gut oder schlecht. Ranglisten der Startseite sortieren eine Kennzahl mit sichtbarer Regel – sie sind getrennt von jeder Einordnung und keine Empfehlung.

## Kennzahlen zählen

Der Katalog definiert 86 Kennzahlen (vorher 61), davon 8 nur für Banken, Versicherer oder REITs; „im Katalog“ zählt je Aktie nur die, die für sie gelten; Gewinnrendite und Kurs/Free Cashflow sind als Kehrwerte von KGV und Free-Cashflow-Rendite nicht enthalten. Je Aktie: „im Katalog“ (definiert), „mit Wert“ (aktueller Wert oder mindestens ein Jahreswert) und „mit Verlauf“ (mindestens zwei Jahreswerte). Gezählt wird erst, wenn Vergleichsdaten und Kursreihe geladen sind (vorher zeigte NVDA 56 statt 62, weil KBV, EV-Kennzahlen, Kurs/FCF und PEG aus dem Screener-Universum noch fehlten).

## Europa: Konzern-Kennzahlen aus ESEF (Stand 08.11.2026)

Fundamental selbst rechnet weiter nur mit SEC-Daten. Für europäische Aktien zeigt die Discover-Aktienseite unter „Fundamentale Basisinformationen“ höchstens drei Konzern-Kennzahlen mit Vorjahr: Umsatz, Konzernergebnis und operativen Cashflow. Sie stammen aus amtlichen ESEF-Jahresfinanzberichten; Quant bleibt für Europa gesperrt.

- **Quellen:** 10 Titel aus der französischen OAM (bestehend). Neu: deutsche DAX-Emittenten, die das ESEF-Paket auf der eigenen Website veröffentlichen. Bei der Suche am 08.11. waren das nur 3 von 36: Beiersdorf, Deutsche Bank (Paket verschachtelt, kein Umsatz) und Volkswagen (gelesen wird nur der IFRS-Konzernabschluss). 30 bieten nur PDF/XLSX an, 3 sperren automatische Abrufe. Fundliste mit Gründen: `scripts/official-filings/de-esef-sources.json`.
- **Erzeuger:** `scripts/official-filings/de-esef-facts.mjs` → `discover/data/europe-esef/facts.json`, Lauf `research.yml` Teil `europa-esef` (nur manuell, jährlich). Gelesen werden nur gelistete Pakete mit passendem SHA-256; die Pakete bleiben im Lauf.
- **Plausibilität (Anzeige nur bei Bestehen):** Geschäftsjahr 350–380 Tage, Vorjahr im selben Paket, Veränderung zwischen ×0,25 und ×4, Umsatz positiv, keine widersprüchlichen Werte, Ergebnis höchstens das 1,5-fache des Umsatzes. Nur Kontexte ohne Dimension mit der LEI des Emittenten.
- **Rechtslage in einem Satz:** Übernommen werden nur drei Kennzahlen als Fakten aus der gesetzlichen Pflichtveröffentlichung, keine Dokumente oder Texte; das Original ist verlinkt; Prüfpunkt N7 der Anwaltsmappe (`docs/legal/ANWALTSMAPPE.md`).
- **Offen (Owner-Entscheidung):** Eine echte deutsche Abdeckung gibt es nur über das Unternehmensregister (Erlaubnis oder Lizenz nötig). Für ~110 nicht-deutsche Titel kommt `filings.xbrl.org` in Frage (Nutzungsbedingungen bei XBRL International klären).

## Europa in Fundamental (Stand 20.12.2026)

Europäische Aktien mit Fiscal-Geschäftszahlen (`discover/data/europe/fundamentals/<securityId>.json`, `index.json` mit `available`) stehen in Fundamental unter `#/<securityId>` (z. B. `#/ref_SAP_DE_XETR`), im selben Design wie US. Erreichbar über die Suche (Gruppe „Europa“), die Aktienseite und den Navigator (`core/stock-context.js` 1.5.0: `ROUTABLE.EUROPE` enthält `fundamental` und `quant` (`/quant/europa/#/<securityId>`); Verfügbarkeit im Release-Manifest über `scripts/core/stock-availability.mjs`, Modul `fundamental.EUROPE`).

- **Alles in Euro:** `core/europe-fundamentals.js` rechnet die Projektion aus der Berichtswährung (`fetch.currency`) mit dem zentralen FX-Layer in Euro um – Umsatz, Gewinn, Cashflow zum Durchschnitt des Berichtszeitraums, Bilanzwerte zum Stichtag, Kurs zum Handelstag. Der Originalwert bleibt je Zeile (`reported`). Fehlt ein EZB-Kurs (z. B. GEL), bleibt der Wert leer mit Grund `FX_UNAVAILABLE`. Die Berichtswährung steht im Hinweis unter der Seite; Wachstumsraten in Euro enthalten den Wechselkurseffekt.
- **Bewertung bei abweichender Berichtswährung (Qiagen USD, AstraZeneca USD …):** Kurs in Euro / EPS in Euro; damit haben die 77 Titel mit `REPORTING_CURRENCY_MISMATCH` eine Bewertung. Euro-Berichter (SAP, Allianz) ergeben genau die Werte der Projektion.
- **Was es für Europa nicht gibt** (ausgeblendet, kein Platzhalter): Quartale, Branche und Branchenvergleich, Analysten, Checklisten, „Zahlen in Quant“, Dividendenjahre in Folge. Der Bewertungsmaßstab ist der Median europäischer Aktien (`index.json#valuationContext`, `EUROPE_FISCAL`). Leere Werte nennen „nicht in den Geschäftszahlen (Fiscal.ai)“ statt der SEC.
- **US unverändert:** NVDA und AAPL (Übersicht, Bewertung, Dividende, Finanzen, Kennzahlen, Kennzahl) sind vor und nach der Änderung pixel- und textgleich.

## Europa: Abgleich mit amtlichen Jahresberichten (Stand 25.12.2026)

Die Europa-Geschäftszahlen (Fiscal.ai) werden je Titel gegen den jüngsten amtlichen Konzernabschluss (iXBRL/ESEF) geprüft: Umsatz, operatives Ergebnis, Konzernergebnis der Anteilseigner, Gewinn je Aktie, Bilanzsumme, Eigenkapital, operativer Cashflow, jeweils letztes Geschäftsjahr und Vorjahr.

- **Quelle:** `scripts/official-filings/europe-official-facts.mjs` → `discover/data/europe-esef/official-facts.json`, aus den amtlichen Registern (FR, GB, ES, SE, NL, NO, DK/FI), `filings.xbrl.org` und gelisteten Paketen der Emittenten. Lauf: Job `esef` in `europe-fundamentals.yml`, wöchentlich, ohne Credits. Fällt eine Quelle aus, bleibt der gespeicherte Stand. Die Pakete der Emittenten stehen in `scripts/official-filings/europe-official-sources.json` (Suche auf den Firmenseiten am 25.12.2026: 28 Emittenten; dort auch, wo nichts verlinkt oder der Abruf gesperrt ist).
- **Regel** (`core/europe-official-check.js`): bis 1 % Abweichung stimmt der Wert (Gewinn je Aktie zusätzlich 1,5 Cent). Entspricht er einer anderen Zeile desselben Berichts (fortgeführte Geschäfte, sonstige Erträge, Erträge von Banken und Versicherern), wird das nur gekennzeichnet. Sonst gilt der amtliche Wert mit Quelle, Datum und Tag (`official` am Datensatz); ist er nicht eindeutig, wird der Anbieterwert zurückgehalten.
- **Anwendung:** `scripts/firecrawl/europe-official.mjs` bei jedem Abruf und Reindex, ohne Netz. Der Anbieterwert bleibt umkehrbar gespeichert, damit ein neuer Bericht immer gegen ihn rechnet.
- **Ohne maschinenlesbaren Bericht** (Schweiz, viele deutsche Titel, Freiverkehr) bleibt der Anbieterwert. Belegte grobe Abweichungen stehen mit Geschäftsbericht in `scripts/official-filings/europe-official-overrides.json`; sie halten zurück und setzen nie eine Zahl ein.
- **Fehlerquote:** Laufbericht und `index.json#officialCheck`.

## Grenzen

- **Segmentdaten** stehen nicht in den SEC-Companyfacts; nicht enthalten.
- **Quartale** reichen nur acht bis zehn Quartale zurück (Umfang der SEC-Verbraucherdateien).
- **Jahre:** so weit, wie SEC companyfacts maschinenlesbare Werte enthält (XBRL ab 2009, mit Vorjahresspalten meist ab 2006–2008). Bewertung je Jahresbericht ab dem ersten 10-K mit Datum im SIC-Verlauf (ab 2009). Einzelheiten und Vergleich je Unternehmen: [FUNDAMENTAL_HISTORY_DEPTH.md](FUNDAMENTAL_HISTORY_DEPTH.md).
- **Nachfolge-CIK** (z. B. XOM nach Umstrukturierung): Ist die neue CIK in den Companyfacts noch leer, zeigt Fundamental den Leerzustand. Die Zuordnung zur Vorgänger-CIK gehört in die SEC-Pipeline (`quant/data/universe/sec-universe.json#successor_cik`), nicht in Fundamental. Seit 11.11.2026 führt der Company Master Holding-Umgründungen über `quant/config/sec-successor-issuers.json`: XOM hat die issuerId `iss_cik_0002115436`, die alte `iss_cik_0000034088` bleibt als Vorgänger auflösbar (`core/issuer-alias.js#resolveIssuerId`, Feld `predecessorIssuerIds`). Die SEC-Pipeline-Konfiguration bleibt auf der alten CIK, der Consumer führt beide zusammen.
- **Banken und Versicherer** melden keinen Bruttogewinn, oft kein operatives Ergebnis und keine Finanzschulden im Sinne der Industrie; diese Kennzahlen bleiben leer.
- **Analysten** nur für 11 Titel.
- **Werte je Aktie im Verlauf** (EPS, Dividende je Aktie, Buchwert je Aktie) sind wie gemeldet; über einen Split ohne Rückrechnung sind sie nicht vergleichbar (Hinweis an der Kennzahl, keine Rate über den Sprung). Die Bewertung zum GJ-Ende nutzt den Split-Beleg. Nacharbeit: dieselbe Bereinigung für die Reihen je Aktie.
- **Wettbewerber** folgen der SEC-Hauptgruppe (zwei Stellen); feinere Branchen (SIC 4) stehen nicht im ausgelieferten Universum.
- **Weitere Rohdaten** (Wertpapiere, Zinsaufwand, Segmente) sind in den SEC-Verbraucherdateien nicht enthalten; sie kämen nur über die SEC-Pipeline (Quant), nicht aus Fundamental.

## Tests

`node --test "products/fundamental/tests/*.test.mjs"` (Modell, Katalog, Projektion, KGV, Quartalsregel, Routen, Datenpfade, Kennzahlenvergleich) · `scripts/quality/vu3-regression-qa.mjs` (Wege, Theme, Visual-Bausteine, Kontrast) · `scripts/quality/shell-browser-qa.mjs` · `scripts/quality/fundamental-compare-qa.mjs` (Kennzahlenvergleich, WebKit iPhone und Chromium).

## Fachbelege und weiterführende Dokumentation

Die folgenden Quellen werden verlinkt, nicht zusammenkopiert. Bei datierten Berichten bezeichnet „gültig“ ihren Referenzwert; daraus folgt keine neue Freigabe.

- [COMPANY_INTELLIGENCE.md](COMPANY_INTELLIGENCE.md)
- [COMPANY_INTELLIGENCE_ACCEPTED_STATE_RECOVERY.md](COMPANY_INTELLIGENCE_ACCEPTED_STATE_RECOVERY.md)
- [COMPANY_INTELLIGENCE_PRODUCTION_ACTIVATION.md](archiv/COMPANY_INTELLIGENCE_PRODUCTION_ACTIVATION.md)
- [FUNDAMENTAL_DATA_COVERAGE.md](FUNDAMENTAL_DATA_COVERAGE.md)
- [FUNDAMENTAL_HISTORY_DEPTH.md](FUNDAMENTAL_HISTORY_DEPTH.md)
- [FUNDAMENTAL_SEC_GAPS.md](FUNDAMENTAL_SEC_GAPS.md)
- [SEC_COVERAGE_REPORT.md](SEC_COVERAGE_REPORT.md)
- [SEC_DATA_ARCHITECTURE.md](archiv/SEC_DATA_ARCHITECTURE.md)
- [SEC_ISSUER_EXTENSIONS.md](archiv/SEC_ISSUER_EXTENSIONS.md)
- [SEC_LIVE_VALIDATION.md](archiv/SEC_LIVE_VALIDATION.md)
- [SEC_NORMALIZATION.md](SEC_NORMALIZATION.md)
- [SEC_PHASE4_REPORT.md](archiv/SEC_PHASE4_REPORT.md)
- [SEC_PIT_METHODOLOGY.md](SEC_PIT_METHODOLOGY.md)
- [SEC_RELEASE_AUDIT.md](archiv/SEC_RELEASE_AUDIT.md)
- [VU_FUNDAMENTAL_DATA_CONTRACT.md](VU_FUNDAMENTAL_DATA_CONTRACT.md)
- [VU_FUNDAMENTAL_DATA_EXPANSION.md](VU_FUNDAMENTAL_DATA_EXPANSION.md)
- [VU_FUNDAMENTAL_INTELLIGENCE.md](VU_FUNDAMENTAL_INTELLIGENCE.md)
- [VU_SEC_BACKFILL_ERGEBNIS.md](archiv/VU_SEC_BACKFILL_ERGEBNIS.md)
- [VU_SEC_COVERAGE_MAXIMIERUNG.md](archiv/VU_SEC_COVERAGE_MAXIMIERUNG.md)
- [VU_SEC_DAILY_LIFECYCLE.md](archiv/VU_SEC_DAILY_LIFECYCLE.md)
- [VU_SEC_FINAL_RECOVERY_REPORT.md](VU_SEC_FINAL_RECOVERY_REPORT.md)
- [VU_SEC_UNIVERSE_SCALE.md](archiv/VU_SEC_UNIVERSE_SCALE.md)
- [company-intelligence/AUTO_REFREEZE.md](archiv/company-intelligence/AUTO_REFREEZE.md)
- [company-intelligence/CONSUMER_V2.md](archiv/company-intelligence/CONSUMER_V2.md)
- [company-intelligence/CONTINUOUS_REFRESH.md](company-intelligence/CONTINUOUS_REFRESH.md)
- [company-intelligence/FULL_UNIVERSE_ROLLOUT.md](archiv/company-intelligence/FULL_UNIVERSE_ROLLOUT.md)
- [company-intelligence/SOURCE_COVERAGE_AND_SCHEDULER.md](archiv/company-intelligence/SOURCE_COVERAGE_AND_SCHEDULER.md)
- [company-intelligence/UNIVERSE_REFREEZE_WORKFLOW.md](archiv/company-intelligence/UNIVERSE_REFREEZE_WORKFLOW.md)
- [company-intelligence/consumer-v2/screenshots/README.md](archiv/company-intelligence/consumer-v2/screenshots/README.md)
- [company-intelligence/consumer-v2/top46/README.md](archiv/company-intelligence/consumer-v2/top46/README.md)
- [company-intelligence/consumer-v2/top46/self-reviews.md](archiv/company-intelligence/consumer-v2/top46/self-reviews.md)
- [company-intelligence/profiles-sources/GERMAN_PROFILES_AND_FIRST_PARTY_SOURCES.md](archiv/company-intelligence/profiles-sources/GERMAN_PROFILES_AND_FIRST_PARTY_SOURCES.md)
- [europe21/FUNDAMENTALS.md](archiv/europe21/FUNDAMENTALS.md)
- [marketstack-europe/FUNDAMENTALS.md](archiv/marketstack-europe/FUNDAMENTALS.md)

### Historische Arbeitsstände

Abgelöste Übergaben und Statusberichte; zur Nachvollziehbarkeit erhalten. Maßgeblich sind der Einstieg und der aktuelle Plan.

- [COMPANY_INTELLIGENCE_FULL_DATA_HANDOFF.md](COMPANY_INTELLIGENCE_FULL_DATA_HANDOFF.md)
- [FUNDAMENTAL_HANDOFF.md](archiv/2026/FUNDAMENTAL_HANDOFF.md)
- [VU_FUNDAMENTAL_ACCEPTANCE_REPORT.md](archiv/2026/VU_FUNDAMENTAL_ACCEPTANCE_REPORT.md)
