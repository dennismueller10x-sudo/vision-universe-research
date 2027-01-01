# Quant: Abschlussübergabe an die zentrale Entwicklung (Version 1.0.0, Stand 02.11.2026)

> **Einstieg Quant.** Aktuelle Arbeitsregeln: [CLAUDE.md](../../CLAUDE.md); datierte Entscheidungen: [Neustart-Plan](../PLAN_NEUSTART_2026-11.md). Bei Widersprüchen zu historischen Abschnitten gelten diese Quellen. Weitere Seiten sind Fachbelege, keine parallelen Einstiege. [Landkarte](../README.md).


Diese Übergabe beschließt den produktspezifischen Quant-Chat. Ab jetzt steuert ein zentraler Claude-Code-Chat die Entwicklung aller Produktwelten.
- Sie ist ohne Chatverlauf verständlich.
- Die maschinenlesbare Fassung steht in [`quant-handover.json`](quant-handover.json).
- Der Einstieg für alle Welten bleibt [`docs/VISION_UNIVERSE_ARCHITECTURE.md`](../VISION_UNIVERSE_ARCHITECTURE.md), die Arbeitsregeln stehen in [`CLAUDE.md`](../../CLAUDE.md).

**Organisation ab 02.11.2026 (Owner-Entscheidung):**
- Die produktbezogenen Claude-Code-Chats werden aufgelöst.
- Strategie, Planung und alle Produktentscheidungen laufen in **einem zentralen ChatGPT-Chat**.
- Die Umsetzung für alle Produktwelten übernimmt **ein zentraler Claude-Code-Chat**. Er übernimmt die offenen Quant-Arbeitspakete H1–H7 (Abschnitt H) zusammen mit den Aufgaben der anderen Welten.
- Der bisherige Quant-Chat ist mit dieser Übergabe abgeschlossen. Die Freigaberegeln des Owners gelten unverändert.

**Letzte Merges des Quant-Chats (02.11.2026):**

| PR | Inhalt | Merge-Commit |
|---|---|---|
| #1239 | Discover NL5 | `08edec9e59` |
| #1237 | Shell-QA wartet auf eingefahrenes Menü, 44 px unverändert | `cc95376185` |
| #1238 | Hex-Passphrase für neue Archive | `aa0f10ae98` |
| #1243 | diese Abschlussübergabe | siehe Merge-Commit von #1243 |

#1224 ist geschlossen, ersetzt durch #1219.

**Verifikation von `main` @ `aa0f10ae98`** (volle Suiten lokal):

| Suite | Ergebnis |
|---|---|
| Quant | 3857/0 |
| Core | 308/0 |
| Discover/Screener/Supertrader | 1578/0 |
| Technical | 61/0 |
| Python | OK |
| Testisolation | sauber |

**Zustandskennzeichen in diesem Dokument:**
- **ERLEDIGT:** auf `main` und wirksam.
- **DEAKTIVIERT:** implementiert, aber ausgeschaltet.
- **BLOCKIERT:** wartet auf Daten oder eine Owner-Entscheidung.
- **LANGFRISTIG:** spätere Weiterentwicklung.

**Prozessregeln des Owners (gelten weiter):**
- Gemergt wird nur, was ausdrücklich freigegeben ist. Technische Dringlichkeit erweitert den Scope nicht.
- Keine neue Quant-Grundlagenforschung und keine Alpha-Suche.
- Keine Änderung an Zertifizierungsgates.
- Keine neuen kostenpflichtigen Anbieter.
- Keine öffentliche Aktivierung ohne eigene Freigabe.

---

## A. Produktstand

### A1. Live auf research.visionuniverse.de (ERLEDIGT)

Quant ist eine Single-Page-App: `quant/index.html`, Routen in `quant/app/app.js`, Daten über `quant/api/product-services.js` aus `quant/data/product/*`.

| Route | Inhalt | Daten |
|---|---|---|
| `#/` und `#/radar` | Quant Radar: Ereignisse wie Trend, Momentum, Faktorwechsel und Setups | `radar-v1.json.gz`, `radar-home-v1`, `radar-ticker-v1/`, `market-regime-v1.json` |
| `#/screener`, `#/screener/profi` | Faktor-Screener | `factor-evidence-v1/screening.json.gz`, `universe-list-v1.json.gz`, `quant/data/market/factors/` |
| `#/strategien[/<id>]` | Strategieprofile („Wer passt heute?“) | `strategy-index-v1.json.gz` |
| `#/aktien`, `#/aktie/<T>` | Aktienseite: Faktoren, Technical, Setup-Karte, Muster, Chart, Evidenz | `factor-evidence-v1/`, `technical-signals-v1/`, `pattern-match-v1/`, `discover-series[-long]` |
| `#/aktie/<T>/zahlen` | Fundamentaldaten (SEC) | `quant/data/sec/*` |
| `#/backtest[/<id>]` | Backtest-Stand je Art. „Historischer Backtest noch nicht freigegeben“, **ohne Ergebniszahl**, solange nicht zertifiziert | `signal-backtest-v1.json`, `setup-backtest-v1.json`, `backtest-readiness-v2.json`, `backtest-certification-v1.json` |
| `#/methodik`, Evidenzseiten | Methodik und Nachweisstand | `evidence-status-v1.json`, `capabilities-summary-v1.json` |
| `#/vergleich`, `#/chartlagen` | Vergleich, Chartlagen | wie Aktienseite |

