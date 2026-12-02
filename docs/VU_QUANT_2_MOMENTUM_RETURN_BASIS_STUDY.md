# VISION UNIVERSE® QUANT 2.0 — Return-Basis-Studie über das Produktuniversum

> Erzeugt aus `quant/data/providers/return-basis-input-audit.json` und `quant/data/providers/return-basis-universe-study.json`. Dieses Dokument wird gerendert, nicht geschrieben: keine Zahl darin stammt aus einer anderen Quelle als den Artefakten.

| | |
|---|---|
| Stand der Messung | 2026-12-02T07:46:06.000Z |
| Bestand | `CANONICAL_HISTORY` |
| Studienlogik | `1.0.0` · Reihen `vu-return-series-1.0.0` · Vergleich `vu-return-basis-comparison-1.0.0` |
| Entscheidung | **PENDING_METHOD_DECISION** |

Diese Studie entscheidet nichts. Sie misst, was zwischen zwei Return-Basen wirklich passiert, damit die Entscheidung danach auf Zahlen steht statt auf fünf Titeln. Die Golden Five kommen darin ausschließlich als Regressionsfälle vor.

## 1 · Was an Daten wirklich da ist

Gemessen, nicht geschätzt. Ein Titel ohne Reihe zählt als fehlend und nicht als Null; ein Titel ohne Dividendenereignis ist etwas anderes als einer ohne Dividendenspalte.

| Größe | Titel |
|---|---:|
| `CANONICAL_PRODUCT_UNIVERSE` | 5.793 |
| `CANONICAL_HISTORY_UNIVERSE` | 5.792 |
| `RAW_CLOSE_AVAILABLE` | 5.792 |
| `SPLIT_FACTOR_AVAILABLE` | 5.792 |
| `DIVIDEND_COLUMN_AVAILABLE` | 5.792 |
| `DIVIDEND_EVENTS_AVAILABLE` | 2.889 |
| `ADJUSTED_CLOSE_AVAILABLE` | 5.792 |
| `TRADING_DATES_AVAILABLE` | 5.792 |
| `ADJUSTMENT_STATUS_PRESENT` | 5.792 |
| `RETURN_BASIS_IDENTIFIABLE_UNIVERSE` | 5.792 |

**Warum der Rest ausgeschlossen ist**

| Grund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

Quellen: `CANONICAL_STORE` 5.792. Bereinigungsstufe: `adjusted` 5.792.

## 2 · Die beiden Reihen

Aus **einem** Satz Bars entstehen zwei Reihen, und keine davon ist eine Umdeutung einer veröffentlichten Zahl.

- **A · `SPLIT_ADJUSTED_PRICE`** — rückwärts aus `close` und `splitFactor` rekonstruiert. Der Splitsprung fällt heraus, die Dividendenlücke bleibt stehen, weil sie am Markt wirklich passiert ist. Basis für Chart, Technical, Setup, Elliott und Kursmomentum.
- **B · `TOTAL_RETURN`** — die `adjustedClose`-Spalte, deren Gesamtrendite-Eigenschaft nachgewiesen ist. Basis für Backtest, Portfolio-Performance, Benchmark und die empirische Momentumprüfung.

Bewusst **nicht** die adjClose-Spalte für A: sie ist gesamtrenditebereinigt und trüge damit genau das in die Kursanalyse, was dort nicht hineingehört.

**Beide Basen baubar:** 5.792 Titel von 5.793 im Produktuniversum, 5.792 davon mit gefundener Reihe.

| Ausschlussgrund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

### Der Nachweis, dass Reihe B eine Gesamtrendite-Reihe ist

An einem Ex-Tag ohne Split muss gelten: `(adj_vor/close_vor) / (adj_jetzt/close_jetzt) = 1 − Dividende/close_vor`. Bei reiner Splitbereinigung stünde dort 1.

| | |
|---|---:|
| Urteil | **TOTAL_RETURN_NOT_UNIFORM** |
| geprüfte Titel | 2.879 |
| geprüfte Ereignisse | 57.700 |
| davon konsistent | 56.900 |
| schlechtester Fehler | 131,0514 % |
| Toleranz | 0,20 % |

