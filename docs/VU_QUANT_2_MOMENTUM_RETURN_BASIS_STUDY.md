# VISION UNIVERSE® QUANT 2.0 — Return-Basis-Studie über das Produktuniversum

> Erzeugt aus `quant/data/providers/return-basis-input-audit.json` und `quant/data/providers/return-basis-universe-study.json`. Dieses Dokument wird gerendert, nicht geschrieben: keine Zahl darin stammt aus einer anderen Quelle als den Artefakten.

| | |
|---|---|
| Stand der Messung | 2026-12-12T06:44:35.000Z |
| Bestand | `CANONICAL_HISTORY` |
| Studienlogik | `1.0.0` · Reihen `vu-return-series-1.0.0` · Vergleich `vu-return-basis-comparison-1.0.0` |
| Entscheidung | **PENDING_METHOD_DECISION** |

Diese Studie entscheidet nichts. Sie misst, was zwischen zwei Return-Basen wirklich passiert, damit die Entscheidung danach auf Zahlen steht statt auf fünf Titeln. Die Golden Five kommen darin ausschließlich als Regressionsfälle vor.

## 1 · Was an Daten wirklich da ist

Gemessen, nicht geschätzt. Ein Titel ohne Reihe zählt als fehlend und nicht als Null; ein Titel ohne Dividendenereignis ist etwas anderes als einer ohne Dividendenspalte.

| Größe | Titel |
|---|---:|
| `CANONICAL_PRODUCT_UNIVERSE` | 5.774 |
| `CANONICAL_HISTORY_UNIVERSE` | 5.773 |
| `RAW_CLOSE_AVAILABLE` | 5.773 |
| `SPLIT_FACTOR_AVAILABLE` | 5.773 |
| `DIVIDEND_COLUMN_AVAILABLE` | 5.773 |
| `DIVIDEND_EVENTS_AVAILABLE` | 2.888 |
| `ADJUSTED_CLOSE_AVAILABLE` | 5.773 |
| `TRADING_DATES_AVAILABLE` | 5.773 |
| `ADJUSTMENT_STATUS_PRESENT` | 5.773 |
| `RETURN_BASIS_IDENTIFIABLE_UNIVERSE` | 5.773 |

**Warum der Rest ausgeschlossen ist**

| Grund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

Quellen: `CANONICAL_STORE` 5.773. Bereinigungsstufe: `adjusted` 5.773.

## 2 · Die beiden Reihen

Aus **einem** Satz Bars entstehen zwei Reihen, und keine davon ist eine Umdeutung einer veröffentlichten Zahl.

- **A · `SPLIT_ADJUSTED_PRICE`** — rückwärts aus `close` und `splitFactor` rekonstruiert. Der Splitsprung fällt heraus, die Dividendenlücke bleibt stehen, weil sie am Markt wirklich passiert ist. Basis für Chart, Technical, Setup, Elliott und Kursmomentum.
- **B · `TOTAL_RETURN`** — die `adjustedClose`-Spalte, deren Gesamtrendite-Eigenschaft nachgewiesen ist. Basis für Backtest, Portfolio-Performance, Benchmark und die empirische Momentumprüfung.

Bewusst **nicht** die adjClose-Spalte für A: sie ist gesamtrenditebereinigt und trüge damit genau das in die Kursanalyse, was dort nicht hineingehört.

**Beide Basen baubar:** 5.773 Titel von 5.774 im Produktuniversum, 5.773 davon mit gefundener Reihe.

| Ausschlussgrund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

### Der Nachweis, dass Reihe B eine Gesamtrendite-Reihe ist

An einem Ex-Tag ohne Split muss gelten: `(adj_vor/close_vor) / (adj_jetzt/close_jetzt) = 1 − Dividende/close_vor`. Bei reiner Splitbereinigung stünde dort 1.

| | |
|---|---:|
| Urteil | **TOTAL_RETURN_NOT_UNIFORM** |
| geprüfte Titel | 2.878 |
| geprüfte Ereignisse | 57.712 |
| davon konsistent | 56.907 |
| schlechtester Fehler | 131,0514 % |
| Toleranz | 0,20 % |

**Nicht jeder Fehlschlag ist ein Befund.** Die Formel gilt für eine Bardividende und sonst nichts. Eine Abspaltung, eine Sachausschüttung, ein Bezugsrecht — jedes davon bereinigt der Anbieter, und keines steht vollständig in der Dividendenspalte. Deshalb wird jede Abweichung eingeordnet statt gezählt: die **implizite Ausschüttung** ist das, was die Bereinigung tatsächlich herausgenommen hat.

