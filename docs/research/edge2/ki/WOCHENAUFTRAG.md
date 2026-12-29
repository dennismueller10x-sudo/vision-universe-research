# KI-Depots EDGE2-KI-A-PAPER und EDGE2-KI-B-PAPER – Wochenauftrag (geplanter Auftrag im Claude-Abo)

Forschung, nicht zertifiziert, nicht öffentlich. Läuft als geplanter Auftrag (neue Claude-Code-Sitzung je Lauf, im Abo des Owners), **nicht über die API**; `workers/vu-ask` bleibt den Nutzerfragen vorbehalten.

- **Depot A** (Hauptdepot): dieselbe Regel wie der blinde Backtest, [BLIND_PROTOKOLL.json](BLIND_PROTOKOLL.json) mit [Ergänzung 1](BLIND_ERGAENZUNG_1.json), Prompt [PROMPT_v2.md](PROMPT_v2.md), anonymes Paket, 4–20 Titel mit Gewichten. Ledger `ledger-A.jsonl`.
- **Depot B** (nur vorwärts, ohne Backtest): dasselbe Paket plus Ticker, Analysten-Konsens und Schlagzeilen, ab der zweiten Entscheidung Prompt [PROMPT_B_v3.md](PROMPT_B_v3.md) ([Ergänzung 2](KI_ERGAENZUNG_2.json): 25 Kandidaten, eigene Nachrichtenrecherche, höchstens 3 Websuchen je Titel, Datum und URL im Ledger; die erste Entscheidung lief mit B v1). Ledger `ledger-B.jsonl`. Entscheidung der Steuerung vom 06.11.2026: B läuft getrennt protokolliert neben A, damit sich nach 3–12 Monaten zeigt, ob die Zusatzdaten etwas bringen.
- Prompts ändern sich nur mit neuer Datei `PROMPT_v<n>.md` bzw. `PROMPT_B_v<n>.md`, mit Begründung und neuer Ergänzung.
- Start: erste Entscheidung am 06.11.2026 (Daten bis 05.11.), danach eine Entscheidung je Kalendermonat in der ersten Dienstagssitzung des Monats. Jede Woche eine Kursmarke.
- News-Abdeckung für B ist dünn (Feed mit wenigen Einträgen; bei der ersten Entscheidung 0 von 50 Kandidaten mit Schlagzeile, 27 mit Analysten). Ab der zweiten Entscheidung steht die Abdeckung je Eintrag im Ledger (`coverage`).
- Ausführung: dauerhafte Sitzung „KI-Depot Wochenlauf“ (session_01DVwZC6yrLFdoNht7hPxsEe), geweckt durch den geplanten Auftrag „Edge 2 KI-Depots A und B (Wochenlauf, dauerhafte Sitzung)“ dienstags 07:17 UTC; sie wird nicht archiviert. Der Weckruf verweist auf diese Datei (vom neuesten `main` lesen).
- Abo-Grenze: je Lauf höchstens zwei Entscheidungen (A und B) und je eine Wiederholung bei ungültiger Antwort.

Zeitplan: dienstags 07:17 UTC (vor der US-Eröffnung). Eingepreist wird zum Schluss des nächsten Handelstags nach dem Entscheidungsdatum.

**Datenstand:** SPY (`quant/data/market/multi-asset/series`), Analysten-Konsens, Schlagzeilen und EZB-Kurse wachsen seit dem 06.11.2026 nur im Datenzweig `data/live` (`core/registry/data-branch.json`). `main` hat dort den eingefrorenen Stand vom 06.11. Jeder Lauf spielt deshalb zuerst den Datenzweig ein (`scripts/ci/seed-data-branch.sh alle`, für git unsichtbar, nichts davon wird committet) und prüft mit `ki-lauf-check.cjs`, dass die Kurse aktuell sind. Bei veralteten Kursen (Exit 2, `STALE_DATA`) gibt es keine Kursmarke und keine Entscheidung; der Lauf meldet das der Steuerung.