**Nicht jeder Fehlschlag ist ein Befund.** Die Formel gilt für eine Bardividende und sonst nichts. Eine Abspaltung, eine Sachausschüttung, ein Bezugsrecht — jedes davon bereinigt der Anbieter, und keines steht vollständig in der Dividendenspalte. Deshalb wird jede Abweichung eingeordnet statt gezählt: die **implizite Ausschüttung** ist das, was die Bereinigung tatsächlich herausgenommen hat.

| Einordnung | Ereignisse | |
|---|---:|---|
| `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | 724 | bereinigt, aber nicht um den gemeldeten Barbetrag — die Signatur einer Abspaltung: der Anbieter rechnet den Wert der verteilten Anteile am Ex-Tag heraus, nicht die Zahl in der Dividendenspalte |
| `NO_ADJUSTMENT_AT_ALL` | 47 | **gar nicht bereinigt** — an diesem Tag ist die Spalte keine Gesamtrendite |
| `ADJUSTMENT_INCONSISTENT` | 23 | bereinigt, aber weit außerhalb des Bandes um die Ausschüttung — was dort herausgerechnet wurde, erklärt diese Prüfung nicht |
| `ADJUSTMENT_ON_NEIGHBOURING_DAY` | 6 | bereinigt am Nachbartag — ein Datumsversatz, keine fehlende Bereinigung |

Als *bereinigt* zählt ein Tag, dessen implizite Ausschüttung zwischen dem 0,60- und dem 1,40-fachen der gemeldeten liegt. Die Grenze entscheidet die Frage "wurde überhaupt bereinigt", nicht "stimmt der Betrag".

| Größe der Ausschüttung | `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | `ADJUSTMENT_ON_NEIGHBOURING_DAY` | `NO_ADJUSTMENT_AT_ALL` | `ADJUSTMENT_INCONSISTENT` |
|---|---:|---:|---:|---:|
| `LARGE_DISTRIBUTION` | 496 | 2 | 10 | 12 |
| `ORDINARY_DIVIDEND` | 228 | 4 | 37 | 11 |

`ORDINARY_DIVIDEND` ist eine Ausschüttung unter fünf Prozent des Kurses, `LARGE_DISTRIBUTION` alles darüber — der Sache nach meist eine Abspaltung oder Sonderausschüttung.

Betroffen sind 459 von 2.879 geprüften Titeln (15,94 %).

**Erklärt: 730 · unerklärt: 70** (0,121 % aller geprüften Ereignisse). Das Urteil steht auf den unerklärten: eine Reihe, die eine Dividende gar nicht oder nur zum Teil herausrechnet, ist an diesem Tag keine Gesamtrendite-Reihe, und keine Einordnung erklärt das weg.

Titel mit Abweichungen (erste 10 von 50 aufgezeichneten): `ref_MMM` 23/24 · `ref_DD` 23/24 · `ref_UIS` 1/3 · `ref_AXR` 5/6 · `ref_NYT` 23/24 · `ref_PHI` 23/24 · `ref_SIEB` 22/24 · `ref_SSL` 23/24 · `ref_AIRT` 16/19 · `ref_T` 23/24.

### Was die Produktion heute rechnet

Diese Frage stand im Return-Semantics-Vertrag als `UNKNOWN_UNTIL_MEASURED`. Sie ist jetzt gemessen — beantwortet, nicht entschieden.

| | |
|---|---|
| Artefakt | `quant/data/product/factor-evidence-v1` |
| Einträge | 5.734 |
| Preisbasis | `close` 5.734 |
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

Stichtag **2026-12-01**, 5.390 Titel mit ausreichender Historie.

**Ausgeschlossen, weil die Gesamtrendite-Reihe in genau diesem Fenster nicht belegt ist:**

