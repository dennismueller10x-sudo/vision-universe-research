# VISION UNIVERSE® QUANT 2.0 — Return-Basis-Studie über das Produktuniversum

> Erzeugt aus `quant/data/providers/return-basis-input-audit.json` und `quant/data/providers/return-basis-universe-study.json`. Dieses Dokument wird gerendert, nicht geschrieben: keine Zahl darin stammt aus einer anderen Quelle als den Artefakten.

| | |
|---|---|
| Stand der Messung | 2026-12-31T09:26:16.000Z |
| Bestand | `CANONICAL_HISTORY` |
| Studienlogik | `1.0.0` · Reihen `vu-return-series-1.0.0` · Vergleich `vu-return-basis-comparison-1.0.0` |
| Entscheidung | **PENDING_METHOD_DECISION** |

Diese Studie entscheidet nichts. Sie misst, was zwischen zwei Return-Basen wirklich passiert, damit die Entscheidung danach auf Zahlen steht statt auf fünf Titeln. Die Golden Five kommen darin ausschließlich als Regressionsfälle vor.

## 1 · Was an Daten wirklich da ist

Gemessen, nicht geschätzt. Ein Titel ohne Reihe zählt als fehlend und nicht als Null; ein Titel ohne Dividendenereignis ist etwas anderes als einer ohne Dividendenspalte.

| Größe | Titel |
|---|---:|
| `CANONICAL_PRODUCT_UNIVERSE` | 5.739 |
| `CANONICAL_HISTORY_UNIVERSE` | 5.736 |
| `RAW_CLOSE_AVAILABLE` | 5.736 |
| `SPLIT_FACTOR_AVAILABLE` | 5.736 |
| `DIVIDEND_COLUMN_AVAILABLE` | 5.736 |
| `DIVIDEND_EVENTS_AVAILABLE` | 2.882 |
| `ADJUSTED_CLOSE_AVAILABLE` | 5.736 |
| `TRADING_DATES_AVAILABLE` | 5.736 |
| `ADJUSTMENT_STATUS_PRESENT` | 5.736 |
| `RETURN_BASIS_IDENTIFIABLE_UNIVERSE` | 5.736 |

**Warum der Rest ausgeschlossen ist**

| Grund | Titel |
|---|---:|
| `NO_SERIES` | 3 |

Quellen: `CANONICAL_STORE` 5.736. Bereinigungsstufe: `adjusted` 5.736.

## 2 · Die beiden Reihen

Aus **einem** Satz Bars entstehen zwei Reihen, und keine davon ist eine Umdeutung einer veröffentlichten Zahl.

- **A · `SPLIT_ADJUSTED_PRICE`** — rückwärts aus `close` und `splitFactor` rekonstruiert. Der Splitsprung fällt heraus, die Dividendenlücke bleibt stehen, weil sie am Markt wirklich passiert ist. Basis für Chart, Technical, Setup, Elliott und Kursmomentum.
- **B · `TOTAL_RETURN`** — die `adjustedClose`-Spalte, deren Gesamtrendite-Eigenschaft nachgewiesen ist. Basis für Backtest, Portfolio-Performance, Benchmark und die empirische Momentumprüfung.

Bewusst **nicht** die adjClose-Spalte für A: sie ist gesamtrenditebereinigt und trüge damit genau das in die Kursanalyse, was dort nicht hineingehört.

**Beide Basen baubar:** 5.736 Titel von 5.739 im Produktuniversum, 5.736 davon mit gefundener Reihe.

| Ausschlussgrund | Titel |
|---|---:|
| `NO_SERIES` | 3 |

### Der Nachweis, dass Reihe B eine Gesamtrendite-Reihe ist

An einem Ex-Tag ohne Split muss gelten: `(adj_vor/close_vor) / (adj_jetzt/close_jetzt) = 1 − Dividende/close_vor`. Bei reiner Splitbereinigung stünde dort 1.

| | |
|---|---:|
| Urteil | **TOTAL_RETURN_NOT_UNIFORM** |
| geprüfte Titel | 2.873 |
| geprüfte Ereignisse | 57.531 |
| davon konsistent | 56.718 |
| schlechtester Fehler | 131,0514 % |
| Toleranz | 0,20 % |

