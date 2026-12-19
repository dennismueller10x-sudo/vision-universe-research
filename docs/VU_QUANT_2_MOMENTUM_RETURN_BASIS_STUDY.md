# VISION UNIVERSE® QUANT 2.0 — Return-Basis-Studie über das Produktuniversum

> Erzeugt aus `quant/data/providers/return-basis-input-audit.json` und `quant/data/providers/return-basis-universe-study.json`. Dieses Dokument wird gerendert, nicht geschrieben: keine Zahl darin stammt aus einer anderen Quelle als den Artefakten.

| | |
|---|---|
| Stand der Messung | 2026-12-19T13:15:42.000Z |
| Bestand | `CANONICAL_HISTORY` |
| Studienlogik | `1.0.0` · Reihen `vu-return-series-1.0.0` · Vergleich `vu-return-basis-comparison-1.0.0` |
| Entscheidung | **PENDING_METHOD_DECISION** |

Diese Studie entscheidet nichts. Sie misst, was zwischen zwei Return-Basen wirklich passiert, damit die Entscheidung danach auf Zahlen steht statt auf fünf Titeln. Die Golden Five kommen darin ausschließlich als Regressionsfälle vor.

## 1 · Was an Daten wirklich da ist

Gemessen, nicht geschätzt. Ein Titel ohne Reihe zählt als fehlend und nicht als Null; ein Titel ohne Dividendenereignis ist etwas anderes als einer ohne Dividendenspalte.

| Größe | Titel |
|---|---:|
| `CANONICAL_PRODUCT_UNIVERSE` | 5.759 |
| `CANONICAL_HISTORY_UNIVERSE` | 5.758 |
| `RAW_CLOSE_AVAILABLE` | 5.758 |
| `SPLIT_FACTOR_AVAILABLE` | 5.758 |
| `DIVIDEND_COLUMN_AVAILABLE` | 5.758 |
| `DIVIDEND_EVENTS_AVAILABLE` | 2.888 |
| `ADJUSTED_CLOSE_AVAILABLE` | 5.758 |
| `TRADING_DATES_AVAILABLE` | 5.758 |
| `ADJUSTMENT_STATUS_PRESENT` | 5.758 |
| `RETURN_BASIS_IDENTIFIABLE_UNIVERSE` | 5.758 |

**Warum der Rest ausgeschlossen ist**

| Grund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

Quellen: `CANONICAL_STORE` 5.758. Bereinigungsstufe: `adjusted` 5.758.

## 2 · Die beiden Reihen

Aus **einem** Satz Bars entstehen zwei Reihen, und keine davon ist eine Umdeutung einer veröffentlichten Zahl.

- **A · `SPLIT_ADJUSTED_PRICE`** — rückwärts aus `close` und `splitFactor` rekonstruiert. Der Splitsprung fällt heraus, die Dividendenlücke bleibt stehen, weil sie am Markt wirklich passiert ist. Basis für Chart, Technical, Setup, Elliott und Kursmomentum.
- **B · `TOTAL_RETURN`** — die `adjustedClose`-Spalte, deren Gesamtrendite-Eigenschaft nachgewiesen ist. Basis für Backtest, Portfolio-Performance, Benchmark und die empirische Momentumprüfung.

Bewusst **nicht** die adjClose-Spalte für A: sie ist gesamtrenditebereinigt und trüge damit genau das in die Kursanalyse, was dort nicht hineingehört.

**Beide Basen baubar:** 5.758 Titel von 5.759 im Produktuniversum, 5.758 davon mit gefundener Reihe.

| Ausschlussgrund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

### Der Nachweis, dass Reihe B eine Gesamtrendite-Reihe ist

An einem Ex-Tag ohne Split muss gelten: `(adj_vor/close_vor) / (adj_jetzt/close_jetzt) = 1 − Dividende/close_vor`. Bei reiner Splitbereinigung stünde dort 1.

| | |
|---|---:|
| Urteil | **TOTAL_RETURN_NOT_UNIFORM** |
| geprüfte Titel | 2.878 |
| geprüfte Ereignisse | 57.760 |
| davon konsistent | 56.952 |
| schlechtester Fehler | 131,0514 % |
| Toleranz | 0,20 % |

