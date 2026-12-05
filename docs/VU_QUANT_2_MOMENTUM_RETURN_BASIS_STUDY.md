# VISION UNIVERSE® QUANT 2.0 — Return-Basis-Studie über das Produktuniversum

> Erzeugt aus `quant/data/providers/return-basis-input-audit.json` und `quant/data/providers/return-basis-universe-study.json`. Dieses Dokument wird gerendert, nicht geschrieben: keine Zahl darin stammt aus einer anderen Quelle als den Artefakten.

| | |
|---|---|
| Stand der Messung | 2026-12-04T07:50:16.000Z |
| Bestand | `CANONICAL_HISTORY` |
| Studienlogik | `1.0.0` · Reihen `vu-return-series-1.0.0` · Vergleich `vu-return-basis-comparison-1.0.0` |
| Entscheidung | **PENDING_METHOD_DECISION** |

Diese Studie entscheidet nichts. Sie misst, was zwischen zwei Return-Basen wirklich passiert, damit die Entscheidung danach auf Zahlen steht statt auf fünf Titeln. Die Golden Five kommen darin ausschließlich als Regressionsfälle vor.

## 1 · Was an Daten wirklich da ist

Gemessen, nicht geschätzt. Ein Titel ohne Reihe zählt als fehlend und nicht als Null; ein Titel ohne Dividendenereignis ist etwas anderes als einer ohne Dividendenspalte.

| Größe | Titel |
|---|---:|
| `CANONICAL_PRODUCT_UNIVERSE` | 5.790 |
| `CANONICAL_HISTORY_UNIVERSE` | 5.789 |
| `RAW_CLOSE_AVAILABLE` | 5.789 |
| `SPLIT_FACTOR_AVAILABLE` | 5.789 |
| `DIVIDEND_COLUMN_AVAILABLE` | 5.789 |
| `DIVIDEND_EVENTS_AVAILABLE` | 2.891 |
| `ADJUSTED_CLOSE_AVAILABLE` | 5.789 |
| `TRADING_DATES_AVAILABLE` | 5.789 |
| `ADJUSTMENT_STATUS_PRESENT` | 5.789 |
| `RETURN_BASIS_IDENTIFIABLE_UNIVERSE` | 5.789 |

**Warum der Rest ausgeschlossen ist**

| Grund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

Quellen: `CANONICAL_STORE` 5.789. Bereinigungsstufe: `adjusted` 5.789.

## 2 · Die beiden Reihen

Aus **einem** Satz Bars entstehen zwei Reihen, und keine davon ist eine Umdeutung einer veröffentlichten Zahl.

- **A · `SPLIT_ADJUSTED_PRICE`** — rückwärts aus `close` und `splitFactor` rekonstruiert. Der Splitsprung fällt heraus, die Dividendenlücke bleibt stehen, weil sie am Markt wirklich passiert ist. Basis für Chart, Technical, Setup, Elliott und Kursmomentum.
- **B · `TOTAL_RETURN`** — die `adjustedClose`-Spalte, deren Gesamtrendite-Eigenschaft nachgewiesen ist. Basis für Backtest, Portfolio-Performance, Benchmark und die empirische Momentumprüfung.

Bewusst **nicht** die adjClose-Spalte für A: sie ist gesamtrenditebereinigt und trüge damit genau das in die Kursanalyse, was dort nicht hineingehört.

**Beide Basen baubar:** 5.789 Titel von 5.790 im Produktuniversum, 5.789 davon mit gefundener Reihe.

| Ausschlussgrund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

### Der Nachweis, dass Reihe B eine Gesamtrendite-Reihe ist

An einem Ex-Tag ohne Split muss gelten: `(adj_vor/close_vor) / (adj_jetzt/close_jetzt) = 1 − Dividende/close_vor`. Bei reiner Splitbereinigung stünde dort 1.

| | |
|---|---:|
| Urteil | **TOTAL_RETURN_NOT_UNIFORM** |
| geprüfte Titel | 2.881 |
| geprüfte Ereignisse | 57.720 |
| davon konsistent | 56.918 |
| schlechtester Fehler | 131,0514 % |
| Toleranz | 0,20 % |

