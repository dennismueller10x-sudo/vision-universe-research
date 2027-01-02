# Backtest 2.0 – Protokoll (Entwurf, Fassung 2 vom 21.11.2026)

**Forschung, nicht zertifiziert.** Status: **ENTWURF**. Eingefroren wird vor dem ersten Lauf (SHA-256 im Lauf-Manifest und hier).
Anlass: [BEFUND-POSITIONSGROESSE.md](BEFUND-POSITIONSGROESSE.md).

Fassung 2 (Owner 21.11.2026: „Wir müssen das machen, was funktioniert“): kein fester Depotrahmen mehr. Positionszahl, Gewichtung,
Haltedauer, Stopps und Marktfilter sind **freie Stellschrauben**, die die Suche selbst einstellt. Fassung 1 legte 10 Positionen zu
höchstens 10 % fest; das war eine Faustregel, kein Befund, und ist entfallen.

## 1. Frage

Welche Regel, gebaut aus den Methoden von Supertrader und Quant mit frei gewählter Depotführung, hätte nach Kosten mehr erzielt als ein
gewöhnlicher Index-ETF (SPY, QQQ), und **hält dieser Vorsprung auf Jahren, die die Suche nicht gesehen hat?**

## 2. Suchraum (frei)

| Stellschraube | Werte |
|---|---|
| Signalquelle | jede auf Tagesbalken rechenbare Methode aus C01–C13; jedes Quant-Profil; Referenz „Marktführer“ (relative Stärke 6 Monate, über der 200-Tage-Linie); Kombinationen aus zwei Quellen (Schnittmenge oder Vereinigung) |
| Positionen | 1, 3, 5, 8, 10, 15, 20, 30 |
| Gewichtung | gleich; nach Risiko bis zur Stopp-Marke; nach Signalstärke; Kappe je Titel 100 %, 50 %, 25 %, 15 % |
| Nachkauf | aus, wie Quelle |
| Ausstieg | Regel der Methode; nachgezogener Stopp 10 / 15 / 25 / 35 % ab Hoch; Schluss unter 50- bzw. 200-Tage-Linie; feste Haltedauer 1 Woche, 1, 3, 6, 12, 24 Monate |
| Marktfilter | keiner; SPY über SMA200; SPY über SMA50 |
| Universum | Top 500, 1.000, 3.000 nach Ø Dollarumsatz 20 Sitzungen; Kurs ≥ 5 $ oder ≥ 10 $ |

Fest bleiben nur Dinge, die keine Wahl sind, sondern Wirklichkeit: Kosten (1 bp Gebühr + 5 bp Slippage + halber Spread nach ADV20 je
Seite, `quant/engines/portfolio-construction.cjs#halfSpreadBps`), Endwerte delisteter Titel (Übernahme 100 %, unbekannt 70 %, Insolvenz 0 %),
kein Hebel, kein Blick in die Zukunft (Entscheidung zum Schluss, Ausführung zur nächsten Eröffnung), Tagesbalken-Mehrdeutigkeit in beiden
Lesarten (Urteil nur, wenn beide gleich ausfallen).

Die Suche ist ein Gitter über diese Werte, ergänzt um eine zufällige Stichprobe; die Zahl aller geprüften Kombinationen wird gezählt und
geht in die Korrektur (§4) ein.

## 3. Finden und Bestätigen (Walk-forward)

Die Suche darf alles einstellen, aber nur auf den Lernjahren. Bestätigt wird auf den folgenden Jahren, die sie nicht gesehen hat:

| Runde | Lernen | Bestätigen |
|---|---|---|
| 1 | 2008–2013 | 2014–2016 |
| 2 | 2008–2016 | 2017–2019 |
| 3 | 2008–2019 | 2020–2022 |
| 4 | 2008–2022 | 2023–Ende |

Je Runde wählt eine feste Regel die beste Kombination der Lernjahre (höchste Rendite nach Kosten über SPY bei einem maximalen Verlust,
der nicht schlechter als −50 % ist). Gezählt wird nur die aneinandergereihte Bestätigungskurve 2014–Ende: Sie zeigt, was ein Kunde mit
diesem Vorgehen tatsächlich erlebt hätte. Zusätzlich je Kombination die Ergebnisse über den Gesamtzeitraum, beschreibend.

Ehrlicher Vermerk: Alle Jahre ab 2008 wurden in früheren Studien schon geöffnet (Holdout 06.11.2026, E3, Labor). Die Unabhängigkeit kommt
aus dem Walk-forward selbst: Die Auswahl jeder Runde sieht die Bestätigungsjahre nicht.

### Stresstest 1995–2007 und Langfrist-Faktoren (Owner 21.11.2026)

- **Stresstest 1995–2007** (Dotcom-Blase und -Crash): dieselbe Suche, gekennzeichnet „nur heutige Überlebende, zu gut gerechnet“,
  weil delistete Titel erst ab 2005 im Archiv liegen. Er fließt nicht ins Urteil ein und dient nur als Ausschluss: Verliert eine
  Kombination selbst mit diesem geschönten Datensatz stark, ist das ein Warnsignal.
- **Langfrist-Faktoren 1926–heute** aus der Kenneth R. French Data Library (frei verfügbar; Owner-Freigabe der Quelle 21.11.2026):
  eigene Auswertung auf Faktor-Ebene, getrennt von dieser Suche ([../longrun/BERICHT.md](../longrun/BERICHT.md)).

## 4. Urteil

- **schlägt den Index:** Die Bestätigungskurve 2014–Ende liegt nach Kosten über SPY, mit p ≤ 0,05 nach Korrektur für die Zahl aller
  geprüften Kombinationen (Deflated Sharpe und Monte-Carlo wie E3).
- **schlägt nur in Phasen:** Vorsprung belegt nur, wenn SPY über bzw. unter seiner 200-Tage-Linie liegt.
- **nur risikobereinigt:** Sharpe höher und Verlust kleiner, Rendite nicht.
- **schlägt nicht.**

Berichtet werden: die Bestätigungskurve, die je Runde gewählte Kombination (zeigt, ob die Wahl stabil ist), die besten 20 Kombinationen des
Gesamtzeitraums mit Spannweite, und welche Stellschrauben am meisten ausmachen. Alle Ergebnisse, auch die schlechten.

## 4a. Fassung 3: zweiter Versuch mit robuster Auswahl (21.11.2026, nach Einsicht)

**Offen gekennzeichnet als zweiter Versuch, nach Einsicht in das Ergebnis von Lauf 44918416065.** Dort wählte die Regel aus §3 in drei
von vier Runden Depots mit einer bis drei Aktien (Lern-Überrendite bis +54 % p. a.), die auf den Bestätigungsjahren zusammenbrachen
(Bestätigungskurve −19,9 % p. a.); Urteil Fassung 2: schlägt nicht. Dieses Urteil bleibt stehen.

Neue Auswahlregel (Owner 21.11.2026), gerechnet auf denselben Jahreskennzahlen, im selben Lauf neben Fassung 2 berichtet:
- nur Kombinationen mit mindestens 10 Positionen und max. Verlust in den Lernjahren ≥ −50 %;
- Wert = Median der Lern-Überrendite über SPY von Kombination und ihren Nachbarn (eine geordnete Stellschraube eine Stufe verschoben:
  Positionen, Gewichtung, Universum, Ausstieg innerhalb derselben Art; Signalquelle und Filter fest); höchster Wert gewinnt.

Begründung: Eine Einstellung, deren Nachbarn ebenfalls gut sind, ist weniger wahrscheinlich ein Zufallstreffer. Urteil und Statistik wie §4;
weil die Regel nach Einsicht festgelegt wurde, gilt ein positives Ergebnis nur als Hinweis, der vorwärts bestätigt werden muss.

**Datenprüfung im selben Lauf:** Sitzungssprünge ×2 bis ×5 (unterhalb DQ-K5) je Gruppe heutige / delistete Titel und die Spalten der
delisteten Rohreihen; dazu Modus `backtest2-survivors` ohne delistete Titel als Vergleich (zu gut gerechnet, nicht für das Urteil).

## 4b. Stufe 2 Ergebnis und Stufe 3: Faktor-Depots im Walk-forward (22.11.2026, vor dem ersten Lauf festgelegt)

**Ergebnis Stufe 2** (Lauf 45004821417, 201 Monate 2010–09/2026, nach Kosten): phasenfest gegen das Universum sind nur
Momentum + Bruttogewinn je Bilanzsumme (17,0 % p. a., SPY 14,5 %), dieselbe Kombination mit Rückkäufen (16,3 %) und Rückkäufe allein
(15,2 %). Rule of 40, Bewertung, Wachstum, niedrige Schwankung, Nähe zum 52-Wochen-Hoch und kurzfristige Umkehr tragen nicht. Bei 30
Versuchen ist das ein Hinweis, kein Beweis: die Auswahl kannte alle Jahre.

**Stufe 3** prüft deshalb, ob eine Auswahl, die nur die Lernjahre kennt, SPY auf den folgenden Jahren schlägt
(`scripts/research/backtest2/faktor-wf.mjs`, Modus `merkmale-wf-smoke` / `merkmale-wf`). Festgelegt vor dem ersten Lauf:
- Raster 512 Depots: Signal (22 Merkmale, 7 Kombinationen der Stufe 2, Trend + Bruttogewinn/Bilanz, 52-Wochen-Hoch +
  Bruttogewinn/Bilanz, Näherung des Quant-Scores) × bestes Zehntel/Fünftel × Top 500/1.000 × gleich/nach Börsenwert gewichtet ×
  ohne/mit Marktfilter (SPY über 200-Tage-Linie, sonst Kasse ohne Zins). Monatlich neu, Kosten = Umschlag × Kosten je Seite.
- Runden: Lernen 2010–2013/2016/2019/2022, Bestätigen 2014–2016, 2017–2019, 2020–2022, 2023–Ende; Bestätigungsjahre verkettet.
- **Fassung A** (das Urteil): zugelassen sind Depots, die in den Lernjahren in beiden Hälften und in ≥ 60 % der Jahre vor SPY lagen und
  höchstens 50 % verloren; gewählt wird der höchste Median der Lern-Überrendite aus Depot und Nachbarn (eine Einstellung anders,
  Signal fest). Ohne Kandidat hält die Runde SPY.
- **Fassung B** (Hypothese, vor 2014 veröffentlicht: Momentum, Jegadeesh/Titman 1993; Bruttogewinn je Bilanzsumme, Novy-Marx 2013):
  Momentum + Bruttogewinn/Bilanz, bestes Fünftel, Top 1.000, gleich gewichtet, ohne Filter; dazu alle 16 Einstellungen dieses Signals.
- **Vergleich Quant:** Näherung von quant-v2.4.1 (Faktorgewichte des Vertrags, nur hier verfügbare Bausteine, ohne Revisionen).
- Urteil „schlägt SPY“ nur, wenn Fassung A auf den verketteten Bestätigungsjahren nach Kosten vor SPY liegt und der Block-Bootstrap
  p < 0,10 ergibt; sonst „nicht belegt“. Folgen für den Quant-Score nur in einem eigenen PR mit Vorher/Nachher.

**Ergebnis Stufe 3** (Lauf 45050488159, Bestätigung 2014–09/2026 verkettet, SPY 14,1 % p. a., QQQ 19,4 %, RSP 10,9 %):
- Fassung A 12,9 % p. a. (−1,1 Pp gegen SPY, p 0,44): **nicht belegt.** Aus vier bis dreizehn Lernjahren findet die Auswahl keine
  stabile Regel (Runde 2 ohne Kandidat, Runde 3 niedrige Schwankung).
- Fassung B 16,4 % p. a. (+2,3 Pp, max. Verlust −25,6 % gegen −23,9 %, 7 von 13 Jahren vorn, p 0,15): **Hinweis, nicht belegt.**
  Ohne Marktfilter liegen 7 der 8 Einstellungen vor SPY (+2,3 bis +5,5 Pp; bestes Zehntel der Top 500 p 0,07); **mit** Marktfilter
  liegen alle 8 dahinter (−2,8 bis −6,5 Pp).
- Quant-Näherung 12,7 % p. a. (−1,3 Pp): Bewertung, Wachstum und niedrige Schwankung ziehen den Score auf diesen Jahren nach unten;
  Bruttogewinn je Bilanzsumme trägt heute nur 3 % des Gesamtgewichts.
- Folgerung (eigene PRs): Quant-Variante „Momentum + Profitabilität“ gegen quant-v2.4.1 auf den PIT-Dokumenten vergleichen;
  Supertrader-Marktfilter und Profitabilitätsfilter prüfen; Kurssignale allein (200-Tage-Linie, 52-Wochen-Hoch, Umkehr) schlagen
  SPY nicht.

## 4c. Quant-Varianten auf PIT-Dokumenten (22.11.2026, Owner „Ok“ zum Plan; vor dem ersten Lauf festgelegt)

Frage: Trennt ein Gesamtscore mit mehr Gewicht auf Momentum und Profitabilität die künftigen Gewinner mindestens so gut wie die
heutigen Gewichte? `scripts/research/quantscore/variant-pit.cjs`, `research.yml` Teil `quality-marge-pit`, Modus `quant-varianten`.
Gleiche Titel und gleiche Faktor-Scores (V10-Rekonstruktion der Produktfaktoren auf neu gebauten PIT-Dokumenten, 2010–2025,
wöchentliche Stichtage wie quality-marge-pit), nur die Gewichtung des Gesamtscores ändert sich:
- `live` Q .10 G .15 V .15 P .15 M .25 R .05 (heute, ohne Revisionen renormiert);
- `tilt` Q .10 G .05 V .05 P .30 M .45 R .05;
- `mp` Momentum .50 + Profitabilität .50;
- `mgpa` Momentum .50 + Bruttogewinn je Bilanzsumme .50 (Hypothese B der Stufe 3).

Kennzahlen je Horizont (3 und 12 Monate): IC, Q5−Q1, oberes Fünftel und dessen Abstand zu SPY (Kursrendite, Einstieg einen Balken
später, ohne Kosten); gepaarte Differenzen gegen `live` mit Newey-West-t, Holm über alle Vergleiche. Dazu Vorher/Nachher am letzten
Stichtag (Rangkorrelation, Überlappung der oberen 10 %).

**Entscheidungsregel:** Eine Variante wird für das Produkt vorgeschlagen, wenn ihr IC gegen `live` bei 3 **und** 12 Monaten nicht
kleiner ist (Punktschätzer ≥ 0) und ihr oberes Fünftel bei 12 Monaten weiter vor SPY liegt als das von `live`. Erfüllen mehrere die
Regel, gewinnt die mit der höchsten Rangkorrelation zu `live` (die kleinste Änderung für Nutzer). Der Umbau des Produkt-Scores folgt in
einem eigenen PR (neue Fassung von quant-v2.json, Vorher/Nachher auf den Produkt-Eingängen); Revisionen behalten ihr Gewicht.
Grenzen: heutige Survivors, Kursrendite, keine Kosten – deshalb nur die Rangfolge der Varianten, keine Renditeaussage.

**Ergebnis** (Lauf 45054479353; 176 Stichtage 2012–2025, im Median 822 Titel): IC 3/12 Monate live 0,036/0,046, tilt 0,038/0,049,
mp 0,036/0,047, mgpa 0,028/0,040; oberes Fünftel − SPY (12 Monate) live +1,35 %, tilt +1,55 %, mp +1,75 %, mgpa +3,67 %.
Δ IC gegen live: tilt +0,0014/+0,0025, mp −0,00003/+0,0009, mgpa −0,0078/−0,0062 (alle Holm 1,0). **Nach der Regel gilt tilt**
(mp verfehlt den 3-Monats-IC knapp, mgpa trennt im oberen Fünftel am stärksten, im IC aber schwächer). Vorher/Nachher am 26.12.2025:
Rangkorrelation tilt–live 0,95, Überlappung der oberen 10 % 78 %. Auffällig: Q5−Q1 ist bei allen Varianten negativ (live −11 % über
12 Monate) – auf heutigen Survivors erholen sich schwache Titel, die überlebt haben; deshalb zählt hier das obere Fünftel, nicht die Spanne.
Folge: eigener PR für den Produkt-Score (quant-v2.json, Gewichte von tilt, Revisionen behalten 0,15, die übrigen mit 0,85 skaliert).

## 4d. Vorwärtstest (registriert am 22.11.2026)

`scripts/research/vorwaerts/forward.mjs` (nur lesend, beliebig wiederholbar: `node scripts/research/vorwaerts/forward.mjs`). Er braucht
keinen eigenen Speicher: die Faktor-Snapshots `quant/data/product/factor-evidence-history/vu-factor-evidence-2.0.0/<datum>.json.gz`
werden nie überschrieben. Festgelegt:
- Je Monat der erste Snapshot; je Variante (`live` mit Revisionen, wo vorhanden; `tilt`; `mp`, Gewichte wie §4c) das obere Fünftel der
  Titel mit allen Pflichtfaktoren, gleich gewichtet; Einstieg und Ausstieg zum Schluss des ersten Handelstags nach dem Snapshot
  (`quant/data/market/discover-series`, Kursrendite), 6 bp je Seite auf den Umschlag; Vergleich SPY aus derselben Reihe.
- **Zählt ab Dezember 2026.** Oktober und November 2026 sind Vorlauf (nach dem Ende des Studienfensters 09/2026, aber vor der
  Registrierung). Urteil frühestens nach 12 Monaten; öffentlich nur mit Owner-Freigabe (Renditeaussage).
- Erster Stand (Vorlauf, ein Monat Okt.–Nov.): live −1,5 %, tilt −2,5 %, mp −1,6 %, SPY −2,0 % – ein Monat sagt nichts.

## 4e. Vorwärtstest Fassung B (registriert am 23.11.2026, vor dem ersten gezählten Monat)

Anlass: Der einzige phasenfeste Hinweis der Stufen 2 und 3 ist Momentum + Bruttogewinn je Bilanzsumme (§4b: Fassung B +2,3 Pp p. a.
vor SPY, p 0,15; bestes Zehntel der Top 500 p 0,07; ohne Marktfilter 7 von 8 Einstellungen vor SPY). Der Vorwärtstest §4d schreibt
nur `live`, `tilt` und `mp` mit, den stärksten Kandidaten nicht. `scripts/research/vorwaerts/forward-b.mjs` holt das nach (nur
lesend, beliebig wiederholbar). Festgelegt:
- **Quelle:** die veröffentlichten Faktor-Scherben `quant/data/product/factor-evidence-v1/` (Börsenwert, Bausteine
  `priceReturn12m1m` und `grossProfitabilityTtm`). Unveränderlich ist ihre Git-Historie: je Monat gilt der erste Commit des
  Monats, der `summary.json` der Scherben geändert hat. Der Lauf braucht die vollständige Historie (`git fetch --unshallow`).