**Nicht jeder Fehlschlag ist ein Befund.** Die Formel gilt für eine Bardividende und sonst nichts. Eine Abspaltung, eine Sachausschüttung, ein Bezugsrecht — jedes davon bereinigt der Anbieter, und keines steht vollständig in der Dividendenspalte. Deshalb wird jede Abweichung eingeordnet statt gezählt: die **implizite Ausschüttung** ist das, was die Bereinigung tatsächlich herausgenommen hat.

| Einordnung | Ereignisse | |
|---|---:|---|
| `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | 730 | bereinigt, aber nicht um den gemeldeten Barbetrag — die Signatur einer Abspaltung: der Anbieter rechnet den Wert der verteilten Anteile am Ex-Tag heraus, nicht die Zahl in der Dividendenspalte |
| `NO_ADJUSTMENT_AT_ALL` | 49 | **gar nicht bereinigt** — an diesem Tag ist die Spalte keine Gesamtrendite |
| `ADJUSTMENT_INCONSISTENT` | 23 | bereinigt, aber weit außerhalb des Bandes um die Ausschüttung — was dort herausgerechnet wurde, erklärt diese Prüfung nicht |
| `ADJUSTMENT_ON_NEIGHBOURING_DAY` | 6 | bereinigt am Nachbartag — ein Datumsversatz, keine fehlende Bereinigung |

Als *bereinigt* zählt ein Tag, dessen implizite Ausschüttung zwischen dem 0,60- und dem 1,40-fachen der gemeldeten liegt. Die Grenze entscheidet die Frage "wurde überhaupt bereinigt", nicht "stimmt der Betrag".

| Größe der Ausschüttung | `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | `ADJUSTMENT_ON_NEIGHBOURING_DAY` | `NO_ADJUSTMENT_AT_ALL` | `ADJUSTMENT_INCONSISTENT` |
|---|---:|---:|---:|---:|
| `LARGE_DISTRIBUTION` | 498 | 2 | 12 | 12 |
| `ORDINARY_DIVIDEND` | 232 | 4 | 37 | 11 |

`ORDINARY_DIVIDEND` ist eine Ausschüttung unter fünf Prozent des Kurses, `LARGE_DISTRIBUTION` alles darüber — der Sache nach meist eine Abspaltung oder Sonderausschüttung.

Betroffen sind 459 von 2.878 geprüften Titeln (15,95 %).

**Erklärt: 736 · unerklärt: 72** (0,125 % aller geprüften Ereignisse). Das Urteil steht auf den unerklärten: eine Reihe, die eine Dividende gar nicht oder nur zum Teil herausrechnet, ist an diesem Tag keine Gesamtrendite-Reihe, und keine Einordnung erklärt das weg.

Titel mit Abweichungen (erste 10 von 50 aufgezeichneten): `ref_MMM` 23/24 · `ref_DD` 23/24 · `ref_UIS` 1/3 · `ref_AXR` 5/6 · `ref_NYT` 23/24 · `ref_PHI` 23/24 · `ref_SIEB` 22/24 · `ref_SSL` 23/24 · `ref_AIRT` 16/19 · `ref_T` 23/24.

### Was die Produktion heute rechnet

Diese Frage stand im Return-Semantics-Vertrag als `UNKNOWN_UNTIL_MEASURED`. Sie ist jetzt gemessen — beantwortet, nicht entschieden.

| | |
|---|---|
| Artefakt | `quant/data/product/factor-evidence-v1` |
| Einträge | 5.677 |
| Preisbasis | `close` 5.677 |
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

Stichtag **2026-12-18**, 5.376 Titel mit ausreichender Historie.

**Ausgeschlossen, weil die Gesamtrendite-Reihe in genau diesem Fenster nicht belegt ist:**

