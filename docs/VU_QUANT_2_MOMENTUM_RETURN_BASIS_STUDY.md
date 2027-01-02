# VISION UNIVERSE® QUANT 2.0 — Return-Basis-Studie über das Produktuniversum

> Erzeugt aus `quant/data/providers/return-basis-input-audit.json` und `quant/data/providers/return-basis-universe-study.json`. Dieses Dokument wird gerendert, nicht geschrieben: keine Zahl darin stammt aus einer anderen Quelle als den Artefakten.

| | |
|---|---|
| Stand der Messung | 2027-01-02T00:13:52.000Z |
| Bestand | `CANONICAL_HISTORY` |
| Studienlogik | `1.0.0` · Reihen `vu-return-series-1.0.0` · Vergleich `vu-return-basis-comparison-1.0.0` |
| Entscheidung | **PENDING_METHOD_DECISION** |

Diese Studie entscheidet nichts. Sie misst, was zwischen zwei Return-Basen wirklich passiert, damit die Entscheidung danach auf Zahlen steht statt auf fünf Titeln. Die Golden Five kommen darin ausschließlich als Regressionsfälle vor.

## 1 · Was an Daten wirklich da ist

Gemessen, nicht geschätzt. Ein Titel ohne Reihe zählt als fehlend und nicht als Null; ein Titel ohne Dividendenereignis ist etwas anderes als einer ohne Dividendenspalte.

| Größe | Titel |
|---|---:|
| `CANONICAL_PRODUCT_UNIVERSE` | 5.755 |
| `CANONICAL_HISTORY_UNIVERSE` | 5.754 |
| `RAW_CLOSE_AVAILABLE` | 5.754 |
| `SPLIT_FACTOR_AVAILABLE` | 5.754 |
| `DIVIDEND_COLUMN_AVAILABLE` | 5.754 |
| `DIVIDEND_EVENTS_AVAILABLE` | 2.885 |
| `ADJUSTED_CLOSE_AVAILABLE` | 5.754 |
| `TRADING_DATES_AVAILABLE` | 5.754 |
| `ADJUSTMENT_STATUS_PRESENT` | 5.754 |
| `RETURN_BASIS_IDENTIFIABLE_UNIVERSE` | 5.754 |

**Warum der Rest ausgeschlossen ist**

| Grund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

Quellen: `CANONICAL_STORE` 5.754. Bereinigungsstufe: `adjusted` 5.754.

## 2 · Die beiden Reihen

Aus **einem** Satz Bars entstehen zwei Reihen, und keine davon ist eine Umdeutung einer veröffentlichten Zahl.

- **A · `SPLIT_ADJUSTED_PRICE`** — rückwärts aus `close` und `splitFactor` rekonstruiert. Der Splitsprung fällt heraus, die Dividendenlücke bleibt stehen, weil sie am Markt wirklich passiert ist. Basis für Chart, Technical, Setup, Elliott und Kursmomentum.
- **B · `TOTAL_RETURN`** — die `adjustedClose`-Spalte, deren Gesamtrendite-Eigenschaft nachgewiesen ist. Basis für Backtest, Portfolio-Performance, Benchmark und die empirische Momentumprüfung.

Bewusst **nicht** die adjClose-Spalte für A: sie ist gesamtrenditebereinigt und trüge damit genau das in die Kursanalyse, was dort nicht hineingehört.

**Beide Basen baubar:** 5.754 Titel von 5.755 im Produktuniversum, 5.754 davon mit gefundener Reihe.

| Ausschlussgrund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

### Der Nachweis, dass Reihe B eine Gesamtrendite-Reihe ist

An einem Ex-Tag ohne Split muss gelten: `(adj_vor/close_vor) / (adj_jetzt/close_jetzt) = 1 − Dividende/close_vor`. Bei reiner Splitbereinigung stünde dort 1.

| | |
|---|---:|
| Urteil | **TOTAL_RETURN_NOT_UNIFORM** |
| geprüfte Titel | 2.875 |
| geprüfte Ereignisse | 57.569 |
| davon konsistent | 56.751 |
| schlechtester Fehler | 131,0514 % |
| Toleranz | 0,20 % |

**Nicht jeder Fehlschlag ist ein Befund.** Die Formel gilt für eine Bardividende und sonst nichts. Eine Abspaltung, eine Sachausschüttung, ein Bezugsrecht — jedes davon bereinigt der Anbieter, und keines steht vollständig in der Dividendenspalte. Deshalb wird jede Abweichung eingeordnet statt gezählt: die **implizite Ausschüttung** ist das, was die Bereinigung tatsächlich herausgenommen hat.