**Nicht jeder Fehlschlag ist ein Befund.** Die Formel gilt für eine Bardividende und sonst nichts. Eine Abspaltung, eine Sachausschüttung, ein Bezugsrecht — jedes davon bereinigt der Anbieter, und keines steht vollständig in der Dividendenspalte. Deshalb wird jede Abweichung eingeordnet statt gezählt: die **implizite Ausschüttung** ist das, was die Bereinigung tatsächlich herausgenommen hat.

| Einordnung | Ereignisse | |
|---|---:|---|
| `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | 725 | bereinigt, aber nicht um den gemeldeten Barbetrag — die Signatur einer Abspaltung: der Anbieter rechnet den Wert der verteilten Anteile am Ex-Tag heraus, nicht die Zahl in der Dividendenspalte |
| `NO_ADJUSTMENT_AT_ALL` | 48 | **gar nicht bereinigt** — an diesem Tag ist die Spalte keine Gesamtrendite |
| `ADJUSTMENT_INCONSISTENT` | 23 | bereinigt, aber weit außerhalb des Bandes um die Ausschüttung — was dort herausgerechnet wurde, erklärt diese Prüfung nicht |
| `ADJUSTMENT_ON_NEIGHBOURING_DAY` | 6 | bereinigt am Nachbartag — ein Datumsversatz, keine fehlende Bereinigung |

Als *bereinigt* zählt ein Tag, dessen implizite Ausschüttung zwischen dem 0,60- und dem 1,40-fachen der gemeldeten liegt. Die Grenze entscheidet die Frage "wurde überhaupt bereinigt", nicht "stimmt der Betrag".

| Größe der Ausschüttung | `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | `ADJUSTMENT_ON_NEIGHBOURING_DAY` | `NO_ADJUSTMENT_AT_ALL` | `ADJUSTMENT_INCONSISTENT` |
|---|---:|---:|---:|---:|
| `LARGE_DISTRIBUTION` | 496 | 2 | 10 | 12 |
| `ORDINARY_DIVIDEND` | 229 | 4 | 38 | 11 |

`ORDINARY_DIVIDEND` ist eine Ausschüttung unter fünf Prozent des Kurses, `LARGE_DISTRIBUTION` alles darüber — der Sache nach meist eine Abspaltung oder Sonderausschüttung.

Betroffen sind 459 von 2.881 geprüften Titeln (15,93 %).

**Erklärt: 731 · unerklärt: 71** (0,123 % aller geprüften Ereignisse). Das Urteil steht auf den unerklärten: eine Reihe, die eine Dividende gar nicht oder nur zum Teil herausrechnet, ist an diesem Tag keine Gesamtrendite-Reihe, und keine Einordnung erklärt das weg.

Titel mit Abweichungen (erste 10 von 50 aufgezeichneten): `ref_MMM` 23/24 · `ref_DD` 23/24 · `ref_UIS` 1/3 · `ref_AXR` 5/6 · `ref_NYT` 23/24 · `ref_PHI` 23/24 · `ref_SIEB` 22/24 · `ref_SSL` 23/24 · `ref_AIRT` 16/19 · `ref_T` 23/24.

### Was die Produktion heute rechnet

Diese Frage stand im Return-Semantics-Vertrag als `UNKNOWN_UNTIL_MEASURED`. Sie ist jetzt gemessen — beantwortet, nicht entschieden.

| | |
|---|---|
| Artefakt | `quant/data/product/factor-evidence-v1` |
| Einträge | 5.733 |
| Preisbasis | `close` 5.733 |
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

Stichtag **2026-12-03**, 5.386 Titel mit ausreichender Historie.

**Ausgeschlossen, weil die Gesamtrendite-Reihe in genau diesem Fenster nicht belegt ist:**