| Einordnung | Ereignisse | |
|---|---:|---|
| `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | 725 | bereinigt, aber nicht um den gemeldeten Barbetrag — die Signatur einer Abspaltung: der Anbieter rechnet den Wert der verteilten Anteile am Ex-Tag heraus, nicht die Zahl in der Dividendenspalte |
| `NO_ADJUSTMENT_AT_ALL` | 51 | **gar nicht bereinigt** — an diesem Tag ist die Spalte keine Gesamtrendite |
| `ADJUSTMENT_INCONSISTENT` | 23 | bereinigt, aber weit außerhalb des Bandes um die Ausschüttung — was dort herausgerechnet wurde, erklärt diese Prüfung nicht |
| `ADJUSTMENT_ON_NEIGHBOURING_DAY` | 6 | bereinigt am Nachbartag — ein Datumsversatz, keine fehlende Bereinigung |

Als *bereinigt* zählt ein Tag, dessen implizite Ausschüttung zwischen dem 0,60- und dem 1,40-fachen der gemeldeten liegt. Die Grenze entscheidet die Frage "wurde überhaupt bereinigt", nicht "stimmt der Betrag".

| Größe der Ausschüttung | `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | `ADJUSTMENT_ON_NEIGHBOURING_DAY` | `NO_ADJUSTMENT_AT_ALL` | `ADJUSTMENT_INCONSISTENT` |
|---|---:|---:|---:|---:|
| `LARGE_DISTRIBUTION` | 495 | 2 | 11 | 12 |
| `ORDINARY_DIVIDEND` | 230 | 4 | 40 | 11 |

`ORDINARY_DIVIDEND` ist eine Ausschüttung unter fünf Prozent des Kurses, `LARGE_DISTRIBUTION` alles darüber — der Sache nach meist eine Abspaltung oder Sonderausschüttung.

Betroffen sind 459 von 2.878 geprüften Titeln (15,95 %).

**Erklärt: 731 · unerklärt: 74** (0,128 % aller geprüften Ereignisse). Das Urteil steht auf den unerklärten: eine Reihe, die eine Dividende gar nicht oder nur zum Teil herausrechnet, ist an diesem Tag keine Gesamtrendite-Reihe, und keine Einordnung erklärt das weg.

Titel mit Abweichungen (erste 10 von 50 aufgezeichneten): `ref_MMM` 23/24 · `ref_DD` 23/24 · `ref_UIS` 1/3 · `ref_AXR` 5/6 · `ref_NYT` 23/24 · `ref_PHI` 23/24 · `ref_SIEB` 22/24 · `ref_SSL` 23/24 · `ref_AIRT` 16/19 · `ref_T` 23/24.

### Was die Produktion heute rechnet

Diese Frage stand im Return-Semantics-Vertrag als `UNKNOWN_UNTIL_MEASURED`. Sie ist jetzt gemessen — beantwortet, nicht entschieden.

| | |
|---|---|
| Artefakt | `quant/data/product/factor-evidence-v1` |
| Einträge | 5.706 |
| Preisbasis | `close` 5.706 |
| gemessene Quant-V2-Momentumbasis | **MIXED_OR_UNCONFIRMED** |

**Befund: Methodiktext und Rechnung sagen nicht dasselbe.**

| Komponente | Gewicht | beschrieben als | gerechnet auf |
|---|---:|---|---|
| `momentum:priceReturn12m1m` | 0,38 | split-adjusted price return T-252 to T-21 | `adjustedClose` |
| `momentum:priceReturn6m` | 0,25 | split-adjusted price return | `adjustedClose` |
| `momentum:priceReturn3m` | 0,13 | split-adjusted price return | `adjustedClose` |
| `momentum:distanceTo52wHigh` | 0,13 | (high252-current split-adjusted close)/high252 | `adjustedClose` |
| `momentum:distanceToSma200` | 0,13 | (split-adjusted close-SMA200)/SMA200 | `adjustedClose` |

Zusammen 1,00 Gewicht der Momentumnote. Solange `adjustedClose` splitbereinigt wäre, fiele das nicht auf; sie ist nachweislich gesamtrenditebereinigt, also ist es ein Unterschied. Diese Studie korrigiert ihn nicht still — er gehört in die Entscheidung.

