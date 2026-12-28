# VISION UNIVERSE® QUANT 2.0 — Return-Basis-Studie über das Produktuniversum

> Erzeugt aus `quant/data/providers/return-basis-input-audit.json` und `quant/data/providers/return-basis-universe-study.json`. Dieses Dokument wird gerendert, nicht geschrieben: keine Zahl darin stammt aus einer anderen Quelle als den Artefakten.

| | |
|---|---|
| Stand der Messung | 2026-12-28T12:18:24.000Z |
| Bestand | `CANONICAL_HISTORY` |
| Studienlogik | `1.0.0` · Reihen `vu-return-series-1.0.0` · Vergleich `vu-return-basis-comparison-1.0.0` |
| Entscheidung | **PENDING_METHOD_DECISION** |

Diese Studie entscheidet nichts. Sie misst, was zwischen zwei Return-Basen wirklich passiert, damit die Entscheidung danach auf Zahlen steht statt auf fünf Titeln. Die Golden Five kommen darin ausschließlich als Regressionsfälle vor.

## 1 · Was an Daten wirklich da ist

Gemessen, nicht geschätzt. Ein Titel ohne Reihe zählt als fehlend und nicht als Null; ein Titel ohne Dividendenereignis ist etwas anderes als einer ohne Dividendenspalte.

| Größe | Titel |
|---|---:|
| `CANONICAL_PRODUCT_UNIVERSE` | 5.746 |
| `CANONICAL_HISTORY_UNIVERSE` | 5.744 |
| `RAW_CLOSE_AVAILABLE` | 5.744 |
| `SPLIT_FACTOR_AVAILABLE` | 5.744 |
| `DIVIDEND_COLUMN_AVAILABLE` | 5.744 |
| `DIVIDEND_EVENTS_AVAILABLE` | 2.886 |
| `ADJUSTED_CLOSE_AVAILABLE` | 5.744 |
| `TRADING_DATES_AVAILABLE` | 5.744 |
| `ADJUSTMENT_STATUS_PRESENT` | 5.744 |
| `RETURN_BASIS_IDENTIFIABLE_UNIVERSE` | 5.744 |

**Warum der Rest ausgeschlossen ist**

| Grund | Titel |
|---|---:|
| `NO_SERIES` | 2 |

Quellen: `CANONICAL_STORE` 5.744. Bereinigungsstufe: `adjusted` 5.744.

## 2 · Die beiden Reihen

Aus **einem** Satz Bars entstehen zwei Reihen, und keine davon ist eine Umdeutung einer veröffentlichten Zahl.

- **A · `SPLIT_ADJUSTED_PRICE`** — rückwärts aus `close` und `splitFactor` rekonstruiert. Der Splitsprung fällt heraus, die Dividendenlücke bleibt stehen, weil sie am Markt wirklich passiert ist. Basis für Chart, Technical, Setup, Elliott und Kursmomentum.
- **B · `TOTAL_RETURN`** — die `adjustedClose`-Spalte, deren Gesamtrendite-Eigenschaft nachgewiesen ist. Basis für Backtest, Portfolio-Performance, Benchmark und die empirische Momentumprüfung.

Bewusst **nicht** die adjClose-Spalte für A: sie ist gesamtrenditebereinigt und trüge damit genau das in die Kursanalyse, was dort nicht hineingehört.

**Beide Basen baubar:** 5.744 Titel von 5.746 im Produktuniversum, 5.744 davon mit gefundener Reihe.

| Ausschlussgrund | Titel |
|---|---:|
| `NO_SERIES` | 2 |

### Der Nachweis, dass Reihe B eine Gesamtrendite-Reihe ist

An einem Ex-Tag ohne Split muss gelten: `(adj_vor/close_vor) / (adj_jetzt/close_jetzt) = 1 − Dividende/close_vor`. Bei reiner Splitbereinigung stünde dort 1.

| | |
|---|---:|
| Urteil | **TOTAL_RETURN_NOT_UNIFORM** |
| geprüfte Titel | 2.876 |
| geprüfte Ereignisse | 57.704 |
| davon konsistent | 56.887 |
| schlechtester Fehler | 131,0514 % |
| Toleranz | 0,20 % |

