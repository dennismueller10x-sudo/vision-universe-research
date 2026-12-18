# VISION UNIVERSE® QUANT 2.0 — Return-Basis-Studie über das Produktuniversum

> Erzeugt aus `quant/data/providers/return-basis-input-audit.json` und `quant/data/providers/return-basis-universe-study.json`. Dieses Dokument wird gerendert, nicht geschrieben: keine Zahl darin stammt aus einer anderen Quelle als den Artefakten.

| | |
|---|---|
| Stand der Messung | 2026-12-18T06:40:16.000Z |
| Bestand | `CANONICAL_HISTORY` |
| Studienlogik | `1.0.0` · Reihen `vu-return-series-1.0.0` · Vergleich `vu-return-basis-comparison-1.0.0` |
| Entscheidung | **PENDING_METHOD_DECISION** |

Diese Studie entscheidet nichts. Sie misst, was zwischen zwei Return-Basen wirklich passiert, damit die Entscheidung danach auf Zahlen steht statt auf fünf Titeln. Die Golden Five kommen darin ausschließlich als Regressionsfälle vor.

## 1 · Was an Daten wirklich da ist

Gemessen, nicht geschätzt. Ein Titel ohne Reihe zählt als fehlend und nicht als Null; ein Titel ohne Dividendenereignis ist etwas anderes als einer ohne Dividendenspalte.

| Größe | Titel |
|---|---:|
| `CANONICAL_PRODUCT_UNIVERSE` | 5.760 |
| `CANONICAL_HISTORY_UNIVERSE` | 5.759 |
| `RAW_CLOSE_AVAILABLE` | 5.759 |
| `SPLIT_FACTOR_AVAILABLE` | 5.759 |
| `DIVIDEND_COLUMN_AVAILABLE` | 5.759 |
| `DIVIDEND_EVENTS_AVAILABLE` | 2.887 |
| `ADJUSTED_CLOSE_AVAILABLE` | 5.759 |
| `TRADING_DATES_AVAILABLE` | 5.759 |
| `ADJUSTMENT_STATUS_PRESENT` | 5.759 |
| `RETURN_BASIS_IDENTIFIABLE_UNIVERSE` | 5.759 |

**Warum der Rest ausgeschlossen ist**

| Grund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

Quellen: `CANONICAL_STORE` 5.759. Bereinigungsstufe: `adjusted` 5.759.

## 2 · Die beiden Reihen

Aus **einem** Satz Bars entstehen zwei Reihen, und keine davon ist eine Umdeutung einer veröffentlichten Zahl.

- **A · `SPLIT_ADJUSTED_PRICE`** — rückwärts aus `close` und `splitFactor` rekonstruiert. Der Splitsprung fällt heraus, die Dividendenlücke bleibt stehen, weil sie am Markt wirklich passiert ist. Basis für Chart, Technical, Setup, Elliott und Kursmomentum.
- **B · `TOTAL_RETURN`** — die `adjustedClose`-Spalte, deren Gesamtrendite-Eigenschaft nachgewiesen ist. Basis für Backtest, Portfolio-Performance, Benchmark und die empirische Momentumprüfung.

Bewusst **nicht** die adjClose-Spalte für A: sie ist gesamtrenditebereinigt und trüge damit genau das in die Kursanalyse, was dort nicht hineingehört.

**Beide Basen baubar:** 5.759 Titel von 5.760 im Produktuniversum, 5.759 davon mit gefundener Reihe.

| Ausschlussgrund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

### Der Nachweis, dass Reihe B eine Gesamtrendite-Reihe ist

An einem Ex-Tag ohne Split muss gelten: `(adj_vor/close_vor) / (adj_jetzt/close_jetzt) = 1 − Dividende/close_vor`. Bei reiner Splitbereinigung stünde dort 1.

| | |
|---|---:|
| Urteil | **TOTAL_RETURN_NOT_UNIFORM** |
| geprüfte Titel | 2.877 |
| geprüfte Ereignisse | 57.746 |
| davon konsistent | 56.937 |
| schlechtester Fehler | 131,0514 % |
| Toleranz | 0,20 % |

**Nicht jeder Fehlschlag ist ein Befund.** Die Formel gilt für eine Bardividende und sonst nichts. Eine Abspaltung, eine Sachausschüttung, ein Bezugsrecht — jedes davon bereinigt der Anbieter, und keines steht vollständig in der Dividendenspalte. Deshalb wird jede Abweichung eingeordnet statt gezählt: die **implizite Ausschüttung** ist das, was die Bereinigung tatsächlich herausgenommen hat.

