# VISION UNIVERSE® QUANT 2.0 — Return-Basis-Studie über das Produktuniversum

> Erzeugt aus `quant/data/providers/return-basis-input-audit.json` und `quant/data/providers/return-basis-universe-study.json`. Dieses Dokument wird gerendert, nicht geschrieben: keine Zahl darin stammt aus einer anderen Quelle als den Artefakten.

| | |
|---|---|
| Stand der Messung | 2026-12-05T10:04:32.000Z |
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
| geprüfte Ereignisse | 57.731 |
| davon konsistent | 56.931 |
| schlechtester Fehler | 131,0514 % |
| Toleranz | 0,20 % |

**Nicht jeder Fehlschlag ist ein Befund.** Die Formel gilt für eine Bardividende und sonst nichts. Eine Abspaltung, eine Sachausschüttung, ein Bezugsrecht — jedes davon bereinigt der Anbieter, und keines steht vollständig in der Dividendenspalte. Deshalb wird jede Abweichung eingeordnet statt gezählt: die **implizite Ausschüttung** ist das, was die Bereinigung tatsächlich herausgenommen hat.

| Einordnung | Ereignisse | |
|---|---:|---|
| `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | 722 | bereinigt, aber nicht um den gemeldeten Barbetrag — die Signatur einer Abspaltung: der Anbieter rechnet den Wert der verteilten Anteile am Ex-Tag heraus, nicht die Zahl in der Dividendenspalte |
| `NO_ADJUSTMENT_AT_ALL` | 49 | **gar nicht bereinigt** — an diesem Tag ist die Spalte keine Gesamtrendite |
| `ADJUSTMENT_INCONSISTENT` | 23 | bereinigt, aber weit außerhalb des Bandes um die Ausschüttung — was dort herausgerechnet wurde, erklärt diese Prüfung nicht |
| `ADJUSTMENT_ON_NEIGHBOURING_DAY` | 6 | bereinigt am Nachbartag — ein Datumsversatz, keine fehlende Bereinigung |

Als *bereinigt* zählt ein Tag, dessen implizite Ausschüttung zwischen dem 0,60- und dem 1,40-fachen der gemeldeten liegt. Die Grenze entscheidet die Frage "wurde überhaupt bereinigt", nicht "stimmt der Betrag".

| Größe der Ausschüttung | `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | `ADJUSTMENT_ON_NEIGHBOURING_DAY` | `NO_ADJUSTMENT_AT_ALL` | `ADJUSTMENT_INCONSISTENT` |
|---|---:|---:|---:|---:|
| `LARGE_DISTRIBUTION` | 494 | 2 | 11 | 12 |
| `ORDINARY_DIVIDEND` | 228 | 4 | 38 | 11 |

`ORDINARY_DIVIDEND` ist eine Ausschüttung unter fünf Prozent des Kurses, `LARGE_DISTRIBUTION` alles darüber — der Sache nach meist eine Abspaltung oder Sonderausschüttung.

Betroffen sind 457 von 2.881 geprüften Titeln (15,86 %).

**Erklärt: 728 · unerklärt: 72** (0,125 % aller geprüften Ereignisse). Das Urteil steht auf den unerklärten: eine Reihe, die eine Dividende gar nicht oder nur zum Teil herausrechnet, ist an diesem Tag keine Gesamtrendite-Reihe, und keine Einordnung erklärt das weg.

Titel mit Abweichungen (erste 10 von 50 aufgezeichneten): `ref_MMM` 23/24 · `ref_DD` 23/24 · `ref_UIS` 1/3 · `ref_AXR` 5/6 · `ref_NYT` 23/24 · `ref_PHI` 23/24 · `ref_SIEB` 22/24 · `ref_SSL` 23/24 · `ref_AIRT` 16/19 · `ref_T` 23/24.

### Was die Produktion heute rechnet

Diese Frage stand im Return-Semantics-Vertrag als `UNKNOWN_UNTIL_MEASURED`. Sie ist jetzt gemessen — beantwortet, nicht entschieden.

| | |
|---|---|
| Artefakt | `quant/data/product/factor-evidence-v1` |
| Einträge | 5.730 |
| Preisbasis | `close` 5.730 |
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

Stichtag **2026-12-04**, 5.389 Titel mit ausreichender Historie.