**Nicht jeder Fehlschlag ist ein Befund.** Die Formel gilt für eine Bardividende und sonst nichts. Eine Abspaltung, eine Sachausschüttung, ein Bezugsrecht — jedes davon bereinigt der Anbieter, und keines steht vollständig in der Dividendenspalte. Deshalb wird jede Abweichung eingeordnet statt gezählt: die **implizite Ausschüttung** ist das, was die Bereinigung tatsächlich herausgenommen hat.

| Einordnung | Ereignisse | |
|---|---:|---|
| `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | 734 | bereinigt, aber nicht um den gemeldeten Barbetrag — die Signatur einer Abspaltung: der Anbieter rechnet den Wert der verteilten Anteile am Ex-Tag heraus, nicht die Zahl in der Dividendenspalte |
| `NO_ADJUSTMENT_AT_ALL` | 54 | **gar nicht bereinigt** — an diesem Tag ist die Spalte keine Gesamtrendite |
| `ADJUSTMENT_INCONSISTENT` | 23 | bereinigt, aber weit außerhalb des Bandes um die Ausschüttung — was dort herausgerechnet wurde, erklärt diese Prüfung nicht |
| `ADJUSTMENT_ON_NEIGHBOURING_DAY` | 6 | bereinigt am Nachbartag — ein Datumsversatz, keine fehlende Bereinigung |

Als *bereinigt* zählt ein Tag, dessen implizite Ausschüttung zwischen dem 0,60- und dem 1,40-fachen der gemeldeten liegt. Die Grenze entscheidet die Frage "wurde überhaupt bereinigt", nicht "stimmt der Betrag".

| Größe der Ausschüttung | `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | `ADJUSTMENT_ON_NEIGHBOURING_DAY` | `NO_ADJUSTMENT_AT_ALL` | `ADJUSTMENT_INCONSISTENT` |
|---|---:|---:|---:|---:|
| `LARGE_DISTRIBUTION` | 501 | 2 | 13 | 12 |
| `ORDINARY_DIVIDEND` | 233 | 4 | 41 | 11 |

`ORDINARY_DIVIDEND` ist eine Ausschüttung unter fünf Prozent des Kurses, `LARGE_DISTRIBUTION` alles darüber — der Sache nach meist eine Abspaltung oder Sonderausschüttung.

Betroffen sind 462 von 2.876 geprüften Titeln (16,06 %).

**Erklärt: 740 · unerklärt: 77** (0,133 % aller geprüften Ereignisse). Das Urteil steht auf den unerklärten: eine Reihe, die eine Dividende gar nicht oder nur zum Teil herausrechnet, ist an diesem Tag keine Gesamtrendite-Reihe, und keine Einordnung erklärt das weg.

Titel mit Abweichungen (erste 10 von 50 aufgezeichneten): `ref_MMM` 23/24 · `ref_DD` 23/24 · `ref_UIS` 1/3 · `ref_AXR` 5/6 · `ref_NYT` 23/24 · `ref_PHI` 23/24 · `ref_SIEB` 22/24 · `ref_SSL` 23/24 · `ref_AIRT` 16/19 · `ref_T` 23/24.

### Was die Produktion heute rechnet

Diese Frage stand im Return-Semantics-Vertrag als `UNKNOWN_UNTIL_MEASURED`. Sie ist jetzt gemessen — beantwortet, nicht entschieden.

| | |
|---|---|
| Artefakt | `quant/data/product/factor-evidence-v1` |
| Einträge | 5.667 |
| Preisbasis | `close` 5.667 |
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

Stichtag **2026-12-24**, 5.361 Titel mit ausreichender Historie.

**Ausgeschlossen, weil die Gesamtrendite-Reihe in genau diesem Fenster nicht belegt ist:**

