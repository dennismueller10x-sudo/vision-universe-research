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
- **These** (`these.mjs`, nachgetragen am 27.12.2026 vor dem ersten Lauf): „Aktien folgen früher oder später den Geschäftszahlen“ in drei Teilen. (A) Mit dem Wissen von morgen: Vorsprung nach dem Wachstum der **nächsten** 12 bzw. 24 Monate; nicht handelbar, zeigt nur, ob die These stimmt. (B) Mit dem Wissen von heute: Vorsprung nach dem zuletzt gemeldeten Wachstum und wie oft starkes Wachstum stark bleibt. (C) Vorhersage: künftiges Wachstum aus allen Merkmalen schätzen (nur früher bekannte Ergebnisse) und das beste Zehntel bzw. 25 Titel halten, nach Kosten. Nur C kann eine Methode sein; dort zählen sechs Versuche (drei Fragen, zwei Größen), Maßstab p × 6 < 0,05 und vorn vor und nach 2018.
- **Vorbehalt:** Die Prüfjahre enthalten bekannte Gewinner (Nvidia, Palantir). Ein bestandenes Ziel ist ein starker Hinweis und geht danach in den Vorwärtstest.

Ablauf: `research.yml`, Teil `portfolio`, Modus `merkmale-tafel` (Tafel privat in R2 `berichte/v1/tafel/`), dann Teil `berichte`, `phase=suche` (Runden × Schatten, danach Fazit; nur Artefakt mit Durchschnittswerten).

## Ergebnis These (Lauf 52169323615, 27.12.2026)

Vorsprung zum Durchschnitt der 1.000 meistgehandelten US-Aktien, 2010 bis 2026. Forschung, nicht zertifiziert.

| Frage | stärkstes Fünftel mit Wissen von morgen | schwächstes Fünftel | stärkstes Fünftel mit Wissen von heute |
|---|---|---|---|
| Umsatz, 12 Monate | +10,4 Punkte (t 3,7) | −4,5 | +0,9 (t 0,4) |
| Betriebsgewinn, 12 Monate | +13,1 (t 6,1) | −9,0 | +1,5 (t 0,8) |
| Umsatz, 24 Monate | +25,3 (t 4,1) | −13,5 | +1,7 (t 0,3) |

- **A: Die These stimmt.** Kurse folgen dem künftigen Geschäft, bis 2017 und ab 2018 gleichermaßen.
- **B: Das gemeldete Wachstum ist eingepreist.** Bleibt starkes Umsatzwachstum stark, folgen 12,4 Punkte Vorsprung; lässt es nach (52 % der Fälle), 6,7 Punkte Rückstand. Wird eine Firma neu stark, folgen 13,9 Punkte; das gelingt 9 % der übrigen Firmen.
- **C: nicht bestanden.** Künftiges Umsatzwachstum ist gut schätzbar (69 % Treffer statt 20 % Zufall), bringt aber +3,2 Punkte bei t 0,6. Am nächsten kommt der Betriebsgewinn (52 % Treffer, +4,0 Punkte, p × 6 = 0,03), der bis 2017 aber hinten lag (−0,9) und damit die Vorgabe verfehlt.
- **Einschränkung zu A und B:** Firmen, die im Haltezeitraum verschwanden, haben kein späteres Wachstum und fehlen in den Fünfteln mit Wissen von morgen.

## Folgetest D (festgelegt nach dem These-Lauf und vor dem ersten eigenen Lauf)

Bezahlt wird die **Veränderung**, nicht das bekannte Wachstum. `these.mjs --folge=1` schätzt deshalb (a) den Rangwechsel des Wachstums und (b) ob eine Firma neu ins oberste Fünftel kommt. Drei Fragen, zwei Ziele, zwei Größen ab Prüfjahr 2013: zwölf neue Versuche. Mit den sechs aus C zählt p × 18 < 0,05 und vorn vor und nach 2018.

**Ergebnis Folgetest D (Lauf 52171346019, 27.12.2026): nicht bestanden.** Wer neu ins oberste Fünftel des Umsatzwachstums kommt, ist erkennbar (38 % Treffer statt 7 % Zufall). Die 25 besten Titel lagen nach Kosten 7,0 Punkte in 12 Monaten vorn (t 1,1; bis 2017 +1,0, ab 2018 +10,9), p einzeln 0,06, mit 18 Versuchen nicht belastbar. Alle anderen Varianten liegen darunter oder waren bis 2017 hinten.

## Ergebnis Kombinationssuche (Lauf 52167474932, 27.12.2026; vollständig)

3,3 Milliarden Kombinationen auf echten Daten, 33,4 Milliarden mit den neun Zufallsläufen.

| Ziel | Vorsprung nach Kosten | t | Prüfjahre vorn | Holm-p | bestanden |
|---|---|---|---|---|---|
| 1 Monat | −0,0 Punkte | −0,3 | 5 von 11 | 0,69 | nein |
| 3 Monate | +0,1 | 0,3 | 5 von 11 | 0,69 | nein |
| 6 Monate | +0,7 | 1,0 | 7 von 11 | 0,24 | nein |
| 12 Monate | +1,4 | 1,0 | 7 von 10 | 0,20 | nein |
| Anteil Verdreifacher in 24 Monaten | +4,9 Prozentpunkte | 3,3 | 9 von 9 | 0,001 | **ja** |

Das bestandene Ziel ist eine Trefferquote, keine Rendite. 212 der 300 Regeln verlangen starke Schwankung (unterstes Fünftel `lowVol`).

## Folgetest E (festgelegt nach der Kombinationssuche und vor dem ersten eigenen Lauf)

`gewinnerpool.mjs`: Jede der je Runde 100 Regeln gibt eine Stimme; gehalten werden die 25, 50 oder 100 Aktien mit den meisten Stimmen über 12 oder 24 Monate, nach Kosten (sechs Versuche). **Bestanden** nur, wenn das Depot vor allen Aktien **und** vor den gleich stark schwankenden Aktien liegt, jeweils p × 6 < 0,05 und in mindestens 60 % der Prüfjahre. Dazu der Anteil halbierter Titel. Gewinner-Studie mit Gegenrechnung für Verlierer im selben Lauf (beschreibend).

**Ergebnis E (Lauf 52181362643, 27.12.2026): nicht bestanden.** Die 25 Aktien mit den meisten Stimmen brachten in 24 Monaten 39,4 % (alle Aktien 26,7 %, gleich stark schwankende 41,1 %, S&P 500 32,8 %); auf 12 Monate 23,6 % gegen 22,3 % der schwankenden, t 0,1. 9,0 % verdreifacht (alle 2,3 %, schwankende 8,1 %), dafür 25,8 % halbiert (7,3 % und 20,6 %). Median 1,7 % gegen 15,7 %. Die Regeln finden Schwankung, keine Gewinner.

**Gewinner-Studie mit Gegenrechnung (beschreibend, Rang 1 bis 1.000):** „Erster Gewinn“ bringt rund dreimal so viele Verdreifacher, aber auch 2,4- bis 4-mal so viele halbierte Titel. Mehr Gewinner **und** weniger Verlierer, vor und nach 2018, zeigen unter 364 Merkmalen nur wenige, darunter: hoher Rohertrag je Bilanzsumme (`gpa`), Vorauszahlungen der Kunden wachsen schneller als der Umsatz (`vorauszahlungVorUmsatz`), Wachstum plus Marge (`regel40`) sowie Kauf in schwacher Marktlage (`nicht spyTrend`).

## Folgetest F (festgelegt nach dieser Durchsicht und vor dem ersten Lauf)

Aktien auf Rang 1.001 bis 2.000 nach Handelsumsatz hat bisher keine Suche und keine Studie dieses Ordners gesehen. Dort werden drei Profile (`PROFILE` in `gewinnerpool.mjs`) über 12 und 24 Monate geprüft, sechs Versuche, nach Kosten, gegen alle Titel dieses Bereichs (F3 gegen die gleich stark schwankenden). **Bestanden** nur bei p × 6 < 0,05, vorn bis 2017 und ab 2018 und in mindestens 60 % der Jahre.

**Ergebnis F (Lauf 52182760248, 27.12.2026), Rang 1.001 bis 2.000, nach Kosten:**