- **Universum zuerst:** die 1.000 bzw. 500 größten Titel nach Börsenwert am Stichtag. Wählbar sind darin nur Titel mit beiden
  Bausteinen (Banken und andere Titel ohne Bruttogewinn bleiben im Universum, sind aber nicht wählbar).
- **Signal:** Mittel der beiden Baustein-Scores. **B1000** = bestes Fünftel der wählbaren Titel unter den 1.000 größten (die
  Entsprechung zu Fassung B), **B500** = bestes Zehntel unter den 500 größten (die Einstellung mit p 0,07). Gleich gewichtet.
- **Handel:** wie §4d: Einstieg und Ausstieg zum Schluss des ersten Handelstags nach dem Stichtag (`discover-series`,
  Kursrendite), 6 bp je Seite auf den Umschlag, Vergleich SPY aus derselben Reihe. Kein Marktfilter (§4b: mit Filter liegen alle
  Einstellungen hinter SPY).
- **M25 „Marktführer“ (ergänzt am 23.11.2026 nach dem Ergebnis der Stufe 4, vor dem ersten gezählten Monat):** unter den 1.000
  größten Titeln nur solche, die die Trendvorlage erfüllen (Spalten des Technical-Tagesbestands `technical/data/screener-v1.json`
  desselben Commits: Kurs über SMA 50, SMA 50 über SMA 150, SMA 150 über SMA 200, SMA 200 steigend, mindestens 30 % über dem
  52-Wochen-Tief, höchstens 25 % unter dem 52-Wochen-Hoch, frische Reihe), davon die 25 mit dem höchsten Signal; unter 10
  Kandidaten Kasse. Das ist die Entsprechung zu H1 der Stufe 4 auf Produktdaten.
- **R25 (ergänzt am 23.11.2026 nach Stufe 7, Regel wie §4j, vor dem ersten gezählten Monat):** unter den 1.000 größten Titeln
  das Mittel aus drei Bausteinen: die beiden Produkt-Scores und Rückkäufe (weniger Aktien als vor einem Jahr, aus
  `quant/data/sec/consumer` desselben Commits über `pit-fundamental-history.js#changeOver`, als Perzentil unter den wählbaren
  Titeln); 25 Titel; Haltepuffer: ein gehaltener Titel bleibt, solange er unter den besten 50 liegt; unter 10 Kandidaten Kasse.
- **L25 „laufen lassen“ (ergänzt am 24.11.2026 nach Stufe 9, vor dem ersten gezählten Monat):** Signal wie R25, nur Titel über
  der 200-Tage-Linie (Spalte `aboveSma200` des Technical-Tagesbestands desselben Commits, frische Reihe); bis zu 25 Positionen;
  ein gehaltener Titel bleibt, bis er am Stichtag nicht mehr über der 200-Tage-Linie liegt, unabhängig vom Rang; frei gewordene
  Plätze besetzen die besten Kandidaten; jeder Kauf ein Fünfundzwanzigstel des Depotwerts, kein Zurückstellen. Entsprechung
  zum Depot „kein Muster · laufen lassen“ der Stufe 9 mit monatlichem Stichtag.
- **Zählt ab Dezember 2026.** Urteil frühestens nach 12 Monaten; öffentlich nur mit Owner-Freigabe (Renditeaussage).

Abweichungen von der Studie, vorab benannt: (1) Die Baustein-Scores des Produkts sind zu 70 % Branchen- und zu 30 %
Universumsvergleich, die Studie rangierte im Universum. (2) Das Universum wird nach Börsenwert gebildet, in der Studie nach
durchschnittlichem Dollarumsatz. (3) Kursrendite statt Gesamtrendite, auf beiden Seiten gleich.

Stand der Daten am 20.11.2026 (kein Ergebnis, nur Abdeckung): 3.923 von 5.934 Titeln tragen einen Börsenwert; unter den 1.000
größten haben 514 beide Bausteine, unter den 500 größten 262. Daraus folgen 102 Titel (B1000) und 26 Titel (B500). Die Trendvorlage
erfüllen 74 der wählbaren Titel unter den 1.000 größten; M25 wählt daraus 25. Einen Rückkauf-Wert haben 505 der 514
wählbaren Titel; R25 wählt daraus 25.
**Befund zur Datenqualität, eigener PR:** Der Börsenwert fehlt bei 2.011 Titeln (784 ohne Aktienzahl zum Stichtag, 360
Berichtswährung ungleich Handelswährung, 248 Aktienzahl nicht dem Listing zuordenbar), darunter sehr große Werte; einzelne Werte
sind offensichtlich falsch (AKTX mit über 1 Billion $). Der Bruttogewinn fehlt bei 238 der 500 größten Titel, auch bei
Nicht-Banken (z. B. XOM, ORCL, UNH, DIS, MCD, VZ). Beides begrenzt jede Aussage über „die größten Werte“ und gehört vor einer
Produktnutzung behoben.

## 4f. Stufe 4: Trader-Muster mit Faktoren (23.11.2026, vor dem ersten Lauf festgelegt)

Anlass (Owner 23.11.2026): Die Trader-Regeln allein lagen in jedem Test hinter SPY (Stufe 1, SF6-Referenzen, Holdout). Die Bücher
kaufen aber nicht jedes Muster, sondern wenige Marktführer mit starkem Geschäft. Stufe 3 nennt die Prüfung der Muster zusammen
mit dem Profitabilitätsfilter als offene Folgerung. `scripts/research/backtest2/trader-faktor.mjs`, Modus
`merkmale-trader-smoke` / `merkmale-trader`, gleiche Daten wie Stufe 2 und 3.

Frage: Liegt ein konzentriertes Depot aus Aktien, die das Muster UND die tragenden Faktoren erfüllen, nach Kosten vor SPY, und
trägt die Kombination mehr als jeder Teil allein? Kein Raster, keine Auswahl, acht feste Depots:
- **H1 (die Hypothese):** Trendvorlage (veröffentlichte Lesart nach Minervini, wie `signals.mjs#TREND_TEMPLATE`) als Schranke,
  darin die 25 Titel mit dem höchsten Mittel aus Momentum 12-1 und Bruttogewinn je Bilanzsumme.
- **H2:** Trendvorlage, darin die 25 Titel nach Momentum, Umsatzwachstum (1 Jahr) und Eigenkapitalrendite (Minervinis
  Geschäftskriterien, soweit mit unseren Daten abbildbar).
- **K1 (Kontrolle Muster):** nur Trendvorlage, 25 Titel nach relativer Stärke 6 Monate.
- **K2 (Kontrolle Faktoren):** ohne Trendvorlage, 25 Titel nach Momentum + Bruttogewinn je Bilanzsumme.
- Jedes Depot zusätzlich mit 50 Titeln.
- Monatsultimo, die 1.000 liquidesten Titel ≥ 5 $, gleich gewichtet, Kosten = Umschlag × Kosten je Seite, kein Marktfilter,
  Kasse ohne Zins; unter 10 Kandidaten Kasse. Ausgewertet 2014 bis Ende gegen SPY (Gesamtrendite), dazu die vier Teilzeiträume
  der Stufe 3.
- **Urteil „Hinweis“** nur, wenn H1 nach Kosten vor SPY liegt, der Block-Bootstrap p < 0,10 ergibt und H1 über K1 und K2 liegt;
  sonst „nicht belegt“. Berichtet werden alle acht Depots, auch die schlechten.

Grenzen, vorab benannt: (1) Die Regeln stehen vor dem ersten Lauf fest, aber nach Einsicht in Stufe 2 und 3; dass Momentum +
Bruttogewinn/Bilanz dort vorn lag, war bekannt. Ein positives Ergebnis ist ein Hinweis und wird im Vorwärtstest bestätigt, nicht
aus dem Rückblick behauptet. (2) Geprüft wird die Auswahl der Aktien in monatlichen Depots, nicht die Ein- und Ausstiegsregeln
der Methoden. (3) Folgen für Supertrader oder den Quant-Score nur in einem eigenen PR mit Vorher/Nachher.

**Ergebnis Stufe 4** (Lauf 45150388492, 2014 bis Ende, nach Kosten, delistete Titel enthalten; Bericht als Artefakt beim Owner):
- **H1 18,4 % p. a. (+4,3 Pp gegen SPY, max. Verlust −24,1 %, 7 von 13 Jahren vorn, p 0,157): nicht belegt.** H1 liegt vor SPY und
  vor beiden Kontrollen, verfehlt aber die vorab gesetzte Schranke p < 0,10. Das Urteil bleibt stehen.
- Kontrollen: nur Muster (K1) 18,1 % (+4,0 Pp, max. Verlust −40,9 %, p 0,149); nur Faktoren (K2) 16,3 % (+2,3 Pp, −34,6 %, p 0,215).
  Die Kombination bringt gegenüber dem Muster allein kaum mehr Rendite, aber rund den halben Maximalverlust.
- Mit 50 Titeln: H1 16,3 % (+2,3 Pp), K1 16,8 % (+2,8 Pp), K2 17,9 % (+3,8 Pp, p 0,102). Die Reihenfolge der drei hängt an der
  Titelzahl; alle sechs Depots aus Muster und/oder Momentum + Bruttogewinn/Bilanz liegen vor SPY.
- H2 (Umsatzwachstum und Eigenkapitalrendite): 13,7 % (−0,3 Pp) und 12,4 % (−1,7 Pp). Diese Geschäftskriterien tragen nicht.
- Teilzeiträume H1 gegen SPY: 2014–2016 −5,1 Pp, 2017–2019 +5,1 Pp, 2020–2022 +21,0 Pp, 2023–Ende −1,3 Pp. Der Vorsprung
  stammt überwiegend aus 2020–2022.
- Umschlag: H1 und K1 rund 100 % bis 120 % je Monat (das Depot wechselt fast vollständig), K2 rund 55 % bis 62 %.

## 4g. Stufe 5: die übrigen Trader-Muster mit Faktoren (23.11.2026, vor dem ersten Lauf festgelegt)

Anlass (Owner 23.11.2026): auch Darvas, Turtle und die übrigen Methoden so prüfen wie die Trendvorlage in Stufe 4.
`scripts/research/backtest2/trader-familie.mjs`, Modus `merkmale-familie-smoke` / `merkmale-familie`, Daten und Depotführung wie
Stufe 4. Muster als Tageszustand am Monatsultimo (einfache veröffentlichte Lesarten, nicht die zertifizierten SF-Module):
- **Turtle:** in den letzten 21 Sitzungen ein Schluss über dem höchsten Hoch der 55 Sitzungen davor.
- **Darvas:** in den letzten 21 Sitzungen ein Schluss über dem höchsten Hoch der 504 Sitzungen davor (neues Zweijahreshoch), und
  der Schluss heute höchstens 5 % unter dem höchsten Hoch seit dem Ausbruch.
- **Weinstein:** Stufe 2: Schluss über der 150-Tage-Linie, diese mindestens 0,5 % höher als vor 21 Sitzungen.
- **Minervini:** Trendvorlage wie Stufe 4, zum Vergleich neu gerechnet.

Neun feste Depots mit je 25 Titeln: je Muster „+ Faktoren“ (Rang nach Momentum 12-1 + Bruttogewinn je Bilanzsumme) und „nur
Muster“ (Rang nach relativer Stärke 6 Monate), dazu „nur Faktoren“. **Urteil je neuem Muster** (Turtle, Darvas, Weinstein):
„Hinweis“ nur, wenn „+ Faktoren“ nach Kosten vor SPY liegt, der Bootstrap-p nach Holm über die drei Hypothesen unter 0,10 bleibt
und das Depot über „nur Muster“ und „nur Faktoren“ liegt; sonst „nicht belegt“.

Grenzen, vorab benannt: (1) Geprüft wird die Auswahl in monatlichen Depots, nicht Stopps, Kästen oder Einheiten der Methoden;
dafür braucht es bei den Kauf-Stopp-Methoden Kurse innerhalb des Tages. (2) Festgelegt nach Einsicht in Stufe 2 bis 4. (3) Pocket
Pivot, Gap-Up, Episodic Pivot und Holy Grail sind Ereignis-Methoden mit Volumen- oder Tagesverlaufsregeln und in dieser Form
nicht abbildbar; sie bleiben offen.

**Ergebnis Stufe 5** (Lauf 45184443174, 01/2014 bis 09/2026, 153 Monate, nach Kosten, delistete Titel enthalten; SPY 14,1 % p. a.):
- **Alle drei neuen Muster: nicht belegt** (p nach Holm: Turtle 0,572, Darvas 0,928, Weinstein 0,586).
- Turtle: + Faktoren 16,6 % (+2,6 Pp, max. Verlust −29,5 %, 8 von 13 Jahren vorn), nur Muster 12,1 % (−2,0 Pp, −43,8 %).
- Weinstein: + Faktoren 14,5 % (+0,4 Pp, −31,1 %), nur Muster 10,9 % (−3,2 Pp, −64,5 %).
- Darvas (neues Zweijahreshoch): + Faktoren 10,1 % (−3,9 Pp, 5 Monate in Kasse), nur Muster 11,2 % (−2,8 Pp). Trägt in dieser
  Lesart in keinem Teilzeitraum.
- Minervini (Vergleich, wie Stufe 4): + Faktoren 18,4 % (+4,3 Pp, −24,1 %), nur Muster 18,1 % (+4,0 Pp, −40,9 %). Nur Faktoren
  16,3 % (+2,3 Pp, −34,6 %).
- Lesart: Die Muster allein liegen außer der Trendvorlage hinter SPY. Die Faktoren heben Turtle um 4,5 Pp und Weinstein um 3,6 Pp
  und senken den Maximalverlust deutlich; über „nur Faktoren“ kommt aber nur die Trendvorlage klar hinaus (+2,1 Pp), Turtle
  knapp (+0,3 Pp). Der Vorsprung aller Depots stammt überwiegend aus 2020–2022; 2014–2016 und seit 2023 liegen sie hinten.
- Folgerung: Für eine Auswahl mit Renditeangabe kommt aus dieser Familie nur „Trendvorlage + Faktoren“ in Frage (im
  Vorwärtstest als M25, §4e). Die Ein- und Ausstiegsregeln der Methoden bleiben ungeprüft, bis Kurse innerhalb des Tages
  vorliegen.

## 4h. Stufe 6: Ereignis-Methoden mit Faktoren (23.11.2026, vor dem ersten Lauf festgelegt)

Anlass (Owner 23.11.2026): Kullamägi und die übrigen Methoden fehlen noch. Berichtigung zu §4g: Die Auswahl dieser Methoden lässt
sich auf Tagesbalken mit Umsatz abbilden (das Marktmodell führt dafür jetzt den Stückumsatz `v`); nur ihr Einstieg im
Tagesverlauf nicht. `scripts/research/backtest2/trader-ereignis.mjs`, Modus `merkmale-ereignis-smoke` / `merkmale-ereignis`.
Ein Muster gilt, wenn das Ereignis in den letzten 21 Sitzungen eintrat und noch hält:
- **Kullamägi (Ausbruchs-Setup):** mindestens +30 % in 63 Sitzungen, Schluss höchstens 10 % unter dem 63-Tage-Hoch, Spanne der
  letzten 10 Sitzungen höchstens 15 % des Schlusses, Schluss über dem 20-Tage-Durchschnitt.
- **Pocket Pivot:** Aufwärtstag, dessen Umsatz über dem höchsten Umsatz aller Abwärtstage der 10 Sitzungen davor liegt, Schluss
  über der 50-Tage-Linie; Schluss heute nicht unter dem Tief dieses Tages.
- **Buyable Gap-Up:** Tief über dem Vortageshoch, Eröffnung mindestens 4 % über dem Vortagesschluss, Umsatz mindestens das
  1,5-Fache des 50-Tage-Durchschnitts; Schluss heute nicht unter dem Tief dieses Tages.
- **Holy Grail:** ADX(14) über 30 mit +DI über −DI, in den letzten 5 Sitzungen ein Tief am oder unter dem 20-Tage-EMA, Schluss
  heute am oder über dem EMA.
- **Darvas-Kasten (zweiter Versuch, nach Einsicht in Stufe 5):** Schluss höchstens 10 % unter dem höchsten Hoch der gesamten
  verfügbaren Historie (mindestens 756 Balken), in den letzten 5 Sitzungen ein Schluss über dem höchsten Hoch der 15 Sitzungen
  davor mit Umsatz mindestens das 1,5-Fache des 50-Tage-Durchschnitts. Weil nach Einsicht festgelegt, gilt ein positives
  Ergebnis hier nur als Hinweis auf einen Hinweis.

Elf feste Depots mit je 25 Titeln (je Muster „+ Faktoren“ und „nur Muster“, dazu „nur Faktoren“); Urteil je Muster wie §4g,
Holm über die fünf Hypothesen. Episodic Pivot und Parabolic Short bleiben offen (Tagesverlauf bzw. Leerverkauf).

**Ergebnis Stufe 6** (Lauf 45211526160, 01/2014 bis 09/2026, 153 Monate, nach Kosten; SPY 14,1 % p. a.):
- **Alle fünf Muster: nicht belegt** (p nach Holm jeweils 1,0).
- Pocket Pivot: + Faktoren 16,0 % (+2,0 Pp, max. Verlust −32,7 %, 7 von 13 Jahren vorn), nur Muster 12,2 % (−1,8 Pp, −50,4 %);
  praktisch gleichauf mit „nur Faktoren“ (16,3 %). Im Mittel 278 Kandidaten: das Muster ist häufig und schränkt kaum ein.
- Kullamägi 3,5 % / 5,5 %, Gap-Up 3,8 % / 3,5 %, Holy Grail 4,3 % / 2,5 %, Darvas-Kasten 10,0 % / 7,7 % (+ Faktoren / nur Muster).
- **Einschränkung, die das Ergebnis dieser vier Muster erklärt:** Sie sind selten. Im Mittel gibt es 17 bis 46 Kandidaten unter
  den 1.000 liquidesten Titeln, und das Depot „+ Faktoren“ stand bei Kullamägi 43, bei Holy Grail und Darvas-Kasten je 40 von
  153 Monaten in Kasse (0 %). Die Form „monatliches Depot mit 25 Titeln“ misst bei seltenen Ereignissen vor allem die Zeit ohne
  Kandidaten, nicht die Güte des Ereignisses. Gap-Up war fast immer investiert und liegt trotzdem in allen Teilzeiträumen hinten.
