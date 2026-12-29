# VISION UNIVERSE® QUANT 2.0 — Return-Basis-Studie über das Produktuniversum

> Erzeugt aus `quant/data/providers/return-basis-input-audit.json` und `quant/data/providers/return-basis-universe-study.json`. Dieses Dokument wird gerendert, nicht geschrieben: keine Zahl darin stammt aus einer anderen Quelle als den Artefakten.

| | |
|---|---|
| Stand der Messung | 2026-12-29T06:53:00.000Z |
| Bestand | `CANONICAL_HISTORY` |
| Studienlogik | `1.0.0` · Reihen `vu-return-series-1.0.0` · Vergleich `vu-return-basis-comparison-1.0.0` |
| Entscheidung | **PENDING_METHOD_DECISION** |

Diese Studie entscheidet nichts. Sie misst, was zwischen zwei Return-Basen wirklich passiert, damit die Entscheidung danach auf Zahlen steht statt auf fünf Titeln. Die Golden Five kommen darin ausschließlich als Regressionsfälle vor.

## 1 · Was an Daten wirklich da ist

Gemessen, nicht geschätzt. Ein Titel ohne Reihe zählt als fehlend und nicht als Null; ein Titel ohne Dividendenereignis ist etwas anderes als einer ohne Dividendenspalte.

| Größe | Titel |
|---|---:|
| `CANONICAL_PRODUCT_UNIVERSE` | 5.743 |
| `CANONICAL_HISTORY_UNIVERSE` | 5.742 |
| `RAW_CLOSE_AVAILABLE` | 5.742 |
| `SPLIT_FACTOR_AVAILABLE` | 5.742 |
| `DIVIDEND_COLUMN_AVAILABLE` | 5.742 |
| `DIVIDEND_EVENTS_AVAILABLE` | 2.889 |
| `ADJUSTED_CLOSE_AVAILABLE` | 5.742 |
| `TRADING_DATES_AVAILABLE` | 5.742 |
| `ADJUSTMENT_STATUS_PRESENT` | 5.742 |
| `RETURN_BASIS_IDENTIFIABLE_UNIVERSE` | 5.742 |

**Warum der Rest ausgeschlossen ist**

| Grund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

Quellen: `CANONICAL_STORE` 5.742. Bereinigungsstufe: `adjusted` 5.742.

## 2 · Die beiden Reihen

Aus **einem** Satz Bars entstehen zwei Reihen, und keine davon ist eine Umdeutung einer veröffentlichten Zahl.

- **A · `SPLIT_ADJUSTED_PRICE`** — rückwärts aus `close` und `splitFactor` rekonstruiert. Der Splitsprung fällt heraus, die Dividendenlücke bleibt stehen, weil sie am Markt wirklich passiert ist. Basis für Chart, Technical, Setup, Elliott und Kursmomentum.
- **B · `TOTAL_RETURN`** — die `adjustedClose`-Spalte, deren Gesamtrendite-Eigenschaft nachgewiesen ist. Basis für Backtest, Portfolio-Performance, Benchmark und die empirische Momentumprüfung.

Bewusst **nicht** die adjClose-Spalte für A: sie ist gesamtrenditebereinigt und trüge damit genau das in die Kursanalyse, was dort nicht hineingehört.

**Beide Basen baubar:** 5.742 Titel von 5.743 im Produktuniversum, 5.742 davon mit gefundener Reihe.

| Ausschlussgrund | Titel |
|---|---:|
| `NO_SERIES` | 1 |

### Der Nachweis, dass Reihe B eine Gesamtrendite-Reihe ist

An einem Ex-Tag ohne Split muss gelten: `(adj_vor/close_vor) / (adj_jetzt/close_jetzt) = 1 − Dividende/close_vor`. Bei reiner Splitbereinigung stünde dort 1.

| | |
|---|---:|
| Urteil | **TOTAL_RETURN_NOT_UNIFORM** |
| geprüfte Titel | 2.879 |
| geprüfte Ereignisse | 57.710 |
| davon konsistent | 56.890 |
| schlechtester Fehler | 131,0514 % |
| Toleranz | 0,20 % |

