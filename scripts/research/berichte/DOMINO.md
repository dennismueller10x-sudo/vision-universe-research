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
