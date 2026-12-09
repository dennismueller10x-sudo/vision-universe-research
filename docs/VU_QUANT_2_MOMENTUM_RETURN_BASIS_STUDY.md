# VISION UNIVERSE® QUANT 2.0 — Return-Basis-Studie über das Produktuniversum

> Erzeugt aus `quant/data/providers/return-basis-input-audit.json` und `quant/data/providers/return-basis-universe-study.json`. Dieses Dokument wird gerendert, nicht geschrieben: keine Zahl darin stammt aus einer anderen Quelle als den Artefakten.

| | |
|---|---|
| Stand der Messung | 2026-12-09T00:12:41.000Z |
| Bestand | `CANONICAL_HISTORY` |
| Studienlogik | `1.0.0` · Reihen `vu-return-series-1.0.0` · Vergleich `vu-return-basis-comparison-1.0.0` |
| Entscheidung | **PENDING_METHOD_DECISION** |

Diese Studie entscheidet nichts. Sie misst, was zwischen zwei Return-Basen wirklich passiert, damit die Entscheidung danach auf Zahlen steht statt auf fünf Titeln. Die Golden Five kommen darin ausschließlich als Regressionsfälle vor.

## 1 · Was an Daten wirklich da ist

Gemessen, nicht geschätzt. Ein Titel ohne Reihe zählt als fehlend und nicht als Null; ein Titel ohne Dividendenereignis ist etwas anderes als einer ohne Dividendenspalte.

| Größe | Titel |
|---|---:|
| `CANONICAL_PRODUCT_UNIVERSE` | 5.785 |
| `CANONICAL_HISTORY_UNIVERSE` | 5.784 |
| `RAW_CLOSE_AVAILABLE` | 5.784 |
| `SPLIT_FACTOR_AVAILABLE` | 5.784 |
| `DIVIDEND_COLUMN_AVAILABLE` | 5.784 |
| `DIVIDEND_EVENTS_AVAILABLE` | 2.890 |
| `ADJUSTED_CLOSE_AVAILABLE` | 5.784 |
| `TRADING_DATES_AVAILABLE` | 5.784 |
| `ADJUSTMENT_STATUS_PRESENT` | 5.784 |
| `RETURN_BASIS_IDENTIFIABLE_UNIVERSE` | 5.784 |

**Warum der Rest ausgeschlossen ist**

| Grund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

Quellen: `CANONICAL_STORE` 5.784. Bereinigungsstufe: `adjusted` 5.784.

## 2 · Die beiden Reihen

Aus **einem** Satz Bars entstehen zwei Reihen, und keine davon ist eine Umdeutung einer veröffentlichten Zahl.

- **A · `SPLIT_ADJUSTED_PRICE`** — rückwärts aus `close` und `splitFactor` rekonstruiert. Der Splitsprung fällt heraus, die Dividendenlücke bleibt stehen, weil sie am Markt wirklich passiert ist. Basis für Chart, Technical, Setup, Elliott und Kursmomentum.
- **B · `TOTAL_RETURN`** — die `adjustedClose`-Spalte, deren Gesamtrendite-Eigenschaft nachgewiesen ist. Basis für Backtest, Portfolio-Performance, Benchmark und die empirische Momentumprüfung.

Bewusst **nicht** die adjClose-Spalte für A: sie ist gesamtrenditebereinigt und trüge damit genau das in die Kursanalyse, was dort nicht hineingehört.

**Beide Basen baubar:** 5.784 Titel von 5.785 im Produktuniversum, 5.784 davon mit gefundener Reihe.

| Ausschlussgrund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

### Der Nachweis, dass Reihe B eine Gesamtrendite-Reihe ist

An einem Ex-Tag ohne Split muss gelten: `(adj_vor/close_vor) / (adj_jetzt/close_jetzt) = 1 − Dividende/close_vor`. Bei reiner Splitbereinigung stünde dort 1.

| | |
|---|---:|
| Urteil | **TOTAL_RETURN_NOT_UNIFORM** |
| geprüfte Titel | 2.880 |
| geprüfte Ereignisse | 57.715 |
| davon konsistent | 56.913 |
| schlechtester Fehler | 131,0514 % |
| Toleranz | 0,20 % |

**Nicht jeder Fehlschlag ist ein Befund.** Die Formel gilt für eine Bardividende und sonst nichts. Eine Abspaltung, eine Sachausschüttung, ein Bezugsrecht — jedes davon bereinigt der Anbieter, und keines steht vollständig in der Dividendenspalte. Deshalb wird jede Abweichung eingeordnet statt gezählt: die **implizite Ausschüttung** ist das, was die Bereinigung tatsächlich herausgenommen hat.