| Einordnung | Ereignisse | |
|---|---:|---|
| `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | 737 | bereinigt, aber nicht um den gemeldeten Barbetrag — die Signatur einer Abspaltung: der Anbieter rechnet den Wert der verteilten Anteile am Ex-Tag heraus, nicht die Zahl in der Dividendenspalte |
| `NO_ADJUSTMENT_AT_ALL` | 54 | **gar nicht bereinigt** — an diesem Tag ist die Spalte keine Gesamtrendite |
| `ADJUSTMENT_INCONSISTENT` | 20 | bereinigt, aber weit außerhalb des Bandes um die Ausschüttung — was dort herausgerechnet wurde, erklärt diese Prüfung nicht |
| `ADJUSTMENT_ON_NEIGHBOURING_DAY` | 7 | bereinigt am Nachbartag — ein Datumsversatz, keine fehlende Bereinigung |

Als *bereinigt* zählt ein Tag, dessen implizite Ausschüttung zwischen dem 0,60- und dem 1,40-fachen der gemeldeten liegt. Die Grenze entscheidet die Frage "wurde überhaupt bereinigt", nicht "stimmt der Betrag".

| Größe der Ausschüttung | `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | `ADJUSTMENT_ON_NEIGHBOURING_DAY` | `NO_ADJUSTMENT_AT_ALL` | `ADJUSTMENT_INCONSISTENT` |
|---|---:|---:|---:|---:|
| `LARGE_DISTRIBUTION` | 507 | 2 | 12 | 13 |
| `ORDINARY_DIVIDEND` | 230 | 5 | 42 | 7 |

`ORDINARY_DIVIDEND` ist eine Ausschüttung unter fünf Prozent des Kurses, `LARGE_DISTRIBUTION` alles darüber — der Sache nach meist eine Abspaltung oder Sonderausschüttung.

Betroffen sind 459 von 2.875 geprüften Titeln (15,97 %).

**Erklärt: 744 · unerklärt: 74** (0,129 % aller geprüften Ereignisse). Das Urteil steht auf den unerklärten: eine Reihe, die eine Dividende gar nicht oder nur zum Teil herausrechnet, ist an diesem Tag keine Gesamtrendite-Reihe, und keine Einordnung erklärt das weg.

Titel mit Abweichungen (erste 10 von 50 aufgezeichneten): `ref_MMM` 23/24 · `ref_XEL` 23/24 · `ref_DD` 23/24 · `ref_UIS` 1/3 · `ref_AXR` 5/6 · `ref_PHI` 23/24 · `ref_SIEB` 22/24 · `ref_SSL` 23/24 · `ref_HST` 23/24 · `ref_AIRT` 16/19.

### Was die Produktion heute rechnet

Diese Frage stand im Return-Semantics-Vertrag als `UNKNOWN_UNTIL_MEASURED`. Sie ist jetzt gemessen — beantwortet, nicht entschieden.

| | |
|---|---|
| Artefakt | `quant/data/product/factor-evidence-v1` |
| Einträge | 5.649 |
| Preisbasis | `close` 5.649 |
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

Stichtag **2026-12-31**, 5.334 Titel mit ausreichender Historie.

**Ausgeschlossen, weil die Gesamtrendite-Reihe in genau diesem Fenster nicht belegt ist:**

| Stichtag | Titel im Fenster | ausgeschlossen | verglichen | betroffene Titel |
|---|---:|---:|---:|---|
| 2026-12-31 | 5.373 | 39 | 5.334 | XEL, HST, PCAR, CMCSA, THRM, AKO-A, RWT, HIHO, PBR, SITC, GJS, CVI, GJP, GJR, BIP, TFII, BPOPM, CARE, ESOA, VISN, BWLP, FSV, CTVA, NMCO, DCOMP, TFINP, VOXR, CCNEP, BIP-P-A, BIP-P-B, ACP-P-A, RLYB, JCSE, HSHP, FER, AEBI, OCCIM, STRF, AVZO |
| 2025-12-30 | 5.019 | 0 | 5.019 |  |
| 2024-12-26 | 4.790 | 0 | 4.790 |  |
| 2023-12-26 | 4.615 | 2 | 4.613 | GAP, BNS |
| 2022-12-22 | 4.452 | 0 | 4.452 |  |