| Einordnung | Ereignisse | |
|---|---:|---|
| `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | 730 | bereinigt, aber nicht um den gemeldeten Barbetrag — die Signatur einer Abspaltung: der Anbieter rechnet den Wert der verteilten Anteile am Ex-Tag heraus, nicht die Zahl in der Dividendenspalte |
| `NO_ADJUSTMENT_AT_ALL` | 50 | **gar nicht bereinigt** — an diesem Tag ist die Spalte keine Gesamtrendite |
| `ADJUSTMENT_INCONSISTENT` | 23 | bereinigt, aber weit außerhalb des Bandes um die Ausschüttung — was dort herausgerechnet wurde, erklärt diese Prüfung nicht |
| `ADJUSTMENT_ON_NEIGHBOURING_DAY` | 6 | bereinigt am Nachbartag — ein Datumsversatz, keine fehlende Bereinigung |

Als *bereinigt* zählt ein Tag, dessen implizite Ausschüttung zwischen dem 0,60- und dem 1,40-fachen der gemeldeten liegt. Die Grenze entscheidet die Frage "wurde überhaupt bereinigt", nicht "stimmt der Betrag".

| Größe der Ausschüttung | `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | `ADJUSTMENT_ON_NEIGHBOURING_DAY` | `NO_ADJUSTMENT_AT_ALL` | `ADJUSTMENT_INCONSISTENT` |
|---|---:|---:|---:|---:|
| `LARGE_DISTRIBUTION` | 498 | 2 | 12 | 12 |
| `ORDINARY_DIVIDEND` | 232 | 4 | 38 | 11 |

`ORDINARY_DIVIDEND` ist eine Ausschüttung unter fünf Prozent des Kurses, `LARGE_DISTRIBUTION` alles darüber — der Sache nach meist eine Abspaltung oder Sonderausschüttung.

Betroffen sind 458 von 2.877 geprüften Titeln (15,92 %).

**Erklärt: 736 · unerklärt: 73** (0,126 % aller geprüften Ereignisse). Das Urteil steht auf den unerklärten: eine Reihe, die eine Dividende gar nicht oder nur zum Teil herausrechnet, ist an diesem Tag keine Gesamtrendite-Reihe, und keine Einordnung erklärt das weg.

Titel mit Abweichungen (erste 10 von 50 aufgezeichneten): `ref_MMM` 23/24 · `ref_DD` 23/24 · `ref_UIS` 1/3 · `ref_AXR` 5/6 · `ref_NYT` 23/24 · `ref_PHI` 23/24 · `ref_SIEB` 22/24 · `ref_SSL` 23/24 · `ref_AIRT` 16/19 · `ref_T` 23/24.

### Was die Produktion heute rechnet

Diese Frage stand im Return-Semantics-Vertrag als `UNKNOWN_UNTIL_MEASURED`. Sie ist jetzt gemessen — beantwortet, nicht entschieden.

| | |
|---|---|
| Artefakt | `quant/data/product/factor-evidence-v1` |
| Einträge | 5.684 |
| Preisbasis | `close` 5.684 |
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

Stichtag **2026-12-17**, 5.373 Titel mit ausreichender Historie.

**Ausgeschlossen, weil die Gesamtrendite-Reihe in genau diesem Fenster nicht belegt ist:**

| Stichtag | Titel im Fenster | ausgeschlossen | verglichen | betroffene Titel |
|---|---:|---:|---:|---|
| 2026-12-17 | 5.407 | 34 | 5.373 | CMCSA, THRM, AKO-A, DSWL, HIHO, SITC, GJS, KNDI, CVI, GJP, GJR, BIP, TFII, BPOPM, CARE, VISN, BWLP, CMBT, FSV, CTVA, NMCO, DCOMP, TFINP, VOXR, CCNEP, BIP-P-A, BIP-P-B, RLYB, JCSE, HSHP, FER, AEBI, OCCIM, STRF |
| 2025-12-16 | 5.054 | 0 | 5.054 |  |
| 2024-12-12 | 4.836 | 0 | 4.836 |  |
| 2023-12-12 | 4.668 | 11 | 4.657 | NYT, GAP, CUZ, BNS, PKBK, OC, ACM, BRX, NFE, CDZIP, SLVM |
| 2022-12-09 | 4.493 | 0 | 4.493 |  |