| Stichtag | Titel im Fenster | ausgeschlossen | verglichen | betroffene Titel |
|---|---:|---:|---:|---|
| 2026-12-03 | 5.417 | 31 | 5.386 | CMCSA, THRM, FCX, DSWL, CIB, HIHO, FMX, AU, SITC, HQI, KNDI, CVI, BIP, TFII, BPOPM, CARE, VISN, FSV, NEEPN, CTVA, DCOMP, VOXR, CCNEP, BIP-P-A, BIP-P-B, RLYB, JCSE, HSHP, FER, AEBI, OCCIM |
| 2025-12-02 | 5.070 | 0 | 5.070 |  |
| 2024-11-27 | 4.849 | 0 | 4.849 |  |
| 2023-11-28 | 4.676 | 11 | 4.665 | NYT, GAP, CUZ, BNS, PKBK, OC, ACM, BRX, NFE, CDZIP, SLVM |
| 2022-11-25 | 4.492 | 0 | 4.492 |  |

Diese Titel tragen einen Bereinigungstag, den die Prüfung oben nicht erklären kann, **innerhalb** des Fensters, über das hier gerechnet wird. Ihre Gesamtrendite-Reihe ist dort nicht belegt — also hat sie in einem Vergleich beider Basen nichts verloren. Die Alternative wäre eine Toleranz gewesen; die Zahl steht hier, damit sichtbar bleibt, wie klein der Ausschluss ist. Wären es viele, taugte die Studie nichts.

Ein Faktorwert ist im Produkt kein Prozentwert, sondern ein Perzentil. Deshalb ist die Rangverschiebung die Messung und der Wertunterschied nur der Zwischenschritt.

| Messgröße | `UNIVERSE_N` | ρ | Median Rang | P90 | P95 | Max | ≥1 Pz | ≥5 Pz | ≥10 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `3M` | 5.386 | 0,9935 | 26 | 107 | 135 | 5.340 | 1.754 | 67 | 15 | 18 / 18 |
| `6M` | 5.386 | 0,9936 | 31,5 | 146 | 179,8 | 5.299 | 1.977 | 132 | 21 | 12 / 12 |
| `12M` | 5.386 | 0,9917 | 46 | 205 | 257,8 | 5.056 | 2.557 | 254 | 36 | 21 / 21 |
| `12M-1M` | 5.386 | 0,9936 | 48 | 202 | 264 | 4.845 | 2.566 | 259 | 36 | 18 / 18 |
| `RELATIVE_STRENGTH` | 5.386 | 0,9917 | 46 | 205 | 257,8 | 5.056 | 2.557 | 254 | 36 | 21 / 21 |

`ρ` ist die Spearman-Rangkorrelation zwischen beiden Basen, `Pz` Perzentilpunkte, `Dezil ab/zu` der Wechsel im obersten Zehntel. Aus einem Median allein folgt nichts: ein Median von null Rängen und ein P95 von mehreren hundert sind gleichzeitig wahr, und nur der zweite Wert entscheidet, ob ein Titel aus dem obersten Dezil fällt.

**Die größten Perzentilbewegungen** (Messgröße `12M-1M`, die schwerste Momentumkomponente der Produktion)

| Titel | Sektor | Segment | Rendite Kurs | Rendite gesamt | Pz Kurs | Pz gesamt | Δ Pz | Δ Rang |
|---|---|---|---:|---:|---:|---:|---:|---:|
| ZONE | D · Manufacturing | `NO_DIVIDEND` | -69,6 % | 1.721,5 % | 9,9 | 99,9 | 90,0 | -4.845 |
| AZTR | D · Manufacturing | `NO_DIVIDEND` | -74,7 % | 152,7 % | 8,4 | 98,3 | 89,9 | -4.839 |
| SACH | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -22,1 % | 30,7 % | 32,2 | 79,6 | 47,4 | -2.552 |
| YARW | D · Manufacturing | `HIGH_YIELD` | 2,7 % | 83,9 % | 57,8 | 95,0 | 37,2 | -2.004 |
| TASK | I · Services | `HIGH_YIELD` | -29,5 % | 9,9 % | 27,6 | 63,1 | 35,4 | -1.908 |
| RILY | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -2,1 % | 42,8 % | 51,8 | 85,9 | 34,2 | -1.841 |
| AD | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -32,8 % | 3,9 % | 25,9 | 56,2 | 30,3 | -1.634 |
| TORO | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | 12,0 % | 125,6 % | 67,3 | 97,6 | 30,3 | -1.633 |
| TLF | D · Manufacturing | `HIGH_YIELD` | -16,5 % | 10,2 % | 36,5 | 63,5 | 27,0 | -1.454 |
| NLOP | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -69,3 % | -12,8 % | 10,1 | 36,9 | 26,8 | -1.445 |
| PDX | (unclassified) | `HIGH_YIELD` | -2,1 % | 22,0 % | 51,8 | 73,8 | 22,0 | -1.184 |
| TDS | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -10,1 % | 11,2 % | 43,5 | 64,5 | 21,1 | -1.134 |
| VOC | B · Mining | `HIGH_YIELD` | 1,7 % | 25,6 % | 56,3 | 76,2 | 19,9 | -1.070 |
| BCAT | (unclassified) | `HIGH_YIELD` | -5,8 % | 13,9 % | 48,1 | 67,2 | 19,1 | -1.027 |
| MIDD | D · Manufacturing | `HIGH_YIELD` | 4,7 % | 31,0 % | 60,8 | 79,8 | 19,0 | -1.022 |