**Ausgeschlossen, weil die Gesamtrendite-Reihe in genau diesem Fenster nicht belegt ist:**

| Stichtag | Titel im Fenster | ausgeschlossen | verglichen | betroffene Titel |
|---|---:|---:|---:|---|
| 2026-12-04 | 5.421 | 32 | 5.389 | CMCSA, THRM, FCX, DSWL, CIB, HIHO, FMX, AU, SITC, HQI, KNDI, CVI, BIP, TFII, BPOPM, CARE, VISN, BWLP, FSV, NEEPN, CTVA, DCOMP, VOXR, CCNEP, BIP-P-A, BIP-P-B, RLYB, JCSE, HSHP, FER, AEBI, OCCIM |
| 2025-12-03 | 5.071 | 0 | 5.071 |  |
| 2024-11-29 | 4.850 | 0 | 4.850 |  |
| 2023-11-29 | 4.676 | 11 | 4.665 | NYT, GAP, CUZ, BNS, PKBK, OC, ACM, BRX, NFE, CDZIP, SLVM |
| 2022-11-28 | 4.493 | 0 | 4.493 |  |

Diese Titel tragen einen Bereinigungstag, den die Prüfung oben nicht erklären kann, **innerhalb** des Fensters, über das hier gerechnet wird. Ihre Gesamtrendite-Reihe ist dort nicht belegt — also hat sie in einem Vergleich beider Basen nichts verloren. Die Alternative wäre eine Toleranz gewesen; die Zahl steht hier, damit sichtbar bleibt, wie klein der Ausschluss ist. Wären es viele, taugte die Studie nichts.

Ein Faktorwert ist im Produkt kein Prozentwert, sondern ein Perzentil. Deshalb ist die Rangverschiebung die Messung und der Wertunterschied nur der Zwischenschritt.

| Messgröße | `UNIVERSE_N` | ρ | Median Rang | P90 | P95 | Max | ≥1 Pz | ≥5 Pz | ≥10 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `3M` | 5.389 | 0,9931 | 26 | 102 | 124 | 5.329 | 1.684 | 59 | 13 | 12 / 12 |
| `6M` | 5.389 | 0,9934 | 31 | 149 | 180,6 | 5.297 | 1.978 | 134 | 25 | 18 / 18 |
| `12M` | 5.389 | 0,9915 | 46 | 206,1 | 263,2 | 5.111 | 2.532 | 260 | 39 | 25 / 25 |
| `12M-1M` | 5.389 | 0,9929 | 50 | 209 | 270 | 5.004 | 2.571 | 271 | 39 | 16 / 16 |
| `RELATIVE_STRENGTH` | 5.389 | 0,9915 | 46 | 206,1 | 263,2 | 5.111 | 2.532 | 260 | 39 | 25 / 25 |

`ρ` ist die Spearman-Rangkorrelation zwischen beiden Basen, `Pz` Perzentilpunkte, `Dezil ab/zu` der Wechsel im obersten Zehntel. Aus einem Median allein folgt nichts: ein Median von null Rängen und ein P95 von mehreren hundert sind gleichzeitig wahr, und nur der zweite Wert entscheidet, ob ein Titel aus dem obersten Dezil fällt.

**Die größten Perzentilbewegungen** (Messgröße `12M-1M`, die schwerste Momentumkomponente der Produktion)

