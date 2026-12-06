# Modellpflege des Quant-Scores

Stand 06.12.2026 (Owner-Entscheidung „Ok sehr gut, setze das um“, 06.12.2026). Gilt ab quant-v2.5.0.
Werkzeuge: `scripts/research/quantscore/variant-pit.cjs --set monitor` (Langzeitprüfung auf PIT-Dokumenten),
`scripts/research/vorwaerts/faktor-monitor.mjs` (Vorwärtsmessung aus den Faktor-Snapshots). Registrierung:
[PROTOKOLL §4t](../research/backtest2/PROTOKOLL.md).

## 1. Kurzfassung (Text für Außenkommunikation, ohne Renditeaussage)

> **Wie Vision Universe seinen Quant-Score pflegt**
>
> Der Quant-Score fasst sieben Faktoren zusammen: Momentum, Profitabilität, Qualität, Wachstum, Bewertung, Risiko und
> Analysten-Revisionen. Wie stark jeder Faktor zählt, legt eine veröffentlichte Methodik fest. Jede Änderung trägt eine
> Versionsnummer und ein Datum.
>
> **Gewichte folgen Belegen, nicht Moden.** Die Gewichte stammen aus Prüfungen auf Daten, wie sie damals bekannt waren
> (Point-in-Time), mit Regeln, die vor jeder Rechnung festgelegt werden. Ein Faktor bekommt mehr Gewicht nur, wenn er über
> viele Jahre und auf nicht zum Lernen verwendeten Daten trägt.
>
> **Laufende Messung, feste Prüftermine.** Ein Monitor misst laufend, wie gut jeder Faktor die Entwicklung der Folgezeit
> geordnet hat. Zweimal im Jahr (Ende Juni und Ende Dezember) wird nach einer festen Regel geprüft, ob ein Gewicht angepasst
> wird. Ein einzelnes schwaches Jahr ändert nichts. Eine Änderung braucht zwei Prüfungen in Folge mit demselben Befund und ist
> auf höchstens 5 Prozentpunkte je Faktor und Prüfung begrenzt.
>
> **Nachvollziehbar.** Jede Version nennt, was sich geändert hat, warum und mit welchem Vorher-Nachher-Vergleich.
>
> Der Quant-Score ist eine Einordnung im Vergleich zu anderen Aktien, keine Empfehlung und keine Prognose. Ergebnisse aus der
> Vergangenheit sind Forschung, nicht zertifiziert.

Für Werbeunterlagen gilt die Wortwahl aus [docs/legal/WORTWAHL.md](../legal/WORTWAHL.md). Renditezahlen aus der Forschung
erscheinen nach außen nur mit Owner-Freigabe (CLAUDE.md: öffentliche Aussagen über Rendite oder Performance).

## 2. Warum feste Prüftermine statt laufender Anpassung

- **Faktoren wechseln sich ab, aber kaum vorhersagbar.** Momentum und Profitabilität hatten in den Langzeitdaten 1963–heute
  schwache Jahrzehnte und kamen zurück ([longrun/BERICHT.md](../research/longrun/BERICHT.md)). Bewertung ist seit 2008 schwach
  und war davor über 50 Jahre stark. Wer Gewichte laufend dem letzten Gewinner anpasst, steigt meist zu spät ein und aus.
- **Eigene Belege:** In Backtest 2.0 lag die Auswahl, die sich jede Runde neu an den Lernjahren ausrichtete (Fassung A),
  hinter der festen Hypothese (Fassung B); ein Marktfilter (SPY unter 200-Tage-Linie) kostete in allen 8 Einstellungen
  Rendite ([PROTOKOLL §4b](../research/backtest2/PROTOKOLL.md)).
- **Trotzdem nicht starr:** Trägt ein Faktor über mehrere Jahre keine Information mehr, soll das Modell das bemerken. Dafür
  gibt es den Monitor und die Regel unten.

## 3. Der Faktor-Monitor

| Teil | Was er misst | Wo |
|---|---|---|
| Langzeitprüfung | je Faktor allein: Rangkorrelation (IC) mit der Rendite der folgenden 12 Monate und oberes Fünftel gegen SPY; rollierend über 12, 24 und 36 Monate je Prüftermin seit 2014; dazu das Langfristmittel | `variant-pit.cjs --set monitor` (research.yml, Teil `quality-marge-pit`, Modus `quant-monitor`) |
| Vorwärtsmessung | dieselben Größen je Monat aus den täglichen, nie überschriebenen Faktor-Snapshots (ab 23.09.2026) | `node scripts/research/vorwaerts/faktor-monitor.mjs` |

