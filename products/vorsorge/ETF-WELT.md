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

**Positionslisten kleinerer Häuser (31.12.2026)**: Robeco, ARK Invest Europe mit Rize (sperrt den Datenlauf seit 31.12.2026, HTTP 403), KraneShares und Avantis bieten die volle Liste offen
an (`scripts/vorsorge/lib/issuers-klein.mjs`), State Street auch für CLO- und Rohstoff-ETFs. HANetf-Listen werden über die ISIN im Verzeichnis
zugeordnet, auch wenn der Fonds den Namen einer anderen Marke trägt; nach der ersten Sperre fragt der Lauf dort nicht weiter an.
**Index hinter Puffer-, Prämien- und Hebel-ETFs** (`hart: "basis"`): iShares US Large Cap Buffer, First Trust Vest (U.S. Equity, Nasdaq-100), der
Nasdaq 100 Covered Call und die 2x-ETFs von L&G auf DAX und FTSE 100 halten Optionen oder Tauschgeschäfte. Gezeigt werden die Aktien des Index mit Hinweis, ohne Quant-Wert und KGV, weil
das Auszahlungsprofil ein anderes ist. ETFs auf einen Tagesgeldzins per Swap haben keine Positionen; die Seite sagt das.
Weiter ohne Liste: Vanguard, WisdomTree, Fidelity, PIMCO, Pictet, BNY, Morgan Stanley und onemarkets (Sperre, wird nicht umgangen) sowie
Häuser ohne offene Datei (u. a. Allianz, UniActive, Columbia Threadneedle, Nordea, abrdn, Amundi PEA).

**Ersatzlisten (01.01.2027)**, `products/vorsorge/producer/ersatzlisten.mjs`: für ETFs, deren Anbieter Abrufe sperrt (vor allem Vanguard, WisdomTree,
Fidelity), ohne jeden Abruf dort. `teil`: Vanguards FTSE-Regionen als Ausschnitt der vollen Liste des iShares FTSE All-World. `ucits`: ein anderer ETF
auf denselben oder einen fast gleichen Index. `us`: US-Schwesterfonds laut SEC N-PORT (`vorsorge/data/holdings`, höchstens 300 Tage alt, die 100 größten
Positionen), ohne Quant-Wert und KGV, auf der Seite als „US-Vergleichsfonds“. `mix`: Vanguard LifeStrategy 20 bis 80 aus
seinen Bausteinen (Anteile laut Fondsseite 2026, feste Tabelle `MIX`; einmal im Jahr prüfen), jeder Baustein über einen anderen ETF. Vanguard ESG Global
All Cap aus den US-Fonds ESGV und VSGX; den USA-Anteil liefert der Vergleich mit VT. `top`: Vanguard FTSE All-World High Dividend Yield,
WisdomTree Artificial Intelligence und Global Quality Dividend Growth, Fidelity Global und US Quality Income zeigen ihre eigenen 25 größten Positionen, einzeln
nachgeschlagen (`recherche/etf-toplisten.json`), ohne Quant-Wert, Länder und Branchen; US-Fonds taugen dort nicht als Ersatz (andere Indizes). Aktuell hält sie die
[Wochenprüfung](WOCHENPRUEFUNG.md), nach 75 Tagen ohne neuen Stand verschwinden sie. Jede Liste trägt ihren Hinweis in `htext`. Nur eindeutige Paare; eine
eigene Liste des Anbieters geht immer vor. Die SEC-Meldungen
frischt `research.yml` (`vorsorge-etf`, Job `nport`) am 20. Januar, April, Juli und Oktober auf (`core/registry/schedule.json`).

**ESMA-Ausfall (31.12.2026)**: Antwortet das Register nicht, versucht der Lauf es dreimal und nimmt dann das Verzeichnis des letzten
erfolgreichen Laufs, höchstens 16 Tage alt. So fallen die Tageskurse nicht mit aus; neue ETFs kommen mit dem nächsten ESMA-Abruf dazu.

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