| Titel | Sektor | Segment | Rendite Kurs | Rendite gesamt | Pz Kurs | Pz gesamt | Δ Pz | Δ Rang |
|---|---|---|---:|---:|---:|---:|---:|---:|
| ZONE | D · Manufacturing | `NO_DIVIDEND` | -79,8 % | 1.112,9 % | 7,0 | 99,9 | 92,9 | -5.004 |
| AZTR | D · Manufacturing | `NO_DIVIDEND` | -78,0 % | 119,8 % | 7,5 | 97,6 | 90,1 | -4.854 |
| YARW | D · Manufacturing | `HIGH_YIELD` | -20,4 % | 42,5 % | 33,0 | 86,7 | 53,7 | -2.895 |
| SACH | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -21,0 % | 32,6 % | 32,7 | 81,3 | 48,6 | -2.619 |
| TORO | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -1,2 % | 98,9 % | 52,2 | 96,3 | 44,1 | -2.375 |
| RILY | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -3,5 % | 40,7 % | 49,5 | 85,6 | 36,1 | -1.945 |
| TASK | I · Services | `HIGH_YIELD` | -28,4 % | 11,5 % | 28,3 | 64,2 | 35,9 | -1.935 |
| AD | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -33,0 % | 3,6 % | 25,9 | 55,1 | 29,2 | -1.575 |
| TLF | D · Manufacturing | `HIGH_YIELD` | -15,4 % | 11,6 % | 36,4 | 64,3 | 27,9 | -1.502 |
| NLOP | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -69,7 % | -14,0 % | 10,1 | 35,8 | 25,7 | -1.385 |
| PDX | (unclassified) | `HIGH_YIELD` | -4,3 % | 19,2 % | 48,9 | 71,6 | 22,6 | -1.218 |
| VOC | B · Mining | `HIGH_YIELD` | -2,3 % | 20,6 % | 50,8 | 73,0 | 22,2 | -1.197 |
| TDS | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -8,4 % | 13,3 % | 44,2 | 66,2 | 21,9 | -1.182 |
| BCAT | (unclassified) | `HIGH_YIELD` | -5,2 % | 14,7 % | 47,7 | 67,6 | 19,8 | -1.068 |
| ECAT | (unclassified) | `HIGH_YIELD` | -13,5 % | 5,7 % | 38,4 | 58,1 | 19,7 | -1.062 |

## 6 · Dividendenschieflage

Segmentiert nach nachlaufender Zwölfmonatsrendite: jede Ausschüttung gegen den Kurs **ihres** Tages, die Quotienten summiert — splitfest ohne Bereinigung.

**`12M-1M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.022 | 0,00 % | 29 | -0,54 | 3,90 |
| `LOW_YIELD` | 705 | 0,95 % | 46 | -0,85 | 3,24 |
| `MEDIUM_YIELD` | 641 | 2,84 % | -14 | 0,26 | 1,76 |
| `HIGH_YIELD` | 1.021 | 6,27 % | -158 | 2,93 | 9,26 |

**`12M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.022 | 0,00 % | 28 | -0,52 | 3,88 |
| `LOW_YIELD` | 705 | 1,14 % | 49 | -0,91 | 3,21 |
| `MEDIUM_YIELD` | 641 | 3,14 % | -14 | 0,26 | 1,60 |
| `HIGH_YIELD` | 1.021 | 6,59 % | -144 | 2,67 | 8,80 |

## 7 · Sektorschieflage

Klassifikation: **SIC_DIVISION**, aus `quant/data/product/factor-evidence-v1 (peer.industry) via quant/engines/sic-peer-taxonomy.js`. Das Feld 'sector' der Universumsdatei ist fuer rund hundert von knapp siebentausend Titeln gefuellt. Die SIC-Zuordnung ist die Klassifikation, ueber die auch die Peerperzentile des Produkts laufen.

**Die acht benannten Sektoren des Auftrags**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 462 | 6,16 % | -166 | 3,08 | 9,22 |
| REITs | 186 | 5,66 % | -129 | 2,38 | 8,85 |
| Utilities | 141 | 2,63 % | -2 | 0,04 | 4,40 |
| Consumer Staples | 113 | 0,69 % | 2 | -0,04 | 3,85 |
| Energy | 147 | 1,89 % | 3 | -0,06 | 5,45 |
| Financials | 875 | 1,43 % | 8 | -0,15 | 4,21 |
| Real Estate | 67 | 0,00 % | 10 | -0,19 | 7,94 |
| Communication | 126 | 0,00 % | 19 | -0,35 | 4,06 |
| Health Care | 918 | 0,00 % | 19 | -0,35 | 3,79 |
| (other) | 490 | 0,00 % | 23 | -0,43 | 3,87 |
| Consumer Discretionary | 424 | 0,00 % | 24 | -0,44 | 3,86 |
| Materials | 292 | 0,00 % | 25 | -0,46 | 3,92 |
| Technology | 715 | 0,00 % | 29 | -0,54 | 3,97 |
| Industrials | 433 | 0,00 % | 32 | -0,59 | 3,80 |

