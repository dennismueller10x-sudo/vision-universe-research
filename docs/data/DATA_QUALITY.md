# Datenqualität

**Engine:** `core/data-quality.js` (reine Regeln) · **CLI:** `node scripts/core/data-quality.mjs [--json] [--strict]` ·
**CI:** `core-ci.yml` (Bericht auf jedem PR, streng täglich gegen `main`).

Jede Regel ist deterministisch. Gleiche Artefakte ergeben dasselbe Ergebnis. Es gibt keine Stichproben und keinen Anbieterabruf.

| Regel | Schwere | Prüft | Fängt (belegter Fall) |
|---|---|---|---|
| DQ-ID-1 | ERROR | jede `securityId` in Konfiguration, Universum und Gate-Universen folgt `core/identity.js` | BRK-B als `ref_BRKB` |
| DQ-ID-2 | ERROR | kein doppelter Ticker und keine doppelte `securityId` im Produktuniversum | – |
| DQ-ID-3 | WARN | ein aktives Symbol hat genau ein aktives Instrument im Company Master | SGI, COHR (Börsenwechsel) |
| DQ-PX-1 | ERROR | Reihen sind sortiert, ohne Doppeldaten, haben nur positive Kurse, und der Kopf (`to`, `barCount`) passt zum Inhalt | CPTAF, DMN mit Kurs 0 |
| DQ-PX-2 | WARN | Reihen tragen die letzte abgeschlossene Sitzung; Histogramm des Rückstands | 53 Reihen ≥ 5 Sitzungen alt (AVB, LEG, WBS …) |
| DQ-PX-3 | WARN | kein Tagessprung über ±60 % in split-bereinigten Reihen; ganzzahliger Faktor = Split-Verdacht | AMOD 1,17 → 3,49 (Faktor 3) |
| DQ-PX-4 | ERROR | Tages- und Wochenreihe zeigen am selben Tag denselben Schluss (eine Preiswahrheit). Nur identische Stichtage, Toleranz eine Rundungseinheit (`roundClose`: Cent ab 1 $, vier gültige Stellen darunter); Befund als `LEVEL` (ganze Überlappung um einen Faktor daneben, mit Splitfaktor) oder `POINT` | 22./23.10.2026: AMTD ×60, DKI ×50, CAPS ×30, MBRX ×20, OBAI ×20, FRGT ×10, REVB ×7, EHGO ×5, GP ×5 (Reverse-Splits nach dem Wochenlauf) |
| DQ-PX-5 | ERROR | die Aktienseite zeigt den letzten Schluss ihrer Reihe | – |
| DQ-PX-6 | WARN | keine Tagesreihe eines im Wertpapierstamm (`us-security-master.json`) ACTIVE geführten Titels endet mit ≥ 5 exakt gleichen Schlüssen (`core/listing-staleness.js`); Verteilung der Endläufe über alle Reihen im Bericht. Nur Bericht, kein Ausschluss | 27.10.2026: 475 Titel, u. a. ADEX, CHL (ganze 270-Tage-Reihe eingefroren) |
| DQ-PX-7 | WARN | dasselbe für die Wochenreihe, ≥ 4 gleiche Wochenschlüsse | 27.10.2026: 341 Titel, u. a. VECT 173, ADEX 147, CHL 65 Wochen |
| DQ-PX-9 | WARN | kein Tagessprung ≥ 25 % in den letzten 60 Sitzungen bei Titeln mit offener Nachfolgeprüfung (`cik-map` `successionGuard.pending`: die SEC führt das Kürzel unter einer neuen CIK); bis zum Eintrag in `quant/config/ticker-successions.json` kann die Reihe zwei Emittenten verbinden. DQ-PX-3 greift erst ab 60 % | Audit 08.12.2026: SUPN −32,8 % am 03.11. (Indivior übernimmt Supernus und den Namen, Register-Eintrag ergänzt), CDLR −71,4 % am 05.11. (Cadeler A/S, 1 ADS = 4 Aktien, wird Cadeler plc), XRPN +68,2 % |
| DQ-ID-4 | WARN | Wertpapierstamm und Tagesreihe widersprechen sich nicht: Stamm nur INACTIVE, Reihe läuft aktuell weiter (Ticker-Wiederverwendung) oder eingefroren nach dem Stamm-Ende; Stamm ACTIVE, Reihe > 2 Sitzungen zu Ende | 27.10.2026: BGC, CNL, COHR, DCOM, EFOR, SGI, SUNE, TRAK (Stammzeile eines früheren Ticker-Inhabers); 95 × Stamm ACTIVE, Reihe zu Ende (u. a. DBRG, CRNX, WBS) |
| DQ-PR-1 | ERROR | Discover-Aktienindex und Aktienseiten sind deckungsgleich | – |
| DQ-PR-2 | ERROR | jeder ausgelieferte Pfad (Chartreihen, Supertrader-Kartenlinks) existiert | 4 Supertrader-Charts, 11 Kartenlinks |
| DQ-IX-1 | WARN | Indexmitglieder sind aktive, geeignete Titel; nicht zuordenbare Bestände werden genannt | TEL, DD, DOW, MRNA, COHR, P, ECHO INACTIVE; NRG, VLTO, SNDK, Q, BNY fehlen |
| DQ-TW-1 | WARN | der Technical-Screener (`technical/data`) stammt aus der aktuellen Materialisierung und liegt höchstens zwei Sitzungen zurück | Audit 26.10.2026: `technical-world.yml` lief nie automatisch |
| DQ-TW-2 | WARN | kein Tagesfeld des Technical-Katalogs ist in allen Zeilen leer | `aboveEma200`/`distEma200` vor dem ersten Lauf nach #927 |
| DQ-TW-3 | ERROR | Technical-Schluss = Schluss der Discover-Tagesreihe am selben Tag (eine Preiswahrheit) | 26.10.2026: 5.647/5.647 gleich |
| DQ-TW-4 | WARN | jeder materialisierte Titel steht im Technical-Screener oder ist in `meta.skipped` gezählt | sechs Vorzugsaktien (C-P-N, F-P-B/C/D, T-P-A/C) fielen still durch ein Dateimuster |
| DQ-SEC-1 | WARN | jedes veröffentlichte Geschäftsjahreslabel der SEC-Bundles (`quant/data/sec/consumer`) liegt höchstens ein Jahr neben dem Kalenderjahr seines Periodenendes | V9: WTBA FY 2107 für 2017, STX FY 2027 für das Jahr bis 2025-06-27, PRTH 43465/43830 |
| DQ-SEC-2 | WARN | keine veröffentlichte SEC-Zeile endet nach ihrem Einreichungsdatum (Fälligkeitsplan, erklärte Dividende, Deckblattdatum nach Annahme) | V9: ASLE Aktienzahl zum 2034-03-05 aus einem Filing von 2024, AXR 2033, PFIS 2028, AAL 2027 |
| DQ-SEC-3 | INFO | zählt je Emittent, was die Normalisierung abgelehnt hat: fy-Anker `IMPLAUSIBLE_FILING_FY` und Zukunftsperioden `FUTURE_PERIOD_END` (Bundle-Feld `quality`). INFO, weil die Ablehnung die richtige Behandlung ist; die Zahl macht Wiederkehr sichtbar | Nachbau 27.10.2026 (5.063 Bundles): IMPLAUSIBLE_FILING_FY 23 bei 19 Emittenten, FUTURE_PERIOD_END 1.084 bei 398 Emittenten; danach DQ-SEC-1 nur noch CAPS (Kalenderluecke, eigene Ursache), DQ-SEC-2 0 |
| DQ-SEC-4 | WARN | im letzten Geschäftsjahr ist der SEC-Jahresumsatz = Bruttogewinn + Herstellkosten (Abweichung ≤ 1 %); fängt Bruttowerte vor Eliminierungen oder Verbrauchsteuer und vertauschte Konzepte | Audit 08.12.2026: 142 von 3.078 Emittenten, u. a. TAP (Umsatz vor Verbrauchsteuer), SRL, DDS, DIN |
| DQ-SEC-5 | WARN | kein negativer SEC-Umsatz in Jahres- oder Quartalszeilen; meist ein Quartalswert mit Jahreskontext, aus dem das vierte Quartal abgeleitet wird | Audit 08.12.2026: 95 Zeilen, u. a. JAKK Q4/2025 −330 Mio. (Jahreswert 113,3 statt 570,7 Mio. aus einem 10-Q), CMTL, NSYS; Banken (WASH, UCB, WTFC) mit Zinsergebnis als Umsatz |
| DQ-TW-5 | WARN | jede Wochen-/Monatsspalte (`feld@1W`, `feld@1M`) ist belegt, sobald ein Bündel der Materialisierung die nötige `technical-mtf`-Version trägt; Felder, die noch kein Bündel liefern kann, stehen als „wartet“ in der Notiz (L7: 18 Spalten bis `technical-mtf-1.1.0`) | Absicherung für L7 (#1017): ohne die Regel blieben die neuen Spalten nach der Materialisierung unbemerkt leer |
| DQ-TW-6 | WARN | Titel mit veraltetem Kurs (`fresh = false`) haben in allen Ereignisspalten (`…Days`, Prüfräume) und Stichtagsspalten (`chg1d`, `newHigh52w`, `newHigh20d`/`newLow20d`, Volumen, Inside Bar, NR7, Kerzenmuster; je Tag/Woche/Monat) `null` | AP1, SCREENER_FRESHNESS.md: sonst meldet ein Ereignisfilter einen alten Kurs als aktuellen Treffer (Befund 28.10.2026: 82 Titel) |
| DQ-TW-7 | WARN | `technical/data` (Screener, Meta, Index) erfüllt den Datenvertrag `technical-screener-contract-1.*`: jede Spalte beschrieben, Typen, Wertebereiche, Enum-Werte aus dem Abfragekatalog, Prüfräume, Aktualität, Formationstupel, Zähler | AP2, docs/technical/DATA_CONTRACT.md; der Erzeuger schreibt bei einem Verstoß nicht |
| DQ-TW-8 | WARN | kein vollständiger Treffer einer Strategie-Vorlage, die den Abstand zum 52-Wochen-Tief prüft (`distLow52w`), beruht auf einem Lunten-Tief: tiefstes Tagestief der letzten 252 Bars unter der Hälfte von min(Eröffnung, Schluss) dieses Tages. Die Notiz zählt alle aktuellen Titel mit Lunten-Tief. Die Regel kennzeichnet nur, sie ändert keine Kurse und keine Vorlage | Owner-Auflage zu AP8 L3 (30.10.2026): unplausible Tagestiefs (MYND, AREB, DRCT, JL, MBRX, STFS) dürfen nicht ungekennzeichnet zu einem vollständigen Trend-Template führen. Befund 29.10.: 6 aktuelle Titel mit Lunten-Tief, keiner erfüllt mehr als 3 der 8 Kriterien von „Etablierter Aufwärtstrend“ |
| DQ-SF8-1 | ERROR | Supertrader-8-Research-Kandidaten (`supertrader/data/sf-candidates`): Stand höchstens zwei Sitzungen hinter der letzten abgeschlossenen, nicht danach | Vorbereitung V3; Daten gibt es erst nach Freigabe |
| DQ-SF8-2 | ERROR | jede Ansicht: `securityId` = `core/identity.js`, Scherbe = `shardKey`, je Methode kein Titel doppelt | ADR-001 |
| DQ-SF8-3 | ERROR | Stufe 4 gesperrt, keine Ansicht und keine Kurzzeile (`index.json`, `summary.top`) über der Obergrenze ihrer Methode (`SF8_CEILING`), Status in `summary` und `index` `LIVE_NOT_APPROVED` / `LOCKED_FOR_ALL_13` / Orders `NONE` | Vertrag 1.0.0 |
| DQ-SF8-4 | ERROR | unterhalb `MODELED_TRADE_PLAN` kein Plan und kein Orderparameter, geprüft per Allowlist der ganzen Ansicht: oberste Felder, `trend`, `sortKeys`, beschreibende Kennzahlen je Methode (`SF8_DESCRIPTIVE_FEATURES`, auch verschachtelt), Strukturmarken (`SF8_STRUCTURE_LEVELS`), Chartmarke nur als Strukturmarke der festgeschriebenen Art (`SF8_PIVOT_KINDS`); Zahlen nur in Zahlenfeldern, kein Preis in Texten, Lesarten, Kurzzeilen und Ablehnungsgründen; Statustexte wie `NOT_IN_SOURCE` erlaubt | Review SF8-R2 (BLOCKING); Owner-Entscheidung 28.10.2026: beschreibende Kennzahlen wie `closeVsGapLow` (C12) zulässig (die damalige Ausnahme für Turtle-`N`/`nPct` ist mit der zweiten Entscheidung vom 28.10. aufgehoben, s. u.), nie als Einstieg, Stop oder Order; viermal unabhängig nachgeprüft. Seit dem Chartstruktur-PR (#1056) zieht der Vertrag dem Erzeuger nach: keine Marke, die in ihrer Quelle der Orderpreis ist (C06/C07-Pivot, C13 swingLow/impulseHigh, C11 signalDayLow); unterhalb von MODELED keine C07-Korrekturtiefe, bei C06/C07/C13 kein 52-Wochen-Hoch und bei C06 nichts, woraus es sich zurückrechnen ließe (`pctBelowHigh52w`, `largestCorrection`, `vcpFootprint.depths`; `SF8_FEATURES_HIDDEN`, `SF8_SUBFIELDS_HIDDEN`, `SF8_TREND_HIDDEN`). Owner-Entscheidung 28.10.2026 (Rückrechenbarkeit mit den öffentlichen Tageskursen): auch keine Zeitfenster und Anker, die Einstieg oder Stop ergeben (C04/C05 `baseWeeks`, C06 `baseLengthSessions` und `vcpFootprint.baseSessions`, C07 `consolidationSessions`, C13 `impulseHighDate`, `adxAbove30Since`) und keine Volumen-Fingerabdrücke (C06 `vcpFootprint.lastContractionVolumeVs50d`, C07 `startVolumeVs50d`); zweite Owner-Entscheidung 28.10.: kein genauer Weinstein-Widerstand, keine Chartmarke `WEEKLY_RESISTANCE` und keine Überkopf-Distanz `overheadDistance` (C04/C05; über die Wochenhochs eindeutig auf den Widerstand rückführbar), kein Turtle-`N`/`nPct` (C01/C02) |
| DQ-SF8-5 | ERROR | Quarantäne (V4-D1) nur als Chart-Kandidat; kein FAIL veröffentlicht; keine Stufe über einer CAP-Grenze | 83 Quarantänefälle bleiben unverändert |
| DQ-SF8-6 | ERROR | Ergebnisverträge: Schema, genau die 13 Methoden, `index.json` Pflicht, alle Strategie- und Scherbendateien, Zählungen, Stand, jede Ansicht genau einmal in ihrer Scherbe und dort gleich, `index.json` je Ansicht genau eine gleiche Zeile, `summary.top` Teilmenge davon, kein `records/` | – |
| DQ-SF8-7 | ERROR | öffentliche Teile höchstens 16 MB, jede Datei höchstens 2 MB | Lauf 23.10.: 12,7 MB, größte Datei 1,25 MB |
| DQ-SF8-8 | ERROR | Schluss jeder Ansicht = veröffentlichter Schluss derselben Identität und Sitzung (`published-close.js`, ohne Toleranz) | V4, ADR-002 |

Die DQ-SF8-Regeln prüfen jede veröffentlichte Ansicht (Strategiedateien und Scherben) und den Aktivierungszustand der Registry (`activation.state`). Für eine vorbereitete (`PREPARED_DISABLED`) oder freigegebene, noch nicht gelaufene (`ACTIVATING`) Datenart ohne Daten bestehen sie mit 0 Prüfungen. Liegen Daten ohne Freigabe vor, ist die Freigabe ohne Daten erteilt oder ist ein Teil unlesbar, ist jede Regel rot. Der Tageslauf prüft sein Ergebnis vor dem Commit mit `node scripts/core/data-quality.mjs --only=sf8 --sf8-dir=<Ausgabe> --sf8-activated --strict`.

## Erster Lauf (03.10.2026, Repository-Stand)

```
PASS   DQ-ID-1 [0/25071]  DQ-ID-2 [0/7803]  DQ-ID-3 [0/7794]
ERROR  DQ-PX-1 [2/6484]   CPTAF, DMN: Kurs 0           → behoben im Publisher, wirksam beim nächsten Refresh
WARN   DQ-PX-2 [60/6484]  {"0":6418,"1":4,"2":2,"3":5,"4":2,"5+":53}
WARN   DQ-PX-3 [203/6484] davon viele Rundungsartefakte unter 1 $ → behoben, wirksam beim nächsten Refresh
PASS   DQ-PX-4 [0/5952]   DQ-PX-5 [0/5982]   DQ-PR-1 [0/5982]
ERROR  DQ-PR-2 [15/7323]  Supertrader-Pfade → behoben im Erzeuger, wirksam beim nächsten supertrader-signals-Lauf
WARN   DQ-IX-1 [7/628]
```

Die ERROR-Befunde sind im Code behoben. Sie verschwinden aus den Daten, sobald die jeweiligen Läufe neu erzeugt haben.
Deshalb prüft `core-ci.yml` auf PRs nur als Bericht und **streng nur im täglichen Lauf gegen `main`**.

## Reparatur DQ-PX-4 (Wochenreihe nach einem Split)

Ein Split landet am Morgen danach in der Tagesreihe, in der Wochenreihe erst beim nächsten Lauf von `long-series.yml`.
Deshalb läuft dienstags bis samstags um 04:20 UTC (nach dem Nachtlauf) der **Reparaturlauf**:

1. `node scripts/market/long-series-repair-plan.mjs` vergleicht die committeten Reihen (kein Abruf). Ohne Befund endet der Lauf ohne Speicherzugriff und ohne Commit.
2. Nur die genannten Titel werden aus der Historienablage neu gebaut (`publish-long-series.mjs --only`). Bei mehr als 40 Titeln baut er nichts und ist rot: das ist ein Systemfehler, kein Split-Nachzug.
3. Nachprüfung derselben Titel. Was dann noch abweicht, wird auf den Stand vor dem Lauf zurückgesetzt, nicht veröffentlicht, und macht den Lauf rot.

Von Hand: `long-series.yml` → *Run workflow* mit `mode = repair` (findet die Titel selbst) oder `only = AMTD,GP`.

## Neue Regel hinzufügen

1. Reine Funktion in `core/data-quality.js` (Eingabe: geladene Artefakte; Ausgabe über `result()`).
2. Laden der Eingaben in `scripts/core/data-quality.mjs`.
3. Test in `core/tests/data-quality.test.mjs`: der Fehler, für den die Regel geschrieben ist, und eine Gegenprobe.
4. Zeile in dieser Tabelle.

## PQ – Zustand der Produktartefakte

`core/product-quality.js` (Adapter `scripts/core/product-quality.mjs`, eingebunden in `scripts/core/data-quality.mjs`) meldet als WARN-Regeln, was früher als roter Test auf Live-Artefakten lief (Owner-Auftrag 10.11.2026, `docs/quality/TESTARTEN.md`): DQ-PQ-1 Aktienverzeichnis (Deckung, Kurse, Namen, Bewertungsgrund), DQ-PQ-2 Marktdaten-Statusbericht, DQ-PQ-3 Benchmark SPY in keiner Produkt-/Gate-Liste und Marktfähigkeit = Produktuniversum, DQ-PQ-4 Drift-Feld der Setup-Beobachtungen, DQ-PQ-5 SEC-Universum, DQ-PQ-6 Technical v3 (Methodenschlüssel, Engine- und Datenversionen), DQ-PQ-7 Doppelzeilen-Register (Serien vorhanden), DQ-PQ-8 Suchdatei (Pflichttitel gemeinsam auffindbar), DQ-PQ-9 Total-Return-Messung (Urteil passt zur Evidenz). Die Regeln bestehen und fallen mit eigener Eingabe in `core/tests/product-quality.test.mjs`; sie blockieren keinen Code-PR.

## E8 – Datenqualität je Aktie

`scripts/core/data-quality.mjs` ergänzt sechs ausschließlich meldende WARN-Regeln
(DQ-E8-1 bis DQ-E8-6): Tagesbewegung strikt über ±50 % ohne Splitbeleg,
Logo fehlt bei Marktkapitalisierung strikt über 10 Mrd. USD, fehlender oder
Ticker-identischer Firmenname, Analysten-Einstufung älter als 45 Kalendertage,
Musterdepot-Position ohne veröffentlichten Schluss zur letzten abgeschlossenen
Sitzung und offene Supertrader-Position ohne positiven endlichen Stopp.
Die Regeln ändern keine Scores, Modelle, Positionen oder PR-Sperren.

Quellen: Discover-US-Index und Aktienpayloads (`marketCap.value` in USD),
`discover/logos/index.json`; bei fehlender Marktkapitalisierung im Payload
der bereits berechnete USD-Wert aus `factor-evidence-v1/*.json.gz#securities`
(nur mit passender securityId, ohne neue Berechnung). Tagesreihen und Splitbelege aus
`discover-series-long/*.json#corporateActions.splits` (Anbieter-splitFactor,
inklusive im Publisher angewandter Ergänzungen). Die Split-Erkennung nutzt
`return-series.js#splitFactors`; es entsteht keine neue Preisbereinigung.
Die Regel prüft benachbarte veröffentlichte Tagesschlüsse im vorhandenen
Einjahresfenster. Splitbelege am Sprungtag unterdrücken die Verdachtsmeldung.
Analysten: neue Scherben `dashboard/data/analysts/shards` haben Vorrang,
sonst `analyst_ratings.json#symbols`; maßgeblich ist `asOf` bzw. neueste
`trend_history.period`, nie das Abrufdatum. Keine Analystenabdeckung wird
nicht als veraltete Einstufung gezählt; vorhandene Einstufung ohne Datum
wird als Hinweis gemeldet. Depotquellen sind `model-depots-v1.json#depots`
und `supertrader/data/portfolio.json#strategies` (nur `positions`). Kurse werden
über `published-close.js#lastPoint` gelesen, alte Fallback-Kurse gelten nicht
als aktuell. Null geprüfte Datensätze und fehlende Quellen bedeuten keine
Entwarnung; `missingEquityArtifacts` nennt nicht ladbare Quellen.

### Veröffentlichung durch Strang A

Seit dem E8-Nachlauf (08.11.2026) erzeugt `pipeline-daily.yml`, Teil `datenqualitaet`, den Bericht täglich (Di–Sa 07:13 UTC, nach dem nächtlichen Kurslauf; auch per Dispatch `teil=datenqualitaet`). Er geht nur in den Datenzweig `data/live` (`core/registry/data-branch.json`, `BRANCH_ONLY`); Pages legt ihn beim Bau unter `/status/data-quality.json` ab. Nach `main` wird nichts committet (rund 560 KB je Bericht). Der Takt kommt vom Cloudflare-Wecker (`core/registry/schedule.json`, Eintrag `pipeline-daily-datenqualitaet`); der erste Lauf war am 09.11.2026 (Run 42585534846, 562 KB), seitdem ist die Datenart `releaseOnly` (`domains.json`) und ohne `pendingFirstRun` (`data-branch.json`). Der vorige Bericht im Datenzweig ist der Vortag:

```bash
node scripts/core/data-quality.mjs --out=status/data-quality.json --previous=VORTAG.json
```

Läuft der Bericht am selben UTC-Tag erneut, ist der vorige Bericht von heute. Dann gilt dessen `trendBasis`, die schlanke Vortagsbasis aus `id`, `checked` und `failed` der E8-Regeln. Jeder Bericht trägt sie weiter (`core/equity-quality.js#withTrend`). ERROR-Regeln blockieren die Veröffentlichung nicht.

`--previous` ist optional. `delta` ist nur bei einem Bericht vom unmittelbar
vorherigen UTC-Kalendertag und positiver Prüfmenge beider Tage eine Zahl;
sonst `null`. Gezählt werden Befunde (eine Aktie kann mehrere haben).
Jede E8-Regel enthält vollständige strukturierte `findings` und maximal
25 Textbeispiele in `samples`, damit Einzeldiagnosen nie durch Sampling fehlen.

`/status/` liest ausschließlich den fertig erzeugten Bericht unter
`/status/data-quality.json`; sie führt die neuen Regeln nicht im Browser aus.
Dieser Pfad ist der Übergabevertrag für A, kein von Hand angelegtes Artefakt.
Fehlt der Bericht, steht dort „nicht verfügbar“. Ältere Berichte tragen ihr
Datum; ihr Trend wird nicht als heutiger Vergleich ausgegeben. Die Links
führen nach `/status/#/TICKER` und zeigen die gespeicherten Befunde.
`node scripts/core/diagnose.mjs TICKER` prüft dieselben Regeln direkt auf den
vorhandenen Artefakten (auch mit `--site`), unabhängig von der Veröffentlichung.