| Stichtag | Titel im Fenster | ausgeschlossen | verglichen | betroffene Titel |
|---|---:|---:|---:|---|
| 2026-12-01 | 5.420 | 30 | 5.390 | CMCSA, THRM, FCX, CIB, HIHO, FMX, AU, SITC, HQI, KNDI, CVI, BIP, TFII, BPOPM, CARE, VISN, FSV, NEEPN, CTVA, DCOMP, VOXR, CCNEP, BIP-P-A, BIP-P-B, RLYB, JCSE, HSHP, FER, AEBI, OCCIM |
| 2025-11-28 | 5.067 | 0 | 5.067 |  |
| 2024-11-25 | 4.850 | 0 | 4.850 |  |
| 2023-11-24 | 4.677 | 11 | 4.666 | NYT, GAP, CUZ, BNS, PKBK, OC, ACM, BRX, NFE, CDZIP, SLVM |
| 2022-11-22 | 4.492 | 0 | 4.492 |  |

Diese Titel tragen einen Bereinigungstag, den die Prüfung oben nicht erklären kann, **innerhalb** des Fensters, über das hier gerechnet wird. Ihre Gesamtrendite-Reihe ist dort nicht belegt — also hat sie in einem Vergleich beider Basen nichts verloren. Die Alternative wäre eine Toleranz gewesen; die Zahl steht hier, damit sichtbar bleibt, wie klein der Ausschluss ist. Wären es viele, taugte die Studie nichts.

Ein Faktorwert ist im Produkt kein Prozentwert, sondern ein Perzentil. Deshalb ist die Rangverschiebung die Messung und der Wertunterschied nur der Zwischenschritt.

| Messgröße | `UNIVERSE_N` | ρ | Median Rang | P90 | P95 | Max | ≥1 Pz | ≥5 Pz | ≥10 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `3M` | 5.390 | 0,9930 | 28 | 108 | 137,6 | 5.327 | 1.742 | 75 | 11 | 16 / 16 |
| `6M` | 5.390 | 0,9936 | 30 | 149 | 177 | 5.300 | 1.962 | 124 | 25 | 14 / 14 |
| `12M` | 5.390 | 0,9916 | 48 | 203 | 268,1 | 5.075 | 2.559 | 267 | 41 | 19 / 19 |
| `12M-1M` | 5.390 | 0,9935 | 47 | 204 | 260 | 5.016 | 2.534 | 257 | 39 | 20 / 20 |
| `RELATIVE_STRENGTH` | 5.390 | 0,9916 | 48 | 203 | 268,1 | 5.075 | 2.559 | 267 | 41 | 19 / 19 |

`ρ` ist die Spearman-Rangkorrelation zwischen beiden Basen, `Pz` Perzentilpunkte, `Dezil ab/zu` der Wechsel im obersten Zehntel. Aus einem Median allein folgt nichts: ein Median von null Rängen und ein P95 von mehreren hundert sind gleichzeitig wahr, und nur der zweite Wert entscheidet, ob ein Titel aus dem obersten Dezil fällt.

**Die größten Perzentilbewegungen** (Messgröße `12M-1M`, die schwerste Momentumkomponente der Produktion)

| Titel | Sektor | Segment | Rendite Kurs | Rendite gesamt | Pz Kurs | Pz gesamt | Δ Pz | Δ Rang |
|---|---|---|---:|---:|---:|---:|---:|---:|
| ZONE | D · Manufacturing | `NO_DIVIDEND` | -80,8 % | 1.054,3 % | 6,8 | 99,9 | 93,1 | -5.016 |
| AZTR | D · Manufacturing | `NO_DIVIDEND` | -79,6 % | 104,0 % | 7,2 | 96,5 | 89,4 | -4.815 |
| SACH | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -20,4 % | 33,6 % | 34,2 | 81,8 | 47,6 | -2.564 |
| TASK | I · Services | `HIGH_YIELD` | -27,6 % | 12,7 % | 29,5 | 67,4 | 37,9 | -2.043 |
| YARW | D · Manufacturing | `HIGH_YIELD` | 3,3 % | 84,9 % | 60,4 | 95,2 | 34,8 | -1.876 |
| RILY | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -6,5 % | 36,4 % | 48,8 | 83,4 | 34,6 | -1.863 |
| TORO | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | 8,1 % | 117,7 % | 65,2 | 97,1 | 32,0 | -1.722 |
| AD | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -33,2 % | 3,4 % | 26,4 | 56,9 | 30,6 | -1.647 |
| NLOP | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -69,6 % | -13,8 % | 10,2 | 37,4 | 27,2 | -1.466 |
| TLF | D · Manufacturing | `HIGH_YIELD` | -19,4 % | 6,3 % | 35,0 | 60,8 | 25,8 | -1.390 |
| PDX | (unclassified) | `HIGH_YIELD` | -4,4 % | 19,1 % | 50,9 | 72,5 | 21,7 | -1.167 |
| TDS | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -14,8 % | 5,4 % | 39,1 | 59,6 | 20,6 | -1.109 |
| MIDD | D · Manufacturing | `HIGH_YIELD` | 0,6 % | 26,0 % | 56,9 | 77,2 | 20,4 | -1.098 |
| BCAT | (unclassified) | `HIGH_YIELD` | -4,0 % | 16,0 % | 51,2 | 70,3 | 19,1 | -1.029 |
| ECAT | (unclassified) | `HIGH_YIELD` | -15,6 % | 3,0 % | 38,1 | 56,4 | 18,3 | -986 |

