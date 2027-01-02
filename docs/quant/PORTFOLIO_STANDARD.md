# Portfolio-Baukasten v1 nach dem VU-Portfolio-Standard

Status: **Forschung, nicht zertifiziert.** Neues Fachmodell, freigegeben vom Owner am 04.11.2026 ([Neustart-Plan §2](../PLAN_NEUSTART_2026-11.md)).
Kein Produktpfad liest diese Module; Ergebnisse erscheinen nur intern (Backtest-Vorschau). Eine öffentliche Darstellung ist eine öffentliche Renditeaussage und braucht die Owner-Freigabe und die Abstimmung mit der Rechtsberatung.

## 1. Standard (`quant/engines/portfolio-construction.cjs`, `STANDARD`)

| Regel | Wert |
|---|---|
| Titelzahl | 15–30, Ziel 25 |
| Titelgrenze | max. 8 % |
| Branchengrenze | max. 25 % je Branche (Fama/French 12 aus dem SIC-Code der SEC) |
| Liquidität | Kurs ≥ 5 USD; Tagesumsatz (ADV, 20 Tage) ≥ 2 Mio. USD, je Titel höchstens 5 % des ADV bei 10 Mio. USD Portfoliovermögen; ohne Volumen ersatzweise Marktkapitalisierung ≥ 300 Mio. USD |
| Kosten je Seite | Gebühr 1 bp + Slippage 5 bp (Ledger) + halber Spread nach Liquiditätsklasse: ADV ≥ 100 Mio. 2 bp, ≥ 25 Mio. 5 bp, ≥ 10 Mio. 10 bp, ≥ 2 Mio. 25 bp, sonst 50 bp; ersatzweise nach Marktkapitalisierung; +25 bp unter 5 USD |
| Gewichtung | Risikoparität (gleiche Risikobeiträge) auf der geschrumpften Kovarianz; Varianten gleichgewichtet, inverse Volatilität |
| Risikomodell | 104 Wochenrenditen, Kovarianz nach Ledoit/Wolf (2004) mit Ziel konstanter Korrelation (`portfolio-risk.cjs`) |
| Benchmark | SPY Gesamtrendite (Dividenden reinvestiert, `vorsorge/data/series/SPY.json`, `canonical-total-return-1.0.0`) gegen Gesamtrendite des Portfolios |
| Rebalancing | alle 4 Wochen; Entscheidung zum Wochenschluss, Ausführung zum Schluss der Folgewoche |
| Kennzahlen | Gesamtrendite, CAGR, Volatilität, Max. Drawdown, Beta, Korrelation, Tracking Error, Turnover, Kosten, Kalenderjahre, je Testfenster |

Ablauf je Stichtag: Kandidaten nach Profilscore absteigend, höchstens `floor(25 % × 25) = 6` Titel je Branche, Risikomodell, Rohgewichte, Projektion auf Titel-, Liquiditäts- und Branchengrenze (überschüssiges Gewicht anteilig an freie Titel, nicht unterzubringendes Gewicht bleibt Cash). Jede Konstruktion prüft den Standard und bricht bei einer Verletzung ab (`STANDARD_VIOLATED`). Weniger als 15 geeignete Titel: `TOO_FEW_ELIGIBLE`, es entsteht kein Ziel, der Bestand läuft bis zum nächsten Stichtag unverändert weiter (vor der ersten Konstruktion: Cash).

## 2. Historische Rekonstruktion (Point-in-Time)