| Profil | 12 Monate | p × 6 | 24 Monate | p × 6 | Jahre vorn |
|---|---|---|---|---|---|
| F1 Rohertrag + Vorauszahlungen | +4,2 Punkte | 0,24 | +12,5 | 0,10 | 8/15, 11/14 |
| F2 Wachstum plus Marge + Rohertrag | +2,2 | 1 | +7,6 | 0,70 | 8/14, 7/13 |
| F3 schwankend + Vorauszahlungen | +5,3 | **0,048** | +11,5 | **0,042** | 11/14, 11/13 |

F3 erfüllt die festgelegten Bedingungen, aber knapp: Der überlappungsbereinigte t-Wert liegt nur bei 1,4, und bei 24 Monaten Haltedauer enthält der Zeitraum nur rund sechs unabhängige Abschnitte, der p-Wert ist also eher zu günstig. Weniger halbierte Titel (17,0 gegen 19,6 %), mehr verdreifachte (7,3 gegen 5,9 %).

## Folgetest G, Härteprobe (festgelegt nach F und vor dem ersten Lauf)

`vorauszahlung.mjs`. Offene Frage: Misst F3 das Wachstum der Vorauszahlungen oder nur, dass Software-Firmen gut liefen? Gehalten wird je Aktie zwölf Monate ab Erfüllung, gemessen je Kalendermonat (keine Überlappung), nach Kosten. **Haupttest:** obere Hälfte von `vorauszahlungVorUmsatz` unter stark schwankenden Titeln Rang 1.001 bis 2.000 gegen alle Titel derselben Gruppe, die überhaupt Vorauszahlungen ausweisen. **Bestanden** nur bei t ≥ 2, vorn bis 2017 und ab 2018 und in mindestens 60 % der Jahre. Übrige Bereiche und die Fünftel sind beschreibend.

**Ergebnis G (Lauf 52183190242, 27.12.2026): nicht bestanden.** Unter schwankenden Titeln Rang 1.001 bis 2.000 liegt die obere Hälfte +1,8 Punkte im Jahr vor gleichartigen Firmen (t 1,6; bis 2017 −0,8, ab 2018 +3,6; 8 von 15 Jahren), in den großen Titeln −1,0. Das Tempo der Vorauszahlungen ist also kein belastbares Signal; F3 war vor allem das Geschäftsmodell.

**Beobachtung aus G:** Firmen, die überhaupt Vorauszahlungen von Kunden ausweisen, liegen im Kalendermonatsvergleich +2,5 bis 2,6 Punkte im Jahr vor allen Titeln, bei großen und kleineren Titeln, bis 2017 und ab 2018 (t 2,6 bis 2,8).

## Folgetest H (festgelegt nach G und vor dem ersten Lauf)

Ist das ein eigener Vorteil oder nur Branche und Marge? `modell()` in `vorauszahlung.mjs`: Firmen mit gegen Firmen ohne Vorauszahlungen, nur Firmen mit Forderungen und Rohertrag, im selben Feld aus Bruttomarge (Fünftel), Größe und Schwankung, monatlich, nach Kosten. **Bestanden** nur bei t ≥ 2, vorn bis 2017 und ab 2018, vorn in mindestens 60 % der Jahre. Die Zahl ohne Felder ist beschreibend.

**Ergebnis H (Lauf 52183543382, 27.12.2026): nicht bestanden, aber gleichmäßig.** Im selben Feld aus Marge, Größe und Schwankung liegen Firmen mit Vorauszahlungen nach Kosten +2,3 Punkte im Jahr vorn (bis 2017 +3,1, ab 2018 +1,6; 14 von 17 Jahren, 2022 −10,4), t 1,6 statt der verlangten 2. Marge erklärt den Vorsprung nicht, die Belastbarkeit reicht nicht. Kandidat zum Weiterbeobachten, keine Methode.

## Zweite Suchrunde I und K (festgelegt vor dem ersten Lauf)

Zwei Lücken der ersten Suche: kleinere Firmen und der Vergleich mit der eigenen Branche. Gleiche Bedingungen, Lern- und Prüfjahre, Kosten und Zufallsläufe wie oben, dazu die Großkunden-Signale D1 bis D3 (`DOMINO.md`).

- **Suche I** (`phase=suche-klein`): Rang 1.001 bis 2.000 nach Handelsumsatz, Vorsprung zum Durchschnitt dieses Bereichs.
- **Suche K** (`phase=suche-branche`): Rang 1 bis 2.000, Vorsprung zum Durchschnitt der **eigenen Branche** (SIC-Hauptgruppe, mindestens fünf Titel im Monat). So zählt nicht, eine gute Branche erwischt zu haben. Vorbehalt: SIC-Code nach heutigem bzw. letztem Stand.
- **Bestanden** nur nach den Regeln der ersten Suche, wegen der drei Suchen jedoch mit Holm-p unter 0,05 / 3. Kosten gelten für Rang 1.001 bis 2.000 wie in der Tafel (höherer Satz bei geringem Umsatz).
- **Folgetest J** (`vorauszahlung.mjs`): Test H, zusätzlich im selben Feld aus Branche (SIC-Hauptgruppe) und Größe. **Bestanden** nur bei t ≥ 2, vorn bis 2017 und ab 2018 und in mindestens 60 % der Jahre.

## Folgetest L: Bericht sagt wer, Kurs sagt wann (festgelegt vor dem ersten Lauf)

Anlass (Owner, 28.12.2026): Die These stimmt mit dem Wissen von morgen; das Gemeldete steckt aber schon im Kurs. Lässt sich das mit einer Verbindung aus Bericht und Kurs nutzen? `kombi.mjs`:

- **Bericht:** Vorhersage des Umsatz- und Betriebsgewinnwachstums in 12 Monaten, nur aus Berichten und Zahlen, ohne jeden Kurs; je Prüfjahr ab 2013 nur aus damals bekannten Ergebnissen gelernt.
- **Kurs als Auslöser** (drei Regeln): L1 Aktie lief 3 und 6 Monate besser als die Hälfte der Titel; L2 stärkstes Fünftel der Kursreaktion auf die letzte Meldung; L3 Umsatz wuchs schneller als der Kurs, und der Kurs dreht seit 3 Monaten mit.
- **Kauf:** Vorhersage im obersten Fünftel und Auslöser erfüllt. **Verkauf:** Vorhersage in der unteren Hälfte oder Kurs kippt. Monatlich, gleich gewichtet, Kosten je Wechsel. Anders als bisher keine feste Haltedauer.
- **Sechs Versuche:** drei Regeln, zwei Bereiche (Rang 1 bis 1.000 und 1.001 bis 2.000).
- **Bestanden** nur, wenn das Depot sowohl alle Titel des Bereichs als auch die gleich stark schwankenden schlägt (jeweils t ≥ 2, p × 6 < 0,05, vorn bis 2017 und ab 2018 und in mindestens 60 % der Jahre) **und** in beiden Hälften vor derselben Kursregel ohne Bericht liegt. Sonst trägt der Bericht nichts bei. Vergleich mit dem S&P 500, Rendite und Rückgang sind beschreibend.
- **Vorbehalt:** Dieselben Jahre wurden schon oft durchsucht. Ein bestandener Test geht erst in den Vorwärtstest, nicht auf die Seite.

**Ergebnis J (Lauf 52193317037, 28.12.2026): nicht bestanden.** In derselben Branche liegen Firmen mit Vorauszahlungen nur +1,3 Punkte im Jahr vorn (t 0,8; bis 2017 +0,2, ab 2018 +2,1). Ein guter Teil des Vorsprungs aus H war also die Branche.

**Ergebnis L (Lauf 52193363997, 28.12.2026), Punkte im Jahr nach Kosten, 2013 bis 2026:**