- Folgerung: Für seltene Ereignisse ist die richtige Messung eine Ereignisstudie (Verlauf nach dem Ereignis gegen die
  Vergleichsgruppe desselben Tages, wie die Technical-Evidenz), kein Monatsdepot. Eigener Schritt, vorab festzulegen.

## 4i. Stufe 7: Walk-forward über Trader-Muster und Faktoren (23.11.2026, vor dem ersten Lauf festgelegt)

Anlass (Owner 23.11.2026): weiterrechnen, bis eine Methode den Markt belegbar schlägt. Stufe 4 bis 6 haben feste Depots geprüft,
deren beste im Rückblick bekannt sind; wer danach wählt, behauptet einen Zufallstreffer. Der saubere Weg ist derselbe wie in
Stufe 3 (Fassung A): eine Auswahl, die je Runde nur die Lernjahre kennt, tritt auf den folgenden ungesehenen Jahren an.
`scripts/research/backtest2/trader-wf.mjs`, Modus `merkmale-traderwf-smoke` / `merkmale-traderwf`.
- **Raster, 240 Depots:** Muster (keines, die vier aus Stufe 5, die fünf aus Stufe 6) × Rang (Momentum; Momentum +
  Bruttogewinn/Bilanz; dazu Rückkäufe; relative Stärke) × 15/25/50 Titel × ohne/mit Haltepuffer (ein gehaltener Titel bleibt,
  solange er das Muster erfüllt und unter den besten 2N liegt). Übrige Depotführung wie Stufe 4.
- **Runden und Auswahl** wie Stufe 3: Lernen 2010–2013/2016/2019/2022, Bestätigen 2014–2016, 2017–2019, 2020–2022, 2023–Ende;
  zugelassen in beiden Lernhälften und in ≥ 60 % der Lernjahre vor SPY, höchstens 50 % Verlust; gewählt der höchste Median der
  Lern-Überrendite aus Depot und Nachbarn (gleiches Muster, eine Einstellung anders). Ohne Kandidat hält die Runde SPY.
- **Urteil „schlägt SPY“** nur, wenn die verketteten Bestätigungsjahre nach Kosten vor SPY liegen und der Block-Bootstrap
  p < 0,10 ergibt. Die Rangliste aller 240 Depots auf den Bestätigungsjahren wird als Rückschau berichtet und ist kein Beleg.

**Ergebnis Stufe 7** (Lauf 45218341763, Bestätigung 01/2014 bis 09/2026 verkettet, nach Kosten; SPY 14,1 % p. a., max. Verlust −23,9 %):
- **Auswahl nur aus den Lernjahren: 13,1 % p. a. (−1,0 Pp gegen SPY, max. Verlust −32,1 %, 7 von 13 Jahren vorn, p 0,394):
  nicht belegt.** Gewählt wurden Turtle · Momentum · 25 (2014–2016: 6,2 % gegen 11,0 %), Turtle · relative Stärke · 15 mit Puffer
  (2017–2019: 5,8 % gegen 14,1 %), kein Muster · Momentum + Bruttogewinn/Bilanz · 50 (2020–2022: 19,7 % gegen 9,8 %) und kein
  Muster · Momentum + Bruttogewinn/Bilanz + Rückkäufe · 15 (2023–Ende: 19,8 % gegen 20,1 %). Wie in Stufe 3 findet die Auswahl
  aus vier bis sieben Lernjahren keine stabile Regel; ab 2020 liegt sie richtig.
- **Rückschau (kein Beleg, 240 Depots, 35 % vor SPY):** Median gegen SPY je Muster: Trendvorlage +2,9 Pp (21 von 24 vor SPY),
  kein Muster +2,5 Pp (18 von 24), Turtle +1,6 Pp, Weinstein und Pocket Pivot +0,8 Pp; Darvas, Darvas-Kasten, Kullamägi,
  Gap-Up und Holy Grail in allen 24 Einstellungen hinter SPY (seltene Muster, viel Kasse, siehe §4h).
- **Auffällig und über alle Muster gleich:** 13 der 15 besten Depots rangieren nach Momentum + Bruttogewinn/Bilanz +
  Rückkäufe. Ohne Muster, 15 Titel, mit Haltepuffer: 25,4 % p. a. (+11,4 Pp, max. Verlust −23,6 %, 10 von 13 Jahren vorn,
  p 0,080, Umschlag 30 % je Monat); 25 Titel mit Puffer 22,1 % (+8,1 Pp, p 0,084, Umschlag 26 %); mit Trendvorlage, 15 Titel,
  Puffer 23,0 % (+9,0 Pp, max. Verlust −17,7 %, p 0,096). Die p-Werte sind nicht für 240 Versuche korrigiert.
- Haltepuffer: Median +0,1 Pp Rendite, besser in 68 von 120 Paaren; er halbiert etwa den Umschlag, ohne Rendite zu kosten.
- Folgerungen (eigene PRs, vorab festzulegen): (1) Das Signal Momentum + Bruttogewinn/Bilanz + Rückkäufe war schon in Stufe 2
  festgelegt und dort phasenfest; neu ist die Konzentration auf 15 bis 25 Titel. Als feste Hypothese mit Haltepuffer in den
  Vorwärtstest aufnehmen; dafür braucht das Produkt die Veränderung der Aktienzahl als Baustein. (2) Keine Renditeaussage nach
  außen aus der Rückschau. (3) Seltene Muster über eine Ereignisstudie messen.

## 4j. Stufe 8: feste Hypothese Momentum + Bruttogewinn/Bilanz + Rückkäufe (23.11.2026, vor dem Lauf festgelegt)

Herkunft, offen benannt: Das Signal steht seit Stufe 2 fest; die Depotform (25 Titel, Haltepuffer) wurde nach Einsicht in die
Rückschau der Stufe 7 gewählt. Der Lauf beschreibt genau diese eine Regel und bestätigt sie nicht; bestätigen kann nur der
Vorwärtstest. `scripts/research/backtest2/rueckkauf-hypothese.mjs`, Modus `merkmale-rueckkauf-smoke` / `merkmale-rueckkauf`.
- **R25:** kein Muster, Rang nach Momentum 12-1 + Bruttogewinn je Bilanzsumme + Rückkäufe, 25 Titel, Haltepuffer (ein Titel
  bleibt, solange er unter den besten 50 liegt), übrige Depotführung wie Stufe 7. Gewählt ist 25 statt der in der Rückschau
  besten 15 Titel, weil 25 weniger an Einzelwerten hängt.
- **Gegenproben**, je genau eine Einstellung anders: ohne den besten bzw. die zwei besten Titel jedes Monats (im Nachhinein
  entfernt, Härtetest gegen „hängt an wenigen Gewinnern“), ohne Haltepuffer, 15 Titel, 50 Titel, nur mit Trendvorlage, ohne
  Rückkäufe.
- Berichtet: Rendite, Abstand zu SPY, max. Verlust, Jahre vorn, p, Umschlag; Kalenderjahre und Teilzeiträume für R25.

**Ergebnis Stufe 8, erster Lauf** (Lauf 45233282094, 01/2014 bis 09/2026, nach Kosten; SPY 14,1 % p. a.):
- R25 22,1 % p. a. (+8,1 Pp, max. Verlust −22,7 %, 8 von 13 Jahren vorn, p 0,084, Umschlag 26 % je Monat).
- **Das Ergebnis hängt an einem Jahr:** 2020 +128,9 % gegen 17,2 %. Teilzeiträume gegen SPY: 2014–2016 +0,1 Pp, 2017–2019
  +3,3 Pp, 2020–2022 +31,2 Pp, 2023–Ende +1,0 Pp. Ohne das Jahr 2020 gerechnet rund 15,7 % gegen 13,8 % p. a. Hinten lag R25
  2016 (−12,8 Pp), 2019 (−5,6 Pp), 2021 (−4,4 Pp), 2025 (−8,0 Pp).
- Gegenproben: 15 Titel 25,4 %, 50 Titel 18,5 %, ohne Haltepuffer 21,4 %, mit Trendvorlage 18,4 % (max. Verlust −18,7 %), ohne
  Rückkäufe 18,3 % (max. Verlust −31,2 %). Ohne den besten Titel jedes Monats 6,4 %, ohne die zwei besten −0,5 %: dieser
  Härtetest trifft jedes Depot mit 25 Titeln hart und trennt deshalb nicht; er wird um Kappung, Median-Vergleich und die Liste
  der größten Einzelbeiträge ergänzt (zweiter Lauf, gleiche Regel, nur zusätzliche Auswertung).
- Lesart bis dahin: kein belastbarer Vorsprung außerhalb von 2020–2022; vor einer Aussage nach außen muss geklärt sein, welche
  Titel 2020 getragen haben und ob die Kurse stimmen.

**Ergebnis Stufe 8, zweiter Lauf** (Lauf 45239682418, gleiche Regel, zusätzliche Auswertung):
- **Der Vorsprung hängt an einem Titel:** GameStop (GME), gehalten am Ultimo 12/2020, +1.625 % im Januar 2021; bei 4 % Gewicht
  rund 65 Prozentpunkte in einem Monat. GME steht dreimal unter den 15 größten Einzelbeiträgen (dazu +86,6 % und +58,2 %). Der
  Kurs ist echt, kein Datenfehler; die Regel wählte GME wegen Kursstärke und starker Rückkäufe. Von 3.825 Titel-Monaten lagen
  zwei über +100 %.
- **Mit Kappung jeder Monatsrendite je Titel bei +30 %: 15,8 % p. a. (+1,7 Pp gegen SPY, p 0,201).** Das ist die ehrliche
  Größenordnung der Regel ohne Glückstreffer.
- Median der gehaltenen Titel gegen Median aller Titel des Universums: in 89 von 153 Monaten vorn, typischer Monat +0,9 Pp,
  im Mittel +0,5 Pp. Die Auswahl trifft im Schnitt die besseren Titel; gegen einen kapitalgewichteten Index reicht das für rund
  zwei Prozentpunkte p. a.
- Lesart: R25 ist eine vernünftige Regel mit kleinem, nicht gesichertem Vorsprung und gutem Verhalten in schwachen Jahren
  (2015, 2018, 2022 vor SPY). Die 22,1 % bzw. 25,4 % der Rückschau sind nicht verwendbar. Für jede künftige Studie gilt: neben
  der Rendite immer die gekappte Rendite und die größten Einzelbeiträge berichten.

## 4k. Stufe 9: Gewinner laufen lassen und Gewinner-Erkennung (24.11.2026, vor dem ersten Lauf festgelegt)

Anlass (Owner 24.11.2026): Die Depots der Stufen 4 bis 8 stellen jeden Monat auf gleiche Gewichte zurück. Das stutzt jeden
Gewinner und lässt bei seltenen Mustern Geld liegen; die Bücher halten dagegen wenige Positionen, solange der Trend läuft.
`scripts/research/backtest2/laufen-lassen.mjs`, Modus `merkmale-laufen-smoke` / `merkmale-laufen`.
- **Teil A, Depot ohne Zurückstellen:** bis zu 25 Positionen; freie Plätze besetzen die besten Kandidaten des Monats (Muster als
  Schranke, Rang nach Signal, nur Titel über der 200-Tage-Linie); jeder Kauf ein Fünfundzwanzigstel des Depotwerts, höchstens
  die Kasse; kein monatliches Angleichen. Verkauf nur, wenn der Monatsschluss nicht mehr über der 200-Tage-Linie liegt oder der
  Titel endet. Kasse 0 %, Kosten je Kauf und Verkauf. Acht feste Depots: kein Muster, Minervini, Turtle, Darvas-Kasten,
  Kullamägi je mit Momentum + Bruttogewinn/Bilanz + Rückkäufen; Minervini, Darvas-Kasten, Kullamägi zusätzlich „nur Muster“.
- **Ehrlichkeitsproben je Depot** (Lehre aus Stufe 8): derselbe Lauf ohne die Aktie mit dem größten Gewinnbeitrag, Anteil der
  fünf größten Positionen am Gesamtgewinn, die größten Positionen mit Namen.
- **Teil B, Gewinner-Erkennung:** Gewinner = Titel des Universums mit mindestens +100 % in den folgenden 12 Monaten. Je Muster
  und für das beste Fünftel nach Signal: Ausbeute (Anteil der Markierten, die Gewinner wurden), Faktor gegenüber der Grundquote
  und Anteil aller Gewinner, der am Stichtag markiert war.
- Kein Urteil nach fester Schranke: Die Depotform ist neu und nach Einsicht in Stufe 2 bis 8 gewählt; berichtet wird
  beschreibend, ein gutes Ergebnis ist ein Hinweis für den Vorwärtstest.

**Ergebnis Stufe 9** (Lauf 45411433777, 01/2014 bis 09/2026, nach Kosten; SPY 14,1 % p. a.):
- **Teil A, laufen lassen mit Faktoren:** kein Muster 18,8 % p. a. (+4,8 Pp, max. Verlust −34,2 %, 8 von 13 Jahren vorn, p 0,114;
  ohne den größten Gewinner 17,6 %), Minervini 18,3 % (+4,3 Pp, −27,7 %, p 0,084; ohne größten Gewinner 16,2 %), Turtle 18,0 %
  (+4,0 Pp, −34,1 %; ohne GME 14,7 %). Darvas-Kasten 11,1 % (−2,9 Pp, −19,1 %), Kullamägi 11,9 % (−2,2 Pp; ohne NVDA 8,8 %).
- **Nur Muster, laufen lassen:** Minervini 15,7 % (+1,7 Pp, max. Verlust −49,4 %), Darvas-Kasten 15,7 % (+1,6 Pp, −23,7 %),
  Kullamägi 14,5 % (+0,5 Pp, −36,7 %). Für Darvas ist das die erste Form, in der das Muster vor SPY liegt.
- Die fünf größten Positionen tragen 29 % bis 62 % des Gewinns; mittlere Haltedauer 8 bis 9 Monate, rund 400 bis 450 Käufe in
  12,75 Jahren. Größte Positionen: GME ×14,2, APP ×6,8 bis ×15,1, RNG ×7,0, FTI ×8,3, NVDA ×7,6 (2015–2018) und ×4,3 (2023–2025),
  ENPH ×9,9, PLTR ×9,2, TSLA ×6,7.
- Gegenüber dem monatlichen Zurückstellen (Stufe 8, gekappt 15,8 %) hält das Laufenlassen den Vorsprung auch ohne den größten
  Gewinner (16 % bis 18 %), bezahlt ihn aber mit größeren Verlustphasen.
- **Teil B, Gewinner-Erkennung** (139.567 Titel-Monate, Grundquote für „mindestens +100 % in 12 Monaten“ 3,1 %): Ausbeute
  Kullamägi 6,2 % (×2,0), Gap-Up 6,8 % (×2,2), Holy Grail 4,1 % (×1,3), Turtle 3,0 % (×1,0), Pocket Pivot 2,9 %, Trendvorlage
  2,6 % (×0,8), Weinstein 2,6 %, bestes Fünftel nach Signal 2,6 %, Darvas 1,6 %, Darvas-Kasten 1,3 % (×0,4). Kein Muster hebt
  die Ausbeute über 7 %: von 100 markierten Titeln verdoppeln sich höchstens 7. Die breiten Muster (Weinstein, Pocket Pivot,
  Turtle) hatten rund 40 % aller späteren Gewinner markiert, aber auch rund 40 % aller Titel.
- Lesart: Die Muster „springen an“, aber bei sehr vielen Titeln; sie sagen einen Verdoppler kaum besser voraus als der Zufall.
  Der Vorsprung der Faktor-Depots kommt nicht aus mehr Verdopplern, sondern aus weniger schwachen Titeln und daraus, Gewinner
  nicht zu stutzen.

**Nachtrag Ausreißerprobe Marktführer-Depot (Stufe 4, H1; Lauf 24.11.2026, Forschung, nicht zertifiziert).** Dieselbe Probe
wie in Stufe 8 für das Depot Trendvorlage + Momentum + Bruttogewinn/Bilanz, 25 Titel, monatlich gleichgewichtet:

- Ungekappt 18,4 % p. a. (+4,3 Pp zu SPY, p 0,157). Monatsrendite je Titel bei +30 % gekappt: **10,7 % p. a. (−3,4 Pp,
  p 0,805)**, größter Verlust −24,7 %.
- Größte Einzelbeiträge: GME 12/2020 +1.625 %, ein delisteter Titel 07/2021 +291 %, APP 10/2024 +99 %, AGNT 12/2020 +69 %,
  TNDM 07/2018 +66 %, AEHR 09/2021 +66 %.
- Lesart: Der Vorsprung des monatlich zurückgestellten Marktführer-Depots hängt an wenigen Extremmonaten, voran GameStop.
  Die Kappe ist streng (sie schneidet auch echte Trendgewinner), aber das Ergebnis reicht nicht für eine Aussage „schlägt den
  S&P 500“. Belastbarer bleibt das Laufenlassen (Stufe 9): dort hält der Vorsprung auch ohne den größten Gewinner. Im
  Vorwärtstest zählen M25, R25 und L25 ab 12/2026 nebeneinander.

## 4l. Stufe 10: Laufen lassen im Walk-forward (24.11.2026, vor dem ersten Lauf festgelegt)

Anlass (Owner 24.11.2026: „zu kurz daran gearbeitet“, Ziel deutlich höher): Stufe 9 hat acht feste Depots nach Einsicht gerechnet.
Stufe 10 prüft, ob eine Regel, die nur aus den Lernjahren gewählt wird, in ungesehenen Jahren hält, und welcher Hebel trägt.
Code: `scripts/research/backtest2/laufen-wf.mjs`. Forschung, nicht zertifiziert.

- **Gitter (216 Depots):** Muster {keines, Trendvorlage, 55-Tage-Ausbruch} × Rang {Momentum; Momentum + Bruttogewinn/Bilanz;
  dazu Rückkäufe} × Plätze {10, 15, 25, 40} × Ausstieg {200-Tage-Linie; Position 25 % unter ihrem höchsten Ultimo-Wert seit
  Kauf; was zuerst greift} × Universum {größte 500, größte 1.000}. Depotführung wie Stufe 9 (kein Zurückstellen, Kosten je Seite).
- **Auswahl nur aus den Lernjahren:** Kennzahl = Minimum aus eigener Rendite ohne den größten Gewinner und dem Median der
  Rendite der Nachbarn (genau eine Dimension anders). Höchste Kennzahl gewinnt.