| Stichtag | Titel im Fenster | ausgeschlossen | verglichen | betroffene Titel |
|---|---:|---:|---:|---|
| 2026-12-24 | 5.397 | 36 | 5.361 | PCAR, CMCSA, THRM, AKO-A, RWT, HIHO, PBR, SITC, GJS, KNDI, CVI, GJP, GJR, BIP, TFII, BPOPM, CARE, VISN, BWLP, FSV, CTVA, NMCO, DCOMP, TFINP, VOXR, CCNEP, BIP-P-A, BIP-P-B, ACP-P-A, RLYB, JCSE, HSHP, FER, AEBI, OCCIM, STRF |
| 2025-12-23 | 5.049 | 0 | 5.049 |  |
| 2024-12-19 | 4.827 | 0 | 4.827 |  |
| 2023-12-19 | 4.659 | 11 | 4.648 | NYT, GAP, CUZ, BNS, PKBK, OC, ACM, BRX, NFE, CDZIP, SLVM |
| 2022-12-16 | 4.490 | 0 | 4.490 |  |

Diese Titel tragen einen Bereinigungstag, den die Prüfung oben nicht erklären kann, **innerhalb** des Fensters, über das hier gerechnet wird. Ihre Gesamtrendite-Reihe ist dort nicht belegt — also hat sie in einem Vergleich beider Basen nichts verloren. Die Alternative wäre eine Toleranz gewesen; die Zahl steht hier, damit sichtbar bleibt, wie klein der Ausschluss ist. Wären es viele, taugte die Studie nichts.

Ein Faktorwert ist im Produkt kein Prozentwert, sondern ein Perzentil. Deshalb ist die Rangverschiebung die Messung und der Wertunterschied nur der Zwischenschritt.

| Messgröße | `UNIVERSE_N` | ρ | Median Rang | P90 | P95 | Max | ≥1 Pz | ≥5 Pz | ≥10 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `3M` | 5.361 | 0,9906 | 28 | 106 | 128 | 5.216 | 1.732 | 67 | 24 | 17 / 17 |
| `6M` | 5.361 | 0,9906 | 33 | 148 | 191 | 5.249 | 2.039 | 139 | 30 | 16 / 16 |
| `12M` | 5.361 | 0,9890 | 47 | 213 | 275 | 5.051 | 2.520 | 285 | 48 | 18 / 18 |
| `12M-1M` | 5.361 | 0,9913 | 46 | 183 | 242 | 5.084 | 2.441 | 239 | 38 | 26 / 26 |
| `RELATIVE_STRENGTH` | 5.361 | 0,9890 | 47 | 213 | 275 | 5.051 | 2.520 | 285 | 48 | 18 / 18 |

`ρ` ist die Spearman-Rangkorrelation zwischen beiden Basen, `Pz` Perzentilpunkte, `Dezil ab/zu` der Wechsel im obersten Zehntel. Aus einem Median allein folgt nichts: ein Median von null Rängen und ein P95 von mehreren hundert sind gleichzeitig wahr, und nur der zweite Wert entscheidet, ob ein Titel aus dem obersten Dezil fällt.

**Die größten Perzentilbewegungen** (Messgröße `12M-1M`, die schwerste Momentumkomponente der Produktion)

| Titel | Sektor | Segment | Rendite Kurs | Rendite gesamt | Pz Kurs | Pz gesamt | Δ Pz | Δ Rang |
|---|---|---|---:|---:|---:|---:|---:|---:|
| GFAI | I · Services | `NO_DIVIDEND` | -89,4 % | 323,4 % | 4,8 | 99,6 | 94,9 | -5.084 |
| ZONE | D · Manufacturing | `NO_DIVIDEND` | -78,2 % | 1.206,4 % | 8,8 | 99,9 | 91,1 | -4.884 |
| AZTR | D · Manufacturing | `NO_DIVIDEND` | -80,5 % | 95,2 % | 7,8 | 97,1 | 89,3 | -4.786 |
| NWGL | D · Manufacturing | `NO_DIVIDEND` | -98,2 % | 45,3 % | 1,7 | 90,5 | 88,8 | -4.761 |
| CHOW | I · Services | `NO_DIVIDEND` | -59,2 % | 308,0 % | 16,3 | 99,6 | 83,3 | -4.462 |
| TORO | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -41,3 % | 18,2 % | 25,5 | 76,8 | 51,3 | -2.750 |
| TASK | I · Services | `HIGH_YIELD` | -18,9 % | 26,4 % | 39,5 | 82,6 | 43,1 | -2.312 |
| YARW | D · Manufacturing | `HIGH_YIELD` | -44,3 % | -0,3 % | 24,1 | 56,7 | 32,6 | -1.745 |
| SACH | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -36,7 % | 1,5 % | 28,2 | 58,5 | 30,3 | -1.626 |
| TLF | D · Manufacturing | `HIGH_YIELD` | -18,1 % | 8,0 % | 40,1 | 67,5 | 27,4 | -1.467 |
| NLOP | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -73,3 % | -22,3 % | 10,8 | 35,2 | 24,3 | -1.303 |
| MIDD | D · Manufacturing | `HIGH_YIELD` | -11,2 % | 11,1 % | 48,2 | 70,7 | 22,5 | -1.205 |
| PDX | (unclassified) | `HIGH_YIELD` | -7,4 % | 15,6 % | 52,4 | 74,7 | 22,3 | -1.197 |
| RILY | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -38,2 % | -9,9 % | 27,2 | 45,6 | 18,4 | -987 |
| VOC | B · Mining | `HIGH_YIELD` | 6,2 % | 31,1 % | 68,4 | 85,0 | 16,6 | -889 |

