# VISION UNIVERSE® QUANT 2.0 — Return-Basis-Studie über das Produktuniversum

> Erzeugt aus `quant/data/providers/return-basis-input-audit.json` und `quant/data/providers/return-basis-universe-study.json`. Dieses Dokument wird gerendert, nicht geschrieben: keine Zahl darin stammt aus einer anderen Quelle als den Artefakten.

| | |
|---|---|
| Stand der Messung | 2026-12-10T00:17:37.000Z |
| Bestand | `CANONICAL_HISTORY` |
| Studienlogik | `1.0.0` · Reihen `vu-return-series-1.0.0` · Vergleich `vu-return-basis-comparison-1.0.0` |
| Entscheidung | **PENDING_METHOD_DECISION** |

Diese Studie entscheidet nichts. Sie misst, was zwischen zwei Return-Basen wirklich passiert, damit die Entscheidung danach auf Zahlen steht statt auf fünf Titeln. Die Golden Five kommen darin ausschließlich als Regressionsfälle vor.

## 1 · Was an Daten wirklich da ist

Gemessen, nicht geschätzt. Ein Titel ohne Reihe zählt als fehlend und nicht als Null; ein Titel ohne Dividendenereignis ist etwas anderes als einer ohne Dividendenspalte.

| Größe | Titel |
|---|---:|
| `CANONICAL_PRODUCT_UNIVERSE` | 5.783 |
| `CANONICAL_HISTORY_UNIVERSE` | 5.782 |
| `RAW_CLOSE_AVAILABLE` | 5.782 |
| `SPLIT_FACTOR_AVAILABLE` | 5.782 |
| `DIVIDEND_COLUMN_AVAILABLE` | 5.782 |
| `DIVIDEND_EVENTS_AVAILABLE` | 2.890 |
| `ADJUSTED_CLOSE_AVAILABLE` | 5.782 |
| `TRADING_DATES_AVAILABLE` | 5.782 |
| `ADJUSTMENT_STATUS_PRESENT` | 5.782 |
| `RETURN_BASIS_IDENTIFIABLE_UNIVERSE` | 5.782 |

**Warum der Rest ausgeschlossen ist**

| Grund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

Quellen: `CANONICAL_STORE` 5.782. Bereinigungsstufe: `adjusted` 5.782.

## 2 · Die beiden Reihen

Aus **einem** Satz Bars entstehen zwei Reihen, und keine davon ist eine Umdeutung einer veröffentlichten Zahl.

- **A · `SPLIT_ADJUSTED_PRICE`** — rückwärts aus `close` und `splitFactor` rekonstruiert. Der Splitsprung fällt heraus, die Dividendenlücke bleibt stehen, weil sie am Markt wirklich passiert ist. Basis für Chart, Technical, Setup, Elliott und Kursmomentum.
- **B · `TOTAL_RETURN`** — die `adjustedClose`-Spalte, deren Gesamtrendite-Eigenschaft nachgewiesen ist. Basis für Backtest, Portfolio-Performance, Benchmark und die empirische Momentumprüfung.

Bewusst **nicht** die adjClose-Spalte für A: sie ist gesamtrenditebereinigt und trüge damit genau das in die Kursanalyse, was dort nicht hineingehört.

**Beide Basen baubar:** 5.782 Titel von 5.783 im Produktuniversum, 5.782 davon mit gefundener Reihe.

| Ausschlussgrund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

### Der Nachweis, dass Reihe B eine Gesamtrendite-Reihe ist

An einem Ex-Tag ohne Split muss gelten: `(adj_vor/close_vor) / (adj_jetzt/close_jetzt) = 1 − Dividende/close_vor`. Bei reiner Splitbereinigung stünde dort 1.

| | |
|---|---:|
| Urteil | **TOTAL_RETURN_NOT_UNIFORM** |
| geprüfte Titel | 2.880 |
| geprüfte Ereignisse | 57.717 |
| davon konsistent | 56.916 |
| schlechtester Fehler | 131,0514 % |
| Toleranz | 0,20 % |

**Nicht jeder Fehlschlag ist ein Befund.** Die Formel gilt für eine Bardividende und sonst nichts. Eine Abspaltung, eine Sachausschüttung, ein Bezugsrecht — jedes davon bereinigt der Anbieter, und keines steht vollständig in der Dividendenspalte. Deshalb wird jede Abweichung eingeordnet statt gezählt: die **implizite Ausschüttung** ist das, was die Bereinigung tatsächlich herausgenommen hat.