**Nicht jeder Fehlschlag ist ein Befund.** Die Formel gilt für eine Bardividende und sonst nichts. Eine Abspaltung, eine Sachausschüttung, ein Bezugsrecht — jedes davon bereinigt der Anbieter, und keines steht vollständig in der Dividendenspalte. Deshalb wird jede Abweichung eingeordnet statt gezählt: die **implizite Ausschüttung** ist das, was die Bereinigung tatsächlich herausgenommen hat.

| Einordnung | Ereignisse | |
|---|---:|---|
| `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | 739 | bereinigt, aber nicht um den gemeldeten Barbetrag — die Signatur einer Abspaltung: der Anbieter rechnet den Wert der verteilten Anteile am Ex-Tag heraus, nicht die Zahl in der Dividendenspalte |
| `NO_ADJUSTMENT_AT_ALL` | 50 | **gar nicht bereinigt** — an diesem Tag ist die Spalte keine Gesamtrendite |
| `ADJUSTMENT_INCONSISTENT` | 18 | bereinigt, aber weit außerhalb des Bandes um die Ausschüttung — was dort herausgerechnet wurde, erklärt diese Prüfung nicht |
| `ADJUSTMENT_ON_NEIGHBOURING_DAY` | 6 | bereinigt am Nachbartag — ein Datumsversatz, keine fehlende Bereinigung |

Als *bereinigt* zählt ein Tag, dessen implizite Ausschüttung zwischen dem 0,60- und dem 1,40-fachen der gemeldeten liegt. Die Grenze entscheidet die Frage "wurde überhaupt bereinigt", nicht "stimmt der Betrag".

| Größe der Ausschüttung | `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | `ADJUSTMENT_ON_NEIGHBOURING_DAY` | `NO_ADJUSTMENT_AT_ALL` | `ADJUSTMENT_INCONSISTENT` |
|---|---:|---:|---:|---:|
| `LARGE_DISTRIBUTION` | 507 | 2 | 12 | 11 |
| `ORDINARY_DIVIDEND` | 232 | 4 | 38 | 7 |

`ORDINARY_DIVIDEND` ist eine Ausschüttung unter fünf Prozent des Kurses, `LARGE_DISTRIBUTION` alles darüber — der Sache nach meist eine Abspaltung oder Sonderausschüttung.

Betroffen sind 458 von 2.873 geprüften Titeln (15,94 %).

**Erklärt: 745 · unerklärt: 68** (0,118 % aller geprüften Ereignisse). Das Urteil steht auf den unerklärten: eine Reihe, die eine Dividende gar nicht oder nur zum Teil herausrechnet, ist an diesem Tag keine Gesamtrendite-Reihe, und keine Einordnung erklärt das weg.

Titel mit Abweichungen (erste 10 von 50 aufgezeichneten): `ref_MMM` 23/24 · `ref_XEL` 23/24 · `ref_DD` 23/24 · `ref_UIS` 1/3 · `ref_AXR` 5/6 · `ref_PHI` 23/24 · `ref_SIEB` 22/24 · `ref_SSL` 23/24 · `ref_AIRT` 16/19 · `ref_T` 23/24.

### Was die Produktion heute rechnet

Diese Frage stand im Return-Semantics-Vertrag als `UNKNOWN_UNTIL_MEASURED`. Sie ist jetzt gemessen — beantwortet, nicht entschieden.

| | |
|---|---|
| Artefakt | `quant/data/product/factor-evidence-v1` |
| Einträge | 5.653 |
| Preisbasis | `close` 5.653 |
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

Stichtag **2026-12-30**, 5.334 Titel mit ausreichender Historie.

**Ausgeschlossen, weil die Gesamtrendite-Reihe in genau diesem Fenster nicht belegt ist:**

