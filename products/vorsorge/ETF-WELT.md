# ETF-Welt – Konzept und Stand

Teil von Vision Universe · Vorsorge (`/vorsorge/#/etfs`). Arbeitstitel im Produkt: **ETF-Welt**. Unterzeile:
„Jeder ETF, den du in Deutschland kaufen kannst.“ Ziel: Wer ein Altersvorsorgedepot (ab 01.01.2027) eröffnet,
schaut zuerst hier, bevor er zum Broker geht.

## 1. Was die ETF-Welt abdeckt

| Quelle | Inhalt | Kosten |
|---|---|---|
| ESMA FIRDS (FULINS_C) | alle ETFs mit deutschem Handelsplatz: Trade Republic (LS Exchange, 3.881), Scalable (gettex ∪ Xetra, 3.630), Xetra, Tradegate | frei |
| Emittenten-Seiten und Basisinformationsblätter | TER, SRI, Replikation, Ertragsverwendung, Volumen, Bestände, NAV-Wertentwicklung | frei |
| LS Exchange Chartdaten | Kursreihe in Euro für ETFs ohne Emittenten-NAV (oft bis 2011) | frei |
| Vision Universe Quant und Discover | Quant-Gesamtwert, Faktoren, Bewertung (KGV, EV/Umsatz, EV/EBITDA, KBV, FCF-Rendite) je Position | eigen |

Stufen je ETF: **voll** (Anbieterdaten und Bestände), **Basis** (ESMA-Name, Handelsplätze, Kursreihe,
Bestände vom Schwesterfonds derselben Anbieterfamilie). Kein ETF fällt heraus, auch nicht ohne Daten.
US-domizilierte ETFs (für Privatanleger in der EU nicht kaufbar) sind gelistet, aber standardmäßig ausgeblendet.

Regeln:
- **Quant-Durchschnitt** nur über Positionen mit Wert, ausgewiesen ab **50 % Abdeckung** des Fondsgewichts, Abdeckung daneben
  („Quant 62 · 67 % abgedeckt“). Darunter steht „Nicht ausgewiesen“ mit Grund; der ETF bleibt gelistet.
- **AV-Depot-fähig**: OGAW/AIF mit Basisinformationsblatt und SRI ≤ 5 (Altersvorsorgereformgesetz, BGBl. 2026 I Nr. 156); ohne SRI steht „offen“.
- **Fehlende Risikoklasse (Entscheidung 21.12.2026)**: Reihenfolge 1. Basisinformationsblatt bzw. EPT/EMT-Datei des Emittenten, 2. offizielle SRI einer anderen Anteilsklasse desselben Fonds, 3. Marktrisikoklasse nach PRIIPs-Methode aus der eigenen Kursreihe (Volatilität ≥ 1 Jahr, Grenzen 0,5/5/12/20/30/80 %), 4. Median der offiziellen SRI aller ETFs auf denselben Index (≥ 3). Stufen 2–4 stehen in `sx`/`sq` und sind in der App als „berechnet“ bzw. „Schwesterklasse“ gekennzeichnet; AV-Zulassung aus Stufe 3 nur mit Abstand zur Grenze (Volatilität < 27 % ja, ≥ 33 % nein, Hebel/Krypto offen). Fonds mit Sitz Schweiz sind kein OGAW und nie AV-Depot-fähig.
- **Nur vollständige ETFs (Entscheidung 21.12.2026, Owner)**: Die App zeigt nur ETFs mit Risikoklasse, Kosten, Ertragsverwendung, Wertentwicklung (außer Auflage < 18 Monate) und bei Aktien-ETFs Region (`vz` in `liste.json`, Bau `vollstaendig()`); Startseite, Gruppen und Charts ebenso. Lücken, die kein Datenlauf füllt, kommen aus der Einzelrecherche `products/vorsorge/producer/recherche/etf-recherche.json` (je ISIN Wert, Quelle, Stand; Datenlauf hat Vorrang; aufgelöste Fonds `aufgeloest: true`). Recherche zuerst im Basisinformationsblatt des Anbieters, Fondsportale nur einzeln zum Nachschlagen, keine Serienabrufe. Fondsvolumen ist kein Pflichtfeld (ändert sich täglich).
- **Wortwahl**: keine Empfehlung, kein „passt zu dir“, keine Kaufaufforderung (`assets/legal-notices.json`).

## 2. Aufbau in der App (iPhone, Scrollrichtung von oben nach unten)

Vorbild Discover und Reports: dunkel, Lime als einzige Akzentfarbe, große Plakate, waagrechte Reihen wie bei Apple TV.

1. **Bühne** (Billboard, wischbar, Punkte): die großen Index-Familien (S&P 500, MSCI World, FTSE All-World,
   Nasdaq-100, MSCI ACWI, EM). Je Bühne: Kurve 1 Jahr, Anzahl ETFs, günstigste TER, Knopf „Alle N vergleichen“.
2. **Suche** (ISIN, WKN, Name, Index) und **Schnellfilter** als Chips: Trade Republic · Scalable · AV-Depot · Themen · USA · Welt · Anleihen.
3. **Top 10 nach Volumen** mit großen Ziffern (wie Discover).
4. **Gleicher Index, verschiedene Anbieter**: Kacheln je Index-Gruppe mit Anzahl und TER-Spanne. Tippen öffnet den
   **Index-Vergleich**: Kurven der fünf größten übereinander, Karten sortierbar nach Kosten, Größe, 1 Jahr, Abweichung,
   Marken „niedrigste Kosten“, „größter Fonds“, „ausschüttend“.
5. **Reihen** (Apple-TV-Rails, waagrecht wischen): Höchster Quant-Durchschnitt · Niedrigste Kosten · Dividende ·
   ESG · Anleihen · Geldmarkt · Immobilien · Neu · Nur bei Trade Republic · je Region.