- **Runde A (maßgeblich):** lernen 2014–2019, prüfen 2020–09/2026 mit frischem Start. **Runde B (Gegenprobe):** umgekehrt.
- **Belegt** nur, wenn in Runde A im Prüfzeitraum: Vorsprung zu SPY > 0, Vorsprung auch ohne den größten Gewinner > 0 und
  Block-Bootstrap-p < 0,10.
- Dazu berichtet: Anteil der Depots, die in beiden Hälften vor SPY liegen (auch ohne größten Gewinner), Median je Hebelwert,
  Bestenliste im Nachhinein (ausdrücklich kein Beleg).

**Ergebnis Stufe 10 (Lauf 24.11.2026, Forschung, nicht zertifiziert): nicht belegt.**

- **Runde A:** Aus 2014–2019 gewählt: 55-Tage-Ausbruch · Momentum + Bruttogewinn/Bilanz + Rückkäufe · 10 Titel · 25 % nachlaufend
  (Lernjahre 19,8 %, ohne größten Gewinner 19,0 %). Prüfjahre 2020–09/2026: **13,7 % p. a. (−1,7 Pp zu SPY)**, ohne größten
  Gewinner 10,6 %, größter Verlust −25,6 %, p 0,562. Der Median aller 216 Depots lag im Prüfzeitraum bei +1,0 Pp: die Auswahl
  hat nichts geleistet.
- **Runde B (Gegenprobe):** aus 2020–2026 gewählt (kein Muster · Momentum · 15 Titel · Top 500; 32,3 %), in 2014–2019 nur 3,7 %
  (−8,9 Pp).
- Von 216 Depots lagen 59 in beiden Hälften vor SPY, nur 10 auch ohne ihren größten Gewinner; alle 10 ranken mit Rückkäufen.
- **Hebel (Median, ganzer Zeitraum):** Rang mit Rückkäufen 16,1 % (ohne größten Gewinner 14,3 %) gegen 12,6 % (Momentum) und
  11,7 % (Momentum + Bruttogewinn/Bilanz). Weniger Titel bringt im Median **nicht** mehr: 10 Titel 11,6 % (max. Verlust −41,9 %),
  15: 13,6 %, 25: 14,7 %, 40: 14,3 % (−27,7 %). Ausstieg 200-Tage-Linie 15,4 % gegen 12,5 % nachlaufend. Top 500: 15,2 %,
  Top 1.000: 11,9 %.
- **Rückschau (kein Beleg):** bestes Depot 55-Tage-Ausbruch + alle drei Faktoren, 10 Titel, 200-Tage-Linie: 26,1 % p. a.
  (ohne APP 24,8 %), größter Verlust −44,8 %. Die Variante mit nachlaufendem Ausstieg ist genau die, die Runde A gewählt hat
  und die danach hinter SPY lag.
- Lesart: Hohe Zahlen (über 20 %) entstehen nur in stark konzentrierten Depots und halten der Auswahl-Probe nicht stand. Der
  einzige Hebel, der über das Gitter hinweg trägt, sind die Rückkäufe im Rang; das stützt R25/L25 im Vorwärtstest, mehr nicht.

## 4m. Stufe 11: Ereignisstudie je Muster (24.11.2026, vor dem ersten Lauf festgelegt)

Anlass: Seltene Muster lassen ein Monatsdepot oft leer (Stufe 6: 40 bis 43 von 153 Monaten in Kasse). Stufe 11 misst das
Ereignis selbst. Code: `scripts/research/backtest2/ereignis-studie.mjs`. Forschung, nicht zertifiziert.

- Je Monatsultimo ab 2014 und Horizont 1, 3, 6, 12 Monate: Rendite der markierten Titel minus Rendite aller Titel der größten
  1.000 am selben Ultimo, als Mittel und als Median; mindestens 3 markierte Titel je Monat. Jeder Monat zählt gleich.
- Zehn Muster, jeweils allein und als Teilmenge „markiert und bestes Fünftel nach Momentum + Bruttogewinn/Bilanz + Rückkäufe“.
- t-Wert mit um die Überlappung gekürzter Monatszahl (n / Horizont). Ohne Kosten (kein Depot).
- **Auffällig** nur, wenn nach 3 und nach 12 Monaten: Vorsprung im Mittel und im Median > 0, t > 2, und in beiden Hälften
  (2014–2019, ab 2020) > 0. Nicht für die Zahl der Versuche korrigiert: ein auffälliges Muster ist ein Kandidat, kein Beleg.
- Grenze: gemessen am Monatsultimo; ein Einstieg am Ereignistag ist nicht abgebildet (dafür Minutendaten, eigene Stufe).

**Ergebnis Stufe 11 (Lauf 24.11.2026, Forschung, nicht zertifiziert): kein Muster auffällig.**

- **Muster allein:** Nach 1, 3, 6 und 12 Monaten liegt kein Muster verlässlich vor dem Durchschnitt aller Aktien. Trefferanteil
  („besser als die mittlere Aktie“) 47 % bis 53 %, t durchweg unter 1,3. Nach 12 Monaten: Trendvorlage +0,4 Pp (Median 0,0),
  Turtle +0,6 Pp, Weinstein 0,0 Pp, Pocket Pivot +0,3 Pp, Darvas-Zweijahreshoch +0,9 Pp, Darvas-Kasten +0,2 Pp, Holy Grail −0,4 Pp.
- **Kullamägi und Gap-Up:** Mittel nach 12 Monaten +3,6 Pp und +2,9 Pp, Median aber −1,2 Pp und −1,6 Pp, Trefferanteil 47 % und
  48 %: wenige sehr große Gewinner, die typische markierte Aktie läuft schlechter als der Durchschnitt. Gap-Up nach 1 Monat
  −0,5 Pp (t −2,0).
- **Muster + bestes Fünftel Faktoren:** durchweg besser als das Muster allein. Nach 12 Monaten: Darvas-Zweijahreshoch +5,1 Pp
  (Median +4,5 Pp, Trefferanteil 58 %), Turtle +3,8 Pp (55 %), Trendvorlage +3,1 Pp (55 %), Pocket Pivot +3,0 Pp, Weinstein
  +2,8 Pp, Kullamägi +8,3 Pp (Median +3,2 Pp; nur 715 Ereignisse in 85 Monaten). t überall unter 1,5; ab 2020 meist deutlich
  kleiner als 2014–2019 (Trendvorlage +5,9 Pp → +0,2 Pp, Weinstein +5,2 Pp → +0,4 Pp).
- Lesart: Der Vorsprung kommt aus den Faktoren, nicht aus dem Muster. Das bestätigt Stufe 4 bis 10 aus einer anderen
  Messrichtung. Offen bleibt nur der Einstieg am Ereignistag selbst (Minutendaten), den diese Stufe nicht abbildet.

## 4n. Stufe 12: Ziel 20 % p. a. – Marktphase, Verlustbegrenzung, Nebenwerte, Hebel (27.11.2026, vor dem ersten Lauf festgelegt)

Anlass (Owner 27.11.2026): Vermutung, dass viele schlechte Trades die Rendite auffressen, und Frage, ob nur in bestimmten
Marktphasen investiert zu sein hilft; Zielvorgabe mindestens 20 % p. a. Code: `scripts/research/backtest2/ziel20.mjs`.
Forschung, nicht zertifiziert.

- **Sechs Grunddepots** (laufen lassen wie Stufe 9, 25 Plätze): Faktoren ohne Muster; Trendvorlage, 55-Tage-Ausbruch und
  Darvas-Kasten je mit Faktoren; Darvas-Kasten allein; Kullamägi allein.
- **Zwölf Varianten je Depot:** unverändert; Käufe nur bei SPY über 200-Tage-Linie; zusätzlich alles verkaufen, wenn SPY
  darunter; Käufe nur bei Marktbreite ≥ 50 %; täglicher Stopp 8 % unter Einstand; täglicher Stopp 25 % unter Höchststand;
  Marktphase raus + Stopp 8 %; Nebenwerte (Rang 1.001–3.000); 10 statt 25 Titel; Hebel 1,5-fach (Kredit 4 % p. a.); Hebel nur
  in guter Marktphase; Marktphase raus + Hebel in guter Phase.
- **Trade-Statistik** je Grunddepot (unverändert, Stopp 8 %, Marktphase raus): Anteil Verlierer, Ø Gewinn/Verlust, Summe der
  Verluste gegen Summe der Gewinne, Zahl der Verdoppler.
- **Ziel erreicht und robust** nur, wenn: Rendite ≥ 20 % p. a., ohne größten Gewinner ≥ 17 %, beide Hälften vor SPY, größter
  Verlust nicht schlechter als −40 %. 72 Varianten nach Einsicht: ein Treffer ist ein Kandidat für den Vorwärtstest, kein Beleg.

**Ergebnis Stufe 12 (Lauf 27.11.2026, Forschung, nicht zertifiziert): keine der 72 Varianten erreicht das Ziel robust.**

- **Marktphase verschlechtert fast alles.** Faktoren ohne Muster: 18,8 % → 16,6 % (Käufe nur bei SPY über 200-Tage-Linie) →
  11,7 % (zusätzlich alles verkaufen; 26 von 153 Monaten leer), Marktbreite 16,1 %. Trendvorlage + Faktoren 18,3 → 15,1 → 11,2 %;
  Turtle + Faktoren 18,0 → 15,9 → 12,8 %; Darvas-Kasten allein 15,7 → 14,0 → 6,9 %. Einzige Ausnahme: Kullamägi allein mit
  Kaufsperre 14,5 → 16,4 %. Der größte Verlust sinkt durch die Marktphase kaum (−34,2 → −36,6 %), weil der Wiedereinstieg
  nach der Erholung zu spät kommt.
- **Verlierer fressen die Rendite nicht.** Faktoren ohne Muster: 53 % der 451 Positionen sind Verlierer, Ø Verlust −11,7 %,
  Ø Gewinn +49,3 %; Summe Gewinne 11,6 gegen Summe Verluste −3,6 (Vielfache des Startkapitals). Gleiches Bild bei allen sechs
  Depots (Gewinne 2,5- bis 4-mal so groß wie Verluste).
- **Stopps kosten Rendite.** Stopp 8 %: 18,8 → 17,4 % (Faktoren), 18,3 → 14,3 % (Trendvorlage), 15,7 → 11,2 % (Darvas-Kasten),
  14,5 → 11,1 % (Kullamägi); der Anteil der Verlierer steigt auf 62 bis 73 %, weil spätere Gewinner ausgestoppt werden.
  Nachlaufender Stopp 25 %: Faktoren 17,6 % bei größtem Verlust −24,0 % statt −34,2 % (die einzige Variante, die Risiko spürbar
  senkt, ohne viel Rendite zu kosten).
- **Nebenwerte (Rang 1.001–3.000) sind schlechter:** 10,5 % (Faktoren), 7,1 % (Trendvorlage), 13,0 % (Turtle).
- **Darvas-Kasten:** mit Faktoren 11,1 % (schlechter als allein 15,7 %); keine Variante hebt ihn über 18 % außer Hebel (20,0 %,
  erste Hälfte −2,6 Pp hinter SPY).
- **Über 20 % kommen nur zwei Wege:** Hebel 1,5-fach (Faktoren 23,1 %, größter Verlust −51,4 %; Trendvorlage + Faktoren
  23,3 %, ohne größten Gewinner 20,1 %, beide Hälften vor SPY, p 0,028, größter Verlust −41,7 % – verfehlt nur die
  Verlustgrenze von −40 %) und Konzentration auf 10 Titel (Turtle + Faktoren 26,1 %, −44,8 %; in Stufe 10 aus den Lernjahren
  nicht erkennbar). Beides ist mehr Risiko, keine bessere Auswahl.
- Lesart: Die Rendite kommt aus wenigen großen Gewinnern (19 bis 24 Verdoppler je Depot); jede Regel, die früher verkauft oder
  zeitweise draußen bleibt, schneidet diese ab. 20 % sind in der Rückrechnung nur mit Hebel oder starker Konzentration zu
  haben, also mit Verlustphasen von 40 bis 50 %.

## 4o. Gesamtstand Stufe 4 bis 12 (29.11.2026) – Kurzfassung für andere Sitzungen

Alle Zahlen: 2014 bis 09/2026, nach Kosten, größte 1.000 US-Aktien (Rang nach Umsatz), delistete Titel enthalten, SPY 14,1 %
p. a. (QQQ 19,4 %, RSP 10,9 %). Forschung, nicht zertifiziert; nichts davon ist öffentlich.

| Frage | Befund | Stufe |
|---|---|---|
| Bringen Trader-Muster allein einen Vorsprung? | Nein. Als Monatsdepot 2,5 % bis 18,1 %; je Ereignis nach 12 Monaten Median −1,7 bis +1,4 Pp, Trefferanteil 47 bis 53 %. | 4, 5, 6, 11 |
| Bringen Muster + Faktoren mehr? | Ja, durchweg (Turtle 12,1 → 16,6 %, Pocket Pivot 12,2 → 16,0 %, Weinstein 10,9 → 14,5 %); je Ereignis +3 bis +5 Pp nach 12 Monaten, t unter 1,5, seit 2020 schwächer. | 5, 6, 11 |
| Welcher Faktor trägt? | Rückkäufe im Rang (Momentum + Bruttogewinn/Bilanz + Rückkäufe): einziger Hebel, der über 216 Depots in beiden Hälften hält. | 7, 8, 10 |
| Hält das monatlich zurückgestellte Depot die Ausreißerprobe? | Nein. Marktführer 18,4 % → gekappt 10,7 %; Rückkauf-Depot 22,1 % → 15,8 % (GameStop 01/2021). | 4, 8 |
| Hilft Laufenlassen (kein Zurückstellen, Verkauf unter 200-Tage-Linie)? | Ja: 18,0 bis 18,8 %, ohne größten Gewinner 14,7 bis 17,6 %, größter Verlust −27,7 bis −34,2 %, p 0,08 bis 0,13. | 9 |
| Hält eine aus Lernjahren gewählte Regel? | Nein: gewählt 19,8 %, danach 13,7 % (−1,7 Pp zu SPY). | 7, 10 |
| Helfen weniger Titel? | Im Median nein (10 Titel 11,6 %, 25 Titel 14,7 %); die besten Einzelfälle (26,1 %) sind vorab nicht erkennbar. | 10, 12 |
| Hilft die Marktphase (SPY über 200-Tage-Linie, Marktbreite)? | Nein: 18,8 → 16,6 % (Kaufsperre) → 11,7 % (alles verkaufen). | 12 |
| Fressen Verlierer die Rendite? Helfen Stopps? | Nein: Ø Verlust −12 %, Ø Gewinn +49 %, Gewinne rund dreimal so groß. Stopp 8 % kostet 1,4 bis 4,5 Pp; nachlaufend 25 % senkt den größten Verlust auf −24,0 % bei 17,6 %. | 12 |
| Nebenwerte (Rang 1.001–3.000)? | Schlechter (7,1 bis 13,0 %). | 12 |
| Wie kommt man über 20 %? | Nur mit mehr Risiko: Hebel 1,5-fach (23,1 bis 23,3 %, größter Verlust −41,7 bis −51,4 %) oder 10 Titel. | 12 |
| Erkennen Muster Verdoppler? | Kaum: Grundquote 3,1 %, bestes Muster 6,8 % (Gap-Up). | 9 |

Offen: Einstieg am Ereignistag mit Minutendaten (Darvas, Kullamägi); Stufen-Tabelle Quant-Score; Vorwärtstest B, M25, R25, L25
zählt ab 12/2026 (§4e). Darstellung nach außen erst nach Owner-Freigabe des Konzepts.

## 4p. Stufe 13: Großsuche „Vision Universe Supertrader“ (29.11.2026, vor dem ersten Lauf festgelegt)

Anlass (Owner 29.11.2026): eine eigene Strategie suchen, mit sehr vielen Varianten, adaptiv an die Märkte; Wunsch 30 bis 40 %
im Backtest. Code: `scripts/research/backtest2/grosssuche.mjs`. Forschung, nicht zertifiziert.

- **Suchraum, 2.689.500 Depots:** Rang = jede Auswahl von 1 bis 3 der 22 Merkmale (1.793) × Muster (keines oder eines der neun
  Trader-Muster) × Plätze (5, 10, 15, 25, 40) × Ausstieg (200-Tage-Linie; 25 % nachlaufend; beides; fällt aus dem besten
  Fünftel des Rangs; Fünftel oder Linie) × Universum (500, 1.000) × Marktphase (keine; Käufe nur bei SPY über 200-Tage-Linie;
  Käufe nur bei Marktbreite ≥ 50 %). Depotführung wie Stufe 9, Monat für Monat mit Kosten, 2014 bis 09/2026.
- **Im Nachhinein** (ausdrücklich kein Beleg): Verteilung aller Depots, Zahl der Depots über 20, 30, 40 % p. a., Bestenliste.
- **Beständigkeit:** die 1.000 besten Depots aus 2014–2019 und ihr Ergebnis ab 2020 gegen SPY und gegen den Median aller.
- **Adaptiv, maßgeblich:** für jedes Jahr 2018 bis 2026 Auswahl nur aus den Vorjahren, dann ein Jahr halten; 0,5 %
  Wechselkosten. Fünf Regeln: A1 beste Rendite aller Vorjahre; A2 beste Rendite der letzten 3 Jahre; A3 höchster schlechtester
  Jahresvorsprung zu SPY; A4 Mischung der 100 besten aller Vorjahre; A5 Mischung der 100 besten der letzten 3 Jahre.
- **Bestanden** hat eine adaptive Regel nur mit Vorsprung zu SPY über 2018–09/2026 und Block-Bootstrap-p < 0,10. Fünf Regeln,
  nicht korrigiert: eine bestandene Regel ist ein Kandidat für den Vorwärtstest.

**Ergebnis Stufe 13 (Lauf 29.11.2026, Forschung, nicht zertifiziert): keine adaptive Regel besteht.**

- **Im Nachhinein:** von 2.689.500 Depots Median 10,4 % p. a., bestes Zehntel ab 15,0 %, bestes Hundertstel ab 20,7 %, bestes
  Tausendstel ab 27,5 %, Maximum 46,7 %. Vor SPY (14,1 %) lagen 14,8 %. Mindestens 20 %: 35.536 Depots, mindestens 30 %: 1.203,
  mindestens 40 %: 50. Bestes Depot: Eigenkapitalquote + günstig nach Free Cashflow + Größe · Trendvorlage · 5 Titel · Ausstieg
  „fällt aus bestem Fünftel“: 46,7 % p. a., größter Verlust −57,2 %. Die Bestenliste besteht aus Fünf-Titel-Depots.