| Einordnung | Ereignisse | |
|---|---:|---|
| `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | 722 | bereinigt, aber nicht um den gemeldeten Barbetrag — die Signatur einer Abspaltung: der Anbieter rechnet den Wert der verteilten Anteile am Ex-Tag heraus, nicht die Zahl in der Dividendenspalte |
| `NO_ADJUSTMENT_AT_ALL` | 50 | **gar nicht bereinigt** — an diesem Tag ist die Spalte keine Gesamtrendite |
| `ADJUSTMENT_INCONSISTENT` | 23 | bereinigt, aber weit außerhalb des Bandes um die Ausschüttung — was dort herausgerechnet wurde, erklärt diese Prüfung nicht |
| `ADJUSTMENT_ON_NEIGHBOURING_DAY` | 6 | bereinigt am Nachbartag — ein Datumsversatz, keine fehlende Bereinigung |

Als *bereinigt* zählt ein Tag, dessen implizite Ausschüttung zwischen dem 0,60- und dem 1,40-fachen der gemeldeten liegt. Die Grenze entscheidet die Frage "wurde überhaupt bereinigt", nicht "stimmt der Betrag".

| Größe der Ausschüttung | `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | `ADJUSTMENT_ON_NEIGHBOURING_DAY` | `NO_ADJUSTMENT_AT_ALL` | `ADJUSTMENT_INCONSISTENT` |
|---|---:|---:|---:|---:|
| `LARGE_DISTRIBUTION` | 495 | 2 | 11 | 12 |
| `ORDINARY_DIVIDEND` | 227 | 4 | 39 | 11 |

`ORDINARY_DIVIDEND` ist eine Ausschüttung unter fünf Prozent des Kurses, `LARGE_DISTRIBUTION` alles darüber — der Sache nach meist eine Abspaltung oder Sonderausschüttung.

Betroffen sind 457 von 2.880 geprüften Titeln (15,87 %).

**Erklärt: 728 · unerklärt: 73** (0,127 % aller geprüften Ereignisse). Das Urteil steht auf den unerklärten: eine Reihe, die eine Dividende gar nicht oder nur zum Teil herausrechnet, ist an diesem Tag keine Gesamtrendite-Reihe, und keine Einordnung erklärt das weg.

Titel mit Abweichungen (erste 10 von 50 aufgezeichneten): `ref_MMM` 23/24 · `ref_DD` 23/24 · `ref_UIS` 1/3 · `ref_AXR` 5/6 · `ref_NYT` 23/24 · `ref_PHI` 23/24 · `ref_SIEB` 22/24 · `ref_SSL` 23/24 · `ref_AIRT` 16/19 · `ref_T` 23/24.

### Was die Produktion heute rechnet

Diese Frage stand im Return-Semantics-Vertrag als `UNKNOWN_UNTIL_MEASURED`. Sie ist jetzt gemessen — beantwortet, nicht entschieden.

| | |
|---|---|
| Artefakt | `quant/data/product/factor-evidence-v1` |
| Einträge | 5.719 |
| Preisbasis | `close` 5.719 |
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

Stichtag **2026-12-09**, 5.391 Titel mit ausreichender Historie.

**Ausgeschlossen, weil die Gesamtrendite-Reihe in genau diesem Fenster nicht belegt ist:**

| Stichtag | Titel im Fenster | ausgeschlossen | verglichen | betroffene Titel |
|---|---:|---:|---:|---|
| 2026-12-09 | 5.424 | 33 | 5.391 | CMCSA, THRM, FCX, DSWL, CIB, HIHO, FMX, AU, SITC, HQI, KNDI, CVI, BIP, TFII, BPOPM, CARE, VISN, BWLP, CMBT, FSV, NEEPN, CTVA, DCOMP, VOXR, CCNEP, BIP-P-A, BIP-P-B, RLYB, JCSE, HSHP, FER, AEBI, OCCIM |
| 2025-12-08 | 5.068 | 0 | 5.068 |  |
| 2024-12-04 | 4.849 | 0 | 4.849 |  |
| 2023-12-04 | 4.674 | 11 | 4.663 | NYT, GAP, CUZ, BNS, PKBK, OC, ACM, BRX, NFE, CDZIP, SLVM |
| 2022-12-01 | 4.491 | 0 | 4.491 |  |