6. **Themen** (KI, Halbleiter, Cybersecurity, Rüstung, Uran, Wasserstoff …) mit Themen-Icons aus dem Discover-Satz.
7. **Stöbern**: Regionen, Anlageklassen, Anbieter.
8. **Werkzeuge**: Depot-Röntgen, Vergleich, Förderrechner, Merkliste.

**ETF-Seite** (ein Finger, ein Daumen-Scroll):
Kopf mit Kurve und Zeitraum (1M bis 10J), Marken AV-Depot · Trade Republic · Scalable, Knöpfe Vergleichen · Merken · Röntgen →
Kennzahlen (TER, Volumen, SRI, Replikation) → **Quant-Block** (Ring, Faktorprofil, Abdeckung, 50-%-Regel) →
**Bewertung** (KGV, EV/Umsatz, EV/EBITDA, KBV, FCF) → **Top 10 Bestände** mit Quant-Chips und Link zur Aktienseite,
„Alle N Positionen“ als Blatt → Länder und Branchen → Kosten und Aufbau (KID-Link) → Risiko (SRI-Skala, Schwankung,
größter Verlust) → Wo handelbar → AV-Depot-Kasten (Förderung) → **Gleicher Index, andere Anbieter** → Datenquellen.

**Depot-Röntgen**: mehrere ETFs mit Beträgen → zusammengeführte Bestände (Doppelungen mit „2×“), Quant-Durchschnitt
(50-%-Regel), Faktorprofil, Länder, Branchen, gewichtete Kosten.

### Neuer Einstieg (19.12.2026, Owner-Wunsch: einfacher, Apple-/Netflix-Stil)

- `#/etfs` öffnet die **ETF-Charts** (`vorsorge/ui/etfziel.js`): oben Günstigste · Stärkste (5 Jahre) · Größte, Platz 1 als Bühne, darunter je Korb (Welt, Amerika, Technologie, Europa, Schwellenländer, Deutschland, Ruhiger Baustein) eine Top 10 zum Wischen, eine Zahl je Karte. In die Charts kommen nur Index-ETFs fürs AV-Depot ab 100 Mio. € und einem Jahr am Markt, ohne aktive, Hebel- und Branchen-ETFs.
- `#/etfs/abfrage`: drei Fragen zu **Produkteigenschaften** (Korb, Schwankung, Kosten/Wertentwicklung/Größe), Mehrfachauswahl, Ergebnis sofort darunter. Keine Fragen zur Person (EINORDNUNG.md, § 34f GewO).
- `#/etfs/mix`: **Mein Mix**: mehrere ETFs gewichten (Schieberegler, Summe bleibt 100 %), Regionen, gewichtete Kosten und Risikoklasse, Verlauf des Mix über 1–10 Jahre aus den Anbieter-Kursreihen (fehlt eine Reihe, die älteste Schwester-Anteilsklasse) und Projektion mit 3/5/7 % vor Kosten, optional mit AV-Zulage aus dem Regelwerk (`engines/funding.js`). Mix nur im Browser (`vu-vorsorge-mix-v1`).
- `#/etfs/screen`: Rangliste, ein Fonds je Zeile, Varianten aufklappbar; Rangplatz nur ab 100 Mio. € und einem Jahr. Die bisherige Startseite bleibt unter `#/etfs/entdecken`.

Nachtrag 20.12.2026 (Owner-Feedback): Die Charts starten mit „Stärkste“ (5 Jahre Wertentwicklung); jede Kachel zeigt den Vergleich 1, 3, 5 und 10 Jahre und die Kosten, und jede Reihe sagt, wonach sie geordnet ist. Screener und Mein Mix stehen im Vorsorge-Menü. Der Vorsorge-Start hat eine eigene Kopfkachel (Altersvorsorgedepot, Zulage zur Sparrate), der Planer zeigt oben die nötige Sparrate.

## 3. Website (Desktop)

Gleiche Reihenfolge, breiter: Bühne über volle Breite mit Kurve rechts; Reihen zeigen 5–7 Plakate; Index-Vergleich
als Tabelle mit Kurven links; ETF-Seite zweispaltig ab 1024 px (links Kurve, Quant, Bestände; rechts Kennzahlen,
Kosten, Handelsplätze, AV-Depot). Jede ETF-Seite hat eine eigene Adresse `#/etf/<ISIN>` zum Teilen.

## 4. Was aus dem bisherigen Vorsorge-Bereich bleibt

Bleiben unverändert: Start, Planer, Rechner, Förderung, Frühstart, Riester, Kosten, Portfolio, Vergleichen, Monitor,
Europa, Anbieter, Watchlist, Wissen, Daten. Ersetzt: die US-zentrierte ETF-Liste und ETF-Seite (`#/etfs`, `#/etf/<Ticker>`);
die alte Ansicht bleibt unter `#/etfs?alt=1` und als Rückfall, solange die ETF-Welt-Daten fehlen.
Noch offen: alte Index-Seiten (`#/index/<id>`) auf die Index-Gruppen der ETF-Welt umstellen, Watchlist der alten Ansicht
in die Merkliste übernehmen, Monitor auf ISIN erweitern, Steuer (Teilfreistellung), Spread und Sparplankosten je Broker, Reels.

## 5. Datenlauf

`.github/workflows/vorsorge-etf-welt.yml`, wöchentlich Sa 01:17 UTC (Wecker): ESMA → Emittenten und LS-X parallel → Bau
(`products/vorsorge/producer/build-ucits.mjs`) → Datenzweig `data/live` (`vorsorge/data/ucits`, Datenart `vorsorgeEtfWelt`).
Tests: `products/vorsorge/tests/ucits.test.mjs` (UC-1 bis UC-6).