## 6 · Dividendenschieflage

Segmentiert nach nachlaufender Zwölfmonatsrendite: jede Ausschüttung gegen den Kurs **ihres** Tages, die Quotienten summiert — splitfest ohne Bereinigung.

**`12M-1M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.021 | 0,00 % | 28 | -0,52 | 3,77 |
| `LOW_YIELD` | 704 | 0,95 % | 46 | -0,84 | 3,21 |
| `MEDIUM_YIELD` | 631 | 2,81 % | -11 | 0,20 | 1,54 |
| `HIGH_YIELD` | 1.034 | 6,25 % | -155 | 2,87 | 9,01 |

**`12M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.021 | 0,00 % | 30 | -0,56 | 3,79 |
| `LOW_YIELD` | 704 | 1,14 % | 48 | -0,89 | 3,36 |
| `MEDIUM_YIELD` | 631 | 3,14 % | -13 | 0,24 | 1,73 |
| `HIGH_YIELD` | 1.034 | 6,73 % | -151 | 2,79 | 8,91 |

## 7 · Sektorschieflage

Klassifikation: **SIC_DIVISION**, aus `quant/data/product/factor-evidence-v1 (peer.industry) via quant/engines/sic-peer-taxonomy.js`. Das Feld 'sector' der Universumsdatei ist fuer rund hundert von knapp siebentausend Titeln gefuellt. Die SIC-Zuordnung ist die Klassifikation, ueber die auch die Peerperzentile des Produkts laufen.

**Die acht benannten Sektoren des Auftrags**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 461 | 6,17 % | -176 | 3,27 | 8,98 |
| REITs | 186 | 5,41 % | -114 | 2,11 | 8,32 |
| Energy | 147 | 2,27 % | 3 | -0,06 | 4,51 |
| Utilities | 142 | 2,57 % | 4 | -0,06 | 3,93 |
| Consumer Staples | 113 | 0,71 % | 4 | -0,07 | 3,41 |
| Financials | 874 | 1,46 % | 9 | -0,17 | 4,09 |
| Real Estate | 67 | 0,00 % | 10 | -0,19 | 9,30 |
| Health Care | 918 | 0,00 % | 20 | -0,37 | 3,66 |
| (other) | 491 | 0,00 % | 22 | -0,41 | 3,76 |
| Communication | 126 | 0,00 % | 23 | -0,43 | 3,90 |
| Consumer Discretionary | 424 | 0,00 % | 23 | -0,43 | 3,59 |
| Industrials | 434 | 0,00 % | 25 | -0,45 | 3,85 |
| Materials | 292 | 0,00 % | 27 | -0,50 | 3,62 |
| Technology | 715 | 0,00 % | 28 | -0,52 | 3,79 |