- **Beständigkeit:** die 1.000 besten Depots aus 2014–2019 (Median dort 30,5 % p. a., SPY 12,8 %) brachten ab 2020 im Median
  **9,1 % p. a.** (SPY 15,2 %, Median aller Depots 9,9 %); nur 23,2 % von ihnen lagen ab 2020 vor SPY. Von allen Depots lagen
  5,2 % in beiden Hälften vor SPY.
- **Adaptiv (12/2017 bis 09/2026, SPY 14,5 % p. a.):** A1 beste Rendite aller Vorjahre 6,5 % (−8,0 Pp, größter Verlust −51,7 %);
  A2 beste der letzten 3 Jahre 4,6 % (−9,9 Pp); A3 beständigste 4,1 % (−10,4 Pp); A4 Mischung der 100 besten aller Vorjahre
  **17,6 % (+3,1 Pp, größter Verlust −30,6 %, 6 von 10 Jahren vor SPY, p 0,215)**; A5 Mischung der 100 besten der letzten
  3 Jahre 16,6 % (+2,1 Pp, p 0,244).
- Lesart: 30 bis 40 % gibt es im Nachhinein zu Tausenden, aber wer vorn lag, lag danach unter dem Durchschnitt: die einzelne
  „beste Strategie“ ist Überanpassung. Brauchbar ist nur die breite Mischung vieler guter Regeln (A4/A5): wieder einige Punkte
  vor SPY, in derselben Größenordnung wie die Faktor-Depots aus Stufe 9, statistisch nicht gesichert.

## 4q. Pipeline ohne Blick in die Zukunft (29.11.2026, Forschungsplan nach Agenten-Prüfung)

Zwei Prüfer haben drei Fehler der Pipeline unabhängig bestätigt.

- **D1:** `data.mjs#dqJump` warf einen Titel ganz hinaus, wenn seine Reihe *irgendwann* einen DQ-K5-Sprung hatte, auch einen nach dem Stichtag. Jetzt endet die Reihe am Sprungtag (`dqCut`); Endpunkt ist der letzte gültige Tag davor, mit Endwertquote 1.
- **D2:** `merkmale.mjs#forwardReturn` rechnete ab dem Schluss am Signaltag. Jetzt gilt die Eröffnung nach dem Signal, Ausstieg ist die Eröffnung nach dem nächsten Ultimo.
- **D9:** Die Grundkosten sind je Lauf einstellbar (`VU_BT2_COST_BPS`, `setCostBase`). Standard bleibt 6 bp je Seite plus halber Spread.

Vorher/Nachher Stufe 3 (`merkmale-wf`, Läufe 46269476183 und 46269478908, Bestätigungsjahre 2014 bis 09/2026, 6 bp):

| | vorher | nachher |
|---|---|---|
| geladene Titel | 7.010 (429 ganz verworfen) | 7.439 (429 am Sprungtag beendet) |
| Fassung A (Auswahl aus Lernjahren) | 13,1 %, −0,9 Pp zu SPY, p 0,42 | 12,9 %, −1,2 Pp, p 0,45 |
| Fassung B (Momentum + Bruttogewinn/Bilanz) | 16,4 %, +2,3 Pp, p 0,15 | 16,1 %, +2,1 Pp, p 0,16 |
| Quant-Score heute (Näherung) | 12,7 %, −1,4 Pp | 12,6 %, −1,4 Pp |

Der Fehler hat die Ergebnisse um rund 0,2 bis 0,3 Pp p. a. geschönt. Das Bild ändert sich nicht: nichts ist belastbar.

Offen aus derselben Prüfung:
- SPY als Gesamtrendite in derselben Taktung (D3). `mom2-run.mjs` nutzt die Tagesreihe, wenn sie im Lauf liegt.
- Die übrigen Studien (trader-*, rueckkauf, laufen-*, ziel20) rechnen ihre Renditen selbst ab dem Schluss. Sie sind noch nicht umgestellt.
- Bisher sind über 650 Versuche verbraucht (Stufe 2, das 512er-Raster, E3, Labor, V10 bis V13c). Jeder weitere Versuch hebt die Hürde.

Die Urteilszellen T1 bis T3 (`mom2.mjs`, `mom2-run.mjs`, Modi `merkmale-mom2-smoke` und `merkmale-mom2-final`) werden in §4r vor dem ersten Vollauf festgelegt. Forschung, nicht zertifiziert; nichts davon ist öffentlich.


## 4r. Festlegung der Urteilszellen T1 bis T3 (29.11.2026, vor dem Final-Lauf, nach dem Rauchtest)

Eingefroren in `docs/research/backtest2/mom2-protocol.json`; der Final-Lauf schreibt dessen sha256 ins Ergebnis. Forschung, nicht zertifiziert.

- **Zellen (Holm über genau diese drei):** T1 Residual-Momentum 12-1 (`resmom12_1`), T2 Conservative Formula (`conservative`),
  T3 Frog-in-the-Pan (`fip12_1`). Kontrollen ohne Urteil und außerhalb von Holm: Momentum 12-1, Fassung B (`combo_mom_gpa`).
- **Depot:** Monatsende-Signal, bestes Fünftel gleich gewichtet, Einstieg zur Eröffnung nach dem Signal, Ausstieg zur Eröffnung
  nach dem nächsten Ultimo. Universum: die 1.000 liquidesten Titel (ADV20, Schluss ≥ 5 $), delistete Titel mit Endwertquote
  (Übernahme 1, unbekannt 0,7, Notlage 0).
- **Primärtest:** monatlicher Überschuss zu SPY nach Kosten, 2010 bis 09/2026 (alle ganzen Monate vor `end`). p = größerer Wert
  aus Newey-West (Lag 6) und stationärem Block-Bootstrap (Block 6, 4.999 Wiederholungen, Saat 20261129); dann Holm über T1 bis T3.
  SPY als Gesamtrendite von Eröffnung zu Eröffnung, wenn die Tagesreihe im Arbeitsverzeichnis liegt, sonst Monatsende der
  Wochenreihe; welche galt, steht im Ergebnis (`spyTiming`).
- **Kandidat für die Vorwärtsbestätigung** nur, wenn alles gilt: Holm-p ≤ 0,05; mittlerer Überschuss > 0 im ganzen Zeitraum und
  im Holdout (Erträge 01/2022 bis 09/2026, nur Vorzeichen); Überschuss zum gleich gewichteten zulässigen Markt mit p ≤ 0,10;
  Deflated Sharpe ≥ 0,95; Überschuss > 0 auch bei Stresskosten; Vorzeichen positiv bei Endwertquote unbekannt 0,5 und 0,3.
- **Hinweis:** roh p ≤ 0,10 und Überschuss > 0 im ganzen Zeitraum, im Holdout und zum gleich gewichteten Markt. Ein Hinweis wird
  als Vorwärtszelle in `scripts/research/vorwaerts/forward-b.mjs` registriert und ist kein Beleg.
- **Kosten:** 15 bp je Seite plus halber Spread, Stress 30 bp plus halber Spread.
- **Versuchszahl (Entscheidung):** N = 1.000 für die Schwelle sr0 = 0,2302 (monatlich; Formel und T = 200 im Protokoll).
  Begründung: über 650 gezählte Versuche bis Stufe 12, aufgerundet für Stufe 13. Die 2,69 Millionen Depots der Großsuche sind
  stark voneinander abhängig. Als Empfindlichkeit wird zusätzlich die DSR bei N = 2.690.150 (sr0 = 0,3578) berichtet; sie entscheidet nicht.
- **Holdout einmalig:** Der Rauchtest sah Kurse nur bis 31.12.2021 und gab keine Rendite-, Sharpe- oder Überschusszahl aus.
  Nach dem einen Final-Lauf liegt der Verbrauchsbeleg `docs/research/backtest2/holdout-receipts/mom2-<lauf>.json` im Repository;
  `mom2-run.mjs` verweigert danach jeden weiteren Final-Lauf.
- **Rauchtest 46272071286 (nur Diagnosen, 2010 bis 11/2021):** im Mittel rund 990 Titel je Monat.
  - Abdeckung: T1 und T3 rund 95 %, T2 rund 300 Titel (die schwankungsärmere Hälfte mit SEC-Ausschüttung, ab 2011/12 vollständig).
  - Monatlicher Umschlag: bei Momentum und T1/T3 0,53 bis 0,74, bei T2 0,41 bis 0,60.
  - Anteil später delisteter Titel im Universum: 18,9 % (2010) bis 5,9 % (2021).
  - 164 Reihen wurden am DQ-Sprung beendet statt verworfen.
- **Erwartung:** Die Teststärke liegt bei etwa 10 bis 20 %. Ein „nicht nachgewiesen“ ist das wahrscheinlichste Ergebnis und kein
  Beleg gegen die Faktoren.

**Ergebnis §4r (Final-Lauf 46285687646, 29.11.2026, Forschung, nicht zertifiziert): keine Zelle nachgewiesen.**

- Holdout verbraucht, Beleg: `holdout-receipts/mom2-46285687646.json`.
- SPY-Taktung: Monatsende der Wochenreihe; die Tagesreihe lag nicht im Arbeitsverzeichnis.
- Gegen SPY nach 15 bp plus Spread, monatlich, 2010 bis 09/2026:
  - **T1 Residual-Momentum:** −0,02 %, p 0,53. Holdout +0,04 %. Unter Stresskosten und bei Endwertquote 0,5/0,3 negativ.
  - **T2 Conservative:** −0,25 %, p 0,93. Holdout −0,42 %.
  - **T3 FIP:** −0,02 %, p 0,57. Holdout −0,06 %.
  - Holm-p für alle drei: 1. DSR für alle drei: ≈ 0.
  - Gegen den gleich gewichteten zulässigen Markt: T1 und T3 je +0,12 % (p 0,17 und 0,18), T2 −0,11 %.
- Kontrollen ohne Urteil:
  - Momentum 12-1: +0,12 %, p 0,30.
  - Fassung B: +0,17 %, p 0,18, Holdout −0,08 %. Gegen den gleich gewichteten Markt +0,22 % (p 0,04).
- Lesart: Die Verfeinerungen von Momentum bringen auf diesem Universum nach Kosten nichts über einfaches Momentum hinaus.
  Keine der bisher geprüften Regeln schlägt SPY gesichert. Der Vorwärtstest von Fassung B (§4e) bleibt der einzige offene Weg.
  Es wird keine Zelle als Hinweis registriert.

## 4s. Studie Q+I: Qualität + Insider-Käufe (30.11.2026, Labor-Mechanik, eigene Registrierung)

- Regeln und Freigabe: `docs/research/labor/QI_PROTOKOLL.md`, eingefroren, sha256 `d1b82454…`. Dazu
  `docs/research/labor/QI_FREIGABE.md`, die Bestätigung der Steuerung mit vier Bedingungen.
- Hypothese: Labor-Variante K6 in vier Fassungen (13 oder 26 Wochen, jeweils mit und ohne SPY-Filter, 25 Titel).
  Fenster 2012–2015, festgelegt nach dem Rauchtest 46353741989 ohne Blick auf Renditen.
- **Ergebnis (Lauf 46372419247, Forschung, nicht zertifiziert): keine Variante besteht gesichert.**
  - `K6-F0-W26-N25` lag im Fenster nach Kosten über SPY. Holm-p über die vier Fassungen > 0,05, also „besteht,
    nicht gesichert“: ein Hinweis, kein Beleg.
  - Die drei übrigen Fassungen lagen nicht über SPY.
  - Öffentlich: `docs/research/labor/runs/qi-public.json`. Die Zahlen liegen nur versiegelt an den Owner vor:
    `runs/qi.sealed.json`, Klartext-sha256 `ee4efbe5…`.
- Folge: Es startet kein Papiertrack (Protokoll §4). Der Holdout 2012–2015 ist verbraucht, ein zweiter Lauf ist gesperrt
  (`QI_ALREADY_RUN`). Damit ist auch die letzte offene Labor-Hypothese ohne Nachweis.

## 4t. Faktor-Monitor und marktlageabhängige Gewichte (06.12.2026, Owner „Ok sehr gut, setze das um“; vor dem ersten Lauf festgelegt)

Regel, Klartext und Prüfprotokoll: [docs/quant/MODELLPFLEGE.md](../../quant/MODELLPFLEGE.md). Werkzeuge:
`scripts/research/quantscore/variant-pit.cjs --set monitor` (research.yml Teil `quality-marge-pit`, Modus `quant-monitor`) und
`scripts/research/vorwaerts/faktor-monitor.mjs`. Festgelegt:
- **Monitor:** jeder Faktor allein auf denselben PIT-Dokumenten wie §4c; je Halbjahresprüfung (30.06./31.12., seit 2014) IC und
  oberes Fünftel − SPY über 12/24/36 Monate rollierend aus den Signalen, deren 12-Monats-Ergebnis am Prüftag feststand, dazu das
  Langfristmittel. Alarm: IC 24 M < 0. Signal AB: IC 36 M < 0 zweimal in Folge (−5 Pp höchstens). Signal AUF: IC 36 M der höchste
  aller Faktoren und über dem Langfristmittel, zweimal in Folge (+5 Pp höchstens). Änderungen nur als neue Version mit Vorher/Nachher.
- **Marktlage-Gewichte (`regime`):** Abschwung = SPY unter dem Mittel seiner letzten 40 Wochenschlüsse am Stichtag; dann Q .25,
  P .25, R .20, V .15, M .10, G .05, sonst die Gewichte von quant-v2.5.0 ohne Revisionen (`tilt`). Vergleich nur `regime` − `tilt`.
  Übernahme nur bei IC 3 und 12 Monate nicht kleiner, oberem Fünftel − SPY (12 Monate) größer und mindestens 15 % Abschwung-Stichtagen.
- Die erste Halbjahresprüfung (31.12.2026) wird am 06.12.2026 vorgezogen; ihr Ergebnis steht danach hier und in MODELLPFLEGE §6.

**Ergebnis** (Lauf 47649505988; 176 Stichtage 2012–2025, Median 903 Titel, Kursrendite ohne Kosten, heutige Survivors):
- `regime` − `tilt`: Δ IC 3 M −0,0007 (t −0,34), 12 M +0,0025 (t 1,27); oberes Fünftel − SPY 12 M +0,86 % statt +1,23 %;
  Abschwung-Anteil 18,8 %. **Nicht übernommen** (3-Monats-IC kleiner, oberes Fünftel schwächer).
- Einzelfaktoren über den ganzen Zeitraum, IC 12 M: Profitabilität 0,040, Risiko 0,046, Momentum 0,033, Qualität 0,026,
  Wachstum 0,020, Bewertung 0,004; oberes Fünftel − SPY 12 M: Wachstum +4,7 %, Momentum +3,5 %, Qualität +1,7 %, Profitabilität
  −0,0 %, Bewertung −0,8 %, Risiko −2,2 %.
- Jüngste rechenbare Prüfung (30.06.2026, Ergebnisse bis 06/2025): Momentum AUF, Qualität Alarm, übrige unverändert.
  Entscheidung: quant-v2.5.0 bleibt (Momentum-Erhöhung mit v2.5.0 vorweggenommen). Im Rückblick löst die Regel oft aus und
  wechselt die Richtung (Bewertung, Risiko, Wachstum); vor der nächsten Gewichtsänderung prüft ein Rückblick-Test die Regel gegen
  feste Gewichte (MODELLPFLEGE §5a).

## 4w. Stufe 14: Konzentrierte Depots (06.12.2026, vor dem ersten Lauf festgelegt)

Anlass (Owner 06.12.2026): Ein Depot mit wenigen Aktien ist recht, wenn die Rendite stimmt. Stufe 13 hat die Auswahl nur über alle Depotgrößen gemischt geprüft. Offen ist, ob sich unter den konzentrierten Depots allein vorab eine Regel wählen lässt, die danach hält.

Regeln (Code: `scripts/research/backtest2/konzentriert.mjs`, Lauf `merkmale-konzentriert`):

- Suchraum, Daten, Kosten und Zeitraum unverändert aus Stufe 13 (2.689.500 Depots, 2014 bis 09/2026).
- Getrennt je Depotgröße: 5, 10, 15, 25 und 40 Titel (je 537.900 Depots).
- Je Größe: Verteilung im Nachhinein; Beständigkeit (die 200 Besten aus 2014–2019, Ergebnis ab 2020); adaptiv ab 2018 mit Auswahl nur aus den Vorjahren und nur innerhalb der Größe.
- Adaptive Regeln: A1 bis A5 wie Stufe 13, dazu A6 (Mischung der 5 besten aller Vorjahre, also höchstens 25 Titel bei Größe 5). Wechselkosten 0,5 %.
- Urteil: „bestanden“ nur bei Vorsprung zu SPY und p < 0,02 (0,10 geteilt durch fünf Größen, Block-Bootstrap); p < 0,10 heißt „auffällig“ und ist kein Beleg. Bei 30 Prüfungen wären etwa drei allein durch Zufall auffällig.
- Was auch herauskommt, wird berichtet. Der größte zwischenzeitliche Verlust steht neben jeder Rendite.

**Ergebnis (Lauf 47650199377, 06.12.2026, Datenstand `15ec104e…`, SPY 14,1 % p. a.): keine Regel besteht; eine ist auffällig.**

| Titel | Median | bestes Hundertstel ab | Maximum | vor SPY | max. Verlust (Median) | Beste 200 aus 2014–2019, ab 2020 (SPY 15,2 %) |
|---|---|---|---|---|---|---|
| 5 | 9,2 % | 23,7 % | 46,6 % | 17,3 % | −33,1 % | 10,4 % |
| 10 | 9,9 % | 21,2 % | 39,2 % | 15,7 % | −28,4 % | 9,7 % |
| 15 | 10,2 % | 19,9 % | 35,6 % | 14,4 % | −26,5 % | 9,5 % |
| 25 | 10,4 % | 18,3 % | 31,2 % | 12,0 % | −24,8 % | 9,0 % |
| 40 | 10,4 % | 17,0 % | 27,9 % | 8,9 % | −23,4 % | 10,1 % |