| Stichtag | Titel im Fenster | ausgeschlossen | verglichen | betroffene Titel |
|---|---:|---:|---:|---|
| 2026-12-30 | 5.370 | 36 | 5.334 | XEL, PCAR, CMCSA, THRM, AKO-A, RWT, HIHO, PBR, SITC, GJS, CVI, GJP, GJR, BIP, TFII, BPOPM, CARE, VISN, BWLP, FSV, CTVA, NMCO, DCOMP, TFINP, VOXR, CCNEP, BIP-P-A, BIP-P-B, ACP-P-A, RLYB, JCSE, HSHP, FER, AEBI, OCCIM, STRF |
| 2025-12-29 | 5.016 | 0 | 5.016 |  |
| 2024-12-24 | 4.789 | 0 | 4.789 |  |
| 2023-12-22 | 4.621 | 2 | 4.619 | GAP, BNS |
| 2022-12-21 | 4.456 | 0 | 4.456 |  |

Diese Titel tragen einen Bereinigungstag, den die Prüfung oben nicht erklären kann, **innerhalb** des Fensters, über das hier gerechnet wird. Ihre Gesamtrendite-Reihe ist dort nicht belegt — also hat sie in einem Vergleich beider Basen nichts verloren. Die Alternative wäre eine Toleranz gewesen; die Zahl steht hier, damit sichtbar bleibt, wie klein der Ausschluss ist. Wären es viele, taugte die Studie nichts.

Ein Faktorwert ist im Produkt kein Prozentwert, sondern ein Perzentil. Deshalb ist die Rangverschiebung die Messung und der Wertunterschied nur der Zwischenschritt.

| Messgröße | `UNIVERSE_N` | ρ | Median Rang | P90 | P95 | Max | ≥1 Pz | ≥5 Pz | ≥10 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `3M` | 5.334 | 0,9884 | 28 | 104 | 121 | 5.265 | 1.689 | 69 | 28 | 22 / 22 |
| `6M` | 5.334 | 0,9891 | 33 | 137 | 167,3 | 5.237 | 1.939 | 113 | 33 | 21 / 21 |
| `12M` | 5.334 | 0,9870 | 47 | 220 | 273 | 5.031 | 2.533 | 279 | 49 | 22 / 22 |
| `12M-1M` | 5.334 | 0,9910 | 47 | 186 | 244,7 | 5.053 | 2.488 | 246 | 38 | 18 / 18 |
| `RELATIVE_STRENGTH` | 5.334 | 0,9870 | 47 | 220 | 273 | 5.031 | 2.533 | 279 | 49 | 22 / 22 |

`ρ` ist die Spearman-Rangkorrelation zwischen beiden Basen, `Pz` Perzentilpunkte, `Dezil ab/zu` der Wechsel im obersten Zehntel. Aus einem Median allein folgt nichts: ein Median von null Rängen und ein P95 von mehreren hundert sind gleichzeitig wahr, und nur der zweite Wert entscheidet, ob ein Titel aus dem obersten Dezil fällt.

**Die größten Perzentilbewegungen** (Messgröße `12M-1M`, die schwerste Momentumkomponente der Produktion)

| Titel | Sektor | Segment | Rendite Kurs | Rendite gesamt | Pz Kurs | Pz gesamt | Δ Pz | Δ Rang |
|---|---|---|---:|---:|---:|---:|---:|---:|
| GFAI | I · Services | `NO_DIVIDEND` | -87,3 % | 409,9 % | 5,1 | 99,8 | 94,8 | -5.053 |
| ZONE | D · Manufacturing | `NO_DIVIDEND` | -78,6 % | 1.183,7 % | 7,8 | 99,9 | 92,2 | -4.915 |
| NWGL | D · Manufacturing | `NO_DIVIDEND` | -98,1 % | 53,7 % | 1,5 | 91,5 | 90,0 | -4.800 |
| AZTR | D · Manufacturing | `NO_DIVIDEND` | -72,7 % | 173,2 % | 10,0 | 99,0 | 89,0 | -4.746 |
| CHOW | I · Services | `NO_DIVIDEND` | -50,5 % | 394,8 % | 19,2 | 99,8 | 80,6 | -4.296 |
| TORO | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -39,5 % | 21,8 % | 24,5 | 78,0 | 53,6 | -2.857 |
| YARW | D · Manufacturing | `HIGH_YIELD` | -32,3 % | 21,2 % | 28,4 | 77,4 | 49,1 | -2.617 |
| TASK | I · Services | `HIGH_YIELD` | -19,1 % | 26,0 % | 37,4 | 81,1 | 43,8 | -2.334 |
| SACH | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -37,1 % | 0,9 % | 25,8 | 56,0 | 30,2 | -1.611 |
| TLF | D · Manufacturing | `HIGH_YIELD` | -18,8 % | 7,2 % | 37,8 | 64,6 | 26,8 | -1.428 |
| NLOP | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -72,2 % | -19,1 % | 10,1 | 35,5 | 25,4 | -1.354 |
| MIDD | D · Manufacturing | `HIGH_YIELD` | -11,7 % | 10,6 % | 45,7 | 68,5 | 22,7 | -1.212 |
| RILY | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -38,2 % | -9,8 % | 25,2 | 43,8 | 18,6 | -990 |
| BCAT | (unclassified) | `HIGH_YIELD` | -11,5 % | 7,1 % | 46,0 | 64,5 | 18,5 | -984 |
| VOC | B · Mining | `HIGH_YIELD` | 6,1 % | 31,0 % | 66,3 | 83,7 | 17,4 | -926 |