| Stichtag | Titel im Fenster | ausgeschlossen | verglichen | betroffene Titel |
|---|---:|---:|---:|---|
| 2026-12-18 | 5.409 | 33 | 5.376 | PCAR, CMCSA, THRM, AKO-A, HIHO, SITC, GJS, KNDI, CVI, GJP, GJR, BIP, TFII, BPOPM, CARE, VISN, BWLP, FSV, CTVA, NMCO, DCOMP, TFINP, VOXR, CCNEP, BIP-P-A, BIP-P-B, RLYB, JCSE, HSHP, FER, AEBI, OCCIM, STRF |
| 2025-12-17 | 5.055 | 0 | 5.055 |  |
| 2024-12-13 | 4.835 | 0 | 4.835 |  |
| 2023-12-13 | 4.668 | 11 | 4.657 | NYT, GAP, CUZ, BNS, PKBK, OC, ACM, BRX, NFE, CDZIP, SLVM |
| 2022-12-12 | 4.493 | 0 | 4.493 |  |

Diese Titel tragen einen Bereinigungstag, den die Prüfung oben nicht erklären kann, **innerhalb** des Fensters, über das hier gerechnet wird. Ihre Gesamtrendite-Reihe ist dort nicht belegt — also hat sie in einem Vergleich beider Basen nichts verloren. Die Alternative wäre eine Toleranz gewesen; die Zahl steht hier, damit sichtbar bleibt, wie klein der Ausschluss ist. Wären es viele, taugte die Studie nichts.

Ein Faktorwert ist im Produkt kein Prozentwert, sondern ein Perzentil. Deshalb ist die Rangverschiebung die Messung und der Wertunterschied nur der Zwischenschritt.

| Messgröße | `UNIVERSE_N` | ρ | Median Rang | P90 | P95 | Max | ≥1 Pz | ≥5 Pz | ≥10 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `3M` | 5.376 | 0,9901 | 27 | 101 | 123 | 5.279 | 1.724 | 66 | 22 | 16 / 16 |
| `6M` | 5.376 | 0,9903 | 33 | 145 | 194 | 5.271 | 2.029 | 136 | 27 | 14 / 14 |
| `12M` | 5.376 | 0,9886 | 48 | 216,5 | 267 | 5.069 | 2.510 | 267 | 47 | 20 / 20 |
| `12M-1M` | 5.376 | 0,9920 | 48 | 185 | 249 | 5.019 | 2.530 | 244 | 35 | 15 / 15 |
| `RELATIVE_STRENGTH` | 5.376 | 0,9886 | 48 | 216,5 | 267 | 5.069 | 2.510 | 267 | 47 | 20 / 20 |

`ρ` ist die Spearman-Rangkorrelation zwischen beiden Basen, `Pz` Perzentilpunkte, `Dezil ab/zu` der Wechsel im obersten Zehntel. Aus einem Median allein folgt nichts: ein Median von null Rängen und ein P95 von mehreren hundert sind gleichzeitig wahr, und nur der zweite Wert entscheidet, ob ein Titel aus dem obersten Dezil fällt.

**Die größten Perzentilbewegungen** (Messgröße `12M-1M`, die schwerste Momentumkomponente der Produktion)

| Titel | Sektor | Segment | Rendite Kurs | Rendite gesamt | Pz Kurs | Pz gesamt | Δ Pz | Δ Rang |
|---|---|---|---:|---:|---:|---:|---:|---:|
| ZONE | D · Manufacturing | `NO_DIVIDEND` | -83,3 % | 899,7 % | 6,5 | 99,9 | 93,4 | -5.019 |
| NWGL | D · Manufacturing | `NO_DIVIDEND` | -97,9 % | 67,5 % | 1,8 | 94,0 | 92,2 | -4.956 |
| AZTR | D · Manufacturing | `NO_DIVIDEND` | -80,7 % | 92,5 % | 7,2 | 96,6 | 89,4 | -4.803 |
| CHOW | I · Services | `NO_DIVIDEND` | -66,1 % | 238,8 % | 12,8 | 99,5 | 86,7 | -4.658 |
| TORO | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -31,3 % | 38,3 % | 29,5 | 87,0 | 57,5 | -3.093 |
| TASK | I · Services | `HIGH_YIELD` | -21,3 % | 22,6 % | 36,0 | 78,3 | 42,3 | -2.274 |
| SACH | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -32,8 % | 7,8 % | 28,7 | 65,6 | 36,9 | -1.983 |
| TLF | D · Manufacturing | `HIGH_YIELD` | -16,3 % | 10,3 % | 40,5 | 68,4 | 27,9 | -1.499 |
| NLOP | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -72,6 % | -20,2 % | 10,3 | 35,3 | 25,0 | -1.346 |
| MIDD | D · Manufacturing | `HIGH_YIELD` | -4,7 % | 19,3 % | 53,2 | 76,1 | 22,9 | -1.228 |
| PDX | (unclassified) | `HIGH_YIELD` | -5,3 % | 18,1 % | 52,4 | 75,1 | 22,6 | -1.217 |
| VOC | B · Mining | `HIGH_YIELD` | -2,1 % | 20,9 % | 55,9 | 77,3 | 21,4 | -1.152 |
| RILY | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -35,8 % | -6,4 % | 26,9 | 48,4 | 21,4 | -1.152 |
| YARW | D · Manufacturing | `HIGH_YIELD` | -52,2 % | -14,3 % | 18,7 | 39,7 | 21,0 | -1.129 |
| BCAT | (unclassified) | `HIGH_YIELD` | -13,0 % | 7,2 % | 45,0 | 64,8 | 19,8 | -1.064 |