- Konzentration verbreitert die Streuung, nicht die Mitte: Mit 5 Titeln gibt es mehr Depots über 30 % (813 gegen 0 bei 40 Titeln), der Median ist aber niedriger und der Verlust größer.
- Beständigkeit fehlt in jeder Größe: Die Besten der ersten Hälfte lagen danach bei 9 bis 10 % und damit hinter SPY.
- Adaptiv 12/2017 bis 09/2026 (SPY 14,5 %), 30 Prüfungen: 29 ohne Befund (−9,7 bis +4,2 Pp, p ≥ 0,2). Auffällig ist allein **5 Titel, A2 (bestes Depot der letzten 3 Jahre): 34,6 % p. a., +20,1 Pp, größter Verlust −29,3 %, 6 von 10 Jahren vor SPY, p 0,025** (Schwelle 0,02 verfehlt).
- Einordnung von A2/5: Der Vorsprung stammt aus zwei Jahren (2020 +160,3 %, 2025 +103,2 %); 2024 lag das Depot bei −8,7 % gegen +26,8 %. Die Nachbarn stützen den Wert nicht: dieselbe Regel mit 10 Titeln 16,1 %, die Mischung der 100 besten der letzten 3 Jahre (A5, 5 Titel) 17,2 %. Bei 30 Prüfungen ist ein Wert mit p 0,025 durch Zufall zu erwarten.
- Folge: A2 mit 5 Titeln geht als Depot in den Vorwärtstest (Prüfung in echter Zeit), nicht ins Produkt.

## 4x. Monatslauf der Vorwärtstest-Depots K5 und MIX (registriert 06.12.2026, zählt ab Stichtag 30.11.2026)

Anlass (Owner 06.12.2026): die auffällige Regel aus Stufe 14 und die Mischung aus Stufe 13 mit aktuellen Aktien mitlaufen lassen. Ergänzt §4e; dort laufen B1000, B500, M25, R25 und L25 aus Produktdaten.

Regeln (Code: `scripts/research/backtest2/monatslauf.mjs`, Lauf `merkmale-monatslauf`, fest ab heute):

- **K5 „Konzentriert“:** unter allen Depots mit 5 Titeln das mit der besten Rendite der letzten 3 abgeschlossenen Kalenderjahre (Stufe 14, A2). Für 2026 also gewählt aus 2023 bis 2025; im Januar wird neu gewählt.
- **MIX „Vision Universe Supertrader“:** Mischung der 100 Depots mit der besten Rendite aller abgeschlossenen Vorjahre, alle Depotgrößen (Stufe 13, A4).
- Stichtag ist der letzte Monatsschluss. Gehandelt wird zur Eröffnung des ersten Handelstags danach, Kosten wie in Stufe 13, Wechselkosten 0,5 % beim Regelwechsel im Januar. Vergleich SPY (Gesamtrendite, solange die Reihe reicht, sonst Kursrendite).
- Gezählt wird ab dem Stichtag 30.11.2026 (erster Monat: Dezember 2026). Suchraum und Auswahlregeln ändern sich danach nicht mehr; eine Änderung wäre ein neues Depot mit neuem Zählbeginn.
- Die Aktienliste steht nur im Artefakt des Laufs, nicht im Protokoll und nicht in der Konsole. Je Stichtag hält eine Prüfsumme (sha256 über Stichtag und sortierte Liste) die Liste fest; die Prüfsummen werden hier nachgetragen.
- Kein Produkt, keine Empfehlung, nichts im Frontend. Der Lauf wird je Monat von Hand ausgelöst.
- Hinweis zu Stufe 2 bis 14: Dort endet die Rechnung mit dem Stichtag 30.09.2026, und dessen Folgemonat reicht nur bis 02.10.2026 (Ende der Gesamtrendite-Reihe). Das betrifft einen von 153 Monaten und ändert kein Urteil.

Mitschrift (Prüfsummen der Listen; Renditen werden je abgeschlossenem Monat nachgetragen):

| Stichtag | Lauf | K5: Regel, Titel | K5 Prüfsumme | MIX: Titel, Kasse | MIX Prüfsumme |
|---|---|---|---|---|---|
| 30.11.2026 | 47655911364 | Eigenkapitalquote + günstig nach Free Cashflow + Größe · Pocket Pivot · Top 500 · Käufe nur bei SPY über Linie; 4 Titel | `166108f1…18161` | 71 Titel, 4,6 % | `834356fd…54da2` |

Befund zum ersten Stichtag: Das K5-Depot ist die Fortsetzung des gerechneten Depots, nicht ein Neustart. Weil es Gewinner laufen lässt und nie zurückstellt, liegt ein einzelner Titel bei 93,9 % des Depotwerts; im MIX hat derselbe Titel 31,3 %. Die Rendite von K5 im Rückblick (Stufe 14, A2 mit 5 Titeln) ist damit im Kern die Rendite weniger früh gekaufter Einzeltitel. Das stützt die Einordnung „auffällig, nicht belegt“.

## 4y. Stufe 15: Quant-Score in Stufen und gelernte Gewichte (06.12.2026, vor dem ersten Lauf festgelegt)

Anlass (Owner 06.12.2026): Ein hoher Quant-Score soll im Rückblick die besten Aktien treffen. Fehlen Daten oder trifft er nicht, soll geprüft werden, wie ein umgebauter Score aussähe. Bekannt aus Stufe 3: Das Depot aus der Näherung des Quant-Scores lag bei 12,6 % p. a. (−1,4 Pp zu SPY).

Regeln (Code: `scripts/research/backtest2/quant-stufen.mjs`, Lauf `merkmale-quantstufen`):

- Universum: die 1.000 größten Titel je Monat, ab 2014, delistete enthalten. Score je Monat als Perzentil 0 bis 100.
- Scores: Q0 Quant-Score heute (Näherung quant-v2.4.1, 85 % der Gewichte, ohne Revisionen); jeder der sechs Faktorblöcke einzeln; B3 fest (Momentum + Bruttogewinn/Bilanz + Rückkäufe); G1 gelernt auf den sechs Blöcken; G2 gelernt auf den 22 Merkmalen; G3 im Nachhinein angepasst.
- Lernen (G1, G2): Gewicht = positiver Teil des mittleren Rangzusammenhangs mit der Rendite des Folgemonats, nur aus Monaten vor dem Stichtag, mindestens 36 Monate. G3 nutzt den ganzen Zeitraum und dient nur als Obergrenze; es ist kein Kandidat.
- Stufen 80–100, 60–80, 40–60, 20–40, 0–20; je Stufe gleich gewichtet, monatlich neu. Prüffenster für alle Scores gleich: ab dem 37. Monat (01/2017).
- Kennzahlen: Rendite je Stufe; oberste Stufe nach Kosten gegen SPY (Block-Bootstrap, auffällig bei Vorsprung und p < 0,10); Abstand oben minus unten; Trefferquote (Anteil der besten 10 % der Aktien der folgenden 12 Monate, die in der obersten Stufe lagen; Zufall 20 %); Anteil der Titel mit Daten je Merkmal.
- Folge für das Produkt: keine in diesem Schritt. Ein Umbau des Quant-Scores ist ein Fachmodell und käme als eigener PR mit Vorher/Nachher.

**Ergebnis (Lauf 47656217685, 06.12.2026, 01/2017 bis 09/2026, SPY 15,0 % p. a., Datenstand `15ec104e…`): Der Quant-Score trennt schwache Aktien ab, findet aber die besten nicht.**

| Score | 80–100 | 60–80 | 40–60 | 20–40 | 0–20 | oberste Stufe nach Kosten vs. SPY | p | Trefferquote (Zufall 20 %) |
|---|---|---|---|---|---|---|---|---|
| Quant-Score heute (Näherung) | 14,7 % | 12,3 % | 12,5 % | 10,7 % | 7,3 % | −0,8 Pp | 0,60 | 21,5 % |
| Block Momentum | 17,2 % | 12,7 % | 10,0 % | 9,6 % | 5,3 % | +1,5 Pp | 0,26 | 26,7 % |
| Block Qualität | 12,8 % | 12,0 % | 9,6 % | 11,3 % | 11,8 % | −2,4 Pp | 0,64 | 27,9 % |
| Block Wachstum | 11,2 % | 12,0 % | 11,7 % | 9,9 % | 12,6 % | −4,0 Pp | 0,63 | 28,6 % |
| Block Bewertung | 10,7 % | 10,6 % | 10,3 % | 11,3 % | 13,2 % | −4,6 Pp | 0,82 | 16,5 % |
| Block Profitabilität | 13,1 % | 10,8 % | 11,0 % | 11,4 % | 11,0 % | −2,1 Pp | 0,85 | 19,9 % |
| Block Risiko (niedrige Schwankung) | 8,6 % | 10,3 % | 10,7 % | 11,8 % | 12,1 % | −6,6 Pp | 0,99 | 8,8 % |
| B3 fest (Momentum + Bruttogewinn/Bilanz + Rückkäufe) | 16,6 % | 15,0 % | 13,5 % | 11,0 % | 6,0 % | +1,2 Pp | 0,30 | 23,1 % |
| G1 gelernt auf Blöcken | 9,2 % | 10,4 % | 10,6 % | 11,6 % | 12,8 % | −6,1 Pp | 0,99 | 10,3 % |
| G2 gelernt auf Merkmalen | 11,3 % | 11,2 % | 11,6 % | 12,0 % | 10,5 % | −4,1 Pp | 0,98 | 15,7 % |
| G3 im Nachhinein angepasst | 13,2 % | 12,0 % | 12,2 % | 11,6 % | 7,7 % | −2,2 Pp | 0,90 | 15,6 % |

- Quant-Score heute: Die unterste Stufe ist klar schwächer (7,3 % gegen 14,7 %), die oberste liegt gut 3 Pp über dem Mittel aller 1.000 Titel (rund 11,5 %), aber nicht vor SPY. Die späteren Top-Aktien liegen nicht häufiger in der obersten Stufe als durch Zufall.
- Blöcke: Nur Momentum ordnet die Stufen sauber. Bewertung, Wachstum und Risiko zeigen in diesem Zeitraum in die falsche Richtung; niedrige Schwankung schließt die späteren Top-Aktien fast aus (Trefferquote 8,8 %).
- B3 ordnet am besten, deckt aber nur 57,3 % der Titel ab. Datenlücken: Bruttogewinn bei 65,8 % der Titel, Free-Cashflow-Rendite 79,1 %, Rückkäufe 79,3 %, Börsenwert 84,2 %.
- Die gelernten Scores sind gescheitert, und zwar an der Lernregel: Der Rangzusammenhang misst die typische Aktie, die Stufenrendite hängt an wenigen großen Gewinnern. Niedrige Schwankung hat einen positiven Rangzusammenhang (0,017) und trotzdem die schwächste oberste Stufe. Auch die Anpassung im Nachhinein (G3) bleibt hinter SPY. Daraus folgt nicht, dass ein Umbau nichts bringt, sondern dass diese Lernregel ungeeignet war. Ein nächster Versuch müsste auf die Stufenrendite (oben minus unten) lernen; er wäre ein neuer Versuch mit eigener Festlegung.
- Folge: kein Umbau des Quant-Scores aus diesem Lauf. Ein Vorschlag (mehr Momentum, Risiko und Bewertung nicht als Pluspunkt für die Auswahl von Top-Aktien, Rückkäufe aufnehmen, Bruttogewinn-Lücke schließen) käme als eigener PR mit Vorher/Nachher.

## 4z. Stufe 16: Quant-Score v2.5.0 in Stufen, Lernen nach Stufenrendite, Ersatz bei Datenlücken (06.12.2026, vor dem ersten Lauf festgelegt)

Anlass (Owner 06.12.2026): die drei Folgepunkte aus Stufe 15 umsetzen. Berichtigung zu §4y: Die Zeile „Quant-Score heute“ trug dort die Gewichte von quant-v2.4.1. Im Produkt gilt seit dem 22.11.2026 quant-v2.5.0 (Momentum 38,25 %, Profitabilität 25,5 %, Qualität 8,5 %, Wachstum, Bewertung und Risiko je 4,25 %, Revisionen 15 %). Stufe 15 hat also die alte Fassung geprüft.

Regeln (Code: `scripts/research/backtest2/quant-stufen.mjs` 1.1.0, Lauf `merkmale-quantstufen`; Universum, Fenster, Stufen und Kennzahlen wie §4y):

- **Q25:** Blockgewichte von quant-v2.5.0 ohne Revisionen, Bausteine wie in der Näherung. Das ist die Zeile für den Quant-Score heute.
- **B3F:** Momentum + Profitabilität + Rückkäufe, rechenbar ab zwei von drei Bausteinen; fehlt der Bruttogewinn je Bilanzsumme, steht die Eigenkapitalrendite an seiner Stelle.
- **S1, S2:** Gewichte gelernt nach Stufenrendite: positiver Teil des bisherigen mittleren Abstands oberstes minus unterstes Fünftel (Monatsrendite), nur aus Monaten vor dem Stichtag, mindestens 36 Monate; S1 auf den sechs Blöcken, S2 auf den 22 Merkmalen. **S3** nutzt den ganzen Zeitraum und ist nur die Obergrenze.
- Urteil wie §4y: auffällig bei Vorsprung der obersten Stufe zu SPY nach Kosten und p < 0,10. Mit Stufe 15 sind es jetzt 16 geprüfte Scores; ein einzelner auffälliger Wert ist kein Beleg.
- Folge für das Produkt: Eine Gewichtsänderung am Quant-Score läuft nur über die Prüfregel in [docs/quant/MODELLPFLEGE.md](../../quant/MODELLPFLEGE.md) (zwei Prüfungen in Folge, höchstens 5 Pp, eigene Version mit Vorher/Nachher). Dieser Lauf liefert dafür Material, keine Änderung.
- Datenlücke Bruttogewinn: Ursachen und Erweiterung der SEC-Zuordnung (IFRS) stehen in [docs/quant/QUANT_FINAL_HANDOVER.md](../../quant/QUANT_FINAL_HANDOVER.md), Registry 1.10.0.

**Ergebnis (Lauf 47664539594, 06.12.2026, 01/2017 bis 09/2026, SPY 15,0 % p. a., Datenstand `15ec104e…`): Die geltende Fassung v2.5.0 ordnet besser als die alte; kein umgebauter Score übertrifft sie.**

| Score | 80–100 | 60–80 | 40–60 | 20–40 | 0–20 | oben − unten | oberste Stufe nach Kosten vs. SPY | p | Trefferquote | Daten vorhanden |
|---|---|---|---|---|---|---|---|---|---|---|
| Q25 Quant-Score heute (v2.5.0) | 15,8 % | 13,0 % | 13,3 % | 10,3 % | 4,9 % | +10,9 Pp | +0,2 Pp | 0,43 | 21,4 % | 91,2 % |
| Q0 Quant-Score alt (v2.4.1) | 14,7 % | 12,3 % | 12,5 % | 10,7 % | 7,3 % | +7,3 Pp | −0,8 Pp | 0,60 | 21,5 % | 91,2 % |
| B3 fest | 16,6 % | 15,0 % | 13,5 % | 11,0 % | 6,0 % | +10,6 Pp | +1,2 Pp | 0,30 | 23,1 % | 57,3 % |
| B3F fest, mit Ersatz bei Lücken | 15,9 % | 14,7 % | 13,0 % | 10,0 % | 4,4 % | +11,4 Pp | +0,4 Pp | 0,36 | 22,5 % | 91,3 % |
| S1 gelernt nach Stufenrendite, Blöcke | 13,7 % | 12,4 % | 11,3 % | 11,3 % | 6,4 % | +7,3 Pp | −1,9 Pp | 0,63 | 18,1 % | 97,5 % |
| S2 gelernt nach Stufenrendite, Merkmale | 13,3 % | 14,2 % | 12,7 % | 9,6 % | 7,0 % | +6,3 Pp | −2,3 Pp | 0,74 | 21,6 % | 90,8 % |
| S3 im Nachhinein angepasst (Obergrenze) | 16,7 % | 13,8 % | 10,1 % | 10,0 % | 4,4 % | +12,3 Pp | +1,0 Pp | 0,30 | 25,7 % | 97,9 % |

- v2.5.0 gegen v2.4.1: oberste Stufe +1,1 Pp, unterste −2,4 Pp, Abstand 10,9 statt 7,3 Pp. Einschränkung: Die Gewichte von v2.5.0 wurden am 22.11.2026 auf denselben Jahren festgelegt; das ist keine Prüfung auf fremden Daten.
- Gelernte Gewichte (S1, S2) bleiben hinter v2.5.0. S1 legt fast alles auf Momentum (95,8 %). Selbst die Anpassung im Nachhinein (S3) bringt nur +1,0 Pp zu SPY. Mit diesen Bausteinen ist also kaum mehr zu holen; ein Umbau der Gewichte ist nicht belegt.
- Der Ersatz bei Lücken wirkt: B3F deckt 91,3 % statt 57,3 % der Titel ab und ordnet die Stufen weiter sauber.
- Die späteren Top-Aktien sagt kein Score voraus (Trefferquote 18 bis 26 %, Zufall 20 %). Der Score sortiert Schwache aus; er findet die Besten nicht.
- Folge: keine Änderung an quant-v2.5.0. Die Zahlen gehen als Material in die Halbjahresprüfung nach MODELLPFLEGE.

**Für spätere Außenkommunikation vorgemerkt (Owner 06.12.2026; noch nicht freigegeben).** Verwendbar wäre nur mit Zeitraum, Kosten, Vergleich und dem Hinweis „Forschung, nicht zertifiziert“ ([WORTWAHL](../../legal/WORTWAHL.md)); jede Renditezahl nach außen braucht Owner-Freigabe und die rechtliche Abnahme:

- Kernaussage: Unter den 1.000 größten US-Aktien lag die Gruppe mit Score 0–20 von 01/2017 bis 09/2026 bei 4,9 % p. a., die Gruppe mit Score 80–100 bei 15,8 % p. a. (gleich gewichtet, monatlich neu, vor Kosten; Näherung des Scores ohne Analysten-Revisionen).
- Pflichtzusätze: Nach Kosten lag die oberste Gruppe bei 15,2 % p. a., der S&P 500 (SPY) bei 15,0 %; der Vorsprung ist statistisch nicht gesichert. Die Gewichte wurden im November 2026 auf diesen Jahren festgelegt. Rückrechnung, keine Prognose, keine Empfehlung.
- Nicht verwendbar: Aussagen, der Score schlage den Markt oder finde die besten Aktien; die 34,6 % des konzentrierten Depots (§4w, §4x).
- Belastbarer wird die Aussage mit dem Vorwärtstest ab 12/2026 (§4e, §4x) und der Vorwärtsmessung des Faktor-Monitors.