Eine Prüfung am Tag R verwendet nur Ergebnisse, die an R feststanden: bei 12 Monaten Horizont Signale bis R − 12 Monate.
Die Vorwärtsmessung übernimmt die Rolle der Langzeitprüfung, sobald sie 36 abgeschlossene Monate hat; bis dahin läuft sie
daneben mit.

## 4. Die Prüfregel (je Faktor, Revisionen ausgenommen, solange keine PIT-Daten vorliegen)

| Befund | Bedingung | Folge |
|---|---|---|
| Alarm | IC über 24 Monate < 0 | Hinweis in der Prüfung; keine Gewichtsänderung |
| Signal AB | IC über 36 Monate < 0 in zwei Prüfungen hintereinander | Gewicht höchstens −5 Prozentpunkte |
| Signal AUF | IC über 36 Monate der höchste aller Faktoren **und** über dem eigenen Langfristmittel, zwei Prüfungen hintereinander | Gewicht höchstens +5 Prozentpunkte |

- Was ein Faktor abgibt oder bekommt, verteilt sich anteilig auf die übrigen Faktoren außer Revisionen; die Summe bleibt 1.
- Jede Änderung ist eine neue Version von `quant/methodology/quant-v2.json` in einem eigenen PR mit Vorher-Nachher-Vergleich
  auf denselben Eingängen (CLAUDE.md: Fachmodelle nicht nebenbei ändern) und einem Eintrag in Abschnitt 6.
- Termine: 30.06. und 31.12.; gerechnet wird in der ersten Woche danach. Ohne Signal: Eintrag „unverändert“ in Abschnitt 6.

## 5. Marktlageabhängige Gewichte (Forschung)

Geprüft wird, ob ein Score, der im Abschwung (SPY unter seiner 40-Wochen-Linie am Stichtag) defensive Gewichte nutzt
(Qualität .25, Profitabilität .25, Risiko .20, Bewertung .15, Momentum .10, Wachstum .05) und sonst die heutigen, die
künftigen Gewinner besser ordnet. Regel wie bei quant-v2.5.0: Übernahme nur, wenn der IC bei 3 und 12 Monaten nicht kleiner
ist und das obere Fünftel über 12 Monate weiter vor SPY liegt; dazu müssen mindestens 15 % der Stichtage im Abschwung liegen.

## 5a. Was der erste Lauf über die Regel selbst zeigt

Im Rückblick (Prüfungen 2016–2026) hätte die Regel häufig ausgelöst und dieselben Faktoren in beide Richtungen bewegt: Bewertung
AB 2018–2022, dann AUF Ende 2023; Risiko AUF 2016–2018, dann AB 2022–2023; Wachstum AUF 2019–2022, dann AB 2024–2025. Das ist
genau das Hinterherlaufen, vor dem Abschnitt 2 warnt. Ob die Regel einem festen Gewicht trotzdem überlegen gewesen wäre, prüft ein
eigener Rückblick-Test (die Regel angewendet ab 2016 gegen feste Gewichte, gleiche Daten). Bis zu dessen Ergebnis gilt: Signale
werden eingetragen, eine Gewichtsänderung braucht zusätzlich, dass der Rückblick-Test die Regel stützt.

## 6. Prüfprotokoll

| Prüfung | Grundlage | Befund | Folge |
|---|---|---|---|
| 22.11.2026 | Variantenprüfung §4c (Lauf 45054479353) | Momentum und Profitabilität tragen mehr als gewichtet | quant-v2.5.0 |
| 31.12.2026 (vorgezogen 06.12.2026) | Faktor-Monitor §4t, Lauf 47649505988 (176 Stichtage 2012–2025, Median 903 Titel); jüngste rechenbare Prüfung mit Ergebnissen bis 06/2025 | Momentum: Signal AUF (IC 36 M 0,108, höchster Faktor, über dem Langfristmittel 0,033, zweimal in Folge). Quality: Alarm (IC 24 M −0,014), IC 36 M weiter positiv. Übrige unverändert. Marktlage-Gewichte: nicht übernommen (Δ IC 3 M −0,0007, oberes Fünftel − SPY 12 M +0,86 % statt +1,23 %) | **unverändert quant-v2.5.0.** Das Momentum-Signal ist mit v2.5.0 (+13 Pp am 22.11.2026, auf denselben Jahren) bereits vorweggenommen; eine zweite Erhöhung würde denselben Befund doppelt zählen. Quality-Alarm: Hinweis, Wiedervorlage 30.06.2027 |