| Baustein | Quelle | PIT-Regel |
|---|---|---|
| Kurse | kanonische Tagesbalken (Tiingo, R2) im Workflow; lokal die committeten Wochenreihen | nur bis zum Stichtag; Rohschluss für die Marktkapitalisierung über `return-series.js#splitFactors` (ADR-002) |
| Gesamtrendite | `adjustedClose` der Tagesbalken (Split und Dividende); delistete Titel aus dem V13-Archiv (`totalReturn`) | Dividenden am Ex-Tag im Titel reinvestiert (virtuelle Stücke) |
| Fundamentaldaten | SEC companyfacts, Lesart ORIGINAL (`scripts/quant/portfolio/build_pit_fundamentals.py`) | sichtbar erst nach dem Einreichungsdatum (`filed < Stichtag`); jüngstes Geschäftsjahr höchstens 548 Tage alt |
| delistete Titel | V13-Register 1.0.0, 1.675 QUALIFIED, private Reihen aus dem R2-Archiv (`v13-derived`), Tagesbalken aus `v13-raw` | im Universum bis zum letzten Handelstag; danach `TERMINAL_CASH`. Nur mit vollständiger Gesamtrendite-Reihe; Rohschluss je Datum aus den Tagesbalken über `splitFactors` (ADR-002), geprüft gegen die Registerpunkte (Abweichung > 1 % in mehr als 2 % der Wochen: ausgeschlossen); Tagesumsatz aus denselben Balken |
| Endwert delisteter Titel | Klasse aus dem Register | Übernahme 100 %, unbekannt 70 %, Notlage 0 % des letzten Schlusses; Sensitivität 100/100/100 und 100/30/0 |
| Branche | heutiger SIC-Code (SEC) | **nicht** historisch |
| Universum | heute vorhandene Kursdateien mit heutigem SIC-Code plus qualifizierte V13-Ketten, mindestens 105 Wochen Historie (Ledger-Kennzeichen `CUSTOM_STRATEGY_UNIVERSE`) | **keine** vollständige damalige Population, **keine** historische Indexmitgliedschaft; Ausschlüsse werden gezählt |

Faktoren (`portfolio-pit-factors.cjs`) sind eine dokumentierte Rekonstruktion der Profilfamilien, nicht die Live-Faktorevidenz:
Momentum 12-1 Monate, Risiko (negative 52-Wochen-Volatilität), Qualität (Bruttomarge, Eigenkapitalquote, FCF-Marge), Profitabilität (Netto- und FCF-Marge), Wachstum (Umsatz 3 Jahre und Vorjahr), Value (Gewinn-, FCF- und Buchrendite auf die Marktkapitalisierung).
Je Familie das Mittel der Querschnitts-Perzentile, je Profil das Mittel der Familien-Perzentile.
Profile wie in `strategy-index-v1`: quality-compounder, momentum-leader, quality-momentum, garp, future-leader, defensive-quality, value-momentum. earnings-revision-leader fehlt (keine historischen Analystenrevisionen).

## 3. Ledger und Kosten

- Ledger ist `research-portfolio.cjs#runPortfolio`, **unverändert** (Modus `HISTORICAL_OBSERVED` mit Gesamtrendite und `TERMINAL_CASH`; lokal `HISTORICAL_PRICE_SIMULATION`).
- Gebühr und Slippage bucht der Ledger je Handel.
- Der titelabhängige halbe Spread wird je Handelstag als anteiliger Abschlag auf den Portfoliowert gebucht. Das entspricht einer Finanzierung der Spreadkosten aus allen Positionen anteilig, ein Fehler zweiter Ordnung gegenüber einer Buchung im Ledger.
- Titel ohne Kurs zum Ausführungstag (z. B. in derselben Woche delistet) werden nicht gekauft; ihr Gewicht bleibt Cash. Damit kennt keine Entscheidung die Zukunft.
- Kennzahlen: `backtest-metrics.cjs` (mit eigener Python-Gegenrechnung).

## 4. Walk-forward

Zeitraum: angefragt und realisiert werden getrennt ausgewiesen. Endet die Benchmark-Reihe früher, warnt der Lauf (`windowAlarm`, Workflow-Warnung).

Umschlag: Sensitivitäten mit Puffer (gehaltene Titel bleiben, solange sie unter den besten 50 liegen) und mit Quartalsrhythmus (13 Wochen).

Keine Größe wird auf Ergebnissen angepasst. Regeln, Schwellen, Profile und Endwerte sind vorab festgelegt. Risikomodell und Scores werden je Stichtag rollierend nur aus der Vergangenheit geschätzt.
Zusätzlich weist jeder Lauf seine Kennzahlen je festem Drei-Jahres-Testfenster aus (2012–2014, 2015–2017, …). Das ist keine unberührte OOS-Periode: Die Fenster teilen denselben Pfad, und über die Profile wird nicht für Mehrfachtests korrigiert.

