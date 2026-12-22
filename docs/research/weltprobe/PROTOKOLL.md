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