## 6 · Dividendenschieflage

Segmentiert nach nachlaufender Zwölfmonatsrendite: jede Ausschüttung gegen den Kurs **ihres** Tages, die Quotienten summiert — splitfest ohne Bereinigung.

**`12M-1M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.019 | 0,00 % | 31 | -0,58 | 3,76 |
| `LOW_YIELD` | 708 | 0,97 % | 45 | -0,83 | 3,00 |
| `MEDIUM_YIELD` | 643 | 2,85 % | -14 | 0,26 | 1,65 |
| `HIGH_YIELD` | 1.016 | 6,25 % | -154 | 2,86 | 9,05 |

**`12M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.019 | 0,00 % | 29 | -0,54 | 3,84 |
| `LOW_YIELD` | 708 | 1,15 % | 46 | -0,85 | 3,21 |
| `MEDIUM_YIELD` | 643 | 3,19 % | -17 | 0,32 | 1,52 |
| `HIGH_YIELD` | 1.016 | 6,60 % | -147 | 2,73 | 8,67 |

## 7 · Sektorschieflage

Klassifikation: **SIC_DIVISION**, aus `quant/data/product/factor-evidence-v1 (peer.industry) via quant/engines/sic-peer-taxonomy.js`. Das Feld 'sector' der Universumsdatei ist fuer rund hundert von knapp siebentausend Titeln gefuellt. Die SIC-Zuordnung ist die Klassifikation, ueber die auch die Peerperzentile des Produkts laufen.

**Die acht benannten Sektoren des Auftrags**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 462 | 6,08 % | -167 | 3,09 | 9,11 |
| REITs | 186 | 5,60 % | -119 | 2,20 | 8,20 |
| Utilities | 141 | 2,71 % | 1 | -0,02 | 3,97 |
| Energy | 147 | 2,09 % | 2 | -0,04 | 5,58 |
| Consumer Staples | 113 | 0,70 % | 3 | -0,06 | 3,36 |
| Real Estate | 67 | 0,00 % | 8 | -0,15 | 8,16 |
| Financials | 872 | 1,46 % | 9 | -0,17 | 4,09 |
| Health Care | 917 | 0,00 % | 21 | -0,38 | 3,74 |
| Materials | 292 | 0,00 % | 22 | -0,41 | 3,50 |
| (other) | 490 | 0,00 % | 23 | -0,43 | 3,67 |
| Communication | 126 | 0,00 % | 24 | -0,45 | 3,90 |
| Consumer Discretionary | 424 | 0,00 % | 27 | -0,50 | 3,60 |
| Industrials | 434 | 0,00 % | 29 | -0,54 | 3,75 |
| Technology | 715 | 0,00 % | 30 | -0,56 | 3,73 |