Diese Titel tragen einen Bereinigungstag, den die Prüfung oben nicht erklären kann, **innerhalb** des Fensters, über das hier gerechnet wird. Ihre Gesamtrendite-Reihe ist dort nicht belegt — also hat sie in einem Vergleich beider Basen nichts verloren. Die Alternative wäre eine Toleranz gewesen; die Zahl steht hier, damit sichtbar bleibt, wie klein der Ausschluss ist. Wären es viele, taugte die Studie nichts.

Ein Faktorwert ist im Produkt kein Prozentwert, sondern ein Perzentil. Deshalb ist die Rangverschiebung die Messung und der Wertunterschied nur der Zwischenschritt.

| Messgröße | `UNIVERSE_N` | ρ | Median Rang | P90 | P95 | Max | ≥1 Pz | ≥5 Pz | ≥10 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `3M` | 5.373 | 0,9903 | 27 | 100 | 117 | 5.311 | 1.782 | 65 | 20 | 14 / 14 |
| `6M` | 5.373 | 0,9904 | 33 | 147 | 190 | 5.265 | 2.021 | 134 | 26 | 14 / 14 |
| `12M` | 5.373 | 0,9884 | 47 | 215 | 268,4 | 5.111 | 2.511 | 269 | 40 | 18 / 18 |
| `12M-1M` | 5.373 | 0,9918 | 47 | 186,8 | 253,8 | 5.058 | 2.468 | 248 | 33 | 20 / 20 |
| `RELATIVE_STRENGTH` | 5.373 | 0,9884 | 47 | 215 | 268,4 | 5.111 | 2.511 | 269 | 40 | 18 / 18 |

`ρ` ist die Spearman-Rangkorrelation zwischen beiden Basen, `Pz` Perzentilpunkte, `Dezil ab/zu` der Wechsel im obersten Zehntel. Aus einem Median allein folgt nichts: ein Median von null Rängen und ein P95 von mehreren hundert sind gleichzeitig wahr, und nur der zweite Wert entscheidet, ob ein Titel aus dem obersten Dezil fällt.

**Die größten Perzentilbewegungen** (Messgröße `12M-1M`, die schwerste Momentumkomponente der Produktion)

| Titel | Sektor | Segment | Rendite Kurs | Rendite gesamt | Pz Kurs | Pz gesamt | Δ Pz | Δ Rang |
|---|---|---|---:|---:|---:|---:|---:|---:|
| NWGL | D · Manufacturing | `NO_DIVIDEND` | -97,7 % | 83,1 % | 1,9 | 96,1 | 94,2 | -5.058 |
| ZONE | D · Manufacturing | `NO_DIVIDEND` | -81,4 % | 1.016,2 % | 7,2 | 99,9 | 92,7 | -4.980 |
| AZTR | D · Manufacturing | `NO_DIVIDEND` | -79,7 % | 102,6 % | 7,9 | 97,3 | 89,4 | -4.804 |
| CHOW | I · Services | `NO_DIVIDEND` | -67,3 % | 226,9 % | 12,3 | 99,4 | 87,2 | -4.682 |
| TORO | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -29,8 % | 41,4 % | 30,7 | 88,1 | 57,4 | -3.084 |
| YARW | D · Manufacturing | `HIGH_YIELD` | -29,4 % | 26,4 % | 30,9 | 81,3 | 50,3 | -2.704 |
| TASK | I · Services | `HIGH_YIELD` | -21,6 % | 22,2 % | 36,3 | 78,5 | 42,2 | -2.265 |
| SACH | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -33,3 % | 6,9 % | 28,6 | 65,0 | 36,4 | -1.957 |
| NLOP | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -71,1 % | -15,7 % | 10,9 | 39,0 | 28,1 | -1.509 |
| TLF | D · Manufacturing | `HIGH_YIELD` | -15,6 % | 11,3 % | 42,2 | 69,6 | 27,4 | -1.472 |
| MIDD | D · Manufacturing | `HIGH_YIELD` | -8,5 % | 14,5 % | 50,0 | 72,3 | 22,3 | -1.197 |
| PDX | (unclassified) | `HIGH_YIELD` | -5,0 % | 18,5 % | 53,5 | 75,6 | 22,1 | -1.186 |
| BCAT | (unclassified) | `HIGH_YIELD` | -13,5 % | 6,6 % | 44,8 | 64,5 | 19,7 | -1.058 |
| TDS | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -18,6 % | 0,7 % | 38,8 | 56,3 | 17,5 | -939 |
| VOC | B · Mining | `HIGH_YIELD` | 5,3 % | 30,0 % | 66,1 | 83,4 | 17,4 | -933 |

