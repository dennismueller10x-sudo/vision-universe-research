# Backtest: Sagen Veränderungen im Geschäftsbericht etwas über die spätere Rendite?

**Forschung, nicht zertifiziert.** Festgelegt am 27.12.2026, vor dem ersten Lauf auf Renditen. Kein Einfluss auf Scores oder Seiten.

- **Daten:** alle 10-K und 10-K405 seit 2008 von data.sec.gov, heutige Titel und verschwundene Firmen des Registers v13 (`historie.mjs`). Je Bericht Messwerte gegen den Bericht des Vorjahrs (270 bis 460 Tage früher), ohne KI (`merkmale.mjs`): So kann kein Vorwissen eines Sprachmodells über den späteren Verlauf einfließen.
- **Universum:** je Monatsultimo ab 2010 die 1.000 meistgehandelten Titel ab 5 $ (wie Backtest 2.0, Stufe 2), davon die mit einem Vergleich, der vor dem Stichtag eingereicht und höchstens 456 Tage alt ist. Kauf zur nächsten Eröffnung, monatlich neu, Kosten wie Backtest 2.0, Endwerte verschwundener Titel eingerechnet.
- **Merkmale (Richtung vorab, 6 Versuche):** H1 wenig Textänderung im ganzen Bericht (Haupthypothese; Kosinus der Wortzahlen, gewichtet 1 + ln; Cohen/Malloy/Nguyen 2020, „Lazy Prices“); H2 wenig Änderung im Lagebericht; H3 wenig Änderung im Risikoteil; H4 wenige neue Risikosätze; H5 weniger belastende Wörter als im Vorjahr (eigene Liste); H6 Bericht wird nicht länger.
- **Maß:** bestes Fünftel nach Kosten gegen den Durchschnitt derselben Titel; dazu Abstand bestes gegen schlechtestes Fünftel.
- **Bestanden** nur, wenn alles gilt: vorn in 2010–2017 und 2018–Ende, vorn in mindestens 60 % der Jahre, Holm-korrigiertes p (Bootstrap, einseitig) unter 0,05.
- **Zusatz ohne Urteil:** (a) Z1: die Regel „Momentum + Bruttogewinn/Bilanz + Rückkäufe“ (bestes Fünftel) mit und ohne das schlechteste Fünftel nach H1; (b) Firmen mit Zweifel am Fortbestand oder wesentlicher Kontrollschwäche gegen die übrigen.
- **Grenzen:** Firmen, deren Hauptteil nur in Anlagen steht, und Firmen mit neuer SEC-Nummer nach Umbau fehlen zeitweise. Das Register verschwundener Firmen ist nicht vollständig.

Ablauf: `research.yml`, Teil `berichte`, `phase=historie` (Messwerte, privat in R2 `berichte/v1/historie/`), dann Teil `portfolio`, Modus `merkmale-berichte` (Auswertung `textstudie.mjs`, nur Artefakt).