## 6 · Dividendenschieflage

Segmentiert nach nachlaufender Zwölfmonatsrendite: jede Ausschüttung gegen den Kurs **ihres** Tages, die Quotienten summiert — splitfest ohne Bereinigung.

**`12M-1M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 2.982 | 0,00 % | 32 | -0,60 | 3,49 |
| `LOW_YIELD` | 705 | 0,99 % | 50 | -0,94 | 3,09 |
| `MEDIUM_YIELD` | 629 | 2,83 % | -12 | 0,23 | 1,87 |
| `HIGH_YIELD` | 1.018 | 6,06 % | -147 | 2,76 | 8,93 |

**`12M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 2.982 | 0,00 % | 36 | -0,68 | 4,16 |
| `LOW_YIELD` | 705 | 1,06 % | 59 | -1,11 | 3,39 |
| `MEDIUM_YIELD` | 629 | 2,90 % | -5 | 0,09 | 1,71 |
| `HIGH_YIELD` | 1.018 | 6,57 % | -146 | 2,74 | 9,24 |

## 7 · Sektorschieflage

Klassifikation: **SIC_DIVISION**, aus `quant/data/product/factor-evidence-v1 (peer.industry) via quant/engines/sic-peer-taxonomy.js`. Das Feld 'sector' der Universumsdatei ist fuer rund hundert von knapp siebentausend Titeln gefuellt. Die SIC-Zuordnung ist die Klassifikation, ueber die auch die Peerperzentile des Produkts laufen.

**Die acht benannten Sektoren des Auftrags**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 463 | 5,86 % | -155 | 2,91 | 9,02 |
| REITs | 184 | 4,94 % | -95 | 1,77 | 7,32 |
| Utilities | 139 | 2,86 % | -7 | 0,13 | 4,01 |
| Consumer Staples | 110 | 0,75 % | 1 | -0,02 | 3,67 |
| Energy | 146 | 2,05 % | 3 | -0,05 | 6,31 |
| Financials | 862 | 1,40 % | 13 | -0,23 | 3,71 |
| Real Estate | 65 | 0,00 % | 13 | -0,24 | 6,82 |
| Communication | 124 | 0,00 % | 16 | -0,30 | 3,70 |
| Health Care | 905 | 0,00 % | 24 | -0,45 | 3,49 |
| (other) | 488 | 0,00 % | 28 | -0,53 | 3,53 |
| Materials | 294 | 0,00 % | 28 | -0,53 | 3,55 |
| Consumer Discretionary | 421 | 0,00 % | 28 | -0,53 | 3,47 |
| Technology | 703 | 0,00 % | 29 | -0,54 | 3,54 |
| Industrials | 430 | 0,07 % | 33 | -0,62 | 3,50 |