## 4ab. Stufe 17: Gesamtwert der App in Stufen, breites Universum (17.12.2026, vor dem ersten Lauf festgelegt)

**Forschung, nicht zertifiziert.** Anlass (Owner 17.12.2026): Die Rangliste in der App soll zeigen, was ein hoher Wert früher brachte. Die App veröffentlicht den **Gesamtwert (Durchschnitt)** (`vu-profile-mean-1.0.0`), nicht den gewichteten Score (`compositeAllowed=false`), und die Rangliste zeigt alle bewerteten Aktien, nicht nur die 1.000 größten. Stufe 16 (§4z) maß den gewichteten Score auf den 1.000 größten; ihre Zahlen gehören deshalb nicht über diese Liste.

Festlegung vor dem Lauf:

- **PM:** gleich gewichteter Durchschnitt der sechs Blöcke (Bausteine wie in §4y), ab vier belegten Blöcken, als Perzentil im Universum des Monats. Näherung des App-Werts ohne Branchenvorlagen.
- **Zwei Universen:** die 1.000 größten wie bisher (PM als weitere Zeile) und **breit** = die 3.600 größten nach Handelsumsatz-Rang, Mindestkurs 5 $ wie bisher. Im breiten Universum nur PM und Q25.
- Fenster, Stufen (Fünftel), Gleichgewichtung, monatliche Neubildung, Kosten der obersten Stufe, SPY Total Return und Bootstrap wie §4y.
- **Was in die App darf:** Nur die Zahlen der Zeile, die zur Liste passt (PM, breites Universum), mit Zeitraum, „vor Kosten“ und SPY. Ist die Reihenfolge der Stufen nicht geordnet oder liegt die oberste Stufe nicht über der untersten, wird kein Schaubild gezeigt.

**Ergebnis (Lauf 50114486704, 17.12.2026, 01/2017–09/2026, 117 Monate, SPY 15,0 % p. a., Fingerabdruck `74ca8781…7efe5`):**

| Score | Universum | 80–100 | 60–80 | 40–60 | 20–40 | 0–20 | oben minus unten | geordnet | oben nach Kosten | vs. SPY | p |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Gesamtwert der App (PM) | breit (im Mittel 2.408 Titel) | 12,1 % | 11,3 % | 11,4 % | 9,9 % | 8,7 % | +3,4 Pp | nein | 11,5 % | −3,5 Pp | 0,947 |
| Gesamtwert der App (PM) | 1.000 größte | 12,2 % | 12,3 % | 11,6 % | 11,1 % | 10,1 % | +2,1 Pp | nein | 11,8 % | −3,2 Pp | 0,945 |
| Quant-Score v2.5.0 (Q25) | breit | 13,8 % | 13,7 % | 11,5 % | 9,5 % | 5,6 % | +8,1 Pp | ja | 12,8 % | −2,3 Pp | 0,805 |
| Quant-Score v2.5.0 (Q25) | 1.000 größte | 15,8 % | 12,9 % | 13,1 % | 10,5 % | 5,0 % | +10,8 Pp | nein | 15,3 % | +0,2 Pp | 0,420 |

- **Entscheidung nach der Festlegung oben:** Für den Gesamtwert der App ist die Reihenfolge nicht geordnet und die oberste Stufe liegt unter dem S&P 500. Die Rangliste geht deshalb **ohne Rendite-Schaubild** live (`quant/config/profile-mean-bands-v1.json`, `state: WITHHELD`). Der Satz der Seite „lagen früher nicht besser als der Markt“ bleibt und ist durch diesen Lauf erneut gedeckt.
- Der gewichtete Score trennt deutlich stärker als der Durchschnitt (+8,1 gegen +3,4 Pp im breiten Universum), liegt im breiten Universum oben aber ebenfalls unter dem S&P 500. Die 15,8 % aus §4z gelten nur für die 1.000 größten; gegenüber §4z weichen die Zeilen um bis zu 0,2 Pp ab (neuerer Datenstand).
- Offen (Owner): Ein Schaubild „oben gegen unten“ passt nur zu einer Rangliste nach dem gewichteten Score. Der ist im Produkt nicht freigegeben (`compositeAllowed=false`); die Freigabe wäre ein eigener PR mit Vorher/Nachher.

## 4ac. Verweis: Weltprobe über 100 Jahre und fünf Regionen (22.12.2026)

Die Frage „20 % p. a. über 30 bis 40 Jahre?“ ist mit längeren und fremden Daten geprüft: [../weltprobe/PROTOKOLL.md](../weltprobe/PROTOKOLL.md). Ergebnis: nicht belegt; das beste vorab
gewählte Depot lag in fünf von fünf Regionen 1 bis 2 Pp vor dem Markt, 20 % erreichte es auch mit bis zu dreifachem Kredit nicht.

## 4ad. Stufe 18: „20 Aktien“ ehrlich und geschönt gerechnet (22.12.2026, vor dem Lauf festgelegt)

Anlass (Owner 22.12.2026): TraderFox zeigt im Bild Momentum und Quality mit 20 Aktien aus „USA 1000“; warum liegen unsere Depots
darunter? Beschreibende Rechnung, keine Suche: eine feste Regel je Merkmal, kein Gewinner wird ausgewählt, nichts geht nach außen.
`scripts/research/backtest2/zwanzig.mjs`, Modus `merkmale-zwanzig`.
- **Regel:** ab Ultimo 12/2009 jeden Monat die 20 besten Titel (Gegenprobe 50), gleich gewichtet, Kauf zur nächsten Eröffnung,
  Dividenden eingerechnet, nach Kosten. Momentum = 12 Monate ohne den letzten; Quality = Mittel der Ränge aus Bruttogewinn je
  Bilanzsumme, Eigenkapitalrendite, Free-Cashflow-Marge, Eigenkapitalquote und sauberen Gewinnen (mindestens vier davon);
  „beides“ = Mittel beider Ränge. Die Formeln von TraderFox sind nicht bekannt, unsere sind eine Näherung.
- **Drei Listen:** `damals` = die 1.000 nach Börsenwert größten Titel am Stichtag, mit später ausgeschiedenen; `liquide` = die 1.000
  damals meistgehandelten ab 5 $; `heute` = die 1.000 größten von heute, rückwirkend für alle Jahre (absichtlich falsch).
- **Lesart vorab:** Der Abstand `heute` minus `damals` ist der Schönungseffekt der Liste. Er sagt nichts darüber, wie TraderFox
  rechnet. Berichtet werden auch die gekappte Rendite (+30 % je Titel und Monat), Teilzeiträume und größte Einzelbeiträge.

**Erster Lauf** (51063335016, 12/2009 bis 02.10.2026, nach Kosten; SPY 14,2 %, max. Verlust auf Monatsbasis −23,9 %):

| 20 Aktien | damals 1.000 größte | damals 1.000 meistgehandelte | heutige Liste (falsch) |
|---|--:|--:|--:|
| Momentum | 23,7 % (−38,7 %) | 15,6 % (−52,1 %) | 39,9 % |
| Quality | 13,4 % (−25,0 %) | 9,3 % (−35,3 %) | 17,7 % |
| beides | 15,1 % (−27,1 %) | 16,3 % (−39,0 %) | 22,3 % |
| alle Titel gleich | 12,2 % | 11,5 % | 18,5 % |

Momentum auf der damaligen Größenliste: 2010–2016 16,8 % gegen 12,7 %, 2017–2022 18,4 % gegen 11,3 %, ab 2023 46,9 % gegen 21,5 %;
mit Kappung 12,7 %. Die ehrliche Näherung trifft damit etwa das TraderFox-Bild (abgelesen 23,2 % und 14,6 %).

**Zweiter Lauf, Gegenproben (nach Einsicht in den ersten Lauf, Regel unverändert):** Umschichtung 5, 10 und 15 Sitzungen nach dem
Ultimo, Kalenderjahre, p gegen SPY (Block-Bootstrap, nicht für Mehrfachversuche korrigiert), größte Monatsgewinne einzelner Titel,
Abdeckung der damaligen Liste und Zahl der seither verschwundenen Titel.

**Ergebnis zweiter Lauf** (51068022768, gleicher Datenstand `6cc0b026…`; SPY je nach Umschichtungstag 14,1 bis 14,4 %):

| 20 Aktien, Rendite p. a. (max. Verlust) | Ultimo | +5 Sitzungen | +10 | +15 | p gegen SPY (Ultimo) |
|---|--:|--:|--:|--:|--:|
| Momentum, damals größte | 23,7 % (−39 %) | 23,5 % (−50 %) | 20,2 % (−57 %) | 20,1 % (−48 %) | 0,053 |
| Quality, damals größte | 13,4 % (−25 %) | 12,6 % (−24 %) | 12,1 % (−29 %) | 14,6 % (−30 %) | 0,636 |
| Momentum, meistgehandelte | 15,6 % (−52 %) | 13,2 % (−60 %) | 14,1 % (−58 %) | 16,2 % (−53 %) | 0,406 |

- Momentum auf der Größenliste liegt an allen vier Umschichtungstagen vor SPY (+5,8 bis +9,5 Pp), in 10 von 17 Jahren vorn, hinten
  u. a. 2011, 2014 bis 2016, 2018, 2021 und 2023. 2020 brachte +92,8 %. Die p-Werte sind nicht für Mehrfachversuche korrigiert; auch
  der kleinste verfehlt 0,05.
- Der größte Monatsgewinn eines Titels ist +161 % (MRNA ab 30.10.2020); 62 Titel-Monate liegen über +50 %. Anders als bei R25 trägt
  kein einzelner Titel das Ergebnis, wohl aber die Gruppe der Ausreißer: gekappt bei +30 % bleiben 9,6 bis 12,7 %.
- **Datenlücken:** Die damalige Liste hat Ende 2009 nur 153 und Ende 2010 erst 705 Titel und ist seit Mitte 2011 voll. Von den 1.000
  Titeln Mitte 2011 sind nach unseren Daten nur 208 verschwunden; das ist für 15 Jahre auffällig wenig, ausgeschiedene Titel
  fehlen also vermutlich zum Teil. Das kann die Rendite zu hoch ausweisen; der Umfang ist nicht gemessen. Der Durchschnitt
  der Liste (12,2 %) stimmt mit RSP (12,2 %) überein und zeigt dort keine Schönung.
- **Lange Geschichte (French, überlebensfrei, breite Körbe, vor Kosten):** stärkstes Momentum-Fünftel der größten Firmen 1986–2026
  13,4 % gegen 11,4 % Markt, 2010–2019 14,8 gegen 13,6 %, 2020–10/2026 15,4 gegen 14,6 %, 2000–2009 −0,7 gegen −0,4 %.
- **Lesart:** Unsere Musterdepots liegen wegen ihrer Bauart unter dem TraderFox-Bild, nicht wegen fehlender Daten oder Methoden.
  Momentum ist der einzige Teil mit Vorsprung; über 40 Jahre waren es bei großen Firmen rund 2 Pp vor Kosten. Der höhere Wert
  seit 2010 kommt aus 20 konzentrierten Titeln und ist nicht belegt. Quality allein schlägt SPY nicht. Keine Aussage nach außen.

## 4ae. Stufe 19: Breitsuche über die 1.000 größten Titel, Kurven fester Faktor-Depots (23.12.2026, vor dem Lauf festgelegt)

Anlass (Owner 23.12.2026): Sind wirklich alle Varianten geprüft? Die Großsuche (§4p) lief über die meistgehandelten Titel mit
Laufenlassen; Stufe 18 zeigt, dass die Liste nach Börsenwert anders aussieht. `scripts/research/backtest2/breitsuche.mjs`, Modus
`merkmale-breit-smoke` / `merkmale-breit`.
- **Suchraum, 3.002.832 Depots:** jede Auswahl von 1 bis 4 aus 27 Merkmalen (20.853; die 22 bekannten und Momentum 9 und 6 Monate,
  Momentum je Schwankung, stetiger Anstieg, kein Extremtag) × 250/500/1.000 größte × 10/20/30/50 Titel × gleich/Börsenwert/
  Schwankung × ohne/mit Haltepuffer × immer/nur bei SPY über der 200-Tage-Linie. Monatlich ab Ultimo 12/2010 (davor ist die Liste
  zu kurz), nächste Eröffnung, nach Kosten, mit später ausgeschiedenen Titeln.
- **Im Nachhinein (kein Beleg):** Verteilung, Bestenliste, Beständigkeit der 1.000 Besten aus 2011–2018 in 2019–2026.
- **Maßgeblich, nur aus Vorjahren gewählt, Prüfjahre 2016 bis 2026:** W1 bestes Depot, W2 Mischung der 100 besten, W3 Mischung der
  1.000 besten, W4 Mischung der 100 beständigsten (meiste Jahre vor SPY). Bestanden nur mit Vorsprung und p < 0,0125 (0,05 durch 4).
- **Zufallstest für den Besten** (250.236 Depots: gleich gewichtet, ohne Puffer, ohne Marktphase): Wie oft wäre der beste Vorsprung
  auch ohne jedes Können so groß? Maximum über alle, Block-Bootstrap, 500 Ziehungen; maßgeblich ist die studentisierte Fassung.
- **Neun feste Faktor-Depots** (20 Titel, 1.000 größte) als Wochenkurven für die Charts, alle, auch die schwachen: Momentum, Quality,
  Value, Wachstum, ruhige Aktien, Rückkäufe, Quality + Momentum, Value + Momentum, alle Faktoren.
- Die Jahre 2016 bis 2026 sind in früheren Stufen schon angesehen worden; auch ein Bestehen wäre nur ein Kandidat für den
  Vorwärtstest.

**Ergebnis Stufe 19 (Lauf 51365836964, 12/2010 bis 02.10.2026, nach Kosten, Datenstand `ab4ab25e…`): keine Auswahlregel besteht.**

- **Im Nachhinein:** 3.002.832 Depots (15,7 Mrd. Positions-Monate). Median 10,9 % p. a., bestes Hundertstel ab 20,4 %, Maximum 46,8 %
  (max. Verlust −49 %); vor SPY (14,1 %) lagen 20,6 %. Mindestens 20 %: 36.915, 25 %: 3.496, 30 %: 546. Die 15 besten beruhen
  fast alle auf Kursstärke über 6 bis 12 Monate, 10 bis 20 Titel, nach Börsenwert gewichtet.
- **Beständigkeit:** die 1.000 Besten aus 2011–2018 (Median 25,2 %, SPY 11,1 %) brachten ab 2019 im Median 15,6 % (SPY 17,3 %, alle Depots
  11,1 %); 43,6 % von ihnen lagen ab 2019 vor SPY.
- **Nur aus Vorjahren gewählt, 2016 bis 10/2026 (SPY 14,9 %, max. Verlust −24 %; Schwelle p < 0,0125):** W1 bestes Depot 16,4 %
  (−77 %, p 0,46); W2 100 beste 17,7 % (−50 %, p 0,37); W3 1.000 beste 18,2 % (−37 %, p 0,28); W4 100 beständigste 14,3 % (−31 %, p 0,59).
- **Zufallstest für den Besten:** p 0,64 studentisiert (maßgeblich), 0,21 nach Rohvorsprung (+15,3 Pp). So ein bester Wert entsteht bei
  so vielen Versuchen auch ohne Können.
- **Feste Faktor-Depots** (SPY 14,2 % bis −32 %, Verluste auf Wochenbasis): Momentum 23,4 % (−50 %), Rückkäufe 15,5 % (−39 %),
  Quality + Momentum 14,6 % (−34 %), Quality 13,0 % (−32 %), Value 11,2 % (−38 %), alle Faktoren 11,0 % (−36 %), Value + Momentum
  9,4 % (−44 %), ruhige Aktien 8,2 % (−36 %), Wachstum 6,2 % (−57 %). Kleinstes p: Momentum 0,068.
- **Lesart:** Kursstärke ist der einzige Baustein, der über Auswahl, Bestenliste und feste Regeln wiederkehrt; der Vorsprung ist groß, aber
  schwankt stark und ist nicht gesichert. Noch mehr Varianten auf denselben Jahren würden die Bestenliste verbessern, nicht den Beleg.
- **Seite:** `/portfolios/rueckblick/` zeigt die neun Kurven; Export `scripts/portfolios/rueckblick-export.mjs`. Ohne Owner-Freigabe
  (`state: PUBLISHED`) bleibt sie zu, das Datenartefakt wird bis dahin nicht committet.

## 4af. Stufe 20: Strategie-Katalog und Breitsuche in vier Aktienwelten, ETF-Rotation (01.01.2027, vor dem Lauf festgelegt)

Anlass (Owner 01.01.2027): mehr Strategien, auch innerhalb von S&P 500 und Nasdaq, quer über unsere Themen, alles Rechenbare rechnen.

- **Vier Welten:** 1.000 größte US-Firmen; S&P 500 und Nasdaq-100 mit den **damaligen** Mitgliedern aus den SEC-Bestandsmeldungen von
  SPY und QQQ (INDEXPOP 1.2.0, letzter Bestand vor dem Stichtag, höchstens 430 Tage alt); Nebenwerte (Rang 1.001 bis 2.500).
  Maßstab SPY, beim Nasdaq-100 QQQ, bei Nebenwerten IWM; SPY steht immer daneben.
- **Kontrolle der Daten:** alle Mitglieder nach Börsenwert gegen SPY und QQQ, alle gleich gewichtet gegen RSP. Die Abweichung zeigt, wie
  viel fehlende ausgeschiedene Titel das Ergebnis schönen.
- **Teil A, Katalog** (`strategien.mjs`, `merkmale-strategien`): 79 benannte Strategien aus 11 Familien (Kursstärke, Branchen, Umkehr,
  Qualität, Bewertung, Wachstum, Ausschüttung, Risiko, Ereignis, Mischung, Größe) × 4 Welten × 2 Depotgrößen (20/50, Nasdaq 10/20) =
  632 Depots. Monatlich ab 12/2010, nächste Eröffnung, Gewichte laufen mit, Kosten auf jede Änderung. Die kleinere Größe zusätzlich
  mit Umschichtung 5, 10 und 15 Sitzungen später. Alle Ergebnisse werden berichtet, keines entfällt.
- **Urteil Katalog:** p je Depot gegen den eigenen Maßstab und p korrigiert um alle 632 Versuche (Maximum studentisiert, Block-Bootstrap,
  1.999 Ziehungen). Bestanden nur bei korrigiertem p < 0,05. Dazu zehn Auswahlregeln nur aus Vorjahren (bestes, 3, 10 beste; alle
  Jahre, 3 Jahre, 1 Jahr; je Welt) ab 2016 und sechs feste Mischungen.