**Anzeigeregeln:**
- `quant/engines/display-policy.js` und `quant/config/development-preview.json` (Owner-Entscheidung 13.09.2026) erlauben die öffentliche Anzeige der Tiingo-Kurse des Produktuniversums.
- Die gesamte Quant-Oberfläche ist byte-gesperrt: Basis `docs/quant-recovery/v51/ui-protection.json`, Revisionen in `docs/quality/ui-protection-revisions.json` (PR #1236).
  Seit 11.11.2026 (Owner) gilt die Sperre nur noch für zahlenerzeugende Dateien; entsperrt (Revisionen `kind: "unlock"` in `docs/quality/ui-protection-revisions/quant-darstellung-frei-*.json`) sind `quant/app/{app,stock,chartbild}.css`, `quant/ui/{quant,technical-chart}.css`, `quant/index.html`, `quant/app/ui.js`, `quant/ui/legacy-redirect.js`. `view-model.js`, `page-*.js`, `pages.js`, `app.js`, `shell.js`, Chart-Module und Tests bleiben gesperrt, weil sie sortieren, Anteile bilden oder Daten laden.

### A2. Implementiert, aber nicht aktiviert (DEAKTIVIERT)

| Funktion | Ort | Schalter |
|---|---|---|
| **Interne Backtest-Vorschau** mit 21 vorgerechneten Auswahlen | Seite `/konto/admin/backtests/`, Worker `workers/vu-account/src/backtests.mjs`, Bundle `workers/vu-account/data/backtest-review-bundle.json` | `VU_BACKTEST_REVIEW_ENABLED = "false"` (`wrangler.toml`), Rolle `backtest_reviewer` nicht vergeben. Aktivierung: PR #1227 |
| Research-Adapter (Runner-Ergebnisse in Produktdiensten) | `quant/api/backtest-research-adapter.js` | `DISABLED`, solange nicht `options.enabled` |
| Vorschau-Dienst (Node) | `quant/api/backtest-preview-service.cjs` | standardmäßig `DISABLED` |
| Backtest-Ergebniszahlen auf `#/backtest` | Zertifizierungsartefakt | `productionApproved=false`, `CERTIFIED_KINDS=[]` |

### A3. Sechs Backtest-Arten und sieben Zusatzmethoden

Quelle: `quant/engines/backtest-kinds.cjs`, `scripts/quant/research/backtest-runner.cjs` (`METHOD_FIT`).

**Zertifizierung neu gefasst (Owner-Lesart 13.11.2026):** „Zertifiziert“ heißt methodisch geprüft – nachvollziehbar rückwärts gerechnet und die für die Art zulässigen Robustheitsprüfungen bestanden (`quant/methodology/backtest-method-certification-v1.json`, Status je Art in `backtest-research-v1.json` → `certification`), nicht profitabel; der bisherige Prüfstand `backtest-certification-v1.json` bleibt unverändert als „Vorwärts-Nachweis“ und liefert harte Gates und Offenlegungen. Stand 13.11.: 5 von 6 Arten zertifiziert, Setup eingeschränkt (Rekonstruktion ist kein Beleg auf späteren Testfenstern).

**Quant-Profilwert (Forschung, 13.11.2026):** Rückwärtsprüfung eines Gesamtwerts je Aktie, bevor er ins Produkt kommt. Methode: gleichgewichteter Mittelwert der sechs Faktor-Perzentile des V10-PIT-Panels (Faktor `PROFILE_MEAN` im Runner), nur bei mindestens 4 belegten Faktoren; Analysten-Schätzungen fehlen mangels PIT-Quelle. Geprüft wird, ob das oberste Fünftel nach 13 Wochen vor dem untersten lag (Fünftel-Mittel, Anteil der Rangtage), mit Marktlage sowie Walk-Forward und späteren Testfenstern auf einer Stichprobe von 250 Titeln (Fälle `matrix-profile-mean`, `matrix-profile-mean-sample`). Ohne belegten Vorteil wird der Wert nicht prominent gezeigt.

**Faktoren, eingefrorener Kurs (13.11.2026, Befund b4):** Ein Titel mit exakt null Schwankung über ein Jahr verliert seine Kursbausteine (Momentum und Risk nicht verfügbar, Lückengrund `STALE_PRICE_SERIES_ZERO_VOLATILITY`) statt Risk 97,6; betroffen 51 Titel.
**Ampel vergleicht (Steuerung 13.11.2026):** „Hat sich bewährt“ heißt besser als der Vergleich und besteht die Robustheitsprüfung der Methode; Vergleich ist bei Ereignis-Arten der mittlere Vorsprung je Fall gegen den S&P 500 (Kursrendite), bei Depots das Ergebnis gegen den S&P 500 im selben Zeitraum (Regel-Ledger: gegen Kaufen und Halten derselben Aktie), bei Faktor-Ranglisten das oberste gegen das unterste Fünftel; ohne geschlagenen Vergleich „hat versagt“, gegen Bargeld keine Einordnung; wer den Vergleich nur auf heute noch notierten, nachträglich gewählten Titeln ohne delistete Titel schlägt, ist höchstens „eingeschränkt geprüft“ (`build-backtest-research.cjs#comparison`, `#combine`).

**SEC-Export, abgeleitete TTM-Zeilen (13.11.2026, Befund b6):** Meldet ein Emittent keinen Rohertrag oder keine Gesamtschulden als eigene Zeile, bildet `consumer._ttm` sie nach den Formeln aus `derived.py` (Umsatz − Umsatzkosten desselben Fensters; lang- plus kurzfristige Schulden desselben Stichtags) mit Veröffentlichungsdatum; dadurch bekommen u. a. AMZN, GOOGL, META, WMT und PG „Verdient gut“ und 1.098 Firmen eine Nettoverschuldung.

**Bilanzsumme passend zum TTM-Fenster (16.11.2026, Befund b3):** Rohertrag, Ergebnis, Vorsteuerergebnis, operativer Cashflow und Accruals der letzten vier Quartale teilen durch den Durchschnitt der Bilanzsumme am Anfang und am Ende desselben Fensters (Jahres- und Quartalsstichtage, Ende ±10, Anfang ±20 Tage; nur das Ende, wenn der Anfang fehlt; ohne Stichtag am Fensterende wie bisher die zwei jüngsten Geschäftsjahre, `fundamental-inputs.js#ttmAverageAssets`, Feld `averageAssetsBasis`); gemessen auf den SEC-Daten vom 16.11.: 3.878 Titel rechnen im Fenster, Quality ändert sich im Median um 0,17 und Profitability um 0,61 Punkte, je 11 Titel um 10 oder mehr (z. B. AMZN Profitability 58,9 → 55,6, GOOGL 79,9 → 76,2; AAPL unverändert, weil das Geschäftsjahr am TTM-Ende schließt).

**Nettoverschuldung mit kurzfristigen Wertpapieren (16.11.2026, Befund c):** Die Nettoverschuldung zieht kurzfristige Wertpapiere ab, wenn der Emittent sie für denselben Stichtag meldet (Methodik `netDebtToAssets`: Schulden − Bargeld − kurzfristige Wertpapiere; Registry 1.8.0 mit `DebtSecuritiesCurrent` als viertem Konzept, belegt am NVDA-10-Q vom 26.07.2026 und in den SEC-Frames für 10 weitere Emittenten); im TTM-Block entsteht sie nur noch aus Beständen desselben Stichtags, und eine veraltete gemeldete Gesamtschuldenzeile weicht der jüngeren Summe der Teile (MSFT meldete sie zuletzt 2015). Stichprobe aus echten companyfacts: NVDA 10,9 → −23,2 Mrd. $, GOOGL 69,8 → −139,0, META 72,4 → 1,2, INTC 28,3 → −3,9; ORCL verliert den Wert, weil Schulden (Mai) und Bargeld (August) verschiedene Stichtage tragen.

**Nettokredite der Banken, Registry 1.11.0 (07.12.2026):** `loans_and_leases_net` kennt zusätzlich `FinancingReceivableExcludingAccruedInterestAfterAllowanceForCreditLoss` (Ausweis nach CECL seit 2020, Priorität 20) und `LoansReceivableNet` (30), je nach dem bisherigen Konzept. Gemessen an 298 Banken mit Einlagen (SEC companyfacts): Kredite im letzten Geschäftsjahr 9 → 207; JPMorgan hatte nach 2015 keinen Wert. Bestehende Werte bleiben, bei 7 Bank-Jahren gilt der spätere korrigierte Ausweis (Abweichung bis 5 %). Gelesen nur von der Fundamental-Kennzahl „Kredite zu Einlagen“, kein Quant-Score.

**Bruttogewinn für IFRS-Einreicher, Registry 1.10.0 (06.12.2026):** `gross_profit` kennt zusätzlich `ifrs-full:GrossProfit`, `cost_of_revenue` zusätzlich `ifrs-full:CostOfSales` (je nach den US-GAAP-Konzepten). Anlass: 2.299 von 5.167 Emittenten ohne Bruttogewinn. Davon 969 Banken, Versicherer, Immobilienwerte und Vermögensverwalter (die Größe gibt es dort nicht), 390 Öl/Gas/Bergbau, Versorger, Transport/Telekom (kaum Umsatzkosten ausgewiesen) und 890 übrige. Stichprobe 160 der übrigen (SEC companyfacts): rund 60 % melden kein passendes Feld (Biotech ohne Umsatz, nur Gesamtkosten), rund ein Fünftel meldet nach IFRS. Vorher/Nachher in der Stichprobe: 2 → 37 mit Bruttogewinn, hochgerechnet knapp 200 Emittenten; Gegenprobe Stellantis 2023: 38,1 Mrd. € bei 189,5 Mrd. € Umsatz. Nicht aufgenommen: `CostOfGoodsAndServiceExcludingDepreciationDepletionAndAmortization` (ohne Abschreibungen, nicht vergleichbar) und `CostsAndExpenses` (Gesamtkosten). Für Branchen ohne Bruttogewinn braucht eine Auswahl eine Ersatzgröße; geprüft in [PROTOKOLL §4z](../research/backtest2/PROTOKOLL.md) (Eigenkapitalrendite, Abdeckung 91 % statt 57 %). Die Werte erscheinen mit dem nächsten SEC-Lauf.

**Schuldenkonzepte, Registry 1.9.0 (03.12.2026):** `long_term_debt` und `short_term_debt` kennen zusätzlich Wandelanleihen, Notes, Darlehen, besicherte/unbesicherte Schulden, Kreditlinien und Commercial Paper (je nur die eine Seite, kein Leasing). Gemessen an 2.149 Produkttiteln ohne `total_debt` (SEC companyfacts, letzter Jahresstichtag): 51 → 235 mit Gesamtschulden, darunter Cloudflare (3,27 Mrd. $ zum 31.12.2025), Datadog, Okta. Damit bekommen diese Firmen Unternehmenswert, EV/Umsatz, EV/EBITDA, Nettoverschuldung und den Quality-Baustein Nettoschulden; **Owner 05.12.2026 (Methodik fundamentals-debt-v1.1.0, Formel 1.4.0):** Meldet ein Emittent nur eine Seite und hat die andere überhaupt kein Konzept, zählt sie als 0 (Marke `ONE_SIDE_REPORTED`); das betrifft bis zu 593 (nur langfristig, z. B. Snowflake, CrowdStrike, Zscaler, Palo Alto) und 294 (nur kurzfristig) der gemessenen Titel. Zusammen: 51 → bis zu 1.122 von 2.149 mit Gesamtschulden. Ohne jeden Schuldenposten (1.027, z. B. Palantir, MongoDB) bleibt `total_debt` leer, keine 0. Quant: der Baustein Nettoschulden (Quality 20 %) wird für diese Firmen erstmals berechnet; ihre Quality-Werte verschieben sich mit dem nächsten SEC-Lauf.

**EBITDA ohne operatives Ergebnis (05.12.2026, Formel 1.5.0, Logik 1.17.0):** Viele große Emittenten weisen keine Zeile „operatives Ergebnis“ aus, nur das Ergebnis vor Steuern (u. a. Eli Lilly, J&J, Merck, IBM, Chevron, Deere, Bristol-Myers, Schlumberger, Johnson Controls). Dann gilt EBIT = Ergebnis vor Steuern + Zinsaufwand (kein Zinsaufwand-Konzept = 0) und EBITDA = EBIT + Abschreibungen, Marke `EBIT_FROM_PRETAX` (Jahr, Quartal und TTM). Gemessen an 296 Titeln mit ≥ 50 Mio $ Umsatz ohne operative Marge: 195 ohne operatives Ergebnis im letzten 10-K, davon 145 mit neuem EBITDA. Damit bekommen sie EV/EBITDA, Nettoverschuldung/EBITDA und den Quant-Baustein EBITDA-Rendite (Value). Die operative Marge bleibt leer: sie wird nicht aus dem Vorsteuerergebnis erfunden. **Nicht für Banken und Versicherer (Formel 1.5.1, Logik 1.18.0):** Dort ist der Zinsaufwand Kosten des Kerngeschäfts (Einlagen, Policen), ein EBIT „vor Zinsen“ wäre kein operatives Ergebnis und EV/EBITDA ist nicht definiert; die Factbook kennt dafür die Registry-Branche (`BANK`, `INSURER`; REITs rechnen weiter). Gemessen am Datenstand 05.12.: 337 Banken und Versicherer (u. a. JPM, BAC, AIG, ALL) hatten mit 1.5.0 ein EBITDA bekommen und verlieren es wieder (Stand vor 1.5.0). **Ebenso nicht für Kreditgeber, Broker-Händler und Investmentgesellschaften (Formel 1.5.2, Logik 1.19.0):** SIC 6199, 6211 und 6726 (`INTEREST_OPERATING_SIC` in `derived.py`; die Factbook kennt dafür den SIC-Code). Vorher/Nachher am Datenstand 05.12.: sechs Titel verlieren ihr EBITDA aus dem Vorsteuerergebnis (LDI, WD, VEL, CPSS, DAVE, SF). Die BDCs (ARCC, MAIN, FSK, OBDC u. a.) melden keinen SIC-Code und hatten nie ein EBITDA, sie ändern sich nicht. Vermögensverwalter (6282, z. B. APO, CG), Makler (6200) und REITs behalten es, weil der Zinsaufwand dort Finanzierung ist.

**quant-v2.4.0, Margen-Einbruch statt Margen-Schwankung (16.11.2026, Steuerung nach Owner-Frage NVDA):** Quality misst die Marge nur noch auf Einbrüche (`operatingMarginDrawdown`: größter Rückgang der Jahresmarge vom früheren Hoch, Margen auf ±100 % gekappt, bei negativer Median-Marge zählt deren Abstand zur Null); das alte Maß hat steigende Margen bestraft, das ist fachlich falsch, egal was eine Rückwärtsprüfung zeigt, die Verschiebungen sind deshalb gewollt (Quality Spearman 0,959, 125 Titel ≥ 10 Punkte; NVDA 45,3 → 48,1, MSFT 62,9 → 67,0, INTC 49,0 → 43,8). Nicht rückwärts geprüft, weil das archivierte V10-Panel keine Jahresmargen trägt; die Ersatzprüfung (Quality ohne Margenkomponente gegen mit alter) folgt im Wochenlauf. Die Wachstumsbereinigung der Periodenabgrenzung wurde gemessen und verworfen (Umsatzwachstum erklärt sie im Querschnitt nicht, Steigung ≈ 0); NVDAs niedriger Quality-Wert kommt vor allem aus der echten Lücke zwischen Gewinn und Zahlungsfluss (Forderungen +35 Mrd. $ in zwölf Monaten).

**Ersatzprüfung quant-v2.4.0 (a) (16.11.2026, Forschung, nicht zertifiziert; Wochenlauf 43915222615, `scripts/quant/research/quality-margin-substitute.cjs`):** Auf dem V10-Panel (185 Monatsstichtage 2010–2025, im Median 1.652 Titel, Kursrendite ohne Kosten) trennt Quality das obere vom unteren Fünftel weder mit noch ohne die alte Margenstabilität (Q5−Q1 über 12 Monate −1,6 % bzw. −1,4 %, beide nicht signifikant; Differenz −0,2 %, t −0,2). Die Rangkorrelation über alle Titel steigt mit der Margenkomponente dagegen deutlich (12 Monate IC 0,033 gegen 0,007, Differenz t 2,95; 3 Monate 0,024 gegen 0,007, t 3,9). Margeninformation trägt also etwas über die ganze Breite, nicht an den Rändern. Geprüft ist die alte Komponente, nicht die neue (Margeneinbruch); die bleibt nicht rückwärts geprüft.

**Faktordeckung und Universums-Bereinigung (17.11.2026, Steuerung):**
- **Befund und Tests:** Seit dem 06.11. liefert Tiingo für 234 Titel keine Kurse mehr. 222 davon sind im Wertpapierstamm längst INACTIVE, der Rest sind beendete Übernahmen. Die Faktordatei führt sie zu Recht nicht mehr (5.935 von 6.309 = 94,1 %). Die Tests prüfen seitdem den Vertrag (factorReady = Titel mit Faktorzeile) mit einer harten Untergrenze von 90 %; die 97 % meldet der Alarm DQ-PQ-10 (#2052).
- **Bereinigung zurückgenommen:** Die Bereinigung (#2054: `apply-ended-listings.mjs`, Register `listing-ended-evidence.json`, Freigabeliste `eligibility-cleanup-2026-11-17`, 6.309 → 6.013) wurde am selben Tag zurückgenommen (#2055, Entscheidung A). Ihre Umfangsfolge löschte lange Wochenreihen, auf die eingefrorene Forschung verweist: die V10-Population, die Elliott-Registry M11-P6 und die Backtest-Tests mit AACT als Beispiel. Die Hygieneprüfung verbietet lange Reihen außerhalb des Umfangs (Tiingo-Weitergabe); einzeln zurückholen ging deshalb nicht.
- **Lücke im UF-Vertrag:** Er prüft, dass jede am Produktumfang geprüfte Datenart im selben Lauf nachzieht. Er prüft nicht, ob eingefrorene Forschung eine Reihe referenziert, die die Umfangsfolge löscht.
- **Vorschlag:** Die Forschungsstände legen ihre Reihen-IDs in einem Register ab. `publish-long-series.mjs --prune-only` und das Eignungs-Gate brechen ab, wenn eine zu löschende Reihe darin steht.
- **Offen (Teil B):** Die Forschung liest private Kopien (R2) statt Repo-Reihen; danach die Bereinigung erneut, mit neu gebundener Freigabeliste. Erst dann steigt die Faktordeckung wieder über 97 %.
- **Offen:** Die `product-services`-Tests sollen gegen Fixtures laufen statt gegen den Live-Datenstand. Die Live-Prüfung bleibt im Materialize-Vertrag und im Produktionscheck. Am 17.11. hielten sie dreimal Code-PRs anderer Produkte fest.
- **Erweiterung per Positivliste und Repo-Pfade (17.11.2026, #2070–#2072):** Der Eignungslauf hängt mit Eingang `erweiterung` nur die freigegebenen Titel an (AZR, FGC, IRLA, SRTM; Gate-Feld `membersAdded`, Mitgliedschaft 7.807, Produktuniversum 6.314). Lehre: Erzeuger schreiben ihre Eingangspfade als Metadaten (`eligibility.nonDestructive.universeFile`, `reconciliation.baselineFile`). Ein Runner-Pfad dort machte verify-company-master, SM60 und SM62 rot. Deshalb liest jeder Lauf aus dem Repo-Pfad (Datei vorher dorthin kopieren), nie aus `$RUNNER_TEMP`; der Wochenlauf korrigiert reine Metadaten mit `metadaten_korrektur`. Ein Bot-Commit auf einem PR-Zweig löst keine PR-Prüfungen aus; die CI startet erst der nächste eigene Commit.
- **Tickernachfolge und Börsenwechsel TCBI → TXCP (18.11.2026):** Texas Capital (CIK 0001077428) wechselte am 08.10. von der Nasdaq an die Texas Stock Exchange und heißt seit 09.11. TXCP. Tiingo führt die alte Reihe rückwirkend als `TXCP,NASDAQ,2003-08-14..2026-11-10` und eine Folgezeile ab 11.11. **ohne Börse**. Ohne Eingriff wären beide Zeilen REVIEW gewesen, und nach staleDays 30 wäre TXCP ganz herausgefallen. `TXSE` ist jetzt regulärer US-Platz (`US_PRIMARY_EXCHANGES`, `Base.US_EXCHANGES`). Das neue Register `quant/config/security-master-exchange-transfer.json` ordnet genau dieser Folgezeile die belegte Börse zu und löst die Altzeile ab (`exchange_transfer.dropped_row`, Flag `PROVIDER_EXCHANGE_TRANSFER_RESOLVED`). Pflicht sind gleiche CIK, 8-A12B an der neuen Börse und eine zitierte Meldung, alles vor dem Ereignis eingereicht; der Test ist XT1–XT8. Die EDVA-Regel des Doppelzeilen-Registers bleibt eng (Börsenwechsel ausgeschlossen). Vorher/Nachher auf der Tiingo-Liste vom 18.11.: im Arbeitsstamm zwei TXCP-Zeilen (REVIEW) → eine Zeile `tiingo:TXSE:TXCP:2026-11-11` (ADDED); sonst keine Zeile anders, mit `--exchange-transfer none` byte-gleich mit main. Ins Universum geht TXCP nach Steuerung Weg 1: TCBI bleibt als Stummel, weil ref_TCBI die einzige Quelle der Kurse bis 06.11. ist, die das Nachfolgemodul liest. TXCP wird mit `erweiterung=TXCP` und der Freigabe `eligibility-expansion-2026-11-18-txcp.json` angehängt. Probelauf: Stamm-Gate COMMIT, Eignungs-Gate COMMIT (6.314 → 6.315), Umfangsfolge entfernt 0 Reihen. Ersetzt wird TCBI erst, wenn die Reihe gesichert ist (Teil B). Der erste echte Lauf (44222296403) committete Eignung und Universum. Die Umfangsfolge brach aber in verify-company-master ab (7.807 statt 7.808): Im Company Master fehlte TXSE in `PRIMARY_EXCHANGES`, ohne MIC gibt es kein Primärlisting und ohne Primärlisting keine Scherbe. Nachgetragen ist der Operating MIC `TXSE` (txse.com), XT1 prüft jetzt, dass der Company Master jeden regulären US-Platz des Stamms kennt. Den Halbstand auf main (sieben rote Daten-Tests) haben die Erzeuger auf dem PR-Zweig behoben: die Umfangsfolge (Lauf 44224291775, 38 Dateien, nichts gelöscht) und die Materialisierung (Lauf 44225396551, `force`, für Faktorevidenz und Survivorship-Inventar). Lehre: Bricht die Umfangsfolge eines Eignungslaufs ab, ist main halb. Der Fix-PR bringt dann die Folgeartefakte über ihre Erzeuger auf dem Zweig mit, nie von Hand.
- **TCBIO bleibt getrennte Klasse (Steuerung 05.12.2026):** TCBIO ist der 5,75-%-Series-B-Vorzug von Texas Capital (CIK 0001077428). Seit dem Börsenwechsel handelt er an der TXSE als TXCP-PB (8-K 0001077428-26-000061: „TXCP PRB“). Tiingo liefert die Kurse weiter unter TCBIO, mit dem veralteten Label NASDAQ. Entscheidung nach der Regel „Rangliste nur über Stammaktien“: Er ist richtig als PREFERRED/SEPARATE_CLASS eingestuft und bleibt im Produktumfang, außerhalb der Ranglisten. Am 17./21.11. ging er als MASTER_INACTIVE (Anbieterlücke) heraus, am 04.12. kam er mit Eignungslauf 47289435382 zurück. Company Intelligence zählt das als belegten Zuwachs (RUNBOOK, „Belegter Zuwachs“).
- **Börsenregister (21.11.2026):** Ein US-Handelsplatz steht nur noch in `core/exchanges.js`, mit den Merkmalen regulär, Operating MIC, Börsenfamilie samt SEC-Schreibweise und OTC. Stamm (`US_PRIMARY_EXCHANGES`, `sameVenue`), Company Master (`PRIMARY_EXCHANGES`), Klassifikation (`US_EXCHANGES`, `OTC_EXCHANGES`), Frische (`US_VENUES`), Expansion (`FAMILY_PROVIDER`, `FAMILY_SEC`) und Freigabeliste (`EXCHANGE_FAMILY`, `LISTED`) leiten ihre Sicht daraus ab. Ein neuer Platz wie TXSE ist damit eine Zeile statt sieben. Vorher/Nachher auf main 94a56e9: Eignung (0 Entscheidungen), Produktuniversum, Abgleich und Company Master sind byte-gleich bis auf Zeitstempel. Auf heutigen Daten ändert sich nur die Freigabeliste: TXSE gegen TXSE bestätigt jetzt (TXCP), vorher Widerspruch. Erstmals bekannt sind CBOE und die Nasdaq-Segmente mit MIC, das Land US für alle OTC-Plätze und IEX als SEC-Familie. Der Vertragstest EX verbietet neue Börsentabellen; bestehende Ausnahmen (Nasdaq-Trader-Kürzel, Europa-MIC-Ausschlüsse, eingefrorene Forschung, Python, Namensschicht) sind mit Grund benannt.
- **Rangliste nur über Stammaktien (22.11.2026, Steuerung):** Das Produktuniversum behält getrennte Klassen (Vorzug, SPAC, Trust, REIT-Klasse) und Verdachtsfälle. Ranglisten (Screener) und Perzentile (Faktorevidenz) rechnen aber nur über EQUITY_COMMON und ADR (`quant/engines/ranking-population.js`). Getrennte Klassen tragen je Faktor NOT_APPLICABLE / NOT_IN_COMMON_STOCK_RANKING mit Hinweis. Die Beschriftung kommt aus `core/product-composition.js`: „US-Stammaktien 5.220 (+62 in Prüfung)“, „Produktumfang inkl. getrennter Klassen 6.024“.
- **CIK und issuerId (22./23.11.2026, Steuerung/BA):** Ein neues Produktkürzel bekommt eine CIK, die schon an einem Produkttitel hängt, nur mit Eintrag im Nachfolge-Register. Gibt die SEC einem Kürzel eine neue CIK ohne Beleg, bleibt die alte (`scripts/universe/lib/cik-succession-guard.mjs`, Pins in `quant/config/cik-pins.json`). Beide Fälle laufen als PENDING_SUCCESSION_EVIDENCE mit Warnung und blockieren nichts. Die revisions-Faktoren bleiben für jeden Titel BLOCKED_EXTERNAL, auch außerhalb der Stammaktien-Rangliste. Der universe-master-Sync zieht Emittenten-Master und SEC-Aggregate (`cli.py universe-follow`) im selben Lauf nach.
- **Eignungspaket 23.11.2026 (Steuerung):** ITGR über Regel B, LXFR über Regel B, sobald die Reihe mehr als 2 Sitzungen zurückliegt. GLMD/BNRG über Regel D (#2280). VBNK bleibt im Produkt (Holding-Umgründung, Versa Bancorp Nachfolgerin). Titel in der Wiederverwendungs-Quarantäne (DINE, LQ, LMNX) bleiben im Produktuniversum, Quarantäne heißt nicht Abgang. Für Titel ohne Reihe mit Stamm INACTIVE und SEC-Beleg (JAB) kommt eine eigene Regel, die nur über die Freigabeliste greift. Die SUPN-Reihentrennung bekommt einen eigenen PR (Schnitt an einem belegten Datum, ADR-002). Eignungsläufe laufen werktags nur zwischen 07:00 und 13:30 UTC und außerhalb der Company-Intelligence-Takte (Steuerung 23.11.2026, Börsenfenster). Regel B nimmt neben Übernahmen auch belegte Börsenabgänge (DELISTED, Form 25 auf sec.gov), etwa ARI (Liquidation) und LNAI (Nasdaq-Delisting).
- **Neuemissionen (1b) und Dauerregel (18.11.2026, Steuerung):** Neue Titel bleiben nicht mehr liegen. `expand-us-universe --auto N --sec <company_tickers_exchange.json>` hängt je Lauf höchstens N an (`autoMembersAdded` = 25 in `core/registry/eligibility-gate.json`). Aufgenommen wird nur, wer die bisherige Kette besteht (ADDED, EQUITY_COMMON, regulärer US-Platz, aktiv), ein reines Kürzel hat (1–5 Buchstaben) und von der SEC an derselben Börsenfamilie geführt wird; die ältesten Notierungen kommen zuerst, der Rest wartet (`deferred`). Das Eignungs-Gate lässt genau die Zugänge aus `expansion.json → auto.added` ohne Freigabeliste durch; Abgänge bleiben 0. Der Eignungslauf macht das nach jedem Wochenlauf (workflow_run) und von Hand mit `neuzugaenge=true`. Titel ohne genug Historie stehen im Produkt und zeigen „zu kurze Historie“. Der Abruf der SEC-Liste braucht das Secret `SEC_USER_AGENT`; fehlt es, nimmt der Lauf nichts auf und warnt (Stand 18.11.: Secret nicht gesetzt). Vorher/Nachher auf Tiingo und SEC vom 18.11.: 106 ADDED-Stammaktien. Ohne Filter kämen TEST235, `LOB/PR/B`, die SPAC-Familien mit F-Suffix (SEC: OTC) und weitere mit. Mit Filter bleiben 74, die ersten 25 (darunter NRG, NVT, CAE) gehen als erste Tranche über die Positivliste (`eligibility-expansion-2026-11-18-neuzugaenge-1.json`): Stamm-Gate COMMIT, Eignungs-Gate COMMIT 6.315 → 6.340, Umfangsfolge 0 Reihen entfernt, Company Master ohne Befund. 49 warten. Tests AU1–AU4 und EG-11.
- **Neuemission ab dem ersten Handelstag (15.12.2026, Owner, ANT):** Unter 30 Schlusskursen gibt es `discover-series` noch nicht, die Aktienseite zeigte deshalb nur den letzten Kurs. Seither lesen Aktienseite (`assets/vu-stock-sheet.js#loadSeries`), Core-Client (`getPriceSeries`) und Diagnose die veröffentlichte Kurzreihe `discover-series-kurz` als Tagesreihe (1W bis Max, dieselbe Reihe, ADR-002), und der Live-Umfang (`discover/data/live-scope`) nimmt die Kurzhistorie-Titel auf, damit sie in der Sitzung Intraday und Live bekommen wie die Titel der Discover-Flächen. Scores und Ranglisten bleiben bis 30 Schlusskurse aus. Test `discover/tests/neuemission-kurve.test.mjs`.
- **Ruhende Notierungen (Owner 29.11.2026: „Tote Titel und Pfennigwerte aus dem Universum nehmen“):** Entscheidung: Ein Titel mit 30 oder mehr gleichen Tagesschlüssen am Reihenende (toter Titel) oder einem letzten veröffentlichten Schluss unter 0,10 USD (Pfennigwert) verlässt das Produkt über die Eignungsschicht (`EXCLUDED`, Grund `DORMANT_LISTING:FROZEN_CLOSE` bzw. `DORMANT_LISTING:PENNY_PRICE`), die Mitgliedschaft bleibt, und er kommt zurück, sobald die Bedingung an seiner Reihe nicht mehr gilt oder ein Eintrag in der Ausnahmeliste ihn zurückholt. Die eine Definition steht in `core/listing-staleness.js#dormancy` (dieselbe Zählung wie DQ-PX-6, dort die Klasse „30+“), angewandt von `scripts/market/apply-dormant-listings.mjs` im Eignungslauf nach den beendeten Notierungen und vor dem Gate. Die Eignung ist der Ort, weil nur sie für alle Verbraucher gilt und `security-master-eligibility.yml` der einzige Schreiber samt Folgekette ist (Vertrag UF). Der Faktorlauf sperrt nur die Faktorzeile. Eine Preisuntergrenze gab es im Produkt bisher nicht, nur in einzelnen Strategien (5 bzw. 10 USD), deshalb 0,10 USD; Titel zwischen 0,10 und 1 USD bleiben. **Grenze der Rückkehr:** Der Abrufumfang ist das Produktuniversum, und die Umfangsfolge entfernt die Reihen eines Abgangs (vorher privat nach R2 gesichert, Forschungsreihen vorher eingefroren). Ohne Reihe gibt es keinen Beleg mehr; dann hält Regel F3 den Titel mit seinem Grund draußen, und zurück kommt er über `quant/config/dormant-listings.json#exempt` (Begründung und Quelle). Eine Rückkehr von selbst gibt es also nur, solange die Reihe im Repo liegt. Sie würde außerdem die Verbraucher treffen, die Zugänge nur mit Freigabe annehmen (Deckungsabnahme der Fundamentalschicht, Umfangsregression Company Intelligence). **Messung am Stand 27.11.2026** (5.996 Produkttitel, 5.971 mit Reihe beurteilt): 196 Abgänge, davon 156 tote Titel (7 zugleich Pfennigwert) und 40 Pfennigwerte, Produkt 5.996 → 5.800. Von den 156 toten Titeln waren 84 ELIGIBLE, 31 SEPARATE_CLASS, 41 REVIEW. Endläufe von 25 bis 29 Tagen hat kein Titel, 138 stehen seit über 100 Tagen. Nur 30 der 196 tragen einen Börsenwert, der größte ist SVA (Sinovac, Handel seit 2019 ausgesetzt, 465 Mio. USD); bei den Pfennigwerten ist es ADBT mit 45 Mio. USD. Kein laufend gehandeltes Unternehmen fällt. **Schalter:** `quant/config/dormant-listings.json#enabled` steht auf `false`: der Lauf misst und legt den Bericht ins Artefakt, ändert aber nichts. Die erste Bereinigung übersteigt die Gate-Grenzen (15 Abgänge, 1 %) und braucht einen Probelauf (`ruhende_probe=true`), die Freigabeliste daraus (`eligibility-catchup.mjs`), die eingefrorenen Forschungsreihen (178 der 196 Titel, 327 Dateien) und einen PR, der einschaltet. Mehr als 10 % ruhende Titel in einem Lauf bricht ab (Anbieter schreibt fort). `reconciliation.py` und `universe-regression.mjs` führen `DORMANT_LISTING:*` als belegten Abgang. DQ-PQ-1 und DQ-PQ-11 messen die Deckung seither als Anteil am Produktuniversum der Eignung statt an festen Titelzahlen (> 6.000, > 5.000); die feste Zahl schlug seit 5.996 Titeln dauerhaft an.
- **Abgänge frieren ihre Forschungsreihen selbst ein (Steuerung 04.12.2026):** Der Eignungslauf ruft vor `check-research-frozen` den Erzeuger `scripts/market/freeze-research-leavers.mjs` auf. Dieser kopiert die Forschungsreihen jedes Abgangs ohne Kopie über `freeze-research-series-fixture.mjs` ins Fixture und schreibt die Einfrierliste `docs/data/security-master/eligibility-auto-<Tag>-<Lauf>.json` mit Grund aus der Reconciliation. Beides geht im Eignungs-Commit mit (Test RS-10), statt dass der Lauf rot wird und erst ein Einfrier-PR folgt (03./04.12.: OPTT, FAMI, INV, AMOD, #2629/#2635). `universe_eligibility.py` bleibt unberührt.
- **Fehlende Verzeichniszeile behält die Gattung (LISTING_ABSENT, 05.12.2026):** Verschwindet die Zeile eines Papiers aus dem Börsenverzeichnis (Tilgung, Liquidation), führte der Stamm es ohne Namen als EQUITY_COMMON, und es rutschte als Stammaktie ins Produkt (OXLCZ 05.12., ATLCL 30.11., MEMY 17.11.). Bisher half nur ein Registereintrag je Titel. Jetzt gilt in `apply-exchange-directory.mjs#judgeListingAbsent` die im vorigen Lauf belegte Gattung (Verzeichnis, Register oder schon fortgeschrieben) weiter, wenn heute weder eine Zeile noch ein Registereintrag da ist und der Stamm auf EQUITY_COMMON oder TRUST zurückfällt; Regel `LISTING_ABSENT:<Klasse>`, Flag `LISTING_ABSENT:<vorher>`, Eingang `--previous` (committete Eignung). Eine heutige Zeile entscheidet immer selbst. Die Eignung rechnet dieselbe `decideProductEligibility`; kein Fachmodell geändert, `universe_eligibility.py` unberührt (Test ED12). Vorher/Nachher über die 24 committeten Eignungsstände vom 05.11. bis 05.12.: 4 Rückfälle bei 3 Titeln wären ausgeblieben (WTIB 11.11., MEMY 17.11. zweimal, ATLCL 30.11.), dazu der gesperrte Lauf mit OXLCZ (05.12.). WTIB (USCF Oil Plus Bitcoin Strategy Fund, ETF laut Verzeichnis vom 05.11.) stand deshalb seit 11.11. als Stammaktie im Produkt und ist jetzt im Register; die Regel greift für ihn nicht mehr, weil der Beleg im vorigen Lauf fehlt.
- **Ticker-Wiederverwendung mit SEC-Beleg (TICKER_REUSED, 06.12.2026, ADR-001):** Das Börsenverzeichnis wird nur über das Kürzel zugeordnet (`directoryIndex`, `securityIdForTicker`). Nach dem Ende von Ansys (SEC-Delisting 17.07.2025) führt es unter ANSS einen ETF (Leverage Shares 1X Short Anthropic Daily ETF), und `judgeWithDirectory` band diese Zeile an `ref_ANSS` (ETF, ACTIVE, Beginn 1996). Die Quarantäne `quant/config/ticker-reuse-quarantine.json` ist eine feste Liste vom 31.10. und kannte ANSS nicht. Jetzt prüft `apply-exchange-directory.mjs#judgeTickerReuse` vor jeder Umstufung: Steht die securityId im SEC-Delisting-Register des Stamms (`security-master-delisting-evidence.json`) mit Stichtag vor heute, beginnt die Entscheidung nicht nach dem Stichtag, und nennt die Bezeichnung der Zeile den Emittenten nicht (Börsenwechsel bleibt unberührt), dann wird aus der Zeile nichts übernommen: Die Gattung bleibt die des alten Emittenten, Ergebnis EXCLUDED `CONFIRMED_LISTING_ENDED:TICKER_REUSED`, Quelle `SEC_DELISTING_REGISTER` im Abgleich (Test ED13). Company Intelligence erklärt den Abgang wie die anderen beendeten Notierungen. Heute trifft die Regel nur ANSS (Verzeichnis vom 04.12.: kein anderer Titel aus dem Register hat eine Zeile). Abnahme: Verzeichnisbelege 432 → 431, ANSS-Abgangsgrund im nächsten Eignungslauf. Offen, ohne Produktwirkung: 46 Entscheidungen hängen am Beginn einer beendeten Stammzeile, obwohl unter dem Kürzel eine neuere aktive Zeile steht (7 davon ETFs ohne Quarantäne: AAAP, ABI, ANV, COOL, PCS, PTNT, VOLT, alle EXCLUDED). Bei allen Produkttiteln darunter beginnt die Kursreihe mit dem neuen Listing; falsch zugeordnet sind nur Stammangaben (Beginn, teils der Name). Eine Prüfung je Listing braucht die CIK je Anbieterzeile.
- **Multi-Asset: Abrufausfall eines Instruments (19.12.2026):** Entscheidung: Fällt der Abruf eines einzelnen Instruments aus (HTTP-Fehler, Zeitüberschreitung, Netz; Anlass: FRED antwortete auf NIKKEI225 mit HTTP 403, Gate INDEX_SEMANTICS stoppte den Lauf und Market Pulse), führt `ingest-multi-asset.mjs` die zuletzt veröffentlichte Reihe höchstens 7 Tage nach ihrem Abruf unverändert weiter (`scripts/market/lib/multi-asset-carry-forward.mjs`); sie behält ihr altes `asOf`, die Frische bewertet sie als alt, und Vertrag (`data.carriedForward`), Snapshot (`carriedForward`) und Master nennen Grund und Stand. Das Gate bleibt unverändert: Inhaltliche Befunde (Lizenzklasse, Gegenprüfung, Wertebereich), Stufenreihen und ältere Reihen führen weiter zu SOURCE_MISSING und FAIL.
- **Bekannte Lücke: abweichendes Anbietersymbol (06.12.2026):** `scripts/market/ingest-tiingo.mjs:220` (ebenso `repair-total-return-history.mjs:206`) setzt `providerSymbol` fest auf den Ticker, obwohl das Feld in der Kette (`universe-source.mjs`, `preview-scope.mjs`, Scale-Universen) mitläuft. Eine Notierung, die Tiingo unter einem anderen Kürzel führt, lässt sich deshalb nicht umstellen. Fix, sobald ein Fall auftritt: ein Eintrag mit Beleg und `s.providerSymbol || s.ticker` an beiden Stellen. Geprüft am 05./06.12. über alle 18 Tickernachfolgen und den Börsenwechsel TXCP: kein Fall; TCBIO führt Tiingo unter keinem neuen Kürzel (Abruf 47614509269) und bleibt regelkonform ausgeschlossen.
- **Kein wöchentlicher Halbstand nach der Dauerregel (18.11.2026, Steuerung):** Ein Zugang zum Universum betrifft mehr als die Umfangsfolge. Nach dem 1b-Lauf waren drei Folgeartefakte bis zu 1,5 h vom alten Universum. (a) Die SEC-Abdeckung (`coverage-report` u. a., test_daily 5.408 ≠ 5.404) rechnet jetzt die Umfangsfolge selbst: `python3 scripts/quant/cli.py universe-follow` baut Aggregate und Abgleich aus den committeten Emittenten-Scherben, ohne Abruf und ohne Faktenspeicher (Vorher/Nachher am Stand 3d85ece: FAILED → OK). (b) Die Technical-Einzelansicht eines Titels ohne Daten erledigt #2097. (c) Faktorevidenz und Survivorship-Inventar brauchen die R2-Historie und entstehen erst in der Materialisierung, die der Lauf anstößt (heute 50 min). Beide Erzeuger schreiben jetzt den sha256 ihres Eingangs (`source.productUniverse`, `securityMaster.sourceSha256`). DEBT7 und der Survivorship-Test prüfen nur gegen diesen Stand: passt er nicht, wird sichtbar übersprungen („wartet auf die Materialisierung“), nach mehr als 6 h ist es ein Fehler (`scripts/quant/lib/follow-artifact.mjs`, FA-1–FA-3). Vorher/Nachher am Stand d36a18c: 2 rot → 2 mit SKIP-Grund. **Stammfolge (25.11.2026):** Ändert ein Lauf den Security Master (`security-master-weekly.yml`, Erweiterung im Eignungslauf), baut er den Stammabschnitt des Survivorship-Inventars im selben Lauf neu (`build-survivorship-control.mjs --master-only`, ohne R2; der Delisting-Abschnitt bleibt der Stand der letzten Materialisierung, `masterFollow.delistedAsOf`), Vertrag MS (`core/tests/master-survivorship-follow.test.mjs`); die 6-h-Frist bleibt. Anlass: Der Wochenlauf vom 25.11. 09:43 UTC machte den Survivorship-Test von 16 bis zur Nachtkette auf jedem PR rot. Vorher/Nachher am Stamm 0e7ecbb: Inventar STALE (8.090 Zeilen, 538 inaktiv) → CURRENT (8.092 Zeilen, 544 inaktiv; Klassen A 35→39, C 291→292, D 198→199, F 14 unverändert). **Umbenennung WPRT (27.11.2026):** Der Stamm vom 25.11. führt WPRT, ACA, PERF und ATII als INACTIVE (letzte Bar 22./23.10.). ACA (Übernahme), PERF (Wechsel an die OTC) und ATII (SPAC) sind mit Form 25 belegt. WPRT ist kein Delisting: Westport Fuel Systems heißt seit 16.10. Aetherion Technologies (AETR, gleiche CIK 0001370416, Nasdaq). Die vier Forschungsreihen sind eingefroren (`docs/data/security-master/eligibility-ended-2026-11-27.json`), WPRT geht über Regel A heraus. AETR folgt über Nachfolge-Register und Erweiterung (ADR-009). Lehre: Regel A erkennt eine Umbenennung nicht als solche. Seither meldet der Eignungslauf `::warning::Regel A mit aktiver CIK`, ohne Sperre (`apply-ended-listings.mjs#renameWarnings`, Bericht `endedListingsApplied.renameWarnings`): Geht ein Titel über MASTER_INACTIVE, obwohl die SEC (cik-map) seine CIK heute unter einem anderen Kürzel an einer regulären US-Börse führt, das nicht schon im Produkt ist, und kennt das Nachfolge-Register den Abgang nicht. Am Stand vom 27.11. meldet sie genau WPRT → AETR, nicht aber ACA, PERF (nur OTC) und ATII. **Eignungslauf 28.11.2026:** Produkt 6.001 → 5.996. Abgänge sind WPRT, ACA, PERF, ATII und ungeplant HONG (Cboe BZX, gelistet seit 12.05.2026, im Stamm ohne Namen, INACTIVE seit 22.10.; Regel A, keine Forschungsreihe). Danach war main halb: Der SEC-Tageslauf (Start 06:15 auf dem alten Universum) schob um 06:29 Indizes und Aggregate über die Umfangsfolgen von 06:25, weil `commit-and-push.sh` bei einem Konflikt das eigene Ergebnis gewinnen ließ. Repariert wurde über die Erzeuger (Umfangsfolgen-Dispatch 46122532572). Seither baut der SEC-Tageslauf nach dem Rebase mit den Erzeugern der Umfangsfolge neu (`PUSH_REGENERATE` in `commit-and-push.sh`, Vertrag RB). Die übrigen Schreiber abgeleiteter UF-Pfade stehen in RB auf einer Liste, die nur kleiner werden darf. **Belegte Abgänge in der Deckungsabnahme (29.11.2026):** Der Abgleich der Fundamentalschicht mit dem abgenommenen Marktdatenstand (§4, `sec-fundamentals-universe.yml`) war nach jedem Abgang bis zur nächsten Deckungsmessung rot (23.11.: −22/−21, 27.11.: −27/−26), weil nur freigegebene Zugänge automatisch angenommen wurden. Seither schreibt die Messung (`build-coverage-metrics.mjs`) ihre Mitglieder (`measuredProduct.securityIds`), und `reconciliation.py` kennt die Klasse APPROVED_UNIVERSE_EXIT. Angenommen wird nur, wenn (1) die Liste zum abgenommenen Umfang passt, (2) jeder fehlende Titel in der Eignung EXCLUDED mit belegtem Grund steht (`CONFIRMED_LISTING_ENDED:*`, `CONFIRMED_NON_EQUITY:*`) und (3) die Kurs- und Technik-Abweichung genau Zugänge minus der in der Messung gedeckten Abgänge ist. Gemischt nur mit freigegebenen Zugängen, sonst rot.
- **Offene Aufgabe: eine Börsen-Registry statt vier Tabellen (Steuerung 18.11.2026, nicht gebaut).** TXSE musste getrennt in vier Tabellen eingetragen werden: `us-security-master.js#US_PRIMARY_EXCHANGES`, `instrument-classification.js#US_EXCHANGES`, `company-master.js#PRIMARY_EXCHANGES` (MIC) und `technical/ti/data-freshness.js#US_VENUES` (Kalender, eigener kleiner PR wegen Thanksgiving 26.11.). Eine fünfte, `build-company-names.mjs#EXCHANGE_FAMILY` (SEC-Börsennamen → Familie), kennt TXSE noch nicht und bleibt offen; auf die Auslieferung wirkt sie nicht. Ziel ist eine Registry der US-Plätze (Name, MIC, Familie, Kalender) mit einem Vertragstest, der prüft, dass alle Verbraucher dieselben Plätze kennen.

**Drei Margenformen auf neu gebauten PIT-Dokumenten (16.11.2026, Forschung, nicht zertifiziert; research.yml Teil `quality-marge-pit`, Lauf 43941283198):** 185 Monatsstichtage 2010–2025, PIT-Dokumente für 3.963 von 4.031 Emittenten, im Median 1.670 Titel, Kursrendite ohne Kosten; die Nachrechnung von (i) und (ii) stimmt in allen 274.617 Margenfenstern mit `fundamental-inputs.js`. IC über 12 Monate: ohne Margenkomponente −0,004, (i) alte Stabilität 0,023, (ii) Einbruch 0,024, (iii) Abwärtsschwankung 0,024; über 3 Monate 0,000 / 0,019 / 0,019 / 0,019. (ii) ist im IC nicht schlechter als (i) (Differenz +0,001, t 0,7; 3 Monate +0,0004, t 0,3); nach der Regel der Steuerung bleibt quant-v2.4.0. Belastbar nach Holm ist nur der Beitrag der Margeninformation an sich ((i) gegen ohne, 3 Monate t 4,05, Holm 0,001). Q5−Q1 ist in keiner Form belastbar (12 Monate zwischen −1,3 % und −2,1 %).

**Setup-Backtest, Nachrechnung veröffentlichter Stände (01.12.2026):** Die Ausnahme „Reihe nach der Veröffentlichung gekürzt“ stützt sich zusätzlich auf den Schnitt-Vermerk in der Reihe selbst, nicht nur auf den Bericht des Listing-Schutzes, der nur Titel des Produktuniversums führt. Anlass: OZON schied am 30.11. als ruhende Notierung aus, seine sieben Stände vor dem Schnitt zählten danach als Abweichung, und die nächtliche Materialisierung brach ab (Lauf 46527721309). Vorher/Nachher: 6.660 geprüft, 0 Abweichungen, 7 ausgenommen (22:20 UTC) → 6.817 geprüft, 7 Abweichungen, 0 ausgenommen (Nachtlauf) → erwartet wieder 0 Abweichungen, 7 ausgenommen (`parity.excludedBySeriesMark`). Regel, Schwellen und Ergebnisse des Backtests sind unverändert; ohne Vermerk bleibt jede Abweichung ein Fehler (`listing-continuity.test.mjs` LC9). **Nachtrag am selben Tag:** Der Vermerk steht nur in der Arbeitsablage des Marktlaufs, nicht in der dauerhaften Ablage, aus der die Materialisierung rechnet; der Neubau 46558007490 fand deshalb keinen und brach wieder mit 7 Abweichungen ab. Belegt ist der Tag des ersten Schnitts allein durch den Bericht. Die Nachrechnung merkt sich deshalb jede je berichtete Zeile: eingefrorener Beleg `quant/config/listing-cut-evidence-2026-11-27.json` (56 Zeilen des Berichts vom 27.11., Commit und Prüfsumme genannt; 32 dieser Titel schieden am 30.11. aus) und das eigene Gedächtnis `parity.revisedSeries` im veröffentlichten Stand. Lokale Gegenprobe mit dem OZON-Replay: ohne Beleg 7 Abweichungen, mit Beleg 0 Abweichungen und 7 ausgenommen (`excludedByMemory`); Test LC10.

**Modellpflege (06.12.2026, Owner):** Die Gewichte werden halbjährlich (30.06./31.12.) nach fester Regel geprüft, mit Faktor-Monitor, Alarm und höchstens ±5 Prozentpunkten je Faktor und Prüfung; Regel, Text für Außenkommunikation und Prüfprotokoll in [MODELLPFLEGE.md](MODELLPFLEGE.md).

**quant-v2.5.0, mehr Gewicht auf Momentum und Profitabilität (22.11.2026, Owner „Ok“ zum Plan nach Backtest 2.0; Forschung, nicht zertifiziert):** Gesamtscore-Gewichte Momentum 0,25 → 0,3825, Profitabilität 0,15 → 0,255, Wachstum und Bewertung 0,15 → 0,0425, Quality 0,10 → 0,085, Risiko 0,05 → 0,0425, Revisionen unverändert 0,15; Faktoren, Bausteine und alle veröffentlichten Faktor-Scores bleiben gleich, der Gesamtscore bleibt zurückgehalten (Revisionen BLOCKED_EXTERNAL). Grundlage: Variantenprüfung auf neu gebauten PIT-Dokumenten (`research.yml` Teil `quality-marge-pit`, Modus `quant-varianten`, Lauf 45054479353; 176 Stichtage 2012–2025, im Median 822 Titel, Kursrendite ohne Kosten) mit vorab gesetzter Regel ([PROTOKOLL §4c](../research/backtest2/PROTOKOLL.md)): IC 3/12 Monate 0,038/0,049 statt 0,036/0,046, oberes Fünftel − SPY über 12 Monate +1,55 % statt +1,35 %; Rangkorrelation zu quant-v2.4.1 0,95, Überlappung der oberen 10 % 78 %. Vorwärtstest ab Dezember 2026 aus den Faktor-Snapshots (`scripts/research/vorwaerts/forward.mjs`, §4d).

**quant-v2.4.1, Margeneinbruch nur über drei Geschäftsjahre (18.11.2026, Steuerung nach Owner-Ja; Forschung, nicht zertifiziert):** Rückwärtsvergleich auf neu gebauten PIT-Dokumenten (`research.yml` Teil `quality-marge-pit`, Satz `iv`, Lauf 44282658125; 185 Monatsstichtage 2010–2025, PIT-Dokumente für 3.942 von 4.010 Emittenten, im Median 1.665 Titel, Kursrendite ohne Kosten; Nachrechnung von (ii) gegen die Engine 0 Abweichungen in 273.620 Fenstern). IC über 12 Monate: ohne Margenkomponente −0,004, (ii) bisheriges Fenster (bis fünf Jahre) 0,024, (iv) letzte drei Jahre 0,032; über 3 Monate 0,000 / 0,019 / 0,024. (iv) − (ii): 12 Monate +0,009 (t 2,04, Holm 0,29), 3 Monate +0,005 (t 2,16, Holm 0,25), also nicht schlechter; beide Fenster schlagen „ohne“ (Holm ≤ 0,012). Q5−Q1 trennt in keiner Form. Nach der vorab gesetzten Regel gilt quant-v2.4.1 (`fundamental-inputs.js`: letzte drei Geschäftsjahre, ab drei). Vorher/Nachher auf denselben Eingängen: Quality Spearman 0,967, Median |Δ| 1,0, p90 4,8, 388 Titel ≥ 5, 96 ≥ 10 Punkte; NVDA 48,1 → 53,4, AMZN 51,4 → 55,5, INTC 43,8 → 46,3, AAPL 58,9 → 58,6, KO 54,8 → 54,9.

**Prognosekraft der Faktoren und Profile auf der bereinigten Basis (22.11.2026, Forschung, nicht zertifiziert; research.yml Teil `faktor-prognose`, Lauf 45054655509, Skript `scripts/quant/research/factor-predictive-power.cjs`; Steuerungsauftrag, nur lesend, keine Modelländerung, keine Aussage über Rendite oder Performance):**
- **Messaufbau:** V10-PIT-Panel aus dem privaten Archiv (R2), 192 Monatsstichtage 2010–2025, Kursrendite ohne Kosten, Gewichte und Komponenten quant-v2.4.1, Eignung aus dem festen Checkout (`eligibility.json`). Zwei Populationen: *common* = EQUITY_COMMON + ADR des Produktumfangs (im Median 2.471 Titel je Stichtag, 502.566 Zeilen) und *all* = Produktumfang inklusive getrennter Klassen (2.554, 521.724 Zeilen). Gesamtwert = sechs Faktoren ohne Revisionen (keine PIT-Quelle), Profilwert = Mittel der sechs Perzentile ab vier belegten. Holm je Kennzahl über 7 Signale × 3 Horizonte (Newey-West-p).
- **Grenzen:** (1) Das Panel trägt für Quality die alte Margenstabilität, nicht den Margeneinbruch (v2.4.0/v2.4.1); die Messung der neuen Komponente bleibt Lauf 44282658125 (IC 3 Monate 0,019 → 0,024, 12 Monate 0,024 → 0,032). Ein Neubau des Panels bräuchte SEC-Companyfacts (Secret `SEC_USER_AGENT`) oder eine private Kopie davon. (2) Nur heutige Titel der Reihen (Survivorship), keine delisteten. (3) Kursrendite, keine Kosten.
- **Ergebnis 1, die Bereinigung ändert das Bild kaum:** *all* reproduziert die frühere V10-Messung (quant-v2.2.0) fast zahlengleich (z. B. Risk 12 Monate IC 0,0808 gegen 0,0799, Quality 0,0389 gegen 0,0395, Composite 0,0632 gegen 0,0643). *common* gegen *all*: Unterschied höchstens 0,007 IC (Risk 12 Monate 0,0879 gegen 0,0808, Risk 3 Monate 0,0632 gegen 0,0595), Composite und Profilwert praktisch gleich (12 Monate 0,0632 / 0,0721 gegen 0,0632 / 0,0719). Die getrennten Klassen sind 5 % der Zeilen und tragen kein eigenes Signal.
- **Ergebnis 2, IC (common; Holm in Klammern):**

| Signal | 1 Monat | 3 Monate | 12 Monate | Q5−Q1 12 Monate |
|---|---|---|---|---|
| Risk | 0,049 (0,002) | 0,063 (0,056) | 0,088 (0,057) | −10,8 % |
| Momentum | 0,038 (0,000) | 0,043 (0,005) | 0,064 (0,007) | −1,1 % |
| Profilwert | 0,048 (0,000) | 0,055 (0,026) | 0,072 (0,056) | −10,3 % |
| Composite | 0,039 (0,006) | 0,047 (0,056) | 0,063 (0,073) | −11,4 % |
| Profitability | 0,040 (0,000) | 0,043 (0,050) | 0,048 (0,281) | −8,9 % |
| Quality (Stabilität) | 0,019 (0,006) | 0,028 (0,029) | 0,039 (0,171) | −3,7 % |
| Value | 0,022 (0,171) | 0,033 (0,203) | 0,043 (0,498) | −10,7 % |
| Growth | 0,013 (0,281) | 0,012 (0,625) | 0,019 (0,625) | 0,0 % |

  Nach Holm tragen belastbar: Momentum (alle drei Horizonte), Profitability und Risk (1 Monat), Profilwert (1 und 3 Monate), Quality (1 und 3 Monate). Trefferquote (Anteil der Stichtage mit positivem IC): Momentum 12 Monate 0,82, Risk 0,74, Profilwert 0,76, Composite 0,75; Growth 0,57–0,58.
- **Ergebnis 3, Teilzeiträume (IC 12 Monate, 2010–14 / 2015–19 / 2020–25):** Risk 0,080 / 0,089 / 0,094 und Momentum 0,074 / 0,062 / 0,057 in allen drei positiv; Value −0,008 / −0,028 / 0,127 und Growth 0,011 / 0,075 / −0,023 hängen am Zeitraum; Composite 0,020 / 0,078 / 0,068 (2010–14 nahe null, 1 und 3 Monate dort negativ). Quality war 2010–14 nahe null und steigt auf 0,063 in 2020–25.
- **Ergebnis 4, Q5−Q1 trennt in keinem Signal belastbar (alle Holm 1,0):** Die Rangordnung stimmt in der Breite (IC positiv), das oberste Fünftel schlägt das unterste aber im Kursrenditen-Mittel nicht, bei Risk, Value, Profitability, Composite über 12 Monate sogar um rund 9 bis 11 Prozentpunkte negativ. Wahrscheinliche Gründe, ungeprüft: Hochvolatile Verlierer-Titel im untersten Fünftel erholen sich (Survivorship, V12), und die Mittelwerte werden von Ausreißern getragen.
- **Vorschläge für Modelländerungen (nur Liste, nichts geändert; jede Änderung wäre ein eigener PR mit Vorher/Nachher nach Entscheidung der Steuerung):**
  1. *Gewichte Composite prüfen.* Beleg: Growth (Gewicht 0,15) hat nirgends ein Signal (Holm ≥ 0,28, IC 0,012–0,019), Risk (Gewicht 0,05) hat den höchsten IC (0,088 über 12 Monate). Prüfung: Gewichtsraster mit Holm und Teilzeiträumen, keine Auswahl auf dem besten Raster ohne vorab gesetzte Regel.
  2. *Gewichteter Composite gegen gleich gewichteten Profilwert.* Beleg: Der gleich gewichtete Profilwert liegt bei allen Horizonten über dem Composite (IC 0,048 / 0,055 / 0,072 gegen 0,039 / 0,047 / 0,063) und hat mehr Stichtage (176 gegen 160, ab vier statt sechs belegten Faktoren). Die gepaarte Differenz ist nicht getestet; ein Test ist der erste Schritt.
  3. *Growth-Komponenten durchsehen.* Beleg: IC 3 Monate 0,012 (Holm 0,625), 2020–25 negativ (12 Monate −0,023). Nicht ändern ohne Zerlegung auf Komponentenebene.
  4. *Value als zeitabhängig kennzeichnen.* Beleg: Teilzeitraum 2015–19 negativ (−0,028 über 12 Monate), 2020–25 stark (0,127), nach Holm nie belastbar. Das ist eine Darstellungs-, keine Modellfrage.
  5. *Quality neu messen, sobald das Panel die Margenkomponente trägt.* Beleg: Lauf 44282658125 belegt den Vorteil von v2.4.1 nur auf Quality-Ebene; auf dem V10-Panel ist er nicht zu sehen. Voraussetzung: PIT-Dokumente neu bauen (SEC-Secret) oder private Kopie.
  6. *Q5−Q1 und Trefferquote nicht als Qualitätsnachweis zeigen.* Beleg: Ergebnis 4. Wer Fünftel zeigt, braucht Median oder gestutztes Mittel und delistete Titel (D7, LANGFRISTIG).
- **Ergänzung 22.11.2026 (Forschung, nicht zertifiziert; research.yml Teil `faktor-gewichte`, Lauf 45064395490, Skript `scripts/quant/research/factor-weights-holdout.cjs`): Gewichtsvarianten mit Holdout und Q5−Q1-Robustheit.** Gleiche Basis wie oben (V10-Panel, Quality mit Margenstabilität), Population *common* und *common+ended* (zusätzlich die per Ereignis beendeten Notierungen, Reihen per R2-Restore, 4.486 Zeilen mehr, 23 Titel ohne Reihe).
  - **Holdout:** Vorab festgelegtes Raster aus sechs Gewichtungen des Composite (heute; Growth 0,15 → 0,05; Growth 0,05 und Risk 0,15; nur Risk 0,15; Growth 0 und Risk 0,15; alle gleich). Wahl nur auf 2010–2017 (Mittel aus IC 3 und 12 Monate), Prüfung auf 2018–2025 als gepaarte IC-Differenz gegen heute, Newey-West-t, Holm über alle Varianten × Horizonte. Auf dem Training liegt *Risk 0,15* vorn (0,0237 gegen 0,0195 heute) und wird gewählt. **Auf dem Test trägt keine Variante: alle Holm 1,0.** Gewählte Variante: ΔIC +0,001 (1 Monat), +0,001 (3), +0,003 (12), t höchstens 0,4. Growth senken schadet im Test leicht (ΔIC −0,002 bis −0,004), Growth 0 ebenso (−0,003 bis −0,004). Gleiche Gewichte: +0,000 bis +0,002. Die Trainingsvorteile (bis +0,005 über 12 Monate) schrumpfen auf dem Test auf rund ein Drittel oder drehen. Teilzeiträume zeigen keine stabile Richtung (Varianten mit Growth-Senkung 2015–19 negativ, 2020–25 gemischt). Ergebnis auf *common* und *common+ended* praktisch gleich.
  - **Profilwert (ab vier Faktoren, getrennt, andere Titelmenge, nicht im Holm-Raster):** Differenz zum Composite im Training +0,013 bis +0,024 (t 1,6 bis 2,3), im Test +0,003 bis +0,005 (t höchstens 0,7); die Richtung ist in allen drei Teilzeiträumen positiv (z. B. 12 Monate +0,019 / +0,017 / +0,006), schwächt sich aber ab. Nicht belastbar, aber der einzige Kandidat mit durchgehend gleichem Vorzeichen.
  - **Q5−Q1 und Ausreißer:** Der Mittelwert des Spreads ist negativ, der **Median-Spread ist positiv** (Composite: 3 Monate +3,1 %, 12 Monate +5,5 %; Risk +9,4 %; Momentum +6,0 %; Profitability 3 Monate +2,7 %, Holm 0,04; Quality 3 Monate +1,6 %, Holm 0,00; die übrigen 12-Monats-Werte nach Holm nicht belastbar). Das Mittel des untersten Fünftels wird von der rechten Flanke getragen (Composite 12 Monate: Mittel +25,9 %, winsorisiert +17,8 %); nach Winsorisierung (1 %/99 % je Stichtag) bleibt der Spread bei Risk, Value, Profitability, Composite und Profilwert über 12 Monate negativ (−2,9 % bis −4,4 %), bei Momentum (+2,3 %) und Growth (+1,4 %) positiv, nirgends nach Holm belastbar. Die Winsorisierung hebt den Composite-Spread über 12 Monate von −11,4 % auf −3,5 %, also etwa die Hälfte des Abstands zum Median-Spread; Ausreißer erklären einen großen Teil, aber nicht alles.
  - **Beendete Notierungen:** *common+ended* ändert Spreads und IC nur im Tausendstel (Composite 12 Monate Q5−Q1 −11,2 % gegen −11,4 %). Die Bereinigung der 309 + 7 + 15 erklärt die negativen Mittel-Spreads nicht. Die echten Renditen delisteter Titel (D7) sind damit nicht beantwortet: Das Panel hat für sie weder Faktorwerte noch Reihen über das Ende hinaus, der Anbieter schreibt den Kurs nur fort.
  - **Empfehlung (an die Steuerung, keine Änderung vorgenommen):** (1) Gewichte des Composite nicht ändern: Kein Raster-Kandidat besteht den Holdout, die Trainingsvorteile sind Stichprobenrauschen; das Growth-Gewicht zu senken ist durch nichts gedeckt. (2) Den gleich gewichteten Profilwert weiter beobachten (nicht umstellen); ein ehrlicher Test braucht neue Stichtage nach 2025 oder die Vorwärtsmessung. (3) Q5−Q1 über Kursrenditen-Mittel nicht als Qualitätsnachweis zeigen; Median-Spread und Trefferquote sind die ehrlichere Darstellung (Darstellungsfrage, kein Modell-PR). (4) Margeneinbruch v2.4.1 neu messen, sobald das Panel ihn trägt.
  - **Entscheidungen der Steuerung (22.11.2026):** (1) Die Composite-Gewichte bleiben unverändert, weil keine Variante den Holdout besteht. (2) Der gleich gewichtete Profilwert wird weiter beobachtet, nicht umgestellt. (3) Q5−Q1 als Kursrenditen-Mittel gilt nicht als Qualitätsnachweis; gezeigt werden soll der Median-Spread und die Trefferquote (Anteil der Stichtage). (4) quant-v2.4.1 wird neu gemessen, sobald das Panel die Margenkomponente trägt.
  - **Wo Q5−Q1 heute vorkommt (Stand 22.11.2026; für die Umstellung auf Median und Trefferquote):** Erzeuger ist `scripts/quant/research/backtest-runner.cjs` (Felder `meanTopMinusBottomCompleteCohort`, `topMinusBottomDates`; Fortschreibung durch eigenen PR mit Vorher/Nachher, Runner ist über Tests festgenagelt). `scripts/quant/research/build-backtest-research.cjs` bildet daraus die Ampel („oberstes gegen unterstes Fünftel“, Mittel `d` und Anteil der Rangtage `share`; die Trefferquote ist dort schon Teil der Regel, der Median fehlt) und schreibt `quant/data/product/backtest-research-v1.json` (generiert, gehört dem Erzeuger, nie von Hand ändern). Der Text „oberstes gegen unterstes Fünftel“ erscheint in `quant/app/page-backtest.js` (Zeilen 376 und 580) und steht **unter UI-Schutz** (Datei in `docs/quant-recovery/v51/ui-protection.json`, bisherige Revisionen unter `docs/quality/ui-protection-revisions/*-quant-app-page-backtest-js.json`; `page-*.js` bleibt nach Owner-Entscheid 11.11.2026 gesperrt, Änderung nur mit neuer Revisionsdatei und Owner-Freigabe je Sitzung). Die interne Vorschau (`workers/vu-account/data/backtest-review-bundle.json`, Seite `konto/admin/backtests/`) trägt die Felder aus dem Runner und steht nicht in der UI-Schutzliste; das Bundle wird mit `export-backtest-review-bundle.cjs` neu exportiert. `quant/engines/profile-backtest.js` (Faktor-Quintile der Anlagestile) und `quant/engines/plain-verdict.js` (Beschreibung der Fünftel-Bänder) nennen Fünftel, stehen ebenfalls nicht in der Schutzliste. Reihenfolge einer Umstellung: Runner und Ampel (Fachlogik, eigener PR) → Neubau der Artefakte durch den Erzeuger → Bundle neu exportieren → erst dann Text in `page-backtest.js` (gesperrt).
- **Offen / nicht gemessen:** Revisionen (keine PIT-Quelle), Kosten, delistete Titel, Test der Differenz Composite gegen Profilwert, Neubau des Panels mit v2.4.1-Margenkomponente.

**Etikett Quality „Solide Bilanz & Gewinne“ (16.11.2026, Steuerung, nur Darstellung):** Quality besteht aus Accruals 25 %, Nettoschulden 20 %, Eigenkapitalquote 15 %, Jahren mit positivem freiem Cashflow 20 % und Margeneinbruch 20 %; das alte Etikett „Gewinn gedeckt & stabil“ verschwieg die Bilanz (35 %). Erklärsatz: wie solide die Bilanz ist, wie gut der Gewinn durch Geldzufluss gedeckt ist und ob die Marge eingebrochen ist. „Zahlen“ ist kein Oberbegriff für Quant-Faktoren, sondern nur der Reiter zur Fundamental-Welt; deren Kapitel „Das Unternehmen in Zahlen“ zeigt Wachstum, Profitabilität, Cashflow und Bilanz und bleibt so.

**Lücken der Arten, die noch Daten sammeln (geprüft 13.11.2026):**
- *Profil-Strategie* (`strategy-profile-prepared`): Historische Faktorstände je Stichtag liegen im privaten V10-PIT-Panel (monatliche Rangtage, R2) und lassen sich als `factorSnapshots` an `buildProfileTargets` geben. Zwei Dinge fehlen trotzdem: (1) `research-portfolio` lässt Profil-Ziele nur mit beobachteter Herkunft zu (Gesamtrendite, Identitäts-, Bestands-, Kapitalmaßnahmen-, Lebenslauf- und Lizenz-Nachweis); das TR-Register deckt 8 Titel ab, 2016–2018 lückenlos nur IBM, JPM, MSFT, WMT. (2) Mit TR-Register bricht monatliches Umschichten an `DECISION_BEFORE_EVENT_INFORMATION` ab (Probe: JPM-Dividende 06.01.2017, Entscheidung 30.12.2016), weil die Ereigniszeitpunkte des Registers nach der Entscheidung liegen. Nächster Schritt ist ein eigener PR zu Fachmodell und Register (Ereignis-Bekanntgabezeitpunkte, breiteres TR-Register), nicht der Runner.
- *Setup*: späterer Testfenster-Beleg erst messbar ab 2028-01-08 (A1–A6); keine delisteten Titel.
- *Faktor-Rang*: Panel hält nur `ref_`-Listings (keine delisteten); Revisions-Faktor ohne lizenzierte PIT-Konsensquelle nicht rekonstruierbar; Vollpopulation sprengt das Rechenbudget der Fensterreinigung (Stichprobe 250 Titel).

| Art | Was sie rechnet | Echte historische Ergebnisse heute | Zertifizierung | Einschränkung |
|---|---|---|---|---|
| SAME_STOCK_REPLAY | feste Regel auf einer Aktie oder echter Wochen-Ledger | ja (Katalog A) | LIMITED | genau ein Listing; Ledger ohne delistete Titel |
| PATTERN_EVIDENCE | Musterereignisse gegen Kontrollen vom selben Datum | ja (A) | LIMITED | keine zertifizierte Renditebasis |
| SIGNAL_BACKTEST | fünf Signalregeln je Ereignis, optional finanziert | ja (A) | LIMITED | finanziert: im Fenster delistete Titel fallen heraus |
| SETUP_BACKTEST | auf rekonstruierten Setup-Ständen | ja (A, Nachweisart Rekonstruktion) | COLLECTING_HISTORY | Setup-OOS nicht messbar (A1–A6 entschieden 04.11.2026, messbar frühestens um 2028-01-08); keine delisteten Titel |
| STRATEGY_BACKTEST | Portfolio mit festen Gewichten oder Dividenden-TR | ja (A); Profil-Variante B | COLLECTING_HISTORY | Profil: Faktorstände je Stichtag gibt es (V10-Panel), es fehlen beobachtete Gesamtrendite und Ereigniszeitpunkte (siehe Lücken unten) |
| FACTOR_RANKING_BACKTEST | Faktorstudie auf dem privaten V10-PIT-Panel | ja (A, nur mit privatem Panel) | COLLECTING_HISTORY | nur `ref_`-Listings; frühestens 2028 zertifizierbar |

**Zusatzmethoden:**

| Methode | Arten | Wirkung |
|---|---|---|
| MONTE_CARLO | Replay, Strategie, Signal | Block-Bootstrap bzw. Trade-Resampling |
| WALK_FORWARD, OUT_OF_SAMPLE | alle außer Strategie | Faltung ohne Anpassung; Setup-OOS `NOT_RUN` |
| MARKET_REGIME | alle | Trend- und Volatilitätsregime gegen SPY |
| PARAMETER_SENSITIVITY | Replay, Pattern, Signal, Strategie | registriertes Raster |
| EVENT_DRIVEN | alle | Ereignisstudie (Quelle: TR-Dividendenregister) |
| PORTFOLIO_REBALANCING | Strategie, Signal | finanzierter Ledger |

### A4. Grundsätzliche Grenzen (gelten weiter)

- **0/6 Arten zertifiziert.** Kein Ergebnis darf als zertifiziert oder als Handelsempfehlung erscheinen.
- **Forschungsbefund V10–V13c:** kein robuster Überschuss gegen SPY nach Holm-Korrektur (siehe B5).
- **Delistete Titel:** Ereignisse nach dem letzten Handelstag werden zensiert. Weder ein Totalverlust noch ein Abfindungswert wird angesetzt.

---

## B. Daten und Forschung

### B1. Datenanbieter und Nutzungsrechte (ERLEDIGT)

- **Tiingo**, kommerzielle Lizenz (Owner-Erklärungen 13.09. und 31.10.2026, `quant/config/provider-profiles.json`, `docs/data/TIINGO_LICENSE_REVIEW.md` 2.0):
  - gedeckt: Berechnung, öffentliche Anzeige von Kursen und Charts, Veröffentlichung abgeleiteter Kennzahlen und Backtests, delistete Kurse aus den Archiven;
  - **nicht** belegt: herunterladbare Rohdatensätze;
  - KI-Nutzung: unbekannt.
- **SEC EDGAR:** öffentlich und frei (Fundamentaldaten, Firmennamen, CIK).
- **Twelve Data:** Free. Sharadar, Intrinio, EODHD, FMP und Polygon sind nur recherchiert, nicht angebunden.

### B2. Security Master und Generationen

| Generation | Status | Datei | Bindung |
|---|---|---|---|
| `us-security-master-1.1.0` (`26c82617…`) | **ERLEDIGT**: produktiv und eingefroren | Produkt `quant/data/market/security-master/us-security-master.json`, Kopie `quant/frozen/security-master/us-security-master-1.1.0.json` (gleicher Git-Blob) | V7–V13c, Demos, Katalog-Generation 1, Vorschau-Bundle |
| `us-security-master-1.3.0` | **BLOCKIERT**: Owner-Freigabe | erst nach dem produktiven Lauf | neue Research-Generationen, nur ausdrücklich |

- **Register** `quant/config/security-master-generations.json`, Auflösung über `quant/engines/security-master-generation.cjs` (fail closed). Tests MG-1…6, SMF, MCH.
- Research-Loader mit Evidenz-Optionen lesen immer 1.1.0. Der Produkt-Adapter (`weekly-real-adapter.cjs`) bleibt bytegleich und liest den Produktstamm.
- **Aufholungslauf 11.11.2026:** Der Stamm stand seit 04.11. (Anbieterbewegung über G7); die Freigabeliste `docs/data/security-master/refresh-approved-changes-2026-11-11.json` (Erzeuger `build-security-master-approval-list.mjs`) nimmt 389 Deaktivierungen und 235 Eignungswechsel auf, 3 Titel (TCGL, WBD, REE) waren zunächst nicht von der Gate-Zählung ausgenommen und sind nachgeprüft (WBD vollständig belegt, REE und TCGL nur noch im Freiverkehr, kein Gegenbeleg; Stand `refresh-hold-2026-11-11.json`). „Zurückgehalten“ heißt nur: nicht aus der Zählung genommen, die Deaktivierung steht im Stamm. Regel: ein konstanter fortgeschriebener Anbieterkurs nach dem Ende ist Anbieter-Fortschreibung und kein Handel, nur eine sich bewegende Reihe blockiert (gleich im SEC-Delisting-Register); Dispatch `security-master-weekly.yml` mit `freigabe=<Datei>`.
- **Umklassifizierung bei gleicher Version (Steuerung 03.12.2026):** Liefert der Anbieter bei unveränderter Klassifikator-Version mehr Typwechsel als G7 erlaubt, gibt eine Umklassifizierungsfreigabe (`--approved-reclassifications`, Erzeuger `build-security-master-reclassification-list.mjs`, nur Ziel ETF mit unabhängigem Beleg je Titel, gebunden an Version und SHA-256 des Ausgangsstamms) genau diese Wechsel frei. Das Gate übernimmt den Stamm als Ganzes, nicht gelistete Wechsel zählen gegen die unveränderten Grenzen (G7), und G8 bleibt unverändert. Erster Fall: 106 Titel EQUITY_COMMON → ETF aus Lauf 46853480969 (`docs/data/security-master/refresh-reclassification-2026-12-02.json`, alle schon im Eignungslauf ETF/EXCLUDED, kein Eintritt und kein Austritt im Produktuniversum); Dispatch mit `umklassifizierung=<Datei>`.
- **Nachlauf 03.12.2026:** Der übernommene Wochenstand (Lauf 47057724015) nahm SST mit: Austrittsgrund ist formal „ETF“ (Tiingo führt das Kürzel nur noch für eine ETF-Zeile an NYSE ARCA), tatsächlich Wechsel in den Freiverkehr (System1, Form 25 vom 23.11.2026, Handel an der NYSE ab 01.12. ausgesetzt, ab 02.12. OTCQB „SSTO“; 8-K 0001805833-26-000066). Seit 03.12. stößt `security-master-weekly.yml` nach jedem übernommenen Stamm die Materialisierung an (wie der Eignungslauf), damit die Survivorship-Zählung der Backtest-Zertifizierung nicht bis zur Nacht vom Stamm abweicht.
- **Anbieterfehler Startdatum 2025-11-05 (Quant 23.12.2026):** Der Wochenlauf 23.12. (51300473444) blieb in G7 hängen (122 canonical_id-Wechsel, 55 Deaktivierungen, 58 Eignungswechsel). Ursache ist die Tiingo-Liste: 109 gelieferte Zeilen beginnen jetzt am 2025-11-05 (Stamm 16.12.: 2), darunter Listings erst ab 2026 und aktive Nasdaq-Titel, die der Anbieter mit Start = Ende = 2025-11-05 beendet (FULC, NXTC, DRMA; SEC: aktiv). Der Generator erklärt 81 von 122 Wechseln als freigabefähig; 41 bleiben über der Grenze 25. Entscheidung: keine Sonderfreigabe, denn sie schriebe falsche Startdaten in die Kennungen und deaktivierte aktive Titel. Der Stamm bleibt auf dem 16.12., bis der Anbieter korrigiert; hält der Fehler an, kommt ein eng gefasstes Register (Startdatum 2025-11-05 mit SEC-Gegenbeleg, Vorzeile bleibt). Die Aufnahme von VRSA wartet auf den nächsten grünen Wochenlauf.
- **Anbieterfehler-Register (Quant 28.12.2026):** Der Fehler hielt an (28.12.: 746 USD-Zeilen mit Start 2025-11-05, Probelauf 52254415192: 129/65/66). `quant/config/security-master-provider-anomaly.json` (befristet bis 28.02.2027) lässt den Stamm-Erzeuger für Bestandstitel ohne eigene Zeile an diesem Datum die Anomaliezeilen verwerfen und die Vorzeile halten (`scripts/market/lib/security-master-provider-anomaly.mjs`): Ende aus der Anomaliezeile nur für aktive Vorzeilen, keine Reaktivierung, keine erfundene Anbieterzeile für Bestandszeilen ohne Anbieterzeile. Probe gegen den Stamm 16.12.: G7 129/65/66 → 22/29/30, PASS ohne Sonderfreigabe; die 29 Deaktivierungen sind gealterte Enddaten (im Produkt BOW, DV, PCRX, bei der SEC nicht mehr gelistet). Danach Wochenlauf mit commit, dann VRSA.
- **Cache-Fehltreffer im Marktdaten-Refresh (30.12.2026):** Am 29.12. fehlte der Runner-Cache der Arbeitsablage. Der Import holte daraufhin alles kalt neu bei Tiingo, und für 39 Titel im Umfang kam nur eine Rumpfhistorie zurück (Startdatum-Anomalie, AHT 16 statt 1.001 Bars). Der Publisher wollte ihre Discover-Reihen löschen, und der Forschungsreihen-Schutz brach zu Recht ab. Teil B2 (sichern und löschen) gilt nur für Reihen außerhalb des Umfangs und ist hier nicht der Weg. Entscheidung: Bei einem Fehltreffer holt `market-data-refresh.yml` zuerst die dauerhafte Ablage (RECOVERY + `sync-history-store.mjs --pull`). Danach kürzt `trim-restored-window.mjs` die geholte Ablage auf das Abruffenster des Imports. Ohne diesen Schritt kam am 30.12. (Lauf 52686743544) die Ablage ab 1990 zurück, und an der Naht des anders bereinigten Vorlaufs sperrte der Faktorlauf 386 statt 6 Titel. Dadurch fehlten 361 Aktienseiten. Der Cache-Präfix ist jetzt `discover-market-cache-v3-`, damit keiner der beiden verdorbenen Stände (Rumpfhistorie, lange Ablage) mehr geladen wird. Die Ablage hält nur Kurse, keine Herkunft. Deshalb gibt eine zurückgeholte Reihe ohne `fetchedAt` ihre letzte Kerze ab, und der Import holt sie mit Herkunft neu. Der Schritt läuft auch bei einem Cache-Treffer (30.12.: golden-preview `updatedAt` null, `INVALID_SIGNAL_PROVENANCE`).
- **Wächter gegen Massenverlust (30.12.2026):** `scripts/market/assert-no-mass-loss.mjs` gehört zu Gate B und verhindert den Commit, wenn Faktorzeilen, Peer-Taxonomie oder Aktienseiten gegenüber dem ausgecheckten Stand mehr als 50 Titel verlieren, die noch im Umfang sind, oder wenn einer golden-preview-Reihe die Herkunft fehlt. Die Schwelle folgt den 57 Läufen vom 17.10. bis 30.12.2026: In 55 verlor kein Bestand mehr als 13 Titel, darüber lagen nur der Vorfall (394) und der 16.11. (234 auf einmal als veraltet gesperrt). Ein gewollter Massenabgang braucht den befristeten Eintrag `massLoss.exception` in `quant/config/eod-publish-gates.json`.
- **V10 und INM (11.11.2026):** Der Anbieter hat im Stamm-Lauf (Commit 39f2075) die inaktive Altzeile `tiingo:NASDAQ:INM:2020-11-12` fallen lassen (`HISTORICAL_ROW_DROPPED`), INM hat damit im Produktstamm nur noch eine Zeile und ist nicht mehr mehrdeutig. `quant/tests/v10-population.test.mjs` führt dafür eine ausdrückliche Ausnahmeliste (`AMBIGUITY_RESOLVED`, genau `ref_INM`); der V10-Satz bleibt unverändert und ist bei der nächsten V10-Überarbeitung als „aufgelöst“ zu bewerten.
- Gate, Freigabeliste und Ablauf stehen in `docs/data/SECURITY_MASTER_WEEKLY.md`, `docs/data/security-master/SECURITY_MASTER_GENERATIONS.md` und in der Freigabevorlage (PR #1240).

### B3. PIT-Identitäten, Survivorship, Delistings, Kapitalmaßnahmen (ERLEDIGT)

- **Identität** nur über `core/identity.js` (ADR-001): `securityId` `ref_<TICKER>`, `instrumentId`, `issuerId`.
- **Ticker-Wiederverwendung:** `quant/config/ticker-reuse-quarantine.json` mit 13 Titeln, unter denen heute ein ETF handelt.
  - Sie sind in Discover, Screener, Supertrader, Quant (Verzeichnis, Faktoren, Radar, Suche), Technical und Watchlist ohne alte Identität.
  - Gespeicherte Watchlist-Einträge werden nie nach Ticker neu zugeordnet.
  - EDVA wird als Umfirmierung geführt (Register `security-master-duplicate-resolution.json`).
- **Evidenz-Register** im Research-Loader: Identität (V10/V12/V13), Kapitalmaßnahmen (`research-ca-evidence.cjs`), Lebenszyklus.
- **Eine Preiswahrheit** (ADR-002): Split-Faktoren aus `return-series.js#splitFactors`.
- **Delistete Titel** (`docs/archiv/quant/BACKTEST_DELISTED_INTEGRATION.md`):
  - Register `v13/delisted/register-1.0.0.json` mit 1.675 QUALIFIED, `v13b/hist/register-1.1.0.json` mit 1.688;
  - Reihen hashgebunden im privaten Archiv;
  - Profile `V13_DELISTED_F1`, `F1C`, `V13B_DELISTED_F1W`;
  - Schritte D1–D7 sind LANGFRISTIG.

### B4. Historische Populationen und Abdeckung

- **Profile** in `scripts/quant/research/research-population.cjs`: `PRODUCT_DEFAULT` (Produktstamm) sowie V10_PRIMARY bis V13B (1.1.0).
- **Abdeckung je Lauf** steht im Ergebnis: `population`, `dataQuality.coverage`, `inputHashes`.

- **Nachfolge-Emittent mit neuer CIK (Steuerung 19.12.2026, VBNK → VRSA):** Ersetzt ein neuer Emittent die Klasse per 8-K12B (Rule 12g-3, Holding-Reorganisation), verlässt der alte Titel das Produkt über Regel B mit `SUCCESSOR_ISSUER` (`quant/config/listing-ended-evidence.json`; nur 8-K12B auf sec.gov, ausdrücklicher Tausch der Klasse, Nachfolger-CIK, -Kürzel und Zitat), und der Nachfolger kommt über eine Freigabeliste (`eligibility-expansion-*`) mit eigener Reihe; die Historie wird über den CIK-Wechsel nicht verkettet (ADR-009 gilt unverändert).
- **Regel B mit Anbieter-Fortschreibung (Quant 28.12.2026, MKTX/IRDM, Owner 27.12.):** Nach einer Übernahme schreibt Tiingo den letzten Schluss unverändert fort (MKTX 167,12 seit 17.12., IRDM 48,46), die Reihe läuft also scheinbar weiter und Regel B griff nicht. Mit Registereintrag gilt jetzt der Beginn des konstanten Endlaufs als Ende, wenn er höchstens `GRACE_DAYS` nach dem Stichtag beginnt und mindestens `FORWARD_FILL_MIN_RUN` = 3 Punkte lang ist (`apply-ended-listings.mjs#judgeEnded`, Evidenz `providerForwardFill`). Ohne Register ändert sich nichts. Belege: 8-K Item 2.01/3.01 und Form 25-NSE beider Emittenten. Probelauf: genau 2 Abgänge, Produkt 5.753 → 5.751.
- **Deckungskennzahlen, Neuabnahme 18.12.2026:** gegen die Messung vom 17.12. (Lauf 49992067416): 5.761 Titel, 5.760 Charts, 5.336 technisch bereit, 7.833 R2-Reihen. Seit der vorigen Abnahme (5.783) 23 belegte Abgänge und RITR als Wiederaufnahme (Stamm wieder aktiv). Belegte Abgänge nach der Messung nimmt die tägliche Prüfung selbst an (BELEGTER_ABGANG, aus #2787); gegen die Deckungsmessung gilt dabei die Abnahme selbst, solange die Messung den Abgang noch nicht kennt (`messungs_abnahme`). Der Dauerabgleich alter Abgänge gegen die Eignung entfällt: Eine Wiederaufnahme ist kein Fehler, sondern ein Zugang für die nächste Abnahme.
- **Deckungskennzahlen, Neuabnahme 06.12.2026:** Produkttitel 6.340 → 5.786, darstellbar 6.335 → 5.785, technisch bereit 5.700 → 5.349, R2-Reihen 7.831 → 7.833 (Messung Lauf 47615715978). Jede Abweichung je Titel erklärt: 555 belegte Abgänge (313 Notierung beendet laut Stamm, 205 ruhende Notierungen, 26 Übernahmen/Nachfolgen/Delistings, 8 Anleihen/ETF, 1 Kürzelwechsel), 1 Zugang (AETR), ANT jetzt mit Reihe, 9 Titel über 300 Bars gealtert. Die Herleitung steht maschinenlesbar in `quant/config/product-universe-acceptance.json#herleitung` und wird in `test_canonical_market.py#NeuabnahmeTests` geprüft; eine künftige Abnahme ändert nur diese Konfig.
- **Deckungskennzahlen, Neuabnahme 06.11.2026:** Produkttitel 6.686 → 6.308, darstellbar 6.683 → 6.305, technisch bereit 5.644 → 5.655 (R2-Reihen 7.802 unverändert); jede Abweichung je Titel erklärt (`coverage-delta.mjs`, Lauf 42201411281). Entscheidung Steuerung 06.11. nach dokumentierter Empfehlung: Grenzfälle der 300-Bar-Schwelle zählen über den letzten Datentag der Messung (aus der Messung abgeleitet, hier 06.10.2026), nicht über den Stichtag. Konstanten in `scripts/quant/tests/test_canonical_market.py#ABGENOMMEN`.
- **Deckungsabweichung bei Nachfolger-Tickern (03.12.2026):** Ein registrierter Nachfolger (`quant/config/ticker-successions.json`), dessen eigene Reihe genau am Stichtag des Wechsels beginnt und der nach der Aufnahme nachgeladen wurde, gilt im Chart als `SUCCESSOR_BACKFILLED` (Fenster 90 Tage ab Stichtag); Anlass AETR, Pipeline-Lauf 46843798788.

### B5. Forschungsergebnisse V10–V13c (ERLEDIGT, nicht wiederholen)

| Studie | Befund |
|---|---|
| V10 (`docs/quant-recovery/BACKTEST_V10_FINAL.md`) | Daten und Studien erweitert, 0/6 zertifiziert |
| V11 (`ALPHA_DISCOVERY_V11.md`) | keine robuste Kante über SPY nach Holm |
| V12 (`DATA_QUALITY_V12_FINAL.md`) | frühere Überrendite war ein Survivorship- und Gleichgewichtungseffekt |
| V13 (`DATA_QUALITY_V13_FINAL.md`) | Delistings ab 2010 ändern die Ergebnisse um Zehntelprozentpunkte |
| V13b / V13c (`HANDOVER_V13.md` §10.4) | Hauptergebnisse unverändert; 0 SPY-Zellen signifikant |

Alle Ergebnisse unter `docs/quant-recovery/**` sind eingefroren (Freeze-Manifest `docs/data/security-master/v130-quant-freeze.json`, Test SMF-1).

### B6. Privates V13-Archiv

Siehe **Abschnitt F**: Stand der Archivgeneration und Wiederherstellung.

---

## C. Technik

### C1. Runner und Ergebnisvertrag (ERLEDIGT)

- **Runner:** `scripts/quant/research/backtest-runner.cjs` (backtest-runner-1.0.0). Spec `backtest-runner-spec-1.0.0`, Ergebnis `backtest-runner-result-1.0.0`.
- **Umschlag:** `backtest-result-2.0.0` (`quant/engines/backtest-result-contract.cjs`, Doku `docs/quant/BACKTEST_RESULT_CONTRACT_V2.md`, `BACKTEST_RUNNER.md`).
- **Unabhängige Gegenrechnung:** `scripts/quant/verify-backtest-runner.py`.
- **Zertifizierung:** `scripts/quant/build-backtest-certification.mjs` → `quant/data/product/backtest-certification-v1.json`, geprüft von `quant/engines/backtest-certification.js`.

### C2. Katalog und Vorschau

- **Katalog-Generation 1** (`docs/quant/backtest-catalog/`, ERLEDIGT):
  - 21 Auswahlen: 20 im Zustand A, 1 im Zustand B; alle `NOT_CERTIFIED`;
  - `catalogHash` `7ea6383e…`, an 1.1.0 gebunden;
  - Python-Gegenrechnung 560.140/0;
  - wird nie überschrieben und mischt keine Generationen.
- **Spec-Builder:** `scripts/quant/research/backtest-spec-builder.cjs` (Vorlagen, Kostenvorgaben, sichere Fehlercodes).
- **Demos:** `docs/quant/backtest-demos/` (16 Fälle). Aktualitätswächter `check-backtest-demo-freshness.cjs --strict` in Quant CI.
- **Vorschau-Bundle:** `scripts/quant/research/export-backtest-review-bundle.cjs --check`, `bundleHash` `aefb5942…`.
  - Nach jedem Neubau von Demos oder Lesemodell wird das Bundle im selben PR neu exportiert.
- **Abnahmeprotokoll:** `scripts/account/backtest-review-acceptance.mjs` (61 Prüfungen).

### C3. Wichtige Workflows und Secrets (nur Namen)

| Workflow | Auslöser | Zweck | Secrets |
|---|---|---|---|
| `quant-ci.yml` | Push/PR auf Quant-Pfade | Tests, Demo-Aktualität | `TIINGO_API_KEY`, `VU_HISTORY_S3_*` |
| `research.yml (Teil v13-archiv, vormals quant-v13-archive.yml)` | Commit-Marke `[v13-archive:<modus>]` | privates Archiv (put/get/verify/keycheck/restore/demos/catalog …) | `V13_ARCHIVE_PRIVATE_KEY`, `VU_HISTORY_S3_*` |
| `security-master-weekly.yml` | nur manuell | Stamm-Neubau, Gate, optional Commit | – |
| `market-data-refresh.yml` | täglich 22:30 UTC, manuell | Kurse, Faktoren, Discover, Nachtkette (Technical, Supertrader, Im Blick) | `TIINGO_API_KEY`, `VU_HISTORY_S3_*` |
| `long-series.yml` | Zeitplan, manuell | lange Wochenreihen | `VU_HISTORY_S3_*` |
| `technical-world.yml` | Nachtkette, Rückfall-Zeitplan, manuell | Technical-Screener | – |
| `product-intelligence-materialization.yml` | Nachtkette | Setup-/Signal-Backtests, Zertifizierung, Evidenz | – |
| `account-ci.yml`, `account-production-auto.yml` | `konto/**`, `workers/vu-account/**` | Tests, Browser-QA; automatisches Ausrollen von Worker und Migrationen nach `main` | `VU_ACCOUNT_SUPABASE_*` u. a. |
| `pages-release.yml` | nach `main` | Auslieferung; schließt `workers/*/data/`, `docs/`, `scripts/` aus | – |

### C4. Integrität, Freeze, Reproduzierbarkeit

- **Freeze und Generationen:** `security-master-v130-freeze` (SMF-1…7), `security-master-generations` (MG-1…6), `security-master-content-hash` (MCH).
- **Katalog und Vorschau:** `backtest-catalog`, `backtest-preview`, `backtest-review-bundle`, `workers/vu-account/tests/backtests.test.mjs`, `konto/tests/backtest-review.test.mjs`.
- **UI-Sperre:** `backtest-consolidation-boundary` und `ui-protection-revisions` (UIP-1/2, nach #1236).
- **Isolation:** `node scripts/quality/check-test-isolation.mjs`.
- **Volle Suiten:** siehe `CLAUDE.md`. Stand `main` am 02.11.: Quant 3857/0, Core 308/0, Technical 61/0, Discover grün nach #1239.

### C5. Offene PRs

Liste mit Abhängigkeiten in `quant-handover.json` (`openPullRequests`). Wichtig:
- **#1227** Aktivierung der Vorschau: nur nach Owner-Freigabe.
- **#1242** iPhone-Layout der Vorschau: empfohlen vor dem Praxistest.
- **#1236** NVDA-Browser-QA mit versionierter UI-Sperre.
- **#1240** Freigabevorlage 1.3.0.
- Archiv-Generation 2: siehe F.
- **#1119** Statuskorrekturen: erst nach 1.3.0.
- **#1203** Sitzungsübergaben.
- Supertrader-PRs (`*-jnejw3`): gehören dem bisherigen Supertrader-Chat, nicht überschreiben.

---

## D. Produktintegration

**Direkt integrierbar, über bestehende Schnittstellen:**
1. **Backtest-Ergebnisse auf `#/backtest`:**
   - Weg: Research-Adapter (`quant/api/backtest-research-adapter.js`) bzw. Vorschau-Dienst, Ergebnisvertrag v2.
   - Daten: Katalog (vorgerechnet, hashgebunden).
   - Darstellung: `QXBacktest` und `QXEvidence` aus `quant/app/page-backtest.js` und `page-evidence.js`.
   - Hürde: Diese Dateien sind byte-gesperrt. Änderungen nur als eigener PR mit Owner-Freigabe und einer Revision in `docs/quality/ui-protection-revisions.json`.
2. **Die interne Vorschau** ist der Probelauf dieser Integration; dieselben Daten und dieselbe Darstellung der Nachweisart.

**Noch Daten oder Entwicklung nötig:**
- Zertifizierung je Art (Gates in `backtest-certification.js`): Setup-OOS-Segmentierung A1–A6 entschieden 04.11.2026 (Zeit bis etwa 2028-01), Faktor-Historie bis frühestens 2028.
- Delistete Titel in finanzierten Signal- und Strategie-Läufen (D4, D5) sowie im Faktorpanel (D7).
- Rechnen auf Abruf: heute nicht vorhanden. Alles nicht Vorgerechnete heißt „nicht vorgerechnet“.

**Für eine öffentliche Produktfreigabe tatsächlich erforderlich:**
1. Owner-Praxistest der Vorschau (Abschnitt G).
2. Entscheidung, welche Arten mit welcher Kennzeichnung öffentlich sichtbar werden. Ohne Zertifizierung nur als „Forschung, nicht zertifiziert“, wie in der Vorschau.
3. UI-Integration in `#/backtest` (gesperrte Dateien, eigener PR mit Revision).
4. Lizenz: Für abgeleitete Ergebnisse ist sie gedeckt; Rohdaten-Downloads sind ausgeschlossen.
5. Eigene Owner-Freigabe der Veröffentlichung.

---

## E. Offene Entscheidungen des Owners

| Entscheidung | Stand | Vorbereitung |
|---|---|---|
| Security Master 1.3.0 produktiv | BLOCKIERT, Freigabe nötig | #1240; Arbeitspaket H1 |
| V13-Archivgeneration 2.0.0 übernehmen (#1241), Leser umstellen, danach Löschung von 1.2.0 | BLOCKIERT, Freigabe nötig | F |
| Interne Aktivierung der Vorschau | BLOCKIERT, Freigabe nötig | #1227, Abschnitt G |
| Öffentliche Backtesting-Integration | LANGFRISTIG, nach Praxistest | D |
| Setup-OOS A1–A6 | ENTSCHIEDEN 04.11.2026, umgesetzt (methodology 1.1.0) | `docs/quant/SETUP_OOS_DECISION_A1_A6.md`, `SETUP_OOS_EVALUATION.md` |
| #1119 (132 SEC-Statuskorrekturen) | zurückgestellt bis nach 1.3.0 | – |
| #1236 merge, #1242 merge | Freigabe nötig | geprüft |
| SF8-Tageslauf einschalten | Supertrader-Welt | – |

**Produktfremde Fehler (nicht Quant, für die zentrale Koordination):**
- **Discover Frontend Quality Gates**, rot seit 30.10.:
  - `browser-qa-direct`: Die Europa-Route Rheinmetall (`/discover/#/s/EUROPE/ref_RHM_DE_XETR`) zeigt „Europa noch nicht verfügbar“. Zu klären ist, ob Europa bewusst gesperrt ist (dann ist die QA-Erwartung veraltet) oder ob ein Datenfehler vorliegt.
  - WebKit 390 dark: „Range context missing“.
- **Supertrader Production Smoke:** Research-Kandidaten ohne veröffentlichten Stand.
- **Social CI:** rot seit 30.10.

---

## F. Privates V13-Archiv: Generation und Wiederherstellung

**Befund (02.11.2026):** Die frühere Schlüsselerzeugung (`openssl rand -out … 32` und `-pass file:`) kürzte die Passphrase am ersten `\n` bzw. NUL. Die Erzeugung für neue Archive ist seit #1238 auf `main` behoben (Hex-Passphrase).

**Schlüsselprüfung aller Teile** (Läufe 41398544194 und 41399813949). Ausgegeben wurden nur Längen, nie Schlüsselbytes.

| Generation | in R2 | Teile | schwach (< 32 B) | betroffen |
|---|---|---:|---:|---|
| 1.0.0 | nie hochgeladen | 6 | 1 | v13b-hist (3 B) |
| 1.1.0 | nie hochgeladen | 7 | 2 | v13b-hist (31 B), v13b-f1w (16 B) |
| **1.2.0** | **ja**, aktuell gelesen | 8 | 1 | v13-raw (18 B, also 144 Bit) |
| **2.0.0** | **ja**, neu | 8 | **0** | alle 64 Zeichen |

Kein hochgeladener Teil hatte je eine leere Passphrase.

**Neue Generation 2.0.0** (PR **#1241**, nicht gemergt):
- **Erzeugung, Lauf 41398712451:**
  - 1.2.0 aus R2 wiederhergestellt und jede Datei gegen Manifest 1.2.0 geprüft;
  - mit Hex-Schlüsseln neu verschlüsselt (`seal-part.sh` mit Rundlaufprüfung);
  - nur unter dem neuen Präfix `research-snapshots/quant-v13/archive-2.0.0/` hochgeladen;
  - vor jedem Upload per HEAD geprüft, ob das Objekt existiert, dann Abbruch. Kein Objekt wurde überschrieben, der alte Präfix nur gelesen.
- **Unabhängige Wiederherstellung, Lauf 41399476800**, auf einem anderen Runner:
  - 8/8 Teile, 11.616 Dateien;
  - bytegleich zum Inhalt von 1.2.0;
  - alle Schlüssel 64 Zeichen.
- **Manifest:** `docs/quant-recovery/v13-archive-gen2/manifest-2.0.0.json`, in einem neuen Verzeichnis, weil SMF-1 neue Dateien in eingefrorenen Verzeichnissen verbietet.
- **Secrets:** nur die vorhandenen Namen (`V13_ARCHIVE_PRIVATE_KEY`, `VU_HISTORY_S3_*`). Es sind keine neuen Schlüssel oder Rechte nötig.

**Alte Generation 1.2.0 bleibt unverändert erhalten.** Für eine spätere Löschung sind nötig:
1. #1241 mergen;
2. die Lesemodi (`restore`, `demos`, `catalog`) in einem eigenen PR auf 2.0.0 umstellen und prüfen;
3. die Owner-Entscheidung zur Löschung, als eigener Schritt; der Speichertreiber blockiert Löschungen.

**Speicher:** Der Bucket liegt bei etwa 7,78 GB von 8 GB kostenfrei. Eine weitere vollständige Generation passt erst nach der Löschung von 1.2.0.

**Wiederherstellungsweg:** Commit-Marke `[v13-archive:get|restore]` bzw. `[v13-archive:verify2]` für 2.0.0, siehe `docs/quant-recovery/v13/archive/README.md`. Der private Schlüssel liegt nur im Actions-Secret `V13_ARCHIVE_PRIVATE_KEY`.

---

## G. Praxistest der Backtesting-Vorschau (Owner)

**Stand 02.11.: technisch vollständig vorbereitet.**

**Echter Browserdurchgang aller 21 Auswahlen** auf Desktop (1440 px) und iPhone (390 px) in der lokalen Simulation:
- Alle sechs Arten werden dargestellt.
- Jede Auswahl zeigt ihre Nachweisart: Studie, Simulation, Rekonstruktion bzw. „Nicht gerechnet“ für den Zustand B.
- Abschnitte je Ergebnis: Rendite, Risiko und Drawdown, Kosten, Benchmark, Datenqualität und Abdeckung, historische Population, Einschränkungen, Grenzen, Zertifizierung.
- Überall „nicht zertifiziert“, nirgends eine Zertifizierungsbehauptung.
- „nicht vorgerechnet“ für andere Kombinationen.
- Ohne Rolle gesperrt, ohne Daten.
- Desktop: keine Konsolenfehler, kein seitliches Scrollen.
- **iPhone-Befund:** Lange Codes verbreiterten die Seite. Behoben in **#1242**, die Prüfung ist jetzt Teil der Browser-QA.

**Zugang:** live geprüft.
- Worker 404 ohne Schalter, auch mit gefälschtem Token; fremde Herkunft 403; `no-store`.
- Bundle über Pages nicht erreichbar (404).
- Seite `noindex` und nicht verlinkt.

**Einfachster sicherer Weg zum Praxistest (nach Owner-Freigabe):**
1. #1242 mergen.
2. Ein eigenes Prüfkonto registrieren und bestätigen (nicht das Konto mit `pricing_admin`).
3. Rolle `backtest_reviewer` per SQL nur für dieses Konto vergeben (`docs/accounts/BACKTEST_VORSCHAU_AKTIVIERUNG.md` in #1227).
4. #1227 mergen. Der Worker wird automatisch ausgerollt.
5. Auf iPhone und Desktop `https://research.visionuniverse.de/konto/admin/backtests/` öffnen und die Prüfliste in #1227, Abschnitt 7, durchgehen.
6. Danach die Rolle entziehen oder den Schalter per PR zurücksetzen.

Eine zweite Engine oder Anwendung gibt es nicht. Die Seite liest nur den hashgebundenen Katalog.

---

## H. Arbeitspakete für den zentralen Entwicklungs-Chat

| Nr. | Paket | Voraussetzung | Ausführbar |
|---|---|---|---|
| H1 | **Security Master 1.3.0** am selben Tag: Probelauf (`commit=false`), Freigabeliste neu erzeugen, Gate lokal, volle Suiten auf dem Folgestand mit Discover-Neubau, Owner-Freigabe, `commit=true`, sofort Marktdaten-Lauf, Generation 1.3.0 eintragen (Pin-Skript), Nachprüfung | Owner-Datum | ja, Schritte in #1240 |
| H2 | Interne Aktivierung und Praxistest | Owner-Freigabe | ja, G |
| H3 | Archivgeneration 2.0.0: #1241 mergen, Leser umstellen, dann Löschentscheidung 1.2.0 | Owner-Freigabe | ja, F |
| H4 | Öffentliche Backtest-Integration in `#/backtest` | Praxistest, Owner-Freigabe, UI-Revision | Planung |
| H5 | Setup-OOS A1–A6 umsetzen | erledigt 04.11.2026 | |
| H6 | #1119 nach 1.3.0 | H1 | |
| H7 | Katalog-Generation 2 gegen 1.3.0 (neues Verzeichnis) | H1 | optional |

**Zuständig für H1–H7:** der zentrale Claude-Code-Chat. Jede Ausführung braucht weiterhin die ausdrückliche Owner-Freigabe; eine Freigabe für ein Paket erweitert nicht den Scope eines anderen.

**Offene Quant-PRs als Folgearbeiten:**

| PR | Inhalt | gehört zu | Zustand |
|---|---|---|---|
| #1227 | Aktivierung der internen Vorschau (Schalter Produktion, Testkonto, Prüfliste) | H2 | Draft, nur nach Owner-Freigabe |
| #1242 | iPhone-Layout der Vorschau, Browser-QA mobil mit Ergebnis | H2, vor #1227 | bereit, Owner-Freigabe |
| #1236 | NVDA-Browser-QA, versionierte UI-Sperre (Basis eingefroren) | Qualität | bereit, Owner-Freigabe |
| #1240 | Freigabevorlage Security Master 1.3.0 (Liste am Lauftag neu) | H1 | Draft, Owner-Datum |
| #1241 | V13-Archiv Generation 2.0.0 (Prüfung, neue Generation, unabhängige Wiederherstellung) | H3 | Draft, Owner-Freigabe |
| #1119 | SEC-Delisting-Regel, nachgebessert (11.11.): QRTEB/TRINL (Emittenten- statt Klassenbeleg), FITBI (Börsenwechsel), SHLT (Kurse nach Delisting) an den Quelldaten bestätigt; Register jetzt 0 statt 133 Einträge, kein INACTIVE aus der SEC-Regel; die 132 Statuskorrekturen entfallen | H6 | Code und Register in eigenem PR; Stamm-Übernahme weiter nach H1 |
| #1203 | Sitzungsübergaben 3.0.0–5.0.0 (historisch) | – | optional, nur Doku |

**Arbeitsstände, die nie verloren gehen dürfen:**
- `docs/quant-recovery/**`: eingefrorene Forschung.
- `quant/frozen/` und `quant/config/security-master-generations.json`.
- `docs/quant/backtest-catalog/`.
- Die Archiv-Manifeste unter `docs/quant-recovery/v13/archive/`.
- Die offenen PRs aus C5 und aus `quant-handover.json`.
- Das R2-Archiv (privat, nur mit `V13_ARCHIVE_PRIVATE_KEY` lesbar).

---

## Master Completion 3.0 (Stand 02.11.2026)

Teil Quant Q1/Q2, umgesetzt vom zentralen Claude-Code-Chat ohne Änderung an Gates, Schwellen, Strategien, Security Master, eingefrorenen Daten, gesperrter UI oder `quant/data/**`.
- **Q1 Coverage-Matrix:** [BACKTEST_COVERAGE_MATRIX.md](BACKTEST_COVERAGE_MATRIX.md), erzeugt von `scripts/quant/research/backtest-coverage-matrix.cjs` (6 Arten × 7 Methoden, 21 Katalog-Auswahlen, Gates mit Lösungsweg je Art, Abdeckung, nicht unterstützte Fälle, PIT-Historien, Freigabevorlagen FV-1 bis FV-8). Test `quant/tests/backtest-coverage-matrix.test.mjs` erzwingt `--check`. Befund: 0/6 zertifiziert.
- **P0.5:** `run-backtest.cjs --help`; Ausgabe wird vor dem Schreiben gegen den Ergebnisvertrag geprüft, fail closed.
- **P0.7:** laufzeitfreier Kennzahlen-Hash `scripts/quant/research/backtest-metrics-hash.cjs`; Runner, Demos, Katalog und Bundle bytegleich (`check-backtest-demo-freshness.cjs --strict` CURRENT, Bundle `aefb5942…` unverändert). Runner-Feld: FV-2.
- **P2.1/P2.2:** `scripts/quant/research/pit-snapshot-integrity.cjs --out`: Integrität PASS; frühestens Strategy/Factor 2028-08, Setup 2028-04 (FV-1).
- **Gegenrechnung:** 16 öffentliche Katalogfälle lokal neu gerechnet, Python 16.451 Prüfungen/0 Abweichungen, Kennzahlen 16/16 gleich. Die 5 privaten Fälle brauchen das R2-Archiv (FV-4).

## Master Completion 3.1 (Stand 02.11.2026): P2 Zertifizierungsdefizite

Bericht, Freigabe-Runbooks und FV-1-Analyse: [BACKTEST_P2_DEFIZITE.md](../archiv/quant/BACKTEST_P2_DEFIZITE.md). Keine Änderung an Gates, Schwellen, Runner (`CODE_FILES`), Security Master, `quant/data/**`, eingefrorenen Ständen oder gesperrter UI. Zahlen nur als Research unter `docs/quant/research/`, nicht im Produkt.
- **P3.1:** `scripts/quant/research/survivorship-sensitivity.cjs` (F0 gegen F1 über den unveränderten Runner, gleiche Stichprobe). Der committete Bericht ist `PREPARED_PRIVATE_INPUT_MISSING`, weil die Reihen nur im R2-Archiv liegen. Lauf mit Secret: Runbook R2.
- **P4.1:** `scripts/quant/research/pattern-total-return.mjs` (Gesamtrendite `canonical-total-return-1.0.0` neben Kursrendite, Parität mit dem Runner). Research auf der Golden-Preview: 4/5 Titel, 62 Ereignispaare, Ausschüttungen im Mittel +0,75 Pp je 13-Wochen-Ereignis. Das Gate `returnBasis` liest den Bericht nicht (P4.2, FV-5).
- **FV-4:** `catalog-private-recheck.cjs` (Erwartung der 5 privaten Fälle, Auswertung des Laufartefakts, Abbruchkriterien); `[v13-archive:catalog]` nicht ausgeführt.
- **FV-1:** `setup-independence-readings.cjs`. Unter Lesart A (Monate) ist Setup frühestens 2028-04 möglich, unter B (ISO-Wochen) 2027-03-26. Empfehlung: A beibehalten und das Feld umbenennen, Unabhängigkeit über N_eff als eigene Entscheidung, B nicht.
- **FV-8:** `pit-snapshot-integrity.cjs --fail-on-missing-month --alarm-detail`. Offen ist nur der Workflow-Schritt.
- **Coverage-Matrix** neu gebaut, mit Abschnitt I (Research-Nachweise) und einer Spalte „Research-Nachweis“. Befund unverändert 0/6. Pattern hat jetzt 0 „heute technisch“ und 3 Owner-Blocker.

## PIT-, Identitäts- und Provenienzvertrag (Strang U, Teil 1, 10.11.2026)

Reine Schattenprüfung, Forschung, nicht zertifiziert. Keine Änderung an Engines, Scores, Strategien, Golden-Hashes oder Forschungssperren; keine Holdout-Läufe, keine Anbieterabfragen. Gepinnt in `quant/tests/pit-contract.test.mjs` (18 Vertragsfälle PIT-01…18, drei Befund-Tests PIT-F1…F3, nur synthetische Fixtures). Prüfregel in jedem Fall: eine nur künftige Information verändert keine frühere Entscheidung.

**Vertragsmatrix.** Evidenzklasse: B = belegt (Quelle trägt den Zeitpunkt), R = rekonstruiert (aus Belegen abgeleitet), A = angenommen (Modellregel ohne Beleg).

| Modul | Sichtbar, wenn | effectiveAt | knownAt | observedAt | Listing-Intervall | Herkunft | Evidenz |
|---|---|---|---|---|---|---|---|
| `quant/engines/pit-fundamental-history.js` | `filed <= asOf` (Stichtag **inklusive**), je Geschäftsjahr die jüngste Einreichung ≤ asOf | Geschäftsjahresende (`end`) | Einreichungsdatum `filed` (nur Tag, keine Uhrzeit) | keines | keines | SEC-Consumer-Bundle `annual` | B (filed), A (Tagesgranularität) |
| `quant/engines/portfolio-pit-factors.cjs` | `filed < Entscheidungstag` (asOf = Vortag, **strikt davor**); Frische ≤ 548 Tage | wie oben | wie oben, um einen Tag konservativ | keines | keines | PIT-Modul + Panel-Rohschluss | R (Rekonstruktion, nicht Live-Evidenz) |
| `core/industry-classification.js` | `knownAt <= cutoff`; Datum-asOf endet 16:00 ET (DST ab 1987 kodiert), asOf mit Zeit exakt | nicht belegt (`validFrom/validTo = null`) | frühester belegter öffentlicher Zeitpunkt (UTC, mit Präzision) | `datasetObservedThrough` | über `resolveIssuer` (`validFrom/validTo` je Kandidat) | SEC FSDS/Filing-Header, je CIK | B (Beobachtung), A (Fortschreibung, deklarationspflichtig) |
| `core/identity.js` | nie zeitabhängig | keines | keines | keines | **keines**: `securityId = ref_<TICKER>` | Ticker | A (Ticker ist kein stabiler Schlüssel) |
| `portfolio-backtest.cjs#decide` | Kurs zu t, Historie ≥ riskWindow, `terminal.lastIdx >= t`, Branche gesetzt | Wochenschluss t | Wochenschluss t | keines | `terminal`/erste Beobachtung des Panels | Panel (heutige Dateimenge + V13-Ketten) | R/A |

Lesart der Abweichung „inklusive“ gegen „strikt“: Das PIT-Modul liest am Einreichungstag, die Portfolio-Faktoren erst am Folgetag. Das ist keine Verletzung, sondern eine konservative Variante (Uhrzeit der Einreichung ist im Bundle nicht belegt; `core/industry-classification.js` kennt sie und würde dasselbe Filing am selben Handelstag vor 16:00 ET sehen).

**Befunde (nur gemeldet, nichts repariert; Fachmodell-Änderung = eigener PR mit Vorher/Nachher).**

| ID | Befund | Wirkung | Einordnung |
|---|---|---|---|
| PIT-F1 | **Behoben (11.11.2026, `pit-fundamental-history-1.1.0`).** `visibleAnnual` löste zwei Einreichungen desselben Geschäftsjahres am selben `filed`-Tag nach Eingabereihenfolge auf. Jetzt feste Ordnung: späterer `filed`-Tag, dann lexikografisch größere `accn`, dann größerer Wert. | Vorher/Nachher auf den 5262 Consumer-Bündeln (833.516 Jahreszeilen): 0 Gleichstände, 0 abweichende Werte, also keine Faktor- oder Golden-Hash-Wirkung; nur synthetische oder künftige Eingaben ändern sich (Test PIT-F1). | Determinismus hergestellt, kein Lookahead betroffen. |
| PIT-F2 | **Angeschlossen, opt-in (11.11.2026).** Das Panel trägt optional `sectorAt` (Branche je Woche aus `core/industry-classification.js`, `knownAt <= Wochenschluss 16:00 ET`); `portfolio-backtest.cjs#decide` nimmt `sectorAt[t]` statt der heutigen `sector`. Fortschreibung deklariert: höchstens 1100 Tage (Entscheidung 11.11.2026, `PIT_SECTOR_MAX_AGE_DAYS`); alles außer `OBSERVED` bleibt unbekannt und der Titel fällt an dem Tag heraus. Aktivierung: `buildPanel({ pitSector: true })` bzw. `model-portfolios.cjs --pit-sector`. Ohne Opt-in unverändert (eingefrorene Läufe, Golden-Hashes, Holdout). | Vorher/Nachher auf dem Panel 2012–2026 (5168 Titel, Preisrendite, Stichtage 2013-06, 2017-06, 2021-07, 2025-06; 14.101 Titel-Stichtage): 12.908 gleiche Branche, **503 andere Branche (296 Titel)**, **690 unbekannt**. Scores und Faktoren **unverändert** (die Branche geht nicht ein); Wirkung nur über Zulässigkeit und Branchengrenze: Ø Universum 3117 → 2968 (−4,8 %). Forschungsläufe (Forschung, nicht zertifiziert, RISK_PARITY): quality-compounder CAGR 2,92 % → 2,48 %, MDD −35,2 % → −37,3 %; momentum-leader 0,67 % → 0,89 %, −41,3 % → −39,7 %; garp 2,98 % → 3,13 %, −39,8 % → −39,0 %. | **Entscheidung (Steuerung, 11.11.2026): `pitSector` bleibt opt-in; das Einschalten ist eine Forschungsentscheidung und gehört in den nächsten Research-Lauf, nicht in einen Nebenbei-PR.** Verletzung für `pitSector: true` behoben. Offen: Der Panel-Bau verlangt weiter eine heutige SIC (Titel ohne heutige SIC fehlen im Universum), und die FF12-Zuordnung ist die bestehende. Die Engine-Version bleibt `portfolio-backtest-1.1.0`, weil der Standardpfad unverändert ist. |
| PIT-F3 | **Teilweise umgesetzt, rückwärtskompatibel (11.11.2026, `core-listing-register-1.0.0`).** ADR-001 Ergänzung A1: stabile Entität = Emittent (CIK), Listing = (Emittent, Ticker, von, bis), Übersetzungsregister `createListingRegister` in `core/listing-register.js` (`OK`/`UNKNOWN`/`AMBIGUOUS`), optionales `listing` je Panel-Titel (Kandidatenfilter, Kollisionsprüfung). `securityId`, Shards und Artefaktschlüssel unverändert. | Schattenprüfung (`scripts/quant/pit-listing-shadow.mjs`): 6461 Listings, 6461 aktive `securityId` lösen auf den richtigen Emittenten auf, 0 falsch, 0 mehrdeutig; 613 Emittenten mit mehreren `securityId`; 0 Ticker-Wiederverwendung im heutigen Stamm. Keine Wirkung auf Faktoren oder Golden-Hashes (kein Panel trägt `listing`). | Builder befüllt `listing` opt-in (`--listing`; 5165/5168 Titel, 0,11 % der Titelwochen außerhalb, Ø Universum 3117,0 → 3115,8); Einschalten ist eine Forschungsentscheidung für den nächsten Research-Lauf. Offen (ADR): Panel-Kette über Tickerwechsel (Schatten: 0 Kandidaten im heutigen Panel), Migration der Artefaktschlüssel, vollständige Historie beendeter Titel (Survivorship bleibt `POPULATION_IS_TODAYS_FILES…`). |

Nicht verletzt (durch Test belegt): verspätetes Filing (PIT-01), Restatement (PIT-03/04), Aktienzahl und Frischegrenze (PIT-05), Split nach t (PIT-06; Marktkapitalisierung nimmt den Rohschluss, ADR-002), Filing ohne Datum (PIT-07), SIC-Wechsel und Handelsschluss in Winter- und Sommerzeit (PIT-08/09), Fortschreibung nur deklariert (PIT-11), Delisting nach t (PIT-16), Kurse nach t (PIT-15), Fundamentaldaten nach t im Panel (PIT-17).
## Wochen-Ledger gegen unabhängiges Orakel (Strang U, Teil 2, 10.11.2026)

Reine Schattenprüfung, Forschung, nicht zertifiziert; Engines, Scores und Golden-Hashes unverändert. Das Orakel (`scripts/quant/oracle/ledger_oracle.py`, exakte Bruchrechnung, geschlossene statt bisektierte Lösung der Kostengleichung) buchte 14 synthetische Fälle (W01–W14: Kauf/Halten, Kosten je Seite, Umschichtung, Vollausstieg, Dividende mit Zahltag, Kauf am Ex-Tag, Split 2:1 und 1:5, Split ohne Bestand, Delisting mit Wiedererlös 0,7, Delisting mit Wiederanlage, Dividende ohne Zahltag, Teilinvestition, offene Forderung blockiert Vollinvestition) unabhängig von `research-portfolio.cjs`. Ergebnis: **0 Abweichungen** bei Cash, Equity, Stück, Gebühren, Slippage, Umsatz, Gesamtrendite und Maximum Drawdown (`backtest-metrics.cjs`) bis 1e-9; `UNSETTLED_CASH_NOT_INVESTABLE` stimmt überein. Test: `scripts/quant/tests/test_ledger_oracle.py`. Die Tagesbalken- und Supertrader-Seite samt Abweichungsmatrix, den Befunden U2-F1/F2 und deren Opt-in-Korrektur steht im [Supertrader-Handover](../SUPERTRADER_9_HANDOVER.md) §7.2.

Erlaubte Varianten (kein Fehler): Der halbe Spread wird in `portfolio-backtest.cjs` als proportionaler Abschlag auf den Portfoliowert am Handelstag gebucht; am Handelstag gleicher Wert wie eine Abbuchung je Fill, danach schrumpft der Abschlag auch die Positionen. Differenz = Spread · Positionsertrag / Portfoliowert (bei 10 % Folgerendite und 500 USD Spread auf 1 Mio. USD: 45 USD, 0,45 bp), konservativ. Stops im Wochen-Ledger (`WEEKLY_CLOSE_STOP`) werden auf den Wochenschluss geprüft und zum nächsten Schluss ausgeführt, nie intrawoche; das ist eine andere, bewusst gröbere Semantik als die Tagesbalken-Stops. Der Erlös delisteter Titel ist eine vorregistrierte Annahme je Klasse (`terminalRecovery`).

## Datenstand-Abnahme des Produktuniversums (Strang AK, 13.11.2026)

Entscheidung (Steuerung, 13.11.2026): Die Prüfungen, die die Zahlen des Live-Produktuniversums festschreiben (`scripts/quant/tests/test_canonical_market.py`, sieben Methoden mit `@nur_datenstand`, und der Test der V10-Identitätsbindung gegen den Produktstamm in `quant/tests/v10-population.test.mjs`, Ausnahme `ref_INM`), blockieren keinen Code-PR mehr, weil sie bei jedem Eignungslauf rot wurden (11.11.: drei PRs und main); der Abnahmewert steht in `quant/config/product-universe-acceptance.json`, die Prüfung läuft täglich als Job `abnahme` in `quant-produktionscheck.yml` (`VU_DATENSTAND_ABNAHME=1`), eine Abweichung öffnet am selben Tag ein Alarm-Issue (`[quant-produktionscheck]`), und eine neue Abnahme ist ein PR auf diese Konfig mit Herleitung je Titel.

Belegte Abgänge (Steuerung 09.12.2026, nach Empfehlung entschieden): Die tägliche Abnahme nimmt einen kleineren Stand selbst an, wenn jeder Titel, der seit der Abnahme fehlt (Bezug je Titel: `produktSecurityIds`), in `eligibility.json` mit einem Grund `CONFIRMED_LISTING_ENDED:*`, `CONFIRMED_NON_EQUITY:*` oder `DORMANT_LISTING:*` ausgeschlossen ist und kein Titel dazukam. Sie zieht ihn je Titel von Titeln, Charts und Technik ab und nennt ihn als Hinweis `BELEGTER_ABGANG` (`test_canonical_market.py#belegte_abgaenge`, Tests `BelegteAbgaengeTests`). Rot wird sie nur noch bei Zugängen und unbelegten Abgängen. Anlass: WTIB am 08.12. sowie HAIN und INV am 09.12. waren fachlich richtige Abgänge und mussten trotzdem je per PR nachgezogen werden (#2764, #2784).

Verzeichnisbeleg (Quant 25.12.2026, nach Empfehlung entschieden): Die Zahl der Titel, die allein die Wertpapierbezeichnung der Börse aus dem Produkt hält (`verzeichnisAusgeschlossen`, ETF, Anleihen, ETN), wandert täglich mit dem Börsenverzeichnis, ohne dass sich das Produkt ändert; die tägliche Abnahme nimmt die Bewegung deshalb selbst an und nennt sie als Hinweis `VERZEICHNIS_BELEG_GEWECHSELT`, solange jeder Titel, der die Menge verlässt oder neu in ihr steht (Bezug je Titel: `verzeichnisAusgeschlosseneIds`), in `eligibility.json` mit einem Grund `CONFIRMED_LISTING_ENDED:*`, `CONFIRMED_NON_EQUITY:*` oder `DORMANT_LISTING:*` ausgeschlossen bleibt (`test_canonical_market.py#verzeichnis_beleg_gewechselt`, Tests `VerzeichnisBelegTests`). Rot bleibt der Fall, den die Prüfung fangen soll: ein bisher vom Verzeichnis ausgeschlossener Titel ist nicht mehr ausgeschlossen oder hat keinen belegten Grund (wie MEMY und WTIB im November). Anlass: Issue #3197, rot seit dem 23.12. mit 423 statt 424 (PCHI) und ab dem 24.12. mit 419 (AMPU, ASTY, OSSL, WYFL): fünf eingestellte ETF, die aus dem Verzeichnis fielen und über `LISTING_ABSENT` ausgeschlossen blieben.

## Quant-Frontend: Budget und Befund (Strang AK, 13.11.2026)

Budget je Route in `quant/config/frontend-budget.json` (Messwert vom 13.11. + 25 % KB / + 8 Anfragen / 5 s), geprüft täglich im Quant-Produktionscheck (Überschreitung = Alarm-Issue, kein roter Code-PR). Messung (Übertragungs-KB, kalter Cache): Start 751, Aktie 1010, Chartbild 997, Screener 1183, Technische Lagen 1035, Methodik 618; `release-bundle.js` (296 KB gz) liegt auf 13 von 16 Routen und ist 40–60 % davon. Befund: Die Daten (Namensliste, Screening) werden vom Router schon je Ansicht geladen; ein Paket „Seiten" für `pages.js` (42 KB gz) würde nur sechs Routen um 4–7 % entlasten und fasst Router und Paketweiche an, deshalb nicht umgesetzt. Der größere Hebel liegt im Auslieferungsweg: GitHub Pages liefert alles mit `cache-control: max-age=600` (auch die versionierten `?v=`-Dateien) und gzip statt Brotli und ist nicht konfigurierbar; ein Cloudflare-Proxy mit Cache-Regel (Browser-TTL für `?v=`-URLs) oder die Auslieferung über Cloudflare Pages (`_headers`) ersparte Wiederkehrern das Bündel ganz. Das ist eine Ops-Entscheidung (DNS/Hosting), kein Code.

## Quant-Oberfläche nach App-Konzept 2 (Owner-Freigabe 14.11.2026)

Nur Darstellung, keine Zahl wird neu gerechnet. Start: Suche, „Markt heute“ als Zeiger (alle Maße im Fenster), „Heute bei Quant“ als drei Zahlenkacheln, eigene Aktien als Schiene mit Vorher/Nachher und als Faktor-Landkarte, Schienen, Screener-Einstieg. Auf allen Seiten stehen Dachzeile und Erklärsatz einen Tipp entfernt im Fenster (Knopf neben der Überschrift, trägt den Stichtag), am Seitenende führt die „Weiter“-Karte zum nächsten Ort (`quant/app/ui.js`, `NEXT`); Meldungen zeigen Vorher/Nachher als Balken, der Vergleich zweier Aktien zusätzlich als Netz. Bausteine: `assets/vu-ui.js` (K01–K09 auf `/status/bausteine/`). Nicht umgesetzt, weil es dafür keine Daten gibt: Verlauf der Marktbreite auf dem Start, Zahlenverlauf in den Tageskacheln, Forschungsbalken auf dem Start, Spiel und Punkte.

Die eigenständigen Seiten folgen demselben Aussehen (nur Darstellung): `/quant/musterdepots/` mit dunkler Kopfkachel, den fünf Depots als Schiene, „Alle N“ im Fenster und der „Weiter“-Karte zu den Portfolios, der Abschnitt „Wertentwicklung ab Live-Start“ unverändert; `/quant/markt/` und `/quant/data-inspector/` mit Kopfkachel und Zuständen in Grau und Neongrün (`quant/ui/pages-k2.css`, `quant/ui/pages-k2.js`); `/quant/methodology/` als Kacheln je Vertrag, Zweck und Datei im Fenster. Die Methodik-Seite bleibt erzeugt: Die Vorlage steht in `scripts/quant/build-methodology-index.mjs`, sie lädt jetzt `vu-ui` und läuft bei 320 px nicht mehr über.

## Stufen und Gesamtwert: eine Skala, klare Worte (30.11.2026)

Owner 30.11.2026 („Bitte alles umsetzen.“ zur Prüfung vom 29.11.). Nur Darstellung: kein Score, kein Rang, keine Faktorformel, keine Gewichtung und keine Perzentil-Rechnung ändert sich.

- **Entscheidung Stufen:** Die Stufe einer Eigenschaft (Sehr schwach · Schwach · Mittel · Stark · Sehr stark, Grenzen 25 · 45 · 75 · 90) kommt überall aus der einen Quelle `quant/engines/factor-evidence.js` (`BANDS`, factor-band-2.0.0), also aus dem **Rang** des Werts unter den bewerteten Aktien derselben Eigenschaft, nie aus dem Profilwert selbst. Vorher legten das Profil der Aktienseite (`quant/app/page-stock.js`), das Erklärfenster der Faktor-Landkarte (`quant/app/pages.js`) und die Quant-Kachel auf `/aktie/` (`assets/vu-stock-sheet.js`, `aktie/app.js`) dieselben Grenzen auf den Wert; Liste, Zähler und Startseite (`scripts/home/build-home.mjs`) zählten schon nach dem Rang. Folge am Stand 27.11.2026: bei 3.988 von 4.909 Titeln ändert sich mindestens ein Stufenwort im Profil (2.684 mit Wechsel zwischen stark, Mittelfeld und schwach), bei 1.733 der Zähler der Kachel; die Liste „Stärken und Schwächen“ bleibt bei allen gleich. „Stärke“ und „Schwäche“ heißen die Satzkarten nur noch, wenn die Stufe es trägt, sonst „Höchster Rang“ bzw. „Niedrigster Rang“. Test: `quant/tests/stage-single-source.test.mjs`.
- **Offen (nicht umgestellt):** Die Hervorhebung einzelner Zahlen und Säulen ab Wert 75 in Listen (`assets/vu-ui.js#profileMini`, `quant/app/pages.js#scoreP` und die Vergleichstabelle) ist eine Farbe ohne Stufenwort und ohne Zähler; dort liegt keine Stufe je Zeile vor.
- **Discover ist ein anderer Begriff:** „Stärken und Schwächen laut Kennzahlen“ in Discover (`discover/engines/einordnung.js`) sind Regeln auf absoluten Geschäfts- und Kurszahlen (z. B. Umsatzwachstum, Marge, Jahreshoch), höchstens drei plus zwei, nicht die Quant-Eigenschaften. Die Zahlen dürfen deshalb abweichen (NVDA: Discover 3 · 2, Quant 3 · 0); angeglichen wird nichts. Die Quant-Karte nennt ihre Regel jetzt im Fuß („höher als 75 % der bewerteten Aktien bei dieser Eigenschaft“).
- **Entscheidung Gesamtwert (Wortlaut):** Preisseite, Tarifseite und `docs/accounts/WATCHLIST.md` sagen, was nicht freigegeben ist, nämlich der **gewichtete** Quant-Gesamtscore (`composite`, `compositeAllowed=false`), und was Quant zeigt: den Durchschnitt der Eigenschaften („Gesamtwert (Durchschnitt)“, `vu-profile-mean-1.0.0`), keinen gewichteten Score.
- **Zwei Grundgesamtheiten auf der Aktienseite:** „Rang je Eigenschaft unter bis zu 4.863“ zählt je Eigenschaft alle Aktien mit diesem einen Wert (größte Vergleichsgruppe; andere Eigenschaften haben weniger), „Platz … von 3.579“ zählt die Aktien mit genug gemessenen Eigenschaften für einen Durchschnitt (`quant/engines/profile-mean.js`, mindestens vier). Beide sind jetzt so beschriftet; keine Zahl ändert sich.

## Quant-Rangliste im Aufbau der Aktienseite (17.12.2026, Owner-Auftrag)

Owner 17.12.2026 („wir brauchen eine Quant-Rangliste“, „dann setz es bitte live“). Nur Darstellung von `#/aktien/rangliste` (`quant/app/page-ranking.js`, Stile in `quant/app/stock.css`): Kopf mit einem Satz, „Heute ganz oben“ als Schiene (Platz 1 bis 5), darunter alle Aktien mit Suche, Branchen-Chips, Sortierung und aufklappbaren Zeilen (Profilbalken, Link zur Aktie); die Liste lädt beim Scrollen je 50 Zeilen nach. Sortiert wird weiter nach dem veröffentlichten **Gesamtwert (Durchschnitt)**, kein Wert und kein Rang ändert sich.

- **Entscheidung Schaubild:** Das Schaubild „Hoher Wert, mehr Rendite?“ ist gebaut, erscheint aber nur, wenn `quant/config/profile-mean-bands-v1.json` `PUBLISHED` meldet. Der Lauf zum Gesamtwert auf den Aktien der Liste (PROTOKOLL §4ab) ergab 12,1 / 11,3 / 11,4 / 9,9 / 8,7 % p. a. gegen 15,0 % im S&P 500, also ungeordnet und oben unter dem Markt; nach der vorab gesetzten Regel bleibt es deshalb aus (`WITHHELD`).
- **Quant Score für die Rangliste freigegeben (Owner 19.12.2026, „Ja“ auf die Frage nach Freigabe des gewichteten Scores für die Rangliste):** Neue Methode `vu-quant-score-1.0.0` (`quant/engines/ranking-score.js`): gewichtetes Mittel der vorhandenen Profilwerte mit den `factorWeights` aus `quant-v2.json`; fehlt ein Bereich, zählen die übrigen im Verhältnis ihrer Gewichte, ein Score entsteht ab 60 % belegtem Gewicht (dieselbe Regel wie Score Q25 in der Rückrechnung, Protokoll §4y/§4ab). Der Erzeuger schreibt je Aktie das Feld `weighted` und das Artefakt `factor-evidence-v1/quant-score/ranking.json.gz` (`quant-score-ranking-1.0.0`). Die Rangliste sortiert danach und fällt auf den Gesamtwert zurück, solange das Artefakt fehlt. **Unverändert:** Faktorwerte, Stufen, Gesamtwert (Durchschnitt) auf Aktienseite und Watchlist, und der vollständige siebenfaktorige `composite` (`WITHHELD`, `compositeAllowed=false`), weil der Erwartungstrend keine Daten hat. Preis- und Tarifseite nennen deshalb jetzt den „vollständigen Quant-Gesamtscore mit Erwartungstrend“ als nicht enthalten.
  - **Vorher/Nachher (Datenstand 18.12.2026):** Rangliste nach Gesamtwert 3.571 Aktien, nach Quant Score 2.387 (Plätze unten teils vom Stand des Vortags, Abweichung wenige Ränge); 1.184 Aktien haben keinen Quant Score, fast immer weil „Verdient gut“ fehlt (ohne diesen Bereich sind höchstens 59,5 % des Gewichts belegt) – sie bleiben in der Liste auffindbar, mit „–“ und ihrem Gesamtwert. 43 der bisherigen ersten 100 stehen auch nach Quant Score unter den ersten 100. Erste fünf vorher: EXEL, KNSA, XERS, IDT, KRYS; nachher: KNSA, SLDE, EXEL, ETON, HNGE. Beispiele (Gesamtwert/Platz → Quant Score/Platz): AAPL 72/84 → 81/36, NVDA 71/170 → 67/590, MSFT 66/499 → 68/489, META 75/32 → 76/157, JPM 59/1.354 → 62/903.
  - **Schaubild bleibt aus:** Für diese Liste gilt Q25 im breiten Universum (13,8 / 13,7 / 11,5 / 9,5 / 5,6 %, geordnet, S&P 500 15,0 %). Das oberste Fünftel liegt unter dem S&P 500; nach der Regel der Seite gibt es dann kein Schaubild (`quant/config/quant-score-bands-v1.json`, `WITHHELD`). Der Satz der Seite lautet: Aktien mit hohem Quant Score lagen früher nicht über dem S&P 500.
  - **Aktienseite (Owner 19.12.2026):** Die Kachel zeigt den Quant Score mit Platz (Feld `weighted`), ohne Quant Score weiter den Gesamtwert (Durchschnitt). Der Erklärtext unter der Kachel entfällt auf Owner-Wunsch; Erklärung und Satz zur Rückwärtsprüfung stehen im Hilfe-Knopf der Kachel. Der Test „kein ‚Quant Score‘ in der Oberfläche“ gilt für `page-stock.js` nicht mehr.
- **Offen (Owner):** Die Zahl „oben 15,8 %, unten 5,0 %“ gehört zum gewichteten Score auf den 1.000 größten Aktien. Der gewichtete Score ist im Produkt nicht freigegeben (`compositeAllowed=false`); eine Rangliste danach samt Schaubild braucht die Freigabe in einem eigenen PR. Ein Menüpunkt „Rangliste“ ändert `assets/site-navigation.js` (UI-Schutz) und braucht eine Revision mit Owner-Freigabe.

## Stufen im Verlauf und Leerverkäufe auf `/aktie/` (05.12.2026, Owner-Auftrag)

Anlass: Vergleich mit Market Jury (Stufen-Feed, Score „Short-Druck“). Kein Fachmodell geändert; beide Teile beschreiben, sie werten nicht.

- **Stufen im Verlauf (Datenart `factorMoves`, nur im Release-Bau):** `products/aktie/producer/build-factor-moves.mjs` liest die eingefrorenen Tagesstände `quant/data/product/factor-evidence-history/<Methodik>/` und bildet je Tag die Stufe genau wie die Live-Seite (`FactorEvidence.positionOf` → `bandForPosition`). Abgleich am Stand 04.12.2026: 21.871 von 21.871 Stufen gleich der Live-Datei (Test FM-5). Ausgabe `core/data/factor-moves-v1/` (Scherben je `shardKey`, `feed.json`). Das Quant-Fenster der Aktienseite zeigt je Eigenschaft „Stark seit 12.11. · vorher Durchschnittlich“ und die bestätigten Wechsel, nur wenn die Stufe des Verlaufs der Stufe der Übersicht entspricht. Ändert sich das Produktuniversum nach einem Stichtag, zeigen Stufenwechsel bis zum nächsten Stichtag den veröffentlichten Tagesstand, die Aktienseite die Neuberechnung; die Abweichung steht in `recomputationDrift` (`factor-evidence-v1/summary.json`), FM-5 prüft dann den Ausweis statt der Gleichheit (Steuerung 05.12.2026, Anlass Eignungslauf 15:48, 4.635 von 5.727 Zeilen am Stichtag 04.12.).
- **Entscheidung Bestätigung:** Ein Wechsel zählt erst, wenn eine Aktie drei Tagesstände in Folge auf derselben Seite der bisherigen Stufe liegt (datiert auf den ersten Tag, Ziel ist die nächstgelegene Stufe), weil Momentum sonst rund 60 Titel je Tag an der Grenze hin und her schiebt. Mit der Regel bleiben über die letzten zehn Tagesstände 870 Wechsel in die Spitzengruppe hinein oder aus ihr heraus, davon 387 bei Momentum. Der Feed steht seit 06.12.2026 auf `/quant/`: Block „Stufenwechsel“ auf dem Start (jüngster Tag, lädt erst in Sicht) und die ganze Liste unter `#/aktien/wechsel` (`quant/app/page-moves.js`, Filter Richtung und Eigenschaft, gruppiert nach Tag); UI-Schutz-Revisionen `stufenwechsel-quant-app-app-js` und `stufenwechsel-quant-app-pages-js`.
- **Leerverkäufe (Datenart `shortData`, nur im Datenzweig):** `products/aktie/producer/build-short-data.mjs`, Teil `short` von `pipeline-daily.yml` (Di–Sa 02:19 UTC). Quellen ohne Schlüssel: FINRA Consolidated Short Interest (6 Stichtage), FINRA Reg SHO Daily Short Sale Volume (20 Handelstage), Reg-SHO-Threshold-Listen von Nasdaq, NYSE, NYSE American und NYSE Arca (10 Handelstage). Erster Probelauf am 05.12.2026: 5.323 Aktien, 5.310 mit Short Interest, 5.227 mit Short-Volumen, 3.773 mit Short-Quote, 34 auf einer Threshold-Liste.
- **Geldfluss je Aktie (Datenart `geldfluss`, nur im Datenzweig, Owner-Auftrag 09.12.2026):** `products/aktie/producer/build-geldfluss.py` (Python, SEC-XBRL ohne Schlüssel), Teil `geldfluss` von `pipeline-daily.yml` (Di–Sa 04:47 UTC), Ausgabe `quant/data/product/geldfluss/` (`meta.json`, `rows/<shardKey>.json`), Anzeige auf der Aktienseite im Abschnitt „Woher das Geld kommt“ (`aktie/geldfluss.js`, hell und dunkel). Je Aktie werden der letzte 10-K, der 10-K von vor zwei Jahren und ein neuerer 10-Q gelesen; die Rechenstruktur des Berichts wird vom Nettogewinn aus aufgeklappt und je Knoten geprüft, der Umsatz nach Bereichen aufgeteilt (Teile ergeben genau den Umsatz). Kategorien stehen mit dem letzten Geschäftsjahr fest, nicht aufgehende Jahre fallen weg (beim Blättern verschiebt sich nichts). Inkrementell: je Lauf ein Abruf der Einreichungsliste je Aktie, XBRL nur bei neuem Bericht; der erste Lauf liest alles (Zeitbudget 200 min, Rest im nächsten Lauf). Deutsche Bezeichnungen in `products/aktie/producer/geldfluss-labels-de.json`; neue englische Bezeichnungen nennt `meta.json#labelsWithoutGerman` und werden dort nachgetragen. Ohne Geldfluss bleiben ausländische Emittenten (20-F/40-F, IFRS), Berichte ohne Rechenstruktur und Berichte, deren Einnahmenseite nur als Zwischensumme vorliegt (Grund je Aktie in `meta.json#skipped`). Die SEC-Kennung kommt aus dem Secret `SEC_USER_AGENT`. Abgleich am 09.12.2026 mit den Konsumenten-Fundamentaldaten (S&P 500, Nasdaq 100, Dow Jones): 489 von 509 mit Geldfluss, 13 Abweichungen bei Umsatz oder Gewinn, überwiegend Banken (Gewinn für Stammaktionäre nach Vorzugsdividenden).
- **Entscheidung Short-Quote:** Bezug sind die ausstehenden Aktien aus der Discover-Aktiendatei (`fundamentals.valuation.marketCap.shares`), nicht der Free Float, den keine Quelle hier liefert. Liegt nach dem Stichtag der Aktienzahl ein eindeutiger Split, den Discover nicht eingerechnet hat, bleibt die Quote leer (235 Titel, z. B. CVNA nach dem 5:1-Split vom 08.05.2026). Die Stufe ordnet nur die Höhe ein: unter 5 % gering, ab 5 % erhöht, ab 10 % hoch, ab 20 % sehr hoch. Ein Short-Score im Quant-Modell wäre ein eigener PR mit Vorher/Nachher.
- **Entscheidung Short-Druck (06.12.2026, Owner-Auftrag):** `short-data-1.1.0` trägt je Aktie den Short-Druck `sp` (Wert 0–99, Stufe, Bausteine), berechnet im Short-Erzeuger (`products/aktie/producer/short-data.mjs#addPressure`). Bausteine als Mittelrang unter allen Aktien mit diesem Baustein: Short-Quote 40 %, Days to Cover 30 %, Veränderung zum Stichtag davor 20 %, Short-Anteil am Umsatz Ø 20 Tage 10 %. Quote und Days to Cover sind Pflicht; der Wert ist der Rang der gewichteten Summe. Stufen: ab 90 sehr hoch, ab 75 hoch, ab 45 mittel, sonst niedrig. Er ist kein Quant-Faktor, fließt in keinen Gesamtwert, kein Depot und keinen Anlagestil ein und steht nur im Abschnitt „Leerverkäufe“ auf `/aktie/`. Grund: Ein Rang über mehrere Short-Maße ist leichter zu lesen als die Quote allein (sie ist bei kleinen Werten hoch, auch wenn sie sich schnell eindecken lassen). Vorher/Nachher am Live-Stand vom 04.12.2026 (5.314 Zeilen): vorher kein Wert; nachher 3.773 Aktien mit Wert (Niedrig 1.697, Mittel 1.133, Hoch 566, Sehr hoch 377). Median nach Quotenstufe: gering 27, erhöht 67, hoch 86, sehr hoch 91. Beispiele: GME 79 (Hoch), EBAY 42, AAPL 18, TSLA 15, NVDA 10; CVNA ohne Wert (Quote wegen Split gesperrt).

## Quant Europa: Kursfaktoren in eigener Grundgesamtheit (20.12.2026)

Seit 21.12.2026 keine eigene Seite mehr (Owner: „sonst haben wir wieder verschiedene Ansichten“): europäische Aktien stehen in der Quant-Rangliste (`#/aktien/rangliste?region=alle|europa|deutschland`, Vorgabe „Alle“ seit 21.12.2026, `quant/app/page-ranking.js`) und auf der Aktienseite der Quant-App (`#/aktie/<securityId>`, `quant/app/page-stock-europe.js`); die frühere Seite `/quant/europa/` ist entfernt. Werte und Plätze sind je Region gerechnet (USA bzw. Europa), Kurse in Euro über den zentralen FX-Layer (`row.price.eur`; ohne aktuellen EZB-Kurs bleibt die Börsenwährung mit Hinweis). Artefakt `quant/data/product/europe-quant-v1.json` aus `scripts/quant/build-europe-quant.mjs` (Engine `quant/engines/europe-quant.js`, Lauf `quant-europe.yml` nach dem Europa-Tagesrefresh und der Lückenfüllung).
Entscheidungen (Stand vor europe-quant-2.0.0; seit 21.12.2026 gilt der US-Maßstab, siehe unten): (1) Grundgesamtheit `EUROPE` getrennt von US, Komponenten, Gewichte und Bänder unverändert aus `quant-v2.json`; (2) Eignungstor je Titel: mindestens 253 Schlusskurse, im letzten Jahr mindestens 95 % der Börsensitzungen beobachtet, keine Lücke über 5 Sitzungen, kein ungeklärter Tagessprung über Faktor 1,8 nach Split-Bereinigung, letzter Kurs höchstens 3 Sitzungen alt; jeder Ausschluss nennt seinen Grund; (3) Rechnung in Börsenwährung wie US in Dollar (die EZB-Reihen sind veraltet; Beta gegen DAX enthält bei Nicht-Euro-Titeln den Währungseffekt); (4) Hoch/Tief auf Schlussbasis, kein Volumen; (5) kein Quant Score, solange Fundamentalfaktoren fehlen (Momentum und Risiko tragen 42,5 % des Gewichts, nötig sind 60 %); Beta erscheint, sobald die DAX-Reihe veröffentlicht ist (#3099).
Stand 18.12.2026: 573 von 754 Titeln geeignet.

**Fundamentalfaktoren und Quant Score Europa (21.12.2026, Owner-Entscheid).** Eingabe ist die Fiscal-Projektion `discover/data/europe/fundamentals/<securityId>.json`; `quant/engines/europe-fundamental-doc.js` macht daraus ein `vu-consumer-fundamentals`-Dokument, das unverändert durch `FundamentalInputs.compute` (US-Formeln) läuft. Annahme: Geschäftszahlen gelten 60 Tage nach Quartalsende bzw. 120 Tage nach Geschäftsjahresende als veröffentlicht (Fiscal.ai liefert kein Veröffentlichungsdatum). Rangfolge, Branchenvorlagen (Fiscal-Vorlage Financials/Capital Markets → Bank, Insurance → Versicherer, Real Estate → REIT), Pflichtbausteine, Mindestbelegung (60 % Gewicht, 3 Bausteine je Faktor; 200 Titel je Vorlage) und der Quant Score (gewichteter Mittelwert ab 60 % Gewicht) folgen `quant-v2.json` und dem US-Skript; EQ-10 prüft die Gleichheit der kopierten Regeln gegen `build-factor-evidence.mjs`. US-Ausgaben bleiben bytegleich (die US-Pipeline ist nicht berührt). Entscheidungen: operatives Ergebnis je Geschäftsjahr = operative Marge × Umsatz desselben Jahres; keine Marktkapitalisierung ohne ausstehende Aktienzahl (`NO_PIT_SHARE_COUNT`). Erster Lauf 21.12.2026: 0 Titel mit Quant Score (Profitabilität ohne operatives Ergebnis TTM, Bewertung ohne Aktienzahl). **Nachtrag 21.12.2026 (Steuerung „Quant Score Europa mit den vorhandenen Daten“, europe-fundamental-doc-1.1.0):** ohne neue Abrufe und ohne Änderung am Fiscal-Mapper. (1) Fehlt ein TTM-Rohwert (Liste `FY_FILL` in `scripts/quant/build-europe-quant.mjs`: u. a. roicTtm, operatingMarginTtm, alle Bewertungsrohwerte), rechnet dieselbe `compute()` auf einem Dokument des jüngsten bekannten Geschäftsjahres (`toFiscalYearDoc`); der Titel trägt `fundamentals.fiscalYearBasis` und die Aktienseite zeigt „Geschäftsjahr statt letzte zwölf Monate“. (2) Ein Geschäftsjahr gilt ab dem von Fiscal.ai genannten Datum `filed`, wenn es mindestens 14 Tage nach Jahresende liegt, sonst ab Jahresende + 120 Tage. (3) Börsenwert = letzter Schluss × verwässerte durchschnittliche Aktienzahl des jüngsten bekannten Geschäftsjahres, in Berichtswährung über den FX-Layer (EZB); bei Bericht in US-Dollar und Notierung in anderer Währung kein Börsenwert (`REPORTING_CURRENCY_MISMATCH`: BP meldet 2,65 Mrd. Aktien, das sind ADS-Einheiten). (4) `revenueGrowthTtmYoy` bleibt leer: Ersatz durch Jahreswachstum zählte das schon in revenueCagr3y/revenueGrowthAcceleration gemessene Jahreswachstum doppelt. (5) `roicMedian3y` bleibt meist leer (frühere Jahre ohne Steuern, Schulden, Kasse, Eigenkapital in der Projektion). (6) `quant-europe.yml` holt vor dem Bau den EZB-Stand vom Datenzweig (`scripts/ci/seed-data-branch.sh fxReference`), lokal `--fx-root`. Lokaler Lauf (Stichtag 21.12.2026, EZB bis 18.12.2026): 399 Titel mit Quant Score. Supertrader-Schattenlauf Europa (`scripts/supertrader/source-faithful/research/europe-shadow-run.mjs`) läuft im selben Workflow nur als Lauf-Artefakt (intern, keine Seite, keine Wertentwicklung).

**US-Maßstab für Europa (21.12.2026, europe-quant-2.0.0, Owner: „Europa wird bei Quant grundsätzlich gegen die US-Werte eingestuft“, eine europäische Aktie wird wie eine neu aufgenommene US-Aktie behandelt).** Jede Komponente eines europäischen Titels wird in der veröffentlichten US-Verteilung derselben Komponente eingestuft, mit den US-Regeln (`quant/engines/europe-us-scale.js`): US-Winsorgrenzen 2/98 (Zählgrößen ohne), Mittelrang so, als wäre der Titel der US-Grundgesamtheit hinzugefügt (Zahl der niedrigeren plus halbe Zahl der gleichen US-Werte, geteilt durch n), Richtung „lower“ umgedreht; Branchenstufe wie in den USA mit 70 % Gruppe und 30 % Universum: erst die SIC-4-Branche (mindestens 20 US-Titel), sonst der SIC-Bereich (mindestens 40), sonst Universum. Die SIC-Klassifikation der europäischen Titel kommt aus `discover/data/europe/classification.json` (#3141, gleiche SIC-Logik wie die US-Aktien); fehlt die Datei, gilt hilfsweise Fiscal-Vorlage → SIC-Bereich (Financials, Capital Markets, Insurance, Real Estate → H, Utilities → E, Standard → Universum). Die Branchenvorlage folgt wie in den USA der SIC-4-Branche (Banken 6020–6220, Versicherer 6300–6399, REITs 6798; Vonovia mit SIC 6513 ist wie ein US-Wohnungsvermieter allgemein gerechnet). Banken, Versicherer und REITs rechnen mit der US-Vorlage und stehen in der US-Kohorte `INDUSTRY` (alle rangierbaren US-Titel im Branchentor, auch für Komponenten, die die eigene Vorlage nicht führt; diese Rohwerte per `compute()` auf `quant/data/sec/consumer` mit Stichtag und Börsenwert des US-Datensatzes); Wachstum, Momentum und Risiko in der allgemeinen US-Grundgesamtheit (Kursrenditen und Schwankungen in Börsenwährung, Beta Europa gegen den DAX statt gegen den US-Vergleichsindex). Faktor-Position und Stufe sowie Position und Stufe des Quant Score kommen aus der US-Verteilung (Anteil der US-Werte darunter); „Platz X von N“ zählt die europäischen Titel. Stichtag: US-Lauf und europäischer Schluss beide 18.12.2026, kein Versatz. US-Quelle nur lesend (`loadUsReference` in `build-europe-quant.mjs`); die US-Ausgaben bleiben bytegleich (Nachweis im PR). Prüfung der Nachbildung: 105.340 von 105.652 veröffentlichten US-Komponenten treffen das US-Universumsperzentil auf 0,01 Punkte, größte Abweichung 0,22 (zwei Konsumdokumente seit dem US-Lauf aktualisiert); Gruppenperzentile (SIC-4 und SIC-Bereich): 103.407 von 103.465 auf 0,01 Punkte, größte Abweichung 1,18 (kleine Gruppen mit aktualisierten Dokumenten). Erwartungstrend (15 %) ist wie in den USA leer, keine Umgewichtung. `POPULATION_TOO_SMALL` entfällt. Lokaler Lauf mit Klassifikation (Stichtag 21.12.2026): Quant Score 399 → 486 Titel, Deutschland 231 → 271; Allianz 59, Münchener Rück 58, Deutsche Bank 44, Vonovia 42. Rangliste: Vorgabe „Alle“, US- und europäische Aktien gemischt mit gemeinsamem Platz (Rang des Quant Score), Regionsfilter bleibt; `page-ranking.js` steht nicht in der UI-Sperre, deshalb keine Schutzrevision.

**Offene Lücken Europa (Stand 21.12.2026, Quant Score 487 von 759).** (a) 156 Titel ohne Geschäftszahlen: 144 nie abgerufen (Rang 5 außerhalb Xetra und fünf Fiscal-Kurstitel), 12 bei Fiscal nicht gefunden (neuer Versuch nach 90 Tagen, ab 19.03.2027, oder Schlüssel in `scripts/firecrawl/fiscal-company-keys.json`). Erstbefüllung (Owner 21.12.2026: Deckel einmalig anheben, aber nur vorhandenes, bezahltes Guthaben): Bedarf heute 187 Titel × 3 = 561 Credits (163 neu, 24 Neuabbildungen); im Dezember sind 1.808 Credits gebucht; das Firecrawl-Guthaben ist aus dem Repository nicht lesbar, der Abruf startet erst nach Bestätigung des Guthabens. Sonst holt der Wochentakt (Di, 150 Credits, Monatsdeckel 500) ab 05.01.2027. (b) 22 Titel mit Kursen und Geschäftszahlen unter 60 % Gewicht (u. a. DGR.DE, CGX.DE, MLP.DE mit 0,595): es fehlen ROIC (Verlust oder Steuerquote außerhalb 0–100 %, wie in den USA undefiniert), freier Zahlungsfluss (Fiscal ohne Investitionsausgaben) und `roicMedian3y` (Projektion ohne frühere Steuern, Schulden, Kasse, Eigenkapital); aus vorhandenen Daten nicht füllbar, Schwelle bleibt 0,6. Erwartungstrend (0,15) ist in Europa wie in den USA `BLOCKED_EXTERNAL`; `products/analysten` führt nur US-Einstufungszählungen ohne Schätzungsrevisionen. (c) 95 Titel ohne geeignete Kursreihe: 43 nie lückengefüllt (meist IT, PT, GB; 1 Credit je Titel in `europe-close-fill.yml`), 32 bei Fiscal nicht gefunden, 12 gefüllt und weiter zu lückig/zu kurz; Dezember-Deckel Lückenfüllung verbraucht (866 + 8 Credits); Kurssprünge: keine fehlende Kapitalmaßnahme belegt (CA geprüft ohne Split bei BRNK, CA1, DFTK, GTY, KSC). Fünf Indexmitglieder mit Fiscal-Kursweg (SHA0, TKMS, AMV0, OBCK, ACT0) haben eine Reihe, Quant liest bisher nur `RAW_UNADJUSTED` (`SOURCE_MISSING`); die Wochenaktualisierung dieses Wegs würde am Aktualitätstor (3 Sitzungen) flackern – offen.

## Ladezeit der Startseite: Vorschau der Marktlage-Kachel (23.11.2026)

Entscheidung (Option C, Steuerung): Das Startbündel der Quant-Startseite ist auf Dateiebene nicht zu verkleinern (alle 72 Dateien laufen auf der Startseite teilweise, 37 % des Codes insgesamt); stattdessen steht die Marktlage-Kachel, das LCP-Element, als fertiger Text im Frühstart (`quant/engines/regime-tile.js#hostHtml`, beim Release aus `market-regime-v1.json` gebaut, `scripts/vu2/quant-home-preview.mjs`) und das Bündel übernimmt danach; LCP lokal 4,75 s auf 1,46 s (1,6 Mbit, CPU 4x), CLS unverändert. Die Datei liegt nicht im Schnellweg, jede Änderung löst einen vollen Bau aus.

## Fachbelege und weiterführende Dokumentation

Die folgenden Quellen werden verlinkt, nicht zusammenkopiert. Bei datierten Berichten bezeichnet „gültig“ ihren Referenzwert; daraus folgt keine neue Freigabe.

- [VISION_UNIVERSE_QUANT_AI_PROJECT_MASTER.md](../../VISION_UNIVERSE_QUANT_AI_PROJECT_MASTER.md)
- [VU_BACKTEST_EVIDENCE_PROVIDER_SPEC.md](../archiv/VU_BACKTEST_EVIDENCE_PROVIDER_SPEC.md)
- [VU_BACKTEST_METHODOLOGY.md](../archiv/VU_BACKTEST_METHODOLOGY.md)
- [VU_BACKTEST_TRUST_SCORE.md](../archiv/VU_BACKTEST_TRUST_SCORE.md)
- [VU_QUANT_2_FACTOR_EVIDENCE.md](../archiv/VU_QUANT_2_FACTOR_EVIDENCE.md)
- [VU_QUANT_2_FRONTEND_TRANSFORMATION.md](../archiv/VU_QUANT_2_FRONTEND_TRANSFORMATION.md)
- [VU_QUANT_2_LOST_WORK_REGISTER.md](../archiv/VU_QUANT_2_LOST_WORK_REGISTER.md)
- [VU_QUANT_2_METHODOLOGY.md](../archiv/VU_QUANT_2_METHODOLOGY.md)
- [VU_QUANT_2_METHODOLOGY_NAMESPACES.md](../archiv/VU_QUANT_2_METHODOLOGY_NAMESPACES.md)
- [VU_QUANT_2_MOMENTUM_RETURN_BASIS_STUDY.md](../VU_QUANT_2_MOMENTUM_RETURN_BASIS_STUDY.md)
- [VU_QUANT_2_ORCHESTRATOR_STATE.md](../VU_QUANT_2_ORCHESTRATOR_STATE.md)
- [VU_QUANT_2_PATTERN_RESEARCH.md](../archiv/VU_QUANT_2_PATTERN_RESEARCH.md)
- [VU_QUANT_2_PRODUCT_CONSTITUTION.md](../archiv/VU_QUANT_2_PRODUCT_CONSTITUTION.md)
- [VU_QUANT_2_PRODUCT_LANGUAGE.md](../VU_QUANT_2_PRODUCT_LANGUAGE.md)
- [VU_QUANT_2_SETUP_OBSERVATION.md](../archiv/VU_QUANT_2_SETUP_OBSERVATION.md)
- [VU_QUANT_2_TOTAL_DEBT_CENSUS.md](../VU_QUANT_2_TOTAL_DEBT_CENSUS.md)
- [VU_QUANT_2_ZERO_FACTOR_CLASSIFICATION.md](../archiv/VU_QUANT_2_ZERO_FACTOR_CLASSIFICATION.md)
- [VU_QUANT_BACKTEST_CERTIFICATION.md](../VU_QUANT_BACKTEST_CERTIFICATION.md)
- [VU_QUANT_BACKTEST_SIGNAL_INTELLIGENCE.md](../archiv/VU_QUANT_BACKTEST_SIGNAL_INTELLIGENCE.md)
- [VU_QUANT_BAND_SEMANTICS.md](../archiv/VU_QUANT_BAND_SEMANTICS.md)
- [VU_QUANT_DAILY_USEFULNESS.md](../archiv/VU_QUANT_DAILY_USEFULNESS.md)
- [VU_QUANT_FINAL_PRODUCT_READINESS.md](../archiv/VU_QUANT_FINAL_PRODUCT_READINESS.md)
- [VU_QUANT_FRONTEND_REBUILD.md](../VU_QUANT_FRONTEND_REBUILD.md)
- [VU_QUANT_METHODOLOGY.md](../archiv/VU_QUANT_METHODOLOGY.md)
- [VU_QUANT_PRODUCT_POSITIONING.md](../VU_QUANT_PRODUCT_POSITIONING.md)
- [VU_QUANT_SHARE_COUNT_AUDIT.md](../archiv/VU_QUANT_SHARE_COUNT_AUDIT.md)
- [accounts/BACKTEST_VORSCHAU_AKTIVIERUNG.md](../accounts/BACKTEST_VORSCHAU_AKTIVIERUNG.md)
- [marketstack-europe/QUANT_POPULATION.md](../archiv/marketstack-europe/QUANT_POPULATION.md)
- [neustart/C-quant.md](../archiv/neustart/C-quant.md)
- [quant-recovery/ALPHA_DISCOVERY_V11.md](../quant-recovery/ALPHA_DISCOVERY_V11.md)
- [quant-recovery/BACKTEST_V10_CERTIFICATION_READINESS.md](../quant-recovery/BACKTEST_V10_CERTIFICATION_READINESS.md)
- [quant-recovery/BACKTEST_V10_DATA_RECOVERY.md](../quant-recovery/BACKTEST_V10_DATA_RECOVERY.md)
- [quant-recovery/BACKTEST_V10_EVIDENCE_MATRIX.md](../quant-recovery/BACKTEST_V10_EVIDENCE_MATRIX.md)
- [quant-recovery/BACKTEST_V10_FINAL.md](../quant-recovery/BACKTEST_V10_FINAL.md)
- [quant-recovery/BACKTEST_V10_REAL_STUDIES.md](../quant-recovery/BACKTEST_V10_REAL_STUDIES.md)
- [quant-recovery/BACKTEST_V10_VALIDATION.md](../quant-recovery/BACKTEST_V10_VALIDATION.md)
- [quant-recovery/BACKTEST_V51.md](../quant-recovery/BACKTEST_V51.md)
- [quant-recovery/BACKTEST_V51_HANDOFF.md](../quant-recovery/BACKTEST_V51_HANDOFF.md)
- [quant-recovery/BACKTEST_V6_CERTIFICATION_MATRIX.md](../quant-recovery/BACKTEST_V6_CERTIFICATION_MATRIX.md)
- [quant-recovery/BACKTEST_V6_DATA_GAPS.md](../quant-recovery/BACKTEST_V6_DATA_GAPS.md)
- [quant-recovery/BACKTEST_V6_FINAL.md](../quant-recovery/BACKTEST_V6_FINAL.md)
- [quant-recovery/BACKTEST_V6_MONTE_CARLO.md](../quant-recovery/BACKTEST_V6_MONTE_CARLO.md)
- [quant-recovery/BACKTEST_V6_VALIDATION.md](../quant-recovery/BACKTEST_V6_VALIDATION.md)
- [quant-recovery/BACKTEST_V7_DATA_RECOVERY.md](../quant-recovery/BACKTEST_V7_DATA_RECOVERY.md)
- [quant-recovery/BACKTEST_V7_EVIDENCE_MATRIX.md](../quant-recovery/BACKTEST_V7_EVIDENCE_MATRIX.md)
- [quant-recovery/BACKTEST_V7_FINAL.md](../quant-recovery/BACKTEST_V7_FINAL.md)
- [quant-recovery/BACKTEST_V7_METHODOLOGY_DECISIONS.md](../quant-recovery/BACKTEST_V7_METHODOLOGY_DECISIONS.md)
- [quant-recovery/BACKTEST_V7_REAL_STUDIES.md](../quant-recovery/BACKTEST_V7_REAL_STUDIES.md)
- [quant-recovery/BACKTEST_V7_VALIDATION.md](../quant-recovery/BACKTEST_V7_VALIDATION.md)
- [quant-recovery/BACKTEST_V7_WORKLOG.md](../quant-recovery/BACKTEST_V7_WORKLOG.md)
- [quant-recovery/BACKTEST_V8_DATA_RECOVERY.md](../quant-recovery/BACKTEST_V8_DATA_RECOVERY.md)
- [quant-recovery/BACKTEST_V8_EVIDENCE_MATRIX.md](../quant-recovery/BACKTEST_V8_EVIDENCE_MATRIX.md)
- [quant-recovery/BACKTEST_V8_FINAL.md](../quant-recovery/BACKTEST_V8_FINAL.md)
- [quant-recovery/BACKTEST_V8_METHOD_VALIDATION.md](../quant-recovery/BACKTEST_V8_METHOD_VALIDATION.md)
- [quant-recovery/BACKTEST_V8_REAL_STUDIES.md](../quant-recovery/BACKTEST_V8_REAL_STUDIES.md)
- [quant-recovery/BACKTEST_V8_VALIDATION.md](../quant-recovery/BACKTEST_V8_VALIDATION.md)
- [quant-recovery/BACKTEST_V9_DATA_RECOVERY.md](../quant-recovery/BACKTEST_V9_DATA_RECOVERY.md)
- [quant-recovery/BACKTEST_V9_EVIDENCE_MATRIX.md](../quant-recovery/BACKTEST_V9_EVIDENCE_MATRIX.md)
- [quant-recovery/BACKTEST_V9_FINAL.md](../quant-recovery/BACKTEST_V9_FINAL.md)
- [quant-recovery/BACKTEST_V9_METHOD_VALIDATION.md](../quant-recovery/BACKTEST_V9_METHOD_VALIDATION.md)
- [quant-recovery/BACKTEST_V9_REAL_STUDIES.md](../quant-recovery/BACKTEST_V9_REAL_STUDIES.md)
- [quant-recovery/BACKTEST_V9_VALIDATION.md](../quant-recovery/BACKTEST_V9_VALIDATION.md)
- [quant-recovery/DATA_QUALITY_V12_FINAL.md](../quant-recovery/DATA_QUALITY_V12_FINAL.md)
- [quant-recovery/DATA_QUALITY_V12_PLAN.md](../quant-recovery/DATA_QUALITY_V12_PLAN.md)
- [quant-recovery/DATA_QUALITY_V13_FINAL.md](../quant-recovery/DATA_QUALITY_V13_FINAL.md)
- [quant-recovery/methodology-v1/QUANT_BACKTEST_CERTIFICATION_METHODOLOGY_V1.md](../quant-recovery/methodology-v1/QUANT_BACKTEST_CERTIFICATION_METHODOLOGY_V1.md)
- [quant-recovery/methodology-v1/README.md](../quant-recovery/methodology-v1/README.md)
- [quant-recovery/v10/corporate-actions/README.md](../quant-recovery/v10/corporate-actions/README.md)
- [quant-recovery/v10/engine-fixes/README.md](../quant-recovery/v10/engine-fixes/README.md)
- [quant-recovery/v10/factor/README.md](../quant-recovery/v10/factor/README.md)
- [quant-recovery/v10/population/README.md](../quant-recovery/v10/population/README.md)
- [quant-recovery/v10/setup/README.md](../quant-recovery/v10/setup/README.md)
- [quant-recovery/v10/studies/README.md](../quant-recovery/v10/studies/README.md)
- [quant-recovery/v11/decomposition/README.md](../quant-recovery/v11/decomposition/README.md)
- [quant-recovery/v11/discovery/README.md](../quant-recovery/v11/discovery/README.md)
- [quant-recovery/v11/winners/README.md](../quant-recovery/v11/winners/README.md)
- [quant-recovery/v12/indexpop/README.md](../quant-recovery/v12/indexpop/README.md)
- [quant-recovery/v12/largecap/README.md](../quant-recovery/v12/largecap/README.md)
- [quant-recovery/v12/listref/README.md](../quant-recovery/v12/listref/README.md)
- [quant-recovery/v12/mcap/README.md](../quant-recovery/v12/mcap/README.md)
- [quant-recovery/v12/requal/README.md](../quant-recovery/v12/requal/README.md)
- [quant-recovery/v12/spxpop/README.md](../quant-recovery/v12/spxpop/README.md)
- [quant-recovery/v13/archive/README.md](../quant-recovery/v13/archive/README.md)
- [quant-recovery/v13/largecap/README.md](../quant-recovery/v13/largecap/README.md)
- [quant-recovery/v13/studies/README.md](../quant-recovery/v13/studies/README.md)
- [quant-recovery/v13b/f1w/README.md](../quant-recovery/v13b/f1w/README.md)
- [quant-recovery/v13b/hist/README.md](../quant-recovery/v13b/hist/README.md)
- [quant-recovery/v13b/largecap-strict/README.md](../quant-recovery/v13b/largecap-strict/README.md)
- [quant-recovery/v13c/README.md](../quant-recovery/v13c/README.md)
- [quant-recovery/v6/portfolio.md](../quant-recovery/v6/portfolio.md)
- [quant-recovery/v6/studies.md](../quant-recovery/v6/studies.md)
- [quant-recovery/v6/validation-methods.md](../quant-recovery/v6/validation-methods.md)
- [quant-recovery/v9-followups/ca-registry/README.md](../quant-recovery/v9-followups/ca-registry/README.md)
- [quant-recovery/v9-followups/identity/README.md](../quant-recovery/v9-followups/identity/README.md)
- [quant-recovery/v9/events/README.md](../quant-recovery/v9/events/README.md)
- [quant-recovery/v9/identity/README.md](../quant-recovery/v9/identity/README.md)
- [quant/BACKTEST_COVERAGE_MATRIX.md](BACKTEST_COVERAGE_MATRIX.md)
- [quant/BACKTEST_DELISTED_INTEGRATION.md](../archiv/quant/BACKTEST_DELISTED_INTEGRATION.md)
- [quant/BACKTEST_P2_DEFIZITE.md](../archiv/quant/BACKTEST_P2_DEFIZITE.md)
- [quant/BACKTEST_PREVIEW.md](BACKTEST_PREVIEW.md)
- [quant/BACKTEST_PRODUCT_READINESS_PLAN.md](BACKTEST_PRODUCT_READINESS_PLAN.md)
- [quant/BACKTEST_RESULT_CONTRACT_V2.md](BACKTEST_RESULT_CONTRACT_V2.md)
- [quant/BACKTEST_RUNNER.md](BACKTEST_RUNNER.md)
- [quant/DECISIONS_SETUP_OOS_STRATEGY_FACTOR.md](../archiv/quant/DECISIONS_SETUP_OOS_STRATEGY_FACTOR.md)
- [quant/PORTFOLIO_STANDARD.md](PORTFOLIO_STANDARD.md)
- [quant/RESEARCH_POPULATION_AND_PORTFOLIO.md](RESEARCH_POPULATION_AND_PORTFOLIO.md)
- [quant/SETUP_OOS_DECISION_A1_A6.md](SETUP_OOS_DECISION_A1_A6.md)
- [quant/SETUP_OOS_EVALUATION.md](SETUP_OOS_EVALUATION.md)
- [quant/backtest-catalog/README.md](backtest-catalog/README.md)
- [quant/backtest-demos/REBUILD_2026-10-30.md](backtest-demos/REBUILD_2026-10-30.md)
- [quant/backtest-demos/REBUILD_2026-10-31.md](backtest-demos/REBUILD_2026-10-31.md)
- [quant/research/portfolio-v1/MODEL_PORTFOLIOS.md](research/portfolio-v1/MODEL_PORTFOLIOS.md)
- [vu2/phases/06-quant-workspace.md](../archiv/vu2/phases/06-quant-workspace.md)
- [vu2/phases/33-backtest-readiness-evidence.md](../archiv/vu2/phases/33-backtest-readiness-evidence.md)
- [vu2/phases/35-backtest-rule-eligibility-preflight.md](../archiv/vu2/phases/35-backtest-rule-eligibility-preflight.md)
- [vu2/release/QUANT2_RELEASE.md](../archiv/vu2/release/QUANT2_RELEASE.md)

### Historische Arbeitsstände

Abgelöste Übergaben und Statusberichte; zur Nachvollziehbarkeit erhalten. Maßgeblich sind der Einstieg und der aktuelle Plan.

- [VU_QUANT_2_MASTER_REMATCH_REPORT.md](../archiv/2026/VU_QUANT_2_MASTER_REMATCH_REPORT.md)
- [VU_QUANT_2_PUBLIC_BETA_LAUNCH_REPORT.md](../archiv/2026/VU_QUANT_2_PUBLIC_BETA_LAUNCH_REPORT.md)
- [BACKTEST_V10_HANDOFF.md](../quant-recovery/BACKTEST_V10_HANDOFF.md)
- [BACKTEST_V6_HANDOFF.md](../quant-recovery/BACKTEST_V6_HANDOFF.md)
- [BACKTEST_V7_HANDOFF.md](../quant-recovery/BACKTEST_V7_HANDOFF.md)
- [BACKTEST_V8_HANDOFF.md](../quant-recovery/BACKTEST_V8_HANDOFF.md)
- [BACKTEST_V9_HANDOFF.md](../quant-recovery/BACKTEST_V9_HANDOFF.md)
- [HANDOVER_V13.md](../quant-recovery/HANDOVER_V13.md)
- [SESSION_HANDOVER_2026-10-30.md](../archiv/2026/quant-recovery/SESSION_HANDOVER_2026-10-30.md)
- [BACKTEST_ENGINEERING_HANDOVER_V1.md](../archiv/2026/quant/BACKTEST_ENGINEERING_HANDOVER_V1.md)

Unveränderliche Provenienzmanifeste und gepinnte historische Fachbelege behalten ihre ursprünglichen Quellpfade und Prüfsummen. Die oben verlinkten Archivdateien sind die lesbaren Nachfolger; alte Pfadnamen im historischen Nachweis ändern dessen Zeitpunkt oder Freigabestatus nicht.