**Nicht jeder Fehlschlag ist ein Befund.** Die Formel gilt für eine Bardividende und sonst nichts. Eine Abspaltung, eine Sachausschüttung, ein Bezugsrecht — jedes davon bereinigt der Anbieter, und keines steht vollständig in der Dividendenspalte. Deshalb wird jede Abweichung eingeordnet statt gezählt: die **implizite Ausschüttung** ist das, was die Bereinigung tatsächlich herausgenommen hat.

| Einordnung | Ereignisse | |
|---|---:|---|
| `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | 736 | bereinigt, aber nicht um den gemeldeten Barbetrag — die Signatur einer Abspaltung: der Anbieter rechnet den Wert der verteilten Anteile am Ex-Tag heraus, nicht die Zahl in der Dividendenspalte |
| `NO_ADJUSTMENT_AT_ALL` | 55 | **gar nicht bereinigt** — an diesem Tag ist die Spalte keine Gesamtrendite |
| `ADJUSTMENT_INCONSISTENT` | 23 | bereinigt, aber weit außerhalb des Bandes um die Ausschüttung — was dort herausgerechnet wurde, erklärt diese Prüfung nicht |
| `ADJUSTMENT_ON_NEIGHBOURING_DAY` | 6 | bereinigt am Nachbartag — ein Datumsversatz, keine fehlende Bereinigung |

Als *bereinigt* zählt ein Tag, dessen implizite Ausschüttung zwischen dem 0,60- und dem 1,40-fachen der gemeldeten liegt. Die Grenze entscheidet die Frage "wurde überhaupt bereinigt", nicht "stimmt der Betrag".

| Größe der Ausschüttung | `ADJUSTED_BUT_NOT_BY_THE_CASH_AMOUNT` | `ADJUSTMENT_ON_NEIGHBOURING_DAY` | `NO_ADJUSTMENT_AT_ALL` | `ADJUSTMENT_INCONSISTENT` |
|---|---:|---:|---:|---:|
| `LARGE_DISTRIBUTION` | 503 | 2 | 13 | 12 |
| `ORDINARY_DIVIDEND` | 233 | 4 | 42 | 11 |

`ORDINARY_DIVIDEND` ist eine Ausschüttung unter fünf Prozent des Kurses, `LARGE_DISTRIBUTION` alles darüber — der Sache nach meist eine Abspaltung oder Sonderausschüttung.

Betroffen sind 464 von 2.879 geprüften Titeln (16,12 %).

**Erklärt: 742 · unerklärt: 78** (0,135 % aller geprüften Ereignisse). Das Urteil steht auf den unerklärten: eine Reihe, die eine Dividende gar nicht oder nur zum Teil herausrechnet, ist an diesem Tag keine Gesamtrendite-Reihe, und keine Einordnung erklärt das weg.

Titel mit Abweichungen (erste 10 von 50 aufgezeichneten): `ref_MMM` 23/24 · `ref_XEL` 23/24 · `ref_DD` 23/24 · `ref_UIS` 1/3 · `ref_AXR` 5/6 · `ref_NYT` 23/24 · `ref_PHI` 23/24 · `ref_SIEB` 22/24 · `ref_SSL` 23/24 · `ref_AIRT` 16/19.

### Was die Produktion heute rechnet

Diese Frage stand im Return-Semantics-Vertrag als `UNKNOWN_UNTIL_MEASURED`. Sie ist jetzt gemessen — beantwortet, nicht entschieden.

| | |
|---|---|
| Artefakt | `quant/data/product/factor-evidence-v1` |
| Einträge | 5.665 |
| Preisbasis | `close` 5.665 |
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

Stichtag **2026-12-28**, 5.357 Titel mit ausreichender Historie.

**Ausgeschlossen, weil die Gesamtrendite-Reihe in genau diesem Fenster nicht belegt ist:**

| Stichtag | Titel im Fenster | ausgeschlossen | verglichen | betroffene Titel |
|---|---:|---:|---:|---|
| 2026-12-28 | 5.394 | 37 | 5.357 | XEL, PCAR, CMCSA, THRM, AKO-A, RWT, HIHO, PBR, SITC, GJS, KNDI, CVI, GJP, GJR, BIP, TFII, BPOPM, CARE, VISN, BWLP, FSV, CTVA, NMCO, DCOMP, TFINP, VOXR, CCNEP, BIP-P-A, BIP-P-B, ACP-P-A, RLYB, JCSE, HSHP, FER, AEBI, OCCIM, STRF |
| 2025-12-24 | 5.049 | 0 | 5.049 |  |
| 2024-12-20 | 4.826 | 0 | 4.826 |  |
| 2023-12-20 | 4.658 | 11 | 4.647 | NYT, GAP, CUZ, BNS, PKBK, OC, ACM, BRX, NFE, CDZIP, SLVM |
| 2022-12-19 | 4.491 | 0 | 4.491 |  |

Diese Titel tragen einen Bereinigungstag, den die Prüfung oben nicht erklären kann, **innerhalb** des Fensters, über das hier gerechnet wird. Ihre Gesamtrendite-Reihe ist dort nicht belegt — also hat sie in einem Vergleich beider Basen nichts verloren. Die Alternative wäre eine Toleranz gewesen; die Zahl steht hier, damit sichtbar bleibt, wie klein der Ausschluss ist. Wären es viele, taugte die Studie nichts.

Ein Faktorwert ist im Produkt kein Prozentwert, sondern ein Perzentil. Deshalb ist die Rangverschiebung die Messung und der Wertunterschied nur der Zwischenschritt.

| Messgröße | `UNIVERSE_N` | ρ | Median Rang | P90 | P95 | Max | ≥1 Pz | ≥5 Pz | ≥10 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `3M` | 5.357 | 0,9885 | 29 | 113 | 130,2 | 5.251 | 1.759 | 72 | 27 | 14 / 14 |
| `6M` | 5.357 | 0,9885 | 34 | 153 | 180,2 | 5.252 | 2.064 | 136 | 32 | 17 / 17 |
| `12M` | 5.357 | 0,9872 | 48 | 217 | 271,2 | 5.042 | 2.542 | 278 | 50 | 20 / 20 |
| `12M-1M` | 5.357 | 0,9912 | 44 | 185 | 244 | 5.099 | 2.437 | 242 | 36 | 22 / 22 |
| `RELATIVE_STRENGTH` | 5.357 | 0,9872 | 48 | 217 | 271,2 | 5.042 | 2.542 | 278 | 50 | 20 / 20 |

`ρ` ist die Spearman-Rangkorrelation zwischen beiden Basen, `Pz` Perzentilpunkte, `Dezil ab/zu` der Wechsel im obersten Zehntel. Aus einem Median allein folgt nichts: ein Median von null Rängen und ein P95 von mehreren hundert sind gleichzeitig wahr, und nur der zweite Wert entscheidet, ob ein Titel aus dem obersten Dezil fällt.

**Die größten Perzentilbewegungen** (Messgröße `12M-1M`, die schwerste Momentumkomponente der Produktion)

| Titel | Sektor | Segment | Rendite Kurs | Rendite gesamt | Pz Kurs | Pz gesamt | Δ Pz | Δ Rang |
|---|---|---|---:|---:|---:|---:|---:|---:|
| GFAI | I · Services | `NO_DIVIDEND` | -90,7 % | 270,4 % | 4,4 | 99,6 | 95,2 | -5.099 |
| ZONE | D · Manufacturing | `NO_DIVIDEND` | -76,3 % | 1.324,2 % | 9,4 | 99,9 | 90,5 | -4.848 |
| AZTR | D · Manufacturing | `NO_DIVIDEND` | -80,7 % | 92,7 % | 7,5 | 97,1 | 89,6 | -4.799 |
| NWGL | D · Manufacturing | `NO_DIVIDEND` | -98,3 % | 37,7 % | 1,6 | 88,0 | 86,3 | -4.624 |
| CHOW | I · Services | `NO_DIVIDEND` | -60,7 % | 293,2 % | 15,9 | 99,6 | 83,7 | -4.482 |
| TORO | E · Transportation, Communications, Electric, Gas, And Sanitary Services | `HIGH_YIELD` | -42,6 % | 15,5 % | 24,5 | 74,9 | 50,4 | -2.698 |
| TASK | I · Services | `HIGH_YIELD` | -18,6 % | 26,8 % | 39,4 | 82,9 | 43,5 | -2.329 |
| YARW | D · Manufacturing | `HIGH_YIELD` | -41,5 % | 4,7 % | 24,9 | 63,0 | 38,1 | -2.041 |
| SACH | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -35,8 % | 3,0 % | 28,3 | 60,1 | 31,8 | -1.705 |
| TLF | D · Manufacturing | `HIGH_YIELD` | -16,6 % | 10,0 % | 41,7 | 69,1 | 27,4 | -1.465 |
| NLOP | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -72,2 % | -19,1 % | 11,3 | 37,2 | 25,9 | -1.386 |
| PDX | (unclassified) | `HIGH_YIELD` | -6,7 % | 16,4 % | 52,8 | 75,5 | 22,7 | -1.217 |
| MIDD | D · Manufacturing | `HIGH_YIELD` | -10,2 % | 12,4 % | 49,1 | 71,8 | 22,6 | -1.212 |
| VOC | B · Mining | `HIGH_YIELD` | 2,1 % | 26,1 % | 62,4 | 82,4 | 20,0 | -1.070 |
| RILY | H · Finance, Insurance, And Real Estate | `HIGH_YIELD` | -39,3 % | -11,5 % | 26,1 | 43,6 | 17,5 | -938 |

## 6 · Dividendenschieflage

Segmentiert nach nachlaufender Zwölfmonatsrendite: jede Ausschüttung gegen den Kurs **ihres** Tages, die Quotienten summiert — splitfest ohne Bereinigung.

**`12M-1M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 2.997 | 0,00 % | 32 | -0,60 | 3,47 |
| `LOW_YIELD` | 706 | 0,96 % | 53 | -0,99 | 3,08 |
| `MEDIUM_YIELD` | 626 | 2,78 % | -12 | 0,22 | 1,81 |
| `HIGH_YIELD` | 1.028 | 5,93 % | -141 | 2,62 | 8,85 |