## 3 · Keine Entscheidung aus fünf Titeln

Die Golden Five stehen im Regressionsumfang (`quant/tests/return-series.test.mjs`) und nirgends sonst. Sie prüfen die Konstruktion der beiden Reihen — den Splitsprung, die Dividendenlücke, die Richtung bei einem Dividendenzahler. Als Methodikbasis kommen sie nicht vor.

## 4 & 5 · Der Rangvergleich über das Universum

Stichtag **2026-12-11**, 5.382 Titel mit ausreichender Historie.

**Ausgeschlossen, weil die Gesamtrendite-Reihe in genau diesem Fenster nicht belegt ist:**

| Stichtag | Titel im Fenster | ausgeschlossen | verglichen | betroffene Titel |
|---|---:|---:|---:|---|
| 2026-12-11 | 5.416 | 34 | 5.382 | CMCSA, THRM, AKO-A, FCX, DSWL, CIB, HIHO, FMX, AU, SITC, HQI, KNDI, CVI, BIP, TFII, BPOPM, CARE, VISN, BWLP, CMBT, FSV, NEEPN, CTVA, DCOMP, VOXR, CCNEP, BIP-P-A, BIP-P-B, RLYB, JCSE, HSHP, FER, AEBI, OCCIM |
| 2025-12-10 | 5.064 | 0 | 5.064 |  |
| 2024-12-06 | 4.842 | 0 | 4.842 |  |
| 2023-12-06 | 4.669 | 11 | 4.658 | NYT, GAP, CUZ, BNS, PKBK, OC, ACM, BRX, NFE, CDZIP, SLVM |
| 2022-12-05 | 4.487 | 0 | 4.487 |  |

Diese Titel tragen einen Bereinigungstag, den die Prüfung oben nicht erklären kann, **innerhalb** des Fensters, über das hier gerechnet wird. Ihre Gesamtrendite-Reihe ist dort nicht belegt — also hat sie in einem Vergleich beider Basen nichts verloren. Die Alternative wäre eine Toleranz gewesen; die Zahl steht hier, damit sichtbar bleibt, wie klein der Ausschluss ist. Wären es viele, taugte die Studie nichts.

Ein Faktorwert ist im Produkt kein Prozentwert, sondern ein Perzentil. Deshalb ist die Rangverschiebung die Messung und der Wertunterschied nur der Zwischenschritt.

| Messgröße | `UNIVERSE_N` | ρ | Median Rang | P90 | P95 | Max | ≥1 Pz | ≥5 Pz | ≥10 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `3M` | 5.382 | 0,9913 | 24 | 95 | 118 | 5.316 | 1.740 | 56 | 18 | 13 / 13 |
| `6M` | 5.382 | 0,9914 | 32 | 149 | 186 | 5.290 | 1.942 | 131 | 26 | 21 / 21 |
| `12M` | 5.382 | 0,9896 | 46,5 | 206 | 265 | 5.085 | 2.503 | 261 | 41 | 18 / 18 |
| `12M-1M` | 5.382 | 0,9915 | 46 | 199 | 261,8 | 5.088 | 2.492 | 260 | 37 | 24 / 24 |
| `RELATIVE_STRENGTH` | 5.382 | 0,9896 | 46,5 | 206 | 265 | 5.085 | 2.503 | 261 | 41 | 18 / 18 |

`ρ` ist die Spearman-Rangkorrelation zwischen beiden Basen, `Pz` Perzentilpunkte, `Dezil ab/zu` der Wechsel im obersten Zehntel. Aus einem Median allein folgt nichts: ein Median von null Rängen und ein P95 von mehreren hundert sind gleichzeitig wahr, und nur der zweite Wert entscheidet, ob ein Titel aus dem obersten Dezil fällt.

**Die größten Perzentilbewegungen** (Messgröße `12M-1M`, die schwerste Momentumkomponente der Produktion)

