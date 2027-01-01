# Vision Universe Technical – Fortschrittsbericht und Aufgabenliste

> **Einstieg Technical.** Aktuelle Arbeitsregeln: [CLAUDE.md](../../CLAUDE.md); datierte Entscheidungen: [Neustart-Plan](../PLAN_NEUSTART_2026-11.md). Bei Widersprüchen zu historischen Abschnitten gelten diese Quellen. Weitere Seiten sind Fachbelege, keine parallelen Einstiege. [Landkarte](../README.md).


**Stand:** 27.10.2026 · Bibliothek L1–L8 auf `main` (160 Funktionen: 78 Indikatoren, 58 Kerzenmuster, 24 Formationen; Stand je Funktion in [TECHNICAL_LIBRARY.md](TECHNICAL_LIBRARY.md)) · Versionen `indicators` 1.5.0, `candlesticks` 1.1.0, `formations` 1.2.3, `screen-row` 1.8.0, `technical-mtf` 1.1.0 · Auftrag seit 26.10.2026: Bibliothek mit mathematischer und historischer Validierung und Screener-Anbindung.
Ältere Stände: V1 (PR #919), V2 (PR #923), Menügruppe (PR #925), V3 (PR #929).
**App-Konzept 2 (Owner-Freigabe 14.11.2026, nur Darstellung):** Start mit dunkler Kopfkachel (Anteil über der 200-Tage-Linie als Zahl und Balken, Urteil mit Ampel), Schienen bis an den Rand (Heute neu, acht Muster, fertige Suchen), auf der Chart-Seite je Satz eine Grafik, Zonenleiter, Kapitel als Kacheln; Erklärtexte und „Datenqualität und Herkunft“ öffnen sich im Fenster (`VUUI.popup`), am Seitenende steht die „Weiter“-Karte. Modelle, Daten und Adressen sind unverändert.
**Start nach Prototyp #technical (Owner 15.11.2026: „1:1 wie im Prototyp“, Zweig `ak2-technical`):** Reiter im Inhalt (Heute · Muster · Screener · Chart · Lernen, dazu Vorlagen und Gespeichert; `<html data-vu-tabs="inhalt">` nur auf dem Start), Kopfkachel „Was zeigt der Chart?“ mit Anteil über und unter der 200-Tage-Linie aus der Marktlage (`market-pulse.json`, Rückfall eigene Zählung) und geteiltem Balken, Schienen „Heute neu im Chart“ (Tipp öffnet die Aktien-Vorschau, ohne Vorschau-Daten den Chart der Aktie) und „Muster im Markt“, darunter die fertigen Suchen, Suche, Lernen, „Weiter“-Karte und „Daten & Hinweise“ (Fenster des Rahmens). Urteil mit Ampel und Erklärsatz stehen im Fenster der Kopfkachel. Das Chart-Quiz des Prototyps ist vom Owner zurückgestellt und fehlt.
**Chart erklären (16.11.2026, Owner-Ziel „Technische Analyse für Laien in Sekunden“):** Auf der Chart-Seite führt der Knopf „Chart erklären“ in sieben Schritten durch Richtung (200-Tage-Linie), Phase (Vier-Phasen-Modell an der 150-Tage-Linie, `ti/dow-trend.js#weinsteinStage`), Stärke im Vergleich (RS-Rang der Aktien-Scherbe), Boden und Decke (`ti/levels.js`), Fibonacci, Schwung (RSI) und Chartmuster; je Schritt ein Satz, „Was heißt das?“, Ampel und nur die passende Ebene im Chart, am Ende „Kurz gesagt“. Formuliert in `technical/engine/chart-explain.js`, keine neue Rechnung. Fibonacci-Regel (Darstellung, festgelegt): letzter Schwung der Pivot-Skala 3 (sonst 2), letzter bestätigter bis laufender Pivot, Marken 38,2/50/61,8 %; der Text nennt den VU-Befund, dass Rückläufe dort nicht öfter drehen als knapp daneben. Neue Chip-Ebenen „150-Tage-Linie“ und „Fibonacci“. Test `technical/tests/technical-chart-explain.test.mjs`, Browser-QA 72/72. **17.11.2026:** achter Schritt (an dritter Stelle) „Ziehen kurze und lange Linien an einem Strang?“ aus der EMA-Cluster-Engine (`ema-cluster.js`, GMMA 3–15/30–60, [EMA_CLUSTER.md](EMA_CLUSTER.md)) mit Chip „EMA-Bänder“; Kopfkurs der Chartseite aus dem veröffentlichten Tagesschluss wie Quant und Discover (#2061). **18.11.2026:** EMA-Fächer farblich hervorgehoben (schnelles Bündel neongrün mit sechs dunkelgrünen Linien, langsames grau mit sechs schwarzen Linien) und Fingerzoom auf der Chartseite (nur Technical, Option `zoom` des gemeinsamen Charts `quant/app/chart.js`, UI-Schutz-Revision `technical-fingerzoom-quant-app-chart-js`): zwei Finger zoomen, ein Finger verschiebt, Doppeltipp/„Zurücksetzen“, Knöpfe − und +. **18.11.2026 (2):** Chartseite rechnet und zeigt in der Börsenwährung (Option `fx: false` des gemeinsamen Charts, UI-Schutz-Revision `technical-boersenwaehrung-quant-app-chart-js`; vorher lagen die EMA-Bänder bei EUR-Anzeige versetzt); Linien 20/50/150/200 Tage (im Wochenchart 4/10/30/40 Wochen; `chartSeries.sma150` neu aus der vollen Historie); „+ Indikatoren“ mit allen 92 Katalogeinträgen (im Kurs als Linien, sonst Fenster unter dem Chart, RSI & Co. mit fester Skala); Zonen-Beschriftungen ohne Überlappung. **19.11.2026:** Fibonacci misst den **sichtbaren** Ausschnitt (Hoch und Tief der gezeichneten Kurslinie, Marken 0/23,6/38,2/50/61,8/78,6/100 %, `chart-explain.js#fibOfWindow`) und gilt damit in jedem Zeitraum von 1T bis Max und nach dem Zoomen; nur „Chart erklären“ zeigt im Tageschart weiter den gemessenen Pivot-Schwung, damit Bild und Text passen. 1T zeigt jetzt auch Zonen, Fibonacci des Tages und die Linien als heutige Marke; Ebenen außerhalb der Tagesspanne nennt die Legende. Ein Chip, der in einem Zeitraum nicht zeichnen kann, sagt das in der Legende (Trendlinie nur im Tageschart). **19.11.2026 (2):** Jeder Indikator in jedem Zeitraum: die Materialisierung liefert additiv `history` (`technical-chart-history-1.0.0`, `product-materialization.js#chartHistory`): 250 Tageskerzen vor dem Anzeigefenster (Anlaufzeit, damit 200-Tage-Linie, EMA-Bänder und alle 92 Indikatoren das ganze Jahr füllen) und die ganze Reihe als Wochenkerzen je ISO-Woche (3J, 5J, 10J, Max mit Hoch, Tief und Volumen). Der Chart rechnet Linien, EMA-Bänder und Katalog-Indikatoren im Tageschart auf 520 Tageskerzen, im Wochenchart auf den Wochenkerzen (Zuordnung je ISO-Woche). Bewusst kein 3-Jahres-Tagesfenster: die Scherben werden je Lauf neu committet, Wochenkerzen kosten einen Bruchteil. Ohne `history` (alte Scherben) bleibt alles wie vorher. Test `quant/tests/technical-chart-history.test.mjs`; Browserprüfung mit allen 92 Indikatoren in 1W bis Max ohne Lücke.
**Formationen im Chart (Owner 17.12. Punkte 1 und 2, Design 19.12.2026):** Die Chart-Seite zeichnet bis zu drei aktuelle Formationen mit ihren Marken laut Methode (bestätigt über/unter, ungültig unter/über), Preisschildern in der Achse und 52W-Hoch/-Tief; Chips darüber und drei Icon-Kacheln (Gegenprobe, Preismarken, Was es dreht) öffnen die Erklärung im Fenster statt langer Texte (Owner-Regel 19.12.: große Icons, Tiefe im Overlay). Die Gegenprobe kommt aus `formation-evidence.json` (unter `minN` kein Urteil). Auf dem Telefon zeigt der Chart die Desktop-Form klein mit Fingerzoom (`quant/app/chart.js`, Option `overview`). Ein KI-Urteil im Bild gibt es nicht; ein späterer Testlauf über Claude-Sitzungen darf zweifelhafte Formationen nur still weglassen, wenn die Gegenprobe den Nutzen belegt. Frühere Owner-Entscheidungen: historische Ergebnisse sichtbar, Probedepot frei, Namen „Gegenprobe“ und „Mein Ergebnis“.

**Eine Chartansicht und Story (Owner 20./21.12.2026):** Die Ideen-Seite zeichnet keinen eigenen Chart und keine eigenen Kursmarken mehr; „Story im Chart“ öffnet den Technical-Chart der Aktie mit `#/chart/<T>?story=1`. Die Story hat sieben Schritte auf demselben Chart (5 Jahre mit 40-Wochen-Linie, Trend mit 50/200-Tage-Linie und Trendlinie, Formation, Zonen, Volumen und RSI, was es dreht, kurz gesagt) und rechnet ihre Sätze aus den Tageswerten von technical-world, ist also tagesaktuell. Von der Ideen-Engine bleiben Auswahl, Rang und Auswahlgründe; ihre Wochen-Zonen erscheinen nirgends mehr neben den Zonen des Charts. Linien tragen Namen und Wert am Linienende.

Dieses Dokument ist der Wiedereinstieg. Wer die Arbeit fortsetzt, liest zuerst Abschnitt 6 (offene Aufgaben) und Abschnitt 5 (Teststatus).

## 1. Ergebnis in einem Satz

`/technical/` ist eine eigene Produktwelt mit Startseite, Screener (UND/ODER, Tag/Woche/Monat, gespeicherte Suchstrategien) und Chart Studio (Kerzen, Indikator-Overlays, Trendlinien, Zonen, Formationen mit Zustand). Alle Zahlen kommen aus geprüften, kausalen Engines auf der kanonischen Kursreihe. Es gibt keine Demo-Werte und keinen Score.

## 2. Architektur-Audit (Phase 0) – Befunde

| Bereich | Befund | Folge für Technical |
|---|---|---|
| Kursdaten | Tiingo-EOD → R2/`.market-cache` (Actions). Im Repository liegen pro Titel nur 1 J. Tagesschlüsse (`discover-series`) und Wochenschlüsse (`discover-series-long`). Volles OHLCV pro Titel liefert nur die Materialisierung: `quant/data/product/technical-signals-v1` (270 Tagesbars, SPLIT_ADJUSTED, plus Vollhistorien-Features `featuresAtCutoff` und `chartSeries` SMA 20/50/200, RSI, ATR, rel. Volumen). | Chart Studio liest `technical-signals-v1/by-ticker/<T>.json.gz` (Release) bzw. die Scherbe. Es entsteht kein neues Pro-Titel-Artefakt. |
| `/api/history` | geparkt (`VU_MARKET_HISTORY_API_ENABLED`). | Nicht aktiviert (Produktionsänderung, nicht freigegeben). |
| Marketstack | nur Europa-Pilot. | Technical ist US-only wie Quant. |
| Corporate Actions | Split-Bereinigung über `return-series.js#splitFactors` bzw. `canonical-bars.js#fromPriceBars` in der Materialisierung (ADR-002). | Keine eigene Ableitung. Schlusskurse laufen über `published-close.js#roundClose`. |
| Technical-Engines | Umfangreich und kausal: `feature-store.js` (SMA, EMA, Wilder, RSI, ADX, MACD, rollierende Extreme), `pivot-engine.js` (ATR-ZigZag, Bestätigungsverzug), `market-structure.js` (HH/HL), `ti/levels.js` (S/R-Zonen), `ti/chart-patterns.js` (Doppeltop/-boden, SKS, Dreiecke, Rechteck, Flagge, Tasse mit Henkel), Elliott v2/v3. | Wiederverwendet. Neu sind nur fehlende Indikatoren und Formationen. |
| Duplikate | SMA ~14×, EMA 5×, ATR 5× (Supertrader: SMA der TR statt Wilder), ADX 2×, relatives Volumen 3 Definitionen, 52W-Hoch 4 Definitionen (siehe Architektur §5). Supertrader importiert `quant/engines/technical` nicht. | Technical rechnet ausschließlich über `feature-store.js` und `indicators.js`. Die Supertrader-Angleichung ist ein eigener PR (Gate A). |
| Screener | `/screener/` hat eine Filter-Engine (UND/ODER-Gruppen, URL-Zustand, localStorage-Strategien) und eine KI-Übersetzung (`workers/vu-ask`, Claude Haiku, Schema aus `screener/engine/fields.js`). Die Engine hängt am globalen `VUScreenerFields`. | Eigene kleine Engine **im selben Modell** (`technical-query.js`). Zusammenführung als Folgeaufgabe. |
| Navigation | `assets/site-navigation.js`: Menügruppen (Liste in `discover/tests/navigation-theme.test.mjs` festgeschrieben) und opt-in Dock (`VUNavigation.dock`). | Eigener Dock. Menüeintrag unter „Weitere Produkte“, weil eine eigene Gruppe den Discover-Test und damit das Discover-Gate berührt (Folge-PR). |
| UI-Schutz | `docs/quant-recovery/v51/ui-protection.json` sichert 237 Dateien bytegenau (Test `backtest-consolidation-boundary`). | Vier Einträge nachgezogen (`site-navigation.js`, `stock-navigator.js`, `stock-navigator.css`, `product-icons.svg`). Präzedenz: Commit `951657a48b`. Vom Owner am 25.10.2026 freigegeben, nach Prüfung: Die Diffs enthalten nur die Technical-Änderungen, alle 237 Hashes stimmen. |
| Auslieferung | `build-release.mjs#permitted` liefert `technical/` automatisch aus (ohne `tests/`). Die Passwortsperre gilt für jede HTML-Datei. | Keine Änderung am Release oder an der Sperre. |

## 3. Wiederverwendungsmatrix

| Fähigkeit | Wiederverwendet | Neu (Datei) |
|---|---|---|
| SMA, EMA, Wilder/RMA, True Range, RSI, ADX, rollierende Extreme, Streuung, Median-Volumenbasis | `feature-store.js` | – |
| WMA, Supertrend, Donchian-Kanal, Stochastik, CCI, Bollinger-/Keltner-Bänder, OBV, MFI, Volumenspitzen, MACD-Bündel, ROC % | Primitive aus `feature-store.js` | `quant/engines/technical/indicators.js` (Katalog: Definition, Parameter, Aufwärmphase) |
| Swing-Hochs/-Tiefs, HH/HL/LH/LL | `pivot-engine.js`, `market-structure.js` (Bundle) | – |
| Doppeltop/-boden, SKS, Dreiecke, Rechteck, Flagge, Tasse mit Henkel | `ti/chart-patterns.js` | Zustandsübersetzung in `formations.js` |
| Trendlinien, Kanäle, Keile, Wimpel, Range-/Widerstands-Ausbruch, Volatilitätskontraktion | – | `quant/engines/technical/formations.js` |
| Unterstützung/Widerstand | `ti/levels.js` | – |
| Kursreihe OHLCV + Vollhistorien-Features | `technical-signals-v1` (Materialisierung) | – |
| Wochen-/Monatsschlüsse | `discover-series-long` | Monatsaggregation in `screen-row.js` |
| Identität | `core/identity.js` | – |
| Schlusskursrundung | `published-close.js` | – |
| Filtermodell | Modell von `screener/engine/query.js` | `technical-query.js` (Feldkatalog, Validierung, Trichter, JSON-Schema) |
| Aktienwechsel zwischen Welten | `core/stock-context.js` + `assets/stock-navigator.js` | Produkt `technical` |
| Chart-Renderer | – (`st-chart.js` liegt hinter Gate A und kennt keine Zwei-Punkt-Linien und keinen Indikatorbereich) | `technical/ui/chart.js` (zeichnet nur) |

## 4. Umgesetzt (Phasen 1–6)

- **Phase 1 – Indikatoren:** `indicators.js` mit 18 Katalogeinträgen. Referenztests gegen naive Formeln auf realen AAPL-Daten, Gleichheit mit den Quant-Features, Kausalität, Determinismus, Lücken und ungültige Parameter.
- **Phase 2 – Chart Studio** (`#/chart/<T>`): Kerzen (Tag) oder Linie (5J/Max aus Wochenschlüssen); SMA 50/200 aus der Vollhistorie; EMA 20/50, Bollinger, MACD, Stochastik und RSI zuschaltbar; Trendlinien, Kanäle, Formationskanten, Ausbruchsmarker, S/R-Zonen; Volumen; Fadenkreuz; Vollbild; Befundkarten mit Regeln und Datenqualität; Niveaus; Erkennungshistorie „was war wann bekannt“.
- **Phase 3 – Formationen:** einheitliches Zustandsmodell Erkannt/Bestätigt/Invalidiert. Erkennungszeitpunkt = erster Tag, an dem die Formation mit dem damaligen Wissen sichtbar war. Tests mit vergifteter Zukunft und abgeschnittener Reihe.
- **Phase 4 – Screener:** `scripts/technical/world/build-screener.mjs` → `technical/data/screener-v1.json` (5.649 Titel, ~0,8 MB gz, 30 s). Filter für Chartmuster, Trend, Hochs (52 W, 200 W), Momentum, Volumen, Volatilität und relative Stärke ggü. SPY. UND/ODER, Zeitrahmen, Trichter mit Fehlwerten, gespeicherte Strategien (localStorage), Chartvorschau, Datenqualitätsflaggen. Sortiert wird nach einem offengelegten Feld oder nach erfüllten Bedingungen; es gibt **keinen Setup-Score**.
- **Phase 5 – KI-Vorbereitung:** `technical-query.js#jsonSchema()` (Structured-Output-Schema aus dem Katalog), `validate()` mit stabilen Fehlercodes, `describe()`. Kein Modellaufruf.
- **V3 – Indikatoren 1.1:** sechs neue Katalogeinträge (Parabolic SAR, Ichimoku-Wolke ohne die nicht kausale Chikou-Linie, VWMA, Williams %R, Aroon, Chaikin Money Flow), je mit naiver Referenz auf AAPL-Daten und, für SAR und Aroon, einem von Hand gerechneten Beispiel (`quant/tests/technical-indicators-ext.test.mjs`). Neue Screener-Felder: `psarUp`, `aboveCloud`, `aroonOsc`, `williamsR`, `cmf20`.
- **V3 – Formationen 1.1:** Kurslücke nach oben/unten (Lücke ≥ 0,5 ATR, mit Volumen zusätzlich ≥ 1,5-faches relatives Volumen; bestätigt nach drei Schlüssen jenseits der Lückenkante, invalidiert beim Schluss in die Lücke). Ein Sprung mit Split-Signatur (Faktor nahe n oder 1/n) oder mit einem Faktor außerhalb 0,2 bis 5 gilt als Datenverdacht und wird nicht als Lücke gemeldet: nicht nachgezogene Splits und Abspaltungen (vgl. DQ-PX-3, 303 Titel mit Sprüngen über 60 %) wären sonst falsche Lücken. Test an der realen AAPL-Lücke vom 03.05.2024 und an einer konstruierten Reihe.
- **V3 – Suche in Worten** (`quant/engines/technical/query-text.js`): deterministischer Parser deutscher Fachbegriffe, Kennzahl-Vergleiche, „und/oder“-Gruppen, Formationslisten, Zeitrahmen und eine kanonische Schreibweise. Er gibt dieselbe validierte Abfrage aus wie die Klickfilter, meldet Nicht-Erkanntes, statt zu raten, und `contract()` beschreibt den späteren Modellaufruf (Status „vorbereitet, nicht aktiv“). Rundreise-Test über alle Felder und Zeitrahmen. Im Screener: Eingabe mit Live-Vorschau, Adresse `#/screener?q=…`, speicherbar.
- **V3 – Chart Studio:** Schichten im Kurs (zusätzlich Keltner, Donchian, Ichimoku, Supertrend, Parabolic SAR, VWMA) und ein Unterfenster aus elf Indikatoren (RSI, MACD, Stochastik, ADX, ATR, CCI, Williams %R, Aroon, MFI, OBV, CMF). Formationsfokus `#/chart/<T>?f=<id>`: nur diese Formation, Fenster ab ihrem ersten Punkt, teilbare Adresse.
- **V3 – Vorher/Nachher Datensatz:** Neubau mit dem Erzeuger. Die 55 bestehenden Spalten sind bitgleich; die Formationslisten unterscheiden sich ausschließlich um die neuen Lücken; alle bisherigen Formationszählungen in `meta.json` sind unverändert.
- **D – Performance:** Startseite und Chart Studio laden einen schlanken Index (`technical/data/index-v1.json`: Kürzel, Namen, Treffer je Vorlage; 174 KB, 60 KB gzip) statt des vollen Datensatzes (3,8 MB, 822 KB gzip). Erzeuger und Browser-Rückfall nutzen dieselbe Funktion `model.js#homeIndex`. Messung bei 390 px, CPU ×4, 9 Mbit/s, ohne Kompression:

  | Ansicht | vorher | nachher | Daten vorher → nachher |
  |---|---|---|---|
  | Start | 4,7 s | 0,8 s | 4,0 → 0,47 MB |
  | Chart Studio | 5,4 s | 2,1 s | 4,9 → 1,35 MB |
  | Screener | 4,3 s | 4,5 s | unverändert (braucht den Datensatz) |

  Das `preload` des vollen Datensatzes entfällt.
- **D – Mobile:** Die Browser-QA prüft zusätzlich 360 px (48 Prüfungen). Kein horizontaler Überlauf in allen sechs Ansichten. Die Beispiel-Links der Suche haben jetzt 44 px Zielhöhe.
- **D – Datenqualität:** Neue Zeilenspalte `suspectJumpAt`: jüngster Schlusssprung der letzten 60 Bars mit Split-Signatur oder einem Faktor außerhalb 0,2 bis 5; am Stichtag 23.10.2026 betrifft das 56 Titel. Der Screener zeigt „Kurssprung prüfen“, das Chart Studio nennt die Tage unter „Datenqualität und Herkunft“, `meta.json` zählt `counts.suspectJump60`. Ursache sind nicht nachgezogene Splits und Abspaltungen in der Quelle (vgl. DQ-PX-3); Technical korrigiert nichts selbst (ADR-002).
- **E3a – Historische Evidenz der Formationen** (`scripts/technical/world/formation-evidence.mjs` → `technical/data/formation-evidence.json`, Teil des Erzeugerlaufs, +100 s):
  - Jede Formation zählt einmal, am ersten Tag, an dem sie mit den damaligen Daten sichtbar war (`analyzeAt` an jedem Bar).
  - Gemessen wird 20 Handelstage danach: bestätigt, invalidiert, entfallen (nicht mehr geführt ohne festgehaltenen Ausgang) oder offen. Dazu die richtungsbereinigte Rendite gegenüber dem Mittel aller Titel am selben Tag.
  - Ausgewiesen ab n ≥ 100; „belastbar“ nur nach Bonferroni über alle Typen.
  - Stand 23.10.2026: 91.891 Erkennungen, 5.649 Titel, Erkennungen 25.02. bis 25.09.2026.
  - Belastbar sind nur drei Typen:

    | Typ | Rendite ggü. Querschnitt nach 20 Tagen | n |
    |---|---|---|
    | Bullische Flagge | +2,3 % ± 1,0 | 1.198 |
    | Fallender Keil | −2,9 % ± 1,3 (gegen die Lehrbuchrichtung) | 1.940 |
    | Lücke nach oben | −0,5 % ± 0,3 | 9.804 |

  - Alle anderen sind nicht belastbar. Das betrifft ein einziges Marktjahr und ist keine Prognose.
  - Anzeige: Methodik (Tabelle) und Befundkarten („Historisch“).
- **E3 – Befunde für die Formationsmodelle** (Fachmodell, eigener PR zur Entscheidung):
  - Bestandsformationen werden nie invalidiert, sondern verschwinden (entfallen 45 bis 95 %).
  - Kanäle und Keile sind beim ersten Sichtbarwerden meist schon bestätigt (58 bis 93 %), die Erkennung kommt also spät.
  - Flaggen werden praktisch nie bestätigt.
  - Ursachen und Korrektur (`technical-formations-1.2.0`, Zweig `claude/technical-formations-lifecycle`, nicht gemergt): [FORMATIONS_LIFECYCLE.md](FORMATIONS_LIFECYCLE.md).
- **Verbund je Aktie – „Diese Aktie in Quant und Supertrader“** (`technical/engine/world-context.js`, Chart Studio und Signale): Bisher führte der Aktien-Navigator nur in die anderen Welten, ohne zu sagen, was dort steht. Jetzt zeigt Chart Studio unter den Niveaus, was Quant und Supertrader zur selben Aktie veröffentlicht haben, jeweils mit eigenem Stand und Link. Keine eigene Rechnung:
  - Quant: `factor-evidence-v1/<Scherbe>.json.gz` über die Quant-Engine `quant/engines/factor-evidence.js` (`validShard`, `publicationViolations`, `hydrate`, `ordered`, `summarySentence`), dieselbe Kette wie `product-services.js#getFactorEvidence`. Gezeigt werden Satz und Stufen (Stark, Durchschnittlich …), keine Zahl und keine Gesamtnote; dazu der Grund aus `publication.explanation` und ein Hinweis bei `dataQuality` ≠ PASS.
  - Supertrader-Modellsignale: `supertrader/data/stock/<T>.json` (nur angefragt, wenn `build.json` die Seite führt), Zustands-, Strategie- und Evidenznamen aus `registry-core.json`. Wartende Setups einer Forschungsstrategie heißen wie in `supertrader.js#badgeFor` „Modellbeobachtung“, nie „Einstieg vorbereitet“. Abgeschlossene Signale werden nur gezählt.
  - Quellentreue Methoden: `sf-candidates/summary.json` und `ticker/<Scherbe>.json` (Scherbe über `core/identity.js#shardKey`), Stufennamen aus `stageLabels`, Status (`DIAGNOSTIC_NOT_CERTIFIED`, `LIVE_NOT_APPROVED`, gesperrte höchste Stufe) ausgeschrieben, „nicht aktuell“ nach derselben Regel wie `sf-research.js#stale`.
  - Fehlt ein Artefakt oder bricht es den Vertrag, steht „keine Angabe“, nie „nichts gefunden“. Tests: `technical/tests/technical-world-context.test.mjs` (alle 1.437 Supertrader-Aktienseiten), Browser-QA 66/66.
- **Phase 6 – Integration:** Dock, Menüeintrag, Navigator-Kachel „Technical“ in allen Welten mit Aktienkopf (Quant, Fundamental, Discover, Supertrader, Hedgefonds) über eine Core-Änderung. Die bisherige Kachel „Technik“ (Elliott-Chartbild) heißt jetzt „Chartbild“ und behält das bisherige Symbol (`chartbild`). Verfügbarkeitsnachweis in `scripts/core/stock-availability.mjs`. Registry-Eintrag `technicalWorld`.

## 5. Teststatus (lokal, 25.10.2026)

| Suite | Ergebnis |
|---|---|
| `node --test "core/tests/*.test.mjs"` | 238/238 |
| `node --test "quant/tests/*.test.mjs"` | alle grün (vor der Hash-Nachführung schlug genau `backtest-consolidation-boundary` an; danach grün) |
| `node --test technical/tests/*.test.mjs` | grün |
| Discover + Supertrader + Screener | 1.360/1.360 |
| Fundamental + Elliott | 51/51 |
| `node scripts/quality/check-test-isolation.mjs` | keine Produktionsdatei verändert |
| `node scripts/core/system-health.mjs` | „Technical (Produktwelt)“ OK |
| `node scripts/market/assert-public-data-hygiene.mjs` | grün |
| Browser (Playwright, 390 px, hell und dunkel) | alle 6 Ansichten ohne Seitenfehler, kein horizontales Scrollen, Ladezeit lokal 0,4–0,6 s |

Lokal erwartete 404: `technical-signals-v1/by-ticker/` und `/core/data/stock-availability/` entstehen nur im Release-Bau. Der Rückfall auf die Scherbe bzw. die neutrale Navigator-Anzeige greifen.

## 6. Offene Aufgaben (priorisiert)

1. ~~PR-Freigabe der UI-Schutzliste~~ erledigt (Owner-Freigabe 25.10.2026, 4 Hashes verifiziert).
2. ~~Eigene Menügruppe „Technical“~~ PR #925 (Owner-Freigabe 25.10.2026, Hash von `site-navigation.js` nachgezogen).
3. ~~Supertrader-Angleichung~~ ATR-Teil erledigt: PR #928 (Wilder als Standard, veröffentlichte Werte bytegleich). Offen: Technical-Befunde auf den Supertrader-Aktienseiten zeigen (eigener PR unter Gate A; braucht einen kleinen Technical-Ausschnitt je Aktie, der volle Datensatz ist 6 MB). Die Gegenrichtung (Supertrader- und Quant-Stand im Chart Studio) ist umgesetzt, siehe „Verbund je Aktie“.
4. ~~EMA 200 exakt~~ PR #927 gemergt (`ema-settled-1.1.0`). Offen: Screener-Feld `aboveEma200`/`distEma200`, sobald der nächtliche Materialisierungslauf EMA-Werte geliefert hat; danach Wochen-EMA.
5. **KI-Suche freischalten:** technisch vorbereitet (V3: Parser, Schema, Validierung, Oberfläche, `query-text.js#contract()`). Offen ist nur der Modellaufruf über `workers/vu-ask`; das ist ein Deploy mit Kosten und braucht eine eigene Freigabe.
6. ~~Zusammenführung mit `/screener/`~~ erster Schritt PR #936: `/screener/` übernimmt 16 Technical-Spalten (Indikatoren und Formationen) aus `technical/data/screener-v1.json`; eine Quelle, keine zweite Rechnung. Zweiter Schritt (03.11.2026): eine gemeinsame Abfrage-Engine `core/query-engine.js` (Datensatz, Prädikate, UND/ODER-Auswertung mit Trichter, Sortierung mit fehlenden Werten am Ende). `screener/engine/engine.js` und `technical-query.js` behalten Katalog, Validierung, URL-Form und Texte und werten nur noch damit aus. Universumstest `core/tests/query-engine-universe.test.mjs`: 2.455 Abfragen, Treffer alt = neu byte-genau (Momentaufnahme der alten Implementierung in `core/tests/fixtures/`, Erzeuger `scripts/core/query-universe-snapshot.mjs --out`).
7. ~~Evidenz~~ PR #934: `technical/data/formation-evidence.json` (Definition, Stichprobe, Bonferroni). PR #938 (Fachmodell, `formations` 1.2.0, vollständiger Lebenszyklus, Owner-Freigabe 26.10.2026), siehe [FORMATIONS_LIFECYCLE.md](FORMATIONS_LIFECYCLE.md).
8. ~~Release-Stempel~~ erledigt (V2): `technical` steht in `STAMP_ONLY`; jede in `technical/index.html` verlinkte Datei trägt `?v=<Hash>` (Test in `technical/tests`). Die bei Bedarf nachgeladenen Engines bleiben ungestempelt.
9. ~~Browser-QA in CI~~ erledigt (V2): `scripts/technical/world/browser-qa.mjs` läuft in `technical-ci.yml` (Chromium, 390/1280 px, hell/dunkel, 20 Prüfungen: Inhalte, Interaktionen, Seitenfehler, horizontales Scrollen, Dock). Gegenprobe: Ein defekter Chart-Renderer lässt genau die vier Chart-Studio-Prüfungen scheitern.
10. **Eigene Menügruppe** und weitere Änderungen an geschützten Dateien (`ui-protection.json`) brauchen je eine eigene Owner-Freigabe der Hashes.
11. **L7 nach der Materialisierung prüfen:** Die 18 Wochen-/Monatsspalten (#1017) sind bis zur ersten Materialisierung mit `technical-mtf-1.1.0` `null`. Danach Abdeckung je Spalte messen und mit der Näherung in SCREENER_FIELDS_L7.md §2a vergleichen. Stand 28.10.: noch offen, alle 5.657 Bündel tragen `technical-mtf-1.0.0` (Nachtlauf gescheitert, siehe Verlauf). Neue Prüfung nach dem Nachtlauf vom 28./29.10. ist geplant.
12. **Bibliothek:** Neue Fachmodelländerungen (z. B. Gleichstandsbehandlung der Pivots, Ursache der Spiegeltest-Asymmetrie, FORMATION_VALIDATION.md §2) nur als eigener PR mit Vorher/Nachher. Die Spiegeltest-Asymmetrie ist geklärt (FORMATION_VALIDATION.md §6): die Prozent-Untergrenzen in Pivot-Schwelle und Toleranz erklären fast alles und sind gewollt; Gleichstände sind nicht die Ursache. Der echte Fehler (Reihenfolge der Dreiecksklassifikation) liegt als #1037 zur Freigabe.
13. ~~Freigaben offen~~ #1047 gemergt (`a23ef75`, Owner-Freigabe 28.10.2026), `technical/data` mit dem Erzeuger neu gebaut. Zurzeit liegt kein Fachmodell-PR zur Freigabe.
14. **Nächste Zyklen:** weitere Wochen-/Monatsfelder (z. B. Coppock je Monat) als Fachmodell; Kerzen-Evidenz auf Wochenbasis. Die DQ-Regel für die W/M-Abdeckung gibt es seit #1039 (DQ-TW-5).
15. **Datenlauf ohne Anbieterabruf (Prüfung 28.10.):** nicht möglich. `market-data-refresh.yml` ruft `ingest-tiingo.mjs` ohne `--strict-incremental` auf. Für jeden Titel geht dann eine Anfrage hinaus, auch wenn er aktuell ist (rund 6.700 Anfragen, dazu SPY und bis zu 1.500 Gesamtrendite-Reparaturen). Die Arbeitsablage des gescheiterten Laufs ist gesichert (Schritt 32 grün) und enthält den 27.10. Eine reine Materialisierung würde nur den committeten Stand vom 26.10. neu rechnen. Empfehlung: kein Sonderlauf. Der planmäßige Lauf um 22:30 UTC übernimmt mit der Discover-Korrektur (#1044) die Ablage und lädt nur den 28.10. nach.

## 7. Blockaden und Entscheidungen

- **Auslieferung der Technical-Signale aus R2 (Pilot, Steuerung 16.12.2026):** `quant/data/product/technical-signals-v1/` (by-ticker, rund 365 MB komprimiert, größter Posten des Pages-Artefakts) zieht als erster Baum aus `core/registry/data-origin.json` in einen eigenen R2-Bucket (`daten.visionuniverse.de`); Daten, Erzeuger und Leser bleiben unverändert, der Browser fällt bei jedem Speicherfehler auf Pages zurück; eingeschaltet wird erst nach Einrichtung durch den Owner und Go der Steuerung (RUNBOOK §14).

- Keine neuen Anbieter, Dienste oder Modellaufrufe. Die Passwortsperre ist unverändert.
- Gates wurden nicht abgeschwächt. Die Isolationsgates von Discover, Supertrader und Company Intelligence werden von diesem PR nicht ausgelöst (keine Pfade unter `discover/**`, `supertrader/**`, `scripts/supertrader/**`).
- Der Ausbruch über Widerstand verlangt eine Zone mit mindestens zwei Swing-Kontakten. Ohne diese Regel meldeten 18 % des Universums einen „Ausbruch“, mit ihr 9 % (Stichtag 23.10.2026).
- Elliott-Registry-Produktsicht (M11, Entscheidung 06.11.2026): Liegt das Chartbild-Produkt genau einen Wochenpunkt hinter der Langreihe (Fenster zwischen „Lange Kursreihen“ und dem direkt angehängten Chartbild-Lauf, 60–100 min), gelten die Identitätstests als STALE (Alarm, übersprungen) statt rot; jeder andere Identitätsfehler und ein Abstand ab zwei Wochen bleiben hart.
- MACD-Vorzeichen im Abgleich Screener = Chart Studio (Entscheidung 07.11.2026): Der Screener liest das Histogramm aus `featuresAtCutoff`, das auf 5 Nachkommastellen gerundet veröffentlicht wird (06.11.: 144 von 5.632 Titeln mit Histogramm 0). Liegt |Histogramm| unter 0,5·10⁻⁵, wird `macdPositive` nicht verglichen, weil das Vorzeichen aus dem gerundeten Wert nicht bestimmbar ist (Anlass MNDO, Chart 6,9·10⁻⁸). Jede Abweichung außerhalb dieses Bereichs bleibt ein Fehler; der Erzeuger und die Rundung bleiben unverändert.
- Elliott-Neustart (Owner 22.11.2026, Konzept „jede Zählung mit Plan, jede Prognose mit Beleg“): Das Elliott-Produkt zeigt für jede Aktie mit Hauptlesart die Wellen, die Zone, den Pfad und die Ungültig-Marke im Chart, eingestuft als Klarheit A–D (A: Anwendbarkeit hoch und Struktur klar, B: hoch oder mittel bei klarer Struktur, C: mittel, D: sonst); „Klar zählbar“ und die Startseiten-Karten führen nur Stammaktien ab 5 $; Kursziele bleiben nach WORTWAHL ausgeschlossen. Ohne Zukäufe: keine externen Elliott-Analysten, kein DAX (keine lizenzierte Reihe), Indizes über SPY, QQQ, DIA, IWM, FEZ. Fahrplan: Multi-Asset, Engine 4 auf Wochen-OHLC, Trefferbilanz aus der Registry, Alarme.
- Elliott-Plan nur aus der Zählung (Owner 23.11.2026, ersetzt „Zone, Pfad“ im Satz oben): Der Elliott-Chart und die Wochenkarten zeigen die Ungültig-Marke der Zählung und eine offene Zone der Elliott-Projektion nur, wenn die Engine sie selbst zeigt (`elliott/engine/plan.js`); Zone, Pfad und Ungültig-Marke des Szenario-Modells (Widerstand/Unterstützung) stehen nicht mehr im Elliott-Bild. Eine laufende Welle ist eine offene Marke („Welle Y läuft“), eine Zählung mit Enthaltung blass, und sind alle Projektionszonen der Zählung durchlaufen, heißt sie „Zählung überholt“. Seit elliott-home-1.4.0 (25.12.2026) kommen auch Richtung, Ungültig-Marke und Abstandsbalken der Listen „Zählbar heute“, der Leitmärkte, des Aktienfensters und des Elliott-Bilds aus derselben Zählung (`planOf`); ältere Indexstände zeigen die Richtung offen und keine Marke.
- Elliott von oben (Owner 23.11.2026, Freigabe Kursziele und Einstiege): `quant/engines/technical/elliott/elliott-topdown.js` zählt den großen Grad auf Wochenschlusskursen seit Handelsbeginn (log-ZigZag, Ursprung am Extrem der Reihe, harte Regeln nach Frost & Prechter, Richtlinien gewichtet), dann die laufende Welle, und baut den Pfad der Methode (Korrekturzone → nächste Impulszone → Ende der großen Welle; Verhältnisse linear, Abwärtsschritte unter ein Zehntel des Ankers auf der log-Skala). Das Produkt trägt sie als `elliottTopDown` (Chartbild v3, mit Monatsreihe); das Aktienbild zeigt sie als „Großes Bild“ mit Kursziel, Einstiegszone und Absicherung (`elliott/bigpicture.js`, Schalter `elliott/config/kursmarken.json`, Wortwahl-Ausnahme in docs/legal/WORTWAHL.md). Die Zählung der Engine 3 bleibt unverändert als „Kurzfristige Zählung“. Abgleich mit vier HKCM-Analysen (11/2026): Guardant (4) 142–100 $ gegen HKCM 123–106 $, CRISPR [C] 24–12 $ gegen „unter 30 $“, beide danach aufwärts; HKCM zählt bei XPeng und Guardant Welle [1] ab Handelsbeginn, obwohl Welle [2] darunter fiel (harte Regel verletzt), die Engine zählt dort ab dem Allzeittief. Rückwärtstest (Forschung, nicht zertifiziert; `node scripts/technical/elliott-topdown/backtest.mjs --out …`; 5.761 Titel, 199.390 Stichtage seit 2010, Horizont 78 Wochen): nächste Zone vor der Ungültig-Marke 80,3 % gegen 80,0 % bei gleicher Geometrie in Gegenrichtung (kein Vorsprung; Unterteilung +1,8 Pp., großer Grad −5,5 Pp.); Einstieg in der Zone mit Absicherung 1 % jenseits, Ziel = nächste Zone: 45,0 % Treffer, Median Chance/Risiko 1,5, +0,17 R (Gewinne auf 5 R gedeckelt +0,04 R) gegen beliebige Rücksetzer gleicher Tiefe 43,3 %, +0,10 R (+0,02 R). Die hohen Trefferquoten entstehen aus der Geometrie, ein messbarer Vorsprung der Zählung ist bisher nicht belegt; keine öffentliche Trefferquote ohne Owner-Freigabe. Ab elliott-topdown 1.1.0 trägt das Produkt auch die zweitbeste Zählung mit eigener Unterteilung und eigenem Pfad (`altSub`, `altPath`; Umschalter „Hauptzählung | Alternative“ im Großen Bild) und die Mehrdeutigkeit (`candidates`: regelkonforme Lesarten des großen Grades, davon nahe an der besten; z. B. XPeng 9/1, Tesla 20/3, NVIDIA 27/2). Faire Trefferquote (M3: Richtung des nächsten Schritts, Schranken gleich weit über und unter dem Kurs, Zufall = 50 %): 48,7 % (104.726 Fälle; „immer aufwärts“ 51,1 %); kein Filter hebt sie (Haupt- und Alternativzählung einig 48,7 %, klarer Abstand zur Alternative 48,3 %, Richtlinien ≥ 0,8 49,1 %, alle drei 48,3 %). Die Zählung hat in den Daten seit 2010 keine Richtungsaussage über Zufall hinaus. Filter (M3, gleiche Fälle): Trend allein (Schluss über 40-Wochen-Schnitt) 51,7 %, Momentum allein 51,7 %, Relative Stärke (Drittel der 52-Wochen-Rendite im Querschnitt) 52,6 %, alle drei allein 53,3 %; Elliott mit Trend einig 50,4 %, gegen Trend 46,8 %, mit allen drei einig 51,9 %. Die Richtungsinformation steckt in Trend, Momentum und Relativer Stärke, nicht in der Zählung; Entscheidung: das Große Bild zeigt neben der Zählung den „Rückenwind“ (Trend, Momentum, Relative Stärke) als eigene Zeile, Elliott bleibt Werkzeug für Struktur, Zonen und Ungültig-Marken. Setup-Score (Owner 24.11.2026, `quant/engines/technical/elliott/setup-score.js`, Gewichte vorher festgelegt: Relative Stärke 0,4, Trend 0,2, Momentum 0,2, Elliott-Plan 0,2; 0–100, 50 = kein Bild): Ampel im Großen Bild, Radar sortiert danach; das Große Bild zeigt je Kursziel die Zonen 1–3. Rückwärtstest M4 (5.761 Titel seit 2010; Vergleich „Markt am selben Tag“: dieselbe Richtung und dieselben Abstände auf 5 andere Titel desselben Wochendatums, nimmt Drift und Marktphase heraus): Zone 1 vor der Ungültig-Marke erreicht – stark aufwärts 83,3 % gegen 73,8 %, stark abwärts 82,2 % gegen 68,8 %, gemischt 76,1 % gegen 66,1 %; Zone 2 – stark aufwärts 75,4 % gegen 62,3 %, stark abwärts 72,1 % gegen 54,9 %; in 2010–2017 und 2018–2026 ähnlich. Die Richtung mit symmetrischen Schranken (±15 %, 26 Wochen) hebt der Score nur um 0 bis 4 Punkte. Vorbehalt: die Wochenreihen enthalten keine delisteten Titel (Überlebende); vor einer öffentlichen Zahl ist das mit einer Reihe inklusive delisteter Titel zu prüfen, und jede öffentliche Quote braucht die Freigabe des Owners. Rollen im Pfad (24.11.2026, `elliott/engine/roles.js`, gemeinsam für Großes Bild, Wellenbühne, Alarme, Radar und Karten): Kursziel ist die Richtung des ersten Antriebsschritts, Einstiegszone nur die Korrektur davor in Gegenrichtung; vorher galt jede Wende nach dem ersten Schritt als Einstieg ([3] hoch, [4] runter las sich als „Einstieg Welle 3, Kursziel Welle 4“), betroffen 2.019 von 4.429 Pfaden. Der Elliott-Baustein des Setup-Scores (`setup-score.js#planDir`) nutzt noch die alte Lesart und wird in einem eigenen PR mit Vorher/Nachher (M4) umgestellt. Wellenbühne (Entwurf 24.11.2026, `elliott/stage.js`, noch nicht eingebunden): Chart fast bildschirmhoch mit Historie seit Börsengang und Übersicht, Gerüst der Zählung, Zonen am Zielpunkt, Geisterpfad der Alternative, Rechenweg (Bezugsstrecke und Fibonacci-Verhältnisse der Zone), Erklären-Modus und Zeitreise (Quartalsstände der Zählung, kausal gerechnet, mit Ausgang danach; Forschung, nicht zertifiziert). Befund aus der Zeitreise: einzelne historische Pfade projizieren Abwärtsziele nahe null (Amazon 08/2021: Welle 1 abwärts 0,07–1,48 $); Deckelung der Projektionen ist Aufgabe eines eigenen Engine-PRs. Fernziel (Owner 25.11.2026, `elliott/engine/far-target.js`): eigene Ansicht der Wellenbühne (Umschalter „Nächste Ziele | Fernziel“, ganze Geschichte, nur große Schritte bis zum Ende von Welle I, damit die feine Zählung nicht zusammengedrückt wird), übergeordneter Grad römisch und eckig (Wellen 1–5 = Welle I, Korrektur II, Welle III ins Fernziel), damit er sich von 1–5 und (a)–(c) abhebt; Rahmung: Annahme, Regel, keine Zeitangabe, keine Wahrscheinlichkeit.
- Elliott von oben 1.2.0 (Owner 25.11.2026, Anlass Tesla: der Absturz 2021–2023 lag in einer Welle 3): Proportion nach Frost & Prechter Kap. 2 („Right Look“, kein Rücklauf in einer Antriebswelle größer als die größte Korrekturwelle desselben Grades); laufende Welle 3, 5 oder C in eigener Korrektur (Extrem als `peak`/`pk`, Rücklauf höchstens 61,8 % der bisherigen Welle, Richtlinie „noch kurz = läuft eher noch“); Antriebswelle auch aus 3 Abschnitten; Unterteilung einer Antriebswelle nur als Impuls; laufende Welle B ungültig jenseits 138,2 % von A (Ungültig-Marke `B_NOT_BEYOND_138`); Aufwärtsschritt log, wenn linear über das Zehnfache und log kleiner; laufende Welle 1 ohne Unterteilung bekommt Welle 2 und 3 im Pfad; Zone Welle 5 über dem Ende von Welle 3. Vorher/Nachher über 4.836 Titel: 1.795 Hauptzählungen ändern sich (1.376 laufende Welle, 355 Richtung); Prüfregeln über 5.137 Reihen: Ungültig-Marke schon gerissen 101 → 0, leerer Pfad 185 → 5, fehlende Unterteilung 686 → 561, Hauptzählung aus nur einer Welle 652 → 469, Fernziel über dem 15-Fachen des Kurses 39 → 4. Fernziel (`elliott/engine/far-target.js`): läuft der große Impuls in Welle 1–4, ist das Fernziel die Zone von Welle 5 im Pfad; erst wenn Welle 5 läuft oder fertig ist, Welle III; keins, wenn die Korrektur II tiefer als 88,6 % von Welle I läuft.
- Elliott-Lernrunde (Owner 28.11.2026): `scripts/technical/elliott-topdown/depot-backtest.mjs --lernrunde` lernt je Wellenlage walk-forward (nur aus Jahren vor dem Prüfjahr, letzte 52 Wochen gesperrt), wie tief der Einstieg liegen soll und ob am kurzen Ziel oder am Fernziel verkauft wird; Ergebnis `quant/engines/technical/elliott/calibration.json` (im Produkt als `elliottTopDown.kal`, Zählung unverändert). Änderungen an der Kalibrierung nur per PR mit Vorher/Nachher-Bericht; die wöchentliche Claude-Sitzung (samstags) rechnet die Lernrunde, prüft höchstens eine Verbesserung und schlägt sie so vor. Depot-Rückwärtstest ohne Überlebende-Verzerrung (S&P 500 zum Zeitpunkt, `data/sp500-pit.csv`, delistete Titel aus V13 nur im Actions-Lauf, Modi `elliott-depot`/`elliott-lernrunde` in research.yml). Forschung, nicht zertifiziert; Rendite- und Trefferzahlen öffentlich nur mit Owner-Freigabe.
- Lernrunde 1 (29.11.2026): Kaufsignale nach fünf fertigen Wellen (IA, IC) und in Welle B (CB) verloren über die Jahre; getestet wurden „kein Kauf“ als lernbare Option (`aus` in der Kalibrierung) und als feste Regel (`--sperrlagen IA,CB[,IC]`). Beides nicht übernommen: Wert je Signal in den Prüfjahren gleich (Nasdaq-100 14,1, S&P 500 4,7 bzw. 4,6), in der Mehrzahl der Jahre nicht besser, gesperrter Zeitraum gleich oder schlechter; zu wenige Signale in diesen Lagen. Kalibrierung unverändert. Wellenbühne: Story-Schritt „Woran man es erkennt“ (Regeln der laufenden Welle mit den Kursen der Zählung).
- Ideen-Engine (Owner 05.12.2026, `/technical/ideen/`, Erzeuger `scripts/technical/ideen/build-ideen.mjs` im Job technical-world): Auswahl je Monat unter den 1.000 größten US-Werten (Schluss ≥ 5 $) nach dem Mittel der Perzentile von Momentum 12-1, Bruttogewinn je Bilanzsumme (Ersatz: operative Profitabilität) und Rückkäufen (Ersatz: verwässerte Aktienzahl), Top 20 mit Haltepuffer 40; je Idee Zonenbühne ohne Fibonacci (Linien 10/30/40 Wochen, Unterstützung, altes Hoch, Widerstand, Messbewegung) und Technik-Check (Linien, RSI, Volumen, Trendstärke) als Orientierung. Rückwärtstest 2014–10/2025 mit delisteten Titeln, Kosten, Handel zur Eröffnung (`scripts/research/ki-engine/stufe3.mjs`, Forschung, nicht zertifiziert): Regel 22,5 % p. a. gegen SPY 13,6 %, größter Verlust −43 % gegen −32 %; keiner der Bausteine A–E (überdehnt, Weinstein-Ausstieg, Volumen, Ausbruch, RSI) verbesserte sie; lernendes Modell ohne Vorsprung (`stufe2.mjs`). Live nach Börsenwert statt Dollarumsatz und auf Wochenschlüssen ohne Dividenden – Abweichung zur Testregel. Vorwärtstest: `technical/data/ideen-archiv/<JJJJ-MM>.json`, je Monat einmal geschrieben, nie geändert. Öffentliche Renditezahlen nur mit Owner-Freigabe; freigegeben (Owner 10.12.2026) ist der aufklappbare Hinweis oben auf der Ideen-Seite: „Rückwärtstest 2014–2026: rund 20–23 % pro Jahr · S&P 500 rund 14 %“, aufgeklappt mit größtem Verlust −43 %, Kosten, delisteten Titeln, ohne Dividenden und Hinweis auf frühere Wertentwicklung.
- Ideen-Musterdepot (Owner 01.01.2027): `/technical/ideen/` zeigt die Ideen des Monats als Rechenmodell ohne echtes Geld (gleich gewichtet zum Auswahlkurs, bis zur nächsten Auswahl gehalten, ohne Kosten) mit Kurve ab Live-Start 04.12.2026 gegen SPY, „Aufgenommen/Abgegeben“ aus dem Archiv und je Wert der Elliott-Lage von oben (Ungültig-Marke, nächstes Kursziel über dem Kurs); Elliott ändert die Auswahl nicht. Der SPY-Vergleich liest die tägliche Discover-Reihe, weil die lange Multi-Asset-Reihe seit 06.11.2026 stillstand (der Vorwärtstest zeigte dadurch SPY 0 %). Kein Rückwärtstest im Depot-Chart; öffentliche Rendite-Aussagen nur mit Owner-Freigabe.
- Prognose-Tagebuch (Elliott-Neustart Schritt 4, 22.11.2026): `/elliott/#/?bilanz=1` zeigt Bestand, Hash-Kette und Abrechnungstermine der Elliott-Registry; Ergebniszahlen bleiben hinter `elliott/config/bilanz.json` (`ergebnisseOeffentlich: false`), bis der Owner sie als Aussage über Performance freigibt.
- Europa-Aktien in Technical und Elliott (Owner 20.12.2026, Marketstack- und Fiscal-Kurse für abgeleitete Analysen freigegeben): Eingang nur aus der veröffentlichten Europa-Kurshistorie über `core/europe-analysis-input.js` (Splitbereinigung über `core/europe-price-adjustment.js`, Euro über den zentralen FX-Layer, Handelstage aus `core/europe-exchange-calendar.js`). Schwellen: Technical rechnet auf den letzten 520 Handelstagen (mindestens 300), Elliott auf echten Wochenschlüssen (letzte Sitzung der Woche vorhanden, mindestens 160 Wochen); in den letzten 260 Sitzungen bzw. 160 Wochen dürfen höchstens 3 fehlen, sonst „nicht verfügbar“ mit Grund, nie erfundene Balken; ein ungeklärter Kurssprung (`price-jumps.js`, Split-Signatur) und eine Sperre im Europa-Manifest sperren ebenso; Hoch/Tief nur, wenn jeder Tag des Fensters einen echten OHLC-Balken hat (kein gefüllter Tag), sonst reine Schlusskurs-Reihe ohne Spannen- und Volumenindikatoren; Vergleichsindex DAX (ETF EXS1) statt S&P 500. Chart Studio rechnet Europa im Browser (`technical/engine/europe.js`, Adresse `#/chart/EUROPE/<securityId>`), Elliott aus `v3/europe/<securityId>.json.gz` (Erzeuger `build-technical-intelligence.mjs#buildEurope`, Adresse `/elliott/#/EUROPE/<securityId>`). Stand 20.12.2026: Technical 442 von 754, Elliott 398; ohne EZB-Kurs (NOK) keine Umrechnung. Seit 21.12.2026: ein Tag ohne Handel an jedem geprüften Platz bei einem Nebenwert (`provenance.noTrade`, Erzeuger `scripts/marketstack/europe-gap-venue-fill.mjs`) zählt nicht als fehlend, der letzte Schluss gilt fort (eine Woche, deren Sitzungen nach dem letzten Schluss alle ohne Handel waren, hat diesen Schluss als Wochenschluss); eine am Ersatzplatz bestätigte Kursbewegung (`provenance.priceJumps`, CONFIRMED_MARKET_MOVE) sperrt nicht.
- Europa gemischt (Owner 21.12.2026: „Europa wird behandelt wie neu aufgenommene US-Aktien“, keine eigene Europa-Darstellung). Technical: `build-screener.mjs#europeRows` rechnet jede Europa-Aktie mit denselben Engines wie das Chartbild (`technical/engine/europe.js#instrument`, dann `screen-row.js`) und schreibt sie in denselben Screener (`s` = securityId, `d` Börsenkürzel, `cur` EUR, `rg` EU, `co` Land); Vorlagen, Trefferzahlen und RS-Rang rechnen über alle Titel, Hoch/Tief-Kennzahlen und Kurslücken bleiben bei reinen Schlusskursen leer; „Heute neu“ verlangt wie bisher Volumen, Europa-Titel ohne Volumen erscheinen dort nicht. Je-Aktie-Stand (`technical/data/stock/`) bleibt US. Elliott: `elliott-home.json` 1.3.0 nimmt den Europa-Index und die Europa-Dokumente in Start, „Klar zählbar“, Radar und Reihen auf (Kennzeichen `rg`/`co`/`d`, Bestand je Region in `applicable.regions` und `radar.regions`). Standard ist „Alle“; ein Regionsfilter (Alle, USA, Europa, Deutschland) ist nur eine Option (`/elliott/#/?region=…`, Technical-Screener `…&region=…`). Beabsichtigte Änderung der US-Ansicht: Kopfzahl, Radar, Liste und Reihen der Elliott-Startseite enthalten jetzt auch Europa-Titel, der Technical-Screener zeigt sie unter seinen Treffern, der RS-Rang ist über alle Titel gerechnet; mit „USA“ gefiltert entspricht die Ansicht dem bisherigen US-Stand bis auf die Regionsleiste, den RS-Rang und die Leitmärkte (Elliott zeigt sie nur unter „Alle“). Offen: Ideen des Monats (SEC-Fundamentaldaten, Auswahl je Monat eingefroren) ohne Europa.
- Elliott-Wochenausblick (22.11.2026): `node scripts/technical/elliott-outlook/build-cards.mjs --out DIR [--png]` erzeugt je Leitmarkt eine Bildkarte (1080 × 1350) und einen Bildtext aus `v3/markets`; ohne Anbieteraufruf und ohne Veröffentlichung, gepostet wird nur über das Approval Center nach Owner-Freigabe.

## 10. Verlauf

| Datum | Schritt |
|---|---|
| 25.10.2026 | PR #919 (V1) gemergt, nachdem alle Checks grün waren. Vercel ist kein Pflicht-Check (Tageslimit des Free-Tarifs). Der WebKit-Ausreißer in der Discover-QA bestand beim einen Wiederholungslauf. |
| 25.10.2026 | V2 begonnen: Release-Stempel, Browser-QA in CI. |
| 25.10.2026 | PR #923 (V2) gemergt (`74a49d0`), nachdem alle Pflichtprüfungen grün waren. Vercel (Tageslimit) ist kein Pflicht-Check. |
| 25.10.2026 | PR #925 gemergt (`6a1396a`): eigene Menügruppe „Technical“ nach Fundamental. Geschützter Hash nur für `site-navigation.js` nachgezogen. Shell-Tests, Discover-Navigationstest und Shell-Browser-QA wurden angepasst. Alle Pflichtprüfungen grün; `frontend` nach einer Wiederholung des bekannten WebKit-Ausreißers. |
| 25.10.2026 | PR #929 (V3) gemergt (`9787b1a`), nachdem alle Pflichtprüfungen grün waren; Vercel (Tageslimit) ist kein Pflicht-Check. Wirkung: neue Indikatoren, Kurslücken, Suche in Worten und Chart-Studio-Schichten sind auf `main`; bestehende Datensatzspalten bitgleich. |
| 25.10.2026 | PR #932 (D) gemergt (`51aa903`): Index für Start und Chart Studio, 360-px-QA, Kurssprung-Verdacht. |
| 25.10.2026 | PR #928 gemergt (`bc7f6e5`, Owner-Freigabe): Supertrader-ATR standardmäßig Wilder. Vor dem Merge gegen den aktuellen `main` geprüft: `build.mjs --out` bytegleich (1.537 Dateien), Supertrader-Tests 790/791 (1 übersprungen), Gate A OK. |
| 25.10.2026 | PR #927 gemergt (`7d5ef10`, Owner-Freigabe nach Prüfung der Aufwärmregel): exakte EMA 20/50/200 mit kursbezogener Fehlerschranke. Pflicht-CI grün, Vercel (Tageslimit) kein Pflicht-Check. |
| 25.10.2026 | PR #933 gemergt (`f4790e3`): Filter-Baukasten (Felder je Zeitrahmen, UND/ODER-Gruppen) und gespeicherte Strategien mit Umbenennen, Export und Import. CI grün, Technical-Browser-QA 54/54. |
| 25.10.2026 | PR #934 gemergt (`61b5b15`): historische Formations-Evidenz mit Methodik-Tabelle. CI grün. |
| 25.10.2026 | PR #936 gemergt (`426e287`): Technical-Spalten im `/screener/` (ATR erstmals verfügbar). Keine Screener-Funktion entfernt; Screener-Browser-QA und Shell-QA grün. |
| 25.10.2026 | PR #938 eröffnet (Entwurf, Fachmodell): Formations-Lebenszyklus. Kein automatischer Merge. |
| 26.10.2026 | PR #943 gemergt (`7e19699`): Filter „Kurs über EMA 200“ und „Abstand zur EMA 200“ (Technical, Wortsuche, `/screener/`). Werte erscheinen mit dem ersten Materialisierungslauf nach #927. |
| 26.10.2026 | PR #938: Owner-Freigabe mit Vorgaben (Keile „bei Erkennung ausgebrochen“, Dreieck-Ausbruch mit Richtung und Tag, vorläufige Vier-Punkt-Kanäle, Filter „offen“). Umsetzung und Auswirkungen: FORMATIONS_LIFECYCLE.md Abschnitt 9. |
| 26.10.2026 | PR #947 gemergt (`f77c7e7`): Bestandsaudit (BACKEND_AUDIT.md, Backlog B1–B25) und Zeitplan für technical-world (05:10 UTC, Di–Sa). |
| 26.10.2026 | PR #950 gemergt (`f51fba1`): DQ-Regeln DQ-TW-1..4 für Technical (Frische, leere Felder, Schlusskurs-Gleichheit, Abdeckung). |
| 26.10.2026 | SEC-Budget (consumer-history) auf `main` von anderer Seite behoben (`fcf4f25`). Danach #952, #954 und #955 auf aktuellem `main` neu geprüft. |
| 26.10.2026 | PR #952 gemergt (`cb40391`): Goldsatz der Suche in Worten (`technical-query-text` 1.3.0). Alle Pflichtprüfungen grün; Vercel (Tageslimit) ist kein Pflicht-Check. |
| 26.10.2026 | PR #955 gemergt (`28aaa27`): 14 Katalogindikatoren (`indicators` 1.2.0, nur Katalog, bestehende Ausgaben bitgleich). Die PR-Workflows liefen erst nach einem Nachziehen von `main` an; danach alle grün. |
| 26.10.2026 | PR #962 gemergt (`ec19c88`): externe Referenz TA-Lib 0.8.2 als eingefrorene Fixture (Audit B7). 17 Indikatoren gleich, 4 mit dokumentierter Startwert-Konvention. Befund Parabolic SAR an Umkehrbars, siehe INDICATORS_EXTERNAL_REFERENCE.md. |
| 26.10.2026 | PR #954 gemergt (`9670eb6`): Zeitrahmen je Filter und verneinte Formationen (`technical-query` 1.4.0, `query-text` 1.4.0), Goldsatz 80/80. Ein seit 51 Minuten ohne Runner wartender Job (Currency & FX „marker“) wurde einmal neu gestartet und war grün. |
| 26.10.2026 | PR #964 eröffnet (Fachmodell, kein automatischer Merge): Parabolic SAR an Umkehrbars nach Wilder (`indicators` 1.2.1). Vorher/Nachher: 3.837 SAR-Werte an Umkehrbars, 0 Richtungswechsel, `psarUp` 0/5.655 geändert. Entscheidung beim Owner. |
| 26.10.2026 | PR #964 gemergt (`220512d`, Owner-Freigabe): Parabolic SAR an Umkehrbars nach Wilder (`indicators` 1.2.1). TA-Lib-Referenztest grün, 0 Richtungswechsel, Screener-Spalten unverändert. |
| 26.10.2026 | PR #966 gemergt (`0c8b0b3`, Owner-Freigabe): Wochen- und Monatskennzahlen aus der Tageshistorie (Audit B8, `technical-mtf-1.0.0`). Offene Wochen/Monate gelten nie als abgeschlossen; Monatsschluss = letzter Handelstag (behebt B5). Tageswerte unverändert. |
| 26.10.2026 | PR #967 gemergt (`8a59500`, Owner-Freigabe): Ereignisfilter (Audit B12, `screen-row`/`technical-query` 1.6.0, `query-text` 1.5.0). Golden/Death Cross = echte Kreuzung, Zustand „SMA 50 über/unter SMA 200“ getrennt, gespeicherte Wortsuchen migriert (`qv=2`), Prüfraum statt „kein Ereignis“ bei fehlender Historie. `technical/data` mit dem Erzeuger neu gebaut. |
| 26.10.2026 | Browser-QA (`vu2-browser-qa`, Job „experience“, kein Pflicht-Check) lief bei #964, #966 und #967 jeweils beim Browser-Install in die 35-Minuten-Grenze. Gemergt auf Grundlage der Pflichtprüfungen (Technical, Quant, Core, Pages, SEC, Currency & FX). |
| 26.10.2026 | Abschließende Prüfung auf `main` nach #966/#967, siehe Abschnitt 11. |
| 27.10.2026 | Nächtliche Materialisierung scheiterte im Vertragstest an einer Marktannahme (NVDA mit Momentum 6M ≥ 0, real −5,3 %). Nichts committet, Frische-Vertrag rot. PR #988 (nur Test, Owner-Freigabe) gemergt (`7cc3f26`). |
| 27.10.2026 | Wiederanlauf per `workflow_dispatch` ohne Anbieterabruf: Lauf 40459929703 grün, Produktdaten `c04c7a5` (Stichtag 26.10.). technical-world automatisch `0f91cf7` (5.657 Titel). EMA 200 bei 4.809 Titeln belastbar, 848 ohne (335 zu kurze Historie, 513 Fehlerschranke). Wochen-/Monatswerte bei allen 5.657 aus der Tageshistorie. Frische: Ablage und Produkt CURRENT. Folgeläufe grün: Pages-Release (2×), Startseite, Supertrader Production Smoke. DQ: DQ-TW-1..4 PASS. DQ-PX-4 meldet 14/6.188 Split-Abweichungen in der langen Wochenreihe; sie stammen von Januar bis September 2026, sind älter als der Lauf und gehören zu long-series.yml. Supertrader-Signale liegen 1 Sitzung zurück; das ist deren eigener Erzeuger. |
| 27.10.2026 | Bibliothek: Inventur L1 (#994), Katalogindikatoren mit TA-Lib-Abgleich (#995, #997), Candlestick-Bibliothek 58 Muster (#996, #1006), Formationsvalidierung L5 (#998) und Korrekturen 1.2.1 (#1000), 1.2.2 (#1008, Sichtbarkeit am Erkennungstag) und 1.2.3 (#1013, Rundung bei Sub-Penny-Titeln), jeweils mit Owner-Freigabe, wo Fachmodell. Kerzen-Evidenz (#1010). |
| 27.10.2026 | PR #1004 gemergt (`d95cdfb`, Owner-Freigabe): Screener-Felder L6 (ROC 63/126/252, Inside Bar, NR7, Kerzenmuster); bestehende 94 Spalten byte-gleich. PR #1015 (`5662a0f`): Klinger, 78 Indikatoren. Erzeugerlauf auf `main`: Versionen bestätigt. |
| 27.10.2026 | PR #1017 gemergt (`e490982`, Owner-Freigabe): L7, dieselben Felder je Woche und Monat (`technical-mtf` 1.1.0); bestehende 105 Spalten byte-gleich, neue Spalten bis zur Materialisierung `null`. |
| 27.10.2026 | PR #1019 gemergt (`dc350dd`, Owner-Freigabe): Core-CI holt nicht mehr die volle Historie (18 GB `.git`, 15-Minuten-Abbruch vor jedem Test). Im PR der Merge-Commit mit Tiefe 2, geänderte Dateien gegen seine Basis; Core-Job danach 5–7 min. |
| 27.10.2026 | PR #1021 gemergt (`126d7f2`): zweite fremde Referenz (pandas-ta bzw. Formel aus Bausteinen) für die 26 Indikatoren ohne TA-Lib-Gegenstück; 57 Reihen gleich. Damit sind 78/78 Indikatoren gegen echte Kurse geprüft. |
| 27.10.2026 | PR #1022 gemergt (`b9553e4`): historische Evidenz klassischer Indikator-Ereignisse (beschreibend, INDICATOR_EVIDENCE.md). |
| 28.10.2026 | PR #1031 gemergt (`33e6fda`): Wochen-Evidenz 1990–2026 über 6.190 Titel (WEEKLY_EVIDENCE.md), Marktphasen, In-/Out-of-Sample. Robust: RSI-Austritt aus überverkauft und Kreuzung über die 40-Wochen-Linie liefen unterdurchschnittlich, ein neues 52-Wochen-Tief setzt sich fort; Kombinationen bringen nichts über das Basissignal. |
| 28.10.2026 | PR #1032 gemergt (`d2215ce`): Kerzenerkennung mit Zwischenspeicher, Erzeuger 83 s → 39 s, Ausgabe byte-gleich. |
| 28.10.2026 | PR #1035 (L9) und #1037 (Dreiecksklassifikation) eröffnet, Fachmodell, warten auf Freigabe. |
| 28.10.2026 | Nachtlauf market-data-refresh (Lauf 40615548056) scheiterte in der Discover-Prüfung (CUBE, Klartextzahl in `thema-immobilien-reits.json`). Materialisierung, Frische-Vertrag, Im Blick und Supertrader übersprungen; Technical-Daten bleiben auf Stichtag 26.10. Nicht Technical; ein Wiederanlauf ruft den Anbieter ab und braucht eine Freigabe. L7-Prüfung verschoben. |
| 28.10.2026 | Owner-Freigaben für #1035, #1037 und die Discover-Korrektur. #1035 gemergt (`b9be6a4`): bestehende 123 Spalten nach Neubau byte-gleich, neue Spalten nur Zahl/Boolesch/null. #1037 gemergt (`e119825`): Daten nach #1035 mit dem Erzeuger neu gebaut, 19 Titel, Validator ohne Rückdatierung, Cloudflare-Abbruch auf `8703280` dokumentiert, echter Bau auf `3c515a4` erfolgreich. |
| 28.10.2026 | Ursache des Nachtlauf-Abbruchs: Klartext entstand aus ungerundeten SEC-Kennzahlen, ausgeliefert wurde auf 6 Stellen gerundet (CUBE-Nettomarge 0,294999… → „29 %“, nachgerechnet 0,295 → „30 %“). Systematisch, kein Einzelfall. Korrektur #1044 (eine Rundungsfunktion für Schreiben und `f_*`-Kennzahlen, Regressionstest, Prüfung unverändert). |
| 28.10.2026 | Kantenprüfung im Universum: aufsteigende und absteigende Dreiecke zeichneten ihre Kanten nach „flach“ statt nach dem Typ. Eigener Fachmodell-PR #1047 zur Freigabe. |
| 28.10.2026 | #1047 gemergt (`a23ef75`, Owner-Freigabe): Kanten nach Typ, 44 Titel, Daten mit dem Erzeuger neu gebaut. Die drei bisher bestätigten Formationen bei BRK-A, BRK-B und JBDI bleiben in FORMATION_VALIDATION.md §7 dokumentiert. |
| 28.10.2026 | Parallel zur Nachtlauf-Prüfung (Owner-Auftrag „Backend-Entwicklung parallel fortsetzen“), jeweils ohne Anbieterabruf und ohne Wochen-/Monatsänderung: #1066 (`a7a429a`): Indikatoren 1.6.0, 14 weitere Katalogindikatoren mit TA-Lib- bzw. pandas-ta-Referenz (L12), 92 Einträge. #1068 (`8aa8308`): Kerzen 1.2.0, 4 weitere Muster mit TA-Lib-Abgleich (L13), 62 Muster. #1071 (`db2bec0`): Tages-Evidenz nach Marktphasen (SPY über/unter SMA 50) und Zeithälften. Ergebnis: 10 von 18 Indikator-Ereignissen und 35 von 71 Kerzenmustern widersprechen sich zwischen den Phasen, nur stabile Vorzeichen gelten als Befund. #1073: Validator prüft jede Bestätigung gegen die gezeichnete Ausbruchslinie, im Bar-Raum wie Engine und Chart. 11.387/11.387 gültig, 1.856 bestätigte Linienformationen am frühesten möglichen Tag. #1074: Regeltext der Keile nennt den Ausbruchsabstand von 0,1 ATR. Nur Text, Daten unverändert. |
| 28.10.2026 | AP1 abgeschlossen. #1077 gemergt (`9711d8c`, Owner-Freigabe mit 7 Bedingungen). Der Text sagt jetzt „Datenqualitätshinweis, kein bestätigtes Delisting“. `frozenSince` bedeutet den ersten Tag mit unverändertem Schlusskurs im Fenster; bei 42 Titeln, deren Kurs das ganze Fenster unverändert ist, „spätestens seit“. #1088 gemergt (`23c2b47`): Chart Studio nutzt dieselbe Regel (`model.js#seriesState`), zeigt einen Hinweis, keine Befunde und Niveaus bei eingefrorener Reihe, ± 0,00 % neutral. Neubau per `workflow_dispatch` ohne Anbieterabruf (Lauf 40728249574, `a433f3e`): byte-gleich zum PR-Nachweis. 5.347 aktuell, 77 hinter dem Stichtag, 233 eingefroren. DQ-TW-1..7 PASS (DQ-TW-6 0/310). Technical-Tests 32/32, E2E eingefroren 233/233. |
| 29.10.2026 | Nachtlauf-Prüfung (Owner-Auftrag), ohne Anbieterabruf. Nachtlauf grün: market-data-refresh 40803128385 mit Discover-Prüfung, Materialisierung `94d7b46` mit allen 5.659 Bündeln auf `technical-mtf-1.1.0`. technical-world per `workflow_dispatch` (`92b010e`, Stichtag 28.10., 5.659 Titel), weil der Zeitplan Stunden verspätet startet; die Ausgabe ist byte-gleich zum lokalen Neubau. L7: alle 18 Spalten belegt (ROC 95,9 %, Inside Bar/NR7 94,5 %, Kerzen W 94,4 %, M 94,0 %), passend zur Näherung (SCREENER_FIELDS_L7.md §2d). DQ-TW-1..7 PASS (DQ-TW-5 0/46, DQ-TW-6 0/312). DQ-PX-4 meldet 4/6.188 (Vortag 14), Domäne long-series.yml. Formationen `technical-formations-1.4.0`. |
| 30.10.2026 | E3 ✔ (06:47 UTC, Materialisierung `9685f63`, Erzeuger lokal mit `--out`, kein Commit): 21 AP4-Spalten belegt, DQ-TW-1..7 PASS. A1 ✔ (12:40 UTC): technical-world committet ohne Handstart, `workflow_run` `21ffbff` 11:08 UTC und Zeitplan-Lauf `b65def8` 11:23 UTC; auch am 29.10. hatte der Zeitplan-Lauf selbst committet (`26a0360`). AP8: DQ-TW-8 (#1155, Lunten-Tiefs), L1–L5 (#1144, #1145, #1147, #1149, #1150, Owner-Freigabe 30.10.) nacheinander gemergt, je mit Neubau durch den Erzeuger; die bisherigen 150 Spalten blieben byte-gleich. Danach S1 (#1139) und S3 (#1151). „Etablierter Aufwärtstrend“: 685 erfüllt, 440 fast erfüllt, 1 unvollständig; Nachrechnung 1.126/1.126; Browser-QA 60/60. |
| 09.11.2026 | Konzept „Der Chart in drei Sätzen“ (Owner-Freigabe 09.11.): PR 1 Wörter. „Befund“ statt Signal/Setup/Erkennungen, Richtung in Worten, 200-Tage-Linie, Schwung und Handel in Worten, du. Wortwahl-Test `technical-wording.test.mjs`; Browser-QA 72/72. Stand je Schritt: TECHNICAL_COMPLETION_PLAN.md §1 M. |
| 09.11.2026 | PR 2 Start und Chart: Start mit Markt als Zeile, „Heute neu im Chart“ als Karten mit Musterbild, fertige Suchen als Schiene, Muster-Raster; Chart-Seite mit Urteil, drei Sätzen, Zonen-Kacheln, Befunden heute, Befund-Sheet und Kapiteln; Studio mit Befunden und Zonen; Block „Diese Aktie in Quant und Supertrader“ entfernt (Entscheidung 6). Musterbilder `technical/ui/shapes.js`. Browser-QA 72/72, Chromium und WebKit 390 px ohne Überlauf. |
| 09.11.2026 | PR 3 Muster und Lernen: Musterseite mit Bildern, Zahl und Richtung, „Hilft das Muster?“ als Liste mit Urteil (Forschung, nicht zertifiziert); `#/lernen` vereint Akademie und Assistent (Weiter mit, 8 Lernpfade mit Fortschritt, Fragen an den Chart → Screener); `#/akademie` und `#/assistent` leiten weiter. Akademie-Inhalte unverändert. |
| 09.11.2026 | PR 4 Screener: Technical-Screener im Design „Was suchst du?“ mit Perspektiven-Chips (Basis, Zahlen, Faktoren → Hauptscreener), Suche in Worten als Satz-Karte, fertige Suchen als Schiene, Hauptknopf „N Treffer zeigen“. Keine Weiterleitung (Owner-Änderung 09.11.). |
| 09.11.2026 | PR 5 Markt heute: Technical liest die Marktbreite aus `market-pulse.json` (wie Discover), mit Stand und Basis; Rückfall auf die eigene Zählung mit Basis. Damit ist das Konzept „Der Chart in drei Sätzen“ umgesetzt (M1–M5). |
| 25.12.2026 | Screener-Vertrag rot (Lauf 51696396362, RANGE `distSma50` TOPS −126,8): kein fehlender Split (14 Splits, Abgleich PASS), sondern Rundung. `feature-store.js#sma` und `#rollingStd` rechneten mit einfacher laufender Summe über 22 Jahre split-bereinigter Kurse (TOPS bis 1e17); der Fehler blieb in der Summe, die SMA 50 lag dauerhaft 2,99 zu tief und wurde negativ. Jetzt Neumaier-Ausgleich (SMA) und zusätzlich exakter Neuaufbau alle w Schritte (Streuung). Vorher/Nachher über 5.322 Titel: SMA höchstens 4e-10 relativ (Rundung der 4. Stelle), Streuung bei Titeln mit Riesen-Altkursen (z. B. HUBC 0,387 → exakt 0,370). Vertrag unverändert. |
| 25.10.2026 | PR #927: Owner-Prüfung der EMA-Aufwärmregel; Korrektur auf eine kursbezogene Fehlerschranke (`ema-settled-1.1.0`), siehe EMA200_MATERIALIZATION.md. |
| 25.10.2026 | Fachmodell-PRs ohne automatischen Merge: #927 (exakte EMA 20/50/200 in der Materialisierung), #928 (Supertrader-ATR auf Wilder, ohne Wirkung auf veröffentlichte Zahlen). Beide CI grün, Entscheidung beim Owner. |
| 25.10.2026 | V3 auf `claude/technical-v3`: Indikatoren 1.1, Kurslücken, Suche in Worten, Chart-Studio-Schichten, Formationsfokus; Technical-Browser-QA 32 Prüfungen (dazu Menü, Suche, Fokus). |

## 11. Abschließende Prüfung nach #964, #966, #967 (26.10.2026, `main` = `8a59500`)

**Tests:** Technical (`quant/tests/technical-*`, `ti-*`, `technical/tests`) 355/355. `verify-technical-data` OK. Test-Isolation OK.

**Bestehende Spalten:** `technical/data/screener-v1.json` gegen den Stand vor #966 (`220512d`), Stichtag 23.10.2026:
- 0 Werte geändert in allen bisherigen Spalten (5.649 gemeinsame Titel), keine Spalte entfernt.
- 6 Titel neu (Vorzugsaktien aus #950, die der Erzeuger seitdem mitnimmt).
- 27 neue Spalten: 14 Wochen-/Monatswerte (B8) und 13 Ereignis- und Prüfraumspalten (B12).

**Abdeckung des Screeners (Stand 23.10.2026, 5.655 Titel):**

| Spalte | belegt | Bemerkung |
|---|---|---|
| `goldenCrossDays` / `deathCrossDays` | 3.120 / 3.687 | Rest: kein Ereignis im Prüfraum (`smaCrossWindow` bei allen 5.655 belegt) |
| `newHigh52wDays` | 558 | Prüfraum 19 Tage, bei allen belegt |
| `formationNewDays` | 4.188 | Prüfraum bei allen belegt |
| `rsi14@1W`, `aboveSma200@1W/1M` | 5.652 / 5.648 | noch Rückfall aus Wochenschlüssen (`weeklyMonthlyFromDailyHistory` = 0) |
| `adx`, `macdPositive`, `stochK`, `atrPct`, `relVol`, `volAboveAvg`, `volSpike` je `@1W/@1M` | 0 | erscheinen mit dem ersten Materialisierungslauf nach #966 |
| `aboveEma200` / `distEma200` | 0 | erscheinen mit dem ersten Materialisierungslauf nach #927 |

Die Shards tragen `bundle.multiTimeframe` und die EMA 200 erst nach dem nächsten Lauf der Materialisierung. Bis dahin werten Filter auf diese Felder „ohne Wert“ aus (Trichter zeigt 5.655 ohne Wert) und liefern 0 Treffer, nie ein falsches Nein.

**Echte Daten, Suche in Worten:**

| Eingabe | Treffer |
|---|---|
| „Golden Cross in den letzten 5 Tagen“ | 48 (unabhängige Shard-Zählung: 48) |
| „Death Cross“ (Standard ≤ 5) | 181 (unabhängig: 181) |
| „Golden Cross heute“ | 10 |
| „SMA 50 über SMA 200“ (Zustand) | 2.401 |
| „Kurs steigt über die SMA 200 in den letzten 10 Tagen“ | 715 |
| „RSI ist gestern über 30 gestiegen“ | 250 |
| „neue Formation“ | 1.650 |
| „Wochenchart: über der 40-Wochen-Linie und RSI über 50“ | 1.807 (7 ohne Wert) |
| „Wochenchart: ADX über 25“, „Monatschart: MACD positiv“, „über der EMA 200“ | 0, alle ohne Wert (siehe oben) |

**Nachtrag 27.10.2026:** Die EMA-200-Live-Prüfung und die Abdeckung der Wochen-/Monatswerte sind erledigt, siehe EMA200_MATERIALIZATION.md Abschnitt 8 und MULTI_TIMEFRAME.md „Erster Produktionslauf“. EMA 200 ist bei 4.809 von 5.657 Titeln belegt; Wochen-/Monatswerte stammen bei allen 5.657 aus der Tageshistorie.

## 8. Fortsetzen

```bash
git checkout claude/technical-world-v1
node --test quant/tests/technical-indicators.test.mjs quant/tests/technical-formations.test.mjs quant/tests/technical-query.test.mjs technical/tests/*.test.mjs
node scripts/technical/world/build-screener.mjs            # Datensatz neu bauen (30 s)
python3 -m http.server 8765  # dann http://127.0.0.1:8765/technical/
```

## 9. Ressourcenbudget der Quant-Startseite (25.10.2026)

Vor PR #918 (Quant-Code in Pakete je Ansicht) riss PR #919 die Grenze der Quant-Startseite um 2.038 Bytes
(1.822.038 bei 1.820.000). Gemessener Zuwachs je Pfad: `site-navigation.js` +1.437, `product-icons.svg` +623,
`stock-navigator.js` +182. Der Owner gab eine gezielte Anhebung für `home` auf 1.823.000 frei.
Nach dem Merge von #918 misst die VU2-Browser-QA mit allen Technical-Änderungen **1.606.572 Bytes bei 23 Anfragen**
(lokal, gebautes Release, 390 und 1440 px, 8/8 Budgets, 96 Prüfungen ohne Befund). Die Anhebung wurde deshalb
**nicht** umgesetzt; die Grenze bleibt 1.820.000.

## Fachbelege und weiterführende Dokumentation

Die folgenden Quellen werden verlinkt, nicht zusammenkopiert. Bei datierten Berichten bezeichnet „gültig“ ihren Referenzwert; daraus folgt keine neue Freigabe.

- [ELLIOTT_PRODUCT_ARCHITECTURE.md](../archiv/ELLIOTT_PRODUCT_ARCHITECTURE.md)
- [VU_ELLIOTT_ENGINE.md](../archiv/VU_ELLIOTT_ENGINE.md)
- [VU_ELLIOTT_RENDERING.md](../archiv/VU_ELLIOTT_RENDERING.md)
- [VU_TECHNICAL_DATA_SEMANTICS.md](../archiv/VU_TECHNICAL_DATA_SEMANTICS.md)
- [VU_TECHNICAL_INTELLIGENCE_ARCHITECTURE.md](../archiv/VU_TECHNICAL_INTELLIGENCE_ARCHITECTURE.md)
- [VU_TECHNICAL_OPPORTUNITY_SCORE.md](../archiv/VU_TECHNICAL_OPPORTUNITY_SCORE.md)
- [VU_TECHNICAL_SNAPSHOT_SPEC.md](../archiv/VU_TECHNICAL_SNAPSHOT_SPEC.md)
- [VU_TECHNICAL_VALIDATION.md](../archiv/VU_TECHNICAL_VALIDATION.md)
- [technical-intelligence/API_V3_MIGRATION.md](../technical-intelligence/API_V3_MIGRATION.md)
- [technical-intelligence/DATA_FRESHNESS_POLICY.md](../archiv/technical-intelligence/DATA_FRESHNESS_POLICY.md)
- [technical-intelligence/ELLIOTT_ENGINE32_REPORT.md](../technical-intelligence/ELLIOTT_ENGINE32_REPORT.md)
- [technical-intelligence/ELLIOTT_PROJECTION_ENGINE.md](../archiv/technical-intelligence/ELLIOTT_PROJECTION_ENGINE.md)
- [technical-intelligence/ELLIOTT_PROSPECTIVE_REGISTRY.md](../archiv/technical-intelligence/ELLIOTT_PROSPECTIVE_REGISTRY.md)
- [technical-intelligence/ELLIOTT_SETUP_LIBRARY_V1.md](../archiv/technical-intelligence/ELLIOTT_SETUP_LIBRARY_V1.md)
- [technical-intelligence/ELLIOTT_VALIDATION_REPORT.md](../technical-intelligence/ELLIOTT_VALIDATION_REPORT.md)
- [technical-intelligence/EXPLORE_HIGHLIGHT_CURATION.md](../archiv/technical-intelligence/EXPLORE_HIGHLIGHT_CURATION.md)
- [technical-intelligence/METHOD_RESEARCH.md](../technical-intelligence/METHOD_RESEARCH.md)
- [technical-intelligence/PREREGISTRATION.md](../technical-intelligence/PREREGISTRATION.md)
- [technical-intelligence/PRODUCT_MIGRATION_MANIFEST.md](../archiv/technical-intelligence/PRODUCT_MIGRATION_MANIFEST.md)
- [technical-intelligence/TECHNICAL_INTELLIGENCE_ARCHITECTURE.md](../archiv/technical-intelligence/TECHNICAL_INTELLIGENCE_ARCHITECTURE.md)
- [technical/AI_SEARCH_EVAL.md](../archiv/technical/AI_SEARCH_EVAL.md)
- [technical/BACKEND_AUDIT.md](BACKEND_AUDIT.md)
- [technical/CANDLESTICKS.md](CANDLESTICKS.md)
- [technical/CANDLESTICK_EVIDENCE.md](CANDLESTICK_EVIDENCE.md)
- [technical/DATA_CONTRACT.md](DATA_CONTRACT.md)
- [technical/DQ_TOP20_ESTABLISHED_UPTREND.md](../archiv/technical/DQ_TOP20_ESTABLISHED_UPTREND.md)
- [technical/EMA200_MATERIALIZATION.md](EMA200_MATERIALIZATION.md)
- [technical/EMA_SCREENER_RELEASE.md](../archiv/technical/EMA_SCREENER_RELEASE.md)
- [technical/EVENT_FILTERS.md](../archiv/technical/EVENT_FILTERS.md)
- [technical/FORMATIONS_LIFECYCLE.md](FORMATIONS_LIFECYCLE.md)
- [technical/FORMATION_VALIDATION.md](FORMATION_VALIDATION.md)
- [technical/INDICATORS_CATALOG.md](INDICATORS_CATALOG.md)
- [technical/INDICATORS_EXTERNAL_REFERENCE.md](INDICATORS_EXTERNAL_REFERENCE.md)
- [technical/INDICATOR_EVIDENCE.md](INDICATOR_EVIDENCE.md)
- [technical/MULTI_TIMEFRAME.md](MULTI_TIMEFRAME.md)
- [technical/S4_TEMPLATE_STUDY.md](S4_TEMPLATE_STUDY.md)
- [technical/SCREENER_FIELDS_AP4.md](SCREENER_FIELDS_AP4.md)
- [technical/SCREENER_FIELDS_AP8_L1.md](SCREENER_FIELDS_AP8_L1.md)
- [technical/SCREENER_FIELDS_AP8_L2.md](SCREENER_FIELDS_AP8_L2.md)
- [technical/SCREENER_FIELDS_AP8_L3.md](SCREENER_FIELDS_AP8_L3.md)
- [technical/SCREENER_FIELDS_AP8_L4.md](SCREENER_FIELDS_AP8_L4.md)
- [technical/SCREENER_FIELDS_AP8_L5.md](SCREENER_FIELDS_AP8_L5.md)
- [technical/SCREENER_FIELDS_L6.md](SCREENER_FIELDS_L6.md)
- [technical/SCREENER_FIELDS_L7.md](SCREENER_FIELDS_L7.md)
- [technical/SCREENER_FIELDS_L9.md](SCREENER_FIELDS_L9.md)
- [technical/SCREENER_FRESHNESS.md](SCREENER_FRESHNESS.md)
- [technical/SIGNAL_EVIDENCE.md](SIGNAL_EVIDENCE.md)
- [technical/STOCK_SUMMARY.md](STOCK_SUMMARY.md)
- [technical/STRATEGY_ACADEMY.md](../archiv/technical/STRATEGY_ACADEMY.md)
- [technical/STRATEGY_ACADEMY_ABNAHME.md](../archiv/technical/STRATEGY_ACADEMY_ABNAHME.md)
- [technical/STRATEGY_ACADEMY_AUDIT_002.md](../archiv/technical/STRATEGY_ACADEMY_AUDIT_002.md)
- [technical/STRATEGY_ACADEMY_FINAL.md](../archiv/technical/STRATEGY_ACADEMY_FINAL.md)
- [technical/STRATEGY_ACADEMY_VISUAL_ABNAHME.md](../archiv/technical/STRATEGY_ACADEMY_VISUAL_ABNAHME.md)
- [technical/STRATEGY_ACADEMY_VISUAL_PILOTS.md](../archiv/technical/STRATEGY_ACADEMY_VISUAL_PILOTS.md)
- [technical/STRATEGY_ACADEMY_VISUAL_ROLLOUT.md](../archiv/technical/STRATEGY_ACADEMY_VISUAL_ROLLOUT.md)
- [technical/STRATEGY_TEMPLATES_PLAN.md](STRATEGY_TEMPLATES_PLAN.md)
- [technical/STRATEGY_TEMPLATE_S3.md](../archiv/technical/STRATEGY_TEMPLATE_S3.md)
- [technical/TECHNICAL_ASSISTANT.md](TECHNICAL_ASSISTANT.md)
- [technical/TECHNICAL_ASSISTANT_ABNAHME.md](../archiv/technical/TECHNICAL_ASSISTANT_ABNAHME.md)
- [technical/TECHNICAL_COMPLETION_2_0.md](TECHNICAL_COMPLETION_2_0.md)
- [technical/TECHNICAL_COMPLETION_PLAN.md](TECHNICAL_COMPLETION_PLAN.md)
- [technical/TECHNICAL_LIBRARY.md](TECHNICAL_LIBRARY.md)
- [technical/TECHNICAL_READINESS_REPORT.md](../archiv/technical/TECHNICAL_READINESS_REPORT.md)
- [technical/TECHNICAL_SCHEDULE.md](TECHNICAL_SCHEDULE.md)
- [technical/WEEKLY_EVIDENCE.md](WEEKLY_EVIDENCE.md)
- [technical/WEEKLY_FORMATIONS.md](WEEKLY_FORMATIONS.md)
- [technical/academy-rollout-qa/SCREENSHOTS.md](../archiv/technical/academy-rollout-qa/SCREENSHOTS.md)
- [vu2/phases/05-technical-workspaces.md](../archiv/vu2/phases/05-technical-workspaces.md)
- [vu2/phases/34-technical-elliott-rule-integration.md](../archiv/vu2/phases/34-technical-elliott-rule-integration.md)
- [vu2/phases/35-technical-scanner-rule-parity.md](../archiv/vu2/phases/35-technical-scanner-rule-parity.md)

### Historische Arbeitsstände

Abgelöste Übergaben und Statusberichte; zur Nachvollziehbarkeit erhalten. Maßgeblich sind der Einstieg und der aktuelle Plan.

- [VU_TECHNICAL_PHASE1_REPORT.md](../archiv/2026/VU_TECHNICAL_PHASE1_REPORT.md)
- [VU_TECHNICAL_RELEASE_AUDIT.md](../archiv/2026/VU_TECHNICAL_RELEASE_AUDIT.md)