## 6 · Dividendenschieflage

Segmentiert nach nachlaufender Zwölfmonatsrendite: jede Ausschüttung gegen den Kurs **ihres** Tages, die Quotienten summiert — splitfest ohne Bereinigung.

**`12M-1M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.005 | 0,00 % | 32 | -0,60 | 3,41 |
| `LOW_YIELD` | 707 | 0,95 % | 53 | -0,99 | 3,00 |
| `MEDIUM_YIELD` | 632 | 2,78 % | -12 | 0,22 | 1,77 |
| `HIGH_YIELD` | 1.017 | 5,96 % | -146 | 2,72 | 8,83 |

**`12M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.005 | 0,00 % | 34 | -0,63 | 3,99 |
| `LOW_YIELD` | 707 | 1,08 % | 54 | -1,01 | 3,38 |
| `MEDIUM_YIELD` | 632 | 2,94 % | -7 | 0,13 | 1,62 |
| `HIGH_YIELD` | 1.017 | 6,59 % | -150 | 2,80 | 9,12 |

## 7 · Sektorschieflage

Klassifikation: **SIC_DIVISION**, aus `quant/data/product/factor-evidence-v1 (peer.industry) via quant/engines/sic-peer-taxonomy.js`. Das Feld 'sector' der Universumsdatei ist fuer rund hundert von knapp siebentausend Titeln gefuellt. Die SIC-Zuordnung ist die Klassifikation, ueber die auch die Peerperzentile des Produkts laufen.

**Die acht benannten Sektoren des Auftrags**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 473 | 5,73 % | -150 | 2,80 | 8,89 |
| REITs | 185 | 4,90 % | -98 | 1,83 | 8,23 |
| Utilities | 140 | 2,81 % | -5 | 0,08 | 4,06 |
| Consumer Staples | 110 | 0,79 % | 2 | -0,04 | 3,51 |
| Energy | 145 | 1,91 % | 3 | -0,06 | 6,62 |
| Real Estate | 66 | 0,00 % | 11 | -0,20 | 8,00 |
| Financials | 872 | 1,36 % | 12 | -0,22 | 3,67 |
| Communication | 124 | 0,00 % | 18 | -0,33 | 4,07 |
| Health Care | 908 | 0,00 % | 24 | -0,44 | 3,43 |
| Materials | 294 | 0,00 % | 25 | -0,47 | 3,35 |
| Consumer Discretionary | 420 | 0,00 % | 26 | -0,49 | 3,51 |
| (other) | 487 | 0,00 % | 27 | -0,50 | 3,64 |
| Technology | 707 | 0,00 % | 29 | -0,54 | 3,43 |
| Industrials | 430 | 0,03 % | 35 | -0,64 | 3,40 |

