# Weltprobe: Hält ein Faktor-Depot über Jahrzehnte und auf fremden Märkten?

**Forschung, nicht zertifiziert.** Festgelegt am 22.12.2026 vor dem ersten Lauf. Rechenkern `scripts/research/weltprobe/engine.mjs`, Lauf `run.mjs`.

## 1. Anlass und Frage

Owner 22.12.2026: Gibt es eine Methode, die über 30 bis 40 Jahre belegbar vor dem S&P 500 lag, möglichst mit 20 % p. a.?

Die bisherigen Stufen ([Backtest 2.0](../backtest2/PROTOKOLL.md)) prüfen 2010 bis 2026. Ein Depot, dessen Abstand zum Index um 12 % im Jahr schwankt,
braucht bei 3 Prozentpunkten echtem Vorsprung rund (2 × 12 / 3)² = 64 Jahre für einen t-Wert von 2. In 13 bis 17 Jahren war ein Nachweis also
kaum möglich, auch wenn der Vorsprung echt ist. Neu sind deshalb nicht weitere Regeln, sondern mehr Zeit und mehr Märkte.

## 2. Daten

Kenneth R. French Data Library: USA (CRSP) ab 1926 bzw. 07/1963, Europa, Japan, Asien-Pazifik ohne Japan ab 1990, Schwellenländer ab etwa 1990. Mit Pleiten und
Delistings. Alle Renditen in USD, Vergleich ist der wertgewichtete Gesamtmarkt derselben Region mit Dividenden (nicht der S&P 500 selbst).

## 3. Lernen und Prüfen

- **Lernen:** nur USA 07/1963 bis 12/1993. Das Programm schneidet spätere Daten ab und lädt keine andere Region.
- **Prüfen, einmalig nach dem Einfrieren von `auswahl.json`:** USA 01/1994 bis Ende; Europa, Japan, Asien-Pazifik ganzer Zeitraum. Schwellenländer werden
  berichtet (nur 2×3-Raster) und zählen nicht im Urteil.
- **Vorwissen, offen:** Die US-Ergebnisse einzelner Faktoren nach 1993 stehen schon in [longrun](../longrun/MERKMALE.md); US 1994 ff. ist also nicht blind. Die
  Faktoren selbst sind aus der Literatur bekannt. Die drei Regionen außerhalb der USA wurden in diesem Projekt nie gerechnet; sie sind die eigentliche Prüfung.

## 4. Bausteine, Kosten

- Bausteine: bestes Fünftel nach Momentum 12-2, Buchwert/Kurs, operativer Profitabilität, geringem Bilanzwachstum; nur USA zusätzlich Rückkäufe (Nettoemission < 0).
- Größenbänder: Fünftel 5, 4–5 oder 3–5 (keine Kleinstwerte). Je Band und Baustein gleich gewichtet, darin wertgewichtet.
- Umschlag je Monat (Käufe plus Verkäufe): Momentum 65 % (gemessen in Backtest 2.0 §4r: 53 bis 74 %); Bewertung 5 %, Profitabilität 4 %, Bilanzwachstum 12 %,
  Rückkäufe 10 % (jährliche Neubildung, Annahme); Mischung zusätzlich 2 %.
- Kosten je Seite, maßgeblich „historisch“: USA 100 bp bis 04/1975, 50 bp bis 1999, danach 20 bp; Regionen 50 bp bis 1999, danach 30 bp; Schwellenländer 60 bp.
  Zusatz „heute“: 20/30/60 bp durchgehend. Keine Steuern.

## 5. Auswahl (nur Lernjahre)

- **Kern:** 45 Depots (15 Kombinationen × 3 Bänder). Gewählt wird das höchste Minimum der Information Ratio aus 1963–1978 und 1979–1993.
- **Quote:** Trendstand = Anteil der Durchschnitte 6, 8, 10, 12 Monate, über denen der Markt der Region am Vormonatsende liegt. Aktienquote zwischen lo ∈ {0; 0,5; 1} und
  hi ∈ {1; 1,25; 1,5; 1,75; 2}. Kredit kostet Geldmarkt + 1,5 % p. a. Gewählt wird die höchste Rendite, deren größter Verlust nicht schlechter ist als der des Marktes.