Diese Titel tragen einen Bereinigungstag, den die Prüfung oben nicht erklären kann, **innerhalb** des Fensters, über das hier gerechnet wird. Ihre Gesamtrendite-Reihe ist dort nicht belegt — also hat sie in einem Vergleich beider Basen nichts verloren. Die Alternative wäre eine Toleranz gewesen; die Zahl steht hier, damit sichtbar bleibt, wie klein der Ausschluss ist. Wären es viele, taugte die Studie nichts.

Ein Faktorwert ist im Produkt kein Prozentwert, sondern ein Perzentil. Deshalb ist die Rangverschiebung die Messung und der Wertunterschied nur der Zwischenschritt.

| Messgröße | `UNIVERSE_N` | ρ | Median Rang | P90 | P95 | Max | ≥1 Pz | ≥5 Pz | ≥10 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `3M` | 5.334 | 0,9880 | 29 | 111 | 130 | 5.249 | 1.827 | 79 | 32 | 18 / 18 |
| `6M` | 5.334 | 0,9883 | 35 | 154 | 184 | 5.223 | 2.063 | 149 | 36 | 19 / 19 |
| `12M` | 5.334 | 0,9866 | 49 | 220 | 276,7 | 5.011 | 2.547 | 282 | 62 | 23 / 23 |
| `12M-1M` | 5.334 | 0,9910 | 47 | 193 | 252 | 5.010 | 2.533 | 245 | 38 | 20 / 20 |
| `RELATIVE_STRENGTH` | 5.334 | 0,9866 | 49 | 220 | 276,7 | 5.011 | 2.547 | 282 | 62 | 23 / 23 |

`ρ` ist die Spearman-Rangkorrelation zwischen beiden Basen, `Pz` Perzentilpunkte, `Dezil ab/zu` der Wechsel im obersten Zehntel. Aus einem Median allein folgt nichts: ein Median von null Rängen und ein P95 von mehreren hundert sind gleichzeitig wahr, und nur der zweite Wert entscheidet, ob ein Titel aus dem obersten Dezil fällt.

**Die größten Perzentilbewegungen** (Messgröße `12M-1M`, die schwerste Momentumkomponente der Produktion)

| Titel | Sektor | Segment | Rendite Kurs | Rendite gesamt | Pz Kurs | Pz gesamt | Δ Pz | Δ Rang |
|---|---|---|---:|---:|---:|---:|---:|---:|
| GFAI | I · Services | `NO_DIVIDEND` | -83,8 % | 546,6 % | 5,9 | 99,8 | 93,9 | -5.010 |
| ZONE | D · Manufacturing | `NO_DIVIDEND` | -81,0 % | 1.039,5 % | 6,7 | 99,9 | 93,2 | -4.972 |
| NWGL | D · Manufacturing | `NO_DIVIDEND` | -98,0 % | 56,1 % | 1,5 | 91,6 | 90,1 | -4.803 |
| AZTR | D · Manufacturing | `NO_DIVIDEND` | -74,8 % | 152,0 % | 9,0 | 98,6 | 89,7 | -4.782 |
| CHOW | I · Services | `NO_DIVIDEND` | -48,8 % | 411,9 % | 19,8 | 99,8 | 80,0 | -4.264 |
| TORO | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -36,4 % | 28,1 % | 25,7 | 81,5 | 55,8 | -2.978 |
| TASK | I · Services | `HIGH_YIELD` | -19,9 % | 24,8 % | 36,3 | 79,6 | 43,3 | -2.311 |
| YARW | D · Manufacturing | `HIGH_YIELD` | -44,2 % | -0,0 % | 21,7 | 54,6 | 32,9 | -1.752 |
| SACH | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -39,0 % | -2,2 % | 24,2 | 52,2 | 28,0 | -1.492 |
| TLF | D · Manufacturing | `HIGH_YIELD` | -18,2 % | 7,9 % | 37,9 | 65,0 | 27,1 | -1.447 |
| NLOP | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -71,9 % | -18,0 % | 10,0 | 36,0 | 26,0 | -1.385 |
| RILY | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -34,4 % | -4,3 % | 26,7 | 49,8 | 23,2 | -1.235 |
| MIDD | D · Manufacturing | `HIGH_YIELD` | -10,1 % | 12,5 % | 47,3 | 69,7 | 22,5 | -1.197 |
| BCAT | (unclassified) | `HIGH_YIELD` | -10,9 % | 7,9 % | 46,3 | 64,9 | 18,6 | -992 |
| VOC | B · Mining | `HIGH_YIELD` | 6,2 % | 31,1 % | 65,8 | 83,1 | 17,3 | -920 |