**Ausgefallene Läufe (ehrlich geführt, nicht nachgeholt):** Der Weckauftrag war vom 06.11. bis 22.12.2026 abgeschaltet. Vom 10.11. an weckte die Steuerung die Sitzung von Hand, danach gar nicht mehr. Deshalb fehlen die Kursmarken vom 17.11. bis 15.12.2026, und die Dezember-Entscheidung (erste Handelswoche, 01.12.2026) ist ausgefallen. Das Protokoll sieht eine Entscheidung je Monat in der ersten Handelswoche vor (BLIND_PROTOKOLL.json `forward`). Ein Nachholen ist nicht vorgesehen. Die Depots hielten den Bestand der Entscheidung vom 05.11. bis zur nächsten regulären Entscheidung in der ersten Januarwoche 2027. Der Tagesexport rechnet die Wertentwicklung aus den veröffentlichten Schlusskursen, die Kursmarken im Ledger sind nur Kontrollpunkte. Die Lücke verändert die gezeigte Wertentwicklung deshalb nicht. `ki-lauf-check.cjs` nennt ausgefallene Monate unter `missedMonths`.

**Depot-Etikett in `ledger-B.jsonl`:** Die Zeilen seq 1–6 (bis zur Kursmarke vom 29.12.2026) tragen durch einen Fehler im Erzeuger `"depot": "EDGE2-KI-A-PAPER"`; sie gehören zu Depot B, maßgeblich ist die Ledger-Datei, und sie bleiben unverändert, damit die Hash-Kette hält. Ab seq 7 steht dort `EDGE2-KI-B-PAPER`.

## Ablauf je Lauf

1. `main` aktuell holen, Zweig `claude/edge2-ki-<YYYY-MM-DD>` anlegen.
2. Datenstand: `scripts/ci/seed-data-branch.sh alle`, dann `node scripts/research/edge2/ki-lauf-check.cjs`. Exit 2 (`STALE_DATA`): abbrechen, nichts committen, Steuerung melden. Sonst sagt `decide.A`/`decide.B`, ob heute entschieden wird (nur in der ersten Woche des Monats und wenn diesen Monat noch keine gültige Entscheidung steht). Außerhalb dieses Fensters gibt es keine Entscheidung, auch wenn `ki-forward.cjs status` für einen ausgefallenen Monat `decisionDue` meldet.
3. `node scripts/research/edge2/ki-forward.cjs mark --depot A` und `… mark --depot B`.
4. Nur wenn `decide.A` bzw. `decide.B` true ist:
   1. `node --max-old-space-size=8000 scripts/research/edge2/ki-forward.cjs packet --out-dir <Scratchpad>/fwd` → `packet-A.json`, `packet-B.json`, `keys.json`. `keys.json` sofort in einen eigenen Ordner verschieben und keinem Subagenten zeigen. Das `decisionDate` des Pakets muss zum Datenstand aus Schritt 2 passen.
   2. Je Depot einen Subagenten starten, der genau zwei Dateien liest: den Prompttext (Datei aus `ki-forward.cjs prompt --depot X`, ab der Trennlinie `---`) und sein Paket. Keine anderen Dateien, kein Repository. Websuche nur für Depot B (Nachrichten nach Prompt B v3), für A nie. Antwort nur JSON.
   3. Antwort nach `<Scratchpad>/answer-A.json` (bzw. B), dann `node scripts/research/edge2/ki-forward.cjs record --depot A --packet … --keys … --answer …`. Bei `valid: false` einmal neu fragen (`--attempt 2`). Bleibt die Antwort ungültig, bleibt der Eintrag stehen, und das Depot hält Cash.
5. Zur Kontrolle `node scripts/research/edge2/ki-export.cjs --out <Scratchpad>/ki-depots-v1.json` (nicht ins Repository). Committen nur `docs/research/edge2/ki/ledger-*.jsonl` (`git add` mit genau diesen Pfaden). Den öffentlichen Export `quant/data/product/ki-depots-v1.json` schreibt sein Erzeuger `pipeline-daily.yml` (Teil `ki-depots`) in den Datenzweig, nach dem Merge der Ledger und werktags 01:41 UTC. Pushen, PR nach `main` mit Titel „KI-Depots EDGE2-KI: Woche <Datum>“, Label `merge-bereit` setzen (CLAUDE.md, Merge-Warteschlange).
6. Kurze Meldung an die Steuerungssitzung (send_message), ohne Renditezahlen: Kursmarke ja/nein, Entscheidung ja/nein, `missedMonths`.

## Bewertung

Nach 3, 6 und 12 Monaten (Februar, Mai, November 2027): `ki-forward.cjs evaluate --depot A|B` gegen SPY; Ergebnis versiegelt an den Owner, nicht im Klartext committen.