| Einordnung | Ereignisse | |
|---|---:|---|
| `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | 723 | bereinigt, aber nicht um den gemeldeten Barbetrag — die Signatur einer Abspaltung: der Anbieter rechnet den Wert der verteilten Anteile am Ex-Tag heraus, nicht die Zahl in der Dividendenspalte |
| `NO_ADJUSTMENT_AT_ALL` | 50 | **gar nicht bereinigt** — an diesem Tag ist die Spalte keine Gesamtrendite |
| `ADJUSTMENT_INCONSISTENT` | 23 | bereinigt, aber weit außerhalb des Bandes um die Ausschüttung — was dort herausgerechnet wurde, erklärt diese Prüfung nicht |
| `ADJUSTMENT_ON_NEIGHBOURING_DAY` | 6 | bereinigt am Nachbartag — ein Datumsversatz, keine fehlende Bereinigung |

Als *bereinigt* zählt ein Tag, dessen implizite Ausschüttung zwischen dem 0,60- und dem 1,40-fachen der gemeldeten liegt. Die Grenze entscheidet die Frage "wurde überhaupt bereinigt", nicht "stimmt der Betrag".

| Größe der Ausschüttung | `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | `ADJUSTMENT_ON_NEIGHBOURING_DAY` | `NO_ADJUSTMENT_AT_ALL` | `ADJUSTMENT_INCONSISTENT` |
|---|---:|---:|---:|---:|
| `LARGE_DISTRIBUTION` | 495 | 2 | 11 | 12 |
| `ORDINARY_DIVIDEND` | 228 | 4 | 39 | 11 |

`ORDINARY_DIVIDEND` ist eine Ausschüttung unter fünf Prozent des Kurses, `LARGE_DISTRIBUTION` alles darüber — der Sache nach meist eine Abspaltung oder Sonderausschüttung.

Betroffen sind 457 von 2.880 geprüften Titeln (15,87 %).

**Erklärt: 729 · unerklärt: 73** (0,127 % aller geprüften Ereignisse). Das Urteil steht auf den unerklärten: eine Reihe, die eine Dividende gar nicht oder nur zum Teil herausrechnet, ist an diesem Tag keine Gesamtrendite-Reihe, und keine Einordnung erklärt das weg.

Titel mit Abweichungen (erste 10 von 50 aufgezeichneten): `ref_MMM` 23/24 · `ref_DD` 23/24 · `ref_UIS` 1/3 · `ref_AXR` 5/6 · `ref_NYT` 23/24 · `ref_PHI` 23/24 · `ref_SIEB` 22/24 · `ref_SSL` 23/24 · `ref_AIRT` 16/19 · `ref_T` 23/24.

### Was die Produktion heute rechnet

Diese Frage stand im Return-Semantics-Vertrag als `UNKNOWN_UNTIL_MEASURED`. Sie ist jetzt gemessen — beantwortet, nicht entschieden.

| | |
|---|---|
| Artefakt | `quant/data/product/factor-evidence-v1` |
| Einträge | 5.723 |
| Preisbasis | `close` 5.723 |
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

Stichtag **2026-12-08**, 5.390 Titel mit ausreichender Historie.

**Ausgeschlossen, weil die Gesamtrendite-Reihe in genau diesem Fenster nicht belegt ist:**

| Stichtag | Titel im Fenster | ausgeschlossen | verglichen | betroffene Titel |
|---|---:|---:|---:|---|
| 2026-12-08 | 5.423 | 33 | 5.390 | CMCSA, THRM, FCX, DSWL, CIB, HIHO, FMX, AU, SITC, HQI, KNDI, CVI, BIP, TFII, BPOPM, CARE, VISN, BWLP, CMBT, FSV, NEEPN, CTVA, DCOMP, VOXR, CCNEP, BIP-P-A, BIP-P-B, RLYB, JCSE, HSHP, FER, AEBI, OCCIM |
| 2025-12-05 | 5.070 | 0 | 5.070 |  |
| 2024-12-03 | 4.850 | 0 | 4.850 |  |
| 2023-12-01 | 4.674 | 11 | 4.663 | NYT, GAP, CUZ, BNS, PKBK, OC, ACM, BRX, NFE, CDZIP, SLVM |
| 2022-11-30 | 4.491 | 0 | 4.491 |  |