**`12M`**

| Segment | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| `NO_DIVIDEND` | 2.997 | 0,00 % | 36 | -0,67 | 4,13 |
| `LOW_YIELD` | 706 | 1,07 % | 57 | -1,06 | 3,47 |
| `MEDIUM_YIELD` | 626 | 2,93 % | -4 | 0,07 | 1,77 |
| `HIGH_YIELD` | 1.028 | 6,51 % | -145 | 2,71 | 8,94 |

## 7 · Sektorschieflage

Klassifikation: **SIC_DIVISION**, aus `quant/data/product/factor-evidence-v1 (peer.industry) via quant/engines/sic-peer-taxonomy.js`. Das Feld 'sector' der Universumsdatei ist fuer rund hundert von knapp siebentausend Titeln gefuellt. Die SIC-Zuordnung ist die Klassifikation, ueber die auch die Peerperzentile des Produkts laufen.

**Die acht benannten Sektoren des Auftrags**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 472 | 5,70 % | -148 | 2,75 | 9,04 |
| REITs | 185 | 5,01 % | -105 | 1,96 | 8,41 |
| Utilities | 139 | 2,81 % | -11 | 0,21 | 3,99 |
| Energy | 145 | 1,96 % | 2 | -0,04 | 6,46 |
| Consumer Staples | 110 | 0,73 % | 2 | -0,04 | 3,63 |
| Financials | 871 | 1,36 % | 11 | -0,21 | 3,63 |
| Real Estate | 66 | 0,00 % | 12 | -0,22 | 7,90 |
| Communication | 124 | 0,00 % | 14 | -0,25 | 4,00 |
| Health Care | 908 | 0,00 % | 25 | -0,46 | 3,39 |
| (other) | 488 | 0,00 % | 28 | -0,52 | 3,95 |
| Consumer Discretionary | 420 | 0,00 % | 29 | -0,53 | 3,36 |
| Materials | 294 | 0,00 % | 29 | -0,53 | 3,39 |
| Technology | 705 | 0,00 % | 30 | -0,56 | 3,51 |
| Industrials | 430 | 0,03 % | 37 | -0,69 | 3,48 |