## 6 · Dividendenschieflage

Segmentiert nach nachlaufender Zwölfmonatsrendite: jede Ausschüttung gegen den Kurs **ihres** Tages, die Quotienten summiert — splitfest ohne Bereinigung.

**`12M-1M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.012 | 0,00 % | 31 | -0,58 | 3,46 |
| `LOW_YIELD` | 708 | 0,96 % | 49 | -0,91 | 3,01 |
| `MEDIUM_YIELD` | 633 | 2,74 % | -11 | 0,20 | 1,69 |
| `HIGH_YIELD` | 1.023 | 5,95 % | -147 | 2,73 | 8,76 |

**`12M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.012 | 0,00 % | 32 | -0,59 | 4,06 |
| `LOW_YIELD` | 708 | 1,06 % | 50 | -0,93 | 3,44 |
| `MEDIUM_YIELD` | 633 | 2,86 % | -4 | 0,07 | 1,66 |
| `HIGH_YIELD` | 1.023 | 6,49 % | -156 | 2,90 | 9,26 |

## 7 · Sektorschieflage

Klassifikation: **SIC_DIVISION**, aus `quant/data/product/factor-evidence-v1 (peer.industry) via quant/engines/sic-peer-taxonomy.js`. Das Feld 'sector' der Universumsdatei ist fuer rund hundert von knapp siebentausend Titeln gefuellt. Die SIC-Zuordnung ist die Klassifikation, ueber die auch die Peerperzentile des Produkts laufen.

**Die acht benannten Sektoren des Auftrags**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 476 | 5,72 % | -153 | 2,85 | 8,71 |
| REITs | 186 | 5,14 % | -107 | 1,99 | 7,99 |
| Utilities | 140 | 2,79 % | -17 | 0,32 | 3,88 |
| Energy | 146 | 2,01 % | 3 | -0,05 | 6,47 |
| Consumer Staples | 110 | 0,85 % | 4 | -0,07 | 3,79 |
| Financials | 873 | 1,38 % | 12 | -0,22 | 3,87 |
| Real Estate | 66 | 0,00 % | 14 | -0,25 | 7,41 |
| Communication | 125 | 0,00 % | 18 | -0,33 | 3,72 |
| Health Care | 912 | 0,00 % | 22 | -0,41 | 3,40 |
| (other) | 488 | 0,00 % | 25 | -0,47 | 3,48 |
| Consumer Discretionary | 421 | 0,00 % | 26 | -0,48 | 3,40 |
| Technology | 708 | 0,00 % | 28 | -0,52 | 3,42 |
| Materials | 295 | 0,00 % | 29 | -0,54 | 3,63 |
| Industrials | 430 | 0,00 % | 32 | -0,60 | 3,54 |