Diese Titel tragen einen Bereinigungstag, den die Prüfung oben nicht erklären kann, **innerhalb** des Fensters, über das hier gerechnet wird. Ihre Gesamtrendite-Reihe ist dort nicht belegt — also hat sie in einem Vergleich beider Basen nichts verloren. Die Alternative wäre eine Toleranz gewesen; die Zahl steht hier, damit sichtbar bleibt, wie klein der Ausschluss ist. Wären es viele, taugte die Studie nichts.

Ein Faktorwert ist im Produkt kein Prozentwert, sondern ein Perzentil. Deshalb ist die Rangverschiebung die Messung und der Wertunterschied nur der Zwischenschritt.

| Messgröße | `UNIVERSE_N` | ρ | Median Rang | P90 | P95 | Max | ≥1 Pz | ≥5 Pz | ≥10 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `3M` | 5.390 | 0,9917 | 27 | 100 | 117,6 | 5.340 | 1.600 | 46 | 12 | 11 / 11 |
| `6M` | 5.390 | 0,9918 | 32 | 147,5 | 176 | 5.300 | 1.947 | 131 | 26 | 17 / 17 |
| `12M` | 5.390 | 0,9907 | 45 | 199 | 251 | 5.087 | 2.495 | 245 | 39 | 21 / 21 |
| `12M-1M` | 5.390 | 0,9919 | 47 | 211 | 272,3 | 5.163 | 2.479 | 274 | 43 | 24 / 24 |
| `RELATIVE_STRENGTH` | 5.390 | 0,9907 | 45 | 199 | 251 | 5.087 | 2.495 | 245 | 39 | 21 / 21 |

`ρ` ist die Spearman-Rangkorrelation zwischen beiden Basen, `Pz` Perzentilpunkte, `Dezil ab/zu` der Wechsel im obersten Zehntel. Aus einem Median allein folgt nichts: ein Median von null Rängen und ein P95 von mehreren hundert sind gleichzeitig wahr, und nur der zweite Wert entscheidet, ob ein Titel aus dem obersten Dezil fällt.

**Die größten Perzentilbewegungen** (Messgröße `12M-1M`, die schwerste Momentumkomponente der Produktion)

| Titel | Sektor | Segment | Rendite Kurs | Rendite gesamt | Pz Kurs | Pz gesamt | Δ Pz | Δ Rang |
|---|---|---|---:|---:|---:|---:|---:|---:|
| NWGL | D · Manufacturing | `NO_DIVIDEND` | -97,3 % | 112,6 % | 2,0 | 97,9 | 95,8 | -5.163 |
| ZONE | D · Manufacturing | `NO_DIVIDEND` | -82,8 % | 933,9 % | 6,4 | 99,9 | 93,4 | -5.035 |
| AZTR | D · Manufacturing | `NO_DIVIDEND` | -79,8 % | 102,0 % | 7,5 | 97,2 | 89,7 | -4.831 |
| TORO | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -32,6 % | 35,8 % | 27,7 | 85,3 | 57,6 | -3.103 |
| YARW | D · Manufacturing | `HIGH_YIELD` | -15,7 % | 51,0 % | 38,7 | 91,0 | 52,3 | -2.818 |
| SACH | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -24,9 % | 26,0 % | 31,8 | 79,7 | 48,0 | -2.586 |
| TASK | I · Services | `HIGH_YIELD` | -26,5 % | 14,6 % | 31,0 | 70,6 | 39,6 | -2.132 |
| RILY | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -5,2 % | 38,2 % | 50,7 | 86,5 | 35,7 | -1.926 |
| NLOP | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -63,1 % | -10,0 % | 13,1 | 41,2 | 28,1 | -1.513 |
| PDX | (unclassified) | `HIGH_YIELD` | -5,1 % | 18,3 % | 50,9 | 73,7 | 22,8 | -1.230 |
| VOC | B · Mining | `HIGH_YIELD` | 0,7 % | 24,3 % | 57,5 | 78,3 | 20,8 | -1.122 |
| TLF | D · Manufacturing | `HIGH_YIELD` | -23,6 % | 0,8 % | 32,7 | 53,5 | 20,8 | -1.118 |
| AD | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -40,2 % | -7,5 % | 23,6 | 44,0 | 20,4 | -1.101 |
| BCAT | (unclassified) | `HIGH_YIELD` | -6,9 % | 12,5 % | 48,5 | 68,6 | 20,1 | -1.083 |
| TDS | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -16,6 % | 3,2 % | 37,7 | 57,1 | 19,4 | -1.046 |