> Einteilung `AUDIT_LOCAL_SIC_RANGES`. Gilt nur fuer diese Studie und ist keine Produkttaxonomie. Die Bereiche stehen hier, damit jede Zuordnung nachrechenbar ist. Die SIC-Bereiche: Energy 1200–1399/2900–2999/4600–4619 · Utilities 4900–4991 · REITs 6798 · Financials 6000–6499/6700–6797/6799 · Real Estate 6500–6599 · Health Care 2833–2836/3826/3841–3851/8000–8099 · Technology 3570–3579/3600–3699/7370–7379 · Communication 2700–2799/4800–4899/7800–7841 · Materials 1000–1099/1400–1499/2600–2699/2800–2824/2840–2899/3200–3399 · Consumer Staples 2000–2199/2825–2832/5400–5499/5912 · Consumer Discretionary 2200–2399/3700–3799/5200–5399/5500–5911/5913–5999/7000–7099/7900–7999 · Industrials 1500–1799/3400–3569/3580–3599/3710–3728/4000–4599/4620–4799/8700–8748.

**Die Peertaxonomie des Produkts (SIC-Division)**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 461 | 6,17 % | -176 | 3,27 | 8,98 |
| H · Finance, Insurance, And Real Estate | 1.127 | 1,91 % | 3 | -0,06 | 6,03 |
| E · Transportation, Communications, Electric, Gas, And Sanitary Services | 389 | 1,35 % | 8 | -0,15 | 4,10 |
| F · Wholesale Trade | 100 | 0,00 % | 20 | -0,36 | 3,96 |
| D · Manufacturing | 1.906 | 0,00 % | 21 | -0,39 | 3,67 |
| B · Mining | 239 | 0,00 % | 22 | -0,41 | 4,04 |
| I · Services | 873 | 0,00 % | 24 | -0,45 | 3,74 |
| G · Retail Trade | 218 | 0,00 % | 25 | -0,46 | 3,53 |
| A · Agriculture, Forestry, And Fishing | 18 | 0,00 % | 38 | -0,71 | 3,40 |
| C · Construction | 59 | 0,00 % | 57 | -1,06 | 3,59 |

Sektoren mit weniger als zehn Titeln sind ausgelassen: aus vier Titeln einen Sektorbefund zu machen wäre eine Zahl ohne Aussage.

## 8 · Strategiewirkung

Die Momentumnote wird auf beiden Basen aus denselben sechs Komponenten und denselben Gewichten wie in der Produktion nachgebaut, aber nur auf Universumsperzentilen — die Produktion mischt zusätzlich Peergruppen dazu. Wie nah die Simulation an der veröffentlichten Note liegt, steht daneben; ohne diese Zahl wäre die Strategiewirkung eine Behauptung über ein ungeprüftes Modell.

| | |
|---|---:|
| Grundlage | `EVIDENCE_AT_OR_BEFORE_CUTOFF` |
| veröffentlichtes Evidence vom | 2026-11-30 (-1 Tage nach dem Stichtag) |
| ausgeschlossen, weil Fundamentaldaten erst nach dem Stichtag öffentlich | 0 |
| ρ Simulation (Gesamtrendite) zur veröffentlichten Note | 0,9397 |
| ρ Simulation (Kursrendite) zur veröffentlichten Note | 0,9475 |
| bewertete Titel: veröffentlicht / Kurs / gesamt | 4.766 / 5.390 / 5.390 |

**Die Momentumnote selbst, Kurs gegen gesamt:** ρ 0,9930 · Median 47,5 Ränge · P95 272,6 · Maximum 5.086 · 274 Titel bewegen sich um mindestens 5 Perzentilpunkte, 56 um mindestens 10.

| Strategie | Treffer auf Kursrendite | auf Gesamtrendite | fallen heraus | kommen hinzu | Wechselanteil |
|---|---:|---:|---:|---:|---:|
| Momentum Leader (`momentum-leader`) | 377 | 366 | 17 | 6 | 6,1 % |
| Quality Momentum (`quality-momentum`) | 45 | 42 | 3 | 0 | 6,7 % |
| Future Leader (`future-leader`) | 22 | 20 | 2 | 0 | 9,1 % |
| Value Momentum (`value-momentum`) | 221 | 216 | 9 | 4 | 5,9 % |

Keine Produktionsstrategie wurde dabei überschrieben. Die Simulation läuft neben der Produktion.

## 9 · Historische Robustheit

Derselbe Vergleich an mehreren Stichtagen. Jeder Stichtag sieht ausschließlich Bars bis zu seinem eigenen Datum.