| Titel | Sektor | Segment | Rendite Kurs | Rendite gesamt | Pz Kurs | Pz gesamt | Δ Pz | Δ Rang |
|---|---|---|---:|---:|---:|---:|---:|---:|
| NWGL | D · Manufacturing | `NO_DIVIDEND` | -97,5 % | 98,3 % | 2,0 | 96,5 | 94,6 | -5.088 |
| ZONE | D · Manufacturing | `NO_DIVIDEND` | -84,5 % | 832,9 % | 6,0 | 99,9 | 93,9 | -5.051 |
| CHOW | I · Services | `NO_DIVIDEND` | -80,5 % | 95,1 % | 7,1 | 96,3 | 89,1 | -4.795 |
| AZTR | D · Manufacturing | `NO_DIVIDEND` | -84,7 % | 52,8 % | 5,8 | 90,6 | 84,7 | -4.560 |
| TORO | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -26,0 % | 48,9 % | 30,9 | 89,3 | 58,4 | -3.143 |
| YARW | D · Manufacturing | `HIGH_YIELD` | -10,6 % | 60,0 % | 44,7 | 92,4 | 47,7 | -2.567 |
| SACH | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -29,4 % | 18,4 % | 29,2 | 72,3 | 43,1 | -2.319 |
| TASK | I · Services | `HIGH_YIELD` | -25,3 % | 16,4 % | 31,5 | 70,4 | 38,9 | -2.093 |
| RILY | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -2,8 % | 41,8 % | 53,0 | 86,8 | 33,8 | -1.820 |
| NLOP | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -63,0 % | -9,9 % | 12,8 | 41,5 | 28,7 | -1.543 |
| TLF | D · Manufacturing | `HIGH_YIELD` | -18,1 % | 8,1 % | 36,4 | 62,9 | 26,5 | -1.426 |
| MIDD | D · Manufacturing | `HIGH_YIELD` | -3,4 % | 20,9 % | 52,1 | 74,3 | 22,3 | -1.198 |
| PDX | (unclassified) | `HIGH_YIELD` | -5,4 % | 17,9 % | 50,2 | 71,7 | 21,5 | -1.158 |
| VOC | B · Mining | `HIGH_YIELD` | -1,4 % | 21,8 % | 54,6 | 75,1 | 20,5 | -1.103 |
| TDS | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -16,2 % | 3,7 % | 38,2 | 57,6 | 19,4 | -1.045 |

## 6 · Dividendenschieflage

Segmentiert nach nachlaufender Zwölfmonatsrendite: jede Ausschüttung gegen den Kurs **ihres** Tages, die Quotienten summiert — splitfest ohne Bereinigung.

**`12M-1M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.019 | 0,00 % | 36 | -0,67 | 3,70 |
| `LOW_YIELD` | 706 | 0,96 % | 50 | -0,93 | 3,16 |
| `MEDIUM_YIELD` | 640 | 2,78 % | -10 | 0,19 | 1,73 |
| `HIGH_YIELD` | 1.017 | 6,18 % | -151 | 2,81 | 8,69 |

**`12M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.019 | 0,00 % | 32 | -0,59 | 3,85 |
| `LOW_YIELD` | 706 | 1,06 % | 58 | -1,08 | 3,35 |
| `MEDIUM_YIELD` | 640 | 2,94 % | -8 | 0,15 | 1,64 |
| `HIGH_YIELD` | 1.017 | 6,46 % | -150 | 2,79 | 8,79 |

## 7 · Sektorschieflage

Klassifikation: **SIC_DIVISION**, aus `quant/data/product/factor-evidence-v1 (peer.industry) via quant/engines/sic-peer-taxonomy.js`. Das Feld 'sector' der Universumsdatei ist fuer rund hundert von knapp siebentausend Titeln gefuellt. Die SIC-Zuordnung ist die Klassifikation, ueber die auch die Peerperzentile des Produkts laufen.

**Die acht benannten Sektoren des Auftrags**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 471 | 6,00 % | -155 | 2,88 | 8,44 |
| REITs | 186 | 5,34 % | -111 | 2,06 | 8,25 |
| Utilities | 140 | 2,71 % | -6 | 0,10 | 3,84 |
| Energy | 146 | 1,92 % | 5 | -0,09 | 6,60 |
| Consumer Staples | 111 | 0,70 % | 9 | -0,17 | 3,73 |
| Financials | 875 | 1,45 % | 10 | -0,19 | 4,02 |
| Real Estate | 67 | 0,00 % | 10 | -0,19 | 6,88 |
| Communication | 125 | 0,00 % | 14 | -0,26 | 4,31 |
| Health Care | 915 | 0,00 % | 21 | -0,39 | 3,62 |
| (other) | 489 | 0,00 % | 27 | -0,50 | 3,72 |
| Consumer Discretionary | 422 | 0,00 % | 27 | -0,50 | 3,62 |
| Materials | 293 | 0,00 % | 30 | -0,56 | 3,67 |
| Technology | 710 | 0,00 % | 31 | -0,58 | 3,74 |
| Industrials | 432 | 0,00 % | 32 | -0,59 | 3,65 |