> Einteilung `AUDIT_LOCAL_SIC_RANGES`. Gilt nur fuer diese Studie und ist keine Produkttaxonomie. Die Bereiche stehen hier, damit jede Zuordnung nachrechenbar ist. Die SIC-Bereiche: Energy 1200–1399/2900–2999/4600–4619 · Utilities 4900–4991 · REITs 6798 · Financials 6000–6499/6700–6797/6799 · Real Estate 6500–6599 · Health Care 2833–2836/3826/3841–3851/8000–8099 · Technology 3570–3579/3600–3699/7370–7379 · Communication 2700–2799/4800–4899/7800–7841 · Materials 1000–1099/1400–1499/2600–2699/2800–2824/2840–2899/3200–3399 · Consumer Staples 2000–2199/2825–2832/5400–5499/5912 · Consumer Discretionary 2200–2399/3700–3799/5200–5399/5500–5911/5913–5999/7000–7099/7900–7999 · Industrials 1500–1799/3400–3569/3580–3599/3710–3728/4000–4599/4620–4799/8700–8748.

**Die Peertaxonomie des Produkts (SIC-Division)**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 462 | 6,08 % | -167 | 3,09 | 9,11 |
| H · Finance, Insurance, And Real Estate | 1.125 | 1,96 % | 2 | -0,04 | 5,94 |
| E · Transportation, Communications, Electric, Gas, And Sanitary Services | 388 | 1,34 % | 8 | -0,14 | 4,31 |
| F · Wholesale Trade | 100 | 0,00 % | 21 | -0,39 | 3,62 |
| D · Manufacturing | 1.904 | 0,00 % | 22 | -0,41 | 3,64 |
| B · Mining | 239 | 0,00 % | 23 | -0,43 | 3,98 |
| I · Services | 873 | 0,00 % | 27 | -0,50 | 3,73 |
| G · Retail Trade | 218 | 0,00 % | 29 | -0,54 | 3,56 |
| A · Agriculture, Forestry, And Fishing | 18 | 0,00 % | 44 | -0,81 | 3,65 |
| C · Construction | 59 | 0,00 % | 48 | -0,89 | 3,56 |

Sektoren mit weniger als zehn Titeln sind ausgelassen: aus vier Titeln einen Sektorbefund zu machen wäre eine Zahl ohne Aussage.

## 8 · Strategiewirkung

Die Momentumnote wird auf beiden Basen aus denselben sechs Komponenten und denselben Gewichten wie in der Produktion nachgebaut, aber nur auf Universumsperzentilen — die Produktion mischt zusätzlich Peergruppen dazu. Wie nah die Simulation an der veröffentlichten Note liegt, steht daneben; ohne diese Zahl wäre die Strategiewirkung eine Behauptung über ein ungeprüftes Modell.

| | |
|---|---:|
| Grundlage | `EVIDENCE_AT_OR_BEFORE_CUTOFF` |
| veröffentlichtes Evidence vom | 2026-12-03 (0 Tage nach dem Stichtag) |
| ausgeschlossen, weil Fundamentaldaten erst nach dem Stichtag öffentlich | 0 |
| ρ Simulation (Gesamtrendite) zur veröffentlichten Note | 0,9486 |
| ρ Simulation (Kursrendite) zur veröffentlichten Note | 0,9562 |
| bewertete Titel: veröffentlicht / Kurs / gesamt | 4.762 / 5.386 / 5.386 |

**Die Momentumnote selbst, Kurs gegen gesamt:** ρ 0,9932 · Median 48 Ränge · P95 268 · Maximum 5.017 · 267 Titel bewegen sich um mindestens 5 Perzentilpunkte, 48 um mindestens 10.

| Strategie | Treffer auf Kursrendite | auf Gesamtrendite | fallen heraus | kommen hinzu | Wechselanteil |
|---|---:|---:|---:|---:|---:|
| Momentum Leader (`momentum-leader`) | 388 | 382 | 14 | 8 | 5,7 % |
| Quality Momentum (`quality-momentum`) | 41 | 41 | 2 | 2 | 9,8 % |
| Future Leader (`future-leader`) | 22 | 20 | 2 | 0 | 9,1 % |
| Value Momentum (`value-momentum`) | 217 | 210 | 12 | 5 | 7,8 % |

Keine Produktionsstrategie wurde dabei überschrieben. Die Simulation läuft neben der Produktion.

## 9 · Historische Robustheit

Derselbe Vergleich an mehreren Stichtagen. Jeder Stichtag sieht ausschließlich Bars bis zu seinem eigenen Datum.