| Stichtag | Handelstage zurück | Titel | ρ `12M-1M` | Median Rang | P95 | ≥5 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---|
| 2026-12-01 | 0 | 5.390 | 0,9935 | 47 | 260 | 257 | 20 / 20 |
| 2025-11-28 | 252 | 5.067 | 0,9929 | 49 | 314 | 502 | 5 / 5 |
| 2024-11-25 | 504 | 4.850 | 0,9920 | 49 | 289 | 480 | 14 / 14 |
| 2023-11-24 | 756 | 4.666 | 0,9457 | 78 | 283 | 375 | 61 / 61 |
| 2022-11-22 | 1.008 | 4.492 | 0,9959 | 35 | 186,4 | 164 | 23 / 23 |

An den historischen Stichtagen gibt es **keine** Strategiewirkung: die nicht-momentumbasierten Faktornoten liegen nur zu einem Stichtag vor, und sie auf ein früheres Datum zu legen wäre Future Leakage. Dort steht `PUBLISHED_FACTOR_EVIDENCE_IS_NOT_POINT_IN_TIME` statt einer Zahl.

## 10 · Maschinenlesbarer Stand

| Flag | Wert |
|---|---|
| `FULL_UNIVERSE_RETURN_AUDIT` | `PASS` |
| `DUAL_RETURN_SERIES_CAPABLE_UNIVERSE` | `5792` |
| `PRICE_VS_TOTAL_RANK_CORRELATION` | `3M` 0,9930 · `6M` 0,9936 · `12M` 0,9916 · `12M-1M` 0,9935 · `RELATIVE_STRENGTH` 0,9916 |
| `DIVIDEND_BIAS` | `MEASURED` |
| `SECTOR_BIAS` | `MEASURED` |
| `STRATEGY_IMPACT` | `MEASURED` |
| `HISTORICAL_ROBUSTNESS` | `MEASURED` |
| `UNEXPLAINED_ADJUSTMENTS_INSIDE_COMPARISON_WINDOW` | `0` |
| `EXCLUDED_FOR_UNEXPLAINED_ADJUSTMENT` | `41` |
| `METHODOLOGY_DECISION_READY` | `FAIL` |
| `QUANT_V2_MOMENTUM_RETURN_BASIS` | `PENDING_METHOD_DECISION` |

Artefakte: `quant/data/providers/return-basis-input-audit.json` · `quant/data/providers/return-basis-universe-study.json`

## 11 · Die drei Alternativen

Zur Entscheidung durch den Owner. Diese Studie legt keine davon fest; `QUANT_V2_MOMENTUM_RETURN_BASIS` steht auf **PENDING_METHOD_DECISION**.

**A · Splitbereinigtes Kursmomentum.** Quant V2 Momentum rechnet auf Reihe A, wie Chart, Technical, Setup und Elliott. Ein Haus, eine Kursbasis; die Momentumnote ist dann dieselbe Bewegung, die der Nutzer im Chart sieht. Preis: Dividenden zählen im Momentum nicht mit, und die veröffentlichten Komponentennamen (`totalReturn12m1m`) müssten umbenannt werden, weil sie dann keine Gesamtrendite mehr sind.

**B · Gesamtrenditemomentum.** Quant V2 Momentum bleibt auf Reihe B — das ist die heute gerechnete Basis. Momentum misst dann, was ein Anleger wirklich verdient hat. Preis: zwei Komponenten der Note (`distanceTo52wHigh`, `distanceToSma200`) sind Kursstrukturmaße und stünden weiter auf einer Reihe, in der Dividenden den Abstand zum Hoch verändern.

**C · Getrennt geführt.** Kursmomentum als Faktor, Gesamtrendite als eigene, klar benannte Anlegerevidenz daneben. Der Faktor bleibt in derselben Welt wie die übrige Kursanalyse, und die Frage "was hätte ich verdient" bekommt ihre eigene Zahl statt in den Faktor hineingerechnet zu werden. Preis: zwei Größen statt einer, und die Oberfläche muss den Unterschied erklären können.

Welche Alternative die Zahlen oben stützen, steht bewusst nicht hier. Die Messung ist das Material der Entscheidung, nicht die Entscheidung.