> Einteilung `AUDIT_LOCAL_SIC_RANGES`. Gilt nur fuer diese Studie und ist keine Produkttaxonomie. Die Bereiche stehen hier, damit jede Zuordnung nachrechenbar ist. Die SIC-Bereiche: Energy 1200–1399/2900–2999/4600–4619 · Utilities 4900–4991 · REITs 6798 · Financials 6000–6499/6700–6797/6799 · Real Estate 6500–6599 · Health Care 2833–2836/3826/3841–3851/8000–8099 · Technology 3570–3579/3600–3699/7370–7379 · Communication 2700–2799/4800–4899/7800–7841 · Materials 1000–1099/1400–1499/2600–2699/2800–2824/2840–2899/3200–3399 · Consumer Staples 2000–2199/2825–2832/5400–5499/5912 · Consumer Discretionary 2200–2399/3700–3799/5200–5399/5500–5911/5913–5999/7000–7099/7900–7999 · Industrials 1500–1799/3400–3569/3580–3599/3710–3728/4000–4599/4620–4799/8700–8748.

**Die Peertaxonomie des Produkts (SIC-Division)**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 473 | 5,73 % | -150 | 2,80 | 8,89 |
| H · Finance, Insurance, And Real Estate | 1.123 | 1,83 % | 4 | -0,07 | 5,43 |
| E · Transportation, Communications, Electric, Gas, And Sanitary Services | 383 | 1,26 % | 8 | -0,15 | 4,49 |
| B · Mining | 239 | 0,00 % | 17 | -0,32 | 3,74 |
| G · Retail Trade | 215 | 0,00 % | 24 | -0,45 | 3,65 |
| D · Manufacturing | 1.885 | 0,00 % | 26 | -0,49 | 3,43 |
| F · Wholesale Trade | 100 | 0,00 % | 26 | -0,49 | 3,72 |
| I · Services | 867 | 0,00 % | 27 | -0,50 | 3,48 |
| A · Agriculture, Forestry, And Fishing | 17 | 0,00 % | 40 | -0,75 | 2,72 |
| C · Construction | 59 | 0,00 % | 56 | -1,04 | 3,22 |

Sektoren mit weniger als zehn Titeln sind ausgelassen: aus vier Titeln einen Sektorbefund zu machen wäre eine Zahl ohne Aussage.

## 8 · Strategiewirkung

Die Momentumnote wird auf beiden Basen aus denselben sechs Komponenten und denselben Gewichten wie in der Produktion nachgebaut, aber nur auf Universumsperzentilen — die Produktion mischt zusätzlich Peergruppen dazu. Wie nah die Simulation an der veröffentlichten Note liegt, steht daneben; ohne diese Zahl wäre die Strategiewirkung eine Behauptung über ein ungeprüftes Modell.

| | |
|---|---:|
| Grundlage | `EVIDENCE_AT_OR_BEFORE_CUTOFF` |
| veröffentlichtes Evidence vom | 2026-12-24 (0 Tage nach dem Stichtag) |
| ausgeschlossen, weil Fundamentaldaten erst nach dem Stichtag öffentlich | 0 |
| ρ Simulation (Gesamtrendite) zur veröffentlichten Note | 0,9467 |
| ρ Simulation (Kursrendite) zur veröffentlichten Note | 0,9572 |
| bewertete Titel: veröffentlicht / Kurs / gesamt | 4.727 / 5.361 / 5.361 |

**Die Momentumnote selbst, Kurs gegen gesamt:** ρ 0,9906 · Median 48 Ränge · P95 265 · Maximum 5.050 · 263 Titel bewegen sich um mindestens 5 Perzentilpunkte, 50 um mindestens 10.

| Strategie | Treffer auf Kursrendite | auf Gesamtrendite | fallen heraus | kommen hinzu | Wechselanteil |
|---|---:|---:|---:|---:|---:|
| Momentum Leader (`momentum-leader`) | 404 | 393 | 16 | 5 | 5,2 % |
| Quality Momentum (`quality-momentum`) | 41 | 38 | 4 | 1 | 12,2 % |
| Future Leader (`future-leader`) | 21 | 19 | 2 | 0 | 9,5 % |
| Value Momentum (`value-momentum`) | 189 | 191 | 5 | 7 | 6,3 % |

Keine Produktionsstrategie wurde dabei überschrieben. Die Simulation läuft neben der Produktion.

## 9 · Historische Robustheit

Derselbe Vergleich an mehreren Stichtagen. Jeder Stichtag sieht ausschließlich Bars bis zu seinem eigenen Datum.