- **Eigene Formel (ohne Auswahl):** Momentum + Profitabilität + Rückkäufe, Band 4–5: die Langfrist-Entsprechung des stärksten eigenen Kandidaten R25.

## 6. Urteil

Fünf Zellen, Holm über genau diese fünf: Kern USA ab 1994, Quote USA ab 1994, eigene Formel USA ab 1994, Kern international und Quote international (Mittel der drei
Regionen je Monat). Maß ist die monatliche Log-Differenz zum Markt; p einseitig, der größere Wert aus Newey-West (Lag 6) und Block-Bootstrap (12 Monate, 4.999
Wiederholungen); international Block-Bootstrap.

- **belegt:** Holm-p ≤ 0,05 in der US-Zelle und in der internationalen Zelle und Vorsprung in mindestens 2 von 3 Regionen.
- **teilweise belegt:** nur eine der beiden Zellen. Sonst **nicht belegt.**
- Die eigene Formel hat nur eine US-Zelle: Holm-p ≤ 0,05 heißt „belegt für die USA“.
- Für die Quote wird immer der Markt mit derselben Quote danebengestellt. So ist sichtbar, welcher Teil der Rendite nur aus dem Kredit kommt.
- Berichtet wird alles, auch schlechte Regionen. Nach dem Prüflauf wird die Auswahl nicht geändert; jede weitere Rechnung heißt „nach Einsicht“.

## 7. Ergebnis Teil 1 (22.12.2026, einmaliger Prüflauf)

**Urteil: nicht belegt.** Gewählt aus 1963–1993: günstig nach Buchwert + profitabel, Band 3–5, Quote fest 100 % (die Lernregel wählte keinen Kredit; Kern und Quote sind
deshalb dasselbe Depot). Kosten „historisch“, Rendite p. a. gegen den Markt der Region:

| Region | ab | Kern | Markt | Vorsprung | 10-Jahres-Fenster vorn | t |
|---|---|---|---|---|---|---|
| USA (Prüfjahre) | 1994 | 12,2 % | 10,9 % | +1,3 Pp | 65 % | 0,77 |
| Europa | 1990 | 9,3 % | 7,6 % | +1,7 Pp | 95 % | 2,22 |
| Japan | 1990 | 4,1 % | 3,2 % | +0,9 Pp | 80 % | 0,92 |
| Asien-Pazifik ohne Japan | 1990 | 9,4 % | 8,5 % | +0,9 Pp | 76 % | 1,02 |
| Schwellenländer (ohne Urteil) | 1991 | 9,9 % | 8,3 % | +1,6 Pp | 67 % | 2,99 |

- International zusammen +1,1 % p. a., p 0,066, nach Holm 0,27. USA ab 1994 p 0,23, nach Holm 0,50. Der größte Verlust ist überall etwa so groß wie beim Markt (−52 bis −64 %).
- Eigene Formel (Momentum + Profitabilität + Rückkäufe), USA ab 1994: 11,8 % gegen 10,9 %, p 0,17, nach Holm 0,50. Seit 1963 mit damaligen Kosten 12,0 % gegen 10,8 %, mit heutigen
  Kosten 13,0 %. Der gesamte Zeitraum enthält Jahre vor der Veröffentlichung der Faktoren und ist kein Beleg.
- Lesart: Der Vorsprung hat in fünf von fünf Regionen das richtige Vorzeichen, ist aber klein. Aktienauswahl nach bekannten Faktoren liefert 1 bis 2 Punkte im Jahr, keine 20 %.

## 8. Teil 2: Wie viel investieren, und wann? (22.12.2026, vor dem ersten Lauf festgelegt)

Anlass: Der zweite Hebel neben der Auswahl ist die Aktienquote. Code `scripts/research/weltprobe/timing.mjs`, Tagesdaten derselben Quelle.