| Bereich, Regel | gegen alle | gegen gleich schwankende (t; p × 6) | gegen Kursregel allein | gegen S&P 500 (t) | bestanden |
|---|---|---|---|---|---|
| 1 bis 1.000, L1 Kurs dreht mit | +5,5 | +6,0 (2,9; 0,006) | +4,0 | +3,2 (1,0) | **ja** |
| 1 bis 1.000, L2 Reaktion | +3,5 | +3,9 (1,6; 0,35) | +2,5 | +1,2 (0,3) | nein |
| 1 bis 1.000, L3 nicht eingepreist | +3,8 | +4,3 (2,1; 0,15) | +1,8 | +1,5 (0,5) | nein |
| 1.001 bis 2.000, L1 | +4,7 | +4,5 (2,0; 0,12) | +3,6 | +2,4 (0,7) | nein |
| 1.001 bis 2.000, L2 | +4,8 | +4,4 (1,9; 0,10) | +4,2 | +2,5 (0,6) | nein |
| 1.001 bis 2.000, L3 | +4,0 | +3,6 (1,8; 0,13) | +1,6 | +1,6 (0,5) | nein |

L1 hielt im Mittel 138 Titel: 16,6 % im Jahr (alle Titel 10,9 %, S&P 500 14,0 %), tiefster Rückgang −25,3 % (−31,3 %, −23,9 %). Alle sechs Zeilen liegen vor der Kursregel ohne Bericht. **Der Abstand zum S&P 500 ist nicht belastbar** (t 1,0), und nach den vielen früheren Tests auf denselben Jahren ist ein einzelner Treffer auch durch Zufall möglich.

## Folgetest N: Härteprobe für L1 (festgelegt nach L und vor dem ersten Lauf)

`kombi.mjs --haerte=1`, nur L1, Rang 1 bis 1.000. **Bestanden** nur, wenn alle sechs Punkte halten:

1. **Zufall:** 199-mal wird die Vorhersage unter den Titeln vertauscht. Der Vorsprung vor der Kursregel allein muss höher sein als in 95 % dieser Läufe.
2. **Nachbarn:** 27 Nachbarregeln (Kauf ab 0,7/0,8/0,9, Verkauf unter 0,4/0,5/0,6, Kurs ab 0,4/0,5/0,6) liegen alle vor den gleich stark schwankenden Titeln, im Median mindestens halb so weit wie L1.
3. **Dreifache Kosten:** Vorsprung bis 2017 und ab 2018 positiv.
4. **Andere Startwerte des Modells** (drei): je t ≥ 2 und in beiden Hälften positiv.
5. **Einen Monat später gekauft und verkauft:** t ≥ 1,5, beide Hälften positiv.
6. **Eigene Branche** als Vergleich (SIC-Hauptgruppe, heutiger Stand): beide Hälften positiv.

Beschreibend: Vergleich mit dem schon gemeldeten Wachstum statt der Vorhersage, die 25 besten Titel, Zahl der Käufe.

**Ergebnis Suche I (Lauf 52188908558, 28.12.2026), Rang 1.001 bis 2.000, 2,9 Milliarden Kombinationen echt, 29,3 Milliarden mit Zufallsläufen: keine Rendite-Regel bestanden.** Vorsprung der Mischung nach Kosten: 1 Monat −0,1 Punkte, 3 Monate +0,4 (t 0,8), 6 Monate +0,4 (t 0,3), 12 Monate +1,0 (t 0,5). Der Anteil der Verdreifacher in 24 Monaten besteht erneut (+3,4 Prozentpunkte, t 2,6, 9 von 9 Jahren), und erneut führt die hohe Schwankung (`lowVol: untere Hälfte`) die Regeln an; das ist wie in Folgetest E keine Rendite.

**Ergebnis Suche K (Lauf 52193314824, 28.12.2026), Rang 1 bis 2.000 gegen die eigene Branche, 4,9 Milliarden Kombinationen echt, 48,9 Milliarden mit Zufallsläufen: keine Rendite-Regel bestanden.** Vorsprung der Mischung nach Kosten: 1 Monat −0,1 Punkte (t −0,9), 3 Monate +0,2 (t 0,6), 6 Monate +0,1 (t 0,2), 12 Monate +1,6 (t 1,4; p 0,025 einzeln, 0,099 nach Holm, vorn in 6 von 10 Jahren). Der 12-Monats-Wert ist der stärkste und reicht nach der Korrektur für mehrfaches Prüfen nicht; er wird nicht nachträglich als Treffer gewertet. Der Anteil der Verdreifacher in 24 Monaten besteht wieder (+3,0 Prozentpunkte, t 3,0, 9 von 9 Jahren), wieder vor allem über hohe Schwankung, und ist wieder keine Rendite. Technik: Drei von 30 Teilen wurden wiederholt (einer an Speichermangel gescheitert, zwei hingen und wurden abgebrochen). Vorher wurde nur der Speicherbedarf der Trefferlisten gesenkt; alte und neue Fassung lieferten in acht Vergleichen dasselbe Ergebnis.

**Ergebnis N (Lauf 52197846313, 28.12.2026): alle sechs Punkte bestanden.** Punkte im Jahr vor den gleich stark schwankenden Titeln, nach Kosten:

| Punkt | Ergebnis |
|---|---|
| Zufall (199 Läufe) | Vorsprung vor der Kursregel allein +4,0; Zufall im Mittel −0,6, höchstens +2,4; p 0,005 |
| 27 Nachbarregeln | alle vorn, +3,9 bis +7,6, Median +6,1 |
| Dreifache Kosten | +5,4 (bis 2017 +3,2, ab 2018 +6,7) |
| Andere Startwerte | +6,0, +6,0, +6,1 (t 2,9). Schwacher Prüfpunkt: Der Startwert ändert das Modell kaum. |
| Einen Monat später | +5,5 (t 2,7) |
| Eigene Branche | +3,3 (t 2,2; bis 2017 +2,0, ab 2018 +4,1) |

Beschreibend: Gegen dieselbe Regel mit dem **schon gemeldeten** Wachstum statt der Vorhersage bleiben nur +1,7 Punkte (t 1,5; bis 2017 −0,5): Ein großer Teil kommt aus „starkes Geschäft und starker Kurs“, die Vorhersage legt wenig drauf. Die 25 besten Titel lagen +6,1 Punkte vor dem S&P 500 (t 1,2), 2021 aber 43 Punkte dahinter. Rund 207 Käufe im Jahr. Vor dem S&P 500 bleibt der Abstand insgesamt unsicher (L: t 1,0).

## Mitlauf (Vorwärtstest) für L1, festgelegt am 28.12.2026

Regel, Schwellen und Modellart bleiben eingefroren. Am 5. und 6. jedes Monats (`research-mitlauf-*` in `schedule.json`) werden Berichte und Tafel erneuert und die Liste zum letzten Monatsschluss privat abgelegt (R2 `berichte/v1/mitlauf/L1/`, einmal geschrieben, nie geändert; Prüfsumme im Lauf, keine Kürzel im Log). Gültig ist eine Liste nur, wenn sie höchstens zehn Tage nach dem Stichtag erfasst wurde. **Zwischenurteil** nach 12, **Urteil** nach 24 gültigen Monaten: vor den gleich stark schwankenden Titeln und vor dem S&P 500, nach Kosten. Vorher keine Aussage auf der Seite. Vorbehalt: Käufe rechnen mit der ersten Eröffnung nach dem Stichtag, die Liste entsteht einige Tage später; laut Härteprobe ändert selbst ein ganzer Monat Verzug wenig.

## Fallstudie O: Hätte L1 die großen Gewinner gekauft? (festgelegt am 28.12.2026, vor dem Lauf)

Owner-Frage: Wie wären Nvidia, Tesla und Palantir **vor** dem Kurssprung ins Depot gekommen? `kombi.mjs --faelle` zeigt für diese drei Käufe, Verkäufe und Monatsverlauf, dazu alle Titel (Rang 1 bis 1.000), die sich in 24 Monaten mindestens verdreifacht haben: Anteil gekauft, Monate bis zum Kauf, Anstieg bis dahin, Rendite im Depot, Grund bei verpassten. Gegenrechnung: dieselben Zahlen für Titel, die sich mindestens halbiert haben, für alle Titel und für die Kursregel allein. **Nur beschreibend:** Die Namen sind im Nachhinein gewählt; L1 wird danach nicht geändert. Eine neue Regel bräuchte eine eigene Festlegung und zählte als neuer Versuch.

