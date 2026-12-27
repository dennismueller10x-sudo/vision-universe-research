# Backtest: Laufen Zulieferer ihren Großkunden nach?

**Forschung, nicht zertifiziert.** Festgelegt am 27.12.2026, vor dem ersten Lauf auf Renditen. Kein Einfluss auf Scores oder Seiten.
Vorbild: Cohen/Frazzini 2008, „Economic Links and Predictable Returns“ (US-Aktien, 1980 bis 2004).

- **Kundennamen:** alle 10-K und 10-K405 seit 2008, heutige und verschwundene Firmen (`historie.mjs --art=kunden`, phase=kunden). Je Bericht Sätze und Tabellenzeilen mit Prozentzahl und Kundenbezug; Zuordnung zu börsennotierten Firmen über amtliche und frühere SEC-Namen (`kunden.mjs`), ohne KI. Es zählen genannte Kunden ab 10 Prozent Anteil.
- **Güte der Erkennung** (gegen das geprüfte Netz, nur aktuelle Berichte, ohne Blick auf Renditen): 47 von 65 bekannten Verbindungen gefunden; unter den zusätzlichen Treffern einzelne falsche. Fehler verwässern den Effekt, sie erzeugen keinen.
- **Universum:** je Monatsultimo ab 2010 die 2.000 meistgehandelten Titel ab 5 $, davon Zulieferer mit mindestens einem erkannten Großkunden mit Kurs. Bericht vor dem Stichtag eingereicht, höchstens 456 Tage alt.
- **Regeln (3 Versuche, Richtung vorab):** D1 (Haupthypothese) Rendite der Großkunden im letzten Monat, gleich gewichtet; D2 dasselbe über drei Monate; D3 Rendite der Großkunden minus Rendite des Zulieferers im letzten Monat.
- **Maß:** bestes Fünftel, Kauf zur nächsten Eröffnung, monatlich neu, nach Kosten, gegen den Durchschnitt aller Zulieferer; dazu bestes gegen schlechtestes Fünftel.
- **Bestanden** nur, wenn alles gilt: vorn in 2010–2017 und 2018–Ende, vorn in mindestens 60 % der Jahre, Holm-korrigiertes p (Bootstrap, einseitig) unter 0,05.
- **Zusatz ohne Urteil:** bestes minus schlechtestes Fünftel getrennt für große (Rang bis 1.000) und kleinere Titel, ohne Kosten.

Ablauf: `research.yml`, Teil `berichte`, `phase=kunden` (privat in R2 `berichte/v1/kunden/`), dann Teil `portfolio`, Modus `merkmale-domino` (`domino.mjs`, nur Artefakt).

## Ergebnis (Lauf 52181420660, 27.12.2026): nicht bestanden

60.920 Berichte, 7.454 Verbindungen, im Mittel 173 Zulieferer je Monat, Januar 2010 bis Oktober 2026 (202 Monate), nach Kosten.

| Regel | Rendite p. a. | gegen alle Zulieferer | 2010–2017 | 2018–Ende | Jahre vorn | Holm-p |
|---|---|---|---|---|---|---|
| D1 Großkunden stiegen im letzten Monat | 13,2 % | +1,7 Punkte | +2,0 | +1,5 | 9/17 | 0,51 |
| D2 Großkunden stiegen in drei Monaten | 12,8 % | +1,3 | +0,4 | +2,0 | 10/17 | 0,51 |
| D3 Großkunden besser als der Zulieferer | 9,5 % | −2,0 | −5,1 | +0,8 | 9/17 | 0,71 |

Der S&P 500 brachte im selben Zeitraum 14,0 % im Jahr. Die Richtung von D1 und D2 stimmt mit der Studie von 2008 überein, der Abstand ist nach Kosten zu klein und zu unstet. Bestes gegen schlechtestes Fünftel ohne Kosten bei großen Titeln 0,7 Punkte im Monat (beschreibend).