- **Quote je Tag:** k × (lo + (1 − lo) × Trend) × Schwankung^a + m × Monatswechsel, höchstens 200 %, Handel erst ab 10 Punkten Abweichung.
  Trend = Anteil der Durchschnitte 100/150/200/250 Tage, über denen der Markt schließt. Schwankung = eigenes Mittel (höchstens 10 Jahre) geteilt durch die aktuelle Schwankung (21/63 Tage), höchstens 4.
  Monatswechsel = letzter und erste drei Handelstage. Entscheidung zum Schluss, Handel zum Schluss des Folgetags.
- **Kosten:** 5 bp je gehandelter Quote, Kredit Geldmarkt + 1,5 % p. a.; Kern wie §4.
- **Raster:** a ∈ {0; 1}, lo ∈ {0; 0,5; 1}, k ∈ {1; 1,5}, m ∈ {0; 0,5; 1}: 35 Regeln ohne den reinen Markt.
- **Lernen:** nur USA 1926–1993. Zugelassen, wenn der größte Verlust in 1926–1959 und in 1960–1993 nicht schlechter ist als beim Markt; gewählt das höchste Minimum des Vorsprungs beider Hälften.
- **Prüfen, einmalig nach dem Einfrieren von `auswahl-quote.json`:** USA ab 1994 und Mittel aus Europa, Japan, Asien-Pazifik ab 1990. Vier Zellen (Quote auf den Markt, Quote auf den Kern;
  jeweils USA und international), Holm über vier, Block-Bootstrap auf Monatswerten. Urteil je Paar wie §6.
- **Pflichtvergleich:** dieselbe durchschnittliche Quote ohne Zeitwahl. Nur was darüber liegt, ist Können und nicht Kredit.

## 9. Ergebnis Teil 2 (22.12.2026, einmaliger Prüflauf)

**Urteil: nicht belegt.** Eingefrorene Regel: Quote = 1,5 × Trend, am Monatswechsel plus 1, höchstens 200 %. Ein erster Aufruf brach nach der Region USA ab, weil die Quelle die
Spalte außerhalb der USA „BO“ statt „OP“ nennt; angeglichen wurde nur der Spaltenname, die Regel blieb gleich.

| Region | ab | Quote auf Markt | Quote auf Kern | Markt | max. Verlust: Quote auf Kern / Markt |
|---|---|---|---|---|---|
| *USA Lernjahre 1927–1959* | | *21,5 %* | – | *9,2 %* | *−52,5 % (Quote auf Markt) / −84,1 %* |
| *USA Lernjahre 1960–1993* | | *16,2 %* | – | *10,4 %* | *−32,4 % (Quote auf Markt) / −48,2 %* |
| USA (Prüfjahre) | 1994 | 12,4 % | 13,5 % | 10,9 % | −43,2 / −54,6 % |
| Europa | 1991 | 9,8 % | 13,1 % | 8,2 % | −49,8 / −62,1 % |
| Japan | 1991 | 3,7 % | 5,2 % | 3,7 % | −65,7 / −59,8 % |
| Asien-Pazifik ohne Japan | 1991 | 13,6 % | 17,6 % | 8,7 % | −40,8 / −62,5 % |

- p roh / Holm: Quote USA 0,21 / 0,57; Quote international 0,19 / 0,57; Quote auf Kern USA 0,21 / 0,57; Quote auf Kern international 0,03 / 0,12.
- Pflichtvergleich USA: dieselbe mittlere Quote (120 %) ohne Zeitwahl brachte 11,8 %. Die Zeitwahl selbst trug nur 0,6 Pp.
- **Schwund:** Der Vorsprung der Quote fällt von 12,3 und 5,8 Pp in den Lernjahren auf 1,5 Pp danach.
- **Phasen:** Der Vorsprung stammt fast ganz aus 2000–2009 (Quote auf Kern, Log-Vorsprung p. a.: USA +11,0, Europa +17,3, Asien-Pazifik +19,1). 2010–2019 lag die Kombination in
  allen vier Regionen hinten (−0,3 bis −7,4); seit 2020 USA +0,7, Europa +2,5, Japan −7,2, Asien-Pazifik +0,9.