**Ergebnis O (Lauf 52209567044, 28.12.2026), nur beschreibend.** L1 kaufte alle drei, aber nie am Tief und verkaufte oft zu früh:

| Titel | Käufe (Rendite je Abschnitt) | Regel gesamt | dauerhaft gehalten |
|---|---|---|---|
| Nvidia (ab 2013) | 12/2014 +10 %, 4/2016 bis 11/2018 +387 %, 2/2020 +101 %, 8/2023 +127 %, 11/2025 −12 % | 21-fach | 535-fach |
| Tesla (ab 2013) | 4/2013 +264 %, 5/2020 +266 %, sechs weitere zwischen −34 % und +21 % | 6-fach | 163-fach |
| Palantir (ab 10/2020) | 5/2023 +12 %, 2/2024 bis 1/2026 +497 %, 8/2026 −8 % | 6-fach | 16-fach |

517 Verdreifacher in 24 Monaten: 55 % gekauft, im Median nach 7 Monaten und 44 % Anstieg, im Depot +73 % (Median). 1.636 Halbierer: 25 % gekauft, im Depot −18 %. Die Kursregel allein kauft 99 % der Gewinner, aber auch 80 % der Verlierer: Der Bericht ist der Filter. **Einschränkung:** In den ersten sechs Monaten kauft L1 21 % der späteren Gewinner und 18 % der späteren Verlierer; ganz früh unterscheidet sie kaum. Verpasst: 114 ohne Vorhersage (jung an der Börse, Auslandsberichte), 103 mit zu schwachem Bericht (Wendefälle wie GameStop).

## Folgetest P: Gewinner laufen lassen (festgelegt nach O und vor dem ersten Lauf)

Anlass: O zeigt frühe Verkäufe bei weiter starkem Bericht. `kombi.mjs --laufen=1`, Rang 1 bis 1.000, Kauf wie L1. **P1:** Kippt der Kurs, wird nur verkauft, wenn die Vorhersage unter das oberste Fünftel gefallen ist. **P2:** Der Kurs verkauft nie, nur die Vorhersage in der unteren Hälfte. **Bestanden** wie L (p × 8, alle Versuche der Reihe) **und** vor L1 selbst in beiden Hälften. Vorbehalt: Die Idee stammt aus denselben Jahren und aus im Nachhinein gewählten Namen; auch ein Bestehen führt nur in den Mitlauf, neben L1.

**Ergebnis P (Lauf 52211097129, 28.12.2026): beide nicht bestanden, L1 bleibt unverändert.** Punkte im Jahr nach Kosten:

| Variante | gegen gleich schwankende (t; p × 8) | gegen L1 (bis 2017, ab 2018) | im Jahr | tiefster Rückgang |
|---|---|---|---|---|
| L1 zum Vergleich | +6,0 (2,9) | – | 16,6 % | −25,3 % |
| P1 starker Bericht hält | +4,8 (2,5; 0,08) | −1,3 (+0,5, −2,2) | 15,2 % | −32,5 % |
| P2 nur der Bericht verkauft | +3,8 (2,2; 0,20) | −2,1 (+0,5, −3,6) | 14,3 % | −36,0 % |

Bei den drei bekannten Namen hätte P2 mehr gebracht (Nvidia 27- statt 21-fach, Tesla 19- statt 6-fach, Palantir 12- statt 6-fach), bei den späteren Halbierern verdoppelte sich der Verlust im Depot aber (Median −40 % statt −18 %). Der frühe Verkauf ist der Preis für den Schutz vor den Verlierern. Weitere Verkaufsvarianten auf denselben Jahren werden nicht gesucht.

## Berichts-Score und Folgetest Q (festgelegt am 28.12.2026, vor dem ersten Lauf)

Anlass (Owner, 28.12.2026): Niemand liest 5.000 Berichte. Der Kunde soll sehen, wie stark ein Bericht ist und **wann er dreht**. Die Regel L1 rechnet das längst aus (Vorhersage aus Berichten und Zahlen, ohne Kurs); der Score macht es sichtbar. Der Quant-Score bleibt unverändert, er misst etwas anderes (Kennzahlen samt Bewertung und Kurs).

- **Berichts-Score 0 bis 100:** Platz der Vorhersage unter den 1.000 meistgehandelten US-Aktien. 80 und mehr ist genau die Stufe „Bericht stark“ von L1, unter 50 die Ausstiegsgrenze. Je Jahr nur aus damals Bekanntem gelernt.
- **Dreht nach oben:** Score ab 80, in den sechs Monaten davor mindestens einmal unter 60. **Dreht nach unten:** Score unter 50, in den sechs Monaten davor mindestens einmal ab 80. Je Aktie höchstens ein Ereignis je Richtung in zwölf Monaten.
- **Folgetest Q, was der Score verspricht (`kombi.mjs --produkt=1`):** (1) Das Geschäft wächst in den zwölf Monaten danach in der Reihenfolge der fünf Score-Stufen (Rang des Umsatz- und Betriebsgewinnwachstums), in beiden Hälften und jedem Jahr oberste vor unterster Stufe. (2) Nach „dreht nach oben“ liegt das spätere Wachstum über dem Durchschnitt, nach „dreht nach unten“ darunter. **Bestanden** nur mit beidem; dann darf der Score als Einschätzung des Geschäfts gezeigt werden.
- **Nur beschreibend:** Rendite in zwölf Monaten nach beiden Wenden gegen alle Titel. Daraus wird keine neue Kaufregel; L1 bleibt eingefroren.
- **Musterdepot in Euro:** Monatswerte von L1 und S&P 500 (Gesamtrendite), umgerechnet mit dem EZB-Referenzkurs zum selben Stichtag. Einmal gerechnet, Zeitraum wie L (ab dem ersten Monat mit Vorhersage).

**Ergebnis Q (Lauf 52251453919, 28.12.2026): bestanden.** Rang des Umsatz- und Betriebsgewinnwachstums zwölf Monate später, je Score-Stufe (0 bis 19, …, 80 bis 100):

| Zeitraum | 0–19 | 20–39 | 40–59 | 60–79 | 80–100 |
|---|---|---|---|---|---|
| alle Jahre | 32 | 41 | 47 | 55 | 67 |
| bis 2017 | 31 | 39 | 47 | 55 | 67 |
| ab 2018 | 33 | 41 | 48 | 56 | 67 |

Die Reihenfolge stimmt in jedem der 13 Jahre (oberste vor unterster Stufe). Nach „dreht nach oben“ (1.379 Ereignisse) lag das spätere Wachstum 17 Rangpunkte über dem Durchschnitt, nach „dreht nach unten“ (1.208) 7 darunter. **Die Wende allein bringt aber kaum Rendite:** +1,7 Punkte in zwölf Monaten nach oben (Median −4,1, 46 % vorn), −1,1 nach unten (Median −7,0). Der Score sagt etwas über das Geschäft, nicht über den Kurs; genau so wird er beschriftet.

**L1 in Euro (EZB-Referenzkurs, 31.01.2013 bis 30.11.2026, nach Handelskosten, vor Steuern, Dividenden enthalten):** aus 10.000 € wurden 104.453 € (18,5 % im Jahr, tiefster Rückgang −23,2 %), mit dem S&P 500 76.174 € (15,8 %, −20,1 %), mit allen Titeln 52.355 € (12,7 %, −29,7 %). In Dollar 83.979, 61.243 und 42.093. Ein Teil des Euro-Ergebnisses kommt vom stärkeren Dollar (1,355 auf 1,089). L1 lag in 9 von 14 Kalenderjahren vor dem S&P 500; der Abstand bleibt nicht belastbar (t 1,0).

## Folgetest R: Zinswende und Ölpreis als Zusatz zu L1 (festgelegt am 28.12.2026, vor dem ersten Lauf)

Anlass (Owner, 28.12.2026): 2021 lag L1 deutlich hinter dem S&P 500 (in Euro +24 % gegen +39 %); steigende Zinsen oder hohe Ölpreise könnten der Grund sein. `makro.mjs`, Rang 1 bis 1.000, L1 selbst unverändert. Reihen von FRED (DGS2, DFF, DCOILWTICO), je Stichtag nur Werte vom Vortag oder früher.