## 6 · Dividendenschieflage

Segmentiert nach nachlaufender Zwölfmonatsrendite: jede Ausschüttung gegen den Kurs **ihres** Tages, die Quotienten summiert — splitfest ohne Bereinigung.

**`12M-1M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.011 | 0,00 % | 32 | -0,60 | 3,49 |
| `LOW_YIELD` | 709 | 0,95 % | 50 | -0,93 | 2,90 |
| `MEDIUM_YIELD` | 634 | 2,72 % | -9 | 0,17 | 1,63 |
| `HIGH_YIELD` | 1.019 | 5,96 % | -149 | 2,77 | 8,66 |

**`12M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.011 | 0,00 % | 31 | -0,58 | 4,06 |
| `LOW_YIELD` | 709 | 1,05 % | 55 | -1,02 | 3,34 |
| `MEDIUM_YIELD` | 634 | 2,86 % | -3 | 0,06 | 1,59 |
| `HIGH_YIELD` | 1.019 | 6,43 % | -157 | 2,92 | 8,94 |

## 7 · Sektorschieflage

Klassifikation: **SIC_DIVISION**, aus `quant/data/product/factor-evidence-v1 (peer.industry) via quant/engines/sic-peer-taxonomy.js`. Das Feld 'sector' der Universumsdatei ist fuer rund hundert von knapp siebentausend Titeln gefuellt. Die SIC-Zuordnung ist die Klassifikation, ueber die auch die Peerperzentile des Produkts laufen.

**Die acht benannten Sektoren des Auftrags**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 472 | 5,76 % | -154 | 2,87 | 8,70 |
| REITs | 186 | 5,11 % | -113 | 2,10 | 8,23 |
| Utilities | 140 | 2,84 % | -13 | 0,23 | 3,87 |
| Energy | 146 | 2,11 % | 3 | -0,05 | 5,51 |
| Consumer Staples | 110 | 0,84 % | 4 | -0,07 | 3,71 |
| Financials | 872 | 1,38 % | 11 | -0,20 | 3,84 |
| Real Estate | 66 | 0,00 % | 12 | -0,21 | 7,62 |
| Communication | 125 | 0,00 % | 22 | -0,41 | 4,07 |
| Health Care | 914 | 0,00 % | 22 | -0,41 | 3,36 |
| (other) | 487 | 0,00 % | 25 | -0,47 | 3,51 |
| Consumer Discretionary | 422 | 0,00 % | 26 | -0,48 | 3,37 |
| Materials | 295 | 0,00 % | 31 | -0,57 | 3,32 |
| Technology | 709 | 0,00 % | 31 | -0,58 | 3,43 |
| Industrials | 429 | 0,00 % | 32 | -0,60 | 3,25 |

> Einteilung `AUDIT_LOCAL_SIC_RANGES`. Gilt nur fuer diese Studie und ist keine Produkttaxonomie. Die Bereiche stehen hier, damit jede Zuordnung nachrechenbar ist. Die SIC-Bereiche: Energy 1200–1399/2900–2999/4600–4619 · Utilities 4900–4991 · REITs 6798 · Financials 6000–6499/6700–6797/6799 · Real Estate 6500–6599 · Health Care 2833–2836/3826/3841–3851/8000–8099 · Technology 3570–3579/3600–3699/7370–7379 · Communication 2700–2799/4800–4899/7800–7841 · Materials 1000–1099/1400–1499/2600–2699/2800–2824/2840–2899/3200–3399 · Consumer Staples 2000–2199/2825–2832/5400–5499/5912 · Consumer Discretionary 2200–2399/3700–3799/5200–5399/5500–5911/5913–5999/7000–7099/7900–7999 · Industrials 1500–1799/3400–3569/3580–3599/3710–3728/4000–4599/4620–4799/8700–8748.

**Die Peertaxonomie des Produkts (SIC-Division)**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 472 | 5,76 % | -154 | 2,87 | 8,70 |
| H · Finance, Insurance, And Real Estate | 1.124 | 1,83 % | 5 | -0,09 | 5,81 |
| E · Transportation, Communications, Electric, Gas, And Sanitary Services | 382 | 1,34 % | 9 | -0,17 | 4,49 |
| B · Mining | 240 | 0,00 % | 22 | -0,41 | 3,84 |
| F · Wholesale Trade | 101 | 0,00 % | 22 | -0,41 | 3,28 |
| D · Manufacturing | 1.893 | 0,00 % | 25 | -0,47 | 3,34 |
| G · Retail Trade | 215 | 0,00 % | 26 | -0,48 | 3,40 |
| A · Agriculture, Forestry, And Fishing | 17 | 0,00 % | 28 | -0,52 | 3,32 |
| I · Services | 870 | 0,00 % | 28 | -0,52 | 3,54 |
| C · Construction | 59 | 0,00 % | 52 | -0,97 | 3,17 |