> Einteilung `AUDIT_LOCAL_SIC_RANGES`. Gilt nur fuer diese Studie und ist keine Produkttaxonomie. Die Bereiche stehen hier, damit jede Zuordnung nachrechenbar ist. Die SIC-Bereiche: Energy 1200–1399/2900–2999/4600–4619 · Utilities 4900–4991 · REITs 6798 · Financials 6000–6499/6700–6797/6799 · Real Estate 6500–6599 · Health Care 2833–2836/3826/3841–3851/8000–8099 · Technology 3570–3579/3600–3699/7370–7379 · Communication 2700–2799/4800–4899/7800–7841 · Materials 1000–1099/1400–1499/2600–2699/2800–2824/2840–2899/3200–3399 · Consumer Staples 2000–2199/2825–2832/5400–5499/5912 · Consumer Discretionary 2200–2399/3700–3799/5200–5399/5500–5911/5913–5999/7000–7099/7900–7999 · Industrials 1500–1799/3400–3569/3580–3599/3710–3728/4000–4599/4620–4799/8700–8748.

**Die Peertaxonomie des Produkts (SIC-Division)**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 471 | 6,00 % | -155 | 2,88 | 8,44 |
| H · Finance, Insurance, And Real Estate | 1.128 | 1,93 % | 4 | -0,07 | 5,98 |
| E · Transportation, Communications, Electric, Gas, And Sanitary Services | 384 | 1,38 % | 7 | -0,13 | 5,05 |
| F · Wholesale Trade | 101 | 0,00 % | 24 | -0,45 | 3,79 |
| D · Manufacturing | 1.899 | 0,00 % | 26 | -0,48 | 3,64 |
| G · Retail Trade | 215 | 0,00 % | 26 | -0,48 | 3,65 |
| B · Mining | 238 | 0,00 % | 26 | -0,49 | 4,12 |
| I · Services | 869 | 0,00 % | 27 | -0,50 | 3,74 |
| A · Agriculture, Forestry, And Fishing | 18 | 0,00 % | 34 | -0,62 | 3,58 |
| C · Construction | 59 | 0,00 % | 61 | -1,13 | 3,70 |

Sektoren mit weniger als zehn Titeln sind ausgelassen: aus vier Titeln einen Sektorbefund zu machen wäre eine Zahl ohne Aussage.

## 8 · Strategiewirkung

Die Momentumnote wird auf beiden Basen aus denselben sechs Komponenten und denselben Gewichten wie in der Produktion nachgebaut, aber nur auf Universumsperzentilen — die Produktion mischt zusätzlich Peergruppen dazu. Wie nah die Simulation an der veröffentlichten Note liegt, steht daneben; ohne diese Zahl wäre die Strategiewirkung eine Behauptung über ein ungeprüftes Modell.

| | |
|---|---:|
| Grundlage | `EVIDENCE_AT_OR_BEFORE_CUTOFF` |
| veröffentlichtes Evidence vom | 2026-12-11 (0 Tage nach dem Stichtag) |
| ausgeschlossen, weil Fundamentaldaten erst nach dem Stichtag öffentlich | 0 |
| ρ Simulation (Gesamtrendite) zur veröffentlichten Note | 0,9505 |
| ρ Simulation (Kursrendite) zur veröffentlichten Note | 0,9598 |
| bewertete Titel: veröffentlicht / Kurs / gesamt | 4.748 / 5.382 / 5.382 |

**Die Momentumnote selbst, Kurs gegen gesamt:** ρ 0,9915 · Median 46 Ränge · P95 270,5 · Maximum 5.222 · 272 Titel bewegen sich um mindestens 5 Perzentilpunkte, 52 um mindestens 10.

| Strategie | Treffer auf Kursrendite | auf Gesamtrendite | fallen heraus | kommen hinzu | Wechselanteil |
|---|---:|---:|---:|---:|---:|
| Momentum Leader (`momentum-leader`) | 407 | 403 | 17 | 13 | 7,4 % |
| Quality Momentum (`quality-momentum`) | 41 | 39 | 2 | 0 | 4,9 % |
| Future Leader (`future-leader`) | 21 | 20 | 2 | 1 | 14,3 % |
| Value Momentum (`value-momentum`) | 197 | 190 | 13 | 6 | 9,6 % |

