# Backtest: Sagen Veränderungen im Geschäftsbericht etwas über die spätere Rendite?

**Forschung, nicht zertifiziert.** Festgelegt am 27.12.2026, vor dem ersten Lauf auf Renditen. Kein Einfluss auf Scores oder Seiten.

- **Daten:** alle 10-K und 10-K405 seit 2008 von data.sec.gov, heutige Titel und verschwundene Firmen des Registers v13 (`historie.mjs`). Je Bericht Messwerte gegen den Bericht des Vorjahrs (270 bis 460 Tage früher), ohne KI (`merkmale.mjs`): So kann kein Vorwissen eines Sprachmodells über den späteren Verlauf einfließen.
- **Universum:** je Monatsultimo ab 2010 die 1.000 meistgehandelten Titel ab 5 $ (wie Backtest 2.0, Stufe 2), davon die mit einem Vergleich, der vor dem Stichtag eingereicht und höchstens 456 Tage alt ist. Kauf zur nächsten Eröffnung, monatlich neu, Kosten wie Backtest 2.0, Endwerte verschwundener Titel eingerechnet.
- **Merkmale (Richtung vorab, 6 Versuche):** H1 wenig Textänderung im ganzen Bericht (Haupthypothese; Kosinus der Wortzahlen, gewichtet 1 + ln; Cohen/Malloy/Nguyen 2020, „Lazy Prices“); H2 wenig Änderung im Lagebericht; H3 wenig Änderung im Risikoteil; H4 wenige neue Risikosätze; H5 weniger belastende Wörter als im Vorjahr (eigene Liste); H6 Bericht wird nicht länger.
- **Maß:** bestes Fünftel nach Kosten gegen den Durchschnitt derselben Titel; dazu Abstand bestes gegen schlechtestes Fünftel.
- **Bestanden** nur, wenn alles gilt: vorn in 2010–2017 und 2018–Ende, vorn in mindestens 60 % der Jahre, Holm-korrigiertes p (Bootstrap, einseitig) unter 0,05.
- **Zusatz ohne Urteil:** (a) Z1: die Regel „Momentum + Bruttogewinn/Bilanz + Rückkäufe“ (bestes Fünftel) mit und ohne das schlechteste Fünftel nach H1; (b) Firmen mit Zweifel am Fortbestand oder wesentlicher Kontrollschwäche gegen die übrigen.
- **Grenzen:** Firmen, deren Hauptteil nur in Anlagen steht, und Firmen mit neuer SEC-Nummer nach Umbau fehlen zeitweise. Das Register verschwundener Firmen ist nicht vollständig.

## Ergebnis (27.12.2026, Lauf 52159652026)

**Kein Merkmal hat bestanden.** 6.754 Firmen mit Text, 202 Monate (Januar 2010 bis Oktober 2026), Abdeckung des Universums im Mittel 83 %. Datenstand `e7af56b4…`.

| Merkmal | Bestes Fünftel p. a. | Abstand zum Durchschnitt | 2010–2017 | ab 2018 | Jahre vorn | p | p (Holm) |
|---|---|---|---|---|---|---|---|
| H1 wenig Textänderung | 13,3 % | +0,4 | +1,0 | −0,2 | 13/17 | 0,35 | 1 |
| H2 Lagebericht | 13,3 % | +0,4 | +0,9 | +0,0 | 10/17 | 0,40 | 1 |
| H3 Risikoteil | 12,4 % | −0,6 | −0,1 | −1,0 | 6/17 | 0,80 | 1 |
| H4 neue Risikosätze | 11,9 % | −1,0 | +0,5 | −2,3 | 7/17 | 0,91 | 1 |
| H5 belastende Wörter | 12,7 % | −0,2 | −0,4 | +0,0 | 7/17 | 0,54 | 1 |
| H6 nicht länger | 13,2 % | +0,3 | +1,1 | −0,5 | 10/17 | 0,30 | 1 |

Abstände in Prozentpunkten pro Jahr, nach Kosten. S&P 500 (SPY) im selben Zeitraum: 14,0 % p. a.; kein Fünftel lag darüber.

- **Bestes gegen schlechtestes Fünftel:** H1 +2,0, H2 +1,7, H6 +1,4 Punkte p. a. Richtung wie in der Literatur, aber nicht vom Zufall zu trennen (p 0,14 bis 0,33).
- **Z1:** Der Filter nach H1 macht die Regel „Momentum + Bilanz + Rückkäufe“ nicht besser (−0,2 Punkte p. a.).
- **Warnzeichen (ohne Urteil):** Firmen mit Zweifel am Fortbestand 3,7 % p. a. gegen 13,2 % der übrigen, mit wesentlicher Kontrollschwäche 7,6 % gegen 13,4 %. Kleine Gruppen (im Mittel 37 und 20 Titel), in 11 von 17 Jahren hinten, statistisch nicht gesichert.

**Folge:** Textänderungen kommen nicht in Scores oder Strategien. Die Karten „Aus dem Geschäftsbericht“ sind Information, kein Signal. Keine Nachbesserung derselben Merkmale an denselben Daten; neue Fragen brauchen neue, vorab festgelegte Hypothesen.

Ablauf: `research.yml`, Teil `berichte`, `phase=historie` (Messwerte, privat in R2 `berichte/v1/historie/`), dann Teil `portfolio`, Modus `merkmale-berichte` (Auswertung `textstudie.mjs`, nur Artefakt).
