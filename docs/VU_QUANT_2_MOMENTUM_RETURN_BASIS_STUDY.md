# VISION UNIVERSE® QUANT 2.0 — Return-Basis-Studie über das Produktuniversum

> Erzeugt aus `quant/data/providers/return-basis-input-audit.json` und `quant/data/providers/return-basis-universe-study.json`. Dieses Dokument wird gerendert, nicht geschrieben: keine Zahl darin stammt aus einer anderen Quelle als den Artefakten.

| | |
|---|---|
| Stand der Messung | 2026-12-17T00:13:14.000Z |
| Bestand | `CANONICAL_HISTORY` |
| Studienlogik | `1.0.0` · Reihen `vu-return-series-1.0.0` · Vergleich `vu-return-basis-comparison-1.0.0` |
| Entscheidung | **PENDING_METHOD_DECISION** |

Diese Studie entscheidet nichts. Sie misst, was zwischen zwei Return-Basen wirklich passiert, damit die Entscheidung danach auf Zahlen steht statt auf fünf Titeln. Die Golden Five kommen darin ausschließlich als Regressionsfälle vor.

## 1 · Was an Daten wirklich da ist

Gemessen, nicht geschätzt. Ein Titel ohne Reihe zählt als fehlend und nicht als Null; ein Titel ohne Dividendenereignis ist etwas anderes als einer ohne Dividendenspalte.

| Größe | Titel |
|---|---:|
| `CANONICAL_PRODUCT_UNIVERSE` | 5.765 |
| `CANONICAL_HISTORY_UNIVERSE` | 5.764 |
| `RAW_CLOSE_AVAILABLE` | 5.764 |
| `SPLIT_FACTOR_AVAILABLE` | 5.764 |
| `DIVIDEND_COLUMN_AVAILABLE` | 5.764 |
| `DIVIDEND_EVENTS_AVAILABLE` | 2.888 |
| `ADJUSTED_CLOSE_AVAILABLE` | 5.764 |
| `TRADING_DATES_AVAILABLE` | 5.764 |
| `ADJUSTMENT_STATUS_PRESENT` | 5.764 |
| `RETURN_BASIS_IDENTIFIABLE_UNIVERSE` | 5.764 |

**Warum der Rest ausgeschlossen ist**

| Grund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

Quellen: `CANONICAL_STORE` 5.764. Bereinigungsstufe: `adjusted` 5.764.

## 2 · Die beiden Reihen

Aus **einem** Satz Bars entstehen zwei Reihen, und keine davon ist eine Umdeutung einer veröffentlichten Zahl.

- **A · `SPLIT_ADJUSTED_PRICE`** — rückwärts aus `close` und `splitFactor` rekonstruiert. Der Splitsprung fällt heraus, die Dividendenlücke bleibt stehen, weil sie am Markt wirklich passiert ist. Basis für Chart, Technical, Setup, Elliott und Kursmomentum.
- **B · `TOTAL_RETURN`** — die `adjustedClose`-Spalte, deren Gesamtrendite-Eigenschaft nachgewiesen ist. Basis für Backtest, Portfolio-Performance, Benchmark und die empirische Momentumprüfung.

Bewusst **nicht** die adjClose-Spalte für A: sie ist gesamtrenditebereinigt und trüge damit genau das in die Kursanalyse, was dort nicht hineingehört.

**Beide Basen baubar:** 5.764 Titel von 5.765 im Produktuniversum, 5.764 davon mit gefundener Reihe.

| Ausschlussgrund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

### Der Nachweis, dass Reihe B eine Gesamtrendite-Reihe ist

An einem Ex-Tag ohne Split muss gelten: `(adj_vor/close_vor) / (adj_jetzt/close_jetzt) = 1 − Dividende/close_vor`. Bei reiner Splitbereinigung stünde dort 1.

| | |
|---|---:|
| Urteil | **TOTAL_RETURN_NOT_UNIFORM** |
| geprüfte Titel | 2.878 |
| geprüfte Ereignisse | 57.759 |
| davon konsistent | 56.945 |
| schlechtester Fehler | 131,0514 % |
| Toleranz | 0,20 % |