Diese Titel tragen einen Bereinigungstag, den die Prüfung oben nicht erklären kann, **innerhalb** des Fensters, über das hier gerechnet wird. Ihre Gesamtrendite-Reihe ist dort nicht belegt — also hat sie in einem Vergleich beider Basen nichts verloren. Die Alternative wäre eine Toleranz gewesen; die Zahl steht hier, damit sichtbar bleibt, wie klein der Ausschluss ist. Wären es viele, taugte die Studie nichts.

Ein Faktorwert ist im Produkt kein Prozentwert, sondern ein Perzentil. Deshalb ist die Rangverschiebung die Messung und der Wertunterschied nur der Zwischenschritt.

| Messgröße | `UNIVERSE_N` | ρ | Median Rang | P90 | P95 | Max | ≥1 Pz | ≥5 Pz | ≥10 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `3M` | 5.391 | 0,9915 | 27 | 98 | 115 | 5.308 | 1.614 | 52 | 14 | 15 / 15 |
| `6M` | 5.391 | 0,9909 | 31 | 150 | 186 | 5.296 | 1.938 | 123 | 29 | 15 / 15 |
| `12M` | 5.391 | 0,9909 | 45 | 202 | 249,3 | 5.079 | 2.474 | 245 | 38 | 20 / 20 |
| `12M-1M` | 5.391 | 0,9921 | 45 | 210 | 256,5 | 5.184 | 2.462 | 253 | 38 | 21 / 21 |
| `RELATIVE_STRENGTH` | 5.391 | 0,9909 | 45 | 202 | 249,3 | 5.079 | 2.474 | 245 | 38 | 20 / 20 |

`ρ` ist die Spearman-Rangkorrelation zwischen beiden Basen, `Pz` Perzentilpunkte, `Dezil ab/zu` der Wechsel im obersten Zehntel. Aus einem Median allein folgt nichts: ein Median von null Rängen und ein P95 von mehreren hundert sind gleichzeitig wahr, und nur der zweite Wert entscheidet, ob ein Titel aus dem obersten Dezil fällt.

**Die größten Perzentilbewegungen** (Messgröße `12M-1M`, die schwerste Momentumkomponente der Produktion)

| Titel | Sektor | Segment | Rendite Kurs | Rendite gesamt | Pz Kurs | Pz gesamt | Δ Pz | Δ Rang |
|---|---|---|---:|---:|---:|---:|---:|---:|
| NWGL | D · Manufacturing | `NO_DIVIDEND` | -97,0 % | 142,7 % | 2,2 | 98,3 | 96,2 | -5.184 |
| ZONE | D · Manufacturing | `NO_DIVIDEND` | -83,8 % | 871,2 % | 6,1 | 99,9 | 93,8 | -5.055 |
| AZTR | D · Manufacturing | `NO_DIVIDEND` | -83,2 % | 67,7 % | 6,2 | 93,3 | 87,1 | -4.695 |
| TORO | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -25,1 % | 50,9 % | 30,7 | 89,7 | 59,0 | -3.181 |
| YARW | D · Manufacturing | `HIGH_YIELD` | -15,5 % | 51,3 % | 37,0 | 89,8 | 52,8 | -2.844 |
| SACH | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -26,7 % | 23,0 % | 29,7 | 74,6 | 45,0 | -2.424 |
| TASK | I · Services | `HIGH_YIELD` | -24,7 % | 17,3 % | 30,9 | 69,8 | 38,9 | -2.096 |
| RILY | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -3,0 % | 41,4 % | 51,1 | 85,8 | 34,7 | -1.870 |
| NLOP | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -62,1 % | -7,7 % | 13,0 | 41,6 | 28,6 | -1.540 |
| TLF | D · Manufacturing | `HIGH_YIELD` | -20,6 % | 4,7 % | 33,3 | 57,4 | 24,1 | -1.300 |
| PDX | (unclassified) | `HIGH_YIELD` | -5,2 % | 18,1 % | 48,5 | 70,6 | 22,0 | -1.187 |
| AD | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -38,6 % | -5,0 % | 23,6 | 45,1 | 21,5 | -1.160 |
| TDS | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -10,9 % | 10,2 % | 42,2 | 63,3 | 21,1 | -1.135 |
| VOC | B · Mining | `HIGH_YIELD` | -2,0 % | 21,0 % | 52,2 | 72,9 | 20,7 | -1.115 |
| MIDD | D · Manufacturing | `HIGH_YIELD` | 7,7 % | 34,7 % | 63,3 | 82,8 | 19,5 | -1.052 |

## 6 · Dividendenschieflage