> Einteilung `AUDIT_LOCAL_SIC_RANGES`. Gilt nur fuer diese Studie und ist keine Produkttaxonomie. Die Bereiche stehen hier, damit jede Zuordnung nachrechenbar ist. Die SIC-Bereiche: Energy 1200–1399/2900–2999/4600–4619 · Utilities 4900–4991 · REITs 6798 · Financials 6000–6499/6700–6797/6799 · Real Estate 6500–6599 · Health Care 2833–2836/3826/3841–3851/8000–8099 · Technology 3570–3579/3600–3699/7370–7379 · Communication 2700–2799/4800–4899/7800–7841 · Materials 1000–1099/1400–1499/2600–2699/2800–2824/2840–2899/3200–3399 · Consumer Staples 2000–2199/2825–2832/5400–5499/5912 · Consumer Discretionary 2200–2399/3700–3799/5200–5399/5500–5911/5913–5999/7000–7099/7900–7999 · Industrials 1500–1799/3400–3569/3580–3599/3710–3728/4000–4599/4620–4799/8700–8748.

**Die Peertaxonomie des Produkts (SIC-Division)**

| Sektor | Titel | Δ Rendite (Median) | Δ Rang (Median) | Δ Perzentil (Median) | Δ Perzentil (P95) |
|---|---:|---:|---:|---:|---:|
| (unclassified) | 472 | 5,70 % | -148 | 2,75 | 9,04 |
| H · Finance, Insurance, And Real Estate | 1.122 | 1,83 % | 5 | -0,09 | 5,50 |
| E · Transportation, Communications, Electric, Gas, And Sanitary Services | 382 | 1,24 % | 6 | -0,11 | 4,35 |
| B · Mining | 239 | 0,00 % | 18 | -0,34 | 3,52 |
| F · Wholesale Trade | 100 | 0,00 % | 20 | -0,37 | 3,32 |
| G · Retail Trade | 215 | 0,00 % | 27 | -0,50 | 3,65 |
| D · Manufacturing | 1.886 | 0,00 % | 28 | -0,51 | 3,44 |
| I · Services | 865 | 0,00 % | 29 | -0,54 | 3,51 |
| A · Agriculture, Forestry, And Fishing | 17 | 0,00 % | 40 | -0,75 | 3,34 |
| C · Construction | 59 | 0,00 % | 63 | -1,18 | 3,30 |