**Nicht jeder Fehlschlag ist ein Befund.** Die Formel gilt für eine Bardividende und sonst nichts. Eine Abspaltung, eine Sachausschüttung, ein Bezugsrecht — jedes davon bereinigt der Anbieter, und keines steht vollständig in der Dividendenspalte. Deshalb wird jede Abweichung eingeordnet statt gezählt: die **implizite Ausschüttung** ist das, was die Bereinigung tatsächlich herausgenommen hat.

| Einordnung | Ereignisse | |
|---|---:|---|
| `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | 730 | bereinigt, aber nicht um den gemeldeten Barbetrag — die Signatur einer Abspaltung: der Anbieter rechnet den Wert der verteilten Anteile am Ex-Tag heraus, nicht die Zahl in der Dividendenspalte |
| `NO_ADJUSTMENT_AT_ALL` | 55 | **gar nicht bereinigt** — an diesem Tag ist die Spalte keine Gesamtrendite |
| `ADJUSTMENT_INCONSISTENT` | 23 | bereinigt, aber weit außerhalb des Bandes um die Ausschüttung — was dort herausgerechnet wurde, erklärt diese Prüfung nicht |
| `ADJUSTMENT_ON_NEIGHBOURING_DAY` | 6 | bereinigt am Nachbartag — ein Datumsversatz, keine fehlende Bereinigung |

Als *bereinigt* zählt ein Tag, dessen implizite Ausschüttung zwischen dem 0,60- und dem 1,40-fachen der gemeldeten liegt. Die Grenze entscheidet die Frage "wurde überhaupt bereinigt", nicht "stimmt der Betrag".

| Größe der Ausschüttung | `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | `ADJUSTMENT_ON_NEIGHBOURING_DAY` | `NO_ADJUSTMENT_AT_ALL` | `ADJUSTMENT_INCONSISTENT` |
|---|---:|---:|---:|---:|
| `LARGE_DISTRIBUTION` | 498 | 2 | 13 | 12 |
| `ORDINARY_DIVIDEND` | 232 | 4 | 42 | 11 |

`ORDINARY_DIVIDEND` ist eine Ausschüttung unter fünf Prozent des Kurses, `LARGE_DISTRIBUTION` alles darüber — der Sache nach meist eine Abspaltung oder Sonderausschüttung.

Betroffen sind 462 von 2.878 geprüften Titeln (16,05 %).

**Erklärt: 736 · unerklärt: 78** (0,135 % aller geprüften Ereignisse). Das Urteil steht auf den unerklärten: eine Reihe, die eine Dividende gar nicht oder nur zum Teil herausrechnet, ist an diesem Tag keine Gesamtrendite-Reihe, und keine Einordnung erklärt das weg.

Titel mit Abweichungen (erste 10 von 50 aufgezeichneten): `ref_MMM` 23/24 · `ref_DD` 23/24 · `ref_UIS` 1/3 · `ref_AXR` 5/6 · `ref_NYT` 23/24 · `ref_PHI` 23/24 · `ref_SIEB` 22/24 · `ref_SSL` 23/24 · `ref_AIRT` 16/19 · `ref_T` 23/24.

### Was die Produktion heute rechnet

Diese Frage stand im Return-Semantics-Vertrag als `UNKNOWN_UNTIL_MEASURED`. Sie ist jetzt gemessen — beantwortet, nicht entschieden.

| | |
|---|---|
| Artefakt | `quant/data/product/factor-evidence-v1` |
| Einträge | 5.688 |
| Preisbasis | `close` 5.688 |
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

Stichtag **2026-12-16**, 5.372 Titel mit ausreichender Historie.

**Ausgeschlossen, weil die Gesamtrendite-Reihe in genau diesem Fenster nicht belegt ist:**