Sektoren mit weniger als zehn Titeln sind ausgelassen: aus vier Titeln einen Sektorbefund zu machen wäre eine Zahl ohne Aussage.

## 8 · Strategiewirkung

Die Momentumnote wird auf beiden Basen aus denselben sechs Komponenten und denselben Gewichten wie in der Produktion nachgebaut, aber nur auf Universumsperzentilen — die Produktion mischt zusätzlich Peergruppen dazu. Wie nah die Simulation an der veröffentlichten Note liegt, steht daneben; ohne diese Zahl wäre die Strategiewirkung eine Behauptung über ein ungeprüftes Modell.

| | |
|---|---:|
| Grundlage | `EVIDENCE_AT_OR_BEFORE_CUTOFF` |
| veröffentlichtes Evidence vom | 2026-12-17 (0 Tage nach dem Stichtag) |
| ausgeschlossen, weil Fundamentaldaten erst nach dem Stichtag öffentlich | 0 |
| ρ Simulation (Gesamtrendite) zur veröffentlichten Note | 0,9503 |
| ρ Simulation (Kursrendite) zur veröffentlichten Note | 0,9600 |
| bewertete Titel: veröffentlicht / Kurs / gesamt | 4.738 / 5.373 / 5.373 |

**Die Momentumnote selbst, Kurs gegen gesamt:** ρ 0,9911 · Median 48 Ränge · P95 266,1 · Maximum 5.079 · 265 Titel bewegen sich um mindestens 5 Perzentilpunkte, 52 um mindestens 10.

| Strategie | Treffer auf Kursrendite | auf Gesamtrendite | fallen heraus | kommen hinzu | Wechselanteil |
|---|---:|---:|---:|---:|---:|
| Momentum Leader (`momentum-leader`) | 397 | 389 | 13 | 5 | 4,5 % |
| Quality Momentum (`quality-momentum`) | 42 | 38 | 4 | 0 | 9,5 % |
| Future Leader (`future-leader`) | 22 | 21 | 1 | 0 | 4,6 % |
| Value Momentum (`value-momentum`) | 188 | 186 | 6 | 4 | 5,3 % |

Keine Produktionsstrategie wurde dabei überschrieben. Die Simulation läuft neben der Produktion.

## 9 · Historische Robustheit

Derselbe Vergleich an mehreren Stichtagen. Jeder Stichtag sieht ausschließlich Bars bis zu seinem eigenen Datum.

| Stichtag | Handelstage zurück | Titel | ρ `12M-1M` | Median Rang | P95 | ≥5 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---|
| 2026-12-17 | 0 | 5.373 | 0,9918 | 47 | 253,8 | 248 | 20 / 20 |
| 2025-12-16 | 252 | 5.054 | 0,9930 | 45 | 305 | 507 | 11 / 11 |
| 2024-12-12 | 504 | 4.836 | 0,9935 | 45 | 275 | 400 | 11 / 11 |
| 2023-12-12 | 756 | 4.657 | 0,9386 | 80 | 268,2 | 379 | 64 / 64 |
| 2022-12-09 | 1.008 | 4.493 | 0,9960 | 33 | 190 | 169 | 23 / 23 |

An den historischen Stichtagen gibt es **keine** Strategiewirkung: die nicht-momentumbasierten Faktornoten liegen nur zu einem Stichtag vor, und sie auf ein früheres Datum zu legen wäre Future Leakage. Dort steht `PUBLISHED_FACTOR_EVIDENCE_IS_NOT_POINT_IN_TIME` statt einer Zahl.

## 10 · Maschinenlesbarer Stand

| Flag | Wert |
|---|---|
| `FULL_UNIVERSE_RETURN_AUDIT` | `PASS` |
| `DUAL_RETURN_SERIES_CAPABLE_UNIVERSE` | `5759` |
| `PRICE_VS_TOTAL_RANK_CORRELATION` | `3M` 0,9903 · `6M` 0,9904 · `12M` 0,9884 · `12M-1M` 0,9918 · `RELATIVE_STRENGTH` 0,9884 |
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