> Einteilung `AUDIT_LOCAL_SIC_RANGES`. Gilt nur fuer diese Studie und ist keine Produkttaxonomie. Die Bereiche stehen hier, damit jede Zuordnung nachrechenbar ist. Die SIC-Bereiche: Energy 1200–1399/2900–2999/4600–4619 · Utilities 4900–4991 · REITs 6798 · Financials 6000–6499/6700–6797/6799 · Real Estate 6500–6599 · Health Care 2833–2836/3826/3841–3851/8000–8099 · Technology 3570–3579/3600–3699/7370–7379 · Communication 2700–2799/4800–4899/7800–7841 · Materials 1000–1099/1400–1499/2600–2699/2800–2824/2840–2899/3200–3399 · Consumer Staples 2000–2199/2825–2832/5400–5499/5912 · Consumer Discretionary 2200–2399/3700–3799/5200–5399/5500–5911/5913–5999/7000–7099/7900–7999 · Industrials 1500–1799/3400–3569/3580–3599/3710–3728/4000–4599/4620–4799/8700–8748.

**Die Peertaxonomie des Produkts (SIC-Division)**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 476 | 5,72 % | -153 | 2,85 | 8,71 |
| H · Finance, Insurance, And Real Estate | 1.125 | 1,81 % | 5 | -0,09 | 5,58 |
| E · Transportation, Communications, Electric, Gas, And Sanitary Services | 383 | 1,32 % | 8 | -0,15 | 4,44 |
| F · Wholesale Trade | 100 | 0,00 % | 19 | -0,35 | 3,28 |
| B · Mining | 240 | 0,00 % | 24 | -0,45 | 4,13 |
| D · Manufacturing | 1.892 | 0,00 % | 24 | -0,45 | 3,42 |
| G · Retail Trade | 215 | 0,00 % | 24 | -0,45 | 3,44 |
| I · Services | 869 | 0,00 % | 28 | -0,52 | 3,43 |
| A · Agriculture, Forestry, And Fishing | 17 | 0,00 % | 43 | -0,80 | 3,30 |
| C · Construction | 59 | 0,00 % | 59 | -1,10 | 3,81 |

Sektoren mit weniger als zehn Titeln sind ausgelassen: aus vier Titeln einen Sektorbefund zu machen wäre eine Zahl ohne Aussage.

## 8 · Strategiewirkung

Die Momentumnote wird auf beiden Basen aus denselben sechs Komponenten und denselben Gewichten wie in der Produktion nachgebaut, aber nur auf Universumsperzentilen — die Produktion mischt zusätzlich Peergruppen dazu. Wie nah die Simulation an der veröffentlichten Note liegt, steht daneben; ohne diese Zahl wäre die Strategiewirkung eine Behauptung über ein ungeprüftes Modell.

| | |
|---|---:|
| Grundlage | `EVIDENCE_AT_OR_BEFORE_CUTOFF` |
| veröffentlichtes Evidence vom | 2026-12-18 (0 Tage nach dem Stichtag) |
| ausgeschlossen, weil Fundamentaldaten erst nach dem Stichtag öffentlich | 0 |
| ρ Simulation (Gesamtrendite) zur veröffentlichten Note | 0,9503 |
| ρ Simulation (Kursrendite) zur veröffentlichten Note | 0,9599 |
| bewertete Titel: veröffentlicht / Kurs / gesamt | 4.737 / 5.376 / 5.376 |

**Die Momentumnote selbst, Kurs gegen gesamt:** ρ 0,9911 · Median 48 Ränge · P95 269,1 · Maximum 5.041 · 271 Titel bewegen sich um mindestens 5 Perzentilpunkte, 55 um mindestens 10.

| Strategie | Treffer auf Kursrendite | auf Gesamtrendite | fallen heraus | kommen hinzu | Wechselanteil |
|---|---:|---:|---:|---:|---:|
| Momentum Leader (`momentum-leader`) | 404 | 392 | 20 | 8 | 6,9 % |
| Quality Momentum (`quality-momentum`) | 43 | 37 | 6 | 0 | 14,0 % |
| Future Leader (`future-leader`) | 23 | 22 | 2 | 1 | 13,0 % |
| Value Momentum (`value-momentum`) | 192 | 188 | 9 | 5 | 7,3 % |

Keine Produktionsstrategie wurde dabei überschrieben. Die Simulation läuft neben der Produktion.

## 9 · Historische Robustheit

Derselbe Vergleich an mehreren Stichtagen. Jeder Stichtag sieht ausschließlich Bars bis zu seinem eigenen Datum.