## 6 · Dividendenschieflage

Segmentiert nach nachlaufender Zwölfmonatsrendite: jede Ausschüttung gegen den Kurs **ihres** Tages, die Quotienten summiert — splitfest ohne Bereinigung.

**`12M-1M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 2.983 | 0,00 % | 33 | -0,62 | 3,64 |
| `LOW_YIELD` | 696 | 1,01 % | 47 | -0,88 | 3,17 |
| `MEDIUM_YIELD` | 622 | 2,82 % | -13 | 0,24 | 1,61 |
| `HIGH_YIELD` | 1.033 | 6,08 % | -148 | 2,78 | 8,90 |

**`12M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 2.983 | 0,00 % | 38 | -0,71 | 4,14 |
| `LOW_YIELD` | 696 | 1,07 % | 58 | -1,09 | 3,54 |
| `MEDIUM_YIELD` | 622 | 2,88 % | -2 | 0,04 | 1,91 |
| `HIGH_YIELD` | 1.033 | 6,66 % | -150 | 2,81 | 9,98 |

## 7 · Sektorschieflage

Klassifikation: **SIC_DIVISION**, aus `quant/data/product/factor-evidence-v1 (peer.industry) via quant/engines/sic-peer-taxonomy.js`. Das Feld 'sector' der Universumsdatei ist fuer rund hundert von knapp siebentausend Titeln gefuellt. Die SIC-Zuordnung ist die Klassifikation, ueber die auch die Peerperzentile des Produkts laufen.

**Die acht benannten Sektoren des Auftrags**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 467 | 5,92 % | -155 | 2,91 | 8,88 |
| REITs | 183 | 4,81 % | -83 | 1,56 | 7,40 |
| Utilities | 139 | 2,86 % | -12 | 0,23 | 4,13 |
| Energy | 146 | 2,06 % | 1 | -0,02 | 6,61 |
| Consumer Staples | 110 | 0,74 % | 3 | -0,06 | 3,60 |
| Financials | 862 | 1,46 % | 13 | -0,23 | 3,92 |
| Real Estate | 65 | 0,00 % | 14 | -0,26 | 9,81 |
| Communication | 124 | 0,00 % | 19 | -0,36 | 4,03 |
| Health Care | 904 | 0,00 % | 24 | -0,45 | 3,62 |
| Consumer Discretionary | 421 | 0,00 % | 24 | -0,45 | 3,58 |
| Technology | 702 | 0,00 % | 27 | -0,51 | 3,60 |
| Materials | 294 | 0,00 % | 28 | -0,52 | 3,59 |
| (other) | 488 | 0,00 % | 28 | -0,52 | 3,71 |
| Industrials | 429 | 0,06 % | 31 | -0,58 | 3,89 |

> Einteilung `AUDIT_LOCAL_SIC_RANGES`. Gilt nur fuer diese Studie und ist keine Produkttaxonomie. Die Bereiche stehen hier, damit jede Zuordnung nachrechenbar ist. Die SIC-Bereiche: Energy 1200–1399/2900–2999/4600–4619 · Utilities 4900–4991 · REITs 6798 · Financials 6000–6499/6700–6797/6799 · Real Estate 6500–6599 · Health Care 2833–2836/3826/3841–3851/8000–8099 · Technology 3570–3579/3600–3699/7370–7379 · Communication 2700–2799/4800–4899/7800–7841 · Materials 1000–1099/1400–1499/2600–2699/2800–2824/2840–2899/3200–3399 · Consumer Staples 2000–2199/2825–2832/5400–5499/5912 · Consumer Discretionary 2200–2399/3700–3799/5200–5399/5500–5911/5913–5999/7000–7099/7900–7999 · Industrials 1500–1799/3400–3569/3580–3599/3710–3728/4000–4599/4620–4799/8700–8748.

**Die Peertaxonomie des Produkts (SIC-Division)**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 467 | 5,92 % | -155 | 2,91 | 8,88 |
| E · Transportation, Communications, Electric, Gas, And Sanitary Services | 382 | 1,31 % | 4 | -0,08 | 4,42 |
| H · Finance, Insurance, And Real Estate | 1.110 | 1,90 % | 6 | -0,10 | 5,41 |
| F · Wholesale Trade | 100 | 0,00 % | 19 | -0,35 | 3,22 |
| B · Mining | 240 | 0,00 % | 20 | -0,38 | 3,99 |
| G · Retail Trade | 215 | 0,00 % | 22 | -0,41 | 3,64 |
| D · Manufacturing | 1.881 | 0,00 % | 24 | -0,45 | 3,60 |
| I · Services | 863 | 0,00 % | 27 | -0,51 | 3,62 |
| A · Agriculture, Forestry, And Fishing | 17 | 0,00 % | 38 | -0,71 | 3,56 |
| C · Construction | 59 | 0,00 % | 60 | -1,13 | 3,88 |