**ETF-Seite** (seit 29.12.2026 im Aufbau der Aktienseite, Owner-Freigabe; `vorsorge/ui/etfseite.js`, `etfseite.css`, Bausteine aus
`assets/vu-stock-sheet.css` und `aktie/*.css`):
Kopf mit Merken → Verlauf aus 10.000 € (1M bis 10J, Max, Wert unter dem Finger) → Reel → „In drei Sätzen“ (Inhalt, Kosten, Schwankung) →
„Was in … steckt“ (Quant-Gesamtwert, Länder und Branchen, Positionen) → Module als Kacheln mit Fenster (ETF-Analyse, Bewertung, Risiko,
Kosten, Dividenden, Handelbar, Altersvorsorgedepot) → Entwicklung (Jahre, Sparplan, Rückgänge) → News zu den 15 größten Aktien (Insights) →
gleicher Index bzw. gleiches Thema → Varianten → Vergleichen, In Mein Mix. `#/etf/<ISIN>/analyse` ist die ETF-Analyse mit Reel und Steckbrief,
`…/reel` öffnet das Reel. Regeln: Fehlt ein Wert, fehlt die Kachel. Reihen in Fondswährung zeigen nur die Linie. Prozentwerte ohne geprüfte
Kursreihe werden nicht gezeigt. Das Reel steht unter dem Verlauf und zusätzlich in der ETF-Analyse. Das Land einer Position kommt vom Anbieter
(`positionsLand()`), ein US-Ticker macht eine Aktie nicht zur US-Aktie (TSMC, ASML, SK Hynix). Bei Dach-ETFs (Fonds im
Fonds, z. B. IE00B3Y8D011, LU0397221945) zählt der Sitz der enthaltenen Fonds nicht als Land.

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
als Tabelle mit Kurven links; ETF-Seite bis 1240 px wie die Aktienseite, Module dreispaltig ab 1024 px. Jede ETF-Seite hat eine eigene Adresse `#/etf/<ISIN>` zum Teilen.

## 4. Was aus dem bisherigen Vorsorge-Bereich bleibt

Bleiben unverändert: Start, Planer, Rechner, Förderung, Frühstart, Riester, Kosten, Portfolio, Vergleichen, Monitor,
Europa, Anbieter, Watchlist, Wissen, Daten. Ersetzt: die US-zentrierte ETF-Liste und ETF-Seite (`#/etfs`, `#/etf/<Ticker>`);
die alte Ansicht bleibt unter `#/etfs?alt=1` und als Rückfall, solange die ETF-Welt-Daten fehlen.
Noch offen: alte Index-Seiten (`#/index/<id>`) auf die Index-Gruppen der ETF-Welt umstellen, Watchlist der alten Ansicht
in die Merkliste übernehmen, Monitor auf ISIN erweitern, Steuer (Teilfreistellung), Spread und Sparplankosten je Broker, Reels.

## 5. Datenlauf

`.github/workflows/vorsorge-etf-welt.yml`, zwei Umfänge (Wecker, `core/registry/schedule.json`):

- **Kurse**, Mo–Fr 22:17 UTC (nach Schluss der LS Exchange um 23 Uhr Berlin): ESMA → NAV schlank und LS-Reihen parallel → Bau →
  Datenzweig `data/live` (`vorsorge/data/ucits`, Datenart `vorsorgeEtfWelt`). Stammdaten und Bestände kommen aus dem letzten guten Stand
  (Artefakt `etf-welt-letzter-stand`, 35 Tage).
- **Vollauf**, Sa 01:17 UTC: zusätzlich Kosten, Risikoklasse, Bestände und ganze NAV-Reihen (rund 16.500 Anfragen, 70 Minuten).

Wie alt darf ein Kurs sein (Entscheidung 25.12.2026, Owner „die ETF-Kurse müssen immer aktuell gehalten werden“):

| Gruppe | Quelle | Takt | Alter nach dem Abendlauf |
|---|---|---|---|
| rund 2.960 sichtbare ETFs mit NAV-Reihe | Anbieter; Sammelabruf bei Amundi, BNP, HSBC, L&G, iShares (thesaurierend), sonst eine Anfrage je Fonds | jeden Werktag | 1 bis 2 Handelstage (der NAV erscheint erst am Folgetag) |
| rund 210 ohne Reihe, aber mit täglichem Anteilswert (iShares unter einem Jahr, Global X, Janus Henderson, Goldman Sachs, Deka) | LS-Reihe, fortgesetzt mit den Anteilswerten (unten) | jeden Werktag | 1 bis 2 Handelstage |
| Klasse A: sonst ohne NAV, ab 100 Mio. € oder auf der Startseite (rund 30) | LS Exchange | jeden Werktag | 0 Handelstage |
| Klasse B: sonst ohne NAV, übrige sichtbare (rund 660) | LS Exchange | Umlauf in 2 Werktagen | höchstens 1, bei einem ausgefallenen Lauf 2 |
| Klasse C: ohne NAV, in der App ausgeblendet oder ohne Handel | LS Exchange | 50 je Tag | rund 7 |