- Grenzen: Tageskurse wenig gehandelter Titel hinken nach; das begünstigt Trendregeln, vor allem vor 1990 und in Asien-Pazifik. Rund 24- bis 30-facher Handel der Quote im Jahr, nur mit
  Futures oder ETFs denkbar, keine Steuern. Bei 2 statt 5 bp Kosten USA 13,2 % (Quote auf Markt).
- Gegenprobe: Kern (USA, Europa, Japan) sowie Quote und Quote auf Kern (USA) in Python unabhängig nachgerechnet, gleiche Werte auf 0,1 Pp.

## 10. Zusatzrechnungen nach Einsicht (kein Urteil, `zusatz.mjs`)

- **Preis von 20 % p. a.:** Kern mit festem Hebel, USA 1963 bis 10/2026, Kosten „heute“: ohne 13,4 % (max. Verlust −52 %), 1,5-fach 15,9 % (−69 %), 2-fach 17,5 % (−81 %), 2,5-fach 17,9 % (−89 %),
  3-fach 16,9 % (−94 %). In diesem Raster (bis 3-fach) werden 20 % nicht erreicht; ab etwa 2,5-fach sinkt die Rendite wieder.
- **Echte Faktor-ETFs gegen SPY** (Gesamtrendite nach Fondskosten, seit Auflage bis 02.10.2026): von zehn US-Momentum-Fonds lagen sechs vorn. SPMO +4,5 Pp, MTUM +1,4, JMOM +1,2, XMMO +1,0,
  FDMO und VFMO +0,1; PDP −1,3, XSMO −2,1, QMOM −3,1, DWAS −3,4. Qualität: JQUA 0,0, QUAL −0,3, SPHQ −1,2. Nur Fonds, die es in unserem Bestand noch gibt.
- **TraderFox-Bild** (Beitrag vom 22.12.2026, 20 Aktien, etwa 2010 bis 12/2026, abgelesen): Momentum 23,2 % p. a., Quality 14,6 %, dortige Benchmark 18,2 %. SPY lag 01/2010 bis 10/2026 bei 14,1 %.
  Die Benchmark liegt also rund 4 Pp über dem S&P 500; Währung und Zusammensetzung sind im Bild nicht genannt. Momentum lief bis Ende 2022 etwa gleichauf mit der Benchmark,
  Quality liegt am Ende klar darunter. Ob ausgeschiedene Aktien enthalten sind, ist nicht erkennbar; in unserem Vergleich hob die Auswahl der heute größten 1.000 Titel jede Regel im Mittel um
  etwa 9 Pp ([Supertrader-Übergabe](../../SUPERTRADER_9_HANDOVER.md), TraderFox-Vergleich).

## 11. Schlussfolgerung

1. Keine hier geprüfte Fassung kommt in den US-Prüfjahren ab 1994 auf 20 % p. a., auch der Kern mit festem Kredit nicht. Über 20 % stehen nur in den Lernjahren 1927–1959. Das schließt andere
   Regeln oder Daten nicht aus, macht 20 bis 30 % über 30 bis 40 Jahre aber zu einer Behauptung, die einen sehr starken Beleg bräuchte. Wer solche Zahlen zeigt, sollte
   Ausgeschiedene, Kosten, Vergleichsindex und Prüfjahre offenlegen.
2. Realistisch sind 1 bis 3 Prozentpunkte im Jahr über dem Markt, mit Durststrecken von zehn Jahren und mehr. Das Vorzeichen des Kerns stimmt in fünf von fünf Regionen, der Nachweis fehlt.
3. Weitere Suche auf denselben Jahren erhöht nur die Zahl der Versuche. Neue Evidenz liefern die laufenden Vorwärtstests (Backtest 2.0 §4e, §4x).
4. Nichts davon ist nach außen freigegeben. Renditeaussagen brauchen Owner-Freigabe und rechtliche Abnahme; für die Nutzung der French-Daten in Werbung sind die Rechte vorher zu klären.