## 5. Vorher/Nachher

Neue Dateien, keine bestehende Engine geändert:
- `research-portfolio.cjs`, `backtest-metrics.cjs` und alle Runner-Dateien (`CODE_FILES`) sind bytegleich.
- `check-backtest-demo-freshness.cjs --strict`: Code CURRENT.
- Vorschau-Bundle `aefb5942…` unverändert, Katalog-Generation 1 unverändert.

## 6. Prüfungen

```bash
node --test quant/tests/portfolio-standard.test.mjs quant/tests/model-portfolios-result.test.mjs
python3 -I scripts/quant/verify-portfolio-construction.py --input cases.json   # aus dem Test erzeugt
```

- Tests: Standard über 40 Zufallsfälle × 3 Gewichtungen; Risikoparität; Liquiditätsgrenzen; Spread-Klassen; SEC-Sichtbarkeit nach Einreichungsdatum; delistete Titel im Lauf; kein Blick nach vorn (geänderte Zukunft ändert die Entscheidung nicht).
- Python-Gegenrechnung: Schrumpfung, Kovarianz, Gewichte und Grenzen auf 24 Fällen.

## 7. Läufe

- **Workflow** `research.yml`, Teil `portfolio` (vormals `quant-portfolio-research.yml`) (Marke `[quant-portfolio-research]` oder manuell): Tagesbalken aus R2, delistete Titel aus dem V13-Archiv, SEC ORIGINAL aus companyfacts.zip.
  Committet nur `docs/quant/research/portfolio-v1/model-portfolios.json` und den Bericht `MODEL_PORTFOLIOS.md` (Kennzahlen, Wertentwicklung, Gewichte; keine Kurse).
- **Lokal:**
  ```bash
  node scripts/quant/portfolio/model-portfolios.cjs --out /tmp/mp.json [--fundamentals DIR]
  ```
  Nur Kursrendite und nur heutige Titel; als Survivorship-Lauf gekennzeichnet.

## Datenqualität: Kurssprünge (DQ-K5)

Nicht bereinigte Reverse-Splits erscheinen als Tagessprung auf ein Vielfaches. Ein Hinweis von Strang G am 05.11.2026 nennt KALA, VVOS und JSPR um den Jahreswechsel 2022/23. Solche Sprünge schönen Musterportfolios nach oben.

Die Musterportfolios werden deshalb zusätzlich mit der DQ-K5-Quarantäne von Supertrader gerechnet (`model-portfolios.cjs#applyDq`). Regel: Sitzungsrelativ der Gesamtrendite ≥ 5 oder ≤ 1/5. Der Titel wird an dieser Stelle geschnitten, nicht korrigiert. Gerechnet wird in zwei Lesarten: BOOK rechnet zum Kurs der Sprungwoche ab, PRIOR zum Kurs der Woche davor.

Entscheidung (05.11.2026): Ein Urteil wie „schlägt den Index“ oder „schlägt ihn nicht“ gilt nur, wenn es ohne Filter, mit BOOK und mit PRIOR gleich ausfällt. Weicht eine Fassung ab, zählt die vorsichtigere.

## Bestände im Backtest-Ergebnis: nur verzögert und historisch

Owner-Linie (Plan §11): Musterportfolios zeigen den Forschungsverlauf. Sie zeigen keine heutige Kaufliste und kein Protokoll, was rein- oder rausgeht.

Ergebnisdatei und Vorschau-Paket enthalten deshalb nur den Bestand der letzten Umschichtung, die mindestens 365 Tage vor dem Ende des Zeitraums liegt (`holdingsSnapshot`, `portfolio-backtest.cjs#delayedHoldings`). Die Ziele der letzten Umschichtung werden nicht mehr ausgegeben. Der Worker lehnt ein Paket mit aktuellen oder zu jungen Beständen ab.