„Alle jeden Tag“ geht mit der LS Exchange nicht: je Anfrage ein Papier, kein Sammelabruf, und am 25.12.2026 kam nach 849 Abrufen
HTTP 403. Deshalb höchstens 600 Anfragen je Tag (`LS_TAGESBUDGET`), nie mehrere Runner.

**Anteilswerte statt LS-Abruf (27.12.2026).** Mengen aus einer Simulation des Tagesplans auf dem Stand vom 23.12.2026:
- Ganze Reihe neu lesbar: BNP Paribas (45, gefragt wird jetzt in der Währung der Klasse) und Invesco (113, zweiter Dateiaufbau und `&amp;` im Namen).
- Nur der letzte Wert je Tag: der NAV-Lauf sammelt ihn in `punkte.json` (Teil des letzten guten Stands), der Bau setzt die LS-Reihe
  damit fort (`scripts/vorsorge/lib/punkte.mjs`): ab dem ersten gesammelten Tag nur Anteilswerte, davor nur LS-Kurse, verbunden über das mittlere
  Verhältnis von mindestens 5 gemeinsamen Tagen. Weicht das Niveau um mehr als 3 % oder im Mittel ein Tag um mehr als 1,5 % ab
  (falsche Währung, Split), bleibt es bei der LS Exchange. Die LS-Reihe wird alle 20 Handelstage nachgezogen; stockt der Anbieter, sofort wieder.
  Die ETF-Seite nennt den Tag des Wechsels.
- Anteilswert und LS-Kurs desselben Tags sind verschiedene Uhrzeiten: Schwellenländer-Fonds bewerten zum Schluss in Asien, die LS schließt
  um 23 Uhr. Am 23.11.2026 lagen dadurch bis zu 5 % dazwischen, bei allen Anbietern gleich. Fehlt am Basistag ein Anteilswert (BNP und
  andere am 23.06., Feiertag in Luxemburg), zählt der letzte davor. Beides verschiebt 1M und 6M um einige Punkte und ist kein Fehler.
- Währung einer NAV-Reihe ist die der **Anteilsklasse**, nicht die des Fonds: iShares aus der Fondsliste, Ossiam aus dem Namen; nennt der Anbieter
  keine (HANetf), entscheidet der Vergleich mit dem LS-Kurs, sonst gilt die LS-Reihe. Bis 27.12.2026 waren 128 iShares-ETFs falsch umgerechnet.
- **Anbieter mit Zielgruppen-Abfrage** (Owner-Freigabe 27.12.2026, „Deutschland, Privatanleger“, `docs/ETF_DATA_RIGHTS.md` Punkt 5):
  L&G (59 ETFs, eine Liste mit allen Tageswerten) und First Trust (54, davon 24 bisher als „Franklin“ geführt, eine Anfrage je ETF) bieten
  die ganze Preishistorie als CSV an: Anteilswert ohne Ausschüttungen, Währung in der Datei (`scripts/vorsorge/lib/issuers-zielgruppe.mjs`).
  Bei Deka (55) sammelt der NAV-Lauf nur den Anteilspreis der Fondsseite (eine Anfrage je ETF); die Reihe liegt hinter einem Dialog mit
  Zustimmung zu den Nutzungsbedingungen und wird nicht abgerufen. UBS (190) bleibt an der LS Exchange: Die Seite zeigt Anteilswerte nur
  im Browser an, ein Probeabruf endete mit HTTP 403, seitdem keine weitere Anfrage.
- Es bleiben rund 690 ETFs an der LS Exchange (Simulation auf dem Stand vom 27.12.2026): täglich dran sind rund 535, der Rest am Folgetag,
  zusammen 96 % aller sichtbaren ETFs. Der Umlauf bleibt deshalb bei 2 Werktagen; „alle täglich“ passt erst, wenn auch UBS wegfällt (rund 500).
  Die übrigen: UBS 190, Vanguard 101, WisdomTree 81, Fidelity 45 (HTTP 403), iShares 32 und Amundi 31 (nicht auf der deutschen Seite),
  der Rest kleine Häuser ohne Adapter.