| Stichtag | Titel im Fenster | ausgeschlossen | verglichen | betroffene Titel |
|---|---:|---:|---:|---|
| 2026-12-16 | 5.411 | 39 | 5.372 | CMCSA, THRM, AKO-A, FCX, DSWL, CIB, HIHO, FMX, AU, SITC, GJS, KNDI, CVI, GJP, GJR, BIP, TFII, BPOPM, CARE, VISN, BWLP, CMBT, FSV, CTVA, NMCO, DCOMP, TFINP, VOXR, CCNEP, BIP-P-A, BIP-P-B, RLYB, JCSE, HSHP, FER, AEBI, OCCIM, STRF, STRK |
| 2025-12-15 | 5.058 | 0 | 5.058 |  |
| 2024-12-11 | 4.838 | 0 | 4.838 |  |
| 2023-12-11 | 4.668 | 11 | 4.657 | NYT, GAP, CUZ, BNS, PKBK, OC, ACM, BRX, NFE, CDZIP, SLVM |
| 2022-12-08 | 4.491 | 0 | 4.491 |  |

Diese Titel tragen einen Bereinigungstag, den die Prüfung oben nicht erklären kann, **innerhalb** des Fensters, über das hier gerechnet wird. Ihre Gesamtrendite-Reihe ist dort nicht belegt — also hat sie in einem Vergleich beider Basen nichts verloren. Die Alternative wäre eine Toleranz gewesen; die Zahl steht hier, damit sichtbar bleibt, wie klein der Ausschluss ist. Wären es viele, taugte die Studie nichts.

Ein Faktorwert ist im Produkt kein Prozentwert, sondern ein Perzentil. Deshalb ist die Rangverschiebung die Messung und der Wertunterschied nur der Zwischenschritt.

| Messgröße | `UNIVERSE_N` | ρ | Median Rang | P90 | P95 | Max | ≥1 Pz | ≥5 Pz | ≥10 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `3M` | 5.372 | 0,9903 | 27 | 92 | 112 | 5.316 | 1.786 | 57 | 19 | 14 / 14 |
| `6M` | 5.372 | 0,9906 | 31 | 145 | 179 | 5.262 | 2.012 | 124 | 22 | 18 / 18 |
| `12M` | 5.372 | 0,9885 | 46 | 217,9 | 266 | 5.155 | 2.518 | 262 | 43 | 18 / 18 |
| `12M-1M` | 5.372 | 0,9917 | 47 | 190 | 247,4 | 5.018 | 2.530 | 242 | 33 | 21 / 21 |
| `RELATIVE_STRENGTH` | 5.372 | 0,9885 | 46 | 217,9 | 266 | 5.155 | 2.518 | 262 | 43 | 18 / 18 |

`ρ` ist die Spearman-Rangkorrelation zwischen beiden Basen, `Pz` Perzentilpunkte, `Dezil ab/zu` der Wechsel im obersten Zehntel. Aus einem Median allein folgt nichts: ein Median von null Rängen und ein P95 von mehreren hundert sind gleichzeitig wahr, und nur der zweite Wert entscheidet, ob ein Titel aus dem obersten Dezil fällt.

**Die größten Perzentilbewegungen** (Messgröße `12M-1M`, die schwerste Momentumkomponente der Produktion)

| Titel | Sektor | Segment | Rendite Kurs | Rendite gesamt | Pz Kurs | Pz gesamt | Δ Pz | Δ Rang |
|---|---|---|---:|---:|---:|---:|---:|---:|
| NWGL | D · Manufacturing | `NO_DIVIDEND` | -97,8 % | 75,8 % | 1,8 | 95,2 | 93,4 | -5.018 |
| ZONE | D · Manufacturing | `NO_DIVIDEND` | -81,9 % | 986,2 % | 6,9 | 99,9 | 93,0 | -4.997 |
| AZTR | D · Manufacturing | `NO_DIVIDEND` | -79,1 % | 108,9 % | 7,8 | 97,4 | 89,7 | -4.815 |
| CHOW | I · Services | `NO_DIVIDEND` | -56,3 % | 337,3 % | 16,6 | 99,7 | 83,1 | -4.463 |
| TORO | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -28,3 % | 44,3 % | 30,9 | 89,0 | 58,1 | -3.118 |
| YARW | D · Manufacturing | `HIGH_YIELD` | -22,6 % | 38,6 % | 34,5 | 87,0 | 52,5 | -2.821 |
| TASK | I · Services | `HIGH_YIELD` | -22,8 % | 20,3 % | 34,4 | 76,5 | 42,1 | -2.263 |
| RILY | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -16,9 % | 21,1 % | 39,8 | 77,1 | 37,4 | -2.006 |
| NLOP | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -70,3 % | -13,5 % | 10,7 | 40,1 | 29,4 | -1.580 |
| TLF | D · Manufacturing | `HIGH_YIELD` | -12,7 % | 15,2 % | 44,9 | 72,1 | 27,2 | -1.461 |
| SACH | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -40,7 % | -5,0 % | 24,0 | 49,3 | 25,3 | -1.358 |
| MIDD | D · Manufacturing | `HIGH_YIELD` | -7,6 % | 15,7 % | 49,8 | 72,5 | 22,7 | -1.219 |
| PDX | (unclassified) | `HIGH_YIELD` | -5,0 % | 18,5 % | 52,5 | 75,1 | 22,7 | -1.217 |
| BCAT | (unclassified) | `HIGH_YIELD` | -12,5 % | 7,9 % | 45,1 | 65,3 | 20,2 | -1.085 |
| AD | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -43,7 % | -13,0 % | 22,6 | 40,8 | 18,2 | -977 |