> Einteilung `AUDIT_LOCAL_SIC_RANGES`. Gilt nur fuer diese Studie und ist keine Produkttaxonomie. Die Bereiche stehen hier, damit jede Zuordnung nachrechenbar ist. Die SIC-Bereiche: Energy 1200–1399/2900–2999/4600–4619 · Utilities 4900–4991 · REITs 6798 · Financials 6000–6499/6700–6797/6799 · Real Estate 6500–6599 · Health Care 2833–2836/3826/3841–3851/8000–8099 · Technology 3570–3579/3600–3699/7370–7379 · Communication 2700–2799/4800–4899/7800–7841 · Materials 1000–1099/1400–1499/2600–2699/2800–2824/2840–2899/3200–3399 · Consumer Staples 2000–2199/2825–2832/5400–5499/5912 · Consumer Discretionary 2200–2399/3700–3799/5200–5399/5500–5911/5913–5999/7000–7099/7900–7999 · Industrials 1500–1799/3400–3569/3580–3599/3710–3728/4000–4599/4620–4799/8700–8748.

**Die Peertaxonomie des Produkts (SIC-Division)**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 463 | 5,86 % | -155 | 2,91 | 9,02 |
| H · Finance, Insurance, And Real Estate | 1.111 | 1,84 % | 5 | -0,09 | 5,57 |
| E · Transportation, Communications, Electric, Gas, And Sanitary Services | 382 | 1,26 % | 6 | -0,11 | 4,16 |
| F · Wholesale Trade | 100 | 0,00 % | 19 | -0,36 | 3,49 |
| B · Mining | 240 | 0,00 % | 19 | -0,36 | 4,13 |
| G · Retail Trade | 215 | 0,00 % | 22 | -0,41 | 3,55 |
| D · Manufacturing | 1.883 | 0,00 % | 27 | -0,51 | 3,50 |
| I · Services | 863 | 0,00 % | 29 | -0,54 | 3,54 |
| A · Agriculture, Forestry, And Fishing | 17 | 0,00 % | 39 | -0,73 | 3,45 |
| C · Construction | 60 | 0,00 % | 55 | -1,02 | 3,58 |

Sektoren mit weniger als zehn Titeln sind ausgelassen: aus vier Titeln einen Sektorbefund zu machen wäre eine Zahl ohne Aussage.

## 8 · Strategiewirkung

Die Momentumnote wird auf beiden Basen aus denselben sechs Komponenten und denselben Gewichten wie in der Produktion nachgebaut, aber nur auf Universumsperzentilen — die Produktion mischt zusätzlich Peergruppen dazu. Wie nah die Simulation an der veröffentlichten Note liegt, steht daneben; ohne diese Zahl wäre die Strategiewirkung eine Behauptung über ein ungeprüftes Modell.

| | |
|---|---:|
| Grundlage | `EVIDENCE_AT_OR_BEFORE_CUTOFF` |
| veröffentlichtes Evidence vom | 2026-12-30 (0 Tage nach dem Stichtag) |
| ausgeschlossen, weil Fundamentaldaten erst nach dem Stichtag öffentlich | 0 |
| ρ Simulation (Gesamtrendite) zur veröffentlichten Note | 0,9454 |
| ρ Simulation (Kursrendite) zur veröffentlichten Note | 0,9566 |
| bewertete Titel: veröffentlicht / Kurs / gesamt | 4.719 / 5.334 / 5.334 |

**Die Momentumnote selbst, Kurs gegen gesamt:** ρ 0,9899 · Median 47 Ränge · P95 261,3 · Maximum 5.022 · 251 Titel bewegen sich um mindestens 5 Perzentilpunkte, 47 um mindestens 10.

| Strategie | Treffer auf Kursrendite | auf Gesamtrendite | fallen heraus | kommen hinzu | Wechselanteil |
|---|---:|---:|---:|---:|---:|
| Momentum Leader (`momentum-leader`) | 403 | 396 | 15 | 8 | 5,7 % |
| Quality Momentum (`quality-momentum`) | 39 | 37 | 3 | 1 | 10,3 % |
| Future Leader (`future-leader`) | 22 | 19 | 3 | 0 | 13,6 % |
| Value Momentum (`value-momentum`) | 191 | 186 | 11 | 6 | 8,9 % |

Keine Produktionsstrategie wurde dabei überschrieben. Die Simulation läuft neben der Produktion.

## 9 · Historische Robustheit

Derselbe Vergleich an mehreren Stichtagen. Jeder Stichtag sieht ausschließlich Bars bis zu seinem eigenen Datum.