Entscheidung (05.11.2026): Die Verzögerung beträgt 12 Monate.

## Musterdepots (öffentlich, vorwärts)

Owner-Entscheidung 06.11.2026 (über die Steuerung; `docs/legal/EINORDNUNG.md` §0: L3 entfällt): Die fünf Profile laufen als öffentliche Musterdepots mit heutigem Bestand und Protokoll rein/raus. Die Verzögerung oben gilt weiter für das Backtest-Ergebnis, nicht für die Musterdepots.

- **Erzeuger:** `scripts/quant/portfolio/model-depots.cjs`. Workflow `quant-model-depots.yml` (samstags), Export `quant/data/product/model-depots-v1.json`, Seite `/quant/musterdepots/`.
- **Regel:**
  - Dieselbe Entscheidung wie in der Forschung (`portfolio-backtest.cjs#decide`): Risikoparität, 15–30 Titel, 8 %/25 %, Liquidität.
  - Grundgesamtheit: heutiges Produktuniversum, nur ELIGIBLE, ohne belegte Kürzel-Wiederverwendung.
  - Kurse aus den veröffentlichten Wochenreihen, SEC-Zahlen in der heute bekannten Fassung.
  - **Europa (Owner-Regel 22.12.2026):** Europäische Aktien kommen ins Depot, wenn sie nach denselben Regeln qualifizieren wie US-Aktien. Es gibt keine Sonderbehandlung (`scripts/quant/portfolio/europe-depot-inputs.cjs`).
    - Grundgesamtheit: Quant-Europa-Produktuniversum, nur eligible.
    - Branche: Fama/French-12 aus dem SEC-SIC der Europa-Klassifikation.
    - Kurse: veröffentlichte Europa-Reihe, split-bereinigt, nur echte Wochen.
    - Geschäftszahlen: Fiscal.ai-Projektion mit derselben Veröffentlichungsannahme wie Quant Europa. Aktienzahl ist die verwässerte durchschnittliche Zahl des jüngsten Geschäftsjahres.
    - Währung: Das Depot rechnet in USD. Kurse und Geldwerte gehen mit dem EZB-Referenzkurs des Tages über den zentralen FX-Layer in USD.
    - Liquidität: ohne Tagesumsatz über den Börsenwert, wie im US-Nur-Kurs-Panel.
    - Wirksam erst ab der nächsten Umschichtung. Bestand, Protokoll und frühere Depotstände ändern sich nicht.
    - Supertrader Europa bleibt davon unberührt (Schattenrechnung bis 18.01.2027).
- **Takt:** Umschichtung im ersten Lauf eines Kalendermonats, sonst nur Bewertung. Live-Start ist der erste Lauf (Datenstand 05.11.2026). Entscheidung 06.11.2026: sofort starten statt bis Dezember warten, damit Bestand und Protokoll ab heute nachvollziehbar sind.
- **Aufnahmekurs:** veröffentlichter Schluss zum Entscheidungslauf (`published-close.js#lastPoint`), Kosten 6 Basispunkte je Seite.
- **Protokoll:** wird nur fortgeschrieben. Der Erzeuger bricht ab, wenn ein früherer Eintrag sich ändern würde.
- **Nicht öffentlich:**
  - Backtest-Renditen 2012–2026.
  - Veränderung je Position.
  - Die Wertentwicklung ab Live-Start: Sie ist eine öffentliche Renditeaussage und erscheint erst, wenn der Satz „Freigabe Musterdepot-Wertentwicklung“ als Owner-Entscheidung im Plan steht. Bis dahin speichert der Export keine Reihe.
- **Prüfung (14.11.2026, Befund O):** Der Test `quant/tests/model-depots.test.mjs` rechnet den Erstlauf auf eingefrorenen Eingangsdaten (`quant/tests/fixtures/model-depots/inputs.json.gz`, 80 Titel, gebaut mit `scripts/quant/portfolio/freeze-model-depots-fixture.mjs`). Die Frische und Füllung der Live-Datei meldet der Freshness-Monitor als Alarm (`scripts/quant/portfolio/check-model-depots-live.mjs`); sie blockiert keinen Code-PR.