## 6 · Dividendenschieflage

Segmentiert nach nachlaufender Zwölfmonatsrendite: jede Ausschüttung gegen den Kurs **ihres** Tages, die Quotienten summiert — splitfest ohne Bereinigung.

**`12M-1M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.025 | 0,00 % | 35 | -0,65 | 3,92 |
| `LOW_YIELD` | 712 | 0,92 % | 50 | -0,93 | 3,35 |
| `MEDIUM_YIELD` | 638 | 2,79 % | -12 | 0,22 | 1,81 |
| `HIGH_YIELD` | 1.015 | 6,23 % | -157 | 2,91 | 9,24 |

**`12M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 3.025 | 0,00 % | 31 | -0,58 | 3,71 |
| `LOW_YIELD` | 712 | 1,11 % | 51 | -0,95 | 3,18 |
| `MEDIUM_YIELD` | 638 | 3,09 % | -12 | 0,22 | 1,65 |
| `HIGH_YIELD` | 1.015 | 6,47 % | -141 | 2,62 | 8,53 |

## 7 · Sektorschieflage

Klassifikation: **SIC_DIVISION**, aus `quant/data/product/factor-evidence-v1 (peer.industry) via quant/engines/sic-peer-taxonomy.js`. Das Feld 'sector' der Universumsdatei ist fuer rund hundert von knapp siebentausend Titeln gefuellt. Die SIC-Zuordnung ist die Klassifikation, ueber die auch die Peerperzentile des Produkts laufen.

**Die acht benannten Sektoren des Auftrags**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 465 | 6,09 % | -162 | 3,01 | 9,17 |
| REITs | 186 | 5,48 % | -115 | 2,13 | 8,86 |
| Utilities | 141 | 2,63 % | -5 | 0,09 | 4,12 |
| Energy | 147 | 1,78 % | 5 | -0,09 | 6,34 |
| Consumer Staples | 112 | 0,67 % | 8 | -0,15 | 3,75 |
| Financials | 876 | 1,45 % | 10 | -0,19 | 4,38 |
| Real Estate | 67 | 0,00 % | 12 | -0,22 | 7,96 |
| Communication | 126 | 0,00 % | 16 | -0,29 | 4,24 |
| Health Care | 918 | 0,00 % | 19 | -0,35 | 3,82 |
| (other) | 490 | 0,00 % | 24 | -0,44 | 3,84 |
| Consumer Discretionary | 424 | 0,00 % | 25 | -0,46 | 3,80 |
| Materials | 293 | 0,00 % | 32 | -0,59 | 3,75 |
| Industrials | 432 | 0,00 % | 33 | -0,61 | 3,89 |
| Technology | 713 | 0,00 % | 35 | -0,65 | 3,93 |

> Einteilung `AUDIT_LOCAL_SIC_RANGES`. Gilt nur fuer diese Studie und ist keine Produkttaxonomie. Die Bereiche stehen hier, damit jede Zuordnung nachrechenbar ist. Die SIC-Bereiche: Energy 1200–1399/2900–2999/4600–4619 · Utilities 4900–4991 · REITs 6798 · Financials 6000–6499/6700–6797/6799 · Real Estate 6500–6599 · Health Care 2833–2836/3826/3841–3851/8000–8099 · Technology 3570–3579/3600–3699/7370–7379 · Communication 2700–2799/4800–4899/7800–7841 · Materials 1000–1099/1400–1499/2600–2699/2800–2824/2840–2899/3200–3399 · Consumer Staples 2000–2199/2825–2832/5400–5499/5912 · Consumer Discretionary 2200–2399/3700–3799/5200–5399/5500–5911/5913–5999/7000–7099/7900–7999 · Industrials 1500–1799/3400–3569/3580–3599/3710–3728/4000–4599/4620–4799/8700–8748.

**Die Peertaxonomie des Produkts (SIC-Division)**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 465 | 6,09 % | -162 | 3,01 | 9,17 |
| H · Finance, Insurance, And Real Estate | 1.129 | 1,90 % | 3 | -0,06 | 6,23 |
| E · Transportation, Communications, Electric, Gas, And Sanitary Services | 386 | 1,35 % | 9 | -0,16 | 4,90 |
| F · Wholesale Trade | 101 | 0,00 % | 21 | -0,39 | 3,99 |
| D · Manufacturing | 1.904 | 0,00 % | 26 | -0,47 | 3,84 |
| I · Services | 871 | 0,00 % | 26 | -0,48 | 3,93 |
| B · Mining | 239 | 0,00 % | 28 | -0,52 | 4,18 |
| G · Retail Trade | 218 | 0,00 % | 29 | -0,54 | 3,88 |
| C · Construction | 59 | 0,00 % | 43 | -0,80 | 3,83 |
| A · Agriculture, Forestry, And Fishing | 18 | 0,00 % | 45 | -0,83 | 3,74 |