> Einteilung `AUDIT_LOCAL_SIC_RANGES`. Gilt nur fuer diese Studie und ist keine Produkttaxonomie. Die Bereiche stehen hier, damit jede Zuordnung nachrechenbar ist. Die SIC-Bereiche: Energy 1200–1399/2900–2999/4600–4619 · Utilities 4900–4991 · REITs 6798 · Financials 6000–6499/6700–6797/6799 · Real Estate 6500–6599 · Health Care 2833–2836/3826/3841–3851/8000–8099 · Technology 3570–3579/3600–3699/7370–7379 · Communication 2700–2799/4800–4899/7800–7841 · Materials 1000–1099/1400–1499/2600–2699/2800–2824/2840–2899/3200–3399 · Consumer Staples 2000–2199/2825–2832/5400–5499/5912 · Consumer Discretionary 2200–2399/3700–3799/5200–5399/5500–5911/5913–5999/7000–7099/7900–7999 · Industrials 1500–1799/3400–3569/3580–3599/3710–3728/4000–4599/4620–4799/8700–8748.

**Die Peertaxonomie des Produkts (SIC-Division)**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 462 | 6,16 % | -166 | 3,08 | 9,22 |
| H · Finance, Insurance, And Real Estate | 1.128 | 1,95 % | 2 | -0,04 | 6,07 |
| E · Transportation, Communications, Electric, Gas, And Sanitary Services | 387 | 1,36 % | 6 | -0,11 | 4,52 |
| F · Wholesale Trade | 100 | 0,00 % | 21 | -0,39 | 3,40 |
| D · Manufacturing | 1.904 | 0,00 % | 22 | -0,41 | 3,80 |
| B · Mining | 239 | 0,00 % | 23 | -0,43 | 4,12 |
| I · Services | 874 | 0,00 % | 25 | -0,46 | 3,99 |
| G · Retail Trade | 218 | 0,00 % | 27 | -0,50 | 3,79 |
| A · Agriculture, Forestry, And Fishing | 18 | 0,00 % | 48 | -0,89 | 3,99 |
| C · Construction | 59 | 0,00 % | 61 | -1,13 | 3,70 |

Sektoren mit weniger als zehn Titeln sind ausgelassen: aus vier Titeln einen Sektorbefund zu machen wäre eine Zahl ohne Aussage.

## 8 · Strategiewirkung

Die Momentumnote wird auf beiden Basen aus denselben sechs Komponenten und denselben Gewichten wie in der Produktion nachgebaut, aber nur auf Universumsperzentilen — die Produktion mischt zusätzlich Peergruppen dazu. Wie nah die Simulation an der veröffentlichten Note liegt, steht daneben; ohne diese Zahl wäre die Strategiewirkung eine Behauptung über ein ungeprüftes Modell.

| | |
|---|---:|
| Grundlage | `EVIDENCE_AT_OR_BEFORE_CUTOFF` |
| veröffentlichtes Evidence vom | 2026-12-03 (-1 Tage nach dem Stichtag) |
| ausgeschlossen, weil Fundamentaldaten erst nach dem Stichtag öffentlich | 0 |
| ρ Simulation (Gesamtrendite) zur veröffentlichten Note | 0,9448 |
| ρ Simulation (Kursrendite) zur veröffentlichten Note | 0,9526 |
| bewertete Titel: veröffentlicht / Kurs / gesamt | 4.762 / 5.389 / 5.389 |

**Die Momentumnote selbst, Kurs gegen gesamt:** ρ 0,9932 · Median 47,5 Ränge · P95 268,2 · Maximum 5.050 · 269 Titel bewegen sich um mindestens 5 Perzentilpunkte, 49 um mindestens 10.

| Strategie | Treffer auf Kursrendite | auf Gesamtrendite | fallen heraus | kommen hinzu | Wechselanteil |
|---|---:|---:|---:|---:|---:|
| Momentum Leader (`momentum-leader`) | 395 | 389 | 14 | 8 | 5,6 % |
| Quality Momentum (`quality-momentum`) | 44 | 42 | 2 | 0 | 4,6 % |
| Future Leader (`future-leader`) | 21 | 21 | 1 | 1 | 9,5 % |
| Value Momentum (`value-momentum`) | 214 | 211 | 7 | 4 | 5,1 % |

Keine Produktionsstrategie wurde dabei überschrieben. Die Simulation läuft neben der Produktion.

## 9 · Historische Robustheit