## Strategie-Labor (`/quant/labor/`, Owner-Freigabe 01.01.2027)

- **Mischer (öffentlich):** acht Faktoren per Regler gewichten, Rangliste im Browser. Artefakt `quant/data/product/strategy-lab-v1.json` (Datenart `strategyLab`, Datenzweig, samstags mit den Musterdepots), nur Ränge, keine Rendite. Die Faktoren kommen aus `portfolio-pit-factors.cjs`; neu sind Dividende (gezahlte Dividende / Börsenwert) und Börsenwert (kleiner = höherer Rang). Sie ändern weder Quant Score noch Musterportfolios.
- **Backtest auf Abruf (nur intern):** Der Runner verdichtet Kurse, SEC-Meldungen und delistete Titel einmal zu einem Panel (`research.yml`, teil=portfolio, mode=strategie-labor), `quant/engines/strategy-lab.js` rechnet darauf im Browser in Millisekunden. Das Panel enthält Monatserträge je Titel, auch delisteter. Es liegt deshalb nur in der privaten Ablage (`strategy-lab/panel-v1.json`) und kommt nur über `GET /v1/admin/backtests/panel` (Rolle `backtest_reviewer`) auf die Seite, nie ins öffentliche Repository und nie als Artefakt.
- **Regeln:** Auswahl am vorletzten Wochenschluss des Monats, Ausführung am letzten; gleiche Gewichte als Voreinstellung; Kosten und Endwerte wie VU-Portfolio-Standard; Universum 500/1.000/1.500 größte US-Firmen nach damaligem Börsenwert, Berichte in US-Dollar nach US-GAAP. Anders als der Standard: Branchengrenze nur auf Wunsch, frei 5 bis 50 Titel.
- **Branchen und Gewichtung (1.2.0, 01.01.2027):** „Eigene Branche“ rechnet die Punktzahl in einen Rang innerhalb der Branche um (Fama/French-12 aus dem SIC-Code; Branchen mit unter 15 bewerteten Firmen und fehlende Angaben messen sich am ganzen Markt). Obergrenze 25 oder 40 % der Titel je Branche, mindestens einer. Gewicht gleich, nach Börsenwert oder umgekehrt zur Jahresschwankung, höchstens 10 % je Aktie (unter 20 Aktien das Doppelte der Gleichverteilung). Die Branche ist die heutige, außer der Lauf liefert die Historie mit. Beispiel 23.12.2026, „Ausgewogen“, 1.000 Firmen, 20 Aktien: 15 Finanz- und Immobilienwerte ohne, 4 mit Ausgleich. Ein älteres Panel (1.1.0) bleibt lesbar; dann fehlen nur diese Regler im Backtest.
- **Feste Vorlagen:** die fünf Quant-Profile der Musterdepots (gleiche Faktorfamilien, gleich gewichtet, 25 Aktien, monatlich), höchstens 25 % je Branche, ruhigere Aktien höher gewichtet; die Musterdepots rechnen mit Risikoparität und 8 % je Titel, die Zahlen weichen deshalb von den Forschungsläufen ab. **Zeitraum:** Startjahr wählbar. **Screener:** „Im Labor testen“ übergibt die Themen der aktiven Filter als Faktoren (`#f=value.quality`), nie die Grenzwerte; die Seite sagt das.
- **Ränge in Zehnteln (Panel 1.1.0):** ganze Zahlen ließen sich bis zu 15 von 1.500 Titeln einen Rang teilen.
- **Depot-Röntgen (öffentlich):** eine eingegebene Aktienliste, die Watchlist des Geräts oder die Liste der eigenen Regel gegen dieselben Ränge: Faktorprofil (gewichtetes Mittel, ab halber Abdeckung), Branchen, größte Position und wirksame Zahl der Aktien (1 / Summe der quadrierten Gewichte). Gerechnet im Browser, nichts wird gespeichert oder gesendet. Die Seite beschreibt, sie bewertet und empfiehlt nicht.
- **Woher kam die Rendite (intern, im Backtest):** der Abstand zum S&P 500 pro Jahr, restlos zerlegt in Auswahlkreis (alle Aktien der Auswahl gegen den S&P 500), Branchen, Aktienauswahl und Kosten. Je Monat nach Brinson-Fachler gegen die gleich gewichtete Auswahl, verkettet nach Carino; die Teile ergeben genau den Abstand (Test SL27). Dazu Beitrag je Aktie und der Ertrag, wenn die zehn stärksten nichts verdient hätten.
- **Voreinstellung (01.01.2027):** höchstens 25 % je Branche. Im Branchenvergleich (vier Vorlagen, 03/2010 bis 11/2026, Lauf 53195892325) sank damit der größte Rückgang bei allen vier, der Ertrag stieg bei drei. Wie bei den Hausprofilen; abschaltbar. Gespeicherte Strategien behalten ihre Einstellung.
- **Gegenprobe:** Jeder Panel-Lauf rechnet Momentum und Qualität zusätzlich mit `portfolio-backtest.cjs`, einmal nach dem Standard und einmal auf der Auswahl des Labors ohne Branchengrenze mit vier um je eine Woche versetzten Starts.
- **Auffrischung:** Panel monatlich am 7. (`schedule.json`, `research-strategie-labor`).
- **Datenkorrekturen im Panel:** Aktienzahl mit Tausender-Fehler oder ohne Bestand wird durch die verwässerte Zahl desselben Jahres ersetzt; ein Split nach der letzten Meldung wird eingerechnet; ADRs fallen heraus.
- **Meine Strategien:** gespeichert auf dem Gerät; gezeigt werden nächster Termin und Änderungen der eigenen Regel. Keine Rendite, keine Push-Meldung (rechtliche Prüfung offen).
- **Offen:** Öffentliche Anzeige der Renditen (Owner und Recht), Speichern im Konto (eigene Welt in `saved_searches`).