| Stichtag | Handelstage zurück | Titel | ρ `12M-1M` | Median Rang | P95 | ≥5 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---|
| 2026-12-03 | 0 | 5.386 | 0,9936 | 48 | 264 | 259 | 18 / 18 |
| 2025-12-02 | 252 | 5.070 | 0,9928 | 48 | 312 | 512 | 7 / 7 |
| 2024-11-27 | 504 | 4.849 | 0,9925 | 48 | 295 | 501 | 15 / 15 |
| 2023-11-28 | 756 | 4.665 | 0,9475 | 76 | 272,8 | 324 | 58 / 58 |
| 2022-11-25 | 1.008 | 4.492 | 0,9956 | 35 | 202 | 178 | 20 / 20 |

An den historischen Stichtagen gibt es **keine** Strategiewirkung: die nicht-momentumbasierten Faktornoten liegen nur zu einem Stichtag vor, und sie auf ein früheres Datum zu legen wäre Future Leakage. Dort steht `PUBLISHED_FACTOR_EVIDENCE_IS_NOT_POINT_IN_TIME` statt einer Zahl.

## 10 · Maschinenlesbarer Stand

| Flag | Wert |
|---|---|
| `FULL_UNIVERSE_RETURN_AUDIT` | `PASS` |
| `DUAL_RETURN_SERIES_CAPABLE_UNIVERSE` | `5789` |
| `PRICE_VS_TOTAL_RANK_CORRELATION` | `3M` 0,9935 · `6M` 0,9936 · `12M` 0,9917 · `12M-1M` 0,9936 · `RELATIVE_STRENGTH` 0,9917 |
| `DIVIDEND_BIAS` | `MEASURED` |
| `SECTOR_BIAS` | `MEASURED` |
| `STRATEGY_IMPACT` | `MEASURED` |
| `HISTORICAL_ROBUSTNESS` | `MEASURED` |
| `UNEXPLAINED_ADJUSTMENTS_INSIDE_COMPARISON_WINDOW` | `0` |
| `EXCLUDED_FOR_UNEXPLAINED_ADJUSTMENT` | `42` |
| `METHODOLOGY_DECISION_READY` | `FAIL` |
| `QUANT_V2_MOMENTUM_RETURN_BASIS` | `PENDING_METHOD_DECISION` |

Artefakte: `quant/data/providers/return-basis-input-audit.json` · `quant/data/providers/return-basis-universe-study.json`

## 11 · Die drei Alternativen

Zur Entscheidung durch den Owner. Diese Studie legt keine davon fest; `QUANT_V2_MOMENTUM_RETURN_BASIS` steht auf **PENDING_METHOD_DECISION**.

**A · Splitbereinigtes Kursmomentum.** Quant V2 Momentum rechnet auf Reihe A, wie Chart, Technical, Setup und Elliott. Ein Haus, eine Kursbasis; die Momentumnote ist dann dieselbe Bewegung, die der Nutzer im Chart sieht. Preis: Dividenden zählen im Momentum nicht mit, und die veröffentlichten Komponentennamen (`totalReturn12m1m`) müssten umbenannt werden, weil sie dann keine Gesamtrendite mehr sind.

**B · Gesamtrenditemomentum.** Quant V2 Momentum bleibt auf Reihe B — das ist die heute gerechnete Basis. Momentum misst dann, was ein Anleger wirklich verdient hat. Preis: zwei Komponenten der Note (`distanceTo52wHigh`, `distanceToSma200`) sind Kursstrukturmaße und stünden weiter auf einer Reihe, in der Dividenden den Abstand zum Hoch verändern.

**C · Getrennt geführt.** Kursmomentum als Faktor, Gesamtrendite als eigene, klar benannte Anlegerevidenz daneben. Der Faktor bleibt in derselben Welt wie die übrige Kursanalyse, und die Frage "was hätte ich verdient" bekommt ihre eigene Zahl statt in den Faktor hineingerechnet zu werden. Preis: zwei Größen statt einer, und die Oberfläche muss den Unterschied erklären können.

Welche Alternative die Zahlen oben stützen, steht bewusst nicht hier. Die Messung ist das Material der Entscheidung, nicht die Entscheidung.