Keine Produktionsstrategie wurde dabei überschrieben. Die Simulation läuft neben der Produktion.

## 9 · Historische Robustheit

Derselbe Vergleich an mehreren Stichtagen. Jeder Stichtag sieht ausschließlich Bars bis zu seinem eigenen Datum.

| Stichtag | Handelstage zurück | Titel | ρ `12M-1M` | Median Rang | P95 | ≥5 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---|
| 2026-12-11 | 0 | 5.382 | 0,9915 | 46 | 261,8 | 260 | 24 / 24 |
| 2025-12-10 | 252 | 5.064 | 0,9930 | 46 | 301,8 | 462 | 11 / 11 |
| 2024-12-06 | 504 | 4.842 | 0,9928 | 45 | 293 | 422 | 8 / 8 |
| 2023-12-06 | 756 | 4.658 | 0,9389 | 80 | 285,5 | 474 | 63 / 63 |
| 2022-12-05 | 1.008 | 4.487 | 0,9961 | 34 | 194 | 167 | 20 / 20 |

An den historischen Stichtagen gibt es **keine** Strategiewirkung: die nicht-momentumbasierten Faktornoten liegen nur zu einem Stichtag vor, und sie auf ein früheres Datum zu legen wäre Future Leakage. Dort steht `PUBLISHED_FACTOR_EVIDENCE_IS_NOT_POINT_IN_TIME` statt einer Zahl.

## 10 · Maschinenlesbarer Stand

| Flag | Wert |
|---|---|
| `FULL_UNIVERSE_RETURN_AUDIT` | `PASS` |
| `DUAL_RETURN_SERIES_CAPABLE_UNIVERSE` | `5773` |
| `PRICE_VS_TOTAL_RANK_CORRELATION` | `3M` 0,9913 · `6M` 0,9914 · `12M` 0,9896 · `12M-1M` 0,9915 · `RELATIVE_STRENGTH` 0,9896 |
| `DIVIDEND_BIAS` | `MEASURED` |
| `SECTOR_BIAS` | `MEASURED` |
| `STRATEGY_IMPACT` | `MEASURED` |
| `HISTORICAL_ROBUSTNESS` | `MEASURED` |
| `UNEXPLAINED_ADJUSTMENTS_INSIDE_COMPARISON_WINDOW` | `0` |
| `EXCLUDED_FOR_UNEXPLAINED_ADJUSTMENT` | `45` |
| `METHODOLOGY_DECISION_READY` | `FAIL` |
| `QUANT_V2_MOMENTUM_RETURN_BASIS` | `PENDING_METHOD_DECISION` |

Artefakte: `quant/data/providers/return-basis-input-audit.json` · `quant/data/providers/return-basis-universe-study.json`

## 11 · Die drei Alternativen

Zur Entscheidung durch den Owner. Diese Studie legt keine davon fest; `QUANT_V2_MOMENTUM_RETURN_BASIS` steht auf **PENDING_METHOD_DECISION**.

**A · Splitbereinigtes Kursmomentum.** Quant V2 Momentum rechnet auf Reihe A, wie Chart, Technical, Setup und Elliott. Ein Haus, eine Kursbasis; die Momentumnote ist dann dieselbe Bewegung, die der Nutzer im Chart sieht. Preis: Dividenden zählen im Momentum nicht mit, und die veröffentlichten Komponentennamen (`totalReturn12m1m`) müssten umbenannt werden, weil sie dann keine Gesamtrendite mehr sind.

**B · Gesamtrenditemomentum.** Quant V2 Momentum bleibt auf Reihe B — das ist die heute gerechnete Basis. Momentum misst dann, was ein Anleger wirklich verdient hat. Preis: zwei Komponenten der Note (`distanceTo52wHigh`, `distanceToSma200`) sind Kursstrukturmaße und stünden weiter auf einer Reihe, in der Dividenden den Abstand zum Hoch verändern.

**C · Getrennt geführt.** Kursmomentum als Faktor, Gesamtrendite als eigene, klar benannte Anlegerevidenz daneben. Der Faktor bleibt in derselben Welt wie die übrige Kursanalyse, und die Frage "was hätte ich verdient" bekommt ihre eigene Zahl statt in den Faktor hineingerechnet zu werden. Preis: zwei Größen statt einer, und die Oberfläche muss den Unterschied erklären können.

Welche Alternative die Zahlen oben stützen, steht bewusst nicht hier. Die Messung ist das Material der Entscheidung, nicht die Entscheidung.