**Kein Zertifizierungsstand im Produkt (Owner 01.01.2027):** Quant zeigt weder Zähler („0 von 6“) noch Zieldaten (2028) noch „Was zur Zertifizierung fehlt“. Der Vorwärts-Nachweis (`backtest-certification-v1.json`) wird intern weiter mitgeschrieben. Datengrenzen (z. B. fehlende delistete Titel) bleiben auf den Seiten offengelegt.

**Kennzahlen für Profis im Strategie-Labor (intern, `strategy-lab.js`: `relative`, `layers`):** Tracking Error, Information Ratio, Beta, Monate über dem S&P 500, schlechteste zwölf Monate, längste Zeit unter dem alten Hoch; dazu der Fünftel-Test über alle bewerteten Titel mit Informationskoeffizient und t-Wert (Lesart: ab |t| ≥ 2 „statistisch auffällig“; Monate mit unter 50 bewerteten Titeln zählen nicht).

**Gegenprobe Strategie-Labor gegen `portfolio-backtest.cjs` (Lauf 53121997303, 2010-03 bis 2026-11, 25 Titel, Forschung):** Im Monatstakt des Labors Momentum 9,6 % und Qualität 14,7 % pro Jahr (S&P 500 13,6 %). Auf derselben Auswahl und im selben Vier-Wochen-Takt, vier Startwochen, Labor/Referenz: Momentum 10,0/11,8 · 13,9/12,8 · 13,2/12,9 · 11,5/12,1; Qualität 14,2/14,3 · 14,0/13,8 · 14,2/14,2 · 14,0/14,0. Die Abweichungen haben keine einheitliche Richtung. Mindesthistorie und Sprungschutz erklären die frühere Lücke nicht (Lauf 53117441205), der Umschichttermin schon: allein die Startwoche bewegt Momentum im Labor um bis zu 3,9 Punkte, Qualität um 0,2. Der größte Rückgang fällt im Labor kleiner aus (Qualität −23 bis −31 % gegen −32 bis −37 %), weil es nur an den Umschichtterminen misst; beides steht in der Backtest-Ansicht.
