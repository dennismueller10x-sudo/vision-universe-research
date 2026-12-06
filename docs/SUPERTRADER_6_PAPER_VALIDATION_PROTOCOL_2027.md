# Supertrader 6.0 – prospektives Paper-Validierungsprotokoll SF6-PAPER-2027

Stand: 25. Oktober 2026, Eigentümerentscheidungen E2 und E7-3. Protokoll `SF6-PAPER-2027` **1.1.0** in `scripts/supertrader/source-faithful/completion/sf6-paper-protocol-2027.mjs`. Der Fingerabdruck `e623b336cd24…` ist in `scripts/supertrader/tests/sf-sf6-readiness.test.mjs` gepinnt. Version 1.0.0 (`c90c30bcf018…`, 24.10.2026) ist als ersetzt eingetragen und war nie aktiviert (Abschnitt „Versionen“).

**Status: `PREPARED_NOT_ACTIVE`.** Das Protokoll ist vorbereitet, aber nicht aktiviert.
- Supertrader 6.0 legt keinen Scheduler, keinen Workflow und keinen Aufzeichnungsjob an. Ein Test prüft, dass kein Workflow das Protokoll referenziert.
- Es gibt keine Orders und keinen Broker. Kein Signal erscheint auf einer Produktseite. Alle Strategien bleiben `LIVE_NOT_APPROVED`.
- Die Aufzeichnung beginnt erst nach einer gesonderten, ausdrücklichen Freigabe des Eigentümers in einem eigenen PR. Dieser PR regelt den Aufzeichnungs-Workflow, die Ablage und die Aufbewahrung.

**Aktivierungs-PR (FP-ST-02):** [SUPERTRADER_PAPER_2027_ACTIVATION.md](SUPERTRADER_PAPER_2027_ACTIVATION.md). Er bringt einen bewachten Aufzeichnungs-Workflow mit, dessen Owner-Schalter aus ist. Er ist der einzige Workflow, der das Protokoll nennen darf, und er tut nichts, solange der Schalter aus ist oder das Fenster nicht begonnen hat. Das Protokoll selbst bleibt unverändert.

## Warum ein prospektives Fenster

Alle historischen Zeiträume sind verbraucht:
- **2016–2026** ist der Entwicklungszeitraum.
- **2008–2015** wurde in R14 einmal geöffnet und ist survivorship-belastet (siehe [SUPERTRADER_6_VALIDATION_AND_HOLDOUT.md](SUPERTRADER_6_VALIDATION_AND_HOLDOUT.md)).

Keiner dieser Zeiträume wird rückwirkend als unberührter Holdout bezeichnet. Unberührt sind nur Sitzungen, die noch nicht stattgefunden haben. Das Protokoll wird festgeschrieben, bevor das Fenster beginnt.

## Festlegungen

| Punkt | Festlegung |
|---|---|
| Fenster | ab **01.01.2027** |
| Mindestdauer | 250 Sitzungen; frühestens danach ausgewertet (etwa 31.12.2027) |
| Zwischenstände | nur Zählungen; keine Kennzahl wird geöffnet und keine Entscheidung getroffen |
| Referenzen | die 11 Snapshot-Referenzen von 6.0, unverändert: Turtle S1/S2 (BASE_S0), Minervini SEPA und Power Play, Darvas, Kullamägi Breakout, Pocket Pivot, BGU, Weinstein Investor/Trader, Holy Grail W-RAS97; seit 1.3.0 als zwölfte Referenz Turtle S2 mit Korrelationsgrenze (`TURTLE_S2_CORR_LIMIT`, `paper/paper-references.mjs`) |
| Fingerabdrücke (1.1.0) | Turtle-Engine `89fbcf864a57…`, Minervini-Code `c834b227045b…`, Minervini-Varianten `f13ea350…` (unverändert), sf5-Varianten `0a1260e9…` (unverändert); Abrechnung `research-v1` |
| Referenzgleichheit (1.1.0) | Turtle: Lauf 40170829944 gegen 39397517900, alle Szenarien von S1/S2 mit identischem öffentlichem Block (BASE_S0 `884d88cb…` / `67169e86…`). Minervini: Lauf 40170832007 gegen 39746264325, REF und alle registrierten Varianten mit identischem öffentlichem Block (REF SEPA `1ca52391…`, Power Play `877ceb33…`). |
| nicht enthalten | SF6-Modellvarianten (E3), die SF7-Ausführungsvarianten (E7-3), Episodic Pivot / Parabolic Short (bräuchten neue Intraday-Abrufe, E5); bis 1.2.0 auch die Turtle-Korrelationsgrenzen (E4), seit 1.3.0 enthalten |
| Daten | die bestehende tägliche Kurspipeline; kein neuer Anbieter, keine neuen Kosten |
| Einfrieren | über den bestehenden Capture-/Restore-Pfad als Research-Snapshot-Generationen. Vor der Aktivierung braucht es eine Entscheidung zur Aufbewahrung, weil von 3 Generationen 2 belegt sind. |
| PIT | Entscheidungen der Sitzung t nutzen nur Daten bis zum Schluss von t. Kapitalmaßnahmen gehen nur so ein, wie sie zu t bekannt waren. |
| Aufzeichnung | Nach jedem Schluss werden Setups, die für die nächste Sitzung vorgemerkten Orders und die offenen Positionen je Referenz erfasst. Das Protokoll ist hash-verkettet und versiegelt. Es wird vor der nächsten Eröffnung geschrieben und nie überschrieben; eine Korrektur ist ein neuer Eintrag. |
| Prüfungen | **FORWARD_LOG_EQUALS_BATCH_REPLAY**: Ein Batch-Lauf auf dem eingefrorenen Forward-Snapshot reproduziert das Protokoll. **NO_MISSING_SESSIONS**: Jede Sitzung ist erfasst. **RESEARCH_V1_RECONCILED**: Ledger-Replay je Referenz. **V4D1_FORWARD_CENSUS**: Diagnose mit dem SF6-Detektor. |
| Auswertung | Die Kennzahlen bleiben versiegelt. Verglichen wird mit den Verteilungen der DEV- und Holdout-Läufe, auf Ebene von Kennzahlen und Verteilungen (E6). |
| CC-8 | CC-8 ist belegt, wenn das Fenster die Mindestdauer erreicht hat und alle Prüfungen bestanden sind. Performance ist nie Teil von CC-8. |
| kein Tuning | Während des Fensters ändern sich keine Parameter, kein Universum, keine Kosten und keine Policy. |