Segmentiert nach nachlaufender Zwölfmonatsrendite: jede Ausschüttung gegen den Kurs **ihres** Tages, die Quotienten summiert — splitfest ohne Bereinigung.

**`12M-1M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.026 | 0,00 % | 35 | -0,65 | 3,95 |
| `LOW_YIELD` | 710 | 0,95 % | 47 | -0,87 | 3,28 |
| `MEDIUM_YIELD` | 642 | 2,84 % | -12 | 0,22 | 1,86 |
| `HIGH_YIELD` | 1.013 | 6,27 % | -158 | 2,93 | 8,75 |

**`12M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.026 | 0,00 % | 31 | -0,58 | 3,80 |
| `LOW_YIELD` | 710 | 1,12 % | 51 | -0,94 | 3,25 |
| `MEDIUM_YIELD` | 642 | 3,11 % | -13 | 0,24 | 1,52 |
| `HIGH_YIELD` | 1.013 | 6,49 % | -142 | 2,63 | 8,59 |

## 7 · Sektorschieflage

Klassifikation: **SIC_DIVISION**, aus `quant/data/product/factor-evidence-v1 (peer.industry) via quant/engines/sic-peer-taxonomy.js`. Das Feld 'sector' der Universumsdatei ist fuer rund hundert von knapp siebentausend Titeln gefuellt. Die SIC-Zuordnung ist die Klassifikation, ueber die auch die Peerperzentile des Produkts laufen.

**Die acht benannten Sektoren des Auftrags**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 467 | 6,08 % | -161 | 2,99 | 8,55 |
| REITs | 186 | 5,53 % | -112 | 2,08 | 8,12 |
| Utilities | 141 | 2,82 % | -2 | 0,04 | 4,17 |
| Energy | 146 | 1,83 % | 4 | -0,07 | 6,41 |
| Consumer Staples | 112 | 0,69 % | 8 | -0,15 | 3,84 |
| Real Estate | 67 | 0,00 % | 9 | -0,17 | 7,72 |
| Financials | 877 | 1,45 % | 9 | -0,17 | 4,36 |
| Communication | 126 | 0,00 % | 18 | -0,32 | 3,96 |
| Health Care | 918 | 0,00 % | 18 | -0,33 | 3,75 |
| (other) | 490 | 0,00 % | 23 | -0,42 | 3,91 |
| Consumer Discretionary | 423 | 0,00 % | 25 | -0,46 | 3,76 |
| Materials | 293 | 0,00 % | 30 | -0,56 | 4,01 |
| Industrials | 432 | 0,00 % | 33 | -0,61 | 3,84 |
| Technology | 713 | 0,00 % | 34 | -0,63 | 4,06 |

> Einteilung `AUDIT_LOCAL_SIC_RANGES`. Gilt nur fuer diese Studie und ist keine Produkttaxonomie. Die Bereiche stehen hier, damit jede Zuordnung nachrechenbar ist. Die SIC-Bereiche: Energy 1200–1399/2900–2999/4600–4619 · Utilities 4900–4991 · REITs 6798 · Financials 6000–6499/6700–6797/6799 · Real Estate 6500–6599 · Health Care 2833–2836/3826/3841–3851/8000–8099 · Technology 3570–3579/3600–3699/7370–7379 · Communication 2700–2799/4800–4899/7800–7841 · Materials 1000–1099/1400–1499/2600–2699/2800–2824/2840–2899/3200–3399 · Consumer Staples 2000–2199/2825–2832/5400–5499/5912 · Consumer Discretionary 2200–2399/3700–3799/5200–5399/5500–5911/5913–5999/7000–7099/7900–7999 · Industrials 1500–1799/3400–3569/3580–3599/3710–3728/4000–4599/4620–4799/8700–8748.

**Die Peertaxonomie des Produkts (SIC-Division)**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 467 | 6,08 % | -161 | 2,99 | 8,55 |
| H · Finance, Insurance, And Real Estate | 1.130 | 1,93 % | 4 | -0,07 | 6,07 |
| E · Transportation, Communications, Electric, Gas, And Sanitary Services | 386 | 1,41 % | 8 | -0,15 | 4,91 |
| F · Wholesale Trade | 101 | 0,00 % | 19 | -0,35 | 3,58 |
| D · Manufacturing | 1.904 | 0,00 % | 23 | -0,43 | 3,82 |
| I · Services | 871 | 0,00 % | 26 | -0,48 | 4,04 |
| G · Retail Trade | 217 | 0,00 % | 28 | -0,52 | 3,78 |
| B · Mining | 238 | 0,00 % | 29 | -0,53 | 4,35 |
| A · Agriculture, Forestry, And Fishing | 18 | 0,00 % | 42 | -0,78 | 4,07 |
| C · Construction | 59 | 0,00 % | 52 | -0,96 | 3,72 |