- **Zinsen steigen:** Rendite zweijähriger US-Staatsanleihen mindestens 0,5 Punkte höher als vor sechs Monaten. **Öl steigt:** Ölpreis (WTI) mindestens 25 % höher als vor sechs Monaten.
- **Acht Varianten.** In der Lage: R1/R3 halb Tagesgeld (Zins/Öl), R2/R4 ganz S&P 500 (Zins/Öl), R5 S&P 500 bei Zins oder Öl, R6/R7 ohne das Drittel (30 %) der Aktien, das in den 36 Monaten davor am meisten unter steigenden Zinsen bzw. steigendem Öl litt, R8 nur Aktien mit Cashflow-Marge in der oberen Hälfte. Umschichten kostet 0,2 % je ganzem Wechsel, Aktienwechsel wie bei L1.
- **Bestanden** nur, wenn die Variante L1 selbst nach Kosten schlägt: t ≥ 2, p × 16 < 0,05 (acht Versuche der Reihe davor, acht neue), beide Hälften positiv, vorn in mindestens 60 % der Jahre mit Unterschied, und besser als dieselben Phasen zufällig im Kreis verschoben (p < 0,05).
- Beschreibend: Vorsprung von L1 vor dem S&P 500 innerhalb und außerhalb der beiden Lagen.
- Vorbehalt: Die Idee stammt aus einem bekannten schwachen Jahr derselben Daten, und solche Phasen sind selten. Auch ein Bestehen führt nur in den Mitlauf neben L1. Weitere Schwellen werden danach nicht gesucht.

## Owner-Entscheidung zum Musterdepot (28.12.2026)

Dieses Protokoll sah vor, L1 erst nach bestandenem Mitlauf auf einer Seite zu zeigen. Der Owner hat am 28.12.2026 anders entschieden: Das Musterdepot „Bericht plus Kurs“ geht sofort unter `/portfolios/#/bericht` online, in Euro, mit der Rückrechnung ab 2013. Bedingungen auf der Seite: „Rechenmodell“ und „Forschung, nicht zertifiziert“, alle Pflichtangaben des Hinweises `backtest`, der Satz, dass der Abstand zum S&P 500 statistisch nicht gesichert ist, und ein getrennter Live-Teil ab dem Stichtag 31.12.2026. Regel, Mitlauf und Urteilstermine (12 und 24 Monate) bleiben unverändert.

## Gründe je Bericht (Anzeige, kein Test)

Die Score-Seite einer Aktie (`/aktie/#/<T>/score`) zeigt je Bericht, welche Themen den Score bewegt haben (`begruender` in `kombi.mjs`): Jedes Thema wird im selben Modell einzeln zwischen dem Stand vor und nach dem Bericht getauscht, Mittel aus Hin- und Rücktausch, gemessen in Plätzen desselben Monats. Unter 3 Plätzen wird nichts genannt. Der Rest entsteht durch andere Firmen, das jährlich neu gelernte Modell und das Zusammenspiel der Themen.

### Ergebnis Folgetest R (Lauf 52270145835, 28.12.2026): nicht bestanden

Keine der acht Varianten schlägt L1 verlässlich. Vorsprung gegen L1 je Jahr (t): R1 −0,1 % (−0,1), R2 −0,3 % (−0,2), R3 −2,6 % (−1,8), R4 −0,6 % (−0,3), R5 −0,5 % (−0,3), R6 −0,5 % (−1,3), R7 −0,1 % (−0,1), R8 +0,3 % (0,5). R4 hätte 2021 rund 8 Punkte gebracht und 2022 gut 3 gekostet, ab 2018 lag sie zurück. „Halb Tagesgeld bei steigenden Zinsen“ (R1) senkt den größten Rückgang nur von 25,3 auf 23,8 %.

Beschreibend stimmt die Vermutung in der Richtung: Bei steigenden Zinsen lag L1 im Schnitt gleichauf mit dem S&P 500 (+0,2 % im Jahr, 36 Monate), sonst vorn (+4,0 %, 130 Monate); beim Ölpreis +1,3 gegen +3,6 %. Der Unterschied ist statistisch nicht gesichert und lässt sich nicht nutzen. 2021 zählt nach der vorher festgelegten Schwelle nicht als Zinsphase (sie beginnt im Januar 2022), wohl aber als Ölphase. L1 bleibt unverändert, weitere Schwellen werden nicht gesucht.

## Folgetest S: Investitionsquote nach Makrolage (festgelegt am 28.12.2026, vor dem ersten Lauf)

Anlass (Owner, 28.12.2026): Wenn L1 bei steigenden Zinsen seinen Vorsprung verliert, könnte eine niedrigere Investitionsquote mit FRED-Daten das Ergebnis über 18 % im Jahr heben. Folgetest R sucht keine weiteren Schwellen für Zins und Öl an L1. S beantwortet die Frage deshalb anders: **Auswahl nur an Daten vor 2013**, L1 (2013 bis 2026) ist die Bestätigung. `quote.mjs`.

- **Stufe 1:** US-Gesamtmarkt (Kenneth French, mit Dividenden) Januar 1965 bis Dezember 2012, Rest in Tagesgeld (einmonatige US-Schatzwechsel). Makrowerte (FRED, Monatsreihen) gelten erst einen Monat nach ihrem Bezugsmonat. Revisionen von Arbeitslosenquote und Inflation sind nicht herausgerechnet (Vorbehalt). Kosten 0,2 % je ganzem Wechsel.
- **Neun Regeln,** im Alarm halbe Quote: S1 Leitzins in 6 Monaten +0,5 Punkte. S2 Zinskurve verkehrt (10 Jahre unter 3 Monaten). S3 Kreditaufschlag (Baa minus Aaa) in 6 Monaten +0,2. S4 Arbeitslosigkeit (3-Monats-Mittel) 0,5 über dem Tief der 12 Monate davor. S5 Inflation 1 Punkt höher als vor einem Jahr. S6 Zehnjahreszins in 6 Monaten +0,5. S7 Markt unter seinem 10-Monats-Mittel. S8 Ampel aus S1 bis S6: bis ein Zeichen 100 %, zwei 75 %, ab drei 50 %. S9 Markt unter dem 10-Monats-Mittel und mindestens ein Zeichen aus S1 bis S6: 0 %.
- **Stufe 1 bestanden** nur, wenn Jahresrendite und Rendite je Risiko (Sharpe) höher sind als dauerhaft 100 %, der Sharpe in beiden Hälften (bis 1988, ab 1989) höher ist und die Regel dieselben Phasen, zufällig im Kreis verschoben, schlägt (p nach Holm unter 0,05).
- **Stufe 2 bestanden** nur, wenn eine Regel aus Stufe 1 auch bei L1 Jahresrendite und Sharpe hebt. Alle neun werden für L1 gezeigt, zählen dort aber nur, wenn Stufe 1 bestanden ist.

### Ergebnis Folgetest S (28.12.2026, lokal mit `quote.mjs`; L1-Kurve aus Lauf 52271722794): nicht bestanden

Stufe 1, US-Markt 1965 bis 2012 (dauerhaft 100 %: 9,6 % im Jahr, Sharpe 0,34, tiefster Rückgang −50,3 %): Sieben der neun Regeln lagen in Rendite und Sharpe vorn, am weitesten S9 (10,3 %, 0,45, −24,2 %). Keine übersteht die Korrektur für neun Versuche (kleinstes p 0,028, nach Holm 0,25).

Stufe 2, L1 2013 bis 2026 in Dollar (16,6 %, Sharpe 0,79, −25,3 %): **Acht von neun Regeln machten L1 schlechter,** auch S9 (11,5 %, 0,65, −26,8 %). Nur S5 (Inflation steigt um 1 Punkt gegen das Vorjahr: halbe Quote) lag vorn (17,1 %, 0,89, −22,8 %). S5 zählt nach der Festlegung nicht als bestanden, weil Stufe 1 fehlt; es darf unverändert neben L1 beobachtet werden, ohne das Musterdepot zu ändern. Zum Vergleich: S&P 500 14,0 %, Sharpe 0,85, −23,9 %; L1 hatte also mehr Rendite, aber je Risiko nicht mehr als der Index.