Derselbe Vergleich an mehreren Stichtagen. Jeder Stichtag sieht ausschließlich Bars bis zu seinem eigenen Datum.

| Stichtag | Handelstage zurück | Titel | ρ `12M-1M` | Median Rang | P95 | ≥5 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---|
| 2026-12-04 | 0 | 5.389 | 0,9929 | 50 | 270 | 271 | 16 / 16 |
| 2025-12-03 | 252 | 5.071 | 0,9928 | 50 | 296,5 | 478 | 10 / 10 |
| 2024-11-29 | 504 | 4.850 | 0,9923 | 48 | 294,6 | 512 | 12 / 12 |
| 2023-11-29 | 756 | 4.665 | 0,9450 | 80 | 284,8 | 356 | 60 / 60 |
| 2022-11-28 | 1.008 | 4.493 | 0,9957 | 35 | 200,8 | 180 | 22 / 22 |

An den historischen Stichtagen gibt es **keine** Strategiewirkung: die nicht-momentumbasierten Faktornoten liegen nur zu einem Stichtag vor, und sie auf ein früheres Datum zu legen wäre Future Leakage. Dort steht `PUBLISHED_FACTOR_EVIDENCE_IS_NOT_POINT_IN_TIME` statt einer Zahl.

## 10 · Maschinenlesbarer Stand

| Flag | Wert |
|---|---|
| `FULL_UNIVERSE_RETURN_AUDIT` | `PASS` |
| `DUAL_RETURN_SERIES_CAPABLE_UNIVERSE` | `5789` |
| `PRICE_VS_TOTAL_RANK_CORRELATION` | `3M` 0,9931 · `6M` 0,9934 · `12M` 0,9915 · `12M-1M` 0,9929 · `RELATIVE_STRENGTH` 0,9915 |
| `DIVIDEND_BIAS` | `MEASURED` |
| `SECTOR_BIAS` | `MEASURED` |
| `STRATEGY_IMPACT` | `MEASURED` |
| `HISTORICAL_ROBUSTNESS` | `MEASURED` |
| `UNEXPLAINED_ADJUSTMENTS_INSIDE_COMPARISON_WINDOW` | `0` |
| `EXCLUDED_FOR_UNEXPLAINED_ADJUSTMENT` | `43` |
| `METHODOLOGY_DECISION_READY` | `FAIL` |
| `QUANT_V2_MOMENTUM_RETURN_BASIS` | `PENDING_METHOD_DECISION` |

Artefakte: `quant/data/providers/return-basis-input-audit.json` · `quant/data/providers/return-basis-universe-study.json`

## 11 · Die drei Alternativen

Zur Entscheidung durch den Owner. Diese Studie legt keine davon fest; `QUANT_V2_MOMENTUM_RETURN_BASIS` steht auf **PENDING_METHOD_DECISION**.

**A · Splitbereinigtes Kursmomentum.** Quant V2 Momentum rechnet auf Reihe A, wie Chart, Technical, Setup und Elliott. Ein Haus, eine Kursbasis; die Momentumnote ist dann dieselbe Bewegung, die der Nutzer im Chart sieht. Preis: Dividenden zählen im Momentum nicht mit, und die veröffentlichten Komponentennamen (`totalReturn12m1m`) müssten umbenannt werden, weil sie dann keine Gesamtrendite mehr sind.

**B · Gesamtrenditemomentum.** Quant V2 Momentum bleibt auf Reihe B — das ist die heute gerechnete Basis. Momentum misst dann, was ein Anleger wirklich verdient hat. Preis: zwei Komponenten der Note (`distanceTo52wHigh`, `distanceToSma200`) sind Kursstrukturmaße und stünden weiter auf einer Reihe, in der Dividenden den Abstand zum Hoch verändern.

**C · Getrennt geführt.** Kursmomentum als Faktor, Gesamtrendite als eigene, klar benannte Anlegerevidenz daneben. Der Faktor bleibt in derselben Welt wie die übrige Kursanalyse, und die Frage "was hätte ich verdient" bekommt ihre eigene Zahl statt in den Faktor hineingerechnet zu werden. Preis: zwei Größen statt einer, und die Oberfläche muss den Unterschied erklären können.

Welche Alternative die Zahlen oben stützen, steht bewusst nicht hier. Die Messung ist das Material der Entscheidung, nicht die Entscheidung.