Ausweg für tägliche Schlusskurse aller sichtbaren ETFs ohne NAV (nicht in Betrieb, Owner-Entscheidung): Marketstack-Xetra-Schlusskurse.
Das Kontingent ist vorhanden (100.000 Credits je Monat, am 18.12.2026 noch 91.897 frei; Probe `docs/reports/vorsorge-etf-probe/`), Bedarf
rund 690 ETFs × 21 Tage ≈ 14.500 Credits. Lücken: 69 % der Xetra-ETFs im Verzeichnis, 61 von 85 geprüften mit Historie. Die
eingetragene Anzeige-Berechtigung (`core/rights/marketstack-display.json`) nennt Aktien, nicht ETFs, und müsste erweitert werden.

Regeln (`scripts/vorsorge/lib/frische.mjs`):
- Alter in **Handelstagen** (Kalender XETR). Keine Werte nach heute, keine Fortschreibung am Feiertag; LS-Kurse des laufenden Tags erst nach Schluss.
- **NAV älter als 10 Handelstage** (Monatswerte von Goldman Sachs, eingestellte Reihen) weicht der jüngeren LS-Reihe, eine Reihe aus Monatswerten immer.
- **Letzter Kurs älter als 60 Handelstage**: keine Wertentwicklung, keine Kurve.
- **Kennzahl** `frische` in `liste.json`: Anteil der sichtbaren ETFs mit Kurs höchstens 3 Handelstage alt. **Alarm unter 95 %** (Issue
  `pipeline-alarm`, Quelle `vorsorge-etf-kurse`; `/status/` zeigt „eingeschränkt“). Normal sind über 99 % (25.12.2026: 99,5 %); 95 % reißt,
  wenn Klasse B stehen bleibt (rund 20 % der sichtbaren ETFs) oder einer der großen Anbieter ausfällt, nicht bei einem kleinen.
- **Positionslisten** (30.12.2026): `bestaende` in `liste.json` zählt sichtbare ETFs mit eigener Liste, die höchstens **14 Tage** alt ist.
  Alarm unter **90 %** oder wenn mehr als die Hälfte der Listen eines Anbieters (ab 10) älter als **35 Tage** oder ohne Datum ist, im selben
  Issue wie die Kurse. HSBC veröffentlicht die Listen seiner Index-ETFs mit rund drei Wochen Verzug; das ist kein Fehler. Verliert ein Bau
  mehr als 10 % der ETFs mit Positionen, wird er nicht geschrieben.
- **Listen werden verrechnet** (`scripts/vorsorge/lib/bestand-netto.mjs`): Zeile und Gegenzeile desselben Papiers heben sich auf, Kassen-,
  Margin- und Devisenzeilen werden eine Zeile „Liquidität“. Meldet ein Swap-ETF danach nur noch den Index, gilt die Liste des
  Schwesterfonds. Teillisten (UBS nennt bei Anleihen nur die größten Papiere) zählen den Rest als „Ohne Angabe“. Summen über 100 % bleiben
  bei Fonds mit Futures oder Derivaten möglich.
- **Geschlossene Fonds** (`istGeschlossen()`): kein Kurs seit über 10 Handelstagen und an keinem Handelsplatz gelistet, oder ein Laufzeit-ETF
  nach seinem Endmonat; die App blendet sie aus.
- Die ETF-Seite nennt das Datum des letzten Kurses; älter als die Grenze heißt es „Kein aktueller Kurs“.
- Verliert ein Bau mehr als 10 % der ETFs mit Wertentwicklung (EZB- oder Anbieterausfall), wird er nicht geschrieben.

Tests: `products/vorsorge/tests/ucits.test.mjs` (UC-1 bis UC-7), `products/vorsorge/tests/etf-frische.test.mjs` (FR-1 bis FR-11), `products/vorsorge/tests/etf-bestand-netto.test.mjs`,
`products/vorsorge/tests/etf-nav-punkte.test.mjs` (NP-1 bis NP-8), `products/vorsorge/tests/etf-nav-zielgruppe.test.mjs` (ZN-1 bis ZN-7).