## Folgetest T: Berichts-Score für die übrigen US-Firmen (festgelegt am 28.12.2026, vor dem ersten Lauf)

Anlass (Owner, 28.12.2026): Berichtskarten gibt es für 4.888 Aktien, den Score nur für 1.583. Grund: Die Tafel endet bei Rang 2.000 nach Handelsumsatz und 5 Dollar Kurs. Eine zweite Tafel (`tafel.mjs --breit`) nimmt alle Titel ab 1 Dollar auf, dasselbe Verfahren lernt darauf neu, und der Maßstab bleibt gleich: Platz unter den 1.000 meistgehandelten Aktien.

- **Bestanden** nur nach den Regeln von Folgetest Q, diesmal an den Titeln ab Rang 2.001: spätere Geschäftszahlen steigen von Stufe zu Stufe (gesamt, bis 2017, ab 2018), oberste Stufe in jedem Jahr vor der untersten, „dreht nach oben“ über und „dreht nach unten“ unter dem Durchschnitt.
- Ohne Bestehen erscheint für diese Firmen kein Score. Mit Bestehen ergänzt der Lauf nur Firmen, die bisher keinen haben; die bisherigen Scores, L1, Musterdepot und Mitlauf bleiben unverändert.
- Ausländische Firmen ohne Quartalszahlen bei der SEC (rund 880 Karten) bekommen weiter keinen Score.

**Ergebnis Folgetest T (Lauf 52296506588, 28.12.2026): bestanden.** Titel ab Rang 2.001: späteres Wachstum je Stufe 0,36 / 0,43 / 0,48 / 0,53 / 0,62 (Platz 0 bis 1), dieselbe Reihenfolge bis 2017 und ab 2018, oberste Stufe in jedem Jahr vor der untersten; „dreht nach oben“ +0,12 (2.409 Fälle), „dreht nach unten“ −0,06 (2.136). Der Score steigt damit von 1.580 auf 2.800 Aktien, die bisherigen Werte sind unverändert. Über den Kurs sagt er auch hier nichts: Nach beiden Wenden lag die mittlere Aktie zwölf Monate später hinter dem Durchschnitt (−11,6 und −13,0 Punkte).

## Folgetest U: weniger Aktien im Depot (festgelegt am 28.12.2026, vor dem ersten Lauf)

Anlass (Owner, 28.12.2026): L1 hält im Schnitt 138 Aktien. Hätten weniger, dafür bessere Titel mehr gebracht? `wenige.mjs`, Auswahl nur nach dem Berichts-Score des Stichtags, nicht nach heute bekannten Gewinnern.

- **Acht Varianten:** höchstens 10, 20, 30 oder 50 Aktien; je einmal „jeden Monat die besten“ und einmal „Plätze“ (Gehaltenes bleibt bis zur Verkaufsregel, freie Plätze gehen an die höchsten Scores). Kosten wie bei L1.
- **Bestanden** nur, wenn die Variante L1 nach Kosten schlägt: t ≥ 2, p × 8 < 0,05, beide Hälften positiv, vorn in mindestens 60 % der Jahre. Gezeigt werden zusätzlich Rückgang, Sharpe und wie viele Monate Nvidia, Palantir und Tesla im Depot waren.
- Vorbehalt: Die 25 besten Titel sind aus der Härteprobe schon beschreibend bekannt (+6,1 Punkte vor dem S&P 500, t 1,2; 2021 43 Punkte dahinter). Dieser Test sieht dieselben Jahre.

**Ergebnis Folgetest U (Lauf 52296506588, 28.12.2026): keine der acht Varianten bestanden.** In Dollar, nach Kosten, 01/2013 bis 11/2026; L1 in diesem Lauf 16,7 % im Jahr, Sharpe 0,88, größter Rückgang −24,3 %.

| Aktien | jeden Monat die besten | Plätze, halten bis zur Verkaufsregel |
|---|---|---|
| 10 | 27,0 % / 0,97 / −47,9 % | 17,9 % / 0,72 / −37,7 % |
| 20 | 18,5 % / 0,78 / −37,4 % | 19,9 % / 0,84 / −27,5 % |
| 30 | 18,4 % / 0,82 / −39,5 % | 20,2 % / 0,87 / −29,4 % |
| 50 | 19,2 % / 0,89 / −27,9 % | 17,7 % / 0,83 / −29,1 % |

Am nächsten kam „jeden Monat die besten 10“ (t 2,2, p 0,027, mit acht Versuchen 0,22): fast doppelter Rückgang, 2021 31 und 2024 17 Punkte hinter L1, ein großer Teil des Vorsprungs aus 2026. 20 oder 30 Aktien bringen kaum mehr als L1 bei gleicher oder schlechterer Schwankung. Nvidia, Palantir und Tesla waren im Zehner-Depot 2, 17 und 5 Monate, in L1 95, 34 und 60. L1 bleibt unverändert.

**Nachtrag zu U (festgelegt am 28.12.2026, vor dem Lauf `phase=these-wenige`):** Der Owner will die zehn Aktien neben dem Musterdepot sehen. Der Lauf liefert Bestand und Wechsel dazu und beschreibt die Umgebung: 5, 8, 12 und 15 Aktien, dreifache Kosten, Umsetzung einen Monat später. Das ist keine neue Prüfung; das Urteil „nicht bestanden“ bleibt, auch wenn die Nachbarn gut aussehen. Alle Varianten werden mit Ergebnis und Rückgang gezeigt, nicht nur die beste. Derselbe Lauf zählt, warum Aktien mit Berichtskarte keinen Score haben (`luecke.mjs`), und liefert je Aktie den Kurs-Teil der Regel (zieht mit, dazwischen, zu schwach).

**Ergebnis des Nachtrags (Lauf 52365383624, 28.12.2026), in Dollar nach Kosten:** 5 Aktien 25,6 % im Jahr, größter Rückgang −52,0 %; 8: 27,2 %, −48,2 %; 12: 24,8 %, −43,6 %; 15: 18,6 %, −42,8 %. Mit dreifachen Kosten bringen die zehn besten 25,0 % (−49,9 %). **Einen Monat später umgesetzt bleiben 16,0 % (−49,4 %), weniger als L1.** Der Vorsprung hängt also am genauen Zeitpunkt und verschwindet ab 15 Aktien; das spricht gegen eine belastbare Regel. In Euro wurden aus 10.000 € mit zehn Aktien 340.020 € (−42,5 %), einen Monat später 93.106 €.

**Owner-Entscheidung (28.12.2026):** Die zehn besten stehen trotzdem neben dem Musterdepot auf `/portfolios/#/bericht`, zusammen mit allen Varianten aus L, P, R, S und U. Auf der Seite stehen der Rückgang, das Ergebnis bei einem Monat Verzug und „nicht bestanden“. L1 bleibt das Musterdepot. Die Score-Seite zeigt je Aktie das Ergebnis der Regel L1 (Rein, Beobachten, Raus) mit den beiden Teilen Bericht und Kurs.

## Folgetest V: Score für Banken, lange Quartale und ausländische Firmen (festgelegt am 28.12.2026, vor dem ersten Lauf)

Anlass (Owner, 28.12.2026): 2.087 von 4.887 Aktien mit Berichtskarte haben keinen Score, je rund 1.000 aus den USA und aus dem Ausland. `quartale.py --erweitert` gibt nur Firmen einen zweiten Versuch, die nach dem bisherigen Verfahren heute keinen Jahresvergleich haben; alle anderen Zeilen bleiben gleich. Nur die breite Tafel benutzt das, die Tafel der Studien und L1 nicht.