Jede Änderung an einer Referenz, an ihrem Code oder an diesem Protokoll nach dem 01.01.2027 macht das Fenster ungültig. Es startet dann mit einer neuen Protokollversion neu, nie durch stille Bearbeitung.

## Verhältnis zur Readiness-Matrix

Die Kriterien 1.2.0 werten CC-8 nur aus Belegen dieses Protokolls aus. Dabei muss der Fingerabdruck des Protokolls übereinstimmen; Belege unter einer anderen Version zählen nicht. Bis zur Auswertung ist CC-8 für alle 13 Strategien nicht erfüllt.

## Versionen

| Version | Festgelegt | Fingerabdruck | Status | Änderung |
|---|---|---|---|---|
| 1.0.0 | 24.10.2026 (E2) | `c90c30bcf0186549…` | `SUPERSEDED_BY_1_1_0_NEVER_ACTIVATED` | erste Fassung; Turtle-Engine `ae2a51ed…`, Minervini-Code `b1d81fb8…` |
| 1.1.0 | 25.10.2026 (E7-3) | `e623b336cd24a49e…` | `PREPARED_NOT_ACTIVE` | neue Code-Fingerabdrücke nach den Behebungen SF7-D3/SF7-D4 der OPTIMISTIC-Lesarten ([SUPERTRADER_7_OPTIMISTIC_FIXES.md](SUPERTRADER_7_OPTIMISTIC_FIXES.md)). Die Referenzen selbst sind unverändert und hashgleich belegt. |
| 1.2.0 | 04.11.2026 (FP-ST-02 V5) | `fde5283e927eb52b…` | `SUPERSEDED_BY_1_3_0_BEFORE_WINDOW_START` | Forward-Datenpfad: Fenster `PAPER_2027` in `validation/lib.mjs`, neuer Turtle-Fingerabdruck `5e6683d4…`, alle anderen Pins unverändert; Referenzgleichheit durch die Läufe R1–R6 belegt ([SUPERTRADER_PAPER_2027_FORWARD_PATH.md](SUPERTRADER_PAPER_2027_FORWARD_PATH.md)). Am 04.11.2026 aktiviert, ersetzt vor dem Fensterbeginn. |
| 1.3.0 | 06.12.2026 (Owner im Chat) | `d051e42b1796cc0c…` | `PREPARED_NOT_ACTIVE`, aktiviert | zwölfte Referenz **Turtle S2 mit Korrelationsgrenze** (TUR-LIMIT6/10 der Quelle; Gruppen aus der vorregistrierten Forschungsvariante `RAW-126-COMPLETE-70-50`, Monatsanker, kausal; Modellannahme, nicht `SOURCE_EXACT`). Die elf Referenzen und alle Pins von 1.2.0 sind unverändert, neu ist nur der Pin `turtleCorrelationCodeSha256` (`a05e104d…`). Datei `sf6-paper-protocol-2027-v1_3_0.mjs`; 1.1.0 und 1.2.0 sind nicht bearbeitet. Ohne bekannte Gruppe ist die zwölfte Referenz buchungsgleich mit Turtle S2 (Test `PAPER-2027-V13-REF12`). |

Die neue Version ändert keine Referenz, keine Kennzahl und keinen Ablauf. Sie wurde vor dem 01.01.2027 festgelegt, das Fenster ist also nicht berührt. Auch 1.1.0 ist nicht aktiviert: kein Scheduler, kein Workflow, keine Aufzeichnung.