## 6 · Dividendenschieflage

Segmentiert nach nachlaufender Zwölfmonatsrendite: jede Ausschüttung gegen den Kurs **ihres** Tages, die Quotienten summiert — splitfest ohne Bereinigung.

**`12M-1M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.015 | 0,00 % | 35 | -0,65 | 3,57 |
| `LOW_YIELD` | 708 | 0,96 % | 49 | -0,90 | 3,00 |
| `MEDIUM_YIELD` | 636 | 2,74 % | -13 | 0,23 | 1,71 |
| `HIGH_YIELD` | 1.013 | 6,02 % | -149 | 2,77 | 8,64 |

**`12M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.015 | 0,00 % | 31 | -0,58 | 4,10 |
| `LOW_YIELD` | 708 | 1,02 % | 57 | -1,06 | 3,41 |
| `MEDIUM_YIELD` | 636 | 2,82 % | -4 | 0,07 | 1,66 |
| `HIGH_YIELD` | 1.013 | 6,43 % | -155 | 2,89 | 9,01 |

## 7 · Sektorschieflage

Klassifikation: **SIC_DIVISION**, aus `quant/data/product/factor-evidence-v1 (peer.industry) via quant/engines/sic-peer-taxonomy.js`. Das Feld 'sector' der Universumsdatei ist fuer rund hundert von knapp siebentausend Titeln gefuellt. Die SIC-Zuordnung ist die Klassifikation, ueber die auch die Peerperzentile des Produkts laufen.

**Die acht benannten Sektoren des Auftrags**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 472 | 5,77 % | -150 | 2,79 | 8,54 |
| REITs | 186 | 5,15 % | -99 | 1,83 | 8,27 |
| Utilities | 140 | 2,82 % | -14 | 0,26 | 3,73 |
| Energy | 146 | 2,09 % | 3 | -0,05 | 5,83 |
| Consumer Staples | 109 | 0,70 % | 8 | -0,15 | 3,55 |
| Real Estate | 66 | 0,00 % | 9 | -0,17 | 7,20 |
| Financials | 868 | 1,40 % | 10 | -0,18 | 3,71 |
| Communication | 125 | 0,00 % | 16 | -0,30 | 3,87 |
| Health Care | 914 | 0,00 % | 21 | -0,39 | 3,35 |
| Consumer Discretionary | 422 | 0,00 % | 27 | -0,49 | 3,53 |
| (other) | 490 | 0,00 % | 27 | -0,50 | 3,56 |
| Materials | 293 | 0,00 % | 30 | -0,56 | 3,50 |
| Industrials | 431 | 0,00 % | 33 | -0,61 | 3,57 |
| Technology | 710 | 0,00 % | 33 | -0,61 | 3,48 |