| Stichtag | Handelstage zurück | Titel | ρ `12M-1M` | Median Rang | P95 | ≥5 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---|
| 2026-12-30 | 0 | 5.334 | 0,9910 | 47 | 244,7 | 246 | 18 / 18 |
| 2025-12-29 | 252 | 5.016 | 0,9929 | 47 | 321,3 | 490 | 13 / 13 |
| 2024-12-24 | 504 | 4.789 | 0,9934 | 40 | 281 | 416 | 12 / 12 |
| 2023-12-22 | 756 | 4.619 | 0,9773 | 60 | 276 | 479 | 29 / 29 |
| 2022-12-21 | 1.008 | 4.456 | 0,9954 | 35 | 197 | 188 | 23 / 23 |

An den historischen Stichtagen gibt es **keine** Strategiewirkung: die nicht-momentumbasierten Faktornoten liegen nur zu einem Stichtag vor, und sie auf ein früheres Datum zu legen wäre Future Leakage. Dort steht `PUBLISHED_FACTOR_EVIDENCE_IS_NOT_POINT_IN_TIME` statt einer Zahl.

## 10 · Maschinenlesbarer Stand

| Flag | Wert |
|---|---|
| `FULL_UNIVERSE_RETURN_AUDIT` | `PASS` |
| `DUAL_RETURN_SERIES_CAPABLE_UNIVERSE` | `5736` |
| `PRICE_VS_TOTAL_RANK_CORRELATION` | `3M` 0,9884 · `6M` 0,9891 · `12M` 0,9870 · `12M-1M` 0,9910 · `RELATIVE_STRENGTH` 0,9870 |
| `DIVIDEND_BIAS` | `MEASURED` |
| `SECTOR_BIAS` | `MEASURED` |
| `STRATEGY_IMPACT` | `MEASURED` |
| `HISTORICAL_ROBUSTNESS` | `MEASURED` |
| `UNEXPLAINED_ADJUSTMENTS_INSIDE_COMPARISON_WINDOW` | `0` |
| `EXCLUDED_FOR_UNEXPLAINED_ADJUSTMENT` | `38` |
| `METHODOLOGY_DECISION_READY` | `FAIL` |
| `QUANT_V2_MOMENTUM_RETURN_BASIS` | `PENDING_METHOD_DECISION` |

Artefakte: `quant/data/providers/return-basis-input-audit.json` · `quant/data/providers/return-basis-universe-study.json`

## 11 · Die drei Alternativen

Zur Entscheidung durch den Owner. Diese Studie legt keine davon fest; `QUANT_V2_MOMENTUM_RETURN_BASIS` steht auf **PENDING_METHOD_DECISION**.

**A · Splitbereinigtes Kursmomentum.** Quant V2 Momentum rechnet auf Reihe A, wie Chart, Technical, Setup und Elliott. Ein Haus, eine Kursbasis; die Momentumnote ist dann dieselbe Bewegung, die der Nutzer im Chart sieht. Preis: Dividenden zählen im Momentum nicht mit, und die veröffentlichten Komponentennamen (`totalReturn12m1m`) müssten umbenannt werden, weil sie dann keine Gesamtrendite mehr sind.

**B · Gesamtrenditemomentum.** Quant V2 Momentum bleibt auf Reihe B — das ist die heute gerechnete Basis. Momentum misst dann, was ein Anleger wirklich verdient hat. Preis: zwei Komponenten der Note (`distanceTo52wHigh`, `distanceToSma200`) sind Kursstrukturmaße und stünden weiter auf einer Reihe, in der Dividenden den Abstand zum Hoch verändern.

**C · Getrennt geführt.** Kursmomentum als Faktor, Gesamtrendite als eigene, klar benannte Anlegerevidenz daneben. Der Faktor bleibt in derselben Welt wie die übrige Kursanalyse, und die Frage "was hätte ich verdient" bekommt ihre eigene Zahl statt in den Faktor hineingerechnet zu werden. Preis: zwei Größen statt einer, und die Oberfläche muss den Unterschied erklären können.

Welche Alternative die Zahlen oben stützen, steht bewusst nicht hier. Die Messung ist das Material der Entscheidung, nicht die Entscheidung.