| Stichtag | Handelstage zurück | Titel | ρ `12M-1M` | Median Rang | P95 | ≥5 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---|
| 2026-12-24 | 0 | 5.361 | 0,9913 | 46 | 242 | 239 | 26 / 26 |
| 2025-12-23 | 252 | 5.049 | 0,9929 | 48 | 318 | 497 | 14 / 14 |
| 2024-12-19 | 504 | 4.827 | 0,9935 | 40 | 283 | 410 | 13 / 13 |
| 2023-12-19 | 756 | 4.648 | 0,9354 | 87 | 282,6 | 427 | 71 / 71 |
| 2022-12-16 | 1.008 | 4.490 | 0,9952 | 36,5 | 204 | 190 | 14 / 14 |

An den historischen Stichtagen gibt es **keine** Strategiewirkung: die nicht-momentumbasierten Faktornoten liegen nur zu einem Stichtag vor, und sie auf ein früheres Datum zu legen wäre Future Leakage. Dort steht `PUBLISHED_FACTOR_EVIDENCE_IS_NOT_POINT_IN_TIME` statt einer Zahl.

## 10 · Maschinenlesbarer Stand

| Flag | Wert |
|---|---|
| `FULL_UNIVERSE_RETURN_AUDIT` | `PASS` |
| `DUAL_RETURN_SERIES_CAPABLE_UNIVERSE` | `5744` |
| `PRICE_VS_TOTAL_RANK_CORRELATION` | `3M` 0,9906 · `6M` 0,9906 · `12M` 0,9890 · `12M-1M` 0,9913 · `RELATIVE_STRENGTH` 0,9890 |
| `DIVIDEND_BIAS` | `MEASURED` |
| `SECTOR_BIAS` | `MEASURED` |
| `STRATEGY_IMPACT` | `MEASURED` |
| `HISTORICAL_ROBUSTNESS` | `MEASURED` |
| `UNEXPLAINED_ADJUSTMENTS_INSIDE_COMPARISON_WINDOW` | `0` |
| `EXCLUDED_FOR_UNEXPLAINED_ADJUSTMENT` | `47` |
| `METHODOLOGY_DECISION_READY` | `FAIL` |
| `QUANT_V2_MOMENTUM_RETURN_BASIS` | `PENDING_METHOD_DECISION` |

Artefakte: `quant/data/providers/return-basis-input-audit.json` · `quant/data/providers/return-basis-universe-study.json`

## 11 · Die drei Alternativen

Zur Entscheidung durch den Owner. Diese Studie legt keine davon fest; `QUANT_V2_MOMENTUM_RETURN_BASIS` steht auf **PENDING_METHOD_DECISION**.

**A · Splitbereinigtes Kursmomentum.** Quant V2 Momentum rechnet auf Reihe A, wie Chart, Technical, Setup und Elliott. Ein Haus, eine Kursbasis; die Momentumnote ist dann dieselbe Bewegung, die der Nutzer im Chart sieht. Preis: Dividenden zählen im Momentum nicht mit, und die veröffentlichten Komponentennamen (`totalReturn12m1m`) müssten umbenannt werden, weil sie dann keine Gesamtrendite mehr sind.

**B · Gesamtrenditemomentum.** Quant V2 Momentum bleibt auf Reihe B — das ist die heute gerechnete Basis. Momentum misst dann, was ein Anleger wirklich verdient hat. Preis: zwei Komponenten der Note (`distanceTo52wHigh`, `distanceToSma200`) sind Kursstrukturmaße und stünden weiter auf einer Reihe, in der Dividenden den Abstand zum Hoch verändern.

**C · Getrennt geführt.** Kursmomentum als Faktor, Gesamtrendite als eigene, klar benannte Anlegerevidenz daneben. Der Faktor bleibt in derselben Welt wie die übrige Kursanalyse, und die Frage "was hätte ich verdient" bekommt ihre eigene Zahl statt in den Faktor hineingerechnet zu werden. Preis: zwei Größen statt einer, und die Oberfläche muss den Unterschied erklären können.

Welche Alternative die Zahlen oben stützen, steht bewusst nicht hier. Die Messung ist das Material der Entscheidung, nicht die Entscheidung.