> Einteilung `AUDIT_LOCAL_SIC_RANGES`. Gilt nur fuer diese Studie und ist keine Produkttaxonomie. Die Bereiche stehen hier, damit jede Zuordnung nachrechenbar ist. Die SIC-Bereiche: Energy 1200–1399/2900–2999/4600–4619 · Utilities 4900–4991 · REITs 6798 · Financials 6000–6499/6700–6797/6799 · Real Estate 6500–6599 · Health Care 2833–2836/3826/3841–3851/8000–8099 · Technology 3570–3579/3600–3699/7370–7379 · Communication 2700–2799/4800–4899/7800–7841 · Materials 1000–1099/1400–1499/2600–2699/2800–2824/2840–2899/3200–3399 · Consumer Staples 2000–2199/2825–2832/5400–5499/5912 · Consumer Discretionary 2200–2399/3700–3799/5200–5399/5500–5911/5913–5999/7000–7099/7900–7999 · Industrials 1500–1799/3400–3569/3580–3599/3710–3728/4000–4599/4620–4799/8700–8748.

**Die Peertaxonomie des Produkts (SIC-Division)**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 472 | 5,77 % | -150 | 2,79 | 8,54 |
| H · Finance, Insurance, And Real Estate | 1.120 | 1,85 % | 4 | -0,07 | 5,74 |
| E · Transportation, Communications, Electric, Gas, And Sanitary Services | 384 | 1,28 % | 8 | -0,14 | 4,35 |
| B · Mining | 238 | 0,00 % | 21 | -0,38 | 3,84 |
| D · Manufacturing | 1.893 | 0,00 % | 25 | -0,47 | 3,40 |
| G · Retail Trade | 215 | 0,00 % | 25 | -0,47 | 3,57 |
| F · Wholesale Trade | 101 | 0,00 % | 25 | -0,47 | 3,78 |
| I · Services | 872 | 0,00 % | 28 | -0,52 | 3,61 |
| A · Agriculture, Forestry, And Fishing | 18 | 0,00 % | 30 | -0,56 | 3,17 |
| C · Construction | 59 | 0,00 % | 55 | -1,02 | 3,46 |

Sektoren mit weniger als zehn Titeln sind ausgelassen: aus vier Titeln einen Sektorbefund zu machen wäre eine Zahl ohne Aussage.

## 8 · Strategiewirkung

Die Momentumnote wird auf beiden Basen aus denselben sechs Komponenten und denselben Gewichten wie in der Produktion nachgebaut, aber nur auf Universumsperzentilen — die Produktion mischt zusätzlich Peergruppen dazu. Wie nah die Simulation an der veröffentlichten Note liegt, steht daneben; ohne diese Zahl wäre die Strategiewirkung eine Behauptung über ein ungeprüftes Modell.

| | |
|---|---:|
| Grundlage | `EVIDENCE_AT_OR_BEFORE_CUTOFF` |
| veröffentlichtes Evidence vom | 2026-12-15 (-1 Tage nach dem Stichtag) |
| ausgeschlossen, weil Fundamentaldaten erst nach dem Stichtag öffentlich | 0 |
| ρ Simulation (Gesamtrendite) zur veröffentlichten Note | 0,9455 |
| ρ Simulation (Kursrendite) zur veröffentlichten Note | 0,9548 |
| bewertete Titel: veröffentlicht / Kurs / gesamt | 4.738 / 5.372 / 5.372 |

**Die Momentumnote selbst, Kurs gegen gesamt:** ρ 0,9913 · Median 46 Ränge · P95 260 · Maximum 5.110 · 252 Titel bewegen sich um mindestens 5 Perzentilpunkte, 44 um mindestens 10.

| Strategie | Treffer auf Kursrendite | auf Gesamtrendite | fallen heraus | kommen hinzu | Wechselanteil |
|---|---:|---:|---:|---:|---:|
| Momentum Leader (`momentum-leader`) | 398 | 393 | 15 | 10 | 6,3 % |
| Quality Momentum (`quality-momentum`) | 41 | 41 | 1 | 1 | 4,9 % |
| Future Leader (`future-leader`) | 23 | 19 | 5 | 1 | 26,1 % |
| Value Momentum (`value-momentum`) | 189 | 187 | 5 | 3 | 4,2 % |

Keine Produktionsstrategie wurde dabei überschrieben. Die Simulation läuft neben der Produktion.

## 9 · Historische Robustheit

Derselbe Vergleich an mehreren Stichtagen. Jeder Stichtag sieht ausschließlich Bars bis zu seinem eigenen Datum.

