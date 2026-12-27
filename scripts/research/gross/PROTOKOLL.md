# Große Suche: Was in Berichten und Zahlen kündigt starke Aktien an?

**Forschung, nicht zertifiziert.** Festgelegt am 27.12.2026, vor dem ersten Lauf auf Renditen. Kein Einfluss auf Scores oder Seiten.
Anlass (Owner): „Aktien folgen früher oder später den Geschäftszahlen“; Nvidia, Tesla und Palantir stiegen, nachdem sich in den Berichten etwas gedreht hatte. Alle Verknüpfungen prüfen, auch mit Kurs, Quant und Supertrader.

- **Tafel** (`tafel.mjs`): je Monatsultimo ab 2010 die 2.000 meistgehandelten Titel ab 5 $, verschwundene Firmen enthalten. Merkmale: 32 Kurs-, Bilanz- und Quant-Signale (Backtest 2.0), 38 Veränderungen in den Quartalszahlen (`quartale.py`: Beschleunigung, Margen, Gewinnwende, Auftragsbestand, Überraschung), 8 Textmesswerte, eigene Kursmerkmale (Reaktion auf die Meldung, „Geschäft läuft der Aktie voraus“), 9 Trader-Muster, Marktlage; Großkunden-Signale, sobald ihr Abruf fertig ist.
- **Nur Bekanntes:** Zahlen und Texte erst am Tag nach der Einreichung, je Zeitraum der zuerst eingereichte Wert; Kauf zur nächsten Eröffnung.
- **Suche** (`gitter.c`): Bedingungen je Merkmal oberstes/unterstes Fünftel, obere/untere Hälfte, Kennzeichen ja/nein; **alle** Kombinationen aus einer bis vier Bedingungen, auf den 1.000 meistgehandelten Titeln. Fünf Ziele: Vorsprung zum Durchschnitt nach 1, 3, 6, 12 Monaten; Trefferquote „mindestens verdreifacht in 24 Monaten“.
- **Lernen und Prüfen getrennt:** Lernen bis 2015, 2018, 2021; geprüft auf 2016–2018, 2019–2021, 2022–Ende. Renditen, die in die Prüfjahre hineinragen, sind beim Lernen gesperrt. Je Runde und Ziel zählen die 100 Regeln mit dem höchsten t-Wert, die sich höchstens zur Hälfte überschneiden; geprüft wird ihre **Mischung**, nach Kosten.
- **Gegenprobe Zufall:** dieselbe Suche mit vertauschten Renditen (Schatten). So ist zu sehen, wie gut die beste Regel allein durch die Zahl der Versuche aussieht.
- **Bestanden** nur, wenn alles gilt: Vorsprung der Mischung positiv, vorn in mindestens 60 % der Prüfjahre, Holm-korrigiertes p (Block-Bootstrap) unter 0,05, höchstens 10 % der Schatten gleich gut, und in jeder Runde lief mehr als die Hälfte der Einzelregeln vorn.
- **Lernende Modelle** (`ki.mjs`): lineare Gewichtung und Entscheidungsbäume, je Prüfjahr ab 2015 nur aus früher bekannten Ergebnissen; drei Merkmalssätze (alles, nur Berichte ohne jeden Kurs, nur Kurs und Muster), vier Haltedauern, bestes Zehntel, Fünftel und 25 Titel. Alle 108 Versuche zählen für die Holm-Korrektur.
- **Gewinner-Studie** (`gewinner.mjs`, beschreibend): Was traf zu, bevor sich Aktien verdoppelten oder verdreifachten, verglichen mit allen Aktien; getrennt bis 2017 und ab 2018.
- **Vorbehalt:** Die Prüfjahre enthalten bekannte Gewinner (Nvidia, Palantir). Ein bestandenes Ziel ist ein starker Hinweis und geht danach in den Vorwärtstest.

Ablauf: `research.yml`, Teil `portfolio`, Modus `merkmale-tafel` (Tafel privat in R2 `berichte/v1/tafel/`), dann Teil `berichte`, `phase=suche` (Runden × Schatten, danach Fazit; nur Artefakt mit Durchschnittswerten).