Sektoren mit weniger als zehn Titeln sind ausgelassen: aus vier Titeln einen Sektorbefund zu machen wäre eine Zahl ohne Aussage.

## 8 · Strategiewirkung

Die Momentumnote wird auf beiden Basen aus denselben sechs Komponenten und denselben Gewichten wie in der Produktion nachgebaut, aber nur auf Universumsperzentilen — die Produktion mischt zusätzlich Peergruppen dazu. Wie nah die Simulation an der veröffentlichten Note liegt, steht daneben; ohne diese Zahl wäre die Strategiewirkung eine Behauptung über ein ungeprüftes Modell.

| | |
|---|---:|
| Grundlage | `EVIDENCE_AT_OR_BEFORE_CUTOFF` |
| veröffentlichtes Evidence vom | 2026-12-07 (-1 Tage nach dem Stichtag) |
| ausgeschlossen, weil Fundamentaldaten erst nach dem Stichtag öffentlich | 0 |
| ρ Simulation (Gesamtrendite) zur veröffentlichten Note | 0,9426 |
| ρ Simulation (Kursrendite) zur veröffentlichten Note | 0,9513 |
| bewertete Titel: veröffentlicht / Kurs / gesamt | 4.762 / 5.390 / 5.390 |

**Die Momentumnote selbst, Kurs gegen gesamt:** ρ 0,9922 · Median 45 Ränge · P95 260 · Maximum 5.254 · 245 Titel bewegen sich um mindestens 5 Perzentilpunkte, 47 um mindestens 10.

| Strategie | Treffer auf Kursrendite | auf Gesamtrendite | fallen heraus | kommen hinzu | Wechselanteil |
|---|---:|---:|---:|---:|---:|
| Momentum Leader (`momentum-leader`) | 395 | 388 | 18 | 11 | 7,3 % |
| Quality Momentum (`quality-momentum`) | 40 | 36 | 4 | 0 | 10,0 % |
| Future Leader (`future-leader`) | 20 | 20 | 1 | 1 | 10,0 % |
| Value Momentum (`value-momentum`) | 206 | 204 | 5 | 3 | 3,9 % |

Keine Produktionsstrategie wurde dabei überschrieben. Die Simulation läuft neben der Produktion.

## 9 · Historische Robustheit

Derselbe Vergleich an mehreren Stichtagen. Jeder Stichtag sieht ausschließlich Bars bis zu seinem eigenen Datum.

| Stichtag | Handelstage zurück | Titel | ρ `12M-1M` | Median Rang | P95 | ≥5 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---|
| 2026-12-08 | 0 | 5.390 | 0,9919 | 47 | 272,3 | 274 | 24 / 24 |
| 2025-12-05 | 252 | 5.070 | 0,9926 | 49 | 311 | 482 | 10 / 10 |
| 2024-12-03 | 504 | 4.850 | 0,9922 | 47 | 300 | 478 | 15 / 15 |
| 2023-12-01 | 756 | 4.663 | 0,9419 | 81 | 268,9 | 352 | 66 / 66 |
| 2022-11-30 | 1.008 | 4.491 | 0,9959 | 35 | 193 | 163 | 19 / 19 |

An den historischen Stichtagen gibt es **keine** Strategiewirkung: die nicht-momentumbasierten Faktornoten liegen nur zu einem Stichtag vor, und sie auf ein früheres Datum zu legen wäre Future Leakage. Dort steht `PUBLISHED_FACTOR_EVIDENCE_IS_NOT_POINT_IN_TIME` statt einer Zahl.

## 10 · Maschinenlesbarer Stand

| Flag | Wert |
|---|---|
| `FULL_UNIVERSE_RETURN_AUDIT` | `PASS` |
| `DUAL_RETURN_SERIES_CAPABLE_UNIVERSE` | `5784` |
| `PRICE_VS_TOTAL_RANK_CORRELATION` | `3M` 0,9917 · `6M` 0,9918 · `12M` 0,9907 · `12M-1M` 0,9919 · `RELATIVE_STRENGTH` 0,9907 |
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