Sektoren mit weniger als zehn Titeln sind ausgelassen: aus vier Titeln einen Sektorbefund zu machen wäre eine Zahl ohne Aussage.

## 8 · Strategiewirkung

Die Momentumnote wird auf beiden Basen aus denselben sechs Komponenten und denselben Gewichten wie in der Produktion nachgebaut, aber nur auf Universumsperzentilen — die Produktion mischt zusätzlich Peergruppen dazu. Wie nah die Simulation an der veröffentlichten Note liegt, steht daneben; ohne diese Zahl wäre die Strategiewirkung eine Behauptung über ein ungeprüftes Modell.

| | |
|---|---:|
| Grundlage | `EVIDENCE_AT_OR_BEFORE_CUTOFF` |
| veröffentlichtes Evidence vom | 2026-12-08 (-1 Tage nach dem Stichtag) |
| ausgeschlossen, weil Fundamentaldaten erst nach dem Stichtag öffentlich | 0 |
| ρ Simulation (Gesamtrendite) zur veröffentlichten Note | 0,9491 |
| ρ Simulation (Kursrendite) zur veröffentlichten Note | 0,9571 |
| bewertete Titel: veröffentlicht / Kurs / gesamt | 4.759 / 5.391 / 5.391 |

**Die Momentumnote selbst, Kurs gegen gesamt:** ρ 0,9920 · Median 47 Ränge · P95 256 · Maximum 5.221 · 242 Titel bewegen sich um mindestens 5 Perzentilpunkte, 53 um mindestens 10.

| Strategie | Treffer auf Kursrendite | auf Gesamtrendite | fallen heraus | kommen hinzu | Wechselanteil |
|---|---:|---:|---:|---:|---:|
| Momentum Leader (`momentum-leader`) | 412 | 402 | 19 | 9 | 6,8 % |
| Quality Momentum (`quality-momentum`) | 41 | 36 | 5 | 0 | 12,2 % |
| Future Leader (`future-leader`) | 22 | 23 | 0 | 1 | 4,4 % |
| Value Momentum (`value-momentum`) | 206 | 203 | 6 | 3 | 4,4 % |

Keine Produktionsstrategie wurde dabei überschrieben. Die Simulation läuft neben der Produktion.

## 9 · Historische Robustheit

Derselbe Vergleich an mehreren Stichtagen. Jeder Stichtag sieht ausschließlich Bars bis zu seinem eigenen Datum.

| Stichtag | Handelstage zurück | Titel | ρ `12M-1M` | Median Rang | P95 | ≥5 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---|
| 2026-12-09 | 0 | 5.391 | 0,9921 | 45 | 256,5 | 253 | 21 / 21 |
| 2025-12-08 | 252 | 5.068 | 0,9929 | 46 | 301 | 468 | 9 / 9 |
| 2024-12-04 | 504 | 4.849 | 0,9924 | 46 | 294 | 523 | 14 / 14 |
| 2023-12-04 | 756 | 4.663 | 0,9406 | 80 | 281,9 | 426 | 65 / 65 |
| 2022-12-01 | 1.008 | 4.491 | 0,9959 | 37 | 192,5 | 170 | 19 / 19 |

An den historischen Stichtagen gibt es **keine** Strategiewirkung: die nicht-momentumbasierten Faktornoten liegen nur zu einem Stichtag vor, und sie auf ein früheres Datum zu legen wäre Future Leakage. Dort steht `PUBLISHED_FACTOR_EVIDENCE_IS_NOT_POINT_IN_TIME` statt einer Zahl.

## 10 · Maschinenlesbarer Stand

| Flag | Wert |
|---|---|
| `FULL_UNIVERSE_RETURN_AUDIT` | `PASS` |
| `DUAL_RETURN_SERIES_CAPABLE_UNIVERSE` | `5782` |
| `PRICE_VS_TOTAL_RANK_CORRELATION` | `3M` 0,9915 · `6M` 0,9909 · `12M` 0,9909 · `12M-1M` 0,9921 · `RELATIVE_STRENGTH` 0,9909 |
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