- **Teil B, Breitsuche** (`merkmale-welten`): 1 bis 4 aus 57 Merkmalen (425.923 Auswahlen) × 4 Titelzahlen × 3 Gewichte × Puffer ×
  Marktphase je Welt, zusammen 81.777.216 Depots. Neu sind 30 Merkmale: Trendgüte, Marktabhängigkeit, Saison, Branchenstärke,
  Kapitalrendite, EV/EBIT, Margen, Gewinnwachstum, Ausschüttung, Dividendenreihe, Schulden, Piotroski, Forschung, Gewinnüberraschung,
  Kursreaktion auf Zahlen, Käufe des Managements und andere. Urteil wie Stufe 19 (W1 bis W4, p < 0,0125; Zufallstest).
- **Teil C, ETFs** (`rotation.mjs`, lokal): 439 Varianten ab 1993 bis 2006 je nach ETF: Rotation über Branchen, Länder, Stile und
  Anlageklassen, Trendfilter, feste Mischungen, Hebel auf SPY und QQQ, dazu echte Strategie-ETFs als Gegencheck.
- **Grenzen:** Ausgeschiedene Titel fehlen vor 2019 teilweise (S&P 500 rund 34 % der Mitglieder 2010, 3 % 2025). Branche ist die heutige
  SIC-Gruppe. Nasdaq-Bestand bis 2019 nur einmal im Jahr. Jahre ab 2011 sind mehrfach angesehen; auch ein Bestehen ist nur ein Kandidat.
- **Nicht rechenbar mangels Historie:** Analystenschätzungen, Nachrichten, Leerverkäufe, Geldfluss. Elliott, Chartmuster und die
  Supertrader-Methoden sind in Stufe 1 bis 17 und in den eigenen Produktprotokollen geprüft und hier nicht wiederholt.

**Berichtigung Börsenwert (01.01.2027, nach dem ersten vollen Katalog-Lauf 53158292193).** Die eingebaute Kontrolle fiel durch: alle
1.000 größten Titel nach Börsenwert gewichtet ergaben 0,8 % p. a. statt rund 14 % (S&P-500-Mitglieder 8,7 %; Nasdaq-100 19,4 gegen QQQ
19,0 %, bestanden). Ursachen: tausendfach falsch gemeldete Aktienzahlen (PKG scheinbar 20 Billionen $) und Auslandsfirmen, deren
Meldung Stammaktien zählt, während der Kurs für Hinterlegungsscheine gilt (LTM, BSAC, BCH, TSM). Der Lauf wird verworfen, seine Zahlen werden nicht verwendet.
Neue Regel in `boersenwert.mjs`, festgelegt vor dem neuen Lauf und ohne Blick auf Depotrenditen: (1) Firmen, die nur jährlich melden
(20-F/40-F), zählen nicht zu den US-Firmen; Indexmitglieder bleiben. (2) Aktienzahl gegen Gewinn ÷ Gewinn je Aktie, sonst gegen das
Vorjahr: nahe 10^±3, ±6, ±9 berichtigt, sonst über Faktor 30 kein Wert. (3) Tagesumsatz unter 0,02 % des Börsenwerts ab 2 Mrd. $: kein
Wert. (4) Indexmitglieder mit mehr als vierfacher Abweichung vom Indexgewicht: Größe aus dem Gewicht. Das S&P-500-Gewicht geht vor,
weil das Nasdaq-Gewicht gedeckelt ist; zwei Aktienlinien einer Firma zählen zusammen. **Abnahme:** nach Börsenwert
gewichtet höchstens 2 Pp Abstand zu SPY und QQQ in den drei großen Welten, sonst gilt der Lauf nicht. Die Stufen 18 und 19 rechnen noch
mit dem ungeprüften Börsenwert; ihre Zahlen gelten bis zum Vergleich mit dem neuen Lauf unter diesem Vorbehalt.

**Ergebnis Teil A, Katalog (Lauf 53167444470, 31.12.2010 bis 02.10.2026, 79 Strategien × 4 Welten × 2 Größen = 632 Depots).**
Abnahme bestanden: nach Börsenwert gewichtet 14,0 % (1.000 größte) und 14,3 % (S&P 500) gegen SPY 14,1 %, 19,9 % (Nasdaq-100) gegen QQQ 19,0 %.

- **Keines der 632 Depots ist nach Korrektur gegen Zufall gesichert** (kleinstes korrigiertes p 0,89; einzeln unter 0,05 nur 1 von 632, zu
  erwarten wären rund 30 bei reinem Zufall und gleicher mittlerer Rendite).
- **1.000 größte US-Firmen, 20 Titel:** 28 von 79 vor SPY. Momentum 20,7 % (vier Umschichtungstage 20,7/21,2/17,6/15,8 %, größter Verlust
  −41 %, gekappt 10,0 %, Jahre vorn 8 von 16), Forschungsausgaben je Börsenwert 20,2 % (Tage 19,7 bis 20,6 %, −34 %, gekappt 16,9 %, 11 von 16;
  p 0,026 einzeln, 0,89 korrigiert), Momentum + Bruttogewinn + Rückkäufe 17,6 % (12 von 16).
- **S&P 500, 20 Titel:** 28 von 79 vor SPY. Forschung 19,0 %, Momentum 9 Monate 18,0 %, Momentum 16,5 %, steigende Margen 16,5 % (13 von 16 Jahren).
- **Nasdaq-100, 10 Titel:** 20 von 79 vor QQQ. Momentum 26,3 % (21,8 bis 26,3 %, −43 %, gekappt 21,1 %; QQQ 19,0 %), gleichmäßiger Trend 25,2 %.
- **Nebenwerte, 20 Titel:** 27 von 79 vor IWM (9,9 %); Momentum rund −1 %.
- **Auswahl nur aus Vorjahren ab 2016:** drei bisherige Sieger 13,1 % (1.000 größte) und 15,3 % (S&P 500) gegen SPY 14,9 %; 19,9 % (Nasdaq-100) gegen
  QQQ 20,1 %. Über alle Welten ebenfalls 19,9 %: Die Auswahl landet im Nasdaq-100 und schlägt dort den Index nicht.
- **Berichtigung Stufe 18/19:** Momentum mit 20 Titeln sinkt mit geprüftem Börsenwert von 23,2 auf 20,7 %, je Umschichtungstag 15,8 bis 21,2 %.
- **Lücken:** Von den S&P-500-Mitgliedern haben 2010 nur 365 von 500 Kurse, ab 2019 mindestens 466; Nasdaq-100 2010 66 von 100, ab 2018 mindestens 93. Fehlende sind
  überwiegend später verschwundene Firmen, die Werte sind in den frühen Jahren deshalb eher zu hoch (gleich gewichtet 12,3 gegen RSP 11,7 %).

**Ergebnis Teil B, Breitsuche (Lauf 53172807434, 81.777.216 Depots über 190 Monate): nichts besteht.**

| Welt (Maßstab) | Median | vor Maßstab | bestes Depot | W1 | W2 | W3 | W4 | Maßstab ab 2016 | Zufallstest p |
|---|---|---|---|---|---|---|---|---|---|
| 1.000 größte (SPY 14,1 %) | 10,3 % | 15,6 % | 47,3 % | 21,8 % | 24,6 % | 20,4 % | 16,2 % | 14,9 % | 0,51 / 0,38 |
| S&P 500 (SPY 14,1 %) | 10,7 % | 17,2 % | 33,5 % | 11,1 % | 15,5 % | 15,7 % | 15,1 % | 14,9 % | 0,45 / 0,52 |
| Nasdaq-100 (QQQ 19,0 %) | 13,5 % | 12,1 % | 47,4 % | 13,3 % | 24,0 % | 23,9 % | 21,7 % | 20,1 % | 0,54 / 0,61 |
| Nebenwerte (IWM 9,9 %) | 6,7 % | 21,3 % | 45,2 % | 5,5 % | 6,8 % | 9,7 % | 10,2 % | 10,2 % | 0,80 / 0,67 |

- **Maßgeblich W1 bis W4** (nur aus Vorjahren gewählt, 2016 bis 10/2026): keines der 16 Ergebnisse erreicht p < 0,0125. Am nächsten kommt W2 in den
  1.000 größten: Mischung der 100 bis dahin besten Depots, 24,6 % gegen 14,9 %, größter Verlust −26 gegen −24 % auf Monatsbasis, p 0,067 vor
  Korrektur für 16 Versuche. Kandidat für einen Vorwärtstest, kein Nachweis.
- **Der Beste ist Zufall:** Unter zufälligen Vorzeichen entsteht ein mindestens so gutes bestes Depot in 45 bis 80 % der Ziehungen.
- **Beständigkeit:** Die Besten bis 2018 (Median 24 bis 33 % p. a.) lagen danach zu 45 % (1.000 größte), 42 % (S&P 500), 56 % (Nasdaq-100) und 25 %
  (Nebenwerte) vor ihrem Maßstab.

**Ergebnis Teil C, ETFs (01.01.2027, bis 02.10.2026, 439 Varianten): keine belastbare Regel.**

- **Rotation:** Branchen 10 von 61 Varianten vor SPY, feine Branchen 10 von 61, Länder 14 von 61, Stile 9 von 61, Anlageklassen 2 von 61,
  Aktien und Anleihen 0 von 61, Nasdaq/S&P/Gold/Anleihen 3 von 46. Mittlerer Abstand je Gruppe −1,5 bis −3,8 Pp im Jahr.
- **Zufallstest** über 420 Varianten ab 12/2006: p 0,97 studentisiert. Nur aus Vorjahren gewählt ab 2012 (SPY 15,1 %): bestes aller
  Vorjahre 6,3 %, 10 beste 7,4 %, bestes der letzten 3 Jahre 12,1 %, 10 beste davon 9,9 %.
- **Trendfilter** senken Verluste (SPY seit 1993 −25 statt −55 %) und kosten Rendite (9,1 statt 10,9 %). Dual Momentum seit 2003 8,0 % (SPY 11,3 %).
- **Hebel:** Nasdaq-100 dreifach ab 2010 36,7 % p. a., ab 12/1999 −3,3 % p. a. mit praktisch vollem Verlust zwischendurch; dreifach mit
  Trendfilter 12,3 % (−88 %). S&P 500 doppelt seit 1995 13,6 % (−88 %), ohne Hebel 10,6 % (−55 %). Der Nachbau trifft die echten Fonds
  SSO, UPRO, QLD und TQQQ auf höchstens 1 Pp im Jahr. Geldmarktsatz vor 07/2000 mit 4 % angenommen.
- **Echte Strategie-ETFs:** vor SPY seit Auflage nur MTUM (15,8 gegen 14,6 %) und SPMO (18,9 gegen 14,8 %), QQQ (10,7 gegen 8,6 %);
  Quality, Value, ruhige Aktien, Cash-Kühe, Rückkäufe, Dividenden und PDP lagen dahinter. Auch am echten Geld trägt nur Kursstärke, mit rund
  1 bis 4 Pp, nicht mit 9 Pp.
- Die ETF-Listen sind heute gewählt, geschlossene Fonds fehlen.

## 4ag. Musterdepot „Momentum“ im Vorwärtslauf, intern (registriert 01.01.2027, zählt ab Stichtag 31.12.2026)

Anlass (Owner 01.01.2027: „Ja“ zum Bau des Momentum-Depots, intern). `momentum-depot.mjs`, Modus `merkmale-momentumdepot`.

- **Regel (fest):** 20 Titel mit der höchsten Kursrendite von vor 12 bis vor 1 Monat unter den 1.000 größten US-Firmen, gleich gewichtet,
  Stichtag letzter Monatsschluss, Handel zur nächsten Eröffnung, nach Kosten, Vergleich S&P 500. Erster Monat: Januar 2027.
- **Stumm daneben** laufen alle 79 Katalog-Strategien in allen vier Welten (316 Listen), damit später niemand nachträglich den Sieger
  aussucht. Eine Gesamtprüfsumme hält alle Listen je Stichtag fest.
- Aktienlisten und Renditen stehen nur im Artefakt des Laufs, nicht im Repository. Eine Regeländerung ist ein neues Depot.

| Stichtag | Lauf | Titel | Prüfsumme Momentum | Gesamtprüfsumme (316 Listen) |
|---|---|---|---|---|
| 2026-12-31 | 53149095861 | 20 | `c77567c3cbcbb2a9c54792a65a24abe288955c2d1559b1403dcb6bbbb9e93c6f` | `1177462da679f53af4e6f6fdfee9343799c7d7a79e0a8898e2b5fbbd6201de70` |
| 2026-12-31, abgelöst durch den nächsten | 53167490639 | 20 | `d9f2b23f1166d4d2fba3696879d90c1ee1d0fb9f277b76f8006ef2197009af8c` | `7d2677313186ddd9730bcbcf8bcd2e181f9898cf9ad2fbb00f19c05c192b8244` |
| 2026-12-31, maßgeblich | 53267985405 | 20 | `d9f2b23f1166d4d2fba3696879d90c1ee1d0fb9f277b76f8006ef2197009af8c` | `3fce038d60431a871f8881302fa4f7464f09010556f83f03deecdf407d05eb3b` |

Am ersten Stichtag sind die 16 Insider-Listen (vier Strategien in vier Welten) leer: Die SEC-Datensätze 2026q2 bis 2026q4 waren unter der
bekannten Adresse nicht abrufbar (HTTP 404), der Sechs-Monats-Zeitraum ist dadurch nicht gedeckt. 300 Listen sind gefüllt.
Ursache: Die SEC legt die Dateien ab 2026q2 in einem anderen Ordner ab. Adresse am 01.01.2027 berichtigt, der Stichtag wird vor der
ersten Eröffnung (04.01.2027) neu gerechnet; beide Prüfsummen bleiben stehen.
Derselbe Neulauf nutzt den geprüften Börsenwert (§4af, Berichtigung). Die Liste der US-Firmen ändert sich dadurch, die Momentum-Liste kann
sich ändern; maßgeblich ist die Liste des Neulaufs, sofern sie vor der ersten Eröffnung steht.
Neulauf fertig am 01.01.2027 vor der ersten Eröffnung: drei Auslandsfirmen ersetzt, sonst unverändert; die Insider-Listen sind gefüllt.

**Bestand je Strategie (02.01.2027, Owner: alle Strategien mit heutigen Aktien zeigen).** Die Seite „Rückblick“ zeigt jetzt für jede der 316 Kombinationen
den laufenden Bestand und ab Ende Januar die Rendite seit 31.12.2026, dazu 32 ETF-Regeln (fünfte Welt, feste Auswahlregel in `rotation.mjs`, nicht die
im Nachhinein besten). Berichtigt vor der ersten Eröffnung: Der Bestand folgt jetzt derselben Rechnung wie der Rückblick (`heldAt`); vorher hätte die Liste bei
Regeln mit Umschichtung alle 3, 6 oder 12 Monate jeden Monat gewechselt, und bei „Momentum nur im Aufwärtsmarkt“ fehlte der Geldmarkt-Fall. Neuer
Stand in der Tabelle oben (Lauf 53267985405, fertig am 02.01.2027 vor der ersten Eröffnung). Die Momentum-Liste ist unverändert, aber 141 andere Listen
wechselten meist einen Titel: Im Lauf vom 01.01. fehlten rund ein Dutzend größere Firmen (darunter SBUX, MDLZ, MPWR, HST) in allen Listen, im neuen sind sie da. Der
Lauf zählt deshalb jetzt je Welt den Umfang und alle Titel ohne Kurs am Stichtag (`umfang`, `abdeckung`); der Kontrolllauf 53271688358 (02.01.2027)
bestätigt den Stand: alle 316 Listen gleich, 490 S&P-500- und 97 Nasdaq-100-Titel, 5.172 Titel mit Kurs, 14 ohne Kurs am Stichtag.


## 5. Ausführung und Veröffentlichung

- Umsetzung: `scripts/research/backtest2/` (Markt, Signale, Depotführung, Suche, Lauf mit Workern). Workflow `research.yml`, Teil
  `portfolio`, Modus `backtest2-smoke` (400 Titel, kleines Gitter, nur Funktionsprobe) und `backtest2` (voller Lauf).
- **Stufe 1** (dieser Stand): Signalquellen nur aus Kursen: Marktführer (relative Stärke), Trendvorlage nach Minervini in
  veröffentlichter Lesart, Ausbruch 20 und 55 Tage (Turtle-Einstieg auf Schlussbasis), Trendvorlage mit 55-Tage-Ausbruch.
  **Stufe 2** (Owner 22.11.2026, „den Spieß umdrehen“; eigener PR, eingefrorener Datenstand, eine Woche): zuerst eine
  **Merkmals-Studie** auf unseren Daten (Point-in-Time, delistete Titel, liquide Top 1.000): je Merkmal monatlich das beste Fünftel
  gegen das Universum und gegen SPY, getrennt 2008–2016 und 2017–Ende, mit Kosten. Merkmale: die 11 Bestandteile der Quant-Profile
  und neu Rule of 40 (Umsatzwachstum + FCF-Marge), Bruttogewinn je Bilanzsumme, Eigenkapitalrendite, Bilanzwachstum, Accruals,
  Nettoemission/Rückkäufe, Abstand zum 52-Wochen-Hoch, Lage zur 200-Tage-Linie, kurzfristige Umkehr, „S&P-ähnlich“ (groß und
  profitabel). Vorrang nach dem Merkmals-Atlas 1963–heute ([../longrun/MERKMALE.md](../longrun/MERKMALE.md)). Danach die
  Merkmale, die in beiden Hälften halten, als Signalquellen im Gitter dieser Suche, dazu die zertifizierten Supertrader-Module.
- Vorher: Gegentests der Depotführung auf künstlichen Kursen mit bekanntem Ergebnis (`scripts/research/backtest2/backtest2.test.mjs`:
  Kauf zur Folgeeröffnung, Kosten, Stopp-Kurs, Insolvenz, Filter, Positionszahl, Universum, Walk-forward sieht nur Lernjahre).
- Läufe über GitHub Actions auf dem eingefrorenen Snapshot (R2); Ergebnisse zuerst versiegelt an den Owner.
- Öffentliche Renditezahlen nur nach Owner-Freigabe und Abstimmung mit der Rechtsberatung; Rechte an abgeleiteten Kennzahlen (Tiingo) vorher klären.