- **Gruppe B (Quartale):** Quartale von 10 bis 18 Wochen (Handel), Zinsüberschuss plus Provisionen statt Umsatz bei Banken und andere Umsatzposten, Ergebnis vor Steuern statt Betriebsgewinn.
- **Gruppe J (Jahresberichte):** 20-F und 40-F, auch nach IFRS, Jahr gegen Vorjahr in der Währung der Firma, gültig bis 430 Tage nach der Einreichung.
- **Bestanden je Gruppe einzeln**, gemessen am späteren Geschäft wie in Q: oberste vor unterster Stufe gesamt, bis 2017 und ab 2018 und in mindestens 80 % der Jahre (mindestens sechs Jahre; IFRS-Zahlen liegen bei der SEC erst ab 2017 maschinenlesbar vor), mindestens drei der vier Schritte aufwärts, Wachstum nach „dreht nach oben“ über dem Durchschnitt. Die Regel ist weicher als in Q, weil die Gruppen klein sind. Besteht eine Gruppe nicht, bekommt sie keinen Score.
- Die breite Prüfung aus T muss auf der neuen Tafel wieder bestehen. Die Scores der 1.220 Firmen aus T können sich dabei leicht verschieben, die der 1.580 aus der Haupttafel nicht.
- Firmen ohne jeden Umsatz (viele Biotech-Firmen vor der Zulassung, Rohstoffsucher, Mantelfirmen) bekommen weiter keinen Score: Ohne Umsatz gibt es nichts, was wachsen könnte.

**Ergebnis V (Läufe 52363852273 und 52369904238, 28.12.2026): beide Gruppen bestanden.** Anteil der Firmen mit später überdurchschnittlichem Wachstum, unterste bis oberste Stufe:

| Gruppe | gesamt | bis 2017 | ab 2018 | Jahre oben vor unten |
|---|---|---|---|---|
| B, Quartale (266 Firmen) | 40 / 43 / 49 / 56 / 66 % | 43 → 69 % | 38 → 64 % | 13 von 13 |
| J, Jahresberichte (1.238 Firmen) | 42 / 44 / 47 / 54 / 63 % | 45 → 64 % | 41 → 63 % | 13 von 13 |

Die breite Prüfung aus T besteht wieder (36 → 62 %). Auf der Seite haben jetzt 3.621 statt 2.800 von 4.887 Aktien einen Score. Kein Score ging verloren; bei 36 kleineren Firmen aus T änderte er sich um mehr als 10 Punkte, weil jetzt der frischere Jahresbericht statt eines lückenhaften Quartals zählt oder das Feld größer ist. Für den Kurs sagt der Score auch hier nichts: Nach „dreht nach oben“ lagen Firmen der Gruppe J im Mittel 4 Punkte hinter allen, die der Gruppe B 1 Punkt davor.

Offen bleiben 1.266 Aktien: 592 kosten unter 1 Dollar oder sind zu kurz an der Börse, 326 ohne verwertbare Meldung (darunter TSMC), 173 ohne Umsatz, 64 ohne Jahresvergleich, 56 ohne Kursreihe, 55 ohne SEC-Zuordnung.

## Nachtrag W: zweite SEC-Quelle für fehlende Meldungen (festgelegt am 29.12.2026, vor dem ersten Lauf)

Anlass: In der Sammeldatei der SEC (`companyfacts.zip`) fehlen ganze Meldungen, obwohl sie eingereicht sind (Visa, NextEra, Citigroup, TSMC). Exxon hat seit Juli 2026 eine neue SEC-Nummer, die Historie steht unter der alten. Diese Firmen haben deshalb keinen oder einen alten Score.

- Die breite Tafel ergänzt solche Meldungen aus den Financial Statement Data Sets der SEC (letzte acht Quartale, `scripts/quant/sec/fsds.py`, seit Oktober im Einsatz bei Fundamental) und liest bei belegten Nachfolgern (`quant/config/sec-successor-issuers.json`) die alte Nummer mit. Kein vorhandener Wert wird ersetzt. Firmen, deren Quartale nicht am Monatsende enden, werden nicht ergänzt.
- Merkmale, Modell und Regel bleiben gleich. Die Tafel der Studien und L1 lesen die Ergänzung nicht.
- **Übernommen wird nur, wenn** die Prüfungen aus T und V auf der neuen Tafel wieder bestehen, die 1.580 Scores der Haupttafel gleich bleiben und keine Firma ihren Score verliert.

**Ergebnis W (Läufe 52459552074 und 52472311011, 29.12.2026): übernommen.** 127 Firmen der breiten Tafel haben durch die Ergänzung andere Zahlen. Die Prüfungen aus T (36 → 62 %) und V (J 41 → 63 %, B 40 → 66 %, je 13 von 13 Jahren) bestehen wieder. Auf der Seite haben 3.672 statt 3.621 Aktien einen Score, neu sind unter anderem Exxon, Citigroup und Vodafone. Keine Aktie verliert ihren Score.

- Die 1.574 angezeigten Scores der Haupttafel sind unverändert; sie stammen weiter aus dem veröffentlichten Hauptlauf. Von den 2.047 anderen ändern sich 21 um mehr als 10 Punkte, 18 davon wegen eines neueren Berichts.
- **Ein neuer Hauptlauf verschiebt auch ohne die Ergänzung alle Scores leicht** (im Mittel 1 Punkt, höchstens 21), weil jeden Tag Meldungen dazukommen, und verliert Sysco, Iridium und MarketAxess. Iridium und MarketAxess sind im Dezember übernommen worden und werden nicht mehr gehandelt. Sysco hat seit dem 16.12.2026 eine neue CIK (Dachgesellschaft) und ist seit dem 29.12. in `sec-successor-issuers.json` verbunden, die breite Tafel liest die alte CIK also mit.
- **Offen:** 115 Firmen der Haupttafel (Duke, NextEra, Dow, Prologis) haben in der breiten Tafel einen neueren Bericht als in der Haupttafel. Die Haupttafel speist auch L1 und das Musterdepot; das braucht einen eigenen Vergleich. Bei gemeinsamen Meldungen mehrerer Gesellschaften (Duke, NextEra, Sempra) fehlt in der zweiten Quelle der Umsatz, diese Meldungen dürfen dort nicht zählen.
- TSMC bleibt ohne Score („keine Quartalsmeldung“). Vermutlich enthält die Sammeldatei keine Zahlen, an denen sich der Quartalsschluss prüfen lässt, dann ergänzt `fsds.py` nichts; noch nicht nachgeprüft.

## Nachtrag X: fehlende Meldungen auch in der Haupttafel (festgelegt am 29.12.2026, vor dem ersten Lauf)

Anlass: 115 Firmen der Haupttafel werden nach einem älteren Bericht bewertet, obwohl ein neuerer eingereicht ist (Nachtrag W). Die Haupttafel speist L1 und das Musterdepot, deshalb zuerst nur ein Vergleich.