Sektoren mit weniger als zehn Titeln sind ausgelassen: aus vier Titeln einen Sektorbefund zu machen wäre eine Zahl ohne Aussage.

## 8 · Strategiewirkung

Die Momentumnote wird auf beiden Basen aus denselben sechs Komponenten und denselben Gewichten wie in der Produktion nachgebaut, aber nur auf Universumsperzentilen — die Produktion mischt zusätzlich Peergruppen dazu. Wie nah die Simulation an der veröffentlichten Note liegt, steht daneben; ohne diese Zahl wäre die Strategiewirkung eine Behauptung über ein ungeprüftes Modell.

| | |
|---|---:|
| Grundlage | `EVIDENCE_AT_OR_BEFORE_CUTOFF` |
| veröffentlichtes Evidence vom | 2026-12-31 (0 Tage nach dem Stichtag) |
| ausgeschlossen, weil Fundamentaldaten erst nach dem Stichtag öffentlich | 0 |
| ρ Simulation (Gesamtrendite) zur veröffentlichten Note | 0,9465 |
| ρ Simulation (Kursrendite) zur veröffentlichten Note | 0,9581 |
| bewertete Titel: veröffentlicht / Kurs / gesamt | 4.715 / 5.334 / 5.334 |

**Die Momentumnote selbst, Kurs gegen gesamt:** ρ 0,9893 · Median 50 Ränge · P95 279 · Maximum 5.016 · 295 Titel bewegen sich um mindestens 5 Perzentilpunkte, 60 um mindestens 10.

| Strategie | Treffer auf Kursrendite | auf Gesamtrendite | fallen heraus | kommen hinzu | Wechselanteil |
|---|---:|---:|---:|---:|---:|
| Momentum Leader (`momentum-leader`) | 391 | 386 | 11 | 6 | 4,4 % |
| Quality Momentum (`quality-momentum`) | 42 | 36 | 6 | 0 | 14,3 % |
| Future Leader (`future-leader`) | 22 | 21 | 1 | 0 | 4,6 % |
| Value Momentum (`value-momentum`) | 186 | 184 | 8 | 6 | 7,5 % |

Keine Produktionsstrategie wurde dabei überschrieben. Die Simulation läuft neben der Produktion.

## 9 · Historische Robustheit

Derselbe Vergleich an mehreren Stichtagen. Jeder Stichtag sieht ausschließlich Bars bis zu seinem eigenen Datum.

| Stichtag | Handelstage zurück | Titel | ρ `12M-1M` | Median Rang | P95 | ≥5 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---|
| 2026-12-31 | 0 | 5.334 | 0,9910 | 47 | 252 | 245 | 20 / 20 |
| 2025-12-30 | 252 | 5.019 | 0,9928 | 47 | 322,2 | 492 | 11 / 11 |
| 2024-12-26 | 504 | 4.790 | 0,9936 | 38 | 283,6 | 421 | 11 / 11 |
| 2023-12-26 | 756 | 4.613 | 0,9771 | 59 | 267 | 438 | 31 / 31 |
| 2022-12-22 | 1.008 | 4.452 | 0,9953 | 36 | 190,4 | 179 | 20 / 20 |

An den historischen Stichtagen gibt es **keine** Strategiewirkung: die nicht-momentumbasierten Faktornoten liegen nur zu einem Stichtag vor, und sie auf ein früheres Datum zu legen wäre Future Leakage. Dort steht `PUBLISHED_FACTOR_EVIDENCE_IS_NOT_POINT_IN_TIME` statt einer Zahl.

## 10 · Maschinenlesbarer Stand

| Flag | Wert |
|---|---|
| `FULL_UNIVERSE_RETURN_AUDIT` | `PASS` |
| `DUAL_RETURN_SERIES_CAPABLE_UNIVERSE` | `5754` |
| `PRICE_VS_TOTAL_RANK_CORRELATION` | `3M` 0,9880 · `6M` 0,9883 · `12M` 0,9866 · `12M-1M` 0,9910 · `RELATIVE_STRENGTH` 0,9866 |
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