| Stichtag | Handelstage zurück | Titel | ρ `12M-1M` | Median Rang | P95 | ≥5 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---|
| 2026-12-18 | 0 | 5.376 | 0,9920 | 48 | 249 | 244 | 15 / 15 |
| 2025-12-17 | 252 | 5.055 | 0,9935 | 46 | 289 | 431 | 14 / 14 |
| 2024-12-13 | 504 | 4.835 | 0,9934 | 46 | 278,3 | 454 | 14 / 14 |
| 2023-12-13 | 756 | 4.657 | 0,9388 | 81 | 270,4 | 378 | 65 / 65 |
| 2022-12-12 | 1.008 | 4.493 | 0,9953 | 34 | 193,4 | 189 | 21 / 21 |

An den historischen Stichtagen gibt es **keine** Strategiewirkung: die nicht-momentumbasierten Faktornoten liegen nur zu einem Stichtag vor, und sie auf ein früheres Datum zu legen wäre Future Leakage. Dort steht `PUBLISHED_FACTOR_EVIDENCE_IS_NOT_POINT_IN_TIME` statt einer Zahl.

## 10 · Maschinenlesbarer Stand

| Flag | Wert |
|---|---|
| `FULL_UNIVERSE_RETURN_AUDIT` | `PASS` |
| `DUAL_RETURN_SERIES_CAPABLE_UNIVERSE` | `5758` |
| `PRICE_VS_TOTAL_RANK_CORRELATION` | `3M` 0,9901 · `6M` 0,9903 · `12M` 0,9886 · `12M-1M` 0,9920 · `RELATIVE_STRENGTH` 0,9886 |
| `DIVIDEND_BIAS` | `MEASURED` |
| `SECTOR_BIAS` | `MEASURED` |
| `STRATEGY_IMPACT` | `MEASURED` |
| `HISTORICAL_ROBUSTNESS` | `MEASURED` |
| `UNEXPLAINED_ADJUSTMENTS_INSIDE_COMPARISON_WINDOW` | `0` |
| `EXCLUDED_FOR_UNEXPLAINED_ADJUSTMENT` | `44` |
| `METHODOLOGY_DECISION_READY` | `FAIL` |
| `QUANT_V2_MOMENTUM_RETURN_BASIS` | `PENDING_METHOD_DECISION` |

Artefakte: `quant/data/providers/return-basis-input-audit.json` · `quant/data/providers/return-basis-universe-study.json`

## 11 · Die drei Alternativen

Zur Entscheidung durch den Owner. Diese Studie legt keine davon fest; `QUANT_V2_MOMENTUM_RETURN_BASIS` steht auf **PENDING_METHOD_DECISION**.

**A · Splitbereinigtes Kursmomentum.** Quant V2 Momentum rechnet auf Reihe A, wie Chart, Technical, Setup und Elliott. Ein Haus, eine Kursbasis; die Momentumnote ist dann dieselbe Bewegung, die der Nutzer im Chart sieht. Preis: Dividenden zählen im Momentum nicht mit, und die veröffentlichten Komponentennamen (`totalReturn12m1m`) müssten umbenannt werden, weil sie dann keine Gesamtrendite mehr sind.

**B · Gesamtrenditemomentum.** Quant V2 Momentum bleibt auf Reihe B — das ist die heute gerechnete Basis. Momentum misst dann, was ein Anleger wirklich verdient hat. Preis: zwei Komponenten der Note (`distanceTo52wHigh`, `distanceToSma200`) sind Kursstrukturmaße und stünden weiter auf einer Reihe, in der Dividenden den Abstand zum Hoch verändern.

**C · Getrennt geführt.** Kursmomentum als Faktor, Gesamtrendite als eigene, klar benannte Anlegerevidenz daneben. Der Faktor bleibt in derselben Welt wie die übrige Kursanalyse, und die Frage "was hätte ich verdient" bekommt ihre eigene Zahl statt in den Faktor hineingerechnet zu werden. Preis: zwei Größen statt einer, und die Oberfläche muss den Unterschied erklären können.

Welche Alternative die Zahlen oben stützen, steht bewusst nicht hier. Die Messung ist das Material der Entscheidung, nicht die Entscheidung.