Sektoren mit weniger als zehn Titeln sind ausgelassen: aus vier Titeln einen Sektorbefund zu machen wäre eine Zahl ohne Aussage.

## 8 · Strategiewirkung

Die Momentumnote wird auf beiden Basen aus denselben sechs Komponenten und denselben Gewichten wie in der Produktion nachgebaut, aber nur auf Universumsperzentilen — die Produktion mischt zusätzlich Peergruppen dazu. Wie nah die Simulation an der veröffentlichten Note liegt, steht daneben; ohne diese Zahl wäre die Strategiewirkung eine Behauptung über ein ungeprüftes Modell.

| | |
|---|---:|
| Grundlage | `EVIDENCE_AT_OR_BEFORE_CUTOFF` |
| veröffentlichtes Evidence vom | 2026-12-28 (0 Tage nach dem Stichtag) |
| ausgeschlossen, weil Fundamentaldaten erst nach dem Stichtag öffentlich | 0 |
| ρ Simulation (Gesamtrendite) zur veröffentlichten Note | 0,9451 |
| ρ Simulation (Kursrendite) zur veröffentlichten Note | 0,9565 |
| bewertete Titel: veröffentlicht / Kurs / gesamt | 4.724 / 5.357 / 5.357 |

**Die Momentumnote selbst, Kurs gegen gesamt:** ρ 0,9897 · Median 49 Ränge · P95 264 · Maximum 5.059 · 261 Titel bewegen sich um mindestens 5 Perzentilpunkte, 50 um mindestens 10.

| Strategie | Treffer auf Kursrendite | auf Gesamtrendite | fallen heraus | kommen hinzu | Wechselanteil |
|---|---:|---:|---:|---:|---:|
| Momentum Leader (`momentum-leader`) | 406 | 395 | 18 | 7 | 6,2 % |
| Quality Momentum (`quality-momentum`) | 43 | 40 | 4 | 1 | 11,6 % |
| Future Leader (`future-leader`) | 23 | 19 | 4 | 0 | 17,4 % |
| Value Momentum (`value-momentum`) | 195 | 191 | 8 | 4 | 6,2 % |

Keine Produktionsstrategie wurde dabei überschrieben. Die Simulation läuft neben der Produktion.

## 9 · Historische Robustheit

Derselbe Vergleich an mehreren Stichtagen. Jeder Stichtag sieht ausschließlich Bars bis zu seinem eigenen Datum.