| Stichtag | Handelstage zurück | Titel | ρ `12M-1M` | Median Rang | P95 | ≥5 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---|
| 2026-12-16 | 0 | 5.372 | 0,9917 | 47 | 247,4 | 242 | 21 / 21 |
| 2025-12-15 | 252 | 5.058 | 0,9930 | 47 | 296 | 459 | 11 / 11 |
| 2024-12-11 | 504 | 4.838 | 0,9933 | 46 | 280 | 398 | 9 / 9 |
| 2023-12-11 | 756 | 4.657 | 0,9393 | 80 | 270 | 338 | 62 / 62 |
| 2022-12-08 | 1.008 | 4.491 | 0,9959 | 34 | 189,5 | 163 | 21 / 21 |

An den historischen Stichtagen gibt es **keine** Strategiewirkung: die nicht-momentumbasierten Faktornoten liegen nur zu einem Stichtag vor, und sie auf ein früheres Datum zu legen wäre Future Leakage. Dort steht `PUBLISHED_FACTOR_EVIDENCE_IS_NOT_POINT_IN_TIME` statt einer Zahl.

## 10 · Maschinenlesbarer Stand

| Flag | Wert |
|---|---|
| `FULL_UNIVERSE_RETURN_AUDIT` | `PASS` |
| `DUAL_RETURN_SERIES_CAPABLE_UNIVERSE` | `5764` |
| `PRICE_VS_TOTAL_RANK_CORRELATION` | `3M` 0,9903 · `6M` 0,9906 · `12M` 0,9885 · `12M-1M` 0,9917 · `RELATIVE_STRENGTH` 0,9885 |
| `DIVIDEND_BIAS` | `MEASURED` |
| `SECTOR_BIAS` | `MEASURED` |
| `STRATEGY_IMPACT` | `MEASURED` |
| `HISTORICAL_ROBUSTNESS` | `MEASURED` |
| `UNEXPLAINED_ADJUSTMENTS_INSIDE_COMPARISON_WINDOW` | `0` |
| `EXCLUDED_FOR_UNEXPLAINED_ADJUSTMENT` | `50` |
| `METHODOLOGY_DECISION_READY` | `FAIL` |
| `QUANT_V2_MOMENTUM_RETURN_BASIS` | `PENDING_METHOD_DECISION` |

Artefakte: `quant/data/providers/return-basis-input-audit.json` · `quant/data/providers/return-basis-universe-study.json`

## 11 · Die drei Alternativen

Zur Entscheidung durch den Owner. Diese Studie legt keine davon fest; `QUANT_V2_MOMENTUM_RETURN_BASIS` steht auf **PENDING_METHOD_DECISION**.

**A · Splitbereinigtes Kursmomentum.** Quant V2 Momentum rechnet auf Reihe A, wie Chart, Technical, Setup und Elliott. Ein Haus, eine Kursbasis; die Momentumnote ist dann dieselbe Bewegung, die der Nutzer im Chart sieht. Preis: Dividenden zählen im Momentum nicht mit, und die veröffentlichten Komponentennamen (`totalReturn12m1m`) müssten umbenannt werden, weil sie dann keine Gesamtrendite mehr sind.

**B · Gesamtrenditemomentum.** Quant V2 Momentum bleibt auf Reihe B — das ist die heute gerechnete Basis. Momentum misst dann, was ein Anleger wirklich verdient hat. Preis: zwei Komponenten der Note (`distanceTo52wHigh`, `distanceToSma200`) sind Kursstrukturmaße und stünden weiter auf einer Reihe, in der Dividenden den Abstand zum Hoch verändern.

**C · Getrennt geführt.** Kursmomentum als Faktor, Gesamtrendite als eigene, klar benannte Anlegerevidenz daneben. Der Faktor bleibt in derselben Welt wie die übrige Kursanalyse, und die Frage "was hätte ich verdient" bekommt ihre eigene Zahl statt in den Faktor hineingerechnet zu werden. Preis: zwei Größen statt einer, und die Oberfläche muss den Unterschied erklären können.

Welche Alternative die Zahlen oben stützen, steht bewusst nicht hier. Die Messung ist das Material der Entscheidung, nicht die Entscheidung.