- `quartale.py --ergaenzt` rechnet nach dem Verfahren der Haupttafel und nimmt fehlende Meldungen aus der zweiten SEC-Quelle (letzte acht Quartale) und die alte Nummer belegter Nachfolger (Exxon, Sysco) dazu. **Eine Meldung ohne Umsatz zählt nicht**: Bei gemeinsamen Meldungen mehrerer Gesellschaften (Duke, NextEra, Sempra) fehlt er dort, der Vergleich zum Vorjahr wäre falsch. Diese Firmen behalten ihren Stand.
- Merkmale, Modell, Regel und Schwellen bleiben gleich. Verglichen werden zwei Tafeln aus demselben Lauf und damit demselben Datenstand (`phase=these-ergaenzt`).
- **Umgestellt wird nur, wenn** auf der ergänzten Tafel Q (Aussagen des Scores) und alle sechs Punkte aus N (Härteprobe) weiter bestehen und keine Firma ihren Score verliert. Ob die Rückrechnung dabei höher oder tiefer ausfällt, entscheidet nichts; der Unterschied wird genannt. Der Owner sieht die Änderung am Musterdepot, bevor sie erscheint. Der Mitlauf (Liste je Monatsschluss) behält seine festgehaltenen Listen.
- **Erster Lauf (29.12.2026, Lauf 52541876651; Härteprobe aus 52520045255):** Q und alle sechs Punkte aus N bestanden, 40 Firmen mit neuerem Bericht, gegen dieselbe Datenbasis kein Score verloren. L1 106.462 € statt 105.829 € (online 104.453 €), Bestand 103 Aktien. 85 weitere Firmen haben nur in der breiten Tafel einen neueren Bericht (andere Umsatzposten, gemeinsame Meldungen); sie bleiben, wie sie sind.
- **Die zehn höchsten Scores sind sehr empfindlich:** online 340.020 €, derselbe Rechenweg mit dem neueren Datenstand 284.280 €, ergänzt 344.656 €. Zwischen den ersten beiden ist die Besetzung in 153 von 167 Monaten gleich; wenige andere Aktien (Hims & Hers, BridgeBio, CrowdStrike) machen den Unterschied.
- **Lücke gefunden:** Sysco fehlt in beiden Tafeln, weil `build_pit_fundamentals.py` die alte SEC-Nummer nicht mitlas; ohne Korrektur fiele der Score im Mitlauf weg. Neu: `--nachfolger` (nur im Tafel-Lauf, andere Studien unverändert). Beide Tafeln werden damit neu gebaut und alle Bedingungen oben neu geprüft; erst dieser zweite Lauf entscheidet.
- **Zweiter Lauf (29.12.2026, Lauf 52557488614; Härteprobe 52557517460), maßgeblich:** Q und alle sechs Punkte aus N in beiden Tafeln bestanden, kein Score verloren, Sysco in der ergänzten Tafel dabei (Score 17). L1 102.299 € (gleicher Datenstand ohne Ergänzung 106.388 €, online 104.453 €), im Schnitt 18,3 % im Jahr, tiefster Rückgang 23,5 %, Bestand 102 Aktien. Gegen online: Aufnahme KVYO, XOM; Abgabe VRNS, ALKS, RPRX; 23 Scores ändern sich um mehr als 10 Punkte. Die zehn höchsten Scores: 404.283 € (ohne Ergänzung 308.568 €), also weiter sehr empfindlich. Die Bedingungen für die Umstellung sind erfüllt; der Owner hat sie am 30.12.2026 freigegeben.
- **Umgestellt (30.12.2026):** Die Haupttafel liegt jetzt unter `tafel-ergaenzt/` und wird mit `--ergaenzt` gebaut; `tafel/` bleibt als letzter Stand davor liegen, die Phasen `these-ergaenzt*` entfallen. Score, Musterdepot (jetzt „Bilanz-Depot“) und alle Varianten sind auf dieser Tafel neu gerechnet (Läufe 52697623901, 52697638975, 52697654377, 52697670999) und gleichen dem zweiten Lauf exakt. Weiter besteht nur L1; keine Variante aus L, P, R, S, U besteht.

## Nachtrag Y: Lücken im Score schließen (festgelegt am 01.01.2027, vor dem ersten Tafel-Lauf)

Anlass (Owner, 01.01.2027): 1.208 Aktien mit Berichtskarte haben keinen Score, und bei 85 Firmen der Haupttafel stammt er aus einem älteren Bericht. Ein großer Teil der Lücken ist technisch. Alles hier betrifft **nur die breite Tafel und die Anzeige**; Haupttafel, L1, Bilanz-Depot und Mitlauf bleiben unverändert.

- **SEC-Nummer verloren:** 26 Titel mit Börsenwechsel (Coherent, Fifth Third, BGC) haben in der Namensliste keine Nummer, die CIK-Karte kennt sie. Firmen mit neuer, noch unbelegter Nummer (Brookfield, Navigator Gas) werden unter der alten gelesen, unter der die Zahlen stehen (`build_pit_fundamentals.py --zuordnung`, `index-breit.json`).
- **Nur das Deckblatt da:** Von manchen Meldungen enthält die Sammeldatei nur Deckblatt-Angaben (TSMC, Jahresbericht 2025). Sie gelten dann nicht mehr als vorhanden und kommen aus der zweiten SEC-Quelle. Meldungen ohne Umsatz zählen auch hier nicht, wenn die Firma sonst Umsatz meldet (wie Nachtrag X).
- **Kurssprung in der Vergangenheit:** Eine Reihe endet bisher am ersten Tagessprung um das Fünffache, auch wenn er Jahre her ist (Riot, QXO, Vanda, TG Therapeutics). Für die breite Tafel beginnt sie am letzten Sprung. Der Score nutzt keine Kurse, die Studien lesen das nicht.
- **Weitere Umsatzposten** nach der Zählung an der Quelle (`luecke_quelle.py`): nur die oberste Ertragszeile der jeweiligen Branche, ausgewählt nach Bedeutung und Abdeckung, nicht nach dem Score, der dabei herauskommt.
- **Anzeige:** Kennt die breite Tafel einen neueren Bericht mit Umsatz, zeigt die Seite deren Score. Depot-Angaben und Kurs-Teil bleiben aus der Haupttafel.
- **Übernommen wird nur, wenn** die Prüfungen aus T und V auf der neuen Tafel wieder bestehen und keine Firma ihren Score verliert. Firmen ohne Umsatz, unter 1 Dollar oder mit zu kurzer Historie bekommen weiter keinen Score.
- **Erster Lauf (53150398600 und 53156539918, 01.01.2027, Stichtag 30.11.2026): Übernahmebedingung nicht erfüllt.** 459 Aktien kamen dazu, vier verloren ihren Score, deshalb nicht veröffentlicht. Zwei Ursachen, vor dem zweiten Lauf behoben: (1) EYPT, SITC und ENGS brachen im Herbst 2026 an einem Tag um mehr als 80 % ein; der Abschnitt danach ist zu kurz. Jetzt gilt der letzte Abschnitt mit mindestens 253 Schlusskursen (später nachgestellt, siehe Ergebnis), sonst endet die Reihe wie bisher am Sprung. (2) BEP bekam eine neue SEC-Nummer ohne Zahlen. Trägt die Namensliste eine später vergebene Nummer als die CIK-Karte, werden beide zusammen gelesen (`weitere` in `index-breit.json`). Die Bedingung selbst bleibt unverändert.
- **Vergleichslauf:** `merkmale-tafel` mit `phase=JJJJ-MM-TT` baut die Tafeln bis zu diesem Monatsschluss. Bei ausländischen Firmen gelten Währung und Regelwerk des jüngsten Berichts.
- **Veröffentlichte Monate bleiben stehen (01.01.2027):** Der Vergleich zeigte, dass jede Neuberechnung die ganze Rückrechnung verschiebt, weil nachgereichte SEC-Zahlen und die Aktienliste sich ändern: Bilanz-Depot 102.299 auf 107.987 Euro, die zehn besten 404.283 auf 285.196 Euro, bei fast gleichem heutigem Bestand (102 und 103 Aktien, zehn beste identisch). `build-bericht-kurs.mjs` übernimmt deshalb die veröffentlichten Werte und hängt nur neue Monate an. Neu gerechnet wird nur mit `--neu=1` nach einer Änderung der Methode und mit Owner-Freigabe. Die Zahl der zehn besten hängt damit stark an kleinen Datenunterschieden; das ist bei ihrer Einordnung zu nennen.

**Ergebnis Y (Läufe 53165708541 und 53170886553, 01.01.2027, Stichtag 30.11.2026): bestanden.** Die Prüfungen aus T und V bestehen auf der neuen breiten Tafel (Fünftel 0,364 / 0,425 / 0,476 / 0,529 / 0,617; auch für Banken und Jahresberichte), keine Aktie verliert ihren Score, 408 kommen dazu (3.669 auf 4.077), darunter TSMC, Novartis, HSBC, Sony, Coherent, Fifth Third und Riot. 47 Scores ändern sich um mehr als 10 Punkte; stichprobenartig geprüft liegt dort online noch der Sommerbericht vor, neu der vom Herbst (STAAR Surgical: Umsatz +111 % auf −12 %). Haupttafel, L1 und Bilanz-Depot bleiben auf dem veröffentlichten Lauf.
- **Nachgestellt:** Die Mindestlänge von 253 Schlusskursen ließ 52 Aktien des ersten Laufs wieder fallen, darunter Corteva nach der Abspaltung. Der Abschnitt nach dem letzten Sprung gilt jetzt, sobald der Titel damit in die breite Tafel kommt (10 Schlusskurse, mindestens 1 Dollar). Wirkt ab dem nächsten Monatslauf; im ersten Lauf bestanden diese Titel mit derselben Regel.
- **Weiter ohne Score:** keine 1 Dollar oder zu kurze Historie, kein Umsatz gemeldet (viele Biotechs), Börsenneulinge ohne Vorjahr und einzelne Firmen ohne Gesamtumsatz in den SEC-Daten (Meritage, APA, American Homes 4 Rent).