| Stichtag | Handelstage zurück | Titel | ρ `12M-1M` | Median Rang | P95 | ≥5 Pz | Dezil ab/zu |
|---|---:|---:|---:|---:|---:|---:|---|
| 2026-12-28 | 0 | 5.357 | 0,9912 | 44 | 244 | 242 | 22 / 22 |
| 2025-12-24 | 252 | 5.049 | 0,9932 | 46 | 308 | 468 | 15 / 15 |
| 2024-12-20 | 504 | 4.826 | 0,9936 | 41 | 279 | 391 | 14 / 14 |
| 2023-12-20 | 756 | 4.647 | 0,9353 | 86 | 280,4 | 436 | 66 / 66 |
| 2022-12-19 | 1.008 | 4.491 | 0,9954 | 37 | 196 | 187 | 10 / 10 |

An den historischen Stichtagen gibt es **keine** Strategiewirkung: die nicht-momentumbasierten Faktornoten liegen nur zu einem Stichtag vor, und sie auf ein früheres Datum zu legen wäre Future Leakage. Dort steht `PUBLISHED_FACTOR_EVIDENCE_IS_NOT_POINT_IN_TIME` statt einer Zahl.

## 10 · Maschinenlesbarer Stand

| Flag | Wert |
|---|---|
| `FULL_UNIVERSE_RETURN_AUDIT` | `PASS` |
| `DUAL_RETURN_SERIES_CAPABLE_UNIVERSE` | `5742` |
| `PRICE_VS_TOTAL_RANK_CORRELATION` | `3M` 0,9885 · `6M` 0,9885 · `12M` 0,9872 · `12M-1M` 0,9912 · `RELATIVE_STRENGTH` 0,9872 |
| `DIVIDEND_BIAS` | `MEASURED` |
| `SECTOR_BIAS` | `MEASURED` |
| `STRATEGY_IMPACT` | `MEASURED` |
| `HISTORICAL_ROBUSTNESS` | `MEASURED` |
| `UNEXPLAINED_ADJUSTMENTS_INSIDE_COMPARISON_WINDOW` | `0` |
| `EXCLUDED_FOR_UNEXPLAINED_ADJUSTMENT` | `48` |
| `METHODOLOGY_DECISION_READY` | `FAIL` |
| `QUANT_V2_MOMENTUM_RETURN_BASIS` | `PENDING_METHOD_DECISION` |

Artefakte: `quant/data/providers/return-basis-input-audit.json` · `quant/data/providers/return-basis-universe-study.json`

## 11 · Die drei Alternativen

Zur Entscheidung durch den Owner. Diese Studie legt keine davon fest; `QUANT_V2_MOMENTUM_RETURN_BASIS` steht auf **PENDING_METHOD_DECISION**.

**A · Splitbereinigtes Kursmomentum.** Quant V2 Momentum rechnet auf Reihe A, wie Chart, Technical, Setup und Elliott. Ein Haus, eine Kursbasis; die Momentumnote ist dann dieselbe Bewegung, die der Nutzer im Chart sieht. Preis: Dividenden zählen im Momentum nicht mit, und die veröffentlichten Komponentennamen (`totalReturn12m1m`) müssten umbenannt werden, weil sie dann keine Gesamtrendite mehr sind.

**B · Gesamtrenditemomentum.** Quant V2 Momentum bleibt auf Reihe B — das ist die heute gerechnete Basis. Momentum misst dann, was ein Anleger wirklich verdient hat. Preis: zwei Komponenten der Note (`distanceTo52wHigh`, `distanceToSma200`) sind Kursstrukturmaße und stünden weiter auf einer Reihe, in der Dividenden den Abstand zum Hoch verändern.

**C · Getrennt geführt.** Kursmomentum als Faktor, Gesamtrendite als eigene, klar benannte Anlegerevidenz daneben. Der Faktor bleibt in derselben Welt wie die übrige Kursanalyse, und die Frage "was hätte ich verdient" bekommt ihre eigene Zahl statt in den Faktor hineingerechnet zu werden. Preis: zwei Größen statt einer, und die Oberfläche muss den Unterschied erklären können.

Welche Alternative die Zahlen oben stützen, steht bewusst nicht hier. Die Messung ist das Material der Entscheidung, nicht die Entscheidung.
